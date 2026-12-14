import React from 'react';
import { Pause, Play, Square } from 'lucide-react';
import { LiveTripSnapshot } from '../types';
import {
  formatElapsedTime,
  formatSpeedKmh,
  formatTripKilometers,
} from '../utils/geo';

interface LiveTripHudProps {
  trip: LiveTripSnapshot;
  onPause: () => void;
  onResume: () => void;
  onFinish: () => void;
}

export const LiveTripHud: React.FC<LiveTripHudProps> = React.memo(
  ({ trip, onPause, onResume, onFinish }) => {
    if (trip.status !== 'running' && trip.status !== 'paused') {
      return null;
    }

    const isRunning = trip.status === 'running';

    return (
      <div className="live-map-hud" role="region" aria-label="Velocímetro y datos del viaje en vivo">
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
