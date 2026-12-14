import React, { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { BonePoseAngles, CustomRigSettings } from '../../types/maker';
import { getFriendlyBoneLabel, type QuickJointItem } from './MotionEditorPanel';
import { getJointColorInfo } from '../../three/animation/jointBiomechanics';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

export interface MotionBodySilhouetteGroups {
  core: QuickJointItem[];
  leftArm: QuickJointItem[];
  rightArm: QuickJointItem[];
  leftLeg: QuickJointItem[];
  rightLeg: QuickJointItem[];
  leftWing: QuickJointItem[];
  rightWing: QuickJointItem[];
  tail: QuickJointItem[];
}

export interface MotionBoneSilhouettePickerProps {
  bodySilhouette: MotionBodySilhouetteGroups;
  boneNames: string[];
  effectiveRig: CustomRigSettings;
  selectedBone: string | null;
  workingBones: Record<string, BonePoseAngles>;
  onSelectBone: (boneName: string) => void;
}

type BoneTabId = 'core' | 'arms' | 'legs' | 'extras';

function findBoneMatch(
  items: QuickJointItem[],
  keywords: string[],
  fallbackIndex = 0
): string | null {
  for (const kw of keywords) {
    const lower = kw.toLowerCase();
    const found = items.find(
      (i) =>
        i.label.toLowerCase().includes(lower) ||
        i.boneName.toLowerCase().includes(lower)
    );
    if (found) return found.boneName;
  }
  return items[fallbackIndex]?.boneName ?? items[0]?.boneName ?? null;
}

export const MotionBoneSilhouettePicker: React.FC<MotionBoneSilhouettePickerProps> = ({
  bodySilhouette,
  boneNames,
  effectiveRig,
  selectedBone,
  workingBones,
  onSelectBone,
}) => {
  const [activeTab, setActiveTab] = useState<BoneTabId>('core');
  const [showAllBones, setShowAllBones] = useState(false);

  const hasExtras =
    bodySilhouette.leftWing.length > 0 ||
    bodySilhouette.rightWing.length > 0 ||
    bodySilhouette.tail.length > 0;

  // Map friendly visual zones on the SVG figure to actual rig bones
  const zoneMap = useMemo(() => {
    const { core, leftArm, rightArm, leftLeg, rightLeg, leftWing, rightWing, tail } =
      bodySilhouette;
    return {
      head: effectiveRig.boneMap.head ?? findBoneMatch(core, ['head'], 0),
      neck: effectiveRig.boneMap.neck ?? findBoneMatch(core, ['neck'], 0),
      chest: effectiveRig.boneMap.chest ?? findBoneMatch(core, ['chest', 'upper'], 1),
      spine: effectiveRig.boneMap.spine ?? findBoneMatch(core, ['spine', 'torso', 'belly'], 1),
      hips: effectiveRig.boneMap.hips ?? findBoneMatch(core, ['hips', 'pelvis', 'root'], core.length - 1),

      rUpperArm:
        effectiveRig.boneMap.rightUpperArm ??
        findBoneMatch(rightArm, ['upper', 'shoulder', 'arm'], 0),
      rForearm:
        effectiveRig.boneMap.rightLowerArm ??
        findBoneMatch(rightArm, ['forearm', 'lower', 'elbow'], 1),
      rHand:
        effectiveRig.boneMap.rightHand ??
        findBoneMatch(rightArm, ['hand', 'wrist'], rightArm.length - 1),

      lUpperArm:
        effectiveRig.boneMap.leftUpperArm ??
        findBoneMatch(leftArm, ['upper', 'shoulder', 'arm'], 0),
      lForearm:
        effectiveRig.boneMap.leftLowerArm ??
        findBoneMatch(leftArm, ['forearm', 'lower', 'elbow'], 1),
      lHand:
        effectiveRig.boneMap.leftHand ??
        findBoneMatch(leftArm, ['hand', 'wrist'], leftArm.length - 1),

      rThigh:
        effectiveRig.boneMap.rightUpperLeg ??
        findBoneMatch(rightLeg, ['thigh', 'upper', 'hip'], 0),
      rShin:
        effectiveRig.boneMap.rightLowerLeg ??
        findBoneMatch(rightLeg, ['shin', 'lower', 'knee', 'calf'], 1),
      rFoot:
        effectiveRig.boneMap.rightFoot ??
        findBoneMatch(rightLeg, ['foot', 'ankle', 'toe'], rightLeg.length - 1),

      lThigh:
        effectiveRig.boneMap.leftUpperLeg ??
        findBoneMatch(leftLeg, ['thigh', 'upper', 'hip'], 0),
      lShin:
        effectiveRig.boneMap.leftLowerLeg ??
        findBoneMatch(leftLeg, ['shin', 'lower', 'knee', 'calf'], 1),
      lFoot:
        effectiveRig.boneMap.leftFoot ??
        findBoneMatch(leftLeg, ['foot', 'ankle', 'toe'], leftLeg.length - 1),

      lWing: leftWing[0]?.boneName ?? null,
      rWing: rightWing[0]?.boneName ?? null,
      tail: tail[0]?.boneName ?? null,
    };
  }, [bodySilhouette, effectiveRig.boneMap]);

  const zoneCls = (boneName: string | null) => {
    if (!boneName) {
      return 'fill-[#1A3324]/45 stroke-[#365B43]/50 stroke-[1.5] opacity-45';
    }
    if (selectedBone === boneName) {
      return 'fill-[#F3C454] stroke-white stroke-[2.6] cursor-pointer transition-all drop-shadow-[0_0_6px_rgba(243,196,84,0.65)]';
    }
    if (workingBones[boneName]) {
      return 'fill-[#2BB673] hover:fill-[#34D399] stroke-white/85 stroke-[1.8] cursor-pointer transition-all';
    }
    return 'fill-[#214531] hover:fill-[#2E6346] stroke-[#74A887] stroke-[1.6] cursor-pointer transition-all';
  };

  const pickZone = (boneName: string | null, tab: BoneTabId) => {
    if (!boneName) return;
    setActiveTab(tab);
    onSelectBone(boneName);
  };

  const mainTabs: Array<{ id: BoneTabId; label: string; count: number }> = [
    { id: 'core', label: 'CORE', count: bodySilhouette.core.length },
    {
      id: 'arms',
      label: 'ARMS',
      count: bodySilhouette.leftArm.length + bodySilhouette.rightArm.length,
    },
    {
      id: 'legs',
      label: 'LEGS',
      count: bodySilhouette.leftLeg.length + bodySilhouette.rightLeg.length,
    },
    ...(hasExtras
      ? [
          {
            id: 'extras' as const,
            label: 'EXTRAS',
            count:
              bodySilhouette.leftWing.length +
              bodySilhouette.rightWing.length +
              bodySilhouette.tail.length,
          },
        ]
      : []),
  ];

  const renderBoneButton = (item: QuickJointItem, shortPrefixStrip?: RegExp) => {
    const active = selectedBone === item.boneName;
    const edited = Boolean(workingBones[item.boneName]);
    const dot = getJointColorInfo(item.boneName, effectiveRig.boneMap);
    const label = shortPrefixStrip ? item.label.replace(shortPrefixStrip, '') : item.label;
    return (
      <button
        key={item.boneName}
        type="button"
        onClick={() => onSelectBone(item.boneName)}
        className={`w-full px-2.5 py-2 rounded-xl border-2 text-xs font-extrabold inline-flex items-center justify-between gap-1.5 transition-all ${
          active
            ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-[0_2px_0_rgba(15,28,20,0.45)]'
            : edited
            ? 'bg-[#2BB673]/22 border-[#2BB673] text-[#14532D] dark:text-[#86EFAC]'
            : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#17281E] dark:text-[#DCE8DC] hover:border-[#F3C454]/70'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <span
            style={{ backgroundColor: dot.color }}
            className="w-2 h-2 rounded-full shrink-0 ring-1 ring-black/25"
          />
          <span className="truncate">{label}</span>
        </span>
        {edited && !active && (
          <span className="w-1.5 h-1.5 rounded-full bg-[#2BB673] shrink-0" />
        )}
      </button>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Large Clickable Character Figure */}
      <div className="rounded-2xl bg-gradient-to-b from-[#152C20] to-[#0B1710] border-2 border-[#365B43] px-2.5 py-2 shadow-inner">
        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-[#9CB8A5] px-1 mb-0.5">
          <span>R Side</span>
          <span className="text-[#F3C454]">Tap Body Part</span>
          <span>L Side</span>
        </div>

        <svg viewBox="0 0 180 184" className="w-full h-48 select-none">
          {/* Optional Wings */}
          {zoneMap.rWing && (
            <path
              d="M 68 54 Q 26 30 16 62 Q 36 68 64 70 Z"
              className={zoneCls(zoneMap.rWing)}
              onClick={() => pickZone(zoneMap.rWing, 'extras')}
            >
              <title>Right Wing</title>
            </path>
          )}
          {zoneMap.lWing && (
            <path
              d="M 112 54 Q 154 30 164 62 Q 144 68 116 70 Z"
              className={zoneCls(zoneMap.lWing)}
              onClick={() => pickZone(zoneMap.lWing, 'extras')}
            >
              <title>Left Wing</title>
            </path>
          )}

          {/* Optional Tail */}
          {zoneMap.tail && (
            <path
              d="M 104 98 Q 142 104 150 82"
              fill="none"
              stroke={
                selectedBone === zoneMap.tail
                  ? '#F3C454'
                  : workingBones[zoneMap.tail]
                  ? '#2BB673'
                  : '#4A8262'
              }
              strokeWidth={selectedBone === zoneMap.tail ? 9 : 7}
              strokeLinecap="round"
              className="cursor-pointer"
              onClick={() => pickZone(zoneMap.tail, 'extras')}
            >
              <title>Tail</title>
            </path>
          )}

          {/* Head */}
          <circle
            cx="90"
            cy="23"
            r="15.5"
            className={zoneCls(zoneMap.head)}
            onClick={() => pickZone(zoneMap.head, 'core')}
          >
            <title>Head</title>
          </circle>

          {/* Neck */}
          <rect
            x="83.5"
            y="39.5"
            width="13"
            height="9"
            rx="4"
            className={zoneCls(zoneMap.neck)}
            onClick={() => pickZone(zoneMap.neck, 'core')}
          >
            <title>Neck</title>
          </rect>

          {/* Chest */}
          <rect
            x="67"
            y="50"
            width="46"
            height="22"
            rx="8"
            className={zoneCls(zoneMap.chest)}
            onClick={() => pickZone(zoneMap.chest, 'core')}
          >
            <title>Chest</title>
          </rect>

          {/* Spine / Mid Torso */}
          <rect
            x="71"
            y="73.5"
            width="38"
            height="15"
            rx="6"
            className={zoneCls(zoneMap.spine)}
            onClick={() => pickZone(zoneMap.spine, 'core')}
          >
            <title>Spine / Waist</title>
          </rect>

          {/* Hips / Pelvis */}
          <rect
            x="68"
            y="90"
            width="44"
            height="14"
            rx="6"
            className={zoneCls(zoneMap.hips)}
            onClick={() => pickZone(zoneMap.hips, 'core')}
          >
            <title>Hips</title>
          </rect>

          {/* Viewer-Left = Character Right Arm */}
          <rect
            x="45"
            y="51"
            width="19"
            height="23"
            rx="8"
            transform="rotate(10 54 62)"
            className={zoneCls(zoneMap.rUpperArm)}
            onClick={() => pickZone(zoneMap.rUpperArm, 'arms')}
          >
            <title>Right Upper Arm</title>
          </rect>
          <rect
            x="39"
            y="76"
            width="17"
            height="22"
            rx="7"
            transform="rotate(8 47 87)"
            className={zoneCls(zoneMap.rForearm)}
            onClick={() => pickZone(zoneMap.rForearm, 'arms')}
          >
            <title>Right Forearm</title>
          </rect>
          <circle
            cx="44"
            cy="107"
            r="8.5"
            className={zoneCls(zoneMap.rHand)}
            onClick={() => pickZone(zoneMap.rHand, 'arms')}
          >
            <title>Right Hand</title>
          </circle>

          {/* Viewer-Right = Character Left Arm */}
          <rect
            x="116"
            y="51"
            width="19"
            height="23"
            rx="8"
            transform="rotate(-10 125 62)"
            className={zoneCls(zoneMap.lUpperArm)}
            onClick={() => pickZone(zoneMap.lUpperArm, 'arms')}
          >
            <title>Left Upper Arm</title>
          </rect>
          <rect
            x="124"
            y="76"
            width="17"
            height="22"
            rx="7"
            transform="rotate(-8 132 87)"
            className={zoneCls(zoneMap.lForearm)}
            onClick={() => pickZone(zoneMap.lForearm, 'arms')}
          >
            <title>Left Forearm</title>
          </rect>
          <circle
            cx="136"
            cy="107"
            r="8.5"
            className={zoneCls(zoneMap.lHand)}
            onClick={() => pickZone(zoneMap.lHand, 'arms')}
          >
            <title>Left Hand</title>
          </circle>

          {/* Viewer-Left = Character Right Leg */}
          <rect
            x="68"
            y="106"
            width="19"
            height="28"
            rx="8"
            className={zoneCls(zoneMap.rThigh)}
            onClick={() => pickZone(zoneMap.rThigh, 'legs')}
          >
            <title>Right Thigh</title>
          </rect>
          <rect
            x="69"
            y="136"
            width="17"
            height="25"
            rx="7"
            className={zoneCls(zoneMap.rShin)}
            onClick={() => pickZone(zoneMap.rShin, 'legs')}
          >
            <title>Right Shin / Knee</title>
          </rect>
          <rect
            x="63"
            y="163"
            width="24"
            height="12"
            rx="6"
            className={zoneCls(zoneMap.rFoot)}
            onClick={() => pickZone(zoneMap.rFoot, 'legs')}
          >
            <title>Right Foot</title>
          </rect>

          {/* Viewer-Right = Character Left Leg */}
          <rect
            x="93"
            y="106"
            width="19"
            height="28"
            rx="8"
            className={zoneCls(zoneMap.lThigh)}
            onClick={() => pickZone(zoneMap.lThigh, 'legs')}
          >
            <title>Left Thigh</title>
          </rect>
          <rect
            x="94"
            y="136"
            width="17"
            height="25"
            rx="7"
            className={zoneCls(zoneMap.lShin)}
            onClick={() => pickZone(zoneMap.lShin, 'legs')}
          >
            <title>Left Shin / Knee</title>
          </rect>
          <rect
            x="93"
            y="163"
            width="24"
            height="12"
            rx="6"
            className={zoneCls(zoneMap.lFoot)}
            onClick={() => pickZone(zoneMap.lFoot, 'legs')}
          >
            <title>Left Foot</title>
          </rect>
        </svg>
      </div>

      {/* 4 Bold Yellow-Backed Main Theme Buttons */}
      <div
        className={`grid gap-1.5 ${
          mainTabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
        }`}
      >
        {mainTabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`py-2 px-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider text-center ${EMBOSSED_TAB_BASE} ${
                active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Sub-Part Buttons for Active Main Category */}
      {activeTab === 'core' && (
        <div className="grid grid-cols-2 gap-1.5">
          {bodySilhouette.core.map((item) => renderBoneButton(item))}
        </div>
      )}

      {activeTab === 'arms' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <div className="text-[10px] font-black uppercase tracking-wider text-center text-[#3C5C47] dark:text-[#9CB8A5]">
              Right Arm
            </div>
            {bodySilhouette.rightArm.map((item) => renderBoneButton(item, /^R\s+/))}
          </div>
          <div className="space-y-1">
            <div className="text-[10px] font-black uppercase tracking-wider text-center text-[#3C5C47] dark:text-[#9CB8A5]">
              Left Arm
            </div>
            {bodySilhouette.leftArm.map((item) => renderBoneButton(item, /^L\s+/))}
          </div>
        </div>
      )}

      {activeTab === 'legs' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <div className="text-[10px] font-black uppercase tracking-wider text-center text-[#3C5C47] dark:text-[#9CB8A5]">
              Right Leg
            </div>
            {bodySilhouette.rightLeg.map((item) => renderBoneButton(item, /^R\s+/))}
          </div>
          <div className="space-y-1">
            <div className="text-[10px] font-black uppercase tracking-wider text-center text-[#3C5C47] dark:text-[#9CB8A5]">
              Left Leg
            </div>
            {bodySilhouette.leftLeg.map((item) => renderBoneButton(item, /^L\s+/))}
          </div>
        </div>
      )}

      {activeTab === 'extras' && hasExtras && (
        <div className="grid grid-cols-2 gap-1.5">
          {[
            ...bodySilhouette.rightWing,
            ...bodySilhouette.leftWing,
            ...bodySilhouette.tail,
          ].map((item) => renderBoneButton(item))}
        </div>
      )}

      {/* Collapsible Pro Raw Skeleton Bone Picker */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowAllBones((v) => !v)}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border border-[#365B43] text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white"
        >
          <span>All Rig Bones ({boneNames.length})</span>
          <ChevronDown
            size={12}
            className={`transition-transform ${showAllBones ? 'rotate-180' : ''}`}
          />
        </button>
        {showAllBones && (
          <select
            value={selectedBone ?? ''}
            onChange={(e) => e.target.value && onSelectBone(e.target.value)}
            aria-label="All skeleton bones"
            className="mt-1.5 w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
          >
            {boneNames.map((bn) => (
              <option key={bn} value={bn} className="bg-white dark:bg-[#15251B]">
                {getFriendlyBoneLabel(bn, effectiveRig.boneMap)} ({bn})
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
};
