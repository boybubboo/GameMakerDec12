import React, { useState } from 'react';
import { Hand, KeyRound, LockOpen, RotateCcw } from 'lucide-react';
import type { HandGesturePresetId, HandPoseState, KeyframeHandPoses } from '../../types/maker';
import {
  HAND_GESTURE_PRESETS,
  detectHandGesturePreset,
  getHandGesturePresetPose,
  normalizeHandPoseState,
} from '../../three/characterMaker/handBuilder';

export type HandEditTarget = 'right' | 'left' | 'both';

export interface HandPoseControlsCardProps {
  handPoses: KeyframeHandPoses;
  hasHeldProp: boolean;
  hasActiveKeyframe: boolean;
  playheadPct: number;
  keyedHandCount: number;
  onChangeHandPoses: (next: KeyframeHandPoses) => void;
  onKeyHandAtPlayhead: (target: HandEditTarget, nextPoses?: KeyframeHandPoses) => void;
  onApplyHandToWholeMove: (target: HandEditTarget) => void;
  onClearHandKeysInMove: (target: HandEditTarget) => void;
}

const DEFAULT_DISPLAY_POSE: HandPoseState = {
  fingerBend: 0.2,
  thumbBend: 0.22,
  indexBend: 0.2,
  preset: 'relaxed',
};

export const HandPoseControlsCard: React.FC<HandPoseControlsCardProps> = ({
  handPoses,
  hasHeldProp,
  hasActiveKeyframe,
  playheadPct,
  keyedHandCount,
  onChangeHandPoses,
  onKeyHandAtPlayhead,
  onApplyHandToWholeMove,
  onClearHandKeysInMove,
}) => {
  const [target, setTarget] = useState<HandEditTarget>('right');

  const activeRawPose: HandPoseState | undefined =
    target === 'left'
      ? handPoses.left
      : target === 'right'
      ? handPoses.right
      : handPoses.right ?? handPoses.left;

  const isOverridden =
    target === 'both'
      ? Boolean(handPoses.right || handPoses.left)
      : Boolean(handPoses[target]);

  const defaultAutoPose: HandPoseState = hasHeldProp
    ? getHandGesturePresetPose('grip')
    : DEFAULT_DISPLAY_POSE;

  const displayPose = normalizeHandPoseState(activeRawPose ?? defaultAutoPose);
  const activePresetId: HandGesturePresetId | undefined = isOverridden
    ? activeRawPose?.preset ?? detectHandGesturePreset(displayPose)
    : undefined;

  const applyPoseToTarget = (nextPose: HandPoseState): KeyframeHandPoses => {
    const clean: HandPoseState = {
      fingerBend: Math.round(Math.max(0, Math.min(1, nextPose.fingerBend)) * 100) / 100,
      thumbBend: Math.round(Math.max(0, Math.min(1, nextPose.thumbBend)) * 100) / 100,
      indexBend:
        Math.round(
          Math.max(0, Math.min(1, nextPose.indexBend ?? nextPose.fingerBend)) * 100
        ) / 100,
    };
    const matched = nextPose.preset ?? detectHandGesturePreset(clean);
    if (matched) clean.preset = matched;

    const next: KeyframeHandPoses = { ...handPoses };
    if (target === 'right' || target === 'both') {
      next.right = { ...clean };
    }
    if (target === 'left' || target === 'both') {
      next.left = { ...clean };
    }
    onChangeHandPoses(next);
    return next;
  };

  const handleSelectPreset = (presetId: HandGesturePresetId) => {
    applyPoseToTarget(getHandGesturePresetPose(presetId));
  };

  const handleFingerBendChange = (val: number) => {
    // Keep pointer finger coupled with hand bend unless pointer is already set independently
    const pointerWasIndependent = Math.abs(displayPose.indexBend - displayPose.fingerBend) > 0.06;
    applyPoseToTarget({
      fingerBend: val,
      thumbBend: displayPose.thumbBend,
      indexBend: pointerWasIndependent ? displayPose.indexBend : val,
    });
  };

  const handleThumbBendChange = (val: number) => {
    applyPoseToTarget({
      fingerBend: displayPose.fingerBend,
      thumbBend: val,
      indexBend: displayPose.indexBend,
    });
  };

  const handleIndexBendChange = (val: number) => {
    applyPoseToTarget({
      fingerBend: displayPose.fingerBend,
      thumbBend: displayPose.thumbBend,
      indexBend: val,
    });
  };

  const handleReleaseClick = () => {
    const next = applyPoseToTarget(getHandGesturePresetPose('open'));
    onKeyHandAtPlayhead(target, next);
  };

  const targetLabel =
    target === 'right' ? 'Right Hand' : target === 'left' ? 'Left Hand' : 'Both Hands';

  const activePresetLabel = activePresetId
    ? HAND_GESTURE_PRESETS.find((p) => p.id === activePresetId)?.label ?? 'Custom'
    : isOverridden
    ? 'Custom'
    : 'Auto';

  return (
    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#12151E] border border-slate-200/70 dark:border-white/[0.08] space-y-2.5">
      {/* Header + Hand Side Selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-[#D5DCEB] whitespace-nowrap">
          <Hand size={13} className="text-[#F59E0B] shrink-0" />
          <span>Hand Grip & Gestures</span>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-[#1C2130] border border-slate-300/60 dark:border-white/[0.08]">
          {(
            [
              ['right', 'R'],
              ['left', 'L'],
              ['both', 'Both'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTarget(id)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition-colors whitespace-nowrap ${
                target === id
                  ? 'bg-[#F59E0B] text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-[#9FA8BF] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Quiet inline status line + Reset to Auto */}
      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-[#8E96AB]">
        <span className="truncate tabular-nums">
          {targetLabel} · {activePresetLabel}
          {keyedHandCount > 0 ? ` · ${keyedHandCount} keyed` : ''}
        </span>
        {(isOverridden || keyedHandCount > 0) && (
          <button
            type="button"
            onClick={() => onClearHandKeysInMove(target)}
            title="Clear manual hand keyframes for this hand and return to automatic grip"
            className="inline-flex items-center gap-1 font-bold text-slate-600 dark:text-[#A5AEC4] hover:text-[#F2545B] whitespace-nowrap shrink-0"
          >
            <RotateCcw size={10} />
            <span>Auto</span>
          </button>
        )}
      </div>

      {/* 6 One-Click Hand Gesture Presets */}
      <div className="grid grid-cols-3 gap-1.5">
        {HAND_GESTURE_PRESETS.map((preset) => {
          const isActive = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.description}
              onClick={() => handleSelectPreset(preset.id)}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap truncate ${
                isActive
                  ? 'bg-[#F59E0B] text-slate-950 shadow-xs'
                  : 'bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-slate-800 dark:text-[#D9E0F2] hover:border-[#F59E0B]/70 hover:text-[#D97706] dark:hover:text-[#FBBF24]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Main Joint Bend Sliders (matching Character Maker hand feel) */}
      <div className="space-y-2 pt-1 border-t border-slate-200/60 dark:border-white/[0.06]">
        {/* Hand / Finger Bend */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#D5DCEB]">
            <span>Hand / Finger Bend</span>
            <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-[#A5AEC4]">
              {Math.round(displayPose.fingerBend * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={displayPose.fingerBend}
            onChange={(e) => handleFingerBendChange(Number(e.target.value))}
            aria-label="Hand and Finger Bend"
            className="w-full accent-[#F59E0B]"
          />
        </div>

        {/* Thumb Bend */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#D5DCEB]">
            <span>Thumb Bend</span>
            <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-[#A5AEC4]">
              {Math.round(displayPose.thumbBend * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={displayPose.thumbBend}
            onChange={(e) => handleThumbBendChange(Number(e.target.value))}
            aria-label="Thumb Bend"
            className="w-full accent-[#F59E0B]"
          />
        </div>

        {/* Pointer / Index Finger Bend */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#D5DCEB]">
            <span>Pointer Finger Bend</span>
            <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-[#A5AEC4]">
              {Math.round(displayPose.indexBend * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={displayPose.indexBend}
            onChange={(e) => handleIndexBendChange(Number(e.target.value))}
            aria-label="Pointer Finger Bend"
            className="w-full accent-[#7C5CFF]"
          />
        </div>
      </div>

      {/* Timeline Keyframe Actions */}
      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200/60 dark:border-white/[0.06]">
        <button
          type="button"
          onClick={() => onKeyHandAtPlayhead(target)}
          title={
            hasActiveKeyframe
              ? `Save ${targetLabel.toLowerCase()} grip into keyframe at ${playheadPct}%`
              : `Create a keyframe at ${playheadPct}% with this ${targetLabel.toLowerCase()} grip`
          }
          className="px-2 py-1.5 rounded-lg bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-[10px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
        >
          <KeyRound size={11} />
          <span>Key @{playheadPct}%</span>
        </button>

        <button
          type="button"
          onClick={() => onApplyHandToWholeMove(target)}
          title={`Hold this ${targetLabel.toLowerCase()} pose across the entire move (great for Mixamo sword/tool clips)`}
          className="px-2 py-1.5 rounded-lg bg-[#7C5CFF]/15 hover:bg-[#7C5CFF]/25 text-[#6A48F5] dark:text-[#C4B5FD] text-[10px] font-extrabold inline-flex items-center justify-center whitespace-nowrap transition-colors"
        >
          <span>Hold Move</span>
        </button>

        <button
          type="button"
          onClick={handleReleaseClick}
          title={`Open ${targetLabel.toLowerCase()} to release held object and key at ${playheadPct}%`}
          className="px-2 py-1.5 rounded-lg bg-slate-200/80 dark:bg-[#1F2430] hover:bg-slate-300 dark:hover:bg-[#2A3142] text-slate-800 dark:text-[#E2E8F5] text-[10px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
        >
          <LockOpen size={10} />
          <span>Release</span>
        </button>
      </div>
    </div>
  );
};
