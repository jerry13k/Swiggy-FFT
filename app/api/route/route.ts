import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { EnvConfigError, requireOrsEnv } from "@/lib/env";
import type { RouteResponse, RouteStep } from "@/lib/types";

const requestSchema = z.object({
  origin: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  destination: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  mode: z.enum(["driving-car", "foot-walking", "cycling-regular"]),
});

// Simple in-memory cache keyed by rounded coordinates (4 dp ≈ 11 m) + mode
const routeCache = new Map<string, { value: RouteResponse; expiresAt: number }>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes
const MAX_CACHE_ENTRIES = 300;

// Per-IP sliding window rate limit: max 20 requests / minute
const rateBuckets = new Map<string, number[]>();
const RATE_LIMIT_MAX = 20;
const RATE_WINDOW_MS = 60_000;

function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "unknown";
  return req.headers.get("x-real-ip") || "local";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (rateBuckets.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_LIMIT_MAX) {
    rateBuckets.set(ip, hits);
    return true;
  }
  hits.push(now);
  rateBuckets.set(ip, hits);
  return false;
}

function isSameOrigin(req: NextRequest): boolean {
  const host = req.headers.get("host");
  if (!host) return true;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const referer = req.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  return true;
}

function cacheKey(
  o: { lat: number; lng: number },
  d: { lat: number; lng: number },
  mode: string,
): string {
  return `${mode}:${o.lat.toFixed(4)},${o.lng.toFixed(4)}->${d.lat.toFixed(4)},${d.lng.toFixed(4)}`;
}

interface OrsGeoJsonResponse {
  features?: Array<{
    geometry?: GeoJSON.LineString;
    properties?: {
      summary?: { distance?: number; duration?: number };
      segments?: Array<{
        steps?: Array<{
          distance?: number;
          duration?: number;
          instruction?: string;
          name?: string;
          type?: number;
        }>;
      }>;
    };
  }>;
  error?: { message?: string };
}

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
  }

  const ip = getClientIp(req);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many route requests. Please wait a moment and try again." },
      { status: 429 },
    );
  }

  let orsEnv: { apiKey: string; baseUrl: string };
  try {
    orsEnv = requireOrsEnv();
  } catch (err) {
    if (err instanceof EnvConfigError) {
      return NextResponse.json(
        {
          error: "Directions API key is not configured. Use Open in Google Maps below.",
          code: "ORS_KEY_MISSING",
        },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: "Directions service unavailable." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid coordinates or travel mode." },
      { status: 400 },
    );
  }

  const { origin, destination, mode } = parsed.data;
  const key = cacheKey(origin, destination, mode);
  const now = Date.now();
  const cached = routeCache.get(key);
  if (cached && cached.expiresAt > now) {
    return NextResponse.json({ ...cached.value, cached: true });
  }

  // IMPORTANT: ORS expects coordinates in [longitude, latitude] order
  const endpoint = `${orsEnv.baseUrl}/v2/directions/${mode}/geojson`;

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: orsEnv.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json, application/geo+json",
      },
      body: JSON.stringify({
        coordinates: [
          [origin.lng, origin.lat],
          [destination.lng, destination.lat],
        ],
        instructions: true,
        language: "en",
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!upstream.ok) {
      if (upstream.status === 429) {
        return NextResponse.json(
          { error: "Directions quota reached temporarily. Try Open in Google Maps below." },
          { status: 429 },
        );
      }
      return NextResponse.json(
        { error: "Could not calculate a route right now. Try Open in Google Maps below." },
        { status: 502 },
      );
    }

    const data = (await upstream.json()) as OrsGeoJsonResponse;
    const feature = data.features?.[0];
    const summary = feature?.properties?.summary;
    const geometry = feature?.geometry;

    if (!feature || !geometry || geometry.type !== "LineString" || !summary) {
      return NextResponse.json(
        { error: "No route found between these two points." },
        { status: 404 },
      );
    }

    const rawSteps = feature.properties?.segments?.[0]?.steps ?? [];
    const steps: RouteStep[] = rawSteps.map((s) => ({
      distance: Number(s.distance ?? 0),
      duration: Number(s.duration ?? 0),
      instruction: String(s.instruction ?? "Continue"),
      name: String(s.name ?? ""),
      type: Number(s.type ?? 0),
    }));

    const result: RouteResponse = {
      mode,
      distance: Number(summary.distance ?? 0),
      duration: Number(summary.duration ?? 0),
      geometry,
      steps,
    };

    if (routeCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = routeCache.keys().next().value;
      if (oldestKey) routeCache.delete(oldestKey);
    }
    routeCache.set(key, { value: result, expiresAt: now + CACHE_TTL_MS });

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Route lookup timed out. Use Open in Google Maps below." },
      { status: 502 },
    );
  }
}
