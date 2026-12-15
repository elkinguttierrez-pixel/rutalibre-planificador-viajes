import { useCallback, useEffect, useRef, useState } from 'react';
import { LatLng, LiveTripSnapshot, LiveTripStatus } from '../types';
import { haversineMeters } from '../utils/geo';

interface LastFix {
  point: LatLng;
  timestamp: number;
}

const INITIAL_TRIP: LiveTripSnapshot = {
  status: 'idle',
  speedKmh: 0,
  avgSpeedKmh: 0,
  maxSpeedKmh: 0,
  elapsedSeconds: 0,
  distanceMeters: 0,
  accuracyMeters: null,
  currentPosition: null,
  track: [],
  error: null,
};

const MAX_ACCURACY_METERS = 80;
const MAX_REALISTIC_SPEED_KMH = 260;
const STALE_SPEED_MS = 7500;
const MAX_TRACK_POINTS = 2500;

export function useLiveTrip(showToast: (message: string) => void) {
  const [trip, setTrip] = useState<LiveTripSnapshot>(INITIAL_TRIP);
  const [followUser, setFollowUser] = useState(true);

  const statusRef = useRef<LiveTripStatus>('idle');
  const watchIdRef = useRef<number | null>(null);
  const timerIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const accumulatedMsRef = useRef(0);
  const segmentStartMsRef = useRef<number | null>(null);
  const lastFixRef = useRef<LastFix | null>(null);
  const lastSpeedUpdateMsRef = useRef<number>(0);

  const getActiveElapsedMs = useCallback(() => {
    if (segmentStartMsRef.current === null) {
      return accumulatedMsRef.current;
    }
    return accumulatedMsRef.current + (Date.now() - segmentStartMsRef.current);
  }, []);

  const releaseWakeLock = useCallback(() => {
    const current = wakeLockRef.current;
    wakeLockRef.current = null;
    if (current) {
      void current.release().catch(() => {
        // Ignore release errors
      });
    }
  }, []);

  const requestWakeLock = useCallback(() => {
    if (!('wakeLock' in navigator) || !navigator.wakeLock) return;
    void navigator.wakeLock
      .request('screen')
      .then((sentinel) => {
        wakeLockRef.current = sentinel;
      })
      .catch(() => {
        // Wake Lock may be unavailable on desktop or battery saver
      });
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
    releaseWakeLock();
  }, [releaseWakeLock]);

  const startWatchAndTimer = useCallback(() => {
    if (!navigator.geolocation) {
      setTrip((prev) => ({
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
        if (statusRef.current !== 'running') return;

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
          const minMoveMeters = Math.max(4, Math.min(accuracy * 0.45, 22));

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
            ? computedSpeedKmh < 1.5
              ? 0
              : Math.min(computedSpeedKmh, MAX_REALISTIC_SPEED_KMH)
            : null;

        if (sanitizedSpeed !== null) {
          lastSpeedUpdateMsRef.current = now;
        }

        const elapsedSec = Math.max(0, Math.floor(getActiveElapsedMs() / 1000));

        setTrip((prev) => {
          const nextDistance = prev.distanceMeters + addedMeters;
          const nextSpeed = sanitizedSpeed !== null ? sanitizedSpeed : prev.speedKmh;
          const nextMax = Math.max(prev.maxSpeedKmh, nextSpeed);
          const nextAvg = elapsedSec > 0 ? (nextDistance / 1000) / (elapsedSec / 3600) : 0;

          let nextTrack = prev.track;
          if (appendToTrack) {
            const coord: [number, number] = [nextPoint.lat, nextPoint.lng];
            nextTrack =
              prev.track.length >= MAX_TRACK_POINTS
                ? [...prev.track.slice(-(MAX_TRACK_POINTS - 1)), coord]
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
        if (statusRef.current !== 'running') return;
        let msg = 'Esperando señal GPS...';
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          msg = 'Permiso de ubicación denegado. Habilita el GPS en tu navegador para medir velocidad y km.';
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          msg = 'Señal GPS no disponible en este momento. Buscando satélites...';
        } else if (geoErr.code === geoErr.TIMEOUT) {
          msg = 'Buscando señal GPS precisa...';
        }
        setTrip((prev) => ({ ...prev, error: msg }));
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
      if (statusRef.current !== 'running') return;
      const elapsedSec = Math.max(0, Math.floor(getActiveElapsedMs() / 1000));
      const speedIsStale =
        lastSpeedUpdateMsRef.current > 0 &&
        Date.now() - lastSpeedUpdateMsRef.current > STALE_SPEED_MS;

      setTrip((prev) => {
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

    requestWakeLock();
  }, [getActiveElapsedMs, requestWakeLock, showToast]);

  const startTrip = useCallback(() => {
    if (!navigator.geolocation) {
      showToast('Tu navegador no soporta geolocalización GPS');
      return;
    }

    accumulatedMsRef.current = 0;
    segmentStartMsRef.current = Date.now();
    lastFixRef.current = null;
    lastSpeedUpdateMsRef.current = 0;
    statusRef.current = 'running';
    setFollowUser(true);

    setTrip({
      ...INITIAL_TRIP,
      status: 'running',
    });

    startWatchAndTimer();
    showToast('Viaje iniciado · Midiendo velocidad, tiempo y km');
  }, [showToast, startWatchAndTimer]);

  const pauseTrip = useCallback(() => {
    if (statusRef.current !== 'running') return;
    accumulatedMsRef.current = getActiveElapsedMs();
    segmentStartMsRef.current = null;
    lastFixRef.current = null;
    statusRef.current = 'paused';
    stopWatch();

    setTrip((prev) => ({
      ...prev,
      status: 'paused',
      speedKmh: 0,
      elapsedSeconds: Math.floor(accumulatedMsRef.current / 1000),
    }));
    showToast('Viaje en pausa');
  }, [getActiveElapsedMs, showToast, stopWatch]);

  const resumeTrip = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    segmentStartMsRef.current = Date.now();
    lastFixRef.current = null;
    lastSpeedUpdateMsRef.current = 0;
    statusRef.current = 'running';

    setTrip((prev) => ({
      ...prev,
      status: 'running',
      error: null,
    }));

    startWatchAndTimer();
    showToast('Viaje reanudado');
  }, [showToast, startWatchAndTimer]);

  const finishTrip = useCallback(() => {
    if (statusRef.current === 'idle') return;
    const finalMs = getActiveElapsedMs();
    accumulatedMsRef.current = finalMs;
    segmentStartMsRef.current = null;
    lastFixRef.current = null;
    statusRef.current = 'finished';
    stopWatch();

    const finalSec = Math.floor(finalMs / 1000);
    setTrip((prev) => ({
      ...prev,
      status: 'finished',
      speedKmh: 0,
      elapsedSeconds: finalSec,
      avgSpeedKmh: finalSec > 0 ? (prev.distanceMeters / 1000) / (finalSec / 3600) : 0,
      error: null,
    }));
    showToast('Viaje finalizado · Resumen guardado en pantalla');
  }, [getActiveElapsedMs, showToast, stopWatch]);

  const resetTrip = useCallback(() => {
    accumulatedMsRef.current = 0;
    segmentStartMsRef.current = null;
    lastFixRef.current = null;
    lastSpeedUpdateMsRef.current = 0;
    statusRef.current = 'idle';
    stopWatch();
    setTrip(INITIAL_TRIP);
  }, [stopWatch]);

  const restartTripFromPosition = useCallback((pos: LatLng) => {
    const now = Date.now();
    accumulatedMsRef.current = 0;
    segmentStartMsRef.current = now;
    lastFixRef.current = { point: pos, timestamp: now };
    lastSpeedUpdateMsRef.current = now;
    setFollowUser(true);

    setTrip((prev) => ({
      ...prev,
      status: statusRef.current === 'running' ? 'running' : prev.status,
      elapsedSeconds: 0,
      distanceMeters: 0,
      avgSpeedKmh: 0,
      maxSpeedKmh: prev.speedKmh,
      currentPosition: pos,
      track: [[pos.lat, pos.lng]],
      error: null,
    }));
  }, []);

  // Re-acquire screen wake lock when user returns to the tab while driving
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && statusRef.current === 'running') {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [requestWakeLock]);

  // Cleanup GPS watch & timers on unmount
  useEffect(() => {
    return () => {
      stopWatch();
    };
  }, [stopWatch]);

  return {
    trip,
    followUser,
    setFollowUser,
    startTrip,
    pauseTrip,
    resumeTrip,
    finishTrip,
    resetTrip,
    restartTripFromPosition,
  };
}
