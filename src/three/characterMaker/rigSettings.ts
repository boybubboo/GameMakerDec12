import * as THREE from 'three';
import type { CharacterMakerDoc, CustomRigSettings } from '../../types/maker';
import { resolveCharacterExtras } from './defaults';

export function computeCharacterMakerArmSpreadAngles(
  doc: CharacterMakerDoc,
  baseDefaults: CustomRigSettings
): {
  armRelaxAngle: number;
  idleArmSpreadAngle: number;
  armSpreadAngle: number;
} {
  const clampedSpread = THREE.MathUtils.clamp(doc.armSpreadDeg ?? 32, -35, 72);
  const spreadRad = THREE.MathUtils.degToRad(clampedSpread);
  const isBird = doc.handStyle === 'birdWing';
  const bindAngleFromDown = isBird
    ? THREE.MathUtils.radToDeg(
        Math.atan2(Math.cos(spreadRad), Math.sin(spreadRad) * 0.32)
      )
    : 90 - clampedSpread;

  const wideBodyHalfW = Math.max(
    doc.belly.startRadius * Math.max(1, doc.belly.squashX ?? 1.12),
    doc.belly.midRadius * Math.max(1, doc.belly.squashX ?? 1.12),
    doc.belly.endRadius * Math.max(1, doc.belly.squashX ?? 1.12),
    doc.torso.midRadius * Math.max(1, doc.torso.squashX ?? 1.24),
    doc.hips.midRadius * Math.max(1, doc.hips.squashX ?? 1.08)
  );
  const armR = Math.max(doc.upperArm.midRadius, doc.lowerArm.midRadius);
  const armDrop = Math.max(0.24, doc.upperArm.length + doc.lowerArm.length * 0.55);
  const overhang = Math.max(0, wideBodyHalfW + armR * 0.72 - doc.shoulderWidth);
  const torsoClearanceDeg =
    overhang > 0.002
      ? THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.atan2(overhang, armDrop)), 0, 26)
      : 0;

  // Natural athletic default hang (~15-28 deg) leaves clear breathing room beside ribs & hips during Idle/Walk/Run,
  // while sliding Arm Angle (Outward <-> Down) smoothly sweeps animated arms from tucked close to wide A/T-pose.
  const defaultAnimAngle = THREE.MathUtils.clamp(
    14 + Math.min(torsoClearanceDeg * 0.68, 15),
    14,
    29
  );
  const tightDownAngle = THREE.MathUtils.clamp(5 + torsoClearanceDeg * 0.25, 4, 14);
  const wideOutAngle = 74;

  let desiredAnimAngleFromDown: number;
  if (clampedSpread <= 32) {
    const tOut = THREE.MathUtils.clamp((32 - clampedSpread) / 62, 0, 1.15);
    desiredAnimAngleFromDown = THREE.MathUtils.lerp(defaultAnimAngle, wideOutAngle, tOut);
  } else {
    const tDown = THREE.MathUtils.clamp((clampedSpread - 32) / 36, 0, 1.12);
    desiredAnimAngleFromDown = THREE.MathUtils.lerp(defaultAnimAngle, tightDownAngle, tDown);
  }
  desiredAnimAngleFromDown = THREE.MathUtils.clamp(desiredAnimAngleFromDown, 3, 82);

  const armRelaxAngle = baseDefaults.armRelaxAngle;
  const currentRelaxedAngle = bindAngleFromDown - armRelaxAngle;
  const spreadOffsetDeg = THREE.MathUtils.clamp(
    Math.round((desiredAnimAngleFromDown - currentRelaxedAngle) * 10) / 10,
    -35,
    82
  );

  return {
    armRelaxAngle,
    idleArmSpreadAngle: spreadOffsetDeg,
    armSpreadAngle: spreadOffsetDeg,
  };
}

export function computeCharacterMakerRigSettings(
  doc: CharacterMakerDoc,
  baseDefaults: CustomRigSettings,
  existingRig?: CustomRigSettings,
  syncArmFromDoc = true
): CustomRigSettings {
  const armAngles = computeCharacterMakerArmSpreadAngles(doc, baseDefaults);
  const resolvedHandGrip = THREE.MathUtils.clamp(
    doc.handGrip ?? existingRig?.defaultHandGrip ?? baseDefaults.defaultHandGrip ?? 0.18,
    0,
    1
  );
  if (!existingRig) {
    return {
      ...baseDefaults,
      boneMap: { ...baseDefaults.boneMap },
      armRelaxAngle: armAngles.armRelaxAngle,
      armRelaxAutoVersion: 5,
      idleArmSpreadAngle: armAngles.idleArmSpreadAngle,
      armSpreadAngle: armAngles.armSpreadAngle,
      defaultHandGrip: resolvedHandGrip,
    };
  }

  const upgradeLegacyArmRelax =
    !existingRig.armRelaxAutoVersion &&
    existingRig.armRelaxAngle === 0 &&
    baseDefaults.armRelaxAngle >= 15;
  const isLegacyZeroSpread =
    (existingRig.armRelaxAutoVersion ?? 0) < 3 &&
    Math.abs(existingRig.idleArmSpreadAngle ?? 0) < 0.5 &&
    Math.abs(existingRig.armSpreadAngle ?? 0) < 0.5;
  const isLegacyNarrowSpreadV4 = (existingRig.armRelaxAutoVersion ?? 0) < 5;

  const applyDocArms =
    syncArmFromDoc || isLegacyZeroSpread || upgradeLegacyArmRelax || isLegacyNarrowSpreadV4;

  return {
    ...baseDefaults,
    ...existingRig,
    boneMap: { ...baseDefaults.boneMap },
    armRelaxAngle: applyDocArms
      ? armAngles.armRelaxAngle
      : (existingRig.armRelaxAngle ?? baseDefaults.armRelaxAngle),
    armRelaxAutoVersion: applyDocArms
      ? 5
      : (existingRig.armRelaxAutoVersion ?? baseDefaults.armRelaxAutoVersion ?? 5),
    idleArmSpreadAngle: applyDocArms
      ? armAngles.idleArmSpreadAngle
      : (existingRig.idleArmSpreadAngle ?? 0),
    armSpreadAngle: applyDocArms
      ? armAngles.armSpreadAngle
      : (existingRig.armSpreadAngle ?? 0),
    defaultHandGrip: resolvedHandGrip,
  };
}
