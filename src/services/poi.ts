import { API_ENDPOINTS, REQUEST_TIMEOUTS } from '../config/constants';
import { LatLng, PoiCategory, PoiPlace } from '../types';
import { haversineMeters } from '../utils/geo';
import { TtlCache } from './cache';
import { fetchWithTimeout } from './http';

interface NominatimPoiItem {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  category?: string;
  type?: string;
  address?: {
    road?: string;
    house_number?: string;
    neighbourhood?: string;
    suburb?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state?: string;
  };
}

interface SampledRoutePoint {
  lat: number;
  lng: number;
  cumulativeKm: number;
}

const parkingCache = new TtlCache<PoiPlace[]>(50, 15 * 60 * 1000);
const routePoiCache = new TtlCache<PoiPlace[]>(40, 12 * 60 * 1000);

function formatNominatimSubtitle(item: NominatimPoiItem, category: PoiCategory): string {
  const addr = item.address;
  const street = [addr?.road, addr?.house_number].filter(Boolean).join(' ');
  const locality =
    addr?.city || addr?.town || addr?.village || addr?.municipality || addr?.suburb || '';
  const parts = [street, locality].filter(Boolean);

  if (parts.length > 0) {
    return parts.join(', ');
  }

  const fallbackParts = item.display_name
    .split(',')
    .map((s) => s.trim())
    .slice(1, 3)
    .filter(Boolean);

  if (fallbackParts.length > 0) {
    return fallbackParts.join(', ');
  }

  return category === 'parking'
    ? 'Parqueadero cercano'
    : category === 'fuel'
      ? 'Estación de servicio'
      : category === 'hotel'
        ? 'Hotel en ruta'
        : 'Restaurante en ruta';
}

function formatNominatimName(item: NominatimPoiItem, category: PoiCategory): string {
  const cleanName = item.name?.trim();
  if (cleanName) return cleanName;

  const road = item.address?.road?.trim();
  if (category === 'parking') {
    return road ? `Parqueadero · ${road}` : 'Parqueadero público';
  }
  if (category === 'fuel') {
    return road ? `Estación de servicio · ${road}` : 'Estación de servicio';
  }
  if (category === 'hotel') {
    return road ? `Hotel · ${road}` : 'Hotel';
  }
  return road ? `Restaurante · ${road}` : 'Restaurante';
}

async function searchNominatimViewbox(
  query: string,
  viewbox: { west: number; north: number; east: number; south: number },
  limit: number,
  signal?: AbortSignal
): Promise<NominatimPoiItem[]> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    viewbox: `${viewbox.west.toFixed(5)},${viewbox.north.toFixed(5)},${viewbox.east.toFixed(5)},${viewbox.south.toFixed(5)}`,
    bounded: '1',
    limit: String(limit),
    addressdetails: '1',
    'accept-language': 'es',
  });

  const res = await fetchWithTimeout(`${API_ENDPOINTS.nominatim}/search?${params.toString()}`, {
    signal,
    timeoutMs: REQUEST_TIMEOUTS.poiMs,
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error(`Nominatim HTTP ${res.status}`);
  }

  return (await res.json()) as NominatimPoiItem[];
}

/**
 * Finds the nearest parking facilities around the trip destination using OSM Nominatim.
 */
export async function findNearestParking(
  destination: LatLng,
  signal?: AbortSignal
): Promise<PoiPlace[]> {
  const cacheKey = `parking:${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
  const cached = parkingCache.get(cacheKey);
  if (cached) return cached;

  const buildBox = (deltaDeg: number) => ({
    west: destination.lng - deltaDeg,
    north: destination.lat + deltaDeg,
    east: destination.lng + deltaDeg,
    south: destination.lat - deltaDeg,
  });

  let rawItems: NominatimPoiItem[] = [];
  try {
    rawItems = await searchNominatimViewbox('parking', buildBox(0.022), 15, signal);
    if (rawItems.length === 0) {
      rawItems = await searchNominatimViewbox('parking', buildBox(0.055), 15, signal);
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return [];
  }

  const seen = new Set<string>();
  const results: PoiPlace[] = [];

  for (const item of rawItems) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const dedupeKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const dist = haversineMeters(destination, { lat, lng });
    results.push({
      id: `nom-parking-${item.place_id}`,
      category: 'parking',
      name: formatNominatimName(item, 'parking'),
      subtitle: formatNominatimSubtitle(item, 'parking'),
      lat,
      lng,
      distanceMeters: Math.round(dist),
    });
  }

  results.sort((a, b) => a.distanceMeters - b.distanceMeters);

  const top = results.slice(0, 5);
  parkingCache.set(cacheKey, top);
  return top;
}

/**
 * Samples evenly spaced points along a route geometry with cumulative km from origin.
 */
function sampleRouteCorridor(
  geometry: [number, number][],
  maxSamples = 80
): SampledRoutePoint[] {
  if (geometry.length === 0) return [];

  const cumulative: SampledRoutePoint[] = [
    { lat: geometry[0][0], lng: geometry[0][1], cumulativeKm: 0 },
  ];

  let totalMeters = 0;
  for (let i = 1; i < geometry.length; i++) {
    const prev = { lat: geometry[i - 1][0], lng: geometry[i - 1][1] };
    const curr = { lat: geometry[i][0], lng: geometry[i][1] };
    totalMeters += haversineMeters(prev, curr);
    cumulative.push({ lat: curr.lat, lng: curr.lng, cumulativeKm: totalMeters / 1000 });
  }

  if (cumulative.length <= maxSamples) {
    return cumulative;
  }

  const sampled: SampledRoutePoint[] = [];
  const step = (cumulative.length - 1) / (maxSamples - 1);
  for (let i = 0; i < maxSamples; i++) {
    sampled.push(cumulative[Math.round(i * step)]);
  }
  return sampled;
}

function attachRouteMetrics(
  point: LatLng,
  corridor: SampledRoutePoint[]
): { distanceMeters: number; routeKm: number } {
  let bestDist = Infinity;
  let bestKm = 0;

  for (const sample of corridor) {
    const d = haversineMeters(point, sample);
    if (d < bestDist) {
      bestDist = d;
      bestKm = sample.cumulativeKm;
    }
  }

  return {
    distanceMeters: Math.round(bestDist),
    routeKm: Math.round(bestKm),
  };
}

function computeSegmentViewbox(points: SampledRoutePoint[], padDeg = 0.045) {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;

  for (const p of points) {
    if (p.lat < south) south = p.lat;
    if (p.lat > north) north = p.lat;
    if (p.lng < west) west = p.lng;
    if (p.lng > east) east = p.lng;
  }

  return {
    west: west - padDeg,
    north: north + padDeg,
    east: east + padDeg,
    south: south - padDeg,
  };
}

/**
 * Searches for fuel stations, restaurants, or hotels along the planned route corridor.
 */
export async function findRoutePois(
  geometry: [number, number][],
  category: 'fuel' | 'restaurant' | 'hotel',
  signal?: AbortSignal
): Promise<PoiPlace[]> {
  if (geometry.length < 2) return [];

  const start = geometry[0];
  const mid = geometry[Math.floor(geometry.length / 2)];
  const end = geometry[geometry.length - 1];
  const cacheKey = `${category}:${start[0].toFixed(3)},${start[1].toFixed(3)}|${mid[0].toFixed(3)},${mid[1].toFixed(3)}|${end[0].toFixed(3)},${end[1].toFixed(3)}`;

  const cached = routePoiCache.get(cacheKey);
  if (cached) return cached;

  const corridor = sampleRouteCorridor(geometry, 80);
  const totalKm = corridor[corridor.length - 1]?.cumulativeKm ?? 0;

  // Split long trips into 2 segments so both halves of the journey get coverage
  const segmentCount = totalKm > 60 ? 2 : 1;
  const segments: SampledRoutePoint[][] = [];
  if (segmentCount === 1) {
    segments.push(corridor);
  } else {
    const half = Math.ceil(corridor.length / 2);
    segments.push(corridor.slice(0, half + 1));
    segments.push(corridor.slice(half));
  }

  const queryTerm =
    category === 'fuel' ? 'fuel' : category === 'hotel' ? 'hotel' : 'restaurant';
  const rawCollected: NominatimPoiItem[] = [];

  for (const segment of segments) {
    try {
      const box = computeSegmentViewbox(segment, 0.04);
      const items = await searchNominatimViewbox(queryTerm, box, 30, signal);
      rawCollected.push(...items);
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
    }
  }

  const seen = new Set<string>();
  const candidates: PoiPlace[] = [];

  for (const item of rawCollected) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const dedupeKey = `${item.place_id}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const { distanceMeters, routeKm } = attachRouteMetrics({ lat, lng }, corridor);
    candidates.push({
      id: `nom-${category}-${item.place_id}`,
      category,
      name: formatNominatimName(item, category),
      subtitle: formatNominatimSubtitle(item, category),
      lat,
      lng,
      distanceMeters,
      routeKm,
    });
  }

  // Prefer POIs closely aligned with the highway corridor (<= 3.5 km), widening if rural
  let onCorridor = candidates.filter((p) => p.distanceMeters <= 3500);
  if (onCorridor.length < 4) {
    onCorridor = candidates.filter((p) => p.distanceMeters <= 8000);
  }
  if (onCorridor.length === 0) {
    onCorridor = candidates.slice(0, 12);
  }

  onCorridor.sort(
    (a, b) => (a.routeKm ?? 0) - (b.routeKm ?? 0) || a.distanceMeters - b.distanceMeters
  );

  // Spread out markers so they don't pile up on the exact same intersection
  const minSpacingMeters = totalKm > 80 ? 800 : 250;
  const distributed: PoiPlace[] = [];
  for (const item of onCorridor) {
    if (distributed.length >= 24) break;
    const tooClose = distributed.some((existing) => haversineMeters(existing, item) < minSpacingMeters);
    if (!tooClose) {
      distributed.push(item);
    }
  }

  routePoiCache.set(cacheKey, distributed);
  return distributed;
}
