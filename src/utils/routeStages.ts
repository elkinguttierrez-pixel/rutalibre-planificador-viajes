import {
  LatLng,
  RouteOption,
  RouteStagePlan,
  StageTargetHours,
  TimedRouteStage,
  Waypoint,
} from '../types';
import { formatDuration } from './format';
import { haversineMeters } from './geo';

export const MIN_STAGE_SECONDS = 2 * 3600; // 2 hours
export const MAX_STAGE_SECONDS = 3 * 3600; // 3 hours
export const STAGE_TARGET_OPTIONS: readonly StageTargetHours[] = [2, 2.5, 3] as const;
export const STAGE_BREAK_OPTIONS = [0, 15, 20, 30] as const;

export const STAGE_COLORS = [
  '#0d9488', // teal
  '#2563eb', // blue
  '#7c3aed', // violet
  '#ea580c', // orange
  '#db2777', // pink
  '#16a34a', // green
] as const;

interface TimelineSample {
  cumDist: number;
  cumTime: number;
  road: string;
}

interface CutPoint {
  timeSeconds: number;
  distanceMeters: number;
  lat: number;
  lng: number;
  vertexIndex: number; // last geometry index <= cut
  road: string;
}

function chooseOptimalStageCount(
  totalDurationSeconds: number,
  targetHours: StageTargetHours
): { count: number; note: string | null; isSingleShortRoute: boolean } {
  if (totalDurationSeconds <= MAX_STAGE_SECONDS) {
    const isShort = totalDurationSeconds < MIN_STAGE_SECONDS;
    return {
      count: 1,
      isSingleShortRoute: true,
      note: isShort
        ? `Este recorrido dura ${formatDuration(totalDurationSeconds)} (menos de 2 h), así que se cubre en 1 solo tramo.`
        : `Este recorrido dura ${formatDuration(totalDurationSeconds)}, dentro del rango ideal de 2 a 3 h en 1 solo tramo.`,
    };
  }

  const targetSeconds = Math.min(
    MAX_STAGE_SECONDS,
    Math.max(MIN_STAGE_SECONDS, targetHours * 3600)
  );
  const minK = Math.ceil(totalDurationSeconds / MAX_STAGE_SECONDS);
  const maxK = Math.floor(totalDurationSeconds / MIN_STAGE_SECONDS);

  if (minK <= maxK) {
    let bestK = minK;
    let bestDiff = Infinity;
    for (let k = minK; k <= maxK; k++) {
      const stageDuration = totalDurationSeconds / k;
      const diff = Math.abs(stageDuration - targetSeconds);
      if (diff < bestDiff - 1 || (Math.abs(diff - bestDiff) <= 1 && k > bestK)) {
        bestDiff = diff;
        bestK = k;
      }
    }
    return { count: bestK, note: null, isSingleShortRoute: false };
  }

  // Only happens for routes strictly between 3 h and 4 h (impossible to divide evenly into 2-3 h each)
  return {
    count: 2,
    isSingleShortRoute: false,
    note: `Al durar ${formatDuration(totalDurationSeconds)}, se divide en 2 tramos equilibrados de ~${formatDuration(
      totalDurationSeconds / 2
    )} para no superar 3 h seguidas al volante.`,
  };
}

/**
 * Builds cumulative distance (m), cumulative driving time (s), and road name
 * for each vertex in `route.geometry`, preserving variable speeds across steps.
 */
function buildGeometryTimeline(route: RouteOption): {
  geomDist: number[];
  geomTime: number[];
  geomRoad: string[];
  totalGeomDist: number;
} {
  const geom = route.geometry;
  const n = geom.length;
  const geomDist = new Array<number>(n).fill(0);

  for (let i = 1; i < n; i++) {
    const prev = { lat: geom[i - 1][0], lng: geom[i - 1][1] };
    const curr = { lat: geom[i][0], lng: geom[i][1] };
    geomDist[i] = geomDist[i - 1] + haversineMeters(prev, curr);
  }

  const totalGeomDist = geomDist[n - 1];
  const geomTime = new Array<number>(n).fill(0);
  const geomRoad = new Array<string>(n).fill('');

  // Collect cumulative distance & time from OSRM steps
  const stepTimeline: TimelineSample[] = [{ cumDist: 0, cumTime: 0, road: '' }];
  let accDist = 0;
  let accTime = 0;

  for (const leg of route.legs) {
    for (const step of leg.steps) {
      if (step.distance <= 0 && step.duration <= 0) continue;
      accDist += Math.max(0, step.distance);
      accTime += Math.max(0, step.duration);
      stepTimeline.push({
        cumDist: accDist,
        cumTime: accTime,
        road: step.streetName || '',
      });
    }
  }

  if (accDist > 0 && accTime > 0 && totalGeomDist > 0 && stepTimeline.length > 1) {
    const distScale = accDist / totalGeomDist;
    const timeScale = route.duration / accTime;
    let stepPtr = 1;

    for (let i = 0; i < n; i++) {
      const mappedDist = geomDist[i] * distScale;
      while (stepPtr < stepTimeline.length - 1 && stepTimeline[stepPtr].cumDist < mappedDist) {
        stepPtr++;
      }

      const prevSample = stepTimeline[stepPtr - 1];
      const nextSample = stepTimeline[stepPtr];
      const segDist = nextSample.cumDist - prevSample.cumDist;
      const frac =
        segDist > 0
          ? Math.max(0, Math.min(1, (mappedDist - prevSample.cumDist) / segDist))
          : 1;
      const rawTime = prevSample.cumTime + frac * (nextSample.cumTime - prevSample.cumTime);
      const scaledTime = rawTime * timeScale;

      geomTime[i] = i === 0 ? 0 : Math.max(geomTime[i - 1], Math.min(route.duration, scaledTime));
      geomRoad[i] = nextSample.road || prevSample.road || '';
    }
    geomTime[n - 1] = route.duration;
  } else if (totalGeomDist > 0) {
    for (let i = 0; i < n; i++) {
      geomTime[i] = (geomDist[i] / totalGeomDist) * route.duration;
    }
  } else {
    for (let i = 0; i < n; i++) {
      geomTime[i] = (i / Math.max(1, n - 1)) * route.duration;
    }
  }

  return { geomDist, geomTime, geomRoad, totalGeomDist };
}

function interpolateCutPoint(
  geom: [number, number][],
  geomDist: number[],
  geomTime: number[],
  geomRoad: string[],
  totalGeomDist: number,
  totalRouteDistance: number,
  targetTime: number
): CutPoint {
  const n = geom.length;
  if (targetTime <= 0) {
    return {
      timeSeconds: 0,
      distanceMeters: 0,
      lat: geom[0][0],
      lng: geom[0][1],
      vertexIndex: 0,
      road: geomRoad[0] || '',
    };
  }

  const lastIdx = n - 1;
  if (targetTime >= geomTime[lastIdx]) {
    return {
      timeSeconds: geomTime[lastIdx],
      distanceMeters: totalRouteDistance,
      lat: geom[lastIdx][0],
      lng: geom[lastIdx][1],
      vertexIndex: lastIdx,
      road: geomRoad[lastIdx] || '',
    };
  }

  // Binary search for largest i with geomTime[i] <= targetTime
  let lo = 0;
  let hi = lastIdx;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (geomTime[mid] <= targetTime) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  const idx = Math.min(lo, lastIdx - 1);
  const t0 = geomTime[idx];
  const t1 = geomTime[idx + 1];
  const frac = t1 > t0 ? Math.max(0, Math.min(1, (targetTime - t0) / (t1 - t0))) : 0;

  const lat = geom[idx][0] + frac * (geom[idx + 1][0] - geom[idx][0]);
  const lng = geom[idx][1] + frac * (geom[idx + 1][1] - geom[idx][1]);
  const rawDist = geomDist[idx] + frac * (geomDist[idx + 1] - geomDist[idx]);
  const distanceMeters =
    totalGeomDist > 0 ? (rawDist / totalGeomDist) * totalRouteDistance : 0;

  return {
    timeSeconds: targetTime,
    distanceMeters,
    lat,
    lng,
    vertexIndex: idx,
    road: geomRoad[idx + 1] || geomRoad[idx] || '',
  };
}

function sliceStageCoordinates(
  geom: [number, number][],
  startCut: CutPoint,
  endCut: CutPoint
): [number, number][] {
  const coords: [number, number][] = [[startCut.lat, startCut.lng]];

  const firstInterior = startCut.vertexIndex + 1;
  const lastInterior = endCut.vertexIndex;

  for (let i = firstInterior; i <= lastInterior; i++) {
    const pt = geom[i];
    const prev = coords[coords.length - 1];
    if (Math.abs(pt[0] - prev[0]) > 1e-7 || Math.abs(pt[1] - prev[1]) > 1e-7) {
      coords.push(pt);
    }
  }

  const last = coords[coords.length - 1];
  if (Math.abs(endCut.lat - last[0]) > 1e-7 || Math.abs(endCut.lng - last[1]) > 1e-7) {
    coords.push([endCut.lat, endCut.lng]);
  }

  return coords;
}

/**
 * Splits a calculated route into balanced driving stages between 2 and 3 hours.
 */
export function buildRouteStagePlan(
  route: RouteOption | undefined,
  validWaypoints: Waypoint[],
  targetHours: StageTargetHours = 2.5,
  breakMinutes = 15,
  resolvedNames?: Record<string, { shortName: string; label: string }>
): RouteStagePlan | null {
  if (!route || route.geometry.length < 2 || route.duration <= 0) {
    return null;
  }

  const originName = validWaypoints[0]?.shortName || 'Origen';
  const destinationName = validWaypoints[validWaypoints.length - 1]?.shortName || 'Destino';

  const { count, note, isSingleShortRoute } = chooseOptimalStageCount(
    route.duration,
    targetHours
  );

  const { geomDist, geomTime, geomRoad, totalGeomDist } = buildGeometryTimeline(route);

  const cuts: CutPoint[] = [];
  for (let m = 0; m <= count; m++) {
    const targetTime = (m / count) * route.duration;
    cuts.push(
      interpolateCutPoint(
        route.geometry,
        geomDist,
        geomTime,
        geomRoad,
        totalGeomDist,
        route.distance,
        targetTime
      )
    );
  }

  const stages: TimedRouteStage[] = [];
  for (let i = 0; i < count; i++) {
    const startCut = cuts[i];
    const endCut = cuts[i + 1];
    const isFirst = i === 0;
    const isLast = i === count - 1;

    const startKey = `${startCut.lat.toFixed(4)},${startCut.lng.toFixed(4)}`;
    const endKey = `${endCut.lat.toFixed(4)},${endCut.lng.toFixed(4)}`;

    const startResolved = resolvedNames?.[startKey];
    const endResolved = resolvedNames?.[endKey];

    const startLabel = isFirst
      ? originName
      : startResolved?.shortName ||
        (startCut.road ? startCut.road : `Parada sugerida ${i}`);

    const endLabel = isLast
      ? destinationName
      : endResolved?.shortName ||
        (endCut.road ? endCut.road : `Parada sugerida ${i + 1}`);

    const durationSeconds = Math.max(0, endCut.timeSeconds - startCut.timeSeconds);
    const distanceMeters = Math.max(0, endCut.distanceMeters - startCut.distanceMeters);
    const coordinates = sliceStageCoordinates(route.geometry, startCut, endCut);

    // Allow a small 60s rounding margin when checking 2h–3h range
    const withinTargetRange =
      durationSeconds >= MIN_STAGE_SECONDS - 60 &&
      durationSeconds <= MAX_STAGE_SECONDS + 60;

    stages.push({
      id: `${route.id}-stage-${i + 1}`,
      index: i,
      color: STAGE_COLORS[i % STAGE_COLORS.length],
      durationSeconds,
      distanceMeters,
      startDistanceMeters: startCut.distanceMeters,
      endDistanceMeters: endCut.distanceMeters,
      cumulativeDrivingSeconds: endCut.timeSeconds,
      startLocation: { lat: startCut.lat, lng: startCut.lng },
      endLocation: { lat: endCut.lat, lng: endCut.lng },
      startLabel,
      endLabel,
      coordinates,
      hasSuggestedBreakAfter: !isLast,
      suggestedBreakLocation: !isLast ? { lat: endCut.lat, lng: endCut.lng } : undefined,
      suggestedBreakName: !isLast
        ? endResolved?.shortName || (endCut.road ? endCut.road : `Parada sugerida ${i + 1}`)
        : undefined,
      suggestedBreakLabel: !isLast
        ? endResolved?.label || (endCut.road ? `${endCut.road} (Km ${Math.round(endCut.distanceMeters / 1000)})` : `Parada sugerida ${i + 1}`)
        : undefined,
      suggestedBreakRoad: !isLast ? endCut.road || undefined : undefined,
      withinTargetRange,
    });
  }

  return {
    stages,
    targetHours,
    breakMinutes,
    totalDrivingSeconds: route.duration,
    totalDistanceMeters: route.distance,
    isSingleShortRoute,
    note,
  };
}

/**
 * Estimates cumulative distance along a route polyline for an arbitrary coordinate
 * so stops can be inserted in natural travel order.
 */
export function estimateRouteOrderMeters(
  geometry: [number, number][],
  point: LatLng
): number {
  if (geometry.length === 0) return 0;
  let bestDist = Infinity;
  let bestCumMeters = 0;
  let cumMeters = 0;

  // Sample to keep it fast on very long routes while staying accurate
  const stride = Math.max(1, Math.floor(geometry.length / 400));

  for (let i = 0; i < geometry.length; i++) {
    if (i > 0) {
      cumMeters += haversineMeters(
        { lat: geometry[i - 1][0], lng: geometry[i - 1][1] },
        { lat: geometry[i][0], lng: geometry[i][1] }
      );
    }
    if (i % stride !== 0 && i !== geometry.length - 1) continue;
    const d = haversineMeters({ lat: geometry[i][0], lng: geometry[i][1] }, point);
    if (d < bestDist) {
      bestDist = d;
      bestCumMeters = cumMeters;
    }
  }

  return bestCumMeters;
}
