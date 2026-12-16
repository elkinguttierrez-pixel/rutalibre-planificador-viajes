import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  Calendar,
  Clock,
  Coffee,
  Compass,
  Download,
  Eye,
  Flag,
  FolderOpen,
  Footprints,
  Gauge,
  Hand,
  Home,
  LocateFixed,
  MapPin,
  Maximize2,
  Navigation,
  Pause,
  Play,
  Plus,
  Route as RouteIcon,
  Square,
  Trash2,
  Undo2,
  Utensils,
} from 'lucide-react';
import {
  ExplorationSnapshot,
  ExploreMarker,
  ExploreMarkerCategory,
  ExploreTapAction,
  SavedExploration,
} from '../types';
import { formatDistance } from '../utils/format';
import {
  formatElapsedTime,
  formatSpeedKmh,
  formatTripKilometers,
} from '../utils/geo';

interface ExplorationPanelProps {
  session: ExplorationSnapshot;
  followUser: boolean;
  tapAction: ExploreTapAction;
  selectedCategory: ExploreMarkerCategory;
  focusedMarkerId: string | null;
  savedExplorations: SavedExploration[];
  onToggleFollow: () => void;
  onChangeTapAction: (action: ExploreTapAction) => void;
  onChangeCategory: (category: ExploreMarkerCategory) => void;
  onStartRecording: (preserveExisting?: boolean) => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onFinishRecording: () => void;
  onClearExploration: () => void;
  onUndoLastPoint: () => void;
  onFitTrail: () => void;
  onMarkCurrentPoint: (options?: {
    name?: string;
    note?: string;
    category?: ExploreMarkerCategory;
  }) => void;
  onFocusMarker: (marker: ExploreMarker) => void;
  onRemoveMarker: (markerId: string) => void;
  onSaveExploration: (name: string) => void;
  onLoadExploration: (item: SavedExploration) => void;
  onDeleteExploration: (id: string) => void;
  onExportGpx: (name?: string) => void;
  onReturnToStart: () => void;
  onConvertToRoute: () => void;
}

const CATEGORY_OPTIONS: {
  id: ExploreMarkerCategory;
  label: string;
  icon: React.ReactNode;
}[] = [
  { id: 'place', label: 'Lugar', icon: <MapPin size={12} /> },
  { id: 'viewpoint', label: 'Mirador', icon: <Eye size={12} /> },
  { id: 'rest', label: 'Descanso', icon: <Coffee size={12} /> },
  { id: 'food', label: 'Comida', icon: <Utensils size={12} /> },
  { id: 'caution', label: 'Alerta', icon: <AlertTriangle size={12} /> },
];

function getCategoryLabel(category: ExploreMarkerCategory): string {
  return CATEGORY_OPTIONS.find((c) => c.id === category)?.label ?? 'Lugar';
}

export const ExplorationPanel: React.FC<ExplorationPanelProps> = React.memo(
  ({
    session,
    followUser,
    tapAction,
    selectedCategory,
    focusedMarkerId,
    savedExplorations,
    onToggleFollow,
    onChangeTapAction,
    onChangeCategory,
    onStartRecording,
    onPauseRecording,
    onResumeRecording,
    onFinishRecording,
    onClearExploration,
    onUndoLastPoint,
    onFitTrail,
    onMarkCurrentPoint,
    onFocusMarker,
    onRemoveMarker,
    onSaveExploration,
    onLoadExploration,
    onDeleteExploration,
    onExportGpx,
    onReturnToStart,
    onConvertToRoute,
  }) => {
    const [markerName, setMarkerName] = useState('');
    const [markerNote, setMarkerNote] = useState('');
    const [saveName, setSaveName] = useState('');

    const isRecording = session.status === 'recording';
    const isPaused = session.status === 'paused';
    const isFinished = session.status === 'finished';
    const isActive = isRecording || isPaused;
    const hasTrailContent = session.track.length > 0 || session.markers.length > 0;
    const canRouteActions = session.track.length >= 2 || session.markers.length >= 2;

    const handleQuickMark = (e: React.FormEvent) => {
      e.preventDefault();
      onMarkCurrentPoint({
        name: markerName.trim() || undefined,
        note: markerNote.trim() || undefined,
        category: selectedCategory,
      });
      setMarkerName('');
      setMarkerNote('');
    };

    const handleSaveSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      onSaveExploration(saveName);
      setSaveName('');
    };

    return (
      <div className="explore-panel">
        {/* Main telemetry / launch card */}
        {session.status === 'idle' && (
          <section className="explore-hero-card" aria-label="Control de modo exploración">
            <div className="explore-hero-head">
              <div className="explore-hero-icon">
                <Footprints size={18} />
              </div>
              <div>
                <div className="explore-hero-title">Modo Exploración</div>
                <div className="explore-hero-sub">
                  Ve marcando el camino por donde vas con GPS o tocando el mapa
                </div>
              </div>
            </div>

            {hasTrailContent && (
              <div className="explore-draft-metrics">
                <span>
                  <strong>{formatTripKilometers(session.distanceMeters)} km</strong> marcados
                </span>
                <span>·</span>
                <span>
                  <strong>{session.track.length}</strong> puntos
                </span>
                <span>·</span>
                <span>
                  <strong>{session.markers.length}</strong> hitos
                </span>
              </div>
            )}

            <div className="explore-hero-actions">
              <button
                type="button"
                className="btn-explore-start"
                onClick={() => onStartRecording(hasTrailContent)}
              >
                <Play size={14} fill="currentColor" />
                <span>{hasTrailContent ? 'Seguir grabando GPS' : 'Iniciar exploración GPS'}</span>
              </button>

              {hasTrailContent && (
                <button
                  type="button"
                  className="explore-icon-btn subtle"
                  onClick={onClearExploration}
                  title="Borrar camino actual y empezar de cero"
                  aria-label="Borrar camino actual"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </section>
        )}

        {isActive && (
          <section
            className={`explore-live-card ${isRecording ? 'is-recording' : 'is-paused'}`}
            aria-label="Grabación de camino en vivo"
          >
            <div className="live-trip-header">
              <div className="live-status-badge">
                <span className={`live-dot ${isRecording ? 'pulsing-amber' : 'paused'}`} />
                <span>{isRecording ? 'Marcando camino' : 'En pausa'}</span>
              </div>

              <div className="live-header-right">
                <span className="live-gps-pill" title="Precisión de señal GPS">
                  <Navigation size={11} />
                  {session.accuracyMeters !== null
                    ? `GPS ±${session.accuracyMeters} m`
                    : 'Buscando GPS...'}
                </span>

                <button
                  type="button"
                  className={`live-follow-btn ${followUser ? 'active' : ''}`}
                  onClick={onToggleFollow}
                  title={
                    followUser
                      ? 'Siguiendo tu ubicación en el mapa'
                      : 'Activar seguimiento en el mapa'
                  }
                  aria-label="Seguir ubicación en el mapa"
                  aria-pressed={followUser}
                >
                  <LocateFixed size={14} />
                </button>
              </div>
            </div>

            <div className="live-metrics-grid">
              <div className="live-metric-box speed">
                <span className="live-metric-label">
                  <Gauge size={12} />
                  Velocidad
                </span>
                <div className="live-metric-reading">
                  <strong className="live-speed-num">{formatSpeedKmh(session.speedKmh)}</strong>
                  <span className="live-metric-unit">km/h</span>
                </div>
              </div>

              <div className="live-metric-box">
                <span className="live-metric-label">
                  <Clock size={12} />
                  Tiempo
                </span>
                <div className="live-metric-reading">
                  <strong className="live-mono">{formatElapsedTime(session.elapsedSeconds)}</strong>
                </div>
              </div>

              <div className="live-metric-box">
                <span className="live-metric-label">
                  <RouteIcon size={12} />
                  Camino
                </span>
                <div className="live-metric-reading">
                  <strong className="live-mono">
                    {formatTripKilometers(session.distanceMeters)}
                  </strong>
                  <span className="live-metric-unit">km</span>
                </div>
              </div>
            </div>

            <div className="live-substats">
              <span>
                Puntos: <strong>{session.track.length}</strong>
              </span>
              <span>·</span>
              <span>
                Hitos: <strong>{session.markers.length}</strong>
              </span>
              <span>·</span>
              <span>
                Máx: <strong>{formatSpeedKmh(session.maxSpeedKmh)} km/h</strong>
              </span>
            </div>

            {session.error && (
              <div className="live-gps-warning" role="status">
                <AlertCircle size={14} />
                <span>{session.error}</span>
              </div>
            )}

            <div className="live-trip-controls">
              {isRecording ? (
                <button type="button" className="live-btn secondary" onClick={onPauseRecording}>
                  <Pause size={14} />
                  <span>Pausar</span>
                </button>
              ) : (
                <button type="button" className="live-btn primary" onClick={onResumeRecording}>
                  <Play size={14} fill="currentColor" />
                  <span>Reanudar</span>
                </button>
              )}

              <button type="button" className="live-btn danger" onClick={onFinishRecording}>
                <Square size={13} fill="currentColor" />
                <span>Finalizar</span>
              </button>
            </div>
          </section>
        )}

        {isFinished && (
          <section className="live-summary-card" aria-label="Resumen de exploración">
            <div className="live-summary-head">
              <div className="live-summary-title">
                <Flag size={15} />
                <span>Exploración finalizada</span>
              </div>
              <button
                type="button"
                className="mini-action-btn"
                onClick={onClearExploration}
                title="Limpiar y comenzar nueva exploración"
              >
                <Trash2 size={14} />
              </button>
            </div>

            <div className="live-summary-grid">
              <div className="live-summary-stat">
                <span>Camino marcado</span>
                <strong>{formatTripKilometers(session.distanceMeters)} km</strong>
              </div>
              <div className="live-summary-stat">
                <span>Tiempo</span>
                <strong>{formatElapsedTime(session.elapsedSeconds)}</strong>
              </div>
              <div className="live-summary-stat">
                <span>Puntos / Hitos</span>
                <strong>
                  {session.track.length} / {session.markers.length}
                </strong>
              </div>
              <div className="live-summary-stat">
                <span>Vel. máxima</span>
                <strong>{formatSpeedKmh(session.maxSpeedKmh)} km/h</strong>
              </div>
            </div>

            <div className="live-summary-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => onStartRecording(true)}
              >
                <Play size={14} fill="currentColor" />
                <span>Seguir marcando</span>
              </button>
              <button type="button" className="btn-secondary" onClick={onClearExploration}>
                Nuevo camino
              </button>
            </div>
          </section>
        )}

        {/* Map tap mode controls */}
        <section className="explore-card" aria-label="Acción al tocar el mapa">
          <div className="explore-card-head">
            <span className="explore-card-title">
              <Compass size={14} />
              <span>Al tocar el mapa</span>
            </span>

            {hasTrailContent && (
              <div className="explore-mini-tools">
                {session.track.length > 0 && (
                  <button
                    type="button"
                    className="explore-mini-btn"
                    onClick={onUndoLastPoint}
                    title="Deshacer último punto del camino"
                  >
                    <Undo2 size={12} />
                    <span>Deshacer</span>
                  </button>
                )}
                <button
                  type="button"
                  className="explore-mini-btn"
                  onClick={onFitTrail}
                  title="Ver todo el camino marcado"
                >
                  <Maximize2 size={12} />
                </button>
              </div>
            )}
          </div>

          <div className="explore-tap-segmented" role="radiogroup" aria-label="Modo de toque en mapa">
            <button
              type="button"
              role="radio"
              aria-checked={tapAction === 'path'}
              className={`explore-tap-btn ${tapAction === 'path' ? 'active' : ''}`}
              onClick={() => onChangeTapAction('path')}
            >
              <Footprints size={13} />
              <span>Marcar camino</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={tapAction === 'marker'}
              className={`explore-tap-btn ${tapAction === 'marker' ? 'active' : ''}`}
              onClick={() => onChangeTapAction('marker')}
            >
              <MapPin size={13} />
              <span>Poner hito</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={tapAction === 'off'}
              className={`explore-tap-btn ${tapAction === 'off' ? 'active' : ''}`}
              onClick={() => onChangeTapAction('off')}
            >
              <Hand size={13} />
              <span>Solo mover</span>
            </button>
          </div>

          <p className="explore-tap-hint">
            {tapAction === 'path'
              ? 'Toca cualquier punto del mapa para ir trazando el camino paso a paso.'
              : tapAction === 'marker'
                ? 'Toca el mapa para guardar un hito o lugar importante en esa ubicación.'
                : 'Arrastra y explora el mapa libremente sin agregar puntos al tocar.'}
          </p>
        </section>

        {/* Quick checkpoint / marker creator */}
        <section className="explore-card" aria-label="Marcar puntos de interés en el camino">
          <div className="explore-card-head">
            <span className="explore-card-title">
              <MapPin size={14} />
              <span>Hitos del camino ({session.markers.length})</span>
            </span>
          </div>

          <div className="explore-cat-row" role="radiogroup" aria-label="Categoría del hito">
            {CATEGORY_OPTIONS.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="radio"
                aria-checked={selectedCategory === cat.id}
                className={`explore-cat-chip ${cat.id} ${
                  selectedCategory === cat.id ? 'active' : ''
                }`}
                onClick={() => onChangeCategory(cat.id)}
              >
                {cat.icon}
                <span>{cat.label}</span>
              </button>
            ))}
          </div>

          <form className="explore-marker-form" onSubmit={handleQuickMark}>
            <input
              type="text"
              className="text-field"
              placeholder="Nombre opcional (ej. Desvío cascada, Mirador)"
              value={markerName}
              onChange={(e) => setMarkerName(e.target.value)}
            />
            <input
              type="text"
              className="text-field"
              placeholder="Nota breve (opcional)"
              value={markerNote}
              onChange={(e) => setMarkerNote(e.target.value)}
            />
            <button type="submit" className="btn-explore-mark full-width">
              <Plus size={14} />
              <span>Marcar ubicación actual</span>
            </button>
          </form>

          {session.markers.length > 0 && (
            <div className="explore-markers-list">
              {session.markers.map((marker, idx) => {
                const timeText = new Date(marker.createdAt).toLocaleTimeString('es-CO', {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div
                    key={marker.id}
                    className={`explore-marker-item ${
                      focusedMarkerId === marker.id ? 'focused' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="explore-marker-main"
                      onClick={() => onFocusMarker(marker)}
                    >
                      <span className={`explore-marker-badge ${marker.category}`}>
                        {idx + 1}
                      </span>
                      <div className="explore-marker-info">
                        <strong>{marker.name}</strong>
                        <span>
                          {getCategoryLabel(marker.category)} · {timeText}
                          {marker.distanceFromStartMeters > 0
                            ? ` · ${formatDistance(marker.distanceFromStartMeters)}`
                            : ''}
                        </span>
                        {marker.note && <em className="explore-marker-note">{marker.note}</em>}
                      </div>
                    </button>
                    <button
                      type="button"
                      className="mini-action-btn danger"
                      onClick={() => onRemoveMarker(marker.id)}
                      title="Eliminar hito"
                      aria-label={`Eliminar hito ${marker.name}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Actions: Return to start, convert to route, export GPX, save */}
        {hasTrailContent && (
          <section className="explore-card" aria-label="Acciones del camino explorado">
            <div className="explore-card-head">
              <span className="explore-card-title">
                <Bookmark size={14} />
                <span>Guardar y usar recorrido</span>
              </span>
            </div>

            <form className="explore-save-row" onSubmit={handleSaveSubmit}>
              <input
                type="text"
                className="text-field"
                placeholder="Nombre de esta exploración..."
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
              />
              <button type="submit" className="btn-primary">
                Guardar
              </button>
            </form>

            <div className="explore-actions-grid">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onExportGpx(saveName)}
              >
                <Download size={14} />
                <span>Exportar GPX</span>
              </button>

              <button
                type="button"
                className="btn-secondary"
                onClick={onReturnToStart}
                disabled={session.track.length < 2}
                title="Trazar una ruta en carro desde tu punto actual hasta el inicio de la exploración"
              >
                <Home size={14} />
                <span>Volver al inicio</span>
              </button>

              <button
                type="button"
                className="btn-secondary full-span"
                onClick={onConvertToRoute}
                disabled={!canRouteActions}
                title="Convertir los hitos y puntos de esta exploración en una ruta de viaje planificada"
              >
                <RouteIcon size={14} />
                <span>Convertir en ruta de viaje</span>
              </button>
            </div>
          </section>
        )}

        {/* Saved explorations history */}
        <section className="explore-card" aria-label="Exploraciones guardadas">
          <div className="explore-card-head">
            <span className="explore-card-title">
              <FolderOpen size={14} />
              <span>Exploraciones guardadas ({savedExplorations.length})</span>
            </span>
          </div>

          {savedExplorations.length === 0 ? (
            <p className="explore-empty-note">
              Guarda los caminos que vayas explorando para volver a verlos o exportarlos cuando
              quieras.
            </p>
          ) : (
            <div className="explore-saved-list">
              {savedExplorations.map((item) => {
                const dateLabel = new Date(item.createdAt).toLocaleDateString('es-CO', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                });
                return (
                  <div key={item.id} className="explore-saved-item">
                    <div className="saved-trip-head">
                      <strong>{item.name}</strong>
                      <button
                        type="button"
                        className="mini-action-btn danger"
                        onClick={() => onDeleteExploration(item.id)}
                        title="Eliminar exploración guardada"
                        aria-label={`Eliminar ${item.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="saved-trip-meta">
                      <span>{formatDistance(item.distanceMeters)}</span>
                      <span>· {item.track.length} pts</span>
                      <span>· {item.markers.length} hitos</span>
                    </div>
                    <div className="saved-trip-date">
                      <Calendar size={11} />
                      <span>{dateLabel}</span>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary full-width"
                      onClick={() => onLoadExploration(item)}
                    >
                      Cargar camino en el mapa
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }
);

ExplorationPanel.displayName = 'ExplorationPanel';

export default ExplorationPanel;
