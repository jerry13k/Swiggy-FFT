import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Place, SwiggyMatch } from "../types";
import { getValidSwiggyAccessToken } from "./oauth";
import {
  readToolData,
  redactSecrets,
  type SwiggyDineoutDetailsResponse,
  type SwiggyDineoutSearchResponse,
  type SwiggyFoodSearchResponse,
  type SwiggyGetRestaurantMenuResponse,
  type SwiggySearchMenuResponse,
} from "./protocol";
import type { SwiggyAdapter } from "./types";

export const FOOD_MCP_URL = "https://mcp.swiggy.com/food";
export const DINEOUT_MCP_URL = "https://mcp.swiggy.com/dineout";

const SWIGGY_CACHE_DIR = path.join(process.cwd(), "data", "cache", "swiggy");

function cacheFileFor(server: "food" | "dineout", toolName: string, args: Record<string, unknown>) {
  const key = JSON.stringify({ server, toolName, args });
  const hash = crypto.createHash("sha256").update(key).digest("hex");
  return path.join(SWIGGY_CACHE_DIR, server, `${toolName}-${hash.slice(0, 20)}.json`);
}

function readSwiggyCache<T>(
  server: "food" | "dineout",
  toolName: string,
  args: Record<string, unknown>,
): T | null {
  const file = cacheFileFor(server, toolName, args);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as T;
  } catch {
    return null;
  }
}

function writeSwiggyCache<T>(
  server: "food" | "dineout",
  toolName: string,
  args: Record<string, unknown>,
  data: T,
): void {
  const file = cacheFileFor(server, toolName, args);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf-8");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomDelayMs(min = 1000, max = 2000): number {
  return Math.floor(min + Math.random() * (max - min));
}

function extractHttpStatusAndRetryAfter(err: unknown): {
  status?: number;
  rpcCode?: number;
  retryAfterMs?: number;
} {
  if (!err || typeof err !== "object") return {};
  const e = err as {
    status?: number;
    code?: number;
    message?: string;
    headers?: { get?: (name: string) => string | null };
    body?: { error?: { code?: number } };
  };
  const rpcCode = e.body?.error?.code ?? (typeof e.code === "number" ? e.code : undefined);
  let status = typeof e.status === "number" ? e.status : undefined;
  if (!status && typeof e.message === "string") {
    const m = /\b(401|403|429|500|502|503|504)\b/.exec(e.message);
    if (m && m[1]) status = Number(m[1]);
  }
  let retryAfterMs: number | undefined;
  const ra = e.headers?.get?.("retry-after");
  if (ra) {
    const sec = Number(ra);
    if (Number.isFinite(sec)) retryAfterMs = Math.max(1000, sec * 1000);
  }
  return { status, rpcCode, retryAfterMs };
}

/**
 * Persistent, rate-limited, cached MCP session for ONE Swiggy server at a time.
 * Strictly obeys Swiggy Builders rate-limit & session-hygiene rules:
 * - One persistent session per server, never one handshake per call
 * - Concurrency 1 with random 1–2s delay between live calls
 * - Exponential backoff with jitter on 5xx
 * - Honours Retry-After on 429 / JSON-RPC -32000
 * - Stops after 5 consecutive failures
 * - Disk cache in data/cache/swiggy/
 */
export class SwiggyMcpSession {
  private client: Client | null = null;
  private transport: StreamableHTTPClientTransport | null = null;
  private availableTools = new Set<string>();
  private consecutiveFailures = 0;
  private lastCallAt = 0;
  public cacheHits = 0;
  public liveCalls = 0;

  constructor(
    public readonly server: "food" | "dineout",
    private readonly accessToken: string | null,
    private readonly allowCache = true,
  ) {}

  get endpoint(): string {
    return this.server === "food" ? FOOD_MCP_URL : DINEOUT_MCP_URL;
  }

  async connect(): Promise<string[]> {
    const headers: Record<string, string> = {};
    if (this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    const transport = new StreamableHTTPClientTransport(new URL(this.endpoint), {
      requestInit: Object.keys(headers).length > 0 ? { headers } : undefined,
    });

    const client = new Client({ name: "fexi-map-matcher", version: "0.1.0" });
    await client.connect(transport);
    this.transport = transport;
    this.client = client;

    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    this.availableTools = new Set(names);
    return names;
  }

  hasTool(name: string): boolean {
    return this.availableTools.has(name);
  }

  async close(): Promise<void> {
    try {
      await this.client?.close();
    } catch {
      // ignore close errors
    } finally {
      this.client = null;
      this.transport = null;
    }
  }

  async callTool<T>(
    toolName: string,
    args: Record<string, unknown>,
    options?: { bypassCache?: boolean },
  ): Promise<T> {
    if (this.allowCache && !options?.bypassCache) {
      const cached = readSwiggyCache<T>(this.server, toolName, args);
      if (cached !== null) {
        this.cacheHits++;
        return cached;
      }
    }

    if (this.consecutiveFailures >= 5) {
      throw new Error("Stopped after 5 consecutive Swiggy MCP failures.");
    }

    if (!this.client) {
      throw new Error(`Swiggy MCP session (${this.server}) is not connected.`);
    }

    // Random 1 to 2 second delay between live calls
    const elapsed = Date.now() - this.lastCallAt;
    const waitTarget = randomDelayMs(1000, 2000);
    if (this.lastCallAt > 0 && elapsed < waitTarget) {
      await sleep(waitTarget - elapsed);
    }

    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        this.lastCallAt = Date.now();
        const raw = await this.client.callTool({
          name: toolName,
          arguments: args,
        });
        this.liveCalls++;
        const data = readToolData<T>(raw as CallToolResult);
        this.consecutiveFailures = 0;
        if (this.allowCache) {
          writeSwiggyCache(this.server, toolName, args, data);
        }
        return data;
      } catch (err) {
        lastErr = err;
        const { status, rpcCode, retryAfterMs } = extractHttpStatusAndRetryAfter(err);

        // Auth failure — do not retry in tight loop
        if (status === 401 || rpcCode === -32001) {
          this.consecutiveFailures++;
          throw new Error(redactSecrets(`Unauthorized on ${this.server}/${toolName}`, this.accessToken ? [this.accessToken] : []));
        }

        // Rate limit (HTTP 429 or JSON-RPC -32000)
        if ((status === 429 || rpcCode === -32000) && attempt < 3) {
          const delay = retryAfterMs ?? 5_000 * Math.pow(2, attempt) + Math.floor(Math.random() * 1_500);
          console.warn(
            `\n[Swiggy 429/-32000] Rate limited on ${toolName}. Honouring backoff for ${(delay / 1000).toFixed(1)}s...`,
          );
          await sleep(delay);
          continue;
        }

        // Transient 5xx — exponential backoff with jitter
        if (status && status >= 500 && attempt < 3) {
          const delay = 2_000 * Math.pow(2, attempt) + Math.floor(Math.random() * 1_000);
          console.warn(
            `\n[Swiggy ${status}] Retrying ${toolName} in ${(delay / 1000).toFixed(1)}s...`,
          );
          await sleep(delay);
          continue;
        }

        break;
      }
    }

    this.consecutiveFailures++;
    const safeMsg = redactSecrets(
      lastErr instanceof Error ? lastErr.message : String(lastErr),
      this.accessToken ? [this.accessToken] : [],
    );
    throw new Error(safeMsg);
  }

  // Typed helpers matching exact Swiggy Builders Club reference parameters
  getAddresses() {
    return this.callTool<{
      addresses?: Array<{ id?: string; city?: string; addressCategory?: string }>;
      resolution?: { defaultAddressId?: string };
    }>("get_addresses", {});
  }

  searchRestaurants(
    query: string,
    latitude: number,
    longitude: number,
    addressId?: string,
    options?: { bypassCache?: boolean },
  ) {
    const args: Record<string, unknown> = { query, latitude, longitude };
    if (addressId) args.addressId = addressId;
    return this.callTool<SwiggyFoodSearchResponse>("search_restaurants", args, options);
  }

  searchMenu(
    query: string,
    latitude: number,
    longitude: number,
    restaurantIdOfAddedItem?: string,
    addressId?: string,
  ) {
    const args: Record<string, unknown> = { query, latitude, longitude };
    if (addressId) args.addressId = addressId;
    if (restaurantIdOfAddedItem) {
      args.restaurantIdOfAddedItem = restaurantIdOfAddedItem;
    }
    return this.callTool<SwiggySearchMenuResponse>("search_menu", args);
  }

  getRestaurantMenu(
    restaurantId: string,
    latitude: number,
    longitude: number,
    page = 1,
    addressId?: string,
  ) {
    const args: Record<string, unknown> = {
      restaurantId,
      latitude,
      longitude,
      page,
      pageSize: 5,
    };
    if (addressId) args.addressId = addressId;
    return this.callTool<SwiggyGetRestaurantMenuResponse>("get_restaurant_menu", args);
  }

  searchRestaurantsDineout(query: string, latitude: number, longitude: number, limit = 10) {
    return this.callTool<SwiggyDineoutSearchResponse>("search_restaurants_dineout", {
      query,
      latitude,
      longitude,
      limit,
    });
  }

  getRestaurantDetails(restaurantId: string, latitude: number, longitude: number) {
    return this.callTool<SwiggyDineoutDetailsResponse>("get_restaurant_details", {
      restaurantId,
      latitude,
      longitude,
    });
  }
}

/**
 * Runtime SwiggyAdapter for live mode (local only).
 * Connects sequentially to Food then Dineout using the official MCP SDK and stored OAuth token.
 */
export const liveSwiggyAdapter: SwiggyAdapter = {
  mode: "live",
  async matchPlace(place: Place): Promise<SwiggyMatch> {
    const token = await getValidSwiggyAccessToken();
    const checkedAt = new Date().toISOString();
    const result: SwiggyMatch = { food: false, dineout: false, checkedAt, source: "live" };

    // Sequential: Food first
    const foodSession = new SwiggyMcpSession("food", token);
    try {
      await foodSession.connect();
      if (foodSession.hasTool("search_restaurants")) {
        const res = await foodSession.searchRestaurants(place.name, place.lat, place.lng);
        const hit = res.restaurants?.[0];
        if (hit?.id) {
          result.food = true;
          result.foodId = hit.id;
          result.swiggyName = hit.name;
          result.rating = hit.avgRating;
          result.totalRatings = hit.totalRatings;
          result.costForTwo = hit.costForTwo;
          result.cuisines = hit.cuisines;
          result.areaName = hit.areaName;
          result.availability = hit.availabilityStatus;
        }
      }
    } finally {
      await foodSession.close();
    }

    // Sequential: Dineout next
    const dineSession = new SwiggyMcpSession("dineout", token);
    try {
      await dineSession.connect();
      if (dineSession.hasTool("search_restaurants_dineout")) {
        const res = await dineSession.searchRestaurantsDineout(place.name, place.lat, place.lng, 10);
        const hit = res.restaurants?.[0];
        if (hit?.id) {
          result.dineout = true;
          result.dineoutId = hit.id;
          if (!result.swiggyName) result.swiggyName = hit.name;
          if (!result.costForTwo) result.costForTwo = hit.costForTwo;
          if (!result.cuisines?.length) result.cuisines = hit.cuisine;
          result.offers = hit.offers?.map((o) => ({ title: o.offerTitle, description: o.offerDescription }));
          result.dealTitles = hit.availableDeals?.map((d) => d.dealTitle).filter(Boolean);
        }
      }
    } finally {
      await dineSession.close();
    }

    if (!result.food && !result.dineout) {
      result.notOnSwiggy = true;
    }

    return result;
  },

  async getDishPrices(place: Place): Promise<Record<string, number>> {
    const token = await getValidSwiggyAccessToken();
    const prices: Record<string, number> = {};
    const foodSession = new SwiggyMcpSession("food", token);
    try {
      await foodSession.connect();
      if (!foodSession.hasTool("search_menu")) return prices;
      for (const dish of place.dishes.slice(0, 3)) {
        const res = await foodSession.searchMenu(dish.name, place.lat, place.lng);
        const item = res.items?.[0];
        if (item?.name && typeof item.price === "number") {
          prices[dish.name.toLowerCase()] = item.price;
        }
      }
    } finally {
      await foodSession.close();
    }
    return prices;
  },
};
