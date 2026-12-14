import React, { useEffect, useState } from 'react';
import type { CharacterBodyPartKey } from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_YELLOW,
} from '../DrawnWorldIcons';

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
  parts: Array<{ key: CharacterBodyPartKey; label: string }>;
}> = [
  {
    id: 'head',
    label: 'Head',
    parts: [
      { key: 'head', label: 'Head' },
      { key: 'headCrown', label: 'Crown' },
      { key: 'headJaw', label: 'Jaw / Chin' },
      { key: 'muzzle', label: 'Snout' },
      { key: 'neck', label: 'Neck' },
    ],
  },
  {
    id: 'torso',
    label: 'Torso',
    parts: [
      { key: 'torso', label: 'Chest' },
      { key: 'belly', label: 'Belly' },
      { key: 'hips', label: 'Hips' },
      { key: 'tail', label: 'Tail' },
    ],
  },
  {
    id: 'arms',
    label: 'Arms',
    parts: [
      { key: 'upperArm', label: 'Upper Arm' },
      { key: 'lowerArm', label: 'Forearm' },
      { key: 'extraArm', label: 'Extra Arms' },
    ],
  },
  {
    id: 'legs',
    label: 'Legs',
    parts: [
      { key: 'upperLeg', label: 'Thigh' },
      { key: 'lowerLeg', label: 'Shin' },
      { key: 'extraLeg', label: 'Extra Legs' },
    ],
  },
];

function categoryForPart(
  part: CharacterBodyPartKey,
  extremity: 'hands' | 'feet' | null
): HumanoidCategory {
  if (extremity === 'hands') return 'arms';
  if (extremity === 'feet') return 'legs';
  for (const tab of CATEGORY_TABS) {
    if (tab.parts.some((p) => p.key === part)) return tab.id;
  }
  return 'head';
}

/**
 * Tactile Forest-and-Gold Clickable Humanoid Silhouette Picker
 * unified with Motion Maker's MotionBoneSilhouettePicker design language.
 */
export const HumanoidSilhouettePicker: React.FC<HumanoidSilhouettePickerProps> = ({
  activePart,
  activeExtremity = null,
  onSelectPart,
  onSelectExtremity,
}) => {
  const [cat, setCat] = useState<HumanoidCategory>(() =>
    categoryForPart(activePart, activeExtremity)
  );

  useEffect(() => {
    setCat(categoryForPart(activePart, activeExtremity));
  }, [activePart, activeExtremity]);

  const activeTab = CATEGORY_TABS.find((t) => t.id === cat) ?? CATEGORY_TABS[0];

  const zoneClass = (part: CharacterBodyPartKey) =>
    !activeExtremity && activePart === part
      ? 'fill-[#F3C454] stroke-white stroke-[2.6] cursor-pointer transition-all drop-shadow-[0_0_6px_rgba(243,196,84,0.65)]'
      : 'fill-[#214531] hover:fill-[#2E6346] stroke-[#74A887] stroke-[1.5] cursor-pointer transition-all';

  const extZoneClass = (ext: 'hands' | 'feet') =>
    activeExtremity === ext
      ? 'fill-[#F3C454] stroke-white stroke-[2.6] cursor-pointer transition-all drop-shadow-[0_0_6px_rgba(243,196,84,0.65)]'
      : 'fill-[#1C543A] hover:fill-[#2BB673] stroke-[#6EE7B7]/80 stroke-[1.5] cursor-pointer transition-all';

  return (
    <div className="space-y-2.5">
      {/* Interactive Clickable Humanoid Silhouette */}
      <div className="rounded-xl bg-[#0F1E16] border-2 border-[#365B43] px-2 py-2.5 shadow-inner">
        <div className="text-[10px] font-black uppercase tracking-wider text-[#9CB8A5] mb-1 text-center">
          Click a Part to Sculpt
        </div>
        <svg viewBox="0 0 160 172" className="w-full h-48 select-none">
          {/* Tail */}
          <path
            d="M 96 86 Q 124 88 130 70"
            fill="none"
            stroke={!activeExtremity && activePart === 'tail' ? '#F3C454' : '#4C8B67'}
            strokeWidth={!activeExtremity && activePart === 'tail' ? 8 : 6}
            strokeLinecap="round"
            className="cursor-pointer transition-all"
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
            stroke={!activeExtremity && activePart === 'headCrown' ? '#F3C454' : '#74A887'}
            strokeWidth="4"
            strokeLinecap="round"
            className="cursor-pointer transition-all"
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
          const isSel = !activeExtremity && activePart === p.key;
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
        {cat === 'arms' && onSelectExtremity && (
          <button
            type="button"
            onClick={() => onSelectExtremity('hands')}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold text-left border-2 transition-colors truncate ${
              activeExtremity === 'hands'
                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-sm'
                : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#2BB673]/70 text-[#166E43] dark:text-[#6EE7B7] hover:border-[#F3C454]'
            }`}
          >
            Hands &amp; Grip
          </button>
        )}
        {cat === 'legs' && onSelectExtremity && (
          <button
            type="button"
            onClick={() => onSelectExtremity('feet')}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold text-left border-2 transition-colors truncate ${
              activeExtremity === 'feet'
                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18] shadow-sm'
                : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#2BB673]/70 text-[#166E43] dark:text-[#6EE7B7] hover:border-[#F3C454]'
            }`}
          >
            Feet &amp; Paws
          </button>
        )}
      </div>
    </div>
  );
};
