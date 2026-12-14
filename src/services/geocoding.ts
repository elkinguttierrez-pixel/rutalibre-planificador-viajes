import { API_ENDPOINTS, REQUEST_TIMEOUTS } from '../config/constants';
import { LatLng, SearchResult } from '../types';
import { TtlCache } from './cache';
import { fetchWithTimeout } from './http';

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    town?: string;
    village?: string;
    county?: string;
    state?: string;
    country?: string;
    osm_value?: string;
  };
}

interface NominatimItem {
  place_id: number;
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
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
    country?: string;
  };
}

const searchCache = new TtlCache<SearchResult[]>(80, 5 * 60 * 1000);
const reverseCache = new TtlCache<{ shortName: string; label: string }>(120, 15 * 60 * 1000);

function parseCoordinateQuery(query: string): SearchResult | null {
  const match = query
    .trim()
    .match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;

  const coordText = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  return {
    id: `coord-${lat}-${lng}`,
    name: coordText,
    subtitle: 'Coordenadas exactas',
    fullLabel: coordText,
    lat,
    lng,
    category: 'coordenadas',
  };
}

function formatPhotonFeature(feature: PhotonFeature, idx: number): SearchResult | null {
  const coords = feature.geometry?.coordinates;
  const props = feature.properties;
  if (!coords || coords.length < 2 || !props) return null;

  const [lng, lat] = coords;
  const streetLine = [props.street, props.housenumber].filter(Boolean).join(' ');
  const primary =
    props.name || streetLine || props.city || props.town || props.village || 'Ubicación';
  const locality = props.city || props.town || props.village || props.county;
  const subtitleParts = [
    streetLine && streetLine !== primary ? streetLine : '',
    locality && locality !== primary ? locality : '',
    props.state && props.state !== primary ? props.state : '',
    props.country && props.country !== primary ? props.country : '',
  ].filter(Boolean);

  const subtitle = subtitleParts.join(', ');
  const fullLabel = subtitle ? `${primary}, ${subtitle}` : primary;

  return {
    id: `photon-${props.osm_type ?? 'x'}-${props.osm_id ?? idx}-${idx}`,
    name: primary,
    subtitle: subtitle || 'OpenStreetMap',
    fullLabel,
    lat,
    lng,
    category: props.osm_value,
  };
}

async function searchWithPhoton(
  query: string,
  bias?: LatLng,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  const params = new URLSearchParams({
    q: query,
    limit: '6',
  });
  if (bias) {
    params.set('lat', bias.lat.toFixed(4));
    params.set('lon', bias.lng.toFixed(4));
  }

  const res = await fetchWithTimeout(`${API_ENDPOINTS.photon}/api/?${params.toString()}`, {
    signal,
    timeoutMs: REQUEST_TIMEOUTS.geocodingMs,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);

  const data = (await res.json()) as { features?: PhotonFeature[] };
  const results: SearchResult[] = [];
  const seen = new Set<string>();

  for (const [idx, feature] of (data.features ?? []).entries()) {
    const item = formatPhotonFeature(feature, idx);
    if (!item) continue;
    const dedupeKey = `${item.fullLabel.toLowerCase()}-${item.lat.toFixed(3)}-${item.lng.toFixed(3)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    results.push(item);
  }
  return results;
}

async function searchWithNominatim(query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    limit: '6',
    addressdetails: '1',
    'accept-language': 'es',
  });
  const res = await fetchWithTimeout(`${API_ENDPOINTS.nominatim}/search?${params.toString()}`, {
    signal,
    timeoutMs: REQUEST_TIMEOUTS.geocodingMs,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
  const items = (await res.json()) as NominatimItem[];

  return items.map((item) => {
    const parts = item.display_name.split(',').map((s) => s.trim());
    const name = item.name || parts[0] || item.display_name;
    const subtitle = parts.slice(1, 4).join(', ');
    return {
      id: `nom-${item.place_id}`,
      name,
      subtitle: subtitle || 'OpenStreetMap',
      fullLabel: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
      category: item.type,
    };
  });
}

export async function searchPlaces(
  query: string,
  bias?: LatLng,
  signal?: AbortSignal
): Promise<SearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const coordResult = parseCoordinateQuery(trimmed);
  if (coordResult) return [coordResult];

  const biasKey = bias ? `${bias.lat.toFixed(1)},${bias.lng.toFixed(1)}` : 'none';
  const cacheKey = `${trimmed.toLowerCase()}@${biasKey}`;
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  try {
    const photonResults = await searchWithPhoton(trimmed, bias, signal);
    if (photonResults.length > 0) {
      searchCache.set(cacheKey, photonResults);
      return photonResults;
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
  }

  try {
    const nominatimResults = await searchWithNominatim(trimmed, signal);
    if (nominatimResults.length > 0) {
      searchCache.set(cacheKey, nominatimResults);
    }
    return nominatimResults;
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return [];
  }
}

export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<{ shortName: string; label: string }> {
  const fallback = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = reverseCache.get(cacheKey);
  if (cached) return cached;

  try {
    const params = new URLSearchParams({
      format: 'jsonv2',
      lat: lat.toFixed(6),
      lon: lng.toFixed(6),
      zoom: '16',
      addressdetails: '1',
      'accept-language': 'es',
    });
    const res = await fetchWithTimeout(`${API_ENDPOINTS.nominatim}/reverse?${params.toString()}`, {
      signal,
      timeoutMs: REQUEST_TIMEOUTS.geocodingMs,
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = (await res.json()) as NominatimItem;
      const addr = data.address;
      const locality =
        addr?.city || addr?.town || addr?.village || addr?.municipality || addr?.state || '';
      const street = [addr?.road, addr?.house_number].filter(Boolean).join(' ');
      const shortName =
        data.name ||
        (street && locality ? `${street}, ${locality}` : street || locality) ||
        data.display_name?.split(',')[0]?.trim() ||
        fallback;
      const label = data.display_name || shortName;
      const result = { shortName, label };
      reverseCache.set(cacheKey, result);
      return result;
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
  }

  try {
    const res = await fetchWithTimeout(
      `${API_ENDPOINTS.photon}/reverse?lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`,
      { signal, timeoutMs: REQUEST_TIMEOUTS.geocodingMs }
    );
    if (res.ok) {
      const data = (await res.json()) as { features?: PhotonFeature[] };
      const first = data.features?.[0];
      if (first) {
        const parsed = formatPhotonFeature(first, 0);
        if (parsed) {
          const result = { shortName: parsed.name, label: parsed.fullLabel };
          reverseCache.set(cacheKey, result);
          return result;
        }
      }
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
  }

  return { shortName: fallback, label: fallback };
}
