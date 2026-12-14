import { API_ENDPOINTS, REQUEST_TIMEOUTS } from '../config/constants';
import {
  LatLng,
  RouteOption,
  RouteWeatherPoint,
  TrafficFlowSample,
  TrafficIncident,
  TrafficIncidentCategory,
  TrafficRouteSegment,
  TrafficSeverity,
} from '../types';
import { haversineMeters } from '../utils/geo';
import { TtlCache } from './cache';
import { fetchWithTimeout } from './http';

interface SampledPoint {
  lat: number;
  lng: number;
  routeKm: number;
  label: string;
}

interface OpenMeteoCurrent {
  temperature_2m?: number;
  precipitation?: number;
  rain?: number;
  weather_code?: number;
  wind_speed_10m?: number;
  visibility?: number;
}

interface OpenMeteoResponseItem {
  latitude: number;
  longitude: number;
  current?: OpenMeteoCurrent;
}

interface TomTomFlowResponse {
  flowSegmentData?: {
    currentSpeed?: number;
    freeFlowSpeed?: number;
    currentTravelTime?: number;
    freeFlowTravelTime?: number;
    confidence?: number;
    roadClosure?: boolean;
  };
}

interface TomTomIncidentFeature {
  type?: string;
  geometry?: {
    type?: string;
    coordinates?: unknown;
  };
  properties?: {
    id?: string;
    iconCategory?: number;
    magnitudeOfDelay?: number;
    events?: { description?: string; code?: number }[];
    from?: string;
    to?: string;
    length?: number;
    delay?: number;
    roadNumbers?: string[];
  };
}

interface TomTomIncidentsResponse {
  incidents?: TomTomIncidentFeature[];
}

const weatherCache = new TtlCache<RouteWeatherPoint[]>(30, 8 * 60 * 1000);
const tomtomCache = new TtlCache<{
  flowSamples: TrafficFlowSample[];
  incidents: TrafficIncident[];
}>(20, 2 * 60 * 1000);

export function buildTomTomTrafficTileUrl(apiKey: string): string {
  return `${API_ENDPOINTS.tomtom}/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?tileSize=256&thickness=8&key=${encodeURIComponent(
    apiKey.trim()
  )}`;
}

function buildCorridorSamples(geometry: [number, number][], maxPoints = 60): SampledPoint[] {
  if (geometry.length === 0) return [];
  const full: SampledPoint[] = [{ lat: geometry[0][0], lng: geometry[0][1], routeKm: 0, label: 'Origen' }];
  let totalMeters = 0;

  for (let i = 1; i < geometry.length; i++) {
    const prev = { lat: geometry[i - 1][0], lng: geometry[i - 1][1] };
    const curr = { lat: geometry[i][0], lng: geometry[i][1] };
    totalMeters += haversineMeters(prev, curr);
    full.push({
      lat: curr.lat,
      lng: curr.lng,
      routeKm: totalMeters / 1000,
      label: `Km ${Math.round(totalMeters / 1000)}`,
    });
  }

  if (full.length <= maxPoints) return full;

  const sampled: SampledPoint[] = [];
  const step = (full.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    sampled.push(full[Math.round(i * step)]);
  }
  return sampled;
}

function pickKeyRoutePoints(geometry: [number, number][]): SampledPoint[] {
  if (geometry.length === 0) return [];
  const corridor = buildCorridorSamples(geometry, 80);
  if (corridor.length === 1) return corridor;

  const totalKm = corridor[corridor.length - 1].routeKm;
  const fractions = totalKm > 120 ? [0, 0.33, 0.66, 1] : totalKm > 25 ? [0, 0.5, 1] : [0, 1];
  const labels =
    fractions.length === 4
      ? ['Salida', 'Tramo inicial', 'Tramo final', 'Destino']
      : fractions.length === 3
        ? ['Salida', 'Mitad de ruta', 'Destino']
        : ['Salida', 'Destino'];

  return fractions.map((f, idx) => {
    const targetIdx = Math.min(corridor.length - 1, Math.round(f * (corridor.length - 1)));
    const pt = corridor[targetIdx];
    return {
      ...pt,
      routeKm: Math.round(pt.routeKm),
      label: labels[idx],
    };
  });
}

function interpretWmoWeather(
  code: number,
  precipitationMm: number,
  windSpeedKmh: number,
  visibilityMeters: number | null
): { label: string; severity: TrafficSeverity } {
  let label = 'Despejado';
  let severity: TrafficSeverity = 'fluid';

  if (code === 0) {
    label = 'Despejado';
  } else if (code >= 1 && code <= 3) {
    label = code === 1 ? 'Mayormente despejado' : code === 2 ? 'Parcialmente nublado' : 'Nublado';
  } else if (code === 45 || code === 48) {
    label = 'Neblina en vía';
    severity = 'moderate';
  } else if (code >= 51 && code <= 57) {
    label = code >= 55 ? 'Llovizna intensa' : 'Llovizna';
    severity = code >= 53 ? 'moderate' : 'fluid';
  } else if (code >= 61 && code <= 67) {
    if (code === 65 || code === 66 || code === 67) {
      label = 'Lluvia fuerte';
      severity = 'heavy';
    } else if (code === 63) {
      label = 'Lluvia moderada';
      severity = 'moderate';
    } else {
      label = 'Lluvia ligera';
      severity = 'moderate';
    }
  } else if (code >= 71 && code <= 77) {
    label = 'Granizo / nieve';
    severity = 'heavy';
  } else if (code >= 80 && code <= 82) {
    if (code === 82) {
      label = 'Aguacero fuerte';
      severity = 'heavy';
    } else {
      label = 'Chubascos';
      severity = 'moderate';
    }
  } else if (code >= 95) {
    label = 'Tormenta eléctrica';
    severity = 'heavy';
  }

  if (precipitationMm >= 6 || windSpeedKmh >= 55 || (visibilityMeters !== null && visibilityMeters < 800)) {
    severity = 'heavy';
  } else if (
    severity === 'fluid' &&
    (precipitationMm >= 1 || windSpeedKmh >= 38 || (visibilityMeters !== null && visibilityMeters < 2500))
  ) {
    severity = 'moderate';
  }

  return { label, severity };
}

/**
 * Fetches current weather conditions along key points of the route using Open-Meteo (free, no API key).
 */
export async function fetchRouteWeather(
  geometry: [number, number][],
  signal?: AbortSignal
): Promise<RouteWeatherPoint[]> {
  if (geometry.length < 2) return [];

  const points = pickKeyRoutePoints(geometry);
  const cacheKey = points.map((p) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`).join('|');
  const cached = weatherCache.get(cacheKey);
  if (cached) return cached;

  const latitudes = points.map((p) => p.lat.toFixed(4)).join(',');
  const longitudes = points.map((p) => p.lng.toFixed(4)).join(',');
  const url = `${API_ENDPOINTS.openMeteo}/v1/forecast?latitude=${latitudes}&longitude=${longitudes}&current=temperature_2m,precipitation,rain,weather_code,wind_speed_10m,visibility&timezone=auto`;

  const res = await fetchWithTimeout(url, {
    signal,
    timeoutMs: REQUEST_TIMEOUTS.trafficMs,
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error(`Open-Meteo HTTP ${res.status}`);
  }

  const raw = (await res.json()) as OpenMeteoResponseItem | OpenMeteoResponseItem[];
  const list = Array.isArray(raw) ? raw : [raw];

  const weatherPoints: RouteWeatherPoint[] = points.map((pt, idx) => {
    const current = list[idx]?.current;
    const code = Number(current?.weather_code ?? 0);
    const precipitationMm = Number(current?.precipitation ?? current?.rain ?? 0);
    const windSpeedKmh = Number(current?.wind_speed_10m ?? 0);
    const temperatureC = Number(current?.temperature_2m ?? 20);
    const visibilityMeters =
      typeof current?.visibility === 'number' && Number.isFinite(current.visibility)
        ? current.visibility
        : null;

    const { label, severity } = interpretWmoWeather(
      code,
      precipitationMm,
      windSpeedKmh,
      visibilityMeters
    );

    return {
      id: `wx-${idx}-${pt.lat.toFixed(3)}-${pt.lng.toFixed(3)}`,
      label: pt.label,
      routeKm: pt.routeKm,
      lat: pt.lat,
      lng: pt.lng,
      temperatureC: Math.round(temperatureC),
      precipitationMm: Number(precipitationMm.toFixed(1)),
      windSpeedKmh: Math.round(windSpeedKmh),
      visibilityMeters,
      weatherCode: code,
      conditionLabel: label,
      severity,
    };
  });

  weatherCache.set(cacheKey, weatherPoints);
  return weatherPoints;
}

/**
 * Turns adverse weather points into map-focusable road alerts.
 */
export function buildWeatherIncidents(weatherPoints: RouteWeatherPoint[]): TrafficIncident[] {
  return weatherPoints
    .filter((wp) => wp.severity !== 'fluid')
    .map((wp) => {
      const details: string[] = [];
      if (wp.precipitationMm > 0) details.push(`${wp.precipitationMm} mm/h`);
      if (wp.windSpeedKmh >= 30) details.push(`viento ${wp.windSpeedKmh} km/h`);
      if (wp.visibilityMeters !== null && wp.visibilityMeters < 3000) {
        details.push(`visibilidad ${(wp.visibilityMeters / 1000).toFixed(1)} km`);
      }

      return {
        id: `inc-${wp.id}`,
        category: 'weather' as const,
        severity: wp.severity,
        title: `${wp.conditionLabel} (${wp.label})`,
        description:
          details.length > 0
            ? `Condición climática en vía: ${details.join(' · ')}. Conduce con precaución.`
            : 'Calzada húmeda o visibilidad reducida. Modera la velocidad.',
        roadName: wp.routeKm > 0 ? `Km ${wp.routeKm} · ${wp.label}` : wp.label,
        lat: wp.lat,
        lng: wp.lng,
        delaySeconds: 0,
        lengthMeters: 0,
        routeKm: wp.routeKm,
        source: 'weather' as const,
      };
    });
}

function severityRank(s: TrafficSeverity): number {
  return s === 'heavy' ? 2 : s === 'moderate' ? 1 : 0;
}

function maxSeverity(a: TrafficSeverity, b: TrafficSeverity): TrafficSeverity {
  return severityRank(a) >= severityRank(b) ? a : b;
}

/**
 * Builds green / yellow / red visual condition segments along the planned route for instant
 * free-mode map rendering (combines OSRM expected step speed + Open-Meteo road weather).
 */
export function buildEstimatedTrafficSegments(
  route: RouteOption,
  weatherPoints: RouteWeatherPoint[]
): TrafficRouteSegment[] {
  const geom = route.geometry;
  if (geom.length < 2) return [];

  // Map each step's start coordinate to the closest index in geometry
  const allSteps = route.legs.flatMap((leg) => leg.steps);
  if (allSteps.length === 0) {
    return [
      {
        coordinates: geom,
        severity: 'fluid',
        reason: 'Tránsito fluido estimado',
        speedKmh: route.duration > 0 ? Math.round((route.distance / route.duration) * 3.6) : 50,
      },
    ];
  }

  // Assign each step a starting geometry index monotonically
  const stepStartIndices: number[] = [];
  let cursor = 0;
  for (const step of allSteps) {
    let bestIdx = cursor;
    let bestDist = Infinity;
    const searchLimit = Math.min(geom.length - 1, cursor + Math.max(40, Math.ceil(geom.length / 4)));
    for (let i = cursor; i <= searchLimit; i++) {
      const d = haversineMeters(step.location, { lat: geom[i][0], lng: geom[i][1] });
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
      if (d < 15) break;
    }
    stepStartIndices.push(bestIdx);
    cursor = bestIdx;
  }

  const rawSegments: TrafficRouteSegment[] = [];

  for (let sIdx = 0; sIdx < allSteps.length; sIdx++) {
    const startIdx = stepStartIndices[sIdx];
    const endIdx = sIdx + 1 < allSteps.length ? stepStartIndices[sIdx + 1] : geom.length - 1;
    if (endIdx <= startIdx) continue;

    const coords = geom.slice(startIdx, endIdx + 1);
    if (coords.length < 2) continue;

    const step = allSteps[sIdx];
    const speedKmh =
      step.duration > 0 ? Math.round((step.distance / step.duration) * 3.6) : 45;

    let severity: TrafficSeverity = 'fluid';
    let reason = `Flujo despejado (~${speedKmh} km/h)`;

    if (step.distance >= 220 && speedKmh < 22) {
      severity = 'heavy';
      reason = `Zona lenta / urbana (~${speedKmh} km/h)`;
    } else if (step.distance >= 350 && speedKmh < 40) {
      severity = 'moderate';
      reason = `Tránsito moderado / paso urbano (~${speedKmh} km/h)`;
    }

    // Factor in nearest weather point along the route
    if (weatherPoints.length > 0) {
      const midCoord = coords[Math.floor(coords.length / 2)];
      let nearestWx = weatherPoints[0];
      let nearestDist = Infinity;
      for (const wp of weatherPoints) {
        const d = haversineMeters({ lat: midCoord[0], lng: midCoord[1] }, wp);
        if (d < nearestDist) {
          nearestDist = d;
          nearestWx = wp;
        }
      }
      if (nearestWx.severity !== 'fluid' && nearestDist < 45_000) {
        severity = maxSeverity(severity, nearestWx.severity);
        reason = `${nearestWx.conditionLabel} · ~${speedKmh} km/h`;
      }
    }

    const prev = rawSegments[rawSegments.length - 1];
    if (prev && prev.severity === severity) {
      prev.coordinates = [...prev.coordinates, ...coords.slice(1)];
    } else {
      rawSegments.push({
        coordinates: coords,
        severity,
        reason,
        speedKmh,
      });
    }
  }

  return rawSegments;
}

/**
 * Validates a user-provided TomTom API key using a lightweight Flow Segment Data request.
 */
export async function validateTomTomApiKey(
  apiKey: string,
  testPoint: LatLng = { lat: 4.6533, lng: -74.0836 },
  signal?: AbortSignal
): Promise<{ valid: boolean; message: string }> {
  const clean = apiKey.trim();
  if (!clean) {
    return { valid: false, message: 'Ingresa una clave API de TomTom.' };
  }

  const url = `${API_ENDPOINTS.tomtom}/traffic/services/4/flowSegmentData/relative0/10/json?point=${testPoint.lat.toFixed(
    5
  )},${testPoint.lng.toFixed(5)}&unit=KMPH&openLr=false&key=${encodeURIComponent(clean)}`;

  try {
    const res = await fetchWithTimeout(url, {
      signal,
      timeoutMs: REQUEST_TIMEOUTS.trafficMs,
      headers: { Accept: 'application/json' },
    });

    if (res.status === 401 || res.status === 403) {
      return {
        valid: false,
        message: 'La clave API de TomTom no es válida o no tiene habilitada la Traffic API.',
      };
    }

    if (!res.ok) {
      return {
        valid: false,
        message: `TomTom respondió con error HTTP ${res.status}. Verifica tu clave e intenta de nuevo.`,
      };
    }

    const data = (await res.json()) as TomTomFlowResponse;
    if (!data.flowSegmentData) {
      return {
        valid: false,
        message: 'Respuesta inesperada de TomTom Traffic API.',
      };
    }

    return { valid: true, message: 'Tráfico en tiempo real de TomTom activado.' };
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    return {
      valid: false,
      message: 'No se pudo validar la clave con TomTom. Revisa tu conexión a internet.',
    };
  }
}

function classifySpeedRatio(ratio: number, roadClosure: boolean): TrafficSeverity {
  if (roadClosure || ratio < 0.55) return 'heavy';
  if (ratio < 0.8) return 'moderate';
  return 'fluid';
}

function mapTomTomIconCategory(iconCategory?: number): {
  category: TrafficIncidentCategory;
  defaultTitle: string;
} {
  switch (iconCategory) {
    case 1:
      return { category: 'accident', defaultTitle: 'Accidente en la vía' };
    case 2:
    case 3:
    case 4:
    case 5:
    case 10:
    case 11:
      return { category: 'weather', defaultTitle: 'Alerta climática en vía' };
    case 6:
      return { category: 'jam', defaultTitle: 'Congestión vehicular' };
    case 7:
    case 8:
      return { category: 'closure', defaultTitle: 'Vía o carril cerrado' };
    case 9:
      return { category: 'roadworks', defaultTitle: 'Obras en la vía' };
    case 14:
      return { category: 'hazard', defaultTitle: 'Vehículo varado / obstáculo' };
    default:
      return { category: 'hazard', defaultTitle: 'Incidente vial' };
  }
}

function mapTomTomMagnitude(magnitude?: number): TrafficSeverity {
  if (magnitude !== undefined && magnitude >= 3) return 'heavy';
  if (magnitude === 2 || magnitude === 1) return 'moderate';
  return 'fluid';
}

function extractIncidentCoordinate(geometry?: {
  type?: string;
  coordinates?: unknown;
}): LatLng | null {
  if (!geometry?.coordinates) return null;
  const coords = geometry.coordinates;

  if (geometry.type === 'Point' && Array.isArray(coords) && coords.length >= 2) {
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }

  if (geometry.type === 'LineString' && Array.isArray(coords) && coords.length > 0) {
    const mid = coords[Math.floor(coords.length / 2)];
    if (Array.isArray(mid) && mid.length >= 2) {
      const lng = Number(mid[0]);
      const lat = Number(mid[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
    }
  }

  return null;
}

/**
 * Fetches live TomTom Traffic Flow samples and Incidents along the active route corridor.
 */
export async function fetchTomTomRouteTraffic(
  geometry: [number, number][],
  apiKey: string,
  signal?: AbortSignal
): Promise<{
  flowSamples: TrafficFlowSample[];
  incidents: TrafficIncident[];
}> {
  const cleanKey = apiKey.trim();
  if (!cleanKey || geometry.length < 2) {
    return { flowSamples: [], incidents: [] };
  }

  const keyPoints = pickKeyRoutePoints(geometry);
  const cacheKey = `${cleanKey.slice(-6)}:${keyPoints
    .map((p) => `${p.lat.toFixed(2)},${p.lng.toFixed(2)}`)
    .join('|')}`;
  const cached = tomtomCache.get(cacheKey);
  if (cached) return cached;

  const corridor = buildCorridorSamples(geometry, 80);

  // 1. Sample live flow speeds at key route points in parallel
  const flowPromises = keyPoints.map(async (pt): Promise<TrafficFlowSample | null> => {
    const url = `${API_ENDPOINTS.tomtom}/traffic/services/4/flowSegmentData/relative0/10/json?point=${pt.lat.toFixed(
      5
    )},${pt.lng.toFixed(5)}&unit=KMPH&openLr=false&key=${encodeURIComponent(cleanKey)}`;
    try {
      const res = await fetchWithTimeout(url, {
        signal,
        timeoutMs: REQUEST_TIMEOUTS.trafficMs,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as TomTomFlowResponse;
      const seg = data.flowSegmentData;
      if (!seg || typeof seg.currentSpeed !== 'number' || typeof seg.freeFlowSpeed !== 'number') {
        return null;
      }
      const freeFlow = Math.max(1, seg.freeFlowSpeed);
      const ratio = Math.min(1, Math.max(0, seg.currentSpeed / freeFlow));
      const roadClosure = Boolean(seg.roadClosure);
      return {
        routeKm: pt.routeKm,
        lat: pt.lat,
        lng: pt.lng,
        currentSpeedKmh: Math.round(seg.currentSpeed),
        freeFlowSpeedKmh: Math.round(seg.freeFlowSpeed),
        speedRatio: ratio,
        roadClosure,
        severity: classifySpeedRatio(ratio, roadClosure),
      };
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      return null;
    }
  });

  // 2. Fetch incidents in compact bounding boxes around key points (stays well below TomTom's 10,000 km² limit)
  const fieldsParam = encodeURIComponent(
    '{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,events{description,code},from,to,length,delay,roadNumbers}}}'
  );

  // Use up to 3 well-spaced boxes (0.35° half-width ~ 75km x 75km each)
  const boxCenters =
    keyPoints.length > 3 ? [keyPoints[0], keyPoints[1], keyPoints[keyPoints.length - 1]] : keyPoints;

  const incidentPromises = boxCenters.map(async (pt): Promise<TomTomIncidentFeature[]> => {
    const pad = 0.25;
    const minLon = (pt.lng - pad).toFixed(4);
    const minLat = (pt.lat - pad).toFixed(4);
    const maxLon = (pt.lng + pad).toFixed(4);
    const maxLat = (pt.lat + pad).toFixed(4);
    const url = `${API_ENDPOINTS.tomtom}/traffic/services/5/incidentDetails?key=${encodeURIComponent(
      cleanKey
    )}&bbox=${minLon},${minLat},${maxLon},${maxLat}&fields=${fieldsParam}&language=es-ES&timeValidityFilter=present`;

    try {
      const res = await fetchWithTimeout(url, {
        signal,
        timeoutMs: REQUEST_TIMEOUTS.trafficMs,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return [];
      const data = (await res.json()) as TomTomIncidentsResponse;
      return Array.isArray(data.incidents) ? data.incidents : [];
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      return [];
    }
  });

  const [rawFlows, rawIncidentGroups] = await Promise.all([
    Promise.all(flowPromises),
    Promise.all(incidentPromises),
  ]);

  const flowSamples = rawFlows.filter((item): item is TrafficFlowSample => item !== null);

  const seenIds = new Set<string>();
  const incidents: TrafficIncident[] = [];

  for (const group of rawIncidentGroups) {
    for (const feature of group) {
      const props = feature.properties;
      const coord = extractIncidentCoordinate(feature.geometry);
      if (!props || !coord) continue;

      const id = props.id || `${coord.lat.toFixed(4)},${coord.lng.toFixed(4)}`;
      if (seenIds.has(id)) continue;

      // Filter to incidents near the route corridor (<= 2.5 km)
      let bestDist = Infinity;
      let bestKm = 0;
      for (const sample of corridor) {
        const d = haversineMeters(coord, sample);
        if (d < bestDist) {
          bestDist = d;
          bestKm = sample.routeKm;
        }
      }
      if (bestDist > 2500) continue;

      seenIds.add(id);
      const { category, defaultTitle } = mapTomTomIconCategory(props.iconCategory);
      const eventDesc = props.events?.map((e) => e.description).filter(Boolean).join(' · ');
      const roadLabel =
        props.roadNumbers && props.roadNumbers.length > 0
          ? props.roadNumbers.join(', ')
          : props.from && props.to
            ? `${props.from} → ${props.to}`
            : props.from || `Km ${Math.round(bestKm)}`;

      incidents.push({
        id: `tt-${id}`,
        category,
        severity:
          category === 'closure' || category === 'accident'
            ? 'heavy'
            : mapTomTomMagnitude(props.magnitudeOfDelay),
        title: eventDesc || defaultTitle,
        description:
          props.from && props.to
            ? `Entre ${props.from} y ${props.to}`
            : props.from || 'Reportado en tiempo real por TomTom',
        roadName: roadLabel,
        lat: coord.lat,
        lng: coord.lng,
        delaySeconds: Math.max(0, Math.round(props.delay ?? 0)),
        lengthMeters: Math.max(0, Math.round(props.length ?? 0)),
        routeKm: Math.round(bestKm),
        source: 'tomtom',
      });
    }
  }

  incidents.sort(
    (a, b) =>
      severityRank(b.severity) - severityRank(a.severity) ||
      (a.routeKm ?? 0) - (b.routeKm ?? 0)
  );

  const result = {
    flowSamples,
    incidents: incidents.slice(0, 15),
  };

  tomtomCache.set(cacheKey, result);
  return result;
}

/**
 * Evaluates live GPS speed against the active route's expected average speed during a live trip.
 */
export function evaluateLiveGpsTraffic(
  speedKmh: number,
  elapsedSeconds: number,
  activeRoute?: RouteOption
): { severity: TrafficSeverity; label: string } | null {
  if (elapsedSeconds < 25) return null;

  const expectedAvgKmh =
    activeRoute && activeRoute.duration > 0
      ? Math.min(85, Math.max(28, (activeRoute.distance / activeRoute.duration) * 3.6))
      : 45;

  if (speedKmh < 8) {
    return { severity: 'heavy', label: 'Tráfico detenido / muy lento' };
  }
  if (speedKmh < expectedAvgKmh * 0.5) {
    return { severity: 'moderate', label: 'Circulación lenta' };
  }
  return { severity: 'fluid', label: 'Ritmo fluido' };
}
