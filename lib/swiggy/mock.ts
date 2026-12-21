import type { Place, SwiggyMatch } from "../types";
import type { SwiggyAdapter } from "./types";

/**
 * Mock adapter — deliberately does NOT fabricate availability, prices, or URLs.
 * Signals neutral "not connected (demo)" state to the UI.
 */
export const mockSwiggyAdapter: SwiggyAdapter = {
  mode: "mock",
  async matchPlace(_place: Place): Promise<SwiggyMatch> {
    return {
      food: false,
      dineout: false,
      checkedAt: "",
      source: "mock",
    };
  },
  async getDishPrices(_place: Place): Promise<Record<string, number>> {
    return {};
  },
};
