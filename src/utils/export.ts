import { ExploreMarker, RouteOption, SharedDestination, Waypoint } from '../types';
import { createId } from './format';

export function buildGoogleMapsUrl(waypoints: Waypoint[]): string | null {
  const valid = waypoints.filter((w) => w.lat !== null && w.lng !== null);
  if (valid.length < 2) return null;

  const origin = `${valid[0].lat},${valid[0].lng}`;
  const destination = `${valid[valid.length - 1].lat},${valid[valid.length - 1].lng}`;
  const middle = valid.slice(1, -1).map((w) => `${w.lat},${w.lng}`);

  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving',
  });

  if (middle.length > 0) {
    params.set('waypoints', middle.join('|'));
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildWazeUrl(waypoints: Waypoint[]): string | null {
  const valid = waypoints.filter((w) => w.lat !== null && w.lng !== null);
  if (valid.length < 2) return null;
  const target = valid.length === 2 ? valid[1] : valid[valid.length - 1];
  return `https://waze.com/ul?ll=${target.lat},${target.lng}&navigate=yes`;
}

export function buildGoogleMapsTrafficUrl(center: { lat: number; lng: number }, zoom = 11): string {
  return `https://www.google.com/maps/@${center.lat.toFixed(5)},${center.lng.toFixed(5)},${zoom}z/data=!5m1!1e1`;
}

export function buildWazeLiveMapUrl(waypoints: Waypoint[], fallbackCenter?: { lat: number; lng: number }): string {
  const valid = waypoints.filter((w) => w.lat !== null && w.lng !== null);
  if (valid.length >= 2) {
    const origin = valid[0];
    const dest = valid[valid.length - 1];
    return `https://www.waze.com/es/live-map/directions?from=ll.${origin.lat}%2C${origin.lng}&to=ll.${dest.lat}%2C${dest.lng}`;
  }
  const lat = fallbackCenter?.lat ?? 4.65;
  const lng = fallbackCenter?.lng ?? -74.08;
  return `https://www.waze.com/es/live-map?latlng=${lat.toFixed(5)}%2C${lng.toFixed(5)}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerGpxDownload(gpxXml: string, name: string, fallbackSlug: string): void {
  const blob = new Blob([gpxXml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || fallbackSlug;
  link.href = url;
  link.download = `${safeName}.gpx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Delay revoke slightly so mobile browsers finish reading the blob
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadGpx(
  waypoints: Waypoint[],
  route: RouteOption,
  tripName = 'Viaje RutaLibre'
): void {
  const valid = waypoints.filter((w) => w.lat !== null && w.lng !== null);
  const wptXml = valid
    .map(
      (w, idx) =>
        `  <wpt lat="${w.lat}" lon="${w.lng}">\n    <name>${escapeXml(w.shortName || `Parada ${idx + 1}`)}</name>\n    <desc>${escapeXml(w.label)}</desc>\n  </wpt>`
    )
    .join('\n');

  const trkptXml = route.geometry
    .map(([lat, lng]) => `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"></trkpt>`)
    .join('\n');

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RutaLibre Planificador de Viajes" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(tripName)}</name>
    <time>${new Date().toISOString()}</time>
  </metadata>
${wptXml}
  <trk>
    <name>${escapeXml(tripName)}</name>
    <trkseg>
${trkptXml}
    </trkseg>
  </trk>
</gpx>`;

  triggerGpxDownload(gpx, tripName, 'ruta-viaje');
}

export function downloadExplorationGpx(
  track: [number, number][],
  markers: ExploreMarker[],
  explorationName = 'Exploracion RutaLibre'
): void {
  const wptXml = markers
    .map(
      (m, idx) =>
        `  <wpt lat="${m.lat.toFixed(6)}" lon="${m.lng.toFixed(6)}">\n    <name>${escapeXml(m.name || `Punto ${idx + 1}`)}</name>\n    <desc>${escapeXml(m.note || m.category)}</desc>\n    <time>${escapeXml(m.createdAt)}</time>\n  </wpt>`
    )
    .join('\n');

  const trkptXml = track
    .map(([lat, lng]) => `      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"></trkpt>`)
    .join('\n');

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RutaLibre Modo Exploracion" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(explorationName)}</name>
    <time>${new Date().toISOString()}</time>
  </metadata>
${wptXml}
  <trk>
    <name>${escapeXml(explorationName)}</name>
    <trkseg>
${trkptXml}
    </trkseg>
  </trk>
</gpx>`;

  triggerGpxDownload(gpx, explorationName, 'exploracion');
}

export function encodeWaypointsToUrl(waypoints: Waypoint[]): string {
  const valid = waypoints.filter((w) => w.lat !== null && w.lng !== null);
  const url = new URL(window.location.href);
  url.search = '';
  if (valid.length > 0) {
    const encoded = valid
      .map((w) => {
        const name = encodeURIComponent((w.shortName || w.label).slice(0, 120));
        return `${w.lat!.toFixed(5)},${w.lng!.toFixed(5)},${w.dwellMinutes},${name}`;
      })
      .join(';');
    url.searchParams.set('ruta', encoded);
  }
  return url.toString();
}

function safeDecode(value: string, fallback: string): string {
  try {
    return decodeURIComponent(value).trim().slice(0, 120) || fallback;
  } catch {
    return fallback;
  }
}

export function decodeWaypointsFromUrl(): Waypoint[] | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('ruta');
  if (!raw) return null;

  const parts = raw.split(';').filter(Boolean).slice(0, 25);
  const waypoints: Waypoint[] = [];

  for (const part of parts) {
    const [latStr, lngStr, dwellStr, ...nameRest] = part.split(',');
    const lat = Number(latStr);
    const lng = Number(lngStr);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      continue;
    }

    const rawDwell = Number(dwellStr);
    const dwellMinutes =
      Number.isFinite(rawDwell) && rawDwell >= 0 ? Math.min(Math.round(rawDwell), 1440) : 0;
    const coordFallback = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    const decodedName =
      nameRest.length > 0 ? safeDecode(nameRest.join(','), coordFallback) : coordFallback;

    waypoints.push({
      id: createId('wp'),
      label: decodedName,
      shortName: decodedName,
      lat,
      lng,
      dwellMinutes,
    });
  }

  return waypoints.length >= 2 ? waypoints : null;
}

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

export function encodeDestinationToUrl(dest: SharedDestination): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('destino', `${dest.lat.toFixed(5)},${dest.lng.toFixed(5)}`);

  const cleanName = dest.name.trim().slice(0, 120);
  if (cleanName) {
    url.searchParams.set('nombre', cleanName);
  }

  const cleanSender = dest.senderName?.trim().slice(0, 60);
  if (cleanSender) {
    url.searchParams.set('de', cleanSender);
  }

  return url.toString();
}

export function decodeDestinationFromSearch(search: string): SharedDestination | null {
  const params = new URLSearchParams(search);
  const rawDest = params.get('destino');
  if (!rawDest) return null;

  const [latStr, lngStr] = rawDest.split(',').map((s) => s.trim());
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!isValidLatLng(lat, lng)) return null;

  const senderName = params.get('de')?.trim().slice(0, 60) || undefined;
  const rawName = params.get('nombre')?.trim().slice(0, 120);
  const fallbackName = senderName
    ? `Ubicación de ${senderName}`
    : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

  return {
    lat,
    lng,
    name: rawName || fallbackName,
    senderName,
  };
}

export function decodeDestinationFromUrl(): SharedDestination | null {
  return decodeDestinationFromSearch(window.location.search);
}

export function parseSharedDestinationInput(rawInput: string): SharedDestination | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1. Try parsing as URL (RutaLibre ?destino=..., Google Maps, Waze, etc.)
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('destino=')) {
    try {
      const normalized = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://example.local/${trimmed.startsWith('?') ? trimmed : `?${trimmed}`}`;
      const parsedUrl = new URL(normalized);

      const fromRutaLibre = decodeDestinationFromSearch(parsedUrl.search);
      if (fromRutaLibre) return fromRutaLibre;

      // Google Maps / Waze query params: q, ll, destination, query
      for (const key of ['q', 'll', 'destination', 'query']) {
        const val = parsedUrl.searchParams.get(key);
        if (!val) continue;
        const match = val.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
        if (match) {
          const lat = Number(match[1]);
          const lng = Number(match[2]);
          if (isValidLatLng(lat, lng)) {
            return { lat, lng, name: `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
          }
        }
      }

      // Google Maps @lat,lng path pattern
      const atMatch = parsedUrl.pathname.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
      if (atMatch) {
        const lat = Number(atMatch[1]);
        const lng = Number(atMatch[2]);
        if (isValidLatLng(lat, lng)) {
          return { lat, lng, name: `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
        }
      }
    } catch {
      // Fall through to coordinate parsing
    }
  }

  // 2. Try raw coordinates: "4.6533, -74.0836" or "4.6533 -74.0836"
  const coordMatch = trimmed.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return {
        lat,
        lng,
        name: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      };
    }
  }

  return null;
}

export function buildWhatsAppLocationShareUrl(
  shareUrl: string,
  dest: SharedDestination
): string {
  const intro = dest.senderName
    ? `Hola, te comparto mi ubicación (${dest.senderName}) para que traces tu ruta hacia acá en RutaLibre:`
    : 'Hola, te comparto mi ubicación para que traces tu ruta hacia acá en RutaLibre:';
  const text = `${intro}\n${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
