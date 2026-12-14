import * as THREE from 'three';
import {
  applyMonsterSculptData,
} from './characters/creatureSculptEngine';
import { installDualQuaternionSkinning } from './rendering/dualQuaternionSkinning';

installDualQuaternionSkinning();
import type {
  CreatureExpressionMood,
  MonsterBlueprint,
  MonsterPartKey,
  MonsterSegmentProfile,
} from '../types/maker';
import {
  polygonizeSdfToGeometry,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from './world/sdfMarchingCubes';
import type {
  MonsterEarRig,
  MonsterEyebrowRig,
  MonsterEyelidRig,
  MonsterSegmentGuide,
  MonsterSegmentGuideRing,
  QuadrupedHeadRig,
  QuadrupedLegRig,
  QuadrupedMonsterRig,
  QuadrupedWingRig,
} from './quadruped/types';
import { MONSTER_SDF_PART_INDEX, resolveMonsterBlueprint } from './quadruped/presetsAndResolve';
import {
  appendDorsalSpikesSdfPrimitives,
  appendEarSocketSdfPrimitives,
  appendHornSdfPrimitives,
  buildDorsalSpikes,
  buildEarAttachment,
  buildHornAttachment,
  buildMonsterBeakAttachment,
  buildMonsterBrowRidgeAttachment,
  buildMonsterWingSide,
  computeEarSkullHit,
  createConformingDiscGeo,
  createConformingStarGeo,
  createSculptedPinGeometry,
  getCachedOrganicSdfSphereGeo,
  isUnifiedSdfSpikeStyle,
  snapToSdfSurface,
  type SdfSnapResult,
} from './quadruped/attachments';
import {
  buildMonsterSurfaceCoat,
  createMonsterClayMaterial,
  createMonsterCoatTextures,
  hexToRgbTuple,
  tupleVec,
  type ExtraMonsterFurHost,
} from './quadruped/surfaceCoat';
import {
  applyVertexPaintStrokesToObject,
  prepareObjectForVertexPainting,
} from './rendering/vertexPainter';

function createOrganicEyelidDomeGeo(
  radius: number,
  segTheta = 18,
  segPhi = 12,
  halfPhi = Math.PI * 0.5
): THREE.BufferGeometry {
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let p = 0; p <= segPhi; p++) {
    const vf = p / segPhi;
    const phi = vf * halfPhi;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    for (let t = 0; t <= segTheta; t++) {
      const uf = t / segTheta;
      const theta = uf * Math.PI * 2;
      const x = -radius * Math.cos(theta) * sinP;
      const y = radius * cosP;
      const z = radius * Math.sin(theta) * sinP;
      verts.push(x, y, z);
      uvs.push(uf, 1 - vf);
    }
  }
  const stride = segTheta + 1;
  for (let p = 0; p < segPhi; p++) {
    for (let t = 0; t < segTheta; t++) {
      const a = p * stride + t;
      const b = a + stride;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export type {
  MonsterEarRig,
  MonsterEyebrowRig,
  MonsterEyelidRig,
  MonsterPresetDef,
  MonsterSegmentGuide,
  MonsterSegmentGuideRing,
  QuadrupedAnimState,
  QuadrupedHeadRig,
  QuadrupedLegRig,
  QuadrupedMonsterRig,
  QuadrupedWingRig,
  ResolvedMonsterBlueprint,
} from './quadruped/types';
export {
  MONSTER_PRESETS,
  MONSTER_SDF_PART_INDEX,
  createDefaultMonsterBlueprint,
  createRandomMonsterBlueprint,
  resolveMonsterBlueprint,
} from './quadruped/presetsAndResolve';
export {
  animateQuadrupedMonster,
  applyQuadrupedPoseOverlay,
  setQuadrupedExpressionMood,
} from './quadruped/animator';

export function buildQuadrupedMonsterMesh(
  rawBlueprint: MonsterBlueprint,
  options?: { resolution?: number; includeGuides?: boolean }
): THREE.Group {
  const bp = resolveMonsterBlueprint(rawBlueprint);
  const root = new THREE.Group();
  root.name = `Monster_${bp.id}`;

  const scale = THREE.MathUtils.clamp(bp.scale ?? 1.0, 0.5, 2.4);
  const legPairs = bp.legPairs ?? 2;
  const headCount = bp.headCount ?? 1;
  const isSpider = bp.headStyle === 'spider' || legPairs === 4;
  const hasWings = bp.wingStyle !== 'none';
  const canFly = Boolean(bp.canFly && hasWings);

  // Calculate ground clearance from leg geometry
  const maxLegHeight = Math.max(
    bp.frontLegs.upper.length + bp.frontLegs.lower.length,
    bp.rearLegs.upper.length + bp.rearLegs.lower.length
  );
  const bendCos = Math.cos(THREE.MathUtils.degToRad(Math.abs(bp.frontLegs.kneeBendDeg) * 0.55));
  const pawRadius = Math.max(0.03, bp.frontLegs.lower.endRadius * 1.1 * bp.frontLegs.pawScale);
  const groundClearance = Math.max(0.24, maxLegHeight * THREE.MathUtils.clamp(bendCos, 0.55, 0.98) * 0.88 + pawRadius);
  const bodyCenterY = groundClearance + Math.max(bp.chest.midRadius, bp.torso.midRadius) * 0.58;

  // ---------------------------------------------------------------------------
  // 1. Hierarchical Skeleton Bones (World coordinates in bind rest pose)
  // ---------------------------------------------------------------------------
  const bones: THREE.Bone[] = [];
  const registerBone = (name: string, parent: THREE.Object3D, worldPos: THREE.Vector3): THREE.Bone => {
    const bone = new THREE.Bone();
    bone.name = name;
    const parentWorld = new THREE.Vector3();
    parent.updateMatrixWorld(true);
    parent.getWorldPosition(parentWorld);
    bone.position.copy(worldPos).sub(parentWorld);
    parent.add(bone);
    bones.push(bone);
    return bone;
  };

  const rootBone = new THREE.Bone();
  rootBone.name = 'MonsterRoot';
  root.add(rootBone);
  bones.push(rootBone);

  const bodyPivotPos = new THREE.Vector3(0, bodyCenterY, 0);
  const bodyPivot = registerBone('MonsterBodyPivot', rootBone, bodyPivotPos);

  const chestPos = new THREE.Vector3(bp.chest.offsetX, bodyCenterY + bp.chest.offsetY, bp.chest.offsetZ);
  const chestBone = registerBone('MonsterChest', bodyPivot, chestPos);

  const torsoPos = new THREE.Vector3(bp.torso.offsetX, bodyCenterY + bp.torso.offsetY + bp.torso.archY, bp.torso.offsetZ);
  const torsoBone = registerBone('MonsterTorso', bodyPivot, torsoPos);

  const hipsPos = new THREE.Vector3(bp.hips.offsetX, bodyCenterY + bp.hips.offsetY, bp.hips.offsetZ);
  const hipsBone = registerBone('MonsterHips', bodyPivot, hipsPos);

  const prims: SdfPrimitive[] = [];
  const guideRings: MonsterSegmentGuide[] = [];
  const addCapsuleWithGuide = (
    partKey: MonsterPartKey,
    a: THREE.Vector3,
    b: THREE.Vector3,
    prof: MonsterSegmentProfile,
    boneA: number,
    boneB?: number,
    boneLerp = 0,
    seamZone?: number,
    groupOpts?: { sdfGroup?: number; skinGroup?: number; skinJointBridgeGroup?: number }
  ) => {
    const partIndex = MONSTER_SDF_PART_INDEX[partKey];
    prims.push({
      kind: 'capsule',
      a: tupleVec(a),
      b: tupleVec(b),
      oval: [THREE.MathUtils.clamp(prof.squashX ?? 1, 0.45, 2.2), THREE.MathUtils.clamp(prof.squashZ ?? 1, 0.45, 2.2)],
      startRadius: Math.max(0.012, prof.startRadius),
      midRadius: Math.max(0.012, prof.midRadius),
      endRadius: Math.max(0.012, prof.endRadius),
      curvature: prof.curvature,
      blendScale: prof.blendScale,
      color: hexToRgbTuple(prof.color),
      boneA,
      boneB,
      boneLerp,
      partIndex,
      seamZone: seamZone ?? partIndex,
      sdfGroup: groupOpts?.sdfGroup ?? 0,
      skinGroup: groupOpts?.skinGroup ?? 0,
      skinJointBridgeGroup: groupOpts?.skinJointBridgeGroup,
    });
    if (options?.includeGuides) {
      const axisVec = b.clone().sub(a);
      const axis: [number, number, number] =
        axisVec.lengthSq() > 1e-6 ? tupleVec(axisVec.normalize()) : [0, 1, 0];
      const ox = THREE.MathUtils.clamp(prof.squashX ?? 1, 0.45, 2.2);
      const oz = THREE.MathUtils.clamp(prof.squashZ ?? 1, 0.45, 2.2);
      const midPt = a.clone().lerp(b, 0.5);
      guideRings.push({
        partKey,
        boneIndex: boneA,
        rings: [
          { center: tupleVec(a), axis, rx: prof.startRadius * ox, rz: prof.startRadius * oz },
          { center: tupleVec(midPt), axis, rx: prof.midRadius * ox, rz: prof.midRadius * oz },
          { center: tupleVec(b), axis, rx: prof.endRadius * ox, rz: prof.endRadius * oz },
        ],
        spine: [tupleVec(a), tupleVec(b)],
      });
    }
  };

  // Chest, Mid Torso & Hips SDF Capsules
  const chestBack = chestPos.clone().add(new THREE.Vector3(0, -0.01, -bp.chest.length * 0.5));
  const chestFront = chestPos.clone().add(new THREE.Vector3(0, 0.02, bp.chest.length * 0.5));
  addCapsuleWithGuide('chest', chestBack, chestFront, bp.chest, bones.indexOf(chestBone), bones.indexOf(torsoBone), 0.35);

  const torsoBack = torsoPos.clone().add(new THREE.Vector3(0, 0, -bp.torso.length * 0.5));
  const torsoFront = torsoPos.clone().add(new THREE.Vector3(0, 0, bp.torso.length * 0.5));
  addCapsuleWithGuide('torso', torsoBack, torsoFront, bp.torso, bones.indexOf(torsoBone), bones.indexOf(chestBone), 0.45);

  const hipsBack = hipsPos.clone().add(new THREE.Vector3(0, 0.01, -bp.hips.length * 0.5));
  const hipsFront = hipsPos.clone().add(new THREE.Vector3(0, -0.01, bp.hips.length * 0.5));
  addCapsuleWithGuide('hips', hipsBack, hipsFront, bp.hips, bones.indexOf(hipsBone), bones.indexOf(torsoBone), 0.35);

  if (bp.belly.enabled) {
    const topR = THREE.MathUtils.clamp(bp.belly.topReach ?? 1.0, 0.4, 1.8);
    const botR = THREE.MathUtils.clamp(bp.belly.bottomReach ?? 1.0, 0.4, 1.8);
    const pShape = bp.belly.patchShape ?? 'oval';
    const shapeStartMult =
      pShape === 'teardrop' ? 1.15 : pShape === 'chestBib' ? 0.72 : pShape === 'shield' ? 0.78 : 1.0;
    const shapeMidMult = pShape === 'hourglass' ? 0.74 : pShape === 'shield' ? 1.12 : 1.0;
    const shapeEndMult =
      pShape === 'chestBib' ? 1.24 : pShape === 'shield' ? 1.22 : pShape === 'teardrop' ? 0.68 : 1.0;
    const shapeSqX = pShape === 'chestBib' || pShape === 'shield' ? 1.14 : 1.0;
    const bellyBack = bodyPivotPos.clone().add(
      new THREE.Vector3(bp.belly.offsetX, bp.belly.offsetY, bp.belly.offsetZ - bp.belly.length * 0.5 * botR)
    );
    const bellyFront = bodyPivotPos.clone().add(
      new THREE.Vector3(
        bp.belly.offsetX,
        bp.belly.offsetY + (pShape === 'chestBib' ? 0.05 : 0.02),
        bp.belly.offsetZ + bp.belly.length * 0.5 * topR
      )
    );
    const bellyProf: MonsterSegmentProfile = {
      ...bp.belly,
      startRadius: bp.belly.startRadius * shapeStartMult,
      midRadius: bp.belly.midRadius * shapeMidMult,
      endRadius: bp.belly.endRadius * shapeEndMult,
      squashX: bp.belly.squashX * shapeSqX,
    };
    addCapsuleWithGuide('belly', bellyBack, bellyFront, bellyProf, bones.indexOf(torsoBone), bones.indexOf(chestBone), 0.5);
  }

  // ---------------------------------------------------------------------------
  // 2. Multi-Headed Necks, Skulls, Jaws & Sculpted Muzzles
  // ---------------------------------------------------------------------------
  const heads: QuadrupedHeadRig[] = [];
  const mouthAnchors: THREE.Object3D[] = [];
  const headYaws =
    headCount === 1
      ? [0]
      : headCount === 2
        ? [-THREE.MathUtils.degToRad(bp.neck.spreadDeg), THREE.MathUtils.degToRad(bp.neck.spreadDeg)]
        : [-THREE.MathUtils.degToRad(bp.neck.spreadDeg * 1.15), 0, THREE.MathUtils.degToRad(bp.neck.spreadDeg * 1.15)];

  interface HeadBuildInfo {
    headBone: THREE.Bone;
    jawBone: THREE.Bone;
    headIdx: number;
    headCenter: THREE.Vector3;
    headFwd: THREE.Vector3;
    sideRight: THREE.Vector3;
    muzzleStart: THREE.Vector3 | null;
    muzzleTip: THREE.Vector3;
    muzzleDir: THREE.Vector3;
    yawRad: number;
  }
  const headInfos: HeadBuildInfo[] = [];

  for (let h = 0; h < headCount; h++) {
    const yaw = headYaws[h];
    const sideDirX = Math.sin(yaw);
    const fwdDirZ = Math.cos(yaw);
    const pitchRad = THREE.MathUtils.degToRad(bp.neck.pitchDeg);
    const neckRootPos = chestFront.clone().add(
      new THREE.Vector3(
        bp.neck.offsetX + sideDirX * 0.08 * (headCount > 1 ? 1 : 0),
        bp.neck.offsetY,
        bp.neck.offsetZ - 0.04
      )
    );
    const neckDir = new THREE.Vector3(
      sideDirX * Math.cos(pitchRad * 0.6),
      Math.sin(pitchRad),
      fwdDirZ * Math.cos(pitchRad)
    ).normalize();

    const segs = Math.max(2, Math.min(3, Math.round(bp.neck.segments)));
    const neckBones: THREE.Bone[] = [];
    const neckPts: THREE.Vector3[] = [neckRootPos];

    let parentForNeck: THREE.Object3D = chestBone;
    for (let s = 0; s < segs; s++) {
      const f0 = s / segs;
      const f1 = (s + 1) / segs;
      const pEnd = neckRootPos.clone().addScaledVector(neckDir, bp.neck.length * f1);
      // Organic S-curve / U-curve arch on necks (negative curvature dips like a camel, positive arches like a horse)
      const neckCurveAmt = THREE.MathUtils.clamp(
        typeof bp.neck.curvature === 'number' && Math.abs(bp.neck.curvature) > 0.001
          ? bp.neck.curvature
          : 0.08,
        -0.45,
        0.45
      );
      pEnd.y += Math.sin(f1 * Math.PI) * bp.neck.length * neckCurveAmt;
      neckPts.push(pEnd);
      const b = registerBone(`MonsterNeck_${h}_${s}`, parentForNeck, neckPts[s]);
      neckBones.push(b);
      parentForNeck = b;
    }

    for (let s = 0; s < segs; s++) {
      const f0 = s / segs;
      const f1 = (s + 1) / segs;
      const r0 = THREE.MathUtils.lerp(bp.neck.startRadius, bp.neck.endRadius, f0);
      const r1 = THREE.MathUtils.lerp(bp.neck.startRadius, bp.neck.endRadius, f1);
      const segProf: MonsterSegmentProfile = {
        ...bp.neck,
        startRadius: r0,
        midRadius: (r0 + r1) * 0.5,
        endRadius: r1,
      };
      const bA = bones.indexOf(neckBones[s]);
      const bB = s + 1 < segs ? bones.indexOf(neckBones[s + 1]) : bA;
      addCapsuleWithGuide('neck', neckPts[s], neckPts[s + 1], segProf, bA, bB, 0.7);
    }

    const headAnchorPos = neckPts[segs].clone().add(
      new THREE.Vector3(bp.head.offsetX, bp.head.offsetY + 0.02, bp.head.offsetZ)
    );
    const headBone = registerBone(`MonsterHead_${h}`, neckBones[segs - 1], headAnchorPos);
    const headIdx = bones.indexOf(headBone);

    const headFwd = new THREE.Vector3(sideDirX, -Math.sin(THREE.MathUtils.degToRad(bp.head.craniumTiltDeg)) * 0.4, fwdDirZ).normalize();
    const skullBack = headAnchorPos.clone().addScaledVector(headFwd, -bp.head.length * 0.35);
    const skullFront = headAnchorPos.clone().addScaledVector(headFwd, bp.head.length * 0.52);
    addCapsuleWithGuide('head', skullBack, skullFront, bp.head, headIdx, bones.indexOf(neckBones[segs - 1]), 0.15);

    // Sculpted Crown Dome Segment with live guide rings
    const crownAnchor = headAnchorPos.clone().add(
      new THREE.Vector3(
        bp.headCrown.offsetX,
        bp.headCrown.offsetY + bp.head.crownHeight * 0.35 + (bp.head.browFierce > 0.05 ? 0.008 : 0),
        bp.headCrown.offsetZ
      )
    );
    const crownBack = crownAnchor.clone().addScaledVector(headFwd, -bp.headCrown.length * 0.45);
    const crownFront = crownAnchor.clone().addScaledVector(headFwd, bp.headCrown.length * 0.45);
    addCapsuleWithGuide('headCrown', crownBack, crownFront, bp.headCrown, headIdx);

    // Bilateral Sculpted Cheek Puffs
    if ((bp.head.cheekPuff ?? 0) > 0.02) {
      const cheekSideRight = new THREE.Vector3(fwdDirZ, 0, -sideDirX).normalize();
      const cheekAmt = THREE.MathUtils.clamp(bp.head.cheekPuff, 0, 1);
      const cheekRad = bp.head.midRadius * (0.28 + cheekAmt * 0.32);
      const cheekSpreadX = bp.head.midRadius * bp.head.squashX * 0.72 + (bp.head.cheekPosX ?? 0);
      const cheekOffY = -bp.head.midRadius * 0.14 + (bp.head.cheekPosY ?? 0);
      const cheekOffZ = bp.head.length * 0.24 + (bp.head.cheekPosZ ?? 0);
      ([-1, 1] as const).forEach((s) => {
        const cPos = headAnchorPos
          .clone()
          .addScaledVector(cheekSideRight, s * cheekSpreadX)
          .add(new THREE.Vector3(0, cheekOffY, 0))
          .addScaledVector(headFwd, cheekOffZ);
        prims.push({
          kind: 'ellipsoid',
          a: tupleVec(cPos),
          b: [cheekRad * 1.05, cheekRad * 0.88, cheekRad * 1.12],
          startRadius: cheekRad,
          midRadius: cheekRad,
          endRadius: cheekRad,
          curvature: 0,
          blendScale: 0.48,
          color: hexToRgbTuple(bp.head.color),
          boneA: headIdx,
          partIndex: MONSTER_SDF_PART_INDEX.head,
        });
      });
    }

    // Articulated Lower Jaw Bone (for roaring, breathing fire, and gentle panting)
    const jawPivotPos = headAnchorPos.clone().add(
      new THREE.Vector3(
        bp.headJaw.offsetX,
        bp.headJaw.offsetY - bp.head.jawDrop * 0.35,
        bp.headJaw.offsetZ
      )
    );
    const jawBone = registerBone(`MonsterJaw_${h}`, headBone, jawPivotPos);
    const jawIdx = bones.indexOf(jawBone);

    const jawEnd = jawPivotPos.clone().addScaledVector(headFwd, bp.headJaw.length);
    jawEnd.y -= bp.head.jawDrop * 0.65;
    addCapsuleWithGuide('headJaw', jawPivotPos, jawEnd, bp.headJaw, jawIdx, headIdx, 0.25);

    // Upper Sculpted Snout / Muzzle
    let muzzleTip = skullFront.clone();
    let muzzleStart: THREE.Vector3 | null = null;
    let muzzleDir = headFwd.clone();
    if (bp.muzzle.enabled && bp.muzzle.length > 0.015) {
      const mTilt = THREE.MathUtils.degToRad(bp.muzzle.tiltDeg);
      const mDir = new THREE.Vector3(
        sideDirX * Math.cos(mTilt),
        -Math.sin(mTilt),
        fwdDirZ * Math.cos(mTilt)
      ).normalize();
      muzzleDir = mDir.clone();
      const mStart = headAnchorPos.clone().addScaledVector(headFwd, bp.head.length * 0.26);
      mStart.y += bp.muzzle.offsetY;
      mStart.z += bp.muzzle.offsetZ;
      muzzleStart = mStart.clone();
      const mEnd = mStart.clone().addScaledVector(mDir, bp.muzzle.length);
      muzzleTip = mEnd.clone();

      const rStart = bp.muzzle.height;
      const rEnd = Math.max(0.015, bp.muzzle.height * bp.muzzle.taper);
      const mProf: MonsterSegmentProfile = {
        startRadius: rStart,
        midRadius: (rStart + rEnd) * 0.54,
        endRadius: rEnd,
        curvature: 0.12,
        length: bp.muzzle.length,
        squashX: THREE.MathUtils.clamp(bp.muzzle.width / Math.max(0.015, bp.muzzle.height), 0.5, 2.0),
        squashZ: 1.0,
        offsetX: 0,
        offsetY: 0,
        offsetZ: 0,
        blendScale: bp.muzzle.blendScale,
        color: bp.muzzle.color,
      };
      addCapsuleWithGuide('muzzle', mStart, mEnd, mProf, headIdx);

      // Dual cheek whisker pads if splitCleft > 0.05
      if (bp.muzzle.splitCleft > 0.05) {
        const padCenter = mStart.clone().lerp(mEnd, 0.72);
        const sideRight = new THREE.Vector3(fwdDirZ, 0, -sideDirX).normalize();
        const sep = bp.muzzle.width * bp.muzzle.taper * (0.48 + bp.muzzle.splitCleft * 0.28);
        ([-1, 1] as const).forEach((s) => {
          const lobeCenter = padCenter.clone().addScaledVector(sideRight, s * sep);
          lobeCenter.y -= rEnd * 0.2;
          prims.push({
            kind: 'ellipsoid',
            a: tupleVec(lobeCenter),
            b: [rEnd * 0.85, rEnd * 0.78, rEnd * 0.95],
            startRadius: rEnd * 0.78,
            midRadius: rEnd * 0.78,
            endRadius: rEnd * 0.78,
            curvature: 0,
            blendScale: 0.34,
            color: hexToRgbTuple(bp.muzzle.color),
            boneA: headIdx,
            partIndex: MONSTER_SDF_PART_INDEX.muzzle,
          });
        });
      }
    }

    headInfos.push({
      headBone,
      jawBone,
      headIdx,
      headCenter: headAnchorPos,
      headFwd,
      sideRight: new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).normalize(),
      muzzleStart,
      muzzleTip,
      muzzleDir,
      yawRad: yaw,
    });

    const mouthAnchor = new THREE.Object3D();
    mouthAnchor.name = `MonsterMouthAnchor_${h}`;
    const localTip = muzzleTip.clone().sub(headAnchorPos);
    mouthAnchor.position.set(localTip.x, localTip.y - 0.02, localTip.z + 0.03);
    mouthAnchor.rotation.y = yaw;
    headBone.add(mouthAnchor);
    mouthAnchors.push(mouthAnchor);

    heads.push({
      neckBones,
      neckPivot: neckBones[0],
      headPivot: headBone,
      jawPivot: jawBone,
      mouthAnchor,
      eyelids: [],
      eyebrows: [],
      ears: [],
      blushMeshes: [],
      baseNeckYaw: yaw,
      baseNeckPitch: 0,
      headIndex: h,
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Multi-Pedal Legs (Front, Mid, Rear) with Articulated Bones & SDF Clays
  // ---------------------------------------------------------------------------
  const legs: QuadrupedLegRig[] = [];
  const pawAnchorInfos: Array<{
    pairIndex: number;
    side: -1 | 1;
    pos: THREE.Vector3;
    boneIdx: number;
    legGroup: number;
    partKey: MonsterPartKey;
  }> = [];
  const clawColorRgb = hexToRgbTuple(bp.frontLegs.clawColor);

  for (let p = 0; p < legPairs; p++) {
    const legCfg =
      p === 0 ? bp.frontLegs : p === legPairs - 1 ? bp.rearLegs : bp.midLegs;
    const partKey: MonsterPartKey =
      p === 0 ? 'frontLegs' : p === legPairs - 1 ? 'rearLegs' : 'midLegs';
    const pairFrac = (legPairs as number) <= 1 ? 0 : p / (legPairs - 1);
    const baseZ =
      p === 0
        ? bp.frontLegs.hipOffsetZ
        : p === legPairs - 1
          ? bp.rearLegs.hipOffsetZ
          : THREE.MathUtils.lerp(bp.frontLegs.hipOffsetZ, bp.rearLegs.hipOffsetZ, pairFrac) +
            bp.midLegs.hipOffsetZ * 0.25;
    const parentBodyBone =
      p === 0 ? chestBone : p === legPairs - 1 ? hipsBone : torsoBone;

    const stanceRad = THREE.MathUtils.degToRad(legCfg.stanceAngleDeg);
    const kneeRad = THREE.MathUtils.degToRad(legCfg.kneeBendDeg);
    const splayX = legCfg.spiderSplay;

    ([-1, 1] as const).forEach((side) => {
      const hipPos = new THREE.Vector3(
        side * (legCfg.hipSpreadX + legCfg.upper.offsetX),
        bodyCenterY + legCfg.hipOffsetY + legCfg.upper.offsetY,
        baseZ + legCfg.upper.offsetZ
      );
      const upperDir = new THREE.Vector3(
        side * splayX * 0.65,
        -Math.cos(stanceRad),
        Math.sin(stanceRad)
      ).normalize();
      const kneePos = hipPos.clone().addScaledVector(upperDir, legCfg.upper.length);

      const lowerDir = new THREE.Vector3(
        side * splayX * 0.25,
        -Math.cos(stanceRad + kneeRad),
        Math.sin(stanceRad + kneeRad)
      ).normalize();
      const pawPos = kneePos.clone().addScaledVector(lowerDir, legCfg.lower.length);
      pawPos.y = Math.max(pawRadius * 0.9, pawPos.y);

      const hipBone = registerBone(`Leg_${p}_${side < 0 ? 'L' : 'R'}_Hip`, parentBodyBone, hipPos);
      const kneeBone = registerBone(`Leg_${p}_${side < 0 ? 'L' : 'R'}_Knee`, hipBone, kneePos);
      const pawBone = registerBone(`Leg_${p}_${side < 0 ? 'L' : 'R'}_Paw`, kneeBone, pawPos);

      const hipIdx = bones.indexOf(hipBone);
      const kneeIdx = bones.indexOf(kneeBone);
      const pawIdx = bones.indexOf(pawBone);
      const legGroup = 1 + p * 2 + (side > 0 ? 1 : 0);

      // Hip/shoulder socket pad inside core body island (sdfGroup: 0) bridges skinning & clay smoothly into isolated legGroup
      const parentPartKey: MonsterPartKey =
        p === 0 ? 'chest' : p === legPairs - 1 ? 'hips' : 'torso';
      const parentBoneIdx = bones.indexOf(parentBodyBone);
      const hipSocketR = Math.max(0.02, Math.min(legCfg.upper.startRadius * 0.9, 0.22));
      const hipSocketIn = hipPos.clone().lerp(new THREE.Vector3(0, hipPos.y, hipPos.z), 0.35);
      const hipSocketOut = hipPos
        .clone()
        .addScaledVector(upperDir, Math.min(0.032, legCfg.upper.length * 0.22));
      prims.push({
        kind: 'capsule',
        a: tupleVec(hipSocketIn),
        b: tupleVec(hipSocketOut),
        startRadius: hipSocketR * 0.96,
        midRadius: hipSocketR,
        endRadius: hipSocketR * 0.98,
        curvature: 0,
        blendScale: 0.45,
        color: hexToRgbTuple(bp[parentPartKey].color),
        boneA: parentBoneIdx,
        boneB: hipIdx,
        boneLerp: 0.65,
        partIndex: MONSTER_SDF_PART_INDEX[parentPartKey],
        seamZone: MONSTER_SDF_PART_INDEX[partKey],
        sdfGroup: 0,
        skinGroup: 0,
        skinJointBridgeGroup: legGroup,
      });

      addCapsuleWithGuide(partKey, hipPos, kneePos, legCfg.upper, hipIdx, kneeIdx, 0.72, undefined, {
        sdfGroup: legGroup,
        skinGroup: legGroup,
        skinJointBridgeGroup: 0,
      });
      addCapsuleWithGuide(partKey, kneePos, pawPos, legCfg.lower, kneeIdx, pawIdx, 0.65, undefined, {
        sdfGroup: legGroup,
        skinGroup: legGroup,
      });

      // Sculpted Paws / Hooves / Claws / Arachnid Tarsi integrated into SDF clay
      const ps = legCfg.pawScale;
      const pawLen = THREE.MathUtils.clamp(legCfg.pawLength ?? 1.0, 0.45, 2.2);
      const pawWid = THREE.MathUtils.clamp(legCfg.pawWidth ?? 1.0, 0.45, 2.2);
      const pawHgt = THREE.MathUtils.clamp(legCfg.pawHeight ?? 1.0, 0.45, 2.2);
      const toeSp = THREE.MathUtils.clamp(legCfg.toeSpread ?? 1.0, 0.4, 2.0);
      const footR = legCfg.lower.endRadius * ps;
      if (legCfg.pawStyle === 'hoof') {
        prims.push({
          kind: 'capsule',
          a: tupleVec(pawPos),
          b: [pawPos.x, Math.max(0.02, pawPos.y - footR * 0.85 * pawHgt), pawPos.z + footR * 0.42 * pawLen],
          oval: [1.08 * pawWid, 1.15 * pawLen],
          startRadius: footR * 0.98,
          midRadius: footR * 1.18 * pawHgt,
          endRadius: footR * 1.24,
          curvature: 0.05,
          blendScale: 0.35,
          color: hexToRgbTuple(legCfg.clawColor),
          boneA: pawIdx,
          partIndex: MONSTER_SDF_PART_INDEX[partKey],
          sdfGroup: legGroup,
          skinGroup: legGroup,
        });
      } else if (legCfg.pawStyle === 'arachnid') {
        const tipPt = pawPos.clone().add(new THREE.Vector3(side * footR * 2.2 * pawLen, -footR * 0.75 * pawHgt, 0));
        prims.push({
          kind: 'capsule',
          a: tupleVec(pawPos),
          b: tupleVec(tipPt),
          oval: [pawWid, 1.0],
          startRadius: footR * 0.95,
          midRadius: footR * 0.65,
          endRadius: Math.max(0.012, footR * 0.25),
          curvature: 0.1,
          blendScale: 0.3,
          color: clawColorRgb,
          boneA: pawIdx,
          partIndex: MONSTER_SDF_PART_INDEX[partKey],
          sdfGroup: legGroup,
          skinGroup: legGroup,
        });
      } else if (legCfg.pawStyle !== 'stump') {
        const pawFront = pawPos.clone().add(new THREE.Vector3(0, -footR * 0.18 * pawHgt, footR * 1.35 * pawLen));
        prims.push({
          kind: 'capsule',
          a: tupleVec(pawPos),
          b: tupleVec(pawFront),
          oval: [1.28 * pawWid, 0.82 * pawHgt],
          startRadius: footR * 1.08,
          midRadius: footR * 1.26,
          endRadius: footR * 1.05,
          curvature: 0.14,
          blendScale: 0.38,
          color: hexToRgbTuple(legCfg.lower.color),
          boneA: pawIdx,
          partIndex: MONSTER_SDF_PART_INDEX[partKey],
          sdfGroup: legGroup,
          skinGroup: legGroup,
        });

        // Sculpted Claws / Toes
        if (legCfg.pawStyle === 'claw' || legCfg.pawStyle === 'talon') {
          for (const cIdx of [-1, 0, 1]) {
            const cStart = pawFront.clone().add(new THREE.Vector3(cIdx * footR * 0.55 * pawWid * toeSp, -footR * 0.12 * pawHgt, footR * 0.35 * pawLen));
            const cEnd = cStart.clone().add(new THREE.Vector3(cIdx * footR * 0.22 * toeSp, -footR * 0.22 * pawHgt, footR * 1.05 * pawLen));
            prims.push({
              kind: 'capsule',
              a: tupleVec(cStart),
              b: tupleVec(cEnd),
              startRadius: footR * 0.28,
              midRadius: footR * 0.2,
              endRadius: 0.01,
              curvature: 0.15,
              blendScale: 0.22,
              color: hexToRgbTuple(legCfg.clawColor),
              boneA: pawIdx,
              partIndex: MONSTER_SDF_PART_INDEX[partKey],
              sdfGroup: legGroup,
              skinGroup: legGroup,
            });
          }
        }
      }

      pawAnchorInfos.push({
        pairIndex: p,
        side,
        pos: pawPos.clone(),
        boneIdx: pawIdx,
        legGroup,
        partKey,
      });

      legs.push({
        side,
        pairIndex: p,
        hipPivot: hipBone,
        kneePivot: kneeBone,
        pawGroup: pawBone,
        baseHipX: 0,
        baseKneeX: 0,
        baseSpreadZ: 0,
        baseYawY: 0,
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 4. Organic Multi-Segment Tail Chain (Bones + SDF Capsules)
  // ---------------------------------------------------------------------------
  const tailSegments: THREE.Bone[] = [];
  let tailTipPos = hipsPos.clone().add(new THREE.Vector3(0, 0, -0.25));
  if (bp.tailStyle !== 'none') {
    const segCount = THREE.MathUtils.clamp(Math.round(bp.tail.segments), 2, 5);
    const tailBasePos = hipsBack.clone().add(
      new THREE.Vector3(bp.tail.offsetX, bp.tail.offsetY, bp.tail.offsetZ + 0.03)
    );
    const tailPts: THREE.Vector3[] = [tailBasePos];
    const tailPitchRad = THREE.MathUtils.degToRad(bp.tail.pitchDeg ?? 0);
    const tailSCurve = bp.tail.sCurve ?? 0;
    const tailTipCurl = bp.tail.tipCurl ?? 0;
    let parentTail: THREE.Object3D = hipsBone;
    for (let i = 0; i < segCount; i++) {
      const f = (i + 1) / segCount;
      const forwardZ = -f * bp.tail.length * Math.cos(tailPitchRad);
      const pitchY = f * bp.tail.length * Math.sin(tailPitchRad);
      const segPos = tailBasePos.clone().add(
        new THREE.Vector3(
          Math.sin(f * Math.PI * 2) * tailSCurve * bp.tail.length * 0.18,
          pitchY +
            Math.sin(f * Math.PI * 0.85) * bp.tail.length * 0.28 * bp.tail.curlUp +
            f * bp.tail.curlUp * bp.tail.length * 0.35 +
            Math.pow(f, 2.2) * tailTipCurl * bp.tail.length * 0.3,
          forwardZ
        )
      );
      tailPts.push(segPos);
      const tBone = registerBone(`MonsterTail_${i}`, parentTail, tailPts[i]);
      tailSegments.push(tBone);
      parentTail = tBone;
    }
    tailTipPos = tailPts[segCount].clone();

    for (let i = 0; i < segCount; i++) {
      const f0 = i / segCount;
      const f1 = (i + 1) / segCount;
      const evalR = (f: number) =>
        f <= 0.5
          ? THREE.MathUtils.lerp(bp.tail.startRadius, bp.tail.midRadius, f * 2)
          : THREE.MathUtils.lerp(bp.tail.midRadius, bp.tail.endRadius, (f - 0.5) * 2);
      const segProf: MonsterSegmentProfile = {
        ...bp.tail,
        startRadius: evalR(f0),
        midRadius: evalR((f0 + f1) * 0.5),
        endRadius: evalR(f1),
        color: i === segCount - 1 ? bp.tail.tipColor : bp.tail.color,
      };
      const bA = bones.indexOf(tailSegments[i]);
      const bB = i + 1 < segCount ? bones.indexOf(tailSegments[i + 1]) : bA;
      addCapsuleWithGuide('tail', tailPts[i], tailPts[i + 1], segProf, bA, bB, 0.72);
    }

    // Specialized Tail Tips (Club Mace, Scorpion Stinger, Blade Fin, Twin Fork)
    const tipBoneIdx = bones.indexOf(tailSegments[tailSegments.length - 1]);
    const tipCol = hexToRgbTuple(bp.tail.tipColor);
    const ts = bp.tail.tipScale;
    if (bp.tailStyle === 'club') {
      prims.push({
        kind: 'ellipsoid',
        a: tupleVec(tailTipPos),
        b: [0.13 * ts, 0.11 * ts, 0.15 * ts],
        startRadius: 0.11 * ts,
        midRadius: 0.11 * ts,
        endRadius: 0.11 * ts,
        curvature: 0,
        blendScale: 0.55,
        color: tipCol,
        boneA: tipBoneIdx,
        partIndex: MONSTER_SDF_PART_INDEX.tail,
      });
    } else if (bp.tailStyle === 'stinger') {
      const hookPt = tailTipPos.clone().add(new THREE.Vector3(0, 0.14 * ts, 0.14 * ts));
      prims.push({
        kind: 'capsule',
        a: tupleVec(tailTipPos),
        b: tupleVec(hookPt),
        startRadius: 0.055 * ts,
        midRadius: 0.042 * ts,
        endRadius: 0.012 * ts,
        curvature: 0.35,
        blendScale: 0.35,
        color: tipCol,
        boneA: tipBoneIdx,
        partIndex: MONSTER_SDF_PART_INDEX.tail,
      });
    } else if (bp.tailStyle === 'bladeFin' || bp.tailStyle === 'twinFork') {
      const sides = bp.tailStyle === 'twinFork' ? [-1, 1] : [0];
      for (const s of sides) {
        const finEnd = tailTipPos.clone().add(new THREE.Vector3(s * 0.11 * ts, 0.04 * ts, -0.18 * ts));
        prims.push({
          kind: 'capsule',
          a: tupleVec(tailTipPos),
          b: tupleVec(finEnd),
          oval: [1.85, 0.35],
          startRadius: 0.045 * ts,
          midRadius: 0.068 * ts,
          endRadius: 0.018 * ts,
          curvature: 0.15,
          blendScale: 0.32,
          color: tipCol,
          boneA: tipBoneIdx,
          partIndex: MONSTER_SDF_PART_INDEX.tail,
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 5 & 6. Unified SDF Appendages (Horns, Ear Sockets, Dorsal Spikes, Carved Nostrils) & Polygonize
  // ---------------------------------------------------------------------------
  root.updateMatrixWorld(true);
  const sdfOptions = { coreBridgePartIndices: [0, 1, 2] };
  const preEval = new SdfFieldEvaluator(prims, bp.blendSmoothness, sdfOptions);
  const earHitsByHead: (Record<-1 | 1, SdfSnapResult> | null)[] = [];
  const worldUpRef = new THREE.Vector3(0, 1, 0);

  for (let h = 0; h < headInfos.length; h++) {
    const hi = headInfos[h];
    const muzzleTopAnchor = hi.muzzleStart
      ? hi.muzzleStart.clone().lerp(hi.muzzleTip, 0.55)
      : hi.headCenter.clone().addScaledVector(hi.headFwd, bp.head.length * 0.3);
    appendHornSdfPrimitives(
      prims,
      bp,
      preEval,
      hi.headIdx,
      hi.headCenter,
      hi.headFwd,
      hi.sideRight,
      muzzleTopAnchor,
      hi.yawRad
    );
    earHitsByHead.push(
      appendEarSocketSdfPrimitives(
        prims,
        bp,
        preEval,
        hi.headIdx,
        hi.headCenter,
        hi.headFwd,
        hi.sideRight
      )
    );

    if (bp.nose.enabled && bp.nose.style === 'nostrilsOnly') {
      const nc = bp.nose;
      const fwdDir = new THREE.Vector3(Math.sin(hi.yawRad), 0, Math.cos(hi.yawRad)).normalize();
      let noseOrigin =
        bp.muzzle.enabled && hi.muzzleStart
          ? hi.muzzleStart.clone().lerp(hi.muzzleTip, 0.56)
          : hi.headCenter.clone().addScaledVector(hi.headFwd, bp.head.length * 0.14);
      if (nc.posZ < -0.01) {
        noseOrigin = noseOrigin.clone().lerp(hi.headCenter, THREE.MathUtils.clamp(-nc.posZ * 4.5, 0, 0.92));
      }
      if (preEval.evaluate(noseOrigin.x, noseOrigin.y, noseOrigin.z) >= -0.004) {
        noseOrigin = hi.headCenter.clone();
      }
      const baseNoseRay = (bp.muzzle.enabled ? hi.muzzleDir : fwdDir)
        .clone()
        .multiplyScalar(0.86)
        .addScaledVector(worldUpRef, bp.muzzle.enabled ? 0.36 : 0.06)
        .normalize();
      const baseNoseFb = (
        bp.muzzle.enabled
          ? hi.muzzleTip
          : hi.headCenter.clone().addScaledVector(fwdDir, bp.head.midRadius * 0.92)
      )
        .clone()
        .addScaledVector(worldUpRef, bp.muzzle.enabled ? bp.muzzle.height * bp.muzzle.taper * 0.32 : 0.01);
      const baseNoseHit = snapToSdfSurface(preEval, noseOrigin, baseNoseRay, baseNoseFb, 0.72);
      const shiftedHint = baseNoseHit.point
        .clone()
        .addScaledVector(hi.sideRight, nc.posX)
        .addScaledVector(worldUpRef, nc.posY)
        .addScaledVector(fwdDir, nc.posZ);
      const noseHit = snapToSdfSurface(
        preEval,
        noseOrigin,
        shiftedHint.clone().sub(noseOrigin),
        shiftedHint,
        0.8
      );
      const nNormal = noseHit.normal.clone().normalize();
      const nUp = worldUpRef.clone().addScaledVector(nNormal, -worldUpRef.dot(nNormal));
      if (nUp.lengthSq() < 1e-6) nUp.copy(fwdDir);
      nUp.normalize();
      const nRight = new THREE.Vector3().crossVectors(nUp, nNormal).normalize();
      const nw = THREE.MathUtils.clamp(nc.width, 0.01, 0.14);
      const ns = THREE.MathUtils.clamp(nc.nostrilScale, 0.4, 1.8);
      const embed = THREE.MathUtils.clamp(nc.embed, -0.03, 0.05);
      ([-1, 1] as const).forEach((s) => {
        const target = noseHit.point.clone().addScaledVector(nRight, s * nw * 0.52);
        const sHit = snapToSdfSurface(preEval, noseOrigin, target.clone().sub(noseOrigin), target, 0.78);
        const pitRx = Math.max(0.012, 0.013 * ns);
        const pitRy = Math.max(0.014, 0.016 * ns);
        const pitRz = Math.max(0.016, 0.02 * ns * THREE.MathUtils.clamp(nc.depth3D, 0.55, 1.35));
        const pitCenter = sHit.point.clone().addScaledVector(sHit.normal, 0.002 + embed * 0.25);
        const qPit = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), sHit.normal);
        prims.push({
          kind: 'ellipsoid',
          op: 'sub',
          a: tupleVec(pitCenter),
          b: [pitRx, pitRy, pitRz],
          quat: [qPit.x, qPit.y, qPit.z, qPit.w],
          startRadius: pitRx,
          midRadius: pitRx,
          endRadius: pitRx,
          curvature: 0,
          blendScale: 0.14,
          color: hexToRgbTuple(nc.nostrilColor),
          boneA: hi.headIdx,
          partIndex: MONSTER_SDF_PART_INDEX.muzzle,
          sdfGroup: 0,
          skinGroup: 0,
        });
      });
    }
  }

  appendDorsalSpikesSdfPrimitives(
    prims,
    bp,
    chestPos,
    torsoPos,
    hipsPos,
    bones.indexOf(chestBone),
    bones.indexOf(torsoBone),
    bones.indexOf(hipsBone),
    preEval
  );

  // ---------------------------------------------------------------------------
  // 6b. Open-Ended Custom Anatomical SDF Lobes (Humps, Trunks, Tusks, Manes, Padded Feet, etc.)
  // ---------------------------------------------------------------------------
  if (Array.isArray(bp.customAnatomicalLobes) && bp.customAnatomicalLobes.length > 0) {
    const chestBoneIdx = bones.indexOf(chestBone);
    const torsoBoneIdx = bones.indexOf(torsoBone);
    const hipsBoneIdx = bones.indexOf(hipsBone);
    const primaryHeadInfo = headInfos[0];
    const primaryNeckBone = heads[0]?.neckBones[Math.floor((heads[0]?.neckBones.length ?? 1) / 2)];
    const primaryNeckIdx = primaryNeckBone ? bones.indexOf(primaryNeckBone) : chestBoneIdx;
    const primaryNeckWorld = new THREE.Vector3();
    if (primaryNeckBone) {
      primaryNeckBone.getWorldPosition(primaryNeckWorld);
    } else {
      primaryNeckWorld.copy(chestFront);
    }
    const tailAnchorBoneIdx =
      tailSegments.length > 0 ? bones.indexOf(tailSegments[Math.floor(tailSegments.length / 2)]) : hipsBoneIdx;

    for (const lobe of bp.customAnatomicalLobes) {
      if (!lobe || !Array.isArray(lobe.offset) || !Array.isArray(lobe.radii)) continue;
      const lobeCol = hexToRgbTuple(lobe.color || bp.bodyColor);
      const blendScale = THREE.MathUtils.clamp(lobe.blendScale ?? 0.54, 0.15, 0.95);
      const lobeOp = lobe.op === 'sub' ? 'sub' : 'add';
      const curvature = THREE.MathUtils.clamp(lobe.curvature ?? 0, -0.65, 0.65);

      const emitLobeAt = (
        anchorPos: THREE.Vector3,
        boneA: number,
        boneB: number | undefined,
        partIndex: number,
        sdfGroup: number,
        skinGroup: number,
        xSign: 1 | -1
      ) => {
        const offX = THREE.MathUtils.clamp(lobe.offset[0] ?? 0, -1.6, 1.6) * xSign;
        const offY = THREE.MathUtils.clamp(lobe.offset[1] ?? 0, -1.6, 1.8);
        const offZ = THREE.MathUtils.clamp(lobe.offset[2] ?? 0, -1.8, 1.8);
        const startPos = anchorPos.clone().add(new THREE.Vector3(offX, offY, offZ));
        const r0 = THREE.MathUtils.clamp(lobe.radii[0] ?? 0.12, 0.015, 0.72);
        const r1 = THREE.MathUtils.clamp(lobe.radii[1] ?? r0, 0.015, 0.72);
        const r2 = THREE.MathUtils.clamp(lobe.radii[2] ?? r0, 0.015, 0.72);

        if (lobe.shape === 'capsule' && Array.isArray(lobe.endOffset)) {
          const endPos = startPos.clone().add(
            new THREE.Vector3(
              THREE.MathUtils.clamp(lobe.endOffset[0] ?? 0, -1.6, 1.6) * xSign,
              THREE.MathUtils.clamp(lobe.endOffset[1] ?? 0, -1.6, 1.8),
              THREE.MathUtils.clamp(lobe.endOffset[2] ?? 0, -1.8, 1.8)
            )
          );
          prims.push({
            kind: 'capsule',
            op: lobeOp,
            a: tupleVec(startPos),
            b: tupleVec(endPos),
            startRadius: r0,
            midRadius: r1,
            endRadius: r2,
            curvature,
            blendScale,
            color: lobeCol,
            boneA,
            boneB,
            boneLerp: boneB !== undefined ? 0.35 : 0,
            partIndex,
            sdfGroup,
            skinGroup,
          });
        } else {
          prims.push({
            kind: 'ellipsoid',
            op: lobeOp,
            a: tupleVec(startPos),
            b: [r0, r1, r2],
            startRadius: Math.max(r0, r1, r2),
            midRadius: Math.max(r0, r1, r2),
            endRadius: Math.max(r0, r1, r2),
            curvature: 0,
            blendScale,
            color: lobeCol,
            boneA,
            boneB,
            boneLerp: boneB !== undefined ? 0.35 : 0,
            partIndex,
            sdfGroup,
            skinGroup,
          });
        }
      };

      if (lobe.anchor === 'frontPaws' || lobe.anchor === 'rearPaws' || lobe.anchor === 'allPaws') {
        for (const pInfo of pawAnchorInfos) {
          const isFront = pInfo.pairIndex === 0;
          const isRear = pInfo.pairIndex === legPairs - 1;
          if (lobe.anchor === 'frontPaws' && !isFront) continue;
          if (lobe.anchor === 'rearPaws' && !isRear) continue;
          emitLobeAt(
            pInfo.pos,
            pInfo.boneIdx,
            undefined,
            MONSTER_SDF_PART_INDEX[pInfo.partKey] ?? 7,
            pInfo.legGroup,
            pInfo.legGroup,
            pInfo.side
          );
        }
        continue;
      }

      let anchorPos = torsoPos;
      let boneA = torsoBoneIdx;
      let boneB: number | undefined = chestBoneIdx;
      let partIndex = MONSTER_SDF_PART_INDEX.torso ?? 1;

      switch (lobe.anchor) {
        case 'chest':
          anchorPos = chestPos;
          boneA = chestBoneIdx;
          boneB = torsoBoneIdx;
          partIndex = MONSTER_SDF_PART_INDEX.chest ?? 0;
          break;
        case 'torso':
          anchorPos = torsoPos;
          boneA = torsoBoneIdx;
          boneB = chestBoneIdx;
          partIndex = MONSTER_SDF_PART_INDEX.torso ?? 1;
          break;
        case 'hips':
          anchorPos = hipsPos;
          boneA = hipsBoneIdx;
          boneB = torsoBoneIdx;
          partIndex = MONSTER_SDF_PART_INDEX.hips ?? 2;
          break;
        case 'neck':
          anchorPos = primaryNeckWorld;
          boneA = primaryNeckIdx;
          boneB = chestBoneIdx;
          partIndex = MONSTER_SDF_PART_INDEX.neck ?? 4;
          break;
        case 'head':
          anchorPos = primaryHeadInfo ? primaryHeadInfo.headCenter : chestFront;
          boneA = primaryHeadInfo ? primaryHeadInfo.headIdx : chestBoneIdx;
          boneB = undefined;
          partIndex = MONSTER_SDF_PART_INDEX.head ?? 5;
          break;
        case 'muzzle':
          anchorPos = primaryHeadInfo ? primaryHeadInfo.muzzleTip : chestFront;
          boneA = primaryHeadInfo ? primaryHeadInfo.headIdx : chestBoneIdx;
          boneB = undefined;
          partIndex = MONSTER_SDF_PART_INDEX.muzzle ?? 6;
          break;
        case 'tail':
          anchorPos = tailTipPos;
          boneA = tailAnchorBoneIdx;
          boneB = hipsBoneIdx;
          partIndex = MONSTER_SDF_PART_INDEX.tail ?? 10;
          break;
      }

      const xSigns: Array<1 | -1> = lobe.mirrorX ? [-1, 1] : [1];
      for (const xSign of xSigns) {
        emitLobeAt(anchorPos, boneA, boneB, partIndex, 0, 0, xSign);
      }
    }
  }

  const evaluator = new SdfFieldEvaluator(prims, bp.blendSmoothness, sdfOptions);

  let wingL: QuadrupedWingRig | undefined;
  let wingR: QuadrupedWingRig | undefined;
  if (hasWings) {
    const liftRad = THREE.MathUtils.degToRad(bp.wings.liftDeg);
    const sweepRad = THREE.MathUtils.degToRad(bp.wings.sweepBackDeg);
    const foldRad = THREE.MathUtils.degToRad(bp.wings.foldDeg);
    const innerSpan = bp.wings.span * 0.44;
    const chord = THREE.MathUtils.clamp(bp.wings.chordWidth, 0.22, 1.2);

    const makeWingBones = (side: -1 | 1): QuadrupedWingRig => {
      // Snap shoulder anchor onto actual chest/upper-back flank SDF surface so chest reshaping keeps wings flush
      const shoulderRay = new THREE.Vector3(side * 0.82, 0.56, 0).normalize();
      const shoulderFallback = chestPos.clone().add(
        new THREE.Vector3(side * bp.wings.offsetX, bp.wings.offsetY, bp.wings.offsetZ)
      );
      const chestOrigin = chestPos.clone().add(new THREE.Vector3(0, 0, bp.wings.offsetZ));
      const flankHit = snapToSdfSurface(evaluator, chestOrigin, shoulderRay, shoulderFallback, 0.75);
      const userDeltaX = bp.wings.offsetX - 0.14;
      const shoulderPos = new THREE.Vector3(
        flankHit.point.x + side * (userDeltaX - 0.015),
        Math.max(flankHit.point.y * 0.5 + chestPos.y * 0.5, chestPos.y) + bp.wings.offsetY,
        flankHit.point.z
      );

      const inner = registerBone(`Wing_${side < 0 ? 'L' : 'R'}_Inner`, chestBone, shoulderPos);
      inner.rotation.set(0, side * sweepRad, side * liftRad);
      const wristOffset = new THREE.Vector3(side * innerSpan, innerSpan * 0.34, chord * 0.08);
      const wristPos = shoulderPos.clone().add(wristOffset);
      const outer = registerBone(`Wing_${side < 0 ? 'L' : 'R'}_Outer`, inner, wristPos);
      outer.position.copy(wristOffset);
      outer.rotation.set(0, side * foldRad, -side * liftRad * 0.35);
      return {
        side,
        innerPivot: inner,
        outerPivot: outer,
        baseLiftRad: liftRad,
        baseSweepRad: sweepRad,
        baseFoldRad: foldRad,
      };
    };

    wingL = makeWingBones(-1);
    wingR = makeWingBones(1);
  }

  const res = THREE.MathUtils.clamp(Math.round(options?.resolution ?? 44), 24, 72);
  const needPartMasks =
    Boolean(options?.includeGuides) ||
    bp.surfaceCoat.mode.startsWith('fur') ||
    bp.surfaceCoat.mode.startsWith('feathers');
  const sdfResult = polygonizeSdfToGeometry(evaluator, bones.length, res, needPartMasks);

  if (bp.sculptData?.enabled) {
    applyMonsterSculptData(sdfResult.geometry, bp.sculptData, res);
    if (bp.sculptData.boneOffsets && bp.sculptData.boneOffsets.length > 0) {
      const offsetMap = new Map(bp.sculptData.boneOffsets.map((o) => [o.boneName, o.delta]));
      root.updateMatrixWorld(true);
      const targetWorldByBone = new Map<THREE.Bone, THREE.Vector3>();
      for (const bone of bones) {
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

  const clayMat = createMonsterClayMaterial(bp.materialFinish);
  const coatTextures = createMonsterCoatTextures(bp.surfaceCoat);
  if (coatTextures) {
    if (bp.surfaceCoat.mode.startsWith('scales')) {
      clayMat.map = coatTextures.map;
    }
    clayMat.bumpMap = coatTextures.bumpMap;
    clayMat.bumpScale = coatTextures.bumpScale;
    if (bp.materialFinish === 'glossySlime' || bp.materialFinish === 'toonSatin') {
      clayMat.roughnessMap = coatTextures.roughnessMap;
    }
  }
  if (bp.surfaceCoat.mode.startsWith('fur') || bp.surfaceCoat.mode.startsWith('feathers')) {
    clayMat.roughness = 0.88;
  }

  const skinnedMesh = new THREE.SkinnedMesh(sdfResult.geometry, clayMat);
  skinnedMesh.name = 'MonsterClaySkinnedMesh';
  skinnedMesh.userData.isMonsterBody = true;
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;

  root.add(skinnedMesh);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  const extraEarHosts: ExtraMonsterFurHost[] = [];

  // ---------------------------------------------------------------------------
  // 7. Surface-Projected Eyes, Eyebrows, Mouths, Ears, Horns, Wings, Spikes
  // ---------------------------------------------------------------------------
  const partMeshes: Partial<Record<MonsterPartKey, THREE.Object3D[]>> = {
    eyes: [],
    eyebrows: [],
    browRidge: [],
    mouth: [],
    teeth: [],
    nose: [],
    beak: [],
    ears: [],
    horns: [],
    wings: [],
    spikes: [],
    muzzle: [],
  };

  const hornMat = new THREE.MeshStandardMaterial({
    color: bp.horns.color,
    roughness: 0.72,
    metalness: 0.04,
    envMapIntensity: 0.28,
  });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: bp.horns.color,
    emissive: bp.horns.color,
    emissiveIntensity: 0.35,
    roughness: 0.24,
    metalness: 0.2,
  });
  const earOuterMat = new THREE.MeshStandardMaterial({
    color: bp.ears.color,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  const earInnerMat = new THREE.MeshStandardMaterial({
    color: bp.ears.innerColor,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const scleraMat = new THREE.MeshStandardMaterial({
    color: bp.eyes.scleraColor,
    roughness: 0.22,
    metalness: 0.02,
    emissive: bp.eyes.glowEmissive > 0.3 ? bp.eyes.irisColor : '#000000',
    emissiveIntensity: bp.eyes.glowEmissive * 0.4,
  });
  const isGlowPupil = bp.eyes.pupilStyle === 'glow';
  const irisMat = new THREE.MeshStandardMaterial({
    color: bp.eyes.irisColor,
    emissive: bp.eyes.irisColor,
    emissiveIntensity: isGlowPupil
      ? Math.max(0.85, bp.eyes.glowEmissive * 1.15)
      : Math.max(0.18, bp.eyes.glowEmissive * 0.75),
    roughness: 0.18,
  });
  const pupilMat = isGlowPupil
    ? new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        emissive: bp.eyes.irisColor,
        emissiveIntensity: 1.55,
        roughness: 0.1,
      })
    : new THREE.MeshStandardMaterial({
        color: bp.eyes.pupilColor,
        roughness: 0.15,
      });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const eyelidMat = new THREE.MeshStandardMaterial({
    color: bp.head.color,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  const eyebrowMat = new THREE.MeshStandardMaterial({
    color: bp.eyebrows.color,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: bp.mouth.lipColor,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  const tongueMat = new THREE.MeshStandardMaterial({
    color: bp.mouth.tongueColor,
    roughness: 0.65,
    metalness: 0.0,
  });
  const blushMat = new THREE.MeshBasicMaterial({
    color: bp.mouth.blushColor,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const teethMat = new THREE.MeshStandardMaterial({
    color: bp.teeth.color,
    roughness: 0.24,
    metalness: 0.02,
  });
  const noseRough = THREE.MathUtils.clamp(0.88 - bp.nose.shine * 0.72, 0.12, 0.94);
  const noseMat = new THREE.MeshStandardMaterial({
    color: bp.nose.color,
    roughness: noseRough,
    metalness: 0.02,
    envMapIntensity: 0.2 + bp.nose.shine * 0.45,
  });
  const nostrilMat = new THREE.MeshBasicMaterial({ color: bp.nose.nostrilColor });
  const wingBoneMat = new THREE.MeshStandardMaterial({
    color: bp.wings.boneColor,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  const wingMemMat = new THREE.MeshStandardMaterial({
    color: bp.wings.wingColor,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.22,
    side: THREE.DoubleSide,
  });
  const wingTipMat = new THREE.MeshStandardMaterial({
    color: bp.wings.tipColor,
    roughness: 0.72,
    metalness: 0.02,
    envMapIntensity: 0.25,
    side: THREE.DoubleSide,
  });
  const spikeMat = new THREE.MeshStandardMaterial({
    color: bp.spikes.color,
    roughness: 0.8,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });
  const spikeTipMat = new THREE.MeshStandardMaterial({
    color: bp.spikes.tipColor,
    roughness: 0.72,
    metalness: 0.06,
    envMapIntensity: 0.26,
  });

  const eyeCfg = bp.eyes;
  const eyePairsCount = eyeCfg.count === 1 ? 1 : eyeCfg.count === 3 ? 3 : eyeCfg.count;

  const worldToHeadLocal = (headBone: THREE.Bone, worldPt: THREE.Vector3) =>
    headBone.worldToLocal(worldPt.clone());

  const placeOnHeadSurface = (
    headBone: THREE.Bone,
    headCenter: THREE.Vector3,
    rayDir: THREE.Vector3,
    fallbackLocalPos: THREE.Vector3,
    child: THREE.Object3D,
    normalBias: number,
    alignStrength = 0.65
  ) => {
    const hit = evaluator.projectOutwardFromInterior(headCenter, rayDir.clone().normalize(), 0.75);
    if (hit) {
      const worldPlaced = hit.point.clone().addScaledVector(hit.normal, normalBias);
      child.position.copy(worldToHeadLocal(headBone, worldPlaced));
      const fwd = new THREE.Vector3(0, 0, 1);
      const q = new THREE.Quaternion().setFromUnitVectors(fwd, hit.normal);
      const id = new THREE.Quaternion();
      child.quaternion.copy(id.slerp(q, alignStrength));
    } else {
      child.position.copy(fallbackLocalPos);
    }
    headBone.add(child);
  };

  for (let h = 0; h < headInfos.length; h++) {
    const hi = headInfos[h];
    const rigHead = heads[h];
    const sideRight = new THREE.Vector3(Math.cos(hi.yawRad), 0, -Math.sin(hi.yawRad)).normalize();
    const fwdDir = new THREE.Vector3(Math.sin(hi.yawRad), 0, Math.cos(hi.yawRad)).normalize();
    const worldUp = new THREE.Vector3(0, 1, 0);

    // Eyes with concentric iris/pupil/catchlight & blinking top eyelids!
    const eyeSlots: { ox: number; oy: number; scale: number }[] = [];
    if (eyePairsCount === 1) {
      eyeSlots.push({ ox: 0, oy: eyeCfg.height, scale: 1.35 });
    } else if (eyePairsCount === 3) {
      eyeSlots.push(
        { ox: -eyeCfg.spacing, oy: eyeCfg.height, scale: 1.0 },
        { ox: eyeCfg.spacing, oy: eyeCfg.height, scale: 1.0 },
        { ox: 0, oy: eyeCfg.height + eyeCfg.size * 1.3, scale: 0.76 }
      );
    } else {
      const rows = eyePairsCount / 2;
      for (let r = 0; r < rows; r++) {
        const sMult = r === 0 ? 1.0 : Math.max(0.5, 0.72 - r * 0.14);
        const yOff = eyeCfg.height + r * eyeCfg.size * 0.95;
        const xSpread = eyeCfg.spacing * (1 + r * 0.35);
        eyeSlots.push({ ox: -xSpread, oy: yOff, scale: sMult }, { ox: xSpread, oy: yOff, scale: sMult });
      }
    }

    const pScale = THREE.MathUtils.clamp(eyeCfg.pupilSize ?? 1.0, 0.35, 1.85);
    const pOffX = THREE.MathUtils.clamp(eyeCfg.pupilOffsetX ?? 0, -0.35, 0.35);
    const pOffY = THREE.MathUtils.clamp(eyeCfg.pupilOffsetY ?? 0, -0.35, 0.35);
    const eyelidTiltRad = THREE.MathUtils.degToRad(eyeCfg.eyelidTiltDeg ?? 0);

    for (const slot of eyeSlots) {
      const eyeSocket = new THREE.Group();
      const r = eyeCfg.size * slot.scale;
      const scaled = new THREE.Group();
      scaled.scale.set(r * eyeCfg.aspectX, r * eyeCfg.aspectY, r * eyeCfg.flatness);
      eyeSocket.add(scaled);

      const sclera = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), scleraMat);
      scaled.add(sclera);

      const irisGeo = createConformingDiscGeo(0.56, 0.56, 1.022, 18, 5, pOffX * 0.55, pOffY * 0.55);
      const iris = new THREE.Mesh(irisGeo, irisMat);
      scaled.add(iris);

      const pStyle = eyeCfg.pupilStyle;
      const pRx =
        (pStyle === 'catSlit' ? 0.11 : pStyle === 'oval' ? 0.21 : pStyle === 'glow' ? 0.28 : 0.34) * pScale;
      const pRy =
        (pStyle === 'catSlit' ? 0.52 : pStyle === 'oval' ? 0.49 : pStyle === 'glow' ? 0.28 : 0.34) * pScale;
      const pupil = new THREE.Mesh(
        createConformingDiscGeo(pRx, pRy, 1.038, 18, 4, pOffX, pOffY),
        pupilMat
      );
      scaled.add(pupil);

      if (pStyle === 'glow') {
        const ringRim = new THREE.Mesh(
          createConformingDiscGeo(0.45 * pScale, 0.45 * pScale, 1.032, 18, 4, pOffX, pOffY),
          new THREE.MeshBasicMaterial({ color: '#111827' })
        );
        scaled.add(ringRim);
      }

      if (pStyle === 'starry') {
        const starMain = new THREE.Mesh(
          createConformingStarGeo(0.24, 0.24, 4, 0.3, 1.056, 0.08 + pOffX * 0.5, 0.09 + pOffY * 0.5),
          catchlightMat
        );
        const starSub = new THREE.Mesh(
          createConformingDiscGeo(0.085, 0.085, 1.056, 10, 2, -0.17 + pOffX * 0.5, -0.17 + pOffY * 0.5),
          catchlightMat
        );
        const spec = new THREE.Mesh(
          createConformingDiscGeo(0.11, 0.11, 1.058, 10, 2, 0.21 + pOffX * 0.5, 0.22 + pOffY * 0.5),
          catchlightMat
        );
        scaled.add(starMain, starSub, spec);
      } else {
        const spec = new THREE.Mesh(
          createConformingDiscGeo(0.14, 0.14, 1.055, 12, 3, 0.17 + pOffX * 0.5, 0.2 + pOffY * 0.5),
          catchlightMat
        );
        scaled.add(spec);
      }

      // Animated blinking upper eyelid (custom organic dome shell)
      const topMinOpen = -Math.PI * 0.44;
      const topMaxClose = Math.PI * 0.48;
      const lidPivot = new THREE.Group();
      lidPivot.rotation.x = THREE.MathUtils.lerp(topMinOpen, topMaxClose, eyeCfg.eyelidRest);
      lidPivot.rotation.z = (slot.ox >= 0 ? -1 : 1) * eyelidTiltRad;
      const lidMesh = new THREE.Mesh(
        createOrganicEyelidDomeGeo(1.088, 18, 12, Math.PI * 0.5),
        eyelidMat
      );
      lidPivot.add(lidMesh);
      scaled.add(lidPivot);
      rigHead.eyelids.push({
        node: lidPivot,
        minOpenRad: topMinOpen,
        maxCloseRad: topMaxClose,
        restClosedFrac: eyeCfg.eyelidRest,
      });

      const targetDir = fwdDir
        .clone()
        .multiplyScalar(bp.head.midRadius * 1.15)
        .addScaledVector(sideRight, slot.ox)
        .add(new THREE.Vector3(0, slot.oy, 0));
      const fallback = new THREE.Vector3(slot.ox, slot.oy, bp.head.midRadius * 0.9);
      placeOnHeadSurface(
        hi.headBone,
        hi.headCenter,
        targetDir,
        fallback,
        eyeSocket,
        eyeCfg.depthOffset - r * eyeCfg.flatness * 0.15,
        0.55
      );
      partMeshes.eyes?.push(eyeSocket);

      // Sculpted Supraorbital Brow Ridge conforming cleanly to eye socket & SDF forehead
      if (bp.browRidge.enabled) {
        hi.headBone.updateMatrixWorld(true);
        const headWorldInverse = hi.headBone.matrixWorld.clone().invert();
        const slotSide: 'left' | 'right' | 'center' =
          Math.abs(slot.ox) < 0.004 ? 'center' : slot.ox > 0 ? 'left' : 'right';
        const browMesh = buildMonsterBrowRidgeAttachment({
          slotSide,
          r,
          ex: r * eyeCfg.aspectX,
          ey: r * eyeCfg.aspectY,
          ez: r * eyeCfg.flatness,
          eyelidEnabled: true,
          cfg: bp.browRidge,
          headColorHex: bp.head.color,
          eyeSocket,
          headWorldInverse,
          headInteriorCenter: hi.headCenter,
          evaluator,
          slotIndex: eyeSlots.indexOf(slot),
        });
        if (browMesh) {
          hi.headBone.add(browMesh);
          partMeshes.browRidge?.push(browMesh);
        }
      }
    }

    // Expressive Sculpted Eyebrows conformed across 5 SDF surface samples
    if (bp.eyebrows.enabled) {
      const eb = bp.eyebrows;
      const tiltRad = THREE.MathUtils.degToRad(eb.tiltDeg);
      const fwdRefDist = Math.max(0.06, bp.head.midRadius * 1.18);
      ([-1, 1] as const).forEach((s) => {
        const centerRay = fwdDir
          .clone()
          .multiplyScalar(fwdRefDist)
          .addScaledVector(sideRight, s * eb.spacing)
          .addScaledVector(worldUp, eb.height);
        const centerFallback = hi.headCenter
          .clone()
          .addScaledVector(sideRight, s * eb.spacing)
          .addScaledVector(worldUp, eb.height)
          .addScaledVector(fwdDir, bp.head.midRadius * 0.92);
        const cHit = snapToSdfSurface(evaluator, hi.headCenter, centerRay, centerFallback, 0.78);
        const centerWorld = cHit.point.clone().addScaledVector(cHit.normal, eb.thickness * 0.42 + 0.0025);

        const browPivot = new THREE.Group();
        browPivot.position.copy(worldToHeadLocal(hi.headBone, centerWorld));
        browPivot.rotation.order = 'YXZ';
        browPivot.rotation.set(0, hi.yawRad, 0);
        hi.headBone.add(browPivot);
        browPivot.updateMatrixWorld(true);

        const samplePts: THREE.Vector3[] = [];
        for (let k = 0; k < 5; k++) {
          const v = -1 + (2 * k) / 4;
          const localHoriz = v * eb.width * 0.48;
          const xArc = s * eb.spacing + localHoriz;
          const tiltSlope = localHoriz * Math.sin(s * tiltRad);
          const yArc = eb.height + (1 - v * v) * eb.arch * 0.026 - v * v * eb.arch * 0.008 + tiltSlope;
          const ray = fwdDir
            .clone()
            .multiplyScalar(fwdRefDist)
            .addScaledVector(sideRight, xArc)
            .addScaledVector(worldUp, yArc);
          const fb = hi.headCenter
            .clone()
            .addScaledVector(sideRight, xArc)
            .addScaledVector(worldUp, yArc)
            .addScaledVector(fwdDir, bp.head.midRadius * 0.92);
          const pHit = snapToSdfSurface(evaluator, hi.headCenter, ray, fb, 0.78);
          const pWorld = pHit.point.clone().addScaledVector(pHit.normal, eb.thickness * 0.42 + 0.0025);
          samplePts.push(browPivot.worldToLocal(pWorld));
        }

        const browCurve = new THREE.CatmullRomCurve3(samplePts);
        const browGeo = new THREE.TubeGeometry(browCurve, 12, eb.thickness * 0.78, 10, false);
        const browMesh = new THREE.Mesh(browGeo, eyebrowMat);
        browMesh.castShadow = true;
        browPivot.add(browMesh);
        // Smooth organic SDF end caps matching surface endpoints
        for (const endPt of [samplePts[0], samplePts[samplePts.length - 1]]) {
          const cap = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), eyebrowMat);
          cap.scale.setScalar(eb.thickness * 0.74);
          cap.position.copy(endPt);
          browPivot.add(cap);
        }

        rigHead.eyebrows.push({
          side: s,
          pivot: browPivot,
          basePosY: browPivot.position.y,
          baseRotZ: 0,
          baseTiltRad: tiltRad,
        });
        partMeshes.eyebrows?.push(browPivot);
      });
    }

    // Surface-Conformed Cheek Blush Patches (subtle on happy, prominent on shy)
    ([-1, 1] as const).forEach((s) => {
      const blushCenterRay = fwdDir
        .clone()
        .multiplyScalar(bp.head.midRadius * 1.05)
        .addScaledVector(sideRight, s * (eyeCfg.spacing + eyeCfg.size * 0.65))
        .addScaledVector(worldUp, eyeCfg.height - eyeCfg.size * 1.15);
      const blushFallback = hi.headCenter
        .clone()
        .addScaledVector(sideRight, s * eyeCfg.spacing * 1.2)
        .addScaledVector(worldUp, eyeCfg.height - 0.04)
        .addScaledVector(fwdDir, bp.head.midRadius * 0.85);
      const cHit = snapToSdfSurface(evaluator, hi.headCenter, blushCenterRay, blushFallback, 0.75);
      const blushAnchorWorld = cHit.point.clone().addScaledVector(cHit.normal, 0.0028);

      const blushPivot = new THREE.Object3D();
      blushPivot.position.copy(worldToHeadLocal(hi.headBone, blushAnchorWorld));
      hi.headBone.add(blushPivot);
      blushPivot.updateMatrixWorld(true);

      // Build conformed elliptical patch following cheek SDF contour
      const segs = 14;
      const brx = eyeCfg.size * 0.78;
      const bry = eyeCfg.size * 0.45;
      const verts: number[] = [0, 0, 0];
      const norms: number[] = [0, 0, 1];
      const idxs: number[] = [];
      const tangU = new THREE.Vector3().crossVectors(worldUp, cHit.normal);
      if (tangU.lengthSq() < 1e-6) tangU.copy(sideRight);
      tangU.normalize();
      const tangV = new THREE.Vector3().crossVectors(cHit.normal, tangU).normalize();

      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const offWorld = cHit.point
          .clone()
          .addScaledVector(tangU, Math.cos(a) * brx)
          .addScaledVector(tangV, Math.sin(a) * bry);
        const rimRay = offWorld.clone().sub(hi.headCenter);
        const rimHit = snapToSdfSurface(evaluator, hi.headCenter, rimRay, offWorld, 0.75);
        const rimLocal = blushPivot.worldToLocal(rimHit.point.clone().addScaledVector(rimHit.normal, 0.0028));
        verts.push(rimLocal.x, rimLocal.y, rimLocal.z);
        norms.push(0, 0, 1);
        idxs.push(0, 1 + i, 1 + ((i + 1) % segs));
      }
      const blushGeo = new THREE.BufferGeometry();
      blushGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      blushGeo.setAttribute('normal', new THREE.Float32BufferAttribute(norms, 3));
      blushGeo.setIndex(idxs);
      blushGeo.computeVertexNormals();

      const blushMatInst = blushMat.clone();
      blushMatInst.side = THREE.DoubleSide;
      blushMatInst.polygonOffset = true;
      blushMatInst.polygonOffsetFactor = -2;
      blushMatInst.polygonOffsetUnits = -2;
      const blush = new THREE.Mesh(blushGeo, blushMatInst);
      blushPivot.add(blush);
      blush.visible = bp.mouth.mood === 'shy' || bp.mouth.mood === 'happy';
      rigHead.blushMeshes.push(blush);
      partMeshes.mouth?.push(blush);
    });

    // Surface-Conformed Horns on this head
    if (bp.hornStyle !== 'none') {
      const muzzleTopAnchor = hi.muzzleStart
        ? hi.muzzleStart.clone().lerp(hi.muzzleTip, 0.55)
        : hi.headCenter.clone().addScaledVector(hi.headFwd, bp.head.length * 0.3);
      const hornGrp = buildHornAttachment(
        bp,
        hornMat,
        crystalMat,
        evaluator,
        hi.headBone,
        hi.headCenter,
        hi.headFwd,
        sideRight,
        muzzleTopAnchor,
        hi.yawRad
      );
      hi.headBone.add(hornGrp);
      partMeshes.horns?.push(hornGrp);
    }

    // Surface-Conformed Ears on this head (seated cleanly into SDF ear socket + hosted for fur coat)
    if (bp.ears.style !== 'none') {
      ([-1, 1] as const).forEach((s) => {
        const earPivot = new THREE.Group();
        const earMesh = buildEarAttachment(s, bp.ears, earOuterMat, earInnerMat);
        earPivot.add(earMesh);
        const tilt = THREE.MathUtils.degToRad(bp.ears.tiltDeg);
        const spread = THREE.MathUtils.degToRad(bp.ears.spreadDeg);

        const earHit =
          earHitsByHead[h]?.[s] ??
          computeEarSkullHit(bp, evaluator, hi.headCenter, hi.headFwd, sideRight, s);
        // Slightly seat ear base into skull SDF socket (-0.012) so animated twitches never reveal gaps
        const earWorld = earHit.point.clone().addScaledVector(earHit.normal, -0.012);
        earPivot.position.copy(worldToHeadLocal(hi.headBone, earWorld));
        earPivot.rotation.order = 'YXZ';
        earPivot.rotation.set(tilt, hi.yawRad, -s * spread);
        hi.headBone.add(earPivot);
        earPivot.updateMatrixWorld(true);
        earMesh.traverse((child) => {
          if (child instanceof THREE.Mesh && child.userData?.isOuterEar) {
            extraEarHosts.push({
              geometry: child.geometry,
              boneIndex: hi.headIdx,
              worldMatrix: child.matrixWorld.clone(),
              colorHex: bp.ears.color,
            });
          }
        });
        rigHead.ears.push({ side: s, pivot: earPivot, baseRotX: tilt, baseRotZ: -s * spread });
        partMeshes.ears?.push(earPivot);
      });
    }

    // Surface-Conformed Adjustable Nose (Round / Oval / Soft Triangle / Snout Pad / Nostrils-Only, Flat-to-3D)
    const nc = bp.nose;
    if (nc.enabled && nc.style !== 'none') {
      let noseOrigin = bp.muzzle.enabled && hi.muzzleStart
        ? hi.muzzleStart.clone().lerp(hi.muzzleTip, 0.56)
        : hi.headCenter.clone().addScaledVector(hi.headFwd, bp.head.length * 0.14);
      if (nc.posZ < -0.01) {
        noseOrigin = noseOrigin.clone().lerp(hi.headCenter, THREE.MathUtils.clamp(-nc.posZ * 4.5, 0, 0.92));
      }
      if (evaluator.evaluate(noseOrigin.x, noseOrigin.y, noseOrigin.z) >= -0.004) {
        noseOrigin = hi.headCenter.clone();
      }

      const baseNoseRay = (bp.muzzle.enabled ? hi.muzzleDir : fwdDir)
        .clone()
        .multiplyScalar(0.86)
        .addScaledVector(worldUp, bp.muzzle.enabled ? 0.36 : 0.06)
        .normalize();
      const baseNoseFb = (bp.muzzle.enabled ? hi.muzzleTip : hi.headCenter.clone().addScaledVector(fwdDir, bp.head.midRadius * 0.92))
        .clone()
        .addScaledVector(worldUp, bp.muzzle.enabled ? bp.muzzle.height * bp.muzzle.taper * 0.32 : 0.01);
      const baseNoseHit = snapToSdfSurface(evaluator, noseOrigin, baseNoseRay, baseNoseFb, 0.72);

      const shiftedNoseHint = baseNoseHit.point
        .clone()
        .addScaledVector(sideRight, nc.posX)
        .addScaledVector(worldUp, nc.posY)
        .addScaledVector(fwdDir, nc.posZ);
      const noseHit = snapToSdfSurface(
        evaluator,
        noseOrigin,
        shiftedNoseHint.clone().sub(noseOrigin),
        shiftedNoseHint,
        0.8
      );

      const nNormal = noseHit.normal.clone().normalize();
      const nUp = worldUp.clone().addScaledVector(nNormal, -worldUp.dot(nNormal));
      if (nUp.lengthSq() < 1e-6) nUp.copy(fwdDir);
      nUp.normalize();
      const nRight = new THREE.Vector3().crossVectors(nUp, nNormal).normalize();

      const nosePivot = new THREE.Group();
      nosePivot.position.copy(worldToHeadLocal(hi.headBone, noseHit.point));
      hi.headBone.add(nosePivot);
      nosePivot.updateMatrixWorld(true);

      const nw = THREE.MathUtils.clamp(nc.width, 0.01, 0.14);
      const nh = THREE.MathUtils.clamp(nc.height, 0.008, 0.11);
      const depth3D = THREE.MathUtils.clamp(nc.depth3D, 0.04, 1.4);
      const embed = THREE.MathUtils.clamp(nc.embed, -0.03, 0.05);
      const tiltRad = THREE.MathUtils.degToRad(nc.tiltDeg);
      const domeAxis = nNormal
        .clone()
        .multiplyScalar(Math.cos(tiltRad))
        .addScaledVector(nUp, Math.sin(tiltRad))
        .normalize();

      const mapShapeXY = (ang: number, rf: number): [number, number] => {
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        if (nc.style === 'round') {
          return [ca * nw * rf, sa * nw * rf];
        }
        if (nc.style === 'oval') {
          return [ca * nw * rf, sa * nh * rf];
        }
        if (nc.style === 'snoutPad') {
          const p = 2.8;
          const superScale = 1 / Math.pow(Math.pow(Math.abs(ca), p) + Math.pow(Math.abs(sa), p) + 1e-6, 1 / p);
          return [ca * superScale * nw * 1.12 * rf, sa * superScale * nh * 0.96 * rf];
        }
        // Soft rounded triangle / shield nose
        const u = ca * rf;
        const v = sa * rf;
        const x = u * (0.76 + 0.34 * v) * nw;
        const y = (v * 0.92 - 0.14 * u * u * (v > 0 ? 1 : -0.4)) * nh;
        return [x, y];
      };

      const computeDomeElev = (rf: number) => {
        const clamped = THREE.MathUtils.clamp(rf, 0, 1);
        const domeProfile = Math.pow(Math.max(0, 1 - clamped * clamped), 0.56);
        const maxLift = Math.max(nw, nh) * depth3D * 0.78 + 0.0024;
        const skirtSink = clamped >= 0.99 ? -0.003 : 0;
        return maxLift * domeProfile + skirtSink + embed;
      };

      const projectNosePt = (xOff: number, yOff: number, rf: number) => {
        const worldHint = noseHit.point
          .clone()
          .addScaledVector(nRight, xOff)
          .addScaledVector(nUp, yOff);
        const ray = worldHint.clone().sub(noseOrigin);
        const sHit = snapToSdfSurface(evaluator, noseOrigin, ray, worldHint, 0.8);
        const elev = computeDomeElev(rf);
        // Outer perimeter snaps along local SDF normal so edge sits flush; inner dome rises along domeAxis
        const dirBlend = THREE.MathUtils.lerp(1, 0, THREE.MathUtils.clamp(rf, 0, 1));
        const pushDir = sHit.normal.clone().lerp(domeAxis, dirBlend).normalize();
        const worldPt = sHit.point.clone().addScaledVector(pushDir, elev);
        return {
          local: nosePivot.worldToLocal(worldPt),
          normalWorld: pushDir,
        };
      };

      if (nc.style === 'nostrilsOnly') {
        // Nostrils are carved directly into the SDF snout via subtractive primitives above
      } else {
        const angSegs = 24;
        const radRings = 6;
        const nVerts: number[] = [];
        const nIdx: number[] = [];

        const centerPt = projectNosePt(0, 0, 0).local;
        nVerts.push(centerPt.x, centerPt.y, centerPt.z);

        for (let r = 1; r <= radRings; r++) {
          const rf = r === radRings ? 1.03 : (r / radRings) * 0.98;
          for (let a = 0; a < angSegs; a++) {
            const theta = (a / angSegs) * Math.PI * 2;
            const [ox, oy] = mapShapeXY(theta, Math.min(1.02, rf));
            const pt = projectNosePt(ox, oy, rf).local;
            nVerts.push(pt.x, pt.y, pt.z);
          }
        }

        // Center fan (outward facing along +nNormal: (0, cur, next))
        for (let a = 0; a < angSegs; a++) {
          const next = (a + 1) % angSegs;
          nIdx.push(0, 1 + a, 1 + next);
        }
        // Concentric rings
        for (let r = 1; r < radRings; r++) {
          const ringStart = 1 + (r - 1) * angSegs;
          const nextRingStart = 1 + r * angSegs;
          for (let a = 0; a < angSegs; a++) {
            const next = (a + 1) % angSegs;
            const i0 = ringStart + a;
            const i1 = ringStart + next;
            const o0 = nextRingStart + a;
            const o1 = nextRingStart + next;
            nIdx.push(i0, o0, i1, i1, o0, o1);
          }
        }

        const noseGeo = new THREE.BufferGeometry();
        noseGeo.setAttribute('position', new THREE.Float32BufferAttribute(nVerts, 3));
        noseGeo.setIndex(nIdx);
        noseGeo.computeVertexNormals();
        const noseMesh = new THREE.Mesh(noseGeo, noseMat);
        noseMesh.castShadow = true;
        nosePivot.add(noseMesh);

        if (nc.showNostrils) {
          const ns = THREE.MathUtils.clamp(nc.nostrilScale, 0.4, 1.8);
          ([-1, 1] as const).forEach((s) => {
            const nx = s * nw * (nc.style === 'snoutPad' ? 0.44 : 0.36);
            const ny = nc.style === 'snoutPad' ? 0.0 : -nh * 0.16;
            const rfApprox = nc.style === 'snoutPad' ? 0.42 : 0.45;
            const nProj = projectNosePt(nx, ny, rfApprox);
            const pit = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), nostrilMat);
            const pitR = 0.0075 * ns;
            pit.scale.set(pitR * 0.75, pitR * 1.08, pitR * 0.45);
            pit.position.copy(nProj.local);
            const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), nProj.normalWorld);
            pit.quaternion.copy(q);
            nosePivot.add(pit);
          });
        }
      }

      partMeshes.nose?.push(nosePivot);
    }

    // Optional Sculpted Avian / Griffin Beak
    if (bp.beak.enabled) {
      const beakGrp = buildMonsterBeakAttachment(
        bp,
        evaluator,
        hi.headBone,
        hi.headCenter,
        hi.muzzleTip,
        hi.headFwd,
        hi.muzzleDir,
        hi.yawRad
      );
      if (beakGrp) {
        partMeshes.beak?.push(beakGrp);
      }
    }

    // Surface-Conformed 5-Mood Expressive Mouth (Black Void + Inner/Stick-Out Tongue + Separate Teeth Rig)
    const mc = bp.mouth;
    const tc = bp.teeth;
    const mw = THREE.MathUtils.clamp(mc.width, 0.04, 0.28);

    // Ensure mouth interior ray origin is inside the sculpted front face/muzzle SDF
    let mouthInterior = bp.muzzle.enabled && hi.muzzleStart
      ? hi.muzzleStart.clone().lerp(hi.muzzleTip, 0.65)
      : hi.headCenter.clone().addScaledVector(hi.headFwd, bp.head.length * 0.16);
    if (evaluator.evaluate(mouthInterior.x, mouthInterior.y, mouthInterior.z) >= -0.004) {
      mouthInterior = hi.headCenter.clone();
    }

    const mouthCenterTiltY = bp.muzzle.enabled ? -0.24 : -0.28;
    const baseMouthRay = hi.muzzleDir
      .clone()
      .addScaledVector(worldUp, mouthCenterTiltY)
      .normalize();
    const baseFallback = (bp.muzzle.enabled ? hi.muzzleTip : hi.headCenter.clone().addScaledVector(fwdDir, bp.head.midRadius * 0.85))
      .clone()
      .addScaledVector(worldUp, -(bp.muzzle.enabled ? bp.muzzle.height * 0.34 : bp.head.midRadius * 0.26));
    const baseMouthHit = snapToSdfSurface(evaluator, mouthInterior, baseMouthRay, baseFallback, 0.72);
    const shiftedCenterHint = baseMouthHit.point
      .clone()
      .addScaledVector(fwdDir, mc.offsetZ * 0.75)
      .addScaledVector(worldUp, mc.offsetY);
    const frontMouthHit = snapToSdfSurface(
      evaluator,
      mouthInterior,
      shiftedCenterHint.clone().sub(mouthInterior),
      shiftedCenterHint,
      0.74
    );

    const n0 = frontMouthHit.normal.clone().normalize();
    const up0 = worldUp.clone().addScaledVector(n0, -worldUp.dot(n0));
    if (up0.lengthSq() < 1e-6) up0.copy(worldUp);
    up0.normalize();
    const right0 = new THREE.Vector3().crossVectors(up0, n0).normalize();

    const lipOutBias = mc.lipThickness * 0.55 + 0.003;
    const mouthDepthBias = mc.offsetZ * 0.25;
    const lipGrp = new THREE.Group();
    const lipAnchorWorld = frontMouthHit.point.clone().addScaledVector(n0, mouthDepthBias);
    lipGrp.position.copy(worldToHeadLocal(hi.headBone, lipAnchorWorld));
    lipGrp.rotation.order = 'YXZ';
    lipGrp.rotation.y = hi.yawRad;
    hi.headBone.add(lipGrp);
    lipGrp.updateMatrixWorld(true);

    const projectToLipGrp = (xOff: number, yOff: number, normalBias: number) => {
      const worldHint = frontMouthHit.point
        .clone()
        .addScaledVector(right0, xOff)
        .addScaledVector(up0, yOff);
      const ray = worldHint.clone().sub(mouthInterior);
      const hit = snapToSdfSurface(evaluator, mouthInterior, ray, worldHint, 0.8);
      const worldPt = hit.point.clone().addScaledVector(hit.normal, normalBias + mouthDepthBias);
      return {
        local: lipGrp.worldToLocal(worldPt),
        normalLocal: hit.normal.clone().transformDirection(lipGrp.matrixWorld.clone().invert()).normalize(),
      };
    };

    const voidMat = new THREE.MeshBasicMaterial({
      color: mc.interiorColor === '#3B0A1A' ? '#14090D' : mc.interiorColor,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const innerRimMat = new THREE.MeshBasicMaterial({
      color: '#1A0D12',
      side: THREE.DoubleSide,
    });
    const innerTongueMat = new THREE.MeshBasicMaterial({
      color: mc.tongueColor,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const allMoods: CreatureExpressionMood[] = ['closed', 'open', 'happy', 'angry', 'shy'];
    const moodGroups = {} as Record<CreatureExpressionMood, THREE.Group>;
    const restOpen = THREE.MathUtils.clamp(mc.mouthOpen, 0, 0.75);

    const buildMoodContour = (m: CreatureExpressionMood) => {
      const grp = new THREE.Group();
      grp.visible = m === mc.mood;
      lipGrp.add(grp);

      const isPureClosed = m === 'closed' && restOpen <= 0.025;
      const widthMult =
        m === 'happy' ? 1.15 : m === 'angry' ? 1.08 : m === 'open' ? 0.86 : m === 'shy' ? 0.54 : 0.98;
      const effW = mw * widthMult;
      const openH =
        m === 'closed'
          ? mw * (0.04 + restOpen * 0.72)
          : m === 'open'
          ? mw * (0.58 + restOpen * 0.45)
          : m === 'happy'
          ? mw * (0.5 + restOpen * 0.4)
          : m === 'angry'
          ? mw * (0.44 + restOpen * 0.42)
          : mw * (0.24 + restOpen * 0.3);

      const getTopBot = (u: number): [number, number] => {
        const smileLift = mc.smileCurve * 0.02 * (u * u - 0.35);
        if (m === 'closed') {
          if (isPureClosed) {
            return [smileLift, smileLift];
          }
          const almond = Math.sqrt(Math.max(0, 1 - u * u * 0.96));
          return [smileLift + openH * 0.44 * almond, smileLift - openH * 0.58 * almond];
        }
        if (m === 'open') {
          const arch = Math.sqrt(Math.max(0, 1 - u * u * 0.97));
          return [openH * 0.44 * arch, -openH * 0.68 * arch];
        }
        if (m === 'happy') {
          const lift = u * u * openH * 0.34;
          return [openH * 0.14 + lift, -openH * 0.76 * (1 - u * u * 0.78) + lift * 0.32];
        }
        if (m === 'angry') {
          // Center snarl arch + downturned scowl corners
          const top = openH * (0.32 * Math.cos(u * Math.PI * 0.5) - 0.2 * u * u);
          const bot = openH * (-0.36 - 0.28 * Math.sin(Math.abs(u) * Math.PI * 0.85) + 0.1 * (1 - u * u));
          return [top, Math.min(top - openH * 0.12, bot)];
        }
        // shy
        const arch = Math.sqrt(Math.max(0, 1 - u * u * 0.96));
        const top = openH * 0.32 * arch - Math.cos(u * Math.PI * 2) * openH * 0.12;
        const bot = -openH * 0.48 * arch;
        return [top, Math.min(top - openH * 0.08, bot)];
      };

      const cols = 15;
      const rows = 5;

      const buildTaperedLip = (pts: THREE.Vector3[], maxRad: number) => {
        const segs = 22;
        const radSegs = 10;
        const curve = new THREE.CatmullRomCurve3(pts);
        const geo = new THREE.TubeGeometry(curve, segs, maxRad, radSegs, false);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        const vTmp = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          const ringIdx = Math.floor(i / (radSegs + 1));
          const frac = THREE.MathUtils.clamp(ringIdx / segs, 0, 1);
          const cPt = curve.getPointAt(frac);
          const taper = 0.22 + 0.78 * Math.pow(Math.max(0, Math.sin(frac * Math.PI)), 0.55);
          vTmp.fromBufferAttribute(pos, i).sub(cPt).multiplyScalar(taper).add(cPt);
          pos.setXYZ(i, vTmp.x, vTmp.y, vTmp.z);
        }
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, lipMat);
        mesh.castShadow = true;
        const capRad = maxRad * 0.22;
        for (const endPt of [pts[0], pts[pts.length - 1]]) {
          const cap = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), lipMat);
          cap.scale.setScalar(capRad);
          cap.position.copy(endPt);
          mesh.add(cap);
        }
        return mesh;
      };

      if (isPureClosed) {
        const lipPts: THREE.Vector3[] = [];
        for (let i = 0; i < cols; i++) {
          const u = -1 + (2 * i) / (cols - 1);
          const [ty] = getTopBot(u);
          lipPts.push(projectToLipGrp(u * effW, ty, lipOutBias).local);
        }
        grp.add(buildTaperedLip(lipPts, mc.lipThickness));
      } else {
        // 1. Matte-black curved void interior grid conforming cleanly onto snout/head SDF
        const cavVerts: number[] = [];
        const cavIdx: number[] = [];
        const rimVerts: number[] = [];
        const rimIdx: number[] = [];
        const topLipPts: THREE.Vector3[] = [];
        const botLipPts: THREE.Vector3[] = [];

        for (let i = 0; i < cols; i++) {
          const u = -1 + (2 * i) / (cols - 1);
          const [ty, by] = getTopBot(u);
          const x = u * effW;
          for (let r = 0; r < rows; r++) {
            const vf = r / (rows - 1);
            const y = THREE.MathUtils.lerp(by, ty, vf);
            const p = projectToLipGrp(x, y, 0.0022).local;
            cavVerts.push(p.x, p.y, p.z);
          }
          // Outer & inner rim points
          const topRimIn = projectToLipGrp(x, ty, 0.0027).local;
          const topRimOut = projectToLipGrp(x * 1.03, ty + 0.003, 0.0029).local;
          const botRimIn = projectToLipGrp(x, by, 0.0027).local;
          const botRimOut = projectToLipGrp(x * 1.03, by - 0.003, 0.0029).local;
          rimVerts.push(
            topRimIn.x, topRimIn.y, topRimIn.z,
            topRimOut.x, topRimOut.y, topRimOut.z,
            botRimIn.x, botRimIn.y, botRimIn.z,
            botRimOut.x, botRimOut.y, botRimOut.z
          );

          const lipTaperBias = Math.sqrt(Math.max(0.08, 1 - u * u * 0.9));
          topLipPts.push(projectToLipGrp(x, ty + mc.lipThickness * 0.24 * lipTaperBias, lipOutBias).local);
          botLipPts.push(projectToLipGrp(x, by - mc.lipThickness * 0.24 * lipTaperBias, lipOutBias).local);
        }

        for (let i = 0; i < cols - 1; i++) {
          for (let r = 0; r < rows - 1; r++) {
            const a = i * rows + r;
            const b = a + 1;
            const c = (i + 1) * rows + r;
            const d = c + 1;
            cavIdx.push(a, c, b, b, c, d);
          }
          const rA = i * 4;
          const rC = (i + 1) * 4;
          rimIdx.push(rA, rC, rA + 1, rA + 1, rC, rC + 1);
          rimIdx.push(rA + 2, rA + 3, rC + 2, rA + 3, rC + 3, rC + 2);
        }

        const cavGeo = new THREE.BufferGeometry();
        cavGeo.setAttribute('position', new THREE.Float32BufferAttribute(cavVerts, 3));
        cavGeo.setIndex(cavIdx);
        cavGeo.computeVertexNormals();
        grp.add(new THREE.Mesh(cavGeo, voidMat));

        const rimGeo = new THREE.BufferGeometry();
        rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimVerts, 3));
        rimGeo.setIndex(rimIdx);
        rimGeo.computeVertexNormals();
        grp.add(new THREE.Mesh(rimGeo, innerRimMat));

        grp.add(
          buildTaperedLip(topLipPts, mc.lipThickness * 0.92),
          buildTaperedLip(botLipPts, mc.lipThickness * 0.92)
        );

        // 2. Inner flat cartoon tongue contained STRICTLY inside lower half of black void & BEHIND teeth
        if (mc.tongueVisible && (m === 'open' || m === 'happy' || m === 'angry' || restOpen > 0.04)) {
          const tCols = 11;
          const tRows = 4;
          const tVerts: number[] = [];
          const tIdx: number[] = [];
          const tSpan = m === 'open' ? 0.62 : 0.72;
          for (let i = 0; i < tCols; i++) {
            const tu = -1 + (2 * i) / (tCols - 1);
            const uMouth = tu * tSpan;
            const [ty, by] = getTopBot(uMouth);
            const hSpan = Math.max(0.002, ty - by);
            const x = uMouth * effW;
            const archTop = Math.sqrt(Math.max(0, 1 - tu * tu * 0.92));
            const tLow = by + hSpan * 0.06;
            const tHigh = by + hSpan * (0.14 + 0.44 * archTop);
            for (let r = 0; r < tRows; r++) {
              const vf = r / (tRows - 1);
              const y = THREE.MathUtils.lerp(tLow, tHigh, vf);
              const tp = projectToLipGrp(x, y, 0.0033).local;
              tVerts.push(tp.x, tp.y, tp.z);
            }
          }
          for (let i = 0; i < tCols - 1; i++) {
            for (let r = 0; r < tRows - 1; r++) {
              const a = i * tRows + r;
              const b = a + 1;
              const c = (i + 1) * tRows + r;
              const d = c + 1;
              tIdx.push(a, c, b, b, c, d);
            }
          }
          const tGeo = new THREE.BufferGeometry();
          tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tVerts, 3));
          tGeo.setIndex(tIdx);
          tGeo.computeVertexNormals();
          grp.add(new THREE.Mesh(tGeo, innerTongueMat));
        }
      }

      // 3. Dedicated Surface-Conformed Teeth & Fangs Rig (sits IN FRONT of inner tongue & void, never buried in head)
      if (tc.style !== 'none') {
        const teethGrp = new THREE.Group();
        grp.add(teethGrp);
        partMeshes.teeth?.push(teethGrp);

        const tSharp = THREE.MathUtils.clamp(tc.sharpness, 0, 1);
        const tSize = THREE.MathUtils.clamp(tc.size, 0.35, 2.2);
        const tSpread = THREE.MathUtils.clamp(tc.spreadX, 0.4, 1.6);
        const zTeeth = 0.0046 + tc.offsetZ;

        // Flat Top & Bottom Tooth Strips hugging the inside edge of upper and lower lips
        if (tc.style === 'strips' || tc.style === 'stripsAndCanine') {
          const stripMat = teethMat.clone();
          stripMat.side = THREE.DoubleSide;
          const stripCols = 17;
          const stripRows = 3;
          const buildStrip = (isTop: boolean) => {
            const verts: number[] = [];
            const idxs: number[] = [];
            const stripSpan = m === 'open' ? 0.78 : m === 'shy' ? 0.72 : 0.88;
            const maxOpening = Math.max(0.006, openH * 0.42);
            const stripH = Math.max(
              0.005,
              Math.min(
                maxOpening * Math.max(0.75, tSize),
                (isPureClosed ? mw * 0.065 : Math.max(openH * 0.24, mw * 0.095)) * tSize
              )
            );
            const yShift = tc.offsetY + (isTop ? tc.topOffsetY : tc.bottomOffsetY);
            const depthFront = (isPureClosed ? 0.0038 : 0.0046) + tc.offsetZ;
            const depthBack = depthFront - 0.0024;

            // Front curved white ribbon (stripCols x stripRows) snapped cleanly onto SDF curvature
            for (let i = 0; i < stripCols; i++) {
              const frac = i / (stripCols - 1);
              const u = (-1 + 2 * frac) * stripSpan * Math.min(1.12, tSpread);
              const uClamped = THREE.MathUtils.clamp(u, -0.95, 0.95);
              const [ty, by] = getTopBot(uClamped);
              const x = uClamped * effW + tc.offsetX;
              const taperEnd = 0.55 + 0.45 * Math.sqrt(Math.max(0.12, 1 - uClamped * uClamped * 0.82));
              const serration =
                tSharp > 0.05
                  ? Math.abs(Math.sin(frac * Math.PI * 5)) * stripH * 0.52 * tSharp
                  : 0;

              let yRoot: number;
              let yBite: number;
              if (isTop) {
                yRoot = ty + (isPureClosed ? 0.002 : mc.lipThickness * 0.14) + yShift;
                yBite = ty - stripH * taperEnd - serration + yShift;
              } else {
                yRoot = by - (isPureClosed ? 0.002 : mc.lipThickness * 0.14) + yShift;
                yBite = by + stripH * 0.88 * taperEnd + serration + yShift;
              }

              for (let r = 0; r < stripRows; r++) {
                const vf = r / (stripRows - 1);
                const y = THREE.MathUtils.lerp(yRoot, yBite, vf);
                // Slight smooth front convexity so root & biting edge sit softly into mouth opening
                const zBias = depthFront + Math.sin(vf * Math.PI * 0.75) * 0.0006;
                const pt = projectToLipGrp(x, y, zBias).local;
                verts.push(pt.x, pt.y, pt.z);
              }
            }

            // Front face triangles (strictly outward facing toward +n0)
            for (let i = 0; i < stripCols - 1; i++) {
              for (let r = 0; r < stripRows - 1; r++) {
                const a = i * stripRows + r;
                const b = a + 1;
                const c = (i + 1) * stripRows + r;
                const d = c + 1;
                if (isTop) {
                  // y decreases from r=0 (root) to r=2 (bite), x increases from i to i+1 -> (-Y) x (+X) = +Z
                  idxs.push(a, b, c, b, d, c);
                } else {
                  // y increases from r=0 (root) to r=2 (bite), x increases from i to i+1 -> (+X) x (+Y) = +Z
                  idxs.push(a, c, b, b, c, d);
                }
              }
            }

            // Biting-edge thickness skirt connecting front biting edge back into void so tooth strip looks solid from any angle
            const backOffset = stripCols * stripRows;
            for (let i = 0; i < stripCols; i++) {
              const frac = i / (stripCols - 1);
              const u = (-1 + 2 * frac) * stripSpan * Math.min(1.12, tSpread);
              const uClamped = THREE.MathUtils.clamp(u, -0.95, 0.95);
              const [ty, by] = getTopBot(uClamped);
              const x = uClamped * effW + tc.offsetX;
              const taperEnd = 0.55 + 0.45 * Math.sqrt(Math.max(0.12, 1 - uClamped * uClamped * 0.82));
              const serration =
                tSharp > 0.05
                  ? Math.abs(Math.sin(frac * Math.PI * 5)) * stripH * 0.52 * tSharp
                  : 0;
              const yBite = isTop
                ? ty - stripH * taperEnd - serration + yShift
                : by + stripH * 0.88 * taperEnd + serration + yShift;
              const ptBack = projectToLipGrp(x, yBite, depthBack).local;
              verts.push(ptBack.x, ptBack.y, ptBack.z);
            }
            for (let i = 0; i < stripCols - 1; i++) {
              const frontL = i * stripRows + (stripRows - 1);
              const frontR = (i + 1) * stripRows + (stripRows - 1);
              const backL = backOffset + i;
              const backR = backOffset + i + 1;
              if (isTop) {
                idxs.push(frontL, backL, frontR, backL, backR, frontR);
              } else {
                idxs.push(frontL, frontR, backL, backL, frontR, backR);
              }
            }

            const sGeo = new THREE.BufferGeometry();
            sGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
            sGeo.setIndex(idxs);
            sGeo.computeVertexNormals();
            const sMesh = new THREE.Mesh(sGeo, stripMat);
            sMesh.castShadow = true;
            teethGrp.add(sMesh);
          };

          if (tc.showTop) buildStrip(true);
          if (tc.showBottom) buildStrip(false);
        }

        // Canine Fangs (support Top/Bottom, Left/Right/Up/Down/Fwd/Back, Sharp vs Dull)
        if (tc.style === 'canine' || tc.style === 'stripsAndCanine') {
          const fangR = 0.0115 * tSize;
          const fangH = 0.036 * tSize;
          const fangSoft = 1 - tSharp;
          const fangGeo = createSculptedPinGeometry(fangR, fangR * 0.56, fangH, fangSoft, 0.04, 12, 8);
          const uFang = THREE.MathUtils.clamp(0.56 * tSpread, 0.16, 0.92);

          ([-1, 1] as const).forEach((side) => {
            const uSigned = side * uFang;
            const [ty, by] = getTopBot(uSigned);
            const xBase = uSigned * effW + tc.offsetX;

            if (tc.showTop) {
              const yBase = ty + tc.offsetY + tc.topOffsetY + (isPureClosed ? 0.004 : -0.001);
              const proj = projectToLipGrp(xBase, yBase, zTeeth + 0.0022);
              const fang = new THREE.Mesh(fangGeo, teethMat);
              fang.position.copy(proj.local);
              fang.rotation.set(Math.PI, 0, -side * 0.08);
              fang.castShadow = true;
              teethGrp.add(fang);
            }
            if (tc.showBottom) {
              const uLow = side * THREE.MathUtils.clamp(0.42 * tSpread, 0.12, 0.86);
              const [, lowY] = getTopBot(uLow);
              const yBase = lowY + tc.offsetY + tc.bottomOffsetY + (isPureClosed ? -0.004 : 0.001);
              const proj = projectToLipGrp(uLow * effW + tc.offsetX, yBase, zTeeth + 0.0022);
              const fang = new THREE.Mesh(fangGeo, teethMat);
              fang.position.copy(proj.local);
              fang.rotation.set(0, 0, -side * 0.08);
              fang.castShadow = true;
              teethGrp.add(fang);
            }
          });
        }

        // Cute / Comical Buck Teeth
        if (tc.style === 'buck') {
          const bR = 0.0125 * tSize;
          const bH = 0.028 * tSize;
          const buckGeo = createSculptedPinGeometry(bR, bR * 0.38, bH, 1 - tSharp * 0.85, 0.02, 10, 8);
          ([-1, 1] as const).forEach((side) => {
            const uBuck = side * THREE.MathUtils.clamp(0.16 * tSpread, 0.06, 0.45);
            const [ty, by] = getTopBot(uBuck);
            const xBase = uBuck * effW + tc.offsetX;
            if (tc.showTop) {
              const yBase = ty + tc.offsetY + tc.topOffsetY;
              const proj = projectToLipGrp(xBase, yBase, zTeeth + 0.0018);
              const tooth = new THREE.Mesh(buckGeo, teethMat);
              tooth.position.copy(proj.local);
              tooth.rotation.x = Math.PI;
              tooth.castShadow = true;
              teethGrp.add(tooth);
            }
            if (tc.showBottom) {
              const yBase = by + tc.offsetY + tc.bottomOffsetY;
              const proj = projectToLipGrp(xBase, yBase, zTeeth + 0.0018);
              const tooth = new THREE.Mesh(buckGeo, teethMat);
              tooth.position.copy(proj.local);
              tooth.castShadow = true;
              teethGrp.add(tooth);
            }
          });
        }
      }

      return grp;
    };

    for (const m of allMoods) {
      moodGroups[m] = buildMoodContour(m);
    }

    rigHead.lipGroup = lipGrp;
    rigHead.mouthMoodGroups = moodGroups;
    partMeshes.mouth?.push(lipGrp);

    // Sync breath/beam mouthAnchor directly to true projected front mouth surface
    const localSurfaceMouth = worldToHeadLocal(hi.headBone, frontMouthHit.point.clone().addScaledVector(frontMouthHit.normal, 0.025));
    rigHead.mouthAnchor.position.copy(localSurfaceMouth);

    // Optional Stick-Out Tongue control (curves cleanly out from lower-center inside mouth void!)
    const stickAmt = THREE.MathUtils.clamp(mc.tongueStickOut ?? 0, 0, 1);
    if (mc.tongueVisible && stickAmt > 0.02) {
      const stickLen = 0.016 + mw * 0.64 * stickAmt;
      const rootWorld = frontMouthHit.point
        .clone()
        .addScaledVector(n0, mouthDepthBias - 0.001)
        .addScaledVector(up0, -mw * 0.14);
      const midWorld = rootWorld
        .clone()
        .addScaledVector(n0, stickLen * 0.56)
        .addScaledVector(up0, -stickLen * 0.18);
      const tipWorld = rootWorld
        .clone()
        .addScaledVector(n0, stickLen)
        .addScaledVector(up0, -stickLen * 0.44);

      const tCurve = new THREE.CatmullRomCurve3([
        lipGrp.worldToLocal(rootWorld),
        lipGrp.worldToLocal(midWorld),
        lipGrp.worldToLocal(tipWorld),
      ]);
      const tGeo = new THREE.TubeGeometry(tCurve, 12, mw * 0.17, 10, false);
      const tPos = tGeo.attributes.position as THREE.BufferAttribute;
      const vTmp = new THREE.Vector3();
      for (let i = 0; i < tPos.count; i++) {
        const ringIdx = Math.floor(i / 11);
        const frac = THREE.MathUtils.clamp(ringIdx / 12, 0, 1);
        const cPt = tCurve.getPointAt(frac);
        vTmp.fromBufferAttribute(tPos, i).sub(cPt);
        const wTaper = 0.92 + Math.sin(frac * Math.PI * 0.75) * 0.25 - frac * 0.28;
        vTmp.x *= wTaper;
        vTmp.y *= 0.36 * Math.max(0.25, 1 - frac * 0.45);
        vTmp.z *= wTaper;
        vTmp.add(cPt);
        tPos.setXYZ(i, vTmp.x, vTmp.y, vTmp.z);
      }
      tGeo.computeVertexNormals();
      const stickTongue = new THREE.Mesh(tGeo, tongueMat);
      stickTongue.castShadow = true;
      const tipCap = new THREE.Mesh(getCachedOrganicSdfSphereGeo(), tongueMat);
      const tipR = mw * 0.125;
      tipCap.scale.set(tipR * 1.0, tipR * 0.34, tipR * 0.95);
      tipCap.position.copy(lipGrp.worldToLocal(tipWorld));
      stickTongue.add(tipCap);
      lipGrp.add(stickTongue);
      rigHead.tongueStickMesh = stickTongue;
      partMeshes.mouth?.push(stickTongue);
    }
  }

  // Attach wings onto wing bones
  if (wingL && wingR) {
    const wLeft = buildMonsterWingSide(-1, bp, wingL.innerPivot, wingL.outerPivot, wingBoneMat, wingMemMat, wingTipMat);
    const wRight = buildMonsterWingSide(1, bp, wingR.innerPivot, wingR.outerPivot, wingBoneMat, wingMemMat, wingTipMat);
    partMeshes.wings?.push(...wLeft, ...wRight);
  }

  // Attach crisp crystal dorsal spikes onto spine bones (all other spike styles are unified SDF)
  const spikeMeshes = buildDorsalSpikes(
    bp,
    chestPos,
    torsoPos,
    hipsPos,
    bodyPivot,
    evaluator,
    spikeMat,
    spikeTipMat,
    { chestBone, torsoBone, hipsBone }
  );
  partMeshes.spikes?.push(...spikeMeshes);

  // 3D Physical contour-flowing fur and plumage coat (including outer ears, excluding horns/non-mane spikes)
  buildMonsterSurfaceCoat(
    root,
    skeleton,
    bones,
    sdfResult.geometry,
    sdfResult.partWeights,
    bp.surfaceCoat,
    chestPos.y,
    extraEarHosts,
    bp.spikes.style === 'maneTufts' && isUnifiedSdfSpikeStyle(bp)
  );

  // Chest & Tail-Tip Anchors for Ground Pound / Tail Smash VFX
  const chestAnchor = new THREE.Object3D();
  chestAnchor.name = 'MonsterChestAnchor';
  chestBone.add(chestAnchor);

  const tailTipAnchor = new THREE.Object3D();
  tailTipAnchor.name = 'MonsterTailTipAnchor';
  if (tailSegments.length > 0) {
    tailSegments[tailSegments.length - 1].add(tailTipAnchor);
    tailTipAnchor.position.set(0, 0, -bp.tail.length * 0.25);
  } else {
    hipsBone.add(tailTipAnchor);
  }

  // Enemy Strike Slash Arc (hidden unless melee strike)
  const slashGeo = new THREE.RingGeometry(0.55, 1.4, 18, 1, -0.95, 1.9);
  slashGeo.rotateX(-Math.PI / 2);
  const slashMat = new THREE.MeshBasicMaterial({
    color: '#FF5E3A',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const slashArc = new THREE.Mesh(slashGeo, slashMat);
  slashArc.position.y = bodyCenterY * 0.8;
  slashArc.visible = false;
  root.add(slashArc);

  root.scale.setScalar(scale);

  const flashMaterials: THREE.MeshStandardMaterial[] = [
    clayMat,
    hornMat,
    earOuterMat,
    wingBoneMat,
    wingMemMat,
    spikeMat,
  ];

  // Measure actual bounds topHeight
  root.updateMatrixWorld(true);
  const bbox = sdfResult.geometry.boundingBox ?? new THREE.Box3();
  const extraHornTop = bp.hornStyle === 'crystalCrown' ? bp.horns.length * 0.5 : 0.15;
  const topHeight = Math.max(1.2, (bbox.max.y + extraHornTop) * scale);

  const rig: QuadrupedMonsterRig = {
    root,
    bodyPivot,
    chestBone,
    torsoBone,
    spineBackPivot: hipsBone,
    skinnedMesh,
    skeleton,
    bones,
    partWeights: sdfResult.partWeights,
    seamZones: sdfResult.seamZones,
    seamGaps: sdfResult.seamGaps,
    segmentGuides: options?.includeGuides ? guideRings : undefined,
    partMeshes,
    vertexCount: sdfResult.vertexCount,
    legs,
    heads,
    tailSegments,
    wingL,
    wingR,
    mouthAnchors,
    chestAnchor,
    tailTipAnchor,
    slashArc,
    slashMat,
    flashMaterials,
    groundClearance,
    topHeight,
    canFly,
    hasWings,
    legPairs,
    isSpider,
    scale,
    mouthMood: bp.mouth.mood,
    eyebrowMood: bp.eyebrows.mood,
    blueprint: bp,
  };

  if (bp.vertexPaintStrokes && bp.vertexPaintStrokes.length > 0) {
    prepareObjectForVertexPainting(root);
    applyVertexPaintStrokesToObject(root, bp.vertexPaintStrokes);
  }

  root.userData.quadrupedRig = rig;
  return root;
}

