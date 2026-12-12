import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Crown,
  Heart,
  Shield,
  Sparkles,
  Swords,
  Wind,
} from 'lucide-react';
import {
  CAST_PLAYSTYLE_PRESETS,
  applyPlaystylePresetToProfile,
} from '../../../data/castHelpers';
import { resolveHeroProfile } from '../../../data/heroTraits';
import { EntityKindMeta, PresetLibrary } from '../../../data/registries';
import {
  resolveEffectiveAutoHeadFocus,
  resolveEffectiveStrollSkill,
} from '../../../data/storybookAnimalSkills';
import { PlatformMotion } from '../../../utils/terrain';
import type { MakerStore } from '../../../store/useMakerStore';
import type {
  HeroProfileConfig,
  HeroStatsConfig,
  LevelEntity,
  PlatformMotionType,
  PlatformPreset,
} from '../../../types/maker';

export interface CastStatsPanelProps {
  store: MakerStore;
  focusedTarget: 'hero' | 'entity';
  selectedEntity: LevelEntity | null;
  onTriggerFx: (fxName: string) => void;
}

export const CastStatsPanel: React.FC<CastStatsPanelProps> = ({
  store,
  focusedTarget,
  selectedEntity,
  onTriggerFx,
}) => {
  const { currentProject, customAssets } = store;
  const [showAdvanced, setShowAdvanced] = useState(false);

  const profile = useMemo(
    () => resolveHeroProfile(currentProject, customAssets),
    [currentProject, customAssets]
  );

  if (!currentProject) return null;
  const isHero = focusedTarget === 'hero' || !selectedEntity;

  const updateProfile = (
    label: string,
    updater: (prev: HeroProfileConfig) => HeroProfileConfig,
    recordHistory = true
  ) => {
    store.updateProject(
      label,
      (proj) => ({
        ...proj,
        heroProfile: updater(resolveHeroProfile(proj, customAssets)),
      }),
      recordHistory
    );
  };

  const updateStat = <K extends keyof HeroStatsConfig>(
    key: K,
    val: HeroStatsConfig[K],
    recordHistory = false
  ) => {
    updateProfile(
      `hero ${key}`,
      (prev) => ({
        ...prev,
        archetype: 'Custom',
        stats: { ...prev.stats, [key]: val },
      }),
      recordHistory
    );
  };

  if (isHero) {
    return (
      <div className="space-y-6">
        {/* 1. One-Tap Kid-Friendly Playstyle Presets */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Quick Style Preset
          </div>
          <div className="grid grid-cols-2 gap-2">
            {CAST_PLAYSTYLE_PRESETS.map((preset) => {
              const nextProfile = applyPlaystylePresetToProfile(preset.id);
              const isSelected =
                nextProfile &&
                profile.archetype === nextProfile.archetype;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    if (!nextProfile) return;
                    updateProfile(`apply ${preset.title} preset`, () => nextProfile);
                    onTriggerFx(preset.id === 'arcaneCaster' ? 'Magic Sparkles' : 'Heal Spell');
                  }}
                  className={`p-2.5 rounded-xl text-left transition-colors ${
                    isSelected
                      ? 'bg-white/15 ring-1 ring-[#F3C454]'
                      : 'bg-white/6 hover:bg-white/12'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: preset.accent }}
                    />
                    <span className="text-xs font-black text-white truncate">
                      {preset.title}
                    </span>
                  </div>
                  <div className="text-[10px] text-emerald-100/70 mt-0.5 leading-snug">
                    {preset.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Four Core Kid-Friendly Stat Sliders */}
        <div className="space-y-4 pt-3 border-t border-white/10">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-white">
                <Heart size={13} className="text-rose-400" />
                <span>Health Hearts</span>
              </span>
              <span className="tabular-nums text-rose-300 font-black">
                {profile.stats.maxHealth} HP
              </span>
            </div>
            <input
              type="range"
              min={3}
              max={20}
              step={1}
              value={profile.stats.maxHealth}
              onChange={(e) => updateStat('maxHealth', Number(e.target.value), false)}
              className="w-full accent-rose-400"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-white">
                <Wind size={13} className="text-sky-300" />
                <span>Run Speed</span>
              </span>
              <span className="tabular-nums text-sky-300 font-black">
                {profile.stats.moveSpeedMult.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0.65}
              max={1.5}
              step={0.05}
              value={profile.stats.moveSpeedMult}
              onChange={(e) => updateStat('moveSpeedMult', Number(e.target.value), false)}
              className="w-full accent-sky-400"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-white">
                <Sparkles size={13} className="text-emerald-300" />
                <span>Jump Power</span>
              </span>
              <span className="tabular-nums text-emerald-300 font-black">
                {profile.stats.jumpPowerMult.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.45}
              step={0.05}
              value={profile.stats.jumpPowerMult}
              onChange={(e) => updateStat('jumpPowerMult', Number(e.target.value), false)}
              className="w-full accent-emerald-400"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-white">
                <Swords size={13} className="text-[#F3C454]" />
                <span>Sword Strength</span>
              </span>
              <span className="tabular-nums text-[#F3C454] font-black">
                +{profile.stats.baseAttack} DMG
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              step={1}
              value={profile.stats.baseAttack}
              onChange={(e) => updateStat('baseAttack', Number(e.target.value), false)}
              className="w-full accent-[#F3C454]"
            />
          </div>
        </div>

        {/* 3. Discreet Expandable Combat & Stamina Tuning */}
        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full py-1.5 flex items-center justify-between text-xs font-bold text-emerald-200/80 hover:text-white transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <Shield size={12} />
              <span>More Combat &amp; Stamina Tuning</span>
            </span>
            {showAdvanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          {showAdvanced && (
            <div className="mt-3 space-y-3 pl-1">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span className="text-emerald-100/80">Guard / Armor</span>
                  <span className="tabular-nums text-sky-300">{profile.stats.baseDefense} DEF</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={profile.stats.baseDefense}
                  onChange={(e) => updateStat('baseDefense', Number(e.target.value), false)}
                  className="w-full accent-sky-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span className="text-emerald-100/80">Magic Bolt Power</span>
                  <span className="tabular-nums text-purple-300">{profile.stats.magicPower} PWR</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={8}
                  step={1}
                  value={profile.stats.magicPower}
                  onChange={(e) => updateStat('magicPower', Number(e.target.value), false)}
                  className="w-full accent-purple-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span className="text-emerald-100/80">Stamina Pool</span>
                  <span className="tabular-nums text-emerald-300">{profile.stats.staminaMax}</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={160}
                  step={10}
                  value={profile.stats.staminaMax}
                  onChange={(e) => updateStat('staminaMax', Number(e.target.value), false)}
                  className="w-full accent-emerald-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span className="text-emerald-100/80">Stamina Recovery</span>
                  <span className="tabular-nums text-emerald-300">
                    {profile.stats.staminaRegenMult.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  value={profile.stats.staminaRegenMult}
                  onChange={(e) => updateStat('staminaRegenMult', Number(e.target.value), false)}
                  className="w-full accent-emerald-400"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold">
                  <span className="text-emerald-100/80">Dodge Window</span>
                  <span className="tabular-nums text-[#F3C454]">
                    {profile.stats.dodgeInvulnMult.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={1.5}
                  step={0.05}
                  value={profile.stats.dodgeInvulnMult}
                  onChange={(e) => updateStat('dodgeInvulnMult', Number(e.target.value), false)}
                  className="w-full accent-[#F3C454]"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ENTITY OR OBJECT STATS & PROPERTIES
  const meta = EntityKindMeta[selectedEntity.kind];

  return (
    <div className="space-y-5">
      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
        {meta.usesStats ? 'Health, Speed & Instincts' : 'Object Properties'}
      </div>

      {meta.usesStats && (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-white">
                <Heart size={13} className="text-rose-400" />
                <span>Health</span>
              </span>
              <span className="tabular-nums text-rose-300 font-black">{selectedEntity.health} HP</span>
            </div>
            <input
              type="range"
              min={1}
              max={15}
              value={selectedEntity.health}
              onChange={(e) =>
                store.updateEntity(selectedEntity.id, 'change health', (ent) => ({
                  ...ent,
                  health: Number(e.target.value),
                }))
              }
              className="w-full accent-rose-400"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-white">
                <Wind size={13} className="text-sky-300" />
                <span>Movement Speed</span>
              </span>
              <span className="tabular-nums text-sky-300 font-black">{selectedEntity.speed}</span>
            </div>
            <input
              type="range"
              min={1}
              max={8}
              value={selectedEntity.speed}
              onChange={(e) =>
                store.updateEntity(selectedEntity.id, 'change speed', (ent) => ({
                  ...ent,
                  speed: Number(e.target.value),
                }))
              }
              className="w-full accent-sky-400"
            />
          </div>

          {selectedEntity.kind === 'baddie' && (
            <>
              <label className="flex items-center justify-between py-2 px-3 rounded-xl bg-white/8 hover:bg-white/12 cursor-pointer text-xs font-bold text-white">
                <span className="inline-flex items-center gap-1.5">
                  <Crown size={13} className="text-[#F3C454]" />
                  <span>Make It a Boss</span>
                </span>
                <input
                  type="checkbox"
                  checked={selectedEntity.isBoss}
                  onChange={(e) =>
                    store.updateEntity(selectedEntity.id, 'toggle boss', (ent) => ({
                      ...ent,
                      isBoss: e.target.checked,
                    }))
                  }
                  className="accent-[#F3C454] w-4 h-4"
                />
              </label>

              <div className="space-y-1">
                <span className="text-[11px] font-bold text-emerald-100/80">Combat Instinct</span>
                <select
                  value={selectedEntity.brain}
                  onChange={(e) =>
                    store.updateEntity(selectedEntity.id, 'change brain', (ent) => ({
                      ...ent,
                      brain: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
                >
                  {PresetLibrary.brains.map((b) => (
                    <option key={b} value={b} className="bg-[#112419] text-white">
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      )}

      {selectedEntity.kind === 'npc' && (
        <div className="space-y-2 pt-2 border-t border-white/10">
          <label className="flex items-center justify-between py-2 px-3 rounded-xl bg-white/8 hover:bg-white/12 cursor-pointer text-xs font-bold text-white">
            <span>Stroll Roads, Sit &amp; Wave</span>
            <input
              type="checkbox"
              checked={resolveEffectiveStrollSkill(
                selectedEntity,
                selectedEntity.customAssetId
                  ? customAssets.find((a) => a.id === selectedEntity.customAssetId)
                  : undefined
              )}
              onChange={(e) =>
                store.updateEntity(selectedEntity.id, 'toggle stroll skill', (ent) => ({
                  ...ent,
                  strollSkillEnabled: e.target.checked,
                }))
              }
              className="accent-emerald-400 w-4 h-4"
            />
          </label>

          <label className="flex items-center justify-between py-2 px-3 rounded-xl bg-white/8 hover:bg-white/12 cursor-pointer text-xs font-bold text-white">
            <span>Look at Nearby Characters</span>
            <input
              type="checkbox"
              checked={resolveEffectiveAutoHeadFocus(
                selectedEntity,
                selectedEntity.customAssetId
                  ? customAssets.find((a) => a.id === selectedEntity.customAssetId)
                  : undefined
              )}
              onChange={(e) =>
                store.updateEntity(selectedEntity.id, 'toggle auto head focus', (ent) => ({
                  ...ent,
                  autoHeadFocus: e.target.checked,
                }))
              }
              className="accent-emerald-400 w-4 h-4"
            />
          </label>
        </div>
      )}

      {selectedEntity.kind === 'platform' && (
        <div className="space-y-3">
          <select
            value={selectedEntity.platformPreset}
            onChange={(e) =>
              store.updateEntity(selectedEntity.id, 'change platform', (ent) => ({
                ...ent,
                platformPreset: e.target.value as PlatformPreset,
              }))
            }
            className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white"
          >
            {PlatformMotion.presets.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#112419] text-white">
                {p.title}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-1.5">
            {(['slide', 'vertical', 'spin', 'pendulum'] as PlatformMotionType[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() =>
                  store.updateEntity(selectedEntity.id, 'platform motion', (ent) => ({
                    ...ent,
                    platformMotion: m,
                  }))
                }
                className={`py-2 rounded-xl text-xs font-bold capitalize transition-colors ${
                  selectedEntity.platformMotion === m
                    ? 'bg-[#F3C454] text-[#171C18]'
                    : 'bg-white/8 text-white hover:bg-white/14'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-bold">
              <span>Speed</span>
              <span className="tabular-nums text-[#F3C454]">
                {selectedEntity.platformSpeed.toFixed(1)}×
              </span>
            </div>
            <input
              type="range"
              min={0.3}
              max={3.5}
              step={0.1}
              value={selectedEntity.platformSpeed}
              onChange={(e) =>
                store.updateEntity(selectedEntity.id, 'platform speed', (ent) => ({
                  ...ent,
                  platformSpeed: Number(e.target.value),
                }))
              }
              className="w-full accent-[#F3C454]"
            />
          </div>
        </div>
      )}

      {selectedEntity.kind === 'treasure' && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold text-emerald-100/80">Inside This Chest</span>
          <select
            value={selectedEntity.loot}
            onChange={(e) =>
              store.updateEntity(selectedEntity.id, 'change loot', (ent) => ({
                ...ent,
                loot: e.target.value,
              }))
            }
            className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white"
          >
            {PresetLibrary.loot.map((l) => (
              <option key={l} value={l} className="bg-[#112419] text-white">
                {l}
              </option>
            ))}
          </select>
        </div>
      )}

      {!meta.usesStats &&
        selectedEntity.kind !== 'platform' &&
        selectedEntity.kind !== 'treasure' &&
        selectedEntity.kind !== 'npc' && (
          <p className="text-xs text-emerald-100/75 leading-relaxed">
            Use the <strong className="text-white">Behavior</strong> tab to snap triggers and actions onto{' '}
            {selectedEntity.name}, or <strong className="text-white">Drops &amp; Gifts</strong> to attach rewards.
          </p>
        )}
    </div>
  );
};
