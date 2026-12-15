import React, { useMemo } from 'react';
import {
  Check,
  Clock,
  Coffee,
  Eye,
  EyeOff,
  MapPinPlus,
  Route as RouteIcon,
  Split,
} from 'lucide-react';
import {
  RouteStagePlan,
  StageBreakStopInput,
  StageTargetHours,
  TimedRouteStage,
  Waypoint,
} from '../types';
import { calculateEta, formatDistance, formatDuration } from '../utils/format';
import { haversineMeters } from '../utils/geo';
import { STAGE_BREAK_OPTIONS, STAGE_TARGET_OPTIONS } from '../utils/routeStages';

interface RouteStagesSectionProps {
  plan: RouteStagePlan | null;
  departureTime: string;
  targetHours: StageTargetHours;
  onChangeTargetHours: (hours: StageTargetHours) => void;
  breakMinutes: number;
  onChangeBreakMinutes: (minutes: number) => void;
  showStagesOnMap: boolean;
  onToggleShowStagesOnMap: () => void;
  focusedStageIndex: number | null;
  onToggleFocusStage: (index: number) => void;
  onAddBreakStop: (stop: StageBreakStopInput) => void;
  onApplyAllBreakStops: (stops: StageBreakStopInput[]) => void;
  existingWaypoints: Waypoint[];
}

const EXISTING_STOP_THRESHOLD_METERS = 3500;

function formatTargetLabel(hours: StageTargetHours): string {
  if (hours === 2.5) return '2 h 30';
  return `${hours} h`;
}

function buildBreakInput(stage: TimedRouteStage, breakMinutes: number): StageBreakStopInput | null {
  if (!stage.hasSuggestedBreakAfter || !stage.suggestedBreakLocation) return null;
  const name = stage.suggestedBreakName || `Descanso Tramo ${stage.index + 1}`;
  const label = stage.suggestedBreakLabel || name;
  return {
    lat: stage.suggestedBreakLocation.lat,
    lng: stage.suggestedBreakLocation.lng,
    name,
    label,
    dwellMinutes: breakMinutes > 0 ? breakMinutes : 15,
  };
}

export const RouteStagesSection: React.FC<RouteStagesSectionProps> = React.memo(
  ({
    plan,
    departureTime,
    targetHours,
    onChangeTargetHours,
    breakMinutes,
    onChangeBreakMinutes,
    showStagesOnMap,
    onToggleShowStagesOnMap,
    focusedStageIndex,
    onToggleFocusStage,
    onAddBreakStop,
    onApplyAllBreakStops,
    existingWaypoints,
  }) => {
    const intermediateWaypoints = useMemo(
      () =>
        existingWaypoints
          .slice(1, -1)
          .filter((w) => w.lat !== null && w.lng !== null),
      [existingWaypoints]
    );

    const scheduleByStage = useMemo(() => {
      if (!plan) return [];
      let cursorSeconds = 0;
      return plan.stages.map((stage) => {
        const departEta = calculateEta(departureTime, cursorSeconds);
        cursorSeconds += stage.durationSeconds;
        const arriveEta = calculateEta(departureTime, cursorSeconds);
        if (stage.hasSuggestedBreakAfter && plan.breakMinutes > 0) {
          cursorSeconds += plan.breakMinutes * 60;
        }
        return { departEta, arriveEta };
      });
    }, [plan, departureTime]);

    const breakInputs = useMemo(() => {
      if (!plan) return [];
      return plan.stages
        .map((stage) => buildBreakInput(stage, breakMinutes))
        .filter((item): item is StageBreakStopInput => item !== null);
    }, [plan, breakMinutes]);

    const isNearExistingStop = (lat: number, lng: number): boolean =>
      intermediateWaypoints.some(
        (wp) =>
          haversineMeters({ lat: wp.lat!, lng: wp.lng! }, { lat, lng }) <=
          EXISTING_STOP_THRESHOLD_METERS
      );

    if (!plan) return null;

    const multiStage = plan.stages.length > 1;
    const avgDurationSeconds = plan.totalDrivingSeconds / plan.stages.length;
    const totalSuggestedBreakMinutes =
      multiStage && plan.breakMinutes > 0
        ? (plan.stages.length - 1) * plan.breakMinutes
        : 0;

    const pendingBreakInputs = breakInputs.filter(
      (b) => !isNearExistingStop(b.lat, b.lng)
    );

    return (
      <section className="stages-card" aria-label="División del recorrido en tramos de 2 a 3 horas">
        <div className="stages-head">
          <div className="stages-title-wrap">
            <span className="stages-title">
              <Split size={14} />
              <span>Tramos de 2 a 3 horas</span>
            </span>
            <span className="stages-summary-pill">
              {plan.stages.length === 1
                ? `1 tramo · ${formatDuration(plan.totalDrivingSeconds)}`
                : `${plan.stages.length} tramos · ~${formatDuration(avgDurationSeconds)} c/u`}
            </span>
          </div>

          {multiStage && (
            <button
              type="button"
              className={`stages-map-toggle ${showStagesOnMap ? 'active' : ''}`}
              onClick={onToggleShowStagesOnMap}
              title={
                showStagesOnMap
                  ? 'Ocultar división de tramos en el mapa'
                  : 'Mostrar tramos con colores en el mapa'
              }
            >
              {showStagesOnMap ? <Eye size={13} /> : <EyeOff size={13} />}
              <span>Mapa</span>
            </button>
          )}
        </div>

        {multiStage && (
          <>
            <div className="stages-controls">
              <div className="stages-control-group">
                <span className="stages-control-label">
                  <Clock size={11} />
                  <span>Duración ideal</span>
                </span>
                <div className="stages-pills">
                  {STAGE_TARGET_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className={`stages-pill ${targetHours === opt ? 'active' : ''}`}
                      onClick={() => onChangeTargetHours(opt)}
                    >
                      {formatTargetLabel(opt)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="stages-control-group">
                <span className="stages-control-label">
                  <Coffee size={11} />
                  <span>Descanso</span>
                </span>
                <div className="stages-pills">
                  {STAGE_BREAK_OPTIONS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      className={`stages-pill ${breakMinutes === mins ? 'active' : ''}`}
                      onClick={() => onChangeBreakMinutes(mins)}
                    >
                      {mins === 0 ? 'Sin pausa' : `${mins} m`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Proportional colored bar */}
            <div className="stages-bar" role="presentation">
              {plan.stages.map((stage) => {
                const widthPct =
                  plan.totalDrivingSeconds > 0
                    ? (stage.durationSeconds / plan.totalDrivingSeconds) * 100
                    : 100 / plan.stages.length;
                const isFocused = focusedStageIndex === stage.index;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    className={`stages-bar-seg ${isFocused ? 'focused' : ''}`}
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: stage.color,
                    }}
                    onClick={() => onToggleFocusStage(stage.index)}
                    title={`Tramo ${stage.index + 1}: ${formatDuration(stage.durationSeconds)} · ${formatDistance(stage.distanceMeters)}`}
                    aria-label={`Enfocar Tramo ${stage.index + 1}`}
                  />
                );
              })}
            </div>
          </>
        )}

        {plan.note && <div className="stages-note">{plan.note}</div>}

        <div className="stages-list">
          {plan.stages.map((stage, idx) => {
            const sched = scheduleByStage[idx];
            const isFocused = focusedStageIndex === idx;
            const breakInput = buildBreakInput(stage, breakMinutes);
            const alreadyAdded =
              breakInput !== null &&
              isNearExistingStop(breakInput.lat, breakInput.lng);

            return (
              <React.Fragment key={stage.id}>
                <button
                  type="button"
                  className={`stage-item ${isFocused ? 'focused' : ''}`}
                  style={{ '--stage-color': stage.color } as React.CSSProperties}
                  onClick={() => onToggleFocusStage(idx)}
                >
                  <span className="stage-accent-bar" aria-hidden="true" />
                  <div className="stage-body">
                    <div className="stage-top">
                      <span className="stage-badge">
                        <span className="stage-dot" />
                        Tramo {idx + 1}
                      </span>
                      <span className="stage-metrics">
                        <strong>{formatDuration(stage.durationSeconds)}</strong>
                        <span>·</span>
                        <span>{formatDistance(stage.distanceMeters)}</span>
                      </span>
                    </div>

                    <div className="stage-endpoints">
                      <span>{stage.startLabel}</span>
                      <span className="stage-arrow">→</span>
                      <span>{stage.endLabel}</span>
                    </div>

                    <div className="stage-meta-row">
                      {sched && (
                        <span className="stage-time-window">
                          {sched.departEta.timeText} → {sched.arriveEta.timeText}
                          {sched.arriveEta.dayOffset > 0 && (
                            <sup>+{sched.arriveEta.dayOffset}d</sup>
                          )}
                        </span>
                      )}
                      <span className="stage-km-range">
                        Km {Math.round(stage.startDistanceMeters / 1000)}–
                        {Math.round(stage.endDistanceMeters / 1000)}
                      </span>
                    </div>
                  </div>
                </button>

                {breakInput && (
                  <div className="stage-break-row">
                    <div className="stage-break-info">
                      <span className="stage-break-icon" aria-hidden="true">
                        <Coffee size={12} />
                      </span>
                      <div className="stage-break-text">
                        <strong>
                          Parada sugerida {idx + 1}
                          {breakMinutes > 0 ? ` · ${breakMinutes} min` : ''}
                        </strong>
                        <span>{breakInput.name}</span>
                      </div>
                    </div>

                    {alreadyAdded ? (
                      <span className="stage-break-added">
                        <Check size={12} />
                        <span>En ruta</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="stage-break-add-btn"
                        onClick={() => onAddBreakStop(breakInput)}
                        title={`Agregar ${breakInput.name} como parada intermedia`}
                      >
                        <MapPinPlus size={12} />
                        <span>Agregar</span>
                      </button>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {multiStage && (
          <div className="stages-footer">
            {totalSuggestedBreakMinutes > 0 && (
              <div className="stages-total-note">
                <RouteIcon size={12} />
                <span>
                  Total con descansos sugeridos:{' '}
                  <strong>
                    {formatDuration(
                      plan.totalDrivingSeconds + totalSuggestedBreakMinutes * 60
                    )}
                  </strong>
                </span>
              </div>
            )}

            <button
              type="button"
              className="stages-apply-btn"
              disabled={pendingBreakInputs.length === 0}
              onClick={() => onApplyAllBreakStops(breakInputs)}
            >
              {pendingBreakInputs.length === 0 ? (
                <>
                  <Check size={14} />
                  <span>Paradas ya aplicadas al itinerario</span>
                </>
              ) : (
                <>
                  <MapPinPlus size={14} />
                  <span>
                    Aplicar {pendingBreakInputs.length}{' '}
                    {pendingBreakInputs.length === 1
                      ? 'parada sugerida'
                      : 'paradas sugeridas'}{' '}
                    al itinerario
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </section>
    );
  }
);

RouteStagesSection.displayName = 'RouteStagesSection';
