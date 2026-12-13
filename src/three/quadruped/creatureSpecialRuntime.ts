import * as THREE from 'three';
import type { CreatureSpecialDef, CustomMotionPreset } from '../../types/maker';
import { sampleMotionPresetToPose } from '../animation/proceduralRigAnimator';
import { applyQuadrupedPoseOverlay } from './animator';
import {
  CreatureSpecialVfxInstance,
  playCreatureSpecialSfx,
  resolveCreatureSpecialAnchorObject,
} from './creatureSpecialVfx';
import type { QuadrupedAnimState, QuadrupedMonsterRig } from './types';

interface ActiveSpecialSlot {
  def: CreatureSpecialDef;
  vfx: CreatureSpecialVfxInstance;
  cooldownLeft: number;
  playingTime: number;
  duration: number;
  isPlaying: boolean;
  sfxPlayedThisRun: boolean;
}

/**
 * Open-world runtime manager for a multi-footed creature's custom Specials
 * (attached 3D VFX + paired keyframe animation + trigger logic + SFX).
 */
export class CreatureSpecialsRuntime {
  private readonly slots: ActiveSpecialSlot[] = [];

  constructor(private readonly rig: QuadrupedMonsterRig) {
    const defs = rig.blueprint.creatureSpecials ?? [];
    for (const def of defs) {
      if (!def || !def.enabled) continue;
      const vfx = new CreatureSpecialVfxInstance(def);
      const anchorObj = resolveCreatureSpecialAnchorObject(rig, def.anchor);
      anchorObj.add(vfx.group);
      const isAura = def.trigger === 'alwaysOnAura';
      vfx.setActive(isAura);
      this.slots.push({
        def,
        vfx,
        cooldownLeft: isAura ? 0 : 1.5 + Math.random() * Math.max(1, def.cooldownSec * 0.6),
        playingTime: 0,
        duration: Math.max(0.6, def.motionClip?.duration ?? 1.4),
        isPlaying: false,
        sfxPlayedThisRun: false,
      });
    }
  }

  public get hasAny(): boolean {
    return this.slots.length > 0;
  }

  public update(
    dt: number,
    state: QuadrupedAnimState,
    distToPlayer: number
  ): void {
    const safeDt = Math.min(dt, 0.05);
    for (const slot of this.slots) {
      const { def } = slot;

      if (def.trigger === 'alwaysOnAura') {
        slot.vfx.setActive(true);
        slot.vfx.update(safeDt);
        continue;
      }

      if (slot.cooldownLeft > 0) {
        slot.cooldownLeft = Math.max(0, slot.cooldownLeft - safeDt);
      }

      if (!slot.isPlaying && slot.cooldownLeft <= 0) {
        let shouldFire = false;
        switch (def.trigger) {
          case 'ambientIdle':
            shouldFire = state === 'idle' || state === 'walk';
            break;
          case 'playerNear':
            shouldFire = distToPlayer <= Math.max(1.5, def.triggerRadius || 5.5);
            break;
          case 'onAttack':
            shouldFire = state === 'windup' || state === 'strike';
            break;
          case 'whenHappy':
            shouldFire = state === 'celebrate' || distToPlayer <= 3.5;
            break;
          case 'onJumpStomp':
            shouldFire = state === 'strike' || state === 'run';
            break;
          case 'manualOnly':
          default:
            shouldFire = false;
            break;
        }

        if (shouldFire) {
          slot.isPlaying = true;
          slot.playingTime = 0;
          slot.sfxPlayedThisRun = false;
          slot.cooldownLeft = Math.max(1.5, def.cooldownSec || 6);
        }
      }

      if (slot.isPlaying) {
        slot.playingTime += safeDt;
        const frac = THREE.MathUtils.clamp(slot.playingTime / slot.duration, 0, 1);
        const vfxOn = frac >= def.vfxStartFrac && frac <= def.vfxEndFrac;
        slot.vfx.setActive(vfxOn);

        if (vfxOn && !slot.sfxPlayedThisRun && distToPlayer < 26) {
          slot.sfxPlayedThisRun = true;
          playCreatureSpecialSfx(def.sfx);
        }

        if (def.motionClip && def.motionClip.keyframes.length > 0) {
          const sampled = sampleMotionPresetToPose(def.motionClip as CustomMotionPreset, frac);
          // Smooth fade in/out envelope at start/end of clip
          const env =
            frac < 0.14
              ? frac / 0.14
              : frac > 0.86
                ? (1 - frac) / 0.14
                : 1.0;
          applyQuadrupedPoseOverlay(this.rig, sampled.bones, env, sampled.hipsOffsetY);
        }

        if (slot.playingTime >= slot.duration) {
          slot.isPlaying = false;
          slot.vfx.setActive(false);
        }
      } else {
        slot.vfx.setActive(false);
      }

      slot.vfx.update(safeDt);
    }
  }

  public dispose(): void {
    for (const slot of this.slots) {
      slot.vfx.group.parent?.remove(slot.vfx.group);
      slot.vfx.dispose();
    }
    this.slots.length = 0;
  }
}

/**
 * Lazy-initializes and updates a CreatureSpecialsRuntime attached to a QuadrupedMonsterRig
 * inside Play Mode so every creature's custom VFX + animations + trigger logic run automatically.
 */
export function tickQuadrupedCreatureSpecials(
  rig: QuadrupedMonsterRig,
  dt: number,
  state: QuadrupedAnimState,
  distToPlayer: number
): void {
  const defs = rig.blueprint.creatureSpecials;
  if (!defs || defs.length === 0) return;
  let runtime = rig.root.userData.__creatureSpecialsRuntime as CreatureSpecialsRuntime | undefined;
  if (!runtime) {
    runtime = new CreatureSpecialsRuntime(rig);
    rig.root.userData.__creatureSpecialsRuntime = runtime;
  }
  if (runtime.hasAny) {
    runtime.update(dt, state, distToPlayer);
  }
}
