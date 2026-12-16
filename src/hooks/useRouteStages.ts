import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { STORAGE_KEYS } from '../config/constants';
import { reverseGeocode } from '../services/geocoding';
import { RouteOption, StageTargetHours, Waypoint } from '../types';
import {
  buildRouteStagePlan,
  STAGE_BREAK_OPTIONS,
  STAGE_TARGET_OPTIONS,
} from '../utils/routeStages';

interface StoredStagePrefs {
  targetHours: StageTargetHours;
  breakMinutes: number;
  showStagesOnMap: boolean;
}

const DEFAULT_PREFS: StoredStagePrefs = {
  targetHours: 2.5,
  breakMinutes: 15,
  showStagesOnMap: true,
};

function loadStagePrefs(): StoredStagePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.stagePrefs);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<StoredStagePrefs>;
    const targetHours: StageTargetHours = STAGE_TARGET_OPTIONS.includes(
      parsed.targetHours as StageTargetHours
    )
      ? (parsed.targetHours as StageTargetHours)
      : DEFAULT_PREFS.targetHours;
    const breakMinutes = STAGE_BREAK_OPTIONS.includes(
      parsed.breakMinutes as (typeof STAGE_BREAK_OPTIONS)[number]
    )
      ? (parsed.breakMinutes as number)
      : DEFAULT_PREFS.breakMinutes;
    const showStagesOnMap =
      typeof parsed.showStagesOnMap === 'boolean'
        ? parsed.showStagesOnMap
        : DEFAULT_PREFS.showStagesOnMap;
    return { targetHours, breakMinutes, showStagesOnMap };
  } catch {
    return DEFAULT_PREFS;
  }
}

function saveStagePrefs(prefs: StoredStagePrefs): void {
  try {
    localStorage.setItem(STORAGE_KEYS.stagePrefs, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function useRouteStages(
  activeRoute: RouteOption | undefined,
  validWaypoints: Waypoint[]
) {
  const initialPrefs = useMemo(() => loadStagePrefs(), []);
  const [targetHours, setTargetHoursState] = useState<StageTargetHours>(
    initialPrefs.targetHours
  );
  const [breakMinutes, setBreakMinutesState] = useState<number>(initialPrefs.breakMinutes);
  const [showStagesOnMap, setShowStagesOnMapState] = useState<boolean>(
    initialPrefs.showStagesOnMap
  );
  const [focusedStageIndex, setFocusedStageIndex] = useState<number | null>(null);
  const [resolvedNames, setResolvedNames] = useState<
    Record<string, { shortName: string; label: string }>
  >({});

  const resolvedNamesRef = useRef(resolvedNames);
  resolvedNamesRef.current = resolvedNames;

  // Persist user stage preferences
  useEffect(() => {
    saveStagePrefs({ targetHours, breakMinutes, showStagesOnMap });
  }, [targetHours, breakMinutes, showStagesOnMap]);

  // Compute stages synchronously from route geometry & step durations
  const plan = useMemo(
    () =>
      buildRouteStagePlan(
        activeRoute,
        validWaypoints,
        targetHours,
        breakMinutes,
        resolvedNames
      ),
    [activeRoute, validWaypoints, targetHours, breakMinutes, resolvedNames]
  );

  // Signature of break coordinates so reverse geocoding only runs when split points actually change
  const breakCoordsSignature = useMemo(() => {
    if (!plan) return '';
    return plan.stages
      .filter((s) => s.hasSuggestedBreakAfter && s.suggestedBreakLocation)
      .map(
        (s) =>
          `${s.suggestedBreakLocation!.lat.toFixed(4)},${s.suggestedBreakLocation!.lng.toFixed(4)}`
      )
      .join('|');
  }, [plan]);

  // Reset focused stage when route or break split changes
  useEffect(() => {
    setFocusedStageIndex(null);
  }, [activeRoute?.id, activeRoute?.distance, activeRoute?.duration, targetHours]);

  // Enrich suggested break points with human-readable town/place names
  useEffect(() => {
    if (!breakCoordsSignature) return;

    const coords = breakCoordsSignature
      .split('|')
      .filter(Boolean)
      .map((key) => {
        const [latStr, lngStr] = key.split(',');
        return { key, lat: Number(latStr), lng: Number(lngStr) };
      })
      .filter((item) => !resolvedNamesRef.current[item.key]);

    if (coords.length === 0) return;

    const controller = new AbortController();

    void (async () => {
      for (const item of coords) {
        if (controller.signal.aborted) break;
        try {
          const place = await reverseGeocode(item.lat, item.lng, controller.signal);
          if (controller.signal.aborted) break;
          setResolvedNames((prev) => {
            if (prev[item.key]) return prev;
            return { ...prev, [item.key]: place };
          });
        } catch (err) {
          if ((err as Error).name === 'AbortError') break;
        }
      }
    })();

    return () => controller.abort();
  }, [breakCoordsSignature]);

  const setTargetHours = useCallback((hours: StageTargetHours) => {
    setTargetHoursState(hours);
  }, []);

  const setBreakMinutes = useCallback((minutes: number) => {
    setBreakMinutesState(minutes);
  }, []);

  const toggleShowStagesOnMap = useCallback(() => {
    setShowStagesOnMapState((prev) => !prev);
  }, []);

  const toggleFocusStage = useCallback((index: number) => {
    setFocusedStageIndex((prev) => (prev === index ? null : index));
  }, []);

  const clearFocusedStage = useCallback(() => {
    setFocusedStageIndex(null);
  }, []);

  return useMemo(
    () => ({
      plan,
      targetHours,
      setTargetHours,
      breakMinutes,
      setBreakMinutes,
      showStagesOnMap,
      toggleShowStagesOnMap,
      focusedStageIndex,
      setFocusedStageIndex,
      toggleFocusStage,
      clearFocusedStage,
    }),
    [
      plan,
      targetHours,
      setTargetHours,
      breakMinutes,
      setBreakMinutes,
      showStagesOnMap,
      toggleShowStagesOnMap,
      focusedStageIndex,
      toggleFocusStage,
      clearFocusedStage,
    ]
  );
}
