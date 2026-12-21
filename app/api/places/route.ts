import { NextResponse } from "next/server";
import { loadPlaces, loadStats } from "@/lib/data";
import { getRuntimeServerEnv } from "@/lib/env";
import { enrichPlacesWithSwiggy } from "@/lib/swiggy";

export const dynamic = "force-dynamic";

export async function GET() {
  const env = getRuntimeServerEnv();
  const rawPlaces = loadPlaces();
  const places = await enrichPlacesWithSwiggy(rawPlaces, env.swiggyMode);
  const stats = loadStats();

  return NextResponse.json({
    places,
    stats,
    config: {
      swiggyMode: env.swiggyMode,
      hasOrsKey: env.hasOrsKey,
      centerLat: env.cityCenterLat,
      centerLng: env.cityCenterLng,
    },
  });
}
