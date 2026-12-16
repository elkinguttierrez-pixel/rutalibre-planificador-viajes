import { DEFAULT_BASE_KM_PER_GALLON, STORAGE_KEYS } from '../config/constants';
import {
  AppMode,
  ExploreMarker,
  ExploreMarkerCategory,
  RefuelEntry,
  SavedExploration,
  SavedTrip,
  VehicleProfile,
  Waypoint,
} from '../types';
import { createDefaultVehicleProfile } from './fuel';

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

function isValidRefuelEntry(item: unknown): item is RefuelEntry {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.date === 'string' &&
    typeof r.distanceKm === 'number' &&
    Number.isFinite(r.distanceKm) &&
    r.distanceKm > 0 &&
    typeof r.gallons === 'number' &&
    Number.isFinite(r.gallons) &&
    r.gallons > 0 &&
    typeof r.kmPerGallon === 'number' &&
    Number.isFinite(r.kmPerGallon) &&
    r.kmPerGallon > 0
  );
}

export function loadVehicleProfile(): VehicleProfile {
  const fallback = createDefaultVehicleProfile();
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.vehicle);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const capacity =
      typeof parsed.tankCapacityGallons === 'number' &&
      Number.isFinite(parsed.tankCapacityGallons) &&
      parsed.tankCapacityGallons > 0
        ? parsed.tankCapacityGallons
        : null;

    const refuels = Array.isArray(parsed.refuels)
      ? parsed.refuels.filter(isValidRefuelEntry)
      : [];

    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : fallback.name,
      tankCapacityGallons: capacity,
      baseKmPerGallon: DEFAULT_BASE_KM_PER_GALLON,
      refuels,
    };
  } catch {
    return fallback;
  }
}

export function saveVehicleProfile(profile: VehicleProfile): void {
  try {
    localStorage.setItem(STORAGE_KEYS.vehicle, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function loadTomTomApiKey(): string {
  try {
    return (localStorage.getItem(STORAGE_KEYS.tomtomApiKey) || '').trim();
  } catch {
    return '';
  }
}

export function saveTomTomApiKey(apiKey: string): void {
  try {
    const clean = apiKey.trim();
    if (clean) {
      localStorage.setItem(STORAGE_KEYS.tomtomApiKey, clean);
    } else {
      localStorage.removeItem(STORAGE_KEYS.tomtomApiKey);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadTrafficLayerEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.trafficLayerEnabled) === '1';
  } catch {
    return false;
  }
}

export function saveTrafficLayerEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEYS.trafficLayerEnabled, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function loadAppMode(): AppMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.appMode);
    return raw === 'explore' ? 'explore' : 'route';
  } catch {
    return 'route';
  }
}

export function saveAppMode(mode: AppMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.appMode, mode);
  } catch {
    // Ignore storage errors
  }
}

const VALID_EXPLORE_CATEGORIES = new Set<ExploreMarkerCategory>([
  'place',
  'viewpoint',
  'rest',
  'food',
  'caution',
]);

function isValidTrackCoord(item: unknown): item is [number, number] {
  return (
    Array.isArray(item) &&
    item.length === 2 &&
    typeof item[0] === 'number' &&
    typeof item[1] === 'number' &&
    Number.isFinite(item[0]) &&
    Number.isFinite(item[1]) &&
    item[0] >= -90 &&
    item[0] <= 90 &&
    item[1] >= -180 &&
    item[1] <= 180
  );
}

function isValidExploreMarker(item: unknown): item is ExploreMarker {
  if (!item || typeof item !== 'object') return false;
  const m = item as Record<string, unknown>;
  return (
    typeof m.id === 'string' &&
    typeof m.lat === 'number' &&
    Number.isFinite(m.lat) &&
    m.lat >= -90 &&
    m.lat <= 90 &&
    typeof m.lng === 'number' &&
    Number.isFinite(m.lng) &&
    m.lng >= -180 &&
    m.lng <= 180 &&
    typeof m.name === 'string' &&
    typeof m.category === 'string' &&
    VALID_EXPLORE_CATEGORIES.has(m.category as ExploreMarkerCategory) &&
    typeof m.createdAt === 'string' &&
    typeof m.distanceFromStartMeters === 'number' &&
    Number.isFinite(m.distanceFromStartMeters)
  );
}

export interface StoredExploreDraft {
  track: [number, number][];
  markers: ExploreMarker[];
  distanceMeters: number;
  elapsedSeconds: number;
  maxSpeedKmh: number;
}

export function loadExploreDraft(): StoredExploreDraft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.exploreDraft);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const track = Array.isArray(parsed.track) ? parsed.track.filter(isValidTrackCoord) : [];
    const markers = Array.isArray(parsed.markers)
      ? parsed.markers.filter(isValidExploreMarker)
      : [];
    if (track.length === 0 && markers.length === 0) return null;

    return {
      track,
      markers,
      distanceMeters:
        typeof parsed.distanceMeters === 'number' && Number.isFinite(parsed.distanceMeters)
          ? Math.max(0, parsed.distanceMeters)
          : 0,
      elapsedSeconds:
        typeof parsed.elapsedSeconds === 'number' && Number.isFinite(parsed.elapsedSeconds)
          ? Math.max(0, Math.floor(parsed.elapsedSeconds))
          : 0,
      maxSpeedKmh:
        typeof parsed.maxSpeedKmh === 'number' && Number.isFinite(parsed.maxSpeedKmh)
          ? Math.max(0, parsed.maxSpeedKmh)
          : 0,
    };
  } catch {
    return null;
  }
}

export function saveExploreDraft(draft: StoredExploreDraft | null): void {
  try {
    if (!draft || (draft.track.length === 0 && draft.markers.length === 0)) {
      localStorage.removeItem(STORAGE_KEYS.exploreDraft);
    } else {
      localStorage.setItem(STORAGE_KEYS.exploreDraft, JSON.stringify(draft));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function isValidSavedExploration(item: unknown): item is SavedExploration {
  if (!item || typeof item !== 'object') return false;
  const e = item as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.name === 'string' &&
    typeof e.createdAt === 'string' &&
    typeof e.distanceMeters === 'number' &&
    Number.isFinite(e.distanceMeters) &&
    typeof e.elapsedSeconds === 'number' &&
    Number.isFinite(e.elapsedSeconds) &&
    Array.isArray(e.track) &&
    e.track.every(isValidTrackCoord) &&
    Array.isArray(e.markers) &&
    e.markers.every(isValidExploreMarker)
  );
}

export function loadSavedExplorations(): SavedExploration[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.savedExplorations);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidSavedExploration) : [];
  } catch {
    return [];
  }
}

export function saveExplorations(explorations: SavedExploration[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.savedExplorations, JSON.stringify(explorations));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadVoiceGuidanceEnabled(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.voiceGuidanceEnabled);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function saveVoiceGuidanceEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEYS.voiceGuidanceEnabled, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}
