import React from 'react';
import {
  Check,
  Hand,
  Maximize2,
  Move,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { ObjectAttachBodyPart, PropGripTransform } from '../../types/maker';
import { OBJECT_BODY_PART_OPTIONS } from '../../three/characters/heroEquipmentAttachments';
import type { PropGizmoMode } from '../motion/RigPreviewStage';

export interface PropPlacementPanelProps {
  propName: string;
  propSourceLabel: string;
  canPersistToItemOrAsset: boolean;
  gizmoMode: PropGizmoMode;
  grip: PropGripTransform;
  dirty: boolean;
  onChangeGizmoMode: (mode: PropGizmoMode) => void;
  onChangeGrip: (next: PropGripTransform) => void;
  onResetGrip: () => void;
  onSavePropGripOnly: () => void;
  onSaveGripAndMotion: () => void;
  onSaveAndAssignMotion: () => void;
  onImportPropClick: () => void;
  onDoneToPoseMode: () => void;
}

export const PropPlacementPanel: React.FC<PropPlacementPanelProps> = ({
  propName,
  propSourceLabel,
  canPersistToItemOrAsset,
  gizmoMode,
  grip,
  dirty,
  onChangeGizmoMode,
  onChangeGrip,
  onResetGrip,
  onSavePropGripOnly,
  onSaveGripAndMotion,
  onSaveAndAssignMotion,
  onImportPropClick,
  onDoneToPoseMode,
}) => {
  const [px, py, pz] = grip.position;
  const [rx, ry, rz] = grip.rotationDeg;
  const scale = grip.scale ?? 1;
  const attachPart: ObjectAttachBodyPart = grip.attachBodyPart ?? 'rightHand';

  const updatePos = (axis: 0 | 1 | 2, value: number) => {
    const nextPos: [number, number, number] = [px, py, pz];
    nextPos[axis] = Number(value.toFixed(3));
    onChangeGrip({ ...grip, position: nextPos });
  };

  const updateRot = (axis: 0 | 1 | 2, value: number) => {
    const nextRot: [number, number, number] = [rx, ry, rz];
    nextRot[axis] = Number(value.toFixed(1));
    onChangeGrip({ ...grip, rotationDeg: nextRot });
  };

  return (
    <div className="absolute bottom-9 right-3 w-[284px] max-w-[calc(100%-24px)] rounded-2xl bg-[#141824]/95 backdrop-blur-md border border-[#34D399]/35 shadow-2xl p-3 text-white z-20 space-y-2.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Hand size={13} className="text-[#34D399] shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-[0.1em] text-[#34D399]">
              Prop Placement
            </span>
            {dirty && (
              <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#F59E0B]/20 text-[#FBBF24]">
                Unsaved
              </span>
            )}
          </div>
          <div className="text-xs font-extrabold truncate mt-0.5 text-white">
            {propName}
          </div>
          <div className="text-[10px] text-[#94A3B8] truncate">{propSourceLabel}</div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onImportPropClick}
            title="Import another .GLB prop"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[#C8D0E4] hover:text-white transition-colors"
          >
            <Upload size={12} />
          </button>
          <button
            type="button"
            onClick={onDoneToPoseMode}
            title="Back to posing character joints (keeps prop in place)"
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[#C8D0E4] hover:text-white transition-colors"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {/* 3D Gizmo Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0D1018] border border-white/10">
        {(
          [
            ['translate', 'Move (W)', Move],
            ['rotate', 'Rotate (E)', RotateCw],
            ['scale', 'Scale (R)', Maximize2],
          ] as const
        ).map(([mode, label, Icon]) => {
          const active = gizmoMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onChangeGizmoMode(mode)}
              className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors ${
                active
                  ? 'bg-[#20B46A] text-white shadow-sm'
                  : 'text-[#A5AEC4] hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon size={11} />
              <span>{label.split(' ')[0]}</span>
            </button>
          );
        })}
      </div>

      {/* Attach Body Part Socket */}
      <div className="flex items-center gap-2">
        <label className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8] shrink-0">
          Socket
        </label>
        <select
          value={attachPart}
          onChange={(e) =>
            onChangeGrip({
              ...grip,
              attachBodyPart: e.target.value as ObjectAttachBodyPart,
            })
          }
          aria-label="Prop Attachment Socket"
          className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#1F2536] border border-white/15 text-[11px] font-bold text-white focus:outline-none focus:border-[#34D399] cursor-pointer"
        >
          {OBJECT_BODY_PART_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onResetGrip}
          title="Reset position, rotation & scale"
          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-[10px] font-bold text-[#C8D0E4] hover:text-white inline-flex items-center gap-1 shrink-0"
        >
          <RotateCcw size={10} />
          <span>Reset</span>
        </button>
      </div>

      {/* Fine Position Sliders */}
      <div className="space-y-1 pt-1 border-t border-white/10">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
          Position Offset (m)
        </div>
        {(
          [
            [0, 'X', px, '#F87171'],
            [1, 'Y', py, '#4ADE80'],
            [2, 'Z', pz, '#60A5FA'],
          ] as const
        ).map(([idx, axisLabel, val, color]) => (
          <div key={axisLabel} className="flex items-center gap-2">
            <span
              className="w-3.5 text-[10px] font-black text-center shrink-0"
              style={{ color }}
            >
              {axisLabel}
            </span>
            <input
              type="range"
              min={-0.65}
              max={0.65}
              step={0.005}
              value={val}
              onChange={(e) => updatePos(idx, Number(e.target.value))}
              className="flex-1 h-1.5 accent-[#34D399] cursor-pointer"
            />
            <span className="w-11 text-right text-[10px] font-mono tabular-nums text-[#CBD5E1]">
              {val >= 0 ? '+' : ''}
              {val.toFixed(2)}
            </span>
          </div>
        ))}
      </div>

      {/* Fine Rotation Sliders */}
      <div className="space-y-1 pt-1 border-t border-white/10">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
          Rotation (°)
        </div>
        {(
          [
            [0, 'X', rx, '#F87171'],
            [1, 'Y', ry, '#4ADE80'],
            [2, 'Z', rz, '#60A5FA'],
          ] as const
        ).map(([idx, axisLabel, val, color]) => (
          <div key={axisLabel} className="flex items-center gap-2">
            <span
              className="w-3.5 text-[10px] font-black text-center shrink-0"
              style={{ color }}
            >
              {axisLabel}
            </span>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={val}
              onChange={(e) => updateRot(idx, Number(e.target.value))}
              className="flex-1 h-1.5 accent-[#F59E0B] cursor-pointer"
            />
            <span className="w-11 text-right text-[10px] font-mono tabular-nums text-[#CBD5E1]">
              {Math.round(val)}°
            </span>
          </div>
        ))}
      </div>

      {/* Uniform Scale Slider */}
      <div className="flex items-center gap-2 pt-1 border-t border-white/10">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8] shrink-0">
          Scale
        </span>
        <input
          type="range"
          min={0.25}
          max={2.6}
          step={0.02}
          value={scale}
          onChange={(e) =>
            onChangeGrip({
              ...grip,
              scale: Number(Number(e.target.value).toFixed(2)),
            })
          }
          className="flex-1 h-1.5 accent-[#7C5CFF] cursor-pointer"
        />
        <span className="w-11 text-right text-[10px] font-mono tabular-nums text-[#CBD5E1]">
          {scale.toFixed(2)}×
        </span>
      </div>

      {/* Save & Assign Buttons */}
      <div className="pt-1.5 border-t border-white/10 space-y-1.5">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onSavePropGripOnly}
            title={
              canPersistToItemOrAsset
                ? 'Remember this grip on the prop across all motions & Play Mode'
                : 'Remember this grip on the current motion'
            }
            className="py-1.5 px-2 rounded-xl bg-[#20B46A] hover:bg-[#199958] text-white text-[10px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors"
          >
            <Save size={11} />
            <span>{canPersistToItemOrAsset ? 'Save Grip' : 'Apply Grip'}</span>
          </button>
          <button
            type="button"
            onClick={onDoneToPoseMode}
            title="Switch back to posing the character's arms & hands around this prop"
            className="py-1.5 px-2 rounded-xl bg-[#252B3B] hover:bg-[#31394F] text-white text-[10px] font-extrabold inline-flex items-center justify-center gap-1 border border-white/10 transition-colors"
          >
            <Check size={11} />
            <span>Pose Hand</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onSaveAndAssignMotion}
          title="Save both this prop grip and the character's adjusted motion, then assign it"
          className="w-full py-1.5 px-2.5 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Sparkles size={12} />
          <span>Save Grip + Motion &amp; Assign</span>
        </button>

        <button
          type="button"
          onClick={onSaveGripAndMotion}
          className="w-full py-1 px-2 rounded-lg text-[10px] font-bold text-[#C8D0E4] hover:text-white hover:bg-white/5 transition-colors text-center"
        >
          Save Grip + Motion to Library Only
        </button>
      </div>
    </div>
  );
};
