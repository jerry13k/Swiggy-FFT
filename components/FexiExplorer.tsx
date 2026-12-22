"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  Dice5,
  MapPin,
  Search,
  SlidersHorizontal,
  Star,
  Utensils,
  X,
  Info,
} from "lucide-react";
import { CATEGORY_LIST, getCategoryMeta } from "@/lib/categories";
import { filterAndRankPlaces, type MapBounds } from "@/lib/search";
import type {
  IngestStats,
  Place,
  PlaceCategory,
  RouteMode,
  RouteResponse,
  SwiggyCityCoverage,
  SwiggyDiscoveryItem,
  SwiggyMode,
} from "@/lib/types";
import { MapView } from "./MapView";
import { PlaceDetailPanel } from "./PlaceDetailPanel";
import { SentimentBar } from "./SentimentBar";
import { SwiggyInfoModal } from "./SwiggyInfoModal";

interface FexiExplorerProps {
  initialPlaces: Place[];
  stats: IngestStats | null;
  mapStyleUrl: string;
  centerLat: number;
  centerLng: number;
  swiggyMode: SwiggyMode;
  swiggyCoverage?: SwiggyCityCoverage[];
  swiggyDiscovery?: SwiggyDiscoveryItem[];
  hasOrsKey: boolean;
  isDev: boolean;
}

type SheetHeight = "collapsed" | "half" | "expanded";

export function FexiExplorer({
  initialPlaces,
  stats,
  mapStyleUrl,
  centerLat,
  centerLng,
  swiggyMode,
  swiggyCoverage = [],
  swiggyDiscovery = [],
  hasOrsKey,
  isDev,
}: FexiExplorerProps) {
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("all");
  const [category, setCategory] = useState<PlaceCategory | "all">("all");
  const [area, setArea] = useState("all");
  const [vegOnly, setVegOnly] = useState(false);
  const [swiggyFood, setSwiggyFood] = useState(false);
  const [swiggyDineout, setSwiggyDineout] = useState(false);
  const [notOnSwiggy, setNotOnSwiggy] = useState(false);
  const [groupFavourite, setGroupFavourite] = useState(false);
  const [minMentions, setMinMentions] = useState(1);
  const [searchThisArea, setSearchThisArea] = useState(false);
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showCoverage, setShowCoverage] = useState(false);

  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [hoveredPlaceId, setHoveredPlaceId] = useState<string | null>(null);
  const [sheetHeight, setSheetHeight] = useState<SheetHeight>("collapsed");
  const [swiggyModalOpen, setSwiggyModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Directions state
  const [showDirections, setShowDirections] = useState(false);
  const [origin, setOrigin] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [pickingOrigin, setPickingOrigin] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [routeMode, setRouteMode] = useState<RouteMode>("driving-car");
  const [route, setRoute] = useState<RouteResponse | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Restore shareable URL query (?place=ID&q=...) on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qParam = params.get("q");
    const cityParam = params.get("city");
    const placeParam = params.get("place");
    const catParam = params.get("category") as PlaceCategory | null;
    const vegParam = params.get("veg");
    const favParam = params.get("fav");

    if (qParam) setQuery(qParam);
    if (cityParam) setCity(cityParam);
    if (catParam && CATEGORY_LIST.some((c) => c.id === catParam)) setCategory(catParam);
    if (vegParam === "1") setVegOnly(true);
    if (favParam === "1") setGroupFavourite(true);
    if (placeParam && initialPlaces.some((p) => p.id === placeParam)) {
      setSelectedPlaceId(placeParam);
      setSheetHeight("half");
    }
  }, [initialPlaces]);

  // Sync URL query silently without history clutter
  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedPlaceId) params.set("place", selectedPlaceId);
    if (city !== "all") params.set("city", city);
    if (query.trim()) params.set("q", query.trim());
    if (category !== "all") params.set("category", category);
    if (vegOnly) params.set("veg", "1");
    if (groupFavourite) params.set("fav", "1");
    const qs = params.toString();
    const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", newUrl);
  }, [selectedPlaceId, city, query, category, vegOnly, groupFavourite]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  const cities = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of initialPlaces) {
      const c = p.city?.trim() || "Jamshedpur";
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [initialPlaces]);

  const areas = useMemo(() => {
    const set = new Set<string>();
    for (const p of initialPlaces) {
      if (city !== "all" && (p.city?.trim() || "Jamshedpur") !== city) continue;
      if (p.area?.trim()) set.add(p.area.trim());
    }
    return Array.from(set).sort();
  }, [initialPlaces, city]);

  const rankedResults = useMemo(
    () =>
      filterAndRankPlaces(initialPlaces, {
        query,
        city,
        category,
        area,
        vegOnly,
        swiggyFood,
        swiggyDineout,
        notOnSwiggy,
        groupFavourite,
        minMentions,
        searchThisArea,
        bounds,
      }),
    [
      initialPlaces,
      query,
      city,
      category,
      area,
      vegOnly,
      swiggyFood,
      swiggyDineout,
      notOnSwiggy,
      groupFavourite,
      minMentions,
      searchThisArea,
      bounds,
    ],
  );

  const mapPlaces = useMemo(() => rankedResults.map((r) => r.place), [rankedResults]);

  const selectedPlace = useMemo(
    () => initialPlaces.find((p) => p.id === selectedPlaceId) ?? null,
    [initialPlaces, selectedPlaceId],
  );

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (city !== "all") n++;
    if (category !== "all") n++;
    if (area !== "all") n++;
    if (vegOnly) n++;
    if (swiggyFood) n++;
    if (swiggyDineout) n++;
    if (notOnSwiggy) n++;
    if (groupFavourite) n++;
    if (minMentions > 1) n++;
    if (searchThisArea) n++;
    return n;
  }, [city, category, area, vegOnly, swiggyFood, swiggyDineout, notOnSwiggy, groupFavourite, minMentions, searchThisArea]);

  const topNotOnSwiggy = useMemo(
    () =>
      initialPlaces
        .filter((p) => p.swiggy?.notOnSwiggy)
        .sort((a, b) => b.mentions - a.mentions)
        .slice(0, 5),
    [initialPlaces],
  );

  const handleSelectPlace = useCallback((id: string) => {
    setSelectedPlaceId(id);
    setSheetHeight("half");
    setRoute(null);
    setRouteError(null);
    setPickingOrigin(false);
  }, []);

  const handleBackToList = useCallback(() => {
    setSelectedPlaceId(null);
    setShowDirections(false);
    setPickingOrigin(false);
    setRoute(null);
    setRouteError(null);
  }, []);

  const handlePickForMe = useCallback(() => {
    const pool = rankedResults.length > 0 ? rankedResults : initialPlaces.map((place) => ({ place }));
    if (pool.length === 0) return;
    const favPool = pool.filter((r) => r.place.groupFavourite);
    const chosenPool = favPool.length >= 2 && Math.random() < 0.65 ? favPool : pool;
    const pick = chosenPool[Math.floor(Math.random() * chosenPool.length)]!;
    handleSelectPlace(pick.place.id);
    showToast(`Picked ${pick.place.name} for you!`);
  }, [rankedResults, initialPlaces, handleSelectPlace, showToast]);

  const handleShare = useCallback(
    async (place: Place) => {
      const params = new URLSearchParams();
      params.set("place", place.id);
      if (query.trim()) params.set("q", query.trim());
      const shareUrl = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Share link copied to clipboard");
      } catch {
        showToast("Copy link from your browser address bar");
      }
    },
    [query, showToast],
  );

  const fetchRoute = useCallback(
    async (
      start: { lat: number; lng: number },
      dest: Place,
      mode: RouteMode,
    ) => {
      if (!hasOrsKey) return;
      setRouteLoading(true);
      setRouteError(null);
      try {
        const res = await fetch("/api/route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin: { lat: start.lat, lng: start.lng },
            destination: { lat: dest.lat, lng: dest.lng },
            mode,
          }),
        });
        const data = (await res.json()) as RouteResponse & { error?: string };
        if (!res.ok) {
          setRoute(null);
          setRouteError(data.error || "Could not fetch directions right now.");
          return;
        }
        setRoute(data);
      } catch {
        setRoute(null);
        setRouteError("Network error while fetching directions. Use Google Maps link below.");
      } finally {
        setRouteLoading(false);
      }
    },
    [hasOrsKey],
  );

  const handleUseMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationError("Geolocation is not supported by this browser. Try picking a start point on the map.");
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const start = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: "My location",
        };
        setOrigin(start);
        setLocating(false);
        setPickingOrigin(false);
        if (selectedPlace) {
          void fetchRoute(start, selectedPlace, routeMode);
        }
      },
      (err) => {
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError("Location permission denied. Click 'Pick start on map' or use Google Maps below.");
        } else {
          setLocationError("Could not determine your location. Click 'Pick start on map' instead.");
        }
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }, [selectedPlace, routeMode, fetchRoute]);

  const handlePickOrigin = useCallback(
    (coords: { lat: number; lng: number }) => {
      const start = {
        lat: coords.lat,
        lng: coords.lng,
        label: `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`,
      };
      setOrigin(start);
      setPickingOrigin(false);
      setLocationError(null);
      if (selectedPlace) {
        void fetchRoute(start, selectedPlace, routeMode);
      }
    },
    [selectedPlace, routeMode, fetchRoute],
  );

  const handleRouteModeChange = useCallback(
    (newMode: RouteMode) => {
      setRouteMode(newMode);
      if (origin && selectedPlace && hasOrsKey) {
        void fetchRoute(origin, selectedPlace, newMode);
      }
    },
    [origin, selectedPlace, hasOrsKey, fetchRoute],
  );

  const handleResetFilters = () => {
    setQuery("");
    setCity("all");
    setCategory("all");
    setArea("all");
    setVegOnly(false);
    setSwiggyFood(false);
    setSwiggyDineout(false);
    setNotOnSwiggy(false);
    setGroupFavourite(false);
    setMinMentions(1);
    setSearchThisArea(false);
  };

  const renderPanelContent = () => {
    if (selectedPlace) {
      return (
        <PlaceDetailPanel
          place={selectedPlace}
          swiggyMode={swiggyMode}
          hasOrsKey={hasOrsKey}
          onBack={handleBackToList}
          onShare={handleShare}
          onOpenSwiggyInfo={() => setSwiggyModalOpen(true)}
          showDirections={showDirections}
          onToggleDirections={() => {
            setShowDirections((v) => !v);
            setPickingOrigin(false);
          }}
          origin={origin}
          pickingOrigin={pickingOrigin}
          onTogglePickOrigin={() => setPickingOrigin((v) => !v)}
          onUseMyLocation={handleUseMyLocation}
          locating={locating}
          locationError={locationError}
          routeMode={routeMode}
          onRouteModeChange={handleRouteModeChange}
          route={route}
          routeLoading={routeLoading}
          routeError={routeError}
          onClearRoute={() => {
            setOrigin(null);
            setRoute(null);
            setRouteError(null);
          }}
        />
      );
    }

    return (
      <div className="flex h-full flex-col bg-white">
        {/* Brand & Search Header */}
        <div className="shrink-0 border-b border-stone-200 px-4 pt-4 pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E85D04] text-white shadow-sm">
                <Utensils className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-extrabold tracking-tight text-stone-900 leading-none">
                  FEXI Map
                </h1>
                <p className="mt-0.5 text-[11px] font-medium text-stone-500">
                  {cities.length > 1
                    ? `${cities.length} cities · ${initialPlaces.length} verified spots`
                    : `${cities[0]?.[0] ?? "Jamshedpur"} · ${initialPlaces.length} verified spots`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePickForMe}
                disabled={initialPlaces.length === 0}
                className="inline-flex items-center gap-1 rounded-xl border border-orange-200 bg-orange-50 px-2.5 py-1.5 text-xs font-bold text-[#E85D04] hover:bg-orange-100 disabled:opacity-40"
                title="Pick a random recommended place"
              >
                <Dice5 className="h-3.5 w-3.5" />
                Pick for me
              </button>
            </div>
          </div>

          {/* Search box */}
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => setSheetHeight((h) => (h === "collapsed" ? "expanded" : h))}
              placeholder='Search places or dishes (e.g. "biryani", "pasta")'
              aria-label="Search restaurants, cafes, or dishes"
              className="w-full rounded-xl border border-stone-300 bg-stone-50/70 py-2.5 pr-9 pl-9 text-base md:text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#E85D04] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E85D04]/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* City switcher (shown whenever dataset spans multiple cities) */}
          {cities.length > 1 && (
            <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setCity("all");
                  setArea("all");
                  setSelectedPlaceId(null);
                }}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition touch-manipulation ${
                  city === "all"
                    ? "border-[#E85D04] bg-[#E85D04] text-white"
                    : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                }`}
              >
                All cities ({initialPlaces.length})
              </button>
              {cities.map(([name, count]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setCity(name);
                    setArea("all");
                    setSelectedPlaceId(null);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition touch-manipulation ${
                    city === name
                      ? "border-[#E85D04] bg-[#E85D04] text-white"
                      : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                  }`}
                >
                  {name} ({count})
                </button>
              ))}
            </div>
          )}

          {/* Quick filter bar */}
          <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setShowFilters((v) => {
                  const next = !v;
                  if (next) setSheetHeight((h) => (h === "collapsed" ? "half" : h));
                  return next;
                });
              }}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition touch-manipulation ${
                showFilters || activeFilterCount > 0
                  ? "border-stone-900 bg-stone-900 text-white"
                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              }`}
              aria-expanded={showFilters}
            >
              <SlidersHorizontal className="h-3 w-3" />
              Filters
              {activeFilterCount > 0 && (
                <span className="ml-0.5 rounded-full bg-[#E85D04] px-1.5 text-[10px] text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setGroupFavourite((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                groupFavourite
                  ? "border-amber-400 bg-amber-50 text-amber-900"
                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              }`}
              aria-pressed={groupFavourite}
            >
              <Star className={`h-3 w-3 ${groupFavourite ? "fill-amber-500 text-amber-600" : ""}`} />
              Favourites
            </button>

            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                vegOnly
                  ? "border-emerald-500 bg-emerald-50 text-emerald-900"
                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              }`}
              aria-pressed={vegOnly}
            >
              Veg options
            </button>

            <button
              type="button"
              onClick={() => setSearchThisArea((v) => !v)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                searchThisArea
                  ? "border-[#E85D04] bg-orange-50 text-[#E85D04]"
                  : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              }`}
              aria-pressed={searchThisArea}
            >
              This area
            </button>
          </div>

          {/* Expanded filters */}
          {showFilters && (
            <div className="mt-2.5 space-y-2.5 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="font-semibold text-stone-600">Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PlaceCategory | "all")}
                    className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs text-stone-800"
                  >
                    <option value="all">All categories</option>
                    {CATEGORY_LIST.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-stone-600">Area</span>
                  <select
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs text-stone-800"
                  >
                    <option value="all">All areas</option>
                    {areas.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between">
                <label className="font-semibold text-stone-600" htmlFor="min-mentions-select">
                  Min. mentions
                </label>
                <select
                  id="min-mentions-select"
                  value={minMentions}
                  onChange={(e) => setMinMentions(Number(e.target.value))}
                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs text-stone-800"
                >
                  <option value={1}>Any (1+)</option>
                  <option value={2}>2+ mentions</option>
                  <option value={3}>3+ mentions</option>
                  <option value={5}>5+ mentions</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() =>
                    swiggyMode === "mock"
                      ? setSwiggyModalOpen(true)
                      : setSwiggyFood((v) => !v)
                  }
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    swiggyFood
                      ? "border-[#E85D04] bg-orange-50 text-[#E85D04]"
                      : "border-stone-300 bg-white text-stone-600"
                  }`}
                >
                  On Swiggy delivery {swiggyMode === "mock" ? "(demo)" : ""}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    swiggyMode === "mock"
                      ? setSwiggyModalOpen(true)
                      : setSwiggyDineout((v) => !v)
                  }
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    swiggyDineout
                      ? "border-purple-400 bg-purple-50 text-purple-800"
                      : "border-stone-300 bg-white text-stone-600"
                  }`}
                >
                  Bookable on Dineout {swiggyMode === "mock" ? "(demo)" : ""}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    swiggyMode === "mock"
                      ? setSwiggyModalOpen(true)
                      : setNotOnSwiggy((v) => !v)
                  }
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    notOnSwiggy
                      ? "border-stone-900 bg-stone-900 text-white"
                      : "border-stone-300 bg-white text-stone-600"
                  }`}
                >
                  Not on Swiggy {swiggyMode === "mock" ? "(demo)" : ""}
                </button>
              </div>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-[11px] font-semibold text-[#E85D04] hover:underline"
                >
                  Reset all filters
                </button>
              )}
            </div>
          )}

          {/* Swiggy status strip */}
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-stone-500">
            <span className="tabular-nums">
              Showing <strong className="text-stone-800">{rankedResults.length}</strong>{" "}
              {rankedResults.length === 1 ? "place" : "places"}
              {query.trim() ? ` for “${query.trim()}”` : ""}
            </span>
            <div className="flex items-center gap-2">
              {swiggyMode === "snapshot" && swiggyCoverage.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCoverage((v) => {
                      const next = !v;
                      if (next) setSheetHeight((h) => (h === "collapsed" ? "half" : h));
                      return next;
                    });
                  }}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold touch-manipulation ${
                    showCoverage
                      ? "bg-[#E85D04] text-white"
                      : "bg-orange-50 text-[#E85D04] hover:bg-orange-100"
                  }`}
                >
                  Swiggy coverage
                </button>
              )}
              {swiggyMode === "mock" && (
                <button
                  type="button"
                  onClick={() => setSwiggyModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 font-medium text-stone-600 hover:bg-stone-200"
                >
                  <Info className="h-3 w-3" />
                  Swiggy demo
                </button>
              )}
              {isDev && (
                <Link
                  href="/admin/review"
                  className="font-semibold text-[#E85D04] hover:underline"
                >
                  Review queue
                </Link>
              )}
            </div>
          </div>

          {/* Swiggy coverage & discovery panel (snapshot mode only) */}
          {showCoverage && swiggyCoverage.length > 0 && (
            <div className="mt-2.5 space-y-2.5 rounded-xl border border-orange-200 bg-orange-50/50 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-stone-900">Swiggy coverage</span>
                <span className="text-[10px] font-medium text-stone-500">
                  Powered by Swiggy · Powered by Dineout
                </span>
              </div>
              {swiggyCoverage.map((c) => {
                const pct = c.placesChecked > 0 ? Math.round((c.matchedEither / c.placesChecked) * 100) : 0;
                return (
                  <div key={c.city} className="space-y-1">
                    <div className="flex items-center justify-between font-semibold text-stone-800">
                      <span>{c.city}</span>
                      <span className="tabular-nums">{pct}% on Swiggy ({c.matchedEither}/{c.placesChecked})</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                      <div className="h-full bg-[#E85D04]" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="text-[11px] text-stone-600 tabular-nums">
                      Food: {c.matchedFood} · Dineout: {c.matchedDineout} · Not on Swiggy: {c.notOnSwiggy} · Review: {c.ambiguous}
                    </p>
                  </div>
                );
              })}

              {topNotOnSwiggy.length > 0 && (
                <div className="pt-1 border-t border-orange-200/80">
                  <p className="text-[11px] font-bold text-stone-700">Top-mentioned not on Swiggy</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {topNotOnSwiggy.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectPlace(p.id)}
                        className="rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-medium text-stone-800 hover:border-[#E85D04]"
                      >
                        {p.name} ({p.mentions})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {swiggyDiscovery.length > 0 && (
                <div className="pt-1 border-t border-orange-200/80">
                  <p className="text-[11px] font-bold text-stone-700">
                    On Swiggy, not yet mentioned by the group (list only, no map pins)
                  </p>
                  <ul className="mt-1 max-h-28 space-y-1 overflow-y-auto fexi-scroll text-[11px] text-stone-700">
                    {swiggyDiscovery.slice(0, 12).map((d) => (
                      <li key={`${d.service}-${d.id}`} className="flex items-center justify-between gap-2">
                        <span className="truncate">{d.name}</span>
                        <span className="shrink-0 text-[10px] uppercase text-stone-500">{d.service}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Scrollable list */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2 fexi-scroll">
          {initialPlaces.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center">
              <MapPin className="mx-auto h-8 w-8 text-stone-400" />
              <h2 className="mt-3 text-sm font-bold text-stone-900">No resolved places yet</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                Save your WhatsApp export to{" "}
                <code className="rounded bg-stone-200/70 px-1 py-0.5">data/raw/whatsapp-chat.txt</code>,
                configure <code className="rounded bg-stone-200/70 px-1 py-0.5">.env.local</code>, and
                run <code className="rounded bg-stone-200/70 px-1 py-0.5">npm run ingest</code>.
              </p>
              {stats && (
                <p className="mt-3 text-[11px] text-stone-500">
                  Last ingest: {stats.placesUnresolved} places queued for manual review.
                </p>
              )}
            </div>
          ) : rankedResults.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-6 text-center">
              <Search className="mx-auto h-7 w-7 text-stone-400" />
              <h2 className="mt-2 text-sm font-bold text-stone-900">No matching spots</h2>
              <p className="mt-1 text-xs text-stone-600">
                Try clearing a filter, zooming out, or searching another dish name.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-3 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
              >
                Clear filters
              </button>
            </div>
          ) : (
            rankedResults.map(({ place, matchedDish }) => {
              const cat = getCategoryMeta(place.category);
              const isHovered = hoveredPlaceId === place.id;
              return (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => handleSelectPlace(place.id)}
                  onMouseEnter={() => setHoveredPlaceId(place.id)}
                  onMouseLeave={() => setHoveredPlaceId(null)}
                  className={`w-full rounded-2xl border p-3.5 text-left transition ${
                    isHovered
                      ? "border-[#E85D04] bg-orange-50/40 shadow-sm"
                      : "border-stone-200 bg-white hover:border-stone-300 hover:shadow-xs"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        <h3 className="truncate text-sm font-bold text-stone-900">
                          {place.name}
                        </h3>
                      </div>
                      <p className="mt-0.5 text-xs text-stone-500">
                        {cat.label}
                        {place.city && (cities.length > 1 || city === "all") ? ` · ${place.city}` : ""}
                        {place.area ? ` · ${place.area}` : ""}
                        {!(Number.isFinite(place.lat) && Number.isFinite(place.lng)) && (
                          <span className="ml-1.5 inline-flex items-center rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
                            Pin pending
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-bold text-stone-700 tabular-nums">
                      {place.mentions} {place.mentions === 1 ? "mention" : "mentions"}
                    </span>
                  </div>

                  {matchedDish && (
                    <div className="mt-2 inline-flex items-center gap-1 rounded-md border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-900">
                      Dish match: {matchedDish.name} ({matchedDish.mentions}×)
                    </div>
                  )}

                  {place.groupFavourite && (
                    <div className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-amber-800">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-600" />
                      Group favourite
                    </div>
                  )}

                  {!matchedDish && place.dishes.length > 0 && (
                    <p className="mt-2 truncate text-[11px] text-stone-600">
                      Top:{" "}
                      {place.dishes
                        .slice(0, 3)
                        .map((d) => d.name)
                        .join(" · ")}
                    </p>
                  )}

                  <div className="mt-2.5">
                    <SentimentBar sentiment={place.sentiment} />
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  };

  const sheetHeightClass =
    sheetHeight === "expanded"
      ? "h-[86dvh]"
      : sheetHeight === "half"
        ? "h-[50dvh]"
        : "h-[214px]";

  return (
    <main className="relative flex h-dvh w-screen overflow-hidden bg-[#FAFAF8]">
      {/* Desktop Left Sidebar */}
      <aside
        className="hidden h-full w-[400px] shrink-0 flex-col border-r border-stone-200 bg-white shadow-lg z-20 md:flex"
        aria-label="Explore Jamshedpur restaurants"
      >
        {renderPanelContent()}
      </aside>

      {/* Full-screen Map Area */}
      <section className="relative h-full flex-1">
        <MapView
          mapStyleUrl={mapStyleUrl}
          centerLat={centerLat}
          centerLng={centerLng}
          places={mapPlaces}
          allPlaces={initialPlaces}
          cityFilter={city}
          selectedPlaceId={selectedPlaceId}
          hoveredPlaceId={hoveredPlaceId}
          onSelectPlace={handleSelectPlace}
          onHoverPlace={setHoveredPlaceId}
          onBoundsChange={setBounds}
          pickingOrigin={pickingOrigin}
          onPickOrigin={handlePickOrigin}
          origin={origin}
          route={route}
          mobileBottomOffsetPx={214}
        />

        {/* Mobile bottom sheet */}
        <div
          className={`fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-3xl border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl transition-[height] duration-300 md:hidden ${sheetHeightClass}`}
          aria-label="Places list sheet"
        >
          <button
            type="button"
            onClick={() =>
              setSheetHeight((h) =>
                h === "collapsed" ? "half" : h === "half" ? "expanded" : "collapsed",
              )
            }
            className="flex w-full shrink-0 touch-manipulation flex-col items-center gap-0.5 py-2 text-stone-500 hover:text-stone-800"
            aria-label="Resize bottom sheet"
          >
            <span className="h-1 w-10 rounded-full bg-stone-300" />
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold">
              {sheetHeight === "expanded" ? (
                <>
                  <ChevronDown className="h-3 w-3" />
                  Collapse sheet
                </>
              ) : sheetHeight === "half" ? (
                <>
                  <ChevronUp className="h-3 w-3" />
                  Expand full list
                </>
              ) : (
                <>
                  <ChevronUp className="h-3 w-3" />
                  Show {rankedResults.length} {rankedResults.length === 1 ? "spot" : "spots"}
                </>
              )}
            </span>
          </button>
          <div className="min-h-0 flex-1 overflow-hidden">{renderPanelContent()}</div>
        </div>
      </section>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-14 left-1/2 z-50 max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2 text-center text-xs font-semibold text-white shadow-xl md:top-4"
        >
          {toast}
        </div>
      )}

      {/* Swiggy MCP Demo Explanation Modal */}
      <SwiggyInfoModal open={swiggyModalOpen} onClose={() => setSwiggyModalOpen(false)} />
    </main>
  );
}
