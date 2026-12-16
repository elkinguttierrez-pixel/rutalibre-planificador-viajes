import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  BedDouble,
  Crosshair,
  Footprints,
  Fuel,
  KeyRound,
  Layers,
  MapPin,
  Maximize2,
  Minus,
  MousePointerClick,
  Plus,
  Share2,
  TrafficCone,
  Utensils,
  X,
} from 'lucide-react';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  DESKTOP_BREAKPOINT_PX,
  TILE_LAYERS,
} from '../config/constants';
import {
  AppMode,
  ExploreMarker,
  ExploreMarkerCategory,
  ExploreTapAction,
  LatLng,
  MapStyleId,
  PoiCategory,
  PoiPlace,
  RouteOption,
  RouteStep,
  StageBreakStopInput,
  TimedRouteStage,
  TrafficIncident,
  TrafficMode,
  TrafficRouteSegment,
  TrafficSeverity,
  Waypoint,
} from '../types';
import { formatDistance, formatDuration } from '../utils/format';

interface MapViewProps {
  appMode: AppMode;
  waypoints: Waypoint[];
  routes: RouteOption[];
  selectedRouteIndex: number;
  onSelectRoute: (index: number) => void;
  onMapClick: (lat: number, lng: number) => void;
  onMarkerDragEnd: (waypointId: string, lat: number, lng: number) => void;
  onRemoveStop?: (waypointId: string) => void;
  onCenterChange: (center: LatLng) => void;
  pickingWaypointLabel: string | null;
  onCancelPicking: () => void;
  focusedStep: RouteStep | null;
  onClearFocusedStep: () => void;
  fitTrigger: number;
  sidebarOpen: boolean;
  onLocateUser: () => void;
  onShareMyLocation: () => void;
  locating: boolean;
  userLocation: LatLng | null;
  isOffRouteAlert?: boolean;
  liveTrack: [number, number][];
  followUser: boolean;
  onUserDragMap?: () => void;
  pois: PoiPlace[];
  focusedPoi: PoiPlace | null;
  onClearFocusedPoi: () => void;
  showFuel: boolean;
  fuelLoading: boolean;
  onToggleFuel: () => void;
  showRestaurants: boolean;
  restaurantsLoading: boolean;
  onToggleRestaurants: () => void;
  showHotels: boolean;
  hotelsLoading: boolean;
  onToggleHotels: () => void;
  trafficLayerEnabled: boolean;
  trafficMode: TrafficMode;
  tomtomTileUrl: string | null;
  trafficRouteSegments: TrafficRouteSegment[];
  trafficIncidents: TrafficIncident[];
  focusedTrafficIncident: TrafficIncident | null;
  onClearFocusedTrafficIncident: () => void;
  trafficLoading: boolean;
  onToggleTrafficLayer: () => void;
  onOpenTrafficSettings: () => void;
  routeStages: TimedRouteStage[];
  showStagesOnMap: boolean;
  focusedStageIndex: number | null;
  stageBreakMinutes: number;
  onToggleFocusStage: (index: number) => void;
  onAddStageBreakStop: (stop: StageBreakStopInput) => void;
  exploreTrack: [number, number][];
  exploreMarkers: ExploreMarker[];
  exploreTapAction: ExploreTapAction;
  exploreFitTrigger: number;
  focusedExploreMarker: ExploreMarker | null;
  onClearFocusedExploreMarker: () => void;
  onRemoveExploreMarker: (markerId: string) => void;
  onExploreMapClick: (lat: number, lng: number) => void;
}

const TILE_LAYER_IDS = Object.keys(TILE_LAYERS) as MapStyleId[];

function createWaypointIcon(
  role: 'origin' | 'stop' | 'destination',
  badge: string
): L.DivIcon {
  const color =
    role === 'origin' ? '#059669' : role === 'destination' ? '#e11d48' : '#0284c7';
  const ring =
    role === 'origin'
      ? 'rgba(5, 150, 105, 0.25)'
      : role === 'destination'
        ? 'rgba(225, 29, 72, 0.25)'
        : 'rgba(2, 132, 199, 0.25)';

  return L.divIcon({
    className: 'rl-marker-wrapper',
    html: `
      <div class="rl-pin" style="--pin-color:${color};--pin-ring:${ring}">
        <div class="rl-pin-head">${badge}</div>
        <div class="rl-pin-tail"></div>
      </div>
    `,
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    popupAnchor: [0, -36],
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createPoiIcon(category: PoiCategory): L.DivIcon {
  const glyph =
    category === 'parking'
      ? 'P'
      : category === 'fuel'
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2a2 2 0 0 0 2-2V9.83a2 2 0 0 0-.59-1.42L18 5"/></svg>'
        : category === 'hotel'
          ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M12 4v6"/><path d="M2 18h20"/></svg>'
          : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>';

  const size = category === 'parking' ? 30 : 28;
  return L.divIcon({
    className: 'rl-poi-wrapper',
    html: `<div class="rl-poi-pin ${category}">${glyph}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

const TRAFFIC_SEVERITY_COLORS: Record<TrafficSeverity, string> = {
  fluid: '#16a34a',
  moderate: '#f59e0b',
  heavy: '#dc2626',
};

function createTrafficIncidentIcon(incident: TrafficIncident): L.DivIcon {
  const glyph =
    incident.category === 'weather'
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M8 19v1"/><path d="M8 14v1"/><path d="M16 19v1"/><path d="M16 14v1"/><path d="M12 21v1"/><path d="M12 16v1"/></svg>'
      : incident.category === 'closure'
        ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';

  return L.divIcon({
    className: 'rl-traffic-wrapper',
    html: `<div class="rl-traffic-pin ${incident.severity} ${incident.category}">${glyph}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });
}

function createStageBreakIcon(stageNumber: number, color: string): L.DivIcon {
  return L.divIcon({
    className: 'rl-stage-break-wrapper',
    html: `<div class="rl-stage-break-pin" style="--stage-pin-color:${color}"><span class="rl-stage-break-dot"></span><span>T${stageNumber}</span></div>`,
    iconSize: [44, 26],
    iconAnchor: [22, 13],
    popupAnchor: [0, -15],
  });
}

const EXPLORE_CATEGORY_LABELS: Record<ExploreMarkerCategory, string> = {
  place: 'Lugar marcado',
  viewpoint: 'Mirador',
  rest: 'Descanso',
  food: 'Comida',
  caution: 'Precaución',
};

function createExploreMarkerIcon(index: number, category: ExploreMarkerCategory): L.DivIcon {
  return L.divIcon({
    className: 'rl-explore-marker-wrapper',
    html: `<div class="rl-explore-pin ${category}">${index}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -15],
  });
}

function createExploreEndpointIcon(kind: 'start' | 'end'): L.DivIcon {
  if (kind === 'start') {
    return L.divIcon({
      className: 'rl-explore-marker-wrapper',
      html: `<div class="rl-explore-start-pin">IN</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
      popupAnchor: [0, -14],
    });
  }
  return L.divIcon({
    className: 'rl-explore-marker-wrapper',
    html: `<div class="rl-explore-end-pin"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -10],
  });
}

export const MapView: React.FC<MapViewProps> = React.memo(
  ({
    appMode,
    waypoints,
    routes,
    selectedRouteIndex,
    onSelectRoute,
    onMapClick,
    onMarkerDragEnd,
    onRemoveStop,
    onCenterChange,
    pickingWaypointLabel,
    onCancelPicking,
    focusedStep,
    onClearFocusedStep,
    fitTrigger,
    sidebarOpen,
    onLocateUser,
    onShareMyLocation,
    locating,
    userLocation,
    isOffRouteAlert = false,
    liveTrack,
    followUser,
    onUserDragMap,
    pois,
    focusedPoi,
    onClearFocusedPoi,
    showFuel,
    fuelLoading,
    onToggleFuel,
    showRestaurants,
    restaurantsLoading,
    onToggleRestaurants,
    showHotels,
    hotelsLoading,
    onToggleHotels,
    trafficLayerEnabled,
    trafficMode,
    tomtomTileUrl,
    trafficRouteSegments,
    trafficIncidents,
    focusedTrafficIncident,
    onClearFocusedTrafficIncident,
    trafficLoading,
    onToggleTrafficLayer,
    onOpenTrafficSettings,
    routeStages,
    showStagesOnMap,
    focusedStageIndex,
    stageBreakMinutes,
    onToggleFocusStage,
    onAddStageBreakStop,
    exploreTrack,
    exploreMarkers,
    exploreTapAction,
    exploreFitTrigger,
    focusedExploreMarker,
    onClearFocusedExploreMarker,
    onRemoveExploreMarker,
    onExploreMapClick,
  }) => {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<L.Map | null>(null);
    const tileLayerRef = useRef<L.TileLayer | null>(null);
    const trafficTileLayerRef = useRef<L.TileLayer | null>(null);
    const routeLayerRef = useRef<L.LayerGroup | null>(null);
    const stageBreakLayerRef = useRef<L.LayerGroup | null>(null);
    const trafficSegmentLayerRef = useRef<L.LayerGroup | null>(null);
    const trafficIncidentLayerRef = useRef<L.LayerGroup | null>(null);
    const trafficMarkersByIdRef = useRef<Map<string, L.Marker>>(new Map());
    const liveTrackPolylineRef = useRef<L.Polyline | null>(null);
    const exploreHaloPolylineRef = useRef<L.Polyline | null>(null);
    const exploreMainPolylineRef = useRef<L.Polyline | null>(null);
    const exploreEndpointLayerRef = useRef<L.LayerGroup | null>(null);
    const exploreMarkerLayerRef = useRef<L.LayerGroup | null>(null);
    const exploreMarkersByIdRef = useRef<Map<string, L.Marker>>(new Map());
    const poiLayerRef = useRef<L.LayerGroup | null>(null);
    const poiMarkersByIdRef = useRef<Map<string, L.Marker>>(new Map());
    const markerLayerRef = useRef<L.LayerGroup | null>(null);
    const focusLayerRef = useRef<L.LayerGroup | null>(null);
    const userDotRef = useRef<L.CircleMarker | null>(null);
    const userAlertRingRef = useRef<L.CircleMarker | null>(null);

    const [mapStyle, setMapStyle] = useState<MapStyleId>('osm');
    const [layerMenuOpen, setLayerMenuOpen] = useState(false);

    const appModeRef = useRef(appMode);
    appModeRef.current = appMode;
    const onMapClickRef = useRef(onMapClick);
    onMapClickRef.current = onMapClick;
    const onExploreMapClickRef = useRef(onExploreMapClick);
    onExploreMapClickRef.current = onExploreMapClick;
    const onRemoveExploreMarkerRef = useRef(onRemoveExploreMarker);
    onRemoveExploreMarkerRef.current = onRemoveExploreMarker;
    const onCenterChangeRef = useRef(onCenterChange);
    onCenterChangeRef.current = onCenterChange;
    const onMarkerDragEndRef = useRef(onMarkerDragEnd);
    onMarkerDragEndRef.current = onMarkerDragEnd;
    const onRemoveStopRef = useRef(onRemoveStop);
    onRemoveStopRef.current = onRemoveStop;
    const onSelectRouteRef = useRef(onSelectRoute);
    onSelectRouteRef.current = onSelectRoute;
    const onUserDragMapRef = useRef(onUserDragMap);
    onUserDragMapRef.current = onUserDragMap;
    const onToggleFocusStageRef = useRef(onToggleFocusStage);
    onToggleFocusStageRef.current = onToggleFocusStage;
    const onAddStageBreakStopRef = useRef(onAddStageBreakStop);
    onAddStageBreakStopRef.current = onAddStageBreakStop;

    const flyToWithSidebarOffset = useCallback(
      (lat: number, lng: number, minZoom = 15) => {
        const map = mapRef.current;
        if (!map) return;
        const targetZoom = Math.max(map.getZoom(), minZoom);
        const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT_PX;
        if (isDesktop && sidebarOpen) {
          const point = map.project([lat, lng], targetZoom);
          const offsetCenter = map.unproject(L.point(point.x - 210, point.y), targetZoom);
          map.flyTo(offsetCenter, targetZoom, { duration: 0.65 });
        } else {
          map.flyTo([lat, lng], targetZoom, { duration: 0.65 });
        }
      },
      [sidebarOpen]
    );

    // Initialize Leaflet map once
    useEffect(() => {
      if (!mapContainerRef.current || mapRef.current) return;

      const map = L.map(mapContainerRef.current, {
        center: [DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng],
        zoom: DEFAULT_MAP_ZOOM,
        zoomControl: false,
      });

      // Dedicated pane above route overlays & immune to dark-mode base tile filter
      const trafficPane = map.createPane('trafficPane');
      trafficPane.style.zIndex = '420';
      trafficPane.style.pointerEvents = 'none';

      routeLayerRef.current = L.layerGroup().addTo(map);
      trafficSegmentLayerRef.current = L.layerGroup().addTo(map);
      exploreEndpointLayerRef.current = L.layerGroup().addTo(map);
      exploreMarkerLayerRef.current = L.layerGroup().addTo(map);
      poiLayerRef.current = L.layerGroup().addTo(map);
      stageBreakLayerRef.current = L.layerGroup().addTo(map);
      trafficIncidentLayerRef.current = L.layerGroup().addTo(map);
      markerLayerRef.current = L.layerGroup().addTo(map);
      focusLayerRef.current = L.layerGroup().addTo(map);

      map.on('click', (e: L.LeafletMouseEvent) => {
        if (appModeRef.current === 'explore') {
          onExploreMapClickRef.current(e.latlng.lat, e.latlng.lng);
        } else {
          onMapClickRef.current(e.latlng.lat, e.latlng.lng);
        }
      });

      map.on('moveend', () => {
        const center = map.getCenter();
        onCenterChangeRef.current({ lat: center.lat, lng: center.lng });
      });

      map.on('dragstart', () => {
        onUserDragMapRef.current?.();
      });

      mapRef.current = map;

      return () => {
        map.remove();
        mapRef.current = null;
        tileLayerRef.current = null;
        trafficTileLayerRef.current = null;
        liveTrackPolylineRef.current = null;
        exploreHaloPolylineRef.current = null;
        exploreMainPolylineRef.current = null;
        userDotRef.current = null;
        userAlertRingRef.current = null;
      };
    }, []);

    // Single source of truth for tile layer (avoids duplicate OSM requests on mount)
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (tileLayerRef.current) {
        map.removeLayer(tileLayerRef.current);
      }

      const config = TILE_LAYERS[mapStyle];
      tileLayerRef.current = L.tileLayer(config.url, {
        attribution: config.attribution,
        maxZoom: config.maxZoom,
      }).addTo(map);
    }, [mapStyle]);

    // Recalculate map size when sidebar opens/closes
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const timer = window.setTimeout(() => {
        map.invalidateSize();
      }, 280);
      return () => window.clearTimeout(timer);
    }, [sidebarOpen]);

    // Draw route polylines (Route Mode only)
    useEffect(() => {
      const group = routeLayerRef.current;
      if (!group) return;
      group.clearLayers();

      if (appMode !== 'route' || routes.length === 0) return;

      routes.forEach((route, idx) => {
        if (idx === selectedRouteIndex) return;
        const altLine = L.polyline(route.geometry, {
          color: '#64748b',
          weight: 6,
          opacity: 0.55,
          dashArray: '8 8',
          lineCap: 'round',
          lineJoin: 'round',
        });
        altLine.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          onSelectRouteRef.current(idx);
        });
        altLine.bindTooltip(`${route.label} (clic para elegir)`, {
          sticky: true,
          direction: 'top',
        });
        altLine.addTo(group);
      });

      const activeRoute = routes[selectedRouteIndex] ?? routes[0];
      if (activeRoute) {
        const showingEstimatedTraffic =
          trafficLayerEnabled && !tomtomTileUrl && trafficRouteSegments.length > 0;
        const hasMultiStages = showStagesOnMap && routeStages.length > 1;

        L.polyline(activeRoute.geometry, {
          color: mapStyle === 'dark' ? '#0f172a' : '#ffffff',
          weight: showingEstimatedTraffic ? (hasMultiStages ? 13 : 11) : 10,
          opacity: 0.94,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        if (hasMultiStages) {
          routeStages.forEach((stage) => {
            if (stage.coordinates.length < 2) return;
            const isFocused = focusedStageIndex === stage.index;
            const hasOtherFocused =
              focusedStageIndex !== null && focusedStageIndex !== stage.index;
            const baseOpacity = trafficLayerEnabled && tomtomTileUrl ? 0.56 : 0.98;

            const stageLine = L.polyline(stage.coordinates, {
              color: stage.color,
              weight: showingEstimatedTraffic
                ? isFocused
                  ? 12
                  : 10
                : isFocused
                  ? 8
                  : 6,
              opacity: hasOtherFocused ? 0.35 : baseOpacity,
              lineCap: 'round',
              lineJoin: 'round',
            });

            stageLine.on('click', (e) => {
              L.DomEvent.stopPropagation(e);
              onToggleFocusStageRef.current(stage.index);
            });

            stageLine.bindTooltip(
              `Tramo ${stage.index + 1} · ${formatDuration(stage.durationSeconds)} · ${formatDistance(stage.distanceMeters)}`,
              { sticky: true, direction: 'top' }
            );

            stageLine.addTo(group);
          });
        } else if (!showingEstimatedTraffic) {
          L.polyline(activeRoute.geometry, {
            color: '#0d9488',
            weight: 5.5,
            opacity: trafficLayerEnabled && tomtomTileUrl ? 0.52 : 0.98,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(group);
        }
      }
    }, [
      appMode,
      routes,
      selectedRouteIndex,
      mapStyle,
      trafficLayerEnabled,
      tomtomTileUrl,
      trafficRouteSegments.length,
      showStagesOnMap,
      routeStages,
      focusedStageIndex,
    ]);

    // Draw stage break checkpoint markers between 2-3 hour stages
    useEffect(() => {
      const group = stageBreakLayerRef.current;
      if (!group) return;
      group.clearLayers();

      if (appMode !== 'route' || !showStagesOnMap || routeStages.length <= 1) return;

      routeStages.forEach((stage) => {
        if (!stage.hasSuggestedBreakAfter || !stage.suggestedBreakLocation) return;
        const { lat, lng } = stage.suggestedBreakLocation;
        const stageNum = stage.index + 1;
        const marker = L.marker([lat, lng], {
          icon: createStageBreakIcon(stageNum, stage.color),
          zIndexOffset: 280,
        });

        const placeName = stage.suggestedBreakName || `Parada sugerida ${stageNum}`;
        const placeLabel = stage.suggestedBreakLabel || placeName;
        const popupEl = document.createElement('div');
        popupEl.className = 'rl-popup';

        const roleEl = document.createElement('div');
        roleEl.className = 'rl-popup-role';
        roleEl.textContent = `Fin del Tramo ${stageNum} · ${formatDuration(stage.cumulativeDrivingSeconds)} conduciendo`;
        popupEl.appendChild(roleEl);

        const titleEl = document.createElement('div');
        titleEl.className = 'rl-popup-title';
        titleEl.textContent = placeName;
        popupEl.appendChild(titleEl);

        const hintEl = document.createElement('div');
        hintEl.className = 'rl-popup-hint';
        hintEl.textContent = `Km ${Math.round(stage.endDistanceMeters / 1000)}${
          stageBreakMinutes > 0 ? ` · Descanso sugerido: ${stageBreakMinutes} min` : ''
        }`;
        popupEl.appendChild(hintEl);

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'rl-popup-add-btn';
        addBtn.textContent = '+ Agregar como parada';
        addBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          marker.closePopup();
          onAddStageBreakStopRef.current({
            lat,
            lng,
            name: placeName,
            label: placeLabel,
            dwellMinutes: stageBreakMinutes > 0 ? stageBreakMinutes : 15,
          });
        });
        popupEl.appendChild(addBtn);

        marker.bindPopup(popupEl);
        marker.addTo(group);
      });
    }, [appMode, showStagesOnMap, routeStages, stageBreakMinutes]);

    // Fit map bounds onto focused 2-3 hour stage when clicked
    useEffect(() => {
      const map = mapRef.current;
      if (!map || focusedStageIndex === null) return;
      const stage = routeStages[focusedStageIndex];
      if (!stage || stage.coordinates.length < 2) return;

      const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT_PX;
      const paddingTopLeft: [number, number] = isDesktop && sidebarOpen ? [430, 64] : [36, 72];
      const paddingBottomRight: [number, number] = [44, 64];

      map.fitBounds(L.latLngBounds(stage.coordinates), {
        paddingTopLeft,
        paddingBottomRight,
        maxZoom: 13,
        animate: true,
      });
    }, [focusedStageIndex, routeStages, sidebarOpen]);

    // Real-time TomTom Traffic Flow tiles overlay (green / yellow / red on all roads)
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (trafficTileLayerRef.current) {
        map.removeLayer(trafficTileLayerRef.current);
        trafficTileLayerRef.current = null;
      }

      if (trafficLayerEnabled && tomtomTileUrl) {
        trafficTileLayerRef.current = L.tileLayer(tomtomTileUrl, {
          pane: 'trafficPane',
          maxZoom: 20,
          opacity: 0.92,
          attribution: 'Tráfico en vivo &copy; TomTom',
        }).addTo(map);
      }
    }, [trafficLayerEnabled, tomtomTileUrl]);

    // Free-mode visual green / yellow / red route condition segments
    useEffect(() => {
      const group = trafficSegmentLayerRef.current;
      if (!group) return;
      group.clearLayers();

      if (appMode !== 'route' || !trafficLayerEnabled || tomtomTileUrl || trafficRouteSegments.length === 0) return;

      const showingStages = showStagesOnMap && routeStages.length > 1;
      trafficRouteSegments.forEach((seg) => {
        if (seg.coordinates.length < 2) return;
        const line = L.polyline(seg.coordinates, {
          color: TRAFFIC_SEVERITY_COLORS[seg.severity],
          weight: showingStages ? 4.2 : 6.5,
          opacity: 0.94,
          lineCap: 'round',
          lineJoin: 'round',
        });
        line.bindTooltip(seg.reason, { sticky: true, direction: 'top' });
        line.addTo(group);
      });
    }, [appMode, trafficLayerEnabled, tomtomTileUrl, trafficRouteSegments, showStagesOnMap, routeStages.length]);

    // Traffic & road-weather incident markers
    useEffect(() => {
      const group = trafficIncidentLayerRef.current;
      if (!group) return;
      group.clearLayers();
      trafficMarkersByIdRef.current.clear();

      if (appMode !== 'route' || !trafficLayerEnabled || trafficIncidents.length === 0) return;

      trafficIncidents.forEach((inc) => {
        const marker = L.marker([inc.lat, inc.lng], {
          icon: createTrafficIncidentIcon(inc),
          zIndexOffset: inc.severity === 'heavy' ? 420 : 320,
        });

        const roleLabel =
          inc.source === 'weather'
            ? 'Clima en vía'
            : inc.severity === 'heavy'
              ? 'Alerta de tráfico'
              : 'Tránsito moderado';

        const delayNote =
          inc.delaySeconds >= 60 ? ` · Demora est. +${formatDuration(inc.delaySeconds)}` : '';

        marker.bindPopup(
          `<div class="rl-popup">
            <div class="rl-popup-role">${escapeHtml(roleLabel)}${escapeHtml(delayNote)}</div>
            <div class="rl-popup-title">${escapeHtml(inc.title)}</div>
            <div class="rl-popup-hint">${escapeHtml(inc.roadName)} · ${escapeHtml(inc.description)}</div>
          </div>`
        );

        marker.on('popupclose', () => {
          onClearFocusedTrafficIncident();
        });

        marker.addTo(group);
        trafficMarkersByIdRef.current.set(inc.id, marker);
      });
    }, [appMode, trafficLayerEnabled, trafficIncidents, onClearFocusedTrafficIncident]);

    // Fly to focused traffic/weather incident
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !focusedTrafficIncident || appMode !== 'route') return;

      flyToWithSidebarOffset(focusedTrafficIncident.lat, focusedTrafficIncident.lng, 14);

      const existing = trafficMarkersByIdRef.current.get(focusedTrafficIncident.id);
      if (existing) {
        existing.openPopup();
      } else {
        L.popup()
          .setLatLng([focusedTrafficIncident.lat, focusedTrafficIncident.lng])
          .setContent(
            `<div class="rl-popup">
              <div class="rl-popup-role">${
                focusedTrafficIncident.source === 'weather' ? 'Clima en vía' : 'Incidente vial'
              }</div>
              <div class="rl-popup-title">${escapeHtml(focusedTrafficIncident.title)}</div>
              <div class="rl-popup-hint">${escapeHtml(focusedTrafficIncident.description)}</div>
            </div>`
          )
          .openOn(map);
      }
    }, [appMode, focusedTrafficIncident, flyToWithSidebarOffset]);

    // Draw draggable waypoint markers (Route Mode only)
    useEffect(() => {
      const group = markerLayerRef.current;
      if (!group) return;
      group.clearLayers();

      if (appMode !== 'route') return;

      waypoints.forEach((w, idx) => {
        if (w.lat === null || w.lng === null) return;

        const isOrigin = idx === 0;
        const isDestination = idx === waypoints.length - 1;
        const role = isOrigin ? 'origin' : isDestination ? 'destination' : 'stop';
        const badge = isOrigin ? 'A' : isDestination ? 'B' : String(idx);

        const marker = L.marker([w.lat, w.lng], {
          icon: createWaypointIcon(role, badge),
          draggable: true,
        });

        const roleTitle = isOrigin
          ? 'Origen'
          : isDestination
            ? 'Destino'
            : w.dwellMinutes > 0
              ? `Parada ${idx} · ${formatDuration(w.dwellMinutes * 60)}`
              : `Parada ${idx}`;

        const popupEl = document.createElement('div');
        popupEl.className = 'rl-popup';

        const roleEl = document.createElement('div');
        roleEl.className = 'rl-popup-role';
        roleEl.textContent = roleTitle;
        popupEl.appendChild(roleEl);

        const titleEl = document.createElement('div');
        titleEl.className = 'rl-popup-title';
        titleEl.textContent = w.shortName || w.label;
        popupEl.appendChild(titleEl);

        const hintEl = document.createElement('div');
        hintEl.className = 'rl-popup-hint';
        hintEl.textContent = 'Arrastra el marcador para ajustar el punto';
        popupEl.appendChild(hintEl);

        if (role === 'stop' && onRemoveStopRef.current) {
          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.className = 'rl-popup-remove-btn';
          removeBtn.textContent = 'Quitar parada';
          removeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            marker.closePopup();
            onRemoveStopRef.current?.(w.id);
          });
          popupEl.appendChild(removeBtn);
        }

        marker.bindPopup(popupEl);

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onMarkerDragEndRef.current(w.id, pos.lat, pos.lng);
        });

        marker.addTo(group);
      });
    }, [appMode, waypoints]);

    const fitMapToCurrentRoute = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT_PX;
      const paddingTopLeft: [number, number] = isDesktop && sidebarOpen ? [430, 56] : [36, 64];
      const paddingBottomRight: [number, number] = [44, 56];

      if (appMode === 'explore') {
        const explorePoints: [number, number][] = [
          ...exploreTrack,
          ...exploreMarkers.map((m) => [m.lat, m.lng] as [number, number]),
        ];
        if (explorePoints.length === 1) {
          map.flyTo(explorePoints[0], 15, { duration: 0.7 });
        } else if (explorePoints.length > 1) {
          map.fitBounds(L.latLngBounds(explorePoints), {
            paddingTopLeft,
            paddingBottomRight,
            maxZoom: 16,
            animate: true,
          });
        }
        return;
      }

      const activeRoute = routes[selectedRouteIndex] ?? routes[0];
      if (activeRoute && activeRoute.geometry.length > 1) {
        const bounds = L.latLngBounds(activeRoute.geometry);
        map.fitBounds(bounds, {
          paddingTopLeft,
          paddingBottomRight,
          maxZoom: 15,
          animate: true,
        });
        return;
      }

      const validPoints = waypoints
        .filter((w) => w.lat !== null && w.lng !== null)
        .map((w) => [w.lat!, w.lng!] as [number, number]);

      if (validPoints.length === 1) {
        map.flyTo(validPoints[0], 13, { duration: 0.7 });
      } else if (validPoints.length > 1) {
        map.fitBounds(L.latLngBounds(validPoints), {
          paddingTopLeft,
          paddingBottomRight,
          maxZoom: 14,
          animate: true,
        });
      }
    }, [appMode, exploreMarkers, exploreTrack, routes, selectedRouteIndex, sidebarOpen, waypoints]);

    const fitMapRef = useRef(fitMapToCurrentRoute);
    fitMapRef.current = fitMapToCurrentRoute;

    useEffect(() => {
      if (fitTrigger === 0 || appMode !== 'route') return;
      fitMapRef.current();
    }, [fitTrigger, appMode]);

    useEffect(() => {
      if (exploreFitTrigger === 0 || appMode !== 'explore') return;
      fitMapRef.current();
    }, [exploreFitTrigger, appMode]);

    // Highlight focused turn-by-turn step (Route Mode only)
    useEffect(() => {
      const group = focusLayerRef.current;
      const map = mapRef.current;
      if (!group || !map) return;
      group.clearLayers();

      if (appMode !== 'route' || !focusedStep) return;

      const { lat, lng } = focusedStep.location;
      const marker = L.marker([lat, lng], {
        icon: L.divIcon({
          className: 'rl-step-pulse-wrapper',
          html: `<div class="rl-step-pulse"></div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        }),
      }).addTo(group);

      marker
        .bindPopup(
          `<div class="rl-popup">
            <div class="rl-popup-role">Indicación</div>
            <div class="rl-popup-title">${escapeHtml(focusedStep.instruction)}</div>
          </div>`
        )
        .openPopup();

      marker.on('popupclose', () => {
        onClearFocusedStep();
      });

      flyToWithSidebarOffset(lat, lng, 15);
    }, [appMode, focusedStep, onClearFocusedStep, flyToWithSidebarOffset]);

    // Draw live driven breadcrumb trail (in-place update avoids SVG churn)
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (appMode !== 'route' || liveTrack.length < 2) {
        if (liveTrackPolylineRef.current) {
          liveTrackPolylineRef.current.remove();
          liveTrackPolylineRef.current = null;
        }
        return;
      }

      if (!liveTrackPolylineRef.current) {
        liveTrackPolylineRef.current = L.polyline(liveTrack, {
          color: '#2563eb',
          weight: 5,
          opacity: 0.9,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(map);
      } else {
        liveTrackPolylineRef.current.setLatLngs(liveTrack);
      }
    }, [appMode, liveTrack]);

    // Draw Exploration Mode path polyline + start/end pins (in-place polyline update)
    useEffect(() => {
      const map = mapRef.current;
      const endpointGroup = exploreEndpointLayerRef.current;
      if (!map || !endpointGroup) return;

      endpointGroup.clearLayers();

      if (appMode !== 'explore' || exploreTrack.length === 0) {
        if (exploreHaloPolylineRef.current) {
          exploreHaloPolylineRef.current.remove();
          exploreHaloPolylineRef.current = null;
        }
        if (exploreMainPolylineRef.current) {
          exploreMainPolylineRef.current.remove();
          exploreMainPolylineRef.current = null;
        }
        return;
      }

      if (exploreTrack.length >= 2) {
        const haloColor = mapStyle === 'dark' ? '#0f172a' : '#ffffff';
        if (!exploreHaloPolylineRef.current) {
          exploreHaloPolylineRef.current = L.polyline(exploreTrack, {
            color: haloColor,
            weight: 10,
            opacity: 0.92,
            lineCap: 'round',
            lineJoin: 'round',
            interactive: false,
          }).addTo(map);
        } else {
          exploreHaloPolylineRef.current.setStyle({ color: haloColor });
          exploreHaloPolylineRef.current.setLatLngs(exploreTrack);
        }

        if (!exploreMainPolylineRef.current) {
          exploreMainPolylineRef.current = L.polyline(exploreTrack, {
            color: '#d97706',
            weight: 5.5,
            opacity: 0.96,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(map);
        } else {
          exploreMainPolylineRef.current.setLatLngs(exploreTrack);
        }
      } else {
        if (exploreHaloPolylineRef.current) {
          exploreHaloPolylineRef.current.remove();
          exploreHaloPolylineRef.current = null;
        }
        if (exploreMainPolylineRef.current) {
          exploreMainPolylineRef.current.remove();
          exploreMainPolylineRef.current = null;
        }
      }

      const startPoint = exploreTrack[0];
      L.marker(startPoint, {
        icon: createExploreEndpointIcon('start'),
        zIndexOffset: 240,
      })
        .bindTooltip('Inicio de exploración')
        .addTo(endpointGroup);

      if (exploreTrack.length > 1) {
        const endPoint = exploreTrack[exploreTrack.length - 1];
        L.marker(endPoint, {
          icon: createExploreEndpointIcon('end'),
          zIndexOffset: 260,
        })
          .bindTooltip('Último punto marcado')
          .addTo(endpointGroup);
      }
    }, [appMode, exploreTrack, mapStyle]);

    // Draw Exploration Mode checkpoint markers
    useEffect(() => {
      const group = exploreMarkerLayerRef.current;
      if (!group) return;
      group.clearLayers();
      exploreMarkersByIdRef.current.clear();

      if (appMode !== 'explore' || exploreMarkers.length === 0) return;

      exploreMarkers.forEach((item, idx) => {
        const marker = L.marker([item.lat, item.lng], {
          icon: createExploreMarkerIcon(idx + 1, item.category),
          zIndexOffset: 340,
        });

        const popupEl = document.createElement('div');
        popupEl.className = 'rl-popup';

        const roleEl = document.createElement('div');
        roleEl.className = 'rl-popup-role';
        roleEl.textContent = `${EXPLORE_CATEGORY_LABELS[item.category]} · #${idx + 1}`;
        popupEl.appendChild(roleEl);

        const titleEl = document.createElement('div');
        titleEl.className = 'rl-popup-title';
        titleEl.textContent = item.name;
        popupEl.appendChild(titleEl);

        const timeLabel = new Date(item.createdAt).toLocaleTimeString('es-CO', {
          hour: '2-digit',
          minute: '2-digit',
        });
        const distLabel =
          item.distanceFromStartMeters > 0
            ? ` · ${formatDistance(item.distanceFromStartMeters)} desde inicio`
            : '';
        const hintEl = document.createElement('div');
        hintEl.className = 'rl-popup-hint';
        hintEl.textContent = item.note
          ? `${item.note} (${timeLabel}${distLabel})`
          : `Marcado a las ${timeLabel}${distLabel}`;
        popupEl.appendChild(hintEl);

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'rl-popup-remove-btn';
        removeBtn.textContent = 'Eliminar hito';
        removeBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          marker.closePopup();
          onRemoveExploreMarkerRef.current(item.id);
        });
        popupEl.appendChild(removeBtn);

        marker.bindPopup(popupEl);
        marker.on('popupclose', () => {
          onClearFocusedExploreMarker();
        });

        marker.addTo(group);
        exploreMarkersByIdRef.current.set(item.id, marker);
      });
    }, [appMode, exploreMarkers, onClearFocusedExploreMarker]);

    // Fly to focused exploration marker
    useEffect(() => {
      if (appMode !== 'explore' || !focusedExploreMarker) return;
      flyToWithSidebarOffset(focusedExploreMarker.lat, focusedExploreMarker.lng, 15);
      const existing = exploreMarkersByIdRef.current.get(focusedExploreMarker.id);
      if (existing) {
        existing.openPopup();
      }
    }, [appMode, focusedExploreMarker, flyToWithSidebarOffset]);

    // Draw POI markers (Route Mode only)
    useEffect(() => {
      const group = poiLayerRef.current;
      if (!group) return;
      group.clearLayers();
      poiMarkersByIdRef.current.clear();

      if (appMode !== 'route') return;

      pois.forEach((poi) => {
        const marker = L.marker([poi.lat, poi.lng], {
          icon: createPoiIcon(poi.category),
          zIndexOffset: poi.category === 'parking' ? 350 : 200,
        });

        const roleLabel =
          poi.category === 'parking'
            ? 'Parqueadero más cercano'
            : poi.category === 'fuel'
              ? 'Estación de servicio'
              : poi.category === 'hotel'
                ? 'Hotel en ruta'
                : 'Restaurante en ruta';

        const detailLine =
          poi.category === 'parking'
            ? `A ${formatDistance(poi.distanceMeters)} del destino · ${poi.subtitle}`
            : `${poi.routeKm !== undefined ? `Km ${poi.routeKm} · ` : ''}${poi.subtitle}`;

        marker.bindPopup(
          `<div class="rl-popup">
            <div class="rl-popup-role">${escapeHtml(roleLabel)}</div>
            <div class="rl-popup-title">${escapeHtml(poi.name)}</div>
            <div class="rl-popup-hint">${escapeHtml(detailLine)}</div>
          </div>`
        );

        marker.on('popupclose', () => {
          onClearFocusedPoi();
        });

        marker.addTo(group);
        poiMarkersByIdRef.current.set(poi.id, marker);
      });
    }, [appMode, pois, onClearFocusedPoi]);

    // Fly to focused POI and open its popup
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !focusedPoi || appMode !== 'route') return;

      flyToWithSidebarOffset(focusedPoi.lat, focusedPoi.lng, 15);

      const existingMarker = poiMarkersByIdRef.current.get(focusedPoi.id);
      if (existingMarker) {
        existingMarker.openPopup();
      } else {
        // Fallback popup when focusing an alternative parking lot not currently pinned
        L.popup()
          .setLatLng([focusedPoi.lat, focusedPoi.lng])
          .setContent(
            `<div class="rl-popup">
              <div class="rl-popup-role">Parqueadero cercano</div>
              <div class="rl-popup-title">${escapeHtml(focusedPoi.name)}</div>
              <div class="rl-popup-hint">A ${escapeHtml(formatDistance(focusedPoi.distanceMeters))} del destino · ${escapeHtml(focusedPoi.subtitle)}</div>
            </div>`
          )
          .openOn(map);
      }
    }, [appMode, focusedPoi, flyToWithSidebarOffset]);

    // Show user GPS dot & optionally follow live position (reuses CircleMarker instances in-place)
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (!userLocation) {
        if (userAlertRingRef.current) {
          userAlertRingRef.current.remove();
          userAlertRingRef.current = null;
        }
        if (userDotRef.current) {
          userDotRef.current.remove();
          userDotRef.current = null;
        }
        return;
      }

      const latlng: [number, number] = [userLocation.lat, userLocation.lng];
      const showAlert = appMode === 'route' && isOffRouteAlert;

      if (showAlert) {
        if (!userAlertRingRef.current) {
          userAlertRingRef.current = L.circleMarker(latlng, {
            radius: 17,
            color: '#dc2626',
            weight: 2,
            fillColor: '#ef4444',
            fillOpacity: 0.22,
            interactive: false,
          }).addTo(map);
        } else {
          userAlertRingRef.current.setLatLng(latlng);
        }
      } else if (userAlertRingRef.current) {
        userAlertRingRef.current.remove();
        userAlertRingRef.current = null;
      }

      const dotFill = showAlert ? '#dc2626' : appMode === 'explore' ? '#d97706' : '#2563eb';
      const tooltipText = showAlert ? '¡Fuera de rumbo!' : 'Tu ubicación actual';

      if (!userDotRef.current) {
        userDotRef.current = L.circleMarker(latlng, {
          radius: 9,
          color: '#ffffff',
          weight: 3,
          fillColor: dotFill,
          fillOpacity: 1,
        })
          .bindTooltip(tooltipText)
          .addTo(map);
      } else {
        userDotRef.current.setLatLng(latlng);
        userDotRef.current.setStyle({ fillColor: dotFill });
        userDotRef.current.setTooltipContent(tooltipText);
      }

      if (followUser) {
        const targetZoom = Math.max(map.getZoom(), 15);
        map.panTo(latlng, { animate: true, duration: 0.5 });
        if (map.getZoom() < 14) {
          map.setZoom(targetZoom, { animate: true });
        }
      }
    }, [appMode, userLocation, followUser, isOffRouteAlert]);

    const validWaypointsCount = useMemo(
      () => waypoints.filter((w) => w.lat !== null && w.lng !== null).length,
      [waypoints]
    );

    const hasExploreContent = exploreTrack.length > 0 || exploreMarkers.length > 0;
    const isCrosshairActive =
      (appMode === 'route' && Boolean(pickingWaypointLabel)) ||
      (appMode === 'explore' && exploreTapAction !== 'off');

    return (
      <div
        className={`map-shell ${isCrosshairActive ? 'is-picking' : ''} ${
          TILE_LAYERS[mapStyle].darkFilter ? 'map-dark-tiles' : ''
        } ${sidebarOpen ? 'has-sidebar' : ''}`}
      >
        <div ref={mapContainerRef} className="leaflet-host" />

        {appMode === 'route' && pickingWaypointLabel && (
          <div className="map-picking-banner">
            <MousePointerClick size={16} />
            <span>
              Haz clic en el mapa para ubicar <strong>{pickingWaypointLabel}</strong>
            </span>
            <button
              type="button"
              className="map-banner-close"
              onClick={onCancelPicking}
              aria-label="Cancelar selección en el mapa"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {appMode === 'explore' && exploreTapAction !== 'off' && (
          <div className="map-picking-banner map-explore-banner">
            {exploreTapAction === 'path' ? <Footprints size={15} /> : <MapPin size={15} />}
            <span>
              {exploreTapAction === 'path' ? (
                <>
                  Modo exploración: toca el mapa para <strong>marcar tu camino</strong>
                </>
              ) : (
                <>
                  Modo exploración: toca el mapa para <strong>guardar un hito</strong>
                </>
              )}
            </span>
          </div>
        )}

        {appMode === 'route' && !pickingWaypointLabel && validWaypointsCount === 0 && (
          <div className="map-hint-pill">
            <MousePointerClick size={14} />
            <span>
              Consejo: también puedes hacer clic directo en el mapa para marcar origen y destino
            </span>
          </div>
        )}

        <div className="map-controls">
          <div className="map-layer-anchor">
            <button
              type="button"
              className={`map-ctrl-btn ${layerMenuOpen ? 'active' : ''}`}
              onClick={() => setLayerMenuOpen((prev) => !prev)}
              title="Cambiar estilo de mapa"
              aria-label="Cambiar estilo de mapa"
              aria-expanded={layerMenuOpen}
            >
              <Layers size={18} />
            </button>

            {layerMenuOpen && (
              <div className="map-layer-popover" role="menu">
                {TILE_LAYER_IDS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={mapStyle === id}
                    className={`map-layer-option ${mapStyle === id ? 'selected' : ''}`}
                    onClick={() => {
                      setMapStyle(id);
                      setLayerMenuOpen(false);
                    }}
                  >
                    <span className={`layer-dot layer-dot-${id}`} />
                    {TILE_LAYERS[id].name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="map-ctrl-btn"
            onClick={() => mapRef.current?.zoomIn()}
            title="Acercar"
            aria-label="Acercar"
          >
            <Plus size={18} />
          </button>

          <button
            type="button"
            className="map-ctrl-btn"
            onClick={() => mapRef.current?.zoomOut()}
            title="Alejar"
            aria-label="Alejar"
          >
            <Minus size={18} />
          </button>

          <button
            type="button"
            className={`map-ctrl-btn ${locating ? 'spinning' : ''}`}
            onClick={onLocateUser}
            title="Usar mi ubicación GPS"
            aria-label="Usar mi ubicación GPS"
          >
            <Crosshair size={18} />
          </button>

          {appMode === 'route' && (
            <button
              type="button"
              className="map-ctrl-btn"
              onClick={onShareMyLocation}
              title="Compartir mi ubicación como destino"
              aria-label="Compartir mi ubicación como destino"
            >
              <Share2 size={17} />
            </button>
          )}

          <button
            type="button"
            className={`map-ctrl-btn traffic-toggle ${trafficLayerEnabled ? 'active' : ''} ${
              trafficMode === 'tomtom' && trafficLayerEnabled ? 'live' : ''
            } ${trafficLoading ? 'spinning' : ''}`}
            onClick={onToggleTrafficLayer}
            title={
              trafficLayerEnabled
                ? 'Ocultar capa visual de tránsito'
                : 'Mostrar capa visual de tránsito (verde/amarillo/rojo)'
            }
            aria-label="Alternar capa de tránsito en el mapa"
            aria-pressed={trafficLayerEnabled}
          >
            <TrafficCone size={18} />
          </button>

          {(appMode === 'route' ? validWaypointsCount > 0 : hasExploreContent) && (
            <button
              type="button"
              className="map-ctrl-btn"
              onClick={fitMapToCurrentRoute}
              title={appMode === 'explore' ? 'Ver todo el camino marcado' : 'Ver toda la ruta'}
              aria-label={appMode === 'explore' ? 'Ver todo el camino marcado' : 'Ver toda la ruta'}
            >
              <Maximize2 size={17} />
            </button>
          )}

          {appMode === 'route' && routes.length > 0 && (
            <>
              <button
                type="button"
                className={`map-ctrl-btn poi-fuel ${showFuel ? 'active' : ''} ${
                  fuelLoading ? 'spinning' : ''
                }`}
                onClick={onToggleFuel}
                title="Buscar estaciones de servicio en ruta"
                aria-label="Buscar estaciones de servicio en ruta"
                aria-pressed={showFuel}
              >
                <Fuel size={17} />
              </button>

              <button
                type="button"
                className={`map-ctrl-btn poi-restaurant ${showRestaurants ? 'active' : ''} ${
                  restaurantsLoading ? 'spinning' : ''
                }`}
                onClick={onToggleRestaurants}
                title="Buscar restaurantes en ruta"
                aria-label="Buscar restaurantes en ruta"
                aria-pressed={showRestaurants}
              >
                <Utensils size={17} />
              </button>

              <button
                type="button"
                className={`map-ctrl-btn poi-hotel ${showHotels ? 'active' : ''} ${
                  hotelsLoading ? 'spinning' : ''
                }`}
                onClick={onToggleHotels}
                title="Buscar hoteles en ruta"
                aria-label="Buscar hoteles en ruta"
                aria-pressed={showHotels}
              >
                <BedDouble size={17} />
              </button>
            </>
          )}
        </div>

        {trafficLayerEnabled && (
          <div className="map-traffic-legend" role="region" aria-label="Leyenda de tráfico">
            <div className="traffic-legend-mode">
              <span className={`traffic-live-dot ${trafficMode === 'tomtom' ? 'live' : 'free'}`} />
              <span>{trafficMode === 'tomtom' ? 'Tráfico en vivo · TomTom' : 'Estado de vía · Gratis'}</span>
            </div>
            <div className="traffic-legend-scale">
              <span className="legend-item">
                <i className="swatch fluid" /> Fluido
              </span>
              <span className="legend-item">
                <i className="swatch moderate" /> Moderado
              </span>
              <span className="legend-item">
                <i className="swatch heavy" /> Lento / Alerta
              </span>
            </div>
            {trafficMode === 'free' && (
              <button
                type="button"
                className="traffic-legend-upgrade"
                onClick={onOpenTrafficSettings}
                title="Conectar clave gratuita de TomTom para tráfico en vivo en todas las calles"
              >
                <KeyRound size={12} />
                <span>Activar en vivo</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);

MapView.displayName = 'MapView';
