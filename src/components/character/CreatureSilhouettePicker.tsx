import React, { useEffect, useState } from 'react';
import type { MonsterPartKey } from '../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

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
  parts: Array<{ key: MonsterPartKey; label: string }>;
}> = [
  {
    id: 'face',
    label: 'Face',
    parts: [
      { key: 'head', label: 'Head' },
      { key: 'muzzle', label: 'Snout' },
      { key: 'eyes', label: 'Eyes' },
      { key: 'ears', label: 'Ears' },
      { key: 'mouth', label: 'Mouth' },
      { key: 'nose', label: 'Nose' },
      { key: 'horns', label: 'Horns' },
    ],
  },
  {
    id: 'body',
    label: 'Body',
    parts: [
      { key: 'neck', label: 'Neck' },
      { key: 'chest', label: 'Chest' },
      { key: 'torso', label: 'Torso' },
      { key: 'belly', label: 'Belly' },
      { key: 'hips', label: 'Hips' },
    ],
  },
  {
    id: 'limbs',
    label: 'Limbs',
    parts: [
      { key: 'frontLegs', label: 'Front Legs' },
      { key: 'rearLegs', label: 'Rear Legs' },
      { key: 'midLegs', label: 'Mid Legs' },
      { key: 'tail', label: 'Tail' },
      { key: 'wings', label: 'Wings' },
    ],
  },
  {
    id: 'flair',
    label: 'Flair',
    parts: [
      { key: 'spikes', label: 'Spikes' },
      { key: 'browRidge', label: 'Brows' },
      { key: 'teeth', label: 'Teeth' },
      { key: 'beak', label: 'Beak' },
    ],
  },
];

function categoryForCreaturePart(part: MonsterPartKey): SilhouetteCategory | null {
  for (const tab of CATEGORY_TABS) {
    if (tab.parts.some((p) => p.key === part)) return tab.id;
  }
  return null;
}

/**
 * Tactile Forest-and-Gold Clickable Creature Silhouette Picker
 * unified with Motion Maker's MotionBoneSilhouettePicker design language.
 */
export const CreatureSilhouettePicker: React.FC<CreatureSilhouettePickerProps> = ({
  activePart,
  onSelectPart,
}) => {
  const [cat, setCat] = useState<SilhouetteCategory>(
    () => categoryForCreaturePart(activePart) ?? 'face'
  );

  useEffect(() => {
    const matched = categoryForCreaturePart(activePart);
    if (matched) setCat(matched);
  }, [activePart]);

  const activeTab = CATEGORY_TABS.find((t) => t.id === cat) ?? CATEGORY_TABS[0];

  const zoneClass = (part: MonsterPartKey) =>
    activePart === part
      ? 'fill-[#F3C454] stroke-white stroke-[2.6] cursor-pointer transition-all drop-shadow-[0_0_6px_rgba(243,196,84,0.65)]'
      : 'fill-[#214531] hover:fill-[#2E6346] stroke-[#74A887] stroke-[1.5] cursor-pointer transition-all';

  const pawZoneClass = (part: MonsterPartKey) =>
    activePart === part
      ? 'fill-[#F3C454] stroke-white stroke-[2.6] cursor-pointer transition-all drop-shadow-[0_0_6px_rgba(243,196,84,0.65)]'
      : 'fill-[#1C543A] hover:fill-[#2BB673] stroke-[#6EE7B7]/80 stroke-[1.5] cursor-pointer transition-all';

  return (
    <div className="space-y-2.5">
      {/* Interactive Clickable Mini-Creature Map */}
      <div className="relative rounded-xl bg-[#0F1E16] border-2 border-[#365B43] px-2 py-2.5 shadow-inner">
        <div className="text-[10px] font-black uppercase tracking-wider text-[#9CB8A5] mb-1 text-center">
          Click a Part to Sculpt
        </div>
        <svg viewBox="0 0 220 132" className="w-full h-40 select-none">
          {/* Tail */}
          <path
            d="M 46 58 Q 20 46 18 28"
            fill="none"
            stroke={activePart === 'tail' ? '#F3C454' : '#4C8B67'}
            strokeWidth={activePart === 'tail' ? 9 : 7}
            strokeLinecap="round"
            className="cursor-pointer transition-all"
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
            className={pawZoneClass('rearLegs')}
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
            className={pawZoneClass('frontLegs')}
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
            stroke={activePart === 'neck' ? '#F3C454' : '#4C8B67'}
            strokeWidth="16"
            strokeLinecap="round"
            className="cursor-pointer transition-all"
            onClick={() => {
              setCat('body');
              onSelectPart('neck');
            }}
          />
          {/* Horns */}
          <path
            d="M 164 20 L 156 5 M 174 20 L 182 5"
            stroke={activePart === 'horns' ? '#F3C454' : '#9CB8A5'}
            strokeWidth="4.5"
            strokeLinecap="round"
            className="cursor-pointer transition-all"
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
            fill={activePart === 'eyes' ? '#F3C454' : '#EFE9DB'}
            className="cursor-pointer transition-all"
            onClick={() => {
              setCat('face');
              onSelectPart('eyes');
            }}
          />
        </svg>
      </div>

      {/* 4 Tactile Embossed Category Tabs (Exact Motion Maker Style) */}
      <div className="grid grid-cols-4 gap-1">
        {CATEGORY_TABS.map((tab) => {
          const isSel = tab.id === cat;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCat(tab.id)}
              className={`${EMBOSSED_TAB_BASE} px-1.5 py-1.5 text-[10.5px] font-black uppercase tracking-wide whitespace-nowrap ${
                isSel ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Sub-Part Buttons (Light + Dark Aware Forest/Gold Tiles) */}
      <div className="grid grid-cols-2 gap-1.5">
        {activeTab.parts.map((p) => {
          const isSel = activePart === p.key;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => onSelectPart(p.key)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold text-left border-2 transition-colors truncate ${
                isSel
                  ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-sm'
                  : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
