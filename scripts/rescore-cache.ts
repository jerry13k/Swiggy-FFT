import fs from "fs";
import path from "path";
import { loadAllChatPlaces } from "../lib/data";
import {
  evaluateCandidates,
  normalizeDineoutCandidate,
  normalizeFoodCandidate,
} from "../lib/swiggy/match";
import { SwiggyMcpSession } from "../lib/swiggy/mcp";
import type { SwiggyCityCoverage, SwiggyMatch, SwiggyReviewItem, SwiggySnapshotFile } from "../lib/types";

const SNAPSHOT_PATH = path.join(process.cwd(), "data", "processed", "swiggy-snapshot.json");
const REVIEW_PATH = path.join(process.cwd(), "data", "processed", "swiggy-review.json");

async function main() {
  const places = loadAllChatPlaces();
  const centerLat = 22.8046;
  const centerLng = 86.2029;
  const oldSnap = JSON.parse(fs.readFileSync(SNAPSHOT_PATH, "utf-8")) as SwiggySnapshotFile;
  const checkedAt = oldSnap.generatedAt;

  // Sessions with null token & no connect() — strictly cache-only (0 live calls!)
  const food = new SwiggyMcpSession("food", null, true);
  const dine = new SwiggyMcpSession("dineout", null, true);

  const cov: SwiggyCityCoverage = {
    city: "Jamshedpur",
    placesChecked: 0,
    matchedFood: 0,
    matchedDineout: 0,
    matchedEither: 0,
    notOnSwiggy: 0,
    ambiguous: 0,
  };
  const outPlaces: SwiggySnapshotFile["places"] = {};
  const ambiguous: SwiggyReviewItem[] = [];

  for (const p of places) {
    const entry: SwiggyMatch = { food: false, dineout: false, checkedAt, source: "snapshot" };
    try {
      const fRes = await food.searchRestaurants(p.name, centerLat, centerLng);
      const dec = evaluateCandidates(p, (fRes.restaurants ?? []).map(normalizeFoodCandidate), false);
      if (dec.status === "matched") {
        const b = dec.best.candidate;
        Object.assign(entry, {
          food: true,
          foodId: b.id,
          swiggyName: b.name,
          rating: b.rating,
          totalRatings: b.totalRatings,
          costForTwo: b.costForTwo,
          cuisines: b.cuisines,
          areaName: b.areaName,
          availability: b.availabilityStatus,
          matchScore: dec.best.score,
          matchReason: dec.best.reason,
        });
      } else if (dec.status === "ambiguous") {
        ambiguous.push({
          placeId: p.id,
          placeName: p.name,
          area: p.area,
          service: "food",
          topCandidates: dec.top3.map((s) => ({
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
          checkedAt,
        });
      }
    } catch {
      // cache miss -> skip without live call
    }

    try {
      const dRes = await dine.searchRestaurantsDineout(p.name, centerLat, centerLng, 10);
      const dec = evaluateCandidates(p, (dRes.restaurants ?? []).map(normalizeDineoutCandidate), false);
      if (dec.status === "matched") {
        const b = dec.best.candidate;
        entry.dineout = true;
        entry.dineoutId = b.id;
        if (!entry.swiggyName) entry.swiggyName = b.name;
        if (entry.rating === undefined) entry.rating = b.rating;
        if (!entry.totalRatings) entry.totalRatings = b.totalRatings;
        if (!entry.costForTwo) entry.costForTwo = b.costForTwo;
        if (!entry.cuisines?.length) entry.cuisines = b.cuisines;
        if (!entry.areaName) entry.areaName = b.areaName;
        entry.locality = b.locality;
        entry.offers = b.offers;
        entry.dealTitles = b.dealTitles;
        if (entry.matchScore === undefined || dec.best.score > entry.matchScore) {
          entry.matchScore = dec.best.score;
          entry.matchReason = dec.best.reason;
        }
      } else if (dec.status === "ambiguous") {
        ambiguous.push({
          placeId: p.id,
          placeName: p.name,
          area: p.area,
          service: "dineout",
          topCandidates: dec.top3.map((s) => ({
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
          checkedAt,
        });
      }
    } catch {
      // cache miss -> skip without live call
    }

    const isAmb = ambiguous.some((a) => a.placeId === p.id);
    if (!entry.food && !entry.dineout && !isAmb) entry.notOnSwiggy = true;
    cov.placesChecked++;
    if (entry.food) cov.matchedFood++;
    if (entry.dineout) cov.matchedDineout++;
    if (entry.food || entry.dineout) cov.matchedEither++;
    if (entry.notOnSwiggy) cov.notOnSwiggy++;
    if (isAmb && !entry.food && !entry.dineout) cov.ambiguous++;

    outPlaces[p.id] = { match: entry, swiggyRating: entry.rating };
  }

  fs.writeFileSync(
    SNAPSHOT_PATH,
    JSON.stringify({ generatedAt: checkedAt, source: "snapshot", coverage: [cov], places: outPlaces }, null, 2),
  );
  fs.writeFileSync(REVIEW_PATH, JSON.stringify(ambiguous, null, 2));
  console.log("COVERAGE:", cov);
  console.log("SHALIGRAM_SWEETS:", JSON.stringify(outPlaces["shaligram-sweets"]?.match));
  console.log("CACHE_HITS:", food.cacheHits + dine.cacheHits, "LIVE_CALLS:", food.liveCalls + dine.liveCalls);
}

main();
