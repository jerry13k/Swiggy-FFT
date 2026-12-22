import { loadEnvConfig } from "@next/env";
import fs from "fs";
import path from "path";

loadEnvConfig(process.cwd());

import { getCityConfig } from "../lib/cities";
import { loadPlaces } from "../lib/data";
import { DEFAULT_CITY_CENTER_LAT, DEFAULT_CITY_CENTER_LNG } from "../lib/env";
import {
  evaluateCandidates,
  normalizeDineoutCandidate,
  normalizeFoodCandidate,
} from "../lib/swiggy/match";
import { SwiggyMcpSession } from "../lib/swiggy/mcp";
import { getValidSwiggyAccessToken } from "../lib/swiggy/oauth";
import { redactSecrets } from "../lib/swiggy/protocol";
import type { Place, SwiggyCityCoverage, SwiggyMatch, SwiggySnapshotFile } from "../lib/types";

const SNAPSHOT_PATH = path.join(process.cwd(), "data", "processed", "swiggy-snapshot.json");

// Known Jamshedpur alternate-slug pairs to preserve existing live matches without extra calls
const SLUG_ALIASES: Record<string, string> = {
  "the-chocolate-room": "chocolate-room",
  "dasaprakash": "dasprakash",
  "chhappan-bhog": "chappan-bhog",
  "aaoka-cafe": "aaoka",
  "pind-balluchi-pnm": "pind-balluchi",
  "shiv-shambhu": "shiv-shambu",
};

function refuseInProduction() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV)) {
    console.error("REFUSED: local-only script.");
    process.exit(1);
  }
}

async function main() {
  refuseInProduction();

  const places = loadPlaces();
  const snap: SwiggySnapshotFile = fs.existsSync(SNAPSHOT_PATH)
    ? (JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf-8")) as SwiggySnapshotFile)
    : { generatedAt: new Date().toISOString(), source: "snapshot", places: {} };

  // Copy alias matches first so we don't duplicate existing JSR live lookups
  let aliasCopied = 0;
  for (const [newId, oldId] of Object.entries(SLUG_ALIASES)) {
    if (!snap.places[newId] && snap.places[oldId]) {
      snap.places[newId] = structuredClone(snap.places[oldId]!);
      aliasCopied++;
    }
  }

  const targets = places.filter((p) => {
    if (snap.places[p.id]) return false;
    const isJsr = (p.city || "Jamshedpur") === "Jamshedpur";
    return isJsr || p.mentions >= 3;
  });

  console.log("=== FEXI Map — Swiggy Match for New Multi-City Additions ===");
  console.log(`  Existing entries preserved : ${Object.keys(snap.places).length} (copied ${aliasCopied} JSR slug aliases)`);
  console.log(`  New targets selected       : ${targets.length} (all new JSR + top 3+-mention other-city spots)`);
  console.log(`  Estimated max calls        : ~${targets.length * 2} (Food + Dineout, cached, skipping menus)`);

  if (targets.length === 0) {
    console.log("Nothing new to match.");
    return;
  }

  const token = await getValidSwiggyAccessToken();
  if (!token) {
    console.error("No valid Swiggy OAuth token found in data/private/swiggy-tokens.json.");
    process.exit(1);
  }

  const nowIso = new Date().toISOString();
  const pendingMatches = new Map<string, SwiggyMatch>();
  for (const p of targets) {
    pendingMatches.set(p.id, {
      food: false,
      dineout: false,
      checkedAt: nowIso,
      source: "snapshot",
    });
  }

  let liveCalls = 0;
  let cacheHits = 0;
  const foodAttempted = new Set<string>();
  const dineAttempted = new Set<string>();

  // 1. FOOD session
  console.log("\n[1/2] Connecting to Swiggy Food MCP...");
  const foodSession = new SwiggyMcpSession("food", token, true);
  try {
    await foodSession.connect();
    let idx = 0;
    for (const place of targets) {
      idx++;
      const hasOwnCoords = Number.isFinite(place.lat) && Number.isFinite(place.lng);
      const cityCfg = getCityConfig(place.city);
      const lat = hasOwnCoords ? place.lat : (cityCfg?.centerLat ?? DEFAULT_CITY_CENTER_LAT);
      const lng = hasOwnCoords ? place.lng : (cityCfg?.centerLng ?? DEFAULT_CITY_CENTER_LNG);
      const entry = pendingMatches.get(place.id)!;

      try {
        const res = await foodSession.searchRestaurants(place.name, lat, lng);
        foodAttempted.add(place.id);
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
        }
      } catch (err) {
        console.warn(`  [Food] ${place.name} (${place.city}): ${redactSecrets(String(err))}`);
        if (String(err).includes("5 consecutive")) {
          console.warn("  [Food] Circuit breaker hit — stopping Food pass cleanly.");
          break;
        }
      }
      if (idx % 10 === 0 || idx === targets.length) {
        process.stdout.write(`\r  Food progress: ${idx}/${targets.length}`);
      }
    }
    process.stdout.write("\n");
    liveCalls += foodSession.liveCalls;
    cacheHits += foodSession.cacheHits;
  } finally {
    await foodSession.close();
  }

  // 2. DINEOUT session
  console.log("\n[2/2] Connecting to Swiggy Dineout MCP...");
  const dineSession = new SwiggyMcpSession("dineout", token, true);
  try {
    await dineSession.connect();
    let idx = 0;
    for (const place of targets) {
      idx++;
      const hasOwnCoords = Number.isFinite(place.lat) && Number.isFinite(place.lng);
      const cityCfg = getCityConfig(place.city);
      const lat = hasOwnCoords ? place.lat : (cityCfg?.centerLat ?? DEFAULT_CITY_CENTER_LAT);
      const lng = hasOwnCoords ? place.lng : (cityCfg?.centerLng ?? DEFAULT_CITY_CENTER_LNG);
      const entry = pendingMatches.get(place.id)!;

      try {
        const res = await dineSession.searchRestaurantsDineout(place.name, lat, lng, 10);
        dineAttempted.add(place.id);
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
        }
      } catch (err) {
        console.warn(`  [Dineout] ${place.name} (${place.city}): ${redactSecrets(String(err))}`);
        if (String(err).includes("5 consecutive")) {
          console.warn("  [Dineout] Circuit breaker hit — stopping Dineout pass cleanly.");
          break;
        }
      }
      if (idx % 10 === 0 || idx === targets.length) {
        process.stdout.write(`\r  Dineout progress: ${idx}/${targets.length}`);
      }
    }
    process.stdout.write("\n");
    liveCalls += dineSession.liveCalls;
    cacheHits += dineSession.cacheHits;
  } finally {
    await dineSession.close();
  }

  // Merge ONLY targets where at least one server responded (never record false notOnSwiggy on circuit break!)
  let added = 0;
  let newMatched = 0;
  for (const place of targets) {
    if (!foodAttempted.has(place.id) && !dineAttempted.has(place.id)) continue;
    const entry = pendingMatches.get(place.id)!;
    if (!entry.food && !entry.dineout && foodAttempted.has(place.id) && dineAttempted.has(place.id)) {
      entry.notOnSwiggy = true;
    }
    if (entry.food || entry.dineout) newMatched++;
    snap.places[place.id] = {
      match: entry,
      swiggyRating: entry.rating,
    };
    added++;
  }

  // Recompute coverage strictly over checked places per city
  const covMap = new Map<string, SwiggyCityCoverage>();
  for (const p of places) {
    const entry = snap.places[p.id];
    if (!entry) continue;
    const city = p.city || "Jamshedpur";
    let c = covMap.get(city);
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
      covMap.set(city, c);
    }
    c.placesChecked++;
    if (entry.match.food) c.matchedFood++;
    if (entry.match.dineout) c.matchedDineout++;
    if (entry.match.food || entry.match.dineout) c.matchedEither++;
    if (entry.match.notOnSwiggy) c.notOnSwiggy++;
  }

  snap.generatedAt = nowIso;
  snap.coverage = Array.from(covMap.values()).sort((a, b) => b.placesChecked - a.placesChecked);

  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(snap, null, 2), "utf-8");

  console.log(`\n=== Merged Additions Summary ===`);
  console.log(`  Newly checked : ${added}/${targets.length} (matched: ${newMatched})`);
  console.log(`  MCP calls     : ${liveCalls} live, ${cacheHits} cache hits`);
  console.log("\nCity         | Checked | Food | Dineout | Either | Not on Swiggy");
  console.log("-------------|---------|------|---------|--------|--------------");
  for (const c of snap.coverage) {
    console.log(
      `${c.city.padEnd(12)} | ${String(c.placesChecked).padStart(7)} | ${String(c.matchedFood).padStart(4)} | ${String(c.matchedDineout).padStart(7)} | ${String(c.matchedEither).padStart(6)} | ${String(c.notOnSwiggy).padStart(13)}`,
    );
  }
}

main().catch((err) => {
  console.error("\n[Match Additions Failed]", redactSecrets(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
