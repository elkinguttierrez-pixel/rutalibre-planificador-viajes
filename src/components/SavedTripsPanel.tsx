import React, { useState } from 'react';
import { Bookmark, Calendar, FolderOpen, MapPin, Plus, Trash2 } from 'lucide-react';
import { SavedTrip, Waypoint } from '../types';
import { formatDistance, formatDuration } from '../utils/format';

interface SavedTripsPanelProps {
  trips: SavedTrip[];
  canSaveCurrent: boolean;
  defaultTripName: string;
  onSaveTrip: (name: string, notes: string) => void;
  onLoadTrip: (trip: SavedTrip) => void;
  onDeleteTrip: (id: string) => void;
}

export const SavedTripsPanel: React.FC<SavedTripsPanelProps> = React.memo(
  ({ trips, canSaveCurrent, defaultTripName, onSaveTrip, onLoadTrip, onDeleteTrip }) => {
    const [name, setName] = useState('');
    const [notes, setNotes] = useState('');

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const finalName = name.trim() || defaultTripName || 'Mi viaje en carro';
      onSaveTrip(finalName, notes.trim());
      setName('');
      setNotes('');
    };

    return (
      <div className="saved-panel">
        <form className="save-trip-form" onSubmit={handleSubmit}>
          <div className="save-form-title">
            <Bookmark size={15} />
            <span>Guardar viaje actual</span>
          </div>

          <input
            type="text"
            className="text-field"
            placeholder={defaultTripName || 'Ej. Vacaciones al Eje Cafetero'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={!canSaveCurrent}
          />

          <textarea
            className="text-area"
            rows={2}
            placeholder="Notas opcionales (peajes, horarios, recomendaciones...)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={!canSaveCurrent}
          />

          <button type="submit" className="btn-primary full-width" disabled={!canSaveCurrent}>
            <Plus size={15} />
            <span>Guardar esta ruta</span>
          </button>

          {!canSaveCurrent && (
            <p className="helper-note">
              Agrega al menos un origen y un destino para guardar el viaje.
            </p>
          )}
        </form>

        <div className="saved-list-section">
          <div className="section-mini-title">
            <FolderOpen size={13} />
            <span>Mis viajes guardados ({trips.length})</span>
          </div>

          {trips.length === 0 ? (
            <div className="empty-saved">
              Aún no tienes viajes guardados. Planifica una ruta y guárdala aquí para abrirla cuando
              salgas a carretera.
            </div>
          ) : (
            <div className="saved-list">
              {trips.map((trip) => {
                const validStops: Waypoint[] = trip.waypoints.filter(
                  (w) => w.lat !== null && w.lng !== null
                );
                const dateLabel = new Date(trip.createdAt).toLocaleDateString('es-CO', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                });

                return (
                  <div key={trip.id} className="saved-trip-card">
                    <div className="saved-trip-head">
                      <strong>{trip.name}</strong>
                      <button
                        type="button"
                        className="mini-action-btn danger"
                        onClick={() => onDeleteTrip(trip.id)}
                        title="Eliminar viaje"
                        aria-label="Eliminar viaje"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    <div className="saved-trip-meta">
                      <span>
                        <MapPin size={12} /> {validStops.length} puntos
                      </span>
                      {trip.distanceMeters !== undefined && (
                        <span>· {formatDistance(trip.distanceMeters)}</span>
                      )}
                      {trip.durationSeconds !== undefined && (
                        <span>· {formatDuration(trip.durationSeconds)}</span>
                      )}
                    </div>

                    <div className="saved-trip-date">
                      <Calendar size={11} />
                      <span>Guardado el {dateLabel}</span>
                    </div>

                    {trip.notes && <p className="saved-trip-notes">{trip.notes}</p>}

                    <button
                      type="button"
                      className="btn-secondary full-width"
                      onClick={() => onLoadTrip(trip)}
                    >
                      Cargar ruta en el mapa
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }
);

SavedTripsPanel.displayName = 'SavedTripsPanel';

export default SavedTripsPanel;
