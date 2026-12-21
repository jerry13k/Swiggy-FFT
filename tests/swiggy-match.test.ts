import { describe, expect, it, vi } from "vitest";
import {
  evaluateCandidates,
  matchDishToMenuItem,
  normalizeForSwiggy,
  scoreSwiggyCandidate,
  type NormalizedSwiggyCandidate,
} from "@/lib/swiggy/match";
import { readToolData, redactSecrets } from "@/lib/swiggy/protocol";
import { SwiggyMcpSession } from "@/lib/swiggy/mcp";
import type { Place } from "@/lib/types";
import fs from "fs";
import path from "path";
import crypto from "crypto";

// --- SYNTHETIC TEST FIXTURES (never shipped in app) ---
const syntheticPlace: Place = {
  id: "synthetic-example-cafe",
  name: "The Example Cafe",
  area: "Bistupur",
  category: "cafe",
  lat: 22.801,
  lng: 86.185,
  address: "Synthetic Address, Bistupur",
  mentions: 4,
  memberCount: 3,
  sentiment: { pos: 3, neu: 1, neg: 0 },
  lastMentioned: "2026-10-01",
  groupFavourite: true,
  dishes: [
    { name: "Arrabiata Pasta", veg: "veg", mentions: 2, sentiment: { pos: 2, neu: 0, neg: 0 } },
  ],
  reviews: [],
  locationSource: "nominatim",
};

describe("Swiggy name normalisation", () => {
  it("strips generic words like the, cafe, restaurant", () => {
    expect(normalizeForSwiggy("The Example Cafe & Restaurant")).toBe("example");
    expect(normalizeForSwiggy("Example Coffee Lounge")).toBe("example");
  });
});

describe("Swiggy candidate scoring & thresholds", () => {
  it("accepts a strong match above threshold", () => {
    const cand: NormalizedSwiggyCandidate = {
      service: "food",
      id: "syn_1",
      name: "Example Cafe",
      cuisines: ["Cafe", "Pasta", "Italian"],
      areaName: "Bistupur",
      distanceKm: 0.6,
      rating: 4.3,
    };
    const res = evaluateCandidates(syntheticPlace, [cand], true);
    expect(res.status).toBe("matched");
    if (res.status === "matched") {
      expect(res.best.candidate.id).toBe("syn_1");
      expect(res.best.score).toBeGreaterThanOrEqual(0.72);
    }
  });

  it("sends mid-score candidates to ambiguous review", () => {
    const cand: NormalizedSwiggyCandidate = {
      service: "food",
      id: "syn_2",
      name: "Example Kitchen Express",
      cuisines: ["Fast Food"],
      areaName: "Sakchi",
      distanceKm: 2.2,
    };
    const scored = scoreSwiggyCandidate(syntheticPlace, cand, true);
    expect(scored.score).toBeGreaterThanOrEqual(0.48);
    expect(scored.score).toBeLessThan(0.72);
    const res = evaluateCandidates(syntheticPlace, [cand], true);
    expect(res.status).toBe("ambiguous");
  });

  it("rejects candidates farther than 3 km when place coordinates are known", () => {
    const farCand: NormalizedSwiggyCandidate = {
      service: "food",
      id: "syn_far",
      name: "Example Cafe",
      cuisines: ["Cafe", "Italian"],
      areaName: "Bistupur",
      distanceKm: 4.5,
    };
    const scored = scoreSwiggyCandidate(syntheticPlace, farCand, true);
    expect(scored.rejectedByDistance).toBe(true);
    expect(scored.score).toBe(0);
    expect(evaluateCandidates(syntheticPlace, [farCand], true).status).toBe("not_found");
  });

  it("returns not_found cleanly when API returns no results", () => {
    expect(evaluateCandidates(syntheticPlace, [], true)).toEqual({
      status: "not_found",
      top3: [],
    });
  });

  it("fuzzy matches canonical chat dish names to menu items", () => {
    const match = matchDishToMenuItem("Arrabiata Pasta", [
      { name: "Penne Arrabiata Pasta (Veg)", price: 249, isVeg: true, menu_item_id: "item_1", inStock: 1 },
      { name: "Cold Coffee", price: 149, isVeg: true, menu_item_id: "item_2", inStock: 1 },
    ]);
    expect(match?.item.menu_item_id).toBe("item_1");
  });
});

describe("Swiggy protocol reader & secret redaction", () => {
  it("prefers structuredContent and falls back to JSON envelope in content", () => {
    const withStructured = readToolData<{ ok: boolean }>({
      structuredContent: { ok: true },
      content: [{ type: "text", text: "Human prose summary" }],
    });
    expect(withStructured).toEqual({ ok: true });

    const withEnvelope = readToolData<{ restaurants: string[] }>({
      content: [
        { type: "text", text: JSON.stringify({ success: true, data: { restaurants: ["A"] } }) },
      ],
    });
    expect(withEnvelope).toEqual({ restaurants: ["A"] });
  });

  it("never leaks JWTs or bearer tokens in redacted logs", () => {
    const fakeJwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.signature1234567890";
    const redacted = redactSecrets(`Failed with Authorization: Bearer ${fakeJwt}`);
    expect(redacted).not.toContain(fakeJwt);
    expect(redacted).toContain("[REDACTED]");
  });

  it("cache hit makes zero network calls", async () => {
    const server = "food" as const;
    const toolName = "search_restaurants";
    const args = { query: "SYNTHETIC_CACHE_TEST_ITEM", latitude: 22.8, longitude: 86.2 };
    const hash = crypto
      .createHash("sha256")
      .update(JSON.stringify({ server, toolName, args }))
      .digest("hex");
    const cacheDir = path.join(process.cwd(), "data", "cache", "swiggy", server);
    const cacheFile = path.join(cacheDir, `${toolName}-${hash.slice(0, 20)}.json`);
    fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify({ restaurants: [] }), "utf-8");

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const session = new SwiggyMcpSession(server, null, true);
      const data = await session.searchRestaurants(args.query, args.latitude, args.longitude);
      expect(data).toEqual({ restaurants: [] });
      expect(session.cacheHits).toBe(1);
      expect(session.liveCalls).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      if (fs.existsSync(cacheFile)) fs.unlinkSync(cacheFile);
    }
  });
});
