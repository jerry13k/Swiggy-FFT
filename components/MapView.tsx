"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Map, {
  AttributionControl,
  GeolocateControl,
  Layer,
  Marker,
  NavigationControl,
  Source,
  type LayerProps,
  type MapLayerMouseEvent,
  type MapRef,
} from "react-map-gl/maplibre";
import type { GeoJSONSource, LngLatBounds } from "maplibre-gl";
import { CATEGORY_LIST } from "@/lib/categories";
import type { MapBounds } from "@/lib/search";
import type { Place, RouteResponse } from "@/lib/types";

interface MapViewProps {
  mapStyleUrl: string;
  centerLat: number;
  centerLng: number;
  places: Place[];
  allPlaces?: Place[];
  cityFilter?: string;
  selectedPlaceId: string | null;
  hoveredPlaceId: string | null;
  onSelectPlace: (placeId: string) => void;
  onHoverPlace: (placeId: string | null) => void;
  onBoundsChange: (bounds: MapBounds) => void;
  pickingOrigin: boolean;
  onPickOrigin: (coords: { lat: number; lng: number }) => void;
  origin: { lat: number; lng: number; label: string } | null;
  route: RouteResponse | null;
  mobileBottomOffsetPx?: number;
}

const CATEGORY_COLOR_EXPRESSION = [
  "match",
  ["get", "category"],
  ...CATEGORY_LIST.flatMap((c) => [c.id, c.color]),
  "#475569",
] as unknown as string;

const clusterLayer: LayerProps = {
  id: "fexi-clusters",
  type: "circle",
  filter: ["has", "point_count"],
  paint: {
    "circle-color": [
      "step",
      ["get", "point_count"],
      "#E85D04",
      8,
      "#C2410C",
      20,
      "#9A3412",
    ],
    "circle-radius": ["step", ["get", "point_count"], 18, 8, 22, 20, 27],
    "circle-stroke-width": 3,
    "circle-stroke-color": "#FFFFFF",
    "circle-opacity": 0.94,
  },
};

const clusterCountLayer: LayerProps = {
  id: "fexi-cluster-count",
  type: "symbol",
  filter: ["has", "point_count"],
  layout: {
    "text-field": ["get", "point_count_abbreviated"],
    // Verified glyph font in OpenFreeMap Liberty style
    "text-font": ["Noto Sans Bold"],
    "text-size": 12,
    "text-allow-overlap": true,
  },
  paint: {
    "text-color": "#FFFFFF",
  },
};

const unclusteredPointLayer: LayerProps = {
  id: "fexi-unclustered-point",
  type: "circle",
  filter: ["!", ["has", "point_count"]],
  paint: {
    "circle-color": CATEGORY_COLOR_EXPRESSION as unknown as string,
    // Circle radius proportional to sqrt(mentions)
    "circle-radius": [
      "interpolate",
      ["linear"],
      ["sqrt", ["max", 1, ["get", "mentions"]]],
      1,
      8,
      2,
      11,
      3.5,
      15,
      5,
      18,
    ],
    "circle-stroke-width": 2.5,
    "circle-stroke-color": "#FFFFFF",
  },
};

const placeLabelLayer: LayerProps = {
  id: "fexi-place-labels",
  type: "symbol",
  minzoom: 13,
  filter: ["!", ["has", "point_count"]],
  layout: {
    "text-field": ["get", "name"],
    // Verified glyph font in OpenFreeMap Liberty style
    "text-font": ["Noto Sans Regular"],
    "text-size": 12,
    "text-offset": [0, 1.45],
    "text-anchor": "top",
    "text-max-width": 10,
  },
  paint: {
    "text-color": "#1C1917",
    "text-halo-color": "#FFFFFF",
    "text-halo-width": 1.6,
  },
};

const routeOutlineLayer: LayerProps = {
  id: "fexi-route-outline",
  type: "line",
  layout: { "line-join": "round", "line-cap": "round" },
  paint: {
    "line-color": "#FFFFFF",
    "line-width": 8,
    "line-opacity": 0.9,
  },
};

const routeLineLayer: LayerProps = {
  id: "fexi-route-line",
  type: "line",
  layout: { "line-join": "round", "line-cap": "round" },
  paint: {
    "line-color": "#2563EB",
    "line-width": 5,
    "line-opacity": 0.92,
  },
};

export function MapView({
  mapStyleUrl,
  centerLat,
  centerLng,
  places,
  allPlaces,
  cityFilter = "all",
  selectedPlaceId,
  hoveredPlaceId,
  onSelectPlace,
  onHoverPlace,
  onBoundsChange,
  pickingOrigin,
  onPickOrigin,
  origin,
  route,
  mobileBottomOffsetPx = 216,
}: MapViewProps) {
  const mapRef = useRef<MapRef | null>(null);
  const hasFittedInitial = useRef(false);
  const lastFittedCity = useRef<string>(cityFilter);
  const lastPannedPlaceId = useRef<string | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [cursor, setCursor] = useState<string>("grab");
  const [isMobile, setIsMobile] = useState(false);
  const [stackedChoice, setStackedChoice] = useState<Place[] | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const pinnedPlaces = useMemo(
    () => places.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)),
    [places],
  );

  const allPinnedPlaces = useMemo(
    () => (allPlaces ?? places).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)),
    [allPlaces, places],
  );

  const geojsonData = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: "FeatureCollection",
      features: pinnedPlaces.map((p) => ({
        type: "Feature",
        id: p.id,
        geometry: {
          type: "Point",
          coordinates: [p.lng, p.lat],
        },
        properties: {
          id: p.id,
          name: p.name,
          category: p.category,
          mentions: p.mentions,
          groupFavourite: p.groupFavourite,
        },
      })),
    }),
    [pinnedPlaces],
  );

  const highlightGeojson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(() => {
    const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
    for (const p of pinnedPlaces) {
      if (p.id === selectedPlaceId || p.id === hoveredPlaceId) {
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: [p.lng, p.lat] },
          properties: {
            id: p.id,
            mentions: p.mentions,
            isSelected: p.id === selectedPlaceId,
          },
        });
      }
    }
    return { type: "FeatureCollection", features };
  }, [pinnedPlaces, selectedPlaceId, hoveredPlaceId]);

  const highlightLayer = useMemo<LayerProps>(
    () => ({
      id: "fexi-highlight-ring",
      type: "circle",
      paint: {
        "circle-radius": [
          "interpolate",
          ["linear"],
          ["sqrt", ["max", 1, ["get", "mentions"]]],
          1,
          15,
          3.5,
          23,
          5,
          27,
        ],
        "circle-color": ["case", ["get", "isSelected"], "rgba(232, 93, 4, 0.24)", "rgba(28, 25, 23, 0.14)"],
        "circle-stroke-width": ["case", ["get", "isSelected"], 3, 2],
        "circle-stroke-color": ["case", ["get", "isSelected"], "#E85D04", "#1C1917"],
      },
    }),
    [],
  );

  const routeGeojson = useMemo<GeoJSON.FeatureCollection<GeoJSON.LineString> | null>(() => {
    if (!route) return null;
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: route.geometry,
        },
      ],
    };
  }, [route]);

  const reportBounds = useCallback(
    (b: LngLatBounds | undefined) => {
      if (!b) return;
      onBoundsChange({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
      });
    },
    [onBoundsChange],
  );

  const fitAllPlaces = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map || pinnedPlaces.length === 0) return;

    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const p of pinnedPlaces) {
      minLng = Math.min(minLng, p.lng);
      maxLng = Math.max(maxLng, p.lng);
      minLat = Math.min(minLat, p.lat);
      maxLat = Math.max(maxLat, p.lat);
    }

    if (pinnedPlaces.length === 1) {
      map.easeTo({
        center: [minLng, minLat],
        zoom: 15,
        duration: 500,
        padding: isMobile ? { top: 48, bottom: mobileBottomOffsetPx, left: 24, right: 24 } : 0,
      });
    } else {
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        {
          padding: isMobile
            ? { top: 56, bottom: mobileBottomOffsetPx + 20, left: 32, right: 48 }
            : { top: 64, bottom: 80, left: 64, right: 64 },
          maxZoom: 15,
          duration: 600,
        },
      );
    }
  }, [pinnedPlaces, isMobile, mobileBottomOffsetPx]);

  // Fit bounds once on load when places exist (skip if user already selected a place via URL)
  useEffect(() => {
    if (!mapLoaded || hasFittedInitial.current || pinnedPlaces.length === 0) return;
    if (selectedPlaceId) {
      hasFittedInitial.current = true;
      return;
    }
    hasFittedInitial.current = true;
    fitAllPlaces();
  }, [mapLoaded, pinnedPlaces.length, selectedPlaceId, fitAllPlaces]);

  // Fit bounds when cityFilter changes so switching cities flies the map smoothly
  useEffect(() => {
    if (!mapLoaded || !hasFittedInitial.current) return;
    if (lastFittedCity.current === cityFilter) return;
    lastFittedCity.current = cityFilter;
    setStackedChoice(null);
    if (!selectedPlaceId && pinnedPlaces.length > 0) {
      requestAnimationFrame(() => fitAllPlaces());
    }
  }, [mapLoaded, cityFilter, selectedPlaceId, pinnedPlaces.length, fitAllPlaces]);

  // Always resolve selected pin from ALL pinned places (even if hidden by a filter / clicked from Coverage!)
  const selectedPlaceObj = useMemo(
    () => (selectedPlaceId ? allPinnedPlaces.find((p) => p.id === selectedPlaceId) ?? null : null),
    [allPinnedPlaces, selectedPlaceId],
  );

  useEffect(() => {
    if (!selectedPlaceId) {
      lastPannedPlaceId.current = null;
      return;
    }
    if (!mapLoaded || !selectedPlaceObj) return;
    if (lastPannedPlaceId.current === selectedPlaceId) return;

    const map = mapRef.current?.getMap();
    if (!map) return;

    lastPannedPlaceId.current = selectedPlaceId;
    // Wait one animation frame so mobile/desktop sheet layout settles before flying
    requestAnimationFrame(() => {
      map.stop();
      map.flyTo({
        center: [selectedPlaceObj.lng, selectedPlaceObj.lat],
        zoom: Math.max(map.getZoom(), 15.6),
        duration: 650,
        essential: true,
        padding: isMobile
          ? { top: 56, bottom: Math.round(window.innerHeight * 0.48), left: 20, right: 20 }
          : { top: 40, bottom: 40, left: 40, right: 40 },
      });
    });
  }, [mapLoaded, selectedPlaceId, selectedPlaceObj, isMobile]);

  // Fit bounds to route when a route loads
  useEffect(() => {
    if (!route || route.geometry.coordinates.length < 2) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const c of route.geometry.coordinates) {
      const lng = c[0];
      const lat = c[1];
      if (lng === undefined || lat === undefined) continue;
      minLng = Math.min(minLng, lng);
      maxLng = Math.max(maxLng, lng);
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
    }
    if (Number.isFinite(minLng)) {
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        {
          padding: isMobile
            ? { top: 64, bottom: Math.round(window.innerHeight * 0.48) + 16, left: 32, right: 48 }
            : 72,
          maxZoom: 16,
          duration: 600,
        },
      );
    }
  }, [route, isMobile]);

  const handleClick = useCallback(
    async (e: MapLayerMouseEvent) => {
      if (pickingOrigin) {
        onPickOrigin({ lat: e.lngLat.lat, lng: e.lngLat.lng });
        return;
      }

      const feature = e.features?.[0];
      if (!feature) return;

      const map = mapRef.current?.getMap();
      if (feature.layer.id === "fexi-clusters" && map) {
        const clusterId = feature.properties?.cluster_id as number | undefined;
        const source = map.getSource("fexi-places") as GeoJSONSource | undefined;
        if (clusterId !== undefined && source) {
          const zoom = await source.getClusterExpansionZoom(clusterId);
          const coords = (feature.geometry as GeoJSON.Point).coordinates;
          map.easeTo({
            center: [coords[0]!, coords[1]!],
            zoom: zoom + 0.5,
            duration: 450,
          });
        }
        return;
      }

      if (feature.layer.id === "fexi-unclustered-point") {
        const id = feature.properties?.id;
        if (typeof id !== "string") return;
        const clicked = pinnedPlaces.find((p) => p.id === id);
        if (clicked) {
          // If 2+ places share nearly identical coordinates, offer a compact chooser popover
          const coLocated = pinnedPlaces.filter(
            (p) => Math.abs(p.lat - clicked.lat) < 0.00018 && Math.abs(p.lng - clicked.lng) < 0.00018,
          );
          if (coLocated.length > 1) {
            setStackedChoice(coLocated);
            return;
          }
        }
        setStackedChoice(null);
        onSelectPlace(id);
      }
    },
    [pickingOrigin, onPickOrigin, onSelectPlace, pinnedPlaces],
  );

  const handleMouseMove = useCallback(
    (e: MapLayerMouseEvent) => {
      if (pickingOrigin) {
        setCursor("crosshair");
        return;
      }
      const feature = e.features?.[0];
      if (!feature) {
        setCursor("grab");
        onHoverPlace(null);
        return;
      }
      setCursor("pointer");
      if (feature.layer.id === "fexi-unclustered-point") {
        const id = feature.properties?.id;
        onHoverPlace(typeof id === "string" ? id : null);
      } else {
        onHoverPlace(null);
      }
    },
    [pickingOrigin, onHoverPlace],
  );

  return (
    <div className="relative h-full w-full" aria-label="Interactive map of Jamshedpur food spots">
      <Map
        ref={mapRef}
        mapStyle={mapStyleUrl}
        initialViewState={{
          latitude: centerLat,
          longitude: centerLng,
          zoom: 12.6,
        }}
        interactiveLayerIds={pickingOrigin ? [] : ["fexi-clusters", "fexi-unclustered-point"]}
        cursor={pickingOrigin ? "crosshair" : cursor}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => onHoverPlace(null)}
        onLoad={(e) => {
          setMapLoaded(true);
          reportBounds(e.target.getBounds());
          if (!hasFittedInitial.current && !selectedPlaceId && pinnedPlaces.length > 0) {
            hasFittedInitial.current = true;
            fitAllPlaces();
          }
        }}
        onMoveEnd={(e) => reportBounds(e.target.getBounds())}
        attributionControl={false}
        style={{ width: "100%", height: "100%" }}
      >
        <NavigationControl position="top-right" showCompass={false} />
        <GeolocateControl position="top-right" trackUserLocation={false} />
        <AttributionControl
          position={isMobile ? "top-left" : "bottom-right"}
          compact={isMobile}
          customAttribution='Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> · Tiles © <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>'
        />

        {/* Route line layer */}
        {routeGeojson && (
          <Source id="fexi-route" type="geojson" data={routeGeojson}>
            <Layer {...routeOutlineLayer} />
            <Layer {...routeLineLayer} />
          </Source>
        )}

        {/* Highlight ring behind selected/hovered marker */}
        <Source id="fexi-highlights" type="geojson" data={highlightGeojson}>
          <Layer {...highlightLayer} />
        </Source>

        {/* Clustered places source */}
        <Source
          id="fexi-places"
          type="geojson"
          data={geojsonData}
          cluster={true}
          clusterRadius={50}
          clusterMaxZoom={14}
        >
          <Layer {...clusterLayer} />
          <Layer {...clusterCountLayer} />
          <Layer {...unclusteredPointLayer} />
          <Layer {...placeLabelLayer} />
        </Source>

        {/* Prominent top-layer marker for the currently selected place (always visible even when stacked at same mall/street) */}
        {selectedPlaceObj && (
          <Marker
            longitude={selectedPlaceObj.lng}
            latitude={selectedPlaceObj.lat}
            anchor="bottom"
            style={{ zIndex: 25 }}
          >
            <div className="pointer-events-none flex flex-col items-center">
              <div className="mb-1 whitespace-nowrap rounded-lg bg-stone-900 px-2.5 py-1 text-xs font-bold text-white shadow-lg ring-1 ring-white/20">
                {selectedPlaceObj.name}
              </div>
              <div className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#E85D04] shadow-xl">
                <span className="h-2.5 w-2.5 rounded-full bg-white" />
              </div>
            </div>
          </Marker>
        )}

        {/* Origin marker when routing */}
        {origin && (
          <Marker longitude={origin.lng} latitude={origin.lat} anchor="center">
            <div
              className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-blue-600 shadow-lg"
              aria-label={`Starting point: ${origin.label}`}
            >
              <div className="h-2 w-2 rounded-full bg-white" />
            </div>
          </Marker>
        )}
      </Map>

      {/* Crosshair banner when picking start point */}
      {pickingOrigin && (
        <div className="pointer-events-none absolute top-4 left-1/2 z-20 max-w-[calc(100%-6rem)] -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2 text-center text-xs font-semibold text-white shadow-lg">
          Tap anywhere on the map to set your starting point
        </div>
      )}

      {/* Chooser popover when clicking a pin shared by multiple venues */}
      {stackedChoice && stackedChoice.length > 1 && (
        <div
          role="dialog"
          aria-label="Multiple spots at this location"
          className="absolute top-14 left-1/2 z-40 w-[min(92vw,300px)] -translate-x-1/2 rounded-2xl border border-stone-200 bg-white p-3 shadow-2xl md:top-4"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-stone-100">
            <p className="text-xs font-bold text-stone-900">
              {stackedChoice.length} spots share this pin
            </p>
            <button
              type="button"
              onClick={() => setStackedChoice(null)}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-stone-500 hover:bg-stone-100"
            >
              Close
            </button>
          </div>
          <div className="mt-1.5 max-h-56 space-y-1 overflow-y-auto fexi-scroll">
            {stackedChoice.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setStackedChoice(null);
                  onSelectPlace(p.id);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs hover:bg-orange-50"
              >
                <span className="truncate font-semibold text-stone-900">{p.name}</span>
                <span className="shrink-0 text-[10px] text-stone-500 tabular-nums">
                  {p.mentions}×
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
