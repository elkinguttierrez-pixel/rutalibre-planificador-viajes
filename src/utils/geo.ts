import { LatLng } from '../types';

const EARTH_RADIUS_METERS = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle distance in meters between two WGS84 coordinates.
 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);

  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Computes total length in meters of a `[lat, lng]` polyline.
 */
export function computePolylineLengthMeters(points: [number, number][]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += haversineMeters(
      { lat: points[i - 1][0], lng: points[i - 1][1] },
      { lat: points[i][0], lng: points[i][1] }
    );
  }
  return total;
}

/**
 * Computes the shortest perpendicular distance in meters from a point to a polyline
 * represented as `[lat, lng]` vertex pairs.
 */
export function distanceToPolylineMeters(
  point: LatLng,
  polyline: [number, number][]
): number {
  if (polyline.length === 0) return Infinity;
  if (polyline.length === 1) {
    return haversineMeters(point, { lat: polyline[0][0], lng: polyline[0][1] });
  }

  const metersPerDegLat = 111_320;
  const metersPerDegLng = 111_320 * Math.cos(toRad(point.lat));

  let minSqMeters = Infinity;

  for (let i = 0; i < polyline.length - 1; i++) {
    const ax = (polyline[i][1] - point.lng) * metersPerDegLng;
    const ay = (polyline[i][0] - point.lat) * metersPerDegLat;
    const bx = (polyline[i + 1][1] - point.lng) * metersPerDegLng;
    const by = (polyline[i + 1][0] - point.lat) * metersPerDegLat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;

    let distSq: number;
    if (abLenSq <= 1e-6) {
      distSq = ax * ax + ay * ay;
    } else {
      const t = Math.max(0, Math.min(1, -(ax * abx + ay * aby) / abLenSq));
      const cx = ax + t * abx;
      const cy = ay + t * aby;
      distSq = cx * cx + cy * cy;
    }

    if (distSq < minSqMeters) {
      minSqMeters = distSq;
    }
  }

  return Math.sqrt(minSqMeters);
}

/**
 * Formats elapsed trip duration as HH:MM:SS.
 */
export function formatElapsedTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/**
 * Formats trip distance in kilometers with crisp decimal precision.
 */
export function formatTripKilometers(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0,00';
  const km = meters / 1000;
  if (km < 10) {
    return km.toFixed(2).replace('.', ',');
  }
  if (km < 100) {
    return km.toFixed(1).replace('.', ',');
  }
  return Math.round(km).toLocaleString('es-CO');
}

/**
 * Formats speed in km/h (rounded to nearest integer for easy reading while driving).
 */
export function formatSpeedKmh(speedKmh: number): string {
  if (!Number.isFinite(speedKmh) || speedKmh < 0.5) return '0';
  return String(Math.round(speedKmh));
}
