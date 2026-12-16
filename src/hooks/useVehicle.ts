import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefuelEntry, VehicleProfile } from '../types';
import { createId } from '../utils/format';
import { computeVehicleAutonomy, formatDecimal, formatWholeKm } from '../utils/fuel';
import { loadVehicleProfile, saveVehicleProfile } from '../utils/storage';

export function useVehicle(showToast: (message: string) => void) {
  const [profile, setProfile] = useState<VehicleProfile>(() => loadVehicleProfile());

  useEffect(() => {
    saveVehicleProfile(profile);
  }, [profile]);

  const stats = useMemo(() => computeVehicleAutonomy(profile), [profile]);

  const updateVehicleConfig = useCallback(
    (name: string, tankCapacityGallons: number) => {
      if (!Number.isFinite(tankCapacityGallons) || tankCapacityGallons <= 0) {
        showToast('Ingresa una capacidad válida en galones');
        return;
      }

      const cleanName = name.trim() || 'Mi vehículo';
      const roundedCapacity = Math.round(tankCapacityGallons * 100) / 100;

      setProfile((prev) => {
        const next: VehicleProfile = {
          ...prev,
          name: cleanName,
          tankCapacityGallons: roundedCapacity,
        };
        const nextStats = computeVehicleAutonomy(next);
        const label = nextStats.hasRealData
          ? `Autonomía recalculada: ${formatWholeKm(nextStats.currentAutonomyKm)}`
          : `Autonomía teórica: ${formatWholeKm(nextStats.theoreticalAutonomyKm)} (40 km/gal)`;
        showToast(`Vehículo guardado · ${label}`);
        return next;
      });
    },
    [showToast]
  );

  const addRefuel = useCallback(
    (distanceKm: number, gallons: number, notes?: string) => {
      if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
        showToast('Ingresa los kilómetros recorridos (mayor a 0)');
        return;
      }
      if (!Number.isFinite(gallons) || gallons <= 0) {
        showToast('Ingresa los galones cargados (mayor a 0)');
        return;
      }

      const kmPerGallon = distanceKm / gallons;
      const entry: RefuelEntry = {
        id: createId('refuel'),
        date: new Date().toISOString(),
        distanceKm: Math.round(distanceKm * 100) / 100,
        gallons: Math.round(gallons * 100) / 100,
        kmPerGallon,
        notes: notes?.trim() || undefined,
      };

      setProfile((prev) => {
        const next: VehicleProfile = {
          ...prev,
          refuels: [entry, ...prev.refuels],
        };
        const nextStats = computeVehicleAutonomy(next);
        const avgText = formatDecimal(nextStats.effectiveKmPerGallon, 1);
        const autonomyMsg = nextStats.isConfigured
          ? ` · Nueva autonomía: ${formatWholeKm(nextStats.currentAutonomyKm)}`
          : '';
        showToast(`Llenada registrada · Promedio: ${avgText} km/gal${autonomyMsg}`);
        return next;
      });
    },
    [showToast]
  );

  const deleteRefuel = useCallback(
    (id: string) => {
      setProfile((prev) => ({
        ...prev,
        refuels: prev.refuels.filter((r) => r.id !== id),
      }));
      showToast('Registro de llenada eliminado · Autonomía actualizada');
    },
    [showToast]
  );

  const clearRefuels = useCallback(() => {
    setProfile((prev) => ({
      ...prev,
      refuels: [],
    }));
    showToast('Historial borrado · Volvió a autonomía teórica (40 km/gal)');
  }, [showToast]);

  return useMemo(
    () => ({
      profile,
      stats,
      updateVehicleConfig,
      addRefuel,
      deleteRefuel,
      clearRefuels,
    }),
    [profile, stats, updateVehicleConfig, addRefuel, deleteRefuel, clearRefuels]
  );
}
