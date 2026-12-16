import React from 'react';
import { AlertTriangle, Pause, Play, Square, Volume2, VolumeX } from 'lucide-react';
import { evaluateLiveGpsTraffic } from '../services/traffic';
import {
  LiveTripSnapshot,
  OffRouteState,
  RouteOption,
  VoiceNavigationState,
} from '../types';
import { formatDistance } from '../utils/format';
import {
  formatElapsedTime,
  formatSpeedKmh,
  formatTripKilometers,
} from '../utils/geo';
import { ManeuverIcon } from './ManeuverIcon';

interface LiveTripHudProps {
  trip: LiveTripSnapshot;
  offRoute: OffRouteState;
  voice: VoiceNavigationState;
  activeRoute?: RouteOption;
  onToggleVoice: () => void;
  onSpeakCurrentInstruction: () => void;
  onPause: () => void;
  onResume: () => void;
  onFinish: () => void;
}

export const LiveTripHud: React.FC<LiveTripHudProps> = React.memo(
  ({
    trip,
    offRoute,
    voice,
    activeRoute,
    onToggleVoice,
    onSpeakCurrentInstruction,
    onPause,
    onResume,
    onFinish,
  }) => {
    if (trip.status !== 'running' && trip.status !== 'paused') {
      return null;
    }

    const isRunning = trip.status === 'running';
    const isOffRouteAlert = isRunning && offRoute.isAlertActive;
    const liveFlow = isRunning
      ? evaluateLiveGpsTraffic(trip.speedKmh, trip.elapsedSeconds, activeRoute)
      : null;

    return (
      <div className="live-hud-stack">
        <div
          className={`live-map-hud ${isOffRouteAlert ? 'is-off-route' : ''}`}
          role="region"
          aria-label="Velocímetro y datos del viaje en vivo"
        >
          <div className="hud-metric hud-speed">
            <strong>{formatSpeedKmh(trip.speedKmh)}</strong>
            <span>km/h</span>
          </div>

          <div className="hud-divider" />

          <div className="hud-metric">
            <strong className="live-mono">{formatElapsedTime(trip.elapsedSeconds)}</strong>
            <span>Tiempo</span>
          </div>

          <div className="hud-divider" />

          <div className="hud-metric">
            <strong className="live-mono">{formatTripKilometers(trip.distanceMeters)}</strong>
            <span>km</span>
          </div>

          {isOffRouteAlert ? (
            <>
              <div className="hud-divider" />
              <span className="hud-offroute-pill" role="alert">
                <AlertTriangle size={12} />
                <span>Fuera de rumbo</span>
              </span>
            </>
          ) : (
            liveFlow && (
              <>
                <div className="hud-divider" />
                <span
                  className={`hud-traffic-pill ${liveFlow.severity}`}
                  title="Estado estimado por velocidad GPS"
                >
                  <i className={`swatch ${liveFlow.severity}`} />
                  <span>{liveFlow.label}</span>
                </span>
              </>
            )
          )}

          <div className="hud-actions">
            {voice.supported && (
              <button
                type="button"
                className={`hud-icon-btn ${voice.enabled ? 'voice-active' : ''} ${
                  voice.isSpeaking ? 'speaking' : ''
                }`}
                onClick={onToggleVoice}
                title={voice.enabled ? 'Silenciar guía por voz' : 'Activar guía por voz'}
                aria-label={voice.enabled ? 'Silenciar guía por voz' : 'Activar guía por voz'}
                aria-pressed={voice.enabled}
              >
                {voice.enabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
            )}
            <button
              type="button"
              className="hud-icon-btn"
              onClick={isRunning ? onPause : onResume}
              title={isRunning ? 'Pausar viaje' : 'Reanudar viaje'}
              aria-label={isRunning ? 'Pausar viaje' : 'Reanudar viaje'}
            >
              {isRunning ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
            </button>
            <button
              type="button"
              className="hud-icon-btn danger"
              onClick={onFinish}
              title="Finalizar viaje"
              aria-label="Finalizar viaje"
            >
              <Square size={13} fill="currentColor" />
            </button>
          </div>
        </div>

        {isRunning && voice.currentStep && !isOffRouteAlert && (
          <div
            className={`live-hud-turn-banner ${voice.isSpeaking ? 'is-speaking' : ''}`}
            role="status"
            aria-label="Próxima indicación"
          >
            <span className="live-hud-turn-icon">
              <ManeuverIcon
                type={voice.currentStep.maneuverType}
                modifier={voice.currentStep.maneuverModifier}
                size={16}
              />
            </span>
            <div className="live-hud-turn-copy">
              {voice.distanceToManeuverMeters !== null && (
                <strong className="live-hud-turn-dist">
                  En {formatDistance(voice.distanceToManeuverMeters)}
                </strong>
              )}
              <span className="live-hud-turn-text">{voice.currentStep.instruction}</span>
            </div>
            {voice.supported && (
              <button
                type="button"
                className="live-hud-turn-speak"
                onClick={onSpeakCurrentInstruction}
                title="Repetir indicación en voz alta"
                aria-label="Repetir indicación en voz alta"
              >
                <Volume2 size={14} />
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);

LiveTripHud.displayName = 'LiveTripHud';
