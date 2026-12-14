export interface LatLng {
  lat: number;
  lng: number;
}

export interface Waypoint {
  id: string;
  label: string;
  shortName: string;
  lat: number | null;
  lng: number | null;
  /** Optional planned break/stop time in minutes (for intermediate stops) */
  dwellMinutes: number;
}

export interface SearchResult {
  id: string;
  name: string;
  subtitle: string;
  fullLabel: string;
  lat: number;
  lng: number;
  category?: string;
}

export interface RouteStep {
  id: string;
  legIndex: number;
  instruction: string;
  streetName: string;
  distance: number; // meters
  duration: number; // seconds
  maneuverType: string;
  maneuverModifier?: string;
  location: LatLng;
}

export interface RouteLeg {
  index: number;
  distance: number; // meters
  duration: number; // seconds
  summary: string;
  steps: RouteStep[];
}

export interface RouteOption {
  id: string;
  distance: number; // meters
  duration: number; // seconds
  geometry: [number, number][]; // [lat, lng] pairs for Leaflet
  legs: RouteLeg[];
  label: string;
}

export interface SavedTrip {
  id: string;
  name: string;
  notes: string;
  createdAt: string;
  departureTime: string;
  waypoints: Waypoint[];
  distanceMeters?: number;
  durationSeconds?: number;
}

export type MapStyleId = 'osm' | 'topo' | 'satellite' | 'dark';

export type LiveTripStatus = 'idle' | 'running' | 'paused' | 'finished';

export interface LiveTripSnapshot {
  status: LiveTripStatus;
  /** Current speed in km/h */
  speedKmh: number;
  /** Average speed since trip start in km/h */
  avgSpeedKmh: number;
  /** Maximum speed reached in km/h */
  maxSpeedKmh: number;
  /** Total elapsed active seconds (excludes paused time) */
  elapsedSeconds: number;
  /** Total distance traveled in meters */
  distanceMeters: number;
  /** Last GPS accuracy in meters, if known */
  accuracyMeters: number | null;
  /** Latest GPS coordinates */
  currentPosition: LatLng | null;
  /** Recorded breadcrumb trail [lat, lng] */
  track: [number, number][];
  /** User-facing GPS error if any */
  error: string | null;
}

export interface RefuelEntry {
  id: string;
  date: string;
  /** Kilometers driven since previous full tank */
  distanceKm: number;
  /** Gallons added to refill the tank */
  gallons: number;
  /** Calculated km/gal for this specific refill */
  kmPerGallon: number;
  notes?: string;
}

export interface VehicleProfile {
  name: string;
  /** Fuel tank capacity in gallons (null when not configured yet) */
  tankCapacityGallons: number | null;
  /** Fixed baseline efficiency in km/gal (40 km/gal) */
  baseKmPerGallon: number;
  /** History of full-tank refuels */
  refuels: RefuelEntry[];
}

export interface VehicleAutonomyStats {
  isConfigured: boolean;
  tankCapacityGallons: number;
  baseKmPerGallon: number;
  /** Theoretical autonomy = tankCapacity * 40 km/gal */
  theoreticalAutonomyKm: number;
  /** True when at least one refuel has been logged */
  hasRealData: boolean;
  /** Weighted average km/gal across all logged refuels (null if none) */
  averageKmPerGallon: number | null;
  /** Active km/gal used for autonomy (real average if available, else 40) */
  effectiveKmPerGallon: number;
  /** Current autonomy = tankCapacity * effectiveKmPerGallon */
  currentAutonomyKm: number;
  totalTrackedKm: number;
  totalTrackedGallons: number;
}

export type PoiCategory = 'parking' | 'fuel' | 'restaurant';

export interface PoiPlace {
  id: string;
  category: PoiCategory;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  /** Distance from destination (for parking) or perpendicular distance from route (in meters) */
  distanceMeters: number;
  /** Approximate km along the planned route from origin (for en-route POIs) */
  routeKm?: number;
}
