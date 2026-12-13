import React, { useState } from 'react';
import type { MonsterPartKey } from '../../types/maker';

export interface CreatureSilhouettePickerProps {
  activePart: MonsterPartKey;
  onSelectPart: (part: MonsterPartKey) => void;
  hasWings?: boolean;
  hasTail?: boolean;
}

type SilhouetteCategory = 'face' | 'body' | 'limbs' | 'flair';

const CATEGORY_TABS: Array<{
  id: SilhouetteCategory;
  label: string;
  emoji: string;
  color: string;
  parts: Array<{ key: MonsterPartKey; label: string; emoji: string }>;
}> = [
  {
    id: 'face',
    label: 'Face',
    emoji: '😊',
    color: 'from-amber-400 to-orange-500',
    parts: [
      { key: 'head', label: 'Head', emoji: '🗣️' },
      { key: 'muzzle', label: 'Snout', emoji: '🐽' },
      { key: 'eyes', label: 'Eyes', emoji: '👀' },
      { key: 'ears', label: 'Ears', emoji: '👂' },
      { key: 'mouth', label: 'Mouth', emoji: '👄' },
      { key: 'nose', label: 'Nose', emoji: '👃' },
      { key: 'horns', label: 'Horns', emoji: '🦌' },
    ],
  },
  {
    id: 'body',
    label: 'Body',
    emoji: '🧍',
    color: 'from-emerald-400 to-teal-600',
    parts: [
      { key: 'neck', label: 'Neck', emoji: '🦒' },
      { key: 'chest', label: 'Chest', emoji: '🛡️' },
      { key: 'torso', label: 'Torso', emoji: '🐪' },
      { key: 'belly', label: 'Belly', emoji: '⚪' },
      { key: 'hips', label: 'Hips', emoji: '🍑' },
    ],
  },
  {
    id: 'limbs',
    label: 'Limbs',
    emoji: '🐾',
    color: 'from-sky-400 to-indigo-500',
    parts: [
      { key: 'frontLegs', label: 'Front Legs & Paws', emoji: '🐾' },
      { key: 'rearLegs', label: 'Back Legs & Claws', emoji: '🦵' },
      { key: 'tail', label: 'Tail', emoji: '🦊' },
      { key: 'wings', label: 'Wings', emoji: '🪽' },
    ],
  },
  {
    id: 'flair',
    label: 'Flair',
    emoji: '✨',
    color: 'from-fuchsia-400 to-pink-600',
    parts: [
      { key: 'spikes', label: 'Spikes', emoji: '🦖' },
      { key: 'browRidge', label: 'Brows', emoji: '😠' },
      { key: 'teeth', label: 'Teeth', emoji: '🦷' },
      { key: 'beak', label: 'Beak', emoji: '🦅' },
    ],
  },
];

/**
 * Playful, visual Clickable Creature Silhouette + 4 Color-Coded Category Tiles
 * replacing boring long scrolling text lists of body parts.
 */
export const CreatureSilhouettePicker: React.FC<CreatureSilhouettePickerProps> = ({
  activePart,
  onSelectPart,
}) => {
  const [cat, setCat] = useState<SilhouetteCategory>('face');
  const activeTab = CATEGORY_TABS.find((t) => t.id === cat) ?? CATEGORY_TABS[0];

  const zoneClass = (part: MonsterPartKey) =>
    activePart === part
      ? 'fill-amber-400 stroke-white stroke-[2.5] cursor-pointer transition-all'
      : 'fill-emerald-700/75 hover:fill-emerald-500 stroke-emerald-300/70 stroke-[1.5] cursor-pointer transition-all';

  return (
    <div className="rounded-2xl bg-[#0F1E16] border-2 border-[#365B43] p-2.5 space-y-2.5">
      {/* Interactive Clickable Mini-Creature Map (Large & Easy to Tap!) */}
      <div className="relative rounded-xl bg-gradient-to-b from-[#152C20] to-[#0B1710] border border-[#365B43]/70 px-2 py-2">
        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-300/85 mb-1 text-center">
          Tap Any Body Part
        </div>
        <svg viewBox="0 0 220 132" className="w-full h-44 select-none">
          {/* Tail */}
          <path
            d="M 46 58 Q 20 46 18 28"
            fill="none"
            stroke={activePart === 'tail' ? '#FBBF24' : '#34D399'}
            strokeWidth={activePart === 'tail' ? 9 : 7}
            strokeLinecap="round"
            className="cursor-pointer"
            onClick={() => {
              setCat('limbs');
              onSelectPart('tail');
            }}
          />
          {/* Wings */}
          <path
            d="M 105 46 Q 92 8 62 22 Q 78 44 96 52 Z"
            className={zoneClass('wings')}
            onClick={() => {
              setCat('limbs');
              onSelectPart('wings');
            }}
          />
          {/* Rear Legs */}
          <rect
            x="52"
            y="68"
            width="16"
            height="36"
            rx="7"
            className={zoneClass('rearLegs')}
            onClick={() => {
              setCat('limbs');
              onSelectPart('rearLegs');
            }}
          />
          {/* Rear Paw / Hoof / Claw */}
          <ellipse
            cx="63"
            cy="112"
            rx="12"
            ry="6.5"
            className={
              activePart === 'rearLegs'
                ? 'fill-amber-400 stroke-white stroke-[2.5] cursor-pointer transition-all'
                : 'fill-sky-600/85 hover:fill-sky-400 stroke-sky-200/80 stroke-[1.5] cursor-pointer transition-all'
            }
            onClick={() => {
              setCat('limbs');
              onSelectPart('rearLegs');
            }}
          />
          {/* Front Legs */}
          <rect
            x="128"
            y="68"
            width="16"
            height="36"
            rx="7"
            className={zoneClass('frontLegs')}
            onClick={() => {
              setCat('limbs');
              onSelectPart('frontLegs');
            }}
          />
          {/* Front Paw / Claw / Hoof */}
          <ellipse
            cx="139"
            cy="112"
            rx="12"
            ry="6.5"
            className={
              activePart === 'frontLegs'
                ? 'fill-amber-400 stroke-white stroke-[2.5] cursor-pointer transition-all'
                : 'fill-sky-600/85 hover:fill-sky-400 stroke-sky-200/80 stroke-[1.5] cursor-pointer transition-all'
            }
            onClick={() => {
              setCat('limbs');
              onSelectPart('frontLegs');
            }}
          />
          {/* Hips */}
          <ellipse
            cx="65"
            cy="60"
            rx="22"
            ry="18"
            className={zoneClass('hips')}
            onClick={() => {
              setCat('body');
              onSelectPart('hips');
            }}
          />
          {/* Torso */}
          <ellipse
            cx="100"
            cy="58"
            rx="28"
            ry="21"
            className={zoneClass('torso')}
            onClick={() => {
              setCat('body');
              onSelectPart('torso');
            }}
          />
          {/* Chest */}
          <ellipse
            cx="132"
            cy="58"
            rx="20"
            ry="20"
            className={zoneClass('chest')}
            onClick={() => {
              setCat('body');
              onSelectPart('chest');
            }}
          />
          {/* Neck */}
          <path
            d="M 142 52 Q 156 38 164 32"
            fill="none"
            stroke={activePart === 'neck' ? '#FBBF24' : '#34D399'}
            strokeWidth="16"
            strokeLinecap="round"
            className="cursor-pointer"
            onClick={() => {
              setCat('body');
              onSelectPart('neck');
            }}
          />
          {/* Horns */}
          <path
            d="M 164 20 L 156 5 M 174 20 L 182 5"
            stroke={activePart === 'horns' ? '#FBBF24' : '#FDE68A'}
            strokeWidth="4.5"
            strokeLinecap="round"
            className="cursor-pointer"
            onClick={() => {
              setCat('face');
              onSelectPart('horns');
            }}
          />
          {/* Head */}
          <circle
            cx="172"
            cy="32"
            r="16"
            className={zoneClass('head')}
            onClick={() => {
              setCat('face');
              onSelectPart('head');
            }}
          />
          {/* Snout / Muzzle */}
          <ellipse
            cx="192"
            cy="36"
            rx="11"
            ry="8"
            className={zoneClass('muzzle')}
            onClick={() => {
              setCat('face');
              onSelectPart('muzzle');
            }}
          />
          {/* Eye */}
          <circle
            cx="176"
            cy="28"
            r="4"
            fill={activePart === 'eyes' ? '#FBBF24' : '#FFFFFF'}
            className="cursor-pointer"
            onClick={() => {
              setCat('face');
              onSelectPart('eyes');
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
          const isSel = activePart === p.key;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onSelectPart(p.key)}
              className={`px-2.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border-2 transition ${
                isSel
                  ? 'bg-emerald-400 text-slate-950 border-white shadow-md'
                  : 'bg-white/8 text-slate-100 border-[#365B43]/70 hover:bg-white/15'
              }`}
            >
              <span className="text-sm">{p.emoji}</span>
              <span className="truncate">{p.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
