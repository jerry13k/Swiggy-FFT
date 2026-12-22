import { loadEnvConfig } from "@next/env";
import fs from "fs";
import path from "path";

// Load .env.local explicitly without printing any secret values
loadEnvConfig(process.cwd());

import { loadAllChatPlaces, loadPlaces } from "../lib/data";
import { getCityConfig } from "../lib/cities";
import { DEFAULT_CITY_CENTER_LAT, DEFAULT_CITY_CENTER_LNG } from "../lib/env";
import {
  evaluateCandidates,
  matchDishToMenuItem,
  normalizeDineoutCandidate,
  normalizeFoodCandidate,
} from "../lib/swiggy/match";
import { SwiggyMcpSession } from "../lib/swiggy/mcp";
import { getValidSwiggyAccessToken, runInteractiveSwiggyLogin } from "../lib/swiggy/oauth";
import { redactSecrets, type SwiggyMenuItem } from "../lib/swiggy/protocol";
import type {
  Place,
  SwiggyCityCoverage,
  SwiggyDiscoveryFile,
  SwiggyDiscoveryItem,
  SwiggyMatch,
  SwiggyMatchedDish,
  SwiggyReviewItem,
  SwiggySnapshotFile,
} from "../lib/types";

const PROCESSED_DIR = path.join(process.cwd(), "data", "processed");
const SNAPSHOT_PATH = path.join(PROCESSED_DIR, "swiggy-snapshot.json");
const REVIEW_PATH = path.join(PROCESSED_DIR, "swiggy-review.json");
const DISCOVERY_PATH = path.join(PROCESSED_DIR, "swiggy-discovery.json");

function refuseInProduction() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV)) {
    console.error("REFUSED: scripts/swiggy-match.ts is local-only and must not run in production or on Vercel.");
    process.exit(1);
  }
}

function getCityLabel(place: Place): string {
  return place.city || "Jamshedpur";
}

function collectDiscoveryQueries(places: Place[]): string[] {
  const counts = new Map<string, number>();
  for (const p of places) {
    for (const c of p.cuisine ?? []) {
      const k = c.trim().toLowerCase();
      if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    for (const d of p.dishes) {
      const k = d.name.trim().toLowerCase();
      if (k) counts.set(k, (counts.get(k) ?? 0) + d.mentions);
    }
  }
  const topTerms = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k]) => k);

  for (const fixed of ["cafe", "pub"]) {
    if (!topTerms.includes(fixed)) topTerms.push(fixed);
  }
  return topTerms;
}

async function testGuestAccess(lat: number, lng: number) {
  console.log("=== Testing Swiggy MCP Guest Coordinate Access (no login token) ===");

  let foodOk = false;
  let dineoutOk = false;

  const food = new SwiggyMcpSession("food", null, false);
  try {
    const tools = await food.connect();
    console.log(`  Food MCP connected (${tools.length} tools listed). Testing search_restaurants...`);
    if (food.hasTool("search_restaurants")) {
      const res = await food.searchRestaurants("biryani", lat, lng);
      console.log(`  Food guest call: OK (${res.restaurants?.length ?? 0} restaurants returned)`);
      foodOk = true;
    } else {
      console.log("  Food guest call: search_restaurants not in tools/list");
    }
  } catch (err) {
    console.log(`  Food guest call: REQUIRES LOGIN (${redactSecrets(err instanceof Error ? err.message : String(err))})`);
  } finally {
    await food.close();
  }

  const dineout = new SwiggyMcpSession("dineout", null, false);
  try {
    const tools = await dineout.connect();
    console.log(`  Dineout MCP connected (${tools.length} tools listed). Testing search_restaurants_dineout...`);
    if (dineout.hasTool("search_restaurants_dineout")) {
      const res = await dineout.searchRestaurantsDineout("cafe", lat, lng, 5);
      console.log(`  Dineout guest call: OK (${res.restaurants?.length ?? 0} restaurants returned)`);
      dineoutOk = true;
    } else {
      console.log("  Dineout guest call: search_restaurants_dineout not in tools/list");
    }
  } catch (err) {
    console.log(`  Dineout guest call: REQUIRES LOGIN (${redactSecrets(err instanceof Error ? err.message : String(err))})`);
  } finally {
    await dineout.close();
  }

  return { foodOk, dineoutOk };
}

function flattenMenuCategories(
  categories: Array<{ title: string; items?: SwiggyMenuItem[]; subcategories?: Array<{ title: string; items?: SwiggyMenuItem[] }> }> | undefined,
): SwiggyMenuItem[] {
  const out: SwiggyMenuItem[] = [];
  for (const cat of categories ?? []) {
    if (cat.items) out.push(...cat.items);
    for (const sub of cat.subcategories ?? []) {
      if (sub.items) out.push(...sub.items);
    }
  }
  return out;
}

async function main() {
  refuseInProduction();

  const args = new Set(process.argv.slice(2));
  const doConfirm = args.has("--confirm");
  const doGuestTest = args.has("--guest-test");
  const doLogin = args.has("--login");
  const doDiscover = args.has("--discover");
  const includeQueue = args.has("--include-queue");
  const refreshFood = args.has("--refresh-food");

  const centerLat = Number(process.env.CITY_CENTER_LAT || DEFAULT_CITY_CENTER_LAT);
  const centerLng = Number(process.env.CITY_CENTER_LNG || DEFAULT_CITY_CENTER_LNG);

  if (doLogin) {
    await runInteractiveSwiggyLogin();
    return;
  }

  if (doGuestTest) {
    await testGuestAccess(centerLat, centerLng);
    return;
  }

  const places = includeQueue ? loadAllChatPlaces() : loadPlaces();
  if (places.length === 0) {
    console.error("No places found in data/processed/places.json. Run `npm run ingest` (or add --include-queue) first.");
    process.exit(1);
  }

  const discoveryQueries = doDiscover ? collectDiscoveryQueries(places) : [];

  // Estimate tool calls BEFORE making any request
  const estFoodSearch = places.length;
  const estDineoutSearch = places.length;
  const estDishCalls = places.reduce((acc, p) => acc + Math.min(3, p.dishes.length), 0);
  const estDiscoverCalls = doDiscover ? discoveryQueries.length * 2 : 0;
  const estTotal = estFoodSearch + estDineoutSearch + estDishCalls + estDiscoverCalls;

  console.log("=== FEXI Map — Swiggy MCP Matcher (local only) ===");
  console.log(`  Places to check           : ${places.length}`);
  console.log(`  Food search calls         : ~${estFoodSearch}`);
  console.log(`  Dineout search calls      : ~${estDineoutSearch}`);
  console.log(`  Dish menu calls (up to 3) : ~${estDishCalls} (only for matched Food spots)`);
  if (doDiscover) {
    console.log(`  Discovery calls           : ~${estDiscoverCalls} (${discoveryQueries.length} queries x 2 services)`);
  }
  console.log(`  Estimated max total calls : ~${estTotal} (cached responses in data/cache/swiggy/ skip network)`);
  console.log(`  Privacy                   : Sends ONLY place names, dish/cuisine terms, and coordinates.`);
  console.log(`  Rate limit                : Concurrency 1, random 1-2s delay, 5-failure circuit breaker.`);

  if (!doConfirm) {
    console.log("\nDry-run estimate only. Re-run with --confirm to execute:");
    console.log(`  npm run swiggy:match -- --confirm${doDiscover ? " --discover" : ""}`);
    console.log("Tip: test guest access first with `npm run swiggy:match -- --guest-test`");
    return;
  }

  // Test token availability (null attempts guest coordinate calls)
  let token = await getValidSwiggyAccessToken();
  if (!token) {
    console.log("\nNo stored OAuth token found in data/private/swiggy-tokens.json — trying guest coordinate access first...");
    const guest = await testGuestAccess(centerLat, centerLng);
    if (!guest.foodOk && !guest.dineoutOk) {
      console.error("\nBoth servers require login. Run `npm run swiggy:match -- --login` to complete browser OAuth sign-in, then re-run.");
      process.exit(1);
    }
  }

  const nowIso = new Date().toISOString();
  const checkedDate = nowIso.slice(0, 10);
  const matchesByPlace = new Map<string, SwiggyMatch>();
  const reviewItems: SwiggyReviewItem[] = [];
  const discoveryItems: SwiggyDiscoveryItem[] = [];
  const coverageMap = new Map<string, SwiggyCityCoverage>();

  const getCov = (city: string): SwiggyCityCoverage => {
    let c = coverageMap.get(city);
    if (!c) {
      c = {
        city,
        placesChecked: 0,
        matchedFood: 0,
        matchedDineout: 0,
        matchedEither: 0,
        notOnSwiggy: 0,
        ambiguous: 0,
      };
      coverageMap.set(city, c);
    }
    return c;
  };

  for (const place of places) {
    matchesByPlace.set(place.id, {
      food: false,
      dineout: false,
      checkedAt: nowIso,
      source: "snapshot",
    });
  }

  let totalCacheHits = 0;
  let totalLiveCalls = 0;

  let menuRequiresAddressId = false;
  let foodAddressId: string | undefined;

  // --- SESSION 1: FOOD (sequential, one persistent session) ---
  console.log("\n[1/2] Connecting to Swiggy Food MCP (https://mcp.swiggy.com/food)...");
  const foodSession = new SwiggyMcpSession("food", token, true);
  try {
    await foodSession.connect();

    // Fetch saved addressId for authenticated search_menu / get_restaurant_menu calls (never log address text!)
    if (token && foodSession.hasTool("get_addresses")) {
      try {
        const addrRes = await foodSession.getAddresses();
        const jsrAddr = addrRes.addresses?.find((a) => /jamshedpur/i.test(a.city ?? ""));
        foodAddressId =
          jsrAddr?.id || addrRes.resolution?.defaultAddressId || addrRes.addresses?.[0]?.id;
        if (foodAddressId) {
          console.log(
            `  [Food] Loaded saved addressId for menu lookups${jsrAddr ? " (Jamshedpur match)" : " (default saved address)"}.`,
          );
        } else {
          console.log("  [Food] No saved addresses found in account; menu lookups will try coordinates.");
        }
      } catch (err) {
        console.warn(`  [Food] get_addresses failed: ${redactSecrets(String(err))}`);
      }
    }

    for (const place of places) {
      const hasOwnCoords = Number.isFinite(place.lat) && Number.isFinite(place.lng);
      const cityCfg = getCityConfig(place.city);
      const lat = hasOwnCoords ? place.lat : (cityCfg?.centerLat ?? centerLat);
      const lng = hasOwnCoords ? place.lng : (cityCfg?.centerLng ?? centerLng);
      const entry = matchesByPlace.get(place.id)!;

      try {
        const res = await foodSession.searchRestaurants(
          place.name,
          lat,
          lng,
          undefined,
          refreshFood ? { bypassCache: true } : undefined,
        );
        const candidates = (res.restaurants ?? []).map(normalizeFoodCandidate);
        const decision = evaluateCandidates(place, candidates, hasOwnCoords);

        if (decision.status === "matched") {
          const best = decision.best.candidate;
          entry.food = true;
          entry.foodId = best.id;
          entry.swiggyName = best.name;
          entry.rating = best.rating;
          entry.totalRatings = best.totalRatings;
          entry.costForTwo = best.costForTwo;
          entry.cuisines = best.cuisines;
          entry.areaName = best.areaName;
          entry.availability = best.availabilityStatus;
          entry.matchScore = decision.best.score;
          entry.matchReason = decision.best.reason;

          // Step 4: Dish correlation for top 3 chat dishes (uses foodAddressId when available)
          const topDishes = place.dishes.slice(0, 3);
          const matchedDishes: SwiggyMatchedDish[] = [];
          let fallbackMenuItems: SwiggyMenuItem[] | null = null;

          if (!menuRequiresAddressId && topDishes.length > 0 && best.id) {
            for (const dish of topDishes) {
              try {
                let items: SwiggyMenuItem[] = [];
                if (foodSession.hasTool("search_menu")) {
                  const menuRes = await foodSession.searchMenu(
                    dish.name,
                    lat,
                    lng,
                    best.id,
                    foodAddressId,
                  );
                  items = (menuRes.items ?? []).filter(
                    (it) => !it.restaurant_id || it.restaurant_id === best.id,
                  );
                }
                let hit = matchDishToMenuItem(dish.name, items);

                // Fallback to get_restaurant_menu only when search_menu misses
                if (!hit && foodSession.hasTool("get_restaurant_menu")) {
                  if (fallbackMenuItems === null) {
                    const browsed = await foodSession.getRestaurantMenu(
                      best.id,
                      lat,
                      lng,
                      1,
                      foodAddressId,
                    );
                    fallbackMenuItems = flattenMenuCategories(browsed.categories);
                  }
                  hit = matchDishToMenuItem(dish.name, fallbackMenuItems);
                }

                if (hit) {
                  matchedDishes.push({
                    chatDishName: dish.name,
                    swiggyItemName: hit.item.name,
                    menuItemId: hit.item.menu_item_id ?? hit.item.id,
                    price: hit.item.price,
                    isVeg: hit.item.isVeg,
                    inStock: hit.item.inStock === undefined ? undefined : hit.item.inStock > 0,
                    checkedAt: nowIso,
                  });
                }
              } catch (err) {
                const msg = redactSecrets(String(err));
                if (/addressId is required/i.test(msg)) {
                  menuRequiresAddressId = true;
                  console.log(`  [Food menu] Live server requires addressId for search_menu/get_restaurant_menu — skipping remaining menu lookups.`);
                  break;
                }
                console.warn(`  [Food menu] ${place.name} / ${dish.name}: ${msg}`);
              }
            }
          }

          if (matchedDishes.length > 0) {
            entry.matchedDishes = matchedDishes;
          }
        } else if (decision.status === "ambiguous") {
          reviewItems.push({
            placeId: place.id,
            placeName: place.name,
            area: place.area,
            service: "food",
            topCandidates: decision.top3.map((s) => ({
              service: "food",
              id: s.candidate.id,
              name: s.candidate.name,
              cuisines: s.candidate.cuisines,
              areaName: s.candidate.areaName,
              distanceKm: s.candidate.distanceKm,
              rating: s.candidate.rating,
              costForTwo: s.candidate.costForTwo,
              score: s.score,
              reason: s.reason,
            })),
            checkedAt: nowIso,
          });
        }
      } catch (err) {
        console.warn(`  [Food] ${place.name}: ${redactSecrets(String(err))}`);
        if (String(err).includes("5 consecutive")) break;
      }
    }

    if (doDiscover && foodSession.hasTool("search_restaurants")) {
      console.log(`  Running Food discovery for ${discoveryQueries.length} terms...`);
      const seen = new Set<string>();
      for (const q of discoveryQueries) {
        try {
          const res = await foodSession.searchRestaurants(q, centerLat, centerLng);
          for (const r of res.restaurants ?? []) {
            if (!r.id || seen.has(r.id)) continue;
            seen.add(r.id);
            discoveryItems.push({
              service: "food",
              id: r.id,
              name: r.name,
              city: "Jamshedpur",
              cuisines: r.cuisines ?? [],
              areaName: r.areaName,
              rating: r.avgRating,
              costForTwo: r.costForTwo,
              query: q,
              checkedAt: nowIso,
            });
          }
        } catch (err) {
          console.warn(`  [Food discover] ${q}: ${redactSecrets(String(err))}`);
        }
      }
    }

    totalCacheHits += foodSession.cacheHits;
    totalLiveCalls += foodSession.liveCalls;
  } finally {
    await foodSession.close();
  }

  // --- SESSION 2: DINEOUT (sequential, one persistent session) ---
  console.log("\n[2/2] Connecting to Swiggy Dineout MCP (https://mcp.swiggy.com/dineout)...");
  const dineSession = new SwiggyMcpSession("dineout", token, true);
  try {
    await dineSession.connect();
    for (const place of places) {
      const hasOwnCoords = Number.isFinite(place.lat) && Number.isFinite(place.lng);
      const cityCfg = getCityConfig(place.city);
      const lat = hasOwnCoords ? place.lat : (cityCfg?.centerLat ?? centerLat);
      const lng = hasOwnCoords ? place.lng : (cityCfg?.centerLng ?? centerLng);
      const entry = matchesByPlace.get(place.id)!;

      try {
        const res = await dineSession.searchRestaurantsDineout(place.name, lat, lng, 10);
        const candidates = (res.restaurants ?? []).map(normalizeDineoutCandidate);
        const decision = evaluateCandidates(place, candidates, hasOwnCoords);

        if (decision.status === "matched") {
          const best = decision.best.candidate;
          entry.dineout = true;
          entry.dineoutId = best.id;
          if (!entry.swiggyName) entry.swiggyName = best.name;
          if (entry.rating === undefined) entry.rating = best.rating;
          if (!entry.totalRatings) entry.totalRatings = best.totalRatings;
          if (!entry.costForTwo) entry.costForTwo = best.costForTwo;
          if (!entry.cuisines?.length) entry.cuisines = best.cuisines;
          if (!entry.areaName) entry.areaName = best.areaName;
          entry.locality = best.locality;
          entry.offers = best.offers;
          entry.dealTitles = best.dealTitles;
          if (entry.matchScore === undefined || decision.best.score > entry.matchScore) {
            entry.matchScore = decision.best.score;
            entry.matchReason = decision.best.reason;
          }
        } else if (decision.status === "ambiguous") {
          reviewItems.push({
            placeId: place.id,
            placeName: place.name,
            area: place.area,
            service: "dineout",
            topCandidates: decision.top3.map((s) => ({
              service: "dineout",
              id: s.candidate.id,
              name: s.candidate.name,
              cuisines: s.candidate.cuisines,
              areaName: s.candidate.areaName,
              locality: s.candidate.locality,
              distanceKm: s.candidate.distanceKm,
              rating: s.candidate.rating,
              costForTwo: s.candidate.costForTwo,
              score: s.score,
              reason: s.reason,
            })),
            checkedAt: nowIso,
          });
        }
      } catch (err) {
        console.warn(`  [Dineout] ${place.name}: ${redactSecrets(String(err))}`);
        if (String(err).includes("5 consecutive")) break;
      }
    }

    if (doDiscover && dineSession.hasTool("search_restaurants_dineout")) {
      console.log(`  Running Dineout discovery for ${discoveryQueries.length} terms...`);
      const seen = new Set<string>();
      for (const q of discoveryQueries) {
        try {
          const res = await dineSession.searchRestaurantsDineout(q, centerLat, centerLng, 10);
          for (const r of res.restaurants ?? []) {
            if (!r.id || seen.has(r.id)) continue;
            seen.add(r.id);
            discoveryItems.push({
              service: "dineout",
              id: r.id,
              name: r.name,
              city: "Jamshedpur",
              cuisines: r.cuisine ?? [],
              areaName: r.area,
              rating: r.rating?.value ? Number(r.rating.value) : undefined,
              costForTwo: r.costForTwo,
              query: q,
              checkedAt: nowIso,
            });
          }
        } catch (err) {
          console.warn(`  [Dineout discover] ${q}: ${redactSecrets(String(err))}`);
        }
      }
    }

    totalCacheHits += dineSession.cacheHits;
    totalLiveCalls += dineSession.liveCalls;
  } finally {
    await dineSession.close();
  }

  // Build snapshot + coverage stats
  const ambiguousPlaceIds = new Set(reviewItems.map((r) => r.placeId));
  const snapshotPlaces: SwiggySnapshotFile["places"] = {};

  for (const place of places) {
    const entry = matchesByPlace.get(place.id)!;
    if (!entry.food && !entry.dineout && !ambiguousPlaceIds.has(place.id)) {
      entry.notOnSwiggy = true;
    }

    const cov = getCov(getCityLabel(place));
    cov.placesChecked++;
    if (entry.food) cov.matchedFood++;
    if (entry.dineout) cov.matchedDineout++;
    if (entry.food || entry.dineout) cov.matchedEither++;
    if (entry.notOnSwiggy) cov.notOnSwiggy++;
    if (ambiguousPlaceIds.has(place.id) && !entry.food && !entry.dineout) cov.ambiguous++;

    const dishPrices: Record<string, number> = {};
    for (const d of entry.matchedDishes ?? []) {
      if (typeof d.price === "number") {
        dishPrices[d.chatDishName.toLowerCase()] = d.price;
      }
    }

    snapshotPlaces[place.id] = {
      match: entry,
      swiggyRating: entry.rating,
      dishPrices: Object.keys(dishPrices).length > 0 ? dishPrices : undefined,
    };
  }

  const coverage = Array.from(coverageMap.values());
  const snapshot: SwiggySnapshotFile = {
    generatedAt: nowIso,
    source: "snapshot",
    coverage,
    places: snapshotPlaces,
  };

  fs.mkdirSync(PROCESSED_DIR, { recursive: true });
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2), "utf-8");
  fs.writeFileSync(REVIEW_PATH, JSON.stringify(reviewItems, null, 2), "utf-8");

  if (doDiscover) {
    const mentionedNames = new Set(places.map((p) => p.name.toLowerCase()));
    const filteredDiscovery = discoveryItems.filter(
      (item) => !mentionedNames.has(item.name.toLowerCase()),
    );
    const discoveryFile: SwiggyDiscoveryFile = {
      generatedAt: nowIso,
      items: filteredDiscovery,
    };
    fs.writeFileSync(DISCOVERY_PATH, JSON.stringify(discoveryFile, null, 2), "utf-8");
    console.log(`Discovery saved: ${filteredDiscovery.length} items -> data/processed/swiggy-discovery.json`);
  }

  console.log(`\n=== Swiggy Coverage Summary (as of ${checkedDate}) ===`);
  console.log("City         | Checked | Food | Dineout | Not on Swiggy | Ambiguous");
  console.log("-------------|---------|------|---------|---------------|----------");
  for (const c of coverage) {
    console.log(
      `${c.city.padEnd(12)} | ${String(c.placesChecked).padStart(7)} | ${String(c.matchedFood).padStart(4)} | ${String(c.matchedDineout).padStart(7)} | ${String(c.notOnSwiggy).padStart(13)} | ${String(c.ambiguous).padStart(9)}`,
    );
  }
  console.log(`\nMCP calls: ${totalLiveCalls} live, ${totalCacheHits} cache hits.`);
  console.log(`Outputs: swiggy-snapshot.json, swiggy-review.json (${reviewItems.length} ambiguous entries).`);
}

main().catch((err) => {
  console.error("\n[Swiggy Match Failed]", redactSecrets(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
