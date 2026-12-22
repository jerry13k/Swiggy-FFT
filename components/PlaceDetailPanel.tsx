"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  CalendarCheck,
  Clock,
  ExternalLink,
  Eye,
  Info,
  MapPin,
  MessageSquareQuote,
  Navigation,
  Share2,
  Star,
  Users,
  UtensilsCrossed,
  AlertTriangle,
} from "lucide-react";
import { getCategoryMeta } from "@/lib/categories";
import type { Place, RouteMode, RouteResponse, SwiggyMode } from "@/lib/types";
import { DirectionsPanel } from "./DirectionsPanel";
import { SentimentBar } from "./SentimentBar";
import { VegMarker } from "./VegMarker";

interface PlaceDetailPanelProps {
  place: Place;
  swiggyMode: SwiggyMode;
  hasOrsKey: boolean;
  onBack: () => void;
  onShare: (place: Place) => void;
  onOpenSwiggyInfo: () => void;
  showDirections: boolean;
  onToggleDirections: () => void;
  origin: { lat: number; lng: number; label: string } | null;
  pickingOrigin: boolean;
  onTogglePickOrigin: () => void;
  onUseMyLocation: () => void;
  locating: boolean;
  locationError: string | null;
  routeMode: RouteMode;
  onRouteModeChange: (mode: RouteMode) => void;
  route: RouteResponse | null;
  routeLoading: boolean;
  routeError: string | null;
  onClearRoute: () => void;
}

const SOURCE_LABELS: Record<Place["locationSource"], string> = {
  nominatim: "OSM Nominatim",
  photon: "OSM Photon",
  manual: "Manual pin",
};

const SENTIMENT_BADGE = {
  pos: "bg-emerald-50 text-emerald-800 border-emerald-200",
  neu: "bg-stone-100 text-stone-700 border-stone-200",
  neg: "bg-rose-50 text-rose-800 border-rose-200",
} as const;

const SENTIMENT_LABEL = {
  pos: "Positive",
  neu: "Neutral",
  neg: "Critical",
} as const;

function formatSnapshotTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    const datePart = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
    }).format(d);
    const timePart = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(d);
    return `${datePart}, ${timePart} IST`;
  } catch {
    return iso.slice(0, 10);
  }
}

export function PlaceDetailPanel({
  place,
  swiggyMode,
  hasOrsKey,
  onBack,
  onShare,
  onOpenSwiggyInfo,
  showDirections,
  onToggleDirections,
  origin,
  pickingOrigin,
  onTogglePickOrigin,
  onUseMyLocation,
  locating,
  locationError,
  routeMode,
  onRouteModeChange,
  route,
  routeLoading,
  routeError,
  onClearRoute,
}: PlaceDetailPanelProps) {
  const [selectedDish, setSelectedDish] = useState<string | null>(null);
  const cat = getCategoryMeta(place.category);
  const hasCoords = Number.isFinite(place.lat) && Number.isFinite(place.lng);
  const streetViewUrl = hasCoords
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${place.lat},${place.lng}`
    : null;

  const matchingReviewIndexes = useMemo(() => {
    if (!selectedDish) return new Set<number>();
    const lower = selectedDish.toLowerCase();
    const s = new Set<number>();
    place.reviews.forEach((r, idx) => {
      const tagged = r.dishes?.some((d) => d.toLowerCase() === lower);
      const textHit = r.text.toLowerCase().includes(lower);
      if (tagged || textHit) s.add(idx);
    });
    return s;
  }, [place.reviews, selectedDish]);

  const orderedReviews = useMemo(() => {
    if (!selectedDish) return place.reviews.map((r, idx) => ({ r, idx, highlighted: false }));
    return place.reviews
      .map((r, idx) => ({ r, idx, highlighted: matchingReviewIndexes.has(idx) }))
      .sort((a, b) => Number(b.highlighted) - Number(a.highlighted));
  }, [place.reviews, selectedDish, matchingReviewIndexes]);

  return (
    <div className="flex h-full flex-col bg-white">
      {/* Top sticky header */}
      <div className="shrink-0 border-b border-stone-200 px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-100 hover:text-stone-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to results
        </button>

        <div className="mt-2 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-stone-900 leading-tight">
              {place.name}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cat.bgClass} ${cat.textClass}`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cat.color }} />
                {cat.label}
              </span>
              {(place.city || place.area) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                  <MapPin className="h-3 w-3 text-stone-500" />
                  {[place.area, place.city].filter(Boolean).join(", ")}
                </span>
              )}
              {place.groupFavourite && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                  <Star className="h-3 w-3 fill-amber-500 text-amber-600" />
                  Group favourite
                </span>
              )}
              {place.closed && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                  <AlertTriangle className="h-3 w-3" />
                  Reported closed
                </span>
              )}
              {typeof place.swiggyRating === "number" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800 tabular-nums">
                  Swiggy ★ {place.swiggyRating.toFixed(1)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Metadata row */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 tabular-nums">
          <span className="inline-flex items-center gap-1 font-semibold text-stone-800">
            <MessageSquareQuote className="h-3.5 w-3.5 text-[#E85D04]" />
            {place.mentions} {place.mentions === 1 ? "mention" : "mentions"}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="h-3.5 w-3.5 text-stone-400" />
            {place.memberCount} {place.memberCount === 1 ? "member" : "members"}
          </span>
          {place.lastMentioned && <span>Last: {place.lastMentioned}</span>}
        </div>

        <div className="mt-2.5">
          <SentimentBar sentiment={place.sentiment} showLabels height="md" />
        </div>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-5 fexi-scroll">
        {/* Primary action buttons */}
        <div className="flex flex-wrap gap-2">
          {hasCoords ? (
            <>
              <button
                type="button"
                onClick={onToggleDirections}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition ${
                  showDirections
                    ? "bg-[#E85D04] text-white shadow-xs"
                    : "bg-stone-900 text-white hover:bg-stone-800"
                }`}
              >
                <Navigation className="h-3.5 w-3.5" />
                Directions
              </button>
              <button
                type="button"
                onClick={() => onShare(place)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-50"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
              {streetViewUrl && (
                <a
                  href={streetViewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-50"
                  title="Open Google Maps street-level view in a new tab"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Street level
                  <ExternalLink className="h-3 w-3 text-stone-400" />
                </a>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onShare(place)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-50"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
              <span className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                Pin pending (set on /admin/review)
              </span>
            </>
          )}
        </div>

        {/* Directions panel */}
        {showDirections && (
          <DirectionsPanel
            place={place}
            origin={origin}
            pickingOrigin={pickingOrigin}
            onTogglePickOrigin={onTogglePickOrigin}
            onUseMyLocation={onUseMyLocation}
            locating={locating}
            locationError={locationError}
            mode={routeMode}
            onModeChange={onRouteModeChange}
            route={route}
            loading={routeLoading}
            error={routeError}
            hasOrsKey={hasOrsKey}
            onClearRoute={onClearRoute}
            onClose={onToggleDirections}
          />
        )}

        {/* Swiggy Adapter Section (strictly obeys mode rules, brand guidelines, zero invented URLs) */}
        <section aria-label="Swiggy availability" className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
          {swiggyMode === "mock" ? (
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-stone-700">
                  Swiggy: not connected (demo)
                </p>
                <p className="mt-0.5 text-[11px] text-stone-500">
                  Live Food &amp; Dineout data appears when snapshot or live mode is enabled.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSwiggyInfo}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100"
              >
                <Info className="h-3.5 w-3.5 text-[#E85D04]" />
                How it works
              </button>
            </div>
          ) : place.swiggy?.notOnSwiggy ? (
            <div className="space-y-1">
              <p className="text-xs font-bold text-stone-800">
                Not on Swiggy{" "}
                {place.swiggy.checkedAt ? `(checked ${place.swiggy.checkedAt.slice(0, 10)})` : ""}
              </p>
              <p className="text-[11px] text-stone-500">
                Neither Swiggy Food delivery nor Dineout matched this spot within 3 km.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Brand attribution (text-only per Swiggy Brand Guidelines when badge asset is absent) */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-stone-700">
                  {place.swiggy?.food && <span>Powered by Swiggy</span>}
                  {place.swiggy?.food && place.swiggy?.dineout && <span className="text-stone-300">·</span>}
                  {place.swiggy?.dineout && <span>Powered by Dineout</span>}
                  {!place.swiggy?.food && !place.swiggy?.dineout && <span>Swiggy snapshot</span>}
                </div>
                {place.swiggy?.checkedAt && (
                  <span className="text-stone-500">
                    Snapshot: {formatSnapshotTimestamp(place.swiggy.checkedAt)}
                  </span>
                )}
              </div>

              {/* Metadata grid */}
              {(place.swiggy?.rating !== undefined ||
                place.swiggy?.costForTwo ||
                place.swiggy?.availability) && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {place.swiggy?.rating !== undefined && (
                    <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-800 tabular-nums">
                      ★ {place.swiggy.rating.toFixed(1)}
                      {place.swiggy.totalRatings ? ` (${place.swiggy.totalRatings})` : ""}
                    </span>
                  )}
                  {place.swiggy?.costForTwo && (
                    <span className="rounded-md bg-white border border-stone-200 px-2 py-0.5 font-medium text-stone-700">
                      {place.swiggy.costForTwo}
                    </span>
                  )}
                  {place.swiggy?.availability && (
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                        place.swiggy.availability === "OPEN"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-amber-50 border-amber-200 text-amber-900"
                      }`}
                    >
                      {place.swiggy.availability}
                    </span>
                  )}
                </div>
              )}

              {place.swiggy?.cuisines && place.swiggy.cuisines.length > 0 && (
                <p className="text-[11px] text-stone-600">
                  Cuisines: {place.swiggy.cuisines.join(", ")}
                </p>
              )}

              {/* Dineout offers & deal titles */}
              {((place.swiggy?.offers && place.swiggy.offers.length > 0) ||
                (place.swiggy?.dealTitles && place.swiggy.dealTitles.length > 0)) && (
                <div className="space-y-1 rounded-lg border border-purple-200 bg-purple-50/60 p-2.5 text-[11px] text-purple-950">
                  <p className="font-bold">Dineout offers &amp; deals</p>
                  {place.swiggy.offers?.map((o, i) => (
                    <p key={i}>• {o.title}{o.description ? ` — ${o.description}` : ""}</p>
                  ))}
                  {place.swiggy.dealTitles?.map((d, i) => (
                    <p key={`deal-${i}`}>• {d}</p>
                  ))}
                </div>
              )}

              {/* Matched dishes with live price & "as of" date */}
              {place.swiggy?.matchedDishes && place.swiggy.matchedDishes.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-stone-200 bg-white p-2.5">
                  <p className="text-[11px] font-bold text-stone-700">
                    Matched menu items (as of {place.swiggy.checkedAt.slice(0, 10)})
                  </p>
                  {place.swiggy.matchedDishes.map((d, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <VegMarker veg={d.isVeg === true ? "veg" : d.isVeg === false ? "non_veg" : "unknown"} />
                        <span className="truncate font-medium text-stone-800">{d.swiggyItemName}</span>
                        {d.inStock === false && (
                          <span className="shrink-0 rounded bg-rose-50 px-1 text-[10px] font-semibold text-rose-700">
                            Out of stock
                          </span>
                        )}
                      </div>
                      {typeof d.price === "number" && (
                        <span className="shrink-0 font-bold text-stone-900 tabular-nums">
                          ₹{d.price}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Actions: ONLY when matching ID exists; prefer API-returned URL, otherwise honest Swiggy search link */}
              {place.swiggy?.foodId || place.swiggy?.dineoutId ? (
                <div className="flex flex-wrap gap-2">
                  {place.swiggy.food && place.swiggy.foodId && (
                    place.swiggy.foodUrl ? (
                      <a
                        href={place.swiggy.foodUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 min-w-[140px] min-h-[40px] touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-[#E85D04] px-3 py-2 text-xs font-bold text-white hover:bg-[#d15203]"
                      >
                        <UtensilsCrossed className="h-3.5 w-3.5 shrink-0" />
                        Order on Swiggy
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <a
                        href={`https://www.swiggy.com/search?query=${encodeURIComponent(
                          `${place.swiggy.swiggyName || place.name} ${place.city || "Jamshedpur"}`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 min-w-[140px] min-h-[40px] touch-manipulation items-center justify-center gap-1.5 rounded-xl bg-[#E85D04] px-3 py-2 text-xs font-bold text-white hover:bg-[#d15203]"
                        title={`Search "${place.swiggy.swiggyName || place.name}" on Swiggy Food`}
                      >
                        <UtensilsCrossed className="h-3.5 w-3.5 shrink-0" />
                        Search on Swiggy
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    )
                  )}
                  {place.swiggy.dineout && place.swiggy.dineoutId && (
                    place.swiggy.dineoutUrl ? (
                      <a
                        href={place.swiggy.dineoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 min-w-[140px] min-h-[40px] touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[#E85D04] bg-white px-3 py-2 text-xs font-bold text-[#E85D04] hover:bg-orange-50"
                      >
                        <CalendarCheck className="h-3.5 w-3.5 shrink-0" />
                        Book a table
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <a
                        href={`https://www.swiggy.com/search?query=${encodeURIComponent(
                          `${place.swiggy.swiggyName || place.name} ${place.city || "Jamshedpur"}`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 min-w-[140px] min-h-[40px] touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[#E85D04] bg-white px-3 py-2 text-xs font-bold text-[#E85D04] hover:bg-orange-50"
                        title={`Search "${place.swiggy.swiggyName || place.name}" on Swiggy Dineout`}
                      >
                        <CalendarCheck className="h-3.5 w-3.5 shrink-0" />
                        Find on Dineout
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    )
                  )}
                </div>
              ) : (
                <p className="text-xs text-stone-500">
                  No verified Swiggy match captured in this snapshot.
                </p>
              )}
            </div>
          )}
        </section>

        {/* OSM metadata (shown strictly when present) */}
        {(place.address || (place.cuisine && place.cuisine.length > 0) || place.openingHours) && (
          <section className="space-y-1.5 text-xs text-stone-600">
            <p className="leading-snug text-stone-700">{place.address}</p>
            {place.openingHours && (
              <p className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                <span>{place.openingHours}</span>
              </p>
            )}
            {place.cuisine && place.cuisine.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {place.cuisine.map((c) => (
                  <span
                    key={c}
                    className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] capitalize text-stone-700"
                  >
                    {c.replace(/_/g, " ")}
                  </span>
                ))}
              </div>
            )}
            <p className="pt-0.5 text-[11px] text-stone-400">
              Pin source: {SOURCE_LABELS[place.locationSource]}
              {place.osm ? ` (${place.osm.type} #${place.osm.id})` : ""}
            </p>
          </section>
        )}

        {/* Top dishes */}
        <section>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-stone-900">Top dishes</h3>
            {selectedDish && (
              <button
                type="button"
                onClick={() => setSelectedDish(null)}
                className="text-xs font-semibold text-[#E85D04] hover:underline"
              >
                Clear highlight
              </button>
            )}
          </div>
          {place.dishes.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-stone-200 p-3 text-xs text-stone-500">
              No specific dishes were named in the group chat for this spot.
            </p>
          ) : (
            <>
              <p className="mt-0.5 text-[11px] text-stone-500">
                Click a dish to highlight quotes mentioning it.
              </p>
              <div className="mt-2.5 space-y-1.5">
                {place.dishes.map((dish) => {
                  const active = selectedDish === dish.name;
                  return (
                    <button
                      key={dish.name}
                      type="button"
                      onClick={() => setSelectedDish(active ? null : dish.name)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                        active
                          ? "border-[#E85D04] bg-orange-50/80 ring-1 ring-[#E85D04]/30"
                          : "border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50"
                      }`}
                      aria-pressed={active}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <VegMarker veg={dish.veg} />
                        <span className="truncate text-xs font-semibold text-stone-900">
                          {dish.name}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 text-[11px] tabular-nums">
                        {typeof dish.price === "number" && (
                          <span className="font-semibold text-stone-700">₹{dish.price}</span>
                        )}
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 font-semibold text-stone-700">
                          {dish.mentions}×
                        </span>
                        <span className="hidden sm:inline text-emerald-700">+{dish.sentiment.pos}</span>
                        {dish.sentiment.neg > 0 && (
                          <span className="hidden sm:inline text-rose-700">-{dish.sentiment.neg}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Reviews / Quotes */}
        <section>
          <h3 className="text-sm font-bold text-stone-900">
            What the group says
            <span className="ml-1.5 text-xs font-medium text-stone-500 tabular-nums">
              ({place.reviews.length})
            </span>
          </h3>
          {place.reviews.length === 0 ? (
            <p className="mt-2 text-xs text-stone-500">No quoted comments available.</p>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              {orderedReviews.map(({ r, idx, highlighted }) => (
                <article
                  key={`${r.memberAlias}-${r.date}-${idx}`}
                  className={`rounded-xl border p-3 transition ${
                    highlighted
                      ? "border-[#E85D04] bg-orange-50/60 shadow-xs"
                      : "border-stone-200 bg-stone-50/60"
                  }`}
                >
                  <p className="text-xs leading-relaxed text-stone-800">&ldquo;{r.text}&rdquo;</p>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-stone-500">
                    <span className="font-medium text-stone-600">
                      {r.memberAlias} · {r.date}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-semibold ${SENTIMENT_BADGE[r.sentiment]}`}
                    >
                      {SENTIMENT_LABEL[r.sentiment]}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
