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
