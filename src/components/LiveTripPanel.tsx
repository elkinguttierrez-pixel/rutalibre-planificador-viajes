import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  Flag,
  Fuel,
  Gauge,
  LocateFixed,
  Navigation,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Route as RouteIcon,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { OFF_ROUTE_ALERT_DELAY_SECONDS } from '../hooks/useOffRouteAlert';
import {
  LiveTripSnapshot,
  OffRouteState,
  VehicleAutonomyStats,
  VoiceNavigationState,
} from '../types';
import { formatDistance } from '../utils/format';
import { formatWholeKm } from '../utils/fuel';
import {
  formatElapsedTime,
  formatSpeedKmh,
  formatTripKilometers,
} from '../utils/geo';
import { ManeuverIcon } from './ManeuverIcon';

interface LiveTripPanelProps {
  trip: LiveTripSnapshot;
  offRoute: OffRouteState;
  voice: VoiceNavigationState;
  destinationName?: string;
  plannedDistanceMeters?: number;
  intermediateStopsCount?: number;
  vehicleStats: VehicleAutonomyStats;
  followUser: boolean;
  onToggleFollow: () => void;
  onToggleVoice: () => void;
  onSpeakCurrentInstruction: () => void;
  onStart: () => void;
  onStartNewTrip?: () => void;
  onPause: () => void;
  onResume: () => void;
  onFinish: () => void;
  onReset: () => void;
  onLogRefuelFromTrip: (distanceKm: number) => void;
  onRerouteFromCurrentLocation: () => void;
  onToggleOffRouteMute: () => void;
  onToggleAutoReroute: () => void;
}

export const LiveTripPanel: React.FC<LiveTripPanelProps> = React.memo(
  ({
    trip,
    offRoute,
    voice,
    destinationName,
    plannedDistanceMeters,
    intermediateStopsCount = 0,
    vehicleStats,
    followUser,
    onToggleFollow,
    onToggleVoice,
    onSpeakCurrentInstruction,
    onStart,
    onStartNewTrip,
    onPause,
    onResume,
    onFinish,
    onReset,
    onLogRefuelFromTrip,
    onRerouteFromCurrentLocation,
    onToggleOffRouteMute,
    onToggleAutoReroute,
  }) => {
    if (trip.status === 'idle') {
      return (
        <section className="live-launch-card" aria-label="Seguimiento de viaje en vivo">
          <div className="live-launch-info">
            <div className="live-launch-icon">
              <Gauge size={18} />
            </div>
            <div>
              <div className="live-launch-title">Modo viaje en vivo</div>
              <div className="live-launch-sub">
                Velocidad, tiempo, km y guía por voz
              </div>
            </div>
          </div>
          <div className="live-launch-actions">
            {voice.supported && (
              <button
                type="button"
                className={`live-voice-chip ${voice.enabled ? 'active' : ''}`}
                onClick={onToggleVoice}
                title={
                  voice.enabled
                    ? 'Guía por voz activa · clic para silenciar'
                    : 'Activar lectura en voz alta durante el viaje'
                }
                aria-label={voice.enabled ? 'Silenciar guía por voz' : 'Activar guía por voz'}
                aria-pressed={voice.enabled}
              >
                {voice.enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
            )}
            <button type="button" className="btn-start-trip" onClick={onStart}>
              <Play size={14} fill="currentColor" />
              <span>Iniciar viaje</span>
            </button>
          </div>
        </section>
      );
    }

    if (trip.status === 'finished') {
      return (
        <section className="live-summary-card" aria-label="Resumen del viaje">
          <div className="live-summary-head">
            <div className="live-summary-title">
              <Flag size={15} />
              <span>Resumen del viaje</span>
            </div>
            <button
              type="button"
              className="mini-action-btn"
              onClick={onReset}
              title="Cerrar resumen"
              aria-label="Cerrar resumen"
            >
              <X size={14} />
            </button>
          </div>

          <div className="live-summary-grid">
            <div className="live-summary-stat">
              <span>Kilómetros</span>
              <strong>{formatTripKilometers(trip.distanceMeters)} km</strong>
            </div>
            <div className="live-summary-stat">
              <span>Tiempo</span>
              <strong>{formatElapsedTime(trip.elapsedSeconds)}</strong>
            </div>
            <div className="live-summary-stat">
              <span>Vel. promedio</span>
              <strong>{formatSpeedKmh(trip.avgSpeedKmh)} km/h</strong>
            </div>
            <div className="live-summary-stat">
              <span>Vel. máxima</span>
              <strong>{formatSpeedKmh(trip.maxSpeedKmh)} km/h</strong>
            </div>
          </div>

          {intermediateStopsCount > 0 && (
            <p className="live-summary-stops-note">
              {intermediateStopsCount === 1
                ? 'Al iniciar otro viaje se borrará 1 parada intermedia anterior.'
                : `Al iniciar otro viaje se borrarán las ${intermediateStopsCount} paradas intermedias anteriores.`}
            </p>
          )}

          <div className="live-summary-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={onStartNewTrip ?? onStart}
            >
              <RotateCcw size={14} />
              <span>Iniciar otro viaje</span>
            </button>
            <button type="button" className="btn-secondary" onClick={onReset}>
              Cerrar
            </button>
          </div>

          {trip.distanceMeters >= 100 && (
            <button
              type="button"
              className="btn-secondary full-width"
              onClick={() => onLogRefuelFromTrip(trip.distanceMeters / 1000)}
            >
              <Fuel size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Registrar llenada con estos km
            </button>
          )}
        </section>
      );
    }

    const isRunning = trip.status === 'running';
    const isOffRouteAlert = isRunning && offRoute.isAlertActive;
    const isOffRoutePending =
      isRunning && offRoute.isOffRoute && !offRoute.isAlertActive;
    const secondsUntilAlert = Math.max(
      1,
      OFF_ROUTE_ALERT_DELAY_SECONDS - offRoute.offRouteSeconds
    );
    const hasPlannedDistance =
      typeof plannedDistanceMeters === 'number' && plannedDistanceMeters > 0;
    const progressPct = hasPlannedDistance
      ? Math.min(100, Math.round((trip.distanceMeters / plannedDistanceMeters) * 100))
      : 0;
    const remainingMeters = hasPlannedDistance
      ? Math.max(0, plannedDistanceMeters - trip.distanceMeters)
      : 0;

    return (
      <section
        className={`live-trip-card ${isRunning ? 'is-running' : 'is-paused'} ${
          isOffRouteAlert ? 'is-off-route' : ''
        }`}
        aria-label="Telemetría del viaje en vivo"
      >
        <div className="live-trip-header">
          <div className={`live-status-badge ${isOffRouteAlert ? 'off-route' : ''}`}>
            <span
              className={`live-dot ${
                isOffRouteAlert ? 'off-route' : isRunning ? 'pulsing' : 'paused'
              }`}
            />
            <span>
              {isOffRouteAlert
                ? 'Fuera de rumbo'
                : isRunning
                  ? 'En ruta'
                  : 'En pausa'}
            </span>
          </div>

          <div className="live-header-right">
            <span className="live-gps-pill" title="Precisión de señal GPS">
              <Navigation size={11} />
              {trip.accuracyMeters !== null ? `GPS ±${trip.accuracyMeters} m` : 'Buscando GPS...'}
            </span>

            {voice.supported && (
              <button
                type="button"
                className={`live-voice-btn ${voice.enabled ? 'active' : ''} ${
                  voice.isSpeaking ? 'speaking' : ''
                }`}
                onClick={onToggleVoice}
                title={
                  voice.enabled
                    ? 'Guía por voz activa · clic para silenciar'
                    : 'Guía por voz silenciada · clic para activar'
                }
                aria-label={voice.enabled ? 'Silenciar guía por voz' : 'Activar guía por voz'}
                aria-pressed={voice.enabled}
              >
                {voice.enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
            )}

            <button
              type="button"
              className={`live-follow-btn ${followUser ? 'active' : ''}`}
              onClick={onToggleFollow}
              title={followUser ? 'Siguiendo tu ubicación en el mapa' : 'Activar seguimiento en el mapa'}
              aria-label="Seguir ubicación en el mapa"
              aria-pressed={followUser}
            >
              <LocateFixed size={14} />
            </button>
          </div>
        </div>

        {voice.currentStep && (
          <div
            className={`live-nav-banner ${voice.isSpeaking ? 'is-speaking' : ''}`}
            aria-label="Próxima indicación del viaje"
          >
            <div className="live-nav-icon">
              <ManeuverIcon
                type={voice.currentStep.maneuverType}
                modifier={voice.currentStep.maneuverModifier}
                size={18}
              />
            </div>
            <div className="live-nav-copy">
              <div className="live-nav-meta">
                <span className="live-nav-distance">
                  {voice.distanceToManeuverMeters !== null
                    ? `En ${formatDistance(voice.distanceToManeuverMeters)}`
                    : `Indicación ${voice.currentStepIndex + 1} de ${voice.totalSteps}`}
                </span>
                {voice.distanceToManeuverMeters !== null && (
                  <span className="live-nav-step-counter">
                    Paso {voice.currentStepIndex + 1}/{voice.totalSteps}
                  </span>
                )}
              </div>
              <div className="live-nav-instruction">{voice.currentStep.instruction}</div>
              {voice.nextStep && (
                <div className="live-nav-next">Luego: {voice.nextStep.instruction}</div>
              )}
            </div>
            {voice.supported && (
              <button
                type="button"
                className={`live-nav-speak-btn ${voice.isSpeaking ? 'speaking' : ''}`}
                onClick={onSpeakCurrentInstruction}
                title="Leer esta indicación en voz alta"
                aria-label="Leer esta indicación en voz alta"
              >
                <Volume2 size={15} />
              </button>
            )}
          </div>
        )}

        <div className="live-metrics-grid">
          <div className="live-metric-box speed">
            <span className="live-metric-label">
              <Gauge size={12} />
              Velocidad
            </span>
            <div className="live-metric-reading">
              <strong className="live-speed-num">{formatSpeedKmh(trip.speedKmh)}</strong>
              <span className="live-metric-unit">km/h</span>
            </div>
          </div>

          <div className="live-metric-box">
            <span className="live-metric-label">
              <Clock size={12} />
              Tiempo
            </span>
            <div className="live-metric-reading">
              <strong className="live-mono">{formatElapsedTime(trip.elapsedSeconds)}</strong>
            </div>
          </div>

          <div className="live-metric-box">
            <span className="live-metric-label">
              <RouteIcon size={12} />
              Recorrido
            </span>
            <div className="live-metric-reading">
              <strong className="live-mono">{formatTripKilometers(trip.distanceMeters)}</strong>
              <span className="live-metric-unit">km</span>
            </div>
          </div>
        </div>

        <div className="live-substats">
          <span>
            Prom: <strong>{formatSpeedKmh(trip.avgSpeedKmh)} km/h</strong>
          </span>
          <span>·</span>
          <span>
            Máx: <strong>{formatSpeedKmh(trip.maxSpeedKmh)} km/h</strong>
          </span>
          {vehicleStats.isConfigured && (
            <>
              <span>·</span>
              <span>
                Auton.:{' '}
                <strong>
                  ~{formatWholeKm(Math.max(0, vehicleStats.currentAutonomyKm - trip.distanceMeters / 1000))}
                </strong>
              </span>
            </>
          )}
        </div>

        {hasPlannedDistance && (
          <div className="live-progress-wrap">
            <div className="live-progress-meta">
              <span>Avance estimado: {progressPct}%</span>
              <span>Restan ~{formatDistance(remainingMeters)}</span>
            </div>
            <div className="live-progress-track">
              <div className="live-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {isOffRouteAlert && (
          <div className="live-offroute-alert" role="alert">
            <div className="live-offroute-top">
              <div className="live-offroute-title">
                <AlertTriangle size={15} />
                <span>¡Alerta: fuera de rumbo!</span>
              </div>
              <button
                type="button"
                className="live-offroute-mute"
                onClick={onToggleOffRouteMute}
                title={offRoute.muted ? 'Activar sonido' : 'Silenciar sonido'}
                aria-label={offRoute.muted ? 'Activar sonido' : 'Silenciar sonido'}
              >
                {offRoute.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              </button>
            </div>
            <p className="live-offroute-desc">
              Llevas{' '}
              <strong>
                {Math.floor(offRoute.offRouteSeconds / 60)} min{' '}
                {offRoute.offRouteSeconds % 60 > 0
                  ? `${offRoute.offRouteSeconds % 60} s`
                  : ''}
              </strong>{' '}
              fuera de la ruta
              {offRoute.distanceFromRouteMeters !== null
                ? ` (a ${formatDistance(offRoute.distanceFromRouteMeters)})`
                : ''}
              .
            </p>
            <button
              type="button"
              className="live-offroute-reroute-btn"
              onClick={onRerouteFromCurrentLocation}
            >
              <RefreshCw size={13} />
              <span>
                Nuevo recorrido hacia {destinationName || 'el destino'}
              </span>
            </button>
          </div>
        )}

        {isOffRoutePending && (
          <div className="live-offroute-pending-box" role="status">
            <div className="live-offroute-pending-head">
              <div className="live-offroute-pending-msg">
                <AlertTriangle size={13} />
                <span>
                  GPS fuera de la ruta
                  {offRoute.distanceFromRouteMeters !== null
                    ? ` (${formatDistance(offRoute.distanceFromRouteMeters)})`
                    : ''}{' '}
                  ·{' '}
                  {offRoute.autoRerouteEnabled
                    ? `Nuevo recorrido en ${secondsUntilAlert} s`
                    : `Alerta en ${secondsUntilAlert} s`}
                </span>
              </div>
              <button
                type="button"
                className={`live-auto-reroute-chip ${offRoute.autoRerouteEnabled ? 'on' : ''}`}
                onClick={onToggleAutoReroute}
                title={
                  offRoute.autoRerouteEnabled
                    ? 'Al pasar 1 min fuera de rumbo se iniciará automáticamente un nuevo recorrido al destino'
                    : 'Activar inicio automático de nuevo recorrido tras 1 min fuera de rumbo'
                }
              >
                {offRoute.autoRerouteEnabled ? 'Auto ON' : 'Auto OFF'}
              </button>
            </div>
            <button
              type="button"
              className="live-offroute-now-btn"
              onClick={onRerouteFromCurrentLocation}
            >
              <RefreshCw size={12} />
              <span>Iniciar nuevo recorrido al destino ahora</span>
            </button>
          </div>
        )}

        {!isOffRouteAlert &&
          !isOffRoutePending &&
          isRunning &&
          offRoute.lastAutoRerouteAt !== null && (
            <div className="live-offroute-rerouted-note" role="status">
              <Navigation size={13} />
              <span>
                Nuevo recorrido hacia <strong>{destinationName || 'tu destino'}</strong>{' '}
                iniciado desde tu ubicación GPS.
              </span>
            </div>
          )}

        {trip.error && (
          <div className="live-gps-warning" role="status">
            <AlertCircle size={14} />
            <span>{trip.error}</span>
          </div>
        )}

        <div className="live-trip-controls">
          {isRunning ? (
            <button type="button" className="live-btn secondary" onClick={onPause}>
              <Pause size={14} />
              <span>Pausar</span>
            </button>
          ) : (
            <button type="button" className="live-btn primary" onClick={onResume}>
              <Play size={14} fill="currentColor" />
              <span>Reanudar</span>
            </button>
          )}

          <button type="button" className="live-btn danger" onClick={onFinish}>
            <Square size={13} fill="currentColor" />
            <span>Finalizar</span>
          </button>
        </div>
      </section>
    );
  }
);

LiveTripPanel.displayName = 'LiveTripPanel';
