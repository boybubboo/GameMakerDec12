import React from 'react';
import { Camera, Car, Gauge } from 'lucide-react';
import {
  CAR_PRESETS,
  DRIVING_CAMERA_VIEWS,
  DRIVING_PHYSICS_PRESETS,
  DRIVER_TYPES,
} from '../../../three/gameplay/vehicleModels';
import type {
  CarPresetId,
  DriverTypeId,
  DrivingCameraView,
  DrivingConfig,
  DrivingPhysicsId,
} from '../../../types/maker';

export interface PlayDrivingHudDeckProps {
  driveHud: {
    speedKmh: number;
    boost: number;
    drifting: boolean;
    airborne: boolean;
    checkpointsHit: number;
    checkpointsTotal: number;
    flightSeconds: number;
    hasWings: boolean;
  };
  drivingCfg: DrivingConfig;
  setDrivingCfg: React.Dispatch<React.SetStateAction<DrivingConfig>>;
}

export const PlayDrivingHudDeck: React.FC<PlayDrivingHudDeckProps> = ({
  driveHud,
  drivingCfg,
  setDrivingCfg,
}) => {
  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 w-[94vw] max-w-3xl">
      <div className="w-full rounded-2xl bg-[#11141D]/90 border border-white/15 px-3.5 py-2.5 text-white shadow-2xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Gauge size={18} className="text-[#38BDF8]" />
            <div>
              <div className="text-lg font-black leading-none tabular-nums">
                {driveHud.speedKmh}{' '}
                <span className="text-[10px] font-bold text-white/60">KM/H</span>
              </div>
              <div className="text-[10px] font-semibold text-white/60">
                {driveHud.airborne
                  ? 'Airborne!'
                  : driveHud.drifting
                  ? 'Drifting'
                  : 'Grip'}
              </div>
            </div>
          </div>

          <div className="w-24 space-y-1">
            <div className="flex justify-between text-[10px] font-bold text-white/75">
              <span>Boost</span>
              <span className="tabular-nums">{driveHud.boost}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-[#38BDF8] transition-all duration-75"
                style={{ width: `${driveHud.boost}%` }}
              />
            </div>
          </div>

          {driveHud.checkpointsTotal > 0 && (
            <div className="text-xs font-extrabold tabular-nums text-[#4ADE80]">
              {driveHud.checkpointsHit}/{driveHud.checkpointsTotal}{' '}
              <span className="text-[10px] font-semibold text-white/65">Arches</span>
            </div>
          )}

          {driveHud.flightSeconds > 0 && (
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#38BDF8]/25 border border-[#38BDF8]/60 text-xs font-black tabular-nums text-[#38BDF8] animate-pulse shadow-[0_0_12px_rgba(56,189,248,0.35)]">
              <span>🪽 Flight Mode</span>
              <span>{driveHud.flightSeconds}s</span>
            </div>
          )}

          {driveHud.flightSeconds === 0 && driveHud.hasWings && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/20 border border-purple-400/40 text-[11px] font-bold text-purple-300">
              <span>🪽 Wings Equipped</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#1B2030] border border-white/15"
            title="Select driving camera view (C)"
          >
            <Camera size={12} className="text-[#38BDF8] mx-1.5 shrink-0" />
            {DRIVING_CAMERA_VIEWS.map((view) => {
              const activeView: DrivingCameraView = drivingCfg.cameraView ?? 'closeChase';
              const isActive = activeView === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  onClick={(e) => {
                    setDrivingCfg((prev) => ({ ...prev, cameraView: view.id }));
                    e.currentTarget.blur();
                  }}
                  title={view.blurb}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0EA5E9] text-white'
                      : 'text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {view.shortLabel}
                </button>
              );
            })}
          </div>

          <label className="flex items-center gap-1 text-[10px] font-bold text-white/65">
            <Car size={12} className="text-[#38BDF8]" />
            <select
              value={drivingCfg.carId}
              onChange={(e) => {
                const next = e.target.value as CarPresetId;
                setDrivingCfg((prev) => ({ ...prev, carId: next }));
                e.currentTarget.blur();
              }}
              className="px-2 py-1 rounded-lg bg-[#1B2030] border border-white/15 text-[11px] font-bold text-white focus:outline-none"
            >
              {CAR_PRESETS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <select
            value={drivingCfg.physicsId}
            onChange={(e) => {
              const next = e.target.value as DrivingPhysicsId;
              setDrivingCfg((prev) => ({ ...prev, physicsId: next }));
              e.currentTarget.blur();
            }}
            className="px-2 py-1 rounded-lg bg-[#1B2030] border border-white/15 text-[11px] font-bold text-white focus:outline-none"
            title="Driving Physics"
          >
            {DRIVING_PHYSICS_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={drivingCfg.driverId}
            onChange={(e) => {
              const next = e.target.value as DriverTypeId;
              setDrivingCfg((prev) => ({ ...prev, driverId: next }));
              e.currentTarget.blur();
            }}
            className="px-2 py-1 rounded-lg bg-[#1B2030] border border-white/15 text-[11px] font-bold text-white focus:outline-none"
            title="Driver Type"
          >
            {DRIVER_TYPES.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="pointer-events-none text-[10px] font-semibold text-white/80 bg-black/55 px-3 py-1 rounded-lg whitespace-nowrap">
        W/S Accelerate &amp; Reverse · A/D Steer · Space Handbrake / Hold in Air to Glide · Shift Boost · C Camera View · R Reset to road
      </div>
    </div>
  );
};
