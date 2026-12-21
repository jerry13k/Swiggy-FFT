import type { Place, SwiggyMode } from "../types";
import { liveSwiggyAdapter } from "./mcp";
import { mockSwiggyAdapter } from "./mock";
import { snapshotSwiggyAdapter } from "./snapshot";
import type { SwiggyAdapter } from "./types";

export { SWIGGY_MCP_DOC_INFO } from "./types";

export function getSwiggyAdapter(mode: SwiggyMode): SwiggyAdapter {
  switch (mode) {
    case "snapshot":
      return snapshotSwiggyAdapter;
    case "live":
      return liveSwiggyAdapter;
    case "mock":
    default:
      return mockSwiggyAdapter;
  }
}

export async function enrichPlacesWithSwiggy(places: Place[], mode: SwiggyMode): Promise<Place[]> {
  const adapter = getSwiggyAdapter(mode);
  if (mode === "mock") {
    const match = await adapter.matchPlace(places[0] ?? ({} as Place));
    return places.map((p) => ({ ...p, swiggy: match }));
  }

  return Promise.all(
    places.map(async (p) => {
      try {
        const match = await adapter.matchPlace(p);
        const prices = await adapter.getDishPrices(p);
        const rating = adapter.getRating ? await adapter.getRating(p) : undefined;
        const dishes = Object.keys(prices).length
          ? p.dishes.map((d) => ({
              ...d,
              price: prices[d.name.toLowerCase()] ?? d.price,
            }))
          : p.dishes;

        return {
          ...p,
          dishes,
          swiggy: match,
          swiggyRating: rating ?? p.swiggyRating,
        };
      } catch {
        return {
          ...p,
          swiggy: { food: false, dineout: false, checkedAt: "", source: "mock" as const },
        };
      }
    }),
  );
}
