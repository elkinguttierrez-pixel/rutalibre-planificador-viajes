import React, { useMemo, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Clock,
  CornerUpLeft,
  CornerUpRight,
  Download,
  ExternalLink,
  Flag,
  Fuel,
  Map as MapIcon,
  Navigation,
  RotateCcw,
  Route as RouteIcon,
  Share2,
} from 'lucide-react';
import {
  PoiPlace,
  RouteOption,
  RouteStagePlan,
  RouteStep,
  StageBreakStopInput,
  StageTargetHours,
  VehicleAutonomyStats,
  Waypoint,
} from '../types';
import { buildGoogleMapsUrl, buildWazeUrl, downloadGpx } from '../utils/export';
import { calculateEta, formatDistance, formatDuration } from '../utils/format';
import { formatDecimal, formatWholeKm } from '../utils/fuel';
import { RoutePoisSection } from './RoutePoisSection';
import { RouteStagesSection } from './RouteStagesSection';

interface RouteDetailsProps {
  waypoints: Waypoint[];
  routes: RouteOption[];
  selectedRouteIndex: number;
  onSelectRoute: (index: number) => void;
  departureTime: string;
  onChangeDepartureTime: (value: string) => void;
  focusedStepId: string | null;
  onSelectStep: (step: RouteStep) => void;
  onShareLink: () => void;
  vehicleStats: VehicleAutonomyStats;
  onOpenVehicleTab: () => void;
  parkingPlaces: PoiPlace[];
  nearestParking: PoiPlace | null;
  parkingLoading: boolean;
  showFuel: boolean;
  fuelPlaces: PoiPlace[];
  fuelLoading: boolean;
  onToggleFuel: () => void;
  showRestaurants: boolean;
  restaurantPlaces: PoiPlace[];
  restaurantsLoading: boolean;
  onToggleRestaurants: () => void;
  showHotels: boolean;
  hotelPlaces: PoiPlace[];
  hotelsLoading: boolean;
  onToggleHotels: () => void;
  focusedPoiId: string | null;
  onFocusPoi: (poi: PoiPlace) => void;
  onAddPoiAsStop: (poi: PoiPlace) => void;
  onRouteToParking: (poi: PoiPlace) => void;
  trafficDelaySeconds?: number;
  stagePlan: RouteStagePlan | null;
  stageTargetHours: StageTargetHours;
  onChangeStageTargetHours: (hours: StageTargetHours) => void;
  stageBreakMinutes: number;
  onChangeStageBreakMinutes: (minutes: number) => void;
  showStagesOnMap: boolean;
  onToggleShowStagesOnMap: () => void;
  focusedStageIndex: number | null;
  onToggleFocusStage: (index: number) => void;
  onAddStageBreakStop: (stop: StageBreakStopInput) => void;
  onApplyStageBreaks: (stops: StageBreakStopInput[]) => void;
}

function ManeuverIcon({ type, modifier }: { type: string; modifier?: string }) {
  if (type === 'arrive') return <Flag size={15} />;
  if (type === 'depart') return <Navigation size={15} />;
  if (modifier === 'uturn') return <RotateCcw size={15} />;
  if (modifier?.includes('left')) return <CornerUpLeft size={15} />;
  if (modifier?.includes('right')) return <CornerUpRight size={15} />;
  return <ArrowUp size={15} />;
}

export const RouteDetails: React.FC<RouteDetailsProps> = React.memo(
  ({
    waypoints,
    routes,
    selectedRouteIndex,
    onSelectRoute,
    departureTime,
    onChangeDepartureTime,
    focusedStepId,
    onSelectStep,
    onShareLink,
    vehicleStats,
    onOpenVehicleTab,
    parkingPlaces,
    nearestParking,
    parkingLoading,
    showFuel,
    fuelPlaces,
    fuelLoading,
    onToggleFuel,
    showRestaurants,
    restaurantPlaces,
    restaurantsLoading,
    onToggleRestaurants,
    showHotels,
    hotelPlaces,
    hotelsLoading,
    onToggleHotels,
    focusedPoiId,
    onFocusPoi,
    onAddPoiAsStop,
    onRouteToParking,
    trafficDelaySeconds = 0,
    stagePlan,
    stageTargetHours,
    onChangeStageTargetHours,
    stageBreakMinutes,
    onChangeStageBreakMinutes,
    showStagesOnMap,
    onToggleShowStagesOnMap,
    focusedStageIndex,
    onToggleFocusStage,
    onAddStageBreakStop,
    onApplyStageBreaks,
  }) => {
    const [directionsOpen, setDirectionsOpen] = useState(false);

    const route = routes[selectedRouteIndex] ?? routes[0];

    const validWaypoints = useMemo(
      () => waypoints.filter((w) => w.lat !== null && w.lng !== null),
      [waypoints]
    );

    const totalDwellMinutes = useMemo(
      () =>
        validWaypoints
          .slice(1, -1)
          .reduce((acc, w) => acc + (w.dwellMinutes || 0), 0),
      [validWaypoints]
    );

    const googleMapsUrl = useMemo(() => buildGoogleMapsUrl(waypoints), [waypoints]);
    const wazeUrl = useMemo(() => buildWazeUrl(waypoints), [waypoints]);

    if (!route) return null;

    const totalTripSeconds = route.duration + totalDwellMinutes * 60 + trafficDelaySeconds;
    const eta = calculateEta(departureTime, totalTripSeconds);
    const totalStepsCount = route.legs.reduce((sum, leg) => sum + leg.steps.length, 0);
    const routeKm = route.distance / 1000;
    const estimatedGallonsNeeded =
      vehicleStats.effectiveKmPerGallon > 0 ? routeKm / vehicleStats.effectiveKmPerGallon : 0;
    const needsRefuel =
      vehicleStats.isConfigured && routeKm > vehicleStats.currentAutonomyKm;
    const refuelStopsNeeded =
      vehicleStats.isConfigured && vehicleStats.currentAutonomyKm > 0
        ? Math.max(0, Math.ceil(routeKm / vehicleStats.currentAutonomyKm) - 1)
        : 0;
    const remainingAutonomyAfterTrip = vehicleStats.isConfigured
      ? Math.max(0, vehicleStats.currentAutonomyKm - routeKm)
      : 0;
    const tripTitle =
      validWaypoints.length >= 2
        ? `${validWaypoints[0].shortName} a ${validWaypoints[validWaypoints.length - 1].shortName}`
        : 'Ruta de viaje';

    return (
      <div className="route-details">
        <div className="kpi-grid">
          <div className="kpi-card">
            <span className="kpi-label">Distancia</span>
            <strong className="kpi-value">{formatDistance(route.distance)}</strong>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Conducción</span>
            <strong className="kpi-value">{formatDuration(route.duration + trafficDelaySeconds)}</strong>
          </div>
          <div className="kpi-card accent">
            <span className="kpi-label">Llegada est.</span>
            <strong className="kpi-value">
              {eta.timeText}
              {eta.dayOffset > 0 && <sup className="day-badge">+{eta.dayOffset}d</sup>}
            </strong>
          </div>
        </div>

        <div className="departure-bar">
          <label className="departure-label">
            <Clock size={14} />
            <span>Hora de salida</span>
            <input
              type="time"
              value={departureTime}
              onChange={(e) => onChangeDepartureTime(e.target.value)}
            />
          </label>
          {totalDwellMinutes > 0 && (
            <span className="dwell-total-pill">
              +{formatDuration(totalDwellMinutes * 60)} en paradas
            </span>
          )}
        </div>

        {/* Automatic route division into 2-3 hour driving stages */}
        <RouteStagesSection
          plan={stagePlan}
          departureTime={departureTime}
          targetHours={stageTargetHours}
          onChangeTargetHours={onChangeStageTargetHours}
          breakMinutes={stageBreakMinutes}
          onChangeBreakMinutes={onChangeStageBreakMinutes}
          showStagesOnMap={showStagesOnMap}
          onToggleShowStagesOnMap={onToggleShowStagesOnMap}
          focusedStageIndex={focusedStageIndex}
          onToggleFocusStage={onToggleFocusStage}
          onAddBreakStop={onAddStageBreakStop}
          onApplyAllBreakStops={onApplyStageBreaks}
          existingWaypoints={waypoints}
        />

        {/* Fuel & vehicle autonomy estimate for this route */}
        {vehicleStats.isConfigured ? (
          <div className={`route-fuel-card ${needsRefuel ? 'needs-refuel' : 'ok-autonomy'}`}>
            <div className="route-fuel-head">
              <span className="route-fuel-title">
                <Fuel size={14} />
                <span>
                  Combustible ({vehicleStats.hasRealData ? 'consumo real' : 'teórico 40 km/gal'})
                </span>
              </span>
              <button type="button" className="route-fuel-link" onClick={onOpenVehicleTab}>
                Ver vehículo
              </button>
            </div>
            <div className="route-fuel-metrics">
              <span>
                Est. ruta: <strong>{formatDecimal(estimatedGallonsNeeded, 1)} gal</strong>
              </span>
              <span>·</span>
              <span>
                Autonomía: <strong>{formatWholeKm(vehicleStats.currentAutonomyKm)}</strong>
              </span>
              <span>·</span>
              <span>
                <strong>{formatDecimal(vehicleStats.effectiveKmPerGallon, 1)} km/gal</strong>
              </span>
            </div>
            <div className="route-fuel-status">
              {needsRefuel
                ? `Requiere al menos ${refuelStopsNeeded} tanqueada${refuelStopsNeeded > 1 ? 's' : ''} en el recorrido.`
                : `Llegas con un tanque · te quedarían ~${formatWholeKm(remainingAutonomyAfterTrip)} de autonomía.`}
            </div>
          </div>
        ) : (
          <div className="route-fuel-card">
            <div className="route-fuel-head">
              <span className="route-fuel-title">
                <Fuel size={14} />
                <span>Autonomía y combustible</span>
              </span>
              <button type="button" className="route-fuel-link" onClick={onOpenVehicleTab}>
                Configurar depósito
              </button>
            </div>
            <div className="route-fuel-metrics">
              <span>
                Con base teórica (40 km/gal):{' '}
                <strong>{formatDecimal(estimatedGallonsNeeded, 1)} gal</strong> estimados para esta
                ruta.
              </span>
            </div>
          </div>
        )}

        {/* Nearest destination parking + en-route fuel, restaurant & hotel search */}
        <RoutePoisSection
          parkingPlaces={parkingPlaces}
          nearestParking={nearestParking}
          parkingLoading={parkingLoading}
          showFuel={showFuel}
          fuelPlaces={fuelPlaces}
          fuelLoading={fuelLoading}
          onToggleFuel={onToggleFuel}
          showRestaurants={showRestaurants}
          restaurantPlaces={restaurantPlaces}
          restaurantsLoading={restaurantsLoading}
          onToggleRestaurants={onToggleRestaurants}
          showHotels={showHotels}
          hotelPlaces={hotelPlaces}
          hotelsLoading={hotelsLoading}
          onToggleHotels={onToggleHotels}
          focusedPoiId={focusedPoiId}
          onFocusPoi={onFocusPoi}
          onAddPoiAsStop={onAddPoiAsStop}
          onRouteToParking={onRouteToParking}
        />

        {routes.length > 1 && (
          <div className="alternatives-section">
            <div className="section-mini-title">
              <RouteIcon size={13} />
              <span>Rutas disponibles ({routes.length})</span>
            </div>
            <div className="alternatives-list">
              {routes.map((alt, idx) => (
                <button
                  key={alt.id}
                  type="button"
                  className={`alt-route-card ${idx === selectedRouteIndex ? 'selected' : ''}`}
                  onClick={() => onSelectRoute(idx)}
                >
                  <div className="alt-route-top">
                    <span className="alt-route-name">{alt.label}</span>
                  </div>
                  <div className="alt-route-stats">
                    <strong>{formatDuration(alt.duration)}</strong>
                    <span>·</span>
                    <span>{formatDistance(alt.distance)}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {route.legs.length > 1 && (
          <div className="legs-section">
            <div className="section-mini-title">
              <MapIcon size={13} />
              <span>Desglose por tramos ({route.legs.length})</span>
            </div>
            <div className="legs-list">
              {route.legs.map((leg, idx) => {
                const fromName = validWaypoints[idx]?.shortName || `Punto ${idx + 1}`;
                const toWp = validWaypoints[idx + 1];
                const toName = toWp?.shortName || `Punto ${idx + 2}`;
                const isLastLeg = idx === route.legs.length - 1;

                return (
                  <div key={idx} className="leg-card">
                    <div className="leg-header">
                      <span className="leg-step-num">Tramo {idx + 1}</span>
                      <span className="leg-metrics">
                        {formatDistance(leg.distance)} · {formatDuration(leg.duration)}
                      </span>
                    </div>
                    <div className="leg-route-names">
                      <span>{fromName}</span>
                      <span className="leg-arrow">→</span>
                      <span>{toName}</span>
                    </div>
                    {!isLastLeg && toWp && toWp.dwellMinutes > 0 && (
                      <div className="leg-dwell-note">
                        Descanso planeado en {toName}: {formatDuration(toWp.dwellMinutes * 60)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="export-actions">
          {googleMapsUrl && (
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="action-pill primary"
            >
              <ExternalLink size={14} />
              <span>Google Maps</span>
            </a>
          )}
          {wazeUrl && (
            <a
              href={wazeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="action-pill"
            >
              <Navigation size={14} />
              <span>Waze</span>
            </a>
          )}
          <button
            type="button"
            className="action-pill"
            onClick={() => downloadGpx(waypoints, route, tripTitle)}
          >
            <Download size={14} />
            <span>GPX</span>
          </button>
          <button type="button" className="action-pill" onClick={onShareLink}>
            <Share2 size={14} />
            <span>Compartir</span>
          </button>
        </div>

        <div className="directions-box">
          <button
            type="button"
            className="directions-toggle"
            aria-expanded={directionsOpen}
            onClick={() => setDirectionsOpen((prev) => !prev)}
          >
            <span className="directions-toggle-title">
              Indicaciones paso a paso ({totalStepsCount})
            </span>
            {directionsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {directionsOpen && (
            <div className="directions-list">
              {route.legs.map((leg, legIdx) => (
                <div key={legIdx} className="directions-leg-group">
                  {route.legs.length > 1 && (
                    <div className="directions-leg-banner">
                      Tramo {legIdx + 1}: {validWaypoints[legIdx]?.shortName} →{' '}
                      {validWaypoints[legIdx + 1]?.shortName}
                    </div>
                  )}
                  {leg.steps.map((step) => (
                    <button
                      key={step.id}
                      type="button"
                      className={`direction-step ${focusedStepId === step.id ? 'active' : ''}`}
                      onClick={() => onSelectStep(step)}
                    >
                      <span className="step-icon">
                        <ManeuverIcon
                          type={step.maneuverType}
                          modifier={step.maneuverModifier}
                        />
                      </span>
                      <span className="step-content">
                        <span className="step-instruction">{step.instruction}</span>
                        {step.distance > 0 && (
                          <span className="step-distance">
                            {formatDistance(step.distance)} · {formatDuration(step.duration)}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
);

RouteDetails.displayName = 'RouteDetails';
