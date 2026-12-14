import React, { useState } from 'react';
import {
  BedDouble,
  ChevronDown,
  ChevronUp,
  Fuel,
  Loader2,
  MapPin,
  Navigation,
  ParkingSquare,
  Plus,
  Utensils,
} from 'lucide-react';
import { PoiPlace } from '../types';
import { formatDistance } from '../utils/format';

interface RoutePoisSectionProps {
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
}

export const RoutePoisSection: React.FC<RoutePoisSectionProps> = React.memo(
  ({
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
  }) => {
    const [showMoreParking, setShowMoreParking] = useState(false);

    const activeRoutePois: PoiPlace[] = [
      ...(showFuel ? fuelPlaces : []),
      ...(showRestaurants ? restaurantPlaces : []),
      ...(showHotels ? hotelPlaces : []),
    ].sort((a, b) => (a.routeKm ?? 0) - (b.routeKm ?? 0));

    const isSearchingRoutePois =
      (showFuel && fuelLoading) ||
      (showRestaurants && restaurantsLoading) ||
      (showHotels && hotelsLoading);
    const hasAnyRouteToggle = showFuel || showRestaurants || showHotels;

    return (
      <div className="poi-sections">
        {/* Nearest parking at destination */}
        <div className="parking-card">
          <div className="parking-card-head">
            <span className="parking-card-title">
              <ParkingSquare size={15} />
              <span>Parqueadero más cercano al destino</span>
            </span>
          </div>

          {parkingLoading ? (
            <div className="poi-inline-status">
              <Loader2 size={14} className="spin" />
              <span>Buscando parqueadero cerca del destino...</span>
            </div>
          ) : nearestParking ? (
            <>
              <div className="parking-main-row">
                <div className="parking-info">
                  <strong>{nearestParking.name}</strong>
                  <span className="parking-meta">
                    A {formatDistance(nearestParking.distanceMeters)} del destino ·{' '}
                    {nearestParking.subtitle}
                  </span>
                </div>
              </div>

              <div className="parking-actions">
                <button
                  type="button"
                  className="poi-btn"
                  onClick={() => onFocusPoi(nearestParking)}
                >
                  <MapPin size={13} />
                  <span>Ver en mapa</span>
                </button>
                <button
                  type="button"
                  className="poi-btn primary"
                  onClick={() => onRouteToParking(nearestParking)}
                >
                  <Navigation size={13} />
                  <span>Ir al parqueadero</span>
                </button>
              </div>

              {parkingPlaces.length > 1 && (
                <div className="more-parking-wrap">
                  <button
                    type="button"
                    className="more-parking-toggle"
                    onClick={() => setShowMoreParking((prev) => !prev)}
                  >
                    <span>
                      Ver otros {parkingPlaces.length - 1} parqueaderos cercanos
                    </span>
                    {showMoreParking ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>

                  {showMoreParking && (
                    <div className="more-parking-list">
                      {parkingPlaces.slice(1).map((p) => (
                        <div key={p.id} className="more-parking-item">
                          <button
                            type="button"
                            className="more-parking-focus"
                            onClick={() => onFocusPoi(p)}
                          >
                            <strong>{p.name}</strong>
                            <span>
                              A {formatDistance(p.distanceMeters)} · {p.subtitle}
                            </span>
                          </button>
                          <button
                            type="button"
                            className="poi-mini-add"
                            onClick={() => onRouteToParking(p)}
                            title="Cambiar destino a este parqueadero"
                          >
                            Ir
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="poi-inline-status muted">
              No se encontraron parqueaderos registrados en OpenStreetMap cerca del destino.
            </div>
          )}
        </div>

        {/* En-route search buttons: Fuel stations, Restaurants & Hotels */}
        <div className="route-pois-card">
          <div className="section-mini-title" style={{ marginBottom: 4 }}>
            <MapPin size={13} />
            <span>Buscar servicios en ruta</span>
          </div>

          <div className="poi-toggle-grid">
            <button
              type="button"
              className={`poi-toggle-btn fuel ${showFuel ? 'active' : ''}`}
              aria-pressed={showFuel}
              onClick={onToggleFuel}
            >
              {fuelLoading ? <Loader2 size={14} className="spin" /> : <Fuel size={14} />}
              <span>Estaciones</span>
              {showFuel && !fuelLoading && (
                <span className="poi-count-badge">{fuelPlaces.length}</span>
              )}
            </button>

            <button
              type="button"
              className={`poi-toggle-btn restaurant ${showRestaurants ? 'active' : ''}`}
              aria-pressed={showRestaurants}
              onClick={onToggleRestaurants}
            >
              {restaurantsLoading ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Utensils size={14} />
              )}
              <span>Restaurantes</span>
              {showRestaurants && !restaurantsLoading && (
                <span className="poi-count-badge">{restaurantPlaces.length}</span>
              )}
            </button>

            <button
              type="button"
              className={`poi-toggle-btn hotel ${showHotels ? 'active' : ''}`}
              aria-pressed={showHotels}
              onClick={onToggleHotels}
            >
              {hotelsLoading ? <Loader2 size={14} className="spin" /> : <BedDouble size={14} />}
              <span>Hoteles</span>
              {showHotels && !hotelsLoading && (
                <span className="poi-count-badge">{hotelPlaces.length}</span>
              )}
            </button>
          </div>

          {isSearchingRoutePois && (
            <div className="poi-inline-status">
              <Loader2 size={14} className="spin" />
              <span>Buscando lugares a lo largo de la ruta...</span>
            </div>
          )}

          {hasAnyRouteToggle && !isSearchingRoutePois && (
            <>
              {activeRoutePois.length === 0 ? (
                <div className="poi-inline-status muted">
                  No se encontraron resultados sobre este tramo en OpenStreetMap.
                </div>
              ) : (
                <div className="poi-results-list">
                  {activeRoutePois.map((poi) => {
                    const icon =
                      poi.category === 'fuel' ? (
                        <Fuel size={12} />
                      ) : poi.category === 'hotel' ? (
                        <BedDouble size={12} />
                      ) : (
                        <Utensils size={12} />
                      );
                    return (
                      <div
                        key={poi.id}
                        className={`poi-result-row ${focusedPoiId === poi.id ? 'focused' : ''}`}
                      >
                        <button
                          type="button"
                          className="poi-result-main"
                          onClick={() => onFocusPoi(poi)}
                        >
                          <span className={`poi-dot-icon ${poi.category}`}>{icon}</span>
                          <span className="poi-result-text">
                            <span className="poi-result-name">{poi.name}</span>
                            <span className="poi-result-sub">
                              {poi.routeKm !== undefined ? `Km ${poi.routeKm} · ` : ''}
                              {poi.subtitle}
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          className="poi-mini-add"
                          onClick={() => onAddPoiAsStop(poi)}
                          title="Agregar como parada en la ruta"
                        >
                          <Plus size={12} />
                          <span>Parada</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }
);

RoutePoisSection.displayName = 'RoutePoisSection';
