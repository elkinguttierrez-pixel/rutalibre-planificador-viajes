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

export interface OffRouteState {
  /** True while GPS is currently outside the planned route corridor */
  isOffRoute: boolean;
  /** True once GPS has stayed continuously off-route for more than 1 minute (60s) */
  isAlertActive: boolean;
  /** Continuous seconds spent outside the route */
  offRouteSeconds: number;
  /** Shortest distance in meters from current GPS position to the planned route */
  distanceFromRouteMeters: number | null;
  /** True when automatic new route to destination is enabled after >1 min off-route */
  autoRerouteEnabled: boolean;
  /** Timestamp (ms) when an automatic new route was triggered from off-route GPS */
  lastAutoRerouteAt: number | null;
  /** Distance from old route (m) at the moment the automatic new route started */
  lastAutoRerouteDistanceMeters: number | null;
  /** True when user muted sound for the current off-route episode */
  muted: boolean;
  /** True when user dismissed the floating map banner for the current episode */
  dismissed: boolean;
}

export interface VoiceNavigationState {
  /** True when the browser supports Web Speech API speechSynthesis */
  supported: boolean;
  /** User preference: voice guidance active in route mode */
  enabled: boolean;
  /** True while an utterance is currently being spoken */
  isSpeaking: boolean;
  /** True while sequentially reading all route directions aloud */
  isReadingAll: boolean;
  /** ID of the RouteStep currently being spoken (if any) */
  speakingStepId: string | null;
  /** Index of the active/upcoming RouteStep in the flattened route steps */
  currentStepIndex: number;
  /** Total number of steps in the active route */
  totalSteps: number;
  /** Upcoming maneuver step (during live trip) or current step being previewed */
  currentStep: RouteStep | null;
  /** Step immediately following currentStep (if any) */
  nextStep: RouteStep | null;
  /** Live GPS distance in meters to the upcoming maneuver location */
  distanceToManeuverMeters: number | null;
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

export type StageTargetHours = 2 | 2.5 | 3;

export interface TimedRouteStage {
  id: string;
  index: number;
  color: string;
  durationSeconds: number;
  distanceMeters: number;
  startDistanceMeters: number;
  endDistanceMeters: number;
  cumulativeDrivingSeconds: number;
  startLocation: LatLng;
  endLocation: LatLng;
  startLabel: string;
  endLabel: string;
  coordinates: [number, number][];
  hasSuggestedBreakAfter: boolean;
  suggestedBreakLocation?: LatLng;
  suggestedBreakName?: string;
  suggestedBreakLabel?: string;
  suggestedBreakRoad?: string;
  withinTargetRange: boolean;
}

export interface RouteStagePlan {
  stages: TimedRouteStage[];
  targetHours: StageTargetHours;
  breakMinutes: number;
  totalDrivingSeconds: number;
  totalDistanceMeters: number;
  isSingleShortRoute: boolean;
  note: string | null;
}

export interface StageBreakStopInput {
  lat: number;
  lng: number;
  name: string;
  label: string;
  dwellMinutes: number;
}

export type AppMode = 'route' | 'explore';

export type ExploreStatus = 'idle' | 'recording' | 'paused' | 'finished';

export type ExploreTapAction = 'path' | 'marker' | 'off';

export type ExploreMarkerCategory = 'place' | 'viewpoint' | 'rest' | 'food' | 'caution';

export interface ExploreMarker {
  id: string;
  lat: number;
  lng: number;
  name: string;
  note?: string;
  category: ExploreMarkerCategory;
  createdAt: string;
  distanceFromStartMeters: number;
}

export interface ExplorationSnapshot {
  status: ExploreStatus;
  speedKmh: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  elapsedSeconds: number;
  distanceMeters: number;
  accuracyMeters: number | null;
  currentPosition: LatLng | null;
  track: [number, number][];
  markers: ExploreMarker[];
  error: string | null;
}

export interface SavedExploration {
  id: string;
  name: string;
  createdAt: string;
  distanceMeters: number;
  elapsedSeconds: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  track: [number, number][];
  markers: ExploreMarker[];
}
