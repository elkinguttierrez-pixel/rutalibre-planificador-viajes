import React from 'react';
import { AlertTriangle, Pause, Play, Square } from 'lucide-react';
import { evaluateLiveGpsTraffic } from '../services/traffic';
import { LiveTripSnapshot, OffRouteState, RouteOption } from '../types';
import {
  formatElapsedTime,
  formatSpeedKmh,
  formatTripKilometers,
} from '../utils/geo';

interface LiveTripHudProps {
  trip: LiveTripSnapshot;
  offRoute: OffRouteState;
  activeRoute?: RouteOption;
  onPause: () => void;
  onResume: () => void;
  onFinish: () => void;
}

export const LiveTripHud: React.FC<LiveTripHudProps> = React.memo(
  ({ trip, offRoute, activeRoute, onPause, onResume, onFinish }) => {
    if (trip.status !== 'running' && trip.status !== 'paused') {
      return null;
    }

    const isRunning = trip.status === 'running';
    const isOffRouteAlert = isRunning && offRoute.isAlertActive;
    const liveFlow = isRunning
      ? evaluateLiveGpsTraffic(trip.speedKmh, trip.elapsedSeconds, activeRoute)
      : null;

    return (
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
    );
  }
);

LiveTripHud.displayName = 'LiveTripHud';
