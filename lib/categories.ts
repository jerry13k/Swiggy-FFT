import type { PlaceCategory, VegTag } from "./types";

export interface CategoryMeta {
  id: PlaceCategory;
  label: string;
  shortLabel: string;
  color: string;
  bgClass: string;
  textClass: string;
}

export const CATEGORY_META: Record<PlaceCategory, CategoryMeta> = {
  restaurant: {
    id: "restaurant",
    label: "Restaurant",
    shortLabel: "Restaurant",
    color: "#E85D04",
    bgClass: "bg-orange-50 border-orange-200",
    textClass: "text-orange-800",
  },
  cafe: {
    id: "cafe",
    label: "Cafe",
    shortLabel: "Cafe",
    color: "#7C4A2D",
    bgClass: "bg-amber-50 border-amber-200",
    textClass: "text-amber-900",
  },
  pub: {
    id: "pub",
    label: "Pub & Bar",
    shortLabel: "Pub",
    color: "#7E22CE",
    bgClass: "bg-purple-50 border-purple-200",
    textClass: "text-purple-800",
  },
  bakery: {
    id: "bakery",
    label: "Bakery",
    shortLabel: "Bakery",
    color: "#D97706",
    bgClass: "bg-yellow-50 border-yellow-200",
    textClass: "text-yellow-900",
  },
  street_food: {
    id: "street_food",
    label: "Street Food",
    shortLabel: "Street",
    color: "#DC2626",
    bgClass: "bg-red-50 border-red-200",
    textClass: "text-red-800",
  },
  sweet_shop: {
    id: "sweet_shop",
    label: "Sweet Shop",
    shortLabel: "Sweets",
    color: "#DB2777",
    bgClass: "bg-pink-50 border-pink-200",
    textClass: "text-pink-800",
  },
  fast_food: {
    id: "fast_food",
    label: "Fast Food",
    shortLabel: "Fast Food",
    color: "#EA580C",
    bgClass: "bg-orange-50 border-orange-200",
    textClass: "text-orange-800",
  },
  cloud_kitchen: {
    id: "cloud_kitchen",
    label: "Cloud Kitchen",
    shortLabel: "Delivery",
    color: "#0284C7",
    bgClass: "bg-sky-50 border-sky-200",
    textClass: "text-sky-800",
  },
  other: {
    id: "other",
    label: "Other",
    shortLabel: "Other",
    color: "#475569",
    bgClass: "bg-slate-50 border-slate-200",
    textClass: "text-slate-700",
  },
};

export const CATEGORY_LIST = Object.values(CATEGORY_META);

export function getCategoryMeta(category: PlaceCategory): CategoryMeta {
  return CATEGORY_META[category] ?? CATEGORY_META.other;
}

export function getVegLabel(veg: VegTag): string {
  if (veg === "veg") return "Veg";
  if (veg === "non_veg") return "Non-veg";
  return "Unknown";
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${Math.max(1, mins)} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
}
