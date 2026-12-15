import React from 'react';
import { AlertTriangle, Navigation, RefreshCw, Volume2, VolumeX, X } from 'lucide-react';
import { OffRouteState } from '../types';
import { formatDistance } from '../utils/format';

interface OffRouteAlertBannerProps {
  offRoute: OffRouteState;
  destinationName?: string;
  sidebarOpen: boolean;
  onRerouteFromCurrentLocation: () => void;
  onToggleMute: () => void;
  onDismiss: () => void;
}

function formatOffRouteDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins <= 0) return `${secs} s`;
  if (secs === 0) return `${mins} min`;
  return `${mins} min ${secs} s`;
}

export const OffRouteAlertBanner: React.FC<OffRouteAlertBannerProps> = React.memo(
  ({
    offRoute,
    destinationName,
    sidebarOpen,
    onRerouteFromCurrentLocation,
    onToggleMute,
    onDismiss,
  }) => {
    const showAutoStartedBanner =
      !offRoute.isAlertActive && offRoute.lastAutoRerouteAt !== null;

    if (showAutoStartedBanner) {
      return (
        <div
          className={`off-route-banner is-rerouted ${sidebarOpen ? 'has-sidebar' : ''}`}
          role="status"
          aria-live="polite"
        >
          <div className="off-route-banner-main">
            <div className="off-route-banner-icon" aria-hidden="true">
              <Navigation size={18} />
            </div>
            <div className="off-route-banner-copy">
              <strong>Nuevo recorrido al destino iniciado</strong>
              <span>
                GPS fuera de rumbo
                {offRoute.lastAutoRerouteDistanceMeters !== null
                  ? ` (a ${formatDistance(offRoute.lastAutoRerouteDistanceMeters)})`
                  : ''}{' '}
                · Ruta trazada hacia {destinationName || 'tu destino'} desde tu ubicación actual
              </span>
            </div>
          </div>

          <div className="off-route-banner-actions">
            <button
              type="button"
              className="off-route-icon-btn"
              onClick={onDismiss}
              title="Cerrar aviso"
              aria-label="Cerrar aviso"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      );
    }

    if (!offRoute.isAlertActive || offRoute.dismissed) {
      return null;
    }

    return (
      <div
        className={`off-route-banner ${sidebarOpen ? 'has-sidebar' : ''}`}
        role="alert"
        aria-live="assertive"
      >
        <div className="off-route-banner-main">
          <div className="off-route-banner-icon" aria-hidden="true">
            <AlertTriangle size={18} />
          </div>
          <div className="off-route-banner-copy">
            <strong>¡Fuera de rumbo!</strong>
            <span>
              Llevas {formatOffRouteDuration(offRoute.offRouteSeconds)} fuera de la ruta
              {offRoute.distanceFromRouteMeters !== null
                ? ` · a ${formatDistance(offRoute.distanceFromRouteMeters)}`
                : ''}
            </span>
          </div>
        </div>

        <div className="off-route-banner-actions">
          <button
            type="button"
            className="off-route-reroute-btn"
            onClick={onRerouteFromCurrentLocation}
          >
            <RefreshCw size={13} />
            <span>Nuevo recorrido</span>
          </button>

          <button
            type="button"
            className="off-route-icon-btn"
            onClick={onToggleMute}
            title={offRoute.muted ? 'Activar sonido de alerta' : 'Silenciar alerta'}
            aria-label={offRoute.muted ? 'Activar sonido de alerta' : 'Silenciar alerta'}
          >
            {offRoute.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>

          <button
            type="button"
            className="off-route-icon-btn"
            onClick={onDismiss}
            title="Ocultar aviso"
            aria-label="Ocultar aviso"
          >
            <X size={15} />
          </button>
        </div>
      </div>
    );
  }
);

OffRouteAlertBanner.displayName = 'OffRouteAlertBanner';
