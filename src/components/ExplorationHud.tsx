import React from 'react';
import { Footprints, MapPin, Pause, Play, Square } from 'lucide-react';
import { ExplorationSnapshot } from '../types';
import {
  formatElapsedTime,
  formatSpeedKmh,
  formatTripKilometers,
} from '../utils/geo';

interface ExplorationHudProps {
  session: ExplorationSnapshot;
  onMarkCurrentPoint: () => void;
  onPause: () => void;
  onResume: () => void;
  onFinish: () => void;
}

export const ExplorationHud: React.FC<ExplorationHudProps> = React.memo(
  ({ session, onMarkCurrentPoint, onPause, onResume, onFinish }) => {
    if (session.status !== 'recording' && session.status !== 'paused') {
      return null;
    }

    const isRecording = session.status === 'recording';

    return (
      <div
        className="live-map-hud explore-map-hud"
        role="region"
        aria-label="Controles de exploración en vivo"
      >
        <div className="hud-explore-tag">
          <Footprints size={13} />
        </div>

        <div className="hud-metric hud-speed">
          <strong>{formatSpeedKmh(session.speedKmh)}</strong>
          <span>km/h</span>
        </div>

        <div className="hud-divider" />

        <div className="hud-metric">
          <strong className="live-mono">{formatElapsedTime(session.elapsedSeconds)}</strong>
          <span>Tiempo</span>
        </div>

        <div className="hud-divider" />

        <div className="hud-metric">
          <strong className="live-mono">{formatTripKilometers(session.distanceMeters)}</strong>
          <span>km</span>
        </div>

        <div className="hud-divider" />

        <div className="hud-metric">
          <strong className="live-mono">{session.markers.length}</strong>
          <span>Hitos</span>
        </div>

        <div className="hud-actions">
          <button
            type="button"
            className="hud-icon-btn explore-pin"
            onClick={onMarkCurrentPoint}
            title="Marcar este punto en el camino"
            aria-label="Marcar este punto en el camino"
          >
            <MapPin size={14} />
          </button>
          <button
            type="button"
            className="hud-icon-btn"
            onClick={isRecording ? onPause : onResume}
            title={isRecording ? 'Pausar exploración' : 'Reanudar exploración'}
            aria-label={isRecording ? 'Pausar exploración' : 'Reanudar exploración'}
          >
            {isRecording ? <Pause size={14} /> : <Play size={14} fill="currentColor" />}
          </button>
          <button
            type="button"
            className="hud-icon-btn danger"
            onClick={onFinish}
            title="Finalizar exploración"
            aria-label="Finalizar exploración"
          >
            <Square size={13} fill="currentColor" />
          </button>
        </div>
      </div>
    );
  }
);

ExplorationHud.displayName = 'ExplorationHud';
