import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudRain,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  KeyRound,
  Loader2,
  Navigation,
  RefreshCw,
  Sun,
  TrafficCone,
  Trash2,
  Wind,
} from 'lucide-react';
import {
  LatLng,
  TrafficIncident,
  TrafficMode,
  TrafficSeverity,
  TrafficSummary,
  Waypoint,
} from '../types';
import { buildGoogleMapsTrafficUrl, buildWazeLiveMapUrl } from '../utils/export';
import { formatDuration } from '../utils/format';

interface TrafficMonitorCardProps {
  hasRoute: boolean;
  waypoints: Waypoint[];
  mapCenter: LatLng;
  trafficLayerEnabled: boolean;
  trafficMode: TrafficMode;
  hasTomTomKey: boolean;
  isEnvKey: boolean;
  loading: boolean;
  validatingKey: boolean;
  error: string | null;
  summary: TrafficSummary;
  focusedIncidentId: string | null;
  openSettingsSignal: number;
  onToggleTrafficLayer: () => void;
  onRefresh: () => void;
  onFocusIncident: (incident: TrafficIncident) => void;
  onSaveApiKey: (apiKey: string) => Promise<boolean>;
  onClearApiKey: () => void;
}

function formatUpdatedAt(date: Date | null): string {
  if (!date) return '';
  return date.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
}

function severityBadgeLabel(severity: TrafficSeverity): string {
  if (severity === 'heavy') return 'Alerta / Lento';
  if (severity === 'moderate') return 'Precaución';
  return 'Fluido';
}

export const TrafficMonitorCard: React.FC<TrafficMonitorCardProps> = React.memo(
  ({
    hasRoute,
    waypoints,
    mapCenter,
    trafficLayerEnabled,
    trafficMode,
    hasTomTomKey,
    isEnvKey,
    loading,
    validatingKey,
    error,
    summary,
    focusedIncidentId,
    openSettingsSignal,
    onToggleTrafficLayer,
    onRefresh,
    onFocusIncident,
    onSaveApiKey,
    onClearApiKey,
  }) => {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [apiKeyInput, setApiKeyInput] = useState('');
    const [showKey, setShowKey] = useState(false);
    const cardRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
      if (openSettingsSignal === 0) return;
      setSettingsOpen(true);
      window.setTimeout(() => {
        cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
    }, [openSettingsSignal]);

    const routeMidCenter = useMemo<LatLng>(() => {
      const valid = waypoints.filter((w) => w.lat !== null && w.lng !== null);
      if (valid.length >= 2) {
        const first = valid[0];
        const last = valid[valid.length - 1];
        return {
          lat: ((first.lat ?? mapCenter.lat) + (last.lat ?? mapCenter.lat)) / 2,
          lng: ((first.lng ?? mapCenter.lng) + (last.lng ?? mapCenter.lng)) / 2,
        };
      }
      return mapCenter;
    }, [waypoints, mapCenter]);

    const googleTrafficUrl = useMemo(
      () => buildGoogleMapsTrafficUrl(routeMidCenter, hasRoute ? 10 : 12),
      [routeMidCenter, hasRoute]
    );
    const wazeLiveUrl = useMemo(
      () => buildWazeLiveMapUrl(waypoints, routeMidCenter),
      [waypoints, routeMidCenter]
    );

    const handleSubmitKey = async (e: React.FormEvent) => {
      e.preventDefault();
      const ok = await onSaveApiKey(apiKeyInput);
      if (ok) {
        setApiKeyInput('');
        setSettingsOpen(false);
      }
    };

    const updatedText = formatUpdatedAt(summary.lastUpdated);

    return (
      <section ref={cardRef} className="traffic-card" aria-label="Monitor de tránsito y vía">
        <div className="traffic-card-head">
          <div className="traffic-card-title">
            <TrafficCone size={14} />
            <span>Tránsito y estado de la vía</span>
          </div>

          <div className="traffic-head-actions">
            <span className={`traffic-mode-pill ${trafficMode}`}>
              <span className={`traffic-live-dot ${trafficMode === 'tomtom' ? 'live' : 'free'}`} />
              {trafficMode === 'tomtom' ? 'En vivo' : 'Gratis'}
            </span>
            {hasRoute && (
              <button
                type="button"
                className="traffic-icon-btn"
                onClick={onRefresh}
                disabled={loading}
                title="Actualizar condiciones ahora"
                aria-label="Actualizar condiciones del tránsito"
              >
                <RefreshCw size={13} className={loading ? 'spin' : ''} />
              </button>
            )}
          </div>
        </div>

        {/* Main visual layer toggle */}
        <button
          type="button"
          className={`traffic-layer-toggle ${trafficLayerEnabled ? 'active' : ''}`}
          onClick={onToggleTrafficLayer}
          aria-pressed={trafficLayerEnabled}
        >
          <span className="traffic-layer-toggle-left">
            <span className="traffic-tri-dots" aria-hidden="true">
              <i className="swatch fluid" />
              <i className="swatch moderate" />
              <i className="swatch heavy" />
            </span>
            <span>
              {trafficLayerEnabled
                ? 'Capa visual en el mapa activa'
                : 'Mostrar capa de tráfico en el mapa'}
            </span>
          </span>
          <span className={`traffic-switch-pill ${trafficLayerEnabled ? 'on' : ''}`}>
            {trafficLayerEnabled ? 'ON' : 'OFF'}
          </span>
        </button>

        {/* Route summary status */}
        {hasRoute && (
          <>
            {loading && !summary.lastUpdated ? (
              <div className="traffic-inline-loading">
                <Loader2 size={14} className="spin" />
                <span>Consultando clima y condiciones de la vía...</span>
              </div>
            ) : (
              <div className={`traffic-status-banner ${summary.overallSeverity}`}>
                <div className="traffic-status-top">
                  <span className="traffic-status-headline">
                    {summary.overallSeverity === 'fluid' ? (
                      <CheckCircle2 size={14} />
                    ) : (
                      <AlertTriangle size={14} />
                    )}
                    <strong>{summary.headline}</strong>
                  </span>
                  <span className={`traffic-severity-tag ${summary.overallSeverity}`}>
                    {severityBadgeLabel(summary.overallSeverity)}
                  </span>
                </div>
                <p className="traffic-status-detail">{summary.detail}</p>

                {(summary.avgCurrentSpeedKmh !== null ||
                  summary.totalDelaySeconds >= 60 ||
                  updatedText) && (
                  <div className="traffic-metrics-row">
                    {summary.avgCurrentSpeedKmh !== null &&
                      summary.avgFreeFlowSpeedKmh !== null && (
                        <span className="traffic-metric-chip">
                          <Gauge size={12} />
                          <strong>{summary.avgCurrentSpeedKmh} km/h</strong>
                          <small>/ {summary.avgFreeFlowSpeedKmh} libre</small>
                        </span>
                      )}
                    {summary.totalDelaySeconds >= 60 && (
                      <span className="traffic-metric-chip delay">
                        +{formatDuration(summary.totalDelaySeconds)} demora
                      </span>
                    )}
                    {updatedText && (
                      <span className="traffic-updated-at">Act. {updatedText}</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {error && <div className="traffic-error-note">{error}</div>}

            {/* Weather strip along the route (always free via Open-Meteo) */}
            {summary.weatherPoints.length > 0 && (
              <div className="traffic-weather-strip">
                {summary.weatherPoints.map((wp) => (
                  <div key={wp.id} className={`traffic-weather-chip ${wp.severity}`}>
                    <div className="weather-chip-top">
                      <span className="weather-chip-label">{wp.label}</span>
                      <span className="weather-chip-temp">{wp.temperatureC}°C</span>
                    </div>
                    <div className="weather-chip-cond">
                      {wp.severity === 'fluid' ? (
                        <Sun size={12} />
                      ) : wp.windSpeedKmh >= 38 && wp.precipitationMm < 1 ? (
                        <Wind size={12} />
                      ) : (
                        <CloudRain size={12} />
                      )}
                      <span>{wp.conditionLabel}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Active incidents / alerts */}
            {summary.incidents.length > 0 && (
              <div className="traffic-incidents-box">
                <div className="traffic-sub-label">
                  Alertas en la vía ({summary.incidents.length})
                </div>
                <div className="traffic-incidents-list">
                  {summary.incidents.map((inc) => (
                    <button
                      key={inc.id}
                      type="button"
                      className={`traffic-incident-item ${inc.severity} ${
                        focusedIncidentId === inc.id ? 'focused' : ''
                      }`}
                      onClick={() => onFocusIncident(inc)}
                    >
                      <span className={`incident-dot ${inc.severity}`} />
                      <span className="incident-body">
                        <strong>{inc.title}</strong>
                        <span>
                          {inc.roadName}
                          {inc.delaySeconds >= 60
                            ? ` · +${formatDuration(inc.delaySeconds)}`
                            : ''}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {!hasRoute && trafficMode === 'free' && (
          <p className="traffic-empty-hint">
            Traza una ruta para ver el estado verde/amarillo/rojo y el clima en tu recorrido, o
            conecta TomTom gratis para ver tráfico en vivo en todas las calles.
          </p>
        )}

        {/* Quick external live traffic maps */}
        <div className="traffic-external-row">
          <a
            href={googleTrafficUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="traffic-ext-link"
          >
            <ExternalLink size={12} />
            <span>Tráfico Google Maps</span>
          </a>
          <a
            href={wazeLiveUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="traffic-ext-link"
          >
            <Navigation size={12} />
            <span>Waze en vivo</span>
          </a>
        </div>

        {/* Collapsible TomTom API key config */}
        <div className="traffic-settings-wrap">
          <button
            type="button"
            className="traffic-settings-toggle"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((prev) => !prev)}
          >
            <span className="traffic-settings-label">
              <KeyRound size={12} />
              <span>
                {hasTomTomKey
                  ? 'Tráfico en vivo TomTom conectado'
                  : 'Activar tráfico en vivo en el mapa (TomTom gratis)'}
              </span>
            </span>
            {settingsOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {settingsOpen && (
            <div className="traffic-settings-body">
              {hasTomTomKey ? (
                <div className="traffic-key-active">
                  <p>
                    {isEnvKey
                      ? 'Usando clave TomTom configurada por variable de entorno.'
                      : 'Tu clave API de TomTom está guardada localmente en este navegador y activa las capas en tiempo real.'}
                  </p>
                  {!isEnvKey && (
                    <button
                      type="button"
                      className="traffic-clear-key-btn"
                      onClick={onClearApiKey}
                    >
                      <Trash2 size={12} />
                      <span>Quitar clave y volver a modo gratis</span>
                    </button>
                  )}
                </div>
              ) : (
                <form className="traffic-key-form" onSubmit={handleSubmitKey}>
                  <p className="traffic-key-help">
                    Crea una API key gratuita en{' '}
                    <a
                      href="https://developer.tomtom.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      developer.tomtom.com
                    </a>{' '}
                    (sin tarjeta, hasta 50.000 tiles/día) y pégala aquí para ver tráfico real
                    (verde/amarillo/rojo) e incidentes en todo el mapa.
                  </p>
                  <div className="traffic-key-input-row">
                    <div className="traffic-key-input-wrap">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={apiKeyInput}
                        onChange={(e) => setApiKeyInput(e.target.value)}
                        placeholder="Pega tu TomTom API Key..."
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <button
                        type="button"
                        className="traffic-eye-btn"
                        onClick={() => setShowKey((prev) => !prev)}
                        aria-label={showKey ? 'Ocultar clave' : 'Mostrar clave'}
                      >
                        {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                    </div>
                    <button
                      type="submit"
                      className="traffic-save-btn"
                      disabled={validatingKey || !apiKeyInput.trim()}
                    >
                      {validatingKey ? (
                        <Loader2 size={13} className="spin" />
                      ) : (
                        <span>Activar</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </section>
    );
  }
);

TrafficMonitorCard.displayName = 'TrafficMonitorCard';
