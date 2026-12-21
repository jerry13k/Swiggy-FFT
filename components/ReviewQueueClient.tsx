"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import Map, { Marker, NavigationControl, type MapLayerMouseEvent } from "react-map-gl/maplibre";
import { ArrowLeft, CheckCircle2, ExternalLink, Link2, Loader2, MapPin, Trash2 } from "lucide-react";
import type { GeoCandidate, ReviewQueueItem } from "@/lib/types";

interface ReviewQueueClientProps {
  initialQueue: ReviewQueueItem[];
  mapStyleUrl: string;
  centerLat: number;
  centerLng: number;
}

export function ReviewQueueClient({
  initialQueue,
  mapStyleUrl,
  centerLat,
  centerLng,
}: ReviewQueueClientProps) {
  const [queue, setQueue] = useState<ReviewQueueItem[]>(initialQueue);
  const [activeId, setActiveId] = useState<string | null>(initialQueue[0]?.id ?? null);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapsUrl, setMapsUrl] = useState("");
  const [expanding, setExpanding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeItem = queue.find((q) => q.id === activeId) ?? null;

  const advance = useCallback(
    (removedId: string) => {
      const nextQueue = queue.filter((q) => q.id !== removedId);
      setQueue(nextQueue);
      setActiveId(nextQueue[0]?.id ?? null);
      setPickedCoords(null);
      setMapsUrl("");
    },
    [queue],
  );

  const saveOverride = async (payload: Record<string, unknown>, label: string) => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; note?: string };
      if (!res.ok) {
        setError(data.error || "Failed to save override.");
        return;
      }
      setMessage(`${label}. Re-run \`npm run ingest\` to merge into places.json.`);
      advance(String(payload.id));
    } catch {
      setError("Network error while saving.");
    } finally {
      setSaving(false);
    }
  };

  const handleCandidatePick = (item: ReviewQueueItem, c: GeoCandidate) => {
    void saveOverride(
      {
        id: item.id,
        canonicalName: item.canonicalName,
        lat: c.lat,
        lng: c.lng,
        address: c.displayName,
        area: item.areaHint,
        osm: c.osmType && c.osmId ? { type: c.osmType, id: c.osmId } : undefined,
        cuisine: c.cuisine,
        openingHours: c.openingHours,
      },
      `Saved ${item.canonicalName} at ${c.name}`,
    );
  };

  const handleExpandMapsUrl = async () => {
    if (!mapsUrl.trim()) return;
    setExpanding(true);
    setError(null);
    try {
      const res = await fetch("/api/review/expand", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: mapsUrl.trim() }),
      });
      const data = (await res.json()) as { lat?: number; lng?: number; error?: string };
      if (!res.ok || data.lat === undefined || data.lng === undefined) {
        setError(data.error || "Could not extract coordinates from that link.");
        return;
      }
      setPickedCoords({ lat: data.lat, lng: data.lng });
      setMessage(`Extracted coordinates: ${data.lat.toFixed(6)}, ${data.lng.toFixed(6)}`);
    } catch {
      setError("Could not expand link.");
    } finally {
      setExpanding(false);
    }
  };

  const handleMapClick = (e: MapLayerMouseEvent) => {
    setPickedCoords({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    setMessage(`Selected on map: ${e.lngLat.lat.toFixed(6)}, ${e.lngLat.lng.toFixed(6)}`);
  };

  return (
    <div className="flex h-dvh flex-col bg-[#FAFAF8] md:flex-row">
      {/* Left list + detail */}
      <div className="flex w-full flex-col border-r border-stone-200 bg-white md:w-[480px]">
        <header className="border-b border-stone-200 px-4 py-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to FEXI Map
          </Link>
          <div className="mt-2 flex items-center justify-between">
            <div>
              <h1 className="text-lg font-extrabold text-stone-900">Review Queue (dev only)</h1>
              <p className="text-xs text-stone-500">
                {queue.length} places pending manual pin · Disabled in production
              </p>
            </div>
          </div>
          {message && (
            <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-900">
              {message}
            </div>
          )}
          {error && (
            <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800">
              {error}
            </div>
          )}
        </header>

        {queue.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-600" />
            <h2 className="mt-3 text-base font-bold text-stone-900">Review queue is empty</h2>
            <p className="mt-1 text-xs text-stone-600">
              All unresolved places have been reviewed and saved to{" "}
              <code className="rounded bg-stone-100 px-1 py-0.5">data/manual-locations.json</code>.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 fexi-scroll">
            {/* Item selector */}
            <div className="flex flex-wrap gap-1.5">
              {queue.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveId(item.id);
                    setPickedCoords(null);
                    setError(null);
                    setMessage(null);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                    item.id === activeId
                      ? "border-[#E85D04] bg-orange-50 text-[#E85D04]"
                      : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  {item.canonicalName} ({item.mentions})
                </button>
              ))}
            </div>

            {activeItem && (
              <div className="space-y-4">
                <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-extrabold text-stone-900">
                        {activeItem.canonicalName}
                      </h2>
                      <p className="text-xs text-stone-500">
                        {activeItem.category}
                        {activeItem.areaHint ? ` · ${activeItem.areaHint}` : ""} ·{" "}
                        {activeItem.mentions} mentions · {activeItem.memberCount} members
                      </p>
                    </div>
                  </div>
                  <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900">
                    Reason queued: {activeItem.reason}
                  </p>
                  {activeItem.quotes.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-stone-500">
                        Group quotes
                      </p>
                      {activeItem.quotes.map((q, i) => (
                        <p
                          key={i}
                          className="rounded-lg bg-white border border-stone-200 p-2 text-xs text-stone-700"
                        >
                          &ldquo;{q.text}&rdquo;{" "}
                          <span className="text-stone-400">
                            — {q.memberAlias} ({q.date})
                          </span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {/* Option (a): Candidates */}
                <section>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-stone-600">
                    (a) Pick a candidate
                  </h3>
                  {activeItem.candidates.length === 0 ? (
                    <p className="mt-1.5 text-xs text-stone-500">No OSM candidates returned.</p>
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      {activeItem.candidates.map((c, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={saving}
                          onClick={() => handleCandidatePick(activeItem, c)}
                          className="w-full rounded-xl border border-stone-200 bg-white p-2.5 text-left hover:border-[#E85D04] hover:bg-orange-50/40"
                        >
                          <div className="flex items-center justify-between text-xs font-bold text-stone-900">
                            <span>{c.name || "Unnamed result"}</span>
                            <span className="text-[10px] font-semibold uppercase text-stone-500">
                              {c.source} · sim {c.similarity.toFixed(2)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-stone-500 line-clamp-2">
                            {c.displayName}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                {/* Option (b) & (c): Paste Google Maps link or click map */}
                <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-stone-600">
                    (b) Click the map OR (c) Paste a Google Maps link
                  </h3>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Link2 className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                      <input
                        type="url"
                        value={mapsUrl}
                        onChange={(e) => setMapsUrl(e.target.value)}
                        placeholder="https://maps.app.goo.gl/... or full URL"
                        className="w-full rounded-lg border border-stone-300 py-1.5 pr-2 pl-8 text-xs text-stone-900"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={expanding || !mapsUrl.trim()}
                      onClick={handleExpandMapsUrl}
                      className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
                    >
                      {expanding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Extract"}
                    </button>
                  </div>

                  {pickedCoords && (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-orange-50 border border-orange-200 p-2.5 text-xs">
                      <span className="font-mono text-stone-800">
                        {pickedCoords.lat.toFixed(6)}, {pickedCoords.lng.toFixed(6)}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            saveOverride(
                              {
                                id: activeItem.id,
                                canonicalName: activeItem.canonicalName,
                                lat: pickedCoords.lat,
                                lng: pickedCoords.lng,
                                area: activeItem.areaHint,
                              },
                              `Saved manual pin for ${activeItem.canonicalName}`,
                            )
                          }
                          className="rounded-lg bg-[#E85D04] px-3 py-1 font-bold text-white hover:bg-[#d15203]"
                        >
                          Save pin
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            saveOverride(
                              {
                                id: activeItem.id,
                                canonicalName: activeItem.canonicalName,
                                lat: pickedCoords.lat,
                                lng: pickedCoords.lng,
                                area: activeItem.areaHint,
                                closed: true,
                              },
                              `Saved ${activeItem.canonicalName} as closed`,
                            )
                          }
                          className="rounded-lg border border-rose-300 bg-white px-2 py-1 font-semibold text-rose-700"
                        >
                          Mark closed
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1">
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activeItem.canonicalName + " Jamshedpur")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600 hover:text-stone-900"
                    >
                      Search in Google Maps <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        saveOverride(
                          {
                            id: activeItem.id,
                            canonicalName: activeItem.canonicalName,
                            ignore: true,
                          },
                          `Ignored ${activeItem.canonicalName}`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      (d) Ignore
                    </button>
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right map picker */}
      <div className="relative h-64 flex-1 md:h-full">
        <Map
          mapStyle={mapStyleUrl}
          initialViewState={{ latitude: centerLat, longitude: centerLng, zoom: 13 }}
          cursor="crosshair"
          onClick={handleMapClick}
          style={{ width: "100%", height: "100%" }}
        >
          <NavigationControl position="top-right" showCompass={false} />
          {activeItem?.candidates.map((c, idx) => (
            <Marker key={idx} longitude={c.lng} latitude={c.lat} anchor="bottom">
              <div
                title={`${c.name} (${c.source})`}
                className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-stone-700 text-[10px] font-bold text-white shadow"
              >
                {idx + 1}
              </div>
            </Marker>
          ))}
          {pickedCoords && (
            <Marker longitude={pickedCoords.lng} latitude={pickedCoords.lat} anchor="bottom">
              <MapPin className="h-8 w-8 fill-[#E85D04] text-white drop-shadow" />
            </Marker>
          )}
        </Map>
      </div>
    </div>
  );
}
