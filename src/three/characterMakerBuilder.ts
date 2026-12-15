import type { CharacterBellyPatchShape, CharacterEyeSideConfig } from '../types/maker';
import { createSurfaceCoatTextures } from './characterMaker/surfaceCoat';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import type {
  CharacterBodyPartKey,
  CharacterMakerDoc,
} from '../types/maker';
import { buildFacialHairGroup } from './characters/facialHairBuilder';
import { applyMonsterSculptData } from './characters/creatureSculptEngine';
import {
  polygonizeSdfToGeometry,
  refineHeadRegionOnSdf,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from './world/sdfMarchingCubes';
import type {
  BuiltCharacterAsset,
  CharacterSegmentGuide,
  ExtraFurHostGeo,
} from './characterMaker/types';
import {
  applyDetailMaterialSpec,
  createClayMaterial,
  expressionTiltOffset,
  hexToRgbTuple,
  tupleVec,
} from './characterMaker/materials';
import { resolveCharacterExtras } from './characterMaker/defaults';
import {
  buildBeakGroup,
  buildNoseGroup,
  buildOpenMouthGroup,
  buildSculptedBrowRidgeMesh,
  buildSculptedMuzzleNostrilGroup,
  createArchBrowGroup,
  createConformingSphereDiscGeometry,
  createRoundedCurveMesh,
} from './characterMaker/faceGeometry';
import {
  buildLayeredAddons,
  buildLayeredHairGroup,
} from './characterMaker/hairAndAddons';
import {
  buildSculptedAntennaGeometry,
  buildSculptedBladeEarGeometry,
  computeEarSidePlacement,
  isSculptedBladeEarStyle,
} from './characterMaker/earGeometry';
import { buildSurfaceCoatAndSpikes } from './characterMaker/surfaceCoat';
import {
  applyMouthRecessToGeometry,
  MOUTH_CAVITY_SEAM_ZONE,
  type MouthRecessFrame,
} from './characterMaker/mouthRecessGeometry';
import {
  applyNostrilRecessToGeometry,
  computeNostrilFrame,
  NOSTRIL_CAVITY_SEAM_ZONE,
  type NostrilFrame,
} from './characterMaker/nostrilRecessGeometry';
import { buildMouthCavityInternalsGroup } from './characterMaker/mouthInternalsBuilder';
import {
  buildHoofMittenHandGroup,
  buildSculptedHandGroup,
  computeForearmSdfHandoffPull,
  FOREARM_WRIST_TIP_SCALE,
  sampleOrganicForearmJoinProfile,
} from './characterMaker/handBuilder';
import { installDualQuaternionSkinning } from './rendering/dualQuaternionSkinning';
import { mountCharacterMakerWardrobe } from './clothing/conformingGarmentBuilder';

installDualQuaternionSkinning();

export type {
  BuiltCharacterAsset,
  CharacterFurArchetypeId,
  CharacterPresetCategory,
  CharacterPresetInfo,
  CharacterSegmentGuide,
  ResolvedCharacterExtras,
} from './characterMaker/types';
export {
  BEAK_PRESET_OPTIONS,
  MUZZLE_PRESET_OPTIONS,
  createDefaultAddonConfig,
  createDefaultCharacterDoc,
  createDefaultHairSideConfig,
  createDefaultHeadCrown,
  createDefaultHeadJaw,
  createDefaultMouthRecessConfig,
  createDefaultMouthTeethConfig,
  createDefaultMouthTongueConfig,
  createDefaultSpikesConfig,
  createDefaultSurfaceCoat,
  createFurArchetypePreset,
  createHairPresetConfig,
  createMuzzlePreset,
  getBeakPresetDefaults,
  getEarPresetShapeDefaults,
  resolveCharacterExtras,
} from './characterMaker/defaults';
export {
  applyHumanoidStyleToDoc,
  CHARACTER_PRESETS,
  createCharacterPresetDoc,
} from './characterMaker/presets';
export {
  computeCharacterMakerArmSpreadAngles,
  computeCharacterMakerRigSettings,
} from './characterMaker/rigSettings';

export function buildCharacterRigAndMesh(
  doc: CharacterMakerDoc,
  resolution = 44,
  includeEditorGuides = false,
  includeWardrobe = true
): BuiltCharacterAsset {
  const root = new THREE.Group();
  root.name = 'CharacterRoot';
  const ext = resolveCharacterExtras(doc);

  // 1. Compute vertical kinematic skeleton anchors in bind pose (feet planted around Y = 0)
  const footThickness =
    doc.footStyle === 'hoof'
      ? 0.095 * doc.footScale
      : doc.footStyle === 'paw'
      ? 0.08 * doc.footScale
      : doc.footStyle === 'claw'
      ? 0.072 * doc.footScale
      : 0.056 * doc.footScale;
  const ankleY = footThickness + 0.01;
  const kneeY = ankleY + doc.lowerLeg.length;
  const hipY = kneeY + doc.upperLeg.length;
  const spineBaseY = hipY + doc.hips.length * 0.55;
  const chestY = spineBaseY + doc.belly.length * 0.88;
  const shoulderDrapeDrop =
    ext.shoulderDrape > 0.45 ? ext.shoulderDrape * 0.036 : ext.shoulderDrape * 0.016;
  const baseShoulderY = chestY + doc.torso.length * 0.68 - shoulderDrapeDrop;
  const shoulderHeightOffset = THREE.MathUtils.clamp(ext.shoulderHeightOffset, -0.08, 0.18);
  const shoulderY = Math.max(spineBaseY + 0.04, baseShoulderY + shoulderHeightOffset);
  const torsoSpineTopY =
    chestY + Math.max(0.025, doc.torso.length * 0.88 - doc.torso.endRadius * 0.62);
  const shoulderBridgeR = Math.min(doc.torso.midRadius * 0.62, doc.torso.endRadius * 0.88);
  const baseShoulderBridgeTopY =
    doc.shoulderWidth > 0.14 && ext.shoulderDrape <= 0.45
      ? baseShoulderY - 0.008 + shoulderBridgeR
      : chestY;
  const collarTopY = Math.max(torsoSpineTopY + doc.torso.endRadius, baseShoulderBridgeTopY);
  const neckBaseY = collarTopY - 0.012;
  const neckLen = Math.max(0, doc.neck.length);
  const headHeightOffset = THREE.MathUtils.clamp(ext.headHeightOffset, -0.28, 0.16);
  const neckTopY = Math.max(chestY + 0.02, neckBaseY + neckLen + headHeightOffset);
  const neckBoneY = Math.max(chestY + 0.015, Math.min(neckBaseY, neckTopY));
  const baseSkullEmbed =
    neckLen > 0.001
      ? Math.min(0.036, doc.head.startRadius * 0.25, Math.max(0.012, neckLen * 0.38))
      : Math.min(0.036, doc.head.startRadius * 0.25);
  const shortNeckEmbedBoost =
    neckLen < 0.05 ? (1 - neckLen / 0.05) * Math.min(0.026, doc.torso.endRadius * 0.24) : 0;
  const headSkullEmbed = baseSkullEmbed + shortNeckEmbedBoost;
  const headBotY = neckTopY - headSkullEmbed + doc.head.startRadius;
  const headTopY = headBotY + doc.head.length * 0.65;
  const headCenterY = (headBotY + headTopY) * 0.5;

  const hipX = doc.legStanceWidth;
  const shoulderX = doc.shoulderWidth;
  const spreadRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(doc.armSpreadDeg, -35, 72));
  const cosSpread = Math.cos(spreadRad);
  const sinSpread = Math.sin(spreadRad);
  const isBirdWingArm = doc.handStyle === 'birdWing';
  const upperSinFactor = isBirdWingArm ? 0.32 : 1.0;
  const lowerSinFactor = isBirdWingArm ? 1.15 : 1.0;

  const lShoulderPos = new THREE.Vector3(shoulderX, shoulderY, 0);
  const lElbowPos = new THREE.Vector3(
    shoulderX + doc.upperArm.length * cosSpread,
    shoulderY - doc.upperArm.length * sinSpread * upperSinFactor,
    isBirdWingArm ? 0.01 : 0
  );
  const lWristPos = new THREE.Vector3(
    lElbowPos.x + doc.lowerArm.length * cosSpread,
    lElbowPos.y - doc.lowerArm.length * sinSpread * lowerSinFactor,
    0.02
  );

  const rShoulderPos = new THREE.Vector3(-shoulderX, shoulderY, 0);
  const rElbowPos = new THREE.Vector3(
    -shoulderX - doc.upperArm.length * cosSpread,
    shoulderY - doc.upperArm.length * sinSpread * upperSinFactor,
    isBirdWingArm ? 0.01 : 0
  );
  const rWristPos = new THREE.Vector3(
    rElbowPos.x - doc.lowerArm.length * cosSpread,
    rElbowPos.y - doc.lowerArm.length * sinSpread * lowerSinFactor,
    0.02
  );

  const lHipPos = new THREE.Vector3(hipX, hipY, 0);
  const lKneePos = new THREE.Vector3(hipX, kneeY, 0.015);
  const lAnklePos = new THREE.Vector3(hipX, ankleY, 0);

  const rHipPos = new THREE.Vector3(-hipX, hipY, 0);
  const rKneePos = new THREE.Vector3(-hipX, kneeY, 0.015);
  const rAnklePos = new THREE.Vector3(-hipX, ankleY, 0);

  const hipsCenterPos = new THREE.Vector3(0, hipY, 0);
  const spinePos = new THREE.Vector3(0, spineBaseY, 0);
  const chestPos = new THREE.Vector3(0, chestY, 0);
  const neckPos = new THREE.Vector3(0, neckBoneY, 0);
  const headPos = new THREE.Vector3(0, headCenterY, doc.headForwardTilt);

  // 2. Construct THREE.Bone hierarchy matching ProceduralRigController names
  const bones: THREE.Bone[] = [];
  const bonesByName: Record<string, THREE.Bone> = {};
  const addBone = (
    name: string,
    parent: THREE.Bone | null,
    worldPos: THREE.Vector3,
    parentWorldPos: THREE.Vector3 | null
  ): { bone: THREE.Bone; index: number } => {
    const bone = new THREE.Bone();
    bone.name = name;
    if (parent && parentWorldPos) {
      bone.position.copy(worldPos).sub(parentWorldPos);
      parent.add(bone);
    } else {
      bone.position.copy(worldPos);
      root.add(bone);
    }
    const index = bones.length;
    bones.push(bone);
    bonesByName[name] = bone;
    return { bone, index };
  };

  const hipsB = addBone('Hips', null, hipsCenterPos, null);
  const spineB = addBone('Spine', hipsB.bone, spinePos, hipsCenterPos);
  const chestB = addBone('Chest', spineB.bone, chestPos, spinePos);
  const neckB = addBone('Neck', chestB.bone, neckPos, chestPos);
  const headB = addBone('Head', neckB.bone, headPos, neckPos);

  const lUpperArmB = addBone('LeftUpperArm', chestB.bone, lShoulderPos, chestPos);
  const lLowerArmB = addBone('LeftLowerArm', lUpperArmB.bone, lElbowPos, lShoulderPos);
  const lHandB = addBone('LeftHand', lLowerArmB.bone, lWristPos, lElbowPos);

  const rUpperArmB = addBone('RightUpperArm', chestB.bone, rShoulderPos, chestPos);
  const rLowerArmB = addBone('RightLowerArm', rUpperArmB.bone, rElbowPos, rShoulderPos);
  const rHandB = addBone('RightHand', rLowerArmB.bone, rWristPos, rElbowPos);

  const lUpperLegB = addBone('LeftUpperLeg', hipsB.bone, lHipPos, hipsCenterPos);
  const lLowerLegB = addBone('LeftLowerLeg', lUpperLegB.bone, lKneePos, lHipPos);
  const lFootB = addBone('LeftFoot', lLowerLegB.bone, lAnklePos, lKneePos);

  const rUpperLegB = addBone('RightUpperLeg', hipsB.bone, rHipPos, hipsCenterPos);
  const rLowerLegB = addBone('RightLowerLeg', rUpperLegB.bone, rKneePos, rHipPos);
  const rFootB = addBone('RightFoot', rLowerLegB.bone, rAnklePos, rKneePos);

  // Optional Tail bones & curved spline points (synchronized across skeleton, fur flow & SDF geometry)
  let tailBones: { index: number; pos: THREE.Vector3 }[] = [];
  let tailSplinePts: THREE.Vector3[] | null = null;
  const tailCurlVal = THREE.MathUtils.clamp(doc.tailCurl ?? 0.35, -0.6, 1.4);
  const tailSCurveVal = THREE.MathUtils.clamp(
    doc.tailSCurve ?? (doc.tailStyle === 'squirrelPlume' ? 0.92 : 0.45),
    -0.4,
    1.5
  );
  const tailTipCurlVal = THREE.MathUtils.clamp(
    doc.tailTipCurl ?? (doc.tailStyle === 'squirrelPlume' ? 0.95 : 0.55),
    -0.4,
    1.6
  );
  const tailPitchRad = THREE.MathUtils.degToRad(
    THREE.MathUtils.clamp(doc.tailPitchDeg ?? 0, -60, 60)
  );
  const pivotTailPt = (pt: THREE.Vector3, anchor: THREE.Vector3): THREE.Vector3 => {
    if (Math.abs(tailPitchRad) < 1e-5) return pt;
    const dy = pt.y - anchor.y;
    const dz = pt.z - anchor.z;
    const c = Math.cos(tailPitchRad);
    const s = Math.sin(tailPitchRad);
    return new THREE.Vector3(
      pt.x,
      Math.max(0.05, anchor.y + dy * c - dz * s),
      anchor.z + dy * s + dz * c
    );
  };
  if (doc.tailStyle !== 'none') {
    const tBase = new THREE.Vector3(0, hipY + 0.04, -doc.hips.endRadius * 0.78);
    const tLen = Math.max(0.18, doc.tailProfile.length);
    const tSeg = tLen / 3;
    let tMid1: THREE.Vector3;
    let tMid2: THREE.Vector3;
    let tTip: THREE.Vector3;

    if (doc.tailStyle === 'squirrelPlume') {
      const len = Math.max(0.22, tLen);
      const upFactor = THREE.MathUtils.clamp((tailCurlVal + 0.18) / 1.13, -0.48, 1.25);
      const upSign = upFactor >= 0 ? 1 : -1;
      const safeBackZ = Math.min(
        tBase.z - 0.02,
        -Math.max(doc.hips.endRadius, doc.belly.midRadius * 0.82)
      );
      const cp0 = tBase.clone();
      const cp1 = new THREE.Vector3(
        0,
        Math.max(
          0.06,
          tBase.y +
            len *
              (0.02 * upFactor -
                0.04 * Math.max(0, tailSCurveVal) * Math.max(0, upFactor))
        ),
        tBase.z - len * (0.26 + 0.06 * Math.max(-0.3, tailSCurveVal))
      );
      const cp2 = new THREE.Vector3(
        0,
        Math.max(0.08, tBase.y + len * 0.28 * upFactor + 0.02),
        tBase.z - len * (0.36 + 0.08 * Math.max(-0.3, tailSCurveVal))
      );
      const waistRawZ = tBase.z - len * 0.32 + tailSCurveVal * 0.16 * len;
      const cp3 = new THREE.Vector3(
        0,
        Math.max(0.1, tBase.y + len * 0.6 * upFactor + 0.03),
        Math.min(safeBackZ - doc.tailProfile.midRadius * 0.58, waistRawZ)
      );
      const cp4 = new THREE.Vector3(
        0,
        Math.max(0.12, tBase.y + len * 0.92 * upFactor + 0.03),
        tBase.z -
          len *
            (0.24 +
              0.17 * Math.max(-0.2, tailTipCurlVal) +
              0.05 * Math.max(0, tailSCurveVal))
      );
      const cp5 = new THREE.Vector3(
        0,
        Math.max(0.06, cp4.y - len * (0.2 * tailTipCurlVal) * upSign),
        cp4.z - len * (0.06 + 0.13 * Math.max(-0.2, tailTipCurlVal))
      );
      const curve = new THREE.CatmullRomCurve3(
        [cp0, cp1, cp2, cp3, cp4, cp5],
        false,
        'centripetal',
        0.5
      );
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 7; i++) {
        pts.push(curve.getPoint(i / 7));
      }
      tailSplinePts = pts;
      tMid1 = pts[2].clone();
      tMid2 = pts[5].clone();
      tTip = pts[7].clone();
    } else if (doc.tailStyle === 'catTail') {
      const upF = tailCurlVal;
      const sOff = tailSCurveVal - 0.45;
      const tipOff = tailTipCurlVal - 0.55;
      const cp0 = tBase.clone();
      const cp1 = new THREE.Vector3(
        0,
        Math.max(0.06, tBase.y + tLen * (-0.06 + upF * 0.12 - sOff * 0.08)),
        tBase.z - tLen * 0.28
      );
      const cp2 = new THREE.Vector3(
        0,
        Math.max(0.08, tBase.y + tLen * (0.06 + upF * 0.44)),
        tBase.z - tLen * (0.54 - sOff * 0.1)
      );
      const cp3 = new THREE.Vector3(
        0,
        Math.max(0.1, tBase.y + tLen * (0.18 + upF * 0.85)),
        tBase.z - tLen * (0.58 - sOff * 0.18)
      );
      const cp4 = new THREE.Vector3(
        0,
        Math.max(0.08, tBase.y + tLen * (0.22 + upF * 0.94 - tipOff * 0.16)),
        tBase.z - tLen * (0.45 + tipOff * 0.12)
      );
      const curve = new THREE.CatmullRomCurve3(
        [cp0, cp1, cp2, cp3, cp4],
        false,
        'centripetal',
        0.5
      );
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 5; i++) {
        pts.push(curve.getPoint(i / 5));
      }
      tailSplinePts = pts;
      tMid1 = pts[2].clone();
      tMid2 = pts[4].clone();
      tTip = pts[5].clone();
    } else if (doc.tailStyle === 'dogTail') {
      const upF = tailCurlVal;
      const sOff = tailSCurveVal - 0.45;
      const tipOff = tailTipCurlVal - 0.55;
      const cp0 = tBase.clone();
      const cp1 = new THREE.Vector3(
        0,
        Math.max(0.06, tBase.y + tLen * (-0.03 + upF * 0.22)),
        tBase.z - tLen * 0.3
      );
      const cp2 = new THREE.Vector3(
        0,
        Math.max(0.08, tBase.y + tLen * (0.06 + upF * 0.56 + sOff * 0.08)),
        tBase.z - tLen * (0.55 - sOff * 0.12)
      );
      const cp3 = new THREE.Vector3(
        0,
        Math.max(0.08, tBase.y + tLen * (0.1 + upF * 0.84 - tipOff * 0.14)),
        tBase.z - tLen * (0.44 - tipOff * 0.18)
      );
      const curve = new THREE.CatmullRomCurve3(
        [cp0, cp1, cp2, cp3],
        false,
        'centripetal',
        0.5
      );
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 4; i++) {
        pts.push(curve.getPoint(i / 4));
      }
      tailSplinePts = pts;
      tMid1 = pts[1].clone();
      tMid2 = pts[3].clone();
      tTip = pts[4].clone();
    } else if (doc.tailStyle === 'geckoTail') {
      // Smooth coiled gecko spiral: exits rump backward (-Z), sweeps up the outside, and coils inward with clear back separation
      const bodyBackZ = -Math.max(
        doc.hips.midRadius * (doc.hips.squashZ ?? 1.06),
        doc.belly.midRadius * (doc.belly.squashZ ?? 1.12),
        doc.torso.startRadius * (doc.torso.squashZ ?? 0.94)
      );
      const maxCoilR = Math.max(0.16, (neckBaseY - hipY) * 0.36) * (tLen / 0.72);
      const coilCenterY = Math.max(
        tBase.y + maxCoilR * 0.72,
        tBase.y + maxCoilR * 0.88 + (tailCurlVal - 1.0) * 0.1
      );
      const coilZ = Math.min(tBase.z - maxCoilR * 0.95, bodyBackZ - maxCoilR * 0.85 - 0.035);
      const startAngle = -Math.PI * 0.34;
      const totalSweep =
        Math.PI *
        Math.max(
          0.95,
          2.0 + Math.max(-0.4, tailCurlVal) * 1.15 + (tailTipCurlVal - 0.55) * 0.6
        );
      const steps = 15;
      const coilEntry = new THREE.Vector3(
        0,
        coilCenterY + Math.sin(startAngle) * maxCoilR,
        coilZ + Math.cos(startAngle) * maxCoilR
      );
      const stemMid = new THREE.Vector3(
        0,
        (tBase.y + coilEntry.y) * 0.5 - 0.012,
        (tBase.z + coilEntry.z) * 0.5
      );
      const pts: THREE.Vector3[] = [tBase.clone(), stemMid];
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        // Sweep negative angles so bottom-front (-61deg) flows backward (-Z) -> up (+Y) -> forward (+Z) -> inward coil
        const ang = startAngle - f * totalSweep;
        const rad = maxCoilR * (1 - f * 0.76);
        pts.push(
          new THREE.Vector3(0, coilCenterY + Math.sin(ang) * rad, coilZ + Math.cos(ang) * rad)
        );
      }
      tailSplinePts = pts;
      tMid1 = pts[Math.min(pts.length - 1, 4)].clone();
      tMid2 = pts[Math.min(pts.length - 1, 9)].clone();
      tTip = pts[pts.length - 1].clone();
    } else {
      const sDelta = tailSCurveVal - 0.45;
      const tipDelta = tailTipCurlVal - 0.55;
      tMid1 = new THREE.Vector3(
        0,
        Math.max(0.06, tBase.y + tSeg * (tailCurlVal * 0.25 - sDelta * 0.14)),
        tBase.z - tSeg
      );
      tMid2 = new THREE.Vector3(
        0,
        Math.max(0.06, tMid1.y + tSeg * (tailCurlVal * 0.75 + sDelta * 0.12)),
        tMid1.z - tSeg * (0.85 - sDelta * 0.16)
      );
      tTip = new THREE.Vector3(
        0,
        Math.max(0.06, tMid2.y + tSeg * (tailCurlVal * 1.15 - tipDelta * 0.38)),
        tMid2.z - tSeg * (0.75 - tipDelta * 0.24)
      );
    }

    if (Math.abs(tailPitchRad) >= 1e-5) {
      if (tailSplinePts) {
        tailSplinePts = tailSplinePts.map((pt) => pivotTailPt(pt, tBase));
      }
      tMid1 = pivotTailPt(tMid1, tBase);
      tMid2 = pivotTailPt(tMid2, tBase);
      tTip = pivotTailPt(tTip, tBase);
    }

    const tb1 = addBone('Tail_01', hipsB.bone, tBase, hipsCenterPos);
    const tb2 = addBone('Tail_02', tb1.bone, tMid1, tBase);
    const tb3 = addBone('Tail_03', tb2.bone, tMid2, tMid1);
    tailBones = [
      { index: tb1.index, pos: tBase },
      { index: tb2.index, pos: tMid1 },
      { index: tb3.index, pos: tMid2 },
      { index: tb3.index, pos: tTip },
    ];
  }

  // Optional Extra Arm Pair
  let extraArmPos: {
    lSh: THREE.Vector3;
    lEl: THREE.Vector3;
    lWr: THREE.Vector3;
    rSh: THREE.Vector3;
    rEl: THREE.Vector3;
    rWr: THREE.Vector3;
    lUpIdx: number;
    lLoIdx: number;
    rUpIdx: number;
    rLoIdx: number;
    lLoBone: THREE.Bone;
    rLoBone: THREE.Bone;
  } | null = null;
  if (doc.extraArmsEnabled) {
    const exY = shoulderY + doc.extraArmHeightOffset;
    const exLen = doc.extraArmProfile.length * 0.5;
    const exSpread = spreadRad + 0.22;
    const cE = Math.cos(exSpread);
    const sE = Math.sin(exSpread);
    const lSh = new THREE.Vector3(shoulderX * 0.88, exY, 0.02);
    const lEl = new THREE.Vector3(lSh.x + exLen * cE, exY - exLen * sE, 0.06);
    const lWr = new THREE.Vector3(lEl.x + exLen * cE, lEl.y - exLen * sE * 0.85, 0.14);
    const rSh = new THREE.Vector3(-shoulderX * 0.88, exY, 0.02);
    const rEl = new THREE.Vector3(rSh.x - exLen * cE, exY - exLen * sE, 0.06);
    const rWr = new THREE.Vector3(rEl.x - exLen * cE, rEl.y - exLen * sE * 0.85, 0.14);
    const exLU = addBone('ExtraLeftUpperArm', spineB.bone, lSh, spinePos);
    const exLL = addBone('ExtraLeftLowerArm', exLU.bone, lEl, lSh);
    const exRU = addBone('ExtraRightUpperArm', spineB.bone, rSh, spinePos);
    const exRL = addBone('ExtraRightLowerArm', exRU.bone, rEl, rSh);
    extraArmPos = {
      lSh,
      lEl,
      lWr,
      rSh,
      rEl,
      rWr,
      lUpIdx: exLU.index,
      lLoIdx: exLL.index,
      rUpIdx: exRU.index,
      rLoIdx: exRL.index,
      lLoBone: exLL.bone,
      rLoBone: exRL.bone,
    };
  }

  // Optional Extra Leg Pair
  let extraLegPos: {
    lHip: THREE.Vector3;
    lKn: THREE.Vector3;
    lAnk: THREE.Vector3;
    rHip: THREE.Vector3;
    rKn: THREE.Vector3;
    rAnk: THREE.Vector3;
    lUpIdx: number;
    lLoIdx: number;
    rUpIdx: number;
    rLoIdx: number;
  } | null = null;
  if (doc.extraLegsEnabled) {
    const rearZ = -doc.extraLegRearOffset;
    const exHipY = hipY * 0.96;
    const exKneeY = (exHipY + ankleY) * 0.5;
    const exX = hipX * 1.15;
    const lHip = new THREE.Vector3(exX, exHipY, rearZ);
    const lKn = new THREE.Vector3(exX * 1.08, exKneeY, rearZ - 0.04);
    const lAnk = new THREE.Vector3(exX * 1.08, ankleY, rearZ - 0.02);
    const rHip = new THREE.Vector3(-exX, exHipY, rearZ);
    const rKn = new THREE.Vector3(-exX * 1.08, exKneeY, rearZ - 0.04);
    const rAnk = new THREE.Vector3(-exX * 1.08, ankleY, rearZ - 0.02);
    const exLU = addBone('ExtraLeftUpperLeg', hipsB.bone, lHip, hipsCenterPos);
    const exLL = addBone('ExtraLeftLowerLeg', exLU.bone, lKn, lHip);
    const exRU = addBone('ExtraRightUpperLeg', hipsB.bone, rHip, hipsCenterPos);
    const exRL = addBone('ExtraRightLowerLeg', exRU.bone, rKn, rHip);
    extraLegPos = {
      lHip,
      lKn,
      lAnk,
      rHip,
      rKn,
      rAnk,
      lUpIdx: exLU.index,
      lLoIdx: exLL.index,
      rUpIdx: exRU.index,
      rLoIdx: exRL.index,
    };
  }

  // 3. Build SDF Primitive List
  const prims: SdfPrimitive[] = [];
  const tipCol = hexToRgbTuple(doc.extremityTipColor);

  const isStylizedSmoothPelvis =
    ext.humanoidStyle === 'stylized' || ext.shoulderDrape > 0.45;
  const hipsBottomOffsetY = isStylizedSmoothPelvis
    ? hipY + 0.012
    : hipY - doc.hips.length * 0.15;

  // Hips / Pelvis
  prims.push({
    kind: 'capsule',
    a: [0, hipsBottomOffsetY, isStylizedSmoothPelvis ? 0.005 : 0],
    b: [0, spineBaseY + doc.hips.length * 0.35, 0],
    oval: [doc.hips.squashX ?? 1.15, doc.hips.squashZ ?? 0.92],
    startRadius: doc.hips.startRadius,
    midRadius: doc.hips.midRadius,
    endRadius: doc.hips.endRadius,
    curvature: doc.hips.curvature,
    blendScale: 1.02,
    color: hexToRgbTuple(doc.hips.color),
    boneA: hipsB.index,
    boneB: spineB.index,
    boneLerp: 0.45,
    partKey: 'hips',
  });

  // Clean pelvic crotch clearance on the core body island (sdfGroup: 0) ONLY:
  // For stylized draped bodies use a shallow external U-arch strictly below hipY so it never tunnels through the pelvis.
  const hipsBottomY = hipsBottomOffsetY - doc.hips.startRadius;
  const crotchArchTopY =
    hipY - Math.min(0.032, doc.upperLeg.length * 0.16, doc.upperLeg.startRadius * 0.42);
  if (isStylizedSmoothPelvis) {
    if (hipX > 0.018 && hipsBottomY < hipY - 0.05) {
      const archRx = Math.max(0.012, Math.min(hipX * 0.42, hipX - doc.upperLeg.startRadius * 0.52));
      const archY = hipsBottomY - 0.008;
      const archRz = Math.max(0.04, Math.min(0.082, doc.hips.startRadius * (doc.hips.squashZ ?? 0.96) * 0.48));
      prims.push({
        kind: 'ellipsoid',
        op: 'sub',
        sdfGroup: 0,
        a: [0, archY, 0],
        b: [archRx, 0.022, archRz],
        startRadius: 0.015,
        midRadius: 0.015,
        endRadius: 0.015,
        curvature: 0,
        blendScale: 0.12,
        color: [0, 0, 0],
        boneA: hipsB.index,
      });
    }
  } else if (hipX > 0.015 && hipsBottomY < crotchArchTopY - 0.008) {
    const cutBotY = Math.min(crotchArchTopY - 0.04, hipsBottomY - 0.035);
    const cutCenterY = (crotchArchTopY + cutBotY) * 0.5;
    const cutHalfH = Math.max(0.025, (crotchArchTopY - cutBotY) * 0.5);
    const cutHalfW = Math.max(0.024, hipX * 0.84);
    const cutHalfD = Math.max(0.14, doc.hips.startRadius * (doc.hips.squashZ ?? 0.92) * 1.45);
    prims.push({
      kind: 'roundedBox',
      op: 'sub',
      sdfGroup: 0,
      a: [0, cutCenterY, 0],
      b: [cutHalfW, cutHalfH, cutHalfD],
      roundness: Math.min(0.024, cutHalfW * 0.48, cutHalfH * 0.45),
      startRadius: 0.02,
      midRadius: 0.02,
      endRadius: 0.02,
      curvature: 0,
      blendScale: 0.28,
      color: [0, 0, 0],
      boneA: hipsB.index,
    });
  }

  // Belly / Lower Torso (supports languid forward cartoon curve without widening sides)
  const bellyCurveT = ext.bellyForwardCurve;
  const bellyForwardZ = bellyCurveT * 0.024;
  const chestBackZ = -bellyCurveT * 0.008;
  prims.push({
    kind: 'capsule',
    a: [0, spineBaseY, bellyForwardZ * 0.68],
    b: [0, chestY + 0.035, chestBackZ],
    oval: [doc.belly.squashX ?? 1.12, doc.belly.squashZ ?? 0.92],
    startRadius: doc.belly.startRadius,
    midRadius: doc.belly.midRadius,
    endRadius: doc.belly.endRadius,
    curvature: doc.belly.curvature,
    blendScale: 1.05,
    color: hexToRgbTuple(doc.belly.color),
    boneA: spineB.index,
    boneB: chestB.index,
    boneLerp: 0.55,
    partKey: 'belly',
  });

  // Gentle languid cartoon belly curve (slender front width, soft curved forward belly pudge)
  if (bellyCurveT > 0.02) {
    const bellySpanY = Math.max(0.08, chestY - spineBaseY);
    const pudgeRx = doc.belly.midRadius * (doc.belly.squashX ?? 1.05) * 0.84;
    const pudgeRy = bellySpanY * 0.62;
    const pudgeRz = doc.belly.midRadius * (doc.belly.squashZ ?? 1.02) * (0.68 + bellyCurveT * 0.2);
    prims.push({
      kind: 'ellipsoid',
      a: [
        0,
        spineBaseY + bellySpanY * 0.22,
        doc.belly.midRadius * (0.28 + bellyCurveT * 0.22),
      ],
      b: [pudgeRx, pudgeRy * 0.88, pudgeRz],
      startRadius: pudgeRy * 0.88,
      midRadius: pudgeRy * 0.88,
      endRadius: pudgeRy * 0.88,
      curvature: 0,
      blendScale: 0.95,
      color: hexToRgbTuple(doc.belly.color),
      boneA: spineB.index,
      boneB: chestB.index,
      boneLerp: 0.35,
      partKey: 'belly',
    });
  }

  // Chest / Upper Torso
  prims.push({
    kind: 'capsule',
    a: [0, chestY, chestBackZ],
    b: [0, torsoSpineTopY, chestBackZ * 0.5],
    oval: [doc.torso.squashX ?? 1.24, doc.torso.squashZ ?? 0.86],
    startRadius: doc.torso.startRadius,
    midRadius: doc.torso.midRadius,
    endRadius: doc.torso.endRadius,
    curvature: doc.torso.curvature,
    blendScale: 0.95 + ext.shoulderDrape * 0.16,
    color: hexToRgbTuple(doc.torso.color),
    boneA: chestB.index,
    boneB: neckB.index,
    boneLerp: 0.22,
    partKey: 'torso',
  });

  // Shoulder bridge: defined athletic shelf at shoulderDrape=0, near-nonexistent graceful pear-drop taper at high drape
  if (doc.shoulderWidth > 0.08) {
    const drape = ext.shoulderDrape;
    const bridgeCapR = Math.max(
      doc.upperArm.startRadius * (1.04 - drape * 0.16),
      shoulderBridgeR * (0.72 - drape * 0.16)
    );
    const bridgeMidR = Math.max(
      shoulderBridgeR * (1.0 - drape * 0.22),
      doc.upperArm.startRadius * (1.02 - drape * 0.10)
    );
    if (drape > 0.45) {
      // Very tapered, non-existent sloping shoulders: continuous smooth slope flowing from neck base into upper arm joint
      if (shoulderX > doc.torso.endRadius * 0.82) {
        const slopeApexY = Math.min(collarTopY - 0.008, shoulderY + 0.026);
        const slopeDropY = shoulderY - 0.008;
        const slopeOutX = shoulderX * 0.88;
        ([-1, 1] as const).forEach((side) => {
          prims.push({
            kind: 'capsule',
            a: [0, slopeApexY, chestBackZ * 0.35],
            b: [side * slopeOutX, slopeDropY, 0],
            oval: [0.98, 0.92],
            startRadius: Math.min(doc.torso.endRadius * 0.88, doc.neck.startRadius * 1.15),
            midRadius: Math.min(bridgeMidR * 0.74, doc.upperArm.startRadius * 0.94),
            endRadius: doc.upperArm.startRadius * 0.88,
            curvature: -0.10,
            blendScale: 0.84,
            color: hexToRgbTuple(doc.torso.color),
            boneA: chestB.index,
            partKey: 'torso',
          });
        });
      }
    } else if (drape > 0.02) {
      const slopeApexY = Math.max(shoulderY + 0.022, torsoSpineTopY + doc.torso.endRadius * 0.52);
      const slopeDropY = shoulderY - 0.008 - drape * 0.016;
      const slopeOutX = shoulderX * (0.84 - drape * 0.09);
      ([-1, 1] as const).forEach((side) => {
        prims.push({
          kind: 'capsule',
          a: [0, slopeApexY, chestBackZ * 0.35],
          b: [side * slopeOutX, slopeDropY, 0],
          oval: [1.0, 0.94],
          startRadius: Math.max(doc.neck.startRadius * 0.98, doc.torso.endRadius * 0.88),
          midRadius: bridgeMidR * 0.86,
          endRadius: bridgeCapR * 0.84,
          curvature: -0.10 * drape,
          blendScale: 0.92 + drape * 0.34,
          color: hexToRgbTuple(doc.torso.color),
          boneA: chestB.index,
          partKey: 'torso',
        });
      });
    } else {
      prims.push({
        kind: 'capsule',
        a: [-shoulderX * 0.9, shoulderY - 0.006, 0],
        b: [shoulderX * 0.9, shoulderY - 0.006, 0],
        startRadius: bridgeCapR,
        midRadius: bridgeMidR,
        endRadius: bridgeCapR,
        curvature: 0.06,
        blendScale: 0.76,
        color: hexToRgbTuple(doc.torso.color),
        boneA: chestB.index,
        partKey: 'torso',
      });
    }
    if (
      drape <= 0.45 &&
      shoulderHeightOffset > 0.01 &&
      shoulderY - bridgeMidR > torsoSpineTopY + doc.torso.endRadius * 0.55
    ) {
      prims.push({
        kind: 'capsule',
        a: [0, torsoSpineTopY, 0],
        b: [0, shoulderY - 0.006, 0],
        oval: [doc.torso.squashX ?? 1.24, doc.torso.squashZ ?? 0.86],
        startRadius: doc.torso.endRadius * 0.95,
        midRadius: (doc.torso.endRadius + bridgeMidR) * 0.5,
        endRadius: bridgeMidR * 0.96,
        curvature: 0.04,
        blendScale: 0.78,
        color: hexToRgbTuple(doc.torso.color),
        boneA: chestB.index,
        partKey: 'torso',
      });
    }
  }

  // Subtle anatomical Belly Puff (color & mask applied cleanly post-MC via analytical shaped patch)
  const bellyPatchWidthScale = THREE.MathUtils.clamp(doc.bellyPatchWidth ?? 1.0, 0.45, 1.65);
  if (doc.bellyPatchEnabled) {
    const isBirdBelly = doc.handStyle === 'birdWing' || ext.beakStyle !== 'none';
    const bellyPatchZ =
      Math.max(doc.belly.midRadius, doc.torso.midRadius) *
      (doc.belly.squashZ ?? 0.9) *
      (isBirdBelly ? 0.56 : 0.54);
    prims.push({
      kind: 'ellipsoid',
      a: [0, (spineBaseY + chestY) * (isBirdBelly ? 0.51 : 0.52), bellyPatchZ],
      b: [
        doc.belly.midRadius * (isBirdBelly ? 0.92 : 0.78) * bellyPatchWidthScale,
        (chestY - spineBaseY + doc.torso.length * (isBirdBelly ? 0.62 : 0.5)) * (isBirdBelly ? 0.56 : 0.52),
        doc.belly.midRadius * (isBirdBelly ? 0.62 : 0.52),
      ],
      startRadius: 0.1,
      midRadius: 0.1,
      endRadius: 0.1,
      curvature: 0,
      blendScale: isBirdBelly ? 0.44 : 0.5,
      color: hexToRgbTuple(doc.belly.color),
      boneA: spineB.index,
      boneB: chestB.index,
      boneLerp: 0.5,
      partKey: 'belly',
    });
  }

  // Rear bridge when extra legs enabled
  if (extraLegPos) {
    prims.push({
      kind: 'capsule',
      a: [0, hipY + 0.02, 0],
      b: [0, hipY + 0.02, -doc.extraLegRearOffset],
      oval: [1.1, 0.95],
      startRadius: doc.hips.midRadius * 0.92,
      midRadius: doc.hips.midRadius * 0.98,
      endRadius: doc.hips.endRadius * 0.9,
      curvature: 0.15,
      blendScale: 0.95,
      color: hexToRgbTuple(doc.hips.color),
      boneA: hipsB.index,
      partKey: 'extraLeg',
    });
  }

  const muzzleCfg = ext.muzzle;
  const hasMuzzle = muzzleCfg.preset !== 'none' && muzzleCfg.length > 0.012;
  const isHorseMuzzle =
    hasMuzzle &&
    (muzzleCfg.preset === 'horseMuzzle' ||
      (doc.presetId === 'storyHorse' && muzzleCfg.preset === 'custom'));

  // Neck (dedicated vertical span between collarbone & skull base; omitted when zero-length or tucked into chest)
  const effectiveNeckSpan = neckTopY - neckBaseY;
  const neckMinR = Math.min(doc.neck.startRadius, doc.neck.midRadius, doc.neck.endRadius);
  const neckBlendScale =
    ext.shoulderDrape > 0.45
      ? THREE.MathUtils.clamp(neckMinR / 0.135, 0.15, 0.26)
      : THREE.MathUtils.clamp(neckMinR / 0.095, 0.22, 0.48);
  const neckRootAnchorY =
    Math.min(neckBaseY, neckTopY) -
    (ext.shoulderDrape > 0.45
      ? Math.min(0.014, doc.neck.startRadius * 0.28)
      : Math.min(0.028, doc.neck.startRadius * 0.45));
  const neckHeadAnchorY = neckTopY + Math.min(0.026, doc.head.startRadius * 0.2);
  const neckTopZ =
    doc.headForwardTilt * 0.85 - Math.min(0.026, doc.head.startRadius * 0.18);
  if (effectiveNeckSpan > 0.004) {
    prims.push({
      kind: 'capsule',
      a: [0, neckRootAnchorY, 0],
      b: [0, neckHeadAnchorY, neckTopZ],
      oval: [doc.neck.squashX ?? 1.0, doc.neck.squashZ ?? 1.0],
      startRadius: doc.neck.startRadius,
      midRadius: doc.neck.midRadius,
      endRadius: doc.neck.endRadius,
      curvature: doc.neck.curvature,
      blendScale: neckBlendScale,
      color: hexToRgbTuple(doc.neck.color),
      boneA: neckB.index,
      boneB: headB.index,
      boneLerp: 0.55,
      partKey: 'neck',
    });
  }

  // Head (Main Skull + Crown/Brow Segment + Jaw/Chin Segment)
  const headPrimStartIdx = prims.length;
  prims.push({
    kind: 'capsule',
    a: [0, headBotY, doc.headForwardTilt],
    b: [0, headTopY, doc.headForwardTilt * 0.9],
    oval: [doc.head.squashX ?? 1.0, doc.head.squashZ ?? 1.04],
    startRadius: doc.head.startRadius,
    midRadius: doc.head.midRadius,
    endRadius: doc.head.endRadius,
    curvature: doc.head.curvature,
    blendScale: 0.85,
    color: hexToRgbTuple(doc.head.color),
    boneA: headB.index,
    partKey: 'head',
  });

  // Head Segment 2: Upper Crown / Forehead / Brow Dome
  const crownProf = ext.headCrown;
  const crownStartY = headTopY - 0.01 + crownProf.offsetY;
  const crownEndY = crownStartY + crownProf.length;
  prims.push({
    kind: 'capsule',
    a: [0, crownStartY, doc.headForwardTilt * 0.9 + crownProf.offsetZ],
    b: [0, crownEndY, doc.headForwardTilt * 0.85 + crownProf.offsetZ],
    oval: [crownProf.squashX ?? 1.0, crownProf.squashZ ?? 1.02],
    startRadius: crownProf.startRadius,
    midRadius: crownProf.midRadius,
    endRadius: crownProf.endRadius,
    curvature: crownProf.curvature,
    blendScale: crownProf.blendScale,
    color: hexToRgbTuple(crownProf.color || doc.head.color),
    boneA: headB.index,
    partKey: 'headCrown',
  });

  // Head Segment 3: Lower Jaw / Chin / Jowl Sculpt
  // For horses, headJaw forms the strong rounded cheek/masseter and sweeps smoothly forward into the lower snout
  const jawProf = ext.headJaw;
  const jawStartY = isHorseMuzzle
    ? headBotY + jawProf.offsetY * 0.5
    : headBotY + jawProf.offsetY;
  const jawEndY = isHorseMuzzle
    ? jawStartY + Math.max(0.022, jawProf.length * 0.32)
    : jawStartY - jawProf.length * 0.68;
  const jawStartZ = isHorseMuzzle
    ? doc.headForwardTilt + jawProf.offsetZ * 0.5
    : doc.headForwardTilt + jawProf.offsetZ;
  const jawEndZ = isHorseMuzzle
    ? jawStartZ + Math.max(0.075, jawProf.length * 0.90)
    : jawStartZ + jawProf.length * 0.48;
  prims.push({
    kind: 'capsule',
    a: [0, jawStartY, jawStartZ],
    b: [0, jawEndY, jawEndZ],
    oval: [jawProf.squashX ?? 0.94, jawProf.squashZ ?? 0.96],
    startRadius: jawProf.startRadius,
    midRadius: jawProf.midRadius,
    endRadius: jawProf.endRadius,
    curvature: jawProf.curvature,
    blendScale: isHorseMuzzle ? 0.68 : jawProf.blendScale,
    color: hexToRgbTuple(jawProf.color || doc.head.color),
    boneA: headB.index,
    partKey: 'headJaw',
  });

  // Head Segment 4: Paired Organic Cheek Puffs on lower half of head (unseen at cheekPuff=0)
  if (ext.cheekPuff > 0.005) {
    const puffT = THREE.MathUtils.clamp(ext.cheekPuff, 0, 1.5);
    const headRx = Math.max(0.06, doc.head.midRadius * (doc.head.squashX ?? 1.0));
    const headRz = Math.max(0.06, doc.head.midRadius * (doc.head.squashZ ?? 1.04));
    const lowerHeadBaseY = headBotY + (headCenterY - headBotY) * 0.42;
    const cheekY = lowerHeadBaseY + (isHorseMuzzle ? 0.014 : 0) + ext.cheekPosY;
    const insetScale = isHorseMuzzle
      ? THREE.MathUtils.lerp(0.56, 0.76, Math.min(1.0, puffT))
      : THREE.MathUtils.lerp(0.54, 0.72, Math.min(1.0, puffT));
    const cheekX = headRx * insetScale + ext.cheekPosX;
    const depthFalloff = Math.min(0.28, Math.abs(ext.cheekPosX) * 1.4);
    const cheekZ =
      doc.headForwardTilt +
      headRz *
        (isHorseMuzzle
          ? THREE.MathUtils.lerp(0.18, 0.34, Math.min(1.0, puffT)) - depthFalloff * 0.65
          : THREE.MathUtils.lerp(0.46, 0.66, Math.min(1.0, puffT)) - depthFalloff) +
      ext.cheekPosZ;
    const cheekRx = headRx * THREE.MathUtils.lerp(0.24, 0.52, puffT);
    const cheekRy = headRx * THREE.MathUtils.lerp(0.28, 0.56, puffT);
    const cheekRz = headRx * THREE.MathUtils.lerp(0.26, 0.54, puffT);
    const cheekCol = hexToRgbTuple(doc.head.color);
    ([-1, 1] as const).forEach((side) => {
      const qCheek = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0.08, side * 0.18, side * -0.10)
      );
      prims.push({
        kind: 'ellipsoid',
        a: [side * cheekX, cheekY, cheekZ],
        b: [cheekRx, cheekRy, cheekRz],
        quat: [qCheek.x, qCheek.y, qCheek.z, qCheek.w],
        startRadius: cheekRy,
        midRadius: cheekRy,
        endRadius: cheekRy,
        curvature: 0,
        blendScale: 0.68,
        color: cheekCol,
        boneA: headB.index,
        partKey: 'headJaw',
      });
    });
  }

  // 5-Segment Continuous Lofted Muzzle geometry & anchors (referenced for head & brow bridge)
  const headRzM = doc.head.midRadius * (doc.head.squashZ ?? 1);
  const muzzleStartPt = new THREE.Vector3(
    0,
    headCenterY - doc.head.midRadius * (isHorseMuzzle ? 0.12 : 0.16) + muzzleCfg.yOffset,
    doc.headForwardTilt + headRzM * (isHorseMuzzle ? 0.44 : 0.54)
  );
  const muzzleTiltRad = THREE.MathUtils.degToRad(muzzleCfg.tiltDeg);
  const muzzleDir = new THREE.Vector3(0, -Math.sin(muzzleTiltRad), Math.cos(muzzleTiltRad)).normalize();
  const muzzleUp = new THREE.Vector3(0, Math.cos(muzzleTiltRad), Math.sin(muzzleTiltRad)).normalize();
  const rawMuzzleEndPt = muzzleStartPt.clone().addScaledVector(muzzleDir, hasMuzzle ? muzzleCfg.length : 0);
  const horseLenScale = THREE.MathUtils.clamp(muzzleCfg.length / 0.215, 0.55, 1.35);
  const loftCenterY = isHorseMuzzle
    ? [
        0,
        0.005 * horseLenScale,
        0.004 * horseLenScale,
        0.001 * horseLenScale,
        -0.002 * horseLenScale,
      ]
    : [0, 0, 0, 0, 0];
  const muzzlePts: THREE.Vector3[] = [];
  if (hasMuzzle) {
    for (let i = 0; i < 5; i++) {
      muzzlePts.push(
        muzzleStartPt
          .clone()
          .addScaledVector(muzzleDir, muzzleCfg.length * (i / 4))
          .addScaledVector(muzzleUp, loftCenterY[i])
      );
    }
  }
  const muzzleEndPt = hasMuzzle ? muzzlePts[4].clone() : rawMuzzleEndPt.clone();

  // Sculpted Brow Ridges are built after Marching Cubes as high-resolution,
  // eye-contour-following, skull-conformed meshes per eye slot (zero voxel blobs).

  const headSdfPrims = prims.slice(headPrimStartIdx);

  if (hasMuzzle) {
    const mCol = hexToRgbTuple(muzzleCfg.color);
    const bridgeCol = isHorseMuzzle ? hexToRgbTuple(doc.head.color) : mCol;
    const segs = muzzleCfg.segments;
    const qMuzzleLoft = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      muzzleDir
    );
    prims.push({
      kind: 'muzzleLoft',
      a: tupleVec(muzzleStartPt),
      b: tupleVec(rawMuzzleEndPt),
      quat: [qMuzzleLoft.x, qMuzzleLoft.y, qMuzzleLoft.z, qMuzzleLoft.w],
      loftRadii: segs.map((s) => [s.rx, s.ry] as [number, number]),
      loftCenterY,
      startRadius: segs[0].ry,
      midRadius: segs[2].ry,
      endRadius: segs[4].ry,
      curvature: 0,
      blendScale: isHorseMuzzle ? 0.52 : 0.44,
      color: bridgeCol,
      boneA: headB.index,
      partKey: 'muzzle',
      seamZone: isHorseMuzzle ? 98 : 101,
    });

    if (isHorseMuzzle) {
      const endSeg = segs[4];
      const padSeg = segs[3];
      const endSegRyEff = Math.min(0.068, endSeg.ry);
      const chinScale = THREE.MathUtils.clamp(muzzleCfg.chinSize ?? 1.14, 0.5, 1.6);

      // Smooth diagonal nasal bridge ramp from between the lower eyes down into the mid-bridge
      prims.push({
        kind: 'capsule',
        a: [0, headCenterY + 0.015, doc.headForwardTilt + headRzM * 0.28],
        b: [0, muzzlePts[2].y + 0.006, muzzlePts[2].z],
        oval: [1.0, 0.88],
        startRadius: Math.max(0.040, segs[0].rx * 0.90),
        midRadius: Math.max(0.038, (segs[0].rx + segs[1].rx) * 0.46),
        endRadius: Math.max(0.035, segs[2].rx * 0.88),
        curvature: -0.04,
        blendScale: 0.50,
        color: bridgeCol,
        boneA: headB.index,
        partKey: 'muzzle',
        seamZone: 98,
      });

      const upperPadCenter = muzzlePts[3].clone().lerp(muzzlePts[4], 0.65);
      const qPad = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(muzzleTiltRad * 0.55, 0, 0)
      );
      // Plump rounded upper snout pad so front profile overhangs slightly over lower lip
      prims.push({
        kind: 'ellipsoid',
        a: [upperPadCenter.x, upperPadCenter.y + 0.003, upperPadCenter.z + 0.006],
        b: [padSeg.rx * 1.05, Math.min(0.072, padSeg.ry) * 0.92, 0.054],
        quat: [qPad.x, qPad.y, qPad.z, qPad.w],
        startRadius: padSeg.ry * 0.92,
        midRadius: padSeg.ry * 0.92,
        endRadius: padSeg.ry * 0.92,
        curvature: 0,
        blendScale: 0.38,
        color: bridgeCol,
        boneA: headB.index,
        partKey: 'muzzle',
        seamZone: 98,
      });

      // Solid continuous equine lower jaw from cheek/throat meeting chin cradle smoothly
      const lowerJawStart = new THREE.Vector3(
        0,
        jawStartY + Math.max(0.018, jawProf.length * 0.26),
        jawStartZ + Math.max(0.055, jawProf.length * 0.70)
      );
      const chinCenter = muzzlePts[3]
        .clone()
        .lerp(muzzlePts[4], 0.72)
        .add(new THREE.Vector3(0, -endSegRyEff * 0.68 - 0.006 * chinScale, -0.012));
      const chinRx = Math.max(0.056, endSeg.rx * 0.86) * (0.68 + 0.32 * chinScale);
      const chinRy = Math.max(0.040, endSegRyEff * 0.66) * (0.65 + 0.35 * chinScale);
      const chinRz = Math.max(0.048, endSegRyEff * 0.74) * (0.70 + 0.30 * chinScale);

      prims.push({
        kind: 'capsule',
        a: tupleVec(lowerJawStart),
        b: tupleVec(chinCenter),
        oval: [1.14, 1.0],
        startRadius: Math.max(0.042, jawProf.endRadius * 0.92),
        midRadius: Math.max(0.038, chinRy * 0.90),
        endRadius: Math.max(0.038, chinRy * 0.92),
        curvature: 0.04,
        blendScale: 0.50,
        color: bridgeCol,
        boneA: headB.index,
        partKey: 'muzzle',
        seamZone: 98,
      });

      // Fuller rounded lower chin cradle directly beneath the lower teeth & lip
      const qChin = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(muzzleTiltRad * 0.25 - 0.08, 0, 0)
      );
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(chinCenter),
        b: [chinRx, chinRy, chinRz],
        quat: [qChin.x, qChin.y, qChin.z, qChin.w],
        startRadius: chinRy,
        midRadius: chinRy,
        endRadius: chinRy,
        curvature: 0,
        blendScale: 0.38,
        color: mCol,
        boneA: headB.index,
        partKey: 'muzzle',
        seamZone: 103,
      });

      // Crisp localized beige muzzle pad paint (covers 100% of nose tip & upper lip, stops behind nostrils)
      const qPaint = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(muzzleTiltRad * 0.50 - 0.10, 0, 0)
      );
      const paintUpperPt = muzzlePts[3].clone().lerp(muzzlePts[4], 0.72);
      prims.push({
        kind: 'ellipsoid',
        colorOnly: true,
        a: [paintUpperPt.x, paintUpperPt.y - 0.002, paintUpperPt.z + 0.008],
        b: [padSeg.rx * 1.25, Math.min(0.072, padSeg.ry) * 1.22, 0.076],
        quat: [qPaint.x, qPaint.y, qPaint.z, qPaint.w],
        startRadius: padSeg.ry * 1.22,
        midRadius: padSeg.ry * 1.22,
        endRadius: padSeg.ry * 1.22,
        curvature: 0,
        blendScale: 0.16,
        paintFeather: 0.006,
        color: mCol,
        boneA: headB.index,
        partKey: 'muzzle',
        seamZone: 103,
      });

      // Crisp beige paint wrapping cleanly across the rounded lower lip & front chin cradle
      prims.push({
        kind: 'ellipsoid',
        colorOnly: true,
        a: [chinCenter.x, chinCenter.y + 0.004, chinCenter.z + 0.008],
        b: [chinRx * 1.18, chinRy * 1.20, chinRz * 1.18],
        quat: [qChin.x, qChin.y, qChin.z, qChin.w],
        startRadius: chinRy * 1.20,
        midRadius: chinRy * 1.20,
        endRadius: chinRy * 1.20,
        curvature: 0,
        blendScale: 0.16,
        paintFeather: 0.006,
        color: mCol,
        boneA: headB.index,
        partKey: 'muzzle',
        seamZone: 103,
      });
    }

    // Split cheek puffs (bunny / squirrel / cat dual oval sphere lobes + center cleft)
    if (muzzleCfg.splitCleft > 0.05) {
      const endSeg = segs[4];
      const padCenter = muzzlePts[3].clone().lerp(muzzlePts[4], 0.62);
      const cleftFrac = THREE.MathUtils.clamp(muzzleCfg.splitCleft, 0, 1);
      const sepX = endSeg.rx * (0.44 + cleftFrac * 0.34);
      const lobeRx = endSeg.rx * (0.58 + cleftFrac * 0.14);
      const lobeRy = endSeg.ry * (0.82 + cleftFrac * 0.16);
      const lobeRz = Math.max(0.028, muzzleCfg.length * 0.42);
      ([-1, 1] as const).forEach((side) => {
        prims.push({
          kind: 'ellipsoid',
          a: [padCenter.x + side * sepX, padCenter.y - 0.006, padCenter.z + 0.004],
          b: [lobeRx, lobeRy, lobeRz],
          startRadius: lobeRy,
          midRadius: lobeRy,
          endRadius: lobeRy,
          curvature: 0,
          blendScale: 0.28,
          color: mCol,
          boneA: headB.index,
          partKey: 'muzzle',
          seamZone: 103,
        });
      });

      // Subtle center vertical groove between the two oval pads
      if (cleftFrac > 0.22) {
        prims.push({
          kind: 'capsule',
          op: 'sub',
          a: [0, padCenter.y - lobeRy * 0.9, padCenter.z + lobeRz * 0.85],
          b: [0, padCenter.y + lobeRy * 0.35, padCenter.z + lobeRz * 0.92],
          startRadius: 0.0065 * cleftFrac,
          midRadius: 0.008 * cleftFrac,
          endRadius: 0.004 * cleftFrac,
          curvature: 0,
          blendScale: 0.14,
          color: mCol,
          boneA: headB.index,
        });
      }
    }
  }

  // Arms helper
  const addArmChain = (
    sideSign: 1 | -1,
    sh: THREE.Vector3,
    el: THREE.Vector3,
    wr: THREE.Vector3,
    upIdx: number,
    loIdx: number,
    handIdx: number,
    upProf = doc.upperArm,
    loProf = doc.lowerArm,
    includeHand = true,
    isExtra = false
  ) => {
    const upPartKey: CharacterBodyPartKey = isExtra ? 'extraArm' : 'upperArm';
    const loPartKey: CharacterBodyPartKey = isExtra ? 'extraArm' : 'lowerArm';
    const handPartKey: CharacterBodyPartKey | undefined = isExtra ? 'extraArm' : undefined;
    const handSeamZone = isExtra ? undefined : 15;
    const armGroup = isExtra ? (sideSign === 1 ? 3 : 4) : (sideSign === 1 ? 1 : 2);

    if (doc.handStyle === 'birdWing' && includeHand) {
      // Full, wide-span airfoil wing body replacing tubular arm + hand (isolated from torso SDF island)
      const upCol = hexToRgbTuple(upProf.color);
      const loCol = hexToRgbTuple(loProf.color);
      const wingTipCol = hexToRgbTuple(ext.wingTipColor || loProf.color);
      const hs = doc.handScale;
      const wingOutDir = new THREE.Vector3().subVectors(wr, el).normalize();
      const wingTipPt = wr.clone().addScaledVector(wingOutDir, 0.088 * hs);

      // Shoulder socket anchor on core body so wing joins smoothly at shoulder without armpit/ribcage webbing
      const wingSocketIn = new THREE.Vector3(sh.x * 0.72, sh.y, sh.z);
      const wingSocketR = upProf.startRadius * 1.02;
      prims.push({
        kind: 'capsule',
        a: tupleVec(wingSocketIn),
        b: tupleVec(sh),
        oval: [1.05, 0.52],
        startRadius: wingSocketR * 0.96,
        midRadius: wingSocketR,
        endRadius: wingSocketR,
        curvature: 0,
        blendScale: 0.48,
        color: upCol,
        boneA: isExtra ? spineB.index : chestB.index,
        boneB: upIdx,
        boneLerp: 0.5,
        partKey: upPartKey,
        seamZone: 14,
        sdfGroup: 0,
        skinGroup: 0,
        skinJointBridgeGroup: armGroup,
      });

      // 1. Upper wing leading-edge spar (flattened front-to-back airfoil)
      prims.push({
        kind: 'capsule',
        a: tupleVec(sh),
        b: tupleVec(el),
        oval: [1.15, 0.44],
        startRadius: upProf.startRadius * 1.05,
        midRadius: upProf.midRadius * 1.12,
        endRadius: upProf.endRadius * 1.12,
        curvature: 0.18,
        blendScale: 0.74,
        color: upCol,
        boneA: upIdx,
        boneB: loIdx,
        boneLerp: 0.55,
        partKey: upPartKey,
        sdfGroup: armGroup,
        skinGroup: armGroup,
        skinJointBridgeGroup: 0,
      });

      // 2. Outer wing leading-edge spar extending to primary tip
      prims.push({
        kind: 'capsule',
        a: tupleVec(el),
        b: tupleVec(wingTipPt),
        oval: [1.18, 0.38],
        startRadius: loProf.startRadius * 1.1,
        midRadius: loProf.midRadius * 1.06,
        endRadius: Math.max(0.024, loProf.endRadius * 0.72),
        curvature: 0.14,
        blendScale: 0.58,
        color: loCol,
        boneA: loIdx,
        boneB: handIdx,
        boneLerp: 0.45,
        partKey: loPartKey,
        sdfGroup: armGroup,
        skinGroup: armGroup,
      });

      // 3. Deep wing-chord web below inner & mid wing so the wing is broad and full (never a thin arm)
      const chordSh = sh.clone().add(new THREE.Vector3(sideSign * 0.015, -0.052 * hs, -0.004));
      const chordEl = el.clone().add(new THREE.Vector3(0, -0.082 * hs, -0.005));
      const chordWr = wr.clone().add(new THREE.Vector3(-sideSign * 0.015, -0.068 * hs, -0.004));
      prims.push(
        {
          kind: 'capsule',
          a: tupleVec(chordSh),
          b: tupleVec(chordEl),
          oval: [1.15, 0.36],
          startRadius: upProf.startRadius * 0.92,
          midRadius: upProf.midRadius * 1.08,
          endRadius: upProf.endRadius * 1.05,
          curvature: 0.22,
          blendScale: 0.68,
          color: upCol,
          boneA: upIdx,
          boneB: loIdx,
          boneLerp: 0.5,
          partKey: upPartKey,
          sdfGroup: armGroup,
          skinGroup: armGroup,
          skinJointBridgeGroup: 0,
        },
        {
          kind: 'capsule',
          a: tupleVec(chordEl),
          b: tupleVec(chordWr),
          oval: [1.15, 0.34],
          startRadius: loProf.startRadius * 1.02,
          midRadius: loProf.midRadius * 0.98,
          endRadius: loProf.endRadius * 0.84,
          curvature: 0.18,
          blendScale: 0.56,
          color: loCol,
          boneA: loIdx,
          boneB: handIdx,
          boneLerp: 0.45,
          partKey: loPartKey,
          sdfGroup: armGroup,
          skinGroup: armGroup,
        }
      );

      // 4. Sculpted SDF Flight Feathers fanning along the outer and lower trailing edge
      const featherCount = 5;
      for (let f = 0; f < featherCount; f++) {
        const frac = f / (featherCount - 1); // 0 = longest outer primary, 1 = inner secondary
        const rootBase = new THREE.Vector3().lerpVectors(wr, el, frac * 0.82);
        rootBase.y -= (0.014 + frac * 0.048) * hs;
        const angleDown = THREE.MathUtils.lerp(0.04, 0.78, frac);
        const fDir = new THREE.Vector3(
          sideSign * Math.cos(angleDown),
          -Math.sin(angleDown) + (1 - frac) * 0.24,
          -0.02 * frac
        ).normalize();
        const fLen = THREE.MathUtils.lerp(0.165, 0.105, frac) * hs;
        const fTip = rootBase.clone().addScaledVector(fDir, fLen);
        prims.push({
          kind: 'capsule',
          a: tupleVec(rootBase),
          b: tupleVec(fTip),
          oval: [1.22, 0.34],
          startRadius: 0.036 * hs,
          midRadius: 0.032 * hs,
          endRadius: 0.018 * hs,
          curvature: 0.16,
          blendScale: 0.28,
          color: frac < 0.45 ? wingTipCol : loCol,
          boneA: frac < 0.35 ? handIdx : frac < 0.75 ? loIdx : upIdx,
          partKey: handPartKey ?? loPartKey,
          seamZone: handSeamZone,
          sdfGroup: armGroup,
          skinGroup: armGroup,
        });
      }
      return;
    }

    const isDrapedShoulder = !isExtra && ext.shoulderDrape > 0.45;
    const socketIn = isDrapedShoulder
      ? new THREE.Vector3(sh.x * 0.54, sh.y - 0.004, sh.z)
      : new THREE.Vector3(sh.x * (isExtra ? 0.65 : 0.86), sh.y, sh.z);
    const socketR = upProf.startRadius * (isDrapedShoulder ? 0.86 : 1.03);
    prims.push({
      kind: 'capsule',
      a: tupleVec(socketIn),
      b: tupleVec(sh),
      startRadius: socketR * 0.98,
      midRadius: socketR,
      endRadius: socketR,
      curvature: 0,
      blendScale: isDrapedShoulder ? 0.72 : 0.54,
      color: hexToRgbTuple(upProf.color),
      boneA: isExtra ? spineB.index : chestB.index,
      boneB: upIdx,
      boneLerp: 0.65,
      partKey: upPartKey,
      seamZone: isExtra ? undefined : 14,
      sdfGroup: 0,
      skinGroup: 0,
      skinJointBridgeGroup: armGroup,
    });

    prims.push({
      kind: 'capsule',
      a: tupleVec(sh),
      b: tupleVec(el),
      startRadius: upProf.startRadius,
      midRadius: upProf.midRadius,
      endRadius: upProf.endRadius,
      curvature: upProf.curvature,
      blendScale: isDrapedShoulder ? 0.64 : 0.58,
      color: hexToRgbTuple(upProf.color),
      boneA: upIdx,
      boneB: loIdx,
      boneLerp: 0,
      partKey: upPartKey,
      sdfGroup: armGroup,
      skinGroup: armGroup,
      skinJointBridgeGroup: 0,
    });
    const handDir = new THREE.Vector3().subVectors(wr, el).normalize();
    const isArticulatedFingers = includeHand && doc.handStyle.startsWith('fingers');
    const forearmLen = el.distanceTo(wr);
    const wristTargetRadius = isArticulatedFingers
      ? loProf.endRadius * FOREARM_WRIST_TIP_SCALE * ext.palmBaseThickness
      : loProf.endRadius;
    const sdfHandoffPull = isArticulatedFingers
      ? computeForearmSdfHandoffPull(forearmLen, loProf.endRadius)
      : 0;
    const forearmEnd = isArticulatedFingers
      ? wr.clone().addScaledVector(handDir, -sdfHandoffPull)
      : wr;
    const sdfEndRadius = isArticulatedFingers
      ? Math.min(
          THREE.MathUtils.lerp(loProf.midRadius, wristTargetRadius, 0.64) * 0.92,
          Math.max(0.012, wristTargetRadius * 1.12)
        )
      : wristTargetRadius;
    prims.push({
      kind: 'capsule',
      a: tupleVec(el),
      b: tupleVec(forearmEnd),
      startRadius: loProf.startRadius,
      midRadius: Math.max(loProf.midRadius, (loProf.startRadius + sdfEndRadius) * 0.49),
      endRadius: sdfEndRadius,
      curvature: loProf.curvature,
      blendScale: 0.66,
      color: hexToRgbTuple(loProf.color),
      boneA: loIdx,
      boneB: isArticulatedFingers ? loIdx : handIdx,
      boneLerp: isArticulatedFingers ? 0 : 0.45,
      partKey: loPartKey,
      sdfGroup: armGroup,
      skinGroup: armGroup,
    });

    if (!includeHand) return;

    const handCol = hexToRgbTuple(loProf.color);
    const hs = doc.handScale;
    const palmLen = 0.072 * hs;
    const palmEnd = wr.clone().addScaledVector(handDir, palmLen);

    if (doc.handStyle === 'nub') {
      prims.push({
        kind: 'capsule',
        a: tupleVec(wr),
        b: tupleVec(palmEnd),
        startRadius: loProf.endRadius * 1.05 * hs,
        midRadius: loProf.endRadius * 1.25 * hs,
        endRadius: loProf.endRadius * 0.9 * hs,
        curvature: 0.3,
        blendScale: 0.45,
        color: handCol,
        boneA: handIdx,
        partKey: handPartKey,
        seamZone: handSeamZone,
        sdfGroup: armGroup,
        skinGroup: armGroup,
      });
      return;
    }

    if (doc.handStyle === 'hoof') {
      // Flared fur-covered wrist cuff wrapping over the sculpted hoof-mitten wrist plug
      const cuffStart = wr.clone().addScaledVector(handDir, -0.044 * hs);
      const cuffEnd = wr.clone().addScaledVector(handDir, -0.008 * hs);
      prims.push({
        kind: 'capsule',
        a: tupleVec(cuffStart),
        b: tupleVec(cuffEnd),
        oval: [1.14, 1.04],
        startRadius: loProf.endRadius * 1.0,
        midRadius: loProf.endRadius * 1.34,
        endRadius: loProf.endRadius * 1.40,
        curvature: 0.04,
        blendScale: 0.42,
        color: handCol,
        boneA: loIdx,
        partKey: loPartKey,
        sdfGroup: armGroup,
        skinGroup: armGroup,
      });
      return;
    }

    if (doc.handStyle === 'paw') {
      const pawEnd = wr.clone().addScaledVector(handDir, 0.078 * hs);
      prims.push({
        kind: 'capsule',
        a: tupleVec(wr),
        b: tupleVec(pawEnd),
        oval: [1.22, 0.88],
        startRadius: loProf.endRadius * 1.05 * hs,
        midRadius: loProf.endRadius * 1.48 * hs,
        endRadius: loProf.endRadius * 1.15 * hs,
        curvature: 0.35,
        blendScale: 0.4,
        color: handCol,
        boneA: handIdx,
        partKey: handPartKey,
        seamZone: handSeamZone,
        sdfGroup: armGroup,
        skinGroup: armGroup,
      });
      for (let t = -1; t <= 1; t++) {
        const toeBase = pawEnd.clone().add(new THREE.Vector3(0, -0.01 * hs, t * 0.025 * hs));
        const toeTip = toeBase.clone().addScaledVector(handDir, 0.032 * hs);
        prims.push({
          kind: 'capsule',
          a: tupleVec(toeBase),
          b: tupleVec(toeTip),
          startRadius: 0.018 * hs,
          midRadius: 0.019 * hs,
          endRadius: 0.014 * hs,
          curvature: 0.2,
          blendScale: 0.22,
          color: handCol,
          boneA: handIdx,
          partKey: handPartKey,
          seamZone: handSeamZone,
          sdfGroup: armGroup,
          skinGroup: armGroup,
        });
      }
      return;
    }

    if (doc.handStyle === 'claw') {
      prims.push({
        kind: 'capsule',
        a: tupleVec(wr),
        b: tupleVec(palmEnd),
        oval: [1.18, 0.85],
        startRadius: loProf.endRadius * hs,
        midRadius: loProf.endRadius * 1.32 * hs,
        endRadius: loProf.endRadius * 1.1 * hs,
        curvature: 0.2,
        blendScale: 0.38,
        color: handCol,
        boneA: handIdx,
        partKey: handPartKey,
        seamZone: handSeamZone,
        sdfGroup: armGroup,
        skinGroup: armGroup,
      });
      for (let c = -1; c <= 1; c++) {
        const cBase = palmEnd.clone().add(new THREE.Vector3(0, 0, c * 0.026 * hs));
        const cMid = cBase
          .clone()
          .addScaledVector(handDir, 0.045 * hs)
          .add(new THREE.Vector3(0, -0.008 * hs, c * 0.008));
        const cTip = cMid
          .clone()
          .addScaledVector(handDir, 0.042 * hs)
          .add(new THREE.Vector3(0, -0.026 * hs, 0));
        prims.push(
          {
            kind: 'capsule',
            a: tupleVec(cBase),
            b: tupleVec(cMid),
            startRadius: 0.016 * hs,
            midRadius: 0.013 * hs,
            endRadius: 0.009 * hs,
            curvature: -0.1,
            blendScale: 0.2,
            color: tipCol,
            boneA: handIdx,
            partKey: handPartKey,
            seamZone: handSeamZone,
            sdfGroup: armGroup,
            skinGroup: armGroup,
          },
          {
            kind: 'capsule',
            a: tupleVec(cMid),
            b: tupleVec(cTip),
            startRadius: 0.009 * hs,
            midRadius: 0.006 * hs,
            endRadius: 0.002 * hs,
            curvature: -0.2,
            blendScale: 0.16,
            color: tipCol,
            boneA: handIdx,
            partKey: handPartKey,
            seamZone: handSeamZone,
            sdfGroup: armGroup,
            skinGroup: armGroup,
          }
        );
      }
      return;
    }

    // Articulated Fingers (2..5 including Opposable Thumb) are built after skeleton bind as
    // high-resolution sculpted palm + separate finger phalanges + opposable thumb in handBuilder.ts.
    return;
  };

  addArmChain(1, lShoulderPos, lElbowPos, lWristPos, lUpperArmB.index, lLowerArmB.index, lHandB.index);
  addArmChain(-1, rShoulderPos, rElbowPos, rWristPos, rUpperArmB.index, rLowerArmB.index, rHandB.index);

  if (extraArmPos) {
    addArmChain(
      1,
      extraArmPos.lSh,
      extraArmPos.lEl,
      extraArmPos.lWr,
      extraArmPos.lUpIdx,
      extraArmPos.lLoIdx,
      extraArmPos.lLoIdx,
      doc.extraArmProfile,
      doc.extraArmProfile,
      true,
      true
    );
    addArmChain(
      -1,
      extraArmPos.rSh,
      extraArmPos.rEl,
      extraArmPos.rWr,
      extraArmPos.rUpIdx,
      extraArmPos.rLoIdx,
      extraArmPos.rLoIdx,
      doc.extraArmProfile,
      doc.extraArmProfile,
      true,
      true
    );
  }

  // Legs + Feet helper
  const addLegChain = (
    sideSign: 1 | -1,
    hip: THREE.Vector3,
    knee: THREE.Vector3,
    ankle: THREE.Vector3,
    upIdx: number,
    loIdx: number,
    footIdx: number,
    upProf = doc.upperLeg,
    loProf = doc.lowerLeg,
    isExtra = false
  ) => {
    const upPartKey: CharacterBodyPartKey = isExtra ? 'extraLeg' : 'upperLeg';
    const loPartKey: CharacterBodyPartKey = isExtra ? 'extraLeg' : 'lowerLeg';
    const footPartKey: CharacterBodyPartKey | undefined = isExtra ? 'extraLeg' : undefined;
    const footSeamZone = isExtra ? undefined : 16;
    const legGroup = isExtra ? (sideSign === 1 ? 7 : 8) : (sideSign === 1 ? 5 : 6);
    // High-seated hip socket anchor inside the pelvis so each leg attaches seamlessly at the hip
    // while keeping Left Leg and Right Leg in completely separate SDF islands (zero crotch/knee webbing)
    const hipSocketIn = new THREE.Vector3(
      hip.x * 0.48,
      hip.y + Math.min(0.028, upProf.startRadius * 0.26),
      hip.z
    );
    const hipSocketOut = new THREE.Vector3(
      hip.x * 0.94,
      hip.y + Math.min(0.018, upProf.startRadius * 0.16),
      hip.z
    );
    const hipSocketR = Math.max(
      0.022,
      Math.min(upProf.startRadius * 0.88, doc.hips.startRadius * 0.94)
    );
    prims.push({
      kind: 'capsule',
      a: tupleVec(hipSocketIn),
      b: tupleVec(hipSocketOut),
      startRadius: hipSocketR * 0.96,
      midRadius: hipSocketR,
      endRadius: hipSocketR * 0.98,
      curvature: 0,
      blendScale: 0.45,
      color: hexToRgbTuple(doc.hips.color),
      boneA: hipsB.index,
      boneB: upIdx,
      boneLerp: 0.65,
      partKey: 'hips',
      sdfGroup: 0,
      skinGroup: 0,
      skinJointBridgeGroup: legGroup,
    });

    prims.push({
      kind: 'capsule',
      a: tupleVec(hip),
      b: tupleVec(knee),
      startRadius: upProf.startRadius,
      midRadius: upProf.midRadius,
      endRadius: upProf.endRadius,
      curvature: upProf.curvature,
      blendScale: 0.88,
      color: hexToRgbTuple(upProf.color),
      boneA: upIdx,
      boneB: loIdx,
      boneLerp: 0,
      partKey: upPartKey,
      sdfGroup: legGroup,
      skinGroup: legGroup,
      skinJointBridgeGroup: 0,
    });
    prims.push({
      kind: 'capsule',
      a: tupleVec(knee),
      b: tupleVec(ankle),
      startRadius: loProf.startRadius,
      midRadius: loProf.midRadius,
      endRadius: loProf.endRadius,
      curvature: loProf.curvature,
      blendScale: 0.72,
      color: hexToRgbTuple(loProf.color),
      boneA: loIdx,
      boneB: footIdx,
      boneLerp: 0,
      partKey: loPartKey,
      sdfGroup: legGroup,
      skinGroup: legGroup,
    });

    const fs = doc.footScale;
    const fCol =
      doc.footStyle === 'hoof' || doc.footStyle === 'biped'
        ? tipCol
        : hexToRgbTuple(loProf.color);
    const footCenterY = Math.max(0.032, footThickness * 0.48);

    if (doc.footStyle === 'hoof') {
      // Shaggy flared fetlock bell cuff above the ankle (skinned to lowerLeg so fur grows onto the flare)
      prims.push({
        kind: 'capsule',
        a: [ankle.x, ankle.y + 0.068 * fs, ankle.z],
        b: [ankle.x, ankle.y - 0.012 * fs, ankle.z + 0.005 * fs],
        oval: [1.08, 1.08],
        startRadius: loProf.endRadius * 1.02,
        midRadius: loProf.endRadius * 1.42,
        endRadius: loProf.endRadius * 1.62,
        curvature: 0.05,
        blendScale: 0.42,
        color: hexToRgbTuple(loProf.color),
        boneA: loIdx,
        partKey: loPartKey,
        sdfGroup: legGroup,
        skinGroup: legGroup,
      });
      // Broad, flat-bottomed bevelled dome hoof tucked snugly under the flared fetlock bell
      const hoofCenterZ = ankle.z + 0.026 * fs;
      const hoofWidthR = Math.max(0.064, loProf.endRadius * 1.72) * fs;
      const hoofDepthR = Math.max(0.084, loProf.endRadius * 2.25) * fs;
      const hoofDomeH = Math.max(0.084, footThickness * 0.94);
      prims.push(
        {
          kind: 'ellipsoid',
          a: [ankle.x, 0.012 * fs, hoofCenterZ],
          b: [hoofWidthR, hoofDomeH, hoofDepthR],
          startRadius: hoofDomeH,
          midRadius: hoofDomeH,
          endRadius: hoofDomeH,
          curvature: 0,
          blendScale: 0.24,
          color: tipCol,
          boneA: footIdx,
          partKey: footPartKey,
          seamZone: footSeamZone,
          sdfGroup: legGroup,
          skinGroup: legGroup,
        },
        {
          kind: 'ellipsoid',
          a: [ankle.x, 0.018 * fs, hoofCenterZ],
          b: [hoofWidthR * 1.03, 0.022 * fs, hoofDepthR * 1.02],
          startRadius: 0.022 * fs,
          midRadius: 0.022 * fs,
          endRadius: 0.022 * fs,
          curvature: 0,
          blendScale: 0.22,
          color: tipCol,
          boneA: footIdx,
          partKey: footPartKey,
          seamZone: footSeamZone,
          sdfGroup: legGroup,
          skinGroup: legGroup,
        },
        {
          kind: 'roundedBox',
          op: 'sub',
          a: [ankle.x, -0.052 * fs, hoofCenterZ],
          b: [hoofWidthR * 1.6, 0.052 * fs, hoofDepthR * 1.6],
          roundness: 0.006 * fs,
          startRadius: 0.02,
          midRadius: 0.02,
          endRadius: 0.02,
          curvature: 0,
          blendScale: 0.06,
          color: tipCol,
          boneA: footIdx,
          sdfGroup: legGroup,
          skinGroup: legGroup,
        }
      );
    } else if (doc.footStyle === 'paw') {
      prims.push({
        kind: 'capsule',
        a: [ankle.x, footCenterY + 0.01, ankle.z - 0.01],
        b: [ankle.x, footCenterY, ankle.z + 0.085 * fs],
        oval: [1.22, 0.9],
        startRadius: 0.052 * fs,
        midRadius: 0.058 * fs,
        endRadius: 0.048 * fs,
        curvature: 0.35,
        blendScale: 0.42,
        color: fCol,
        boneA: footIdx,
        partKey: footPartKey,
        seamZone: footSeamZone,
        sdfGroup: legGroup,
        skinGroup: legGroup,
      });
      for (let t = -1; t <= 1; t++) {
        prims.push({
          kind: 'capsule',
          a: [ankle.x + t * 0.025 * fs, footCenterY - 0.005, ankle.z + 0.085 * fs],
          b: [ankle.x + t * 0.03 * fs, footCenterY - 0.008, ankle.z + 0.125 * fs],
          startRadius: 0.02 * fs,
          midRadius: 0.022 * fs,
          endRadius: 0.015 * fs,
          curvature: 0.25,
          blendScale: 0.2,
          color: tipCol,
          boneA: footIdx,
          partKey: footPartKey,
          seamZone: footSeamZone,
          sdfGroup: legGroup,
          skinGroup: legGroup,
        });
      }
    } else if (doc.footStyle === 'claw') {
      const isBirdFoot = doc.handStyle === 'birdWing' || ext.beakStyle !== 'none';
      prims.push({
        kind: 'capsule',
        a: [ankle.x, footCenterY + 0.012, ankle.z - 0.015],
        b: [ankle.x, footCenterY, ankle.z + (isBirdFoot ? 0.055 : 0.075) * fs],
        oval: [1.16, 0.88],
        startRadius: (isBirdFoot ? 0.036 : 0.048) * fs,
        midRadius: (isBirdFoot ? 0.042 : 0.054) * fs,
        endRadius: (isBirdFoot ? 0.038 : 0.045) * fs,
        curvature: 0.2,
        blendScale: 0.34,
        color: fCol,
        boneA: footIdx,
        partKey: footPartKey,
        seamZone: footSeamZone,
        sdfGroup: legGroup,
        skinGroup: legGroup,
      });
      for (let c = -1; c <= 1; c++) {
        prims.push({
          kind: 'capsule',
          a: [ankle.x + c * 0.022 * fs, footCenterY - 0.002, ankle.z + (isBirdFoot ? 0.048 : 0.072) * fs],
          b: [
            ankle.x + c * (isBirdFoot ? 0.048 : 0.038) * fs,
            footCenterY - (isBirdFoot ? 0.006 : 0.012),
            ankle.z + (isBirdFoot ? 0.128 : 0.15) * fs,
          ],
          startRadius: (isBirdFoot ? 0.022 : 0.018) * fs,
          midRadius: (isBirdFoot ? 0.024 : 0.013) * fs,
          endRadius: (isBirdFoot ? 0.017 : 0.004) * fs,
          curvature: isBirdFoot ? 0.18 : -0.15,
          blendScale: 0.2,
          color: isBirdFoot ? fCol : tipCol,
          boneA: footIdx,
          partKey: footPartKey,
          seamZone: footSeamZone,
          sdfGroup: legGroup,
          skinGroup: legGroup,
        });
      }
    } else if (!isExtra && ext.humanoidStyle === 'stylized') {
      // Stylized bare foot: sturdy flat-planted cartoon foot flaring into a wide forefoot + 5 distinct chunky rounded toes
      const ballY = Math.max(0.024 * fs, footCenterY - 0.005);
      prims.push({
        kind: 'capsule',
        a: [ankle.x, footCenterY + 0.005, ankle.z - 0.014 * fs],
        b: [ankle.x + sideSign * 0.009 * fs, ballY, ankle.z + 0.080 * fs],
        oval: [1.34, 0.72],
        startRadius: 0.033 * fs,
        midRadius: 0.041 * fs,
        endRadius: 0.048 * fs,
        curvature: 0.14,
        blendScale: 0.34,
        color: fCol,
        boneA: footIdx,
        partKey: footPartKey,
        seamZone: footSeamZone,
        sdfGroup: legGroup,
        skinGroup: legGroup,
      });
      // 5 distinct chunky rounded toes: t=0 medial big toe (-sideSign), t=4 lateral pinky toe (+sideSign)
      for (let t = 0; t < 5; t++) {
        const uT = t / 4;
        const toeBaseX = ankle.x + sideSign * THREE.MathUtils.lerp(-0.027, 0.038, uT) * fs;
        const toeTipX = ankle.x + sideSign * THREE.MathUtils.lerp(-0.030, 0.048, uT) * fs;
        const toeStartZ = ankle.z + (0.080 - Math.pow(uT, 1.35) * 0.018) * fs;
        const toeLen = THREE.MathUtils.lerp(0.042, 0.022, Math.pow(uT, 0.85)) * fs;
        const toeR = THREE.MathUtils.lerp(0.0155, 0.0095, uT) * fs;
        const toeY = Math.max(toeR + 0.001, 0.014 * fs);
        prims.push({
          kind: 'capsule',
          a: [toeBaseX, toeY + 0.002, toeStartZ],
          b: [toeTipX, toeY, toeStartZ + toeLen],
          oval: [1.0, 0.88],
          startRadius: toeR * 0.98,
          midRadius: toeR * 1.04,
          endRadius: toeR * 0.88,
          curvature: 0.12,
          blendScale: 0.11,
          color: fCol,
          boneA: footIdx,
          partKey: footPartKey,
          seamZone: footSeamZone,
          sdfGroup: legGroup,
          skinGroup: legGroup,
        });
      }
    } else {
      prims.push({
        kind: 'capsule',
        a: [ankle.x, footCenterY + 0.004, ankle.z - 0.016 * fs],
        b: [ankle.x + sideSign * 0.004, footCenterY - 0.002, ankle.z + 0.106 * fs],
        oval: [0.92, 0.76],
        startRadius: 0.038 * fs,
        midRadius: 0.04 * fs,
        endRadius: 0.034 * fs,
        curvature: 0.18,
        blendScale: 0.38,
        color: fCol,
        boneA: footIdx,
        partKey: footPartKey,
        seamZone: footSeamZone,
        sdfGroup: legGroup,
        skinGroup: legGroup,
      });
    }
  };

  addLegChain(1, lHipPos, lKneePos, lAnklePos, lUpperLegB.index, lLowerLegB.index, lFootB.index);
  addLegChain(-1, rHipPos, rKneePos, rAnklePos, rUpperLegB.index, rLowerLegB.index, rFootB.index);

  if (extraLegPos) {
    addLegChain(
      1,
      extraLegPos.lHip,
      extraLegPos.lKn,
      extraLegPos.lAnk,
      extraLegPos.lUpIdx,
      extraLegPos.lLoIdx,
      extraLegPos.lLoIdx,
      doc.extraLegProfile,
      doc.extraLegProfile,
      true
    );
    addLegChain(
      -1,
      extraLegPos.rHip,
      extraLegPos.rKn,
      extraLegPos.rAnk,
      extraLegPos.rUpIdx,
      extraLegPos.rLoIdx,
      extraLegPos.rLoIdx,
      doc.extraLegProfile,
      doc.extraLegProfile,
      true
    );
  }

  // ---- TAILS (16 Thorough Children's Book & Fantasy Animal Tail Styles!) ----
  if (doc.tailStyle !== 'none' && tailBones.length === 4) {
    const tCol = hexToRgbTuple(doc.tailProfile.color);
    const r0 = doc.tailProfile.startRadius;
    const r1 = doc.tailProfile.midRadius;
    const r2 = doc.tailProfile.endRadius;
    const tLen = doc.tailProfile.length;
    const tBase = tailBones[0].pos.clone();

    if (doc.tailStyle === 'bunnyCotton') {
      // Fluffy round cotton puff ball right above hips (height/perch & pivot responds to tailCurl/tailPitchDeg)
      const cLift = tailCurlVal * 0.07;
      const cBack = tailCurlVal * 0.025;
      const puff1 = pivotTailPt(
        new THREE.Vector3(0, tBase.y + 0.02 + cLift, tBase.z - r1 * 0.55 - cBack),
        tBase
      );
      const puff2 = pivotTailPt(
        new THREE.Vector3(0, tBase.y + 0.045 + cLift * 1.25, tBase.z - r1 * 0.85 - cBack * 1.2),
        tBase
      );
      prims.push(
        {
          kind: 'ellipsoid',
          a: tupleVec(puff1),
          b: [r1 * 1.15, r1 * 1.12, r1 * 1.1],
          startRadius: r1,
          midRadius: r1,
          endRadius: r1,
          curvature: 0,
          blendScale: 0.5,
          color: tCol,
          boneA: tailBones[0].index,
        },
        {
          kind: 'ellipsoid',
          a: tupleVec(puff2),
          b: [r1 * 0.88, r1 * 0.88, r1 * 0.88],
          startRadius: r1,
          midRadius: r1,
          endRadius: r1,
          curvature: 0,
          blendScale: 0.45,
          color: tipCol,
          boneA: tailBones[1].index,
        }
      );
    } else if (doc.tailStyle === 'geckoTail' && tailSplinePts && tailSplinePts.length >= 6) {
      // Rolled coiled spiral gecko tail following unified rump-to-spiral spline
      const segs = tailSplinePts.length - 1;
      for (let i = 0; i < segs; i++) {
        const f0 = i <= 1 ? 0 : (i - 1) / Math.max(1, segs - 1);
        const f1 = i === 0 ? 0 : i / Math.max(1, segs - 1);
        const rad0 =
          i === 0
            ? r0
            : i === 1
              ? r0 * 0.88
              : THREE.MathUtils.lerp(r1 * 0.92, Math.max(0.014, r2 * 0.85), f0);
        const rad1 =
          i === 0
            ? r0 * 0.88
            : THREE.MathUtils.lerp(r1 * 0.92, Math.max(0.014, r2 * 0.85), f1);
        const boneIdxA =
          i <= 2 ? tailBones[0].index : i <= 7 ? tailBones[1].index : tailBones[2].index;
        const boneIdxB = i <= 2 ? tailBones[1].index : tailBones[2].index;
        prims.push({
          kind: 'capsule',
          a: tupleVec(tailSplinePts[i]),
          b: tupleVec(tailSplinePts[i + 1]),
          startRadius: rad0,
          midRadius: (rad0 + rad1) * 0.5,
          endRadius: rad1,
          curvature: 0.06,
          blendScale: i <= 1 ? 0.56 : 0.42,
          color: i >= segs - 3 ? tipCol : tCol,
          boneA: boneIdxA,
          boneB: boneIdxB,
          boneLerp: i <= 2 ? 0.5 : 0.35,
        });
      }
    } else if (doc.tailStyle === 'squirrelPlume' && tailSplinePts && tailSplinePts.length === 8) {
      // Smooth lush S-curved squirrel tail spline tapering into a crisp pointed comma hook
      const evalPlumeRadius = (t: number): number => {
        if (t <= 0.25) {
          const u = t / 0.25;
          return THREE.MathUtils.lerp(r0 * 0.72, r1 * 0.96, 0.5 - 0.5 * Math.cos(u * Math.PI));
        }
        if (t <= 0.62) {
          const u = (t - 0.25) / 0.37;
          return THREE.MathUtils.lerp(r1 * 0.96, r1 * 1.18, Math.sin(u * Math.PI * 0.5));
        }
        if (t <= 0.86) {
          const u = (t - 0.62) / 0.24;
          return THREE.MathUtils.lerp(
            r1 * 1.18,
            Math.max(r2 * 0.72, r1 * 0.56),
            0.5 - 0.5 * Math.cos(u * Math.PI)
          );
        }
        const u = (t - 0.86) / 0.14;
        const tipEndR = Math.max(0.012, Math.min(r2 * 0.26, r1 * 0.16));
        return THREE.MathUtils.lerp(Math.max(r2 * 0.72, r1 * 0.56), tipEndR, u);
      };
      const segCount = tailSplinePts.length - 1;
      for (let i = 0; i < segCount; i++) {
        const t0 = i / segCount;
        const tM = (i + 0.5) / segCount;
        const t1 = (i + 1) / segCount;
        const boneIdxA = i <= 1 ? tailBones[0].index : i <= 4 ? tailBones[1].index : tailBones[2].index;
        const boneIdxB = i <= 1 ? tailBones[1].index : tailBones[2].index;
        prims.push({
          kind: 'capsule',
          a: tupleVec(tailSplinePts[i]),
          b: tupleVec(tailSplinePts[i + 1]),
          oval: [0.84, 1.16],
          startRadius: evalPlumeRadius(t0),
          midRadius: evalPlumeRadius(tM),
          endRadius: evalPlumeRadius(t1),
          curvature: 0.08,
          blendScale: 0.48,
          color: i === segCount - 1 ? tipCol : tCol,
          boneA: boneIdxA,
          boneB: boneIdxB,
          boneLerp: i === 2 || i === 5 ? 0.5 : 0.2,
        });
      }
    } else if (doc.tailStyle === 'horseTail') {
      // Arched dock out of the rump -> long S-curved flowing plume reaching down between legs with layered tapered tip strands
      const sOff = tailSCurveVal - 0.45;
      const tipOff = tailTipCurlVal - 0.55;
      const pDock = pivotTailPt(
        new THREE.Vector3(
          0,
          Math.max(0.14, tBase.y + 0.015 + tailCurlVal * 0.14),
          tBase.z - 0.12 - Math.max(-0.04, tailCurlVal * 0.05)
        ),
        tBase
      );
      const pMid = pivotTailPt(
        new THREE.Vector3(
          0,
          Math.max(0.12, tBase.y - tLen * (0.34 - tailCurlVal * 0.12)),
          tBase.z - 0.21 - Math.max(-0.06, tailCurlVal * 0.12 + sOff * 0.07)
        ),
        tBase
      );
      const pLow = pivotTailPt(
        new THREE.Vector3(
          0,
          Math.max(0.10, tBase.y - tLen * (0.64 - tailCurlVal * 0.16)),
          tBase.z - 0.20 - Math.max(-0.06, tailCurlVal * 0.14 + sOff * 0.04)
        ),
        tBase
      );
      const pBot = pivotTailPt(
        new THREE.Vector3(
          0,
          Math.max(0.08, tBase.y - tLen * (0.90 - tailCurlVal * 0.18)),
          tBase.z - 0.24 - Math.max(-0.08, tailCurlVal * 0.20 + tipOff * 0.09)
        ),
        tBase
      );
      prims.push(
        {
          kind: 'capsule',
          a: tupleVec(tBase),
          b: tupleVec(pDock),
          startRadius: r0 * 0.72,
          midRadius: r0 * 0.78,
          endRadius: r1 * 0.92,
          curvature: 0.14,
          blendScale: 0.44,
          color: tCol,
          boneA: tailBones[0].index,
        },
        {
          kind: 'capsule',
          a: tupleVec(pDock),
          b: tupleVec(pMid),
          oval: [0.96, 1.16],
          startRadius: r1 * 0.92,
          midRadius: r1 * 1.38,
          endRadius: r1 * 1.24,
          curvature: 0.24,
          blendScale: 0.48,
          color: tCol,
          boneA: tailBones[1].index,
        },
        {
          kind: 'capsule',
          a: tupleVec(pMid),
          b: tupleVec(pLow),
          oval: [0.94, 1.12],
          startRadius: r1 * 1.24,
          midRadius: r1 * 1.08,
          endRadius: r1 * 0.72,
          curvature: 0.12,
          blendScale: 0.46,
          color: tCol,
          boneA: tailBones[2].index,
        },
        {
          kind: 'capsule',
          a: tupleVec(pLow),
          b: tupleVec(pBot),
          oval: [0.88, 1.05],
          startRadius: r1 * 0.68,
          midRadius: Math.max(0.016, r2 * 0.92),
          endRadius: Math.max(0.007, r2 * 0.24),
          curvature: 0.16,
          blendScale: 0.36,
          color: tCol,
          boneA: tailBones[2].index,
        }
      );
      // Flanking layered plume tip wisps for natural sculpted horse-tail silhouette from back & front views
      ([-1, 1] as const).forEach((side) => {
        const wispStart = pMid.clone().lerp(pLow, 0.35).add(new THREE.Vector3(side * r1 * 0.46, 0, 0.006));
        const wispEnd = pivotTailPt(
          new THREE.Vector3(
            side * r1 * 0.32,
            Math.max(0.09, tBase.y - tLen * (0.78 - tailCurlVal * 0.16)),
            pBot.z + 0.018
          ),
          tBase
        );
        prims.push({
          kind: 'capsule',
          a: tupleVec(wispStart),
          b: tupleVec(wispEnd),
          oval: [0.85, 1.05],
          startRadius: r1 * 0.48,
          midRadius: r1 * 0.38,
          endRadius: Math.max(0.006, r2 * 0.22),
          curvature: 0.12,
          blendScale: 0.34,
          color: tCol,
          boneA: tailBones[2].index,
        });
      });
    } else if (doc.tailStyle === 'catTail' && tailSplinePts && tailSplinePts.length === 6) {
      // Long graceful slender S-curved cat tail driven by curl, sCurve & tipCurl
      const catR = Math.min(0.038, Math.max(0.016, r0 * 0.58));
      const segs = tailSplinePts.length - 1;
      for (let i = 0; i < segs; i++) {
        const f0 = i / segs;
        const f1 = (i + 1) / segs;
        prims.push({
          kind: 'capsule',
          a: tupleVec(tailSplinePts[i]),
          b: tupleVec(tailSplinePts[i + 1]),
          startRadius: catR * (1 - f0 * 0.32),
          midRadius: catR * (1 - (f0 + f1) * 0.16),
          endRadius: catR * (1 - f1 * 0.32),
          curvature: 0.06,
          blendScale: 0.42,
          color: i === segs - 1 ? tipCol : tCol,
          boneA: tailBones[Math.min(2, Math.floor((i * 3) / segs))].index,
        });
      }
    } else if (doc.tailStyle === 'dogTail' && tailSplinePts && tailSplinePts.length === 5) {
      // Happy wagging dog tail driven by curl, sCurve & tipCurl
      const rads = [
        r0 * 0.72,
        THREE.MathUtils.lerp(r0 * 0.72, r1 * 0.85, 0.75),
        r1 * 0.85,
        THREE.MathUtils.lerp(r1 * 0.85, Math.max(0.015, r2 * 0.72), 0.6),
        Math.max(0.015, r2 * 0.72),
      ];
      for (let i = 0; i < 4; i++) {
        prims.push({
          kind: 'capsule',
          a: tupleVec(tailSplinePts[i]),
          b: tupleVec(tailSplinePts[i + 1]),
          startRadius: rads[i],
          midRadius: (rads[i] + rads[i + 1]) * 0.52,
          endRadius: rads[i + 1],
          curvature: 0.12,
          blendScale: 0.45,
          color: i === 3 ? tipCol : tCol,
          boneA: tailBones[Math.min(2, i)].index,
        });
      }
    } else if (doc.tailStyle === 'birdTail') {
      // 5 fanned layered tail feathers flaring gracefully out behind hips (or downward between legs when tailCurl < 0)
      const isDownFan = doc.tailCurl < 0;
      for (let f = -2; f <= 2; f++) {
        const ang = f * (isDownFan ? 0.18 : 0.22);
        const lift = isDownFan
          ? doc.tailCurl * 0.16 - (2 - Math.abs(f)) * 0.014
          : 0.06 + (2 - Math.abs(f)) * 0.025 + doc.tailCurl * 0.14;
        const backDist = isDownFan ? Math.cos(ang) * tLen * 0.45 : Math.cos(ang) * tLen * 0.75;
        const fTip = pivotTailPt(
          new THREE.Vector3(
            Math.sin(ang) * tLen * (isDownFan ? 0.55 : 0.72),
            tBase.y + lift,
            tBase.z - backDist
          ),
          tBase
        );
        prims.push({
          kind: 'capsule',
          a: tupleVec(tBase),
          b: tupleVec(fTip),
          oval: [1.35, 0.38],
          startRadius: 0.026,
          midRadius: 0.044,
          endRadius: 0.024,
          curvature: 0.22,
          blendScale: 0.26,
          color: Math.abs(f) === 2 ? tipCol : tCol,
          boneA: tailBones[1].index,
        });
      }
    } else {
      // Standard chained 3-segment spine for smooth, foxBrush, lionTail, dragonTail, fishTail, bulbTip, spiky, fluffy, fin
      const rA = THREE.MathUtils.lerp(r0, r1, 0.65);
      const rB = THREE.MathUtils.lerp(r1, r2, 0.65);
      const isFox = doc.tailStyle === 'foxBrush';
      const isLion = doc.tailStyle === 'lionTail';

      prims.push(
        {
          kind: 'capsule',
          a: tupleVec(tailBones[0].pos),
          b: tupleVec(tailBones[1].pos),
          startRadius: isLion ? r0 * 0.52 : r0,
          midRadius: isLion ? r0 * 0.45 : isFox ? r1 * 1.15 : (r0 + rA) * 0.5,
          endRadius: isLion ? r0 * 0.42 : isFox ? r1 * 1.25 : rA,
          curvature: isFox ? 0.35 : doc.tailProfile.curvature,
          blendScale: 0.72,
          color: tCol,
          boneA: tailBones[0].index,
          boneB: tailBones[1].index,
          boneLerp: 0.7,
        },
        {
          kind: 'capsule',
          a: tupleVec(tailBones[1].pos),
          b: tupleVec(tailBones[2].pos),
          startRadius: isLion ? r0 * 0.42 : isFox ? r1 * 1.25 : rA,
          midRadius: isLion ? r0 * 0.38 : isFox ? r1 * 1.32 : r1,
          endRadius: isLion ? r0 * 0.36 : isFox ? r1 * 0.95 : rB,
          curvature: isFox ? 0.3 : doc.tailProfile.curvature,
          blendScale: 0.65,
          color: tCol,
          boneA: tailBones[1].index,
          boneB: tailBones[2].index,
          boneLerp: 0.7,
        },
        {
          kind: 'capsule',
          a: tupleVec(tailBones[2].pos),
          b: tupleVec(tailBones[3].pos),
          startRadius: isLion ? r0 * 0.36 : isFox ? r1 * 0.95 : rB,
          midRadius: isFox ? r1 * 0.75 : (rB + r2) * 0.5,
          endRadius:
            doc.tailStyle === 'fluffy'
              ? r1 * 1.45
              : isFox
              ? Math.max(0.018, r2 * 0.75)
              : isLion
              ? r0 * 0.34
              : r2,
          curvature: doc.tailStyle === 'fluffy' ? 0.55 : doc.tailProfile.curvature,
          blendScale: 0.58,
          color: isFox ? tipCol : tCol,
          boneA: tailBones[2].index,
        }
      );

      const rotTailOffset = (ox: number, oy: number, oz: number): THREE.Vector3 => {
        if (Math.abs(tailPitchRad) < 1e-5) return new THREE.Vector3(ox, oy, oz);
        const c = Math.cos(tailPitchRad);
        const s = Math.sin(tailPitchRad);
        return new THREE.Vector3(ox, oy * c - oz * s, oy * s + oz * c);
      };

      if (doc.tailStyle === 'bulbTip' || isLion) {
        const tuftB = tailBones[3].pos.clone();
        const tuftTip = tuftB.clone().add(rotTailOffset(0, 0.04, -0.09));
        prims.push({
          kind: 'capsule',
          a: tupleVec(tuftB),
          b: tupleVec(tuftTip),
          startRadius: isLion ? r0 * 0.72 : r1 * 1.3,
          midRadius: isLion ? r0 * 0.92 : r1 * 1.45,
          endRadius: isLion ? 0.012 : r1 * 0.85,
          curvature: 0.35,
          blendScale: 0.42,
          color: tipCol,
          boneA: tailBones[2].index,
        });
      } else if (doc.tailStyle === 'spiky' || doc.tailStyle === 'dragonTail') {
        const cnt = doc.tailStyle === 'dragonTail' ? 4 : 3;
        for (let s = 0; s < cnt; s++) {
          const frac = (s + 0.45) / (cnt + 0.1);
          const idx = Math.min(2, Math.floor(frac * 3));
          const spBase = tailBones[idx].pos.clone().lerp(tailBones[idx + 1].pos, 0.5);
          const spTip = spBase.clone().add(rotTailOffset(0, 0.085, -0.025));
          prims.push({
            kind: 'capsule',
            a: tupleVec(spBase),
            b: tupleVec(spTip),
            oval: [0.55, 1.2],
            startRadius: 0.024,
            midRadius: 0.015,
            endRadius: 0.004,
            curvature: -0.2,
            blendScale: 0.25,
            color: tipCol,
            boneA: tailBones[idx].index,
          });
        }
        if (doc.tailStyle === 'dragonTail') {
          const arrowTip = tailBones[3].pos.clone().add(rotTailOffset(0, 0.03, -0.11));
          prims.push({
            kind: 'capsule',
            a: tupleVec(tailBones[3].pos),
            b: tupleVec(arrowTip),
            oval: [1.65, 0.45],
            startRadius: 0.045,
            midRadius: 0.062,
            endRadius: 0.008,
            curvature: -0.1,
            blendScale: 0.28,
            color: tipCol,
            boneA: tailBones[2].index,
          });
        }
      } else if (doc.tailStyle === 'fin' || doc.tailStyle === 'fishTail') {
        const lobes = doc.tailStyle === 'fishTail' ? [-1, 1] : [0];
        lobes.forEach((lobe) => {
          const lobeEnd = tailBones[3].pos
            .clone()
            .add(rotTailOffset(lobe * 0.02, 0.075 * (lobe === 0 ? 1 : lobe), -0.14));
          prims.push({
            kind: 'capsule',
            a: tupleVec(tailBones[3].pos),
            b: tupleVec(lobeEnd),
            oval: [0.32, 1.55],
            startRadius: 0.022,
            midRadius: 0.078,
            endRadius: 0.014,
            curvature: 0.25,
            blendScale: 0.34,
            color: tipCol,
            boneA: tailBones[2].index,
          });
        });
      }
    }
  }

  // ---- EARS ----
  if (doc.earStyle !== 'none') {
    const eCol = hexToRgbTuple(doc.earColor);

    ([-1, 1] as const).forEach((side) => {
      const earPlace = computeEarSidePlacement(doc.earStyle, side, doc, ext, headCenterY, headTopY);
      // All sculpted pinna/antenna ears (including human & round) attach directly to headB.bone in Step 4d.
      // Add only a compact tucked SDF ear-socket root blend inside the skull so bases join cleanly.
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(earPlace.socketPt),
        b: earPlace.socketRadii,
        startRadius: 0.02,
        midRadius: 0.02,
        endRadius: 0.02,
        curvature: 0,
        blendScale: 0.26,
        color: doc.earStyle === 'antennae' ? hexToRgbTuple(doc.head.color) : eCol,
        boneA: headB.index,
        seamZone: 88,
      });
    });
  }

  // ---- HORNS ----
  if (doc.hornCount > 0) {
    const hCol = hexToRgbTuple(doc.hornColor);
    const hLen = doc.hornLength;
    const hRad = doc.hornThickness;
    const addHorn = (side: number, zOff: number, scaleMult = 1) => {
      const base = new THREE.Vector3(
        side * doc.head.endRadius * 0.55,
        headTopY + doc.head.endRadius * 0.55,
        doc.headForwardTilt + zOff
      );
      const pts: THREE.Vector3[] = [base];
      const segs = 3;
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        if (doc.hornStyle === 'straight') {
          pts.push(base.clone().add(new THREE.Vector3(side * 0.04 * t, hLen * scaleMult * t, 0.02 * t)));
        } else if (doc.hornStyle === 'curvedBack') {
          pts.push(
            base.clone().add(
              new THREE.Vector3(
                side * 0.06 * t,
                hLen * scaleMult * (t - 0.25 * t * t),
                -hLen * scaleMult * 0.55 * t * t
              )
            )
          );
        } else if (doc.hornStyle === 'ramSpiral') {
          const ang = t * Math.PI * 1.35;
          pts.push(
            base.clone().add(
              new THREE.Vector3(
                side * (0.06 + 0.08 * Math.sin(ang * 0.8)),
                hLen * scaleMult * 0.45 * Math.sin(ang),
                -hLen * scaleMult * 0.48 * (1 - Math.cos(ang))
              )
            )
          );
        } else if (doc.hornStyle === 'devilSweep') {
          pts.push(
            base.clone().add(
              new THREE.Vector3(
                side * (0.09 * Math.sin(t * Math.PI * 0.6)),
                hLen * scaleMult * t,
                0.08 * Math.sin(t * Math.PI)
              )
            )
          );
        } else {
          pts.push(
            base.clone().add(
              new THREE.Vector3(side * 0.14 * t, hLen * scaleMult * (0.85 * t + 0.15 * t * t), -0.05 * t)
            )
          );
        }
      }
      for (let i = 0; i < segs; i++) {
        const f0 = i / segs;
        const f1 = (i + 1) / segs;
        prims.push({
          kind: 'capsule',
          a: tupleVec(pts[i]),
          b: tupleVec(pts[i + 1]),
          startRadius: hRad * scaleMult * (1 - f0 * 0.72),
          midRadius: hRad * scaleMult * (1 - ((f0 + f1) * 0.5) * 0.75),
          endRadius: Math.max(0.004, hRad * scaleMult * (1 - f1 * 0.85)),
          curvature: -0.05,
          blendScale: 0.36,
          color: hCol,
          boneA: headB.index,
        });
      }
      if (doc.hornStyle === 'antler') {
        const branchStart = pts[1];
        const branchTip = branchStart.clone().add(new THREE.Vector3(side * 0.05, hLen * 0.42, 0.07));
        prims.push({
          kind: 'capsule',
          a: tupleVec(branchStart),
          b: tupleVec(branchTip),
          startRadius: hRad * 0.52,
          midRadius: hRad * 0.34,
          endRadius: 0.005,
          curvature: 0,
          blendScale: 0.22,
          color: hCol,
          boneA: headB.index,
        });
      }
    };

    if (doc.hornCount === 1) {
      addHorn(0, 0.06, 1.05);
    } else if (doc.hornCount === 2) {
      addHorn(1, 0.02, 1.0);
      addHorn(-1, 0.02, 1.0);
    } else {
      addHorn(1, 0.035, 1.0);
      addHorn(-1, 0.035, 1.0);
      addHorn(1.2, -0.065, 0.68);
      addHorn(-1.2, -0.065, 0.68);
    }
  }

  // Hair is now built purely as a layered transformable head attachment after polygonization (never fused into the skull SDF).

  // ---- WINGS (Dragon, Bat, Rounded Bird, Soaring Eagle, Long Crane, Angel, Fairy & Butterfly) ----
  if (doc.wingStyle !== 'none') {
    const wCol = hexToRgbTuple(doc.wingColor);
    const wTipCol = hexToRgbTuple(ext.wingTipColor);
    const span = doc.wingSpan;
    const tilt = doc.wingTilt;
    const fold = ext.wingFold;
    const openFrac = 1 - fold * 0.65;

    ([-1, 1] as const).forEach((side) => {
      const wRoot = new THREE.Vector3(side * 0.075, shoulderY - 0.04, -doc.torso.midRadius * 0.72);

      if (doc.wingStyle === 'fairy' || doc.wingStyle === 'fairyButterfly') {
        // Dual upper & lower petal lobes per side
        const upperMid = wRoot.clone().add(
          new THREE.Vector3(side * span * 0.48 * openFrac, span * (0.28 + tilt * 0.2), -span * 0.22)
        );
        const lowerMid = wRoot.clone().add(
          new THREE.Vector3(side * span * 0.34 * openFrac, -span * 0.14, -span * 0.24)
        );
        prims.push(
          {
            kind: 'capsule',
            a: tupleVec(wRoot),
            b: tupleVec(upperMid),
            oval: [1.15, 0.26],
            startRadius: 0.045,
            midRadius: span * 0.22,
            endRadius: span * 0.14,
            curvature: 0.32,
            blendScale: 0.32,
            color: wCol,
            boneA: chestB.index,
          },
          {
            kind: 'capsule',
            a: tupleVec(wRoot),
            b: tupleVec(lowerMid),
            oval: [1.1, 0.24],
            startRadius: 0.036,
            midRadius: span * 0.15,
            endRadius: span * 0.095,
            curvature: 0.28,
            blendScale: 0.32,
            color: doc.wingStyle === 'fairyButterfly' ? wTipCol : wCol,
            boneA: chestB.index,
          }
        );
      } else if (doc.wingStyle === 'birdRound') {
        // Plump cupped rounded songbird/owl wings
        const wElbow = wRoot.clone().add(
          new THREE.Vector3(side * span * 0.32 * openFrac, -span * 0.04 + tilt * 0.15, -span * 0.2 * (0.6 + fold))
        );
        const wTip = wElbow.clone().add(
          new THREE.Vector3(side * span * 0.36 * openFrac, -span * 0.16, -span * 0.14)
        );
        prims.push(
          {
            kind: 'capsule',
            a: tupleVec(wRoot),
            b: tupleVec(wElbow),
            oval: [0.9, 0.44],
            startRadius: 0.046,
            midRadius: span * 0.14,
            endRadius: span * 0.12,
            curvature: 0.25,
            blendScale: 0.42,
            color: wCol,
            boneA: chestB.index,
          },
          {
            kind: 'capsule',
            a: tupleVec(wElbow),
            b: tupleVec(wTip),
            oval: [0.95, 0.38],
            startRadius: span * 0.12,
            midRadius: span * 0.1,
            endRadius: 0.032,
            curvature: 0.2,
            blendScale: 0.36,
            color: wTipCol,
            boneA: chestB.index,
          }
        );
      } else {
        // Soaring Bird, Long Crane, Angel Feather, Bat, or Dragon wings
        const isLong = doc.wingStyle === 'birdLong';
        const isSoaring = doc.wingStyle === 'birdSoaring' || doc.wingStyle === 'angelFeather';
        const isDragon = doc.wingStyle === 'dragon';
        const multLen = isLong ? 1.24 : 1.0;

        const wElbow = wRoot.clone().add(
          new THREE.Vector3(
            side * span * 0.42 * openFrac * multLen,
            span * (0.28 + tilt * 0.32),
            -span * (0.22 + fold * 0.25)
          )
        );
        const wTip = wElbow.clone().add(
          new THREE.Vector3(
            side * span * 0.56 * openFrac * multLen,
            span * (0.1 + tilt * 0.24 - (isLong ? 0.12 : 0)),
            -span * (0.18 + fold * 0.2)
          )
        );

        prims.push(
          {
            kind: 'capsule',
            a: tupleVec(wRoot),
            b: tupleVec(wElbow),
            oval: [1.0, 0.42],
            startRadius: 0.036,
            midRadius: 0.048,
            endRadius: 0.04,
            curvature: 0.1,
            blendScale: 0.42,
            color: wCol,
            boneA: chestB.index,
          },
          {
            kind: 'capsule',
            a: tupleVec(wElbow),
            b: tupleVec(wTip),
            oval: [1.0, 0.34],
            startRadius: 0.04,
            midRadius: 0.034,
            endRadius: 0.008,
            curvature: 0,
            blendScale: 0.36,
            color: wCol,
            boneA: chestB.index,
          }
        );

        if (isDragon) {
          // Dragon shoulder horn spur
          const spurTip = wElbow.clone().add(new THREE.Vector3(0, 0.08, 0.05));
          prims.push({
            kind: 'capsule',
            a: tupleVec(wElbow),
            b: tupleVec(spurTip),
            startRadius: 0.022,
            midRadius: 0.014,
            endRadius: 0.004,
            curvature: -0.1,
            blendScale: 0.24,
            color: tipCol,
            boneA: chestB.index,
          });
        }

        const bladeCount = isSoaring ? 4 : 3;
        for (let b = 0; b < bladeCount; b++) {
          const f = (b + 0.5) / (bladeCount + 0.3);
          const bStart = wElbow.clone().lerp(wTip, f * 0.88);
          const bEnd = bStart.clone().add(
            new THREE.Vector3(
              side * span * 0.06 * openFrac,
              -span * (isLong ? 0.26 : 0.36) * (1 - f * 0.35),
              -0.025
            )
          );
          prims.push({
            kind: 'capsule',
            a: tupleVec(bStart),
            b: tupleVec(bEnd),
            oval: [1.35, 0.28],
            startRadius: 0.042,
            midRadius: 0.048,
            endRadius: 0.012,
            curvature: 0.22,
            blendScale: 0.32,
            color: b >= bladeCount - 1 ? wTipCol : wCol,
            boneA: chestB.index,
          });
        }
      }
    });
  }

  // ---- WHISKERS ----
  if (doc.whiskerPairs > 0) {
    const whCol = hexToRgbTuple(doc.whiskerColor);
    const wLen = doc.whiskerLength;
    const anchorZ = hasMuzzle
      ? muzzleStartPt.z + muzzleCfg.length * 0.55
      : doc.headForwardTilt + doc.head.midRadius * 0.62;
    const anchorY = hasMuzzle ? muzzleStartPt.y - 0.01 : headCenterY - 0.035;
    const anchorX = hasMuzzle ? muzzleCfg.segments[3].rx * 0.85 : doc.head.midRadius * 0.72;

    for (let p = 0; p < doc.whiskerPairs; p++) {
      const yOff = (p - (doc.whiskerPairs - 1) * 0.5) * 0.022;
      const tiltDroop = doc.whiskerDroop * (0.04 + p * 0.015);
      ([-1, 1] as const).forEach((side) => {
        const wBase = new THREE.Vector3(side * anchorX, anchorY + yOff, anchorZ);
        const wEnd = wBase.clone().add(new THREE.Vector3(side * wLen, -tiltDroop, -0.02));
        prims.push({
          kind: 'capsule',
          a: tupleVec(wBase),
          b: tupleVec(wEnd),
          startRadius: 0.0085,
          midRadius: 0.0065,
          endRadius: 0.003,
          curvature: 0,
          blendScale: 0.16,
          color: whCol,
          boneA: headB.index,
        });
      });
    }
  }

  // Optional gentle SDF dimple under open mouths so the cavity looks truly carved into the surface
  const isOpenMouth =
    doc.mouthStyle === 'openSmile' ||
    doc.mouthStyle === 'openSurprised' ||
    doc.mouthStyle === 'openWorried' ||
    doc.mouthStyle === 'openGrin';
  const leftMPre = ext.mouthSideConfig.left;
  const rightMPre = ext.mouthSideConfig.right;
  const activeMouthPreCount = (leftMPre.enabled ? 1 : 0) + (rightMPre.enabled ? 1 : 0);
  const avgMouthPreOffsetY =
    activeMouthPreCount === 2
      ? (leftMPre.offsetY + rightMPre.offsetY) * 0.5
      : leftMPre.enabled
        ? leftMPre.offsetY
        : rightMPre.enabled
          ? rightMPre.offsetY
          : ext.mouthOffsetY;
  const avgMouthPreSize =
    activeMouthPreCount === 2
      ? (leftMPre.size + rightMPre.size) * 0.5
      : leftMPre.enabled
        ? leftMPre.size
        : rightMPre.enabled
          ? rightMPre.size
          : doc.mouthSize;
  const avgMouthPreWidth =
    activeMouthPreCount === 2
      ? (leftMPre.widthScale + rightMPre.widthScale) * 0.5
      : leftMPre.enabled
        ? leftMPre.widthScale
        : rightMPre.enabled
          ? rightMPre.widthScale
          : ext.mouthWidthScale;
  const avgMouthPreOpen =
    activeMouthPreCount === 2
      ? (leftMPre.openAmount + rightMPre.openAmount) * 0.5
      : leftMPre.enabled
        ? leftMPre.openAmount
        : rightMPre.enabled
          ? rightMPre.openAmount
          : ext.mouthOpenAmount;

  const mouthEndRyEff = isHorseMuzzle
    ? Math.min(0.068, muzzleCfg.segments[4].ry)
    : muzzleCfg.segments[4].ry;
  const baseHeadDepthZ = doc.headForwardTilt + doc.head.midRadius * (doc.head.squashZ ?? 1);
  const tipSkinPad = hasMuzzle ? Math.max(0.14, mouthEndRyEff + 0.12) : 0.14;
  const mouthAnchorY =
    (hasMuzzle ? muzzleEndPt.y - mouthEndRyEff * 0.42 : headCenterY - doc.head.midRadius * 0.34) +
    avgMouthPreOffsetY;
  const mouthAnchorZ =
    hasMuzzle ? muzzleEndPt.z + mouthEndRyEff * 0.55 : baseHeadDepthZ * 0.92;

  // Contour-following hourglass Belly Patch extension (chest -> tapers through neck -> widens under chin/muzzle, stopping below mouth)
  const bellyTopReach = THREE.MathUtils.clamp(doc.bellyPatchTopReach ?? 0, 0, 1);
  if (doc.bellyPatchEnabled && bellyTopReach > 0.02) {
    const bellyCol = hexToRgbTuple(doc.bellyColor);
    const bellyRx = doc.belly.midRadius * (doc.belly.squashX ?? 1.12);
    const bellyRz = doc.belly.midRadius * (doc.belly.squashZ ?? 0.92);
    const torsoRx = doc.torso.midRadius * (doc.torso.squashX ?? 1.24);
    const torsoRz = doc.torso.midRadius * (doc.torso.squashZ ?? 0.86);
    const neckRx = doc.neck.midRadius * (doc.neck.squashX ?? 1.0);
    const neckRz = doc.neck.midRadius * (doc.neck.squashZ ?? 1.0);
    const headRx = doc.head.midRadius * (doc.head.squashX ?? 1.0);
    const headRz = doc.head.midRadius * (doc.head.squashZ ?? 1.04);
    const jawRx = jawProf.midRadius * (jawProf.squashX ?? 0.94);
    const jawRz = jawProf.midRadius * (jawProf.squashZ ?? 0.96);
    const muzzleMaxRx = hasMuzzle
      ? Math.max(muzzleCfg.segments[1].rx, muzzleCfg.segments[3].rx, muzzleCfg.segments[4].rx)
      : 0;
    const lowerFaceRx = hasMuzzle
      ? Math.max(muzzleMaxRx * 1.04, jawRx * 0.88, headRx * 0.72)
      : Math.max(jawRx * 0.92, headRx * 0.74);

    const mouthStopMargin = isOpenMouth
      ? Math.max(0.018, 0.028 * avgMouthPreSize * avgMouthPreOpen)
      : Math.max(0.01, 0.014 * avgMouthPreSize);
    const mouthStopY = mouthAnchorY - mouthStopMargin;

    interface PatchNode {
      u: number;
      y: number;
      z: number;
      rx: number;
      rz: number;
      boneA: number;
      boneB: number;
    }

    const bellyNodeRz = Math.max(0.045, bellyRz * 0.54);
    const chestNodeRz = Math.max(0.04, torsoRz * 0.54);
    const neckBaseRz = Math.max(0.036, neckRz * 0.52);
    const neckTopRz = Math.max(0.036, neckRz * 0.52);
    const chinRz = Math.max(0.046, jawRz * 0.66, neckRz * 0.58);
    const muzzleUnderRz = hasMuzzle
      ? Math.max(0.056, muzzleCfg.length * 0.62)
      : Math.max(0.05, headRz * 0.62);

    const chinY = Math.min(headBotY - jawProf.length * 0.14, mouthStopY - 0.03);
    const upperTargetY = Math.max(chinY + 0.012, mouthStopY - 0.014);

    const nodes: PatchNode[] = [
      {
        u: 0.0,
        y: (spineBaseY + chestY) * 0.52,
        z: bellyRz * 0.84 - bellyNodeRz * 0.35,
        rx: bellyRx * 0.74 * bellyPatchWidthScale,
        rz: bellyNodeRz,
        boneA: spineB.index,
        boneB: chestB.index,
      },
      {
        u: 0.24,
        y: chestY + doc.torso.length * 0.34,
        z: torsoRz * 0.86 - chestNodeRz * 0.35,
        rx: Math.min(bellyRx * 0.64, torsoRx * 0.56) * bellyPatchWidthScale,
        rz: chestNodeRz,
        boneA: chestB.index,
        boneB: neckB.index,
      },
      {
        u: 0.42,
        y: THREE.MathUtils.clamp(neckBoneY + 0.005, chestY + doc.torso.length * 0.34, chinY),
        z: doc.headForwardTilt * 0.32 + neckRz * 0.88 - neckBaseRz * 0.35,
        rx: neckRx * 0.72 * bellyPatchWidthScale,
        rz: neckBaseRz,
        boneA: neckB.index,
        boneB: neckB.index,
      },
      {
        u: 0.64,
        y: THREE.MathUtils.clamp(neckTopY, THREE.MathUtils.clamp(neckBoneY + 0.005, chestY + doc.torso.length * 0.34, chinY), chinY),
        z: doc.headForwardTilt * 0.78 + neckRz * 0.88 - neckTopRz * 0.35,
        rx: neckRx * 0.68 * bellyPatchWidthScale,
        rz: neckTopRz,
        boneA: neckB.index,
        boneB: headB.index,
      },
      {
        u: 0.8,
        y: chinY,
        z: jawEndZ + jawRz * 0.38,
        rx: Math.max(neckRx * 0.86, lowerFaceRx * 0.78) * bellyPatchWidthScale,
        rz: chinRz,
        boneA: headB.index,
        boneB: headB.index,
      },
      {
        u: 1.0,
        y: upperTargetY,
        z: hasMuzzle ? muzzleEndPt.z - muzzleUnderRz * 0.22 : mouthAnchorZ - muzzleUnderRz * 0.28,
        rx: Math.max(neckRx * 0.96, lowerFaceRx * 0.96) * bellyPatchWidthScale,
        rz: muzzleUnderRz,
        boneA: headB.index,
        boneB: headB.index,
      },
    ];

    const clipBlendT = THREE.MathUtils.smoothstep(bellyTopReach, 0.74, 1.0);
    const muzzleClipSlopeZ = hasMuzzle
      ? THREE.MathUtils.clamp(muzzleDir.y / Math.max(0.28, muzzleDir.z), -0.35, 0.35)
      : 0;
    const effClipMaxY =
      bellyTopReach > 0.74
        ? THREE.MathUtils.lerp(chinY + 0.015, mouthStopY, clipBlendT)
        : undefined;

    for (let i = 0; i < nodes.length - 1; i++) {
      const nA = nodes[i];
      const nB = nodes[i + 1];
      if (bellyTopReach <= nA.u) break;
      const frac = THREE.MathUtils.clamp((bellyTopReach - nA.u) / Math.max(0.01, nB.u - nA.u), 0, 1);
      const endY = THREE.MathUtils.lerp(nA.y, nB.y, frac);
      const endZ = THREE.MathUtils.lerp(nA.z, nB.z, frac);
      const endRx = THREE.MathUtils.lerp(nA.rx, nB.rx, frac);
      const endRz = THREE.MathUtils.lerp(nA.rz, nB.rz, frac);
      const avgRx = Math.max(0.015, (nA.rx + endRx) * 0.5);
      const avgRz = Math.max(0.015, (nA.rz + endRz) * 0.5);
      prims.push({
        kind: 'capsule',
        colorOnly: true,
        a: [0, nA.y, nA.z],
        b: [0, endY, endZ],
        oval: [1.0, THREE.MathUtils.clamp(avgRz / avgRx, 0.35, 1.8)],
        startRadius: nA.rx,
        midRadius: avgRx,
        endRadius: endRx,
        curvature: i === 0 ? -0.06 : i >= 3 ? 0.06 : 0,
        blendScale: 0.42,
        color: bellyCol,
        boneA: nA.boneA,
        boneB: nB.boneB,
        boneLerp: 0.5,
        partKey: 'belly',
        seamZone: 90,
        paintClipMaxY: effClipMaxY,
        paintClipRefZ: mouthAnchorZ,
        paintClipSlopeZ: muzzleClipSlopeZ,
      });
    }
  }

  let cachedMouthSurfHit: { point: THREE.Vector3; normal: THREE.Vector3 } | null = null;
  if (isOpenMouth && ext.beakStyle === 'none' && activeMouthPreCount > 0) {
    const preMouthEval = new SdfFieldEvaluator(prims, doc.blendSmoothness);
    const mouthDir = new THREE.Vector3(0, -0.08, 1).normalize();
    const preRayOrigin = new THREE.Vector3(0, mouthAnchorY, mouthAnchorZ + tipSkinPad);
    cachedMouthSurfHit = preMouthEval.projectPointToSurface(preRayOrigin, mouthDir, 24);

    if (ext.mouthRecessEnabled && !ext.mouthRecess.enabled) {
      const ms = avgMouthPreSize;
      const mw = 0.048 * ms * avgMouthPreWidth;
      const mh = 0.038 * ms * avgMouthPreOpen;
      const dimplePt = cachedMouthSurfHit.point
        .clone()
        .addScaledVector(cachedMouthSurfHit.normal, -0.004);
      prims.push({
        kind: 'ellipsoid',
        op: 'sub',
        a: [dimplePt.x, dimplePt.y, dimplePt.z],
        b: [mw * 0.92, mh * 0.88, 0.026],
        startRadius: 0.02,
        midRadius: 0.02,
        endRadius: 0.02,
        curvature: 0,
        blendScale: 0.12,
        color: [0, 0, 0],
        boneA: headB.index,
      });
    }
  }

  // Tag any remaining tail/ear/horn/wing/whisker primitives that didn't explicitly set partKey or seamZone
  const tailStartIdx = prims.findIndex((p) => tailBones.some((tb) => tb.index === p.boneA));
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    if (p.op === 'sub' || p.partKey || p.seamZone !== undefined) continue;
    if (tailStartIdx >= 0 && tailBones.some((tb) => tb.index === p.boneA)) {
      p.partKey = 'tail';
    } else if (p.boneA === headB.index) {
      // Ears, horns, or whiskers (all have boneA === headB.index and were added after muzzle)
      p.seamZone = 17;
    } else if (p.boneA === chestB.index) {
      // Wings
      p.seamZone = 19;
    }
  }

  // 4. Evaluate SDF & Polygonize Seamless Clay Mesh via Marching Cubes
  const evaluator = new SdfFieldEvaluator(prims, doc.blendSmoothness);
  const isFeatherCoat = ext.surfaceCoat.mode.startsWith('feathers');
  const isFurCoat = ext.surfaceCoat.mode.startsWith('fur');
  const needPartMasks = includeEditorGuides || isFurCoat || isFeatherCoat;
  const mcResult = polygonizeSdfToGeometry(evaluator, bones.length, resolution, needPartMasks);
  if (!doc.sculptData?.enabled) {
    refineHeadRegionOnSdf(mcResult, evaluator, bones.length, {
      headBoneIndex: headB.index,
      neckBoneIndex: neckB.index,
      minY: neckTopY - 0.05,
      frontMinY: hasMuzzle ? Math.min(headBotY - 0.05, muzzleEndPt.y - 0.14) : headBotY - 0.04,
      frontMinZ: doc.headForwardTilt - 0.02,
      passes: resolution < 58 ? 2 : 1,
      snapBaseVertices: true,
    });
  }
  if (doc.sculptData && doc.sculptData.enabled) {
    applyMonsterSculptData(mcResult.geometry, doc.sculptData, resolution);
    if (doc.sculptData.boneOffsets && doc.sculptData.boneOffsets.length > 0) {
      const offsetMap = new Map(doc.sculptData.boneOffsets.map((o) => [o.boneName, o.delta]));
      root.updateMatrixWorld(true);
      const targetWorldByBone = new Map<THREE.Bone, THREE.Vector3>();
      for (const bone of bones) {
        if (bone.name === 'Hips') continue;
        const d = offsetMap.get(bone.name);
        if (d) {
          const wp = new THREE.Vector3();
          bone.getWorldPosition(wp);
          wp.x += d[0];
          wp.y += d[1];
          wp.z += d[2];
          targetWorldByBone.set(bone, wp);
        }
      }
      for (const bone of bones) {
        const targetWp = targetWorldByBone.get(bone);
        if (targetWp && bone.parent) {
          bone.parent.updateMatrixWorld(true);
          bone.position.copy(bone.parent.worldToLocal(targetWp.clone()));
        }
      }
    }
  }

  // Volume-preserving Taubin surface smoothing to eliminate low-res faceted angles along cheeks, neck and limbs
  const meshSmoothPasses = Math.round(ext.meshSmoothness * 5);
  if (meshSmoothPasses > 0 && mcResult.geometry.index) {
    const sPos = mcResult.geometry.attributes.position as THREE.BufferAttribute;
    const sIdx = mcResult.geometry.index.array;
    const vCnt = sPos.count;
    const posArr = sPos.array as Float32Array;
    const accum = new Float32Array(vCnt * 3);
    const counts = new Uint16Array(vCnt);
    const footSoleMaxY = Math.max(0.006, doc.footScale * 0.012);

    const runStep = (factor: number) => {
      accum.fill(0);
      counts.fill(0);
      for (let t = 0; t < sIdx.length; t += 3) {
        const i0 = sIdx[t];
        const i1 = sIdx[t + 1];
        const i2 = sIdx[t + 2];
        accum[i0 * 3] += posArr[i1 * 3] + posArr[i2 * 3];
        accum[i0 * 3 + 1] += posArr[i1 * 3 + 1] + posArr[i2 * 3 + 1];
        accum[i0 * 3 + 2] += posArr[i1 * 3 + 2] + posArr[i2 * 3 + 2];
        counts[i0] += 2;
        accum[i1 * 3] += posArr[i0 * 3] + posArr[i2 * 3];
        accum[i1 * 3 + 1] += posArr[i0 * 3 + 1] + posArr[i2 * 3 + 1];
        accum[i1 * 3 + 2] += posArr[i0 * 3 + 2] + posArr[i2 * 3 + 2];
        counts[i1] += 2;
        accum[i2 * 3] += posArr[i0 * 3] + posArr[i1 * 3];
        accum[i2 * 3 + 1] += posArr[i0 * 3 + 1] + posArr[i1 * 3 + 1];
        accum[i2 * 3 + 2] += posArr[i0 * 3 + 2] + posArr[i1 * 3 + 2];
        counts[i2] += 2;
      }
      for (let vi = 0; vi < vCnt; vi++) {
        const c = counts[vi];
        if (c === 0) continue;
        const i3 = vi * 3;
        if (posArr[i3 + 1] < footSoleMaxY) continue;
        const inv = 1 / c;
        posArr[i3] += (accum[i3] * inv - posArr[i3]) * factor;
        posArr[i3 + 1] += (accum[i3 + 1] * inv - posArr[i3 + 1]) * factor;
        posArr[i3 + 2] += (accum[i3 + 2] * inv - posArr[i3 + 2]) * factor;
      }
    };

    for (let p = 0; p < meshSmoothPasses; p++) {
      runStep(0.50);
      runStep(-0.52);
    }
    sPos.needsUpdate = true;
    mcResult.geometry.computeVertexNormals();
  }

  const excludedCoatBones = new Set<number>([
    lFootB.index,
    rFootB.index,
    ...(doc.handStyle === 'birdWing'
      ? (isFeatherCoat || isFurCoat ? [] : [lHandB.index, rHandB.index])
      : doc.handStyle === 'hoof' || doc.handStyle.startsWith('fingers')
        ? [lHandB.index, rHandB.index]
        : []),
  ]);

  // 4.0b Whole-Head Lower Width + Curved-Rectangle Sculpt + Facial Plane Relief (Eye Sockets, Soft Nasolabial Cheek Valley, Cheek Fullness, Mouth Dimension, Brow Plane)
  // Smooth C2 deformation across the entire head so broadening/squaring the lower cheeks flows gently up through mid/upper head with zero seam or bump.
  const headBottomEdgeY = Math.min(
    headBotY - doc.head.startRadius * 0.94,
    jawEndY - jawProf.endRadius * 0.88
  );
  const headCrownTopY = Math.max(
    headTopY + doc.head.endRadius * 0.92,
    crownEndY + crownProf.endRadius * 0.88
  );
  const headSpanY = Math.max(0.14, headCrownTopY - headBottomEdgeY);
  const headRxRef = Math.max(0.08, doc.head.midRadius * (doc.head.squashX ?? 1));
  const headRzRef = Math.max(0.08, doc.head.midRadius * (doc.head.squashZ ?? 1.04));
  const headRadiusRef = Math.max(0.08, doc.head.midRadius);
  const headCenterZRef = doc.headForwardTilt;

  const hasHeadShapeDeform =
    Math.abs(ext.faceLowerWidth) > 0.005 ||
    ext.faceLowerSquareness > 0.005 ||
    Math.abs(ext.faceChinFlatten) > 0.005;
  const hasFacialPlaneRelief =
    !hasMuzzle &&
    ext.beakStyle === 'none' &&
    (ext.faceEyeSocketDepth > 0.005 ||
      ext.faceCheekRecessDepth > 0.005 ||
      ext.faceCheekFullness > 0.005 ||
      ext.faceMouthDimension > 0.005 ||
      ext.faceBrowSoftness > 0.005);
  const hasHeadVertexSculpt = hasHeadShapeDeform || hasFacialPlaneRelief;

  const eyeCenterYRef = headCenterY + ext.eyeSideConfig.left.height;
  const eyeSpacingRef = Math.max(0.03, ext.eyeSideConfig.left.spacing);
  const noseBaseYRef = headCenterY - 0.015 + ext.noseOffsetY - 0.014;
  const mouthCenterYRef = mouthAnchorY;

  const evalHeadShapeDeform = (
    px: number,
    py: number,
    pz: number,
    out: THREE.Vector3
  ): THREE.Vector3 => {
    out.set(0, 0, 0);
    if (!hasHeadShapeDeform) return out;

    const v = THREE.MathUtils.clamp((py - headBottomEdgeY) / headSpanY, 0, 1);
    const absX = Math.abs(px);
    const signX = absX < 1e-6 ? 0 : px > 0 ? 1 : -1;
    const relZ = pz - headCenterZRef;
    // Protect protruding muzzles/snouts from cheek-width or chin-flatten distortion so slider edits stay angular-free
    const muzzleDeformGuard =
      hasMuzzle && muzzleCfg.length > 0.10
        ? 1 - THREE.MathUtils.smoothstep(relZ, headRzRef * 0.16, headRzRef * 0.62)
        : 1.0;

    // 1. Lower Face Width (Narrow <-> Wide): C2 monotonic flow from wide lower cheeks up into temples/crown
    if (Math.abs(ext.faceLowerWidth) > 0.005 && muzzleDeformGuard > 1e-4) {
      const lw = ext.faceLowerWidth * muzzleDeformGuard;
      const flowEnv = Math.pow(1 - THREE.MathUtils.smoothstep(v, 0.06, 0.98), 1.18);
      out.x += px * (lw * 0.40 * flowEnv);

      // Gentle 3D cheek volume on outer lower cheeks so front & 3/4 views stay lush and rounded
      const cheekSideMask = THREE.MathUtils.smoothstep(absX / headRxRef, 0.22, 0.85);
      const cheekZVert =
        THREE.MathUtils.smoothstep(v, 0.08, 0.26) *
        (1 - THREE.MathUtils.smoothstep(v, 0.48, 0.82));
      const frontCheekEnv = THREE.MathUtils.smoothstep(relZ, -headRzRef * 0.15, headRzRef * 0.65);
      out.z += headRzRef * (0.042 * lw * cheekSideMask * cheekZVert * frontCheekEnv);
    }

    // 2. Lower Face Curved-Rectangle Shaping (Oval <-> Curved Rect): soft bottom-heavy squircle fullness, zero sharp corners
    if (ext.faceLowerSquareness > 0.005 && muzzleDeformGuard > 1e-4) {
      const sq = ext.faceLowerSquareness * muzzleDeformGuard;
      const jawPivotY = headBottomEdgeY + headSpanY * 0.48;
      const nyLow = Math.max(0, (jawPivotY - py) / (headSpanY * 0.48));
      const ax = Math.min(1.4, absX / headRxRef);
      const ay = Math.min(1.4, nyLow);
      const r2 = ax * ax + ay * ay;
      const rSq = Math.sqrt(r2);

      // Broad silky superellipse 45-degree jaw-corner fullness (zero corner pinch)
      const diagLobe = (2.0 * ax * ay) / (r2 + 0.30);
      const radialShell =
        THREE.MathUtils.smoothstep(rSq, 0.22, 0.68) *
        (1 - THREE.MathUtils.smoothstep(rSq, 1.55, 2.35));
      const zWrapEnv = THREE.MathUtils.smoothstep(relZ, -headRzRef * 0.95, -headRzRef * 0.05);

      // Smooth curved-rectangle sidewall fullness linking temples gently down into the rounded jaw corners
      const sideWallVert =
        THREE.MathUtils.smoothstep(v, 0.08, 0.34) *
        (1 - THREE.MathUtils.smoothstep(v, 0.64, 0.96));
      out.x += px * (sq * 0.105 * sideWallVert * zWrapEnv);

      const cornerFill = sq * diagLobe * radialShell * zWrapEnv;
      out.x += signX * headRxRef * (0.105 * cornerFill);
      const chinBottomGuard = THREE.MathUtils.smoothstep(v, 0.10, 0.30);
      out.y -= headSpanY * (0.014 * cornerFill * chinBottomGuard);

      const frontCornerEnv = THREE.MathUtils.smoothstep(relZ, headRzRef * 0.05, headRzRef * 0.68);
      out.z += headRzRef * (0.028 * sq * diagLobe * radialShell * frontCornerEnv);
    }

    // 3. Chin / Base Flatness: monotone circle-to-squircle bottom blend -> horizontal base with soft rounded square corners
    if (Math.abs(ext.faceChinFlatten) > 0.005 && muzzleDeformGuard > 1e-4) {
      const cf = ext.faceChinFlatten * muzzleDeformGuard * (isHorseMuzzle ? 0.35 : 1.0);
      const cx = absX / headRxRef;
      const cz = Math.abs(relZ) / (headRzRef * 1.12);
      const rH = Math.sqrt(cx * cx + cz * cz);
      const r = Math.min(1.0, rH);

      // Sphere bottom depth vs p=4.6 squircle bottom depth (monotonically convex — zero W-dip)
      // Raises center chin modestly while bringing outer lower corners down to form a soft curved-square base
      const sCircle = Math.sqrt(Math.max(0, 1 - r * r));
      const sSquircle = 0.88 * Math.pow(Math.max(0, 1 - Math.pow(r, 4.6)), 1 / 4.6);
      const deltaH = sCircle - sSquircle;

      const radialEnv = 1 - THREE.MathUtils.smoothstep(rH, 0.88, 1.24);
      const vertEnv = 1 - THREE.MathUtils.smoothstep(v, 0.10, 0.54);
      out.y += headRadiusRef * (0.78 * cf * deltaH * radialEnv * vertEnv);

      // Subtle outer-corner breadth so vertical cheek walls round cleanly into the horizontal base
      // Masked strictly away from centerline (cx = 0) so center nose/mouth never shift or crease
      const cornerZone =
        THREE.MathUtils.smoothstep(cx, 0.22, 0.62) *
        THREE.MathUtils.smoothstep(rH, 0.48, 0.80) *
        (1 - THREE.MathUtils.smoothstep(rH, 0.96, 1.24)) *
        THREE.MathUtils.smoothstep(v, 0.04, 0.18) *
        (1 - THREE.MathUtils.smoothstep(v, 0.32, 0.52));
      out.x += signX * headRxRef * (0.072 * cf * cornerZone);
    }

    return out;
  };

  const evalFacialPlaneReliefZ = (px: number, py: number, pz: number): number => {
    if (!hasFacialPlaneRelief) return 0;
    const relZ = pz - headCenterZRef;
    // Strictly smooth front-of-face envelope so back/sides of skull are untouched
    const frontEnv = THREE.MathUtils.smoothstep(relZ, headRadiusRef * 0.12, headRadiusRef * 0.56);
    if (frontEnv <= 1e-4) return 0;

    const absX = Math.abs(px);
    let dz = 0;

    // 1. Sunken Eye Sockets (soft orbital hollows centered directly on actual eye anchors so brow & cheeks stand proud)
    if (ext.faceEyeSocketDepth > 0.005) {
      const ex = (absX - eyeSpacingRef * 0.98) / (headRadiusRef * 0.27);
      const ey = (py - (eyeCenterYRef + 0.003)) / (headRadiusRef * 0.225);
      const socketBell = Math.exp(-(ex * ex + ey * ey));
      dz -= 0.0255 * ext.faceEyeSocketDepth * socketBell;
    }

    // 2. Soft Organic Nasolabial / Cheek Valley (gentle diffuse valley from nose base to sides of mouth — NEVER a hard triangle!)
    if (ext.faceCheekRecessDepth > 0.005) {
      const yTop = noseBaseYRef + 0.008;
      const yBot = mouthCenterYRef - 0.024;
      const spanY = Math.max(0.028, yTop - yBot);
      const u = THREE.MathUtils.clamp((yTop - py) / spanY, 0, 1);
      if (u > 0 && u < 1) {
        // C2 raised-sine vertical feathering so top & bottom blend seamlessly into skin
        const vertEnv = Math.pow(Math.sin(u * Math.PI), 1.35);
        // Smooth S-curve path sweeping softly from beside nose wing down toward outer corner of mouth
        const uSmooth = u * u * (3 - 2 * u);
        const valleyX = THREE.MathUtils.lerp(headRadiusRef * 0.15, headRadiusRef * 0.38, uSmooth);
        // Wide silky Gaussian cross-section (zero sharp crease!)
        const sigmaX = THREE.MathUtils.lerp(headRadiusRef * 0.145, headRadiusRef * 0.225, uSmooth);
        const dxV = (absX - valleyX) / sigmaX;
        const valleyBell = Math.exp(-0.5 * dxV * dxV) * vertEnv;
        dz -= 0.0155 * ext.faceCheekRecessDepth * valleyBell;
      }
    }

    // 3. Soft Malar Cheekbone Fullness (proud rounded cheeks below eye sockets & outside nasolabial valley)
    if (ext.faceCheekFullness > 0.005) {
      const cx = (absX - headRadiusRef * 0.45) / (headRadiusRef * 0.29);
      const cy = (py - (eyeCenterYRef - headRadiusRef * 0.23)) / (headRadiusRef * 0.24);
      const cheekBell = Math.exp(-(cx * cx + cy * cy));
      dz += 0.0145 * ext.faceCheekFullness * cheekBell;
    }

    // 4. Subtle 3D Mouth Dimension (soft lip/muzzle pillow, gentle philtrum, mouth corner dimples & chin pad)
    if (ext.faceMouthDimension > 0.005) {
      const md = ext.faceMouthDimension;
      const mx = absX / (headRadiusRef * 0.30);
      const my = (py - mouthCenterYRef) / (headRadiusRef * 0.17);
      const lipPillow = Math.exp(-(mx * mx + my * my));
      dz += 0.0095 * md * lipPillow;

      const phX = absX / (headRadiusRef * 0.10);
      const phY = (py - (mouthCenterYRef + headRadiusRef * 0.13)) / (headRadiusRef * 0.085);
      dz -= 0.0038 * md * Math.exp(-(phX * phX + phY * phY));

      const mouthCornerX = Math.max(
        headRadiusRef * 0.29,
        (ext.mouthRecess.enabled ? ext.mouthRecess.width : 0.05) * 1.04
      );
      const mcX = (absX - mouthCornerX) / (headRadiusRef * 0.115);
      const mcY = (py - (mouthCenterYRef + 0.004)) / (headRadiusRef * 0.10);
      dz -= 0.0072 * md * Math.exp(-(mcX * mcX + mcY * mcY));

      const lmX = absX / (headRadiusRef * 0.22);
      const lmY = (py - (mouthCenterYRef - headRadiusRef * 0.165)) / (headRadiusRef * 0.085);
      dz -= 0.0056 * md * Math.exp(-(lmX * lmX + lmY * lmY));

      const chX = absX / (headRadiusRef * 0.24);
      const chY = (py - (mouthCenterYRef - headRadiusRef * 0.29)) / (headRadiusRef * 0.13);
      dz += 0.0052 * md * Math.exp(-(chX * chX + chY * chY));
    }

    // 5. Gentle Soft Rounded Brow / Forehead Arch framing top of sunken eye sockets
    if (ext.faceBrowSoftness > 0.005) {
      const bx = (absX - eyeSpacingRef * 0.85) / (headRadiusRef * 0.34);
      const by = (py - (eyeCenterYRef + headRadiusRef * 0.23)) / (headRadiusRef * 0.14);
      dz += 0.0078 * ext.faceBrowSoftness * Math.exp(-(bx * bx + by * by));
    }

    return dz * frontEnv;
  };

  const evalTotalHeadSculpt = (
    px: number,
    py: number,
    pz: number,
    out: THREE.Vector3
  ): THREE.Vector3 => {
    evalHeadShapeDeform(px, py, pz, out);
    if (hasFacialPlaneRelief) {
      out.z += evalFacialPlaneReliefZ(px, py, pz);
    }
    return out;
  };

  const _dCenter = new THREE.Vector3();
  const _dPos = new THREE.Vector3();
  const _dNeg = new THREE.Vector3();
  const _jMat = new THREE.Matrix3();
  const _nMat = new THREE.Matrix3();

  const evalHeadDeformedNormal = (
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    w: number,
    outNormal: THREE.Vector3
  ): THREE.Vector3 => {
    outNormal.set(nx, ny, nz);
    if (!hasHeadVertexSculpt || w <= 1e-4) return outNormal.normalize();
    const eps = 0.0025;
    const inv2Eps = w / (2 * eps);

    evalTotalHeadSculpt(px + eps, py, pz, _dPos);
    evalTotalHeadSculpt(px - eps, py, pz, _dNeg);
    const j00 = 1 + (_dPos.x - _dNeg.x) * inv2Eps;
    const j10 = (_dPos.y - _dNeg.y) * inv2Eps;
    const j20 = (_dPos.z - _dNeg.z) * inv2Eps;

    evalTotalHeadSculpt(px, py + eps, pz, _dPos);
    evalTotalHeadSculpt(px, py - eps, pz, _dNeg);
    const j01 = (_dPos.x - _dNeg.x) * inv2Eps;
    const j11 = 1 + (_dPos.y - _dNeg.y) * inv2Eps;
    const j21 = (_dPos.z - _dNeg.z) * inv2Eps;

    evalTotalHeadSculpt(px, py, pz + eps, _dPos);
    evalTotalHeadSculpt(px, py, pz - eps, _dNeg);
    const j02 = (_dPos.x - _dNeg.x) * inv2Eps;
    const j12 = (_dPos.y - _dNeg.y) * inv2Eps;
    const j22 = 1 + (_dPos.z - _dNeg.z) * inv2Eps;

    _jMat.set(j00, j01, j02, j10, j11, j12, j20, j21, j22);
    if (Math.abs(_jMat.determinant()) > 1e-4) {
      _nMat.copy(_jMat).invert().transpose();
      outNormal.applyMatrix3(_nMat);
    }
    return outNormal.normalize();
  };

  const deformHeadSurfacePoint = (worldPt: THREE.Vector3): THREE.Vector3 => {
    if (!hasHeadVertexSculpt) return worldPt;
    evalTotalHeadSculpt(worldPt.x, worldPt.y, worldPt.z, _dCenter);
    return worldPt.add(_dCenter);
  };

  const deformHeadShellPoint = (worldPt: THREE.Vector3): THREE.Vector3 => {
    if (!hasHeadShapeDeform) return worldPt;
    evalHeadShapeDeform(worldPt.x, worldPt.y, worldPt.z, _dCenter);
    return worldPt.add(_dCenter);
  };

  if (hasHeadVertexSculpt) {
    const posAttr = mcResult.geometry.getAttribute('position') as THREE.BufferAttribute;
    const nrmAttr = mcResult.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const siAttr = mcResult.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const swAttr = mcResult.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    const tmpN = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      let headWeight = 1.0;
      if (siAttr && swAttr) {
        headWeight = 0;
        if (siAttr.getX(i) === headB.index) headWeight += swAttr.getX(i);
        if (siAttr.getY(i) === headB.index) headWeight += swAttr.getY(i);
        if (siAttr.getZ(i) === headB.index) headWeight += swAttr.getZ(i);
        if (siAttr.getW(i) === headB.index) headWeight += swAttr.getW(i);
        if (headWeight < 0.01) continue;
      }
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      if (vy < headBottomEdgeY - 0.06) continue;
      const w = siAttr && swAttr ? THREE.MathUtils.smoothstep(headWeight, 0.04, 0.86) : 1.0;
      if (w <= 1e-4) continue;
      evalTotalHeadSculpt(vx, vy, vz, _dCenter);
      const dx = _dCenter.x * w;
      const dy = _dCenter.y * w;
      const dz = _dCenter.z * w;
      if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6 || Math.abs(dz) > 1e-6) {
        posAttr.setXYZ(i, vx + dx, vy + dy, vz + dz);
        if (nrmAttr) {
          evalHeadDeformedNormal(
            vx,
            vy,
            vz,
            nrmAttr.getX(i),
            nrmAttr.getY(i),
            nrmAttr.getZ(i),
            w,
            tmpN
          );
          nrmAttr.setXYZ(i, tmpN.x, tmpN.y, tmpN.z);
        }
      }
    }
    posAttr.needsUpdate = true;
    if (nrmAttr) nrmAttr.needsUpdate = true;
  }

  // Soft subsurface cheek, knee & toe warmth tinting on stylized characters for gentle Pixar clay vitality
  if (ext.humanoidStyle === 'stylized' && !doc.bellyPatchEnabled) {
    const gPos = mcResult.geometry.getAttribute('position') as THREE.BufferAttribute;
    const gCol = mcResult.geometry.getAttribute('color') as THREE.BufferAttribute;
    if (gPos && gCol) {
      const blushColor = new THREE.Color('#DC826B'); // Linear RGB matching MC vertex color space
      const kneeWarmColor = new THREE.Color('#D98F73');
      const cheekY = eyeCenterYRef - headRadiusRef * 0.24;
      const cheekX = headRadiusRef * 0.45;
      const frontMinZ = headCenterZRef + headRadiusRef * 0.28;
      for (let i = 0; i < gPos.count; i++) {
        const vx = gPos.getX(i);
        const vy = gPos.getY(i);
        const vz = gPos.getZ(i);
        let tBlush = 0;
        if (vy > headBotY - 0.02 && vz > frontMinZ) {
          const cx = (Math.abs(vx) - cheekX) / (headRadiusRef * 0.26);
          const cy = (vy - cheekY) / (headRadiusRef * 0.20);
          const cz = THREE.MathUtils.smoothstep(vz, frontMinZ, frontMinZ + headRadiusRef * 0.35);
          tBlush = 0.26 * Math.exp(-(cx * cx + cy * cy)) * cz;
        } else if (vy < hipY && vy > ankleY + 0.04 && vz > 0.01) {
          // Subtle warm tint on knees
          const kx = (Math.abs(vx) - hipX) / 0.055;
          const ky = (vy - kneeY) / 0.055;
          tBlush = 0.14 * Math.exp(-(kx * kx + ky * ky));
        }
        if (tBlush > 0.005) {
          const target = vy > headBotY - 0.02 ? blushColor : kneeWarmColor;
          gCol.setXYZ(
            i,
            THREE.MathUtils.lerp(gCol.getX(i), target.r, tBlush),
            THREE.MathUtils.lerp(gCol.getY(i), target.g, tBlush),
            THREE.MathUtils.lerp(gCol.getZ(i), target.b, tBlush)
          );
        }
      }
      gCol.needsUpdate = true;
    }
  }

  let mouthRecessFrame: MouthRecessFrame | null = null;
  if (ext.mouthRecess.enabled && ext.beakStyle === 'none') {
    const nonHeadBones = new Set<number>();
    for (let bi = 0; bi < bones.length; bi++) {
      if (bi !== headB.index && bi !== neckB.index) {
        nonHeadBones.add(bi);
      }
    }
    mouthRecessFrame = applyMouthRecessToGeometry({
      mcResult,
      evaluator,
      config: ext.mouthRecess,
      boneCount: bones.length,
      headBoneIndex: headB.index,
      excludedLimbBones: nonHeadBones,
      mouthAnchorY,
      mouthAnchorZ,
      tipSkinPad,
      interiorFallback: new THREE.Vector3(0, headCenterY, doc.headForwardTilt),
      deformHeadPoint: hasHeadVertexSculpt ? deformHeadSurfacePoint : undefined,
    });
  }

  const nostrilAxisCenter = new THREE.Vector3(
    0,
    (hasMuzzle ? muzzleEndPt.y : headCenterY - doc.head.midRadius * 0.12) + ext.nostrilHeightOffset,
    (hasMuzzle ? muzzleEndPt.z - muzzleCfg.length * 0.16 : baseHeadDepthZ * 0.55) +
      ext.nostrilForwardOffset
  );
  const nostrilCavities: Partial<Record<-1 | 1, { frame: NostrilFrame; carved: boolean }>> = {};
  if (ext.nostrilsEnabled) {
    const nonHeadBones = new Set<number>();
    for (let bi = 0; bi < bones.length; bi++) {
      if (bi !== headB.index && bi !== neckB.index) {
        nonHeadBones.add(bi);
      }
    }
    ([-1, 1] as const).forEach((side) => {
      const frame = computeNostrilFrame({
        ext,
        evaluator,
        axisCenter: nostrilAxisCenter,
        side,
        deformHeadPoint: hasHeadVertexSculpt ? deformHeadSurfacePoint : undefined,
      });
      const carved = applyNostrilRecessToGeometry({
        mcResult,
        evaluator,
        ext,
        frame,
        boneCount: bones.length,
        headBoneIndex: headB.index,
        excludedLimbBones: nonHeadBones,
        deformHeadPoint: hasHeadVertexSculpt ? deformHeadSurfacePoint : undefined,
      });
      nostrilCavities[side] = { frame, carved };
    });
  }

  const isBirdBelly = doc.handStyle === 'birdWing' || ext.beakStyle !== 'none';
  const bellyPatchShape: CharacterBellyPatchShape =
    doc.bellyPatchShape ?? (isBirdBelly ? 'chestBib' : 'oval');
  const bellyTopHeight = THREE.MathUtils.clamp(
    doc.bellyPatchTopHeight ?? (doc.presetId === 'storyOwl' ? 0.42 : isBirdBelly ? 0.22 : 0.05),
    -0.35,
    1.0
  );
  const bellyBottomReach = THREE.MathUtils.clamp(doc.bellyPatchBottomReach ?? 0.0, -0.35, 0.65);
  const bellyEdgeCrisp = THREE.MathUtils.clamp(doc.bellyPatchEdgeCrispness ?? 0.78, 0.0, 1.0);
  const yBottomDefault = spineBaseY - Math.min(0.022, doc.hips.length * 0.14);
  const bellyYBot =
    bellyBottomReach >= 0
      ? THREE.MathUtils.lerp(yBottomDefault, hipY - doc.hips.length * 0.05, bellyBottomReach / 0.65)
      : THREE.MathUtils.lerp(yBottomDefault, (spineBaseY + chestY) * 0.52, -bellyBottomReach / 0.35);
  const bellyYTopMidChest = chestY + doc.torso.length * 0.38;
  const bellyYTopUpperChest = Math.min(
    headCenterY - doc.head.midRadius * 0.48,
    Math.max(torsoSpineTopY + doc.torso.endRadius * 0.45, shoulderY + doc.upperArm.startRadius * 0.35)
  );
  const bellyYTop = Math.max(
    bellyYBot + 0.06,
    bellyTopHeight >= 0
      ? THREE.MathUtils.lerp(bellyYTopMidChest, bellyYTopUpperChest, bellyTopHeight)
      : THREE.MathUtils.lerp(bellyYTopMidChest, (spineBaseY + chestY) * 0.54, -bellyTopHeight / 0.35)
  );
  const bellyYMid = (bellyYBot + bellyYTop) * 0.5;
  const bellyHalfH = Math.max(0.035, (bellyYTop - bellyYBot) * 0.5);
  const bellyRxLocal = doc.belly.midRadius * (doc.belly.squashX ?? 1.12);
  const torsoRxLocal = Math.max(
    doc.torso.midRadius * (doc.torso.squashX ?? 1.24),
    doc.shoulderWidth * 0.72
  );
  const bellyRzLocal = doc.belly.midRadius * (doc.belly.squashZ ?? 0.92);
  const torsoRzLocal = doc.torso.midRadius * (doc.torso.squashZ ?? 0.86);
  const bellyBlendHalfW = THREE.MathUtils.lerp(0.026, 0.003, bellyEdgeCrisp);

  const evalBellyPatchMask = doc.bellyPatchEnabled
    ? (px: number, py: number, pz: number, nz?: number): number => {
        const nyPos = (py - bellyYMid) / bellyHalfH;
        const uY = THREE.MathUtils.clamp((py - bellyYBot) / Math.max(0.05, bellyYTop - bellyYBot), 0, 1);
        const chestBlend = THREE.MathUtils.smoothstep(
          py,
          spineBaseY,
          chestY + doc.torso.length * 0.55
        );
        const localBodyRx = THREE.MathUtils.lerp(bellyRxLocal, torsoRxLocal, chestBlend);
        const localBodyRz = THREE.MathUtils.lerp(bellyRzLocal, torsoRzLocal, chestBlend);

        let shapeMod = 1.0;
        let superPow = 2.0;
        if (bellyPatchShape === 'chestBib') {
          shapeMod = THREE.MathUtils.lerp(0.74, 1.18, THREE.MathUtils.smoothstep(uY, 0.18, 0.84));
          superPow = nyPos > 0 ? 2.35 : 1.95;
        } else if (bellyPatchShape === 'shield') {
          shapeMod = THREE.MathUtils.lerp(0.62, 1.24, THREE.MathUtils.smoothstep(uY, 0.12, 0.88));
          superPow = nyPos > 0 ? 2.65 : 1.75;
        } else if (bellyPatchShape === 'teardrop') {
          // Teardrop: rounded bulbous base on belly tapering into an elegant neck column
          const bottomRound = Math.min(1, Math.sqrt(Math.max(0.01, uY / 0.12)));
          const taperProgress = THREE.MathUtils.clamp((uY - 0.22) / 0.78, 0, 1);
          const taperProfile = 0.34 + 0.92 * (1 - Math.pow(taperProgress, 1.25));
          shapeMod = taperProfile * bottomRound;
          superPow = 2.0;
        } else if (bellyPatchShape === 'hourglass') {
          shapeMod = 1.08 - 0.30 * Math.exp(-Math.pow((uY - 0.44) / 0.18, 2));
          superPow = 2.05;
        }

        const maxW = Math.max(
          0.018,
          localBodyRx * (isBirdBelly ? 0.78 : 0.68) * bellyPatchWidthScale * shapeMod
        );
        const nxPos = Math.abs(px) / maxW;
        const ellipR = Math.pow(
          Math.pow(nxPos, superPow) + Math.pow(Math.abs(nyPos), superPow),
          1 / superPow
        );
        let distM = (ellipR - 1.0) * Math.min(maxW, bellyHalfH);
        const frontZMin = Math.max(0.008, localBodyRz * 0.06);
        if (pz < frontZMin) {
          distM = Math.max(distM, frontZMin - pz);
        }
        if (nz !== undefined && nz < 0.06) {
          distM = Math.max(distM, (0.06 - nz) * 0.08);
        }
        return 1.0 - THREE.MathUtils.smoothstep(distM, -bellyBlendHalfW, bellyBlendHalfW);
      }
    : undefined;

  const coatUsesCustomBellySurface =
    (isFurCoat || isFeatherCoat) &&
    ext.surfaceCoat.intensity > 0.05 &&
    ext.surfaceCoat.bellyFurEnabled !== false &&
    Boolean(ext.surfaceCoat.useBellyFurColor && ext.surfaceCoat.bellyFurColor);

  // Paint smooth analytical Chest & Belly Patch colors + sync seamZone 90 cleanly across Marching Cubes mesh
  if (evalBellyPatchMask) {
    const gPos = mcResult.geometry.attributes.position as THREE.BufferAttribute;
    const gNorm = mcResult.geometry.attributes.normal as THREE.BufferAttribute;
    const gCol = mcResult.geometry.attributes.color as THREE.BufferAttribute;
    const gSkinIdx = mcResult.geometry.attributes.skinIndex as THREE.BufferAttribute;
    const sz = mcResult.seamZones;
    const bellySurfCol = new THREE.Color(
      coatUsesCustomBellySurface && ext.surfaceCoat.bellyFurColor
        ? ext.surfaceCoat.bellyFurColor
        : doc.bellyColor
    );
    const bellyExcludeBones = new Set<number>([
      ...excludedCoatBones,
      lUpperArmB.index,
      lLowerArmB.index,
      lHandB.index,
      rUpperArmB.index,
      rLowerArmB.index,
      rHandB.index,
      lUpperLegB.index,
      lLowerLegB.index,
      rUpperLegB.index,
      rLowerLegB.index,
      ...(extraArmPos ? [extraArmPos.lUpIdx, extraArmPos.lLoIdx, extraArmPos.rUpIdx, extraArmPos.rLoIdx] : []),
      ...(extraLegPos ? [extraLegPos.lUpIdx, extraLegPos.lLoIdx, extraLegPos.rUpIdx, extraLegPos.rLoIdx] : []),
    ]);
    const vCnt = gPos.count;
    for (let vi = 0; vi < vCnt; vi++) {
      if (bellyExcludeBones.has(gSkinIdx.getX(vi))) continue;
      const origZone = sz && vi < sz.length ? sz[vi] : -1;
      if (origZone === MOUTH_CAVITY_SEAM_ZONE || origZone === NOSTRIL_CAVITY_SEAM_ZONE) continue;
      const vx = gPos.getX(vi);
      const vy = gPos.getY(vi);
      const vz = gPos.getZ(vi);
      const nz = gNorm.getZ(vi);
      const isThroatZone = origZone === 90 && vy > bellyYTop - 0.015;
      const mask = isThroatZone ? 1.0 : evalBellyPatchMask(vx, vy, vz, nz);
      if (mask > 0.005) {
        const cr = gCol.getX(vi);
        const cg = gCol.getY(vi);
        const cb = gCol.getZ(vi);
        gCol.setXYZ(
          vi,
          cr + (bellySurfCol.r - cr) * mask,
          cg + (bellySurfCol.g - cg) * mask,
          cb + (bellySurfCol.b - cb) * mask
        );
      }
      if (sz && vi < sz.length) {
        if (mask >= 0.48) {
          sz[vi] = 90;
        } else if (origZone === 90 && !isThroatZone) {
          sz[vi] = -1;
        }
      }
    }
    gCol.needsUpdate = true;
  }

  // Build per-vertex fur undercoat mask (aFurCover) so bare zones (inner ear, eyeballs, excluded limbs, disabled muzzle/belly) stay clean
  if (isFurCoat || isFeatherCoat) {
    const gPos = mcResult.geometry.attributes.position as THREE.BufferAttribute;
    const gNorm = mcResult.geometry.attributes.normal as THREE.BufferAttribute;
    const gSkinIdx = mcResult.geometry.attributes.skinIndex as THREE.BufferAttribute;
    const vCnt = gPos.count;
    const furCover = new Float32Array(vCnt);
    const pw = mcResult.partWeights;
    const sz = mcResult.seamZones;
    const muzOn = ext.surfaceCoat.muzzleFurEnabled !== false && (ext.surfaceCoat.muzzleFurLength ?? 0.3) > 0.02;
    const belOn = ext.surfaceCoat.bellyFurEnabled !== false && (ext.surfaceCoat.bellyFurLength ?? 1.0) > 0.02;
    const innerOn = Boolean(ext.surfaceCoat.innerEarFurEnabled) && (ext.surfaceCoat.earFurLengthScale ?? 0.26) > 0.015;
    const outerEarOn = (ext.surfaceCoat.earFurLengthScale ?? 0.26) > 0.015;
    const eyeSp = doc.eyeSpacing;
    const eyeYPos = headCenterY + doc.eyeHeight;
    const eyeR = Math.max(0.032, doc.eyeSize * 0.92);
    const eyeZ = baseHeadDepthZ;

    for (let vi = 0; vi < vCnt; vi++) {
      if (excludedCoatBones.has(gSkinIdx.getX(vi))) {
        furCover[vi] = 0;
        continue;
      }
      const zone = sz && vi < sz.length ? sz[vi] : -1;
      if (doc.footStyle === 'hoof' && zone === 16) {
        furCover[vi] = 0;
        continue;
      }
      if (zone === MOUTH_CAVITY_SEAM_ZONE || zone === NOSTRIL_CAVITY_SEAM_ZONE) {
        furCover[vi] = 0;
        continue;
      }
      if (zone === 89 && !innerOn) {
        furCover[vi] = 0;
        continue;
      }
      if (zone === 88 && !outerEarOn) {
        furCover[vi] = 0.35;
        continue;
      }
      const isHorseBridge = zone === 98;
      if (!isHorseBridge && zone >= 100 && zone <= 104 && !muzOn) {
        furCover[vi] = 0;
        continue;
      }
      const isBellyMask = evalBellyPatchMask
        ? evalBellyPatchMask(gPos.getX(vi), gPos.getY(vi), gPos.getZ(vi), gNorm.getZ(vi)) >= 0.42
        : false;
      const isBellyZone = zone === 90 || isBellyMask;
      if (isBellyZone && !belOn) {
        furCover[vi] = 0;
        continue;
      }
      if (!isHorseBridge && pw && vi * 15 + 14 < pw.length) {
        const wMuz = pw[vi * 15 + 3] / 255;
        if (!muzOn && wMuz > 0.32) {
          furCover[vi] = 0;
          continue;
        }
      }
      const nz = gNorm.getZ(vi);
      if (nz > 0.35) {
        const vx = gPos.getX(vi);
        const vy = gPos.getY(vi);
        const vz = gPos.getZ(vi);
        const dL = Math.hypot(vx - eyeSp, vy - eyeYPos, vz - eyeZ);
        const dR = Math.hypot(vx + eyeSp, vy - eyeYPos, vz - eyeZ);
        if (Math.min(dL, dR) < eyeR * 0.92) {
          furCover[vi] = 0;
          continue;
        }
      }
      furCover[vi] = isBellyZone ? 2.0 : 1.0;
    }
    mcResult.geometry.setAttribute('aFurCover', new THREE.BufferAttribute(furCover, 1));
  }

  const bodyMat = createClayMaterial(doc.materialFinish);
  applyDetailMaterialSpec(bodyMat, ext.detailMaterials.body, 'organic', 0.0024);
  const coatTextures = createSurfaceCoatTextures(ext.surfaceCoat);
  if (coatTextures) {
    if (ext.surfaceCoat.mode.startsWith('scales')) {
      bodyMat.map = coatTextures.map;
      bodyMat.bumpMap = coatTextures.bumpMap;
      bodyMat.bumpScale = coatTextures.bumpScale;
      bodyMat.roughnessMap = coatTextures.roughnessMap;
      bodyMat.roughness = doc.detailMaterials?.body ? ext.detailMaterials.body.roughness : 0.42;
      bodyMat.metalness = doc.detailMaterials?.body ? ext.detailMaterials.body.metalness : 0.08;
    } else {
      bodyMat.bumpMap = coatTextures.bumpMap;
      bodyMat.bumpScale = coatTextures.bumpScale * 0.55;
      bodyMat.roughnessMap = coatTextures.roughnessMap;
      bodyMat.roughness = doc.detailMaterials?.body ? ext.detailMaterials.body.roughness : 0.84;
      bodyMat.metalness = doc.detailMaterials?.body ? ext.detailMaterials.body.metalness : 0.0;

      // Bind-pose-space procedural velvety fur/feather undercoat so short/thin coats NEVER expose bare plastic patches
      if ((isFurCoat || isFeatherCoat) && ext.surfaceCoat.intensity > 0.05) {
        const useBellyFurUniform = Boolean(
          ext.surfaceCoat.useBellyFurColor && ext.surfaceCoat.bellyFurColor
        );
        const undercoatUniforms = {
          uFurTipColor: { value: new THREE.Color(ext.surfaceCoat.tipColor || '#FDE68A') },
          uFurTipBlend: { value: THREE.MathUtils.clamp(ext.surfaceCoat.tipBlend ?? 0.62, 0, 1) },
          uFurContrast: { value: THREE.MathUtils.clamp(ext.surfaceCoat.textureContrast ?? 1.0, 0.1, 1.5) },
          uFurScale: { value: THREE.MathUtils.clamp(ext.surfaceCoat.scaleSize ?? 1.0, 0.4, 2.2) },
          uFurBaseOverride: {
            value: new THREE.Color(ext.surfaceCoat.baseColor || doc.torso.color),
          },
          uFurUseBaseOverride: {
            value: ext.surfaceCoat.useCustomBaseColor ? 1.0 : 0.0,
          },
          uBellyUseCustom: {
            value: useBellyFurUniform ? 1.0 : 0.0,
          },
          uBellyBaseCol: {
            value: new THREE.Color(ext.surfaceCoat.bellyFurColor || doc.bellyColor),
          },
          uBellyTipCol: {
            value: new THREE.Color(
              ext.surfaceCoat.bellyFurTipColor || ext.surfaceCoat.bellyFurColor || doc.bellyColor
            ),
          },
        };
        bodyMat.onBeforeCompile = (shader) => {
          shader.uniforms.uFurTipColor = undercoatUniforms.uFurTipColor;
          shader.uniforms.uFurTipBlend = undercoatUniforms.uFurTipBlend;
          shader.uniforms.uFurContrast = undercoatUniforms.uFurContrast;
          shader.uniforms.uFurScale = undercoatUniforms.uFurScale;
          shader.uniforms.uFurBaseOverride = undercoatUniforms.uFurBaseOverride;
          shader.uniforms.uFurUseBaseOverride = undercoatUniforms.uFurUseBaseOverride;
          shader.uniforms.uBellyUseCustom = undercoatUniforms.uBellyUseCustom;
          shader.uniforms.uBellyBaseCol = undercoatUniforms.uBellyBaseCol;
          shader.uniforms.uBellyTipCol = undercoatUniforms.uBellyTipCol;
          shader.vertexShader = `
            attribute float aFurCover;
            varying vec3 vFurBindPos;
            varying float vFurCover;
            varying float vBellyPad;
            ${shader.vertexShader}
          `.replace(
            '#include <begin_vertex>',
            `
            #include <begin_vertex>
            vFurBindPos = position;
            vFurCover = clamp(aFurCover, 0.0, 1.0);
            vBellyPad = step(1.5, aFurCover);
            `
          );
          shader.fragmentShader = `
            uniform vec3 uFurTipColor;
            uniform float uFurTipBlend;
            uniform float uFurContrast;
            uniform float uFurScale;
            uniform vec3 uFurBaseOverride;
            uniform float uFurUseBaseOverride;
            uniform float uBellyUseCustom;
            uniform vec3 uBellyBaseCol;
            uniform vec3 uBellyTipCol;
            varying vec3 vFurBindPos;
            varying float vFurCover;
            varying float vBellyPad;

            float makerFurHash31(vec3 p) {
              p = fract(p * 0.1031);
              p += dot(p, p.yzx + 33.33);
              return fract((p.x + p.y) * p.z);
            }
            float makerFurNoise3(vec3 p) {
              vec3 i = floor(p);
              vec3 f = fract(p);
              f = f * f * (3.0 - 2.0 * f);
              return mix(
                mix(mix(makerFurHash31(i), makerFurHash31(i + vec3(1.0, 0.0, 0.0)), f.x),
                    mix(makerFurHash31(i + vec3(0.0, 1.0, 0.0)), makerFurHash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
                mix(mix(makerFurHash31(i + vec3(0.0, 0.0, 1.0)), makerFurHash31(i + vec3(1.0, 0.0, 1.0)), f.x),
                    mix(makerFurHash31(i + vec3(0.0, 1.0, 1.0)), makerFurHash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
                f.z
              );
            }
            ${shader.fragmentShader}
          `
            .replace(
              '#include <color_fragment>',
              `
              #include <color_fragment>
              if (vFurCover > 0.01) {
                vec3 fp = vFurBindPos * (118.0 / max(0.45, uFurScale));
                vec3 fiberCoord = vec3(fp.x * 2.1, fp.y * 0.48, fp.z * 2.1);
                float n1 = makerFurNoise3(fiberCoord);
                float n2 = makerFurNoise3(fiberCoord * 2.6 + vec3(7.1, 3.7, 5.3));
                float n3 = makerFurNoise3(fiberCoord * 5.2 + vec3(1.9, 11.3, 4.7));
                float strand = clamp(n1 * 0.52 + n2 * 0.30 + n3 * 0.18, 0.0, 1.0);
                vec3 bodyRoot = mix(diffuseColor.rgb, uFurBaseOverride, uFurUseBaseOverride * (1.0 - vBellyPad));
                vec3 rootBase = mix(bodyRoot, uBellyBaseCol, vBellyPad * uBellyUseCustom);
                vec3 activeTipColor = mix(uFurTipColor, uBellyTipCol, vBellyPad * uBellyUseCustom);
                vec3 shadowRoot = rootBase * mix(0.84, 0.66, clamp(uFurContrast, 0.0, 1.4));
                vec3 tipCol = mix(rootBase, activeTipColor, clamp(uFurTipBlend * 0.78, 0.0, 0.92));
                vec3 midFurFill = mix(rootBase * 0.88, tipCol, 0.42);
                float fiberT = smoothstep(0.18, 0.84, strand);
                vec3 furUndercoat = mix(shadowRoot, tipCol, fiberT * (0.65 + 0.35 * clamp(uFurContrast, 0.0, 1.4)));
                furUndercoat = mix(midFurFill, furUndercoat, 0.78);
                diffuseColor.rgb = mix(diffuseColor.rgb, furUndercoat, vFurCover);
              }
              `
            )
            .replace(
              '#include <lights_fragment_end>',
              `
              #include <lights_fragment_end>
              if (vFurCover > 0.01) {
                vec3 activeSheenColor = mix(uFurTipColor, uBellyTipCol, vBellyPad * uBellyUseCustom);
                float rimSheen = pow(1.0 - clamp(abs(dot(geometryNormal, geometryViewDir)), 0.0, 1.0), 2.4);
                reflectedLight.indirectDiffuse += activeSheenColor * (rimSheen * 0.14 * vFurCover);
              }
              `
            );
        };
      }
    }
  }
  const skinnedMesh = new THREE.SkinnedMesh(mcResult.geometry, bodyMat);
  skinnedMesh.name = 'OrganicBodyMesh';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.bind(skeleton);

  // Attach high-resolution sculpted curved ears directly to headB.bone so they stay crisp,
  // watertight, and permanently locked to head/neck lowering at all preview & build resolutions
  const extraFurHosts: ExtraFurHostGeo[] = [];
  const earCentersWorld: THREE.Vector3[] = [];
  if (doc.earStyle !== 'none') {
    const eScale = doc.earSize;
    const hasInnerEar = doc.innerEarEnabled !== false;
    const innerDepth = THREE.MathUtils.clamp(doc.innerEarDepth ?? 0.42, 0, 1);
    const innerScale = THREE.MathUtils.clamp(doc.innerEarScale ?? 0.74, 0.22, 1.15);
    const inColHex = doc.innerEarColor || '#F9A8D4';
    const earShapeOpts = {
      baseScale: ext.earBaseScale,
      tipScale: ext.earTipScale,
      lengthScale: ext.earLengthScale,
      pointiness: ext.earPointiness,
    };

    ([-1, 1] as const).forEach((side) => {
      const earPlace = computeEarSidePlacement(doc.earStyle, side, doc, ext, headCenterY, headTopY);
      const earRootWorld = deformHeadShellPoint(earPlace.rootPt.clone());
      const focusCenterWorld = earRootWorld.clone().add(earPlace.earCenterOffset);

      if (doc.earStyle === 'antennae') {
        const antGeo = buildSculptedAntennaGeometry(
          side,
          eScale,
          doc.earTilt,
          doc.head.color,
          doc.earColor,
          ext.earLengthScale
        );
        const antMesh = new THREE.Mesh(antGeo, bodyMat);
        antMesh.name = side === 1 ? 'SculptedLeftAntenna' : 'SculptedRightAntenna';
        antMesh.userData.isSculptedEar = true;
        antMesh.position.copy(earRootWorld).sub(headPos);
        antMesh.castShadow = true;
        antMesh.receiveShadow = true;
        headB.bone.add(antMesh);
        antMesh.updateMatrixWorld(true);
      } else if (isSculptedBladeEarStyle(doc.earStyle)) {
        earCentersWorld.push(focusCenterWorld);
        const { geometry: earGeo, seamZones: earSeamZones } = buildSculptedBladeEarGeometry(
          doc.earStyle,
          side,
          eScale,
          doc.earTilt,
          doc.earColor,
          inColHex,
          doc.extremityTipColor,
          hasInnerEar,
          innerDepth,
          innerScale,
          ext.surfaceCoat,
          earShapeOpts
        );
        const earMesh = new THREE.Mesh(earGeo, bodyMat);
        earMesh.name = side === 1 ? 'SculptedLeftEar' : 'SculptedRightEar';
        earMesh.userData.isSculptedEar = true;
        earMesh.position.copy(earRootWorld).sub(headPos);
        earMesh.castShadow = true;
        earMesh.receiveShadow = true;
        headB.bone.add(earMesh);
        earMesh.updateMatrixWorld(true);

        extraFurHosts.push({
          geometry: earGeo,
          boneIndex: headB.index,
          worldMatrix: earMesh.matrixWorld.clone(),
          seamZones: earSeamZones,
          earCenterWorld: focusCenterWorld,
        });
      }
    });
  }

  // 4a. Attach sculpted clay layered wing feathers only when a 3D fur/feather coat is NOT active
  // (when a fur/feather coat is active, the SDF wing & flight feathers carry full skinned 3D feathers with zero bare clay bumps)
  const hasActiveFurOrFeatherCoat = (isFeatherCoat || isFurCoat) && ext.surfaceCoat.intensity > 0.05;
  if (doc.handStyle === 'birdWing' && !hasActiveFurOrFeatherCoat) {
    const colorizeWingGeo = (geo: THREE.BufferGeometry, hexColor: string) => {
      const col = new THREE.Color(hexColor);
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return geo;
    };

    const createSculptedFeatherMesh = (
      length: number,
      radiusX: number,
      radiusZ: number,
      hexColor: string
    ): THREE.Mesh => {
      const geo = new THREE.SphereGeometry(1, 14, 10);
      geo.scale(length * 0.5, radiusX, radiusZ);
      // Shift so feather root is at x=0 and blade extends along +x
      geo.translate(length * 0.42, 0, 0);
      colorizeWingGeo(geo, hexColor);
      const mesh = new THREE.Mesh(geo, bodyMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    const hs = doc.handScale;
    const upperCol = doc.upperArm.color;
    const lowerCol = doc.lowerArm.color;
    const primaryTipCol = ext.wingTipColor || lowerCol;

    const attachFeatheredArmSide = (
      sideSign: 1 | -1,
      upperBone: THREE.Bone,
      lowerBone: THREE.Bone
    ) => {
      const upperVec = new THREE.Vector3().subVectors(
        sideSign === 1 ? lElbowPos : rElbowPos,
        sideSign === 1 ? lShoulderPos : rShoulderPos
      );
      const lowerVec = new THREE.Vector3().subVectors(
        sideSign === 1 ? lWristPos : rWristPos,
        sideSign === 1 ? lElbowPos : rElbowPos
      );
      const upperAngle = Math.atan2(upperVec.y, sideSign * upperVec.x);
      const lowerAngle = Math.atan2(lowerVec.y, sideSign * lowerVec.x);

      // Upper Wing Covert Group (attached to UpperArm bone so it animates with shoulder)
      const upperGroup = new THREE.Group();
      upperGroup.name = sideSign === 1 ? 'LeftWingArmUpperFeathers' : 'RightWingArmUpperFeathers';

      // Inner secondary flight feathers along lower edge of upper arm
      for (let s = 0; s < 3; s++) {
        const t = (s + 0.35) / 3;
        const secLen = THREE.MathUtils.lerp(0.115, 0.145, t) * hs;
        const secMesh = createSculptedFeatherMesh(secLen, 0.032 * hs, 0.017 * hs, upperCol);
        secMesh.scale.x = sideSign;
        secMesh.position.set(
          upperVec.x * t,
          upperVec.y * t - 0.042 * hs,
          -0.002 + s * 0.003
        );
        secMesh.rotation.z = sideSign * (upperAngle - THREE.MathUtils.lerp(0.68, 0.44, t));
        upperGroup.add(secMesh);
      }

      // Upper wing covert shingles overlapping across the front & top of the inner wing
      for (let c = 0; c < 4; c++) {
        const t = (c + 0.3) / 4;
        const covLen = THREE.MathUtils.lerp(0.088, 0.112, t) * hs;
        const covMesh = createSculptedFeatherMesh(covLen, 0.03 * hs, 0.018 * hs, upperCol);
        covMesh.scale.x = sideSign;
        covMesh.position.set(
          upperVec.x * t,
          upperVec.y * t - 0.012 * hs,
          0.015 + c * 0.002
        );
        covMesh.rotation.z = sideSign * (upperAngle - 0.25);
        covMesh.rotation.y = -sideSign * 0.12;
        upperGroup.add(covMesh);
      }
      upperBone.add(upperGroup);

      // Outer Wing Primary & Greater Covert Group (attached to LowerArm bone)
      const lowerGroup = new THREE.Group();
      lowerGroup.name = sideSign === 1 ? 'LeftWingArmLowerFeathers' : 'RightWingArmLowerFeathers';

      // 6 Fanned Primary & Outer Secondary Flight Feathers (Remiges) matching reference photo
      const primaryCount = 6;
      for (let p = 0; p < primaryCount; p++) {
        const frac = p / (primaryCount - 1); // 0 = longest top-outer primary, 1 = innermost lower primary
        const alongT = THREE.MathUtils.lerp(0.95, 0.12, frac);
        const fLen = THREE.MathUtils.lerp(0.215, 0.125, frac) * hs;
        const fWidth = THREE.MathUtils.lerp(0.036, 0.031, frac) * hs;
        const fThick = THREE.MathUtils.lerp(0.018, 0.016, frac) * hs;
        const fCol = frac < 0.5 ? primaryTipCol : lowerCol;
        const fMesh = createSculptedFeatherMesh(fLen, fWidth, fThick, fCol);
        fMesh.scale.x = sideSign;
        fMesh.position.set(
          lowerVec.x * alongT,
          lowerVec.y * alongT - THREE.MathUtils.lerp(0.004, 0.048, frac) * hs,
          0.006 - frac * 0.008
        );
        // Fan angles: outer primary sweeps outward & slightly up; lower primaries fan progressively downward
        const fanPitch = THREE.MathUtils.lerp(0.08, -0.62, frac);
        fMesh.rotation.z = sideSign * (lowerAngle + fanPitch);
        fMesh.rotation.y = -sideSign * 0.06;
        lowerGroup.add(fMesh);
      }

      // 5 Overlapping Greater Covert Feathers layered in front of the primaries
      for (let g = 0; g < 5; g++) {
        const frac = g / 4;
        const alongT = THREE.MathUtils.lerp(0.82, 0.1, frac);
        const gLen = THREE.MathUtils.lerp(0.118, 0.095, frac) * hs;
        const gMesh = createSculptedFeatherMesh(gLen, 0.029 * hs, 0.017 * hs, lowerCol);
        gMesh.scale.x = sideSign;
        gMesh.position.set(
          lowerVec.x * alongT,
          lowerVec.y * alongT - THREE.MathUtils.lerp(0.002, 0.024, frac) * hs,
          0.02 - frac * 0.003
        );
        const fanPitch = THREE.MathUtils.lerp(0.02, -0.42, frac);
        gMesh.rotation.z = sideSign * (lowerAngle + fanPitch);
        gMesh.rotation.y = -sideSign * 0.12;
        lowerGroup.add(gMesh);
      }

      // 4 Overlapping Median Covert Feathers along the upper-front wing contour
      for (let m = 0; m < 4; m++) {
        const frac = m / 3;
        const alongT = THREE.MathUtils.lerp(0.68, 0.08, frac);
        const mLen = THREE.MathUtils.lerp(0.092, 0.082, frac) * hs;
        const mMesh = createSculptedFeatherMesh(mLen, 0.027 * hs, 0.016 * hs, upperCol);
        mMesh.scale.x = sideSign;
        mMesh.position.set(
          lowerVec.x * alongT,
          lowerVec.y * alongT + 0.012 * hs,
          0.024 - frac * 0.002
        );
        mMesh.rotation.z = sideSign * (lowerAngle - 0.14 * frac);
        mMesh.rotation.y = -sideSign * 0.14;
        lowerGroup.add(mMesh);
      }

      lowerBone.add(lowerGroup);
    };

    attachFeatheredArmSide(1, lUpperArmB.bone, lLowerArmB.bone);
    attachFeatheredArmSide(-1, rUpperArmB.bone, rLowerArmB.bone);
  }

  // 4a-1. Attach sculpted articulated hands + seamless lower-forearm skinned sleeves + opposable thumbs (2..5 digits)
  if (doc.handStyle.startsWith('fingers')) {
    const lForearmLen = lElbowPos.distanceTo(lWristPos);
    const rForearmLen = rElbowPos.distanceTo(rWristPos);
    const lHandDir = new THREE.Vector3().subVectors(lWristPos, lElbowPos).normalize();
    const rHandDir = new THREE.Vector3().subVectors(rWristPos, rElbowPos).normalize();
    const wristBaseFallback =
      Math.min(
        THREE.MathUtils.lerp(
          doc.lowerArm.midRadius,
          doc.lowerArm.endRadius * FOREARM_WRIST_TIP_SCALE * ext.palmBaseThickness,
          0.64
        ) * 0.92,
        Math.max(0.012, doc.lowerArm.endRadius * ext.palmBaseThickness * 1.12)
      );
    const lJoinX = -computeForearmSdfHandoffPull(lForearmLen, doc.lowerArm.endRadius);
    const rJoinX = -computeForearmSdfHandoffPull(rForearmLen, doc.lowerArm.endRadius);
    const lForearmProfile = sampleOrganicForearmJoinProfile(
      mcResult.geometry,
      lWristPos,
      1,
      lHandDir,
      lLowerArmB.index,
      lJoinX,
      wristBaseFallback,
      doc.lowerArm.startRadius,
      lForearmLen
    );
    const rForearmProfile = sampleOrganicForearmJoinProfile(
      mcResult.geometry,
      rWristPos,
      -1,
      rHandDir,
      rLowerArmB.index,
      rJoinX,
      wristBaseFallback,
      doc.lowerArm.startRadius,
      rForearmLen
    );

    const commonHandOpts = {
      handScale: doc.handScale,
      handStyle: doc.handStyle,
      fingerSpread: doc.fingerSpread,
      material: bodyMat,
      initialGrip: ext.handGrip,
      handLength: ext.handLength,
      palmThickness: ext.palmThickness,
      palmBaseThickness: ext.palmBaseThickness,
      palmRoundness: ext.palmRoundness,
      fingerLength: ext.fingerLength,
      fingerThickness: ext.fingerThickness,
      fingertipPuff: ext.fingertipPuff,
      fingerDepth: ext.fingerDepth,
      fingerRootSink: ext.fingerRootSink,
      thumbLength: ext.thumbLength,
      thumbBaseThickness: ext.thumbBaseThickness,
      thumbDepth: ext.thumbDepth,
      thumbRootSink: ext.thumbRootSink,
      ballSize: ext.ballSize,
      ballDepth: ext.ballDepth,
      qualityResolution: resolution,
    };
    const leftHandNodes = buildSculptedHandGroup({
      ...commonHandOpts,
      sideSign: 1,
      handDir: lHandDir,
      wristRadius: doc.lowerArm.endRadius,
      handColorHex: doc.lowerArm.color,
      forearmJoinProfile: lForearmProfile,
      wristSkinBind: {
        skeleton,
        lowerArmBoneIndex: lLowerArmB.index,
        handBoneIndex: lHandB.index,
      },
    });
    lHandB.bone.add(leftHandNodes.handRoot);

    const rightHandNodes = buildSculptedHandGroup({
      ...commonHandOpts,
      sideSign: -1,
      handDir: rHandDir,
      wristRadius: doc.lowerArm.endRadius,
      handColorHex: doc.lowerArm.color,
      forearmJoinProfile: rForearmProfile,
      wristSkinBind: {
        skeleton,
        lowerArmBoneIndex: rLowerArmB.index,
        handBoneIndex: rHandB.index,
      },
    });
    rHandB.bone.add(rightHandNodes.handRoot);

    root.updateMatrixWorld(true);
    leftHandNodes.bindWristSkin?.();
    rightHandNodes.bindWristSkin?.();

    if (extraArmPos) {
      const exLFlen = extraArmPos.lEl.distanceTo(extraArmPos.lWr);
      const exRFlen = extraArmPos.rEl.distanceTo(extraArmPos.rWr);
      const exLDir = new THREE.Vector3().subVectors(extraArmPos.lWr, extraArmPos.lEl).normalize();
      const exRDir = new THREE.Vector3().subVectors(extraArmPos.rWr, extraArmPos.rEl).normalize();
      const exFallback = Math.min(
        THREE.MathUtils.lerp(
          doc.extraArmProfile.midRadius,
          doc.extraArmProfile.endRadius * FOREARM_WRIST_TIP_SCALE * ext.palmBaseThickness,
          0.64
        ) * 0.92,
        Math.max(0.012, doc.extraArmProfile.endRadius * ext.palmBaseThickness * 1.12)
      );
      const exLProfile = sampleOrganicForearmJoinProfile(
        mcResult.geometry,
        extraArmPos.lWr,
        1,
        exLDir,
        extraArmPos.lLoIdx,
        -computeForearmSdfHandoffPull(exLFlen, doc.extraArmProfile.endRadius),
        exFallback,
        doc.extraArmProfile.startRadius,
        exLFlen
      );
      const exRProfile = sampleOrganicForearmJoinProfile(
        mcResult.geometry,
        extraArmPos.rWr,
        -1,
        exRDir,
        extraArmPos.rLoIdx,
        -computeForearmSdfHandoffPull(exRFlen, doc.extraArmProfile.endRadius),
        exFallback,
        doc.extraArmProfile.startRadius,
        exRFlen
      );
      const exLeftHand = buildSculptedHandGroup({
        ...commonHandOpts,
        sideSign: 1,
        handDir: exLDir,
        wristRadius: doc.extraArmProfile.endRadius,
        handColorHex: doc.extraArmProfile.color,
        forearmJoinProfile: exLProfile,
      });
      exLeftHand.handRoot.name = 'ExtraLeftSculptedHand';
      exLeftHand.handRoot.position.copy(
        extraArmPos.lWr.clone().sub(extraArmPos.lEl)
      );
      extraArmPos.lLoBone.add(exLeftHand.handRoot);

      const exRightHand = buildSculptedHandGroup({
        ...commonHandOpts,
        sideSign: -1,
        handDir: exRDir,
        wristRadius: doc.extraArmProfile.endRadius,
        handColorHex: doc.extraArmProfile.color,
        forearmJoinProfile: exRProfile,
      });
      exRightHand.handRoot.name = 'ExtraRightSculptedHand';
      exRightHand.handRoot.position.copy(
        extraArmPos.rWr.clone().sub(extraArmPos.rEl)
      );
      extraArmPos.rLoBone.add(exRightHand.handRoot);
    }
  }
  root.userData.defaultHandGrip = ext.handGrip;

  if (doc.handStyle === 'hoof') {
    const lHandDir = new THREE.Vector3().subVectors(lWristPos, lElbowPos).normalize();
    const rHandDir = new THREE.Vector3().subVectors(rWristPos, rElbowPos).normalize();
    const hoofMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.56,
      metalness: 0.04,
    });
    const lHoofMitten = buildHoofMittenHandGroup({
      sideSign: 1,
      handDir: lHandDir,
      wristRadius: doc.lowerArm.endRadius,
      handScale: doc.handScale,
      hoofColorHex: doc.extremityTipColor,
      material: hoofMat,
      qualityResolution: resolution,
    });
    lHandB.bone.add(lHoofMitten);
    const rHoofMitten = buildHoofMittenHandGroup({
      sideSign: -1,
      handDir: rHandDir,
      wristRadius: doc.lowerArm.endRadius,
      handScale: doc.handScale,
      hoofColorHex: doc.extremityTipColor,
      material: hoofMat,
      qualityResolution: resolution,
    });
    rHandB.bone.add(rHoofMitten);
  }

  // 4a-2. Subtle sculpted cream chest feather scallops on upper chest for smooth-clay bird characters
  if (!hasActiveFurOrFeatherCoat && doc.bellyPatchEnabled && (doc.handStyle === 'birdWing' || ext.beakStyle !== 'none')) {
    const chestScallopGroup = new THREE.Group();
    chestScallopGroup.name = 'BirdChestFeatherScallops';
    const creamCol = new THREE.Color(doc.bellyColor);
    const frontZ =
      Math.max(doc.belly.midRadius, doc.torso.midRadius) * (doc.belly.squashZ ?? 0.9) * 0.88;
    ([-1, 0, 1] as const).forEach((slot) => {
      const sGeo = new THREE.SphereGeometry(1, 12, 10);
      const rx = slot === 0 ? 0.032 : 0.027;
      const ry = slot === 0 ? 0.042 : 0.035;
      const rz = 0.014;
      sGeo.scale(rx, ry, rz);
      const count = sGeo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = creamCol.r;
        colors[i * 3 + 1] = creamCol.g;
        colors[i * 3 + 2] = creamCol.b;
      }
      sGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const sMesh = new THREE.Mesh(sGeo, bodyMat);
      sMesh.position.set(
        slot * 0.036,
        -0.015 + Math.abs(slot) * 0.014,
        frontZ - Math.abs(slot) * 0.005
      );
      sMesh.rotation.z = slot * 0.24;
      sMesh.rotation.x = 0.16;
      chestScallopGroup.add(sMesh);
    });
    chestB.bone.add(chestScallopGroup);
  }

  // 4b. Attach layered Hair Studio object directly to Head Bone, conformed to headSdf
  const effectiveHeadTopY = Math.max(
    headTopY + doc.head.endRadius * 0.92,
    crownEndY + crownProf.endRadius * 0.88
  );
  const crownLocalY = effectiveHeadTopY - headCenterY;
  const headSdf = new SdfFieldEvaluator(headSdfPrims, doc.blendSmoothness);
  const layeredHair = buildLayeredHairGroup(
    doc,
    ext,
    crownLocalY,
    doc.head.midRadius * (doc.head.squashX ?? 1),
    doc.head.midRadius * (doc.head.squashZ ?? 1.04),
    {
      headSdf,
      bodyEvaluator: evaluator,
      neckBaseY,
      headBonePos: headPos.clone(),
      headBotY,
      crownEndY,
      headForwardTilt: doc.headForwardTilt,
      crownOffsetZ: crownProf.offsetZ,
      eyeLocalY: doc.eyeHeight,
      eyeSpacing: doc.eyeSpacing,
      eyeRadius: doc.eyeSize * 0.82,
      deformHeadPoint: hasHeadShapeDeform ? deformHeadShellPoint : undefined,
    }
  );
  if (layeredHair) {
    headB.bone.add(layeredHair);
  }

  // 4c. Attach bone-skinned 3D grass-style fur coat / scale shingles & dorsal spikes/quills
  buildSurfaceCoatAndSpikes(
    root,
    skeleton,
    bones,
    mcResult.geometry,
    mcResult.partWeights,
    ext.surfaceCoat,
    ext.spikes,
    headCenterY,
    headPos.z,
    excludedCoatBones,
    {
      eyeSpacing: doc.eyeSpacing,
      eyeHeight: doc.eyeHeight,
      eyeRadius: doc.eyeSize * 0.85,
      hasMuzzle,
      muzzleEndPt,
      eyeCenterZ: baseHeadDepthZ,
      mouthAnchorY,
      earCenters: earCentersWorld,
      earRadius: 0.064 * doc.earSize,
      bellyMainTopY: bellyYTop,
    },
    mcResult.seamZones,
    extraFurHosts,
    evaluator,
    evalBellyPatchMask,
    ext.detailMaterials.coat,
    ext.detailMaterials.spikes
  );

  // 5. Surface-Mounted Facial Features (Parented to Head Bone)
  const eyelidsOut: BuiltCharacterAsset['eyelids'] = [];
  const headWorldInverse = new THREE.Matrix4().copy(headB.bone.matrixWorld).invert();
  const headWorldQ = new THREE.Quaternion();
  headB.bone.getWorldQuaternion(headWorldQ);
  const headWorldQInv = headWorldQ.clone().invert();

  const placeSurfaceHit = (
    proj: { point: THREE.Vector3; normal: THREE.Vector3 },
    object: THREE.Object3D,
    surfaceBias = 0.0,
    normalBlendForward = 0.45
  ) => {
    const deformedPt = hasHeadVertexSculpt
      ? deformHeadSurfacePoint(proj.point.clone())
      : proj.point.clone();
    const deformedNormal = hasHeadVertexSculpt
      ? evalHeadDeformedNormal(
          proj.point.x,
          proj.point.y,
          proj.point.z,
          proj.normal.x,
          proj.normal.y,
          proj.normal.z,
          1.0,
          new THREE.Vector3()
        )
      : proj.normal.clone();
    const finalWorldPos = deformedPt.addScaledVector(deformedNormal, surfaceBias);
    const localPos = finalWorldPos.clone().applyMatrix4(headWorldInverse);
    object.position.copy(localPos);

    const blendedFwd = deformedNormal
      .clone()
      .multiplyScalar(1 - normalBlendForward)
      .add(new THREE.Vector3(0, 0, normalBlendForward))
      .normalize();
    const qWorld = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), blendedFwd);
    object.quaternion.copy(headWorldQInv).multiply(qWorld);
    headB.bone.add(object);
  };

  const attachToHeadSurface = (
    worldAnchor: THREE.Vector3,
    outwardDir: THREE.Vector3,
    object: THREE.Object3D,
    surfaceBias = 0.0,
    normalBlendForward = 0.45
  ) => {
    const proj = evaluator.projectPointToSurface(worldAnchor, outwardDir, 20);
    placeSurfaceHit(proj, object, surfaceBias, normalBlendForward);
  };

  /**
   * Projects cranial eyes & eyebrows strictly from inside the skull outward so they land on the
   * cranium/brow socket and never get pulled down onto a protruding horse/fox muzzle tip.
   */
  const attachFromSkullInterior = (
    skullInteriorOrigin: THREE.Vector3,
    outwardDir: THREE.Vector3,
    fallbackExteriorOrigin: THREE.Vector3,
    object: THREE.Object3D,
    surfaceBias = 0.0,
    normalBlendForward = 0.45
  ) => {
    const hit = evaluator.projectOutwardFromInterior(skullInteriorOrigin, outwardDir, 0.65);
    if (hit) {
      placeSurfaceHit(hit, object, surfaceBias, normalBlendForward);
    } else {
      attachToHeadSurface(fallbackExteriorOrigin, outwardDir, object, surfaceBias, normalBlendForward);
    }
  };

  // Eyes (1..6) with independent Left / Right / Both sculpting
  interface EyeSlotSpec {
    side: 'left' | 'right' | 'center';
    xMult: number;
    ySizeOffset: number;
    scale: number;
  }
  const eyeSlots: EyeSlotSpec[] = [];
  if (doc.eyeCount === 1) {
    eyeSlots.push({ side: 'center', xMult: 0, ySizeOffset: 0, scale: 1.28 });
  } else if (doc.eyeCount === 2) {
    eyeSlots.push({ side: 'left', xMult: 1, ySizeOffset: 0, scale: 1 });
    eyeSlots.push({ side: 'right', xMult: -1, ySizeOffset: 0, scale: 1 });
  } else if (doc.eyeCount === 3) {
    eyeSlots.push({ side: 'left', xMult: 1, ySizeOffset: 0, scale: 1 });
    eyeSlots.push({ side: 'right', xMult: -1, ySizeOffset: 0, scale: 1 });
    eyeSlots.push({ side: 'center', xMult: 0, ySizeOffset: 1.45, scale: 0.85 });
  } else if (doc.eyeCount === 4) {
    eyeSlots.push({ side: 'left', xMult: 1, ySizeOffset: 0.55, scale: 0.95 });
    eyeSlots.push({ side: 'right', xMult: -1, ySizeOffset: 0.55, scale: 0.95 });
    eyeSlots.push({ side: 'left', xMult: 1.28, ySizeOffset: -0.9, scale: 0.72 });
    eyeSlots.push({ side: 'right', xMult: -1.28, ySizeOffset: -0.9, scale: 0.72 });
  } else {
    eyeSlots.push({ side: 'left', xMult: 0.82, ySizeOffset: 0.65, scale: 0.88 });
    eyeSlots.push({ side: 'right', xMult: -0.82, ySizeOffset: 0.65, scale: 0.88 });
    eyeSlots.push({ side: 'left', xMult: 1.42, ySizeOffset: -0.15, scale: 0.68 });
    eyeSlots.push({ side: 'right', xMult: -1.42, ySizeOffset: -0.15, scale: 0.68 });
    eyeSlots.push({ side: 'left', xMult: 0.72, ySizeOffset: -0.95, scale: 0.6 });
    eyeSlots.push({ side: 'right', xMult: -0.72, ySizeOffset: -0.95, scale: 0.6 });
  }

  const catchlightMat = new THREE.MeshBasicMaterial({
    color: '#FFFFFF',
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
  });
  const createEyeMaterials = (cfg: CharacterEyeSideConfig) => ({
    scleraMat: new THREE.MeshStandardMaterial({
      color: cfg.scleraColor,
      roughness: 0.18,
      metalness: 0.02,
    }),
    irisMat: new THREE.MeshStandardMaterial({
      color: cfg.irisColor,
      roughness: 0.25,
      metalness: 0.05,
      emissive: cfg.pupilStyle === 'glow' ? new THREE.Color(cfg.irisColor) : new THREE.Color('#000000'),
      emissiveIntensity: cfg.pupilStyle === 'glow' ? 0.55 : 0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
    pupilMat: new THREE.MeshStandardMaterial({
      color: doc.pupilColor,
      roughness: 0.12,
      metalness: 0.02,
      emissive: cfg.pupilStyle === 'glow' ? new THREE.Color(doc.pupilColor) : new THREE.Color('#000000'),
      emissiveIntensity: cfg.pupilStyle === 'glow' ? 0.9 : 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
    botLidMat: new THREE.MeshStandardMaterial({
      color: cfg.eyelidColor,
      roughness: doc.detailMaterials?.body
        ? ext.detailMaterials.body.roughness
        : doc.materialFinish === 'glossySlime'
          ? 0.18
          : 0.62,
      metalness: doc.detailMaterials?.body ? ext.detailMaterials.body.metalness : 0.02,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
    }),
    topLidMat: new THREE.MeshStandardMaterial({
      color: cfg.eyelidColor,
      roughness: doc.detailMaterials?.body
        ? ext.detailMaterials.body.roughness
        : doc.materialFinish === 'glossySlime'
          ? 0.18
          : 0.62,
      metalness: doc.detailMaterials?.body ? ext.detailMaterials.body.metalness : 0.02,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -10,
    }),
  });
  const leftEyeMats = createEyeMaterials(ext.eyeSideConfig.left);
  const rightEyeMats = ext.eyeSideConfig.mirrorSides
    ? leftEyeMats
    : createEyeMaterials(ext.eyeSideConfig.right);

  const browRidgeMat = ext.browRidgeEnabled
    ? (() => {
        const m = createClayMaterial(doc.materialFinish);
        applyDetailMaterialSpec(m, ext.detailMaterials.body, 'organic', 0.0024);
        if (coatTextures) {
          if (ext.surfaceCoat.mode.startsWith('scales')) {
            m.map = coatTextures.map;
            m.bumpMap = coatTextures.bumpMap;
            m.bumpScale = coatTextures.bumpScale;
            m.roughnessMap = coatTextures.roughnessMap;
            m.roughness = doc.detailMaterials?.body ? ext.detailMaterials.body.roughness : 0.42;
            m.metalness = doc.detailMaterials?.body ? ext.detailMaterials.body.metalness : 0.08;
          } else {
            m.bumpMap = coatTextures.bumpMap;
            m.bumpScale = coatTextures.bumpScale * 0.55;
            m.roughnessMap = coatTextures.roughnessMap;
            m.roughness = doc.detailMaterials?.body ? ext.detailMaterials.body.roughness : 0.84;
            m.metalness = doc.detailMaterials?.body ? ext.detailMaterials.body.metalness : 0.0;
          }
        }
        return m;
      })()
    : null;
  const bodyBoundsMinY = mcResult.geometry.boundingBox?.min.y ?? 0;

  eyeSlots.forEach((slot, idx) => {
    const isRight = slot.side === 'right';
    const sideCfg =
      slot.side === 'center'
        ? ext.eyeSideConfig.left.enabled
          ? ext.eyeSideConfig.left
          : ext.eyeSideConfig.right
        : isRight
          ? ext.eyeSideConfig.right
          : ext.eyeSideConfig.left;
    if (slot.side === 'center') {
      if (!ext.eyeSideConfig.left.enabled && !ext.eyeSideConfig.right.enabled) return;
    } else if (!sideCfg.enabled) {
      return;
    }

    const mats = isRight ? rightEyeMats : leftEyeMats;
    const epX = slot.xMult * sideCfg.spacing;
    const epY = headCenterY + sideCfg.height + slot.ySizeOffset * sideCfg.size;
    const eyeDepthEmbedFrac = THREE.MathUtils.lerp(0.22, 0.55, sideCfg.flatness);

    const eyeSocket = new THREE.Group();
    eyeSocket.name = `CharEye_${idx}`;

    const r = sideCfg.size * slot.scale;
    const scaledEyeFrame = new THREE.Group();
    scaledEyeFrame.scale.set(r * sideCfg.aspectX, r * sideCfg.aspectY, r * sideCfg.flatness);
    eyeSocket.add(scaledEyeFrame);

    // Concentric sphere stack (1.000 < 1.020 < 1.036 < 1.050 < 1.068 < 1.088)
    // Uniform scaling preserves strict containment for any eye size, aspect, or flatness.
    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mats.scleraMat);
    eyeball.name = `CharEyeSclera_${idx}`;
    eyeball.castShadow = false;
    scaledEyeFrame.add(eyeball);

    // Inner gaze group so pupil + iris + catchlights shift smoothly across the sclera dome
    const gazeFrame = new THREE.Group();
    gazeFrame.name = `CharEye_${idx}_GazeFrame`;
    gazeFrame.rotation.order = 'YXZ';
    const px = THREE.MathUtils.clamp(sideCfg.pupilOffsetX ?? 0, -1.35, 1.35);
    const py = THREE.MathUtils.clamp(sideCfg.pupilOffsetY ?? 0, -1.35, 1.35);
    const mapPupilAngle = (v: number, innerScale: number, maxAngle: number): number => {
      const av = Math.abs(v);
      if (av <= 0.45) return v * innerScale;
      if (av <= 1.0) {
        const t = (av - 0.45) / 0.55;
        return Math.sign(v) * THREE.MathUtils.lerp(0.45 * innerScale, maxAngle, Math.pow(t, 1.05));
      }
      const t = Math.min(1, (av - 1.0) / 0.35);
      return Math.sign(v) * THREE.MathUtils.lerp(maxAngle, maxAngle * 1.18, t);
    };
    const yawSideSign = slot.xMult < 0 ? -1 : 1;
    gazeFrame.rotation.y = yawSideSign * mapPupilAngle(px, 0.62, 1.24);
    gazeFrame.rotation.x = -mapPupilAngle(py, 0.52, 1.18);
    scaledEyeFrame.add(gazeFrame);

    const irisRadius = THREE.MathUtils.clamp(sideCfg.pupilSize * 1.28, 0.24, 0.88);
    const iris = new THREE.Mesh(
      createConformingSphereDiscGeometry(irisRadius, irisRadius, 1.02, 32, 10),
      mats.irisMat
    );
    gazeFrame.add(iris);

    const pScale = THREE.MathUtils.clamp(sideCfg.pupilSize * 0.78, 0.18, 0.75);
    const pupilRx =
      sideCfg.pupilStyle === 'catSlit'
        ? pScale * 0.32
        : sideCfg.pupilStyle === 'oval'
          ? pScale * 0.75
          : pScale;
    const pupilRy =
      sideCfg.pupilStyle === 'catSlit' || sideCfg.pupilStyle === 'oval'
        ? Math.min(irisRadius * 0.92, pScale * 1.15)
        : pScale;
    const pupil = new THREE.Mesh(
      createConformingSphereDiscGeometry(pupilRx, pupilRy, 1.036, 32, 8),
      mats.pupilMat
    );
    gazeFrame.add(pupil);

    const specMainRadius = THREE.MathUtils.clamp(irisRadius * 0.22, 0.075, 0.155);
    const specMainDist = THREE.MathUtils.clamp(irisRadius * 0.62, 0.16, 0.44);
    const specMain = new THREE.Mesh(
      createConformingSphereDiscGeometry(
        specMainRadius,
        specMainRadius,
        1.05,
        18,
        4,
        specMainDist * 0.635,
        specMainDist * 0.772
      ),
      catchlightMat
    );
    gazeFrame.add(specMain);
    if (sideCfg.pupilStyle === 'starry') {
      const specSubRadius = THREE.MathUtils.clamp(irisRadius * 0.13, 0.045, 0.09);
      const specSubDist = THREE.MathUtils.clamp(irisRadius * 0.56, 0.14, 0.35);
      const specSub = new THREE.Mesh(
        createConformingSphereDiscGeometry(
          specSubRadius,
          specSubRadius,
          1.05,
          14,
          3,
          -specSubDist * 0.678,
          -specSubDist * 0.735
        ),
        catchlightMat
      );
      gazeFrame.add(specSub);
    }

    if (sideCfg.eyelidEnabled) {
      const topMinOpen = -Math.PI * 0.44;
      const topMaxClose = Math.PI * 0.5;
      const restFrac = THREE.MathUtils.clamp(sideCfg.eyelidRestHeight, 0, 1);

      // Wrapper group rotates the entire eyelid assembly (top + bottom lids together) around Z without fighting blink animation
      const eyelidFrame = new THREE.Group();
      eyelidFrame.name = `CharEye_${idx}_EyelidRotate`;
      const lidTiltSideSign = slot.side === 'center' ? 1 : slot.xMult >= 0 ? -1 : 1;
      eyelidFrame.rotation.z = THREE.MathUtils.degToRad(
        THREE.MathUtils.clamp(sideCfg.eyelidTiltDeg ?? 0, -45, 45) * lidTiltSideSign
      );
      scaledEyeFrame.add(eyelidFrame);

      const topLidPivot = new THREE.Group();
      topLidPivot.name = `CharEye_${idx}_EyelidTop`;
      topLidPivot.rotation.x = THREE.MathUtils.lerp(topMinOpen, topMaxClose, restFrac);
      topLidPivot.userData = {
        eyelidRole: 'top',
        restClosedFrac: restFrac,
        minOpenRad: topMinOpen,
        maxCloseRad: topMaxClose,
        autoBlink: doc.autoBlink,
      };
      const topLidShell = new THREE.Mesh(
        new THREE.SphereGeometry(1.088, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.5),
        mats.topLidMat
      );
      topLidShell.castShadow = false;
      topLidPivot.add(topLidShell);
      if (ext.humanoidStyle === 'stylized') {
        // Subtle dark upper eyelash rim moving naturally with blink along the lower rim of the top eyelid
        const lashRim = new THREE.Mesh(
          new THREE.TorusGeometry(1.092, 0.044, 8, 28, Math.PI * 1.06),
          new THREE.MeshStandardMaterial({
            color: '#22140E',
            roughness: 0.48,
            metalness: 0.02,
          })
        );
        lashRim.rotation.x = Math.PI * 0.5;
        lashRim.rotation.z = -Math.PI * 0.03;
        topLidPivot.add(lashRim);
      }
      eyelidFrame.add(topLidPivot);
      eyelidsOut.push({
        node: topLidPivot,
        role: 'top',
        minOpenRad: topMinOpen,
        maxCloseRad: topMaxClose,
        restClosedFrac: restFrac,
      });

      if (sideCfg.eyelidLowerEnabled) {
        const botMinOpen = Math.PI * 0.46;
        const botMaxClose = -Math.PI * 0.02;
        const botRestFrac = restFrac * 0.35;
        const botLidPivot = new THREE.Group();
        botLidPivot.name = `CharEye_${idx}_EyelidBottom`;
        botLidPivot.rotation.x = THREE.MathUtils.lerp(botMinOpen, botMaxClose, botRestFrac);
        botLidPivot.userData = {
          eyelidRole: 'bottom',
          restClosedFrac: botRestFrac,
          minOpenRad: botMinOpen,
          maxCloseRad: botMaxClose,
          autoBlink: doc.autoBlink,
        };
        const botLidShell = new THREE.Mesh(
          new THREE.SphereGeometry(1.068, 32, 20, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
          mats.botLidMat
        );
        botLidPivot.add(botLidShell);
        eyelidFrame.add(botLidPivot);
        eyelidsOut.push({
          node: botLidPivot,
          role: 'bottom',
          minOpenRad: botMinOpen,
          maxCloseRad: botMaxClose,
          restClosedFrac: botRestFrac,
        });
      }
    }

    const skullTopRef = Math.max(
      headTopY + doc.head.endRadius * 0.45,
      crownEndY + crownProf.endRadius * 0.35
    );
    const skullOrigin = new THREE.Vector3(
      epX * 0.18,
      THREE.MathUtils.clamp(epY, headBotY + 0.02, skullTopRef) * 0.55 + headCenterY * 0.45,
      doc.headForwardTilt - doc.head.midRadius * 0.08
    );
    const skullTarget = new THREE.Vector3(epX, epY, baseHeadDepthZ);
    const rayDir = skullTarget.clone().sub(skullOrigin).normalize();
    const fallbackOrigin = new THREE.Vector3(epX, epY, baseHeadDepthZ + 0.035);
    const bias = r * sideCfg.flatness * (1 - eyeDepthEmbedFrac * 1.35) + sideCfg.depthOffset;
    const highEyeBlendFwd =
      epY > headTopY
        ? THREE.MathUtils.lerp(
            0.45,
            0.74,
            THREE.MathUtils.clamp((epY - headTopY) / Math.max(0.08, doc.head.endRadius), 0, 1)
          )
        : 0.45;
    const eyeHit = evaluator.projectOutwardFromInterior(skullOrigin, rayDir, 0.65);
    if (eyeHit) {
      if (epY > eyeHit.point.y + 0.008) {
        eyeHit.point.y += (epY - eyeHit.point.y) * 0.85;
      }
      placeSurfaceHit(eyeHit, eyeSocket, bias, highEyeBlendFwd);
    } else {
      attachToHeadSurface(fallbackOrigin, rayDir, eyeSocket, bias, highEyeBlendFwd);
    }

    // High-resolution sculpted supraorbital brow ridge hugging this eye's exact contour & tapering into the head
    if (ext.browRidgeEnabled && browRidgeMat && (ext.browRidgeApplyAllEyes || idx < 2)) {
      const browSideCfg =
        slot.side === 'right'
          ? ext.browRidgeSideConfig.right
          : slot.side === 'left'
            ? ext.browRidgeSideConfig.left
            : ext.browRidgeSideConfig.left.enabled
              ? ext.browRidgeSideConfig.left
              : ext.browRidgeSideConfig.right;
      const shouldRenderBrow =
        slot.side === 'center'
          ? ext.browRidgeSideConfig.left.enabled || ext.browRidgeSideConfig.right.enabled
          : browSideCfg.enabled;
      if (shouldRenderBrow) {
        const browMesh = buildSculptedBrowRidgeMesh({
          slotSide: slot.side,
          r,
          ex: r * sideCfg.aspectX,
          ey: r * sideCfg.aspectY,
          ez: r * sideCfg.flatness,
          eyelidEnabled: sideCfg.eyelidEnabled,
          cfg: browSideCfg,
          headColorHex: doc.head.color,
          eyeSocket,
          headWorldInverse,
          headInteriorCenter: headPos,
          evaluator,
          boundsMinY: bodyBoundsMinY,
          material: browRidgeMat,
          slotIndex: idx,
          deformHeadPoint: hasHeadVertexSculpt ? deformHeadSurfacePoint : undefined,
        });
        if (browMesh) {
          headB.bone.add(browMesh);
        }
      }
    }
  });

  // Eyebrows (with brow spacing + independent Left / Right / Both controls + rounded end caps)
  if (doc.eyebrowEnabled) {
    const browSlots: { side: 'left' | 'right' | 'center'; xSign: number; yOffsetMult: number }[] =
      doc.eyeCount === 1
        ? [{ side: 'center', xSign: 0, yOffsetMult: 0 }]
        : doc.eyeCount === 4
          ? [
              { side: 'left', xSign: 1, yOffsetMult: 0.55 },
              { side: 'right', xSign: -1, yOffsetMult: 0.55 },
            ]
          : doc.eyeCount === 6
            ? [
                { side: 'left', xSign: 1, yOffsetMult: 0.65 },
                { side: 'right', xSign: -1, yOffsetMult: 0.65 },
              ]
            : [
                { side: 'left', xSign: 1, yOffsetMult: 0 },
                { side: 'right', xSign: -1, yOffsetMult: 0 },
              ];

    browSlots.forEach((slot, bIdx) => {
      const browCfg =
        slot.side === 'right'
          ? ext.eyebrowSideConfig.right
          : slot.side === 'left'
            ? ext.eyebrowSideConfig.left
            : ext.eyebrowSideConfig.left.enabled
              ? ext.eyebrowSideConfig.left
              : ext.eyebrowSideConfig.right;
      if (slot.side === 'center') {
        if (!ext.eyebrowSideConfig.left.enabled && !ext.eyebrowSideConfig.right.enabled) return;
      } else if (!browCfg.enabled) {
        return;
      }

      const eyeRef =
        slot.side === 'right' ? ext.eyeSideConfig.right : ext.eyeSideConfig.left;
      const eyeRefY = headCenterY + eyeRef.height + slot.yOffsetMult * eyeRef.size;
      const browX = slot.xSign * browCfg.spacing;
      const browY = eyeRefY + eyeRef.size * eyeRef.aspectY + browCfg.height;

      const browMat = new THREE.MeshStandardMaterial({
        color: browCfg.color,
        roughness: 0.65,
        metalness: 0.02,
      });
      applyDetailMaterialSpec(browMat, ext.detailMaterials.eyebrows, 'hair', 0.0028);
      const exprTilt = expressionTiltOffset(browCfg.expression);
      const browGroup = new THREE.Group();
      browGroup.name = `CharEyebrow_${bIdx}`;
      const browMeshGroup = createArchBrowGroup(
        browCfg.width,
        browCfg.arch * 0.028,
        browCfg.thickness,
        browMat
      );
      const sideSign = slot.side === 'center' ? 0 : slot.xSign >= 0 ? -1 : 1;
      browMeshGroup.rotation.z = THREE.MathUtils.degToRad((browCfg.tiltDeg + exprTilt) * sideSign);
      browGroup.add(browMeshGroup);

      const browSkullTop = Math.max(
        headTopY + doc.head.endRadius * 0.55,
        crownEndY + crownProf.endRadius * 0.45
      );
      const browSkullOrigin = new THREE.Vector3(
        browX * 0.18,
        THREE.MathUtils.clamp(browY, headBotY + 0.04, browSkullTop) * 0.55 +
          headCenterY * 0.45,
        doc.headForwardTilt - doc.head.midRadius * 0.08
      );
      const browTarget = new THREE.Vector3(browX, browY, baseHeadDepthZ);
      const browRayDir = browTarget.clone().sub(browSkullOrigin).normalize();
      const browFallbackOrigin = new THREE.Vector3(browX, browY, baseHeadDepthZ + 0.035);
      const highBrowBlendFwd =
        browY > headTopY
          ? THREE.MathUtils.lerp(
              0.45,
              0.74,
              THREE.MathUtils.clamp((browY - headTopY) / Math.max(0.08, doc.head.endRadius), 0, 1)
            )
          : 0.45;
      const browHit = evaluator.projectOutwardFromInterior(browSkullOrigin, browRayDir, 0.65);
      if (browHit) {
        if (browY > browHit.point.y + 0.008) {
          browHit.point.y += (browY - browHit.point.y) * 0.85;
        }
        placeSurfaceHit(browHit, browGroup, browCfg.thickness * 0.9, highBrowBlendFwd);
      } else {
        attachToHeadSurface(
          browFallbackOrigin,
          browRayDir,
          browGroup,
          browCfg.thickness * 0.9,
          highBrowBlendFwd
        );
      }
    });
  }

  // Beak (when beakStyle !== 'none')
  if (ext.beakStyle !== 'none') {
    const beakGroup = buildBeakGroup(ext);
    const beakY = headCenterY - doc.head.midRadius * 0.16 + ext.beakPosY;
    const rayOrigin = new THREE.Vector3(0, beakY, baseHeadDepthZ + 0.14);
    attachToHeadSurface(rayOrigin, new THREE.Vector3(0, -0.05, 1).normalize(), beakGroup, -0.008, 0.7);
  }

  // Shapeable Nose (when noseStyle !== 'none')
  const noseAnchorY =
    (hasMuzzle ? muzzleEndPt.y + muzzleCfg.segments[4].ry * 0.25 : headCenterY - 0.015) +
    ext.noseOffsetY;
  const noseAnchorZ =
    (hasMuzzle ? muzzleEndPt.z + tipSkinPad : baseHeadDepthZ + 0.14) + ext.noseOffsetZ;
  const noseRayOrigin = new THREE.Vector3(ext.noseOffsetX, noseAnchorY, noseAnchorZ);
  const noseProj = evaluator.projectPointToSurface(
    noseRayOrigin,
    new THREE.Vector3(0, 0.06, 1).normalize(),
    20
  );
  if (ext.noseStyle !== 'none') {
    const noseGroup = buildNoseGroup(ext);
    const bias = ext.noseStyle === 'flatButton' ? 0.004 : -0.002;
    placeSurfaceHit(noseProj, noseGroup, bias, 0.55);
  }

  // Separate Movable Surface-Hugging Nostrils (Horses, Cows, Bulls, Bears, Dogs, Creatures)
  if (ext.nostrilsEnabled) {
    const muzzleColor = hasMuzzle ? muzzleCfg.color : doc.head.color;
    const ang = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(ext.nostrilSideAngleDeg, 2, 98));
    const surfOffset = THREE.MathUtils.clamp(ext.nostrilSurfaceOffset, -0.015, 0.015);

    ([-1, 1] as const).forEach((side) => {
      const cavityInfo = nostrilCavities[side];
      const nostrilGroup = buildSculptedMuzzleNostrilGroup(ext, side, muzzleColor, {
        includePit: !(cavityInfo?.carved),
        sampleSurfaceOffset: cavityInfo?.frame.sampleSurfaceOffset,
        roughness: bodyMat.roughness,
        metalness: bodyMat.metalness,
      });
      // Ray starts inside muzzle centerline and marches outward at +/- ang to kiss the exact surface normal!
      const dir = new THREE.Vector3(side * Math.sin(ang), 0.12, Math.cos(ang)).normalize();
      attachFromSkullInterior(
        nostrilAxisCenter,
        dir,
        nostrilAxisCenter,
        nostrilGroup,
        -0.0008 + surfOffset,
        0.12
      );
    });
  }

  // Mouth (Closed curves with rounded ends OR Open inset black cavity with tongue & teeth + Left/Right/Both controls)
  const leftMouth = ext.mouthSideConfig.left;
  const rightMouth = ext.mouthSideConfig.right;
  const mouthFallbackProj =
    cachedMouthSurfHit ??
    evaluator.projectPointToSurface(
      new THREE.Vector3(0, mouthAnchorY, mouthAnchorZ + tipSkinPad),
      new THREE.Vector3(0, -0.08, 1).normalize(),
      20
    );
  const activeMouthCountPre = (leftMouth.enabled ? 1 : 0) + (rightMouth.enabled ? 1 : 0);
  const mouthCenterAvgOffsetY =
    activeMouthCountPre === 2
      ? (leftMouth.offsetY + rightMouth.offsetY) * 0.5
      : leftMouth.enabled
        ? leftMouth.offsetY
        : rightMouth.enabled
          ? rightMouth.offsetY
          : ext.mouthOffsetY;
  const mouthCenterAvgOffsetZ =
    activeMouthCountPre === 2
      ? (leftMouth.offsetZ + rightMouth.offsetZ) * 0.5
      : leftMouth.enabled
        ? leftMouth.offsetZ
        : rightMouth.enabled
          ? rightMouth.offsetZ
          : ext.mouthOffsetZ;
  const mouthCenterAvgTiltDeg =
    activeMouthCountPre === 2
      ? (leftMouth.tiltDeg + rightMouth.tiltDeg) * 0.5
      : leftMouth.enabled
        ? leftMouth.tiltDeg
        : rightMouth.enabled
          ? rightMouth.tiltDeg
          : ext.mouthTiltDeg;
  const mouthAvgWidth =
    activeMouthCountPre === 2
      ? (leftMouth.widthScale + rightMouth.widthScale) * 0.5
      : leftMouth.enabled
        ? leftMouth.widthScale
        : rightMouth.enabled
          ? rightMouth.widthScale
          : ext.mouthWidthScale;
  const mouthAvgSize =
    activeMouthCountPre === 2
      ? (leftMouth.size + rightMouth.size) * 0.5
      : leftMouth.enabled
        ? leftMouth.size
        : rightMouth.enabled
          ? rightMouth.size
          : doc.mouthSize;

  const hasSculptedMouthRecess = ext.mouthRecess.enabled && ext.beakStyle === 'none';
  if (hasSculptedMouthRecess && mouthRecessFrame) {
    const internalsGroup = buildMouthCavityInternalsGroup(
      ext.mouthRecess,
      mouthRecessFrame,
      headWorldInverse,
      headWorldQInv
    );
    if (internalsGroup) {
      headB.bone.add(internalsGroup);
    }
  }
  if (!hasSculptedMouthRecess && doc.mouthStyle !== 'none' && doc.mouthStyle !== 'beak' && (leftMouth.enabled || rightMouth.enabled)) {
    const activeMouthCount = (leftMouth.enabled ? 1 : 0) + (rightMouth.enabled ? 1 : 0);
    const ms =
      activeMouthCount === 2
        ? (leftMouth.size + rightMouth.size) * 0.5
        : leftMouth.enabled
          ? leftMouth.size
          : rightMouth.size;
    const avgOffsetY =
      activeMouthCount === 2
        ? (leftMouth.offsetY + rightMouth.offsetY) * 0.5
        : leftMouth.enabled
          ? leftMouth.offsetY
          : rightMouth.offsetY;
    const avgOffsetZ =
      activeMouthCount === 2
        ? (leftMouth.offsetZ + rightMouth.offsetZ) * 0.5
        : leftMouth.enabled
          ? leftMouth.offsetZ
          : rightMouth.offsetZ;
    const avgTiltDeg =
      activeMouthCount === 2
        ? (leftMouth.tiltDeg + rightMouth.tiltDeg) * 0.5
        : leftMouth.enabled
          ? leftMouth.tiltDeg
          : rightMouth.tiltDeg;

    const mouthGroup = new THREE.Group();
    mouthGroup.name = 'CharMouth';
    const manualTilt = THREE.MathUtils.degToRad(avgTiltDeg);

    if (isOpenMouth) {
      const openG = buildOpenMouthGroup(ext, ms, hasMuzzle);
      openG.rotation.x = manualTilt;
      mouthGroup.add(openG);
      const baseSurfaceBias = ext.mouthRecessEnabled ? -0.002 : 0.0005;
      const totalBias = baseSurfaceBias + avgOffsetZ;
      if (cachedMouthSurfHit) {
        placeSurfaceHit(cachedMouthSurfHit, mouthGroup, totalBias, 0.08);
      } else {
        const rayOrigin = new THREE.Vector3(0, mouthAnchorY, mouthAnchorZ + tipSkinPad);
        attachToHeadSurface(rayOrigin, new THREE.Vector3(0, -0.08, 1).normalize(), mouthGroup, totalBias, 0.08);
      }
    } else {
      const leftMat = new THREE.MeshStandardMaterial({
        color: leftMouth.color,
        roughness: 0.48,
        metalness: 0.02,
      });
      const rightMat =
        leftMouth.color === rightMouth.color
          ? leftMat
          : new THREE.MeshStandardMaterial({
              color: rightMouth.color,
              roughness: 0.48,
              metalness: 0.02,
            });
      const lS = leftMouth.size;
      const rS = rightMouth.size;
      const lW = leftMouth.widthScale;
      const rW = rightMouth.widthScale;
      const lDy = leftMouth.offsetY - avgOffsetY;
      const rDy = rightMouth.offsetY - avgOffsetY;
      const lDz = leftMouth.offsetZ - avgOffsetZ;
      const rDz = rightMouth.offsetZ - avgOffsetZ;
      const asymTiltDiff = leftMouth.tiltDeg - rightMouth.tiltDeg;
      const lCornerTiltY = Math.sin(THREE.MathUtils.degToRad(asymTiltDiff * 0.5)) * 0.024;
      const rCornerTiltY = -lCornerTiltY;

      const isWideLine = doc.mouthStyle === 'wideLine';
      const muzzleFrontHalfW = hasMuzzle
        ? Math.max(muzzleCfg.segments[3].rx, muzzleCfg.segments[4].rx, 0.082) * 1.04
        : doc.head.midRadius * (doc.head.squashX ?? 1.0) * 0.72;
      const closedBaseW = isWideLine ? muzzleFrontHalfW : 0.048;
      const needsSurfaceWrap = isWideLine || Math.max(lW, rW) > 1.22;

      const rayOrigin = new THREE.Vector3(0, mouthAnchorY, mouthAnchorZ + tipSkinPad);
      const mouthRefProj = evaluator.projectPointToSurface(
        rayOrigin,
        new THREE.Vector3(0, -0.08, 1).normalize(),
        20
      );
      placeSurfaceHit(mouthRefProj, mouthGroup, 0.003 + avgOffsetZ, 0.14);
      const curveHolder = new THREE.Group();
      curveHolder.rotation.x = manualTilt;
      mouthGroup.add(curveHolder);
      mouthGroup.updateMatrixWorld(true);
      curveHolder.updateMatrixWorld(true);
      const holderWorldMat = curveHolder.matrixWorld.clone();
      const holderWorldInv = holderWorldMat.clone().invert();

      let interiorCore = mouthRefProj.point
        .clone()
        .addScaledVector(mouthRefProj.normal, -(hasMuzzle ? Math.min(muzzleCfg.length * 0.55, 0.065) : doc.head.midRadius * 0.45));
      if (evaluator.evaluate(interiorCore.x, interiorCore.y, interiorCore.z) >= -0.004) {
        interiorCore = new THREE.Vector3(0, headCenterY, doc.headForwardTilt);
      }

      const wrapLocalCurvePts = (ctrlPts: THREE.Vector3[]): THREE.Vector3[] => {
        if (!needsSurfaceWrap || ctrlPts.length < 2) return ctrlPts;
        const curve = new THREE.CatmullRomCurve3(ctrlPts, false, 'centripetal', 0.45);
        const samples = 15;
        const wrapped: THREE.Vector3[] = [];
        const cheekCenterZ = doc.headForwardTilt + (doc.head.squashZ ?? 1.04) * doc.head.midRadius * 0.15;
        for (let i = 0; i <= samples; i++) {
          const lp = curve.getPoint(i / samples);
          // When mouth extends past front muzzle half-width, gently sweep Z back toward jaw/cheek sides
          const sideFrac = THREE.MathUtils.clamp(
            (Math.abs(lp.x) - muzzleFrontHalfW * 0.55) / Math.max(0.06, muzzleFrontHalfW * 1.4),
            0,
            1
          );
          const curvedLp = lp.clone();
          curvedLp.z -= sideFrac * sideFrac * (hasMuzzle ? Math.max(0.06, muzzleCfg.length * 0.72) : doc.head.midRadius * 0.48);
          const wp = curvedLp.applyMatrix4(holderWorldMat);
          const shiftedOrigin = new THREE.Vector3(
            interiorCore.x + lp.x * 0.12,
            THREE.MathUtils.lerp(interiorCore.y, wp.y, 0.35),
            THREE.MathUtils.lerp(interiorCore.z, cheekCenterZ, sideFrac * 0.85)
          );
          const rayStart =
            evaluator.evaluate(shiftedOrigin.x, shiftedOrigin.y, shiftedOrigin.z) < -0.004
              ? shiftedOrigin
              : interiorCore;
          const outDir = wp.clone().sub(rayStart).normalize();
          const hit = evaluator.projectOutwardFromInterior(rayStart, outDir, 0.65);
          if (hit) {
            const surfWorld = hit.point.clone().addScaledVector(hit.normal, 0.0028 + avgOffsetZ);
            wrapped.push(surfWorld.applyMatrix4(holderWorldInv));
          } else {
            const fallbackHit = evaluator.projectPointToSurface(
              wp.clone().addScaledVector(outDir, 0.12),
              outDir,
              18
            );
            const surfWorld = fallbackHit.point
              .clone()
              .addScaledVector(fallbackHit.normal, 0.0028 + avgOffsetZ);
            wrapped.push(surfWorld.applyMatrix4(holderWorldInv));
          }
        }
        return wrapped;
      };

      if (doc.mouthStyle === 'catW') {
        // Cute :3 bunny / kitty double-U mouth (Right = -X, Left = +X)
        if (rightMouth.enabled) {
          const rPts = wrapLocalCurvePts([
            new THREE.Vector3(-0.046 * rS * rW, 0.012 * rS + rDy + rCornerTiltY, -0.005 + rDz),
            new THREE.Vector3(-0.023 * rS * rW, -0.012 * rS + rDy * 0.5, 0.006 + rDz * 0.5),
            new THREE.Vector3(0, 0.005 * ms, 0.008),
          ]);
          curveHolder.add(createRoundedCurveMesh(rPts, 0.0072 * rS, rightMat, needsSurfaceWrap ? 18 : 10));
        }
        if (leftMouth.enabled) {
          const lPts = wrapLocalCurvePts([
            new THREE.Vector3(0, 0.005 * ms, 0.008),
            new THREE.Vector3(0.023 * lS * lW, -0.012 * lS + lDy * 0.5, 0.006 + lDz * 0.5),
            new THREE.Vector3(0.046 * lS * lW, 0.012 * lS + lDy + lCornerTiltY, -0.005 + lDz),
          ]);
          curveHolder.add(createRoundedCurveMesh(lPts, 0.0072 * lS, leftMat, needsSurfaceWrap ? 18 : 10));
        }
      } else {
        const rightEndPt =
          doc.mouthStyle === 'smirk'
            ? new THREE.Vector3(-0.042 * rS * rW, 0.004 * rS + rDy + rCornerTiltY, rDz)
            : doc.mouthStyle === 'frown'
              ? new THREE.Vector3(-0.044 * rS * rW, -0.012 * rS + rDy + rCornerTiltY, -0.005 * rS + rDz)
              : isWideLine
                ? new THREE.Vector3(-closedBaseW * rS * rW, 0.011 * rS + rDy + rCornerTiltY, rDz)
                : new THREE.Vector3(-0.048 * rS * rW, 0.016 * rS + rDy + rCornerTiltY, -0.006 * rS + rDz);
        const centerPt =
          doc.mouthStyle === 'smirk'
            ? new THREE.Vector3(0, -0.005 * ms, 0.008 * ms)
            : doc.mouthStyle === 'frown'
              ? new THREE.Vector3(0, 0.012 * ms, 0.008 * ms)
              : isWideLine
                ? new THREE.Vector3(0, -0.005 * ms, 0.004 * ms)
                : new THREE.Vector3(0, -0.014 * ms, 0.008 * ms);
        const leftEndPt =
          doc.mouthStyle === 'smirk'
            ? new THREE.Vector3(0.045 * lS * lW, 0.018 * lS + lDy + lCornerTiltY, -0.004 * lS + lDz)
            : doc.mouthStyle === 'frown'
              ? new THREE.Vector3(0.044 * lS * lW, -0.012 * lS + lDy + lCornerTiltY, -0.005 * lS + lDz)
              : isWideLine
                ? new THREE.Vector3(closedBaseW * lS * lW, 0.011 * lS + lDy + lCornerTiltY, lDz)
                : new THREE.Vector3(0.048 * lS * lW, 0.016 * lS + lDy + lCornerTiltY, -0.006 * lS + lDz);

        const tubeRadius = (isWideLine ? 0.0068 : 0.0082) * ms;
        const tubeSegs = needsSurfaceWrap ? 26 : 14;

        if (leftMouth.enabled && rightMouth.enabled && leftMouth.color === rightMouth.color) {
          const pts = isWideLine
            ? wrapLocalCurvePts([
                rightEndPt,
                new THREE.Vector3(rightEndPt.x * 0.52, -0.003 * rS + rDy * 0.4, rightEndPt.z * 0.4),
                centerPt,
                new THREE.Vector3(leftEndPt.x * 0.52, -0.003 * lS + lDy * 0.4, leftEndPt.z * 0.4),
                leftEndPt,
              ])
            : wrapLocalCurvePts([rightEndPt, centerPt, leftEndPt]);
          curveHolder.add(createRoundedCurveMesh(pts, tubeRadius, leftMat, tubeSegs));
        } else {
          if (rightMouth.enabled) {
            const rMid = rightEndPt.clone().lerp(centerPt, 0.5);
            rMid.y = (rightEndPt.y + centerPt.y) * 0.5 - 0.003 * rS;
            curveHolder.add(
              createRoundedCurveMesh(wrapLocalCurvePts([rightEndPt, rMid, centerPt]), (isWideLine ? 0.0068 : 0.0082) * rS, rightMat, needsSurfaceWrap ? 18 : 10)
            );
          }
          if (leftMouth.enabled) {
            const lMid = centerPt.clone().lerp(leftEndPt, 0.5);
            lMid.y = (centerPt.y + leftEndPt.y) * 0.5 - 0.003 * lS;
            curveHolder.add(
              createRoundedCurveMesh(wrapLocalCurvePts([centerPt, lMid, leftEndPt]), (isWideLine ? 0.0068 : 0.0082) * lS, leftMat, needsSurfaceWrap ? 18 : 10)
            );
          }
        }

        if (doc.mouthStyle === 'fangs') {
          const fangMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.25 });
          if (rightMouth.enabled) {
            const fang = new THREE.Mesh(new THREE.ConeGeometry(0.009 * rS, 0.026 * rS, 8), fangMat);
            fang.rotation.x = Math.PI;
            fang.position.set(-0.026 * rS * rW, 0.002 * rS + rDy * 0.6 + rCornerTiltY * 0.5, 0.005 * rS + rDz * 0.6);
            curveHolder.add(fang);
          }
          if (leftMouth.enabled) {
            const fang = new THREE.Mesh(new THREE.ConeGeometry(0.009 * lS, 0.026 * lS, 8), fangMat);
            fang.rotation.x = Math.PI;
            fang.position.set(0.026 * lS * lW, 0.002 * lS + lDy * 0.6 + lCornerTiltY * 0.5, 0.005 * lS + lDz * 0.6);
            curveHolder.add(fang);
          }
        }
      }
    }
  }

  // 5a-2. Beard, Mustache, Sideburns & Painted-On Stubble (conformed to head size, nose & mouth)
  {
    const probeSideHit = headSdf.projectOutwardFromInterior(
      headPos,
      new THREE.Vector3(1, 0, 0),
      0.85
    );
    const probeFrontHit = headSdf.projectOutwardFromInterior(
      headPos,
      new THREE.Vector3(0, 0, 1),
      0.85
    );
    const measuredHeadRx = Math.max(
      0.08,
      probeSideHit ? Math.abs(probeSideHit.point.x - headPos.x) : doc.head.midRadius * (doc.head.squashX ?? 1)
    );
    const measuredHeadRz = Math.max(
      0.08,
      probeFrontHit ? Math.abs(probeFrontHit.point.z - headPos.z) : doc.head.midRadius * (doc.head.squashZ ?? 1.04)
    );
    const measuredHeadRy = Math.max(
      measuredHeadRx * 0.72,
      (effectiveHeadTopY - Math.min(headBotY, jawEndY)) * 0.5
    );

    const hairTempleWorldY = headPos.y + ext.hairOffsetY + 0.02;
    const facialHairGroup = buildFacialHairGroup(doc, ext.facialHair, {
      evaluator,
      headBone: headB.bone,
      headPos: headPos.clone(),
      headBotY,
      headTopY: effectiveHeadTopY,
      headRadiusX: measuredHeadRx,
      headRadiusY: measuredHeadRy,
      headRadiusZ: measuredHeadRz,
      jawEndY,
      jawEndZ,
      hasMuzzle,
      muzzleStartPt: muzzleStartPt.clone(),
      muzzleEndPt: muzzleEndPt.clone(),
      muzzleDir: muzzleDir.clone(),
      muzzleWidth: hasMuzzle ? muzzleCfg.segments[4].rx : measuredHeadRx * 0.45,
      muzzleHeight: hasMuzzle ? muzzleCfg.segments[4].ry : measuredHeadRy * 0.35,
      noseSurfacePt: deformHeadSurfacePoint(noseProj.point.clone()),
      noseRadiusX:
        ext.noseStyle === 'none'
          ? 0.011 * (measuredHeadRx / 0.19)
          : Math.max(0.01, ext.noseSize * ext.noseScaleX * 1.05),
      noseRadiusY:
        ext.noseStyle === 'none'
          ? 0.01 * (measuredHeadRx / 0.19)
          : Math.max(0.01, ext.noseSize * ext.noseScaleY * 1.05),
      mouthSurfacePt: deformHeadSurfacePoint(mouthFallbackProj.point.clone()).addScaledVector(
        mouthFallbackProj.normal,
        mouthCenterAvgOffsetZ
      ),
      mouthHalfWidth:
        doc.mouthStyle === 'none'
          ? 0.032 * (measuredHeadRx / 0.19)
          : (doc.mouthStyle === 'wideLine'
              ? (hasMuzzle
                  ? Math.max(muzzleCfg.segments[3].rx, muzzleCfg.segments[4].rx, 0.082) * 1.04
                  : measuredHeadRx * 0.72)
              : 0.048) *
            mouthAvgSize *
            mouthAvgWidth,
      mouthHalfHeight:
        doc.mouthStyle === 'none'
          ? 0.01 * (measuredHeadRx / 0.19)
          : isOpenMouth
            ? 0.032 * mouthAvgSize * ext.mouthOpenAmount
            : 0.014 * mouthAvgSize,
      mouthTiltRad: THREE.MathUtils.degToRad(mouthCenterAvgTiltDeg),
      leftMouthOffsetY: leftMouth.offsetY - mouthCenterAvgOffsetY,
      rightMouthOffsetY: rightMouth.offsetY - mouthCenterAvgOffsetY,
      isOpenMouth,
      hairActive: doc.hairStyle !== 'none',
      hairTempleY: hairTempleWorldY,
      hairSideOffsetX: ext.hairOffsetX,
      skinColorHex: doc.head.color,
      deformHeadPoint: hasHeadVertexSculpt ? deformHeadSurfacePoint : undefined,
      detailMatSpec: ext.detailMaterials.facialHair,
    });
    if (facialHairGroup) {
      headB.bone.add(facialHairGroup);
    }
  }

  // 5b. Layered Bone-Mounted Fun Addons (Eyewear, Headwear & Back/Shoulder Gear)
  buildLayeredAddons(
    doc,
    ext,
    headB.bone,
    chestB.bone,
    neckB.bone,
    crownLocalY,
    headCenterY,
    baseHeadDepthZ,
    attachFromSkullInterior
  );

  root.updateMatrixWorld(true);

  // 5c. Mount zero-breakage body-conformed Character Maker wardrobe when requested (GLB export & world instances)
  if (includeWardrobe && doc.wardrobe && Object.values(doc.wardrobe).some(Boolean)) {
    mountCharacterMakerWardrobe(root, doc.wardrobe);
    root.updateMatrixWorld(true);
  }

  const tailAnchorPos =
    tailBones.length >= 2
      ? tailBones[1].pos.clone().lerp(tailBones[tailBones.length - 1].pos, 0.45)
      : new THREE.Vector3(0, hipY + 0.04, -doc.hips.endRadius * 0.9);
  const extraArmAnchorPos = extraArmPos
    ? extraArmPos.lSh.clone().lerp(extraArmPos.lEl, 0.65)
    : new THREE.Vector3(shoulderX * 0.9, shoulderY + doc.extraArmHeightOffset, 0.04);
  const extraLegAnchorPos = extraLegPos
    ? extraLegPos.lHip.clone().lerp(extraLegPos.lKn, 0.5)
    : new THREE.Vector3(hipX * 1.15, hipY * 0.65, -doc.extraLegRearOffset);

  const partAnchors = [
    { key: 'head', worldPos: headPos },
    { key: 'headCrown', worldPos: new THREE.Vector3(0, (crownStartY + crownEndY) * 0.5, doc.headForwardTilt + crownProf.offsetZ) },
    { key: 'headJaw', worldPos: new THREE.Vector3(0, (jawStartY + jawEndY) * 0.5, (jawStartZ + jawEndZ) * 0.5) },
    { key: 'neck', worldPos: new THREE.Vector3(0, (neckBoneY + neckTopY) * 0.5, neckTopZ * 0.5) },
    { key: 'torso', worldPos: new THREE.Vector3(0, (chestY + torsoSpineTopY) * 0.5, 0) },
    { key: 'belly', worldPos: spinePos },
    { key: 'hips', worldPos: hipsCenterPos },
    { key: 'muzzle', worldPos: muzzleStartPt.clone().lerp(muzzleEndPt, 0.5) },
    { key: 'upperArm', worldPos: lShoulderPos.clone().lerp(lElbowPos, 0.5) },
    { key: 'lowerArm', worldPos: lElbowPos.clone().lerp(lWristPos, 0.5) },
    { key: 'upperLeg', worldPos: lHipPos.clone().lerp(lKneePos, 0.5) },
    { key: 'lowerLeg', worldPos: lKneePos.clone().lerp(lAnklePos, 0.5) },
    { key: 'tail', worldPos: tailAnchorPos },
    { key: 'extraArm', worldPos: extraArmAnchorPos },
    { key: 'extraLeg', worldPos: extraLegAnchorPos },
  ];

  let segmentGuides: CharacterSegmentGuide[] | undefined;
  if (includeEditorGuides) {
    segmentGuides = [];
    const evalCapR = (t: number, r0: number, r1: number, r2: number, curv: number): number => {
      const half = t <= 0.5;
      const u = half ? t * 2 : (t - 0.5) * 2;
      const ra = half ? r0 : r1;
      const rb = half ? r1 : r2;
      const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
      const baseR = ra + (rb - ra) * smooth;
      const bow = curv * Math.sin(u * Math.PI) * 0.22 * ((ra + rb) * 0.5);
      return Math.max(0.004, baseR + bow);
    };

    // Add 5-station guide rings for Muzzle if active
    if (hasMuzzle && muzzlePts.length === 5) {
      const mAxis = tupleVec(muzzleDir);
      segmentGuides.push({
        partKey: 'muzzle',
        boneIndex: headB.index,
        rings: muzzlePts.map((pt, idx) => ({
          center: tupleVec(pt),
          axis: mAxis,
          rx: muzzleCfg.segments[idx].rx,
          rz: muzzleCfg.segments[idx].ry,
        })),
        spine: [tupleVec(muzzlePts[0]), tupleVec(muzzlePts[4])],
      });
    }

    // Add Start / Mid / End rings for capsule primitives with a partKey (excluding muzzle which has 5-seg rings)
    for (let i = 0; i < prims.length; i++) {
      const p = prims[i];
      if (p.op === 'sub' || p.kind !== 'capsule' || !p.partKey || p.partKey === 'muzzle') continue;
      // Skip tiny secondary tail spikes/fins, deltoid socket blend, or shoulder bridge to keep guides clean
      if (p.seamZone === 14) continue;
      if (p.partKey === 'torso' && Math.abs(p.a[0] - p.b[0]) > 0.05) continue;
      const ax = p.b[0] - p.a[0];
      const ay = p.b[1] - p.a[1];
      const az = p.b[2] - p.a[2];
      const len = Math.hypot(ax, ay, az);
      const axis: [number, number, number] =
        len > 1e-5 ? [ax / len, ay / len, az / len] : [0, 1, 0];
      const ox = p.oval?.[0] ?? 1;
      const oz = p.oval?.[1] ?? 1;
      const ts = [0.08, 0.5, 0.92];
      const rings = ts.map((t) => {
        const r = evalCapR(t, p.startRadius, p.midRadius, p.endRadius, p.curvature);
        return {
          center: [p.a[0] + ax * t, p.a[1] + ay * t, p.a[2] + az * t] as [number, number, number],
          axis,
          rx: r * ox,
          rz: r * oz,
        };
      });
      segmentGuides.push({
        partKey: p.partKey,
        boneIndex: p.boneA,
        rings,
        spine: [p.a, p.b],
      });
    }
  }

  return {
    root,
    skinnedMesh,
    skeleton,
    bones,
    bonesByName,
    eyelids: eyelidsOut,
    partAnchors,
    vertexCount: mcResult.vertexCount,
    triangleCount: mcResult.triangleCount,
    partWeights: mcResult.partWeights,
    seamZones: mcResult.seamZones,
    seamGaps: mcResult.seamGaps,
    segmentGuides,
  };
}

export async function buildAndExportCharacterDocToGlb(
  doc: CharacterMakerDoc,
  resolution = 52
): Promise<{ buffer: ArrayBuffer; built: BuiltCharacterAsset }> {
  const built = buildCharacterRigAndMesh(doc, resolution);
  const exporter = new GLTFExporter();
  const res = await exporter.parseAsync(built.root, { binary: true });
  if (!(res instanceof ArrayBuffer)) {
    throw new Error('Expected binary ArrayBuffer from GLTFExporter');
  }
  return { buffer: res, built };
}

