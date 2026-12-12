import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Flame,
  Mountain,
  Sparkles,
  Swords,
  Thermometer,
  Zap,
} from 'lucide-react';
import {
  AFFINITY_LABELS,
  HERO_SKILL_CATALOG,
  resolveHeroProfile,
} from '../../../data/heroTraits';
import { MisfitAbilityCatalog } from '../../../data/registries';
import type { MakerStore } from '../../../store/useMakerStore';
import type {
  CustomClipSlot,
  HeroAffinityRating,
  HeroEnemyMatchups,
  HeroEnvironmentAffinities,
  HeroProfileConfig,
  HeroSkillId,
  HeroTerrainAffinities,
  LevelEntity,
  MisfitAbilityId,
  CritterAttitude,
  CritterWarmTrigger,
} from '../../../types/maker';

export interface CastSkillsPanelProps {
  store: MakerStore;
  focusedTarget: 'hero' | 'entity';
  selectedEntity: LevelEntity | null;
  onCelebrateSkill: (slot: CustomClipSlot, fxName: string) => void;
}

const AFFINITY_STEPS: HeroAffinityRating[] = [-2, -1, 0, 1, 2];

const TERRAIN_ROWS: { key: keyof HeroTerrainAffinities; label: string }[] = [
  { key: 'grassland', label: 'Grass & Trails' },
  { key: 'sandAndCoast', label: 'Sand & Coast' },
  { key: 'rockAndAlpine', label: 'Rock & Cliffs' },
  { key: 'mudAndSwamp', label: 'Mud & Swamp' },
  { key: 'snowAndIce', label: 'Snow & Ice' },
  { key: 'waterAndSwim', label: 'Water & Swim' },
];

const ENEMY_ROWS: { key: keyof HeroEnemyMatchups; label: string }[] = [
  { key: 'bosses', label: 'Bosses' },
  { key: 'flying', label: 'Flying & Winged' },
  { key: 'beasts', label: 'Beasts & Packs' },
  { key: 'elemental', label: 'Elemental & Magic' },
  { key: 'heavyBrutes', label: 'Heavy Brutes' },
];

const ENVIRONMENT_ROWS: { key: keyof HeroEnvironmentAffinities; label: string }[] = [
  { key: 'openWilds', label: 'Open Wilds' },
  { key: 'underground', label: 'Caves & Dungeons' },
  { key: 'stormAndRain', label: 'Storm & Rain' },
  { key: 'nightAndShadow', label: 'Night & Shadow' },
  { key: 'highAltitude', label: 'High Summits' },
];

const CleanAffinityRow: React.FC<{
  label: string;
  value: HeroAffinityRating;
  onChange: (val: HeroAffinityRating) => void;
}> = ({ label, value, onChange }) => {
  const meta = AFFINITY_LABELS[value];
  return (
    <div className="py-1.5 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="text-xs font-bold text-white truncate">{label}</div>
        <div className="text-[10px] font-bold" style={{ color: meta.color }}>
          {meta.label}
        </div>
      </div>
      <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-black/25 shrink-0">
        {AFFINITY_STEPS.map((step) => {
          const active = value === step;
          const stepMeta = AFFINITY_LABELS[step];
          return (
            <button
              key={step}
              type="button"
              onClick={() => onChange(step)}
              className={`px-2 py-1 rounded-md text-[10px] font-black tabular-nums transition-colors ${
                active ? 'text-white' : 'text-emerald-100/60 hover:text-white'
              }`}
              style={{
                backgroundColor: active ? stepMeta.color : 'transparent',
              }}
              title={stepMeta.label}
            >
              {stepMeta.short}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export const CastSkillsPanel: React.FC<CastSkillsPanelProps> = ({
  store,
  focusedTarget,
  selectedEntity,
  onCelebrateSkill,
}) => {
  const { currentProject, customAssets } = store;
  const [showAffinities, setShowAffinities] = useState(false);

  const profile = useMemo(
    () => resolveHeroProfile(currentProject, customAssets),
    [currentProject, customAssets]
  );

  if (!currentProject) return null;
  const isHero = focusedTarget === 'hero' || !selectedEntity;

  const updateProfile = (
    label: string,
    updater: (prev: HeroProfileConfig) => HeroProfileConfig
  ) => {
    store.updateProject(label, (proj) => ({
      ...proj,
      heroProfile: updater(resolveHeroProfile(proj, customAssets)),
    }));
  };

  const toggleSkill = (skillId: HeroSkillId, kind: 'skill' | 'flaw') => {
    const activating = !profile.skills.includes(skillId);
    updateProfile('toggle hero skill', (prev) => {
      const exists = prev.skills.includes(skillId);
      const nextSkills = exists
        ? prev.skills.filter((s) => s !== skillId)
        : [...prev.skills, skillId];
      const prevDisabled = prev.disabledDefaultSkills ?? [];
      const nextDisabled = exists
        ? prevDisabled.includes(skillId)
          ? prevDisabled
          : [...prevDisabled, skillId]
        : prevDisabled.filter((s) => s !== skillId);
      return {
        ...prev,
        archetype: 'Custom',
        skills: nextSkills,
        disabledDefaultSkills: nextDisabled,
      };
    });
    if (activating) {
      onCelebrateSkill(
        kind === 'skill' ? 'celebrate' : 'hurt',
        kind === 'skill' ? 'Magic Sparkles' : 'Smoke Cloud'
      );
    }
  };

  if (isHero) {
    const strengths = HERO_SKILL_CATALOG.filter((s) => s.kind === 'skill');
    const quirks = HERO_SKILL_CATALOG.filter((s) => s.kind === 'flaw');

    return (
      <div className="space-y-6">
        {/* Strengths */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <Zap size={12} />
              <span>Hero Strengths</span>
            </span>
          </div>

          <div className="space-y-1.5">
            {strengths.map((skill) => {
              const active = profile.skills.includes(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => toggleSkill(skill.id, 'skill')}
                  className={`w-full p-2.5 rounded-xl text-left transition-colors ${
                    active
                      ? 'bg-emerald-500/22 ring-1 ring-emerald-400/70'
                      : 'bg-white/6 hover:bg-white/11'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">{skill.title}</span>
                    <span
                      className={`text-[10px] font-black ${
                        active ? 'text-emerald-300' : 'text-emerald-100/50'
                      }`}
                    >
                      {active ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-emerald-300/90 mt-0.5">
                    {skill.effectSummary}
                  </div>
                  <div className="text-[10px] text-emerald-100/70 mt-0.5 leading-snug">
                    {skill.detail}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Quirks & Weaknesses */}
        <div className="space-y-2.5 pt-3 border-t border-white/10">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Flame size={12} />
              <span>Quirks &amp; Weaknesses</span>
            </span>
          </div>

          <div className="space-y-1.5">
            {quirks.map((flaw) => {
              const active = profile.skills.includes(flaw.id);
              return (
                <button
                  key={flaw.id}
                  type="button"
                  onClick={() => toggleSkill(flaw.id, 'flaw')}
                  className={`w-full p-2.5 rounded-xl text-left transition-colors ${
                    active
                      ? 'bg-amber-500/22 ring-1 ring-amber-400/70'
                      : 'bg-white/6 hover:bg-white/11'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">{flaw.title}</span>
                    <span
                      className={`text-[10px] font-black ${
                        active ? 'text-amber-300' : 'text-emerald-100/50'
                      }`}
                    >
                      {active ? 'ACTIVE' : 'OFF'}
                    </span>
                  </div>
                  <div className="text-[11px] font-bold text-amber-300/90 mt-0.5">
                    {flaw.effectSummary}
                  </div>
                  <div className="text-[10px] text-emerald-100/70 mt-0.5 leading-snug">
                    {flaw.detail}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Expandable Terrain, Climate & Enemy Matchups */}
        <div className="pt-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => setShowAffinities((v) => !v)}
            className="w-full py-1.5 flex items-center justify-between text-xs font-bold text-emerald-200/80 hover:text-white transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <Mountain size={12} />
              <span>Terrain, Weather &amp; Enemy Matchups</span>
            </span>
            {showAffinities ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>

          {showAffinities && (
            <div className="mt-3 space-y-4">
              {/* Preferred Climate */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-300">
                  <Thermometer size={12} />
                  <span>Climate Comfort</span>
                </div>
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-black/25">
                  {(['cold', 'temperate', 'warm'] as const).map((temp) => {
                    const active = profile.temperature.preferredTemp === temp;
                    return (
                      <button
                        key={temp}
                        type="button"
                        onClick={() =>
                          updateProfile('hero preferred climate', (prev) => ({
                            ...prev,
                            archetype: 'Custom',
                            temperature: { ...prev.temperature, preferredTemp: temp },
                          }))
                        }
                        className={`py-1.5 rounded-lg text-[11px] font-bold capitalize transition-colors ${
                          active
                            ? 'bg-[#F3C454] text-[#171C18]'
                            : 'text-emerald-100/70 hover:text-white'
                        }`}
                      >
                        {temp}
                      </button>
                    );
                  })}
                </div>
                <CleanAffinityRow
                  label="Cold Resistance"
                  value={profile.temperature.coldResistance}
                  onChange={(val) =>
                    updateProfile('hero cold resistance', (prev) => ({
                      ...prev,
                      archetype: 'Custom',
                      temperature: { ...prev.temperature, coldResistance: val },
                    }))
                  }
                />
                <CleanAffinityRow
                  label="Heat Resistance"
                  value={profile.temperature.heatResistance}
                  onChange={(val) =>
                    updateProfile('hero heat resistance', (prev) => ({
                      ...prev,
                      archetype: 'Custom',
                      temperature: { ...prev.temperature, heatResistance: val },
                    }))
                  }
                />
              </div>

              <div className="space-y-1 pt-2 border-t border-white/10">
                <div className="text-[11px] font-bold text-[#F3C454]">Terrain Matchups</div>
                {TERRAIN_ROWS.map((row) => (
                  <CleanAffinityRow
                    key={row.key}
                    label={row.label}
                    value={profile.terrain[row.key]}
                    onChange={(val) =>
                      updateProfile(`hero terrain ${row.key}`, (prev) => ({
                        ...prev,
                        archetype: 'Custom',
                        terrain: { ...prev.terrain, [row.key]: val },
                      }))
                    }
                  />
                ))}
              </div>

              <div className="space-y-1 pt-2 border-t border-white/10">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-300">
                  <Swords size={12} />
                  <span>Enemy &amp; Biome Matchups</span>
                </div>
                {ENEMY_ROWS.map((row) => (
                  <CleanAffinityRow
                    key={row.key}
                    label={row.label}
                    value={profile.enemies[row.key]}
                    onChange={(val) =>
                      updateProfile(`hero enemy ${row.key}`, (prev) => ({
                        ...prev,
                        archetype: 'Custom',
                        enemies: { ...prev.enemies, [row.key]: val },
                      }))
                    }
                  />
                ))}
                {ENVIRONMENT_ROWS.map((row) => (
                  <CleanAffinityRow
                    key={row.key}
                    label={row.label}
                    value={profile.environments[row.key]}
                    onChange={(val) =>
                      updateProfile(`hero environment ${row.key}`, (prev) => ({
                        ...prev,
                        archetype: 'Custom',
                        environments: { ...prev.environments, [row.key]: val },
                      }))
                    }
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ENTITY SKILLS / BUDDY POWERS / PUZZLE REQUIREMENTS
  if (selectedEntity.kind === 'npc') {
    return (
      <div className="space-y-5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
          Companion Power &amp; Personality
        </div>

        <label className="flex items-center justify-between py-2.5 px-3 rounded-xl bg-white/8 hover:bg-white/12 cursor-pointer text-xs font-bold text-white">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles size={13} className="text-emerald-300" />
            <span>Recruitable Buddy Companion</span>
          </span>
          <input
            type="checkbox"
            checked={Boolean(selectedEntity.isBuddy)}
            onChange={(e) => {
              store.updateEntity(selectedEntity.id, 'toggle recruitable buddy', (ent) => ({
                ...ent,
                isBuddy: e.target.checked,
              }));
              if (e.target.checked) onCelebrateSkill('celebrate', 'Magic Sparkles');
            }}
            className="accent-emerald-400 w-4 h-4"
          />
        </label>

        {selectedEntity.isBuddy ? (
          <div className="space-y-3">
            <input
              type="text"
              value={selectedEntity.buddyAreaLabel ?? ''}
              onChange={(e) =>
                store.updateEntity(
                  selectedEntity.id,
                  'edit buddy area label',
                  (ent) => ({ ...ent, buddyAreaLabel: e.target.value }),
                  false
                )
              }
              placeholder="Where to find them (e.g. Mountain Cave)"
              className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white placeholder:text-white/40"
            />
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-emerald-100/80">
                Special Power Granted on Join
              </span>
              <select
                value={selectedEntity.misfitAbility ?? ''}
                onChange={(e) => {
                  store.updateEntity(selectedEntity.id, 'set buddy misfit ability', (ent) => ({
                    ...ent,
                    misfitAbility: (e.target.value || undefined) as MisfitAbilityId | undefined,
                  }));
                  onCelebrateSkill('celebrate', 'Magic Sparkles');
                }}
                className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white"
              >
                <option value="" className="bg-[#112419] text-white">
                  Companion Only
                </option>
                {MisfitAbilityCatalog.map((ab) => (
                  <option key={ab.id} value={ab.id} className="bg-[#112419] text-white">
                    {ab.title} — {ab.strengthLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-emerald-100/80">
                First-Impression Attitude
              </span>
              <select
                value={selectedEntity.critterAttitude ?? 'none'}
                onChange={(e) => {
                  const nextAtt = e.target.value as CritterAttitude;
                  store.updateEntity(selectedEntity.id, 'set critter attitude', (ent) => ({
                    ...ent,
                    critterAttitude: nextAtt === 'none' ? undefined : nextAtt,
                    critterWarmOn:
                      nextAtt === 'none'
                        ? ent.critterWarmOn
                        : ent.critterWarmOn ?? 'nearbyPower',
                  }));
                }}
                className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white"
              >
                <option value="none" className="bg-[#112419] text-white">Friendly</option>
                <option value="teasing" className="bg-[#112419] text-white">Teasing initially</option>
                <option value="nervous" className="bg-[#112419] text-white">Shy initially</option>
                <option value="grumpy" className="bg-[#112419] text-white">Grumpy initially</option>
              </select>
            </div>

            {selectedEntity.critterAttitude && selectedEntity.critterAttitude !== 'none' && (
              <div className="space-y-2">
                <select
                  value={selectedEntity.critterWarmOn ?? 'nearbyPower'}
                  onChange={(e) =>
                    store.updateEntity(selectedEntity.id, 'set critter warm trigger', (ent) => ({
                      ...ent,
                      critterWarmOn: e.target.value as CritterWarmTrigger,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white"
                >
                  <option value="nearbyPower" className="bg-[#112419] text-white">
                    Warms up on nearby power / puzzle
                  </option>
                  <option value="allBuddies" className="bg-[#112419] text-white">
                    Warms up when all buddies join
                  </option>
                  <option value="flagSet" className="bg-[#112419] text-white">
                    Warms up when story flag is raised
                  </option>
                </select>
                <textarea
                  rows={2}
                  value={selectedEntity.critterWarmLines ?? ''}
                  onChange={(e) =>
                    store.updateEntity(
                      selectedEntity.id,
                      'edit critter warm lines',
                      (ent) => ({ ...ent, critterWarmLines: e.target.value }),
                      false
                    )
                  }
                  placeholder="Cheers when won over..."
                  className="w-full p-2.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white resize-none"
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (selectedEntity.kind === 'puzzle') {
    return (
      <div className="space-y-3">
        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
          Puzzle Skill Requirement
        </div>
        <select
          value={selectedEntity.puzzleRequires ?? ''}
          onChange={(e) =>
            store.updateEntity(selectedEntity.id, 'set puzzle misfit requirement', (ent) => ({
              ...ent,
              puzzleRequires: (e.target.value || undefined) as MisfitAbilityId | undefined,
            }))
          }
          className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white"
        >
          <option value="" className="bg-[#112419] text-white">Walk over / Touch (default)</option>
          {MisfitAbilityCatalog.map((ab) => (
            <option key={ab.id} value={ab.id} className="bg-[#112419] text-white">
              {ab.title} ({ab.flawLabel})
            </option>
          ))}
        </select>

        <input
          type="text"
          value={selectedEntity.puzzleFlag ?? ''}
          onChange={(e) =>
            store.updateEntity(
              selectedEntity.id,
              'edit puzzle flag',
              (ent) => ({ ...ent, puzzleFlag: e.target.value || undefined }),
              false
            )
          }
          placeholder="Flag raised when solved"
          className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white placeholder:text-white/40"
        />

        <input
          type="text"
          value={selectedEntity.puzzleRewardText ?? ''}
          onChange={(e) =>
            store.updateEntity(
              selectedEntity.id,
              'edit puzzle reward toast',
              (ent) => ({ ...ent, puzzleRewardText: e.target.value || undefined }),
              false
            )
          }
          placeholder="Solved message shown to player"
          className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white placeholder:text-white/40"
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
        {selectedEntity.name} Traits
      </div>
      <p className="text-xs text-emerald-100/75 leading-relaxed">
        Use <strong className="text-white">Stats</strong> to tune {selectedEntity.name}&apos;s toughness &amp; combat style, and{' '}
        <strong className="text-white">Behavior</strong> to snap special moves and reactions.
      </p>
    </div>
  );
};
