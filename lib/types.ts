export type SentimentLabel = "pos" | "neu" | "neg";

export type VegTag = "veg" | "non_veg" | "unknown";

export type LocationSource = "nominatim" | "photon" | "manual";

export type SwiggySource = "mock" | "snapshot" | "live";

export type SwiggyMode = "mock" | "snapshot" | "live";

export type PlaceCategory =
  | "restaurant"
  | "cafe"
  | "pub"
  | "bakery"
  | "street_food"
  | "sweet_shop"
  | "fast_food"
  | "cloud_kitchen"
  | "other";

export interface SentimentCounts {
  pos: number;
  neu: number;
  neg: number;
}

export interface Dish {
  name: string;
  veg: VegTag;
  mentions: number;
  sentiment: SentimentCounts;
  price?: number;
}

export interface Review {
  memberAlias: string;
  text: string;
  date: string; // ISO YYYY-MM-DD
  sentiment: SentimentLabel;
  dishes?: string[];
}

export interface SwiggyDineoutOffer {
  title: string;
  description?: string;
}

export interface SwiggyMatchedDish {
  chatDishName: string;
  swiggyItemName: string;
  menuItemId?: string;
  price?: number;
  isVeg?: boolean;
  inStock?: boolean;
  checkedAt: string;
}

export interface SwiggyMatch {
  food: boolean;
  dineout: boolean;
  foodId?: string;
  dineoutId?: string;
  swiggyName?: string;
  foodUrl?: string;
  dineoutUrl?: string;
  rating?: number;
  totalRatings?: string;
  costForTwo?: string;
  cuisines?: string[];
  areaName?: string;
  locality?: string;
  availability?: string; // "OPEN" | "CLOSED" | "UNAVAILABLE"
  offers?: SwiggyDineoutOffer[];
  dealTitles?: string[];
  notOnSwiggy?: boolean;
  matchScore?: number;
  matchReason?: string;
  matchedDishes?: SwiggyMatchedDish[];
  checkedAt: string;
  source: SwiggySource;
}

export interface OsmRef {
  type: string;
  id: number;
}

export interface Place {
  id: string; // slug of canonical name (prefixed by city when not Jamshedpur)
  name: string;
  city?: string;
  area?: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  address: string;
  mentions: number;
  memberCount: number;
  sentiment: SentimentCounts;
  lastMentioned: string; // ISO YYYY-MM-DD
  groupFavourite: boolean;
  dishes: Dish[];
  reviews: Review[];
  swiggy?: SwiggyMatch;
  osm?: OsmRef;
  cuisine?: string[];
  openingHours?: string;
  locationSource: LocationSource;
  closed?: boolean;
  swiggyRating?: number;
}

export interface GeoCandidate {
  source: "nominatim" | "photon";
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  osmType?: string;
  osmId?: number;
  osmClass?: string;
  osmTypeTag?: string;
  similarity: number;
  inBounds: boolean;
  isFoodAmenity: boolean;
  cuisine?: string[];
  openingHours?: string;
  website?: string;
  address?: string;
}

export interface ReviewQueueItem {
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
}

export interface ManualLocationOverride {
  name?: string;
  city?: string;
  lat?: number;
  lng?: number;
  address?: string;
  area?: string;
  osm?: OsmRef;
  cuisine?: string[];
  openingHours?: string;
  ignore?: boolean;
  closed?: boolean;
  updatedAt: string;
}

export interface IngestStats {
  generatedAt: string;
  messagesParsed: number;
  messagesSentToLlm: number;
  mentionsExtracted: number;
  jsrMentions: number;
  placesResolved: number;
  placesUnresolved: number;
  placesIgnored: number;
  llmProvider: "gemini" | "ollama";
  llmModel: string;
  llmCallsMade: number;
  llmCacheHits: number;
  dateOrderDetected: "DD/MM" | "MM/DD";
  citiesCount?: Record<string, number>;
}

export interface SwiggyCityCoverage {
  city: string;
  placesChecked: number;
  matchedFood: number;
  matchedDineout: number;
  matchedEither: number;
  notOnSwiggy: number;
  ambiguous: number;
}

export interface SwiggySnapshotFile {
  generatedAt: string;
  source: "snapshot" | "live";
  coverage?: SwiggyCityCoverage[];
  places: Record<
    string,
    {
      match: SwiggyMatch;
      swiggyRating?: number;
      dishPrices?: Record<string, number>;
    }
  >;
}

export interface SwiggyReviewCandidate {
  service: "food" | "dineout";
  id: string;
  name: string;
  cuisines: string[];
  areaName?: string;
  locality?: string;
  distanceKm?: number;
  rating?: number;
  costForTwo?: string;
  score: number;
  reason: string;
}

export interface SwiggyReviewItem {
  placeId: string;
  placeName: string;
  area?: string;
  service: "food" | "dineout";
  topCandidates: SwiggyReviewCandidate[];
  checkedAt: string;
}

export interface SwiggyDiscoveryItem {
  service: "food" | "dineout";
  id: string;
  name: string;
  city: string;
  cuisines: string[];
  areaName?: string;
  rating?: number;
  costForTwo?: string;
  query: string;
  checkedAt: string;
}

export interface SwiggyDiscoveryFile {
  generatedAt: string;
  items: SwiggyDiscoveryItem[];
}

export type RouteMode = "driving-car" | "foot-walking" | "cycling-regular";

export interface RouteStep {
  distance: number; // meters
  duration: number; // seconds
  instruction: string;
  name: string;
  type: number;
}

export interface RouteResponse {
  mode: RouteMode;
  distance: number; // meters
  duration: number; // seconds
  geometry: GeoJSON.LineString;
  steps: RouteStep[];
  cached?: boolean;
}
