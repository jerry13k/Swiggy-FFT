import fs from "fs";
import path from "path";
import { readCache, writeCache } from "./cache";
import { getCityConfig, INDIA_BBOX, isInBbox, normalizeCityName, type CityBbox } from "./cities";
import { JAMSHEDPUR_BBOX } from "./env";
import { nameSimilarity, slugify } from "./slug";
import type {
  GeoCandidate,
  LocationSource,
  ManualLocationOverride,
  OsmRef,
  PlaceCategory,
  ReviewQueueItem,
} from "./types";

const MANUAL_LOCATIONS_PATH = path.join(process.cwd(), "data", "manual-locations.json");

const FOOD_OSM_TYPES = new Set([
  "restaurant",
  "cafe",
  "fast_food",
  "pub",
  "bar",
  "food_court",
  "ice_cream",
  "biergarten",
  "bakery",
  "confectionery",
  "pastry",
  "tea",
  "coffee",
  "sweet",
  "sweets",
  "marketplace",
]);

const FOOD_OSM_CLASSES = new Set(["amenity", "shop", "tourism"]);

let lastNominatimRequestAt = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isInJamshedpur(lat: number, lng: number): boolean {
  return (
    lat >= JAMSHEDPUR_BBOX.minLat &&
    lat <= JAMSHEDPUR_BBOX.maxLat &&
    lng >= JAMSHEDPUR_BBOX.minLng &&
    lng <= JAMSHEDPUR_BBOX.maxLng
  );
}

export function isFoodAmenity(osmClass?: string, osmType?: string): boolean {
  if (!osmType) return false;
  const typ = osmType.toLowerCase();
  if (!osmClass) {
    return FOOD_OSM_TYPES.has(typ) || ["bakery", "confectionery", "pastry", "coffee", "tea", "deli", "chocolate"].includes(typ);
  }
  const cls = osmClass.toLowerCase();
  if (!FOOD_OSM_CLASSES.has(cls)) return false;
  if (cls === "amenity") return FOOD_OSM_TYPES.has(typ);
  if (cls === "shop") {
    return ["bakery", "confectionery", "pastry", "coffee", "tea", "deli", "chocolate"].includes(typ);
  }
  if (cls === "tourism") {
    return typ === "hotel" || typ === "guest_house";
  }
  return false;
}

export function loadManualLocations(): Record<string, ManualLocationOverride> {
  if (!fs.existsSync(MANUAL_LOCATIONS_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(MANUAL_LOCATIONS_PATH, "utf-8")) as Record<
      string,
      ManualLocationOverride
    >;
  } catch {
    return {};
  }
}

export function saveManualLocations(data: Record<string, ManualLocationOverride>): void {
  fs.mkdirSync(path.dirname(MANUAL_LOCATIONS_PATH), { recursive: true });
  fs.writeFileSync(MANUAL_LOCATIONS_PATH, JSON.stringify(data, null, 2), "utf-8");
}

function findManualOverride(
  overrides: Record<string, ManualLocationOverride>,
  canonicalName: string,
  slug: string,
  city?: string,
): ManualLocationOverride | null {
  const normCity = normalizeCityName(city) ?? "Jamshedpur";
  const citySlug = slugify(normCity);
  const compositeKey = `${citySlug}-${slug}`;

  const candidates = [
    overrides[compositeKey],
    overrides[`${canonicalName} (${normCity})`],
    normCity === "Jamshedpur" ? overrides[canonicalName] : undefined,
    normCity === "Jamshedpur" ? overrides[slug] : undefined,
  ];
  for (const c of candidates) {
    if (!c) continue;
    const ovCity = normalizeCityName(c.city) ?? "Jamshedpur";
    if (ovCity.toLowerCase() === normCity.toLowerCase()) return c;
  }

  if (normCity === "Jamshedpur") {
    const lower = canonicalName.toLowerCase();
    const normCore = (s: string) =>
      slugify(s.replace(/^the\s+/i, "").replace(/'s\b/gi, ""));
    const core = normCore(canonicalName);
    for (const [k, v] of Object.entries(overrides)) {
      const ovCity = normalizeCityName(v.city) ?? "Jamshedpur";
      if (ovCity !== "Jamshedpur") continue;
      if (
        k.toLowerCase() === lower ||
        slugify(k) === slug ||
        (core && normCore(k) === core) ||
        nameSimilarity(canonicalName, k) >= 0.88
      ) {
        return v;
      }
    }
  }
  return null;
}

interface NominatimItem {
  osm_type?: string;
  osm_id?: number;
  lat: string;
  lon: string;
  class?: string;
  category?: string;
  type?: string;
  name?: string;
  display_name: string;
  address?: Record<string, string>;
  extratags?: Record<string, string>;
}

async function queryNominatim(
  placeName: string,
  areaHint: string | undefined,
  userAgent: string,
  cityName: string,
  bbox: CityBbox,
): Promise<GeoCandidate[]> {
  const qParts = [placeName];
  if (areaHint && !placeName.toLowerCase().includes(areaHint.toLowerCase())) {
    qParts.push(areaHint);
  }
  qParts.push(cityName);
  const query = qParts.join(", ");

  const viewbox = `${bbox.minLng},${bbox.maxLat},${bbox.maxLng},${bbox.minLat}`;
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=5&addressdetails=1&extratags=1&viewbox=${encodeURIComponent(viewbox)}&bounded=1`;

  let items = readCache<NominatimItem[]>("nominatim", query);
  if (!items && process.env.OFFLINE_CACHE_ONLY === "1") {
    return [];
  }
  if (!items) {
    // Strictly <= 1 request per second per Nominatim policy
    const elapsed = Date.now() - lastNominatimRequestAt;
    if (elapsed < 1100) {
      await sleep(1100 - elapsed);
    }
    lastNominatimRequestAt = Date.now();

    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": userAgent,
          Accept: "application/json",
        },
      });
      if (!res.ok) {
        console.warn(`\n[Nominatim] HTTP ${res.status} for "${query}"`);
        items = [];
      } else {
        items = (await res.json()) as NominatimItem[];
        writeCache("nominatim", query, items);
      }
    } catch (err) {
      console.warn(`\n[Nominatim] Failed for "${query}": ${String(err)}`);
      items = [];
    }
  }

  return items.map((item) => {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    const candName = item.name || item.display_name.split(",")[0]?.trim() || "";
    const cuisineRaw = item.extratags?.cuisine;
    return {
      source: "nominatim" as const,
      name: candName,
      displayName: item.display_name,
      lat,
      lng,
      osmType: item.osm_type,
      osmId: item.osm_id,
      osmClass: item.category ?? item.class,
      osmTypeTag: item.type,
      similarity: Number(nameSimilarity(placeName, candName).toFixed(3)),
      inBounds: isInBbox(lat, lng, bbox),
      isFoodAmenity: isFoodAmenity(item.category ?? item.class, item.type),
      cuisine: cuisineRaw
        ? cuisineRaw
            .split(";")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined,
      openingHours: item.extratags?.opening_hours,
      website: item.extratags?.website,
      address: item.display_name,
    };
  });
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    district?: string;
    city?: string;
    state?: string;
    postcode?: string;
  };
}

async function queryPhoton(
  placeName: string,
  areaHint: string | undefined,
  centerLat: number,
  centerLng: number,
  cityName: string,
  bbox: CityBbox,
): Promise<GeoCandidate[]> {
  const query = [placeName, areaHint, cityName].filter(Boolean).join(" ");
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${centerLat}&lon=${centerLng}&limit=5`;

  let features = readCache<PhotonFeature[]>("photon", query);
  if (!features && process.env.OFFLINE_CACHE_ONLY === "1") {
    return [];
  }
  if (!features) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        features = [];
      } else {
        const data = (await res.json()) as { features?: PhotonFeature[] };
        features = data.features ?? [];
        writeCache("photon", query, features);
      }
    } catch {
      features = [];
    }
  }

  return features.map((f) => {
    const [lng, lat] = f.geometry.coordinates;
    const p = f.properties;
    const candName = p.name || "";
    const displayName = [p.name, p.street, p.district, p.city, p.state, p.postcode]
      .filter(Boolean)
      .join(", ");
    const osmTypeMapped =
      p.osm_type === "N" ? "node" : p.osm_type === "W" ? "way" : p.osm_type === "R" ? "relation" : p.osm_type;

    return {
      source: "photon" as const,
      name: candName,
      displayName: displayName || candName,
      lat,
      lng,
      osmType: osmTypeMapped,
      osmId: p.osm_id,
      osmClass: p.osm_key,
      osmTypeTag: p.osm_value,
      similarity: Number(nameSimilarity(placeName, candName).toFixed(3)),
      inBounds: isInBbox(lat, lng, bbox),
      isFoodAmenity: isFoodAmenity(p.osm_key, p.osm_value),
      address: displayName || undefined,
    };
  });
}

export interface ResolvedLocation {
  status: "resolved" | "queued" | "ignored";
  lat?: number;
  lng?: number;
  address?: string;
  area?: string;
  osm?: OsmRef;
  cuisine?: string[];
  openingHours?: string;
  locationSource?: LocationSource;
  closed?: boolean;
  candidates: GeoCandidate[];
  reason?: string;
}

export async function resolvePlaceLocation(params: {
  canonicalName: string;
  city?: string;
  areaHint?: string;
  userAgent: string;
  centerLat: number;
  centerLng: number;
  manualOverrides: Record<string, ManualLocationOverride>;
}): Promise<ResolvedLocation> {
  const { canonicalName, city, areaHint, userAgent, centerLat, centerLng, manualOverrides } = params;
  const normCity = normalizeCityName(city) ?? "Jamshedpur";
  const cityCfg = getCityConfig(normCity);
  const bbox: CityBbox = cityCfg?.bbox ?? INDIA_BBOX;
  const searchLat = cityCfg?.centerLat ?? centerLat;
  const searchLng = cityCfg?.centerLng ?? centerLng;
  const slug = slugify(canonicalName);

  // 1. Check manual-locations.json override (scoped by city!)
  const manual = findManualOverride(manualOverrides, canonicalName, slug, normCity);
  if (manual) {
    if (manual.ignore) {
      return { status: "ignored", candidates: [], reason: "Manually ignored" };
    }
    if (typeof manual.lat === "number" && typeof manual.lng === "number") {
      return {
        status: "resolved",
        lat: manual.lat,
        lng: manual.lng,
        address: manual.address || `${manual.area || areaHint || normCity}, India`,
        area: manual.area || areaHint,
        osm: manual.osm,
        cuisine: manual.cuisine,
        openingHours: manual.openingHours,
        locationSource: "manual",
        closed: manual.closed,
        candidates: [],
      };
    }
  }

  // 2. Photon first for fast multi-city OSM lookup (no 1 req/s restriction), then Nominatim
  const photonCandidates = await queryPhoton(canonicalName, areaHint, searchLat, searchLng, normCity, bbox);
  const goodPhoton = photonCandidates
    .filter((c) => c.inBounds && c.isFoodAmenity && c.similarity >= 0.72)
    .sort((a, b) => b.similarity - a.similarity)[0];

  if (goodPhoton) {
    return {
      status: "resolved",
      lat: goodPhoton.lat,
      lng: goodPhoton.lng,
      address: goodPhoton.displayName,
      area: areaHint,
      osm:
        goodPhoton.osmType && typeof goodPhoton.osmId === "number"
          ? { type: goodPhoton.osmType, id: goodPhoton.osmId }
          : undefined,
      locationSource: "photon",
      candidates: photonCandidates,
    };
  }

  // 3. Nominatim fallback (strictly <= 1 req/s, cached)
  const nomCandidates = await queryNominatim(canonicalName, areaHint, userAgent, normCity, bbox);
  const goodNom = nomCandidates
    .filter((c) => c.inBounds && c.isFoodAmenity && c.similarity >= 0.7)
    .sort((a, b) => b.similarity - a.similarity)[0];

  if (goodNom) {
    return {
      status: "resolved",
      lat: goodNom.lat,
      lng: goodNom.lng,
      address: goodNom.displayName,
      area: areaHint,
      osm:
        goodNom.osmType && typeof goodNom.osmId === "number"
          ? { type: goodNom.osmType, id: goodNom.osmId }
          : undefined,
      cuisine: goodNom.cuisine,
      openingHours: goodNom.openingHours,
      locationSource: "nominatim",
      candidates: [...photonCandidates, ...nomCandidates],
    };
  }

  const allCandidates = [...photonCandidates, ...nomCandidates]
    .sort((a, b) => {
      const scoreA = (a.inBounds ? 2 : 0) + (a.isFoodAmenity ? 1 : 0) + a.similarity;
      const scoreB = (b.inBounds ? 2 : 0) + (b.isFoodAmenity ? 1 : 0) + b.similarity;
      return scoreB - scoreA;
    })
    .slice(0, 6);

  let reason = `No matching food amenity found in ${normCity} bounds`;
  if (allCandidates.length > 0) {
    const top = allCandidates[0]!;
    if (!top.inBounds) reason = `Top candidates outside ${normCity} bounding box`;
    else if (!top.isFoodAmenity) reason = `Top candidate OSM tag (${top.osmClass}=${top.osmTypeTag}) is not a food amenity`;
    else reason = `Best name similarity (${top.similarity.toFixed(2)}) below acceptance threshold`;
  }

  return {
    status: "queued",
    candidates: allCandidates,
    reason,
  };
}

export function buildReviewQueueItem(params: {
  id: string;
  canonicalName: string;
  rawNames: string[];
  city?: string;
  areaHint?: string;
  category: PlaceCategory;
  mentions: number;
  memberCount: number;
  quotes: Array<{ text: string; date: string; memberAlias: string }>;
  candidates: GeoCandidate[];
  reason: string;
}): ReviewQueueItem {
  return params;
}
