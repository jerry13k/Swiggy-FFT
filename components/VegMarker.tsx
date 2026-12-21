"use client";

import type { VegTag } from "@/lib/types";

interface VegMarkerProps {
  veg: VegTag;
  size?: "sm" | "md";
}

export function VegMarker({ veg, size = "sm" }: VegMarkerProps) {
  const outer = size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";
  const dot = size === "md" ? "h-2 w-2" : "h-1.5 w-1.5";

  if (veg === "veg") {
    return (
      <span
        className={`inline-flex ${outer} shrink-0 items-center justify-center rounded-[3px] border border-emerald-700 bg-white`}
        title="Vegetarian"
        aria-label="Vegetarian"
      >
        <span className={`${dot} rounded-full bg-emerald-700`} />
      </span>
    );
  }

  if (veg === "non_veg") {
    return (
      <span
        className={`inline-flex ${outer} shrink-0 items-center justify-center rounded-[3px] border border-red-700 bg-white`}
        title="Non-vegetarian"
        aria-label="Non-vegetarian"
      >
        <span className={`${dot} rounded-full bg-red-700`} />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex ${outer} shrink-0 items-center justify-center rounded-[3px] border border-stone-400 bg-stone-50`}
      title="Veg/non-veg unspecified"
      aria-label="Dietary type unspecified"
    >
      <span className={`${dot} rounded-full bg-stone-400`} />
    </span>
  );
}
