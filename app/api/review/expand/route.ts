import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { extractCoordsFromGoogleMapsUrl, isAllowedGoogleMapsUrl } from "@/lib/maps-link";

const expandSchema = z.object({
  url: z.string().url(),
});

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not available in production." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const parsed = expandSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please paste a valid URL." }, { status: 400 });
  }

  const inputUrl = parsed.data.url.trim();
  if (!isAllowedGoogleMapsUrl(inputUrl)) {
    return NextResponse.json(
      { error: "Only Google Maps links (google.com/maps or maps.app.goo.gl) are accepted." },
      { status: 400 },
    );
  }

  // First try direct parse before making any network call
  const direct = extractCoordsFromGoogleMapsUrl(inputUrl);
  if (direct) {
    return NextResponse.json({ ...direct, expandedUrl: inputUrl });
  }

  try {
    const res = await fetch(inputUrl, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": "FEXI-Map/0.1 (dev-review-link-expander)" },
      signal: AbortSignal.timeout(8_000),
    });
    const finalUrl = res.url || inputUrl;
    const coords = extractCoordsFromGoogleMapsUrl(finalUrl);
    if (coords) {
      return NextResponse.json({ ...coords, expandedUrl: finalUrl });
    }
    return NextResponse.json(
      { error: "Could not find coordinates (@lat,lng or !3d!4d) in the expanded link.", expandedUrl: finalUrl },
      { status: 422 },
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to follow the short Google Maps link. Try pasting the full browser URL." },
      { status: 502 },
    );
  }
}
