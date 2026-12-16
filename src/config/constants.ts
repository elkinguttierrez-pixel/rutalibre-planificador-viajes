import { LatLng, MapStyleId, Waypoint } from '../types';
import { createId } from '../utils/format';

export const API_ENDPOINTS = {
  photon: (import.meta.env.VITE_PHOTON_URL as string | undefined)?.replace(/\/$/, '') || 'https://photon.komoot.io',
  nominatim:
    (import.meta.env.VITE_NOMINATIM_URL as string | undefined)?.replace(/\/$/, '') ||
    'https://nominatim.openstreetmap.org',
  osrm:
    (import.meta.env.VITE_OSRM_URL as string | undefined)?.replace(/\/$/, '') ||
    'https://router.project-osrm.org',
  openMeteo:
    (import.meta.env.VITE_OPEN_METEO_URL as string | undefined)?.replace(/\/$/, '') ||
    'https://api.open-meteo.com',
  tomtom: 'https://api.tomtom.com',
} as const;

export const ENV_TOMTOM_API_KEY =
  (import.meta.env.VITE_TOMTOM_API_KEY as string | undefined)?.trim() || '';

export const REQUEST_TIMEOUTS = {
  geocodingMs: 8000,
  routingMs: 14000,
  poiMs: 12000,
  trafficMs: 12000,
  geolocationMs: 10000,
} as const;

export const TRAFFIC_REFRESH_INTERVAL_MS = 3 * 60 * 1000;

export const DEFAULT_MAP_CENTER: LatLng = {
  lat: 4.65,
  lng: -74.08,
};

export const DEFAULT_MAP_ZOOM = 6;
export const DESKTOP_BREAKPOINT_PX = 900;
export const DWELL_OPTIONS = [0, 15, 30, 45, 60, 90, 120] as const;

export const STORAGE_KEYS = {
  trips: 'rutalibre_saved_trips_v1',
  draft: 'rutalibre_draft_waypoints_v1',
  vehicle: 'rutalibre_vehicle_profile_v1',
  tomtomApiKey: 'rutalibre_tomtom_api_key_v1',
  trafficLayerEnabled: 'rutalibre_traffic_layer_enabled_v1',
  stagePrefs: 'rutalibre_stage_prefs_v1',
  appMode: 'rutalibre_app_mode_v1',
  exploreDraft: 'rutalibre_explore_draft_v1',
  savedExplorations: 'rutalibre_saved_explorations_v1',
  voiceGuidanceEnabled: 'rutalibre_voice_guidance_v1',
} as const;

export const DEFAULT_BASE_KM_PER_GALLON = 40;

export interface TileLayerConfig {
  name: string;
  url: string;
  attribution: string;
  maxZoom: number;
  darkFilter?: boolean;
}

export const TILE_LAYERS: Record<MapStyleId, TileLayerConfig> = {
  osm: {
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  topo: {
    name: 'Relieve y montañas',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>, SRTM | Style: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener noreferrer">OpenTopoMap</a>',
    maxZoom: 17,
  },
  satellite: {
    name: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
  dark: {
    name: 'Modo noche',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    maxZoom: 19,
    darkFilter: true,
  },
};

export function createEmptyWaypoint(): Waypoint {
  return {
    id: createId('wp'),
    label: '',
    shortName: '',
    lat: null,
    lng: null,
    dwellMinutes: 0,
  };
}

export function createExampleTripWaypoints(): Waypoint[] {
  return [
    {
      id: createId('wp'),
      label: 'Bogotá, Cundinamarca, Colombia',
      shortName: 'Bogotá',
      lat: 4.6533,
      lng: -74.0836,
      dwellMinutes: 0,
    },
    {
      id: createId('wp'),
      label: 'Villa de Leyva, Boyacá, Colombia',
      shortName: 'Villa de Leyva',
      lat: 5.6365,
      lng: -73.5241,
      dwellMinutes: 45,
    },
    {
      id: createId('wp'),
      label: 'Barichara, Santander, Colombia',
      shortName: 'Barichara',
      lat: 6.6358,
      lng: -73.2236,
      dwellMinutes: 0,
    },
  ];
}
