import * as THREE from 'three';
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

export function normalizeHandPoseState(input: number | HandPoseState): Required<Pick<HandPoseState, 'fingerBend' | 'thumbBend' | 'indexBend'>> & { preset?: HandGesturePresetId } {
  if (typeof input === 'number') {
    const g = THREE.MathUtils.clamp(Number.isFinite(input) ? input : 0, 0, 1);
    return { fingerBend: g, thumbBend: g, indexBend: g };
  }
  const fingerBend = THREE.MathUtils.clamp(Number.isFinite(input.fingerBend) ? input.fingerBend : 0, 0, 1);
  const thumbBend = THREE.MathUtils.clamp(Number.isFinite(input.thumbBend) ? input.thumbBend : fingerBend, 0, 1);
  const indexBend = THREE.MathUtils.clamp(
    typeof input.indexBend === 'number' && Number.isFinite(input.indexBend) ? input.indexBend : fingerBend,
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
  fingerDepth?: number;
  fingerRootSink?: number;
  thumbLength?: number;
  thumbBaseThickness?: number;
  thumbDepth?: number;
  thumbRootSink?: number;
  ballSize?: number;
  ballDepth?: number;
}

export interface HandGripKinematicsMeta {
  hs: number;
  palmLen: number;
  defaultHandleRadius: number;
  pocketX: number;
  defaultPocketZ: number;
  palmMaxInnerZ: number;
  palmMinDorsalZ: number;
  /** Compact (x, maxInnerZ) envelope sampled from actual sculpted palmGeo vertices. */
  palmUpperProfileX: number[];
  palmUpperProfileZ: number[];
  fingersX: number;
  fingersZ: number;
  maxFingerProxRadius: number;
  fingerProxLens: number[];
  fingerDistLens: number[];
  fingerProxRadii: number[];
  fingerDistRadii: number[];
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
  fingers: THREE.Object3D | null;
  fingersProximals: THREE.Object3D[];
  fingersDistals: THREE.Object3D[];
  thumb: THREE.Object3D | null;
  thumbDistal: THREE.Object3D | null;
  gripPocket: THREE.Object3D | null;
  gripMeta: HandGripKinematicsMeta | null;
}

export interface SculptedHandRigTargets {
  left: SculptedHandSideNodes | null;
  right: SculptedHandSideNodes | null;
}

/** Shared wrist-plane pullback so forearm SDF hemisphere terminates strictly inside the palm base. */
export function computeForearmWristPull(wristRadius: number): number {
  return Math.min(0.014, Math.max(0.005, wristRadius * 0.36));
}

export const FOREARM_WRIST_TIP_SCALE = 1.0;

const _vProx = new THREE.Vector3();
const _vOpp = new THREE.Vector3();
const _vZ = new THREE.Vector3();
const _vY = new THREE.Vector3();
const _matBasis = new THREE.Matrix4();

function smoothStep01(x: number): number {
  const c = THREE.MathUtils.clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

function quinticStep01(x: number): number {
  const c = THREE.MathUtils.clamp(x, 0, 1);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function fillColorAndFurCoverAttrs(
  geo: THREE.BufferGeometry,
  color: THREE.Color,
  darkenTipFactor = 0
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  let maxX = 0.001;
  for (let i = 0; i < count; i++) {
    maxX = Math.max(maxX, Math.abs(pos.getX(i)));
  }
  for (let i = 0; i < count; i++) {
    const t = darkenTipFactor !== 0 ? THREE.MathUtils.clamp(pos.getX(i) / maxX, 0, 1) : 0;
    const shade = 1 - darkenTipFactor * t * t;
    colors[i * 3] = Math.min(1, color.r * shade);
    colors[i * 3 + 1] = Math.min(1, color.g * shade);
    colors[i * 3 + 2] = Math.min(1, color.b * shade);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aFurCover', new THREE.BufferAttribute(new Float32Array(count), 1));
  return geo;
}

interface PhalanxRootTaper {
  rearRY: number;
  rearRZ: number;
  rearCapScale?: number;
}

/**
 * Builds a watertight tapered ellipsoid-capsule oriented along +X from startX to endX,
 * with spherical joint caps so proximal/distal joints articulate cleanly with zero cracks.
 * When `rootTaper` is supplied and `startX < 0`, the buried rear portion (x < 0) smoothly
 * tapers down in thickness/width so it hides cleanly inside the palm without poking out.
 */
function createPhalanxGeometryX(
  startX: number,
  endX: number,
  ryStart: number,
  ryMid: number,
  ryEnd: number,
  rzStart: number,
  rzMid: number,
  rzEnd: number,
  radialSegs = 12,
  lengthSegs = 10,
  capRings = 4,
  rootTaper?: PhalanxRootTaper
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const totalRings = capRings + lengthSegs + capRings + 1;
  const len = Math.max(0.002, endX - startX);
  const useRootTaper = Boolean(rootTaper && startX < -1e-4);
  const rearRY = rootTaper ? rootTaper.rearRY : ryStart;
  const rearRZ = rootTaper ? rootTaper.rearRZ : rzStart;
  const rearCapScale = rootTaper?.rearCapScale ?? 0.92;

  const evalRadiusAtX = (x: number): [number, number] => {
    if (useRootTaper && x < 0) {
      const a = smoothStep01((x - startX) / Math.max(1e-4, -startX));
      return [
        THREE.MathUtils.lerp(rearRY, ryStart, a),
        THREE.MathUtils.lerp(rearRZ, rzStart, a),
      ];
    }
    const visibleStart = useRootTaper ? 0 : startX;
    const visibleSpan = Math.max(0.002, endX - visibleStart);
    const u = THREE.MathUtils.clamp((x - visibleStart) / visibleSpan, 0, 1);
    const h = u <= 0.5 ? u * 2 : (u - 0.5) * 2;
    const smooth = 0.5 - 0.5 * Math.cos(h * Math.PI);
    const ry = u <= 0.5 ? ryStart + (ryMid - ryStart) * smooth : ryMid + (ryEnd - ryMid) * smooth;
    const rz = u <= 0.5 ? rzStart + (rzMid - rzStart) * smooth : rzMid + (rzEnd - rzMid) * smooth;
    return [ry, rz];
  };

  for (let ringIdx = 0; ringIdx < totalRings; ringIdx++) {
    let x = startX;
    let ry = rearRY;
    let rz = rearRZ;
    let vCoord = 0;

    if (ringIdx < capRings) {
      const a = (ringIdx / capRings) * (Math.PI * 0.5);
      const s = Math.sin(a);
      const c = Math.cos(a);
      const capR = Math.min(rearRY, rearRZ) * rearCapScale;
      x = startX - c * capR;
      ry = Math.max(0.0004, rearRY * s);
      rz = Math.max(0.0004, rearRZ * s);
      vCoord = (ringIdx / totalRings) * 0.15;
    } else if (ringIdx <= capRings + lengthSegs) {
      const u = (ringIdx - capRings) / lengthSegs;
      x = startX + u * len;
      [ry, rz] = evalRadiusAtX(x);
      vCoord = 0.15 + u * 0.7;
    } else {
      const cIdx = ringIdx - (capRings + lengthSegs);
      const a = (1 - cIdx / capRings) * (Math.PI * 0.5);
      const s = Math.sin(a);
      const c = Math.cos(a);
      const capR = Math.min(ryEnd, rzEnd) * 0.92;
      x = endX + c * capR;
      ry = Math.max(0.0004, ryEnd * s);
      rz = Math.max(0.0004, rzEnd * s);
      vCoord = 0.85 + (cIdx / capRings) * 0.15;
    }

    for (let seg = 0; seg <= radialSegs; seg++) {
      const phi = (seg / radialSegs) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      positions.push(x, cosP * ry, sinP * rz);
      uvs.push(seg / radialSegs, vCoord);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < totalRings - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b);
      indices.push(d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface SculptedPalmParams {
  palmLen: number;
  wristRadius: number;
  palmBaseThickness: number;
  palmHalfW: number;
  palmHalfT: number;
  thumbSign: number;
  hs: number;
  palmRoundness: number;
  ballSize: number;
  ballDepth: number;
  fingerRootSink: number;
}

/**
 * Evaluates the palm's nominal half-width and half-thickness at longitudinal position `x`
 * (used both by the palm loft and by finger/thumb root thickness hiding).
 */
function evalPalmEnvelopeAtX(
  x: number,
  params: SculptedPalmParams
): { wRadius: number; tRadius: number; u: number; shapeBlend: number } {
  const {
    palmLen,
    wristRadius,
    palmBaseThickness,
    palmHalfW,
    palmHalfT,
    palmRoundness,
    fingerRootSink,
  } = params;

  const wristPull = computeForearmWristPull(wristRadius);
  const startX = -wristPull;
  const spanX = Math.max(0.01, palmLen - startX);
  const u = THREE.MathUtils.clamp((x - startX) / spanX, 0, 1);
  const uPalm = THREE.MathUtils.clamp(x / Math.max(0.01, palmLen), 0, 1);

  const roundness = THREE.MathUtils.clamp(palmRoundness, 0, 1);
  const wristMatchR = wristRadius * FOREARM_WRIST_TIP_SCALE * palmBaseThickness;
  const effectiveHalfT = palmHalfT * (0.86 + roundness * 0.42);

  // C2-continuous S-curves starting at wr (uPalm=0) so the circular wrist matches the forearm and flows seamlessly into the palm
  const widthBulb = quinticStep01(uPalm / 0.72);
  const thickBulb = quinticStep01(uPalm / 0.5);

  const bellySwell = Math.sin(smoothStep01((uPalm - 0.16) / 0.72) * Math.PI) * (0.04 + roundness * 0.06);
  const distalArchTaper = 1 - (0.05 + (1 - roundness) * 0.03) * smoothStep01((uPalm - 0.78) / 0.22);

  // Subtle metacarpal thickness cushion along the distal ridge so hidden finger bases stay enclosed
  const ridgeCushion =
    Math.sin(smoothStep01((uPalm - 0.5) / 0.5) * Math.PI) * (0.04 + fingerRootSink * 0.14);
  const distalThickTaper = 1 - 0.1 * smoothStep01((uPalm - 0.86) / 0.14);

  const targetW = palmHalfW * (1 + bellySwell) * distalArchTaper;
  const targetT =
    Math.max(wristRadius * 0.34, effectiveHalfT) *
    (1 + bellySwell * 0.65 + ridgeCushion) *
    distalThickTaper;

  const wRadius = THREE.MathUtils.lerp(wristMatchR, targetW, widthBulb);
  const tRadius = THREE.MathUtils.lerp(wristMatchR, targetT, thickBulb);
  const shapeBlend = smoothStep01((uPalm - 0.02) / 0.38);

  return { wRadius, tRadius, u, shapeBlend };
}

/**
 * Builds an organic, watertight lofted palm mesh that:
 * 1) Tucks seamlessly inside the circular forearm wrist end with an exact 360-degree match at u=0.
 * 2) Curves smoothly outward into the palm bulb with C2 tangent continuity (zero harsh angle).
 * 3) Sculpts the thumb ball (thenar eminence) continuously into the radial-palmar surface with zero seam.
 */
function createSculptedPalmGeometry(params: SculptedPalmParams): THREE.BufferGeometry {
  const {
    palmLen,
    wristRadius,
    palmBaseThickness,
    thumbSign,
    hs,
    palmRoundness,
    ballSize,
    ballDepth,
  } = params;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const bodyStations = 22;
  const tuckRings = 3; // st 0, 1, 2 buried smoothly inside forearm
  const distalCapRings = 2; // st bodyStations+tuckRings+1 .. +2 rounded distal dome
  const totalRings = tuckRings + (bodyStations + 1) + distalCapRings;
  const radialSegs = 32;

  const wristPull = computeForearmWristPull(wristRadius);
  const startX = -wristPull;
  const spanX = Math.max(0.01, palmLen - startX);
  const wristMatchR = wristRadius * FOREARM_WRIST_TIP_SCALE * palmBaseThickness;

  const roundness = THREE.MathUtils.clamp(palmRoundness, 0, 1);
  const palmSuperExp =
    roundness <= 0.45
      ? THREE.MathUtils.lerp(0.76, 0.96, roundness / 0.45)
      : THREE.MathUtils.lerp(0.96, 1.0, (roundness - 0.45) / 0.55);

  const bSize = THREE.MathUtils.clamp(ballSize, 0.45, 1.75);
  const bDepth = THREE.MathUtils.clamp(ballDepth, 0, 1);
  const thenarUCenter = THREE.MathUtils.lerp(0.42, 0.34, bDepth);
  const thenarUSigma = 0.18 + 0.055 * bSize;
  const thenarProminence = 0.0135 * hs * bSize * THREE.MathUtils.lerp(1.25, 0.14, bDepth);

  for (let rIdx = 0; rIdx < totalRings; rIdx++) {
    let x = startX;
    let wRadius = wristMatchR;
    let tRadius = wristMatchR;
    let u = 0;
    let shapeBlend = 0;
    let capShrink = 1.0;

    if (rIdx < tuckRings) {
      // Rounded spherical sleeve tucked smoothly inside the forearm wrist ball (zero flat shelf on bends)
      if (rIdx === 0) {
        x = startX - 0.007;
        capShrink = 0.22;
      } else if (rIdx === 1) {
        x = startX - 0.0045;
        capShrink = 0.68;
      } else {
        x = startX - 0.0018;
        capShrink = 0.93;
      }
      wRadius = wristMatchR;
      tRadius = wristMatchR;
      u = 0;
      shapeBlend = 0;
    } else if (rIdx <= tuckRings + bodyStations) {
      u = (rIdx - tuckRings) / bodyStations;
      x = startX + u * spanX;
      const env = evalPalmEnvelopeAtX(x, params);
      wRadius = env.wRadius;
      tRadius = env.tRadius;
      shapeBlend = env.shapeBlend;
      capShrink = 1.0;
    } else {
      const capStep = rIdx - (tuckRings + bodyStations);
      u = 1;
      const env = evalPalmEnvelopeAtX(palmLen, params);
      wRadius = env.wRadius;
      tRadius = env.tRadius;
      shapeBlend = env.shapeBlend;
      const domeLen = 0.0075 * hs * (0.72 + roundness * 0.55);
      if (capStep === 1) {
        x = palmLen + domeLen * 0.56;
        capShrink = 0.72;
      } else {
        x = palmLen + domeLen;
        capShrink = 0.16;
      }
    }

    const activeExp = THREE.MathUtils.lerp(1.0, palmSuperExp, shapeBlend);
    const radialBulge =
      Math.sin(smoothStep01((u - 0.12) / 0.64) * Math.PI) *
      0.0038 *
      hs *
      (0.7 + 0.3 * bSize) *
      shapeBlend;
    const cupDepth =
      Math.sin(smoothStep01((u - 0.26) / 0.56) * Math.PI) *
      0.0032 *
      hs *
      (1 - roundness * 0.7) *
      shapeBlend;

    // Continuous Gaussian longitudinal envelope for the integrated thumb ball (zero at wrist u=0)
    const duThenar = (u - thenarUCenter) / Math.max(0.08, thenarUSigma);
    const thenarLong =
      Math.exp(-0.5 * duThenar * duThenar) *
      smoothStep01((u - 0.06) / 0.22) *
      (1 - smoothStep01((u - 0.78) / 0.2));

    for (let s = 0; s <= radialSegs; s++) {
      const phi = (s / radialSegs) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const shapedCos = Math.sign(cosP) * Math.pow(Math.abs(cosP), activeExp);
      const shapedSin = Math.sign(sinP) * Math.pow(Math.abs(sinP), activeExp);
      const effCos = THREE.MathUtils.lerp(shapedCos, cosP, 0.55 + roundness * 0.18);
      const effSin = THREE.MathUtils.lerp(shapedSin, sinP, 0.55 + roundness * 0.18);

      let y = effCos * wRadius * capShrink;
      if (cosP * thumbSign > 0) {
        y += cosP * radialBulge * capShrink;
      }

      let z = effSin * tRadius * capShrink;
      if (sinP > 0.2) {
        const centerMask = Math.max(0, 1 - Math.abs(cosP) * 1.15);
        z -= cupDepth * sinP * centerMask * capShrink;
      }

      // Unified smooth thenar eminence sculpted directly into palmar-radial quadrant (zero back-of-hand poke)
      if (thenarLong > 1e-4 && capShrink > 0.5) {
        const radMask = smoothStep01((cosP * thumbSign + 0.22) / 1.12);
        const palmMask = smoothStep01((sinP + 0.14) / 0.96);
        const mound = thenarLong * radMask * palmMask * capShrink;
        if (mound > 1e-4) {
          z += mound * thenarProminence;
          y += thumbSign * mound * thenarProminence * 0.56;
        }
      }

      positions.push(x, y, z);
      uvs.push(s / radialSegs, u);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < totalRings - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, b, d);
      indices.push(d, b, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Computes orthonormal right-handed hand basis (X = distal fingers, Z = inner palm normal, Y = Z x X).
 * On Left hand (+1): +Y is anterior/thumb side (+T).
 * On Right hand (-1): -Y is anterior/thumb side (+T).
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
    fingerDepth = 0.45,
    fingerRootSink = 0.78,
    thumbLength = 1.0,
    thumbBaseThickness = 1.0,
    thumbDepth = 0.42,
    thumbRootSink = 0.78,
    ballSize = 1.0,
    ballDepth = 0.36,
  } = opts;

  const isLeft = sideSign === 1;
  const prefix = isLeft ? 'Left' : 'Right';
  const thumbSign = isLeft ? 1 : -1;
  const hs = Math.max(0.5, handScale);

  const handLenMul = THREE.MathUtils.clamp(handLength, 0.55, 1.65);
  const palmThickMul = THREE.MathUtils.clamp(palmThickness, 0.5, 1.75);
  const palmBaseMul = THREE.MathUtils.clamp(palmBaseThickness, 0.55, 1.65);
  const roundness = THREE.MathUtils.clamp(palmRoundness, 0, 1);
  const fLenMul = THREE.MathUtils.clamp(fingerLength, 0.5, 1.7);
  const fThickMul = THREE.MathUtils.clamp(fingerThickness, 0.55, 1.75);
  const fDepth = THREE.MathUtils.clamp(fingerDepth, 0, 1);
  const fSink = THREE.MathUtils.clamp(fingerRootSink, 0, 1);
  const tLenMul = THREE.MathUtils.clamp(thumbLength, 0.5, 1.7);
  const tBaseMul = THREE.MathUtils.clamp(thumbBaseThickness, 0.55, 1.65);
  const tDepth = THREE.MathUtils.clamp(thumbDepth, 0, 1);
  const tSink = THREE.MathUtils.clamp(thumbRootSink, 0, 1);
  const bSizeMul = THREE.MathUtils.clamp(ballSize, 0.45, 1.75);
  const bDepth = THREE.MathUtils.clamp(ballDepth, 0, 1);

  const D = handDir.clone().normalize();
  const T = new THREE.Vector3(0, 0, 1).addScaledVector(D, -D.z);
  if (T.lengthSq() < 1e-4) {
    T.set(0, 1, 0).addScaledVector(D, -D.y);
  }
  T.normalize();

  // Inner palm normal points inward toward body when arms hang down (-X for left, +X for right)
  const palmOut = (
    isLeft ? new THREE.Vector3().crossVectors(D, T) : new THREE.Vector3().crossVectors(T, D)
  ).normalize();
  const Yaxis = new THREE.Vector3().crossVectors(palmOut, D).normalize();

  const handRoot = new THREE.Group();
  handRoot.name = `${prefix}SculptedHand`;
  handRoot.userData.sideSign = sideSign;
  handRoot.userData.isSculptedHand = true;
  _matBasis.makeBasis(D, Yaxis, palmOut);
  handRoot.quaternion.setFromRotationMatrix(_matBasis);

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

  const palmLen = 0.068 * hs * handLenMul;
  const palmHalfW = Math.max(wristRadius * 0.96, 0.034) * hs * widthFactor;
  const palmHalfT = Math.max(wristRadius * 0.44, 0.0155) * hs * palmThickMul;

  const baseColor = new THREE.Color(handColorHex);
  const attachMesh = (parent: THREE.Object3D, geo: THREE.BufferGeometry, name: string, shade = 0) => {
    fillColorAndFurCoverAttrs(geo, baseColor, shade);
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // 1. Unified Sculpted Palm + Seamless Circular Wrist Taper + Integrated Thumb Ball
  const palmParams: SculptedPalmParams = {
    palmLen,
    wristRadius,
    palmBaseThickness: palmBaseMul,
    palmHalfW,
    palmHalfT,
    thumbSign,
    hs,
    palmRoundness: roundness,
    ballSize: bSizeMul,
    ballDepth: bDepth,
    fingerRootSink: fSink,
  };
  const palmGeo = createSculptedPalmGeometry(palmParams);
  attachMesh(handRoot, palmGeo, `${prefix}HandPalm`, 0.04);

  // Sample exact upper (+Z inner palm) and dorsal (-Z back of hand) vertex envelopes from generated palmGeo
  const palmPosAttr = palmGeo.attributes.position as THREE.BufferAttribute;
  let palmMinX = Infinity;
  let palmMaxX = -Infinity;
  let palmMaxInnerZ = 0;
  let palmMinDorsalZ = 0;
  for (let i = 0; i < palmPosAttr.count; i++) {
    const vx = palmPosAttr.getX(i);
    const vz = palmPosAttr.getZ(i);
    if (vx < palmMinX) palmMinX = vx;
    if (vx > palmMaxX) palmMaxX = vx;
    if (vx > palmLen * 0.12 && vz > palmMaxInnerZ) palmMaxInnerZ = vz;
    if (vx > palmLen * 0.12 && vz < palmMinDorsalZ) palmMinDorsalZ = vz;
  }
  const profileBins = 32;
  const palmUpperProfileX = new Array<number>(profileBins);
  const palmUpperProfileZ = new Array<number>(profileBins).fill(-Infinity);
  const binSpan = Math.max(1e-4, palmMaxX - palmMinX);
  for (let b = 0; b < profileBins; b++) {
    palmUpperProfileX[b] = palmMinX + ((b + 0.5) / profileBins) * binSpan;
  }
  for (let i = 0; i < palmPosAttr.count; i++) {
    const vx = palmPosAttr.getX(i);
    const vz = palmPosAttr.getZ(i);
    const b = Math.min(profileBins - 1, Math.max(0, Math.floor(((vx - palmMinX) / binSpan) * profileBins)));
    if (vz > palmUpperProfileZ[b]) {
      palmUpperProfileZ[b] = vz;
    }
  }
  for (let b = 0; b < profileBins; b++) {
    if (!Number.isFinite(palmUpperProfileZ[b])) {
      palmUpperProfileZ[b] = palmMaxInnerZ;
    }
  }

  // 2. Inner-Palm Grip Pocket Marker (exact position computed after finger & thumb radii are measured below)
  const gripPocket = new THREE.Object3D();
  gripPocket.name = `${prefix}HandGripPocket`;
  handRoot.add(gripPocket);

  // 3. Articulated Fingers Group (MCP hinge sunken lengthwise by fingerDepth & hidden thickness-wise by fingerRootSink)
  const fingersX = palmLen * THREE.MathUtils.lerp(0.99, 0.72, fDepth);
  const fingersZ = 0.0006 * hs;
  const fingerDepthReachComp = (palmLen * 0.96 - fingersX) * 0.55;
  const palmAtFingers = evalPalmEnvelopeAtX(fingersX, palmParams);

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
  const baseProxLen = 0.044 * hs * fLenMul + fingerDepthReachComp;
  const baseDistLen = 0.038 * hs * fLenMul;

  const lengthScalesByCount: Record<number, number[]> = {
    1: [1.04],
    2: [1.02, 0.94],
    3: [0.95, 1.04, 0.84],
    4: [0.93, 1.03, 0.96, 0.78],
  };
  const radiusScalesByCount: Record<number, number[]> = {
    1: [1.22],
    2: [1.14, 1.08],
    3: [1.05, 1.08, 0.96],
    4: [1.0, 1.02, 0.97, 0.86],
  };
  const lenTable = lengthScalesByCount[fingerCount] ?? lengthScalesByCount[4];
  const radTable = radiusScalesByCount[fingerCount] ?? radiusScalesByCount[4];

  const spreadClamped = THREE.MathUtils.clamp(fingerSpread, 0.1, 1.0);
  const fanSpanRad = (spreadClamped - 0.1) * 0.24;
  const usableEdgeW = palmHalfW * (fingerCount === 1 ? 0 : 0.74);
  const fingerBaseRY =
    (fingerCount === 1 ? 0.0095 : fingerCount === 2 ? 0.0078 : fingerCount === 3 ? 0.007 : 0.0062) *
    hs;
  const fingerBaseRZ = fingerBaseRY * 1.06;

  for (let f = 0; f < fingerCount; f++) {
    // f = 0 is index (closest to +T thumb side), f = fingerCount-1 is pinky (closest to -T)
    const frac = fingerCount === 1 ? 0 : (f / (fingerCount - 1)) * 2 - 1; // -1 .. +1
    const yBase = thumbSign * (-frac) * usableEdgeW;
    const lenScale = lenTable[f] ?? 1;
    const radScale = radTable[f] ?? 1;
    const splayAngle = thumbSign * (-frac) * fanSpanRad;

    const ry0 = fingerBaseRY * radScale;
    const rz0 = fingerBaseRZ * radScale;
    const baseThickScale = fThickMul * (1 + fDepth * 0.08);
    const midThickScale = 0.35 + 0.65 * fThickMul;
    const endThickScale = 0.55 + 0.45 * fThickMul;

    // Local palm half-thickness at this exact finger's Y slot so the buried base hides completely inside the palm
    const yNorm = Math.min(0.88, Math.abs(yBase) / Math.max(0.01, palmAtFingers.wRadius));
    const localPalmZ = palmAtFingers.tRadius * Math.sqrt(Math.max(0.28, 1 - yNorm * yNorm));

    const rawBaseRZ = rz0 * baseThickScale * 1.02;
    const sunkBaseRZ = Math.min(rawBaseRZ * 0.82, localPalmZ * 0.74);
    const effBaseRZ = THREE.MathUtils.lerp(rawBaseRZ, sunkBaseRZ, fSink);
    const rearRY = ry0 * baseThickScale * THREE.MathUtils.lerp(0.98, 0.74, fSink);
    const rearRZ = Math.min(
      effBaseRZ * THREE.MathUtils.lerp(0.96, 0.48, fSink),
      localPalmZ * THREE.MathUtils.lerp(0.92, 0.42, fSink)
    );
    const fingerEmbedBack =
      -Math.min(0.0085 * hs, localPalmZ * 0.74) * (0.35 + fDepth * 0.75);

    const fProxLen = baseProxLen * lenScale;
    const proxGeo = createPhalanxGeometryX(
      fingerEmbedBack,
      fProxLen,
      ry0 * baseThickScale * 1.02,
      ry0 * midThickScale * 0.94,
      ry0 * endThickScale * 0.86,
      effBaseRZ,
      rz0 * midThickScale * 0.94,
      rz0 * endThickScale * 0.86,
      12,
      9,
      3,
      {
        rearRY,
        rearRZ,
        rearCapScale: THREE.MathUtils.lerp(0.88, 0.48, fSink),
      }
    );
    const proxHolder = new THREE.Group();
    proxHolder.name = `${prefix}FingerProx_${f}`;
    proxHolder.userData.baseSplayZ = splayAngle;
    proxHolder.position.set(0, yBase, 0);
    proxHolder.rotation.z = splayAngle;
    fingers.add(proxHolder);
    fingersProximals.push(proxHolder);
    attachMesh(proxHolder, proxGeo, `${prefix}FingerProxMesh_${f}`, 0.05);

    // Distal Phalanx Pivot mounted right at THIS finger's exact PIP joint (fProxLen, 0, 0)
    const fDistLen = baseDistLen * lenScale;
    const distPivot = new THREE.Group();
    distPivot.name = `${prefix}HandFingerDistal_${f}`;
    distPivot.userData.sideSign = sideSign;
    distPivot.position.set(fProxLen, 0, 0);
    proxHolder.add(distPivot);
    fingersDistals.push(distPivot);

    const distGeo = createPhalanxGeometryX(
      0,
      fDistLen,
      ry0 * endThickScale * 0.84,
      ry0 * endThickScale * 0.78,
      ry0 * endThickScale * 0.64,
      rz0 * endThickScale * 0.84,
      rz0 * endThickScale * 0.78,
      rz0 * endThickScale * 0.62,
      10,
      7,
      3
    );
    attachMesh(distPivot, distGeo, `${prefix}FingerDistMesh_${f}`, 0.08);

    const proxMaxR = Math.max(effBaseRZ, rz0 * midThickScale * 0.94, rz0 * endThickScale * 0.86);
    const distMaxR = Math.max(rz0 * endThickScale * 0.84, rz0 * endThickScale * 0.78);
    fingerProxLens.push(fProxLen);
    fingerDistLens.push(fDistLen);
    fingerProxRadii.push(proxMaxR);
    fingerDistRadii.push(distMaxR);
  }

  // 4. Opposable Thumb (Sunk lengthwise by thumbDepth & thickness-wise by thumbRootSink; base thickness by thumbBaseThickness)
  const thumbX = palmLen * THREE.MathUtils.lerp(0.32, 0.14, tDepth);
  const palmAtThumb = evalPalmEnvelopeAtX(thumbX, palmParams);
  const thumbY = thumbSign * palmAtThumb.wRadius * THREE.MathUtils.lerp(0.9, 0.56, tDepth);
  const thumbZ = palmAtThumb.tRadius * THREE.MathUtils.lerp(0.46, 0.04, tSink);

  const thumb = new THREE.Group();
  thumb.name = `${prefix}HandThumb`;
  thumb.userData.sideSign = sideSign;
  thumb.position.set(thumbX, thumbY, thumbZ);
  handRoot.add(thumb);

  const thumbDepthReachComp = tDepth * 0.006 * hs;
  const thumbProxLen = 0.039 * hs * tLenMul + thumbDepthReachComp;
  const thumbDistLen = 0.032 * hs * tLenMul;
  const thumbRY = 0.0086 * hs;
  const thumbRZ = 0.0081 * hs;

  const localThumbZ = Math.max(0.008 * hs, palmAtThumb.tRadius * 0.92);
  const thumbBaseRY = thumbRY * 0.74 * tBaseMul;
  const rawThumbBaseRZ = thumbRZ * 0.74 * tBaseMul;
  const sunkThumbBaseRZ = Math.min(rawThumbBaseRZ * 0.82, localThumbZ * 0.72);
  const thumbBaseRZ = THREE.MathUtils.lerp(rawThumbBaseRZ, sunkThumbBaseRZ, tSink);
  const thumbRearRY = thumbBaseRY * THREE.MathUtils.lerp(0.94, 0.56, tSink);
  const thumbRearRZ = Math.min(
    thumbBaseRZ * THREE.MathUtils.lerp(0.96, 0.48, tSink),
    localThumbZ * THREE.MathUtils.lerp(0.88, 0.4, tSink)
  );
  const thumbEmbedBack =
    -Math.min(0.009 * hs, localThumbZ * 0.72) * (0.35 + tDepth * 0.75);

  // Inverted taper: slim controlled base entering the thumb ball -> swells fatter toward distal pad
  const thumbProxGeo = createPhalanxGeometryX(
    thumbEmbedBack,
    thumbProxLen,
    thumbBaseRY,
    thumbRY * (0.86 + 0.12 * tBaseMul),
    thumbRY * 1.12,
    thumbBaseRZ,
    thumbRZ * (0.86 + 0.12 * tBaseMul),
    thumbRZ * 1.1,
    12,
    9,
    3,
    {
      rearRY: thumbRearRY,
      rearRZ: thumbRearRZ,
      rearCapScale: THREE.MathUtils.lerp(0.86, 0.46, tSink),
    }
  );
  attachMesh(thumb, thumbProxGeo, `${prefix}ThumbProxMesh`, 0.04);

  const thumbDistal = new THREE.Group();
  thumbDistal.name = `${prefix}HandThumbDistal`;
  thumbDistal.userData.sideSign = sideSign;
  thumbDistal.position.set(thumbProxLen, 0, 0);
  thumb.add(thumbDistal);

  const thumbDistGeo = createPhalanxGeometryX(
    0,
    thumbDistLen,
    thumbRY * 1.1,
    thumbRY * 1.24,
    thumbRY * 0.96,
    thumbRZ * 1.08,
    thumbRZ * 1.22,
    thumbRZ * 0.94,
    12,
    8,
    4
  );
  attachMesh(thumbDistal, thumbDistGeo, `${prefix}ThumbDistMesh`, 0.08);

  const defaultHandleRadius = 0.022 * hs;
  const maxFingerProxRadius = fingerProxRadii.reduce((acc, v) => Math.max(acc, v), 0.007 * hs);
  const thumbProxRadius = Math.max(thumbBaseRZ, thumbRZ * (0.86 + 0.12 * tBaseMul), thumbRZ * 1.1);
  const thumbDistRadius = Math.max(thumbRZ * 1.08, thumbRZ * 1.22);

  // Place handle longitudinally cleanly between thumb root and finger MCP crease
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

  const sideNodes: SculptedHandSideNodes = {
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

  applySideHandGrip(sideNodes, initialGrip, 0);
  return sideNodes;
}

/**
 * Computes the exact minimum Z center of a cylindrical held handle (radius R along local Y at x = meta.pocketX)
 * so ZERO vertices of the sculpted palm, thumb ball, finger MCP root, or thumb saddle root can ever penetrate it.
 */
export function computeNonPenetratingPocketZ(
  meta: HandGripKinematicsMeta,
  handleRadius: number
): number {
  const R = Math.max(0.004, handleRadius);
  const clearance = 0.0018 * meta.hs;
  const rPad = R + clearance;
  const px = meta.pocketX;

  let minZ = meta.palmMaxInnerZ + rPad;

  // Exact circle-vs-palm-envelope clearance across every sampled palm X slice (handles thick/round/big-ball palms)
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

  // Ensure MCP finger base capsule clears the handle at the hinge
  const minMcpDist = R + meta.maxFingerProxRadius + clearance;
  const dxMcp = px - meta.fingersX;
  if (Math.abs(dxMcp) < minMcpDist) {
    const reqZ = meta.fingersZ + Math.sqrt(Math.max(0, minMcpDist * minMcpDist - dxMcp * dxMcp));
    minZ = Math.max(minZ, reqZ);
  }

  // Ensure thumb saddle hinge stays strictly outside the handle cylinder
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

/** Exact minimum distance in (X, Z) from segment [A, B] to point C. */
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
  const t = lenSq > 1e-10 ? THREE.MathUtils.clamp(((cx - ax) * abx + (cz - az) * abz) / lenSq, 0, 1) : 0;
  const px = ax + abx * t;
  const pz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

/**
 * Solves exact maximum safe curl angle <= desiredCurl for a 2D phalanx segment starting at (ox, oz)
 * with base world angle `baseAngle` and length `segLen` so NO point along the segment comes closer
 * than `minDist` to cylinder center (cx, cz).
 */
function solveNonPenetratingBend2D(
  ox: number,
  oz: number,
  baseAngle: number,
  segLen: number,
  desiredCurl: number,
  minCurl: number,
  cx: number,
  cz: number,
  minDist: number
): number {
  const evalMinD = (curl: number): number => {
    const ang = baseAngle + curl;
    const ex = ox + Math.cos(ang) * segLen;
    const ez = oz + Math.sin(ang) * segLen;
    return segmentToPointDist2D(ox, oz, ex, ez, cx, cz);
  };
  if (evalMinD(desiredCurl) >= minDist) return desiredCurl;
  let lo = minCurl;
  let hi = desiredCurl;
  if (evalMinD(lo) < minDist) {
    // Even minCurl grazes; back off to whichever angle maximizes clearance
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

  // Fingers curl around local +Y from +X (distal) into +Z (inner palm)
  const rawProxCurl = evalPiecewiseScalar(fBend, -0.09, 0.24, 1.08, 1.44);
  const rawDistCurl = evalPiecewiseScalar(fBend, -0.05, 0.28, 1.24, 1.56);

  let proxCurl = rawProxCurl;
  if (meta && hasObject && fBend > 0.22) {
    const clearance = 0.0016 * meta.hs;
    const maxProxLen = meta.fingerProxLens.reduce((a, b) => Math.max(a, b), 0.044 * meta.hs);
    const minProxDist = objR + meta.maxFingerProxRadius + clearance;
    proxCurl = solveNonPenetratingBend2D(
      meta.fingersX,
      meta.fingersZ,
      0,
      maxProxLen,
      rawProxCurl,
      -0.12,
      pocketX,
      pocketZ,
      minProxDist
    );
  }

  if (side.fingers) {
    side.fingers.rotation.set(0, -proxCurl, 0);
  }

  // Compute independent pointer/index finger proximal curl when indexBend differs (e.g., Point gesture)
  const rawIndexProxCurl = hasSeparateIndex
    ? evalPiecewiseScalar(iBend, -0.04, 0.24, 1.08, 1.44)
    : proxCurl;
  const rawIndexDistCurl = hasSeparateIndex
    ? evalPiecewiseScalar(iBend, -0.02, 0.28, 1.24, 1.56)
    : rawDistCurl;

  let indexProxCurl = rawIndexProxCurl;
  if (hasSeparateIndex && meta && hasObject && iBend > 0.22) {
    const clearance = 0.0016 * meta.hs;
    const idxLen = meta.fingerProxLens[0] ?? 0.044 * meta.hs;
    const idxRad = meta.fingerProxRadii[0] ?? meta.maxFingerProxRadius;
    indexProxCurl = solveNonPenetratingBend2D(
      meta.fingersX,
      meta.fingersZ,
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
      // Because default 'XYZ' order composes Ry(delta) * Rz(splay), this adds cleanly to parent Ry(-proxCurl)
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
      const l1 = meta.fingerProxLens[i] ?? 0.044 * meta.hs;
      const l2 = meta.fingerDistLens[i] ?? 0.038 * meta.hs;
      const r2 = meta.fingerDistRadii[i] ?? 0.006 * meta.hs;
      const pipX = meta.fingersX + Math.cos(effProxCurl) * l1;
      const pipZ = meta.fingersZ + Math.sin(effProxCurl) * l1;

      if (hasObject && effBend > 0.22) {
        const clearance = 0.0016 * meta.hs;
        distCurl = solveNonPenetratingBend2D(
          pipX,
          pipZ,
          effProxCurl,
          l2,
          distCurl,
          -0.08,
          pocketX,
          pocketZ,
          objR + r2 + clearance
        );
      } else {
        // Empty-hand self-collision guard: keep curled fingertips from piercing back through the palm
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

  // Opposable thumb sweeps independently via thumbBend:
  // abducted straight (or crisp Thumbs-Up when fingers are curled) -> opposing grip -> tight fist lock
  if (side.thumb) {
    evalPiecewiseVec3(
      tBend,
      [0.68, thumbSign * 0.68, 0.28],
      [0.62, thumbSign * 0.56, 0.54],
      [0.12, -thumbSign * 0.24, 0.96],
      [0.24, -thumbSign * 0.54, 0.8],
      _vProx
    ).normalize();

    // Crisp Thumbs-Up abduction when fingers are curled tight while thumb is kept extended
    const thumbsUpBlend =
      smoothStep01((fBend - 0.58) / 0.32) * (1 - smoothStep01((tBend - 0.04) / 0.24));
    if (thumbsUpBlend > 0.005) {
      _vProx.set(
        THREE.MathUtils.lerp(_vProx.x, 0.34, thumbsUpBlend),
        THREE.MathUtils.lerp(_vProx.y, thumbSign * 0.92, thumbsUpBlend),
        THREE.MathUtils.lerp(_vProx.z, 0.16, thumbsUpBlend)
      ).normalize();
    }

    if (meta && hasObject && tBend > 0.22) {
      // Guarantee proximal thumb shaft clears the proximal (-X) / outer (+Z) flank of the held cylinder
      const clearance = 0.0016 * meta.hs;
      const minProxThumbDist = objR + meta.thumbProxRadius + clearance;
      const dxT = pocketX - meta.thumbX;
      const dzT = pocketZ - meta.thumbZ;
      const dT = Math.hypot(dxT, dzT);
      const alphaT = Math.atan2(dzT, dxT);
      const halfSpread = Math.asin(Math.min(0.995, minProxThumbDist / Math.max(minProxThumbDist, dT)));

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

      if (curDist < minProxThumbDist || (tBend >= 0.3 && Math.atan2(_vProx.z, _vProx.x) < alphaT + halfSpread)) {
        const curBeta = Math.atan2(_vProx.z, _vProx.x);
        const safeBeta =
          tBend >= 0.22
            ? Math.max(curBeta, alphaT + halfSpread)
            : Math.min(curBeta, alphaT - halfSpread);
        const effXZ = Math.max(0.45, xzLen);
        _vProx.x = Math.cos(safeBeta) * effXZ;
        _vProx.z = Math.sin(safeBeta) * effXZ;
        // Keep thumb opposing inward slightly less steeply so it reaches cleanly past the handle flank
        const maxAbsY = Math.sqrt(Math.max(0.02, 1 - effXZ * effXZ));
        _vProx.y = THREE.MathUtils.clamp(_vProx.y, -maxAbsY, maxAbsY);
        _vProx.normalize();
      }
    }

    evalPiecewiseVec3(
      tBend,
      [-0.18, -thumbSign * 0.42, 0.89],
      [0.12, -thumbSign * 0.56, 0.82],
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
      let thumbDistCurl = evalPiecewiseScalar(tBend, 0.06, 0.26, 1.12, 1.32);
      if (thumbsUpBlend > 0.005) {
        thumbDistCurl = THREE.MathUtils.lerp(thumbDistCurl, 0.0, thumbsUpBlend);
      }

      if (meta && hasObject && tBend > 0.22) {
        // Exact 3D distal thumb shaft-to-cylinder clearance (binary search on curl angle)
        const clearance = 0.0016 * meta.hs;
        const minDistThumbDist = objR + meta.thumbDistRadius + clearance;
        const ipX = meta.thumbX + _vProx.x * meta.thumbProxLen;
        const ipZ = meta.thumbZ + _vProx.z * meta.thumbProxLen;

        const evalThumbDistMinD = (curl: number): number => {
          const cosC = Math.cos(curl);
          const sinC = Math.sin(curl);
          // Local +X of thumbDistal in handRoot space when rotation.y = -curl is cos(c)*_vProx + sin(c)*_vZ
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
