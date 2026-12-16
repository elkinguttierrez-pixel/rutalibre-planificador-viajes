import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LatLng, LiveTripStatus, OffRouteState, RouteOption } from '../types';
import { distanceToPolylineMeters } from '../utils/geo';

export const OFF_ROUTE_ALERT_DELAY_SECONDS = 60;
const OFF_ROUTE_BASE_THRESHOLD_METERS = 85;
const MAX_USABLE_ACCURACY_METERS = 150;
const AUDIO_REMINDER_INTERVAL_MS = 60_000;
const AUTO_REROUTE_COOLDOWN_MS = 20_000;
const AUTO_REROUTE_NOTICE_MS = 16_000;

const INITIAL_OFF_ROUTE: OffRouteState = {
  isOffRoute: false,
  isAlertActive: false,
  offRouteSeconds: 0,
  distanceFromRouteMeters: null,
  autoRerouteEnabled: true,
  lastAutoRerouteAt: null,
  lastAutoRerouteDistanceMeters: null,
  muted: false,
  dismissed: false,
};

function playOffRouteChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + startOffset);

      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playTone(880, 0, 0.16);
    playTone(660, 0.2, 0.22);

    window.setTimeout(() => {
      void ctx.close().catch(() => {
        // Ignore AudioContext close errors
      });
    }, 650);
  } catch {
    // Ignore autoplay or Web Audio restrictions
  }
}

function vibrateAlert(): void {
  try {
    if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([220, 120, 220]);
    }
  } catch {
    // Ignore vibrate errors
  }
}

export function useOffRouteAlert(
  tripStatus: LiveTripStatus,
  currentPosition: LatLng | null,
  accuracyMeters: number | null,
  activeRoute: RouteOption | undefined,
  showToast: (message: string) => void,
  onAutoStartNewRoute?: (position: LatLng) => boolean,
  enabled = true
) {
  const [offRoute, setOffRoute] = useState<OffRouteState>(INITIAL_OFF_ROUTE);

  const offRouteSinceMsRef = useRef<number | null>(null);
  const alertTriggeredRef = useRef(false);
  const lastAudioAtMsRef = useRef(0);
  const lastAutoRerouteMsRef = useRef(0);
  const lastDistanceRef = useRef<number | null>(null);

  const mutedRef = useRef(false);
  mutedRef.current = offRoute.muted;

  const autoRerouteEnabledRef = useRef(true);
  autoRerouteEnabledRef.current = offRoute.autoRerouteEnabled;

  const currentPositionRef = useRef<LatLng | null>(currentPosition);
  currentPositionRef.current = currentPosition;

  const onAutoStartNewRouteRef = useRef(onAutoStartNewRoute);
  onAutoStartNewRouteRef.current = onAutoStartNewRoute;

  const resetTracking = useCallback((preserveAutoNotice = false) => {
    offRouteSinceMsRef.current = null;
    alertTriggeredRef.current = false;
    lastAudioAtMsRef.current = 0;
    lastDistanceRef.current = null;
    setOffRoute((prev) => ({
      ...INITIAL_OFF_ROUTE,
      muted: prev.muted,
      autoRerouteEnabled: prev.autoRerouteEnabled,
      lastAutoRerouteAt: preserveAutoNotice ? prev.lastAutoRerouteAt : null,
      lastAutoRerouteDistanceMeters: preserveAutoNotice
        ? prev.lastAutoRerouteDistanceMeters
        : null,
    }));
  }, []);

  // Auto-hide the "Nuevo recorrido iniciado" confirmation banner after a short window
  useEffect(() => {
    if (!offRoute.lastAutoRerouteAt) return;
    const timer = window.setTimeout(() => {
      setOffRoute((prev) =>
        prev.lastAutoRerouteAt === offRoute.lastAutoRerouteAt
          ? { ...prev, lastAutoRerouteAt: null, lastAutoRerouteDistanceMeters: null }
          : prev
      );
    }, AUTO_REROUTE_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [offRoute.lastAutoRerouteAt]);

  // Evaluate distance from planned route whenever GPS position, route, or trip status changes
  useEffect(() => {
    if (
      !enabled ||
      tripStatus !== 'running' ||
      !activeRoute ||
      activeRoute.geometry.length < 2 ||
      !currentPosition
    ) {
      // Preserve confirmation banner briefly if a reroute just cleared the old route while recalculating
      const justRerouted =
        tripStatus === 'running' &&
        lastAutoRerouteMsRef.current > 0 &&
        Date.now() - lastAutoRerouteMsRef.current < AUTO_REROUTE_NOTICE_MS;
      resetTracking(justRerouted);
      return;
    }

    if (accuracyMeters !== null && accuracyMeters > MAX_USABLE_ACCURACY_METERS) {
      return;
    }

    const distMeters = distanceToPolylineMeters(currentPosition, activeRoute.geometry);
    if (!Number.isFinite(distMeters)) return;

    const roundedDist = Math.round(distMeters);
    lastDistanceRef.current = roundedDist;

    const enterThreshold = Math.max(
      OFF_ROUTE_BASE_THRESHOLD_METERS,
      (accuracyMeters ?? 20) + 45
    );
    const exitThreshold = Math.min(
      enterThreshold * 0.75,
      Math.max(60, (accuracyMeters ?? 20) + 25)
    );

    const currentlyOffRoute = offRouteSinceMsRef.current !== null;

    if (!currentlyOffRoute) {
      if (distMeters > enterThreshold) {
        // Avoid re-starting off-route countdown during the short window while the newly requested route is still loading
        if (
          lastAutoRerouteMsRef.current > 0 &&
          Date.now() - lastAutoRerouteMsRef.current < 8_000
        ) {
          return;
        }
        offRouteSinceMsRef.current = Date.now();
        alertTriggeredRef.current = false;
        lastAudioAtMsRef.current = 0;
        setOffRoute((prev) => ({
          ...prev,
          isOffRoute: true,
          isAlertActive: false,
          offRouteSeconds: 0,
          distanceFromRouteMeters: roundedDist,
          dismissed: false,
        }));
      } else {
        setOffRoute((prev) =>
          prev.distanceFromRouteMeters === roundedDist
            ? prev
            : { ...prev, distanceFromRouteMeters: roundedDist }
        );
      }
      return;
    }

    // Currently off-route: check if driver returned onto the route corridor
    if (distMeters <= exitThreshold) {
      const hadAlert = alertTriggeredRef.current;
      offRouteSinceMsRef.current = null;
      alertTriggeredRef.current = false;
      lastAudioAtMsRef.current = 0;
      setOffRoute((prev) => ({
        ...prev,
        isOffRoute: false,
        isAlertActive: false,
        offRouteSeconds: 0,
        distanceFromRouteMeters: roundedDist,
        dismissed: false,
      }));
      if (hadAlert) {
        showToast('Volviste a la ruta planificada');
      }
      return;
    }

    // Still off-route: refresh distance and elapsed off-route seconds
    const elapsedSec = Math.max(
      0,
      Math.floor((Date.now() - offRouteSinceMsRef.current!) / 1000)
    );
    setOffRoute((prev) => ({
      ...prev,
      isOffRoute: true,
      offRouteSeconds: elapsedSec,
      isAlertActive: elapsedSec >= OFF_ROUTE_ALERT_DELAY_SECONDS,
      distanceFromRouteMeters: roundedDist,
    }));
  }, [enabled, tripStatus, currentPosition, accuracyMeters, activeRoute, resetTracking, showToast]);

  // Tick every second while off-route so the 1-minute threshold triggers promptly even when stationary
  useEffect(() => {
    if (!enabled || tripStatus !== 'running' || !offRoute.isOffRoute) return;

    const timerId = window.setInterval(() => {
      const startedAt = offRouteSinceMsRef.current;
      if (startedAt === null) return;

      const now = Date.now();
      const elapsedSec = Math.max(0, Math.floor((now - startedAt) / 1000));
      const shouldAlert = elapsedSec >= OFF_ROUTE_ALERT_DELAY_SECONDS;

      if (shouldAlert && !alertTriggeredRef.current) {
        alertTriggeredRef.current = true;
        lastAudioAtMsRef.current = now;
        if (!mutedRef.current) {
          playOffRouteChime();
          vibrateAlert();
        }

        const pos = currentPositionRef.current;
        const canAutoReroute =
          autoRerouteEnabledRef.current &&
          Boolean(pos) &&
          Boolean(onAutoStartNewRouteRef.current) &&
          now - lastAutoRerouteMsRef.current >= AUTO_REROUTE_COOLDOWN_MS;

        if (canAutoReroute && pos && onAutoStartNewRouteRef.current) {
          const started = onAutoStartNewRouteRef.current(pos);
          if (started) {
            const distSnapshot = lastDistanceRef.current;
            lastAutoRerouteMsRef.current = now;
            offRouteSinceMsRef.current = null;
            alertTriggeredRef.current = false;
            setOffRoute((prev) => ({
              ...prev,
              isOffRoute: false,
              isAlertActive: false,
              offRouteSeconds: 0,
              lastAutoRerouteAt: now,
              lastAutoRerouteDistanceMeters: distSnapshot,
              dismissed: false,
            }));
            return;
          }
        }

        showToast('¡Fuera de rumbo! Llevas más de 1 min fuera de la ruta');
      } else if (
        shouldAlert &&
        alertTriggeredRef.current &&
        !mutedRef.current &&
        now - lastAudioAtMsRef.current >= AUDIO_REMINDER_INTERVAL_MS
      ) {
        lastAudioAtMsRef.current = now;
        playOffRouteChime();
        vibrateAlert();
      }

      setOffRoute((prev) => {
        if (!prev.isOffRoute) return prev;
        if (prev.offRouteSeconds === elapsedSec && prev.isAlertActive === shouldAlert) {
          return prev;
        }
        return {
          ...prev,
          offRouteSeconds: elapsedSec,
          isAlertActive: shouldAlert,
        };
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [enabled, tripStatus, offRoute.isOffRoute, showToast]);

  const toggleMute = useCallback(() => {
    setOffRoute((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const toggleAutoReroute = useCallback(() => {
    setOffRoute((prev) => ({
      ...prev,
      autoRerouteEnabled: !prev.autoRerouteEnabled,
    }));
  }, []);

  const dismissBanner = useCallback(() => {
    setOffRoute((prev) => ({
      ...prev,
      dismissed: true,
      lastAutoRerouteAt: null,
      lastAutoRerouteDistanceMeters: null,
    }));
  }, []);

  const markManualNewRouteStarted = useCallback(() => {
    const now = Date.now();
    const distSnapshot = lastDistanceRef.current;
    lastAutoRerouteMsRef.current = now;
    offRouteSinceMsRef.current = null;
    alertTriggeredRef.current = false;
    lastAudioAtMsRef.current = 0;
    setOffRoute((prev) => ({
      ...prev,
      isOffRoute: false,
      isAlertActive: false,
      offRouteSeconds: 0,
      lastAutoRerouteAt: now,
      lastAutoRerouteDistanceMeters: distSnapshot,
      dismissed: false,
    }));
  }, []);

  return useMemo(
    () => ({
      offRoute,
      toggleMute,
      toggleAutoReroute,
      dismissBanner,
      resetOffRoute: resetTracking,
      markManualNewRouteStarted,
    }),
    [
      offRoute,
      toggleMute,
      toggleAutoReroute,
      dismissBanner,
      resetTracking,
      markManualNewRouteStarted,
    ]
  );
}
