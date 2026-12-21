import { levenshtein } from "../slug";
import type { Place, SwiggyDineoutOffer } from "../types";
import type { SwiggyDineoutRestaurant, SwiggyFoodRestaurant, SwiggyMenuItem } from "./protocol";

export const MATCH_ACCEPT_THRESHOLD = 0.72;
export const MATCH_REVIEW_THRESHOLD = 0.48;
export const MAX_DISTANCE_KM = 3;

const NOISE_WORDS = new Set([
  "the",
  "restaurant",
  "restaurants",
  "cafe",
  "coffee",
  "restro",
  "bar",
  "pub",
  "lounge",
  "bistro",
  "kitchen",
  "hotel",
  "house",
  "sweets",
  "sweet",
  "shop",
  "and",
  "by",
  "in",
  "jamshedpur",
  "jsr",
  "india",
]);

/**
 * Normalise a restaurant name for Swiggy candidate matching.
 * Strips diacritics, punctuation, and generic words like "restaurant", "cafe", "the".
 */
export function normalizeForSwiggy(input: string): string {
  const tokens = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`&]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 0 && !NOISE_WORDS.has(t));

  if (tokens.length > 0) return tokens.join(" ");
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeNameScore(placeName: string, candidateName: string): number {
  const a = normalizeForSwiggy(placeName);
  const b = normalizeForSwiggy(candidateName);
  if (!a || !b) return 0;
  if (a === b) return 1;

  const aCompact = a.replace(/\s+/g, "");
  const bCompact = b.replace(/\s+/g, "");
  if (aCompact === bCompact) return 0.98;

  const maxLen = Math.max(aCompact.length, bCompact.length);
  const levRatio = maxLen > 0 ? 1 - levenshtein(aCompact, bCompact) / maxLen : 0;

  const aTokens = new Set(a.split(" ").filter((t) => t.length >= 2));
  const bTokens = new Set(b.split(" ").filter((t) => t.length >= 2));
  let inter = 0;
  for (const t of aTokens) if (bTokens.has(t)) inter++;
  const union = new Set([...aTokens, ...bTokens]).size;
  const jaccard = union > 0 ? inter / union : 0;

  let contains = 0;
  if (aCompact.length >= 4 && bCompact.length >= 4) {
    if (bCompact.includes(aCompact) || aCompact.includes(bCompact)) {
      const ratio = Math.min(aCompact.length, bCompact.length) / Math.max(aCompact.length, bCompact.length);
      contains = 0.65 + 0.3 * ratio;
    }
  }

  return Math.max(levRatio, jaccard * 0.92, contains);
}

/**
 * Parse distance in km from either numeric Food `distanceKm` or Dineout string (`"1.2 km"`, `"850 m"`).
 */
export function parseDistanceKm(raw: number | string | undefined): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw !== "string") return undefined;
  const s = raw.trim().toLowerCase();
  const kmMatch = /([\d.]+)\s*km/.exec(s);
  if (kmMatch && kmMatch[1]) {
    const val = Number(kmMatch[1]);
    return Number.isFinite(val) ? val : undefined;
  }
  const mMatch = /([\d.]+)\s*m\b/.exec(s);
  if (mMatch && mMatch[1]) {
    const val = Number(mMatch[1]) / 1000;
    return Number.isFinite(val) ? val : undefined;
  }
  return undefined;
}

function areaOverlapScore(placeArea: string | undefined, candArea: string | undefined): number {
  if (!placeArea || !candArea) return 0;
  const a = placeArea.toLowerCase().trim();
  const b = candArea.toLowerCase().trim();
  if (!a || !b) return 0;
  if (a === b || b.includes(a) || a.includes(b)) return 1;
  const aWords = new Set(a.split(/[\s,]+/).filter((w) => w.length >= 3));
  const bWords = new Set(b.split(/[\s,]+/).filter((w) => w.length >= 3));
  let hit = 0;
  for (const w of aWords) if (bWords.has(w)) hit++;
  return aWords.size > 0 ? hit / aWords.size : 0;
}

function cuisineDishOverlapScore(place: Place, cuisines: string[]): number {
  if (cuisines.length === 0) return 0;
  const placeHints = [
    ...place.dishes.map((d) => d.name),
    ...(place.cuisine ?? []),
    place.category.replace("_", " "),
  ]
    .join(" ")
    .toLowerCase();

  let hits = 0;
  for (const c of cuisines) {
    const words = c.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    if (words.some((w) => placeHints.includes(w))) hits++;
  }
  return Math.min(1, hits / Math.min(2, cuisines.length));
}

export interface NormalizedSwiggyCandidate {
  service: "food" | "dineout";
  id: string;
  name: string;
  cuisines: string[];
  areaName?: string;
  locality?: string;
  distanceKm?: number;
  rating?: number;
  totalRatings?: string;
  costForTwo?: string;
  availabilityStatus?: string;
  offers?: SwiggyDineoutOffer[];
  dealTitles?: string[];
  rawUrl?: string;
}

export function normalizeFoodCandidate(r: SwiggyFoodRestaurant): NormalizedSwiggyCandidate {
  return {
    service: "food",
    id: r.id ?? "",
    name: r.name,
    cuisines: r.cuisines ?? [],
    areaName: r.areaName,
    distanceKm: parseDistanceKm(r.distanceKm),
    rating: r.avgRating,
    totalRatings: r.totalRatings,
    costForTwo: r.costForTwo,
    availabilityStatus: r.availabilityStatus,
  };
}

export function normalizeDineoutCandidate(r: SwiggyDineoutRestaurant): NormalizedSwiggyCandidate {
  const parsedRating = r.rating?.value ? Number(r.rating.value) : undefined;
  return {
    service: "dineout",
    id: r.id,
    name: r.name,
    cuisines: r.cuisine ?? [],
    areaName: r.area,
    locality: r.locality,
    distanceKm: parseDistanceKm(r.distance),
    rating: parsedRating !== undefined && Number.isFinite(parsedRating) ? parsedRating : undefined,
    totalRatings: r.rating?.count !== undefined ? String(r.rating.count) : undefined,
    costForTwo: r.costForTwo,
    offers: r.offers?.map((o) => ({ title: o.offerTitle, description: o.offerDescription })),
    dealTitles: r.availableDeals?.map((d) => d.dealTitle).filter(Boolean),
  };
}

export interface ScoredCandidate {
  candidate: NormalizedSwiggyCandidate;
  score: number;
  nameScore: number;
  areaScore: number;
  distanceScore: number;
  cuisineScore: number;
  rejectedByDistance: boolean;
  reason: string;
}

export function scoreSwiggyCandidate(
  place: Place,
  candidate: NormalizedSwiggyCandidate,
  hasOwnCoords = true,
): ScoredCandidate {
  const nameScore = computeNameScore(place.name, candidate.name);
  const candAreaText = [candidate.areaName, candidate.locality].filter(Boolean).join(" ");
  const areaScore = areaOverlapScore(place.area, candAreaText);
  const cuisineScore = cuisineDishOverlapScore(place, candidate.cuisines);

  const rejectedByDistance =
    hasOwnCoords &&
    candidate.distanceKm !== undefined &&
    candidate.distanceKm > MAX_DISTANCE_KM;

  let distanceScore = 0;
  if (candidate.distanceKm !== undefined) {
    if (candidate.distanceKm <= 0.5) distanceScore = 1;
    else if (candidate.distanceKm <= 1.5) distanceScore = 0.8;
    else if (candidate.distanceKm <= MAX_DISTANCE_KM) distanceScore = 0.55;
    else distanceScore = 0;
  }

  // Dynamically weight ONLY available signals so an exact name match (1.00)
  // isn't unfairly capped below 0.72 when the chat gave no areaHint or cuisine list.
  let weightedSum = nameScore * 0.62;
  let totalWeight = 0.62;

  if (place.area && candAreaText) {
    weightedSum += areaScore * 0.16;
    totalWeight += 0.16;
  }
  if (candidate.distanceKm !== undefined) {
    weightedSum += distanceScore * 0.12;
    totalWeight += 0.12;
  }
  if (place.dishes.length > 0 || (place.cuisine && place.cuisine.length > 0)) {
    weightedSum += cuisineScore * 0.10;
    totalWeight += 0.10;
  }

  const rawScore = totalWeight > 0 ? weightedSum / totalWeight : 0;

  // Reject weak name matches even if area/distance/cuisine happen to match
  // (e.g. prevents "Arabian Shawarma" from falsely matching "Faasos - Wraps, Rolls & Shawarma")
  const finalScore = rejectedByDistance
    ? 0
    : nameScore < 0.55
      ? Math.min(rawScore, 0.44)
      : Math.min(1, Number(rawScore.toFixed(3)));

  const reasons: string[] = [`name=${nameScore.toFixed(2)}`];
  if (place.area && candAreaText) reasons.push(`area=${areaScore.toFixed(2)}`);
  if (candidate.distanceKm !== undefined) reasons.push(`dist=${candidate.distanceKm.toFixed(2)}km`);
  if (cuisineScore > 0) reasons.push(`cuisine=${cuisineScore.toFixed(2)}`);
  if (rejectedByDistance) reasons.push(`REJECTED (> ${MAX_DISTANCE_KM}km)`);

  return {
    candidate,
    score: finalScore,
    nameScore,
    areaScore,
    distanceScore,
    cuisineScore,
    rejectedByDistance,
    reason: reasons.join(", "),
  };
}

export type MatchDecision =
  | { status: "matched"; best: ScoredCandidate; top3: ScoredCandidate[] }
  | { status: "ambiguous"; best: ScoredCandidate; top3: ScoredCandidate[] }
  | { status: "not_found"; top3: ScoredCandidate[] };

export function evaluateCandidates(
  place: Place,
  candidates: NormalizedSwiggyCandidate[],
  hasOwnCoords = true,
): MatchDecision {
  if (candidates.length === 0) {
    return { status: "not_found", top3: [] };
  }

  const scored = candidates
    .map((c) => scoreSwiggyCandidate(place, c, hasOwnCoords))
    .sort((a, b) => b.score - a.score);

  const top3 = scored.slice(0, 3);
  const best = scored[0]!;

  if (!best.rejectedByDistance && best.score >= MATCH_ACCEPT_THRESHOLD && best.candidate.id) {
    return { status: "matched", best, top3 };
  }

  if (!best.rejectedByDistance && best.score >= MATCH_REVIEW_THRESHOLD && best.candidate.id) {
    return { status: "ambiguous", best, top3 };
  }

  return { status: "not_found", top3 };
}

/**
 * Fuzzy-match a canonical chat dish name against Swiggy menu items.
 */
export function matchDishToMenuItem(
  canonicalDishName: string,
  items: SwiggyMenuItem[],
): { item: SwiggyMenuItem; score: number } | null {
  const target = canonicalDishName.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!target || items.length === 0) return null;

  let best: { item: SwiggyMenuItem; score: number } | null = null;
  const targetTokens = new Set(target.split(" ").filter((t) => t.length >= 2));

  for (const item of items) {
    const name = item.name.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    if (!name) continue;
    let score = 0;
    if (name === target) score = 1;
    else if (name.includes(target) || target.includes(name)) score = 0.85;
    else {
      const itemTokens = new Set(name.split(" ").filter((t) => t.length >= 2));
      let inter = 0;
      for (const t of targetTokens) if (itemTokens.has(t)) inter++;
      const union = new Set([...targetTokens, ...itemTokens]).size;
      const jaccard = union > 0 ? inter / union : 0;
      const maxLen = Math.max(target.length, name.length);
      const lev = maxLen > 0 ? 1 - levenshtein(target, name) / maxLen : 0;
      score = Math.max(jaccard, lev * 0.9);
    }

    if (score >= 0.55 && (!best || score > best.score)) {
      best = { item, score };
    }
  }

  return best;
}
