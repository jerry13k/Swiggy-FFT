import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/**
 * Exact robust result reader from Swiggy Builders docs (build/read-tool-results.md):
 * 1. Throws on failed call (isError or success===false with error object).
 * 2. Returns structuredContent when present and non-empty.
 * 3. Falls back to JSON envelope in first text content block (for Dineout/Scenes).
 */
export function readToolData<T = Record<string, unknown>>(result: CallToolResult): T {
  const structured = result.structuredContent as Record<string, unknown> | undefined;
  const block = result.content?.find((b) => b.type === "text");
  const text = block && block.type === "text" ? block.text : undefined;

  let envelope: Record<string, unknown> | undefined;
  try {
    envelope = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
  } catch {
    // Prose summary — not machine-readable.
  }

  const failed = (p: Record<string, unknown> | undefined) =>
    p?.success === false && p?.error != null;

  if (result.isError || failed(structured) || failed(envelope)) {
    const rawErr = structured?.error ?? envelope?.error;
    const msg =
      typeof rawErr === "object" && rawErr !== null && "message" in rawErr
        ? String((rawErr as { message: unknown }).message)
        : typeof rawErr === "string"
          ? rawErr
          : text ?? "Swiggy MCP tool call failed";
    throw new Error(redactSecrets(msg));
  }

  if (structured && Object.keys(structured).length > 0) {
    return structured as T;
  }

  if (envelope && typeof envelope === "object") {
    const { success: _s, message: _m, data, ...siblings } = envelope;
    if (data === undefined) return siblings as T;
    if (data && typeof data === "object" && !Array.isArray(data)) {
      return { ...siblings, ...(data as Record<string, unknown>) } as T;
    }
    return data as T;
  }

  throw new Error("Tool result has no machine-readable payload");
}

/**
 * Redact JWTs, Bearer tokens, and long opaque token strings from logs and errors.
 */
export function redactSecrets(input: string, extraSecrets: string[] = []): string {
  let out = input
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[REDACTED_JWT]");

  for (const s of extraSecrets) {
    if (s && s.length >= 6) {
      out = out.split(s).join("[REDACTED]");
    }
  }
  return out;
}

// --- Exact schemas from Swiggy Builders Club Reference Docs ---

export interface SwiggyFoodRestaurant {
  id?: string;
  name: string;
  cuisines: string[];
  avgRating?: number;
  totalRatings?: string;
  costForTwo?: string;
  areaName?: string;
  distanceKm?: number;
  deliveryTimeMinutes?: number;
  deliveryTimeRange?: string;
  veg?: boolean;
  offer?: string;
  imageUrl?: string;
  availabilityStatus?: string; // "OPEN" | "CLOSED" | "UNAVAILABLE"
  nextOpenTime?: string;
}

export interface SwiggyFoodSearchResponse {
  restaurants?: SwiggyFoodRestaurant[];
  dishes?: Array<{
    id?: string;
    name: string;
    price?: number;
    isVeg?: boolean;
    restaurantId?: string;
    restaurantName?: string;
    inStock?: boolean;
  }>;
  nextOffset?: string | number;
  query?: string;
  totalRestaurants?: number;
  hasMore?: boolean;
}

export interface SwiggyMenuItem {
  name: string;
  price?: number;
  isVeg?: boolean;
  menu_item_id?: string;
  id?: string; // present on get_restaurant_menu items
  inStock?: number;
  restaurant_id?: string;
  restaurant_name?: string;
}

export interface SwiggySearchMenuResponse {
  items?: SwiggyMenuItem[];
  query?: string;
  restaurantIdOfAddedItem?: string;
  totalItems?: number;
  hasMore?: boolean;
  nextOffset?: number;
}

export interface SwiggyGetRestaurantMenuCategory {
  title: string;
  items?: SwiggyMenuItem[];
  subcategories?: SwiggyGetRestaurantMenuCategory[];
}

export interface SwiggyGetRestaurantMenuResponse {
  categories?: SwiggyGetRestaurantMenuCategory[];
  totalCategories?: number;
  page?: number;
  pageSize?: number;
  hasMore?: boolean;
}

export interface SwiggyDineoutRestaurant {
  id: string;
  name: string;
  cuisine: string[];
  locality: string;
  area: string;
  rating?: { value?: string; count?: number };
  costForTwo?: string;
  imageUrl?: string;
  distance?: string;
  highlights?: string[];
  offers?: Array<{ offerTitle: string; offerDescription?: string }>;
  bankOffers?: Array<{ offerTitle: string }>;
  vendorHighlights?: Array<{ type: string; text: string }>;
  availableDeals?: Array<{ dealTitle: string; ticketId?: number }>;
}

export interface SwiggyDineoutSearchResponse {
  restaurants?: SwiggyDineoutRestaurant[];
  latitude?: number;
  longitude?: number;
  total?: number;
  offset?: number;
  nextOffset?: number;
}

export interface SwiggyDineoutDetailsResponse {
  data?: {
    restaurantId?: string;
    restaurant?: {
      id?: string;
      restaurantId?: string;
      name?: string;
      cuisines?: string[];
      locality?: string;
      area?: string;
      address?: string;
      avgRating?: number;
      totalRatings?: string;
      costForTwo?: string;
      distance?: string;
      timings?: string;
      deals?: Array<{
        id: string | number;
        title: string;
        description?: string;
        discountPercentage?: number;
        coverCharge?: number;
        slotGroupName?: string;
      }>;
    };
  };
}
