import * as THREE from 'three';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';
import type { HandGesturePresetId, HandPoseState } from '../../types/motion';

export interface HandGesturePresetDef {
  id: HandGesturePresetId;
  label: string;
  shortLabel: string;
  description: string;
  pose: HandPoseState;
}

export const HAND_GESTURE_PRESETS: HandGesturePresetDef[] = [
  {
    id: 'open',
    label: 'Open Palm',
    shortLabel: 'Open',
    description: 'Straight open hand — also releases held props',
    pose: { fingerBend: 0, thumbBend: 0, indexBend: 0, preset: 'open' },
  },
  {
    id: 'relaxed',
    label: 'Relaxed',
    shortLabel: 'Relaxed',
    description: 'Natural gentle rest curve for idle and walking',
    pose: { fingerBend: 0.2, thumbBend: 0.22, indexBend: 0.2, preset: 'relaxed' },
  },
  {
    id: 'grip',
    label: 'Grip Prop',
    shortLabel: 'Grip',
    description: 'Wrap fingers and opposable thumb around a held object',
    pose: { fingerBend: 0.78, thumbBend: 0.78, indexBend: 0.78, preset: 'grip' },
  },
  {
    id: 'fist',
    label: 'Fist',
    shortLabel: 'Fist',
    description: 'Tight fighting fist with thumb locked across the fingers',
    pose: { fingerBend: 1, thumbBend: 1, indexBend: 1, preset: 'fist' },
  },
  {
    id: 'thumbsUp',
    label: 'Thumbs Up',
    shortLabel: 'Thumbs Up',
    description: 'Curled fingers with thumb extended cleanly outward',
    pose: { fingerBend: 1, thumbBend: 0, indexBend: 1, preset: 'thumbsUp' },
  },
  {
    id: 'point',
    label: 'Point',
    shortLabel: 'Point',
    description: 'Pointer finger straight out while remaining fingers curl in',
    pose: { fingerBend: 0.98, thumbBend: 0.74, indexBend: 0, preset: 'point' },
  },
];

export function getHandGesturePresetPose(id: HandGesturePresetId): HandPoseState {
  const found = HAND_GESTURE_PRESETS.find((p) => p.id === id);
  if (found) return { ...found.pose };
  return { fingerBend: 0.2, thumbBend: 0.22, indexBend: 0.2, preset: 'relaxed' };
}

export function normalizeHandPoseState(
  input: number | HandPoseState
): Required<Pick<HandPoseState, 'fingerBend' | 'thumbBend' | 'indexBend'>> & {
  preset?: HandGesturePresetId;
} {
  if (typeof input === 'number') {
    const g = THREE.MathUtils.clamp(Number.isFinite(input) ? input : 0, 0, 1);
    return { fingerBend: g, thumbBend: g, indexBend: g };
  }
  const fingerBend = THREE.MathUtils.clamp(
    Number.isFinite(input.fingerBend) ? input.fingerBend : 0,
    0,
    1
  );
  const thumbBend = THREE.MathUtils.clamp(
    Number.isFinite(input.thumbBend) ? input.thumbBend : fingerBend,
    0,
    1
  );
  const indexBend = THREE.MathUtils.clamp(
    typeof input.indexBend === 'number' && Number.isFinite(input.indexBend)
      ? input.indexBend
      : fingerBend,
    0,
    1
  );
  return { fingerBend, thumbBend, indexBend, preset: input.preset };
}

export function detectHandGesturePreset(pose: HandPoseState): HandGesturePresetId | undefined {
  const n = normalizeHandPoseState(pose);
  for (const def of HAND_GESTURE_PRESETS) {
    const p = def.pose;
    const pIdx = p.indexBend ?? p.fingerBend;
    if (
      Math.abs(n.fingerBend - p.fingerBend) < 0.04 &&
      Math.abs(n.thumbBend - p.thumbBend) < 0.04 &&
      Math.abs(n.indexBend - pIdx) < 0.04
    ) {
      return def.id;
    }
  }
  return undefined;
}

/**
 * Sampled radial profile of `OrganicBodyMesh`'s lower forearm around the hand-off station
 * so the unified sculpted lower-forearm + wrist + hand mesh conforms seamlessly to the SDF forearm.
 */
export interface ForearmJoinProfile {
  joinX: number;
  radialSamples: number[];
  fallbackRadius: number;
  proximalSlope?: number;
}

export interface HandWristSkinBindOptions {
  skeleton: THREE.Skeleton;
  lowerArmBoneIndex: number;
  handBoneIndex: number;
}

export interface SculptedHandBuildOptions {
  sideSign: 1 | -1;
  handDir: THREE.Vector3;
  wristRadius: number;
  handScale: number;
  handStyle: string;
  fingerSpread: number;
  handColorHex: string;
  material: THREE.Material;
  initialGrip?: number;
  handLength?: number;
  palmThickness?: number;
  palmBaseThickness?: number;
  palmRoundness?: number;
  fingerLength?: number;
  fingerThickness?: number;
  fingertipPuff?: number;
  fingerDepth?: number;
  fingerRootSink?: number;
  thumbLength?: number;
  thumbBaseThickness?: number;
  thumbDepth?: number;
  thumbRootSink?: number;
  ballSize?: number;
  ballDepth?: number;
  /** Optional sampled lower-forearm cross-section for seamless forearm-to-wrist fusion. */
  forearmJoinProfile?: ForearmJoinProfile;
  /** Optional skeleton + bone indices to skin the lower-forearm & wrist continuously across LowerArm/Hand bones. */
  wristSkinBind?: HandWristSkinBindOptions;
  /** Optional mesh quality hint (matches Character Maker build resolution; defaults to 36). */
  qualityResolution?: number;
}

export interface HandGripKinematicsMeta {
  hs: number;
  palmLen: number;
  defaultHandleRadius: number;
  pocketX: number;
  defaultPocketZ: number;
  palmMaxInnerZ: number;
  palmMinDorsalZ: number;
  palmUpperProfileX: number[];
  palmUpperProfileZ: number[];
  fingersX: number;
  fingersZ: number;
  maxFingerProxRadius: number;
  fingerProxLens: number[];
  fingerDistLens: number[];
  fingerProxRadii: number[];
  fingerDistRadii: number[];
  fingerArchXs?: number[];
  fingerArchZs?: number[];
  thumbX: number;
  thumbY: number;
  thumbZ: number;
  thumbProxLen: number;
  thumbDistLen: number;
  thumbProxRadius: number;
  thumbDistRadius: number;
}

export interface SculptedHandSideNodes {
  sideSign: 1 | -1;
  handRoot: THREE.Object3D;
  palmMesh?: THREE.Mesh;
  fingers: THREE.Object3D | null;
  fingersProximals: THREE.Object3D[];
  fingersDistals: THREE.Object3D[];
  thumb: THREE.Object3D | null;
  thumbDistal: THREE.Object3D | null;
  gripPocket: THREE.Object3D | null;
  gripMeta: HandGripKinematicsMeta | null;
  /** Finalizes SkinnedMesh binding after `handRoot` has been added to its parent bone and world matrices are updated. */
  bindWristSkin?: () => void;
}

export interface SculptedHandRigTargets {
  left: SculptedHandSideNodes | null;
  right: SculptedHandSideNodes | null;
}

/** Shared wrist-plane pullback marking the anatomical carpal crease transition. */
export function computeForearmWristPull(wristRadius: number): number {
  return Math.min(0.014, Math.max(0.005, wristRadius * 0.36));
}

/** Distance back from the wrist bone where the coarse Marching Cubes forearm hands off to the sculpted lower-forearm sleeve. */
export function computeForearmSdfHandoffPull(forearmLength: number, wristRadius: number): number {
  return Math.min(Math.max(0.028, forearmLength * 0.34), Math.max(0.048, wristRadius * 2.0));
}

export const FOREARM_WRIST_TIP_SCALE = 1.0;

/** Computes the exact orthonormal hand basis matrix (X = distal, Y = thumb/side axis, Z = inner palm normal). */
export function computeSculptedHandBasis(
  sideSign: 1 | -1,
  handDir: THREE.Vector3
): { D: THREE.Vector3; Yaxis: THREE.Vector3; palmOut: THREE.Vector3; quaternion: THREE.Quaternion } {
  const isLeft = sideSign === 1;
  const D = handDir.clone().normalize();
  const T = new THREE.Vector3(0, 0, 1).addScaledVector(D, -D.z);
  if (T.lengthSq() < 1e-4) {
    T.set(0, 1, 0).addScaledVector(D, -D.y);
  }
  T.normalize();
  const palmOut = (
    isLeft ? new THREE.Vector3().crossVectors(D, T) : new THREE.Vector3().crossVectors(T, D)
  ).normalize();
  const Yaxis = new THREE.Vector3().crossVectors(palmOut, D).normalize();
  const mat = new THREE.Matrix4().makeBasis(D, Yaxis, palmOut);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(mat);
  return { D, Yaxis, palmOut, quaternion };
}

/**
 * Samples the actual Marching Cubes `OrganicBodyMesh` lower-forearm cross-section around `joinX`
 * (filtered by `lowerArmBoneIndex`) so the sculpted lower-forearm + wrist sleeve conforms
 * seamlessly with zero visible seam, rim lip, or shading step.
 */
export function sampleOrganicForearmJoinProfile(
  bodyGeo: THREE.BufferGeometry,
  wristWorldPos: THREE.Vector3,
  sideSign: 1 | -1,
  handDir: THREE.Vector3,
  lowerArmBoneIndex: number,
  joinX: number,
  fallbackRadius: number,
  elbowRadius?: number,
  forearmLength?: number
): ForearmJoinProfile {
  const bins = 24;
  const rawBuckets: number[][] = Array.from({ length: bins }, () => []);
  const pos = bodyGeo.attributes.position as THREE.BufferAttribute | undefined;
  const skinIdx = bodyGeo.attributes.skinIndex as THREE.BufferAttribute | undefined;
  const skinWt = bodyGeo.attributes.skinWeight as THREE.BufferAttribute | undefined;
  const { D, Yaxis, palmOut } = computeSculptedHandBasis(sideSign, handDir);

  const sampleCenterX = joinX - 0.015;
  const slabHalf = Math.max(0.012, fallbackRadius * 0.48);
  const maxRadial = Math.max(0.08, fallbackRadius * 2.1);

  if (pos && pos.count > 0) {
    for (let i = 0; i < pos.count; i++) {
      if (skinIdx && skinWt) {
        const i0 = Math.round(skinIdx.getX(i));
        const i1 = Math.round(skinIdx.getY(i));
        const w0 = skinWt.getX(i);
        const w1 = skinWt.getY(i);
        const belongsToForearm =
          (i0 === lowerArmBoneIndex && w0 > 0.35) || (i1 === lowerArmBoneIndex && w1 > 0.35);
        if (!belongsToForearm) continue;
      }
      const dx = pos.getX(i) - wristWorldPos.x;
      const dy = pos.getY(i) - wristWorldPos.y;
      const dz = pos.getZ(i) - wristWorldPos.z;
      const lx = dx * D.x + dy * D.y + dz * D.z;
      if (Math.abs(lx - sampleCenterX) > slabHalf) continue;
      const ly = dx * Yaxis.x + dy * Yaxis.y + dz * Yaxis.z;
      const lz = dx * palmOut.x + dy * palmOut.y + dz * palmOut.z;
      const r = Math.hypot(ly, lz);
      if (r < fallbackRadius * 0.45 || r > maxRadial) continue;
      let phi = Math.atan2(lz, ly);
      if (phi < 0) phi += Math.PI * 2;
      const bin = Math.min(bins - 1, Math.floor((phi / (Math.PI * 2)) * bins));
      rawBuckets[bin].push(r);
    }
  }

  const samples = new Array<number>(bins).fill(0);
  let validSum = 0;
  let validCount = 0;
  for (let b = 0; b < bins; b++) {
    const arr = rawBuckets[b];
    if (arr.length > 0) {
      arr.sort((a, c) => a - c);
      const pick = arr[Math.min(arr.length - 1, Math.floor(arr.length * 0.82))];
      const clamped = THREE.MathUtils.clamp(pick, fallbackRadius * 0.78, fallbackRadius * 1.18);
      samples[b] = clamped;
      validSum += clamped;
      validCount++;
    }
  }

  const meanR = validCount > 0 ? validSum / validCount : fallbackRadius;
  for (let b = 0; b < bins; b++) {
    if (samples[b] <= 0) {
      let found = meanR;
      for (let step = 1; step <= bins / 2; step++) {
        const left = samples[(b - step + bins) % bins];
        const right = samples[(b + step) % bins];
        if (left > 0 && right > 0) {
          found = 0.5 * (left + right);
          break;
        }
        if (left > 0) {
          found = left;
          break;
        }
        if (right > 0) {
          found = right;
          break;
        }
      }
      samples[b] = found;
    }
  }

  const smoothed = new Array<number>(bins);
  const kernel = [0.1, 0.22, 0.36, 0.22, 0.1];
  for (let b = 0; b < bins; b++) {
    let acc = 0;
    for (let k = -2; k <= 2; k++) {
      acc += samples[(b + k + bins) % bins] * kernel[k + 2];
    }
    smoothed[b] = acc;
  }

  const proximalSlope =
    elbowRadius !== undefined && forearmLength && forearmLength > 0.05
      ? THREE.MathUtils.clamp((elbowRadius - fallbackRadius) / forearmLength, -0.06, 0.14)
      : 0.045;

  return {
    joinX,
    radialSamples: smoothed,
    fallbackRadius: meanR,
    proximalSlope,
  };
}

function sampleForearmProfileRadius(profile: ForearmJoinProfile, phi: number): number {
  const arr = profile.radialSamples;
  const n = arr.length;
  if (n === 0) return profile.fallbackRadius;
  let norm = phi % (Math.PI * 2);
  if (norm < 0) norm += Math.PI * 2;
  const f = (norm / (Math.PI * 2)) * n;
  const i0 = Math.floor(f) % n;
  const i1 = (i0 + 1) % n;
  const t = f - Math.floor(f);
  return arr[i0] * (1 - t) + arr[i1] * t;
}

const _vProx = new THREE.Vector3();
const _vOpp = new THREE.Vector3();
const _vZ = new THREE.Vector3();
const _vY = new THREE.Vector3();
const _matBasis = new THREE.Matrix4();

function smoothStep01(x: number): number {
  const c = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

function quinticStep01(x: number): number {
  const c = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function smin(a: number, b: number, k: number): number {
  if (k <= 1e-6) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return (a < b ? a : b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

/** Smooth tapered capsule SDF along arbitrary 3D segment [A, B]. */
function sdTaperedCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  rA: number,
  rB: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const lenSq = bax * bax + bay * bay + baz * baz;
  const t = lenSq > 1e-10 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / lenSq)) : 0;
  const dx = pax - bax * t;
  const dy = pay - bay * t;
  const dz = paz - baz * t;
  const r = rA + (rB - rA) * t;
  return Math.hypot(dx, dy, dz) - r;
}

/** Tapered oval capsule SDF in handRoot space where Z (dorsal/palmar thickness) can be flatter than XY radius. */
function sdOvalCapsuleZ(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  rXY_A: number,
  rXY_B: number,
  rZ_A: number,
  rZ_B: number
): number {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const lenSq = bax * bax + bay * bay + baz * baz;
  const t = lenSq > 1e-10 ? Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / lenSq)) : 0;
  const dx = pax - bax * t;
  const dy = pay - bay * t;
  const dz = paz - baz * t;
  const rXY = Math.max(1e-4, rXY_A + (rXY_B - rXY_A) * t);
  const rZ = Math.max(1e-4, rZ_A + (rZ_B - rZ_A) * t);
  const scaleZ = rXY / rZ;
  const scaledDist = Math.hypot(dx, dy, dz * scaleZ);
  return (scaledDist - rXY) * Math.min(1, rZ / rXY);
}

/** Smooth approximate ellipsoid SDF (Lipschitz <= 1). */
function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number
): number {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const k0 = Math.hypot(dx / rx, dy / ry, dz / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(dx / (rx * rx), dy / (ry * ry), dz / (rz * rz));
  return (k0 * (k0 - 1)) / Math.max(1e-6, k1);
}

function estimateSkinTintWeight(color: THREE.Color): number {
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  const warmHue = hsl.h < 0.14 || hsl.h > 0.92;
  const naturalSat = hsl.s > 0.1 && hsl.s < 0.82;
  const naturalLum = hsl.l > 0.12 && hsl.l < 0.92;
  if (warmHue && naturalSat && naturalLum) return 1.0;
  if (naturalSat && naturalLum) return 0.42;
  return 0.18;
}

/** Gentle, organic metacarpal arch offsets (never a sharp spike). */
function computeFingerArchOffsets(
  fingerCount: number,
  palmLen: number,
  hs: number
): { archXs: number[]; archZs: number[] } {
  if (fingerCount === 1) {
    return { archXs: [0.01 * palmLen], archZs: [0] };
  }
  if (fingerCount === 2) {
    return {
      archXs: [0.015 * palmLen, -0.02 * palmLen],
      archZs: [0, 0.0005 * hs],
    };
  }
  if (fingerCount === 3) {
    return {
      archXs: [-0.005 * palmLen, 0.028 * palmLen, -0.055 * palmLen],
      archZs: [0.0004 * hs, -0.0004 * hs, 0.001 * hs],
    };
  }
  // 4 fingers (Index, Middle, Ring, Pinky) — smooth curved anatomical arch matching Ref #2 & #3
  return {
    archXs: [-0.005 * palmLen, 0.032 * palmLen, -0.008 * palmLen, -0.095 * palmLen],
    archZs: [0.0005 * hs, -0.0005 * hs, 0.0003 * hs, 0.0014 * hs],
  };
}

interface FingerSdfSpec {
  rootX: number;
  rootY: number;
  rootZ: number;
  dirX: number;
  dirY: number;
  proxLen: number;
  distLen: number;
  rBaseY: number;
  rBaseZ: number;
  rPipY: number;
  rPipZ: number;
  rDipY: number;
  rDipZ: number;
  rTipY: number;
  rTipZ: number;
  splayAngle: number;
  proxBoneIdx: number;
  distBoneIdx: number;
}

interface ThumbSdfSpec {
  rootX: number;
  rootY: number;
  rootZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  sideX: number;
  sideY: number;
  sideZ: number;
  palmX: number;
  palmY: number;
  palmZ: number;
  proxLen: number;
  distLen: number;
  rBaseY: number;
  rBaseZ: number;
  rIpY: number;
  rIpZ: number;
  rTipY: number;
  rTipZ: number;
  proxBoneIdx: number;
  distBoneIdx: number;
}

interface UnifiedHandSdfSpec {
  hs: number;
  thumbSign: 1 | -1;
  palmLen: number;
  palmHalfW: number;
  palmHalfT: number;
  wristRadius: number;
  wristPull: number;
  wristW: number;
  wristT: number;
  roundness: number;
  palmThickMul: number;
  bSize: number;
  bDepth: number;
  fSink: number;
  tSink: number;
  fingertipPuff: number;
  fingersX: number;
  fingers: FingerSdfSpec[];
  thumb: ThumbSdfSpec;
  forearmJoinProfile?: ForearmJoinProfile;
  baseColor: THREE.Color;
  lowerArmBoneIdx: number;
  handBoneIdx: number;
  qualityResolution: number;
}

/**
 * Evaluates a single finger's smooth 3-phalanx anatomical SDF (proximal waist, PIP swell,
 * middle waist, DIP swell, rounded palmar fingertip pad, gently flattened dorsal back).
 */
function evalFingerSdf(
  px: number,
  py: number,
  pz: number,
  f: FingerSdfSpec,
  fingertipPuff = 0
): number {
  const rx = px - f.rootX;
  const ry = py - f.rootY;
  const rz = pz - f.rootZ;
  // Project into finger local frame: u = along finger ray, v = lateral, w = dorsal(-)/palmar(+)
  const u = rx * f.dirX + ry * f.dirY;
  const v = -rx * f.dirY + ry * f.dirX;
  const w = rz;

  const totalLen = f.proxLen + f.distLen;
  const uClamped = u < 0 ? 0 : u > totalLen ? totalLen : u;
  const uNorm = uClamped / Math.max(1e-4, totalLen);
  const proxFrac = f.proxLen / Math.max(1e-4, totalLen);
  const dipFrac = (f.proxLen + f.distLen * 0.56) / Math.max(1e-4, totalLen);

  // Smooth piecewise anatomical radius along proximal -> PIP -> middle -> DIP -> fingertip
  let ryLoc: number;
  let rzLoc: number;
  if (uNorm <= proxFrac) {
    const a = uNorm / Math.max(1e-4, proxFrac);
    ryLoc = f.rBaseY + (f.rPipY - f.rBaseY) * a;
    rzLoc = f.rBaseZ + (f.rPipZ - f.rBaseZ) * a;
  } else if (uNorm <= dipFrac) {
    const a = (uNorm - proxFrac) / Math.max(1e-4, dipFrac - proxFrac);
    ryLoc = f.rPipY + (f.rDipY - f.rPipY) * a;
    rzLoc = f.rPipZ + (f.rDipZ - f.rPipZ) * a;
  } else {
    const a = (uNorm - dipFrac) / Math.max(1e-4, 1 - dipFrac);
    const s = smoothStep01(a);
    ryLoc = f.rDipY + (f.rTipY - f.rDipY) * s;
    rzLoc = f.rDipZ + (f.rTipZ - f.rDipZ) * s;
  }

  // Subtle organic joint swells & shaft waists (smoothed out into continuous tube as puff increases)
  const jointBlend = Math.max(0, 1 - fingertipPuff * 0.75);
  const proxWaist = Math.exp(-Math.pow((uNorm - proxFrac * 0.48) / 0.14, 2));
  const pipSwell = Math.exp(-Math.pow((uNorm - proxFrac) / 0.065, 2));
  const midWaist = Math.exp(-Math.pow((uNorm - (proxFrac + dipFrac) * 0.5) / 0.09, 2));
  const dipSwell = Math.exp(-Math.pow((uNorm - dipFrac) / 0.055, 2));
  const tipPad = Math.exp(-Math.pow((uNorm - 0.9) / 0.11, 2));

  ryLoc *= 1 + (-0.03 * proxWaist + 0.045 * pipSwell - 0.025 * midWaist + 0.035 * dipSwell) * jointBlend;
  rzLoc *= 1 + (-0.022 * proxWaist + 0.035 * pipSwell - 0.02 * midWaist + 0.028 * dipSwell) * jointBlend;

  // Gentle spherical fingertip puff with continuous slope back to the finger shaft (Mickey Mouse / cartoon hands)
  if (fingertipPuff > 0.01) {
    const puffSlope = smoothStep01((uNorm - 0.50) / 0.50);
    const puffExpansion = fingertipPuff * (0.42 * puffSlope + 0.48 * Math.pow(puffSlope, 2.2));
    const tipTargetR = Math.max(ryLoc, rzLoc) * (1 + puffExpansion);
    ryLoc = THREE.MathUtils.lerp(ryLoc, tipTargetR, puffSlope * Math.min(1, fingertipPuff * 0.85));
    rzLoc = THREE.MathUtils.lerp(rzLoc, tipTargetR, puffSlope * Math.min(1, fingertipPuff * 0.85));
  }

  // Gently flattened dorsal back (-w), fuller soft palmar pads (+w) (softens to spherical roundness when puffed)
  const dorsalFlatFactor = Math.max(0, 1 - fingertipPuff * 0.9);
  const wEff =
    w < 0
      ? w * (1 + (0.06 + 0.07 * smoothStep01((uNorm - 0.72) / 0.28)) * dorsalFlatFactor)
      : w * (0.95 - 0.08 * tipPad);

  const du = u - uClamped;
  // Smooth rounded anatomical/spherical fingertip dome (not pointy!)
  const domeRoundness = THREE.MathUtils.lerp(0.96, 1.0, Math.min(1, fingertipPuff));
  const duScaled = du > 0 ? du * domeRoundness : du;
  const rAvg = 0.5 * (ryLoc + rzLoc);
  const dEllip = Math.hypot(
    duScaled / Math.max(1e-4, rAvg),
    v / Math.max(1e-4, ryLoc),
    wEff / Math.max(1e-4, rzLoc)
  );
  return (dEllip - 1) * Math.min(ryLoc, rzLoc);
}

/** Evaluates the opposable thumb's smooth anatomical SDF (muscular CMC base -> IP joint -> gently curved tapered distal thumb pad). */
function evalThumbSdf(
  px: number,
  py: number,
  pz: number,
  th: ThumbSdfSpec,
  thumbSign: 1 | -1,
  fingertipPuff = 0
): number {
  const rx = px - th.rootX;
  const ry = py - th.rootY;
  const rz = pz - th.rootZ;
  const u = rx * th.dirX + ry * th.dirY + rz * th.dirZ;
  let v = rx * th.sideX + ry * th.sideY + rz * th.sideZ;
  const w = rx * th.palmX + ry * th.palmY + rz * th.palmZ;

  const totalLen = th.proxLen + th.distLen;
  const uClamped = u < 0 ? 0 : u > totalLen ? totalLen : u;
  const uNorm = uClamped / Math.max(1e-4, totalLen);
  const ipFrac = th.proxLen / Math.max(1e-4, totalLen);

  // Natural anatomical upward curve starting at the IP joint (keeps proximal thumb cleanly clear of palm while curving distal tip upright like Ref #2 & #3!)
  const distalCurve = Math.max(0, (uNorm - ipFrac * 0.85) / Math.max(0.1, 1 - ipFrac * 0.85));
  v += thumbSign * distalCurve * distalCurve * 0.0052 * (totalLen / 0.068);

  let ryLoc: number;
  let rzLoc: number;
  if (uNorm <= ipFrac) {
    const a = uNorm / Math.max(1e-4, ipFrac);
    ryLoc = th.rBaseY + (th.rIpY - th.rBaseY) * a;
    rzLoc = th.rBaseZ + (th.rIpZ - th.rBaseZ) * a;
  } else {
    const a = (uNorm - ipFrac) / Math.max(1e-4, 1 - ipFrac);
    const s = smoothStep01(a);
    ryLoc = th.rIpY + (th.rTipY - th.rIpY) * s;
    rzLoc = th.rIpZ + (th.rTipZ - th.rIpZ) * s;
  }

  const jointBlend = Math.max(0, 1 - fingertipPuff * 0.75);
  const proxWaist = Math.exp(-Math.pow((uNorm - ipFrac * 0.52) / 0.16, 2));
  const ipSwell = Math.exp(-Math.pow((uNorm - ipFrac) / 0.085, 2));
  const thumbPad = Math.exp(-Math.pow((uNorm - 0.82) / 0.18, 2));

  ryLoc *= 1 + (-0.035 * proxWaist + 0.04 * ipSwell + 0.035 * thumbPad) * jointBlend;
  rzLoc *= 1 + (-0.025 * proxWaist + 0.03 * ipSwell) * jointBlend;

  if (fingertipPuff > 0.01) {
    const puffSlope = smoothStep01((uNorm - 0.48) / 0.52);
    const puffExpansion = fingertipPuff * (0.38 * puffSlope + 0.44 * Math.pow(puffSlope, 2.2));
    const tipTargetR = Math.max(ryLoc, rzLoc) * (1 + puffExpansion);
    ryLoc = THREE.MathUtils.lerp(ryLoc, tipTargetR, puffSlope * Math.min(1, fingertipPuff * 0.85));
    rzLoc = THREE.MathUtils.lerp(rzLoc, tipTargetR, puffSlope * Math.min(1, fingertipPuff * 0.85));
  }

  const dorsalFlatFactor = Math.max(0, 1 - fingertipPuff * 0.9);
  const wEff =
    w < 0
      ? w * (1 + (0.08 + 0.09 * smoothStep01((uNorm - 0.58) / 0.42)) * dorsalFlatFactor)
      : w * (0.94 - 0.08 * thumbPad);

  const du = u - uClamped;
  const domeRoundness = THREE.MathUtils.lerp(0.96, 1.0, Math.min(1, fingertipPuff));
  const duScaled = du > 0 ? du * domeRoundness : du;
  const rAvg = 0.5 * (ryLoc + rzLoc);
  const dEllip = Math.hypot(
    duScaled / Math.max(1e-4, rAvg),
    v / Math.max(1e-4, ryLoc),
    wEff / Math.max(1e-4, rzLoc)
  );
  return (dEllip - 1) * Math.min(ryLoc, rzLoc);
}

/**
 * Evaluates the complete continuous anatomical SDF of the lower forearm + wrist + palm +
 * thenar/hypothenar pads + purlicue thumb web + interdigital webs + all fingers & thumb!
 */
function evalUnifiedHandSdf(px: number, py: number, pz: number, spec: UnifiedHandSdfSpec): number {
  const {
    hs,
    thumbSign,
    palmLen,
    palmHalfW,
    palmHalfT,
    wristPull,
    wristW,
    wristT,
    roundness,
    palmThickMul,
    bSize,
    bDepth,
    fingertipPuff,
    fingers,
    thumb,
    forearmJoinProfile,
  } = spec;

  const startX = -wristPull;
  const hasSleeve = Boolean(forearmJoinProfile && forearmJoinProfile.joinX < startX - 0.012);
  const joinX = hasSleeve ? forearmJoinProfile!.joinX : startX;
  const sleeveBlendX = hasSleeve ? joinX - 0.01 : startX;
  const sleeveBackX = hasSleeve ? joinX - 0.038 : startX - 0.008;

  // 1. Seamless Lower-Forearm Sleeve -> Slender Anatomical Oval Wrist (grazing-tangent blend, ZERO step or cuff!)
  const effectivePalmT = palmHalfT * (0.78 + roundness * 0.48);
  let dWrist: number;
  {
    const xEnd = palmLen * 0.28;
    const xClamped = px < sleeveBackX ? sleeveBackX : px > xEnd ? xEnd : px;
    const dxCap = px - xClamped;

    let rY = wristW;
    let rZ = wristT;
    if (hasSleeve && xClamped < startX) {
      const sFrac = THREE.MathUtils.clamp((xClamped - sleeveBlendX) / Math.max(1e-4, startX - sleeveBlendX), 0, 1);
      const forearmBlend = 1 - quinticStep01(sFrac);
      const phi = Math.atan2(pz, py);
      const slope = forearmJoinProfile!.proximalSlope ?? 0.045;
      const sdfR =
        sampleForearmProfileRadius(forearmJoinProfile!, phi) * 1.006 +
        Math.max(0, sleeveBlendX - xClamped) * slope * 0.28;
      // Gentle shallow grazing tuck deep inside the coarse forearm cylinder (zero sharp rim!)
      const backTaper =
        xClamped < sleeveBlendX
          ? THREE.MathUtils.lerp(
              0.9,
              1.0,
              smoothStep01((xClamped - sleeveBackX) / Math.max(1e-4, sleeveBlendX - sleeveBackX))
            )
          : 1.0;
      rY = THREE.MathUtils.lerp(wristW, sdfR, forearmBlend) * backTaper;
      rZ = THREE.MathUtils.lerp(wristT, sdfR, forearmBlend) * backTaper;
    } else if (xClamped > 0) {
      const pFrac = smoothStep01(xClamped / Math.max(1e-4, xEnd));
      rY = THREE.MathUtils.lerp(wristW, palmHalfW * 0.9, pFrac);
      rZ = THREE.MathUtils.lerp(wristT, effectivePalmT * 0.94, pFrac);
    }

    // Sleek dorsal alignment: keep back of wrist (-Z) nearly flush with flat back of hand & fingers (Ref #1)
    const zShift =
      xClamped > startX
        ? smoothStep01((xClamped - startX) / Math.max(1e-4, xEnd - startX)) * Math.max(0, (wristT - effectivePalmT) * 0.38)
        : 0;
    const pzAdj = pz - zShift;

    const rMin = Math.min(rY, rZ);
    const dCross = Math.hypot(py / Math.max(1e-4, rY), pzAdj / Math.max(1e-4, rZ)) - 1;
    if (dxCap === 0) {
      dWrist = dCross * rMin;
    } else {
      const outCross = Math.max(0, dCross * rMin);
      dWrist =
        dCross < 0
          ? Math.max(dCross * rMin, Math.abs(dxCap) - rMin * 0.35)
          : Math.hypot(outCross, dxCap);
      if (px < sleeveBackX) {
        dWrist = dCross < 0 ? Math.max(dCross * rMin, sleeveBackX - px) : Math.hypot(outCross, sleeveBackX - px);
      }
    }

    // Subtle ulnar styloid bone contour on pinky-dorsal wrist (Ref #3 lower-left)
    const dStyloid = sdEllipsoid(
      px,
      py,
      pz,
      startX + 0.004 * hs,
      -thumbSign * wristW * 0.72,
      -wristT * 0.62,
      0.0085 * hs,
      0.0038 * hs,
      0.0036 * hs
    );
    dWrist = smin(dWrist, dStyloid, 0.008 * hs);
  }

  // 2. Anatomical Metacarpal Palm Body — sleek flat dorsal back & clean taut side borders (Ref #1, #2, #3!)
  const rayBlendK = 0.015 * hs;
  let dPalm = 1e6;

  const yRatio = THREE.MathUtils.clamp(py / Math.max(0.01, palmHalfW), -1.1, 1.1);
  const archCupZ = 0.0008 * hs * (1 - roundness * 0.5) * (yRatio * yRatio);
  // Keep dorsal (-Z) surface of metacarpals level with fingers so side profile has ZERO knuckle hump!
  const palmCenterZ = Math.max(0, (effectivePalmT - (fingers[1]?.rBaseZ ?? 0.007 * hs)) * 0.35);

  for (let i = 0; i < fingers.length; i++) {
    const f = fingers[i];
    const ax = 0.002 * hs;
    const ay = f.rootY * 0.72;
    const az = palmCenterZ * 0.5 + archCupZ * 0.25;
    const bx = f.rootX - 0.002 * hs;
    const by = f.rootY;
    const bz = f.rootZ + palmCenterZ * 0.35 + archCupZ * 0.25;
    const rayRXY_A = Math.max(wristW * 0.36, 0.011 * hs);
    const rayRXY_B = Math.max(f.rBaseY * 1.15, 0.0086 * hs);
    const rayRZ_A = Math.max(wristT * 0.72, effectivePalmT * 0.88);
    const rayRZ_B = Math.max(effectivePalmT * 0.88, f.rBaseZ * 1.04);

    const dRay = sdOvalCapsuleZ(
      px,
      py,
      pz,
      ax,
      ay,
      az,
      bx,
      by,
      bz,
      rayRXY_A,
      rayRXY_B,
      rayRZ_A,
      rayRZ_B
    );
    dPalm = i === 0 ? dRay : smin(dPalm, dRay, rayBlendK);

    // Subtle dorsal extensor tendon contour (kept completely flush with dorsal plane — no knobby hump in side profile!)
    const dTendon = sdTaperedCapsule(
      px,
      py,
      pz,
      0.008 * hs,
      f.rootY * 0.4,
      palmCenterZ - effectivePalmT * 0.56,
      f.rootX - 0.003 * hs,
      f.rootY,
      f.rootZ - Math.max(effectivePalmT * 0.52, f.rBaseZ * 0.68),
      0.0028 * hs,
      0.0034 * hs
    );
    dPalm = smin(dPalm, dTendon, 0.005 * hs);
  }

  // Smooth central metacarpal slab
  const dCenterPlate = sdOvalCapsuleZ(
    px,
    py,
    pz,
    0.004 * hs,
    0,
    palmCenterZ * 0.55 + archCupZ * 0.2,
    palmLen * 0.78,
    0,
    palmCenterZ * 0.45 + archCupZ * 0.25,
    wristW * 0.86,
    palmHalfW * 0.84,
    wristT * 0.8,
    effectivePalmT * 0.92
  );
  dPalm = smin(dPalm, dCenterPlate, 0.013 * hs);

  // Continuous sleek ulnar (pinky-side) border from wrist straight up to pinky MCP — eliminates ANY side notch or double-bump (Ref #2 & #3!)
  const pinkyFinger = fingers[fingers.length - 1];
  const ulnarEndX = pinkyFinger ? pinkyFinger.rootX - 0.004 * hs : palmLen * 0.84;
  const ulnarEndY = pinkyFinger ? pinkyFinger.rootY : -thumbSign * palmHalfW * 0.76;
  const dUlnarEdge = sdOvalCapsuleZ(
    px,
    py,
    pz,
    startX + 0.01 * hs,
    -thumbSign * wristW * 0.78,
    palmCenterZ * 0.45,
    ulnarEndX,
    ulnarEndY * 0.99,
    palmCenterZ * 0.45,
    0.0098 * hs,
    0.0094 * hs,
    effectivePalmT * 0.86,
    effectivePalmT * 0.88
  );
  dPalm = smin(dPalm, dUlnarEdge, 0.015 * hs);

  // Smoothly fuse wrist/lower-forearm sleeve into metacarpal palm body
  dPalm = smin(dWrist, dPalm, 0.016 * hs);

  // 3. Soft, Natural Palmar Anatomy (Thenar Eminence, Hypothenar Pad & Distal Cushion — NO harsh carved bowl!)
  // Strictly on the palmar (+Z) face so dorsal (-Z) back of hand stays sleek and straight (Ref #1 & #3)!
  const thenarScale = bSize * (0.48 + 0.52 * palmThickMul) * THREE.MathUtils.lerp(1.12, 0.2, bDepth);
  if (thenarScale > 0.08) {
    // Graceful teardrop thenar eminence sweeping smoothly from wrist heel to thumb base (Ref #1 & #2)
    const dThenar = sdOvalCapsuleZ(
      px,
      py,
      pz,
      0.006 * hs,
      thumbSign * palmHalfW * 0.34,
      palmCenterZ + effectivePalmT * 0.52,
      thumb.rootX + thumb.dirX * thumb.proxLen * 0.22,
      thumb.rootY * 0.84,
      palmCenterZ + effectivePalmT * 0.4 + 0.0016 * hs * thenarScale,
      0.013 * hs * Math.sqrt(bSize),
      0.0112 * hs * Math.sqrt(bSize),
      0.0074 * hs * thenarScale,
      0.0066 * hs * thenarScale
    );
    dPalm = smin(dPalm, dThenar, 0.016 * hs);
  }

  // Soft hypothenar cushion tucked smoothly inside the ulnar palm heel (Ref #2 right side)
  const dHypo = sdOvalCapsuleZ(
    px,
    py,
    pz,
    0.008 * hs,
    -thumbSign * palmHalfW * 0.5,
    palmCenterZ + effectivePalmT * 0.46,
    palmLen * 0.68,
    -thumbSign * palmHalfW * 0.56,
    palmCenterZ + effectivePalmT * 0.42,
    0.009 * hs,
    0.0082 * hs,
    0.0056 * hs * palmThickMul,
    0.0048 * hs * palmThickMul
  );
  dPalm = smin(dPalm, dHypo, 0.015 * hs);

  // Soft distal palmar cushion right below finger roots (smoothly blended, zero side bulges)
  if (fingers.length >= 2) {
    const fFirst = fingers[0];
    const fLast = fingers[fingers.length - 1];
    const dDistPad = sdOvalCapsuleZ(
      px,
      py,
      pz,
      fFirst.rootX - 0.011 * hs,
      fFirst.rootY * 0.84,
      palmCenterZ + effectivePalmT * 0.42,
      fLast.rootX - 0.011 * hs,
      fLast.rootY * 0.84,
      palmCenterZ + effectivePalmT * 0.42,
      0.0082 * hs,
      0.0076 * hs,
      0.0044 * hs * palmThickMul,
      0.004 * hs * palmThickMul
    );
    dPalm = smin(dPalm, dDistPad, 0.013 * hs);
  }

  // 4. Opposable Thumb + Clean Low Concave Purlicue Web Bridge (Ref #2 & #3: open U-trough at ~55% palm height!)
  const dThumb = evalThumbSdf(px, py, pz, thumb, thumbSign, fingertipPuff);
  const thumbWebEndX = thumb.rootX + thumb.dirX * thumb.proxLen * 0.28;
  const thumbWebEndY = thumb.rootY + thumb.dirY * thumb.proxLen * 0.28;
  const thumbWebEndZ = thumb.rootZ + thumb.dirZ * thumb.proxLen * 0.28;
  const idxRootX = fingers[0]?.rootX ?? palmLen * 0.92;
  const idxRootY = fingers[0]?.rootY ?? thumbSign * palmHalfW * 0.72;
  const dPurlicue = sdOvalCapsuleZ(
    px,
    py,
    pz,
    idxRootX * 0.44,
    idxRootY * 0.84,
    palmCenterZ + 0.0008 * hs,
    thumbWebEndX,
    thumbWebEndY,
    thumbWebEndZ,
    0.0062 * hs,
    0.0046 * hs,
    0.0048 * hs,
    0.0038 * hs
  );
  // Carve a clean concave U-scallop between the radial index palm margin and the free thumb shaft
  const webNotchX = 0.5 * (idxRootX * 0.74) + 0.5 * (thumb.rootX + thumb.dirX * thumb.proxLen * 0.65);
  const webNotchY = 0.5 * (idxRootY * 1.15) + 0.5 * (thumb.rootY + thumb.dirY * thumb.proxLen * 0.65);
  const dWebScallop = sdEllipsoid(
    px,
    py,
    pz,
    webNotchX,
    webNotchY,
    thumbWebEndZ,
    0.012 * hs,
    0.0095 * hs,
    0.022 * hs
  );
  const dCleanWeb = smax(dPurlicue, -dWebScallop, 0.0048 * hs);

  let dHand = smin(dPalm, dCleanWeb, 0.0068 * hs);
  dHand = smin(dHand, dThumb, 0.0062 * hs);

  // 5. All 4 Fingers — Smooth-Unioned with the Palm (with sloped palmar-to-dorsal interdigital web!)
  // while using crisp min() BETWEEN separate fingers so adjacent full fingers stay cleanly separated!
  let dAllFingers = 1e6;
  for (let i = 0; i < fingers.length; i++) {
    const df = evalFingerSdf(px, py, pz, fingers[i], fingertipPuff);
    if (df < dAllFingers) dAllFingers = df;
  }

  const webPalmarBias = smoothStep01((pz + 0.004 * hs) / (0.012 * hs));
  const kFingerWeb = THREE.MathUtils.lerp(0.0026, 0.0046, webPalmarBias) * hs;
  dHand = smin(dHand, dAllFingers, kFingerWeb);

  return dHand;
}

const MC_EDGE_CORNERS: ReadonlyArray<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

const MC_CORNER_OFFSETS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];

/**
 * Extracts a single watertight, indexed, Taubin-smoothed organic hand mesh from `evalUnifiedHandSdf`,
 * sculpts recessed oval dorsal fingernails on all fingertips & thumbtip, paints subtle anatomical
 * vertex shading, and assigns smooth 4-bone skinning weights across LowerArm, Hand, Fingers, and Thumb!
 */
function buildUnifiedSdfHandGeometry(spec: UnifiedHandSdfSpec): THREE.BufferGeometry {
  const {
    hs,
    thumbSign,
    palmLen,
    palmHalfW,
    palmHalfT,
    wristPull,
    wristW,
    wristT,
    fingers,
    thumb,
    forearmJoinProfile,
    baseColor,
    lowerArmBoneIdx,
    handBoneIdx,
    qualityResolution,
  } = spec;

  const startX = -wristPull;
  const hasSleeve = Boolean(forearmJoinProfile && forearmJoinProfile.joinX < startX - 0.012);
  const minX = (hasSleeve ? forearmJoinProfile!.joinX - 0.042 : startX - 0.014) - 0.006;

  // Tight bounding box enclosing forearm sleeve, palm, all splayed fingers, and abducted thumb
  let maxX = palmLen + 0.03 * hs;
  let minY = -Math.max(palmHalfW, wristW) * 1.28;
  let maxY = Math.max(palmHalfW, wristW) * 1.28;
  let minZ = -Math.max(palmHalfT * 1.5, wristT * 1.45, forearmJoinProfile?.fallbackRadius ?? 0.03) - 0.012 * hs;
  let maxZ = Math.max(palmHalfT * 1.85, wristT * 1.45, forearmJoinProfile?.fallbackRadius ?? 0.03) + 0.018 * hs;

  for (const f of fingers) {
    const tipPuffMult = 1 + (spec.fingertipPuff ?? 0) * 0.85;
    const tipX = f.rootX + f.dirX * (f.proxLen + f.distLen) + f.rTipY * 1.8 * tipPuffMult;
    const tipY = f.rootY + f.dirY * (f.proxLen + f.distLen);
    if (tipX > maxX) maxX = tipX;
    minY = Math.min(minY, tipY - f.rBaseY * 2.2 * tipPuffMult, f.rootY - f.rBaseY * 2.2);
    maxY = Math.max(maxY, tipY + f.rBaseY * 2.2 * tipPuffMult, f.rootY + f.rBaseY * 2.2);
    minZ = Math.min(minZ, f.rootZ - f.rBaseZ * 2.4 * tipPuffMult);
    maxZ = Math.max(maxZ, f.rootZ + f.rBaseZ * 2.4 * tipPuffMult);
  }
  {
    const tipPuffMult = 1 + (spec.fingertipPuff ?? 0) * 0.85;
    const thLen = thumb.proxLen + thumb.distLen;
    const tx = thumb.rootX + thumb.dirX * thLen;
    const ty = thumb.rootY + thumb.dirY * thLen;
    const tz = thumb.rootZ + thumb.dirZ * thLen;
    maxX = Math.max(maxX, tx + thumb.rBaseY * 2.2 * tipPuffMult);
    minY = Math.min(minY, ty - thumb.rBaseY * 2.4 * tipPuffMult, thumb.rootY - thumb.rBaseY * 2.4);
    maxY = Math.max(maxY, ty + thumb.rBaseY * 2.4 * tipPuffMult, thumb.rootY + thumb.rBaseY * 2.4);
    minZ = Math.min(minZ, tz - thumb.rBaseZ * 2.4 * tipPuffMult, thumb.rootZ - thumb.rBaseZ * 2.4);
    maxZ = Math.max(maxZ, tz + thumb.rBaseZ * 2.4 * tipPuffMult, thumb.rootZ + thumb.rBaseZ * 2.4);
  }

  const pad = 0.008 * hs;
  minY -= pad;
  maxY += pad;
  maxX += pad;
  minZ -= pad * 0.7;
  maxZ += pad * 0.7;

  // Choose crisp voxel spacing: ~2.6mm for Hero/Cast/Character Maker (res>=32), ~3.6mm for fast low-res tests (res<=24)
  const voxelSize =
    qualityResolution >= 32
      ? Math.max(0.0023, 0.0026 * hs)
      : Math.max(0.0031, 0.0035 * hs);

  const nx = Math.min(108, Math.max(30, Math.ceil((maxX - minX) / voxelSize)));
  const ny = Math.min(76, Math.max(24, Math.ceil((maxY - minY) / voxelSize)));
  const nz = Math.min(42, Math.max(16, Math.ceil((maxZ - minZ) / voxelSize)));
  const dx = (maxX - minX) / nx;
  const dy = (maxY - minY) / ny;
  const dz = (maxZ - minZ) / nz;

  const sx = nx + 1;
  const sy = ny + 1;
  const sz = nz + 1;
  const field = new Float32Array(sx * sy * sz);
  field.fill(1e3);
  const evaluated = new Uint8Array(sx * sy * sz);

  const idxOf = (ix: number, iy: number, iz: number) => ix + sx * (iy + sy * iz);
  const sampleAt = (ix: number, iy: number, iz: number): number => {
    const id = idxOf(ix, iy, iz);
    if (evaluated[id]) return field[id];
    const val = evalUnifiedHandSdf(minX + ix * dx, minY + iy * dy, minZ + iz * dz, spec);
    field[id] = val;
    evaluated[id] = 1;
    return val;
  };

  // 2x2x2 coarse-to-fine Lipschitz culling (skips ~80% of empty outer cells with 0% accuracy loss!)
  const macroDiag = Math.hypot(dx * 2, dy * 2, dz * 2);
  const cullThreshold = macroDiag * 1.45;
  const cVals = new Float32Array(8);
  const edgeVertIds = new Int32Array(12);
  const vertMap = new Map<number, number>();
  const positions: number[] = [];
  const indices: number[] = [];

  const getEdgeVertex = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    v0: number,
    v1: number
  ): number => {
    // Canonical undirected edge key between two grid vertices
    let a = idxOf(x0, y0, z0);
    let b = idxOf(x1, y1, z1);
    let ax = x0;
    let ay = y0;
    let az = z0;
    let bx = x1;
    let by = y1;
    let bz = z1;
    let va = v0;
    let vb = v1;
    if (a > b) {
      const tmp = a;
      a = b;
      b = tmp;
      ax = x1;
      ay = y1;
      az = z1;
      bx = x0;
      by = y0;
      bz = z0;
      va = v1;
      vb = v0;
    }
    const axis = bx > ax ? 0 : by > ay ? 1 : 2;
    const key = a * 3 + axis;
    const existing = vertMap.get(key);
    if (existing !== undefined) return existing;

    const denom = vb - va;
    const t = Math.abs(denom) > 1e-8 ? THREE.MathUtils.clamp(-va / denom, 0.02, 0.98) : 0.5;
    const vx = minX + (ax + (bx - ax) * t) * dx;
    const vy = minY + (ay + (by - ay) * t) * dy;
    const vz = minZ + (az + (bz - az) * t) * dz;
    const newId = positions.length / 3;
    positions.push(vx, vy, vz);
    vertMap.set(key, newId);
    return newId;
  };

  for (let mz = 0; mz < nz; mz += 2) {
    const zHi = Math.min(nz, mz + 2);
    for (let my = 0; my < ny; my += 2) {
      const yHi = Math.min(ny, my + 2);
      for (let mx = 0; mx < nx; mx += 2) {
        const xHi = Math.min(nx, mx + 2);

        // Evaluate 8 corners of the 2x2x2 macro block
        const v000 = sampleAt(mx, my, mz);
        const v100 = sampleAt(xHi, my, mz);
        const v010 = sampleAt(mx, yHi, mz);
        const v110 = sampleAt(xHi, yHi, mz);
        const v001 = sampleAt(mx, my, zHi);
        const v101 = sampleAt(xHi, my, zHi);
        const v011 = sampleAt(mx, yHi, zHi);
        const v111 = sampleAt(xHi, yHi, zHi);

        const allPosFar =
          v000 > cullThreshold &&
          v100 > cullThreshold &&
          v010 > cullThreshold &&
          v110 > cullThreshold &&
          v001 > cullThreshold &&
          v101 > cullThreshold &&
          v011 > cullThreshold &&
          v111 > cullThreshold;
        if (allPosFar) continue;
        const allNegFar =
          v000 < -cullThreshold &&
          v100 < -cullThreshold &&
          v010 < -cullThreshold &&
          v110 < -cullThreshold &&
          v001 < -cullThreshold &&
          v101 < -cullThreshold &&
          v011 < -cullThreshold &&
          v111 < -cullThreshold;
        if (allNegFar) continue;

        for (let iz = mz; iz < zHi; iz++) {
          for (let iy = my; iy < yHi; iy++) {
            for (let ix = mx; ix < xHi; ix++) {
              cVals[0] = sampleAt(ix, iy, iz);
              cVals[1] = sampleAt(ix + 1, iy, iz);
              cVals[2] = sampleAt(ix + 1, iy + 1, iz);
              cVals[3] = sampleAt(ix, iy + 1, iz);
              cVals[4] = sampleAt(ix, iy, iz + 1);
              cVals[5] = sampleAt(ix + 1, iy, iz + 1);
              cVals[6] = sampleAt(ix + 1, iy + 1, iz + 1);
              cVals[7] = sampleAt(ix, iy + 1, iz + 1);

              let cubeIndex = 0;
              if (cVals[0] < 0) cubeIndex |= 1;
              if (cVals[1] < 0) cubeIndex |= 2;
              if (cVals[2] < 0) cubeIndex |= 4;
              if (cVals[3] < 0) cubeIndex |= 8;
              if (cVals[4] < 0) cubeIndex |= 16;
              if (cVals[5] < 0) cubeIndex |= 32;
              if (cVals[6] < 0) cubeIndex |= 64;
              if (cVals[7] < 0) cubeIndex |= 128;

              const edges = edgeTable[cubeIndex];
              if (edges === 0) continue;

              for (let e = 0; e < 12; e++) {
                if (edges & (1 << e)) {
                  const [cA, cB] = MC_EDGE_CORNERS[e];
                  const oA = MC_CORNER_OFFSETS[cA];
                  const oB = MC_CORNER_OFFSETS[cB];
                  edgeVertIds[e] = getEdgeVertex(
                    ix + oA[0],
                    iy + oA[1],
                    iz + oA[2],
                    ix + oB[0],
                    iy + oB[1],
                    iz + oB[2],
                    cVals[cA],
                    cVals[cB]
                  );
                }
              }

              const triOffset = cubeIndex * 16;
              for (let t = 0; t < 16; t += 3) {
                const e0 = triTable[triOffset + t];
                if (e0 === -1) break;
                const e1 = triTable[triOffset + t + 1];
                const e2 = triTable[triOffset + t + 2];
                const a = edgeVertIds[e0];
                const b = edgeVertIds[e1];
                const c = edgeVertIds[e2];
                if (a !== b && b !== c && c !== a) {
                  // Standard outward winding for inside < 0
                  indices.push(a, c, b);
                }
              }
            }
          }
        }
      }
    }
  }

  const vCount = positions.length / 3;
  const posArr = new Float32Array(positions);

  // 3 iterations of Taubin volume-preserving smoothing (eliminates all Marching Cubes stair-stepping!)
  if (vCount > 0 && indices.length > 0) {
    const accum = new Float32Array(vCount * 3);
    const counts = new Uint16Array(vCount);
    const runLaplacianStep = (weight: number) => {
      accum.fill(0);
      counts.fill(0);
      for (let t = 0; t < indices.length; t += 3) {
        const i0 = indices[t];
        const i1 = indices[t + 1];
        const i2 = indices[t + 2];
        const x0 = posArr[i0 * 3];
        const y0 = posArr[i0 * 3 + 1];
        const z0 = posArr[i0 * 3 + 2];
        const x1 = posArr[i1 * 3];
        const y1 = posArr[i1 * 3 + 1];
        const z1 = posArr[i1 * 3 + 2];
        const x2 = posArr[i2 * 3];
        const y2 = posArr[i2 * 3 + 1];
        const z2 = posArr[i2 * 3 + 2];

        accum[i0 * 3] += x1 + x2;
        accum[i0 * 3 + 1] += y1 + y2;
        accum[i0 * 3 + 2] += z1 + z2;
        counts[i0] += 2;

        accum[i1 * 3] += x0 + x2;
        accum[i1 * 3 + 1] += y0 + y2;
        accum[i1 * 3 + 2] += z0 + z2;
        counts[i1] += 2;

        accum[i2 * 3] += x0 + x1;
        accum[i2 * 3 + 1] += y0 + y1;
        accum[i2 * 3 + 2] += z0 + z1;
        counts[i2] += 2;
      }
      for (let i = 0; i < vCount; i++) {
        const c = counts[i];
        if (c === 0) continue;
        const inv = 1 / c;
        const i3 = i * 3;
        posArr[i3] += (accum[i3] * inv - posArr[i3]) * weight;
        posArr[i3 + 1] += (accum[i3 + 1] * inv - posArr[i3 + 1]) * weight;
        posArr[i3 + 2] += (accum[i3 + 2] * inv - posArr[i3 + 2]) * weight;
      }
    };

    for (let iter = 0; iter < 3; iter++) {
      runLaplacianStep(0.48);
      runLaplacianStep(-0.5);
    }

    // Gentle analytical SDF surface lock-in (keeps fingers crisp & exact to SDF radius after smoothing)
    const eps = 0.0007 * hs;
    for (let i = 0; i < vCount; i++) {
      const i3 = i * 3;
      const vx = posArr[i3];
      const vy = posArr[i3 + 1];
      const vz = posArr[i3 + 2];
      const d = evalUnifiedHandSdf(vx, vy, vz, spec);
      if (Math.abs(d) > 1e-5 && Math.abs(d) < voxelSize * 1.4) {
        const gx = evalUnifiedHandSdf(vx + eps, vy, vz, spec) - evalUnifiedHandSdf(vx - eps, vy, vz, spec);
        const gy = evalUnifiedHandSdf(vx, vy + eps, vz, spec) - evalUnifiedHandSdf(vx, vy - eps, vz, spec);
        const gz = evalUnifiedHandSdf(vx, vy, vz + eps, spec) - evalUnifiedHandSdf(vx, vy, vz - eps, spec);
        const gLen = Math.hypot(gx, gy, gz);
        if (gLen > 1e-6) {
          const step = d * 0.42;
          posArr[i3] -= (gx / gLen) * step;
          posArr[i3 + 1] -= (gy / gLen) * step;
          posArr[i3 + 2] -= (gz / gLen) * step;
        }
      }
    }
  }

  // Compute UVs, recessed dorsal fingernails, subtle anatomical vertex colors, and 4-bone smooth skinning weights
  const uvs = new Float32Array(vCount * 2);
  const colors = new Float32Array(vCount * 3);
  const furCover = new Float32Array(vCount);
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const skinWeight = estimateSkinTintWeight(baseColor);
  const creaseColor = baseColor.clone().multiplyScalar(0.9);
  creaseColor.r = Math.min(1, creaseColor.r + 0.014 * skinWeight);
  const palmWarmColor = baseColor.clone();
  palmWarmColor.r = Math.min(1, palmWarmColor.r + 0.024 * skinWeight);
  palmWarmColor.g = Math.min(1, palmWarmColor.g + 0.008 * skinWeight);
  palmWarmColor.b = Math.min(1, palmWarmColor.b + 0.006 * skinWeight);
  const knuckleHighlight = baseColor.clone().multiplyScalar(1.03);
  const nailBedColor = baseColor.clone().lerp(new THREE.Color('#D48D82'), 0.44 * skinWeight);
  const nailLunulaColor = nailBedColor.clone().lerp(new THREE.Color('#FAF0EA'), 0.46 * skinWeight);
  const nailTipColor = nailBedColor.clone().lerp(new THREE.Color('#F8F2EC'), 0.54 * skinWeight);
  const tmpCol = new THREE.Color();

  const totalSpanX = Math.max(0.01, maxX - minX);
  const wristBlendStart = startX - 0.014;
  const wristBlendEnd = 0.016 * hs;
  const mcpBlendHalf = 0.0058 * hs;
  const pipBlendHalf = 0.0052 * hs;
  const thumbCmcHalf = 0.0065 * hs;
  const thumbIpHalf = 0.0052 * hs;

  // Scratch arrays for collecting bone weights per vertex
  const bIdxBuf = new Int32Array(6);
  const bWtBuf = new Float32Array(6);

  for (let i = 0; i < vCount; i++) {
    const i3 = i * 3;
    let vx = posArr[i3];
    let vy = posArr[i3 + 1];
    let vz = posArr[i3 + 2];

    // UV mapping
    const phi = Math.atan2(vz, vy);
    uvs[i * 2] = (phi + Math.PI) / (Math.PI * 2);
    uvs[i * 2 + 1] = THREE.MathUtils.clamp((vx - minX) / totalSpanX, 0, 1);

    // 1. Evaluate exact analytical SDF proximity to every finger & thumb for 100%-accurate bone skinning + nail/crease detail!
    let bestFingerIdx = -1;
    let bestFingerSdf = Infinity;
    let secondFingerSdf = Infinity;
    let bestFingerU = 0;
    let bestFingerV = 0;
    let bestFingerW = 0;

    for (let fIdx = 0; fIdx < fingers.length; fIdx++) {
      const f = fingers[fIdx];
      const df = evalFingerSdf(vx, vy, vz, f, spec.fingertipPuff);
      if (df < bestFingerSdf) {
        secondFingerSdf = bestFingerSdf;
        bestFingerSdf = df;
        bestFingerIdx = fIdx;
        const rx = vx - f.rootX;
        const ry = vy - f.rootY;
        bestFingerU = rx * f.dirX + ry * f.dirY;
        bestFingerV = -rx * f.dirY + ry * f.dirX;
        bestFingerW = vz - f.rootZ;
      } else if (df < secondFingerSdf) {
        secondFingerSdf = df;
      }
    }

    // Thumb exact SDF + local projection (matching evalThumbSdf curve)
    const dThumbExact = evalThumbSdf(vx, vy, vz, thumb, thumbSign, spec.fingertipPuff);
    const trx = vx - thumb.rootX;
    const try_ = vy - thumb.rootY;
    const trz = vz - thumb.rootZ;
    const thU = trx * thumb.dirX + try_ * thumb.dirY + trz * thumb.dirZ;
    let thV = trx * thumb.sideX + try_ * thumb.sideY + trz * thumb.sideZ;
    const thW = trx * thumb.palmX + try_ * thumb.palmY + trz * thumb.palmZ;
    const thLen = thumb.proxLen + thumb.distLen;
    const thIpFrac = thumb.proxLen / Math.max(1e-4, thLen);
    const thUNormClamped = THREE.MathUtils.clamp(thU / Math.max(1e-4, thLen), 0, 1);
    const thDistCurve = Math.max(0, (thUNormClamped - thIpFrac * 0.85) / Math.max(0.1, 1 - thIpFrac * 0.85));
    thV += thumbSign * thDistCurve * thDistCurve * 0.0052 * (thLen / 0.068);

    // 2. Sculpt crisp recessed oval fingernails on dorsal fingertips & thumbtip (Ref #1 & #3)
    let nailPlateMask = 0;
    let nailGrooveMask = 0;
    let nailU = 0;
    let jointCreaseShade = 0;

    if (bestFingerIdx >= 0 && bestFingerSdf < dThumbExact) {
      const f = fingers[bestFingerIdx];
      const fLen = f.proxLen + f.distLen;
      const uNorm = bestFingerU / Math.max(1e-4, fLen);
      const rTip = Math.max(1e-4, f.rTipY);

      // Subtle PIP & DIP palmar crease & dorsal wrinkle shading
      const pipFrac = f.proxLen / Math.max(1e-4, fLen);
      const dipFrac = (f.proxLen + f.distLen * 0.56) / Math.max(1e-4, fLen);
      if (bestFingerU > 0 && bestFingerSdf < 0.005 * hs) {
        const pipHit = Math.exp(-Math.pow((uNorm - pipFrac) / 0.045, 2));
        const dipHit = Math.exp(-Math.pow((uNorm - dipFrac) / 0.04, 2));
        if (bestFingerW > f.rPipZ * 0.25) {
          jointCreaseShade = Math.max(jointCreaseShade, (pipHit + dipHit) * 0.44);
        } else if (bestFingerW < -f.rPipZ * 0.35) {
          jointCreaseShade = Math.max(jointCreaseShade, (pipHit + dipHit) * 0.22);
        }
      }

      // Dorsal fingernail plate on distal tip (-W / -Z face — crisp & clearly sculpted like Ref #3!)
      if (uNorm > 0.76 && uNorm < 1.05 && bestFingerW < -f.rTipZ * 0.18 && bestFingerSdf < 0.005 * hs) {
        const nailStart = 0.79;
        const nailEnd = 0.995;
        nailU = (uNorm - nailStart) / (nailEnd - nailStart);
        const uC = (nailU - 0.5) * 2;
        const latNorm = Math.abs(bestFingerV) / (rTip * 0.78);
        const metric = Math.pow(
          Math.pow(Math.max(0, Math.abs(uC)), uC < 0 ? 2.1 : 2.7) + Math.pow(latNorm, 2.3),
          1 / 2.2
        );
        const dorsalFace = smoothStep01((-bestFingerW / Math.max(1e-4, f.rTipZ) - 0.26) / 0.46);
        const nailFade = Math.max(0, 1 - (spec.fingertipPuff ?? 0) * 1.15);
        nailGrooveMask = Math.exp(-Math.pow((metric - 1.0) / 0.17, 2)) * dorsalFace * nailFade;
        nailPlateMask = (1 - smoothStep01((metric - 0.84) / 0.15)) * dorsalFace * nailFade;
        vz += (nailGrooveMask * 0.00072 - nailPlateMask * 0.00042) * hs;
        posArr[i3 + 2] = vz;
      }
    } else if (dThumbExact < 0.005 * hs) {
      const uNorm = thU / Math.max(1e-4, thLen);
      const ipFrac = thumb.proxLen / Math.max(1e-4, thLen);
      if (thU > 0) {
        const ipHit = Math.exp(-Math.pow((uNorm - ipFrac) / 0.06, 2));
        if (thW > thumb.rIpZ * 0.2) jointCreaseShade = Math.max(jointCreaseShade, ipHit * 0.45);
        else if (thW < -thumb.rIpZ * 0.3) jointCreaseShade = Math.max(jointCreaseShade, ipHit * 0.26);
      }
      // Broad dorsal thumbnail (clearly visible in Ref #1 side view & Ref #3 dorsal view)
      if (uNorm > 0.58 && uNorm < 1.05 && thW < -thumb.rTipZ * 0.16) {
        const nailStart = 0.62;
        const nailEnd = 0.99;
        nailU = (uNorm - nailStart) / (nailEnd - nailStart);
        const uC = (nailU - 0.5) * 2;
        const latNorm = Math.abs(thV) / (thumb.rTipY * 0.82);
        const metric = Math.pow(
          Math.pow(Math.max(0, Math.abs(uC)), uC < 0 ? 2.1 : 2.7) + Math.pow(latNorm, 2.3),
          1 / 2.2
        );
        const dorsalFace = smoothStep01((-thW / Math.max(1e-4, thumb.rTipZ) - 0.24) / 0.46);
        const nailFade = Math.max(0, 1 - (spec.fingertipPuff ?? 0) * 1.15);
        nailGrooveMask = Math.exp(-Math.pow((metric - 1.0) / 0.17, 2)) * dorsalFace * nailFade;
        nailPlateMask = (1 - smoothStep01((metric - 0.84) / 0.15)) * dorsalFace * nailFade;
        const disp = (nailGrooveMask * 0.0008 - nailPlateMask * 0.00048) * hs;
        vx += thumb.palmX * disp;
        vy += thumb.palmY * disp;
        vz += thumb.palmZ * disp;
        posArr[i3] = vx;
        posArr[i3 + 1] = vy;
        posArr[i3 + 2] = vz;
      }
    }

    // 3. Subtle Anatomical Vertex Coloring (100% pure baseColor on forearm sleeve for zero seam!)
    tmpCol.copy(baseColor);
    const colorDetailMask = smoothStep01((vx - (startX - 0.004)) / 0.022);
    if (colorDetailMask > 1e-3) {
      const uPalm = THREE.MathUtils.clamp(vx / Math.max(0.01, palmLen), 0, 1);
      const sRadial = THREE.MathUtils.clamp((vy * thumbSign) / Math.max(0.01, palmHalfW), -1.2, 1.2);
      const palmarMask = smoothStep01((vz - 0.001 * hs) / (0.01 * hs));
      const dorsalMask = smoothStep01((-vz - 0.001 * hs) / (0.01 * hs));

      if (palmarMask > 0.05) {
        tmpCol.lerp(palmWarmColor, palmarMask * 0.28 * colorDetailMask);
        if (vx < palmLen * 0.92) {
          const wristCrease = Math.exp(-Math.pow((vx - (startX + 0.006)) / 0.0045, 2));
          const lifeLine =
            Math.exp(-Math.pow((sRadial - (0.34 - uPalm * 0.45)) / 0.11, 2)) *
            smoothStep01((uPalm - 0.08) / 0.14) *
            (1 - smoothStep01((uPalm - 0.64) / 0.18));
          const heartLine =
            Math.exp(-Math.pow((uPalm - (0.68 - sRadial * 0.07)) / 0.045, 2)) *
            (1 - smoothStep01((Math.abs(sRadial) - 0.72) / 0.25));
          const cAmt = Math.min(0.36, (wristCrease * 0.2 + lifeLine * 0.3 + heartLine * 0.26) * palmarMask);
          if (cAmt > 0.01) tmpCol.lerp(creaseColor, cAmt * colorDetailMask);
        }
      }

      if (dorsalMask > 0.05 && vx > palmLen * 0.68 && vx < palmLen * 1.06) {
        const kProximity = bestFingerIdx >= 0 ? Math.exp(-Math.pow(bestFingerV / (0.006 * hs), 2)) : 0;
        tmpCol.lerp(knuckleHighlight, kProximity * dorsalMask * 0.36 * colorDetailMask);
      }

      // Soft warm ambient occlusion inside interdigital web valleys
      if (bestFingerIdx >= 0 && secondFingerSdf < 0.012 * hs && bestFingerU > -0.005 * hs && bestFingerU < 0.016 * hs) {
        const valley = smoothStep01((0.01 * hs - (secondFingerSdf - bestFingerSdf)) / (0.009 * hs));
        const uFade = 1 - smoothStep01((bestFingerU - 0.003 * hs) / (0.013 * hs));
        tmpCol.lerp(creaseColor, valley * uFade * 0.26 * colorDetailMask);
      }

      if (jointCreaseShade > 0.01) {
        tmpCol.lerp(creaseColor, jointCreaseShade * colorDetailMask);
      }

      if (nailGrooveMask > 0.05) {
        tmpCol.lerp(creaseColor, nailGrooveMask * 0.52);
      }
      if (nailPlateMask > 0.05) {
        const lunulaMask = Math.exp(-Math.pow((nailU - 0.15) / 0.11, 2));
        const freeTipMask = smoothStep01((nailU - 0.76) / 0.22);
        tmpCol.lerp(nailBedColor, nailPlateMask * 0.86);
        if (lunulaMask > 0.04) tmpCol.lerp(nailLunulaColor, nailPlateMask * lunulaMask * 0.58);
        if (freeTipMask > 0.04) tmpCol.lerp(nailTipColor, nailPlateMask * freeTipMask * 0.62);
      }
    }

    colors[i3] = THREE.MathUtils.clamp(tmpCol.r, 0, 1);
    colors[i3 + 1] = THREE.MathUtils.clamp(tmpCol.g, 0, 1);
    colors[i3 + 2] = THREE.MathUtils.clamp(tmpCol.b, 0, 1);

    // 4. Exact-SDF C2-Continuous Multi-Bone Skinning Weights (ZERO clipped thumb vertices, ZERO bat-wing stretching!)
    let wCount = 0;
    const addWeight = (boneIdx: number, weight: number) => {
      if (weight <= 1e-4) return;
      for (let k = 0; k < wCount; k++) {
        if (bIdxBuf[k] === boneIdx) {
          bWtBuf[k] += weight;
          return;
        }
      }
      if (wCount < bIdxBuf.length) {
        bIdxBuf[wCount] = boneIdx;
        bWtBuf[wCount] = weight;
        wCount++;
      }
    };

    const wHandFromWrist = quinticStep01((vx - wristBlendStart) / Math.max(0.01, wristBlendEnd - wristBlendStart));
    const wLowerArm = 1 - wHandFromWrist;

    // On the entire thumb surface (dThumbExact ≈ 0), thumbSdfMask = 1.00 and thumbVsFingerMask = 1.00!
    // Smoothly decays into Hand across the purlicue web (dThumbExact: 4mm -> 16mm) and longitudinally across thumb CMC base.
    const thumbSdfMask = 1 - quinticStep01((dThumbExact - 0.0045 * hs) / (0.013 * hs));
    const thumbVsFingerMask = quinticStep01((bestFingerSdf - dThumbExact + 0.003 * hs) / (0.012 * hs));
    const thumbAlongMask = quinticStep01((thU - thumb.proxLen * -0.02) / Math.max(0.016, thumb.proxLen * 0.44));
    const thumbOwnership = thumbSdfMask * thumbVsFingerMask * thumbAlongMask * wHandFromWrist;

    let fingerOwnership = 0;
    if (bestFingerIdx >= 0) {
      const fingerSdfMask = 1 - quinticStep01((bestFingerSdf - 0.0028 * hs) / (0.0095 * hs));
      const fingerAlongMask = quinticStep01((bestFingerU + mcpBlendHalf) / (mcpBlendHalf * 2.0));
      fingerOwnership = fingerSdfMask * fingerAlongMask * (1 - thumbOwnership) * wHandFromWrist;
    }

    const palmResidual = Math.max(0, wHandFromWrist - thumbOwnership - fingerOwnership);
    addWeight(lowerArmBoneIdx, wLowerArm);
    addWeight(handBoneIdx, palmResidual);

    if (thumbOwnership > 1e-4) {
      const distFrac = quinticStep01((thU - (thumb.proxLen - thumbIpHalf)) / (thumbIpHalf * 2));
      addWeight(thumb.proxBoneIdx, thumbOwnership * (1 - distFrac));
      addWeight(thumb.distBoneIdx, thumbOwnership * distFrac);
    }

    if (fingerOwnership > 1e-4 && bestFingerIdx >= 0) {
      const f = fingers[bestFingerIdx];
      const distFrac = quinticStep01((bestFingerU - (f.proxLen - pipBlendHalf)) / (pipBlendHalf * 2));
      addWeight(f.proxBoneIdx, fingerOwnership * (1 - distFrac));
      addWeight(f.distBoneIdx, fingerOwnership * distFrac);
    }

    // Sort descending & keep top 4 weights normalized to sum = 1
    for (let a = 0; a < wCount; a++) {
      for (let b = a + 1; b < wCount; b++) {
        if (bWtBuf[b] > bWtBuf[a]) {
          const ti = bIdxBuf[a];
          bIdxBuf[a] = bIdxBuf[b];
          bIdxBuf[b] = ti;
          const tw = bWtBuf[a];
          bWtBuf[a] = bWtBuf[b];
          bWtBuf[b] = tw;
        }
      }
    }
    const useCount = Math.min(4, wCount);
    let wtSum = 0;
    for (let k = 0; k < useCount; k++) wtSum += bWtBuf[k];
    const i4 = i * 4;
    if (wtSum > 1e-6) {
      for (let k = 0; k < 4; k++) {
        if (k < useCount) {
          skinIndices[i4 + k] = bIdxBuf[k];
          skinWeights[i4 + k] = bWtBuf[k] / wtSum;
        } else {
          skinIndices[i4 + k] = handBoneIdx;
          skinWeights[i4 + k] = 0;
        }
      }
    } else {
      skinIndices[i4] = handBoneIdx;
      skinWeights[i4] = 1;
    }
  }

  // 3 iterations of topology-aware Laplacian skin-weight diffusion (guarantees zero sharp weight cliffs across any triangle edge!)
  if (vCount > 0 && indices.length > 0) {
    const numBones = Math.max(thumb.distBoneIdx, handBoneIdx) + 1;
    const denseA = new Float32Array(vCount * numBones);
    const denseB = new Float32Array(vCount * numBones);
    const deg = new Uint16Array(vCount);
    for (let i = 0; i < vCount; i++) {
      const i4 = i * 4;
      const base = i * numBones;
      for (let k = 0; k < 4; k++) {
        const bi = skinIndices[i4 + k];
        const bw = skinWeights[i4 + k];
        if (bi < numBones && bw > 0) denseA[base + bi] += bw;
      }
    }
    for (let t = 0; t < indices.length; t += 3) {
      deg[indices[t]] += 2;
      deg[indices[t + 1]] += 2;
      deg[indices[t + 2]] += 2;
    }
    let src = denseA;
    let dst = denseB;
    for (let iter = 0; iter < 3; iter++) {
      dst.fill(0);
      for (let t = 0; t < indices.length; t += 3) {
        const i0 = indices[t];
        const i1 = indices[t + 1];
        const i2 = indices[t + 2];
        const b0 = i0 * numBones;
        const b1 = i1 * numBones;
        const b2 = i2 * numBones;
        for (let b = 0; b < numBones; b++) {
          const s0 = src[b0 + b];
          const s1 = src[b1 + b];
          const s2 = src[b2 + b];
          dst[b0 + b] += s1 + s2;
          dst[b1 + b] += s0 + s2;
          dst[b2 + b] += s0 + s1;
        }
      }
      for (let i = 0; i < vCount; i++) {
        const d = deg[i];
        const base = i * numBones;
        if (d === 0) {
          for (let b = 0; b < numBones; b++) dst[base + b] = src[base + b];
          continue;
        }
        // Keep proximal forearm sleeve locked to LowerArm, smoothly diffuse everywhere on the hand/webs/digits
        const blend = posArr[i * 3] < startX - 0.01 ? 0 : 0.45;
        const invD = 1 / d;
        for (let b = 0; b < numBones; b++) {
          dst[base + b] = src[base + b] * (1 - blend) + dst[base + b] * invD * blend;
        }
      }
      const tmp = src;
      src = dst;
      dst = tmp;
    }
    // Re-pack top 4 normalized weights per vertex
    for (let i = 0; i < vCount; i++) {
      const base = i * numBones;
      const topIdx = [handBoneIdx, handBoneIdx, handBoneIdx, handBoneIdx];
      const topWt = [0, 0, 0, 0];
      for (let b = 0; b < numBones; b++) {
        const w = src[base + b];
        if (w <= topWt[3]) continue;
        let slot = 3;
        while (slot > 0 && w > topWt[slot - 1]) {
          topWt[slot] = topWt[slot - 1];
          topIdx[slot] = topIdx[slot - 1];
          slot--;
        }
        topWt[slot] = w;
        topIdx[slot] = b;
      }
      const sum = topWt[0] + topWt[1] + topWt[2] + topWt[3];
      const i4 = i * 4;
      if (sum > 1e-6) {
        for (let k = 0; k < 4; k++) {
          skinIndices[i4 + k] = topIdx[k];
          skinWeights[i4 + k] = topWt[k] / sum;
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aFurCover', new THREE.BufferAttribute(furCover, 1));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Computes orthonormal right-handed hand basis (X = distal fingers, Z = inner palm normal, Y = Z x X)
 * and builds ONE seamless, watertight, anatomically sculpted, fully skinned human hand mesh
 * extending cleanly up the lower forearm through the wrist, palm, webs, thumb, and fingers.
 */
export function buildSculptedHandGroup(opts: SculptedHandBuildOptions): SculptedHandSideNodes {
  const {
    sideSign,
    handDir,
    wristRadius,
    handScale,
    handStyle,
    fingerSpread,
    handColorHex,
    material,
    initialGrip = 0.18,
    handLength = 1.0,
    palmThickness = 1.0,
    palmBaseThickness = 1.0,
    palmRoundness = 0.45,
    fingerLength = 1.0,
    fingerThickness = 1.0,
    fingertipPuff = 0.0,
    fingerDepth = 0.45,
    fingerRootSink = 0.78,
    thumbLength = 1.0,
    thumbBaseThickness = 1.0,
    thumbDepth = 0.42,
    thumbRootSink = 0.78,
    ballSize = 1.0,
    ballDepth = 0.36,
    forearmJoinProfile,
    wristSkinBind,
    qualityResolution = 36,
  } = opts;

  const isLeft = sideSign === 1;
  const prefix = isLeft ? 'Left' : 'Right';
  const thumbSign: 1 | -1 = isLeft ? 1 : -1;
  const hs = Math.max(0.5, handScale);

  const handLenMul = THREE.MathUtils.clamp(handLength, 0.55, 1.65);
  const palmThickMul = THREE.MathUtils.clamp(palmThickness, 0.5, 1.75);
  const palmBaseMul = THREE.MathUtils.clamp(palmBaseThickness, 0.55, 1.65);
  const roundness = THREE.MathUtils.clamp(palmRoundness, 0, 1);
  const fLenMul = THREE.MathUtils.clamp(fingerLength, 0.5, 1.7);
  const fThickMul = THREE.MathUtils.clamp(fingerThickness, 0.5, 2.6);
  const fPuff = THREE.MathUtils.clamp(fingertipPuff, 0, 2.0);
  const fDepth = THREE.MathUtils.clamp(fingerDepth, 0, 1);
  const fSink = THREE.MathUtils.clamp(fingerRootSink, 0, 1);
  const tLenMul = THREE.MathUtils.clamp(thumbLength, 0.5, 1.7);
  const tBaseMul = THREE.MathUtils.clamp(thumbBaseThickness, 0.55, 1.65);
  const tDepth = THREE.MathUtils.clamp(thumbDepth, 0, 1);
  const tSink = THREE.MathUtils.clamp(thumbRootSink, 0, 1);
  const bSizeMul = THREE.MathUtils.clamp(ballSize, 0.45, 1.75);
  const bDepth = THREE.MathUtils.clamp(ballDepth, 0, 1);

  const basis = computeSculptedHandBasis(sideSign, handDir);

  const handRoot = new THREE.Group();
  handRoot.name = `${prefix}SculptedHand`;
  handRoot.userData.sideSign = sideSign;
  handRoot.userData.isSculptedHand = true;
  handRoot.quaternion.copy(basis.quaternion);

  const totalDigits =
    handStyle === 'fingers2'
      ? 2
      : handStyle === 'fingers3'
        ? 3
        : handStyle === 'fingers4'
          ? 4
          : 5;
  const fingerCount = Math.max(1, totalDigits - 1);
  const widthFactor =
    fingerCount === 1 ? 0.72 : fingerCount === 2 ? 0.82 : fingerCount === 3 ? 0.92 : 1.0;

  const wristPull = computeForearmWristPull(wristRadius);
  const wristW = wristRadius * FOREARM_WRIST_TIP_SCALE * palmBaseMul * 0.95;
  const wristT = wristRadius * FOREARM_WRIST_TIP_SCALE * palmBaseMul * 0.78;

  // Anatomical proportions matching Ref #1, #2, #3 (graceful taut palm, realistic full fingers & thumb)
  const palmLen = 0.072 * hs * handLenMul;
  const palmHalfW = Math.max(wristRadius * 0.96, 0.0365) * hs * widthFactor;
  const palmHalfT = Math.max(wristRadius * 0.34, 0.012) * hs * palmThickMul;

  // Compact dedicated bone list for THIS hand's single continuous SkinnedMesh:
  // [0]=LowerArm (or Hand fallback), [1]=Hand (or handRoot fallback), [2..]=FingerProxs, FingerDists, ThumbProx, ThumbDist
  const handBones: THREE.Bone[] = [];
  let lowerArmBoneIdx = 0;
  let handBoneIdx = 1;
  if (wristSkinBind) {
    const loBone = wristSkinBind.skeleton.bones[wristSkinBind.lowerArmBoneIndex];
    const hBone = wristSkinBind.skeleton.bones[wristSkinBind.handBoneIndex];
    handBones.push(loBone, hBone);
    lowerArmBoneIdx = 0;
    handBoneIdx = 1;
  } else {
    const fallbackRootBone = new THREE.Bone();
    fallbackRootBone.name = `${prefix}HandRootBone`;
    handRoot.add(fallbackRootBone);
    handBones.push(fallbackRootBone);
    lowerArmBoneIdx = 0;
    handBoneIdx = 0;
  }

  // Articulated Fingers Hierarchy (real THREE.Bone joints driving smooth GPU skinning!)
  const fingersX = palmLen * THREE.MathUtils.lerp(0.99, 0.72, fDepth);
  const fingersZ = -0.0008 * hs;
  const fingerDepthReachComp = (palmLen * 0.96 - fingersX) * 0.55;

  const fingers = new THREE.Group();
  fingers.name = `${prefix}HandFingers`;
  fingers.userData.sideSign = sideSign;
  fingers.position.set(fingersX, 0, fingersZ);
  handRoot.add(fingers);

  const fingersProximals: THREE.Object3D[] = [];
  const fingersDistals: THREE.Object3D[] = [];
  const fingerProxLens: number[] = [];
  const fingerDistLens: number[] = [];
  const fingerProxRadii: number[] = [];
  const fingerDistRadii: number[] = [];
  const fingerSpecs: FingerSdfSpec[] = [];
  const { archXs: fingerArchXs, archZs: fingerArchZs } = computeFingerArchOffsets(
    fingerCount,
    palmLen,
    hs
  );

  const baseProxLen = 0.045 * hs * fLenMul + fingerDepthReachComp;
  const baseDistLen = 0.041 * hs * fLenMul;

  const lengthScalesByCount: Record<number, number[]> = {
    1: [1.04],
    2: [1.02, 0.94],
    3: [0.95, 1.04, 0.84],
    4: [0.92, 1.03, 0.96, 0.76],
  };
  const radiusScalesByCount: Record<number, number[]> = {
    1: [1.14],
    2: [1.06, 1.0],
    3: [1.0, 1.04, 0.92],
    4: [0.98, 1.02, 0.96, 0.85],
  };
  const lenTable = lengthScalesByCount[fingerCount] ?? lengthScalesByCount[4];
  const radTable = radiusScalesByCount[fingerCount] ?? radiusScalesByCount[4];

  const spreadClamped = THREE.MathUtils.clamp(fingerSpread, 0.1, 1.0);
  // Subtle natural finger separation with extra breathing space for chubby & puffed fingers
  const chubbinessSpreadBonus = Math.max(0, fThickMul - 1.2) * 0.07 + fPuff * 0.025;
  const fanSpanRad = (spreadClamped - 0.1) * 0.075 + chubbinessSpreadBonus;
  const usableEdgeW =
    palmHalfW *
    (fingerCount === 1 ? 0 : Math.min(0.88, 0.78 + Math.max(0, fThickMul - 1.2) * 0.1 + fPuff * 0.03));
  const fingerBaseRY =
    (fingerCount === 1 ? 0.0102 : fingerCount === 2 ? 0.0088 : fingerCount === 3 ? 0.008 : 0.0073) *
    hs;
  const fingerBaseRZ = fingerBaseRY * 0.96;

  for (let f = 0; f < fingerCount; f++) {
    const frac = fingerCount === 1 ? 0 : (f / (fingerCount - 1)) * 2 - 1; // -1 (index) .. +1 (pinky)
    const yBase = thumbSign * (-frac) * usableEdgeW;
    const archX = fingerArchXs[f] ?? 0;
    const archZ = fingerArchZs[f] ?? 0;
    const lenScale = lenTable[f] ?? 1;
    const radScale = radTable[f] ?? 1;
    const splayAngle = thumbSign * (-frac) * fanSpanRad;

    const ry0 = fingerBaseRY * radScale;
    const rz0 = fingerBaseRZ * radScale;
    const baseThickScale = fThickMul * (1 + fDepth * 0.05);
    const endThickScale = 0.58 + 0.42 * fThickMul;

    // Respect fingerRootSink smoothly on the base Z thickness
    const effectivePalmT = palmHalfT * (0.78 + roundness * 0.48);
    const rawBaseRZ = rz0 * baseThickScale * 1.02;
    const sunkBaseRZ = Math.min(rawBaseRZ * 0.86, effectivePalmT * 0.84);
    const effBaseRZ = THREE.MathUtils.lerp(rawBaseRZ, sunkBaseRZ, fSink);

    const fProxLen = baseProxLen * lenScale;
    const fDistLen = baseDistLen * lenScale;

    const proxBone = new THREE.Bone();
    proxBone.name = `${prefix}FingerProx_${f}`;
    proxBone.userData.baseSplayZ = splayAngle;
    proxBone.position.set(archX, yBase, archZ);
    proxBone.rotation.z = splayAngle;
    fingers.add(proxBone);
    fingersProximals.push(proxBone);
    const proxBoneIdx = handBones.length;
    handBones.push(proxBone);

    const distBone = new THREE.Bone();
    distBone.name = `${prefix}HandFingerDistal_${f}`;
    distBone.userData.sideSign = sideSign;
    distBone.position.set(fProxLen, 0, 0);
    proxBone.add(distBone);
    fingersDistals.push(distBone);
    const distBoneIdx = handBones.length;
    handBones.push(distBone);

    // Gentle realistic human taper OR plump spherical cartoon tip when fPuff > 0
    const puffEndScale = endThickScale * (1 + fPuff * 0.45);
    const rBaseY = ry0 * baseThickScale * 1.0;
    const rPipY = ry0 * endThickScale * 0.93;
    const rPipZ = rz0 * endThickScale * 0.9;
    const rDipY = ry0 * endThickScale * 0.86;
    const rDipZ = rz0 * endThickScale * 0.83;
    const rTipY = ry0 * puffEndScale * 0.77;
    const rTipZ = rz0 * puffEndScale * 0.72;

    fingerSpecs.push({
      rootX: fingersX + archX,
      rootY: yBase,
      rootZ: fingersZ + archZ,
      dirX: Math.cos(splayAngle),
      dirY: Math.sin(splayAngle),
      proxLen: fProxLen,
      distLen: fDistLen,
      rBaseY,
      rBaseZ: effBaseRZ,
      rPipY,
      rPipZ,
      rDipY,
      rDipZ,
      rTipY,
      rTipZ,
      splayAngle,
      proxBoneIdx,
      distBoneIdx,
    });

    fingerProxLens.push(fProxLen);
    fingerDistLens.push(fDistLen);
    fingerProxRadii.push(Math.max(effBaseRZ, rPipZ) * 1.12);
    fingerDistRadii.push(Math.max(rPipZ, rDipZ, rTipZ) * 1.12);
  }

  // Opposable Thumb Bones (sculpted in natural open abduction matching Ref #1, #2, #3!)
  const thumbX = palmLen * THREE.MathUtils.lerp(0.28, 0.14, tDepth);
  const thumbY = thumbSign * palmHalfW * THREE.MathUtils.lerp(0.84, 0.56, tDepth);
  const thumbZ = palmHalfT * THREE.MathUtils.lerp(0.46, 0.04, tSink);

  const thumbDir = new THREE.Vector3(0.64, thumbSign * 0.72, 0.24).normalize();
  const thumbOpp = new THREE.Vector3(-0.14, -thumbSign * 0.56, 0.82);
  const thumbPalm = thumbOpp.clone().addScaledVector(thumbDir, -thumbOpp.dot(thumbDir)).normalize();
  const thumbSide = new THREE.Vector3().crossVectors(thumbPalm, thumbDir).normalize();
  const thumbBindMat = new THREE.Matrix4().makeBasis(thumbDir, thumbSide, thumbPalm);
  const thumbBindQuat = new THREE.Quaternion().setFromRotationMatrix(thumbBindMat);

  const thumb = new THREE.Bone();
  thumb.name = `${prefix}HandThumb`;
  thumb.userData.sideSign = sideSign;
  thumb.position.set(thumbX, thumbY, thumbZ);
  thumb.quaternion.copy(thumbBindQuat);
  handRoot.add(thumb);
  const thumbProxBoneIdx = handBones.length;
  handBones.push(thumb);

  const thumbDepthReachComp = tDepth * 0.006 * hs;
  const thumbProxLen = 0.037 * hs * tLenMul + thumbDepthReachComp;
  const thumbDistLen = 0.031 * hs * tLenMul;

  const thumbDistal = new THREE.Bone();
  thumbDistal.name = `${prefix}HandThumbDistal`;
  thumbDistal.userData.sideSign = sideSign;
  thumbDistal.position.set(thumbProxLen, 0, 0);
  thumb.add(thumbDistal);
  const thumbDistBoneIdx = handBones.length;
  handBones.push(thumbDistal);

  // Full, sturdy anatomical thumb matching Ref #1, #2, #3 (~1.25x finger thickness!)
  const thumbRY = 0.0094 * hs;
  const thumbRZ = 0.0085 * hs;
  const thumbSpec: ThumbSdfSpec = {
    rootX: thumbX,
    rootY: thumbY,
    rootZ: thumbZ,
    dirX: thumbDir.x,
    dirY: thumbDir.y,
    dirZ: thumbDir.z,
    sideX: thumbSide.x,
    sideY: thumbSide.y,
    sideZ: thumbSide.z,
    palmX: thumbPalm.x,
    palmY: thumbPalm.y,
    palmZ: thumbPalm.z,
    proxLen: thumbProxLen,
    distLen: thumbDistLen,
    rBaseY: thumbRY * 1.18 * tBaseMul,
    rBaseZ: thumbRZ * 1.08 * tBaseMul * THREE.MathUtils.lerp(1.0, 0.86, tSink),
    rIpY: thumbRY * 0.97,
    rIpZ: thumbRZ * 0.92,
    rTipY: thumbRY * 0.84 * (1 + fPuff * 0.4),
    rTipZ: thumbRZ * 0.76 * (1 + fPuff * 0.4),
    proxBoneIdx: thumbProxBoneIdx,
    distBoneIdx: thumbDistBoneIdx,
  };

  // Build THE SINGLE CONTINUOUS ORGANIC SDF HAND MESH!
  const baseColor = new THREE.Color(handColorHex);
  const unifiedGeo = buildUnifiedSdfHandGeometry({
    hs,
    thumbSign,
    palmLen,
    palmHalfW,
    palmHalfT,
    wristRadius,
    wristPull,
    wristW,
    wristT,
    roundness,
    palmThickMul,
    bSize: bSizeMul,
    bDepth,
    fSink,
    tSink,
    fingertipPuff: fPuff,
    fingersX,
    fingers: fingerSpecs,
    thumb: thumbSpec,
    forearmJoinProfile,
    baseColor,
    lowerArmBoneIdx,
    handBoneIdx,
    qualityResolution,
  });

  const handSkinnedMesh = new THREE.SkinnedMesh(unifiedGeo, material);
  handSkinnedMesh.name = `${prefix}HandPalm`;
  handSkinnedMesh.castShadow = true;
  handSkinnedMesh.receiveShadow = true;
  handSkinnedMesh.frustumCulled = false;
  handRoot.add(handSkinnedMesh);

  // Sample exact palm-only (+Z inner palm) and dorsal (-Z back of hand) vertex envelopes for zero-penetration grip solver
  const posAttr = unifiedGeo.attributes.position as THREE.BufferAttribute;
  let palmMinX = Infinity;
  let palmMaxX = -Infinity;
  let palmMaxInnerZ = 0;
  let palmMinDorsalZ = 0;
  const palmDistalCutoff = palmLen * 0.96;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    if (vx > palmDistalCutoff) continue;
    if (vx < palmMinX) palmMinX = vx;
    if (vx > palmMaxX) palmMaxX = vx;
    if (vx > palmLen * 0.1 && vz > palmMaxInnerZ) palmMaxInnerZ = vz;
    if (vx > palmLen * 0.1 && vz < palmMinDorsalZ) palmMinDorsalZ = vz;
  }
  if (!Number.isFinite(palmMinX)) {
    palmMinX = -wristPull;
    palmMaxX = palmLen;
  }
  const profileBins = 36;
  const palmUpperProfileX = new Array<number>(profileBins);
  const palmUpperProfileZ = new Array<number>(profileBins).fill(-Infinity);
  const binSpan = Math.max(1e-4, palmMaxX - palmMinX);
  for (let b = 0; b < profileBins; b++) {
    palmUpperProfileX[b] = palmMinX + ((b + 0.5) / profileBins) * binSpan;
  }
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    if (vx > palmDistalCutoff) continue;
    const b = Math.min(
      profileBins - 1,
      Math.max(0, Math.floor(((vx - palmMinX) / binSpan) * profileBins))
    );
    if (vz > palmUpperProfileZ[b]) {
      palmUpperProfileZ[b] = vz;
    }
  }
  for (let b = 0; b < profileBins; b++) {
    if (!Number.isFinite(palmUpperProfileZ[b])) {
      palmUpperProfileZ[b] = palmMaxInnerZ;
    }
  }

  // Inner-Palm Grip Pocket Marker
  const gripPocket = new THREE.Object3D();
  gripPocket.name = `${prefix}HandGripPocket`;
  handRoot.add(gripPocket);

  const defaultHandleRadius = 0.022 * hs;
  const maxFingerProxRadius = fingerProxRadii.reduce((acc, v) => Math.max(acc, v), 0.007 * hs);
  const thumbProxRadius = Math.max(thumbSpec.rBaseZ, thumbSpec.rIpZ) * 1.16;
  const thumbDistRadius = Math.max(thumbSpec.rIpZ, thumbSpec.rTipZ) * 1.18;

  const pocketX = THREE.MathUtils.clamp(
    fingersX - (defaultHandleRadius + maxFingerProxRadius) * 0.34,
    Math.max(thumbX + 0.008 * hs, palmLen * 0.36),
    Math.max(thumbX + 0.008 * hs, fingersX - 0.004 * hs)
  );

  const gripMeta: HandGripKinematicsMeta = {
    hs,
    palmLen,
    defaultHandleRadius,
    pocketX,
    defaultPocketZ: 0,
    palmMaxInnerZ,
    palmMinDorsalZ,
    palmUpperProfileX,
    palmUpperProfileZ,
    fingersX,
    fingersZ,
    maxFingerProxRadius,
    fingerProxLens,
    fingerDistLens,
    fingerProxRadii,
    fingerDistRadii,
    fingerArchXs,
    fingerArchZs,
    thumbX,
    thumbY,
    thumbZ,
    thumbProxLen,
    thumbDistLen,
    thumbProxRadius,
    thumbDistRadius,
  };
  gripMeta.defaultPocketZ = computeNonPenetratingPocketZ(gripMeta, defaultHandleRadius);
  gripPocket.position.set(gripMeta.pocketX, 0, gripMeta.defaultPocketZ);
  gripPocket.userData.handleRadius = defaultHandleRadius;
  handRoot.userData.gripMeta = gripMeta;

  let boundSkeleton = false;
  const bindWristSkin = () => {
    if (boundSkeleton) return;
    boundSkeleton = true;
    // Bind strictly in the sculpted open-hand rest pose BEFORE applying initialGrip!
    fingers.rotation.set(0, 0, 0);
    for (let i = 0; i < fingersProximals.length; i++) {
      const splay = (fingersProximals[i].userData.baseSplayZ as number) ?? 0;
      fingersProximals[i].rotation.set(0, 0, splay);
    }
    for (let i = 0; i < fingersDistals.length; i++) {
      fingersDistals[i].rotation.set(0, 0, 0);
    }
    thumb.quaternion.copy(thumbBindQuat);
    thumbDistal.rotation.set(0, 0, 0);

    // Update the full ancestor chain up to the character root so all bone world matrices match bind pose
    let top: THREE.Object3D = handRoot;
    while (top.parent) top = top.parent;
    top.updateMatrixWorld(true);

    const handSkeleton = new THREE.Skeleton(handBones);
    handSkinnedMesh.bind(handSkeleton, handSkinnedMesh.matrixWorld.clone());
    applySideHandGrip(sideNodes, initialGrip, 0);
  };

  const sideNodes: SculptedHandSideNodes = {
    sideSign,
    handRoot,
    palmMesh: handSkinnedMesh,
    fingers,
    fingersProximals,
    fingersDistals,
    thumb,
    thumbDistal,
    gripPocket,
    gripMeta,
    bindWristSkin,
  };

  // If no external skeleton bind is expected (e.g. standalone extra arm), bind immediately right now!
  if (!wristSkinBind) {
    bindWristSkin();
  }

  return sideNodes;
}

/**
 * Computes the exact minimum Z center of a cylindrical held handle (radius R along local Y at x = meta.pocketX)
 * so ZERO vertices of the sculpted palm, thumb ball, arched finger MCP roots, or thumb saddle root can ever penetrate it.
 */
export function computeNonPenetratingPocketZ(
  meta: HandGripKinematicsMeta,
  handleRadius: number
): number {
  const R = Math.max(0.004, handleRadius);
  const clearance = 0.002 * meta.hs;
  const rPad = R + clearance;
  const px = meta.pocketX;

  let minZ = meta.palmMaxInnerZ + rPad;

  const xs = meta.palmUpperProfileX;
  const zs = meta.palmUpperProfileZ;
  const halfBinW = xs.length > 1 ? Math.abs(xs[1] - xs[0]) * 0.55 : 0.003;
  for (let i = 0; i < xs.length; i++) {
    const dx = Math.max(0, Math.abs(xs[i] - px) - halfBinW);
    if (dx < rPad) {
      const circleDrop = Math.sqrt(Math.max(0, rPad * rPad - dx * dx));
      minZ = Math.max(minZ, zs[i] + circleDrop);
    }
  }

  const archXs = meta.fingerArchXs;
  const archZs = meta.fingerArchZs;
  const fCount = Math.max(1, meta.fingerProxRadii.length);
  for (let f = 0; f < fCount; f++) {
    const fx = meta.fingersX + (archXs?.[f] ?? 0);
    const fz = meta.fingersZ + (archZs?.[f] ?? 0);
    const fRad = meta.fingerProxRadii[f] ?? meta.maxFingerProxRadius;
    const minMcpDist = R + fRad + clearance;
    const dxMcp = px - fx;
    if (Math.abs(dxMcp) < minMcpDist) {
      const reqZ = fz + Math.sqrt(Math.max(0, minMcpDist * minMcpDist - dxMcp * dxMcp));
      minZ = Math.max(minZ, reqZ);
    }
  }

  const minThumbDist = R + meta.thumbProxRadius + clearance;
  const dxTh = px - meta.thumbX;
  if (Math.abs(dxTh) < minThumbDist) {
    const reqZ = meta.thumbZ + Math.sqrt(Math.max(0, minThumbDist * minThumbDist - dxTh * dxTh));
    minZ = Math.max(minZ, reqZ);
  }

  return minZ;
}

export function collectSculptedHandTargets(root: THREE.Object3D): SculptedHandRigTargets {
  const collectSide = (prefix: 'Left' | 'Right', sideSign: 1 | -1): SculptedHandSideNodes | null => {
    const fingers = root.getObjectByName(`${prefix}HandFingers`) ?? null;
    const fingersProximals: THREE.Object3D[] = [];
    const fingersDistals: THREE.Object3D[] = [];
    if (fingers) {
      const proxPrefix = `${prefix}FingerProx_`;
      const distPrefix = `${prefix}HandFingerDistal_`;
      const proxPairs: { idx: number; obj: THREE.Object3D }[] = [];
      const distPairs: { idx: number; obj: THREE.Object3D }[] = [];
      fingers.traverse((obj) => {
        if (obj.name.startsWith(proxPrefix)) {
          const idx = Number.parseInt(obj.name.slice(proxPrefix.length), 10);
          proxPairs.push({ idx: Number.isFinite(idx) ? idx : proxPairs.length, obj });
        } else if (obj.name.startsWith(distPrefix)) {
          const idx = Number.parseInt(obj.name.slice(distPrefix.length), 10);
          distPairs.push({ idx: Number.isFinite(idx) ? idx : distPairs.length, obj });
        } else if (obj.name === `${prefix}HandFingersDistal`) {
          distPairs.push({ idx: distPairs.length, obj });
        }
      });
      proxPairs.sort((a, b) => a.idx - b.idx);
      distPairs.sort((a, b) => a.idx - b.idx);
      for (const p of proxPairs) fingersProximals.push(p.obj);
      for (const d of distPairs) fingersDistals.push(d.obj);
    }
    const thumb = root.getObjectByName(`${prefix}HandThumb`) ?? null;
    const thumbDistal = root.getObjectByName(`${prefix}HandThumbDistal`) ?? null;
    const handRoot =
      root.getObjectByName(`${prefix}SculptedHand`) ?? fingers?.parent ?? thumb?.parent ?? null;
    if (!handRoot || (!fingers && !thumb)) return null;
    const gripPocket = root.getObjectByName(`${prefix}HandGripPocket`) ?? null;
    const gripMeta = (handRoot.userData?.gripMeta as HandGripKinematicsMeta | undefined) ?? null;
    return {
      sideSign,
      handRoot,
      fingers,
      fingersProximals,
      fingersDistals,
      thumb,
      thumbDistal,
      gripPocket,
      gripMeta,
    };
  };

  return {
    left: collectSide('Left', 1),
    right: collectSide('Right', -1),
  };
}

function evalPiecewiseVec3(
  g: number,
  vOpen: [number, number, number],
  vRelax: [number, number, number],
  vGrip: [number, number, number],
  vFist: [number, number, number],
  out: THREE.Vector3
): THREE.Vector3 {
  if (g <= 0.18) {
    const a = smoothStep01(g / 0.18);
    return out.set(
      THREE.MathUtils.lerp(vOpen[0], vRelax[0], a),
      THREE.MathUtils.lerp(vOpen[1], vRelax[1], a),
      THREE.MathUtils.lerp(vOpen[2], vRelax[2], a)
    );
  }
  if (g <= 0.76) {
    const a = smoothStep01((g - 0.18) / 0.58);
    return out.set(
      THREE.MathUtils.lerp(vRelax[0], vGrip[0], a),
      THREE.MathUtils.lerp(vRelax[1], vGrip[1], a),
      THREE.MathUtils.lerp(vRelax[2], vGrip[2], a)
    );
  }
  const a = smoothStep01((g - 0.76) / 0.24);
  return out.set(
    THREE.MathUtils.lerp(vGrip[0], vFist[0], a),
    THREE.MathUtils.lerp(vGrip[1], vFist[1], a),
    THREE.MathUtils.lerp(vGrip[2], vFist[2], a)
  );
}

function evalPiecewiseScalar(
  g: number,
  openVal: number,
  relaxVal: number,
  gripVal: number,
  fistVal: number
): number {
  if (g <= 0.18) {
    return THREE.MathUtils.lerp(openVal, relaxVal, smoothStep01(g / 0.18));
  }
  if (g <= 0.76) {
    return THREE.MathUtils.lerp(relaxVal, gripVal, smoothStep01((g - 0.18) / 0.58));
  }
  return THREE.MathUtils.lerp(gripVal, fistVal, smoothStep01((g - 0.76) / 0.24));
}

function segmentToPointDist2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  const t =
    lenSq > 1e-10 ? THREE.MathUtils.clamp(((cx - ax) * abx + (cz - az) * abz) / lenSq, 0, 1) : 0;
  const px = ax + abx * t;
  const pz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

function solveNonPenetratingRotatedBend2D(
  pivotX: number,
  pivotZ: number,
  archX: number,
  archZ: number,
  baseAngle: number,
  segLen: number,
  desiredCurl: number,
  minCurl: number,
  cx: number,
  cz: number,
  minDist: number
): number {
  const evalMinD = (curl: number): number => {
    const cosC = Math.cos(curl);
    const sinC = Math.sin(curl);
    const ox = pivotX + archX * cosC - archZ * sinC;
    const oz = pivotZ + archX * sinC + archZ * cosC;
    const ang = baseAngle + curl;
    const ex = ox + Math.cos(ang) * segLen;
    const ez = oz + Math.sin(ang) * segLen;
    return segmentToPointDist2D(ox, oz, ex, ez, cx, cz);
  };
  if (evalMinD(desiredCurl) >= minDist) return desiredCurl;
  let lo = minCurl;
  let hi = desiredCurl;
  if (evalMinD(lo) < minDist) {
    let bestC = lo;
    let bestD = evalMinD(lo);
    for (let step = 1; step <= 6; step++) {
      const testC = lo - step * 0.12;
      const d = evalMinD(testC);
      if (d > bestD) {
        bestD = d;
        bestC = testC;
      }
      if (bestD >= minDist) break;
    }
    return bestC;
  }
  for (let iter = 0; iter < 10; iter++) {
    const mid = 0.5 * (lo + hi);
    if (evalMinD(mid) >= minDist) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

export function applySideHandGrip(
  side: SculptedHandSideNodes | null,
  rawGripOrPose: number | HandPoseState,
  heldObjectRadius = 0
): void {
  if (!side) return;
  const pose = normalizeHandPoseState(rawGripOrPose);
  const fBend = pose.fingerBend;
  const tBend = pose.thumbBend;
  const iBend = pose.indexBend;
  const hasSeparateIndex = Math.abs(iBend - fBend) > 0.005;
  const thumbSign = side.sideSign === 1 ? 1 : -1;
  const meta = side.gripMeta;
  const hasObject = Boolean(meta && heldObjectRadius > 1e-4);
  const objR = hasObject ? heldObjectRadius : 0;

  let pocketX = meta?.pocketX ?? 0.045;
  let pocketZ = meta?.defaultPocketZ ?? 0.036;
  if (meta && hasObject) {
    pocketZ = computeNonPenetratingPocketZ(meta, objR);
    if (side.gripPocket) {
      side.gripPocket.position.set(pocketX, 0, pocketZ);
    }
  } else if (meta && side.gripPocket) {
    side.gripPocket.position.set(meta.pocketX, 0, meta.defaultPocketZ);
  }

  const rawProxCurl = evalPiecewiseScalar(fBend, 0.0, 0.22, 1.08, 1.44);
  const rawDistCurl = evalPiecewiseScalar(fBend, 0.0, 0.26, 1.24, 1.56);

  let proxCurl = rawProxCurl;
  if (meta && hasObject && fBend > 0.22) {
    const clearance = 0.0022 * meta.hs;
    const fCount = Math.max(1, meta.fingerProxLens.length);
    for (let f = 0; f < fCount; f++) {
      if (f === 0 && hasSeparateIndex) continue;
      const archX = meta.fingerArchXs?.[f] ?? 0;
      const archZ = meta.fingerArchZs?.[f] ?? 0;
      const l1 = meta.fingerProxLens[f] ?? 0.044 * meta.hs;
      const r1 = meta.fingerProxRadii[f] ?? meta.maxFingerProxRadius;
      const safeF = solveNonPenetratingRotatedBend2D(
        meta.fingersX,
        meta.fingersZ,
        archX,
        archZ,
        0,
        l1,
        proxCurl,
        -0.12,
        pocketX,
        pocketZ,
        objR + r1 + clearance
      );
      proxCurl = Math.min(proxCurl, safeF);
    }
  }

  if (side.fingers) {
    side.fingers.rotation.set(0, -proxCurl, 0);
  }

  const rawIndexProxCurl = hasSeparateIndex
    ? evalPiecewiseScalar(iBend, 0.0, 0.22, 1.08, 1.44)
    : proxCurl;
  const rawIndexDistCurl = hasSeparateIndex
    ? evalPiecewiseScalar(iBend, 0.0, 0.26, 1.24, 1.56)
    : rawDistCurl;

  let indexProxCurl = rawIndexProxCurl;
  if (hasSeparateIndex && meta && hasObject && iBend > 0.22) {
    const clearance = 0.0022 * meta.hs;
    const idxLen = meta.fingerProxLens[0] ?? 0.044 * meta.hs;
    const idxRad = meta.fingerProxRadii[0] ?? meta.maxFingerProxRadius;
    const archX = meta.fingerArchXs?.[0] ?? 0;
    const archZ = meta.fingerArchZs?.[0] ?? 0;
    indexProxCurl = solveNonPenetratingRotatedBend2D(
      meta.fingersX,
      meta.fingersZ,
      archX,
      archZ,
      0,
      idxLen,
      rawIndexProxCurl,
      -0.12,
      pocketX,
      pocketZ,
      objR + idxRad + clearance
    );
  }

  for (let i = 0; i < side.fingersProximals.length; i++) {
    const proxObj = side.fingersProximals[i];
    const baseSplayZ =
      typeof proxObj.userData?.baseSplayZ === 'number'
        ? (proxObj.userData.baseSplayZ as number)
        : proxObj.rotation.z;
    if (i === 0 && hasSeparateIndex) {
      const isPointStraight = iBend < 0.2 && fBend > 0.55;
      proxObj.rotation.set(
        0,
        -(indexProxCurl - proxCurl),
        isPointStraight ? baseSplayZ * 0.25 : baseSplayZ
      );
    } else {
      proxObj.rotation.set(0, 0, baseSplayZ);
    }
  }

  for (let i = 0; i < side.fingersDistals.length; i++) {
    const isSepIdx = i === 0 && hasSeparateIndex;
    const effProxCurl = isSepIdx ? indexProxCurl : proxCurl;
    const effBend = isSepIdx ? iBend : fBend;
    let distCurl = isSepIdx ? rawIndexDistCurl : rawDistCurl;

    if (meta) {
      const archX = meta.fingerArchXs?.[i] ?? 0;
      const archZ = meta.fingerArchZs?.[i] ?? 0;
      const l1 = meta.fingerProxLens[i] ?? 0.044 * meta.hs;
      const l2 = meta.fingerDistLens[i] ?? 0.041 * meta.hs;
      const r2 = meta.fingerDistRadii[i] ?? 0.006 * meta.hs;
      const cosP = Math.cos(effProxCurl);
      const sinP = Math.sin(effProxCurl);
      const rootX = meta.fingersX + archX * cosP - archZ * sinP;
      const rootZ = meta.fingersZ + archX * sinP + archZ * cosP;
      const pipX = rootX + cosP * l1;
      const pipZ = rootZ + sinP * l1;

      if (hasObject && effBend > 0.22) {
        const clearance = 0.0022 * meta.hs;
        distCurl = solveNonPenetratingRotatedBend2D(
          pipX,
          pipZ,
          0,
          0,
          effProxCurl,
          l2,
          distCurl,
          -0.08,
          pocketX,
          pocketZ,
          objR + r2 + clearance
        );
      } else {
        const minSafeTipZ = meta.palmMinDorsalZ + r2 + 0.001 * meta.hs;
        const tipZ = pipZ + Math.sin(effProxCurl + distCurl) * l2;
        if (tipZ < minSafeTipZ && l2 > 1e-4) {
          let lo = 0;
          let hi = distCurl;
          for (let iter = 0; iter < 8; iter++) {
            const mid = 0.5 * (lo + hi);
            const zMid = pipZ + Math.sin(effProxCurl + mid) * l2;
            if (zMid >= minSafeTipZ) lo = mid;
            else hi = mid;
          }
          distCurl = lo;
        }
      }
    }
    side.fingersDistals[i].rotation.set(0, -distCurl, 0);
  }

  if (side.thumb) {
    evalPiecewiseVec3(
      tBend,
      [0.64, thumbSign * 0.72, 0.24],
      [0.58, thumbSign * 0.56, 0.52],
      [0.14, -thumbSign * 0.22, 0.96],
      [0.24, -thumbSign * 0.52, 0.8],
      _vProx
    ).normalize();

    const thumbsUpBlend =
      smoothStep01((fBend - 0.58) / 0.32) * (1 - smoothStep01((tBend - 0.04) / 0.24));
    if (thumbsUpBlend > 0.005) {
      _vProx
        .set(
          THREE.MathUtils.lerp(_vProx.x, 0.34, thumbsUpBlend),
          THREE.MathUtils.lerp(_vProx.y, thumbSign * 0.92, thumbsUpBlend),
          THREE.MathUtils.lerp(_vProx.z, 0.16, thumbsUpBlend)
        )
        .normalize();
    }

    if (meta && hasObject && tBend > 0.22) {
      const clearance = 0.0022 * meta.hs;
      const minProxThumbDist = objR + meta.thumbProxRadius + clearance;
      const dxT = pocketX - meta.thumbX;
      const dzT = pocketZ - meta.thumbZ;
      const dT = Math.hypot(dxT, dzT);
      const alphaT = Math.atan2(dzT, dxT);
      const halfSpread = Math.asin(
        Math.min(0.995, minProxThumbDist / Math.max(minProxThumbDist, dT))
      );

      const xzLen = Math.hypot(_vProx.x, _vProx.z);
      const endX = meta.thumbX + _vProx.x * meta.thumbProxLen;
      const endZ = meta.thumbZ + _vProx.z * meta.thumbProxLen;
      const curDist = segmentToPointDist2D(
        meta.thumbX,
        meta.thumbZ,
        endX,
        endZ,
        pocketX,
        pocketZ
      );

      if (
        curDist < minProxThumbDist ||
        (tBend >= 0.3 && Math.atan2(_vProx.z, _vProx.x) < alphaT + halfSpread)
      ) {
        const curBeta = Math.atan2(_vProx.z, _vProx.x);
        const safeBeta =
          tBend >= 0.22
            ? Math.max(curBeta, alphaT + halfSpread)
            : Math.min(curBeta, alphaT - halfSpread);
        const effXZ = Math.max(0.45, xzLen);
        _vProx.x = Math.cos(safeBeta) * effXZ;
        _vProx.z = Math.sin(safeBeta) * effXZ;
        const maxAbsY = Math.sqrt(Math.max(0.02, 1 - effXZ * effXZ));
        _vProx.y = THREE.MathUtils.clamp(_vProx.y, -maxAbsY, maxAbsY);
        _vProx.normalize();
      }
    }

    evalPiecewiseVec3(
      tBend,
      [-0.14, -thumbSign * 0.56, 0.82],
      [0.12, -thumbSign * 0.58, 0.8],
      [0.86, -thumbSign * 0.34, 0.3],
      [0.72, -thumbSign * 0.62, 0.18],
      _vOpp
    );

    _vZ.copy(_vOpp).addScaledVector(_vProx, -_vOpp.dot(_vProx));
    if (_vZ.lengthSq() < 1e-5) {
      _vZ.set(0, -thumbSign, 0).addScaledVector(_vProx, _vProx.y * thumbSign);
    }
    _vZ.normalize();
    _vY.crossVectors(_vZ, _vProx).normalize();

    _matBasis.makeBasis(_vProx, _vY, _vZ);
    side.thumb.quaternion.setFromRotationMatrix(_matBasis);

    if (side.thumbDistal) {
      let thumbDistCurl = evalPiecewiseScalar(tBend, 0.0, 0.24, 1.12, 1.32);
      if (thumbsUpBlend > 0.005) {
        thumbDistCurl = THREE.MathUtils.lerp(thumbDistCurl, 0.0, thumbsUpBlend);
      }

      if (meta && hasObject && tBend > 0.22) {
        const clearance = 0.0022 * meta.hs;
        const minDistThumbDist = objR + meta.thumbDistRadius + clearance;
        const ipX = meta.thumbX + _vProx.x * meta.thumbProxLen;
        const ipZ = meta.thumbZ + _vProx.z * meta.thumbProxLen;

        const evalThumbDistMinD = (curl: number): number => {
          const cosC = Math.cos(curl);
          const sinC = Math.sin(curl);
          const dx = cosC * _vProx.x + sinC * _vZ.x;
          const dz = cosC * _vProx.z + sinC * _vZ.z;
          const tipX = ipX + dx * meta.thumbDistLen;
          const tipZ = ipZ + dz * meta.thumbDistLen;
          return segmentToPointDist2D(ipX, ipZ, tipX, tipZ, pocketX, pocketZ);
        };

        if (evalThumbDistMinD(thumbDistCurl) < minDistThumbDist) {
          let lo = 0;
          let hi = thumbDistCurl;
          if (evalThumbDistMinD(lo) < minDistThumbDist) {
            let bestC = lo;
            let bestD = evalThumbDistMinD(lo);
            for (let step = 1; step <= 6; step++) {
              const testC = -step * 0.1;
              const d = evalThumbDistMinD(testC);
              if (d > bestD) {
                bestD = d;
                bestC = testC;
              }
              if (bestD >= minDistThumbDist) break;
            }
            thumbDistCurl = bestC;
          } else {
            for (let iter = 0; iter < 10; iter++) {
              const mid = 0.5 * (lo + hi);
              if (evalThumbDistMinD(mid) >= minDistThumbDist) {
                lo = mid;
              } else {
                hi = mid;
              }
            }
            thumbDistCurl = lo;
          }
        }
      }

      side.thumbDistal.rotation.set(0, -thumbDistCurl, 0);
    }
  }
}

export function applySculptedHandGripPose(
  targets: SculptedHandRigTargets | null | undefined,
  rightGripOrPose: number | HandPoseState,
  leftGripOrPose: number | HandPoseState = rightGripOrPose,
  rightObjectRadius = 0,
  leftObjectRadius = 0
): void {
  if (!targets) return;
  applySideHandGrip(targets.right, rightGripOrPose, rightObjectRadius);
  applySideHandGrip(targets.left, leftGripOrPose, leftObjectRadius);
}

export interface HoofMittenHandBuildOptions {
  sideSign: 1 | -1;
  handDir: THREE.Vector3;
  wristRadius: number;
  handScale: number;
  hoofColorHex: string;
  material: THREE.Material;
  qualityResolution?: number;
}

/**
 * Builds a watertight, Taubin-smoothed sculpted storybook horse hoof-mitten hand mesh
 * with a rounded palm dome, curled mitten-finger lobe, and distinct curved opposable thumb,
 * oriented in the exact wrist-anchored `computeSculptedHandBasis` frame.
 */
export function buildHoofMittenHandGroup(opts: HoofMittenHandBuildOptions): THREE.Group {
  const {
    sideSign,
    handDir,
    wristRadius,
    handScale,
    hoofColorHex,
    material,
    qualityResolution = 36,
  } = opts;

  const isLeft = sideSign === 1;
  const prefix = isLeft ? 'Left' : 'Right';
  const thumbSign: 1 | -1 = isLeft ? 1 : -1;
  const hs = Math.max(0.5, handScale);
  const basis = computeSculptedHandBasis(sideSign, handDir);

  const handRoot = new THREE.Group();
  handRoot.name = `${prefix}HoofMittenHand`;
  handRoot.userData.sideSign = sideSign;
  handRoot.quaternion.copy(basis.quaternion);

  const wristR = Math.max(0.026, wristRadius) * hs;

  const evalHoofMittenSdf = (px: number, py: number, pz: number): number => {
    // 1. Wrist plug tucked smoothly inside the chestnut fur cuff + extended mitten palm dome
    const dPalm = sdOvalCapsuleZ(
      px,
      py,
      pz,
      -0.014 * hs,
      0,
      -0.002 * hs,
      0.064 * hs,
      0,
      0.003 * hs,
      wristR * 0.94,
      0.036 * hs,
      wristR * 0.84,
      0.028 * hs
    );

    // 2. Broad curled mitten-finger lobe arching distally then hooking medially (+Z inward toward thigh)
    const dMittenUpper = sdOvalCapsuleZ(
      px,
      py,
      pz,
      0.054 * hs,
      -thumbSign * 0.004 * hs,
      0.002 * hs,
      0.100 * hs,
      -thumbSign * 0.008 * hs,
      0.018 * hs,
      0.032 * hs,
      0.025 * hs,
      0.025 * hs,
      0.021 * hs
    );
    const dMittenTip = sdOvalCapsuleZ(
      px,
      py,
      pz,
      0.098 * hs,
      -thumbSign * 0.008 * hs,
      0.018 * hs,
      0.086 * hs,
      -thumbSign * 0.012 * hs,
      0.044 * hs,
      0.024 * hs,
      0.019 * hs,
      0.020 * hs,
      0.017 * hs
    );
    const dMitten = smin(dMittenUpper, dMittenTip, 0.012 * hs);
    let dHand = smin(dPalm, dMitten, 0.014 * hs);

    // 3. Distinct curved opposable thumb on the front (+thumbSign * Y) curving inward (+Z)
    const dThumbProx = sdTaperedCapsule(
      px,
      py,
      pz,
      0.036 * hs,
      thumbSign * 0.016 * hs,
      0.004 * hs,
      0.068 * hs,
      thumbSign * 0.038 * hs,
      0.016 * hs,
      0.016 * hs,
      0.0145 * hs
    );
    const dThumbDist = sdTaperedCapsule(
      px,
      py,
      pz,
      0.068 * hs,
      thumbSign * 0.038 * hs,
      0.016 * hs,
      0.082 * hs,
      thumbSign * 0.025 * hs,
      0.037 * hs,
      0.0142 * hs,
      0.0125 * hs
    );
    const dThumb = smin(dThumbProx, dThumbDist, 0.008 * hs);

    // Smooth thumb base saddle into palm while preserving crisp open U-gap between thumb tip & mitten lobe
    dHand = smin(dHand, dThumb, 0.0075 * hs);

    // Subtle crisp C-channel notch between curled thumb and mitten palm to keep gap cleanly open
    const dNotch = sdEllipsoid(
      px,
      py,
      pz,
      0.068 * hs,
      thumbSign * 0.012 * hs,
      0.030 * hs,
      0.014 * hs,
      0.011 * hs,
      0.016 * hs
    );
    dHand = smax(dHand, -dNotch, 0.003 * hs);
    return dHand;
  };

  const minX = -0.048 * hs;
  const maxX = 0.134 * hs;
  const minY = -0.062 * hs;
  const maxY = 0.062 * hs;
  const minZ = -0.046 * hs;
  const maxZ = 0.072 * hs;

  const voxelSize =
    qualityResolution >= 32
      ? Math.max(0.0024, 0.0027 * hs)
      : Math.max(0.0032, 0.0036 * hs);

  const nx = Math.min(72, Math.max(24, Math.ceil((maxX - minX) / voxelSize)));
  const ny = Math.min(56, Math.max(20, Math.ceil((maxY - minY) / voxelSize)));
  const nz = Math.min(56, Math.max(20, Math.ceil((maxZ - minZ) / voxelSize)));
  const dx = (maxX - minX) / nx;
  const dy = (maxY - minY) / ny;
  const dz = (maxZ - minZ) / nz;

  const sx = nx + 1;
  const sy = ny + 1;
  const sz = nz + 1;
  const field = new Float32Array(sx * sy * sz);
  field.fill(1e3);
  const evaluated = new Uint8Array(sx * sy * sz);

  const idxOf = (ix: number, iy: number, iz: number) => ix + sx * (iy + sy * iz);
  const sampleAt = (ix: number, iy: number, iz: number): number => {
    const id = idxOf(ix, iy, iz);
    if (evaluated[id]) return field[id];
    const val = evalHoofMittenSdf(minX + ix * dx, minY + iy * dy, minZ + iz * dz);
    field[id] = val;
    evaluated[id] = 1;
    return val;
  };

  const macroDiag = Math.hypot(dx * 2, dy * 2, dz * 2);
  const cullThreshold = macroDiag * 1.45;
  const cVals = new Float32Array(8);
  const edgeVertIds = new Int32Array(12);
  const vertMap = new Map<number, number>();
  const positions: number[] = [];
  const indices: number[] = [];

  const getEdgeVertex = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    v0: number,
    v1: number
  ): number => {
    let a = idxOf(x0, y0, z0);
    let b = idxOf(x1, y1, z1);
    let ax = x0;
    let ay = y0;
    let az = z0;
    let bx = x1;
    let by = y1;
    let bz = z1;
    let va = v0;
    let vb = v1;
    if (a > b) {
      const tmp = a;
      a = b;
      b = tmp;
      ax = x1;
      ay = y1;
      az = z1;
      bx = x0;
      by = y0;
      bz = z0;
      va = v1;
      vb = v0;
    }
    const axis = bx > ax ? 0 : by > ay ? 1 : 2;
    const key = a * 3 + axis;
    const existing = vertMap.get(key);
    if (existing !== undefined) return existing;

    const denom = vb - va;
    const t = Math.abs(denom) > 1e-8 ? THREE.MathUtils.clamp(-va / denom, 0.02, 0.98) : 0.5;
    const vx = minX + (ax + (bx - ax) * t) * dx;
    const vy = minY + (ay + (by - ay) * t) * dy;
    const vz = minZ + (az + (bz - az) * t) * dz;
    const newId = positions.length / 3;
    positions.push(vx, vy, vz);
    vertMap.set(key, newId);
    return newId;
  };

  for (let mz = 0; mz < nz; mz += 2) {
    const zHi = Math.min(nz, mz + 2);
    for (let my = 0; my < ny; my += 2) {
      const yHi = Math.min(ny, my + 2);
      for (let mx = 0; mx < nx; mx += 2) {
        const xHi = Math.min(nx, mx + 2);
        const v000 = sampleAt(mx, my, mz);
        const v100 = sampleAt(xHi, my, mz);
        const v010 = sampleAt(mx, yHi, mz);
        const v110 = sampleAt(xHi, yHi, mz);
        const v001 = sampleAt(mx, my, zHi);
        const v101 = sampleAt(xHi, my, zHi);
        const v011 = sampleAt(mx, yHi, zHi);
        const v111 = sampleAt(xHi, yHi, zHi);

        if (
          v000 > cullThreshold &&
          v100 > cullThreshold &&
          v010 > cullThreshold &&
          v110 > cullThreshold &&
          v001 > cullThreshold &&
          v101 > cullThreshold &&
          v011 > cullThreshold &&
          v111 > cullThreshold
        ) {
          continue;
        }
        if (
          v000 < -cullThreshold &&
          v100 < -cullThreshold &&
          v010 < -cullThreshold &&
          v110 < -cullThreshold &&
          v001 < -cullThreshold &&
          v101 < -cullThreshold &&
          v011 < -cullThreshold &&
          v111 < -cullThreshold
        ) {
          continue;
        }

        for (let iz = mz; iz < zHi; iz++) {
          for (let iy = my; iy < yHi; iy++) {
            for (let ix = mx; ix < xHi; ix++) {
              cVals[0] = sampleAt(ix, iy, iz);
              cVals[1] = sampleAt(ix + 1, iy, iz);
              cVals[2] = sampleAt(ix + 1, iy + 1, iz);
              cVals[3] = sampleAt(ix, iy + 1, iz);
              cVals[4] = sampleAt(ix, iy, iz + 1);
              cVals[5] = sampleAt(ix + 1, iy, iz + 1);
              cVals[6] = sampleAt(ix + 1, iy + 1, iz + 1);
              cVals[7] = sampleAt(ix, iy + 1, iz + 1);

              let cubeIndex = 0;
              if (cVals[0] < 0) cubeIndex |= 1;
              if (cVals[1] < 0) cubeIndex |= 2;
              if (cVals[2] < 0) cubeIndex |= 4;
              if (cVals[3] < 0) cubeIndex |= 8;
              if (cVals[4] < 0) cubeIndex |= 16;
              if (cVals[5] < 0) cubeIndex |= 32;
              if (cVals[6] < 0) cubeIndex |= 64;
              if (cVals[7] < 0) cubeIndex |= 128;

              const edges = edgeTable[cubeIndex];
              if (edges === 0) continue;

              for (let e = 0; e < 12; e++) {
                if (edges & (1 << e)) {
                  const [cA, cB] = MC_EDGE_CORNERS[e];
                  const oA = MC_CORNER_OFFSETS[cA];
                  const oB = MC_CORNER_OFFSETS[cB];
                  edgeVertIds[e] = getEdgeVertex(
                    ix + oA[0],
                    iy + oA[1],
                    iz + oA[2],
                    ix + oB[0],
                    iy + oB[1],
                    iz + oB[2],
                    cVals[cA],
                    cVals[cB]
                  );
                }
              }

              const triOffset = cubeIndex * 16;
              for (let t = 0; t < 16; t += 3) {
                const e0 = triTable[triOffset + t];
                if (e0 === -1) break;
                const e1 = triTable[triOffset + t + 1];
                const e2 = triTable[triOffset + t + 2];
                const a = edgeVertIds[e0];
                const b = edgeVertIds[e1];
                const c = edgeVertIds[e2];
                if (a !== b && b !== c && c !== a) {
                  indices.push(a, c, b);
                }
              }
            }
          }
        }
      }
    }
  }

  const vCount = positions.length / 3;
  const posArr = new Float32Array(positions);

  if (vCount > 0 && indices.length > 0) {
    const accum = new Float32Array(vCount * 3);
    const counts = new Uint16Array(vCount);
    const runLaplacian = (weight: number) => {
      accum.fill(0);
      counts.fill(0);
      for (let t = 0; t < indices.length; t += 3) {
        const i0 = indices[t];
        const i1 = indices[t + 1];
        const i2 = indices[t + 2];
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
      for (let i = 0; i < vCount; i++) {
        const c = counts[i];
        if (c === 0) continue;
        const inv = 1 / c;
        const i3 = i * 3;
        posArr[i3] += (accum[i3] * inv - posArr[i3]) * weight;
        posArr[i3 + 1] += (accum[i3 + 1] * inv - posArr[i3 + 1]) * weight;
        posArr[i3 + 2] += (accum[i3 + 2] * inv - posArr[i3 + 2]) * weight;
      }
    };
    for (let iter = 0; iter < 3; iter++) {
      runLaplacian(0.48);
      runLaplacian(-0.5);
    }
  }

  const baseCol = new THREE.Color(hoofColorHex);
  const darkCrease = baseCol.clone().multiplyScalar(0.84);
  const highlightCol = baseCol.clone().multiplyScalar(1.08);
  const tmpC = new THREE.Color();

  const uvs = new Float32Array(vCount * 2);
  const colors = new Float32Array(vCount * 3);
  const furCover = new Float32Array(vCount);
  for (let i = 0; i < vCount; i++) {
    const vx = posArr[i * 3];
    const vy = posArr[i * 3 + 1];
    const vz = posArr[i * 3 + 2];
    const phi = Math.atan2(vz, vy);
    uvs[i * 2] = (phi + Math.PI) / (Math.PI * 2);
    uvs[i * 2 + 1] = THREE.MathUtils.clamp((vx - minX) / (maxX - minX), 0, 1);

    const creaseT = smoothStep01((vz - 0.014 * hs) / (0.028 * hs));
    const dorsalT = smoothStep01((-vz - 0.006 * hs) / (0.022 * hs));
    tmpC.copy(baseCol).lerp(darkCrease, creaseT * 0.6).lerp(highlightCol, dorsalT * 0.45);
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aFurCover', new THREE.BufferAttribute(furCover, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = `${prefix}HoofMittenMesh`;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  handRoot.add(mesh);
  return handRoot;
}

