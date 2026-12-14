import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createEmptyWaypoint,
  createExampleTripWaypoints,
  REQUEST_TIMEOUTS,
} from '../config/constants';
import { reverseGeocode } from '../services/geocoding';
import { calculateRoute, optimizeIntermediateWaypoints } from '../services/routing';
import {
  LatLng,
  PoiPlace,
  RouteOption,
  RouteStep,
  SavedTrip,
  SearchResult,
  SharedDestination,
  Waypoint,
} from '../types';
import {
  decodeDestinationFromUrl,
  decodeWaypointsFromUrl,
  encodeWaypointsToUrl,
} from '../utils/export';
import { createId, getCurrentTimeInput } from '../utils/format';
import {
  loadDraftWaypoints,
  loadSavedTrips,
  saveDraftWaypoints,
  saveTrips,
} from '../utils/storage';

function isCoordinateLike(text: string): boolean {
  return /^-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+$/.test(text.trim());
}

function buildDestinationWaypoint(dest: SharedDestination, existingId?: string): Waypoint {
  const shortName = dest.senderName
    ? `Ubicación de ${dest.senderName}`
    : dest.name;
  const label =
    dest.senderName && dest.name && dest.name !== shortName
      ? `${dest.senderName} · ${dest.name}`
      : dest.name || shortName;

  return {
    id: existingId ?? createId('wp'),
    shortName,
    label,
    lat: dest.lat,
    lng: dest.lng,
    dwellMinutes: 0,
  };
}

export function useTripPlanner(showToast: (message: string) => void) {
  const initialUrlState = useMemo(() => {
    const fromRoute = decodeWaypointsFromUrl();
    if (fromRoute) {
      return { waypoints: fromRoute, sharedDest: null as SharedDestination | null };
    }
    const fromSharedDest = decodeDestinationFromUrl();
    if (fromSharedDest) {
      return {
        waypoints: [createEmptyWaypoint(), buildDestinationWaypoint(fromSharedDest)],
        sharedDest: fromSharedDest,
      };
    }
    const fromDraft = loadDraftWaypoints();
    if (fromDraft) {
      return { waypoints: fromDraft, sharedDest: null as SharedDestination | null };
    }
    return {
      waypoints: [createEmptyWaypoint(), createEmptyWaypoint()],
      sharedDest: null as SharedDestination | null,
    };
  }, []);

  const [waypoints, setWaypoints] = useState<Waypoint[]>(initialUrlState.waypoints);
  const [incomingSharedDestination, setIncomingSharedDestination] =
    useState<SharedDestination | null>(initialUrlState.sharedDest);

  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [routingLoading, setRoutingLoading] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [departureTime, setDepartureTime] = useState<string>(() => getCurrentTimeInput());
  const [pickingWaypointId, setPickingWaypointId] = useState<string | null>(null);
  const [focusedStep, setFocusedStep] = useState<RouteStep | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);

  const [savedTrips, setSavedTrips] = useState<SavedTrip[]>(() => loadSavedTrips());

  // Ref keeps latest waypoints accessible in stable callbacks without recreating them
  const waypointsRef = useRef(waypoints);
  waypointsRef.current = waypoints;

  // Persist draft waypoints locally
  useEffect(() => {
    saveDraftWaypoints(waypoints);
  }, [waypoints]);

  // Persist saved trips locally
  useEffect(() => {
    saveTrips(savedTrips);
  }, [savedTrips]);

  // If app opened via a shared destination link, focus map & enrich address if needed
  useEffect(() => {
    const shared = initialUrlState.sharedDest;
    if (!shared) return;

    setFitTrigger((n) => n + 1);

    const destId = initialUrlState.waypoints[initialUrlState.waypoints.length - 1]?.id;
    if (destId && isCoordinateLike(shared.name)) {
      void reverseGeocode(shared.lat, shared.lng)
        .then((place) => {
          setWaypoints((prev) =>
            prev.map((w) =>
              w.id === destId
                ? buildDestinationWaypoint(
                    { ...shared, name: place.shortName || place.label },
                    w.id
                  )
                : w
            )
          );
          setIncomingSharedDestination((curr) =>
            curr ? { ...curr, name: place.shortName || place.label } : curr
          );
        })
        .catch(() => {
          // Keep coordinate label
        });
    }
  }, [initialUrlState]);

  // Dismiss incoming shared destination banner once a route is calculated
  useEffect(() => {
    if (routes.length > 0 && incomingSharedDestination) {
      setIncomingSharedDestination(null);
    }
  }, [routes.length, incomingSharedDestination]);

  const validWaypoints = useMemo(
    () => waypoints.filter((w) => w.lat !== null && w.lng !== null),
    [waypoints]
  );

  const coordsSignature = useMemo(
    () => validWaypoints.map((w) => `${w.lat!.toFixed(5)},${w.lng!.toFixed(5)}`).join('|'),
    [validWaypoints]
  );

  // Recalculate route via OSRM whenever coordinates change
  useEffect(() => {
    const valid = waypointsRef.current.filter((w) => w.lat !== null && w.lng !== null);
    if (valid.length < 2) {
      setRoutes([]);
      setSelectedRouteIndex(0);
      setRouteError(null);
      setFocusedStep(null);
      setRoutingLoading(false);
      return;
    }

    const controller = new AbortController();
    setRoutingLoading(true);
    setRouteError(null);
    setFocusedStep(null);

    calculateRoute(valid, controller.signal)
      .then((calculated) => {
        if (controller.signal.aborted) return;
        setRoutes(calculated);
        setSelectedRouteIndex(0);
        setFitTrigger((n) => n + 1);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setRoutes([]);
        setRouteError((err as Error).message || 'No se pudo calcular la ruta.');
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setRoutingLoading(false);
        }
      });

    return () => controller.abort();
  }, [coordsSignature]);

  const handleSelectPlace = useCallback((id: string, result: SearchResult) => {
    setWaypoints((prev) =>
      prev.map((w) =>
        w.id === id
          ? {
              ...w,
              shortName: result.name,
              label: result.fullLabel,
              lat: result.lat,
              lng: result.lng,
            }
          : w
      )
    );
    setPickingWaypointId((curr) => (curr === id ? null : curr));
    setFitTrigger((n) => n + 1);
  }, []);

  const handleClearWaypoint = useCallback((id: string) => {
    setWaypoints((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, label: '', shortName: '', lat: null, lng: null } : w
      )
    );
  }, []);

  const handleAddStop = useCallback(() => {
    setWaypoints((prev) => {
      const next = [...prev];
      next.splice(next.length - 1, 0, {
        ...createEmptyWaypoint(),
        dwellMinutes: 15,
      });
      return next;
    });
  }, []);

  const handleRemoveStop = useCallback((id: string) => {
    setWaypoints((prev) => {
      if (prev.length <= 2) return prev;
      return prev.filter((w) => w.id !== id);
    });
  }, []);

  const handleMoveWaypoint = useCallback((fromIndex: number, toIndex: number) => {
    setWaypoints((prev) => {
      if (toIndex < 0 || toIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });
  }, []);

  const handleMoveUp = useCallback(
    (index: number) => handleMoveWaypoint(index, index - 1),
    [handleMoveWaypoint]
  );

  const handleMoveDown = useCallback(
    (index: number) => handleMoveWaypoint(index, index + 1),
    [handleMoveWaypoint]
  );

  const handleReverseRoute = useCallback(() => {
    setWaypoints((prev) => [...prev].reverse());
    showToast('Orden de la ruta invertido');
  }, [showToast]);

  const handleChangeDwell = useCallback((id: string, minutes: number) => {
    setWaypoints((prev) =>
      prev.map((w) => (w.id === id ? { ...w, dwellMinutes: minutes } : w))
    );
  }, []);

  const handleResetAll = useCallback(() => {
    setWaypoints([createEmptyWaypoint(), createEmptyWaypoint()]);
    setRoutes([]);
    setRouteError(null);
    setPickingWaypointId(null);
    setFocusedStep(null);
    setIncomingSharedDestination(null);
    showToast('Planificador reiniciado');
  }, [showToast]);

  const handleLoadExample = useCallback(() => {
    setWaypoints(createExampleTripWaypoints());
    setPickingWaypointId(null);
    showToast('Ruta de ejemplo cargada: Bogotá → Villa de Leyva → Barichara');
  }, [showToast]);

  const handleOptimizeStops = useCallback(async () => {
    const current = waypointsRef.current;
    const valid = current.filter((w) => w.lat !== null && w.lng !== null);
    if (valid.length < 4) return;
    setOptimizing(true);
    try {
      const optimized = await optimizeIntermediateWaypoints(current);
      setWaypoints(optimized);
      showToast('Paradas intermedias optimizadas para ahorrar tiempo');
    } catch (err) {
      showToast((err as Error).message || 'No fue posible optimizar las paradas');
    } finally {
      setOptimizing(false);
    }
  }, [showToast]);

  const setWaypointFromCoords = useCallback(async (id: string, lat: number, lng: number) => {
    const tempName = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    setWaypoints((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, lat, lng, shortName: tempName, label: tempName } : w
      )
    );

    try {
      const place = await reverseGeocode(lat, lng);
      setWaypoints((prev) =>
        prev.map((w) =>
          w.id === id
            ? { ...w, shortName: place.shortName, label: place.label }
            : w
        )
      );
    } catch {
      // Keep coordinate label on fallback
    }
  }, []);

  const handleTogglePickOnMap = useCallback((id: string) => {
    setPickingWaypointId((prev) => (prev === id ? null : id));
  }, []);

  const handleCancelPicking = useCallback(() => {
    setPickingWaypointId(null);
  }, []);

  const handleMapClick = useCallback(
    (lat: number, lng: number) => {
      if (pickingWaypointId) {
        const targetId = pickingWaypointId;
        setPickingWaypointId(null);
        void setWaypointFromCoords(targetId, lat, lng);
        return;
      }

      const emptySlot = waypointsRef.current.find((w) => w.lat === null || w.lng === null);
      if (emptySlot) {
        void setWaypointFromCoords(emptySlot.id, lat, lng);
        return;
      }

      const newStop: Waypoint = {
        id: createId('wp'),
        lat,
        lng,
        shortName: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        dwellMinutes: 15,
      };

      setWaypoints((prev) => {
        const copy = [...prev];
        copy.splice(copy.length - 1, 0, newStop);
        return copy;
      });
      showToast('Parada intermedia añadida desde el mapa');

      void reverseGeocode(lat, lng)
        .then((place) => {
          setWaypoints((prev) =>
            prev.map((w) =>
              w.id === newStop.id
                ? { ...w, shortName: place.shortName, label: place.label }
                : w
            )
          );
        })
        .catch(() => {
          // Keep coordinate label on fallback
        });
    },
    [pickingWaypointId, setWaypointFromCoords, showToast]
  );

  const handleMarkerDragEnd = useCallback(
    (waypointId: string, lat: number, lng: number) => {
      void setWaypointFromCoords(waypointId, lat, lng);
    },
    [setWaypointFromCoords]
  );

  const handleLocateToWaypoint = useCallback(
    (targetWaypointId?: string) => {
      if (!navigator.geolocation) {
        showToast('Tu navegador no soporta geolocalización GPS');
        return;
      }
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          setUserLocation({ lat: latitude, lng: longitude });
          setLocating(false);

          const targetId = targetWaypointId ?? waypointsRef.current[0]?.id;
          if (targetId) {
            void setWaypointFromCoords(targetId, latitude, longitude);
            setFitTrigger((n) => n + 1);
            showToast('Ubicación GPS establecida como origen');
          }
        },
        () => {
          setLocating(false);
          showToast('No se pudo obtener tu ubicación. Revisa los permisos del navegador.');
        },
        { enableHighAccuracy: true, timeout: REQUEST_TIMEOUTS.geolocationMs }
      );
    },
    [setWaypointFromCoords, showToast]
  );

  const handleLocateOrigin = useCallback(() => {
    handleLocateToWaypoint(waypointsRef.current[0]?.id);
  }, [handleLocateToWaypoint]);

  const handleShareLink = useCallback(async () => {
    const shareUrl = encodeWaypointsToUrl(waypointsRef.current);
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Enlace de la ruta copiado al portapapeles');
    } catch {
      window.history.replaceState({}, '', shareUrl);
      showToast('URL actualizada en la barra del navegador');
    }
  }, [showToast]);

  const handleSaveTrip = useCallback(
    (name: string, notes: string) => {
      const activeRoute = routes[selectedRouteIndex] ?? routes[0];
      const newTrip: SavedTrip = {
        id: createId('trip'),
        name,
        notes,
        createdAt: new Date().toISOString(),
        departureTime,
        waypoints: waypointsRef.current.map((w) => ({ ...w })),
        distanceMeters: activeRoute?.distance,
        durationSeconds: activeRoute?.duration,
      };
      setSavedTrips((prev) => [newTrip, ...prev]);
      showToast(`Viaje "${name}" guardado`);
    },
    [departureTime, routes, selectedRouteIndex, showToast]
  );

  const handleLoadTrip = useCallback(
    (trip: SavedTrip) => {
      setWaypoints(trip.waypoints.map((w) => ({ ...w })));
      setDepartureTime(trip.departureTime || getCurrentTimeInput());
      showToast(`Viaje "${trip.name}" cargado`);
    },
    [showToast]
  );

  const handleDeleteTrip = useCallback(
    (id: string) => {
      setSavedTrips((prev) => prev.filter((t) => t.id !== id));
      showToast('Viaje eliminado');
    },
    [showToast]
  );

  const handleClearFocusedStep = useCallback(() => {
    setFocusedStep(null);
  }, []);

  const handleAddPoiAsStop = useCallback(
    (poi: PoiPlace) => {
      const dwellMinutes =
        poi.category === 'hotel'
          ? 120
          : poi.category === 'restaurant'
            ? 45
            : poi.category === 'fuel'
              ? 15
              : 0;
      const newStop: Waypoint = {
        id: createId('wp'),
        shortName: poi.name,
        label: poi.subtitle ? `${poi.name} (${poi.subtitle})` : poi.name,
        lat: poi.lat,
        lng: poi.lng,
        dwellMinutes,
      };
      setWaypoints((prev) => {
        const copy = [...prev];
        copy.splice(Math.max(1, copy.length - 1), 0, newStop);
        return copy;
      });
      showToast(`Parada agregada: ${poi.name}`);
    },
    [showToast]
  );

  const handleRouteToParking = useCallback(
    (poi: PoiPlace) => {
      setWaypoints((prev) => {
        if (prev.length === 0) return prev;
        const copy = [...prev];
        const lastIdx = copy.length - 1;
        copy[lastIdx] = {
          ...copy[lastIdx],
          shortName: poi.name,
          label: `${poi.name} (${poi.subtitle})`,
          lat: poi.lat,
          lng: poi.lng,
        };
        return copy;
      });
      showToast(`Destino actualizado al parqueadero: ${poi.name}`);
    },
    [showToast]
  );

  const handleApplySharedDestination = useCallback(
    (dest: SharedDestination) => {
      const current = waypointsRef.current;
      const hasOrigin =
        current.length > 0 && current[0].lat !== null && current[0].lng !== null;
      const targetDestId =
        current.length >= 2 ? current[current.length - 1].id : createId('wp');

      setWaypoints((prev) => {
        const copy = prev.length >= 2 ? [...prev] : [createEmptyWaypoint(), createEmptyWaypoint()];
        const lastIdx = copy.length - 1;
        copy[lastIdx] = buildDestinationWaypoint(dest, targetDestId);
        return copy;
      });

      if (!hasOrigin) {
        setIncomingSharedDestination(dest);
      } else {
        setIncomingSharedDestination(null);
      }
      setFitTrigger((n) => n + 1);
      showToast(
        dest.senderName
          ? `Destino cargado: ubicación de ${dest.senderName}`
          : `Destino establecido: ${dest.name}`
      );

      if (isCoordinateLike(dest.name)) {
        void reverseGeocode(dest.lat, dest.lng)
          .then((place) => {
            const resolvedName = place.shortName || place.label;
            setWaypoints((prev) =>
              prev.map((w) =>
                w.id === targetDestId
                  ? buildDestinationWaypoint({ ...dest, name: resolvedName }, w.id)
                  : w
              )
            );
            setIncomingSharedDestination((curr) =>
              curr && curr.lat === dest.lat && curr.lng === dest.lng
                ? { ...curr, name: resolvedName }
                : curr
            );
          })
          .catch(() => {
            // Keep coordinate label
          });
      }
    },
    [showToast]
  );

  const handleDismissSharedDestination = useCallback(() => {
    setIncomingSharedDestination(null);
  }, []);

  const pickingWaypointLabel = useMemo(() => {
    if (!pickingWaypointId) return null;
    const idx = waypoints.findIndex((w) => w.id === pickingWaypointId);
    if (idx === -1) return null;
    if (idx === 0) return 'el Origen (A)';
    if (idx === waypoints.length - 1) return 'el Destino (B)';
    return `la Parada ${idx}`;
  }, [pickingWaypointId, waypoints]);

  const defaultTripName = useMemo(() => {
    if (validWaypoints.length < 2) return '';
    return `${validWaypoints[0].shortName} → ${validWaypoints[validWaypoints.length - 1].shortName}`;
  }, [validWaypoints]);

  return {
    waypoints,
    validWaypoints,
    routes,
    selectedRouteIndex,
    setSelectedRouteIndex,
    routingLoading,
    optimizing,
    routeError,
    departureTime,
    setDepartureTime,
    pickingWaypointId,
    pickingWaypointLabel,
    focusedStep,
    setFocusedStep,
    handleClearFocusedStep,
    fitTrigger,
    userLocation,
    setUserLocation,
    locating,
    savedTrips,
    defaultTripName,
    handleSelectPlace,
    handleClearWaypoint,
    handleAddStop,
    handleRemoveStop,
    handleMoveUp,
    handleMoveDown,
    handleReverseRoute,
    handleChangeDwell,
    handleResetAll,
    handleLoadExample,
    handleOptimizeStops,
    handleTogglePickOnMap,
    handleCancelPicking,
    handleMapClick,
    handleMarkerDragEnd,
    handleLocateToWaypoint,
    handleLocateOrigin,
    handleShareLink,
    handleSaveTrip,
    handleLoadTrip,
    handleDeleteTrip,
    handleAddPoiAsStop,
    handleRouteToParking,
    incomingSharedDestination,
    handleApplySharedDestination,
    handleDismissSharedDestination,
  };
}
