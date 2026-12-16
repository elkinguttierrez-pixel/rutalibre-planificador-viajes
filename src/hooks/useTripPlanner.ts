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
  StageBreakStopInput,
  Waypoint,
} from '../types';
import {
  decodeDestinationFromUrl,
  decodeWaypointsFromUrl,
  encodeWaypointsToUrl,
} from '../utils/export';
import { createId, getCurrentTimeInput } from '../utils/format';
import { haversineMeters } from '../utils/geo';
import { estimateRouteOrderMeters } from '../utils/routeStages';
import {
  loadDraftWaypoints,
  loadSavedTrips,
  saveDraftWaypoints,
  saveTrips,
} from '../utils/storage';

const NEW_TRIP_ENDPOINT_DISTANCE_METERS = 500;

export interface ClearedStopsSnapshot {
  stops: Waypoint[];
  reason: string;
}

interface ClearedEndpointsMemory {
  origin?: LatLng;
  destination?: LatLng;
}

function hasStopContent(w: Waypoint): boolean {
  return (w.lat !== null && w.lng !== null) || Boolean(w.shortName.trim() || w.label.trim());
}

function clearRouteUrlParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    const keys = ['r', 'dest', 'ruta', 'destino', 'nombre', 'de'];
    let changed = false;
    for (const key of keys) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      const next = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', next);
    }
  } catch {
    // Ignore history API errors
  }
}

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
  const [clearedStopsSnapshot, setClearedStopsSnapshot] =
    useState<ClearedStopsSnapshot | null>(null);
  const [lastAddedStopId, setLastAddedStopId] = useState<string | null>(null);
  const [tripCompletedFlag, setTripCompletedFlag] = useState(false);

  // Ref keeps latest waypoints accessible in stable callbacks without recreating them
  const waypointsRef = useRef(waypoints);
  waypointsRef.current = waypoints;

  // Tracks whether an origin + destination trip was already established
  const hadEstablishedTripRef = useRef(
    initialUrlState.waypoints.length >= 2 &&
      initialUrlState.waypoints[0].lat !== null &&
      initialUrlState.waypoints[0].lng !== null &&
      initialUrlState.waypoints[initialUrlState.waypoints.length - 1].lat !== null &&
      initialUrlState.waypoints[initialUrlState.waypoints.length - 1].lng !== null
  );
  const clearedEndpointsRef = useRef<ClearedEndpointsMemory>({});

  // Sync established-trip state whenever both origin and destination are populated
  useEffect(() => {
    if (waypoints.length >= 2) {
      const origin = waypoints[0];
      const dest = waypoints[waypoints.length - 1];
      if (origin.lat !== null && origin.lng !== null && dest.lat !== null && dest.lng !== null) {
        hadEstablishedTripRef.current = true;
        clearedEndpointsRef.current = {};
      }
    }
  }, [waypoints]);

  // Persist draft waypoints locally (debounced to avoid blocking rapid updates)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveDraftWaypoints(waypoints);
    }, 250);
    return () => window.clearTimeout(timer);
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

  const formatClearedCount = useCallback((count: number) => {
    return count === 1 ? 'Se borró 1 parada anterior' : `Se borraron ${count} paradas anteriores`;
  }, []);

  const evaluateEndpointNewTrip = useCallback(
    (current: Waypoint[], targetId: string, nextLat: number, nextLng: number): boolean => {
      if (current.length <= 2) return false;
      const idx = current.findIndex((w) => w.id === targetId);
      if (idx !== 0 && idx !== current.length - 1) return false;

      const role = idx === 0 ? 'origin' : 'destination';
      const target = current[idx];

      if (target.lat !== null && target.lng !== null && hadEstablishedTripRef.current) {
        return (
          haversineMeters({ lat: target.lat, lng: target.lng }, { lat: nextLat, lng: nextLng }) >
          NEW_TRIP_ENDPOINT_DISTANCE_METERS
        );
      }

      const remembered = clearedEndpointsRef.current[role];
      if (remembered) {
        return (
          haversineMeters(remembered, { lat: nextLat, lng: nextLng }) >
          NEW_TRIP_ENDPOINT_DISTANCE_METERS
        );
      }

      return false;
    },
    []
  );

  const handleClearIntermediateStops = useCallback(
    (reason = 'Paradas intermedias borradas', silent = false): number => {
      const current = waypointsRef.current;
      if (current.length <= 2) return 0;

      const removed = current.slice(1, -1);
      const removedIds = new Set(removed.map((w) => w.id));
      const nextWaypoints = [current[0], current[current.length - 1]];

      setWaypoints(nextWaypoints);
      setPickingWaypointId((curr) => (curr && removedIds.has(curr) ? null : curr));
      setLastAddedStopId(null);
      setTripCompletedFlag(false);
      clearedEndpointsRef.current = {};

      if (removed.some(hasStopContent)) {
        setClearedStopsSnapshot({ stops: removed, reason });
      } else {
        setClearedStopsSnapshot(null);
      }

      if (!silent) {
        showToast(formatClearedCount(removed.length));
      }
      return removed.length;
    },
    [formatClearedCount, showToast]
  );

  const handleRestoreClearedStops = useCallback(() => {
    if (!clearedStopsSnapshot || clearedStopsSnapshot.stops.length === 0) return;
    const toRestore = clearedStopsSnapshot.stops;
    setWaypoints((prev) => {
      if (prev.length < 2) return prev;
      return [prev[0], ...toRestore.map((w) => ({ ...w })), prev[prev.length - 1]];
    });
    setClearedStopsSnapshot(null);
    setTripCompletedFlag(false);
    showToast(
      toRestore.length === 1
        ? '1 parada restaurada'
        : `${toRestore.length} paradas restauradas`
    );
  }, [clearedStopsSnapshot, showToast]);

  const handleDismissClearedStops = useCallback(() => {
    setClearedStopsSnapshot(null);
  }, []);

  const markCurrentTripFinished = useCallback(() => {
    setTripCompletedFlag(true);
  }, []);

  const handleAutoFocusHandled = useCallback(() => {
    setLastAddedStopId(null);
  }, []);

  const handleSelectPlace = useCallback(
    (id: string, result: SearchResult) => {
      const current = waypointsRef.current;
      const idx = current.findIndex((w) => w.id === id);
      const isIntermediate = idx > 0 && idx < current.length - 1;
      const shouldClearStops = evaluateEndpointNewTrip(current, id, result.lat, result.lng);

      if (shouldClearStops) {
        const removed = current.slice(1, -1);
        const removedIds = new Set(removed.map((w) => w.id));
        const origin =
          idx === 0
            ? {
                ...current[0],
                shortName: result.name,
                label: result.fullLabel,
                lat: result.lat,
                lng: result.lng,
              }
            : current[0];
        const dest =
          idx === current.length - 1
            ? {
                ...current[current.length - 1],
                shortName: result.name,
                label: result.fullLabel,
                lat: result.lat,
                lng: result.lng,
              }
            : current[current.length - 1];

        setWaypoints([origin, dest]);
        hadEstablishedTripRef.current =
          origin.lat !== null && origin.lng !== null && dest.lat !== null && dest.lng !== null;
        clearedEndpointsRef.current = {};
        setTripCompletedFlag(false);
        setPickingWaypointId((curr) => (curr === id || (curr && removedIds.has(curr)) ? null : curr));

        if (removed.some(hasStopContent)) {
          setClearedStopsSnapshot({
            stops: removed,
            reason: 'Nuevo viaje · paradas anteriores borradas',
          });
        } else {
          setClearedStopsSnapshot(null);
        }
        showToast(`Nuevo viaje · ${formatClearedCount(removed.length)}`);
      } else {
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
        if (isIntermediate) {
          clearedEndpointsRef.current = {};
          setClearedStopsSnapshot(null);
          setTripCompletedFlag(false);
        }
        setPickingWaypointId((curr) => (curr === id ? null : curr));
      }

      setFitTrigger((n) => n + 1);
    },
    [evaluateEndpointNewTrip, formatClearedCount, showToast]
  );

  const handleClearWaypoint = useCallback((id: string) => {
    const current = waypointsRef.current;
    const idx = current.findIndex((w) => w.id === id);
    if (idx !== -1 && current.length > 2 && hadEstablishedTripRef.current) {
      const target = current[idx];
      if (target.lat !== null && target.lng !== null) {
        if (idx === 0) {
          clearedEndpointsRef.current.origin = { lat: target.lat, lng: target.lng };
        } else if (idx === current.length - 1) {
          clearedEndpointsRef.current.destination = { lat: target.lat, lng: target.lng };
        }
      }
    }

    setWaypoints((prev) =>
      prev.map((w) =>
        w.id === id ? { ...w, label: '', shortName: '', lat: null, lng: null } : w
      )
    );
  }, []);

  const handleAddStop = useCallback(() => {
    const newStop: Waypoint = {
      ...createEmptyWaypoint(),
      dwellMinutes: 15,
    };
    setWaypoints((prev) => {
      const next = [...prev];
      next.splice(next.length - 1, 0, newStop);
      return next;
    });
    clearedEndpointsRef.current = {};
    setClearedStopsSnapshot(null);
    setTripCompletedFlag(false);
    setLastAddedStopId(newStop.id);
  }, []);

  const handleRemoveStop = useCallback((id: string) => {
    setWaypoints((prev) => {
      if (prev.length <= 2) return prev;
      return prev.filter((w) => w.id !== id);
    });
    setPickingWaypointId((curr) => (curr === id ? null : curr));
  }, []);

  const handleMoveWaypoint = useCallback((fromIndex: number, toIndex: number) => {
    setWaypoints((prev) => {
      if (fromIndex === toIndex || toIndex < 0 || toIndex >= prev.length) return prev;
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
    setClearedStopsSnapshot(null);
    setLastAddedStopId(null);
    setTripCompletedFlag(false);
    setDepartureTime(getCurrentTimeInput());
    hadEstablishedTripRef.current = false;
    clearedEndpointsRef.current = {};
    clearRouteUrlParams();
    showToast('Nuevo viaje iniciado · Ruta y paradas limpias');
  }, [showToast]);

  const handleLoadExample = useCallback(() => {
    setWaypoints(createExampleTripWaypoints());
    setPickingWaypointId(null);
    setClearedStopsSnapshot(null);
    setLastAddedStopId(null);
    setTripCompletedFlag(false);
    clearedEndpointsRef.current = {};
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

  const setWaypointFromCoords = useCallback(
    async (
      id: string,
      lat: number,
      lng: number,
      options?: { allowNewTripClear?: boolean }
    ) => {
      const tempName = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      const current = waypointsRef.current;
      const idx = current.findIndex((w) => w.id === id);
      const isIntermediate = idx > 0 && idx < current.length - 1;
      const shouldClearStops =
        Boolean(options?.allowNewTripClear) && evaluateEndpointNewTrip(current, id, lat, lng);

      if (shouldClearStops) {
        const removed = current.slice(1, -1);
        const removedIds = new Set(removed.map((w) => w.id));
        const origin =
          idx === 0
            ? { ...current[0], lat, lng, shortName: tempName, label: tempName }
            : current[0];
        const dest =
          idx === current.length - 1
            ? {
                ...current[current.length - 1],
                lat,
                lng,
                shortName: tempName,
                label: tempName,
              }
            : current[current.length - 1];

        setWaypoints([origin, dest]);
        hadEstablishedTripRef.current =
          origin.lat !== null && origin.lng !== null && dest.lat !== null && dest.lng !== null;
        clearedEndpointsRef.current = {};
        setTripCompletedFlag(false);
        setPickingWaypointId((curr) => (curr && removedIds.has(curr) ? null : curr));

        if (removed.some(hasStopContent)) {
          setClearedStopsSnapshot({
            stops: removed,
            reason: 'Nuevo viaje · paradas anteriores borradas',
          });
        } else {
          setClearedStopsSnapshot(null);
        }
        showToast(`Nuevo viaje · ${formatClearedCount(removed.length)}`);
      } else {
        setWaypoints((prev) =>
          prev.map((w) =>
            w.id === id ? { ...w, lat, lng, shortName: tempName, label: tempName } : w
          )
        );
        if (isIntermediate) {
          clearedEndpointsRef.current = {};
          setClearedStopsSnapshot(null);
          setTripCompletedFlag(false);
        }
      }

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
    },
    [evaluateEndpointNewTrip, formatClearedCount, showToast]
  );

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
        void setWaypointFromCoords(targetId, lat, lng, { allowNewTripClear: true });
        return;
      }

      const emptySlot = waypointsRef.current.find((w) => w.lat === null || w.lng === null);
      if (emptySlot) {
        void setWaypointFromCoords(emptySlot.id, lat, lng, { allowNewTripClear: true });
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
      clearedEndpointsRef.current = {};
      setClearedStopsSnapshot(null);
      setTripCompletedFlag(false);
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
      void setWaypointFromCoords(waypointId, lat, lng, { allowNewTripClear: false });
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
            const willClear = evaluateEndpointNewTrip(
              waypointsRef.current,
              targetId,
              latitude,
              longitude
            );
            void setWaypointFromCoords(targetId, latitude, longitude, {
              allowNewTripClear: true,
            });
            setFitTrigger((n) => n + 1);
            if (!willClear) {
              showToast('Ubicación GPS establecida como origen');
            }
          }
        },
        () => {
          setLocating(false);
          showToast('No se pudo obtener tu ubicación. Revisa los permisos del navegador.');
        },
        { enableHighAccuracy: true, timeout: REQUEST_TIMEOUTS.geolocationMs }
      );
    },
    [evaluateEndpointNewTrip, setWaypointFromCoords, showToast]
  );

  const handleLocateOrigin = useCallback(() => {
    handleLocateToWaypoint(waypointsRef.current[0]?.id);
  }, [handleLocateToWaypoint]);

  const handleRerouteFromPosition = useCallback(
    (pos: LatLng): boolean => {
      const current = waypointsRef.current;
      if (current.length < 2) return false;

      const destination = current[current.length - 1];
      if (destination.lat === null || destination.lng === null) {
        return false;
      }

      const removed = current.length > 2 ? current.slice(1, -1) : [];
      const removedIds = new Set(removed.map((w) => w.id));
      const tempName = `${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}`;
      const originId = current[0]?.id ?? createId('wp');

      const newOrigin: Waypoint = {
        id: originId,
        shortName: tempName,
        label: tempName,
        lat: pos.lat,
        lng: pos.lng,
        dwellMinutes: 0,
      };

      setWaypoints([newOrigin, { ...destination }]);
      setUserLocation(pos);
      hadEstablishedTripRef.current = true;
      clearedEndpointsRef.current = {};
      setTripCompletedFlag(false);
      setLastAddedStopId(null);
      setPickingWaypointId((curr) => (curr && removedIds.has(curr) ? null : curr));

      if (removed.some(hasStopContent)) {
        setClearedStopsSnapshot({
          stops: removed,
          reason: 'Nuevo recorrido al destino desde GPS fuera de rumbo',
        });
      } else {
        setClearedStopsSnapshot(null);
      }

      setFitTrigger((n) => n + 1);
      const destLabel = destination.shortName || 'tu destino';
      showToast(`Nuevo recorrido hacia ${destLabel} iniciado desde tu ubicación GPS`);

      void reverseGeocode(pos.lat, pos.lng)
        .then((place) => {
          setWaypoints((prev) =>
            prev.map((w) =>
              w.id === originId
                ? { ...w, shortName: place.shortName, label: place.label }
                : w
            )
          );
        })
        .catch(() => {
          // Keep coordinate label on fallback
        });

      return true;
    },
    [showToast]
  );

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
      setClearedStopsSnapshot(null);
      setLastAddedStopId(null);
      setTripCompletedFlag(false);
      clearedEndpointsRef.current = {};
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
      clearedEndpointsRef.current = {};
      setClearedStopsSnapshot(null);
      setTripCompletedFlag(false);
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

  const insertStageBreaksInOrder = useCallback(
    (stopsToAdd: StageBreakStopInput[], geometry?: [number, number][]): number => {
      if (stopsToAdd.length === 0) return 0;

      const current = waypointsRef.current;
      if (current.length < 2) return 0;

      const origin = current[0];
      const destination = current[current.length - 1];
      const existingIntermediates = current.slice(1, -1);

      const newWaypoints: Waypoint[] = [];
      for (const item of stopsToAdd) {
        const duplicate = existingIntermediates.some(
          (w) =>
            w.lat !== null &&
            w.lng !== null &&
            haversineMeters({ lat: w.lat, lng: w.lng }, { lat: item.lat, lng: item.lng }) <= 3500
        );
        if (duplicate) continue;
        newWaypoints.push({
          id: createId('wp'),
          shortName: item.name,
          label: item.label || item.name,
          lat: item.lat,
          lng: item.lng,
          dwellMinutes: item.dwellMinutes,
        });
      }

      if (newWaypoints.length === 0) return 0;

      const combinedIntermediates = [...existingIntermediates, ...newWaypoints];

      if (geometry && geometry.length >= 2) {
        combinedIntermediates.sort((a, b) => {
          const distA =
            a.lat !== null && a.lng !== null
              ? estimateRouteOrderMeters(geometry, { lat: a.lat, lng: a.lng })
              : Number.MAX_SAFE_INTEGER;
          const distB =
            b.lat !== null && b.lng !== null
              ? estimateRouteOrderMeters(geometry, { lat: b.lat, lng: b.lng })
              : Number.MAX_SAFE_INTEGER;
          return distA - distB;
        });
      }

      setWaypoints([origin, ...combinedIntermediates, destination]);
      clearedEndpointsRef.current = {};
      setClearedStopsSnapshot(null);
      setTripCompletedFlag(false);
      return newWaypoints.length;
    },
    []
  );

  const handleAddStageBreakStop = useCallback(
    (stop: StageBreakStopInput) => {
      const activeRoute = routes[selectedRouteIndex] ?? routes[0];
      const added = insertStageBreaksInOrder([stop], activeRoute?.geometry);
      if (added > 0) {
        showToast(`Parada de descanso agregada: ${stop.name}`);
      } else {
        showToast('Ya tienes una parada cercana a este punto');
      }
    },
    [insertStageBreaksInOrder, routes, selectedRouteIndex, showToast]
  );

  const handleApplyStageBreaks = useCallback(
    (stops: StageBreakStopInput[]) => {
      const activeRoute = routes[selectedRouteIndex] ?? routes[0];
      const added = insertStageBreaksInOrder(stops, activeRoute?.geometry);
      if (added > 0) {
        showToast(
          added === 1
            ? 'Se agregó 1 parada sugerida al itinerario'
            : `Se agregaron ${added} paradas sugeridas al itinerario`
        );
      } else {
        showToast('Las paradas sugeridas ya están en tu itinerario');
      }
    },
    [insertStageBreaksInOrder, routes, selectedRouteIndex, showToast]
  );

  const handleApplySharedDestination = useCallback(
    (dest: SharedDestination) => {
      const current = waypointsRef.current;
      const hasOrigin =
        current.length > 0 && current[0].lat !== null && current[0].lng !== null;
      const origin = current.length >= 1 ? current[0] : createEmptyWaypoint();
      const targetDestId =
        current.length >= 2 ? current[current.length - 1].id : createId('wp');
      const removed = current.length > 2 ? current.slice(1, -1) : [];
      const removedIds = new Set(removed.map((w) => w.id));

      // Clear any intermediate stops from a previous trip when applying a new shared destination
      setWaypoints([origin, buildDestinationWaypoint(dest, targetDestId)]);
      clearedEndpointsRef.current = {};
      setTripCompletedFlag(false);
      setPickingWaypointId((curr) => (curr && removedIds.has(curr) ? null : curr));

      if (removed.some(hasStopContent)) {
        setClearedStopsSnapshot({
          stops: removed,
          reason: 'Nuevo destino compartido · paradas anteriores borradas',
        });
      } else {
        setClearedStopsSnapshot(null);
      }

      if (!hasOrigin) {
        setIncomingSharedDestination(dest);
      } else {
        setIncomingSharedDestination(null);
      }
      setFitTrigger((n) => n + 1);
      const baseToast = dest.senderName
        ? `Destino cargado: ubicación de ${dest.senderName}`
        : `Destino establecido: ${dest.name}`;
      showToast(
        removed.length > 0 ? `${baseToast} · ${formatClearedCount(removed.length)}` : baseToast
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
    [formatClearedCount, showToast]
  );

  const handleDismissSharedDestination = useCallback(() => {
    setIncomingSharedDestination(null);
  }, []);

  const handleApplyCustomWaypoints = useCallback(
    (nextWaypoints: Waypoint[], toastMessage?: string) => {
      if (nextWaypoints.length < 2) return;
      clearRouteUrlParams();
      setWaypoints(nextWaypoints);
      setIncomingSharedDestination(null);
      setPickingWaypointId(null);
      setClearedStopsSnapshot(null);
      setTripCompletedFlag(false);
      clearedEndpointsRef.current = {};
      setFitTrigger((n) => n + 1);
      if (toastMessage) {
        showToast(toastMessage);
      }
    },
    [showToast]
  );

  const intermediateStopsCount = useMemo(
    () => Math.max(0, waypoints.length - 2),
    [waypoints.length]
  );

  const totalDwellMinutes = useMemo(
    () =>
      waypoints
        .slice(1, -1)
        .reduce((acc, w) => acc + (w.dwellMinutes || 0), 0),
    [waypoints]
  );

  const hasAnyRouteContent = useMemo(
    () => waypoints.length > 2 || waypoints.some(hasStopContent),
    [waypoints]
  );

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
    intermediateStopsCount,
    totalDwellMinutes,
    hasAnyRouteContent,
    clearedStopsSnapshot,
    lastAddedStopId,
    tripCompletedFlag,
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
    handleClearIntermediateStops,
    handleRestoreClearedStops,
    handleDismissClearedStops,
    markCurrentTripFinished,
    handleAutoFocusHandled,
    handleMoveWaypoint,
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
    handleRerouteFromPosition,
    handleShareLink,
    handleSaveTrip,
    handleLoadTrip,
    handleDeleteTrip,
    handleAddPoiAsStop,
    handleRouteToParking,
    handleAddStageBreakStop,
    handleApplyStageBreaks,
    incomingSharedDestination,
    handleApplySharedDestination,
    handleDismissSharedDestination,
    handleApplyCustomWaypoints,
  };
}
