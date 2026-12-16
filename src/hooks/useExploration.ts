import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { reverseGeocode } from '../services/geocoding';
import {
  ExplorationSnapshot,
  ExploreMarker,
  ExploreMarkerCategory,
  ExploreStatus,
  ExploreTapAction,
  LatLng,
  SavedExploration,
} from '../types';
import { downloadExplorationGpx } from '../utils/export';
import { createId } from '../utils/format';
import { computePolylineLengthMeters, haversineMeters } from '../utils/geo';
import {
  loadExploreDraft,
  loadSavedExplorations,
  saveExplorations,
  saveExploreDraft,
} from '../utils/storage';
import { useWakeLock } from './useWakeLock';

interface LastFix {
  point: LatLng;
  timestamp: number;
}

const MAX_ACCURACY_METERS = 85;
const MAX_REALISTIC_SPEED_KMH = 260;
const STALE_SPEED_MS = 7500;
const MAX_EXPLORE_TRACK_POINTS = 5000;
const DRAFT_SAVE_DEBOUNCE_MS = 350;

const EMPTY_EXPLORATION: ExplorationSnapshot = {
  status: 'idle',
  speedKmh: 0,
  avgSpeedKmh: 0,
  maxSpeedKmh: 0,
  elapsedSeconds: 0,
  distanceMeters: 0,
  accuracyMeters: null,
  currentPosition: null,
  track: [],
  markers: [],
  error: null,
};

function createInitialSnapshot(): ExplorationSnapshot {
  const draft = loadExploreDraft();
  if (!draft) return EMPTY_EXPLORATION;
  const dist =
    draft.distanceMeters > 0
      ? draft.distanceMeters
      : computePolylineLengthMeters(draft.track);
  const avg =
    draft.elapsedSeconds > 0 ? (dist / 1000) / (draft.elapsedSeconds / 3600) : 0;

  return {
    ...EMPTY_EXPLORATION,
    distanceMeters: dist,
    elapsedSeconds: draft.elapsedSeconds,
    maxSpeedKmh: draft.maxSpeedKmh,
    avgSpeedKmh: avg,
    track: draft.track,
    markers: draft.markers,
  };
}

export function useExploration(showToast: (message: string) => void) {
  const [session, setSession] = useState<ExplorationSnapshot>(createInitialSnapshot);
  const [followUser, setFollowUser] = useState(true);
  const [tapAction, setTapAction] = useState<ExploreTapAction>('path');
  const [selectedCategory, setSelectedCategory] = useState<ExploreMarkerCategory>('place');
  const [focusedMarker, setFocusedMarker] = useState<ExploreMarker | null>(null);
  const [savedExplorations, setSavedExplorations] = useState<SavedExploration[]>(() =>
    loadSavedExplorations()
  );
  const [fitTrigger, setFitTrigger] = useState(0);

  const statusRef = useRef<ExploreStatus>(session.status);
  statusRef.current = session.status;

  const sessionRef = useRef<ExplorationSnapshot>(session);
  sessionRef.current = session;

  const watchIdRef = useRef<number | null>(null);
  const timerIdRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef(session.elapsedSeconds * 1000);
  const segmentStartMsRef = useRef<number | null>(null);
  const lastFixRef = useRef<LastFix | null>(null);
  const lastSpeedUpdateMsRef = useRef<number>(0);

  useWakeLock(session.status === 'recording');

  // Debounced persistence for exploration draft
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (session.track.length === 0 && session.markers.length === 0) {
        saveExploreDraft(null);
      } else {
        saveExploreDraft({
          track: session.track,
          markers: session.markers,
          distanceMeters: session.distanceMeters,
          elapsedSeconds: session.elapsedSeconds,
          maxSpeedKmh: session.maxSpeedKmh,
        });
      }
    }, DRAFT_SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [
    session.track,
    session.markers,
    session.distanceMeters,
    session.elapsedSeconds,
    session.maxSpeedKmh,
  ]);

  useEffect(() => {
    saveExplorations(savedExplorations);
  }, [savedExplorations]);

  const getActiveElapsedMs = useCallback(() => {
    if (segmentStartMsRef.current === null) {
      return accumulatedMsRef.current;
    }
    return accumulatedMsRef.current + (Date.now() - segmentStartMsRef.current);
  }, []);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
  }, []);

  const startWatchAndTimer = useCallback(() => {
    if (!navigator.geolocation) {
      setSession((prev) => ({
        ...prev,
        error: 'Tu navegador no soporta geolocalización GPS.',
      }));
      showToast('Tu navegador no soporta geolocalización GPS');
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (statusRef.current !== 'recording') return;

        const now = Date.now();
        const nextPoint: LatLng = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 20;
        const rawGpsSpeedMs = pos.coords.speed;
        const hasNativeSpeed =
          typeof rawGpsSpeedMs === 'number' &&
          Number.isFinite(rawGpsSpeedMs) &&
          rawGpsSpeedMs >= 0;

        let addedMeters = 0;
        let computedSpeedKmh: number | null = hasNativeSpeed ? rawGpsSpeedMs * 3.6 : null;
        let appendToTrack = false;

        if (!lastFixRef.current) {
          lastFixRef.current = { point: nextPoint, timestamp: now };
          appendToTrack = true;
        } else if (accuracy <= MAX_ACCURACY_METERS) {
          const prev = lastFixRef.current;
          const stepMeters = haversineMeters(prev.point, nextPoint);
          const deltaSec = Math.max((now - prev.timestamp) / 1000, 0.001);
          const impliedKmh = (stepMeters / deltaSec) * 3.6;
          // Slightly finer breadcrumb sampling for exploration (min 3m)
          const minMoveMeters = Math.max(3, Math.min(accuracy * 0.4, 18));

          if (impliedKmh <= MAX_REALISTIC_SPEED_KMH && stepMeters >= minMoveMeters) {
            addedMeters = stepMeters;
            appendToTrack = true;
            lastFixRef.current = { point: nextPoint, timestamp: now };

            if (computedSpeedKmh === null && deltaSec >= 0.8) {
              computedSpeedKmh = impliedKmh;
            }
          } else if (computedSpeedKmh === null && deltaSec >= 3) {
            computedSpeedKmh = 0;
          }
        }

        const sanitizedSpeed =
          computedSpeedKmh !== null
            ? computedSpeedKmh < 1.2
              ? 0
              : Math.min(computedSpeedKmh, MAX_REALISTIC_SPEED_KMH)
            : null;

        if (sanitizedSpeed !== null) {
          lastSpeedUpdateMsRef.current = now;
        }

        const elapsedSec = Math.max(0, Math.floor(getActiveElapsedMs() / 1000));

        setSession((prev) => {
          const nextDistance = prev.distanceMeters + addedMeters;
          const nextSpeed = sanitizedSpeed !== null ? sanitizedSpeed : prev.speedKmh;
          const nextMax = Math.max(prev.maxSpeedKmh, nextSpeed);
          const nextAvg = elapsedSec > 0 ? (nextDistance / 1000) / (elapsedSec / 3600) : 0;

          let nextTrack = prev.track;
          if (appendToTrack) {
            const coord: [number, number] = [nextPoint.lat, nextPoint.lng];
            nextTrack =
              prev.track.length >= MAX_EXPLORE_TRACK_POINTS
                ? [...prev.track.slice(-(MAX_EXPLORE_TRACK_POINTS - 1)), coord]
                : [...prev.track, coord];
          }

          return {
            ...prev,
            speedKmh: nextSpeed,
            avgSpeedKmh: nextAvg,
            maxSpeedKmh: nextMax,
            elapsedSeconds: elapsedSec,
            distanceMeters: nextDistance,
            accuracyMeters: Math.round(accuracy),
            currentPosition: nextPoint,
            track: nextTrack,
            error: null,
          };
        });
      },
      (geoErr) => {
        if (statusRef.current !== 'recording') return;
        let msg = 'Esperando señal GPS...';
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          msg =
            'Permiso de ubicación denegado. Habilita el GPS o usa el modo manual tocando el mapa.';
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          msg = 'Señal GPS no disponible en este momento. Buscando satélites...';
        } else if (geoErr.code === geoErr.TIMEOUT) {
          msg = 'Buscando señal GPS precisa...';
        }
        setSession((prev) => ({ ...prev, error: msg }));
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 15000,
      }
    );

    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
    }

    timerIdRef.current = window.setInterval(() => {
      if (statusRef.current !== 'recording') return;
      const elapsedSec = Math.max(0, Math.floor(getActiveElapsedMs() / 1000));
      const speedIsStale =
        lastSpeedUpdateMsRef.current > 0 &&
        Date.now() - lastSpeedUpdateMsRef.current > STALE_SPEED_MS;

      setSession((prev) => {
        const nextSpeed = speedIsStale ? 0 : prev.speedKmh;
        const nextAvg = elapsedSec > 0 ? (prev.distanceMeters / 1000) / (elapsedSec / 3600) : 0;
        if (
          prev.elapsedSeconds === elapsedSec &&
          prev.speedKmh === nextSpeed &&
          Math.abs(prev.avgSpeedKmh - nextAvg) < 0.05
        ) {
          return prev;
        }
        return {
          ...prev,
          elapsedSeconds: elapsedSec,
          speedKmh: nextSpeed,
          avgSpeedKmh: nextAvg,
        };
      });
    }, 1000);
  }, [getActiveElapsedMs, showToast]);

  const startRecording = useCallback(
    (preserveExisting = false) => {
      if (!navigator.geolocation) {
        showToast('Tu navegador no soporta GPS. Puedes marcar el camino tocando el mapa.');
        return;
      }

      if (preserveExisting) {
        accumulatedMsRef.current = sessionRef.current.elapsedSeconds * 1000;
      } else {
        accumulatedMsRef.current = 0;
      }
      segmentStartMsRef.current = Date.now();
      lastFixRef.current = null;
      lastSpeedUpdateMsRef.current = 0;
      statusRef.current = 'recording';
      setFollowUser(true);

      setSession((prev) =>
        preserveExisting
          ? { ...prev, status: 'recording', error: null }
          : { ...EMPTY_EXPLORATION, status: 'recording' }
      );

      startWatchAndTimer();
      showToast('Modo exploración activo · Marcando tu camino por GPS');
    },
    [showToast, startWatchAndTimer]
  );

  const pauseRecording = useCallback(() => {
    if (statusRef.current !== 'recording') return;
    accumulatedMsRef.current = getActiveElapsedMs();
    segmentStartMsRef.current = null;
    lastFixRef.current = null;
    statusRef.current = 'paused';
    stopWatch();

    setSession((prev) => ({
      ...prev,
      status: 'paused',
      speedKmh: 0,
      elapsedSeconds: Math.floor(accumulatedMsRef.current / 1000),
    }));
    showToast('Exploración en pausa');
  }, [getActiveElapsedMs, showToast, stopWatch]);

  const resumeRecording = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    segmentStartMsRef.current = Date.now();
    lastFixRef.current = null;
    lastSpeedUpdateMsRef.current = 0;
    statusRef.current = 'recording';

    setSession((prev) => ({
      ...prev,
      status: 'recording',
      error: null,
    }));

    startWatchAndTimer();
    showToast('Exploración reanudada');
  }, [showToast, startWatchAndTimer]);

  const finishRecording = useCallback(() => {
    if (statusRef.current === 'idle') return;
    const finalMs = getActiveElapsedMs();
    accumulatedMsRef.current = finalMs;
    segmentStartMsRef.current = null;
    lastFixRef.current = null;
    statusRef.current = 'finished';
    stopWatch();

    const finalSec = Math.floor(finalMs / 1000);
    setSession((prev) => ({
      ...prev,
      status: 'finished',
      speedKmh: 0,
      elapsedSeconds: finalSec,
      avgSpeedKmh: finalSec > 0 ? (prev.distanceMeters / 1000) / (finalSec / 3600) : 0,
      error: null,
    }));
    showToast('Exploración finalizada · Puedes guardarla o exportarla a GPX');
  }, [getActiveElapsedMs, showToast, stopWatch]);

  const clearExploration = useCallback(() => {
    accumulatedMsRef.current = 0;
    segmentStartMsRef.current = null;
    lastFixRef.current = null;
    lastSpeedUpdateMsRef.current = 0;
    statusRef.current = 'idle';
    stopWatch();
    setFocusedMarker(null);
    setSession(EMPTY_EXPLORATION);
    saveExploreDraft(null);
    showToast('Camino de exploración reiniciado');
  }, [showToast, stopWatch]);

  const addManualPathPoint = useCallback((lat: number, lng: number) => {
    const coord: [number, number] = [lat, lng];
    setSession((prev) => {
      const prevPoint = prev.track.length > 0 ? prev.track[prev.track.length - 1] : null;
      const added = prevPoint
        ? haversineMeters({ lat: prevPoint[0], lng: prevPoint[1] }, { lat, lng })
        : 0;
      const nextTrack =
        prev.track.length >= MAX_EXPLORE_TRACK_POINTS
          ? [...prev.track.slice(-(MAX_EXPLORE_TRACK_POINTS - 1)), coord]
          : [...prev.track, coord];

      return {
        ...prev,
        track: nextTrack,
        distanceMeters: prev.distanceMeters + added,
      };
    });
  }, []);

  const undoLastPathPoint = useCallback(() => {
    setSession((prev) => {
      if (prev.track.length === 0) return prev;
      const nextTrack = prev.track.slice(0, -1);
      const nextDist = computePolylineLengthMeters(nextTrack);
      return {
        ...prev,
        track: nextTrack,
        distanceMeters: nextDist,
      };
    });
  }, []);

  const addMarkerAt = useCallback(
    (
      lat: number,
      lng: number,
      options?: { name?: string; note?: string; category?: ExploreMarkerCategory }
    ) => {
      const markerId = createId('exp-mk');
      const category = options?.category ?? selectedCategory;
      const customName = options?.name?.trim();
      const customNote = options?.note?.trim() || undefined;
      const currentCount = sessionRef.current.markers.length + 1;
      const fallbackName = customName || `Punto #${currentCount}`;

      const newMarker: ExploreMarker = {
        id: markerId,
        lat,
        lng,
        name: fallbackName,
        note: customNote,
        category,
        createdAt: new Date().toISOString(),
        distanceFromStartMeters: Math.round(sessionRef.current.distanceMeters),
      };

      setSession((prev) => {
        // Also seed track if empty so marker connects to path
        const nextTrack = prev.track.length === 0 ? [[lat, lng] as [number, number]] : prev.track;
        return {
          ...prev,
          track: nextTrack,
          markers: [...prev.markers, newMarker],
        };
      });

      showToast(`Punto marcado: ${fallbackName}`);

      // Enrich unnamed markers with reverse-geocoded place name
      if (!customName) {
        void reverseGeocode(lat, lng)
          .then((place) => {
            const resolved = place.shortName || place.label;
            if (!resolved) return;
            setSession((prev) => ({
              ...prev,
              markers: prev.markers.map((m) =>
                m.id === markerId && m.name === fallbackName ? { ...m, name: resolved } : m
              ),
            }));
          })
          .catch(() => {
            // Keep default label
          });
      }
    },
    [selectedCategory, showToast]
  );

  const markCurrentPoint = useCallback(
    (options?: { name?: string; note?: string; category?: ExploreMarkerCategory }) => {
      const curr = sessionRef.current;
      if (curr.currentPosition) {
        addMarkerAt(curr.currentPosition.lat, curr.currentPosition.lng, options);
        return;
      }

      if (curr.track.length > 0) {
        const last = curr.track[curr.track.length - 1];
        addMarkerAt(last[0], last[1], options);
        return;
      }

      if (!navigator.geolocation) {
        showToast('Activa el GPS o toca el mapa para marcar un punto');
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          setSession((prev) => ({
            ...prev,
            currentPosition: { lat: latitude, lng: longitude },
            accuracyMeters: Number.isFinite(pos.coords.accuracy)
              ? Math.round(pos.coords.accuracy)
              : prev.accuracyMeters,
          }));
          addMarkerAt(latitude, longitude, options);
        },
        () => {
          showToast('No se pudo obtener tu GPS. Toca el mapa para marcar un punto.');
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    },
    [addMarkerAt, showToast]
  );

  const handleExploreMapClick = useCallback(
    (lat: number, lng: number) => {
      if (tapAction === 'path') {
        addManualPathPoint(lat, lng);
      } else if (tapAction === 'marker') {
        addMarkerAt(lat, lng);
      }
    },
    [tapAction, addManualPathPoint, addMarkerAt]
  );

  const removeMarker = useCallback(
    (markerId: string) => {
      setSession((prev) => ({
        ...prev,
        markers: prev.markers.filter((m) => m.id !== markerId),
      }));
      setFocusedMarker((curr) => (curr?.id === markerId ? null : curr));
      showToast('Marcador eliminado');
    },
    [showToast]
  );

  const clearFocusedMarker = useCallback(() => {
    setFocusedMarker(null);
  }, []);

  const saveCurrentExploration = useCallback(
    (rawName: string) => {
      const curr = sessionRef.current;
      if (curr.track.length < 2 && curr.markers.length === 0) {
        showToast('Marca al menos un tramo o punto antes de guardar');
        return;
      }

      const defaultName = `Exploración ${new Date().toLocaleDateString('es-CO', {
        day: 'numeric',
        month: 'short',
      })}`;
      const newSaved: SavedExploration = {
        id: createId('exp'),
        name: rawName.trim() || defaultName,
        createdAt: new Date().toISOString(),
        distanceMeters: curr.distanceMeters,
        elapsedSeconds: curr.elapsedSeconds,
        maxSpeedKmh: curr.maxSpeedKmh,
        avgSpeedKmh: curr.avgSpeedKmh,
        track: curr.track,
        markers: curr.markers,
      };

      setSavedExplorations((prev) => [newSaved, ...prev.slice(0, 29)]);
      showToast(`Exploración guardada: ${newSaved.name}`);
    },
    [showToast]
  );

  const loadSavedExploration = useCallback(
    (item: SavedExploration) => {
      stopWatch();
      statusRef.current = 'idle';
      accumulatedMsRef.current = item.elapsedSeconds * 1000;
      segmentStartMsRef.current = null;
      lastFixRef.current = null;

      setSession({
        ...EMPTY_EXPLORATION,
        status: 'idle',
        distanceMeters: item.distanceMeters,
        elapsedSeconds: item.elapsedSeconds,
        maxSpeedKmh: item.maxSpeedKmh,
        avgSpeedKmh: item.avgSpeedKmh,
        track: item.track,
        markers: item.markers,
      });
      setFocusedMarker(null);
      setFitTrigger((n) => n + 1);
      showToast(`Exploración cargada: ${item.name}`);
    },
    [showToast, stopWatch]
  );

  const deleteSavedExploration = useCallback(
    (id: string) => {
      setSavedExplorations((prev) => prev.filter((item) => item.id !== id));
      showToast('Exploración eliminada');
    },
    [showToast]
  );

  const exportGpx = useCallback(
    (name?: string) => {
      const curr = sessionRef.current;
      if (curr.track.length < 2 && curr.markers.length === 0) {
        showToast('No hay recorrido marcado para exportar');
        return;
      }
      downloadExplorationGpx(
        curr.track,
        curr.markers,
        name?.trim() || 'Exploración RutaLibre'
      );
      showToast('Archivo GPX de exploración descargado');
    },
    [showToast]
  );

  const triggerFit = useCallback(() => {
    setFitTrigger((n) => n + 1);
  }, []);

  const toggleFollow = useCallback(() => {
    setFollowUser((prev) => !prev);
  }, []);

  // Cleanup GPS watch & timers on unmount
  useEffect(() => {
    return () => {
      stopWatch();
    };
  }, [stopWatch]);

  return useMemo(
    () => ({
      session,
      followUser,
      setFollowUser,
      toggleFollow,
      tapAction,
      setTapAction,
      selectedCategory,
      setSelectedCategory,
      focusedMarker,
      setFocusedMarker,
      clearFocusedMarker,
      savedExplorations,
      fitTrigger,
      triggerFit,
      startRecording,
      pauseRecording,
      resumeRecording,
      finishRecording,
      clearExploration,
      addManualPathPoint,
      undoLastPathPoint,
      addMarkerAt,
      markCurrentPoint,
      handleExploreMapClick,
      removeMarker,
      saveCurrentExploration,
      loadSavedExploration,
      deleteSavedExploration,
      exportGpx,
    }),
    [
      session,
      followUser,
      toggleFollow,
      tapAction,
      selectedCategory,
      focusedMarker,
      clearFocusedMarker,
      savedExplorations,
      fitTrigger,
      triggerFit,
      startRecording,
      pauseRecording,
      resumeRecording,
      finishRecording,
      clearExploration,
      addManualPathPoint,
      undoLastPathPoint,
      addMarkerAt,
      markCurrentPoint,
      handleExploreMapClick,
      removeMarker,
      saveCurrentExploration,
      loadSavedExploration,
      deleteSavedExploration,
      exportGpx,
    ]
  );
}
