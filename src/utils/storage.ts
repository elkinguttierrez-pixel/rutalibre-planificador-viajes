import { STORAGE_KEYS } from '../config/constants';
import { SavedTrip, Waypoint } from '../types';

function isValidWaypoint(item: unknown): item is Waypoint {
  if (!item || typeof item !== 'object') return false;
  const w = item as Record<string, unknown>;
  const latOk =
    w.lat === null || (typeof w.lat === 'number' && Number.isFinite(w.lat) && w.lat >= -90 && w.lat <= 90);
  const lngOk =
    w.lng === null || (typeof w.lng === 'number' && Number.isFinite(w.lng) && w.lng >= -180 && w.lng <= 180);
  return (
    typeof w.id === 'string' &&
    typeof w.label === 'string' &&
    typeof w.shortName === 'string' &&
    typeof w.dwellMinutes === 'number' &&
    latOk &&
    lngOk
  );
}

function isValidSavedTrip(item: unknown): item is SavedTrip {
  if (!item || typeof item !== 'object') return false;
  const t = item as Record<string, unknown>;
  return (
    typeof t.id === 'string' &&
    typeof t.name === 'string' &&
    typeof t.createdAt === 'string' &&
    Array.isArray(t.waypoints) &&
    t.waypoints.every(isValidWaypoint)
  );
}

export function loadSavedTrips(): SavedTrip[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.trips);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidSavedTrip) : [];
  } catch {
    return [];
  }
}

export function saveTrips(trips: SavedTrip[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.trips, JSON.stringify(trips));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDraftWaypoints(): Waypoint[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.draft);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const valid = parsed.filter(isValidWaypoint);
      if (valid.length >= 2) {
        return valid;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function saveDraftWaypoints(waypoints: Waypoint[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.draft, JSON.stringify(waypoints));
  } catch {
    // Ignore storage errors
  }
}
