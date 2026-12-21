export function extractCoordsFromGoogleMapsUrl(
  urlStr: string,
): { lat: number; lng: number } | null {
  // Prefer !3d{lat}!4d{lng} (exact pin coordinates) over @lat,lng (map viewport center)
  const pinMatch = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(urlStr);
  if (pinMatch && pinMatch[1] && pinMatch[2]) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const atMatch = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(urlStr);
  if (atMatch && atMatch[1] && atMatch[2]) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // Fallback for ?q=lat,lng or ?ll=lat,lng
  try {
    const parsed = new URL(urlStr);
    const q = parsed.searchParams.get("q") || parsed.searchParams.get("ll") || parsed.searchParams.get("destination");
    if (q) {
      const pair = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(q.trim());
      if (pair && pair[1] && pair[2]) {
        const lat = Number(pair[1]);
        const lng = Number(pair[2]);
        if (isValidLatLng(lat, lng)) return { lat, lng };
      }
    }
  } catch {
    // invalid url
  }

  return null;
}

export function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

const ALLOWED_MAPS_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "www.google.com",
  "google.com",
  "maps.google.com",
]);

export function isAllowedGoogleMapsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return (u.protocol === "https:" || u.protocol === "http:") && ALLOWED_MAPS_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}
