export interface LatLng {
  lat: number;
  lng: number;
}

export interface SharedDestination {
  lat: number;
  lng: number;
  name: string;
  senderName?: string;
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

export type PoiCategory = 'parking' | 'fuel' | 'restaurant' | 'hotel';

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

export type TrafficSeverity = 'fluid' | 'moderate' | 'heavy';

export type TrafficMode = 'tomtom' | 'free';

export interface RouteWeatherPoint {
  id: string;
  label: string;
  routeKm: number;
  lat: number;
  lng: number;
  temperatureC: number;
  precipitationMm: number;
  windSpeedKmh: number;
  visibilityMeters: number | null;
  weatherCode: number;
  conditionLabel: string;
  severity: TrafficSeverity;
}

export type TrafficIncidentCategory =
  | 'jam'
  | 'accident'
  | 'closure'
  | 'roadworks'
  | 'weather'
  | 'hazard';

export interface TrafficIncident {
  id: string;
  category: TrafficIncidentCategory;
  severity: TrafficSeverity;
  title: string;
  description: string;
  roadName: string;
  lat: number;
  lng: number;
  delaySeconds: number;
  lengthMeters: number;
  routeKm?: number;
  source: 'tomtom' | 'weather';
}

export interface TrafficFlowSample {
  routeKm: number;
  lat: number;
  lng: number;
  currentSpeedKmh: number;
  freeFlowSpeedKmh: number;
  speedRatio: number; // current / freeFlow (0..1)
  roadClosure: boolean;
  severity: TrafficSeverity;
}

export interface TrafficRouteSegment {
  coordinates: [number, number][];
  severity: TrafficSeverity;
  reason: string;
  speedKmh: number;
}

export interface TrafficSummary {
  mode: TrafficMode;
  overallSeverity: TrafficSeverity;
  headline: string;
  detail: string;
  totalDelaySeconds: number;
  avgCurrentSpeedKmh: number | null;
  avgFreeFlowSpeedKmh: number | null;
  weatherPoints: RouteWeatherPoint[];
  incidents: TrafficIncident[];
  flowSamples: TrafficFlowSample[];
  routeSegments: TrafficRouteSegment[];
  lastUpdated: Date | null;
}
