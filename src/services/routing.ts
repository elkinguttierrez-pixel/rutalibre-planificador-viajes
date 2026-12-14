import { API_ENDPOINTS, REQUEST_TIMEOUTS } from '../config/constants';
import { RouteLeg, RouteOption, RouteStep, Waypoint } from '../types';
import { TtlCache } from './cache';
import { fetchWithTimeout } from './http';

interface OsrmManeuver {
  type: string;
  modifier?: string;
  location: [number, number]; // [lng, lat]
  exit?: number;
}

interface OsrmStep {
  distance: number;
  duration: number;
  name: string;
  ref?: string;
  maneuver: OsrmManeuver;
}

interface OsrmLeg {
  distance: number;
  duration: number;
  summary: string;
  steps: OsrmStep[];
}

interface OsrmRoute {
  distance: number;
  duration: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][]; // [lng, lat]
  };
  legs: OsrmLeg[];
}

interface OsrmRouteResponse {
  code: string;
  message?: string;
  routes?: OsrmRoute[];
}

interface OsrmTripResponse {
  code: string;
  message?: string;
  waypoints?: {
    waypoint_index: number;
    trips_index: number;
  }[];
}

const routeCache = new TtlCache<RouteOption[]>(40, 10 * 60 * 1000);

function modifierToSpanish(modifier?: string): string {
  switch (modifier) {
    case 'left':
      return 'a la izquierda';
    case 'right':
      return 'a la derecha';
    case 'slight left':
      return 'ligeramente a la izquierda';
    case 'slight right':
      return 'ligeramente a la derecha';
    case 'sharp left':
      return 'cerrado a la izquierda';
    case 'sharp right':
      return 'cerrado a la derecha';
    case 'uturn':
      return 'en U';
    case 'straight':
      return 'de frente';
    default:
      return '';
  }
}

function formatRoadName(name?: string, ref?: string): string {
  if (name && ref && !name.includes(ref)) {
    return `${name} (${ref})`;
  }
  return name || ref || '';
}

function formatManeuverInstruction(
  step: OsrmStep,
  isLastLeg: boolean,
  stopNumber: number
): string {
  const { type, modifier, exit } = step.maneuver;
  const road = formatRoadName(step.name, step.ref);
  const byRoad = road ? ` por ${road}` : '';
  const towardRoad = road ? ` hacia ${road}` : '';
  const dir = modifierToSpanish(modifier);

  switch (type) {
    case 'depart':
      return road ? `Sal y conduce por ${road}` : 'Inicia el recorrido';
    case 'arrive':
      if (isLastLeg) {
        return road ? `Llegas a tu destino en ${road}` : 'Has llegado a tu destino';
      }
      return `Llegas a la parada ${stopNumber}${road ? ` (${road})` : ''}`;
    case 'turn':
      if (modifier === 'uturn') return `Haz un giro en U${byRoad}`;
      if (modifier === 'straight') return `Sigue recto${byRoad}`;
      return `Gira ${dir || 'en la intersección'}${towardRoad}`;
    case 'new name':
      return road ? `Continúa por ${road}` : 'Continúa por la vía';
    case 'continue':
      if (modifier && modifier !== 'straight') {
        return `Continúa ${dir}${byRoad}`;
      }
      return `Sigue recto${byRoad}`;
    case 'merge':
      return `Incorpórate ${dir || 'a la vía'}${byRoad}`;
    case 'on ramp':
      return `Toma el acceso ${dir}${towardRoad}`.replace(/\s+/g, ' ').trim();
    case 'off ramp':
      return `Toma la salida ${dir}${towardRoad}`.replace(/\s+/g, ' ').trim();
    case 'fork':
      if (modifier?.includes('left')) return `Mantente a la izquierda en la bifurcación${byRoad}`;
      if (modifier?.includes('right')) return `Mantente a la derecha en la bifurcación${byRoad}`;
      return `Sigue en la bifurcación${byRoad}`;
    case 'end of road':
      return `Al final de la vía, gira ${dir || 'para continuar'}${towardRoad}`;
    case 'roundabout':
    case 'rotary':
    case 'roundabout turn': {
      const exitText = exit ? `toma la ${exit}.ª salida` : 'toma la salida';
      return `En la glorieta, ${exitText}${towardRoad}`;
    }
    case 'exit roundabout':
    case 'exit rotary':
      return `Sal de la glorieta${towardRoad}`;
    case 'notification':
      return road ? `Continúa por ${road}` : 'Continúa por la ruta';
    default:
      if (dir) return `Gira ${dir}${byRoad}`;
      return road ? `Continúa por ${road}` : 'Continúa por la ruta';
  }
}

export async function calculateRoute(
  waypoints: Waypoint[],
  signal?: AbortSignal
): Promise<RouteOption[]> {
  const valid = waypoints.filter((w) => w.lat !== null && w.lng !== null);
  if (valid.length < 2) {
    return [];
  }

  const coords = valid.map((w) => `${w.lng!.toFixed(6)},${w.lat!.toFixed(6)}`).join(';');
  const alternatives = valid.length === 2 ? 'true' : 'false';
  const cacheKey = `${coords}|alt=${alternatives}`;

  const cached = routeCache.get(cacheKey);
  if (cached) return cached;

  const url = `${API_ENDPOINTS.osrm}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true&alternatives=${alternatives}`;

  const res = await fetchWithTimeout(url, {
    signal,
    timeoutMs: REQUEST_TIMEOUTS.routingMs,
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    throw new Error('No se pudo conectar con el servidor de rutas OSRM. Intenta nuevamente.');
  }

  const data = (await res.json()) as OsrmRouteResponse;
  if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
    throw new Error(
      data.code === 'NoRoute'
        ? 'No se encontró una ruta en carro entre los puntos seleccionados.'
        : data.message || 'No fue posible calcular la ruta.'
    );
  }

  const computed = data.routes.map((route, routeIdx) => {
    const geometry: [number, number][] = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const totalLegs = route.legs.length;

    const legs: RouteLeg[] = route.legs.map((leg, legIndex) => {
      const isLastLeg = legIndex === totalLegs - 1;
      const steps: RouteStep[] = leg.steps.map((step, stepIndex) => ({
        id: `r${routeIdx}-l${legIndex}-s${stepIndex}`,
        legIndex,
        instruction: formatManeuverInstruction(step, isLastLeg, legIndex + 1),
        streetName: formatRoadName(step.name, step.ref),
        distance: step.distance,
        duration: step.duration,
        maneuverType: step.maneuver.type,
        maneuverModifier: step.maneuver.modifier,
        location: {
          lat: step.maneuver.location[1],
          lng: step.maneuver.location[0],
        },
      }));

      return {
        index: legIndex,
        distance: leg.distance,
        duration: leg.duration,
        summary: leg.summary || `Tramo ${legIndex + 1}`,
        steps,
      };
    });

    const mainSummary = legs[0]?.summary;
    const label =
      routeIdx === 0
        ? mainSummary
          ? `Ruta recomendada · ${mainSummary}`
          : 'Ruta recomendada'
        : mainSummary
          ? `Alternativa ${routeIdx} · ${mainSummary}`
          : `Ruta alternativa ${routeIdx}`;

    return {
      id: `route-${routeIdx}`,
      distance: route.distance,
      duration: route.duration,
      geometry,
      legs,
      label,
    };
  });

  routeCache.set(cacheKey, computed);
  return computed;
}

export async function optimizeIntermediateWaypoints(
  waypoints: Waypoint[],
  signal?: AbortSignal
): Promise<Waypoint[]> {
  const valid = waypoints.filter((w) => w.lat !== null && w.lng !== null);
  if (valid.length < 4) {
    return waypoints;
  }

  const coords = valid.map((w) => `${w.lng!.toFixed(6)},${w.lat!.toFixed(6)}`).join(';');
  const url = `${API_ENDPOINTS.osrm}/trip/v1/driving/${coords}?source=first&destination=last&roundtrip=false`;

  const res = await fetchWithTimeout(url, {
    signal,
    timeoutMs: REQUEST_TIMEOUTS.routingMs,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error('No se pudo optimizar el orden de las paradas.');
  }

  const data = (await res.json()) as OsrmTripResponse;
  if (data.code !== 'Ok' || !data.waypoints || data.waypoints.length !== valid.length) {
    throw new Error('No fue posible optimizar estas paradas.');
  }

  const ordered = new Array<Waypoint>(valid.length);
  data.waypoints.forEach((wpInfo, originalIdx) => {
    ordered[wpInfo.waypoint_index] = valid[originalIdx];
  });

  return ordered.filter(Boolean);
}
