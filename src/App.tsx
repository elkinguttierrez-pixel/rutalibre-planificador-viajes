import React, { Suspense, lazy, useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Bookmark,
  Car,
  ChevronLeft,
  ChevronRight,
  Compass,
  Fuel,
  Loader2,
  Map as MapIcon,
  Plus,
  RotateCcw,
  Wand2,
} from 'lucide-react';
import { LiveTripHud } from './components/LiveTripHud';
import { LiveTripPanel } from './components/LiveTripPanel';
import { MapView } from './components/MapView';
import { RouteDetails } from './components/RouteDetails';
import { ShareLocationCard } from './components/ShareLocationCard';
import { StopInput } from './components/StopInput';
import { TrafficMonitorCard } from './components/TrafficMonitorCard';
import { WelcomeCard } from './components/WelcomeCard';
import { DEFAULT_MAP_CENTER } from './config/constants';
import { useLiveTrip } from './hooks/useLiveTrip';
import { useRoutePois } from './hooks/useRoutePois';
import { useToast } from './hooks/useToast';
import { useTrafficMonitor } from './hooks/useTrafficMonitor';
import { useTripPlanner } from './hooks/useTripPlanner';
import { useVehicle } from './hooks/useVehicle';
import { LatLng, SavedTrip, TrafficIncident } from './types';

const SavedTripsPanel = lazy(() => import('./components/SavedTripsPanel'));
const VehiclePanel = lazy(() => import('./components/VehiclePanel'));

type SidebarTab = 'plan' | 'vehicle' | 'saved';

export const App: React.FC = () => {
  const { toast, showToast } = useToast();
  const planner = useTripPlanner(showToast);
  const liveTrip = useLiveTrip(showToast);
  const vehicle = useVehicle(showToast);

  const [activeTab, setActiveTab] = useState<SidebarTab>('plan');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [prefillRefuelKm, setPrefillRefuelKm] = useState<number | null>(null);
  const [openTrafficSettingsSignal, setOpenTrafficSettingsSignal] = useState(0);
  const [openShareLocationSignal, setOpenShareLocationSignal] = useState(0);
  const mapCenterRef = useRef<LatLng>(DEFAULT_MAP_CENTER);

  const handleCenterChange = useCallback((center: LatLng) => {
    mapCenterRef.current = center;
  }, []);

  const handleLoadExampleAndShowPlan = useCallback(() => {
    planner.handleLoadExample();
    setActiveTab('plan');
  }, [planner]);

  const handleLoadSavedTrip = useCallback(
    (trip: SavedTrip) => {
      planner.handleLoadTrip(trip);
      setActiveTab('plan');
    },
    [planner]
  );

  const handleOpenVehicleTab = useCallback(() => {
    setActiveTab('vehicle');
  }, []);

  const handleLogRefuelFromTrip = useCallback((distanceKm: number) => {
    setPrefillRefuelKm(distanceKm);
    setActiveTab('vehicle');
  }, []);

  const handleConsumePrefill = useCallback(() => {
    setPrefillRefuelKm(null);
  }, []);

  const handleToggleFollow = useCallback(() => {
    liveTrip.setFollowUser((prev) => !prev);
  }, [liveTrip]);

  const handleUserDragMap = useCallback(() => {
    if (liveTrip.trip.status === 'running' && liveTrip.followUser) {
      liveTrip.setFollowUser(false);
    }
  }, [liveTrip]);

  const activeRoute = planner.routes[planner.selectedRouteIndex] ?? planner.routes[0];
  const destinationCoords = useMemo<LatLng | null>(() => {
    if (planner.validWaypoints.length < 2) return null;
    const dest = planner.validWaypoints[planner.validWaypoints.length - 1];
    return dest.lat !== null && dest.lng !== null ? { lat: dest.lat, lng: dest.lng } : null;
  }, [planner.validWaypoints]);

  const routePois = useRoutePois(activeRoute, destinationCoords);
  const traffic = useTrafficMonitor(activeRoute, showToast);
  const effectiveUserLocation = liveTrip.trip.currentPosition ?? planner.userLocation;
  const shouldFollowLive =
    liveTrip.trip.status === 'running' && liveTrip.followUser;

  const handleOpenTrafficSettings = useCallback(() => {
    setSidebarOpen(true);
    setActiveTab('plan');
    setOpenTrafficSettingsSignal((n) => n + 1);
  }, []);

  const handleOpenShareLocation = useCallback(() => {
    setSidebarOpen(true);
    setActiveTab('plan');
    setOpenShareLocationSignal((n) => n + 1);
  }, []);

  const handleSaveTrafficApiKey = useCallback(
    (apiKey: string) => traffic.saveApiKey(apiKey, mapCenterRef.current),
    [traffic]
  );

  const handleFocusTrafficIncident = useCallback(
    (incident: TrafficIncident) => {
      if (!traffic.trafficLayerEnabled) {
        traffic.setTrafficLayerEnabled(true);
      }
      traffic.setFocusedIncident(incident);
    },
    [traffic]
  );

  return (
    <div className="app-root">
      <MapView
        waypoints={planner.waypoints}
        routes={planner.routes}
        selectedRouteIndex={planner.selectedRouteIndex}
        onSelectRoute={planner.setSelectedRouteIndex}
        onMapClick={planner.handleMapClick}
        onMarkerDragEnd={planner.handleMarkerDragEnd}
        onCenterChange={handleCenterChange}
        pickingWaypointLabel={planner.pickingWaypointLabel}
        onCancelPicking={planner.handleCancelPicking}
        focusedStep={planner.focusedStep}
        onClearFocusedStep={planner.handleClearFocusedStep}
        fitTrigger={planner.fitTrigger}
        sidebarOpen={sidebarOpen}
        onLocateUser={planner.handleLocateOrigin}
        onShareMyLocation={handleOpenShareLocation}
        locating={planner.locating}
        userLocation={effectiveUserLocation}
        liveTrack={liveTrip.trip.track}
        followUser={shouldFollowLive}
        onUserDragMap={handleUserDragMap}
        pois={routePois.mapPois}
        focusedPoi={routePois.focusedPoi}
        onClearFocusedPoi={routePois.clearFocusedPoi}
        showFuel={routePois.showFuel}
        fuelLoading={routePois.fuelLoading}
        onToggleFuel={routePois.toggleFuel}
        showRestaurants={routePois.showRestaurants}
        restaurantsLoading={routePois.restaurantsLoading}
        onToggleRestaurants={routePois.toggleRestaurants}
        showHotels={routePois.showHotels}
        hotelsLoading={routePois.hotelsLoading}
        onToggleHotels={routePois.toggleHotels}
        trafficLayerEnabled={traffic.trafficLayerEnabled}
        trafficMode={traffic.mode}
        tomtomTileUrl={traffic.tomtomTileUrl}
        trafficRouteSegments={traffic.summary.routeSegments}
        trafficIncidents={traffic.summary.incidents}
        focusedTrafficIncident={traffic.focusedIncident}
        onClearFocusedTrafficIncident={traffic.clearFocusedIncident}
        trafficLoading={traffic.loading}
        onToggleTrafficLayer={traffic.toggleTrafficLayer}
        onOpenTrafficSettings={handleOpenTrafficSettings}
      />

      {!sidebarOpen && (
        <>
          <button
            type="button"
            className="sidebar-reopen-btn"
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir planificador"
          >
            <Car size={18} />
            <span>Planificador</span>
            <ChevronRight size={16} />
          </button>

          <LiveTripHud
            trip={liveTrip.trip}
            activeRoute={activeRoute}
            onPause={liveTrip.pauseTrip}
            onResume={liveTrip.resumeTrip}
            onFinish={liveTrip.finishTrip}
          />
        </>
      )}

      <aside className={`planner-panel ${sidebarOpen ? 'open' : 'closed'}`}>
        <header className="panel-header">
          <div className="brand">
            <div className="brand-icon">
              <Car size={20} />
            </div>
            <div>
              <h1>RutaLibre</h1>
              <p>Planificador de viajes · OpenStreetMap</p>
            </div>
          </div>

          <button
            type="button"
            className="collapse-btn"
            onClick={() => setSidebarOpen(false)}
            title="Ocultar panel para ver mapa completo"
            aria-label="Ocultar panel"
          >
            <ChevronLeft size={18} />
          </button>
        </header>

        <nav className="panel-tabs" role="tablist" aria-label="Secciones">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'plan'}
            className={`tab-btn ${activeTab === 'plan' ? 'active' : ''}`}
            onClick={() => setActiveTab('plan')}
          >
            <Compass size={14} />
            <span>Ruta</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'vehicle'}
            className={`tab-btn ${activeTab === 'vehicle' ? 'active' : ''}`}
            onClick={() => setActiveTab('vehicle')}
          >
            <Fuel size={14} />
            <span>Vehículo</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'saved'}
            className={`tab-btn ${activeTab === 'saved' ? 'active' : ''}`}
            onClick={() => setActiveTab('saved')}
          >
            <Bookmark size={14} />
            <span>Viajes</span>
            {planner.savedTrips.length > 0 && (
              <span className="tab-count">{planner.savedTrips.length}</span>
            )}
          </button>
        </nav>

        <div className="panel-scroll">
          {activeTab === 'plan' && (
            <>
              <LiveTripPanel
                trip={liveTrip.trip}
                plannedDistanceMeters={activeRoute?.distance}
                vehicleStats={vehicle.stats}
                followUser={liveTrip.followUser}
                onToggleFollow={handleToggleFollow}
                onStart={liveTrip.startTrip}
                onPause={liveTrip.pauseTrip}
                onResume={liveTrip.resumeTrip}
                onFinish={liveTrip.finishTrip}
                onReset={liveTrip.resetTrip}
                onLogRefuelFromTrip={handleLogRefuelFromTrip}
              />

              <section className="stops-card">
                <div className="stops-list">
                  {planner.waypoints.map((wp, idx) => (
                    <StopInput
                      key={wp.id}
                      waypoint={wp}
                      index={idx}
                      total={planner.waypoints.length}
                      mapCenterRef={mapCenterRef}
                      isPicking={planner.pickingWaypointId === wp.id}
                      onSelectPlace={planner.handleSelectPlace}
                      onClear={planner.handleClearWaypoint}
                      onRemove={planner.handleRemoveStop}
                      onMoveUp={planner.handleMoveUp}
                      onMoveDown={planner.handleMoveDown}
                      onStartPickOnMap={planner.handleTogglePickOnMap}
                      onUseCurrentLocation={planner.handleLocateToWaypoint}
                      onChangeDwell={planner.handleChangeDwell}
                    />
                  ))}
                </div>

                <div className="stops-toolbar">
                  <button
                    type="button"
                    className="btn-add-stop"
                    onClick={planner.handleAddStop}
                  >
                    <Plus size={15} />
                    <span>Agregar parada</span>
                  </button>

                  <div className="stops-toolbar-right">
                    {planner.validWaypoints.length >= 4 && (
                      <button
                        type="button"
                        className="tool-chip accent"
                        onClick={planner.handleOptimizeStops}
                        disabled={planner.optimizing}
                        title="Reordenar paradas intermedias para reducir el tiempo total"
                      >
                        {planner.optimizing ? (
                          <Loader2 size={13} className="spin" />
                        ) : (
                          <Wand2 size={13} />
                        )}
                        <span>Optimizar</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="tool-chip"
                      onClick={planner.handleReverseRoute}
                      title="Invertir origen y destino"
                    >
                      <ArrowUpDown size={13} />
                      <span>Invertir</span>
                    </button>

                    <button
                      type="button"
                      className="tool-chip"
                      onClick={planner.handleResetAll}
                      title="Limpiar ruta"
                      aria-label="Limpiar ruta"
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                </div>
              </section>

              <ShareLocationCard
                incomingDestination={planner.incomingSharedDestination}
                locatingOrigin={planner.locating}
                openSignal={openShareLocationSignal}
                onTraceFromMyLocation={planner.handleLocateOrigin}
                onDismissIncoming={planner.handleDismissSharedDestination}
                onApplySharedDestination={planner.handleApplySharedDestination}
                onUserLocationDetected={planner.setUserLocation}
                showToast={showToast}
              />

              {planner.routingLoading && (
                <div className="status-card loading">
                  <Loader2 size={18} className="spin" />
                  <span>Calculando la mejor ruta en carro con OSRM...</span>
                </div>
              )}

              {planner.routeError && !planner.routingLoading && (
                <div className="status-card error" role="alert">
                  <AlertCircle size={18} />
                  <span>{planner.routeError}</span>
                </div>
              )}

              <TrafficMonitorCard
                hasRoute={Boolean(activeRoute)}
                waypoints={planner.waypoints}
                mapCenter={mapCenterRef.current}
                trafficLayerEnabled={traffic.trafficLayerEnabled}
                trafficMode={traffic.mode}
                hasTomTomKey={traffic.hasTomTomKey}
                isEnvKey={traffic.isEnvKey}
                loading={traffic.loading}
                validatingKey={traffic.validatingKey}
                error={traffic.error}
                summary={traffic.summary}
                focusedIncidentId={traffic.focusedIncident?.id ?? null}
                openSettingsSignal={openTrafficSettingsSignal}
                onToggleTrafficLayer={traffic.toggleTrafficLayer}
                onRefresh={traffic.refreshNow}
                onFocusIncident={handleFocusTrafficIncident}
                onSaveApiKey={handleSaveTrafficApiKey}
                onClearApiKey={traffic.clearApiKey}
              />

              {!planner.routingLoading && planner.routes.length > 0 && (
                <RouteDetails
                  waypoints={planner.waypoints}
                  routes={planner.routes}
                  selectedRouteIndex={planner.selectedRouteIndex}
                  onSelectRoute={planner.setSelectedRouteIndex}
                  departureTime={planner.departureTime}
                  onChangeDepartureTime={planner.setDepartureTime}
                  focusedStepId={planner.focusedStep?.id ?? null}
                  onSelectStep={planner.setFocusedStep}
                  onShareLink={planner.handleShareLink}
                  vehicleStats={vehicle.stats}
                  onOpenVehicleTab={handleOpenVehicleTab}
                  parkingPlaces={routePois.parkingPlaces}
                  nearestParking={routePois.nearestParking}
                  parkingLoading={routePois.parkingLoading}
                  showFuel={routePois.showFuel}
                  fuelPlaces={routePois.fuelPlaces}
                  fuelLoading={routePois.fuelLoading}
                  onToggleFuel={routePois.toggleFuel}
                  showRestaurants={routePois.showRestaurants}
                  restaurantPlaces={routePois.restaurantPlaces}
                  restaurantsLoading={routePois.restaurantsLoading}
                  onToggleRestaurants={routePois.toggleRestaurants}
                  showHotels={routePois.showHotels}
                  hotelPlaces={routePois.hotelPlaces}
                  hotelsLoading={routePois.hotelsLoading}
                  onToggleHotels={routePois.toggleHotels}
                  focusedPoiId={routePois.focusedPoi?.id ?? null}
                  onFocusPoi={routePois.setFocusedPoi}
                  onAddPoiAsStop={planner.handleAddPoiAsStop}
                  onRouteToParking={planner.handleRouteToParking}
                  trafficDelaySeconds={traffic.summary.totalDelaySeconds}
                />
              )}

              {!planner.routingLoading &&
                !planner.routeError &&
                planner.routes.length === 0 && (
                  <WelcomeCard onLoadExample={handleLoadExampleAndShowPlan} />
                )}
            </>
          )}

          {activeTab === 'vehicle' && (
            <Suspense
              fallback={
                <div className="status-card loading">
                  <Loader2 size={16} className="spin" />
                  <span>Cargando configuración del vehículo...</span>
                </div>
              }
            >
              <VehiclePanel
                profile={vehicle.profile}
                stats={vehicle.stats}
                prefillDistanceKm={prefillRefuelKm}
                onConsumePrefill={handleConsumePrefill}
                onUpdateConfig={vehicle.updateVehicleConfig}
                onAddRefuel={vehicle.addRefuel}
                onDeleteRefuel={vehicle.deleteRefuel}
                onClearRefuels={vehicle.clearRefuels}
              />
            </Suspense>
          )}

          {activeTab === 'saved' && (
            <Suspense
              fallback={
                <div className="status-card loading">
                  <Loader2 size={16} className="spin" />
                  <span>Cargando viajes guardados...</span>
                </div>
              }
            >
              <SavedTripsPanel
                trips={planner.savedTrips}
                canSaveCurrent={planner.validWaypoints.length >= 2}
                defaultTripName={planner.defaultTripName}
                onSaveTrip={planner.handleSaveTrip}
                onLoadTrip={handleLoadSavedTrip}
                onDeleteTrip={planner.handleDeleteTrip}
              />
            </Suspense>
          )}
        </div>
      </aside>

      <button
        type="button"
        className="mobile-sheet-toggle"
        onClick={() => setSidebarOpen((prev) => !prev)}
      >
        {sidebarOpen ? (
          <>
            <MapIcon size={16} />
            <span>Ver mapa</span>
          </>
        ) : (
          <>
            <Car size={16} />
            <span>Ver ruta</span>
          </>
        )}
      </button>

      {toast && (
        <div className="toast-pill" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
