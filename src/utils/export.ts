import { RouteOption, Waypoint } from '../types';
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

  const blob = new Blob([gpx], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName =
    tripName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || 'ruta-viaje';
  link.href = url;
  link.download = `${safeName}.gpx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Delay revoke slightly so mobile browsers finish reading the blob
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
