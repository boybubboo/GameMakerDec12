import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type {
  BonePoseAngles,
  CustomClipSlot,
  CustomMotionPreset,
  CustomPoseKeyframe,
  CustomRigSettings,
  MotionActorCategory,
  MotionLibraryCategory,
  MotionPackExport,
  MotionRigArchetype,
  MotionSequencePreset,
  RigBoneRole,
} from '../../types/maker';
import { uid } from '../../utils/terrain';
import { autoMapAnimationClips, type CachedGLTF } from '../rendering/gltfAssetManager';
import {
  collectRiggableNodes,
  inspectAnimationClip,
  inspectModelSkeleton,
  measureArmAngleFromDownDeg,
  RIG_BONE_ROLES,
  type ClipDiagnostics,
  type SkeletonInspection,
} from './proceduralRigAnimator';

export interface ParsedMotionSource {
  fileName: string;
  format: 'fbx' | 'glb' | 'embedded';
  root: THREE.Object3D;
  clips: THREE.AnimationClip[];
  diagnostics: ClipDiagnostics[];
  skeletonInfo: SkeletonInspection;
  sourceArmAngleFromDownDeg: number;
}

const fbxLoader = new FBXLoader();
const gltfLoader = new GLTFLoader();

const DEFAULT_SAMPLE_COUNT = 64;

function guessClipSlotFromName(name: string): CustomClipSlot {
  const n = name.toLowerCase();
  // Specific chores / daily life / expressions before locomotion & generic autoMap
  if (/\brake\b|raking/.test(n)) return 'rake';
  if (/\bhoe\b|hoeing|till/.test(n)) return 'hoe';
  if (/sweep|broom/.test(n)) return 'sweep';
  if (/water.*garden|watering/.test(n)) return 'waterGarden';
  if (/pick.*fruit|harvest|apple/.test(n)) return 'pickFruit';
  if (/forage|berry|mushroom/.test(n)) return 'forage';
  if (/chop|axe|woodcut/.test(n)) return 'chopWood';
  if (/gather.*wood|firewood/.test(n)) return 'gatherWood';
  if (/greet.*bow|bow.*greet/.test(n)) return 'greetBow';
  if (/stretch|yawn/.test(n)) return 'stretchYawn';
  if (/look.*around/.test(n)) return 'lookAround';
  if (/laugh|giggle|chuckle/.test(n)) return 'laugh';
  if (/drink|sip|mug|tea|coffee/.test(n)) return 'drink';
  if (/eat|snack|bite|chew/.test(n)) return 'eat';
  if (/skate/.test(n)) return 'iceSkate';
  if (/snowball/.test(n)) return 'throwSnowball';
  if (/tinker|hammer|forge|craft/.test(n)) return 'tinker';
  if (/dance|hiphop|salsa|jazz|samba|groove|macarena|gangnam|flair/.test(n)) return 'dance';
  if (/cheer|victory|celebrat/.test(n)) return 'celebrate';
  if (/wave|hello/.test(n)) return 'wave';
  if (/talk|speak|chat|argue/.test(n)) return 'talk';
  if (/dying|death|\bdie\b|fall.*dead/.test(n)) return 'dying';
  if (/hurt|pain|damage|hit.*react|get.*hit|stagger/.test(n)) return 'hurt';
  if (/knock.*down|knockdown/.test(n)) return 'knockdown';
  if (/get.*up|stand.*up|kip.*up/.test(n)) return 'getUp';
  if (/block|guard|shield|parry/.test(n)) return 'block';
  if (/crouch|sneak|stealth|creep/.test(n)) {
    return /sneak|stealth|creep/.test(n) ? 'sneak' : 'crouch';
  }
  if (/\brun\b|running|sprint|jog|jogging|dash|fast.*run/.test(n)) return 'run';
  if (/\bwalk\b|walking|strut|stroll|march|swagger/.test(n)) return 'walk';
  if (/jump|jumping|hop|leap/.test(n)) return 'jump';
  if (/swim|tread|paddle/.test(n)) return 'swim';
  if (/stair/.test(n)) return 'climbStairs';
  if (/climb|ladder/.test(n)) return 'climbVertical';
  if (/\bsit\b|sitting|seated|chair/.test(n)) return 'sit';
  if (/sleep|lying|nap/.test(n)) return 'sleep';
  if (/idle|stand|breath|wait/.test(n)) return 'idle';
  if (/punch|jab|hook|uppercut/.test(n)) return 'punch';
  if (/\bkick\b|roundhouse/.test(n)) return 'kick';
  if (/slash|sword|attack|combo|strike/.test(n)) return 'attack';

  const auto = autoMapAnimationClips([name]);
  const entries = Object.entries(auto) as [CustomClipSlot, string | undefined][];
  // Prefer specific non-idle match first (autoMapAnimationClips falls back to idle on slot 0)
  for (const [slot, val] of entries) {
    if (slot !== 'idle' && val) {
      // Guard against greet-bow matching bowPull
      if (slot === 'bowPull' && !/arrow|archery|draw.*bow|bow.*draw/.test(n)) continue;
      return slot;
    }
  }
  return 'interact';
}

export function suggestSlotForMotionClip(clipName: string): CustomClipSlot {
  return guessClipSlotFromName(clipName);
}

const COMBAT_NAME_RE =
  /sword|slash|punch|kick|box|martial|fight|combat|stab|archery|arrow|bow.*(draw|pull|shoot)|shoot|rifle|gun|block|parry|hit|hurt|die|death|dying|knock|dodge|roll|battle|spell|cast|attack/i;

const COMBAT_AUTO_SLOTS = new Set<CustomClipSlot>([
  'attack',
  'stab',
  'bowPull',
  'swing',
  'block',
  'parry',
  'hurt',
  'dying',
  'die',
  'knockdown',
  'punch',
  'kick',
]);

export function isMixamoPreset(preset: CustomMotionPreset): boolean {
  return (
    preset.sourceType === 'mixamo' ||
    Boolean(preset.tags?.some((t) => t.toLowerCase() === 'mixamo'))
  );
}

/**
 * Resets any imported Mixamo motion back to Uncategorized ('custom') and strips
 * erroneously auto-guessed combat/sword slots when the clip name isn't actually combat.
 */
export function decategorizeMixamoPreset(preset: CustomMotionPreset): CustomMotionPreset {
  if (!isMixamoPreset(preset)) return preset;
  const resetCombatSlot =
    COMBAT_AUTO_SLOTS.has(preset.slot) && !COMBAT_NAME_RE.test(preset.name);
  const nextSlot: CustomClipSlot = resetCombatSlot ? 'interact' : preset.slot;
  const nextTags = ['mixamo', 'custom', preset.loop ? 'loop' : 'one-shot'];
  const alreadyClean =
    preset.category === 'custom' &&
    preset.slot === nextSlot &&
    Array.isArray(preset.tags) &&
    preset.tags.length === nextTags.length &&
    preset.tags.every((t, idx) => t === nextTags[idx]);
  if (alreadyClean) return preset;
  return {
    ...preset,
    category: 'custom',
    slot: nextSlot,
    tags: nextTags,
  };
}

export function getNeutralSlotForCategory(
  category: MotionLibraryCategory,
  currentSlot: CustomClipSlot
): CustomClipSlot {
  if (category === 'combat') {
    return COMBAT_SLOTS.has(currentSlot) ? currentSlot : 'attack';
  }
  if (category === 'travel') {
    return TRAVEL_SLOTS.has(currentSlot) ? currentSlot : 'walk';
  }
  if (category === 'working') {
    return WORKING_SLOTS.has(currentSlot) ? currentSlot : 'interact';
  }
  if (category === 'pleasure') {
    return PLEASURE_SLOTS.has(currentSlot) ? currentSlot : 'dance';
  }
  if (category === 'social') {
    return SOCIAL_SLOTS.has(currentSlot) ? currentSlot : 'interact';
  }
  // 'custom' (Uncategorized): clear mistaken combat/sword fallback so no weapon spawns
  return currentSlot === 'attack' || currentSlot === 'bowPull' ? 'interact' : currentSlot;
}

/**
 * Loads an external Mixamo/Blender .fbx or .glb/.gltf animation file into a clean rest-pose
 * skeleton + parsed AnimationClips ready for timeline conversion.
 */
export async function parseMotionAssetFile(file: File): Promise<ParsedMotionSource> {
  const lower = file.name.toLowerCase();
  const isFbx = /\.fbx$/i.test(lower);
  const isGlb = /\.(glb|gltf)$/i.test(lower);
  if (!isFbx && !isGlb) {
    throw new Error(`Unsupported file "${file.name}". Upload a Mixamo .fbx or .glb/.gltf file.`);
  }

  const buffer = await file.arrayBuffer();
  let root: THREE.Object3D;
  let clips: THREE.AnimationClip[] = [];

  if (isFbx) {
    const group = fbxLoader.parse(buffer, '');
    root = group;
    clips = (group.animations ?? []) as THREE.AnimationClip[];
  } else {
    const gltf = await gltfLoader.parseAsync(buffer, '');
    root = gltf.scene;
    clips = gltf.animations ?? [];
  }

  if (clips.length === 0) {
    throw new Error(
      `No animation tracks were found in "${file.name}". Export with animation keyframes enabled.`
    );
  }

  // Filter out empty/zero-duration clips where possible
  const nonEmptyClips = clips.filter((c) => c.tracks.length > 0 && c.duration > 0.02);
  const usableClips = nonEmptyClips.length > 0 ? nonEmptyClips : clips;

  const skeletonInfo = inspectModelSkeleton(root);
  const { nodes } = collectRiggableNodes(root);
  if (nodes.length === 0) {
    throw new Error(
      `No skeleton bones found in "${file.name}". Ensure the Mixamo FBX or GLB includes armature bones.`
    );
  }

  const rawArmAngle = measureArmAngleFromDownDeg(root, nodes, skeletonInfo.autoBoneMap);
  const sourceArmAngleFromDownDeg = rawArmAngle ?? 88;
  const baseLabel = file.name.replace(/\.(fbx|glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim();
  const diagnostics = usableClips.map((c, idx) =>
    inspectAnimationClip(c, usableClips.length === 1 ? baseLabel : `${baseLabel} ${idx + 1}`)
  );

  return {
    fileName: file.name,
    format: isFbx ? 'fbx' : 'glb',
    root,
    clips: usableClips,
    diagnostics,
    skeletonInfo,
    sourceArmAngleFromDownDeg,
  };
}

/**
 * Wraps an already-loaded CachedGLTF so its embedded GLB animations can also be baked
 * onto editable timeline keyframes for any character.
 */
export function parseMotionFromCachedGLTF(
  cached: CachedGLTF,
  assetName: string
): ParsedMotionSource {
  const { nodes } = collectRiggableNodes(cached.scene);
  const rawArmAngle = measureArmAngleFromDownDeg(
    cached.scene,
    nodes,
    cached.skeletonInfo.autoBoneMap
  );
  return {
    fileName: `${assetName}.glb`,
    format: 'embedded',
    root: cached.scene,
    clips: cached.animations,
    diagnostics: cached.clipDiagnostics,
    skeletonInfo: cached.skeletonInfo,
    sourceArmAngleFromDownDeg: rawArmAngle ?? 85,
  };
}

interface SourceBoneRest {
  node: THREE.Object3D;
  role: RigBoneRole;
  targetKey: string;
  restQuat: THREE.Quaternion;
  restQuatInv: THREE.Quaternion;
  restPos: THREE.Vector3;
  parentCharQuat: THREE.Quaternion;
  parentCharQuatInv: THREE.Quaternion;
}

interface SampledFrame {
  time: number;
  quats: Map<string, THREE.Quaternion>;
  hipsOffsetY: number;
}

function resolveTargetBindArmAngle(
  targetCached: CachedGLTF | null | undefined,
  targetRig: CustomRigSettings | null | undefined
): number {
  if (targetCached) {
    const { nodes } = collectRiggableNodes(targetCached.scene);
    const boneMap = targetRig?.boneMap ?? targetCached.skeletonInfo.autoBoneMap;
    const measured = measureArmAngleFromDownDeg(targetCached.scene, nodes, boneMap);
    if (measured !== null) return measured;
  }
  if (targetRig && targetRig.armRelaxAngle > 0) {
    return THREE.MathUtils.clamp(targetRig.armRelaxAngle + 8, 12, 90);
  }
  // Procedural built-in Maker Hero starts in canonical T-pose (~88 deg from -Y)
  return 88;
}

function slerpQuatMapFrame(
  a: SampledFrame,
  b: SampledFrame,
  alpha: number,
  keys: string[],
  out: Map<string, THREE.Quaternion>
) {
  for (const k of keys) {
    const qa = a.quats.get(k);
    const qb = b.quats.get(k);
    if (!qa && !qb) continue;
    const dest = out.get(k) ?? new THREE.Quaternion();
    if (qa && qb) {
      dest.copy(qa).slerp(qb, alpha);
    } else if (qa) {
      dest.copy(qa);
    } else if (qb) {
      dest.copy(qb);
    }
    out.set(k, dest);
  }
}

function computeFrameErrorDeg(
  actual: SampledFrame,
  interpQuats: Map<string, THREE.Quaternion>,
  interpHipsY: number,
  hipsRef: number,
  keys: string[]
): number {
  let maxErrDeg = 0;
  for (const k of keys) {
    const qAct = actual.quats.get(k);
    const qInt = interpQuats.get(k);
    if (!qAct && !qInt) continue;
    const qa = qAct ?? _identQ;
    const qb = qInt ?? _identQ;
    const dot = Math.min(1, Math.abs(qa.dot(qb)));
    const angDeg = THREE.MathUtils.radToDeg(2 * Math.acos(dot));
    if (angDeg > maxErrDeg) maxErrDeg = angDeg;
  }
  const hipsErrDeg = (Math.abs(actual.hipsOffsetY - interpHipsY) / Math.max(0.1, hipsRef)) * 110;
  return Math.max(maxErrDeg, hipsErrDeg);
}

const _identQ = new THREE.Quaternion();

/**
 * Downsamples dense sampled frames into the requested count of sparse keyframes while preserving
 * peaks, extremes, start pose, and (if one-shot) end pose.
 */
function decimateSampledFrames(
  samples: SampledFrame[],
  keys: string[],
  hipsRef: number,
  targetCount: number,
  loop: boolean
): SampledFrame[] {
  const n = samples.length;
  if (n <= targetCount) return samples;

  const selected = new Set<number>([0]);
  if (!loop || n > 2) {
    selected.add(n - 1);
  }

  const interpBuf = new Map<string, THREE.Quaternion>();

  while (selected.size < targetCount) {
    const sortedIndices = Array.from(selected).sort((a, b) => a - b);
    let worstIdx = -1;
    let worstErr = -1;

    for (let s = 0; s < sortedIndices.length - 1; s++) {
      const i0 = sortedIndices[s];
      const i1 = sortedIndices[s + 1];
      if (i1 - i0 <= 1) continue;
      const f0 = samples[i0];
      const f1 = samples[i1];
      const span = Math.max(1e-6, f1.time - f0.time);

      for (let k = i0 + 1; k < i1; k++) {
        const fk = samples[k];
        const alpha = (fk.time - f0.time) / span;
        slerpQuatMapFrame(f0, f1, alpha, keys, interpBuf);
        const interpHips = THREE.MathUtils.lerp(f0.hipsOffsetY, f1.hipsOffsetY, alpha);
        const err = computeFrameErrorDeg(fk, interpBuf, interpHips, hipsRef, keys);
        if (err > worstErr) {
          worstErr = err;
          worstIdx = k;
        }
      }
    }

    if (worstIdx < 0 || worstErr < 0.35) break;
    selected.add(worstIdx);
  }

  const finalIdx = Array.from(selected).sort((a, b) => a - b);
  return finalIdx.map((i) => samples[i]);
}

function roundHalfDeg(deg: number): number {
  return Math.round(deg * 2) / 2;
}

const COMBAT_SLOTS = new Set<string>([
  'attack',
  'swing',
  'punch',
  'kick',
  'stab',
  'bowPull',
  'throw',
  'block',
  'hurt',
  'dying',
  'die',
  'knockdown',
  'clawSlash',
  'chargeGore',
  'groundPound',
  'bite',
  'tailWhip',
  'fireBreath',
]);

const TRAVEL_SLOTS = new Set<string>([
  'walk',
  'run',
  'sneak',
  'crouch',
  'jump',
  'climbVertical',
  'climbStairs',
  'swim',
  'iceSkate',
  'fly',
  'wingFlap',
]);

const WORKING_SLOTS = new Set<string>([
  'chopWood',
  'gatherWood',
  'dig',
  'sweep',
  'rake',
  'hoe',
  'waterGarden',
  'pickFruit',
  'forage',
  'tinker',
  'lift',
  'push',
  'pull',
  'interact',
]);

const PLEASURE_SLOTS = new Set<string>([
  'drink',
  'eat',
  'sit',
  'sitObserve',
  'sleep',
  'bask',
  'fishing',
  'throwSnowball',
  'cheer',
  'celebrate',
  'dance',
  'warmUp',
  'stretchYawn',
]);

const SOCIAL_SLOTS = new Set<string>([
  'idle',
  'wave',
  'talk',
  'listenNod',
  'greetBow',
  'hug',
  'laugh',
  'lookAround',
  'shy',
  'grumpy',
  'getUp',
]);

const ONE_SHOT_SLOTS = new Set<string>([
  'attack',
  'jump',
  'dying',
  'die',
  'knockdown',
  'swing',
  'throw',
  'throwSnowball',
  'punch',
  'kick',
  'stab',
  'hurt',
  'greetBow',
  'getUp',
]);

const UPPER_BODY_SLOTS = new Set<string>([
  'wave',
  'talk',
  'listenNod',
  'drink',
  'eat',
  'lookAround',
  'bowPull',
  'swing',
  'attack',
  'throw',
  'throwSnowball',
  'block',
  'cheer',
]);

/**
 * Classifies any motion name or slot into one of the visual Motion Browser categories.
 */
export function guessMotionCategory(
  name: string,
  slot: CustomClipSlot
): MotionLibraryCategory {
  const n = name.toLowerCase();
  if (
    COMBAT_SLOTS.has(slot) ||
    /sword|slash|punch|kick|box|martial|fight|combat|stab|bow|arrow|shoot|rifle|gun|block|parry|hit|hurt|die|death|dying|knock|dodge|roll|battle|spell|cast/.test(
      n
    )
  ) {
    return 'combat';
  }
  if (
    TRAVEL_SLOTS.has(slot) ||
    /walk|run|jog|sprint|sneak|crouch|crawl|jump|hop|leap|climb|ladder|stairs|swim|skate|glide|fly|stride|strut|swagger|limp|dash|locomotion|turn|strafe/.test(
      n
    )
  ) {
    return 'travel';
  }
  if (
    WORKING_SLOTS.has(slot) ||
    /chop|axe|wood|dig|shovel|sweep|broom|rake|hoe|farm|garden|water|harvest|pick|forage|craft|hammer|build|lift|carry|push|pull|lever|rope|work|mine|saw|forge/.test(
      n
    )
  ) {
    return 'working';
  }
  if (
    PLEASURE_SLOTS.has(slot) ||
    /drink|sip|mug|tea|coffee|eat|snack|apple|sit|chair|bench|sleep|nap|bed|lie|bask|sun|fish|dance|hiphop|salsa|jazz|samba|cheer|victory|celebrat|snowball|play|guitar|drum|piano|stretch|yawn|relax/.test(
      n
    )
  ) {
    return 'pleasure';
  }
  if (
    SOCIAL_SLOTS.has(slot) ||
    /idle|stand|breath|wave|hello|greet|bow|talk|speak|chat|argue|listen|nod|hug|laugh|clap|salute|point|look|think|shrug|cry|sad|angry|shy|grumpy|bored/.test(
      n
    )
  ) {
    return 'social';
  }
  return 'custom';
}

export function isOneShotMotion(name: string, slot: CustomClipSlot): boolean {
  const n = name.toLowerCase();
  if (ONE_SHOT_SLOTS.has(slot)) return true;
  return /jump|attack|slash|punch|kick|stab|die|death|dying|hit|hurt|react|throw|dodge|roll|bow|greet|pull lever|open door/.test(
    n
  );
}

export function isUpperBodyFriendlyMotion(name: string, slot: CustomClipSlot): boolean {
  const n = name.toLowerCase();
  if (UPPER_BODY_SLOTS.has(slot)) return true;
  return /wave|talk|drink|sip|eat|point|salute|bow|torch|carry|slash|swing|cheer|clap|look/.test(n);
}

export interface ConvertMixamoClipOptions {
  source: ParsedMotionSource;
  clipIndex: number;
  name: string;
  slot: CustomClipSlot;
  category?: MotionLibraryCategory;
  autoCategorize?: boolean;
  targetKeyframes?: number;
  loop?: boolean;
  fitArmRestPose?: boolean;
  armSpreadAdjustDeg?: number;
  /** When true (recommended for Library & Bulk Import), writes canonical RigBoneRole keys normalized to arms-down rest (0 deg) so the motion works identically on both SDF/procedural rigs and any imported GLB */
  universalLibrary?: boolean;
  /** Lock hips yaw twist drift so imported clips stay facing forward (+Z) */
  lockForwardFacing?: boolean;
  /** Gently clamp extreme elbow/knee/neck angles so stylized rigs never twist inside out */
  clampComfortBounds?: boolean;
  upperBodyFriendly?: boolean;
  targetRig?: CustomRigSettings | null;
  targetCached?: CachedGLTF | null;
  targetBoneNames?: string[];
  targetHipsHeightRef?: number;
  targetArchetype?: MotionRigArchetype;
  targetCategory?: MotionActorCategory;
}

export interface ConvertMixamoClipResult {
  preset: CustomMotionPreset;
  matchedRoles: number;
  totalSourceRoles: number;
  warning?: string;
}

const ROLE_COMFORT_LIMITS: Partial<Record<RigBoneRole, [number, number, number]>> = {
  neck: [55, 70, 45],
  head: [65, 80, 50],
  spine: [65, 65, 50],
  chest: [65, 65, 50],
  leftLowerArm: [150, 95, 130],
  rightLowerArm: [150, 95, 130],
  leftLowerLeg: [155, 55, 55],
  rightLowerLeg: [155, 55, 55],
  leftFoot: [75, 55, 55],
  rightFoot: [75, 55, 55],
};

/**
 * Extracts character-space joint rotations from any Mixamo FBX or GLB clip, automatically
 * adapts T-pose vs A-pose shoulder rest elevation + root height scaling, and outputs
 * a clean editable CustomMotionPreset ready for the Motion Studio timeline & universal library.
 */
export function convertClipToMotionPreset(
  opts: ConvertMixamoClipOptions
): ConvertMixamoClipResult {
  const {
    source,
    clipIndex,
    name,
    slot,
    category,
    autoCategorize = false,
    targetKeyframes = 16,
    loop = !isOneShotMotion(name, slot),
    fitArmRestPose = true,
    armSpreadAdjustDeg = 0,
    universalLibrary = true,
    lockForwardFacing = false,
    clampComfortBounds = true,
    upperBodyFriendly,
    targetRig = null,
    targetCached = null,
    targetBoneNames = [],
    targetHipsHeightRef = 0.82,
    targetArchetype = 'humanoid',
    targetCategory = 'hero',
  } = opts;

  const clip = source.clips[clipIndex] ?? source.clips[0];
  if (!clip) {
    throw new Error('Selected animation clip could not be found.');
  }

  const { nodes } = collectRiggableNodes(source.root);
  const byName = new Map<string, THREE.Object3D>();
  nodes.forEach((n) => byName.set(n.name, n));

  // Save initial local transforms so repeated conversions from the same ParsedMotionSource never drift
  const savedRest = nodes.map((n) => ({
    node: n,
    q: n.quaternion.clone(),
    p: n.position.clone(),
  }));

  source.root.updateMatrixWorld(true);
  const facingRad = THREE.MathUtils.degToRad(source.skeletonInfo.suggestedFacingOffsetDeg ?? 0);
  const facingQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facingRad);
  const facingQuatInv = facingQuat.clone().invert();
  const pq = new THREE.Quaternion();

  const boneNameSet = new Set(targetBoneNames);
  const resolveOutputKey = (role: RigBoneRole): string => {
    // Universal library mode ALWAYS writes canonical RigBoneRole keys ('hips', 'leftUpperArm', etc.)
    // so the motion works seamlessly on built-in SDF/procedural heroes, NPCs, critters, AND any imported GLB.
    if (universalLibrary) {
      return role;
    }
    const mapped = targetRig?.boneMap[role];
    if (mapped && (boneNameSet.size === 0 || boneNameSet.has(mapped))) {
      return mapped;
    }
    return role;
  };

  const capturedBones: SourceBoneRest[] = [];
  const usedTargetKeys = new Set<string>();
  const sourceRoleMap = source.skeletonInfo.autoBoneMap;

  for (const { role } of RIG_BONE_ROLES) {
    const srcBoneName = sourceRoleMap[role];
    if (!srcBoneName) continue;
    const node = byName.get(srcBoneName);
    if (!node) continue;

    if (node.parent) {
      node.parent.getWorldQuaternion(pq);
      // Apply source facing correction so +Z is forward, +X is Left, +Y is Up
      pq.premultiply(facingQuat);
    } else {
      pq.copy(facingQuat);
    }

    let targetKey = resolveOutputKey(role);
    if (usedTargetKeys.has(targetKey)) {
      targetKey = role;
    }
    usedTargetKeys.add(targetKey);

    capturedBones.push({
      node,
      role,
      targetKey,
      restQuat: node.quaternion.clone(),
      restQuatInv: node.quaternion.clone().invert(),
      restPos: node.position.clone(),
      parentCharQuat: pq.clone(),
      parentCharQuatInv: pq.clone().invert(),
    });
  }

  // Also capture target rig non-role bones if target & source share normalized names (e.g. wings/tail)
  const hipsEntry = capturedBones.find((b) => b.role === 'hips');
  const hipsRestY = hipsEntry ? Math.max(0.05, Math.abs(hipsEntry.restPos.y)) : 0.95;

  // Universal mode normalizes to canonical arms-down rest (0 deg from -Y), matching HeroRig natively
  // while ProceduralRigController dynamically adapts (0 - bindArmDeg) for every T-pose / A-pose GLB!
  const canonicalTargetArmDeg = universalLibrary
    ? 0
    : resolveTargetBindArmAngle(targetCached, targetRig);
  const restFitDeg = fitArmRestPose
    ? THREE.MathUtils.clamp(source.sourceArmAngleFromDownDeg - canonicalTargetArmDeg, -90, 92)
    : 0;
  const charZAxis = new THREE.Vector3(0, 0, 1);
  const leftShoulderOffsetRad = THREE.MathUtils.degToRad(restFitDeg + armSpreadAdjustDeg);
  const rightShoulderOffsetRad = THREE.MathUtils.degToRad(-(restFitDeg + armSpreadAdjustDeg));
  const qLeftArmFit = new THREE.Quaternion().setFromAxisAngle(charZAxis, leftShoulderOffsetRad);
  const qRightArmFit = new THREE.Quaternion().setFromAxisAngle(charZAxis, rightShoulderOffsetRad);

  const mixer = new THREE.AnimationMixer(source.root);
  const action = mixer.clipAction(clip);
  action.reset();
  action.play();

  const duration = THREE.MathUtils.clamp(clip.duration || 1.2, 0.25, 6.0);
  const sampleCount = DEFAULT_SAMPLE_COUNT;
  const samples: SampledFrame[] = [];
  const qLocalDelta = new THREE.Quaternion();
  const qCharDelta = new THREE.Quaternion();

  try {
    for (let i = 0; i < sampleCount; i++) {
      const tNorm = i / Math.max(1, sampleCount - 1);
      const tSec = Math.min(duration * 0.9999, tNorm * duration);
      mixer.setTime(tSec);

      const quats = new Map<string, THREE.Quaternion>();
      for (const bone of capturedBones) {
        qLocalDelta.copy(bone.node.quaternion).multiply(bone.restQuatInv);
        qCharDelta
          .copy(bone.parentCharQuat)
          .multiply(qLocalDelta)
          .multiply(bone.parentCharQuatInv);

        if (bone.role === 'leftUpperArm' && Math.abs(leftShoulderOffsetRad) > 0.002) {
          qCharDelta.multiply(qLeftArmFit);
        } else if (bone.role === 'rightUpperArm' && Math.abs(rightShoulderOffsetRad) > 0.002) {
          qCharDelta.multiply(qRightArmFit);
        }

        qCharDelta.normalize();
        quats.set(bone.targetKey, qCharDelta.clone());
      }

      let hipsOffsetY = 0;
      if (hipsEntry) {
        const relY = (hipsEntry.node.position.y - hipsEntry.restPos.y) / hipsRestY;
        const clampedRelY = THREE.MathUtils.clamp(relY, -0.85, 0.6);
        hipsOffsetY = Math.round(clampedRelY * targetHipsHeightRef * 1000) / 1000;
      }

      samples.push({
        time: Math.round(tNorm * 100) / 100,
        quats,
        hipsOffsetY,
      });
    }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheClip(clip);
    // Restore clean rest pose on cached source
    for (const s of savedRest) {
      s.node.quaternion.copy(s.q);
      s.node.position.copy(s.p);
    }
    source.root.updateMatrixWorld(true);
    void facingQuatInv;
  }

  const outputKeys = capturedBones.map((b) => b.targetKey);
  const reduced = decimateSampledFrames(
    samples,
    outputKeys,
    targetHipsHeightRef,
    THREE.MathUtils.clamp(targetKeyframes, 6, 36),
    loop
  );

  const keyToRole = new Map<string, RigBoneRole>();
  capturedBones.forEach((b) => keyToRole.set(b.targetKey, b.role));

  const euler = new THREE.Euler();
  const keyframes: CustomPoseKeyframe[] = reduced.map((frame, idx) => {
    const bones: Record<string, BonePoseAngles> = {};
    frame.quats.forEach((q, key) => {
      euler.setFromQuaternion(q, 'XYZ');
      let rx = THREE.MathUtils.clamp(roundHalfDeg(THREE.MathUtils.radToDeg(euler.x)), -170, 170);
      let ry = THREE.MathUtils.clamp(roundHalfDeg(THREE.MathUtils.radToDeg(euler.y)), -170, 170);
      let rz = THREE.MathUtils.clamp(roundHalfDeg(THREE.MathUtils.radToDeg(euler.z)), -170, 170);
      const role = keyToRole.get(key);
      if (lockForwardFacing && role === 'hips') {
        ry = THREE.MathUtils.clamp(ry, -22, 22);
      }
      if (clampComfortBounds && role && ROLE_COMFORT_LIMITS[role]) {
        const [limX, limY, limZ] = ROLE_COMFORT_LIMITS[role]!;
        rx = THREE.MathUtils.clamp(rx, -limX, limX);
        ry = THREE.MathUtils.clamp(ry, -limY, limY);
        rz = THREE.MathUtils.clamp(rz, -limZ, limZ);
      }
      if (Math.abs(rx) >= 0.5 || Math.abs(ry) >= 0.5 || Math.abs(rz) >= 0.5) {
        bones[key] = [rx, ry, rz];
      }
    });

    const isFirst = idx === 0;
    const isLast = idx === reduced.length - 1;
    const timeVal = isFirst ? 0 : isLast && !loop ? 1 : frame.time;

    return {
      id: uid(),
      time: timeVal,
      bones,
      hipsOffsetY: Math.abs(frame.hipsOffsetY) >= 0.004 ? frame.hipsOffsetY : undefined,
    };
  });

  // Ensure strictly monotonic times if rounding collided
  for (let i = 1; i < keyframes.length; i++) {
    if (keyframes[i].time <= keyframes[i - 1].time) {
      keyframes[i].time = Math.min(1, Math.round((keyframes[i - 1].time + 0.01) * 100) / 100);
    }
  }

  const finalName = name.trim() || clip.name || 'Mixamo Motion';
  const resolvedCategory =
    category ?? (autoCategorize ? guessMotionCategory(finalName, slot) : 'custom');
  const resolvedUpperBody = upperBodyFriendly ?? isUpperBodyFriendlyMotion(finalName, slot);
  const defaultBlendIn = resolvedCategory === 'combat' ? 0.18 : 0.3;
  const defaultBlendOut = resolvedCategory === 'combat' ? 0.24 : 0.34;

  const preset: CustomMotionPreset = {
    id: uid(),
    name: finalName,
    slot,
    category: resolvedCategory,
    duration: Number(duration.toFixed(2)),
    loop,
    autoCloseLoop: loop,
    easing: 'smooth',
    sourceType: 'mixamo',
    actorCategory: targetCategory,
    rigArchetype: targetArchetype,
    hipsHeightRef: Number(targetHipsHeightRef.toFixed(3)),
    canonicalArmRestDeg: fitArmRestPose ? Math.round(canonicalTargetArmDeg) : undefined,
    blendInSec: defaultBlendIn,
    blendOutSec: defaultBlendOut,
    upperBodyFriendly: resolvedUpperBody,
    tags: ['mixamo', resolvedCategory, slot, loop ? 'loop' : 'one-shot'],
    keyframes,
    updatedAt: new Date().toISOString(),
  };

  let matchedOnTarget = 0;
  for (const bone of capturedBones) {
    if (
      universalLibrary ||
      boneNameSet.size === 0 ||
      boneNameSet.has(bone.targetKey) ||
      bone.targetKey in (targetRig?.boneMap ?? {})
    ) {
      matchedOnTarget++;
    }
  }

  const warning =
    capturedBones.length < 6
      ? `Only ${capturedBones.length} source bones matched humanoid roles; results may be partial.`
      : undefined;

  return {
    preset,
    matchedRoles: matchedOnTarget,
    totalSourceRoles: capturedBones.length,
    warning,
  };
}

export interface BulkMixamoReviewItem {
  id: string;
  fileName: string;
  source: ParsedMotionSource | null;
  clipIndex: number;
  name: string;
  category: MotionLibraryCategory;
  slot: CustomClipSlot;
  loop: boolean;
  upperBodyFriendly: boolean;
  duration: number;
  matchedRoles: number;
  sourceArmAngleDeg: number;
  selected: boolean;
  error?: string;
  warning?: string;
}

function cleanFileBaseName(fileName: string): string {
  const base = fileName.replace(/\.(fbx|glb|gltf)$/i, '').replace(/[_-]+/g, ' ').trim();
  if (!base) return 'Mixamo Motion';
  return base.replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Parses a batch of Mixamo .fbx / .glb / .gltf files cleanly one-by-one without blocking the UI thread,
 * auto-classifying each clip's category, slot, loop mode, and bone-match health for bulk review.
 */
export async function parseAndInspectBulkMotionFiles(
  files: File[],
  onProgress?: (done: number, total: number, currentFile: string) => void,
  opts?: { autoCategorize?: boolean }
): Promise<BulkMixamoReviewItem[]> {
  const autoCategorize = opts?.autoCategorize ?? false;
  const items: BulkMixamoReviewItem[] = [];
  const validFiles = files.filter((f) => /\.(fbx|glb|gltf)$/i.test(f.name));

  for (let i = 0; i < validFiles.length; i++) {
    const file = validFiles[i];
    onProgress?.(i, validFiles.length, file.name);
    // Yield a frame so progress UI stays buttery smooth on large 50+ file folders
    await new Promise((r) => window.setTimeout(r, 0));
    try {
      const parsed = await parseMotionAssetFile(file);
      const roleCount = Object.keys(parsed.skeletonInfo.autoBoneMap).length;
      const clipList = parsed.diagnostics.length > 0 ? parsed.diagnostics : [];
      if (clipList.length === 0) {
        items.push({
          id: uid(),
          fileName: file.name,
          source: null,
          clipIndex: 0,
          name: cleanFileBaseName(file.name),
          category: 'custom',
          slot: 'interact',
          loop: true,
          upperBodyFriendly: false,
          duration: 0,
          matchedRoles: roleCount,
          sourceArmAngleDeg: Math.round(parsed.sourceArmAngleFromDownDeg),
          selected: false,
          error: 'No animation clips found in file.',
        });
        continue;
      }

      clipList.forEach((diag, clipIdx) => {
        const rawClipName =
          !diag.name || /^mixamo\.com$/i.test(diag.name) || /^take 001$/i.test(diag.name)
            ? cleanFileBaseName(file.name)
            : clipList.length > 1
            ? `${cleanFileBaseName(file.name)} · ${diag.name}`
            : diag.name;
        const guessedSlot: CustomClipSlot = suggestSlotForMotionClip(`${file.name} ${rawClipName}`);
        const guessedCat: MotionLibraryCategory = autoCategorize
          ? guessMotionCategory(`${file.name} ${rawClipName}`, guessedSlot)
          : 'custom';
        const loop = !isOneShotMotion(rawClipName, guessedSlot);
        const upperFriendly = isUpperBodyFriendlyMotion(rawClipName, guessedSlot);
        const warning =
          roleCount < 6
            ? `Low bone match (${roleCount} roles)`
            : !diag.hasMotion
            ? 'Clip appears static (no joint movement)'
            : undefined;
        items.push({
          id: uid(),
          fileName: file.name,
          source: parsed,
          clipIndex: clipIdx,
          name: rawClipName,
          category: guessedCat,
          slot: guessedSlot,
          loop,
          upperBodyFriendly: upperFriendly,
          duration: diag.duration,
          matchedRoles: roleCount,
          sourceArmAngleDeg: Math.round(parsed.sourceArmAngleFromDownDeg),
          selected: diag.hasMotion && roleCount >= 4,
          warning,
        });
      });
    } catch (err) {
      items.push({
        id: uid(),
        fileName: file.name,
        source: null,
        clipIndex: 0,
        name: cleanFileBaseName(file.name),
        category: 'custom',
        slot: 'interact',
        loop: true,
        upperBodyFriendly: false,
        duration: 0,
        matchedRoles: 0,
        sourceArmAngleDeg: 0,
        selected: false,
        error: err instanceof Error ? err.message : 'Failed to parse file.',
      });
    }
  }
  onProgress?.(validFiles.length, validFiles.length, '');
  return items;
}

export function serializeMotionPack(
  packName: string,
  presets: CustomMotionPreset[],
  sequences?: MotionSequencePreset[]
): string {
  const payload: MotionPackExport = {
    version: 1,
    packName: packName.trim() || 'Motion Library Pack',
    exportedAt: new Date().toISOString(),
    presets,
    sequences: sequences && sequences.length > 0 ? sequences : undefined,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseMotionPackJson(rawJson: string): {
  packName: string;
  presets: CustomMotionPreset[];
  sequences: MotionSequencePreset[];
} {
  const parsed = JSON.parse(rawJson) as Partial<MotionPackExport> | CustomMotionPreset[];
  if (Array.isArray(parsed)) {
    const valid = parsed.filter(
      (p): p is CustomMotionPreset =>
        Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.keyframes))
    );
    return { packName: 'Imported Motion Pack', presets: valid, sequences: [] };
  }
  const presets = Array.isArray(parsed?.presets)
    ? parsed.presets.filter(
        (p): p is CustomMotionPreset =>
          Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.keyframes))
      )
    : [];
  const sequences = Array.isArray(parsed?.sequences)
    ? parsed.sequences.filter(
        (s): s is MotionSequencePreset =>
          Boolean(s && typeof s.id === 'string' && typeof s.name === 'string' && Array.isArray(s.steps))
      )
    : [];
  if (presets.length === 0 && sequences.length === 0) {
    throw new Error('This JSON file does not contain any valid motion presets or sequences.');
  }
  return {
    packName: typeof parsed?.packName === 'string' ? parsed.packName : 'Imported Motion Pack',
    presets,
    sequences,
  };
}
