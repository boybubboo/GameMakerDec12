import * as THREE from 'three';
import type {
  BaddieWindupClueStyle,
  BonePoseAngles,
  CreatureExpressionMood,
  MonsterAttackType,
  MonsterGaitPattern,
} from '../../types/maker';
import {
  resolveEffectiveWindupClueStyle,
} from '../../data/baddieActionLibrary';
import type { QuadrupedAnimState, QuadrupedMonsterRig } from './types';

function resolveEffectiveGaitPattern(rig: QuadrupedMonsterRig): Exclude<MonsterGaitPattern, 'auto'> {
  const explicit = rig.blueprint.gaitProfile?.pattern;
  if (explicit && explicit !== 'auto') return explicit;
  if (rig.legPairs >= 4) return 'waveRipple';
  if (rig.legPairs === 3) return 'tripodScuttle';
  const cues = `${rig.blueprint.name ?? ''} ${rig.blueprint.presetId ?? ''}`.toLowerCase();
  if (/\b(camel|dromedary|bactrian|giraffe|llama|alpaca)\b/.test(cues)) return 'pace';
  if (/\b(bear|grizzly|panda|polar|mammoth|elephant|rhino|hippo)\b/.test(cues)) return 'lumber';
  if (/\b(stag|deer|elk|moose|fox|cheetah|rabbit|hare)\b/.test(cues)) return 'bound';
  return 'trot';
}

/**
 * Applies additive/blended bone pose offsets (in degrees) from a keyframe clip
 * onto a QuadrupedMonsterRig's named bones, used by both Multi-Footed Motion Studio
 * and open-world Creature Specials playback.
 */
export function applyQuadrupedPoseOverlay(
  rig: QuadrupedMonsterRig,
  boneAngles: Record<string, BonePoseAngles> | undefined,
  weight = 1.0,
  hipsOffsetY = 0
): void {
  if (!boneAngles || weight <= 0.001) return;
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (Math.abs(hipsOffsetY) > 1e-4) {
    rig.bodyPivot.position.y += hipsOffsetY * w;
  }
  const byName = new Map<string, THREE.Object3D>();
  byName.set(rig.bodyPivot.name || 'MonsterBodyPivot', rig.bodyPivot);
  byName.set(rig.chestBone.name || 'MonsterChest', rig.chestBone);
  byName.set(rig.torsoBone.name || 'MonsterTorso', rig.torsoBone);
  const hipsBoneObj = rig.root.getObjectByName('MonsterHips');
  if (hipsBoneObj) byName.set('MonsterHips', hipsBoneObj);
  rig.heads.forEach((h, hi) => {
    h.neckBones.forEach((nb, ni) => byName.set(nb.name || `MonsterNeck_${hi}_${ni}`, nb));
    byName.set(h.headPivot.name || `MonsterHead_${hi}`, h.headPivot);
    byName.set(h.jawPivot.name || `MonsterJaw_${hi}`, h.jawPivot);
  });
  rig.legs.forEach((l) => {
    const s = l.side < 0 ? 'L' : 'R';
    byName.set(l.hipPivot.name || `Leg_${l.pairIndex}_${s}_Hip`, l.hipPivot);
    byName.set(l.kneePivot.name || `Leg_${l.pairIndex}_${s}_Knee`, l.kneePivot);
    byName.set(l.pawGroup.name || `Leg_${l.pairIndex}_${s}_Paw`, l.pawGroup);
  });
  rig.tailSegments.forEach((tb, ti) => byName.set(tb.name || `MonsterTail_${ti}`, tb));
  if (rig.wingL) {
    byName.set(rig.wingL.innerPivot.name || 'Wing_L_Inner', rig.wingL.innerPivot);
    byName.set(rig.wingL.outerPivot.name || 'Wing_L_Outer', rig.wingL.outerPivot);
  }
  if (rig.wingR) {
    byName.set(rig.wingR.innerPivot.name || 'Wing_R_Inner', rig.wingR.innerPivot);
    byName.set(rig.wingR.outerPivot.name || 'Wing_R_Outer', rig.wingR.outerPivot);
  }

  for (const [bName, deg] of Object.entries(boneAngles)) {
    const bone = byName.get(bName);
    if (!bone || !Array.isArray(deg) || deg.length < 3) continue;
    bone.rotation.x += THREE.MathUtils.degToRad(deg[0] || 0) * w;
    bone.rotation.y += THREE.MathUtils.degToRad(deg[1] || 0) * w;
    bone.rotation.z += THREE.MathUtils.degToRad(deg[2] || 0) * w;
  }
}

export function setQuadrupedExpressionMood(
  rig: QuadrupedMonsterRig,
  mouthMood: CreatureExpressionMood,
  eyebrowMood?: CreatureExpressionMood
): void {
  rig.mouthMood = mouthMood;
  rig.eyebrowMood = eyebrowMood ?? mouthMood;
}

function getMoodOffsets(mood: CreatureExpressionMood): {
  jawAdd: number;
  browTiltAdd: number;
  browLiftY: number;
  lidAdd: number;
  showBlush: boolean;
  blushOpacity: number;
  showTongue: boolean;
  lipScaleX: number;
  lipTiltX: number;
} {
  switch (mood) {
    case 'open':
      return {
        jawAdd: 0.38,
        browTiltAdd: -0.1,
        browLiftY: 0.012,
        lidAdd: -0.05,
        showBlush: false,
        blushOpacity: 0,
        showTongue: true,
        lipScaleX: 1.04,
        lipTiltX: 0.09,
      };
    case 'angry':
      return {
        jawAdd: 0.18,
        browTiltAdd: 0.42,
        browLiftY: -0.012,
        lidAdd: 0.28,
        showBlush: false,
        blushOpacity: 0,
        showTongue: false,
        lipScaleX: 1.04,
        lipTiltX: -0.1,
      };
    case 'happy':
      return {
        jawAdd: 0.15,
        browTiltAdd: -0.18,
        browLiftY: 0.014,
        lidAdd: 0.12,
        showBlush: true,
        blushOpacity: 0.34,
        showTongue: true,
        lipScaleX: 1.07,
        lipTiltX: 0.12,
      };
    case 'shy':
      return {
        jawAdd: -0.02,
        browTiltAdd: -0.32,
        browLiftY: 0.008,
        lidAdd: 0.16,
        showBlush: true,
        blushOpacity: 0.72,
        showTongue: false,
        lipScaleX: 0.92,
        lipTiltX: 0.06,
      };
    case 'closed':
    default:
      return {
        jawAdd: 0,
        browTiltAdd: 0,
        browLiftY: 0,
        lidAdd: 0,
        showBlush: false,
        blushOpacity: 0,
        showTongue: false,
        lipScaleX: 1.0,
        lipTiltX: 0,
      };
  }
}

export function animateQuadrupedMonster(
  rig: QuadrupedMonsterRig,
  dt: number,
  elapsed: number,
  walkPhase: number,
  speedNorm: number,
  state: QuadrupedAnimState,
  stateProgress = 0,
  slopePitch = 0,
  recoilPitch = 0,
  recoilRoll = 0,
  attackType?: MonsterAttackType,
  mouthMoodOverride?: CreatureExpressionMood,
  eyebrowMoodOverride?: CreatureExpressionMood,
  airborneFrac = 0,
  windupClueStyle?: BaddieWindupClueStyle
): void {
  const moveAttack = attackType ?? rig.blueprint.primaryAttack ?? 'clawSlash';
  const clueStyle = resolveEffectiveWindupClueStyle(windupClueStyle, moveAttack, {
    headCount: rig.heads.length,
    canFly: rig.canFly,
    legPairs: rig.legPairs,
  });
  const windupP = THREE.MathUtils.clamp(stateProgress, 0, 1);
  const clueBeatsEnv = windupP < 0.76 ? Math.sin((windupP / 0.76) * Math.PI) : 0;
  const pullBackEnv =
    windupP >= 0.76 ? THREE.MathUtils.smoothstep((windupP - 0.76) / 0.24, 0, 1) : 0;
  const airBlend = THREE.MathUtils.clamp(airborneFrac, 0, 1);
  const isBreathOrBeam =
    moveAttack === 'fireBreath' ||
    moveAttack === 'iceBreath' ||
    moveAttack === 'waterJet' ||
    moveAttack === 'electricShock' ||
    moveAttack === 'poisonSpit' ||
    moveAttack === 'shadowBeam' ||
    moveAttack === 'solarBeam';

  const gait = rig.blueprint.gaitProfile;
  const gaitPattern = resolveEffectiveGaitPattern(rig);
  const gStride = THREE.MathUtils.clamp(gait?.strideLength ?? 1.0, 0.5, 1.8);
  const gSway = THREE.MathUtils.clamp(gait?.bodySwayRoll ?? (gaitPattern === 'pace' || gaitPattern === 'lumber' ? 1.4 : 1.0), 0, 2.0);
  const gBounce = THREE.MathUtils.clamp(gait?.hipBounce ?? 1.0, 0, 2.0);
  const gKnee = THREE.MathUtils.clamp(gait?.kneeLift ?? 1.0, 0.45, 2.0);
  const gSpeedScale = THREE.MathUtils.clamp(gait?.speedScale ?? 1.0, 0.5, 1.8);
  const effectiveWalkPhase = walkPhase * gSpeedScale;

  // 1. Body Root Bounce / Flight Hover / Breath & Weight-Shift Idle
  let targetBodyY = rig.groundClearance + Math.max(rig.blueprint.chest.midRadius, rig.blueprint.torso.midRadius) * 0.58;
  let targetBodyPitch = slopePitch + recoilPitch;
  let targetBodyYaw = 0;
  let targetBodyRoll = recoilRoll;
  let chestBreathScale = 1.0;

  if (state === 'dying') {
    const p = THREE.MathUtils.clamp(stateProgress, 0, 1);
    if (p < 0.28) {
      const rear = Math.sin((p / 0.28) * Math.PI * 0.5);
      targetBodyY += 0.24 * rear;
      targetBodyPitch = -0.52 * rear;
      targetBodyRoll = Math.sin(elapsed * 26) * 0.08 * rear;
    } else {
      const collapse = THREE.MathUtils.smoothstep((p - 0.28) / 0.62, 0, 1);
      const slumpedY = Math.max(0.14, targetBodyY * 0.22);
      targetBodyY = THREE.MathUtils.lerp(targetBodyY + 0.16, slumpedY, collapse);
      targetBodyPitch = THREE.MathUtils.lerp(-0.46, 0.22, collapse);
      targetBodyRoll = THREE.MathUtils.lerp(0.08, 0.96, collapse);
    }
  } else if (state === 'stagger') {
    targetBodyPitch = -0.26 + recoilPitch;
    targetBodyRoll = Math.sin(elapsed * 24) * 0.14;
  } else if (state === 'fly') {
    const baseLift = airBlend > 0.02 ? 0 : 0.95;
    targetBodyY += baseLift + Math.sin(elapsed * 3.4) * 0.16;
    targetBodyPitch = -0.06 + Math.sin(elapsed * 3.4 - 0.5) * 0.08;
  } else if (state === 'celebrate') {
    targetBodyY += Math.abs(Math.sin(elapsed * 6.5)) * 0.22;
    targetBodyPitch = -0.18 + Math.sin(elapsed * 6.5) * 0.1;
  } else if (state === 'windup') {
    if (clueStyle === 'headSway3') {
      const swayWave = windupP < 0.76 ? Math.sin((windupP / 0.76) * Math.PI * 6) : 0;
      targetBodyYaw = swayWave * 0.16 * (0.5 + 0.5 * clueBeatsEnv);
      targetBodyRoll = -swayWave * 0.1 * clueBeatsEnv;
      targetBodyY += 0.06 * clueBeatsEnv + (moveAttack === 'groundPound' ? 0.22 : 0.12) * pullBackEnv;
      targetBodyPitch =
        -0.14 * clueBeatsEnv + (moveAttack === 'groundPound' ? -0.68 : -0.46) * pullBackEnv;
      chestBreathScale = 1.0 + 0.06 * Math.abs(swayWave) + 0.1 * pullBackEnv;
    } else if (clueStyle === 'footMarch') {
      const stompWave = windupP < 0.78 ? Math.abs(Math.sin((windupP / 0.78) * Math.PI * 6)) : 0;
      targetBodyY += stompWave * 0.09 + (moveAttack === 'groundPound' ? 0.22 : -0.1) * pullBackEnv;
      targetBodyRoll =
        (windupP < 0.78 ? Math.sin((windupP / 0.78) * Math.PI * 6) : 0) * 0.09;
      if (moveAttack === 'groundPound' || moveAttack === 'sonicRoar') {
        targetBodyPitch = -0.16 * stompWave - 0.65 * pullBackEnv;
      } else if (moveAttack === 'tailSmash') {
        targetBodyYaw = 0.65 * pullBackEnv + (windupP < 0.78 ? Math.sin((windupP / 0.78) * Math.PI * 6) * 0.14 : 0);
        targetBodyPitch = -0.14 * pullBackEnv;
      } else if (moveAttack === 'chargeGore') {
        targetBodyPitch = 0.26 * pullBackEnv + 0.08 * stompWave;
      } else {
        targetBodyPitch = -0.34 * pullBackEnv;
      }
    } else if (clueStyle === 'wingFlare') {
      const pulse = windupP < 0.76 ? Math.abs(Math.sin((windupP / 0.76) * Math.PI * 3)) : 0;
      targetBodyY += 0.12 * pulse + 0.16 * pullBackEnv;
      targetBodyPitch = -0.22 * pulse - 0.48 * pullBackEnv;
      chestBreathScale = 1.0 + 0.08 * pulse + 0.1 * pullBackEnv;
    } else {
      // crouchPounce
      const coil = windupP < 0.75 ? Math.sin((windupP / 0.75) * Math.PI * 6) : 0;
      targetBodyY -= 0.16 * THREE.MathUtils.clamp(windupP * 1.35, 0, 1);
      targetBodyRoll = coil * 0.08;
      targetBodyPitch = 0.24 * pullBackEnv + 0.1 * windupP;
    }
  } else if (state === 'strike') {
    const p = Math.sin(THREE.MathUtils.clamp(stateProgress, 0, 1) * Math.PI);
    if (moveAttack === 'groundPound') {
      const slam = Math.min(1, stateProgress * 2.2);
      targetBodyY -= 0.16 * Math.sin(slam * Math.PI * 0.5);
      targetBodyPitch = THREE.MathUtils.lerp(-0.55, 0.28, slam);
    } else if (moveAttack === 'tailSmash') {
      targetBodyYaw = THREE.MathUtils.lerp(0.62, -1.25, Math.min(1, stateProgress * 1.35));
      targetBodyRoll = 0.14 * p;
    } else if (moveAttack === 'sonicRoar') {
      targetBodyPitch = -0.45 * p;
      targetBodyRoll = Math.sin(elapsed * 42) * 0.06;
    } else if (moveAttack === 'chargeGore') {
      targetBodyPitch = 0.18 - 0.35 * p;
      targetBodyY += 0.08 * p;
    } else if (isBreathOrBeam) {
      targetBodyPitch = 0.12 * p;
      targetBodyYaw = Math.sin(stateProgress * Math.PI * 2.2) * 0.18;
    } else {
      targetBodyPitch = 0.34 * p;
      targetBodyY += 0.08 * p;
    }
  } else if (state === 'walk' || state === 'run') {
    const amp = (state === 'run' ? 0.095 : 0.042) * gBounce;
    const rollBase = gaitPattern === 'pace' ? 0.068 : gaitPattern === 'lumber' ? 0.075 : state === 'run' ? 0.04 : 0.025;
    targetBodyY += Math.abs(Math.sin(effectiveWalkPhase)) * amp * speedNorm;
    targetBodyPitch +=
      Math.cos(effectiveWalkPhase) *
      (gaitPattern === 'bound' ? 0.13 : state === 'run' ? 0.11 : 0.038) *
      speedNorm;
    targetBodyRoll += Math.sin(effectiveWalkPhase * (gaitPattern === 'pace' ? 1.0 : 0.5)) * rollBase * gSway * speedNorm;
  } else {
    // Lifelike Idle: gentle breathing chest expansion & weight shift
    const breath = Math.sin(elapsed * 2.1);
    const sway = Math.sin(elapsed * 1.12);
    targetBodyY += breath * 0.016;
    targetBodyRoll += sway * 0.025;
    targetBodyPitch += breath * 0.015;
    chestBreathScale = 1.0 + breath * 0.032;
  }

  const bodySpd = state === 'strike' ? 22 : 11;
  rig.bodyPivot.position.y = THREE.MathUtils.damp(rig.bodyPivot.position.y, targetBodyY, bodySpd, dt);
  rig.bodyPivot.rotation.x = THREE.MathUtils.damp(rig.bodyPivot.rotation.x, targetBodyPitch, bodySpd, dt);
  rig.bodyPivot.rotation.y = THREE.MathUtils.damp(rig.bodyPivot.rotation.y, targetBodyYaw, bodySpd, dt);
  rig.bodyPivot.rotation.z = THREE.MathUtils.damp(rig.bodyPivot.rotation.z, targetBodyRoll, bodySpd, dt);
  rig.chestBone.scale.set(chestBreathScale, chestBreathScale, 1 + (chestBreathScale - 1) * 0.6);

  // 2. Biomechanical 4-Phase Gait (Lift & Knee Bend -> Forward Extension -> Ground Strike -> Body Pull)
  const cyclesPerTau = effectiveWalkPhase / (Math.PI * 2);
  for (const leg of rig.legs) {
    let hipX = 0;
    let hipZ = 0;
    let kneeX = 0;
    let pawX = 0;

    if (state === 'dying') {
      const p = THREE.MathUtils.clamp(stateProgress, 0, 1);
      const slump = THREE.MathUtils.smoothstep(Math.max(0, (p - 0.22) / 0.68), 0, 1);
      hipX = THREE.MathUtils.lerp(leg.pairIndex === 0 ? -0.42 : 0.25, leg.pairIndex === 0 ? 0.65 : -0.58, slump);
      hipZ = leg.side * 0.35 * slump;
      kneeX = THREE.MathUtils.lerp(0.35, 0.95, slump);
      pawX = 0.4 * slump;
    } else if (state === 'fly') {
      hipX = leg.pairIndex === 0 ? -0.35 : 0.45;
      kneeX = 0.55;
      pawX = 0.2;
    } else if (state === 'windup') {
      if (clueStyle === 'footMarch' && !(airBlend > 0.25)) {
        if (windupP < 0.78) {
          const marchRaw = Math.sin((windupP / 0.78) * Math.PI * 6 + (leg.side * Math.PI * 0.5) + leg.pairIndex * Math.PI * 0.5);
          const lift = Math.max(0, marchRaw);
          hipX = -0.78 * lift + 0.16 * Math.max(0, -marchRaw);
          kneeX = (leg.pairIndex === rig.legPairs - 1 ? -0.62 : 0.92) * lift;
          pawX = 0.34 * lift;
        } else if (moveAttack === 'groundPound' || moveAttack === 'sonicRoar') {
          hipX = leg.pairIndex === 0 ? -0.92 * pullBackEnv : 0.38 * pullBackEnv;
          kneeX = leg.pairIndex === 0 ? 0.72 * pullBackEnv : 0.32 * pullBackEnv;
          pawX = 0.26 * pullBackEnv;
        } else if (moveAttack === 'chargeGore') {
          hipX = leg.pairIndex === 0 ? 0.34 * pullBackEnv : -0.45 * pullBackEnv;
          kneeX = 0.52 * pullBackEnv;
        }
      } else if (clueStyle === 'crouchPounce' && !(airBlend > 0.25)) {
        const crouchAmt = THREE.MathUtils.clamp(windupP * 1.4, 0, 1);
        const shift = windupP < 0.75 ? Math.sin((windupP / 0.75) * Math.PI * 6) * leg.side : 0;
        hipX = (leg.pairIndex === 0 ? 0.35 : -0.45) * crouchAmt;
        hipZ = leg.side * 0.14 * crouchAmt + shift * 0.09;
        kneeX = (leg.pairIndex === rig.legPairs - 1 ? -0.58 : 0.68) * crouchAmt;
      } else if (moveAttack === 'groundPound') {
        if (leg.pairIndex === 0) {
          hipX = -0.88 * pullBackEnv;
          kneeX = 0.68 * pullBackEnv;
          pawX = 0.28 * pullBackEnv;
        } else {
          hipX = 0.35 * pullBackEnv;
          kneeX = 0.3 * pullBackEnv;
        }
      } else if (moveAttack === 'clawSlash' && leg.pairIndex === 0 && leg.side === 1) {
        const beatShake = windupP < 0.76 ? Math.abs(Math.sin((windupP / 0.76) * Math.PI * 3)) * 0.45 : 0;
        hipX = -0.45 * beatShake - 1.1 * pullBackEnv;
        kneeX = 0.55 * beatShake + 0.76 * pullBackEnv;
        pawX = 0.24 * pullBackEnv;
      }
    } else if (state === 'strike' && moveAttack === 'clawSlash' && leg.pairIndex === 0 && leg.side === 1) {
      const p = Math.min(1, stateProgress * 1.5);
      hipX = THREE.MathUtils.lerp(-1.05, 0.78, p);
      kneeX = THREE.MathUtils.lerp(0.72, -0.12, p);
      pawX = -0.25 * (1 - p);
    } else if (state === 'walk' || state === 'run') {
      const isRun = state === 'run';
      let pairOffset = 0;
      if (gaitPattern === 'waveRipple') {
        pairOffset = (leg.pairIndex * (1 / Math.max(2, rig.legPairs)) + (leg.side > 0 ? 0.5 : 0.0)) % 1;
      } else if (gaitPattern === 'tripodScuttle') {
        pairOffset = (leg.pairIndex + (leg.side > 0 ? 1 : 0)) % 2 === 0 ? 0.0 : 0.5;
      } else if (gaitPattern === 'pace' && !isRun) {
        // Camel / giraffe pacing gait: same-side front & rear swing together with subtle lag
        pairOffset = (leg.side < 0 ? 0.0 : 0.5) + (leg.pairIndex === 0 ? 0.0 : 0.07);
      } else if (gaitPattern === 'lumber' && !isRun) {
        // Heavy staggered 4-beat lumbering stomp
        pairOffset =
          leg.pairIndex === 0
            ? leg.side < 0 ? 0.0 : 0.52
            : leg.side < 0 ? 0.28 : 0.78;
      } else if (isRun || gaitPattern === 'bound') {
        // Bounding / canter gallop phase
        pairOffset =
          leg.pairIndex === 0
            ? leg.side > 0 ? 0.13 : 0.0
            : leg.pairIndex === rig.legPairs - 1
              ? leg.side > 0 ? 0.64 : 0.52
              : leg.side > 0 ? 0.4 : 0.28;
      } else {
        // Brisk diagonal trot
        if (rig.legPairs === 2) {
          pairOffset = leg.pairIndex === 0
            ? leg.side < 0 ? 0.0 : 0.5
            : leg.side < 0 ? 0.5 : 0.0;
        } else {
          pairOffset = (leg.pairIndex * 0.34 + (leg.side > 0 ? 0.5 : 0.0)) % 1;
        }
      }

      const rawU = (cyclesPerTau + pairOffset) % 1;
      const u = rawU < 0 ? rawU + 1 : rawU;
      const swingEnd = isRun ? 0.48 : gaitPattern === 'lumber' ? 0.36 : 0.42;
      const hipAmp = (isRun ? 0.62 : 0.42) * gStride * THREE.MathUtils.clamp(speedNorm, 0.25, 1.0);
      const kneeLiftAmp = (isRun ? 1.15 : 0.88) * gKnee * THREE.MathUtils.clamp(speedNorm, 0.25, 1.0);
      const isRear = leg.pairIndex === rig.legPairs - 1 && !rig.isSpider;

      if (rig.isSpider) {
        const lift = u < swingEnd ? Math.sin((u / swingEnd) * Math.PI) : 0;
        const swingProg = u < swingEnd ? u / swingEnd : 1 - (u - swingEnd) / (1 - swingEnd);
        hipZ = leg.side * lift * 0.26 * speedNorm;
        hipX = THREE.MathUtils.lerp(0.32, -0.32, swingProg) * speedNorm;
        kneeX = -lift * 0.58 * speedNorm;
      } else if (u < swingEnd) {
        // Phase 1 & 2: Forward Swing — leg bends cleanly at the knee to lift paw, then extends forward before strike!
        const s = u / swingEnd;
        const smoothSwing = s * s * (3 - 2 * s);
        hipX = THREE.MathUtils.lerp(hipAmp, -hipAmp, smoothSwing);

        if (s < 0.62) {
          // Bend knee deeply at mid-swing (shin folds up/back)
          const b = Math.sin((s / 0.62) * Math.PI * 0.82);
          kneeX = (isRear ? -0.78 : 1.0) * kneeLiftAmp * b;
        } else {
          // Extend knee smoothly forward right before ground contact
          const e = (s - 0.62) / 0.38;
          const midKnee = (isRear ? -0.78 : 1.0) * kneeLiftAmp * Math.sin(0.82 * Math.PI);
          const strikeExt = isRear ? 0.14 : -0.22 * hipAmp;
          kneeX = THREE.MathUtils.lerp(midKnee, strikeExt, e * e * (3 - 2 * e));
        }
        pawX = Math.sin(s * Math.PI) * 0.36 * speedNorm;
      } else {
        // Phase 3 & 4: Ground Strike & Pull — foot plants and pulls body forward, cushioning mid-stance weight!
        const t = (u - swingEnd) / (1 - swingEnd);
        hipX = THREE.MathUtils.lerp(-hipAmp, hipAmp, t);
        const cushion = Math.sin(t * Math.PI) * 0.22 * speedNorm;
        const pushOff = Math.pow(t, 2.2) * 0.26 * speedNorm;
        kneeX = (isRear ? -0.15 : 1) * (cushion + pushOff);
        // Keep paw flat on ground across stance pull
        pawX = -(hipX + kneeX) * 0.65;
      }
    }

    const legDamp = state === 'strike' ? 24 : 16;
    leg.hipPivot.rotation.x = THREE.MathUtils.damp(leg.hipPivot.rotation.x, hipX, legDamp, dt);
    leg.hipPivot.rotation.z = THREE.MathUtils.damp(leg.hipPivot.rotation.z, hipZ, legDamp, dt);
    leg.kneePivot.rotation.x = THREE.MathUtils.damp(leg.kneePivot.rotation.x, kneeX, legDamp, dt);
    leg.pawGroup.rotation.x = THREE.MathUtils.damp(leg.pawGroup.rotation.x, pawX, legDamp, dt);
  }

  // 3. Multi-Headed Necks, Skulls, Expressive Moods (Mouth & Eyebrows), Eyelids & Ears
  const blinkCycle = elapsed % 3.8;
  const isBlinking = blinkCycle > 3.64;
  const blinkAmt = isBlinking ? Math.sin(((blinkCycle - 3.64) / 0.16) * Math.PI) : 0;

  // Determine effective facial mood (combat windup/strike/celebrate dynamically express on top of base mood)
  let effMouthMood: CreatureExpressionMood = mouthMoodOverride ?? rig.mouthMood ?? rig.blueprint.mouth.mood;
  let effBrowMood: CreatureExpressionMood = eyebrowMoodOverride ?? rig.eyebrowMood ?? rig.blueprint.eyebrows.mood;
  if (!mouthMoodOverride) {
    if (state === 'strike') {
      effMouthMood = 'open';
      effBrowMood = 'angry';
    } else if (state === 'windup' || state === 'stagger') {
      effMouthMood = state === 'stagger' ? 'open' : 'angry';
      effBrowMood = 'angry';
    } else if (state === 'celebrate') {
      effMouthMood = 'happy';
      effBrowMood = 'happy';
    }
  }
  const mOff = getMoodOffsets(effMouthMood);
  const bOff = getMoodOffsets(effBrowMood);

  for (const h of rig.heads) {
    const phaseOff = h.headIndex * 1.45;
    let neckPitch = 0;
    let neckYaw = 0;
    let headPitch = 0;
    let headYaw = 0;
    let headRoll = 0;
    let jawOpen = 0.04 + mOff.jawAdd;

    if (state === 'dying') {
      const p = THREE.MathUtils.clamp(stateProgress, 0, 1);
      if (p < 0.28) {
        const rear = Math.sin((p / 0.28) * Math.PI * 0.5);
        neckPitch = -0.45 * rear;
        headPitch = -0.28 * rear;
        jawOpen = 0.75 * rear;
      } else {
        const slump = THREE.MathUtils.smoothstep((p - 0.28) / 0.62, 0, 1);
        neckPitch = THREE.MathUtils.lerp(-0.4, 0.62, slump);
        neckYaw = 0.25 * slump * (h.headIndex === 0 ? -1 : 1);
        headPitch = THREE.MathUtils.lerp(-0.24, 0.34, slump);
        headRoll = 0.42 * slump;
        jawOpen = THREE.MathUtils.lerp(0.68, 0.08, slump);
      }
    } else if (state === 'windup') {
      if (clueStyle === 'headSway3') {
        // 3 clear head sways left-right-left, then a sharp pull-back coil right before strike!
        const headSideBias = rig.heads.length > 1 ? (h.headIndex % 2 === 0 ? 1 : -1) : 1;
        if (windupP < 0.76) {
          const u = windupP / 0.76;
          const sway = Math.sin(u * Math.PI * 6) * headSideBias;
          const beatSnap = Math.abs(Math.sin(u * Math.PI * 3));
          neckYaw = sway * 0.58;
          headYaw = sway * 0.42;
          headRoll = -sway * 0.26;
          neckPitch = -0.14 - beatSnap * 0.14;
          headPitch = -0.08 * beatSnap;
          jawOpen = 0.18 + beatSnap * 0.26;
        } else {
          neckYaw = 0;
          headYaw = 0;
          headRoll = 0;
          neckPitch = -0.84 * pullBackEnv;
          headPitch = -0.46 * pullBackEnv;
          jawOpen = 0.24 + 0.52 * pullBackEnv;
        }
      } else if (clueStyle === 'footMarch') {
        const bob = windupP < 0.78 ? Math.sin((windupP / 0.78) * Math.PI * 12) * 0.08 : 0;
        neckPitch = (moveAttack === 'chargeGore' ? 0.36 : -0.34) * pullBackEnv + bob;
        headPitch = (moveAttack === 'chargeGore' ? 0.28 : -0.22) * pullBackEnv;
        jawOpen = 0.2 + 0.38 * windupP;
      } else if (clueStyle === 'wingFlare') {
        const beat = windupP < 0.76 ? Math.abs(Math.sin((windupP / 0.76) * Math.PI * 3)) : 0;
        neckPitch = -0.24 * beat - 0.54 * pullBackEnv;
        headPitch = -0.16 * beat - 0.3 * pullBackEnv;
        jawOpen = 0.32 * beat + 0.55 * pullBackEnv;
      } else {
        // crouchPounce
        const weave = windupP < 0.75 ? Math.sin((windupP / 0.75) * Math.PI * 6) * 0.22 : 0;
        neckYaw = weave;
        neckPitch = 0.22 * windupP - 0.35 * pullBackEnv;
        headPitch = -0.28 * windupP;
        jawOpen = 0.28 * windupP;
      }
    } else if (state === 'strike') {
      const p = Math.sin(THREE.MathUtils.clamp(stateProgress, 0, 1) * Math.PI);
      if (isBreathOrBeam) {
        neckPitch = 0.28 * p;
        neckYaw = Math.sin(stateProgress * Math.PI * 2.5 + phaseOff) * 0.22;
        headPitch = -0.14 * p;
        jawOpen = 0.68 * Math.min(1, p * 1.4);
      } else if (moveAttack === 'sonicRoar') {
        neckPitch = -0.45 * p;
        headPitch = -0.35 * p;
        jawOpen = 0.78 * p;
      } else if (moveAttack === 'chargeGore') {
        neckPitch = 0.25 * (1 - p);
        headPitch = -0.25 * p;
        jawOpen = 0.25 * p;
      } else {
        neckPitch = 0.24 * p;
        jawOpen = 0.62 * p;
      }
    } else if (state === 'celebrate') {
      neckPitch = Math.sin(elapsed * 6.5 + phaseOff) * 0.24;
      headRoll = Math.sin(elapsed * 3.8 + phaseOff) * 0.18;
      jawOpen = 0.24;
    } else if (state === 'walk' || state === 'run' || state === 'fly') {
      neckPitch = Math.sin(walkPhase + phaseOff) * 0.08 * (0.4 + speedNorm * 0.6);
      headYaw = Math.sin(elapsed * 1.8 + phaseOff) * 0.08;
      jawOpen = Math.max(0.01, mOff.jawAdd + Math.max(0, Math.sin(elapsed * 3.6 + phaseOff)) * 0.06);
    } else {
      // Realistic Alive Idle: curious head looks, head-tilt & gentle breath
      neckYaw = Math.sin(elapsed * 0.85 + phaseOff) * 0.16 + Math.sin(elapsed * 0.37 + phaseOff * 2) * 0.1;
      neckPitch = Math.sin(elapsed * 1.25 + phaseOff) * 0.08 + Math.pow(Math.max(0, Math.sin(elapsed * 2.3 + phaseOff)), 6) * 0.06;
      headYaw = Math.sin(elapsed * 1.15 + phaseOff + 0.6) * 0.14;
      headRoll = Math.sin(elapsed * 0.72 + phaseOff) * 0.11;
      headPitch = -neckPitch * 0.45 + Math.sin(elapsed * 2.1 + phaseOff) * 0.04;
      jawOpen = Math.max(0.0, 0.02 + mOff.jawAdd + Math.max(0, Math.sin(elapsed * 2.1 - 0.5 + phaseOff)) * 0.04);
    }

    const headDamp = state === 'strike' ? 22 : 9;
    const perNeckPitch = neckPitch / Math.max(1, h.neckBones.length);
    const perNeckYaw = neckYaw / Math.max(1, h.neckBones.length);
    for (const nb of h.neckBones) {
      nb.rotation.x = THREE.MathUtils.damp(nb.rotation.x, perNeckPitch, headDamp, dt);
      nb.rotation.y = THREE.MathUtils.damp(nb.rotation.y, perNeckYaw, headDamp, dt);
    }
    h.headPivot.rotation.x = THREE.MathUtils.damp(h.headPivot.rotation.x, headPitch, headDamp, dt);
    h.headPivot.rotation.y = THREE.MathUtils.damp(h.headPivot.rotation.y, headYaw, headDamp, dt);
    h.headPivot.rotation.z = THREE.MathUtils.damp(h.headPivot.rotation.z, headRoll, headDamp, dt);
    h.jawPivot.rotation.x = THREE.MathUtils.damp(h.jawPivot.rotation.x, jawOpen, state === 'strike' ? 24 : 12, dt);

    // Lip, Void & Tongue Mood Switching
    if (h.mouthMoodGroups) {
      const activeM: CreatureExpressionMood =
        effMouthMood === 'closed' && jawOpen > 0.2 ? 'open' : effMouthMood;
      for (const [mKey, mGrp] of Object.entries(h.mouthMoodGroups)) {
        mGrp.visible = mKey === activeM;
      }
    }
    if (h.tongueStickMesh) {
      h.tongueStickMesh.visible = rig.blueprint.mouth.tongueVisible && (rig.blueprint.mouth.tongueStickOut ?? 0) > 0.02;
      h.tongueStickMesh.rotation.x = Math.sin(elapsed * 5.2 + phaseOff) * 0.06;
    }

    // Cheek Blush Mood
    for (const blush of h.blushMeshes) {
      blush.visible = mOff.showBlush || effBrowMood === 'shy';
      const bMat = blush.material as THREE.MeshBasicMaterial;
      const targetOp = effMouthMood === 'shy' || effBrowMood === 'shy' ? 0.72 : mOff.blushOpacity;
      bMat.opacity = THREE.MathUtils.damp(bMat.opacity, targetOp, 10, dt);
    }

    // Blinking & Mood-Shaped Eyelids (eyes slowly close during death collapse)
    for (const lid of h.eyelids) {
      if (state === 'dying') {
        const deathClose = THREE.MathUtils.smoothstep(Math.max(0, (stateProgress - 0.25) / 0.55), 0, 1);
        const closedFrac = THREE.MathUtils.lerp(lid.restClosedFrac, 0.96, deathClose);
        lid.node.rotation.x = THREE.MathUtils.lerp(lid.minOpenRad, lid.maxCloseRad, closedFrac);
      } else {
        const baseLid = THREE.MathUtils.clamp(lid.restClosedFrac + bOff.lidAdd, 0, 0.72);
        const closedFrac = THREE.MathUtils.clamp(baseLid + blinkAmt * (1 - baseLid), 0, 1);
        lid.node.rotation.x = THREE.MathUtils.lerp(lid.minOpenRad, lid.maxCloseRad, closedFrac);
      }
    }

    // Expressive Mood Eyebrows
    for (const brow of h.eyebrows) {
      const targetRotZ = brow.baseRotZ + brow.side * bOff.browTiltAdd;
      const targetPosY = brow.basePosY + bOff.browLiftY;
      brow.pivot.rotation.z = THREE.MathUtils.damp(brow.pivot.rotation.z, targetRotZ, 12, dt);
      brow.pivot.position.y = THREE.MathUtils.damp(brow.pivot.position.y, targetPosY, 12, dt);
    }

    // Subtle ear twitches (plus relaxed/lowered droop when shy)
    const earShyDroop = effBrowMood === 'shy' || effMouthMood === 'shy' ? 0.28 : 0;
    for (const ear of h.ears) {
      const twitch = Math.pow(Math.max(0, Math.sin(elapsed * 1.9 + ear.side * 1.3 + phaseOff)), 14) * 0.18;
      ear.pivot.rotation.x = ear.baseRotX + twitch - earShyDroop * 0.4;
      ear.pivot.rotation.z = THREE.MathUtils.damp(
        ear.pivot.rotation.z,
        ear.baseRotZ - ear.side * (twitch * 0.7 + earShyDroop),
        10,
        dt
      );
    }
  }

  // 4. Multi-Segment Tail S-Wave / Whip
  for (let i = 0; i < rig.tailSegments.length; i++) {
    const seg = rig.tailSegments[i];
    const phase = i * 0.75;
    let yaw = Math.sin(elapsed * (state === 'run' ? 6.2 : 2.6) - phase) * (state === 'run' ? 0.24 : 0.15);
    let pitch = Math.sin(elapsed * 1.8 - phase) * 0.08;
    if (state === 'dying') {
      const slump = THREE.MathUtils.smoothstep(Math.max(0, (stateProgress - 0.25) / 0.65), 0, 1);
      yaw *= 1 - slump;
      pitch = THREE.MathUtils.lerp(pitch, -0.22, slump);
    } else if (state === 'windup' && moveAttack === 'tailSmash') {
      yaw = -0.35 * stateProgress;
    } else if (state === 'strike' && moveAttack === 'tailSmash') {
      yaw = THREE.MathUtils.lerp(-0.35, 0.45, Math.min(1, stateProgress * 1.4));
    }
    seg.rotation.y = THREE.MathUtils.damp(seg.rotation.y, yaw, 10, dt);
    seg.rotation.x = THREE.MathUtils.damp(seg.rotation.x, pitch, 10, dt);
  }

  // 5. Organic Two-Joint Wing Flap (supports continuous flying attacks via airBlend!)
  if (rig.wingL && rig.wingR) {
    let flap = Math.sin(elapsed * 2.2) * 0.08;
    let outerFold = 0;
    const hoverFlap = Math.sin(elapsed * 8.2) * 0.62;
    const hoverOuter = Math.sin(elapsed * 8.2 - 0.65) * 0.38;
    if (state === 'dying') {
      const p = THREE.MathUtils.clamp(stateProgress, 0, 1);
      if (p < 0.28) {
        flap = 0.58 * (p / 0.28);
      } else {
        const slump = THREE.MathUtils.smoothstep((p - 0.28) / 0.65, 0, 1);
        flap = THREE.MathUtils.lerp(0.55, -0.52, slump);
        outerFold = 0.45 * slump;
      }
    } else if (state === 'fly') {
      flap = hoverFlap;
      outerFold = hoverOuter;
    } else if (airBlend > 0.04) {
      let attackAccent = 0;
      if (state === 'windup') {
        if (clueStyle === 'wingFlare' || clueStyle === 'headSway3') {
          const pulse = windupP < 0.76 ? Math.abs(Math.sin((windupP / 0.76) * Math.PI * 3)) : 0;
          attackAccent = 0.34 * pulse + 0.58 * pullBackEnv;
        } else {
          attackAccent = 0.42 * windupP;
        }
      } else if (state === 'strike') {
        attackAccent = -0.28 * Math.sin(stateProgress * Math.PI);
      }
      flap = hoverFlap * airBlend * (state === 'windup' ? 0.5 : 1) + attackAccent;
      outerFold = hoverOuter * airBlend;
    } else if (state === 'run') {
      flap = Math.sin(walkPhase) * 0.25;
      outerFold = 0.2;
    } else if (state === 'windup') {
      if (clueStyle === 'wingFlare') {
        const pulse = windupP < 0.76 ? Math.abs(Math.sin((windupP / 0.76) * Math.PI * 3)) : 0;
        flap = 0.68 * pulse + 0.85 * pullBackEnv;
        outerFold = -0.28 * pulse;
      } else {
        flap = 0.38 * windupP + 0.45 * pullBackEnv;
      }
    } else if (state === 'strike') {
      flap = -0.35 * Math.sin(stateProgress * Math.PI);
    }
    for (const w of [rig.wingL, rig.wingR]) {
      w.innerPivot.rotation.z = THREE.MathUtils.damp(w.innerPivot.rotation.z, w.side * (w.baseLiftRad + flap), 12, dt);
      w.outerPivot.rotation.z = THREE.MathUtils.damp(w.outerPivot.rotation.z, -w.side * (w.baseLiftRad * 0.35 + outerFold), 12, dt);
    }
  }
}

