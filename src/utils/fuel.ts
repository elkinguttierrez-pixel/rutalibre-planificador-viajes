import { DEFAULT_BASE_KM_PER_GALLON } from '../config/constants';
import { VehicleAutonomyStats, VehicleProfile } from '../types';

export function createDefaultVehicleProfile(): VehicleProfile {
  return {
    name: 'Mi vehículo',
    tankCapacityGallons: null,
    baseKmPerGallon: DEFAULT_BASE_KM_PER_GALLON,
    refuels: [],
  };
}

/**
 * Computes theoretical autonomy (40 km/gal), real average consumption after refuels,
 * and updated autonomy based on tank capacity.
 */
export function computeVehicleAutonomy(profile: VehicleProfile): VehicleAutonomyStats {
  const capacity =
    profile.tankCapacityGallons !== null &&
    Number.isFinite(profile.tankCapacityGallons) &&
    profile.tankCapacityGallons > 0
      ? profile.tankCapacityGallons
      : 0;

  const baseKmPerGallon =
    Number.isFinite(profile.baseKmPerGallon) && profile.baseKmPerGallon > 0
      ? profile.baseKmPerGallon
      : DEFAULT_BASE_KM_PER_GALLON;

  const totalTrackedKm = profile.refuels.reduce((sum, r) => sum + r.distanceKm, 0);
  const totalTrackedGallons = profile.refuels.reduce((sum, r) => sum + r.gallons, 0);

  const hasRealData = profile.refuels.length > 0 && totalTrackedGallons > 0 && totalTrackedKm > 0;
  const averageKmPerGallon = hasRealData ? totalTrackedKm / totalTrackedGallons : null;
  const effectiveKmPerGallon = averageKmPerGallon ?? baseKmPerGallon;

  const theoreticalAutonomyKm = capacity * baseKmPerGallon;
  const currentAutonomyKm = capacity * effectiveKmPerGallon;

  return {
    isConfigured: capacity > 0,
    tankCapacityGallons: capacity,
    baseKmPerGallon,
    theoreticalAutonomyKm,
    hasRealData,
    averageKmPerGallon,
    effectiveKmPerGallon,
    currentAutonomyKm,
    totalTrackedKm,
    totalTrackedGallons,
  };
}

export function formatDecimal(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '0';
  return value.toLocaleString('es-CO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatWholeKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '0 km';
  return `${Math.round(km).toLocaleString('es-CO')} km`;
}
