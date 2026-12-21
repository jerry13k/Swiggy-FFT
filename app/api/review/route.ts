import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { loadReviewQueue } from "@/lib/data";
import { loadManualLocations, saveManualLocations } from "@/lib/resolve";
import type { ManualLocationOverride } from "@/lib/types";

const PROCESSED_QUEUE_PATH = path.join(process.cwd(), "data", "processed", "review-queue.json");

const saveOverrideSchema = z.object({
  id: z.string().min(1),
  canonicalName: z.string().min(1),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  address: z.string().optional(),
  area: z.string().optional(),
  osm: z.object({ type: z.string(), id: z.number() }).optional(),
  cuisine: z.array(z.string()).optional(),
  openingHours: z.string().optional(),
  ignore: z.boolean().optional(),
  closed: z.boolean().optional(),
});

function disabledInProd() {
  return process.env.NODE_ENV === "production";
}

export async function GET() {
  if (disabledInProd()) {
    return NextResponse.json({ error: "Not available in production." }, { status: 404 });
  }
  return NextResponse.json({
    queue: loadReviewQueue(),
    overrides: loadManualLocations(),
  });
}

export async function POST(req: NextRequest) {
  if (disabledInProd()) {
    return NextResponse.json({ error: "Not available in production." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = saveOverrideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid override payload." }, { status: 400 });
  }

  const data = parsed.data;
  if (!data.ignore && (data.lat === undefined || data.lng === undefined)) {
    return NextResponse.json(
      { error: "Provide lat/lng coordinates or mark as ignored." },
      { status: 400 },
    );
  }

  const overrides = loadManualLocations();
  const entry: ManualLocationOverride = {
    name: data.canonicalName,
    lat: data.lat,
    lng: data.lng,
    address: data.address,
    area: data.area,
    osm: data.osm,
    cuisine: data.cuisine,
    openingHours: data.openingHours,
    ignore: data.ignore,
    closed: data.closed,
    updatedAt: new Date().toISOString(),
  };

  overrides[data.canonicalName] = entry;
  saveManualLocations(overrides);

  // Remove from current review-queue.json immediately so UI reflects resolution
  const remaining = loadReviewQueue().filter((item) => item.id !== data.id);
  fs.mkdirSync(path.dirname(PROCESSED_QUEUE_PATH), { recursive: true });
  fs.writeFileSync(PROCESSED_QUEUE_PATH, JSON.stringify(remaining, null, 2), "utf-8");

  return NextResponse.json({
    ok: true,
    savedKey: data.canonicalName,
    remainingCount: remaining.length,
    note: "Saved to data/manual-locations.json. Re-run `npm run ingest` to merge into places.json.",
  });
}
