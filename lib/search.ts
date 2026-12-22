import type { Dish, Place, PlaceCategory } from "./types";

export interface MapBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface SearchFilters {
  query: string;
  city?: string; // "all" or city name
  category: PlaceCategory | "all";
  area: string; // "all" or area name
  vegOnly: boolean;
  swiggyFood: boolean;
  swiggyDineout: boolean;
  notOnSwiggy: boolean;
  groupFavourite: boolean;
  minMentions: number;
  searchThisArea: boolean;
  bounds: MapBounds | null;
}

export interface RankedPlace {
  place: Place;
  matchedDish?: Dish;
  score: number;
}

export function filterAndRankPlaces(places: Place[], filters: SearchFilters): RankedPlace[] {
  const q = filters.query.trim().toLowerCase();
  const ranked: RankedPlace[] = [];

  for (const place of places) {
    if (filters.city && filters.city !== "all" && (place.city ?? "Jamshedpur").toLowerCase() !== filters.city.toLowerCase()) {
      continue;
    }
    if (filters.category !== "all" && place.category !== filters.category) continue;
    if (filters.area !== "all" && (place.area ?? "").toLowerCase() !== filters.area.toLowerCase()) {
      continue;
    }
    if (filters.groupFavourite && !place.groupFavourite) continue;
    if (place.mentions < filters.minMentions) continue;
    if (filters.swiggyFood && !place.swiggy?.food) continue;
    if (filters.swiggyDineout && !place.swiggy?.dineout) continue;
    if (filters.notOnSwiggy && !place.swiggy?.notOnSwiggy) continue;

    if (filters.vegOnly) {
      const hasVegDish = place.dishes.some((d) => d.veg === "veg");
      const hasNonVegOnly = place.dishes.length > 0 && place.dishes.every((d) => d.veg === "non_veg");
      const vegCuisine = (place.cuisine ?? []).some((c) => /veg/i.test(c));
      if (!hasVegDish && !vegCuisine && hasNonVegOnly) continue;
      if (!hasVegDish && !vegCuisine && place.dishes.length === 0) continue;
    }

    if (filters.searchThisArea && filters.bounds) {
      const b = filters.bounds;
      if (
        place.lng < b.west ||
        place.lng > b.east ||
        place.lat < b.south ||
        place.lat > b.north
      ) {
        continue;
      }
    }

    if (!q) {
      ranked.push({
        place,
        score: place.mentions * 10 + place.sentiment.pos,
      });
      continue;
    }

    // Dish match scoring (if searching "biryani", rank places by that dish's mentions!)
    const matchingDishes = place.dishes.filter((d) => d.name.toLowerCase().includes(q));
    const bestDish = matchingDishes.sort(
      (a, b) => b.mentions - a.mentions || b.sentiment.pos - a.sentiment.pos,
    )[0];

    const nameMatch = place.name.toLowerCase().includes(q);
    const cityMatch = (place.city ?? "").toLowerCase().includes(q);
    const areaMatch = (place.area ?? "").toLowerCase().includes(q);
    const cuisineMatch = (place.cuisine ?? []).some((c) => c.toLowerCase().includes(q));
    const categoryMatch = place.category.replace("_", " ").includes(q);
    const reviewMatch = place.reviews.some((r) => r.text.toLowerCase().includes(q));

    if (!bestDish && !nameMatch && !cityMatch && !areaMatch && !cuisineMatch && !categoryMatch && !reviewMatch) {
      continue;
    }

    let score = 0;
    if (bestDish) {
      // Rank primarily by matched dish mentions so searching "biryani" ranks by dish mentions
      score += 10_000 + bestDish.mentions * 1_000 + bestDish.sentiment.pos * 100;
      if (nameMatch) score += 20;
    } else if (nameMatch) {
      score += place.name.toLowerCase().startsWith(q) ? 500 : 300;
    }
    if (areaMatch || cuisineMatch) score += 120;
    if (categoryMatch) score += 80;
    if (reviewMatch) score += 50;
    score += place.mentions;

    ranked.push({ place, matchedDish: bestDish, score });
  }

  return ranked.sort(
    (a, b) => b.score - a.score || b.place.mentions - a.place.mentions || a.place.name.localeCompare(b.place.name),
  );
}
