import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatDistanceForSpeech,
  formatDurationForSpeech,
  formatInstructionForSpeech,
  isSpeechSynthesisSupported,
  lowerFirstForClause,
  speakText,
  stopSpeech,
} from '../services/voice';
import {
  LatLng,
  LiveTripStatus,
  OffRouteState,
  RouteOption,
  RouteStep,
  VoiceNavigationState,
} from '../types';
import { haversineMeters } from '../utils/geo';
import { loadVoiceGuidanceEnabled, saveVoiceGuidanceEnabled } from '../utils/storage';

type AnnouncementTier = 'far' | 'near' | 'now';

const MAX_USABLE_GPS_ACCURACY_METERS = 150;
const STEP_PASS_MIN_PROXIMITY_METERS = 48;
const STEP_PASS_RECEDE_METERS = 30;
const LOOKAHEAD_STEPS = 5;

export interface UseVoiceNavigationOptions {
  enabledMode: boolean; // true only in 'route' mode
  tripStatus: LiveTripStatus;
  currentPosition: LatLng | null;
  accuracyMeters: number | null;
  speedKmh: number;
  activeRoute: RouteOption | undefined;
  destinationName?: string;
  offRoute: OffRouteState;
  onFocusStep?: (step: RouteStep) => void;
  showToast: (message: string) => void;
}

export function useVoiceNavigation({
  enabledMode,
  tripStatus,
  currentPosition,
  accuracyMeters,
  speedKmh,
  activeRoute,
  destinationName,
  offRoute,
  onFocusStep,
  showToast,
}: UseVoiceNavigationOptions) {
  const supported = useMemo(() => isSpeechSynthesisSupported(), []);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() =>
    supported ? loadVoiceGuidanceEnabled() : false
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isReadingAll, setIsReadingAll] = useState(false);
  const [speakingStepId, setSpeakingStepId] = useState<string | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [distanceToManeuverMeters, setDistanceToManeuverMeters] = useState<number | null>(null);

  const steps = useMemo<RouteStep[]>(() => {
    if (!activeRoute) return [];
    return activeRoute.legs.flatMap((leg) => leg.steps);
  }, [activeRoute]);

  const routeSignature = useMemo(() => {
    if (!activeRoute || steps.length === 0) return '';
    const first = steps[0].location;
    const last = steps[steps.length - 1].location;
    return `${activeRoute.id}|${Math.round(activeRoute.distance)}|${steps.length}|${first.lat.toFixed(4)},${first.lng.toFixed(4)}|${last.lat.toFixed(4)},${last.lng.toFixed(4)}`;
  }, [activeRoute, steps]);

  // Refs to keep GPS & speech callbacks consistent without recreating effects
  const voiceEnabledRef = useRef(voiceEnabled);
  voiceEnabledRef.current = voiceEnabled;

  const isReadingAllRef = useRef(isReadingAll);
  isReadingAllRef.current = isReadingAll;

  const readAllTokenRef = useRef(0);
  const stepIndexRef = useRef(0);
  const minDistForStepRef = useRef<number>(Infinity);
  const spokenTiersRef = useRef<Map<string, Set<AnnouncementTier>>>(new Map());
  const prevRouteSigRef = useRef<string>('');
  const prevAlertActiveRef = useRef(false);
  const prevIsOffRouteRef = useRef(false);
  const hadAlertBeforeReturnRef = useRef(false);
  const prevAutoRerouteAtRef = useRef<number | null>(null);

  const onFocusStepRef = useRef(onFocusStep);
  onFocusStepRef.current = onFocusStep;

  const stopAllVoice = useCallback(() => {
    readAllTokenRef.current += 1;
    isReadingAllRef.current = false;
    setIsReadingAll(false);
    setIsSpeaking(false);
    setSpeakingStepId(null);
    stopSpeech();
  }, []);

  const speakNow = useCallback(
    (phrase: string, stepId: string | null = null) => {
      if (!supported) return false;
      readAllTokenRef.current += 1;
      isReadingAllRef.current = false;
      setIsReadingAll(false);

      return speakText(phrase, {
        interrupt: true,
        onStart: () => {
          setIsSpeaking(true);
          setSpeakingStepId(stepId);
        },
        onEnd: () => {
          setIsSpeaking(false);
          setSpeakingStepId(null);
        },
        onError: () => {
          setIsSpeaking(false);
          setSpeakingStepId(null);
        },
      });
    },
    [supported]
  );

  // Persist voice preference
  useEffect(() => {
    if (supported) {
      saveVoiceGuidanceEnabled(voiceEnabled);
    }
  }, [supported, voiceEnabled]);

  // Stop speech when leaving route mode or pausing/finishing live trip
  useEffect(() => {
    if (!enabledMode) {
      stopAllVoice();
    }
  }, [enabledMode, stopAllVoice]);

  useEffect(() => {
    if (tripStatus === 'paused' || tripStatus === 'finished') {
      stopAllVoice();
    }
  }, [tripStatus, stopAllVoice]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  // Reset step progression when the active route changes
  useEffect(() => {
    const initialIdx = steps.length > 1 ? 1 : 0;
    const prevSig = prevRouteSigRef.current;
    prevRouteSigRef.current = routeSignature;

    stepIndexRef.current = initialIdx;
    minDistForStepRef.current = Infinity;
    spokenTiersRef.current = new Map();
    setCurrentStepIndex(initialIdx);
    setDistanceToManeuverMeters(null);

    if (isReadingAllRef.current) {
      stopAllVoice();
    }

    // If a new route arrived while live trip is actively running (e.g. after reroute), announce it
    if (
      prevSig &&
      routeSignature &&
      prevSig !== routeSignature &&
      enabledMode &&
      tripStatus === 'running' &&
      voiceEnabledRef.current &&
      steps.length > 0
    ) {
      const first = steps[0];
      const next = steps[1];
      const firstText = formatInstructionForSpeech(first.instruction);
      const phrase =
        next && first.distance > 0
          ? `Nueva ruta calculada. ${firstText}. En ${formatDistanceForSpeech(first.distance)}, ${lowerFirstForClause(formatInstructionForSpeech(next.instruction))}.`
          : `Nueva ruta calculada. ${firstText}.`;
      speakNow(phrase, (next ?? first).id);
    }
  }, [routeSignature, steps, enabledMode, tripStatus, speakNow, stopAllVoice]);

  // Announce off-route alerts, automatic reroutes, and return to route
  useEffect(() => {
    const canSpeakAlerts =
      enabledMode &&
      tripStatus === 'running' &&
      voiceEnabledRef.current &&
      supported &&
      !offRoute.muted;

    if (offRoute.isAlertActive && !prevAlertActiveRef.current) {
      hadAlertBeforeReturnRef.current = true;
      if (canSpeakAlerts) {
        speakNow('Atención, te encuentras fuera de la ruta planificada.');
      }
    }

    if (
      offRoute.lastAutoRerouteAt !== null &&
      offRoute.lastAutoRerouteAt !== prevAutoRerouteAtRef.current
    ) {
      hadAlertBeforeReturnRef.current = false;
      if (canSpeakAlerts) {
        const dest = destinationName ? ` hacia ${destinationName}` : '';
        speakNow(`Iniciando nuevo recorrido${dest} desde tu ubicación actual.`);
      }
    }

    if (prevIsOffRouteRef.current && !offRoute.isOffRoute && hadAlertBeforeReturnRef.current) {
      hadAlertBeforeReturnRef.current = false;
      if (canSpeakAlerts) {
        speakNow('Has vuelto a la ruta planificada.');
      }
    }

    prevAlertActiveRef.current = offRoute.isAlertActive;
    prevIsOffRouteRef.current = offRoute.isOffRoute;
    prevAutoRerouteAtRef.current = offRoute.lastAutoRerouteAt;
  }, [
    enabledMode,
    tripStatus,
    supported,
    offRoute.isAlertActive,
    offRoute.isOffRoute,
    offRoute.lastAutoRerouteAt,
    offRoute.muted,
    destinationName,
    speakNow,
  ]);

  // Core GPS Turn-by-Turn Tracking & Automatic Voice Announcements
  useEffect(() => {
    if (!enabledMode || tripStatus !== 'running' || steps.length === 0 || !currentPosition) {
      if (tripStatus !== 'running') {
        setDistanceToManeuverMeters(null);
      }
      return;
    }

    if (accuracyMeters !== null && accuracyMeters > MAX_USABLE_GPS_ACCURACY_METERS) {
      return;
    }

    let idx = Math.min(stepIndexRef.current, steps.length - 1);
    let targetStep = steps[idx];
    let dist = haversineMeters(currentPosition, targetStep.location);

    // If on-route and GPS jumped ahead near a subsequent maneuver, catch up smoothly
    if (!offRoute.isOffRoute && idx < steps.length - 1 && dist > 140) {
      const limit = Math.min(steps.length - 1, idx + LOOKAHEAD_STEPS);
      for (let j = idx + 1; j <= limit; j++) {
        const candidateDist = haversineMeters(currentPosition, steps[j].location);
        if (candidateDist < 55) {
          idx = j;
          targetStep = steps[idx];
          dist = candidateDist;
          minDistForStepRef.current = candidateDist;
          break;
        }
      }
    }

    if (dist < minDistForStepRef.current) {
      minDistForStepRef.current = dist;
    }

    // Detect when the driver has passed the current maneuver location and advance
    let justAdvanced = false;
    if (
      idx < steps.length - 1 &&
      minDistForStepRef.current <= STEP_PASS_MIN_PROXIMITY_METERS &&
      dist > minDistForStepRef.current + STEP_PASS_RECEDE_METERS
    ) {
      idx += 1;
      targetStep = steps[idx];
      dist = haversineMeters(currentPosition, targetStep.location);
      minDistForStepRef.current = dist;
      justAdvanced = true;
    }

    if (idx !== stepIndexRef.current) {
      stepIndexRef.current = idx;
      setCurrentStepIndex(idx);
    }

    const roundedDist = Math.round(dist);
    setDistanceToManeuverMeters(roundedDist);

    // Skip automatic turn announcements when muted, off-route, or manually reading full list
    if (!voiceEnabledRef.current || !supported || offRoute.isOffRoute || isReadingAllRef.current) {
      return;
    }

    const spokenSet = spokenTiersRef.current.get(targetStep.id) ?? new Set<AnnouncementTier>();
    spokenTiersRef.current.set(targetStep.id, spokenSet);

    const highSpeed = speedKmh >= 70;
    const farThreshold = highSpeed ? 900 : 500;
    const nearThreshold = highSpeed ? 260 : 160;
    const nowThreshold = highSpeed ? 65 : 42;
    const segmentDistance = idx > 0 ? steps[idx - 1].distance : targetStep.distance;
    const cleanInstruction = formatInstructionForSpeech(targetStep.instruction);

    if (dist <= nowThreshold && !spokenSet.has('now')) {
      spokenSet.add('far');
      spokenSet.add('near');
      spokenSet.add('now');
      const phrase =
        targetStep.maneuverType === 'arrive'
          ? `${cleanInstruction}.`
          : `Ahora, ${lowerFirstForClause(cleanInstruction)}.`;
      speakNow(phrase, targetStep.id);
      return;
    }

    if (dist <= nearThreshold && dist > nowThreshold && !spokenSet.has('near')) {
      spokenSet.add('far');
      spokenSet.add('near');
      const phrase = `En ${formatDistanceForSpeech(dist)}, ${lowerFirstForClause(cleanInstruction)}.`;
      speakNow(phrase, targetStep.id);
      return;
    }

    if (
      dist <= farThreshold &&
      dist > nearThreshold + 50 &&
      segmentDistance >= 350 &&
      !spokenSet.has('far')
    ) {
      spokenSet.add('far');
      const phrase = `En ${formatDistanceForSpeech(dist)}, ${lowerFirstForClause(cleanInstruction)}.`;
      speakNow(phrase, targetStep.id);
      return;
    }

    // After completing a maneuver onto a long stretch (> 1.2 km), briefly preview the upcoming maneuver
    if (justAdvanced && dist > farThreshold && dist >= 1200 && !spokenSet.has('far')) {
      const phrase = `Continúa ${formatDistanceForSpeech(dist)}, luego ${lowerFirstForClause(cleanInstruction)}.`;
      speakNow(phrase, targetStep.id);
    }
  }, [
    enabledMode,
    tripStatus,
    steps,
    currentPosition,
    accuracyMeters,
    speedKmh,
    offRoute.isOffRoute,
    supported,
    speakNow,
  ]);

  const toggleVoice = useCallback(() => {
    if (!supported) {
      showToast('Tu navegador no soporta lectura por voz');
      return;
    }
    setVoiceEnabled((prev) => {
      const next = !prev;
      if (next) {
        // Trigger inside click gesture to unlock audio on mobile browsers
        speakNow('Guía por voz activada.');
        showToast('Guía por voz activada');
      } else {
        stopAllVoice();
        showToast('Guía por voz silenciada');
      }
      return next;
    });
  }, [supported, showToast, speakNow, stopAllVoice]);

  const announceTripStart = useCallback(() => {
    if (!supported || !voiceEnabledRef.current || !enabledMode) return;

    if (steps.length === 0) {
      speakNow('Viaje iniciado. Agrega un destino para escuchar las indicaciones de la ruta.');
      return;
    }

    const first = steps[0];
    const upcoming = steps[1];
    const destText = destinationName ? ` hacia ${destinationName}` : '';
    const firstInstruction = formatInstructionForSpeech(first.instruction);

    let phrase = `Iniciando viaje${destText}. ${firstInstruction}.`;
    if (upcoming) {
      const upcomingText = lowerFirstForClause(formatInstructionForSpeech(upcoming.instruction));
      if (first.distance >= 30) {
        phrase += ` En ${formatDistanceForSpeech(first.distance)}, ${upcomingText}.`;
      } else {
        phrase += ` Luego, ${upcomingText}.`;
      }
    }

    speakNow(phrase, (upcoming ?? first).id);
  }, [supported, enabledMode, steps, destinationName, speakNow]);

  const speakCurrentInstruction = useCallback(() => {
    if (!supported) {
      showToast('Tu navegador no soporta lectura por voz');
      return;
    }
    if (steps.length === 0) {
      showToast('Calcula una ruta primero para escuchar indicaciones');
      return;
    }

    const idx = Math.min(stepIndexRef.current, steps.length - 1);
    const step = steps[idx];
    const clean = formatInstructionForSpeech(step.instruction);
    let phrase: string;

    if (tripStatus === 'running' && distanceToManeuverMeters !== null) {
      if (distanceToManeuverMeters <= 45) {
        phrase =
          step.maneuverType === 'arrive'
            ? `${clean}.`
            : `Ahora, ${lowerFirstForClause(clean)}.`;
      } else {
        phrase = `En ${formatDistanceForSpeech(distanceToManeuverMeters)}, ${lowerFirstForClause(clean)}.`;
      }
    } else if (idx > 0 && steps[idx - 1].distance >= 30) {
      phrase = `En ${formatDistanceForSpeech(steps[idx - 1].distance)}, ${lowerFirstForClause(clean)}.`;
    } else {
      phrase = `${clean}.`;
    }

    onFocusStepRef.current?.(step);
    speakNow(phrase, step.id);
  }, [supported, steps, tripStatus, distanceToManeuverMeters, showToast, speakNow]);

  const speakStep = useCallback(
    (step: RouteStep) => {
      if (!supported) {
        showToast('Tu navegador no soporta lectura por voz');
        return;
      }
      const clean = formatInstructionForSpeech(step.instruction);
      const phrase =
        step.distance >= 30
          ? `${clean}, durante ${formatDistanceForSpeech(step.distance)}.`
          : `${clean}.`;
      onFocusStepRef.current?.(step);
      speakNow(phrase, step.id);
    },
    [supported, showToast, speakNow]
  );

  const startReadingAll = useCallback(() => {
    if (!supported) {
      showToast('Tu navegador no soporta lectura por voz');
      return;
    }
    if (!activeRoute || steps.length === 0) {
      showToast('Calcula una ruta para escuchar las indicaciones');
      return;
    }

    readAllTokenRef.current += 1;
    const token = readAllTokenRef.current;
    isReadingAllRef.current = true;
    setIsReadingAll(true);

    const speakIndex = (idx: number) => {
      if (readAllTokenRef.current !== token || !isReadingAllRef.current) return;

      if (idx >= steps.length) {
        isReadingAllRef.current = false;
        setIsReadingAll(false);
        setIsSpeaking(false);
        setSpeakingStepId(null);
        return;
      }

      const step = steps[idx];
      const clean = formatInstructionForSpeech(step.instruction);
      const phrase =
        step.distance >= 30
          ? `${clean}, durante ${formatDistanceForSpeech(step.distance)}.`
          : `${clean}.`;

      onFocusStepRef.current?.(step);

      speakText(phrase, {
        interrupt: true,
        onStart: () => {
          if (readAllTokenRef.current !== token) return;
          setIsSpeaking(true);
          setSpeakingStepId(step.id);
        },
        onEnd: () => {
          if (readAllTokenRef.current !== token) return;
          speakIndex(idx + 1);
        },
        onError: () => {
          if (readAllTokenRef.current !== token) return;
          isReadingAllRef.current = false;
          setIsReadingAll(false);
          setIsSpeaking(false);
          setSpeakingStepId(null);
        },
      });
    };

    const destText = destinationName ? ` hacia ${destinationName}` : '';
    const intro = `Indicaciones del viaje${destText}. Distancia total ${formatDistanceForSpeech(
      activeRoute.distance
    )}, tiempo estimado ${formatDurationForSpeech(activeRoute.duration)}.`;

    speakText(intro, {
      interrupt: true,
      onStart: () => {
        if (readAllTokenRef.current !== token) return;
        setIsSpeaking(true);
        setSpeakingStepId(null);
      },
      onEnd: () => {
        if (readAllTokenRef.current !== token) return;
        speakIndex(0);
      },
      onError: () => {
        if (readAllTokenRef.current !== token) return;
        isReadingAllRef.current = false;
        setIsReadingAll(false);
        setIsSpeaking(false);
        setSpeakingStepId(null);
      },
    });
  }, [supported, activeRoute, steps, destinationName, showToast]);

  const toggleReadAll = useCallback(() => {
    if (isReadingAllRef.current) {
      stopAllVoice();
    } else {
      startReadingAll();
    }
  }, [startReadingAll, stopAllVoice]);

  const safeStepIndex = steps.length > 0 ? Math.min(currentStepIndex, steps.length - 1) : 0;
  const currentStep = steps[safeStepIndex] ?? null;
  const nextStep = steps[safeStepIndex + 1] ?? null;

  const voiceState = useMemo<VoiceNavigationState>(
    () => ({
      supported,
      enabled: voiceEnabled,
      isSpeaking,
      isReadingAll,
      speakingStepId,
      currentStepIndex: safeStepIndex,
      totalSteps: steps.length,
      currentStep,
      nextStep,
      distanceToManeuverMeters,
    }),
    [
      supported,
      voiceEnabled,
      isSpeaking,
      isReadingAll,
      speakingStepId,
      safeStepIndex,
      steps.length,
      currentStep,
      nextStep,
      distanceToManeuverMeters,
    ]
  );

  return useMemo(
    () => ({
      voice: voiceState,
      toggleVoice,
      announceTripStart,
      speakCurrentInstruction,
      speakStep,
      toggleReadAll,
      stopVoice: stopAllVoice,
    }),
    [
      voiceState,
      toggleVoice,
      announceTripStart,
      speakCurrentInstruction,
      speakStep,
      toggleReadAll,
      stopAllVoice,
    ]
  );
}
