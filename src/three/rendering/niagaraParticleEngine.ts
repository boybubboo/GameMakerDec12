import * as THREE from 'three';
import type { FxEmitterConfig, FxEmitterPresetId } from '../../types/maker/assets';
import { createDefaultFxEmitterConfig } from '../../data/fxEmitterPresets';
import { FxEmitterRuntime } from './fxEmitterRuntime';

export interface ParticleLibraryItem {
  id: FxEmitterPresetId;
  name: string;
  category: 'combat' | 'magic' | 'environment' | 'classic' | 'arcane';
  description: string;
  defaultConfig: FxEmitterConfig;
}

export const NIAGARA_PARTICLE_LIBRARY: ParticleLibraryItem[] = [
  {
    id: 'combatSparks',
    name: 'Combat Sparks & Steel Clash',
    category: 'combat',
    description: 'Glowing velocity-stretched sparks bursting outward on sword hits and parries with gravity.',
    defaultConfig: createDefaultFxEmitterConfig('combatSparks'),
  },
  {
    id: 'horseGallopDust',
    name: 'Horse Gallop & Running Dust',
    category: 'environment',
    description: 'Billowing low-slung dust puffs kicking up from hooves during gallop runs.',
    defaultConfig: createDefaultFxEmitterConfig('horseGallopDust'),
  },
  {
    id: 'coffeeSteam',
    name: 'Coffee Cup Steam Plume',
    category: 'environment',
    description: 'Soft wispy rising steam curling upward from hot ceramic cups and mugs.',
    defaultConfig: createDefaultFxEmitterConfig('coffeeSteam'),
  },
  {
    id: 'dragonFireBreath',
    name: 'Dragon Fire Breath & Soot',
    category: 'combat',
    description: 'Roaring cone of orange-gold flames, glowing floating embers, and dark soot smoke.',
    defaultConfig: createDefaultFxEmitterConfig('dragonFireBreath'),
  },
  {
    id: 'iceSpellCast',
    name: 'Ice Spell Frost & Shards',
    category: 'magic',
    description: 'Swirling orbit of cyan frost crystal shards and freezing mist particles.',
    defaultConfig: createDefaultFxEmitterConfig('iceSpellCast'),
  },
  {
    id: 'electricSpellCast',
    name: 'Electric Lightning Arc & Plasma',
    category: 'magic',
    description: 'Crackling jagged lightning arcs and bright yellow-cyan plasma sparklies.',
    defaultConfig: createDefaultFxEmitterConfig('electricSpellCast'),
  },
  {
    id: 'waterSpellCast',
    name: 'Water Hydro Spiral & Droplets',
    category: 'magic',
    description: 'Swirling hydro-spiral water stream and sparkling aquatic droplets.',
    defaultConfig: createDefaultFxEmitterConfig('waterSpellCast'),
  },
  {
    id: 'poisonBadSmellCloud',
    name: 'Poison Ethereal Bad Smell Cloud',
    category: 'magic',
    description: 'Green ethereal gaseous undulating smog and stinky green fumes.',
    defaultConfig: createDefaultFxEmitterConfig('poisonBadSmellCloud'),
  },
  {
    id: 'magicSparkleDust',
    name: 'Magic Glitter Sparkle Dust',
    category: 'magic',
    description: 'Golden and pink glitter star-dust floating and twinkling around characters.',
    defaultConfig: createDefaultFxEmitterConfig('magicSparkleDust'),
  },
  {
    id: 'beesHive',
    name: 'Honey Bees & Hive Buzz',
    category: 'environment',
    description: 'Plump golden bees orbiting a beehive in a lively swarm.',
    defaultConfig: createDefaultFxEmitterConfig('beesHive'),
  },
  {
    id: 'healGlowRing',
    name: 'Heal Rune Glow Ring',
    category: 'magic',
    description: 'Ascending golden-emerald magical rune rings and restorative healing light.',
    defaultConfig: createDefaultFxEmitterConfig('healGlowRing'),
  },
  {
    id: 'waterSplash',
    name: 'River Water Splash',
    category: 'environment',
    description: 'Dynamic sparkling water droplet splash when jumping into rivers.',
    defaultConfig: createDefaultFxEmitterConfig('waterSplash'),
  },
];

export function getParticleLibraryItem(preset: FxEmitterPresetId): ParticleLibraryItem {
  return NIAGARA_PARTICLE_LIBRARY.find((item) => item.id === preset) ?? NIAGARA_PARTICLE_LIBRARY[0];
}

/**
 * Delegates directly to World Maker's high-craft FxEmitterRuntime (TSL instanced procedural
 * sprites, SDF insects/birds, 3D petals/leaves/shards, forked lightning, and arcane shaders).
 */
export class NiagaraParticleSystem {
  public readonly group = new THREE.Group();
  private runtime: FxEmitterRuntime;
  private customSocketTarget: THREE.Object3D | null = null;
  private readonly _tmpVec = new THREE.Vector3();

  constructor(config: FxEmitterConfig) {
    this.runtime = new FxEmitterRuntime(config, `studio_${config.preset}`, false);
    this.group.name = `FxSystem_${config.preset}`;
    this.group.add(this.runtime.group);
  }

  public updateConfig(newConfig: FxEmitterConfig) {
    this.runtime.updateConfig(newConfig);
  }

  public setSocketTarget(obj: THREE.Object3D | null) {
    this.customSocketTarget = obj;
    if (!obj) {
      this.group.position.set(0, 0, 0);
    }
  }

  public triggerBurst() {
    this.runtime.triggerBurst();
  }

  public update(dt: number, camera: THREE.Camera | null = null) {
    if (this.customSocketTarget) {
      this.customSocketTarget.getWorldPosition(this._tmpVec);
      this.group.position.copy(this._tmpVec);
    }
    this.runtime.update(dt, camera);
  }

  public dispose() {
    this.runtime.dispose();
    this.group.clear();
  }
}
