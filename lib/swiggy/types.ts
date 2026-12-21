import type { Place, SwiggyMatch } from "../types";

export interface SwiggyAdapter {
  readonly mode: "mock" | "snapshot" | "live";
  matchPlace(place: Place): Promise<SwiggyMatch>;
  getDishPrices(place: Place): Promise<Record<string, number>>;
  getRating?(place: Place): Promise<number | undefined>;
}

export const SWIGGY_MCP_DOC_INFO = {
  docsUrl: "https://mcp.swiggy.com/builders/docs/",
  servers: [
    {
      name: "Swiggy Food MCP",
      endpoint: "https://mcp.swiggy.com/food",
      purpose: "Search restaurants by coordinates, inspect menus, and verify dish matches & live prices.",
      tools: ["search_restaurants", "search_menu", "get_restaurant_menu"],
    },
    {
      name: "Swiggy Dineout MCP",
      endpoint: "https://mcp.swiggy.com/dineout",
      purpose: "Check table-booking availability, offers, deals, and restaurant details.",
      tools: ["search_restaurants_dineout", "get_restaurant_details", "get_available_slots", "book_table"],
    },
  ],
} as const;
