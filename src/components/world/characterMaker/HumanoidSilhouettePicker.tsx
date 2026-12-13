import React, { useState } from 'react';
import type { CharacterBodyPartKey } from '../../../types/maker';

export interface HumanoidSilhouettePickerProps {
  activePart: CharacterBodyPartKey;
  activeExtremity?: 'hands' | 'feet' | null;
  onSelectPart: (part: CharacterBodyPartKey) => void;
  onSelectExtremity?: (ext: 'hands' | 'feet') => void;
}

type HumanoidCategory = 'head' | 'torso' | 'arms' | 'legs';

const CATEGORY_TABS: Array<{
  id: HumanoidCategory;
  label: string;
  emoji: string;
  color: string;
  parts: Array<{ key: CharacterBodyPartKey; label: string; emoji: string }>;
}> = [
  {
    id: 'head',
    label: 'Head',
    emoji: '😊',
    color: 'from-amber-400 to-orange-500',
    parts: [
      { key: 'head', label: 'Head', emoji: '🗣️' },
      { key: 'headCrown', label: 'Crown', emoji: '👑' },
      { key: 'headJaw', label: 'Jaw / Chin', emoji: '😬' },
      { key: 'muzzle', label: 'Snout', emoji: '🐽' },
      { key: 'neck', label: 'Neck', emoji: '🦒' },
    ],
  },
  {
    id: 'torso',
    label: 'Torso',
    emoji: '🧍',
    color: 'from-emerald-400 to-teal-600',
    parts: [
      { key: 'torso', label: 'Chest', emoji: '🛡️' },
      { key: 'belly', label: 'Belly', emoji: '⚪' },
      { key: 'hips', label: 'Hips', emoji: '🩳' },
      { key: 'tail', label: 'Tail', emoji: '🦊' },
    ],
  },
  {
    id: 'arms',
    label: 'Arms',
    emoji: '💪',
    color: 'from-sky-400 to-indigo-500',
    parts: [
      { key: 'upperArm', label: 'Upper Arm', emoji: '💪' },
      { key: 'lowerArm', label: 'Forearm', emoji: '🤚' },
      { key: 'extraArm', label: 'Extra Arms', emoji: '🐙' },
    ],
  },
  {
    id: 'legs',
    label: 'Legs',
    emoji: '🦵',
    color: 'from-fuchsia-400 to-pink-600',
    parts: [
      { key: 'upperLeg', label: 'Thigh', emoji: '🦵' },
      { key: 'lowerLeg', label: 'Shin', emoji: '🥾' },
      { key: 'extraLeg', label: 'Extra Legs', emoji: '🕷️' },
    ],
  },
];

/**
 * Playful, visual Clickable Humanoid Silhouette + 4 Color-Coded Category Tiles
 * for Character Maker — tap any body part right on the figure!
 */
export const HumanoidSilhouettePicker: React.FC<HumanoidSilhouettePickerProps> = ({
  activePart,
  activeExtremity = null,
  onSelectPart,
  onSelectExtremity,
}) => {
  const [cat, setCat] = useState<HumanoidCategory>('head');
  const activeTab = CATEGORY_TABS.find((t) => t.id === cat) ?? CATEGORY_TABS[0];

  const zoneClass = (part: CharacterBodyPartKey) =>
    !activeExtremity && activePart === part
      ? 'fill-amber-400 stroke-white stroke-[2.5] cursor-pointer transition-all'
      : 'fill-emerald-700/80 hover:fill-emerald-500 stroke-emerald-300/75 stroke-[1.5] cursor-pointer transition-all';

  const extZoneClass = (ext: 'hands' | 'feet') =>
    activeExtremity === ext
      ? 'fill-amber-400 stroke-white stroke-[2.5] cursor-pointer transition-all'
      : 'fill-sky-600/85 hover:fill-sky-400 stroke-sky-200/80 stroke-[1.5] cursor-pointer transition-all';

  return (
    <div className="rounded-2xl bg-[#0F1E16] border-2 border-[#365B43] p-2 space-y-2">
      {/* Interactive Clickable Humanoid Silhouette (Large & Easy to Tap!) */}
      <div className="rounded-xl bg-gradient-to-b from-[#152C20] to-[#0B1710] border border-[#365B43]/70 px-2 py-2">
        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300/85 mb-1 text-center">
          Tap Any Body Part
        </div>
        <svg viewBox="0 0 160 172" className="w-full h-52 select-none">
          {/* Tail */}
          <path
            d="M 96 86 Q 124 88 130 70"
            fill="none"
            stroke={activePart === 'tail' ? '#FBBF24' : '#34D399'}
            strokeWidth={activePart === 'tail' ? 8 : 6}
            strokeLinecap="round"
            className="cursor-pointer"
            onClick={() => {
              setCat('torso');
              onSelectPart('tail');
            }}
          />
          {/* Head */}
          <circle
            cx="80"
            cy="24"
            r="15"
            className={zoneClass('head')}
            onClick={() => {
              setCat('head');
              onSelectPart('head');
            }}
          />
          {/* Crown highlight */}
          <path
            d="M 67 18 Q 80 6 93 18"
            fill="none"
            stroke={activePart === 'headCrown' ? '#FBBF24' : '#FDE68A'}
            strokeWidth="4"
            strokeLinecap="round"
            className="cursor-pointer"
            onClick={() => {
              setCat('head');
              onSelectPart('headCrown');
            }}
          />
          {/* Jaw */}
          <ellipse
            cx="80"
            cy="35"
            rx="8"
            ry="4.5"
            className={zoneClass('headJaw')}
            onClick={() => {
              setCat('head');
              onSelectPart('headJaw');
            }}
          />
          {/* Neck */}
          <rect
            x="74"
            y="39"
            width="12"
            height="10"
            rx="4"
            className={zoneClass('neck')}
            onClick={() => {
              setCat('head');
              onSelectPart('neck');
            }}
          />
          {/* Chest / Torso */}
          <rect
            x="61"
            y="48"
            width="38"
            height="22"
            rx="10"
            className={zoneClass('torso')}
            onClick={() => {
              setCat('torso');
              onSelectPart('torso');
            }}
          />
          {/* Belly */}
          <ellipse
            cx="80"
            cy="72"
            rx="15"
            ry="10"
            className={zoneClass('belly')}
            onClick={() => {
              setCat('torso');
              onSelectPart('belly');
            }}
          />
          {/* Hips */}
          <rect
            x="63"
            y="80"
            width="34"
            height="14"
            rx="7"
            className={zoneClass('hips')}
            onClick={() => {
              setCat('torso');
              onSelectPart('hips');
            }}
          />
          {/* Upper Arms (L & R) */}
          <rect
            x="43"
            y="50"
            width="14"
            height="24"
            rx="7"
            transform="rotate(14 50 56)"
            className={zoneClass('upperArm')}
            onClick={() => {
              setCat('arms');
              onSelectPart('upperArm');
            }}
          />
          <rect
            x="103"
            y="50"
            width="14"
            height="24"
            rx="7"
            transform="rotate(-14 110 56)"
            className={zoneClass('upperArm')}
            onClick={() => {
              setCat('arms');
              onSelectPart('upperArm');
            }}
          />
          {/* Forearms (L & R) */}
          <rect
            x="36"
            y="72"
            width="12"
            height="24"
            rx="6"
            transform="rotate(10 42 78)"
            className={zoneClass('lowerArm')}
            onClick={() => {
              setCat('arms');
              onSelectPart('lowerArm');
            }}
          />
          <rect
            x="112"
            y="72"
            width="12"
            height="24"
            rx="6"
            transform="rotate(-10 118 78)"
            className={zoneClass('lowerArm')}
            onClick={() => {
              setCat('arms');
              onSelectPart('lowerArm');
            }}
          />
          {/* Hands (L & R) */}
          <circle
            cx="37"
            cy="101"
            r="8.5"
            className={extZoneClass('hands')}
            onClick={() => {
              setCat('arms');
              onSelectExtremity?.('hands');
            }}
          />
          <circle
            cx="123"
            cy="101"
            r="8.5"
            className={extZoneClass('hands')}
            onClick={() => {
              setCat('arms');
              onSelectExtremity?.('hands');
            }}
          />
          {/* Upper Legs / Thighs */}
          <rect
            x="63"
            y="93"
            width="14"
            height="28"
            rx="7"
            className={zoneClass('upperLeg')}
            onClick={() => {
              setCat('legs');
              onSelectPart('upperLeg');
            }}
          />
          <rect
            x="83"
            y="93"
            width="14"
            height="28"
            rx="7"
            className={zoneClass('upperLeg')}
            onClick={() => {
              setCat('legs');
              onSelectPart('upperLeg');
            }}
          />
          {/* Lower Legs / Shins */}
          <rect
            x="64"
            y="121"
            width="12"
            height="28"
            rx="6"
            className={zoneClass('lowerLeg')}
            onClick={() => {
              setCat('legs');
              onSelectPart('lowerLeg');
            }}
          />
          <rect
            x="84"
            y="121"
            width="12"
            height="28"
            rx="6"
            className={zoneClass('lowerLeg')}
            onClick={() => {
              setCat('legs');
              onSelectPart('lowerLeg');
            }}
          />
          {/* Feet (L & R) */}
          <ellipse
            cx="67"
            cy="156"
            rx="11"
            ry="6.5"
            className={extZoneClass('feet')}
            onClick={() => {
              setCat('legs');
              onSelectExtremity?.('feet');
            }}
          />
          <ellipse
            cx="93"
            cy="156"
            rx="11"
            ry="6.5"
            className={extZoneClass('feet')}
            onClick={() => {
              setCat('legs');
              onSelectExtremity?.('feet');
            }}
          />
        </svg>
      </div>

      {/* 4 Main Themed Category Buttons (Bold Black-on-Yellow!) */}
      <div className="grid grid-cols-4 gap-1.5">
        {CATEGORY_TABS.map((tab) => {
          const isSel = tab.id === cat;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCat(tab.id)}
              className={`py-2 px-1 rounded-xl text-[10.5px] font-black uppercase tracking-wide flex flex-col items-center gap-0.5 border-2 transition ${
                isSel
                  ? 'bg-[#FDE047] text-[#171C18] border-white ring-2 ring-[#F3C454] shadow-lg scale-[1.04]'
                  : 'bg-[#F3C454]/85 hover:bg-[#F3C454] text-[#171C18] border-[#294734] opacity-90 hover:opacity-100'
              }`}
            >
              <span className="text-base leading-none">{tab.emoji}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Sub-Part Tiles Underneath Active Category */}
      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
        {activeTab.parts.map((p) => {
          const isSel = !activeExtremity && activePart === p.key;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onSelectPart(p.key)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 border-2 transition ${
                isSel
                  ? 'bg-emerald-400 text-slate-950 border-white shadow-md'
                  : 'bg-white/8 text-slate-100 border-[#365B43]/70 hover:bg-white/15'
              }`}
            >
              <span className="text-xs">{p.emoji}</span>
              <span className="truncate">{p.label}</span>
            </button>
          );
        })}
        {cat === 'arms' && onSelectExtremity && (
          <button
            type="button"
            onClick={() => onSelectExtremity('hands')}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 border-2 transition ${
              activeExtremity === 'hands'
                ? 'bg-emerald-400 text-slate-950 border-white shadow-md'
                : 'bg-sky-500/20 text-sky-100 border-sky-400/50 hover:bg-sky-500/35'
            }`}
          >
            <span className="text-xs">🖐️</span>
            <span className="truncate">Hands</span>
          </button>
        )}
        {cat === 'legs' && onSelectExtremity && (
          <button
            type="button"
            onClick={() => onSelectExtremity('feet')}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 border-2 transition ${
              activeExtremity === 'feet'
                ? 'bg-emerald-400 text-slate-950 border-white shadow-md'
                : 'bg-sky-500/20 text-sky-100 border-sky-400/50 hover:bg-sky-500/35'
            }`}
          >
            <span className="text-xs">👟</span>
            <span className="truncate">Feet</span>
          </button>
        )}
      </div>
    </div>
  );
};
