import React from 'react';
import { BADDIE_ACTION_LIBRARY, FLIGHT_PATTERN_OPTIONS } from '../../data/baddieActionLibrary';
import { DUAL_INTERACTIONS } from '../../data/dualInteractions';
import { MisfitAbilityCatalog } from '../../data/registries';
import type { CustomMotionPreset } from '../../types/motion';

export interface DetailOption {
  value: string;
  label: string;
}

export interface ClauseDetailOptionConfig {
  emptyLabel: string;
  options: DetailOption[];
}

export function getClauseDetailOptionConfig(
  clauseKey: string,
  motionPresets: CustomMotionPreset[] = []
): ClauseDetailOptionConfig | null {
  switch (clauseKey) {
    case 'doSeasonalActivity':
      return {
        emptyLabel: '(Auto by season)',
        options: [
          { value: 'chopWood', label: 'Chop Wood' },
          { value: 'gatherWood', label: 'Gather Wood' },
          { value: 'iceSkate', label: 'Ice Skate' },
          { value: 'throwSnowball', label: 'Throw Snowball' },
          { value: 'pickFruit', label: 'Pick Fruit' },
          { value: 'swim', label: 'Swim' },
          { value: 'warmUp', label: 'Warm Up' },
        ],
      };

    case 'doYardChore':
      return {
        emptyLabel: '(Random chore)',
        options: [
          { value: 'sweep', label: 'Sweep' },
          { value: 'rake', label: 'Rake' },
          { value: 'hoe', label: 'Hoe' },
          { value: 'waterGarden', label: 'Water Garden' },
          { value: 'forage', label: 'Forage' },
          { value: 'tinker', label: 'Tinker' },
        ],
      };

    case 'eatOrDrink':
      return {
        emptyLabel: '(Random snack or drink)',
        options: [
          { value: 'eat', label: 'Eat a Snack' },
          { value: 'drink', label: 'Have a Warm Drink' },
        ],
      };

    case 'restAtHome':
      return {
        emptyLabel: '(Auto by time & season)',
        options: [
          { value: 'sitObserve', label: 'Sit & Observe' },
          { value: 'bask', label: 'Bask' },
          { value: 'sleep', label: 'Sleep' },
          { value: 'stretchYawn', label: 'Stretch & Yawn' },
        ],
      };

    case 'chatWithNeighbor':
      return {
        emptyLabel: '(Random greeting)',
        options: [
          { value: 'wave', label: 'Wave' },
          { value: 'greetBow', label: 'Greet Bow' },
          { value: 'talk', label: 'Talk' },
          { value: 'listenNod', label: 'Listen & Nod' },
          { value: 'laugh', label: 'Laugh' },
        ],
      };

    case 'dualInteract':
      return {
        emptyLabel: '(Default: Hug — Outstretched Arms)',
        options: DUAL_INTERACTIONS.map((d) => ({ value: d.id, label: d.label })),
      };

    case 'liveVillageRoutine':
      return {
        emptyLabel: '(Auto by character)',
        options: [
          { value: 'auto', label: 'Auto Home' },
          { value: 'cave', label: 'Bear Cave' },
          { value: 'hollow', label: 'Owl Hollow' },
          { value: 'nest', label: 'Bird Nest' },
          { value: 'cabin', label: 'Horse Cabin' },
          { value: 'rock', label: 'Lizard Rock' },
        ],
      };

    case 'flyPattern':
      return {
        emptyLabel: '(Default sky pattern)',
        options: FLIGHT_PATTERN_OPTIONS.map((f) => ({ value: f.id, label: f.label })),
      };

    case 'attack':
    case 'landAndAttack':
      return {
        emptyLabel: '(Default attack)',
        options: BADDIE_ACTION_LIBRARY.map((a) => ({ value: a.id, label: a.label })),
      };

    case 'misfitPowerUsed':
      return {
        emptyLabel: '(Any misfit power)',
        options: MisfitAbilityCatalog.map((m) => ({ value: m.id, label: m.title })),
      };

    case 'unlockMisfitPower':
      return {
        emptyLabel: '(Choose misfit power…)',
        options: MisfitAbilityCatalog.map((m) => ({ value: m.id, label: m.title })),
      };

    case 'fishingPhase':
      return {
        emptyLabel: '(Choose fishing phase…)',
        options: [
          { value: 'waiting', label: 'Waiting for Bite' },
          { value: 'bite', label: 'Fish Bite' },
          { value: 'reeling', label: 'Reeling In' },
        ],
      };

    case 'nearPropKind':
      return {
        emptyLabel: '(Choose nearby prop…)',
        options: [
          { value: 'choppingLog', label: 'Chopping Log' },
          { value: 'tree', label: 'Tree' },
          { value: 'stump', label: 'Chopping Stump' },
          { value: 'water', label: 'Water' },
        ],
      };

    case 'playAnimation': {
      const base: DetailOption[] = [
        { value: 'wave', label: 'Wave' },
        { value: 'talk', label: 'Talk' },
        { value: 'laugh', label: 'Laugh' },
        { value: 'cheer', label: 'Cheer' },
        { value: 'dance', label: 'Dance' },
        { value: 'celebrate', label: 'Celebrate' },
        { value: 'hug', label: 'Hug' },
        { value: 'sweep', label: 'Sweep' },
        { value: 'chopWood', label: 'Chop Wood' },
        { value: 'iceSkate', label: 'Ice Skate' },
        { value: 'throwSnowball', label: 'Throw Snowball' },
        { value: 'pickFruit', label: 'Pick Fruit' },
        { value: 'eat', label: 'Eat' },
        { value: 'drink', label: 'Drink' },
        { value: 'sit', label: 'Sit' },
        { value: 'sleep', label: 'Sleep' },
        { value: 'swim', label: 'Swim' },
        { value: 'jump', label: 'Jump' },
        { value: 'walk', label: 'Walk' },
        { value: 'run', label: 'Run' },
        { value: 'attack', label: 'Attack' },
        { value: 'hurt', label: 'Hurt' },
        { value: 'knockdown', label: 'Knockdown' },
        { value: 'die', label: 'Fall Down Dead (Die)' },
      ];
      const existing = new Set(base.map((o) => o.value));
      for (const preset of motionPresets) {
        if (preset.name && !existing.has(preset.name)) {
          existing.add(preset.name);
          base.push({ value: preset.name, label: `${preset.name} (Preset)` });
        }
      }
      return { emptyLabel: '(Choose an action…)', options: base };
    }

    case 'playHeroMotion': {
      const base: DetailOption[] = [
        { value: 'fishingCast', label: 'Fishing Cast' },
        { value: 'chopWood', label: 'Chop Wood' },
        { value: 'swing', label: 'Swing' },
        { value: 'wave', label: 'Wave' },
        { value: 'dance', label: 'Dance' },
        { value: 'celebrate', label: 'Celebrate' },
        { value: 'hug', label: 'Hug' },
        { value: 'jump', label: 'Jump' },
        { value: 'swim', label: 'Swim' },
        { value: 'iceSkate', label: 'Ice Skate' },
        { value: 'throwSnowball', label: 'Throw Snowball' },
        { value: 'sit', label: 'Sit' },
        { value: 'sleep', label: 'Sleep' },
      ];
      const existing = new Set(base.map((o) => o.value));
      for (const preset of motionPresets) {
        if (preset.name && !existing.has(preset.name)) {
          existing.add(preset.name);
          base.push({ value: preset.name, label: `${preset.name} (Preset)` });
        }
      }
      return { emptyLabel: '(Choose hero motion…)', options: base };
    }

    default:
      return null;
  }
}

export const ClauseDetailControl: React.FC<{
  clauseKey: string;
  value: string;
  placeholder?: string;
  motionPresets?: CustomMotionPreset[];
  onChange: (nextDetail: string, isDiscreteChoice: boolean) => void;
  selectClassName?: string;
  inputClassName?: string;
}> = ({
  clauseKey,
  value,
  placeholder,
  motionPresets = [],
  onChange,
  selectClassName = 'w-full px-2 py-1 rounded-lg bg-white dark:bg-[#15251B] border border-[#365B43] text-[11px] font-semibold focus:outline-none',
  inputClassName = 'w-full px-2 py-1 rounded-lg bg-white dark:bg-[#15251B] border border-[#365B43] text-[11px]',
}) => {
  const config = getClauseDetailOptionConfig(clauseKey, motionPresets);

  if (config) {
    const trimmed = value ?? '';
    const hasCustomValue =
      trimmed !== '' && !config.options.some((opt) => opt.value === trimmed);

    return (
      <select
        value={trimmed}
        onChange={(e) => onChange(e.target.value, true)}
        className={selectClassName}
      >
        <option value="">{config.emptyLabel}</option>
        {config.options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        {hasCustomValue && <option value={trimmed}>{trimmed}</option>}
      </select>
    );
  }

  return (
    <input
      type="text"
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value, false)}
      className={inputClassName}
    />
  );
};
