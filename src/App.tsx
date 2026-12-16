import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Bookmark,
  Car,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eraser,
  Footprints,
  Fuel,
  Loader2,
  Map as MapIcon,
  Plus,
  RotateCcw,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import { ExplorationHud } from './components/ExplorationHud';
import { LiveTripHud } from './components/LiveTripHud';
import { LiveTripPanel } from './components/LiveTripPanel';
import { MapView } from './components/MapView';
import { OffRouteAlertBanner } from './components/OffRouteAlertBanner';
import { RouteDetails } from './components/RouteDetails';
import { ShareLocationCard } from './components/ShareLocationCard';
import { StopInput, StopLegMeta } from './components/StopInput';
import { TrafficMonitorCard } from './components/TrafficMonitorCard';
import { WelcomeCard } from './components/WelcomeCard';
import { DEFAULT_MAP_CENTER, REQUEST_TIMEOUTS } from './config/constants';
import { useExploration } from './hooks/useExploration';
import { useLiveTrip } from './hooks/useLiveTrip';
import { useOffRouteAlert } from './hooks/useOffRouteAlert';
import { useRoutePois } from './hooks/useRoutePois';
import { useRouteStages } from './hooks/useRouteStages';
import { useToast } from './hooks/useToast';
import { useTrafficMonitor } from './hooks/useTrafficMonitor';
import { useTripPlanner } from './hooks/useTripPlanner';
import { useVehicle } from './hooks/useVehicle';
import { useVoiceNavigation } from './hooks/useVoiceNavigation';
import { AppMode, LatLng, SavedTrip, TimedRouteStage, TrafficIncident, Waypoint } from './types';
import { calculateEta, createId, formatDuration } from './utils/format';
import { loadAppMode, saveAppMode } from './utils/storage';

const SavedTripsPanel = lazy(() => import('./components/SavedTripsPanel'));
const VehiclePanel = lazy(() => import('./components/VehiclePanel'));
const ExplorationPanel = lazy(() => import('./components/ExplorationPanel'));

type SidebarTab = 'plan' | 'vehicle' | 'saved';

const EMPTY_STAGES: TimedRouteStage[] = [];

function resolveInitialAppMode(): AppMode {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.has('ruta') || params.has('destino')) {
      return 'route';
    }
  }
  return loadAppMode();
}

export const App: React.FC = () => {
  const { toast, showToast } = useToast();
  const planner = useTripPlanner(showToast);
  const liveTrip = useLiveTrip(showToast);
  const exploration = useExploration(showToast);
  const vehicle = useVehicle(showToast);

  const [appMode, setAppMode] = useState<AppMode>(resolveInitialAppMode);
  const [activeTab, setActiveTab] = useState<SidebarTab>('plan');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [exploreLocating, setExploreLocating] = useState(false);
  const [prefillRefuelKm, setPrefillRefuelKm] = useState<number | null>(null);
  const [openTrafficSettingsSignal, setOpenTrafficSettingsSignal] = useState(0);
  const [openShareLocationSignal, setOpenShareLocationSignal] = useState(0);
  const [draggingStopIndex, setDraggingStopIndex] = useState<number | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<{
    index: number;
    position: 'above' | 'below';
  } | null>(null);
  const mapCenterRef = useRef<LatLng>(DEFAULT_MAP_CENTER);
  const announceTripStartRef = useRef<() => void>(() => {});

  useEffect(() => {
    saveAppMode(appMode);
  }, [appMode]);

  // Destructure stable action callbacks so 1Hz GPS state ticks don't invalidate memoized children
  const {
    finishTrip: liveFinishTrip,
    startTrip: liveStartTrip,
    pauseTrip: livePauseTrip,
    resumeTrip: liveResumeTrip,
    resetTrip: liveResetTrip,
    restartTripFromPosition: liveRestartFromPos,
    setFollowUser: setLiveFollowUser,
  } = liveTrip;

  const {
    startRecording: exploreStartRecording,
    pauseRecording: explorePauseRecording,
    resumeRecording: exploreResumeRecording,
    finishRecording: exploreFinishRecording,
    setFollowUser: setExploreFollowUser,
    markCurrentPoint: exploreMarkCurrentPoint,
  } = exploration;

  const {
    markCurrentTripFinished,
    handleClearIntermediateStops,
    handleResetAll,
    handleMoveWaypoint,
    handleLoadExample,
    handleLoadTrip,
    handleRerouteFromPosition,
    handleLocateOrigin,
    handleApplyCustomWaypoints,
    setUserLocation,
  } = planner;

  const handleCenterChange = useCallback((center: LatLng) => {
    mapCenterRef.current = center;
  }, []);

  const handleSwitchMode = useCallback(
    (nextMode: AppMode) => {
      setAppMode(nextMode);
      if (nextMode === 'route') {
        setActiveTab('plan');
      }
    },
    []
  );

  const handleOpenSidebar = useCallback(() => setSidebarOpen(true), []);
  const handleCloseSidebar = useCallback(() => setSidebarOpen(false), []);
  const handleToggleSidebar = useCallback(() => setSidebarOpen((prev) => !prev), []);

  const handleFinishLiveTrip = useCallback(() => {
    liveFinishTrip();
    markCurrentTripFinished();
  }, [liveFinishTrip, markCurrentTripFinished]);

  const handleStartLiveTrip = useCallback(() => {
    if (exploration.session.status === 'recording') {
      explorePauseRecording();
    }
    let clearedCount = 0;
    if (planner.tripCompletedFlag && planner.intermediateStopsCount > 0) {
      clearedCount = handleClearIntermediateStops(
        'Nuevo viaje iniciado · paradas anteriores borradas',
        true
      );
    }
    liveStartTrip();
    announceTripStartRef.current();
    if (clearedCount > 0 && navigator.geolocation) {
      showToast(
        clearedCount === 1
          ? 'Nuevo viaje iniciado · Se borró 1 parada anterior'
          : `Nuevo viaje iniciado · Se borraron ${clearedCount} paradas anteriores`
      );
    }
  }, [
    exploration.session.status,
    explorePauseRecording,
    planner.tripCompletedFlag,
    planner.intermediateStopsCount,
    handleClearIntermediateStops,
    liveStartTrip,
    showToast,
  ]);

  const handleStartAnotherLiveTrip = useCallback(() => {
    if (exploration.session.status === 'recording') {
      explorePauseRecording();
    }
    const clearedCount = handleClearIntermediateStops(
      'Nuevo viaje iniciado · paradas anteriores borradas',
      true
    );
    liveStartTrip();
    announceTripStartRef.current();
    if (clearedCount > 0 && navigator.geolocation) {
      showToast(
        clearedCount === 1
          ? 'Nuevo viaje iniciado · Se borró 1 parada anterior'
          : `Nuevo viaje iniciado · Se borraron ${clearedCount} paradas anteriores`
      );
    }
  }, [
    exploration.session.status,
    explorePauseRecording,
    handleClearIntermediateStops,
    liveStartTrip,
    showToast,
  ]);

  const handleStartExploreRecording = useCallback(
    (preserveExisting = false) => {
      if (liveTrip.trip.status === 'running') {
        livePauseTrip();
      }
      exploreStartRecording(preserveExisting);
    },
    [liveTrip.trip.status, livePauseTrip, exploreStartRecording]
  );

  const handleNewTrip = useCallback(() => {
    handleResetAll();
    if (liveTrip.trip.status === 'finished') {
      liveResetTrip();
    }
  }, [handleResetAll, liveTrip.trip.status, liveResetTrip]);

  const handleClearStopsClick = useCallback(() => {
    handleClearIntermediateStops();
  }, [handleClearIntermediateStops]);

  const handleStopDragStart = useCallback((index: number) => {
    setDraggingStopIndex(index);
    setDragOverTarget(null);
  }, []);

  const handleStopDragOver = useCallback((index: number, position: 'above' | 'below') => {
    setDragOverTarget((prev) =>
      prev && prev.index === index && prev.position === position ? prev : { index, position }
    );
  }, []);

  const handleStopDrop = useCallback(
    (targetIndex: number, position: 'above' | 'below') => {
      if (draggingStopIndex !== null && draggingStopIndex !== targetIndex) {
        let destIndex = position === 'above' ? targetIndex : targetIndex + 1;
        if (draggingStopIndex < destIndex) {
          destIndex -= 1;
        }
        handleMoveWaypoint(draggingStopIndex, destIndex);
      }
      setDraggingStopIndex(null);
      setDragOverTarget(null);
    },
    [draggingStopIndex, handleMoveWaypoint]
  );

  const handleStopDragEnd = useCallback(() => {
    setDraggingStopIndex(null);
    setDragOverTarget(null);
  }, []);

  const handleLoadExampleAndShowPlan = useCallback(() => {
    handleLoadExample();
    setAppMode('route');
    setActiveTab('plan');
  }, [handleLoadExample]);

  const handleLoadSavedTrip = useCallback(
    (trip: SavedTrip) => {
      handleLoadTrip(trip);
      setAppMode('route');
      setActiveTab('plan');
    },
    [handleLoadTrip]
  );

  const handleOpenVehicleTab = useCallback(() => {
    setAppMode('route');
    setActiveTab('vehicle');
  }, []);

  const handleLogRefuelFromTrip = useCallback((distanceKm: number) => {
    setPrefillRefuelKm(distanceKm);
    setAppMode('route');
    setActiveTab('vehicle');
  }, []);

  const handleConsumePrefill = useCallback(() => {
    setPrefillRefuelKm(null);
  }, []);

  const handleToggleFollow = useCallback(() => {
    setLiveFollowUser((prev) => !prev);
  }, [setLiveFollowUser]);

  const handleUserDragMap = useCallback(() => {
    if (appMode === 'route' && liveTrip.trip.status === 'running' && liveTrip.followUser) {
      setLiveFollowUser(false);
    } else if (
      appMode === 'explore' &&
      exploration.session.status === 'recording' &&
      exploration.followUser
    ) {
      setExploreFollowUser(false);
    }
  }, [
    appMode,
    liveTrip.trip.status,
    liveTrip.followUser,
    setLiveFollowUser,
    exploration.session.status,
    exploration.followUser,
    setExploreFollowUser,
  ]);

  const handleLocateForCurrentMode = useCallback(() => {
    if (appMode === 'route') {
      handleLocateOrigin();
      return;
    }

    if (!navigator.geolocation) {
      showToast('Tu navegador no soporta geolocalización GPS');
      return;
    }

    setExploreLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: LatLng = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(next);
        setExploreFollowUser(true);
        setExploreLocating(false);
        showToast('Ubicación GPS encontrada');
      },
      () => {
        setExploreLocating(false);
        showToast('No se pudo obtener tu ubicación GPS');
      },
      { enableHighAccuracy: true, timeout: REQUEST_TIMEOUTS.geolocationMs }
    );
  }, [appMode, handleLocateOrigin, setExploreFollowUser, setUserLocation, showToast]);

  const handleReturnToExploreStart = useCallback(() => {
    const track = exploration.session.track;
    if (track.length < 2) {
      showToast('Marca al menos 2 puntos en exploración para volver al inicio');
      return;
    }

    const startCoord = track[0];
    const currentCoord = exploration.session.currentPosition
      ? [exploration.session.currentPosition.lat, exploration.session.currentPosition.lng]
      : track[track.length - 1];

    const returnWaypoints: Waypoint[] = [
      {
        id: createId('wp'),
        shortName: 'Posición actual',
        label: `Posición actual (${currentCoord[0].toFixed(4)}, ${currentCoord[1].toFixed(4)})`,
        lat: currentCoord[0],
        lng: currentCoord[1],
        dwellMinutes: 0,
      },
      {
        id: createId('wp'),
        shortName: 'Inicio de exploración',
        label: `Inicio de exploración (${startCoord[0].toFixed(4)}, ${startCoord[1].toFixed(4)})`,
        lat: startCoord[0],
        lng: startCoord[1],
        dwellMinutes: 0,
      },
    ];

    setAppMode('route');
    setActiveTab('plan');
    handleApplyCustomWaypoints(
      returnWaypoints,
      'Ruta de regreso al inicio de exploración calculada'
    );
  }, [
    exploration.session.track,
    exploration.session.currentPosition,
    handleApplyCustomWaypoints,
    showToast,
  ]);

  const handleConvertExplorationToRoute = useCallback(() => {
    const { track, markers } = exploration.session;
    const rawStops: { lat: number; lng: number; name: string }[] = [];

    if (track.length >= 2) {
      rawStops.push({ lat: track[0][0], lng: track[0][1], name: 'Inicio exploración' });
      if (markers.length > 0) {
        markers.slice(0, 6).forEach((m) => {
          rawStops.push({ lat: m.lat, lng: m.lng, name: m.name });
        });
      } else if (track.length > 4) {
        const mid = track[Math.floor(track.length / 2)];
        rawStops.push({ lat: mid[0], lng: mid[1], name: 'Punto intermedio' });
      }
      const last = track[track.length - 1];
      rawStops.push({ lat: last[0], lng: last[1], name: 'Fin exploración' });
    } else if (markers.length >= 2) {
      markers.slice(0, 8).forEach((m) => {
        rawStops.push({ lat: m.lat, lng: m.lng, name: m.name });
      });
    }

    if (rawStops.length < 2) {
      showToast('Marca al menos 2 puntos o hitos para convertir en ruta');
      return;
    }

    const nextWaypoints: Waypoint[] = rawStops.map((s) => ({
      id: createId('wp'),
      shortName: s.name,
      label: `${s.name} (${s.lat.toFixed(4)}, ${s.lng.toFixed(4)})`,
      lat: s.lat,
      lng: s.lng,
      dwellMinutes: 0,
    }));

    setAppMode('route');
    setActiveTab('plan');
    handleApplyCustomWaypoints(nextWaypoints, 'Exploración convertida en ruta de viaje');
  }, [exploration.session, handleApplyCustomWaypoints, showToast]);

  const handleHudMarkExplorePoint = useCallback(() => {
    exploreMarkCurrentPoint();
  }, [exploreMarkCurrentPoint]);

  const activeRoute = planner.routes[planner.selectedRouteIndex] ?? planner.routes[0];
  const destinationCoords = useMemo<LatLng | null>(() => {
    if (planner.validWaypoints.length < 2) return null;
    const dest = planner.validWaypoints[planner.validWaypoints.length - 1];
    return dest.lat !== null && dest.lng !== null ? { lat: dest.lat, lng: dest.lng } : null;
  }, [planner.validWaypoints]);

  const stopLegMetaById = useMemo<Map<string, StopLegMeta>>(() => {
    const map = new Map<string, StopLegMeta>();
    if (!activeRoute || planner.validWaypoints.length < 2) return map;

    let elapsedSeconds = 0;
    for (let i = 1; i < planner.validWaypoints.length; i++) {
      const leg = activeRoute.legs[i - 1];
      if (!leg) break;
      elapsedSeconds += leg.duration;
      const wp = planner.validWaypoints[i];
      const eta = calculateEta(planner.departureTime, elapsedSeconds);
      map.set(wp.id, {
        distanceMeters: leg.distance,
        durationSeconds: leg.duration,
        etaText: eta.timeText,
        dayOffset: eta.dayOffset,
      });
      if (i < planner.validWaypoints.length - 1 && wp.dwellMinutes > 0) {
        elapsedSeconds += wp.dwellMinutes * 60;
      }
    }
    return map;
  }, [activeRoute, planner.validWaypoints, planner.departureTime]);

  const destinationName = useMemo(() => {
    if (planner.validWaypoints.length < 2) return undefined;
    return planner.validWaypoints[planner.validWaypoints.length - 1]?.shortName || undefined;
  }, [planner.validWaypoints]);

  const handleAutoStartNewRouteFromGps = useCallback(
    (pos: LatLng): boolean => {
      const started = handleRerouteFromPosition(pos);
      if (started) {
        liveRestartFromPos(pos);
      }
      return started;
    },
    [handleRerouteFromPosition, liveRestartFromPos]
  );

  const routePois = useRoutePois(activeRoute, destinationCoords);
  const routeStages = useRouteStages(activeRoute, planner.validWaypoints);
  const traffic = useTrafficMonitor(activeRoute, showToast);
  const offRouteMonitor = useOffRouteAlert(
    liveTrip.trip.status,
    liveTrip.trip.currentPosition,
    liveTrip.trip.accuracyMeters,
    activeRoute,
    showToast,
    handleAutoStartNewRouteFromGps,
    appMode === 'route'
  );
  const voiceNav = useVoiceNavigation({
    enabledMode: appMode === 'route',
    tripStatus: liveTrip.trip.status,
    currentPosition: liveTrip.trip.currentPosition,
    accuracyMeters: liveTrip.trip.accuracyMeters,
    speedKmh: liveTrip.trip.speedKmh,
    activeRoute,
    destinationName,
    offRoute: offRouteMonitor.offRoute,
    onFocusStep: planner.setFocusedStep,
    showToast,
  });
  announceTripStartRef.current = voiceNav.announceTripStart;

  const effectiveUserLocation =
    appMode === 'explore'
      ? exploration.session.currentPosition ?? planner.userLocation
      : liveTrip.trip.currentPosition ?? planner.userLocation;

  const shouldFollowUser =
    appMode === 'explore'
      ? exploration.followUser &&
        (exploration.session.status === 'recording' || Boolean(effectiveUserLocation))
      : liveTrip.trip.status === 'running' && liveTrip.followUser;

  const { markManualNewRouteStarted } = offRouteMonitor;
  const handleRerouteFromCurrentLocation = useCallback(() => {
    const pos = liveTrip.trip.currentPosition;
    if (!pos) return;
    const started = handleAutoStartNewRouteFromGps(pos);
    if (started) {
      markManualNewRouteStarted();
    }
  }, [handleAutoStartNewRouteFromGps, liveTrip.trip.currentPosition, markManualNewRouteStarted]);

  const handleOpenTrafficSettings = useCallback(() => {
    setSidebarOpen(true);
    setAppMode('route');
    setActiveTab('plan');
    setOpenTrafficSettingsSignal((n) => n + 1);
  }, []);

  const handleOpenShareLocation = useCallback(() => {
    setSidebarOpen(true);
    setAppMode('route');
    setActiveTab('plan');
    setOpenShareLocationSignal((n) => n + 1);
  }, []);

  const { saveApiKey, setTrafficLayerEnabled, setFocusedIncident } = traffic;
  const handleSaveTrafficApiKey = useCallback(
    (apiKey: string) => saveApiKey(apiKey, mapCenterRef.current),
    [saveApiKey]
  );

  const handleFocusTrafficIncident = useCallback(
    (incident: TrafficIncident) => {
      setTrafficLayerEnabled(true);
      setFocusedIncident(incident);
    },
    [setTrafficLayerEnabled, setFocusedIncident]
  );

  const isRouteMode = appMode === 'route';
  const isExploreMode = appMode === 'explore';

  return (
    <div className="app-root">
      <MapView
        appMode={appMode}
        waypoints={planner.waypoints}
        routes={planner.routes}
        selectedRouteIndex={planner.selectedRouteIndex}
        onSelectRoute={planner.setSelectedRouteIndex}
        onMapClick={planner.handleMapClick}
        onMarkerDragEnd={planner.handleMarkerDragEnd}
        onRemoveStop={planner.handleRemoveStop}
        onCenterChange={handleCenterChange}
        pickingWaypointLabel={planner.pickingWaypointLabel}
        onCancelPicking={planner.handleCancelPicking}
        focusedStep={planner.focusedStep}
        onClearFocusedStep={planner.handleClearFocusedStep}
        fitTrigger={planner.fitTrigger}
        sidebarOpen={sidebarOpen}
        onLocateUser={handleLocateForCurrentMode}
        onShareMyLocation={handleOpenShareLocation}
        locating={isRouteMode ? planner.locating : exploreLocating}
        userLocation={effectiveUserLocation}
        isOffRouteAlert={isRouteMode && offRouteMonitor.offRoute.isAlertActive}
        liveTrack={liveTrip.trip.track}
        followUser={shouldFollowUser}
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
        routeStages={routeStages.plan?.stages ?? EMPTY_STAGES}
        showStagesOnMap={routeStages.showStagesOnMap}
        focusedStageIndex={routeStages.focusedStageIndex}
        stageBreakMinutes={routeStages.breakMinutes}
        onToggleFocusStage={routeStages.toggleFocusStage}
        onAddStageBreakStop={planner.handleAddStageBreakStop}
        exploreTrack={exploration.session.track}
        exploreMarkers={exploration.session.markers}
        exploreTapAction={exploration.tapAction}
        exploreFitTrigger={exploration.fitTrigger}
        focusedExploreMarker={exploration.focusedMarker}
        onClearFocusedExploreMarker={exploration.clearFocusedMarker}
        onRemoveExploreMarker={exploration.removeMarker}
        onExploreMapClick={exploration.handleExploreMapClick}
      />

      {isRouteMode && (
        <OffRouteAlertBanner
          offRoute={offRouteMonitor.offRoute}
          destinationName={destinationName}
          sidebarOpen={sidebarOpen}
          onRerouteFromCurrentLocation={handleRerouteFromCurrentLocation}
          onToggleMute={offRouteMonitor.toggleMute}
          onDismiss={offRouteMonitor.dismissBanner}
        />
      )}

      {!sidebarOpen && (
        <>
          <button
            type="button"
            className="sidebar-reopen-btn"
            onClick={handleOpenSidebar}
            aria-label={isExploreMode ? 'Abrir modo exploración' : 'Abrir planificador'}
          >
            {isExploreMode ? <Footprints size={18} /> : <Car size={18} />}
            <span>{isExploreMode ? 'Exploración' : 'Planificador'}</span>
            <ChevronRight size={16} />
          </button>

          {isRouteMode ? (
            <LiveTripHud
              trip={liveTrip.trip}
              offRoute={offRouteMonitor.offRoute}
              voice={voiceNav.voice}
              activeRoute={activeRoute}
              onToggleVoice={voiceNav.toggleVoice}
              onSpeakCurrentInstruction={voiceNav.speakCurrentInstruction}
              onPause={livePauseTrip}
              onResume={liveResumeTrip}
              onFinish={handleFinishLiveTrip}
            />
          ) : (
            <ExplorationHud
              session={exploration.session}
              onMarkCurrentPoint={handleHudMarkExplorePoint}
              onPause={explorePauseRecording}
              onResume={exploreResumeRecording}
              onFinish={exploreFinishRecording}
            />
          )}
        </>
      )}

      <aside className={`planner-panel ${sidebarOpen ? 'open' : 'closed'}`}>
        <header className="panel-header">
          <div className="brand">
            <div className={`brand-icon ${isExploreMode ? 'explore-accent' : ''}`}>
              {isExploreMode ? <Footprints size={20} /> : <Car size={20} />}
            </div>
            <div>
              <h1>RutaLibre</h1>
              <p>
                {isExploreMode
                  ? 'Modo exploración · Marcando tu camino'
                  : 'Planificador de viajes · OpenStreetMap'}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="collapse-btn"
            onClick={handleCloseSidebar}
            title="Ocultar panel para ver mapa completo"
            aria-label="Ocultar panel"
          >
            <ChevronLeft size={18} />
          </button>
        </header>

        {/* Primary two-mode selector: Ruta de viaje vs Modo exploración */}
        <div className="mode-switcher" role="tablist" aria-label="Modo de uso">
          <button
            type="button"
            role="tab"
            aria-selected={isRouteMode}
            className={`mode-switch-btn route ${isRouteMode ? 'active' : ''}`}
            onClick={() => handleSwitchMode('route')}
          >
            <Compass size={14} />
            <span>Ruta de viaje</span>
            {liveTrip.trip.status === 'running' && (
              <span className="mode-active-dot" title="Viaje en vivo activo" />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={isExploreMode}
            className={`mode-switch-btn explore ${isExploreMode ? 'active' : ''}`}
            onClick={() => handleSwitchMode('explore')}
          >
            <Footprints size={14} />
            <span>Exploración</span>
            {exploration.session.status === 'recording' && (
              <span className="mode-active-dot explore" title="Exploración GPS activa" />
            )}
          </button>
        </div>

        {isRouteMode && (
          <nav className="panel-tabs" role="tablist" aria-label="Secciones de ruta">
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
        )}

        <div className="panel-scroll">
          {isExploreMode && (
            <Suspense
              fallback={
                <div className="status-card loading">
                  <Loader2 size={16} className="spin" />
                  <span>Cargando modo exploración...</span>
                </div>
              }
            >
              <ExplorationPanel
                session={exploration.session}
                followUser={exploration.followUser}
                tapAction={exploration.tapAction}
                selectedCategory={exploration.selectedCategory}
                focusedMarkerId={exploration.focusedMarker?.id ?? null}
                savedExplorations={exploration.savedExplorations}
                onToggleFollow={exploration.toggleFollow}
                onChangeTapAction={exploration.setTapAction}
                onChangeCategory={exploration.setSelectedCategory}
                onStartRecording={handleStartExploreRecording}
                onPauseRecording={explorePauseRecording}
                onResumeRecording={exploreResumeRecording}
                onFinishRecording={exploreFinishRecording}
                onClearExploration={exploration.clearExploration}
                onUndoLastPoint={exploration.undoLastPathPoint}
                onFitTrail={exploration.triggerFit}
                onMarkCurrentPoint={exploreMarkCurrentPoint}
                onFocusMarker={exploration.setFocusedMarker}
                onRemoveMarker={exploration.removeMarker}
                onSaveExploration={exploration.saveCurrentExploration}
                onLoadExploration={exploration.loadSavedExploration}
                onDeleteExploration={exploration.deleteSavedExploration}
                onExportGpx={exploration.exportGpx}
                onReturnToStart={handleReturnToExploreStart}
                onConvertToRoute={handleConvertExplorationToRoute}
              />
            </Suspense>
          )}

          {isRouteMode && activeTab === 'plan' && (
            <>
              <LiveTripPanel
                trip={liveTrip.trip}
                offRoute={offRouteMonitor.offRoute}
                voice={voiceNav.voice}
                destinationName={destinationName}
                plannedDistanceMeters={activeRoute?.distance}
                intermediateStopsCount={planner.intermediateStopsCount}
                vehicleStats={vehicle.stats}
                followUser={liveTrip.followUser}
                onToggleFollow={handleToggleFollow}
                onToggleVoice={voiceNav.toggleVoice}
                onSpeakCurrentInstruction={voiceNav.speakCurrentInstruction}
                onStart={handleStartLiveTrip}
                onStartNewTrip={handleStartAnotherLiveTrip}
                onPause={livePauseTrip}
                onResume={liveResumeTrip}
                onFinish={handleFinishLiveTrip}
                onReset={liveResetTrip}
                onLogRefuelFromTrip={handleLogRefuelFromTrip}
                onRerouteFromCurrentLocation={handleRerouteFromCurrentLocation}
                onToggleOffRouteMute={offRouteMonitor.toggleMute}
                onToggleAutoReroute={offRouteMonitor.toggleAutoReroute}
              />

              <section className="stops-card" aria-label="Itinerario y paradas del viaje">
                <div className="stops-card-header">
                  <div className="stops-card-summary">
                    <span className="stops-card-title">Itinerario</span>
                    {planner.intermediateStopsCount > 0 ? (
                      <span className="stops-count-pill">
                        {planner.intermediateStopsCount}{' '}
                        {planner.intermediateStopsCount === 1 ? 'parada' : 'paradas'}
                        {planner.totalDwellMinutes > 0
                          ? ` · ${formatDuration(planner.totalDwellMinutes * 60)}`
                          : ''}
                      </span>
                    ) : (
                      <span className="stops-count-pill muted">Directo</span>
                    )}
                  </div>

                  <div className="stops-card-actions">
                    {planner.intermediateStopsCount > 0 && (
                      <button
                        type="button"
                        className="stops-header-btn"
                        onClick={handleClearStopsClick}
                        title="Eliminar solo las paradas intermedias"
                      >
                        <Eraser size={12} />
                        <span>Limpiar paradas</span>
                      </button>
                    )}

                    {(planner.hasAnyRouteContent || liveTrip.trip.status === 'finished') && (
                      <button
                        type="button"
                        className="stops-header-btn new-trip"
                        onClick={handleNewTrip}
                        title="Empezar un viaje nuevo desde cero (borra origen, destino y paradas)"
                      >
                        <RotateCcw size={12} />
                        <span>Nuevo viaje</span>
                      </button>
                    )}
                  </div>
                </div>

                {planner.clearedStopsSnapshot && (
                  <div className="stops-cleared-banner" role="status">
                    <span className="stops-cleared-text">
                      {planner.clearedStopsSnapshot.stops.length === 1
                        ? 'Se borró 1 parada del viaje anterior'
                        : `Se borraron ${planner.clearedStopsSnapshot.stops.length} paradas del viaje anterior`}
                    </span>
                    <div className="stops-cleared-actions">
                      <button
                        type="button"
                        className="stops-restore-btn"
                        onClick={planner.handleRestoreClearedStops}
                      >
                        <Undo2 size={12} />
                        <span>Restaurar</span>
                      </button>
                      <button
                        type="button"
                        className="stops-dismiss-btn"
                        onClick={planner.handleDismissClearedStops}
                        aria-label="Cerrar aviso"
                        title="Cerrar"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                )}

                <div className="stops-list">
                  {planner.waypoints.map((wp, idx) => (
                    <StopInput
                      key={wp.id}
                      waypoint={wp}
                      index={idx}
                      total={planner.waypoints.length}
                      mapCenterRef={mapCenterRef}
                      isPicking={planner.pickingWaypointId === wp.id}
                      shouldAutoFocus={planner.lastAddedStopId === wp.id}
                      onAutoFocusHandled={planner.handleAutoFocusHandled}
                      legMeta={stopLegMetaById.get(wp.id)}
                      isDragging={draggingStopIndex === idx}
                      dropPosition={
                        dragOverTarget &&
                        dragOverTarget.index === idx &&
                        draggingStopIndex !== idx
                          ? dragOverTarget.position
                          : null
                      }
                      onDragStart={handleStopDragStart}
                      onDragOverRow={handleStopDragOver}
                      onDropRow={handleStopDrop}
                      onDragEnd={handleStopDragEnd}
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
                  voice={voiceNav.voice}
                  onToggleReadAll={voiceNav.toggleReadAll}
                  onSpeakStep={voiceNav.speakStep}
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
                  stagePlan={routeStages.plan}
                  stageTargetHours={routeStages.targetHours}
                  onChangeStageTargetHours={routeStages.setTargetHours}
                  stageBreakMinutes={routeStages.breakMinutes}
                  onChangeStageBreakMinutes={routeStages.setBreakMinutes}
                  showStagesOnMap={routeStages.showStagesOnMap}
                  onToggleShowStagesOnMap={routeStages.toggleShowStagesOnMap}
                  focusedStageIndex={routeStages.focusedStageIndex}
                  onToggleFocusStage={routeStages.toggleFocusStage}
                  onAddStageBreakStop={planner.handleAddStageBreakStop}
                  onApplyStageBreaks={planner.handleApplyStageBreaks}
                />
              )}

              {!planner.routingLoading &&
                !planner.routeError &&
                planner.routes.length === 0 && (
                  <WelcomeCard onLoadExample={handleLoadExampleAndShowPlan} />
                )}
            </>
          )}

          {isRouteMode && activeTab === 'vehicle' && (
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

          {isRouteMode && activeTab === 'saved' && (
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
        onClick={handleToggleSidebar}
      >
        {sidebarOpen ? (
          <>
            <MapIcon size={16} />
            <span>Ver mapa</span>
          </>
        ) : isExploreMode ? (
          <>
            <Footprints size={16} />
            <span>Ver exploración</span>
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
