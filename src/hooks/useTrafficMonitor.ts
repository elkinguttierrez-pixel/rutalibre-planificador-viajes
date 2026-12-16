import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_MAP_CENTER,
  ENV_TOMTOM_API_KEY,
  TRAFFIC_REFRESH_INTERVAL_MS,
} from '../config/constants';
import {
  buildEstimatedTrafficSegments,
  buildTomTomTrafficTileUrl,
  buildWeatherIncidents,
  fetchRouteWeather,
  fetchTomTomRouteTraffic,
  validateTomTomApiKey,
} from '../services/traffic';
import {
  LatLng,
  RouteOption,
  RouteWeatherPoint,
  TrafficFlowSample,
  TrafficIncident,
  TrafficMode,
  TrafficRouteSegment,
  TrafficSeverity,
  TrafficSummary,
} from '../types';
import {
  loadTomTomApiKey,
  loadTrafficLayerEnabled,
  saveTomTomApiKey,
  saveTrafficLayerEnabled,
} from '../utils/storage';

export function useTrafficMonitor(
  activeRoute: RouteOption | undefined,
  showToast: (message: string) => void
) {
  const [trafficLayerEnabled, setTrafficLayerEnabled] = useState<boolean>(() =>
    loadTrafficLayerEnabled()
  );
  const [storedApiKey, setStoredApiKey] = useState<string>(() => loadTomTomApiKey());
  const [loading, setLoading] = useState(false);
  const [validatingKey, setValidatingKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weatherPoints, setWeatherPoints] = useState<RouteWeatherPoint[]>([]);
  const [tomtomIncidents, setTomtomIncidents] = useState<TrafficIncident[]>([]);
  const [flowSamples, setFlowSamples] = useState<TrafficFlowSample[]>([]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [focusedIncident, setFocusedIncident] = useState<TrafficIncident | null>(null);

  const effectiveApiKey = storedApiKey || ENV_TOMTOM_API_KEY;
  const isEnvKey = !storedApiKey && Boolean(ENV_TOMTOM_API_KEY);
  const mode: TrafficMode = effectiveApiKey ? 'tomtom' : 'free';

  const tomtomTileUrl = useMemo(
    () => (effectiveApiKey ? buildTomTomTrafficTileUrl(effectiveApiKey) : null),
    [effectiveApiKey]
  );

  const routeKey = activeRoute
    ? `${activeRoute.id}:${Math.round(activeRoute.distance)}:${activeRoute.geometry.length}`
    : '';

  // Persist traffic layer toggle
  useEffect(() => {
    saveTrafficLayerEnabled(trafficLayerEnabled);
  }, [trafficLayerEnabled]);

  // Fetch route weather & (if TomTom key is present) live traffic flow + incidents
  useEffect(() => {
    if (!activeRoute || activeRoute.geometry.length < 2) {
      setWeatherPoints([]);
      setTomtomIncidents([]);
      setFlowSamples([]);
      setLastUpdated(null);
      setError(null);
      setFocusedIncident(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const run = async () => {
      const [wxResult, ttResult] = await Promise.allSettled([
        fetchRouteWeather(activeRoute.geometry, controller.signal),
        effectiveApiKey
          ? fetchTomTomRouteTraffic(activeRoute.geometry, effectiveApiKey, controller.signal)
          : Promise.resolve({ flowSamples: [], incidents: [] }),
      ]);

      if (controller.signal.aborted) return;

      if (wxResult.status === 'fulfilled') {
        setWeatherPoints(wxResult.value);
      } else {
        setWeatherPoints([]);
      }

      if (ttResult.status === 'fulfilled') {
        setFlowSamples(ttResult.value.flowSamples);
        setTomtomIncidents(ttResult.value.incidents);
      } else {
        setFlowSamples([]);
        setTomtomIncidents([]);
        setError('No se pudo actualizar el tráfico en vivo de TomTom.');
      }

      if (wxResult.status === 'rejected' && ttResult.status === 'rejected') {
        setError('No se pudieron consultar las condiciones de la vía en este momento.');
      }

      setLastUpdated(new Date());
      setLoading(false);
    };

    run().catch((err) => {
      if ((err as Error).name === 'AbortError') return;
      if (!controller.signal.aborted) {
        setLoading(false);
        setError('Error al consultar condiciones de la vía.');
      }
    });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, effectiveApiKey, refreshTick]);

  // Auto-refresh every 3 minutes when traffic monitoring layer is active on a route
  useEffect(() => {
    if (!trafficLayerEnabled || !routeKey) return;
    const interval = window.setInterval(() => {
      setRefreshTick((t) => t + 1);
    }, TRAFFIC_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [trafficLayerEnabled, routeKey]);

  const toggleTrafficLayer = useCallback(() => {
    setTrafficLayerEnabled((prev) => {
      const next = !prev;
      if (next) {
        showToast(
          effectiveApiKey
            ? 'Capa de tráfico en tiempo real activada (TomTom)'
            : 'Capa visual de estado de vía activada (verde / amarillo / rojo)'
        );
      }
      return next;
    });
  }, [effectiveApiKey, showToast]);

  const refreshNow = useCallback(() => {
    setRefreshTick((t) => t + 1);
    showToast('Actualizando condiciones del tránsito...');
  }, [showToast]);

  const saveApiKey = useCallback(
    async (rawKey: string, mapCenter: LatLng = DEFAULT_MAP_CENTER): Promise<boolean> => {
      const clean = rawKey.trim();
      if (!clean) {
        showToast('Ingresa tu clave API de TomTom');
        return false;
      }

      setValidatingKey(true);
      try {
        const check = await validateTomTomApiKey(clean, mapCenter);
        if (!check.valid) {
          showToast(check.message);
          return false;
        }
        saveTomTomApiKey(clean);
        setStoredApiKey(clean);
        setTrafficLayerEnabled(true);
        setRefreshTick((t) => t + 1);
        showToast(check.message);
        return true;
      } finally {
        setValidatingKey(false);
      }
    },
    [showToast]
  );

  const clearApiKey = useCallback(() => {
    saveTomTomApiKey('');
    setStoredApiKey('');
    setFlowSamples([]);
    setTomtomIncidents([]);
    showToast('Clave TomTom eliminada. Modo gratuito activo.');
  }, [showToast]);

  const clearFocusedIncident = useCallback(() => {
    setFocusedIncident(null);
  }, []);

  const routeSegments = useMemo<TrafficRouteSegment[]>(() => {
    if (!activeRoute || activeRoute.geometry.length < 2) return [];
    return buildEstimatedTrafficSegments(activeRoute, weatherPoints);
  }, [activeRoute, weatherPoints]);

  const allIncidents = useMemo<TrafficIncident[]>(() => {
    const wxIncidents = buildWeatherIncidents(weatherPoints);
    return [...tomtomIncidents, ...wxIncidents];
  }, [tomtomIncidents, weatherPoints]);

  const summary = useMemo<TrafficSummary>(() => {
    const totalDelaySeconds = tomtomIncidents.reduce((sum, inc) => sum + inc.delaySeconds, 0);

    const avgCurrentSpeedKmh =
      flowSamples.length > 0
        ? Math.round(
            flowSamples.reduce((sum, s) => sum + s.currentSpeedKmh, 0) / flowSamples.length
          )
        : null;

    const avgFreeFlowSpeedKmh =
      flowSamples.length > 0
        ? Math.round(
            flowSamples.reduce((sum, s) => sum + s.freeFlowSpeedKmh, 0) / flowSamples.length
          )
        : null;

    const hasHeavy =
      flowSamples.some((s) => s.severity === 'heavy') ||
      allIncidents.some((i) => i.severity === 'heavy') ||
      (mode === 'free' && routeSegments.some((s) => s.severity === 'heavy'));

    const hasModerate =
      flowSamples.some((s) => s.severity === 'moderate') ||
      allIncidents.some((i) => i.severity === 'moderate') ||
      (mode === 'free' && routeSegments.some((s) => s.severity === 'moderate'));

    const overallSeverity: TrafficSeverity = hasHeavy
      ? 'heavy'
      : hasModerate
        ? 'moderate'
        : 'fluid';

    let headline = 'Vía despejada';
    let detail =
      mode === 'tomtom'
        ? 'Flujo en tiempo real normal sin retrasos relevantes.'
        : 'Clima favorable y tramos con circulación estimada fluida.';

    if (overallSeverity === 'heavy') {
      headline =
        tomtomIncidents.some((i) => i.severity === 'heavy')
          ? 'Congestión o cierre en la vía'
          : weatherPoints.some((w) => w.severity === 'heavy')
            ? 'Alerta climática en la vía'
            : 'Tramos lentos en la ruta';
      detail =
        mode === 'tomtom'
          ? 'Se detectan demoras importantes o incidentes activos en el corredor.'
          : 'Precaución por zonas de baja velocidad o clima adverso en ruta.';
    } else if (overallSeverity === 'moderate') {
      headline = 'Tránsito moderado / precaución';
      detail =
        mode === 'tomtom'
          ? 'Hay retenciones leves o clima húmedo en parte del recorrido.'
          : 'Algunos tramos urbanos lentos o lluvia/neblina moderada.';
    }

    return {
      mode,
      overallSeverity,
      headline,
      detail,
      totalDelaySeconds,
      avgCurrentSpeedKmh,
      avgFreeFlowSpeedKmh,
      weatherPoints,
      incidents: allIncidents,
      flowSamples,
      routeSegments,
      lastUpdated,
    };
  }, [allIncidents, flowSamples, lastUpdated, mode, routeSegments, tomtomIncidents, weatherPoints]);

  return useMemo(
    () => ({
      trafficLayerEnabled,
      toggleTrafficLayer,
      setTrafficLayerEnabled,
      mode,
      hasTomTomKey: Boolean(effectiveApiKey),
      isEnvKey,
      tomtomTileUrl,
      loading,
      validatingKey,
      error,
      summary,
      focusedIncident,
      setFocusedIncident,
      clearFocusedIncident,
      refreshNow,
      saveApiKey,
      clearApiKey,
    }),
    [
      trafficLayerEnabled,
      toggleTrafficLayer,
      mode,
      effectiveApiKey,
      isEnvKey,
      tomtomTileUrl,
      loading,
      validatingKey,
      error,
      summary,
      focusedIncident,
      clearFocusedIncident,
      refreshNow,
      saveApiKey,
      clearApiKey,
    ]
  );
}
