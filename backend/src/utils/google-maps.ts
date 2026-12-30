const ALLOWED_SHORT_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "g.co",
]);

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function extractCoordsFromMapsInput(
  raw: string,
): { lat: number; lng: number } | null {
  const text = raw.trim();
  if (!text) return null;

  // 1. Exact pin coords inside Google Maps data param: !3d10.8384!4d106.6657
  const dataPinMatch = text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (dataPinMatch) {
    const lat = Number(dataPinMatch[1]);
    const lng = Number(dataPinMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 2. Query parameters: ?q=lat,lng | &query=lat,lng | &ll=lat,lng | &center=lat,lng | &destination=lat,lng
  const queryMatch = text.match(
    /[?&](?:q|query|ll|center|destination)=(-?\d+(?:\.\d+)?)(?:%2C|,)\s*(-?\d+(?:\.\d+)?)/i,
  );
  if (queryMatch) {
    const lat = Number(queryMatch[1]);
    const lng = Number(queryMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 3. Viewport coords in path: /@10.8384,106.6657,17z
  const atMatch = text.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 4. Plain "lat, lng"
  const rawMatch = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (rawMatch) {
    const lat = Number(rawMatch[1]);
    const lng = Number(rawMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

export async function resolveGoogleMapsCoords(
  raw: string,
): Promise<{ lat: number; lng: number } | null> {
  const direct = extractCoordsFromMapsInput(raw);
  if (direct) return direct;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(raw.trim());
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    return null;
  }
  const host = parsedUrl.hostname.toLowerCase();
  const isGoogleMapsHost =
    ALLOWED_SHORT_HOSTS.has(host) ||
    host === "google.com" ||
    host === "www.google.com" ||
    host === "maps.google.com" ||
    host === "google.com.vn" ||
    host === "www.google.com.vn" ||
    host === "maps.google.com.vn";

  if (!isGoogleMapsHost) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(parsedUrl.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; PitchMatchBot/1.0)",
      },
    });
    const fromFinalUrl = extractCoordsFromMapsInput(res.url);
    if (fromFinalUrl) return fromFinalUrl;

    // Fallback: some short links embed canonical/meta URL in HTML
    const body = await res.text();
    return extractCoordsFromMapsInput(body.slice(0, 20000));
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
