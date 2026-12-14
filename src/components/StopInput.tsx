import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Crosshair,
  GripVertical,
  Loader2,
  MapPin,
  MousePointerClick,
  Trash2,
  X,
} from 'lucide-react';
import { DWELL_OPTIONS } from '../config/constants';
import { searchPlaces } from '../services/geocoding';
import { LatLng, SearchResult, Waypoint } from '../types';
import { formatDistance, formatDuration } from '../utils/format';

export interface StopLegMeta {
  distanceMeters: number;
  durationSeconds: number;
  etaText: string;
  dayOffset: number;
}

interface StopInputProps {
  waypoint: Waypoint;
  index: number;
  total: number;
  mapCenterRef: React.RefObject<LatLng>;
  isPicking: boolean;
  shouldAutoFocus?: boolean;
  onAutoFocusHandled?: () => void;
  legMeta?: StopLegMeta;
  isDragging?: boolean;
  dropPosition?: 'above' | 'below' | null;
  onDragStart?: (index: number) => void;
  onDragOverRow?: (index: number, position: 'above' | 'below') => void;
  onDropRow?: (index: number, position: 'above' | 'below') => void;
  onDragEnd?: () => void;
  onSelectPlace: (id: string, result: SearchResult) => void;
  onClear: (id: string) => void;
  onRemove?: (id: string) => void;
  onMoveUp?: (index: number) => void;
  onMoveDown?: (index: number) => void;
  onStartPickOnMap: (id: string) => void;
  onUseCurrentLocation?: (id: string) => void;
  onChangeDwell?: (id: string, minutes: number) => void;
}

export const StopInput: React.FC<StopInputProps> = React.memo(
  ({
    waypoint,
    index,
    total,
    mapCenterRef,
    isPicking,
    shouldAutoFocus = false,
    onAutoFocusHandled,
    legMeta,
    isDragging = false,
    dropPosition = null,
    onDragStart,
    onDragOverRow,
    onDropRow,
    onDragEnd,
    onSelectPlace,
    onClear,
    onRemove,
    onMoveUp,
    onMoveDown,
    onStartPickOnMap,
    onUseCurrentLocation,
    onChangeDwell,
  }) => {
    const isOrigin = index === 0;
    const isDestination = index === total - 1;
    const isIntermediate = !isOrigin && !isDestination;
    const hasCoords = waypoint.lat !== null && waypoint.lng !== null;

    const [query, setQuery] = useState(waypoint.shortName || waypoint.label);
    const [results, setResults] = useState<SearchResult[]>([]);
    const [loading, setLoading] = useState(false);
    const [open, setOpen] = useState(false);
    const [highlighted, setHighlighted] = useState(0);
    const [hasSearched, setHasSearched] = useState(false);

    const containerRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const userTypedRef = useRef(false);

    // Auto-focus newly added intermediate stops
    useEffect(() => {
      if (!shouldAutoFocus) return;
      inputRef.current?.focus();
      onAutoFocusHandled?.();
    }, [shouldAutoFocus, onAutoFocusHandled]);

    // Sync external updates (marker drag, map click, reordering, loading saved trip)
    useEffect(() => {
      userTypedRef.current = false;
      setQuery(waypoint.shortName || waypoint.label);
      setOpen(false);
      setResults([]);
      setHasSearched(false);
    }, [waypoint.shortName, waypoint.label, waypoint.lat, waypoint.lng]);

    // Close dropdown on outside click
    useEffect(() => {
      const handleOutside = (e: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
          setOpen(false);
        }
      };
      document.addEventListener('mousedown', handleOutside);
      return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    // Debounced OSM search — only fires on user typing, not map panning
    useEffect(() => {
      if (!userTypedRef.current) {
        return;
      }

      const trimmed = query.trim();
      if (trimmed.length < 2) {
        setResults([]);
        setHasSearched(false);
        setLoading(false);
        setOpen(false);
        return;
      }

      const controller = new AbortController();
      const timer = window.setTimeout(async () => {
        setLoading(true);
        try {
          const items = await searchPlaces(trimmed, mapCenterRef.current, controller.signal);
          if (!userTypedRef.current || controller.signal.aborted) return;
          setResults(items);
          setHighlighted(0);
          setHasSearched(true);
          setOpen(true);
        } catch (err) {
          if ((err as Error).name !== 'AbortError') {
            setResults([]);
            setHasSearched(true);
          }
        } finally {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        }
      }, 340);

      return () => {
        window.clearTimeout(timer);
        controller.abort();
      };
    }, [query, mapCenterRef]);

    const handleChoose = (item: SearchResult) => {
      userTypedRef.current = false;
      setQuery(item.name);
      setOpen(false);
      setResults([]);
      setHasSearched(false);
      onSelectPlace(waypoint.id, item);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (!open || results.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlighted((prev) => (prev + 1) % results.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlighted((prev) => (prev - 1 + results.length) % results.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const target = results[highlighted] ?? results[0];
        if (target) handleChoose(target);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const placeholder = isOrigin
      ? '¿Desde dónde sales? (ciudad, dirección...)'
      : isDestination
        ? '¿A dónde vas? (destino final)'
        : `Parada intermedia ${index}...`;

    const badgeLabel = isOrigin ? 'A' : isDestination ? 'B' : String(index);
    const badgeClass = isOrigin
      ? 'badge-origin'
      : isDestination
        ? 'badge-dest'
        : hasCoords
          ? 'badge-stop'
          : 'badge-stop badge-pending';

    const rowClasses = [
      'stop-row',
      isIntermediate ? 'is-intermediate' : '',
      isPicking ? 'is-picking' : '',
      isDragging ? 'is-dragging' : '',
      dropPosition === 'above' ? 'drop-above' : '',
      dropPosition === 'below' ? 'drop-below' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const handleRowDragOver = (e: React.DragEvent<HTMLDivElement>) => {
      if (!onDragOverRow) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const rect = e.currentTarget.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      onDragOverRow(index, e.clientY < midY ? 'above' : 'below');
    };

    const handleRowDrop = (e: React.DragEvent<HTMLDivElement>) => {
      if (!onDropRow) return;
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      onDropRow(index, e.clientY < midY ? 'above' : 'below');
    };

    return (
      <div
        ref={containerRef}
        className={rowClasses}
        onDragOver={handleRowDragOver}
        onDrop={handleRowDrop}
      >
        <div className="stop-rail">
          <span
            className={`stop-badge ${badgeClass}`}
            title={
              isOrigin
                ? 'Origen'
                : isDestination
                  ? 'Destino'
                  : hasCoords
                    ? `Parada ${index}`
                    : `Parada ${index} (sin ubicación)`
            }
          >
            {badgeLabel}
          </span>
          {!isDestination && <span className="stop-connector" />}
        </div>

        <div className="stop-body">
          <div className="stop-input-wrap">
            {total > 2 && onDragStart && (
              <span
                className="stop-drag-handle"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(index));
                  onDragStart(index);
                }}
                onDragEnd={() => onDragEnd?.()}
                title="Arrastra para reordenar"
                aria-label="Arrastra para reordenar"
              >
                <GripVertical size={14} />
              </span>
            )}

            <input
              ref={inputRef}
              type="text"
              className="stop-input"
              value={query}
              placeholder={placeholder}
              aria-label={placeholder}
              autoComplete="off"
              onFocus={() => {
                if (results.length > 0) setOpen(true);
              }}
              onChange={(e) => {
                const nextVal = e.target.value;
                userTypedRef.current = true;
                setQuery(nextVal);
                if (nextVal.trim() === '') {
                  userTypedRef.current = false;
                  onClear(waypoint.id);
                }
              }}
              onKeyDown={handleKeyDown}
            />

            <div className="stop-inline-actions">
              {loading && <Loader2 size={15} className="spin muted-icon" />}

              {!loading && query && (
                <button
                  type="button"
                  className="icon-btn-tiny"
                  onClick={() => {
                    userTypedRef.current = false;
                    setQuery('');
                    setResults([]);
                    setHasSearched(false);
                    setOpen(false);
                    onClear(waypoint.id);
                  }}
                  title="Limpiar campo"
                  aria-label="Limpiar campo"
                >
                  <X size={14} />
                </button>
              )}

              {isOrigin && onUseCurrentLocation && (
                <button
                  type="button"
                  className="icon-btn-tiny"
                  onClick={() => onUseCurrentLocation(waypoint.id)}
                  title="Usar mi ubicación actual"
                  aria-label="Usar mi ubicación actual"
                >
                  <Crosshair size={14} />
                </button>
              )}

              <button
                type="button"
                className={`icon-btn-tiny ${isPicking ? 'active' : ''}`}
                onClick={() => onStartPickOnMap(waypoint.id)}
                title="Seleccionar en el mapa"
                aria-label="Seleccionar en el mapa"
              >
                <MousePointerClick size={14} />
              </button>
            </div>
          </div>

          <div className="stop-meta-row">
            <div className="stop-meta-left">
              {isIntermediate && onChangeDwell && (
                <label className="dwell-chip" title="Tiempo estimado de descanso o parada">
                  <Clock size={11} />
                  <select
                    value={waypoint.dwellMinutes}
                    onChange={(e) => onChangeDwell(waypoint.id, Number(e.target.value))}
                    aria-label="Duración de la parada"
                  >
                    {DWELL_OPTIONS.map((min) => (
                      <option key={min} value={min}>
                        {min === 0 ? 'De paso' : min >= 60 ? `${min / 60} h` : `${min} min`}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {legMeta ? (
                <span
                  className="stop-eta-chip"
                  title={`Tramo: ${formatDistance(legMeta.distanceMeters)} · ${formatDuration(legMeta.durationSeconds)}`}
                >
                  <strong>{legMeta.etaText}</strong>
                  {legMeta.dayOffset > 0 && <sup className="stop-day-sup">+{legMeta.dayOffset}d</sup>}
                  <span>· {formatDistance(legMeta.distanceMeters)}</span>
                </span>
              ) : isIntermediate && !hasCoords ? (
                <span className="stop-pending-hint">Escribe o haz clic en el mapa</span>
              ) : (
                hasCoords &&
                !isIntermediate && (
                  <span className="coords-hint">
                    {waypoint.lat!.toFixed(4)}, {waypoint.lng!.toFixed(4)}
                  </span>
                )
              )}
            </div>

            <div className="stop-order-btns">
              {index > 0 && onMoveUp && (
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() => onMoveUp(index)}
                  title="Subir parada"
                  aria-label="Subir parada"
                >
                  <ArrowUp size={13} />
                </button>
              )}
              {index < total - 1 && onMoveDown && (
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() => onMoveDown(index)}
                  title="Bajar parada"
                  aria-label="Bajar parada"
                >
                  <ArrowDown size={13} />
                </button>
              )}
              {isIntermediate && onRemove && (
                <button
                  type="button"
                  className="mini-action-btn danger"
                  onClick={() => onRemove(waypoint.id)}
                  title="Eliminar parada"
                  aria-label="Eliminar parada"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>

          {open && (results.length > 0 || (hasSearched && !loading)) && (
            <div className="autocomplete-menu" role="listbox">
              {results.length === 0 ? (
                <div className="autocomplete-empty">
                  No se encontraron lugares. Prueba con ciudad + país o haz clic en el mapa.
                </div>
              ) : (
                results.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={idx === highlighted}
                    className={`autocomplete-item ${idx === highlighted ? 'highlighted' : ''}`}
                    onClick={() => handleChoose(item)}
                    onMouseEnter={() => setHighlighted(idx)}
                  >
                    <MapPin size={15} className="autocomplete-pin" />
                    <div className="autocomplete-text">
                      <span className="autocomplete-name">{item.name}</span>
                      <span className="autocomplete-sub">{item.subtitle}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    );
  }
);

StopInput.displayName = 'StopInput';
