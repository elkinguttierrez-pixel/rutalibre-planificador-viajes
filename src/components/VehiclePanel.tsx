import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Car,
  Droplets,
  Fuel,
  Gauge,
  History,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { VehicleAutonomyStats, VehicleProfile } from '../types';
import { formatDecimal, formatWholeKm } from '../utils/fuel';

interface VehiclePanelProps {
  profile: VehicleProfile;
  stats: VehicleAutonomyStats;
  prefillDistanceKm?: number | null;
  onConsumePrefill?: () => void;
  onUpdateConfig: (name: string, tankCapacityGallons: number) => void;
  onAddRefuel: (distanceKm: number, gallons: number, notes?: string) => void;
  onDeleteRefuel: (id: string) => void;
  onClearRefuels: () => void;
}

export const VehiclePanel: React.FC<VehiclePanelProps> = React.memo(
  ({
    profile,
    stats,
    prefillDistanceKm,
    onConsumePrefill,
    onUpdateConfig,
    onAddRefuel,
    onDeleteRefuel,
    onClearRefuels,
  }) => {
    const [vehicleName, setVehicleName] = useState(profile.name);
    const [capacityInput, setCapacityInput] = useState(
      profile.tankCapacityGallons !== null ? String(profile.tankCapacityGallons) : ''
    );

    const [distanceInput, setDistanceInput] = useState('');
    const [gallonsInput, setGallonsInput] = useState('');
    const [notesInput, setNotesInput] = useState('');

    // Sync config inputs if profile updates externally
    useEffect(() => {
      setVehicleName(profile.name);
      setCapacityInput(
        profile.tankCapacityGallons !== null ? String(profile.tankCapacityGallons) : ''
      );
    }, [profile.name, profile.tankCapacityGallons]);

    // Prefill kilometers when jumping from a finished live trip
    useEffect(() => {
      if (prefillDistanceKm && prefillDistanceKm > 0) {
        setDistanceInput(prefillDistanceKm.toFixed(1));
        onConsumePrefill?.();
      }
    }, [prefillDistanceKm, onConsumePrefill]);

    const parsedCapacity = Number(capacityInput.replace(',', '.'));
    const validCapacityPreview = Number.isFinite(parsedCapacity) && parsedCapacity > 0;

    const parsedDist = Number(distanceInput.replace(',', '.'));
    const parsedGal = Number(gallonsInput.replace(',', '.'));
    const validRefuelPreview =
      Number.isFinite(parsedDist) && parsedDist > 0 && Number.isFinite(parsedGal) && parsedGal > 0;

    const refuelPreviewKmPerGal = validRefuelPreview ? parsedDist / parsedGal : null;
    const projectedAvgKmPerGal = validRefuelPreview
      ? (stats.totalTrackedKm + parsedDist) / (stats.totalTrackedGallons + parsedGal)
      : null;
    const projectedAutonomyKm =
      projectedAvgKmPerGal !== null && stats.isConfigured
        ? stats.tankCapacityGallons * projectedAvgKmPerGal
        : null;

    const handleSaveVehicle = (e: React.FormEvent) => {
      e.preventDefault();
      if (!validCapacityPreview) return;
      onUpdateConfig(vehicleName, parsedCapacity);
    };

    const handleSubmitRefuel = (e: React.FormEvent) => {
      e.preventDefault();
      if (!validRefuelPreview) return;
      onAddRefuel(parsedDist, parsedGal, notesInput);
      setDistanceInput('');
      setGallonsInput('');
      setNotesInput('');
    };

    return (
      <div className="vehicle-panel">
        {/* Autonomy summary banner */}
        {stats.isConfigured ? (
          <section className="autonomy-hero-card" aria-label="Autonomía del vehículo">
            <div className="autonomy-hero-top">
              <span className="autonomy-vehicle-name">
                <Car size={14} />
                {profile.name}
              </span>
              <span className={`autonomy-mode-badge ${stats.hasRealData ? 'real' : 'theoretical'}`}>
                {stats.hasRealData ? 'Consumo real' : 'Teórica · 40 km/gal'}
              </span>
            </div>

            <div className="autonomy-main-value">
              <span className="autonomy-caption">
                {stats.hasRealData ? 'Autonomía recalculada' : 'Autonomía teórica estimada'}
              </span>
              <strong>{formatWholeKm(stats.currentAutonomyKm)}</strong>
            </div>

            <div className="autonomy-stats-row">
              <div className="autonomy-stat-pill">
                <span>Depósito</span>
                <strong>{formatDecimal(stats.tankCapacityGallons, 1)} gal</strong>
              </div>
              <div className="autonomy-stat-pill">
                <span>{stats.hasRealData ? 'Promedio real' : 'Valor base'}</span>
                <strong>{formatDecimal(stats.effectiveKmPerGallon, 1)} km/gal</strong>
              </div>
              <div className="autonomy-stat-pill">
                <span>Llenadas</span>
                <strong>{profile.refuels.length}</strong>
              </div>
            </div>

            {stats.hasRealData && (
              <div className="autonomy-compare-note">
                <TrendingUp size={13} />
                <span>
                  Teórica inicial (40 km/gal):{' '}
                  <strong>{formatWholeKm(stats.theoreticalAutonomyKm)}</strong>
                </span>
              </div>
            )}
          </section>
        ) : (
          <div className="autonomy-empty-banner">
            <div className="autonomy-empty-icon">
              <Fuel size={18} />
            </div>
            <div>
              <strong>Configura tu depósito de combustible</strong>
              <p>
                Ingresa los galones de tu tanque para calcular la autonomía teórica con base de{' '}
                <strong>40 km/galón</strong> y luego ajústala automáticamente con cada llenada.
              </p>
            </div>
          </div>
        )}

        {/* Vehicle configuration form */}
        <form className="vehicle-card" onSubmit={handleSaveVehicle}>
          <div className="vehicle-card-title">
            <Fuel size={15} />
            <span>Configuración del vehículo</span>
          </div>

          <label className="field-group">
            <span className="field-label">Nombre o modelo (opcional)</span>
            <input
              type="text"
              className="text-field"
              placeholder="Ej. Mi carro, Duster, Mazda 3..."
              value={vehicleName}
              onChange={(e) => setVehicleName(e.target.value)}
            />
          </label>

          <label className="field-group">
            <span className="field-label">Capacidad del depósito (galones)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0.5"
              max="200"
              className="text-field"
              placeholder="Ej. 12"
              value={capacityInput}
              onChange={(e) => setCapacityInput(e.target.value)}
              required
            />
          </label>

          <div className="base-rate-info">
            <Gauge size={13} />
            <span>
              Rendimiento teórico fijo inicial: <strong>{stats.baseKmPerGallon} km/gal</strong>
              {validCapacityPreview && !stats.hasRealData && (
                <>
                  {' '}
                  → <strong>{formatWholeKm(parsedCapacity * stats.baseKmPerGallon)}</strong>
                </>
              )}
            </span>
          </div>

          <button
            type="submit"
            className="btn-primary full-width"
            disabled={!validCapacityPreview}
          >
            <Save size={14} />
            <span>
              {stats.isConfigured ? 'Actualizar capacidad del depósito' : 'Guardar y calcular autonomía'}
            </span>
          </button>
        </form>

        {/* Log full-tank refill form */}
        <form className="vehicle-card" onSubmit={handleSubmitRefuel}>
          <div className="vehicle-card-title">
            <Droplets size={15} />
            <span>Registrar llenada del depósito</span>
          </div>
          <p className="helper-note">
            Cada vez que llenes el tanque, ingresa los kilómetros recorridos y los galones cargados
            para calcular tu consumo promedio real y recalcular la autonomía.
          </p>

          <div className="field-row-2">
            <label className="field-group">
              <span className="field-label">Km recorridos</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0.1"
                max="10000"
                className="text-field"
                placeholder="Ej. 380"
                value={distanceInput}
                onChange={(e) => setDistanceInput(e.target.value)}
                required
              />
            </label>

            <label className="field-group">
              <span className="field-label">Galones cargados</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.05"
                max="200"
                className="text-field"
                placeholder="Ej. 9.5"
                value={gallonsInput}
                onChange={(e) => setGallonsInput(e.target.value)}
                required
              />
            </label>
          </div>

          <input
            type="text"
            className="text-field"
            placeholder="Nota opcional (ej. Ruta carretera, ciudad...)"
            value={notesInput}
            onChange={(e) => setNotesInput(e.target.value)}
          />

          {refuelPreviewKmPerGal !== null && (
            <div className="refuel-live-preview">
              <div>
                Esta llenada: <strong>{formatDecimal(refuelPreviewKmPerGal, 1)} km/gal</strong>
              </div>
              {projectedAvgKmPerGal !== null && (
                <div>
                  Nuevo promedio: <strong>{formatDecimal(projectedAvgKmPerGal, 1)} km/gal</strong>
                  {projectedAutonomyKm !== null && (
                    <>
                      {' '}
                      · Autonomía: <strong>{formatWholeKm(projectedAutonomyKm)}</strong>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            className="btn-primary full-width"
            disabled={!validRefuelPreview}
          >
            <Plus size={15} />
            <span>Registrar llenada y recalcular</span>
          </button>
        </form>

        {/* Refuel history */}
        <div className="saved-list-section">
          <div className="refuel-history-head">
            <div className="section-mini-title" style={{ marginBottom: 0 }}>
              <History size={13} />
              <span>Historial de llenadas ({profile.refuels.length})</span>
            </div>

            {profile.refuels.length > 0 && (
              <button
                type="button"
                className="reset-history-btn"
                onClick={onClearRefuels}
                title="Borrar historial y volver al valor fijo de 40 km/gal"
              >
                <RotateCcw size={11} />
                <span>Reiniciar a 40 km/gal</span>
              </button>
            )}
          </div>

          {profile.refuels.length === 0 ? (
            <div className="empty-saved">
              Aún no hay llenadas registradas. Se está usando el rendimiento teórico fijo de{' '}
              <strong>40 km/galón</strong>.
            </div>
          ) : (
            <div className="saved-list">
              {profile.refuels.map((entry) => {
                const dateLabel = new Date(entry.date).toLocaleDateString('es-CO', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                });

                return (
                  <div key={entry.id} className="refuel-entry-card">
                    <div className="refuel-entry-top">
                      <strong className="refuel-rate">
                        {formatDecimal(entry.kmPerGallon, 1)} km/gal
                      </strong>
                      <button
                        type="button"
                        className="mini-action-btn danger"
                        onClick={() => onDeleteRefuel(entry.id)}
                        title="Eliminar registro"
                        aria-label="Eliminar registro de llenada"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="refuel-entry-meta">
                      <span>{formatDecimal(entry.distanceKm, 1)} km</span>
                      <span>·</span>
                      <span>{formatDecimal(entry.gallons, 2)} gal</span>
                      <span>·</span>
                      <span className="refuel-date">
                        <Calendar size={11} /> {dateLabel}
                      </span>
                    </div>
                    {entry.notes && <p className="saved-trip-notes">{entry.notes}</p>}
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

VehiclePanel.displayName = 'VehiclePanel';

export default VehiclePanel;
