"use client";

import { useState } from "react";
import {
  Bike,
  Car,
  Crosshair,
  ExternalLink,
  Footprints,
  Loader2,
  MapPin,
  Navigation,
  X,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from "lucide-react";
import { formatDistance, formatDuration } from "@/lib/categories";
import type { Place, RouteMode, RouteResponse } from "@/lib/types";

interface DirectionsPanelProps {
  place: Place;
  origin: { lat: number; lng: number; label: string } | null;
  pickingOrigin: boolean;
  onTogglePickOrigin: () => void;
  onUseMyLocation: () => void;
  locating: boolean;
  locationError: string | null;
  mode: RouteMode;
  onModeChange: (mode: RouteMode) => void;
  route: RouteResponse | null;
  loading: boolean;
  error: string | null;
  hasOrsKey: boolean;
  onClearRoute: () => void;
  onClose: () => void;
}

const MODES: Array<{ id: RouteMode; label: string; googleMode: string; note?: string; icon: typeof Car }> = [
  {
    id: "driving-car",
    label: "Drive",
    googleMode: "driving",
    note: "by car or two-wheeler (approx.)",
    icon: Car,
  },
  { id: "foot-walking", label: "Walk", googleMode: "walking", icon: Footprints },
  { id: "cycling-regular", label: "Cycle", googleMode: "bicycling", icon: Bike },
];

export function DirectionsPanel({
  place,
  origin,
  pickingOrigin,
  onTogglePickOrigin,
  onUseMyLocation,
  locating,
  locationError,
  mode,
  onModeChange,
  route,
  loading,
  error,
  hasOrsKey,
  onClearRoute,
  onClose,
}: DirectionsPanelProps) {
  const [stepsExpanded, setStepsExpanded] = useState(true);
  const activeModeMeta = MODES.find((m) => m.id === mode) ?? MODES[0]!;
  const googleMapsDirUrl = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}&travelmode=${activeModeMeta.googleMode}`;
  const googleTwoWheelerUrl = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}&travelmode=two-wheeler`;

  return (
    <div className="rounded-xl border border-stone-200 bg-stone-50/90 p-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-sm font-bold text-stone-900">
          <Navigation className="h-4 w-4 text-[#E85D04]" />
          Directions
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-stone-500 hover:bg-stone-200 hover:text-stone-900"
          aria-label="Close directions"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Mode tabs */}
      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-lg bg-stone-200/70 p-1">
        {MODES.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onModeChange(m.id)}
              className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
              aria-pressed={active}
            >
              <Icon className="h-3.5 w-3.5" />
              {m.label}
            </button>
          );
        })}
      </div>

      {activeModeMeta.note && (
        <p className="mt-1.5 text-[11px] text-stone-500">
          Estimate is {activeModeMeta.note} · No live traffic data.
        </p>
      )}

      {/* Origin controls */}
      {hasOrsKey && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onUseMyLocation}
              disabled={locating}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-60"
            >
              {locating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Crosshair className="h-3.5 w-3.5 text-[#E85D04]" />
              )}
              Use my location
            </button>
            <button
              type="button"
              onClick={onTogglePickOrigin}
              className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                pickingOrigin
                  ? "border-[#E85D04] bg-orange-50 text-[#E85D04]"
                  : "border-stone-300 bg-white text-stone-800 hover:bg-stone-100"
              }`}
              aria-pressed={pickingOrigin}
            >
              <MapPin className="h-3.5 w-3.5" />
              {pickingOrigin ? "Click map…" : "Pick start on map"}
            </button>
          </div>

          {origin && (
            <div className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs text-stone-600 border border-stone-200">
              <span className="truncate">
                From: <strong className="text-stone-900">{origin.label}</strong>
              </span>
              <button
                type="button"
                onClick={onClearRoute}
                className="ml-2 shrink-0 text-stone-400 hover:text-stone-800"
                aria-label="Clear starting point"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {locationError && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{locationError}</span>
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white p-3 text-xs text-stone-600">
              <Loader2 className="h-4 w-4 animate-spin text-[#E85D04]" />
              Calculating route via OpenRouteService…
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {route && !loading && (
            <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
              <div className="flex items-center justify-between bg-indigo-50/70 px-3 py-2.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-base font-bold text-indigo-950 tabular-nums">
                    {formatDuration(route.duration)}
                  </span>
                  <span className="text-xs font-medium text-indigo-800 tabular-nums">
                    ({formatDistance(route.distance)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStepsExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-900 hover:underline"
                >
                  {route.steps.length} steps
                  {stepsExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
              {stepsExpanded && route.steps.length > 0 && (
                <ol className="max-h-48 divide-y divide-stone-100 overflow-y-auto px-3 py-1 fexi-scroll">
                  {route.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start justify-between gap-2 py-2 text-xs">
                      <span className="text-stone-700 leading-snug">
                        <span className="mr-1.5 font-semibold text-stone-400 tabular-nums">
                          {idx + 1}.
                        </span>
                        {step.instruction}
                      </span>
                      <span className="shrink-0 text-[11px] text-stone-500 tabular-nums">
                        {formatDistance(step.distance)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      )}

      {!hasOrsKey && (
        <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          In-app routing is not configured for this deployment. You can open turn-by-turn directions
          directly in Google Maps below.
        </p>
      )}

      {/* Always show Open in Google Maps links */}
      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href={googleMapsDirUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2 text-xs font-semibold text-white hover:bg-stone-800"
        >
          Open in Google Maps
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
        {mode === "driving-car" && (
          <a
            href={googleTwoWheelerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100"
          >
            2-wheeler
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}
