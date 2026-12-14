import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  Layers,
  Maximize2,
  Minus,
  MousePointerClick,
  Plus,
  X,
} from 'lucide-react';
import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_ZOOM,
  DESKTOP_BREAKPOINT_PX,
  TILE_LAYERS,
} from '../config/constants';
import { LatLng, MapStyleId, RouteOption, RouteStep, Waypoint } from '../types';

interface MapViewProps {
  waypoints: Waypoint[];
  routes: RouteOption[];
  selectedRouteIndex: number;
  onSelectRoute: (index: number) => void;
  onMapClick: (lat: number, lng: number) => void;
  onMarkerDragEnd: (waypointId: string, lat: number, lng: number) => void;
  onCenterChange: (center: LatLng) => void;
  pickingWaypointLabel: string | null;
  onCancelPicking: () => void;
  focusedStep: RouteStep | null;
  onClearFocusedStep: () => void;
  fitTrigger: number;
  sidebarOpen: boolean;
  onLocateUser: () => void;
  locating: boolean;
  userLocation: LatLng | null;
  liveTrack: [number, number][];
  followUser: boolean;
  onUserDragMap?: () => void;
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

export const MapView: React.FC<MapViewProps> = React.memo(
  ({
    waypoints,
    routes,
    selectedRouteIndex,
    onSelectRoute,
    onMapClick,
    onMarkerDragEnd,
    onCenterChange,
    pickingWaypointLabel,
    onCancelPicking,
    focusedStep,
    onClearFocusedStep,
    fitTrigger,
    sidebarOpen,
    onLocateUser,
    locating,
    userLocation,
    liveTrack,
    followUser,
    onUserDragMap,
  }) => {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<L.Map | null>(null);
    const tileLayerRef = useRef<L.TileLayer | null>(null);
    const routeLayerRef = useRef<L.LayerGroup | null>(null);
    const liveTrackLayerRef = useRef<L.LayerGroup | null>(null);
    const markerLayerRef = useRef<L.LayerGroup | null>(null);
    const focusLayerRef = useRef<L.LayerGroup | null>(null);
    const userLayerRef = useRef<L.LayerGroup | null>(null);

    const [mapStyle, setMapStyle] = useState<MapStyleId>('osm');
    const [layerMenuOpen, setLayerMenuOpen] = useState(false);

    const onMapClickRef = useRef(onMapClick);
    onMapClickRef.current = onMapClick;
    const onCenterChangeRef = useRef(onCenterChange);
    onCenterChangeRef.current = onCenterChange;
    const onMarkerDragEndRef = useRef(onMarkerDragEnd);
    onMarkerDragEndRef.current = onMarkerDragEnd;
    const onSelectRouteRef = useRef(onSelectRoute);
    onSelectRouteRef.current = onSelectRoute;
    const onUserDragMapRef = useRef(onUserDragMap);
    onUserDragMapRef.current = onUserDragMap;

    // Initialize Leaflet map once
    useEffect(() => {
      if (!mapContainerRef.current || mapRef.current) return;

      const map = L.map(mapContainerRef.current, {
        center: [DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng],
        zoom: DEFAULT_MAP_ZOOM,
        zoomControl: false,
      });

      routeLayerRef.current = L.layerGroup().addTo(map);
      liveTrackLayerRef.current = L.layerGroup().addTo(map);
      markerLayerRef.current = L.layerGroup().addTo(map);
      focusLayerRef.current = L.layerGroup().addTo(map);
      userLayerRef.current = L.layerGroup().addTo(map);

      map.on('click', (e: L.LeafletMouseEvent) => {
        onMapClickRef.current(e.latlng.lat, e.latlng.lng);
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

    // Draw route polylines
    useEffect(() => {
      const group = routeLayerRef.current;
      if (!group) return;
      group.clearLayers();

      if (routes.length === 0) return;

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
        L.polyline(activeRoute.geometry, {
          color: mapStyle === 'dark' ? '#0f172a' : '#ffffff',
          weight: 10,
          opacity: 0.9,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);

        L.polyline(activeRoute.geometry, {
          color: '#0d9488',
          weight: 5.5,
          opacity: 0.98,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(group);
      }
    }, [routes, selectedRouteIndex, mapStyle]);

    // Draw draggable waypoint markers
    useEffect(() => {
      const group = markerLayerRef.current;
      if (!group) return;
      group.clearLayers();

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
            : `Parada ${idx}`;

        marker.bindPopup(
          `<div class="rl-popup">
            <div class="rl-popup-role">${escapeHtml(roleTitle)}</div>
            <div class="rl-popup-title">${escapeHtml(w.shortName || w.label)}</div>
            <div class="rl-popup-hint">Arrastra el marcador para ajustar el punto</div>
          </div>`
        );

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          onMarkerDragEndRef.current(w.id, pos.lat, pos.lng);
        });

        marker.addTo(group);
      });
    }, [waypoints]);

    const fitMapToCurrentRoute = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;

      const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT_PX;
      const paddingTopLeft: [number, number] = isDesktop && sidebarOpen ? [430, 56] : [36, 64];
      const paddingBottomRight: [number, number] = [44, 56];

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
    }, [routes, selectedRouteIndex, sidebarOpen, waypoints]);

    const fitMapRef = useRef(fitMapToCurrentRoute);
    fitMapRef.current = fitMapToCurrentRoute;

    useEffect(() => {
      if (fitTrigger === 0) return;
      fitMapRef.current();
    }, [fitTrigger]);

    // Highlight focused turn-by-turn step
    useEffect(() => {
      const group = focusLayerRef.current;
      const map = mapRef.current;
      if (!group || !map) return;
      group.clearLayers();

      if (!focusedStep) return;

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

      const targetZoom = Math.max(map.getZoom(), 15);
      const isDesktop = window.innerWidth >= DESKTOP_BREAKPOINT_PX;
      if (isDesktop && sidebarOpen) {
        const point = map.project([lat, lng], targetZoom);
        const offsetCenter = map.unproject(L.point(point.x - 210, point.y), targetZoom);
        map.flyTo(offsetCenter, targetZoom, { duration: 0.65 });
      } else {
        map.flyTo([lat, lng], targetZoom, { duration: 0.65 });
      }
    }, [focusedStep, onClearFocusedStep, sidebarOpen]);

    // Draw live driven breadcrumb trail
    useEffect(() => {
      const group = liveTrackLayerRef.current;
      if (!group) return;
      group.clearLayers();

      if (liveTrack.length < 2) return;

      L.polyline(liveTrack, {
        color: '#2563eb',
        weight: 5,
        opacity: 0.9,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);
    }, [liveTrack]);

    // Show user GPS dot & optionally follow live position
    useEffect(() => {
      const group = userLayerRef.current;
      const map = mapRef.current;
      if (!group || !map) return;
      group.clearLayers();

      if (!userLocation) return;

      L.circleMarker([userLocation.lat, userLocation.lng], {
        radius: 9,
        color: '#ffffff',
        weight: 3,
        fillColor: '#2563eb',
        fillOpacity: 1,
      })
        .bindTooltip('Tu ubicación actual')
        .addTo(group);

      if (followUser) {
        const targetZoom = Math.max(map.getZoom(), 15);
        map.panTo([userLocation.lat, userLocation.lng], { animate: true, duration: 0.5 });
        if (map.getZoom() < 14) {
          map.setZoom(targetZoom, { animate: true });
        }
      }
    }, [userLocation, followUser]);

    const validWaypointsCount = useMemo(
      () => waypoints.filter((w) => w.lat !== null && w.lng !== null).length,
      [waypoints]
    );

    return (
      <div
        className={`map-shell ${pickingWaypointLabel ? 'is-picking' : ''} ${
          TILE_LAYERS[mapStyle].darkFilter ? 'map-dark-tiles' : ''
        } ${sidebarOpen ? 'has-sidebar' : ''}`}
      >
        <div ref={mapContainerRef} className="leaflet-host" />

        {pickingWaypointLabel && (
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

        {!pickingWaypointLabel && validWaypointsCount === 0 && (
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

          {validWaypointsCount > 0 && (
            <button
              type="button"
              className="map-ctrl-btn"
              onClick={fitMapToCurrentRoute}
              title="Ver toda la ruta"
              aria-label="Ver toda la ruta"
            >
              <Maximize2 size={17} />
            </button>
          )}
        </div>
      </div>
    );
  }
);

MapView.displayName = 'MapView';
