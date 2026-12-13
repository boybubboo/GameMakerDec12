import * as THREE from 'three';
import type {
  CharacterMaterialFinish,
  CharacterSurfaceCoatConfig,
} from '../../types/maker';
import { evaluateFurDensityMultiplierAt } from '../rendering/furDensityPainter';
import type { ResolvedMonsterBlueprint } from './types';

export function hexToRgbTuple(hex: string): [number, number, number] {
  const c = new THREE.Color(hex || '#9CA3AF');
  return [c.r, c.g, c.b];
}

export function tupleVec(v: THREE.Vector3): [number, number, number] {
  return [v.x, v.y, v.z];
}

export function hashInt01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function createMonsterClayMaterial(finish: CharacterMaterialFinish): THREE.MeshStandardMaterial {
  switch (finish) {
    case 'glossySlime':
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.16,
        metalness: 0.04,
        envMapIntensity: 0.9,
      });
    case 'toonSatin':
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.68,
        metalness: 0.0,
        envMapIntensity: 0.3,
      });
    case 'velvetCreature':
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 1.0,
        metalness: 0.0,
        envMapIntensity: 0.1,
      });
    case 'clay':
    default:
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.0,
        envMapIntensity: 0.15,
      });
  }
}

export function createMonsterCoatTextures(coat: CharacterSurfaceCoatConfig): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpScale: number;
} | null {
  if (coat.mode === 'none' || typeof document === 'undefined') return null;

  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  albedoCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  albedoCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const aCtx = albedoCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  if (!aCtx || !bCtx || !rCtx) return null;

  const intensity = THREE.MathUtils.clamp(coat.intensity, 0.05, 1);
  const densityMult = THREE.MathUtils.clamp(coat.density, 0.3, 1.8);
  const sizeScale = THREE.MathUtils.clamp(coat.scaleSize, 0.5, 2.0);
  const tipRgb = new THREE.Color(coat.tipColor || '#FDE68A');

  aCtx.fillStyle = '#FFFFFF';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = coat.mode.startsWith('scales') ? '#EDEDED' : '#F6F6F6';
  rCtx.fillRect(0, 0, size, size);

  if (coat.mode.startsWith('fur')) {
    const isLong = coat.mode === 'furLong';
    const isClump = coat.mode === 'furClumped';
    const count = Math.round((isLong ? 300 : 440) * densityMult);
    const baseLen = (isLong ? 34 : isClump ? 24 : 15) * sizeScale;
    const baseW = (isClump ? 4.2 : isLong ? 2.5 : 1.8) * sizeScale;

    for (let i = 0; i < count; i++) {
      const h1 = hashInt01(i * 13 + 7);
      const h2 = hashInt01(i * 29 + 19);
      const h3 = hashInt01(i * 41 + 31);
      let x = h1 * size;
      let y = h2 * size;
      if (isClump) {
        const cx = Math.floor(h1 * 6) * (size / 6) + size / 12;
        const cy = Math.floor(h2 * 6) * (size / 6) + size / 12;
        const spread = THREE.MathUtils.lerp(28, 10, coat.clumpiness);
        x = (cx + (h3 - 0.5) * spread + size) % size;
        y = (cy + (hashInt01(i * 53) - 0.5) * spread + size) % size;
      }
      const len = baseLen * (0.7 + h3 * 0.65);
      const angle = (hashInt01(i * 71) - 0.5) * (isClump ? 0.55 : 0.35);
      const darkTone = Math.round(255 - intensity * 68);
      const bumpHi = Math.round(135 + intensity * 115);

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = x + ox;
          const py = y + oy;
          if (px < -len || px > size + len || py < -len || py > size + len) continue;
          const ex = px + Math.sin(angle) * len;
          const ey = py + Math.cos(angle) * len;
          // For fur/feathers, only draw subtle micro-bump; do NOT stain aCtx albedo with lines so skin vertex colors remain pristine!
          bCtx.strokeStyle = `rgb(${bumpHi},${bumpHi},${bumpHi})`;
          bCtx.lineWidth = baseW * 0.85;
          bCtx.lineCap = 'round';
          bCtx.beginPath();
          bCtx.moveTo(px, py);
          bCtx.lineTo(ex, ey);
          bCtx.stroke();
        }
      }
    }
  } else {
    // Fish, Dragon, or Hex scales
    const cols = Math.max(4, Math.round(9 * densityMult / sizeScale));
    const rows = Math.max(4, Math.round(9 * densityMult / sizeScale));
    const cw = size / cols;
    const ch = size / rows;
    const tr = Math.round(tipRgb.r * 255);
    const tg = Math.round(tipRgb.g * 255);
    const tb = Math.round(tipRgb.b * 255);

    for (let r = -1; r <= rows + 1; r++) {
      const xShift = r % 2 === 0 ? 0 : cw * 0.5;
      for (let c = -1; c <= cols + 1; c++) {
        const cx = c * cw + xShift;
        const cy = r * ch;
        const rad = cw * (coat.mode === 'scalesDragon' ? 0.58 : 0.52);

        bCtx.fillStyle = `rgb(${Math.round(145 + intensity * 95)},${Math.round(145 + intensity * 95)},${Math.round(145 + intensity * 95)})`;
        bCtx.strokeStyle = '#2A2A2A';
        bCtx.lineWidth = 2.0;
        bCtx.beginPath();
        if (coat.mode === 'scalesDragon') {
          bCtx.moveTo(cx, cy - rad * 0.9);
          bCtx.lineTo(cx + rad * 0.85, cy);
          bCtx.lineTo(cx, cy + rad * 1.05);
          bCtx.lineTo(cx - rad * 0.85, cy);
          bCtx.closePath();
        } else {
          bCtx.arc(cx, cy, rad, 0, Math.PI * 2);
        }
        bCtx.fill();
        bCtx.stroke();

        aCtx.strokeStyle = `rgba(${tr},${tg},${tb},${0.22 * intensity})`;
        aCtx.lineWidth = 1.6;
        aCtx.beginPath();
        aCtx.arc(cx, cy, rad * 0.78, 0.15 * Math.PI, 0.85 * Math.PI);
        aCtx.stroke();
      }
    }
  }

  const wrapTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.2, 3.2);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.ownedByMaterial = true;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: wrapTex(albedoCanvas, true),
    bumpMap: wrapTex(bumpCanvas, false),
    roughnessMap: wrapTex(roughCanvas, false),
    bumpScale: (coat.mode.startsWith('scales') ? 0.032 : 0.022) * intensity,
  };
}

export interface ExtraMonsterFurHost {
  geometry: THREE.BufferGeometry;
  boneIndex: number;
  worldMatrix: THREE.Matrix4;
  colorHex?: string;
}

/**
 * Builds bone-skinned 3D contour-flowing fur tuft clusters & feathers across the quadruped monster body
 * and optional articulated outer ear meshes.
 */
export function buildMonsterSurfaceCoat(
  root: THREE.Group,
  skeleton: THREE.Skeleton,
  bones: THREE.Bone[],
  bodyGeo: THREE.BufferGeometry,
  partWeights: Uint8Array | undefined,
  coat: CharacterSurfaceCoatConfig,
  bodyCenterY: number,
  extraHosts?: ExtraMonsterFurHost[],
  allowSpikeFur = false
): void {
  void bodyCenterY;
  const wantCoat =
    coat.mode !== 'none' &&
    (coat.mode.startsWith('fur') || coat.mode.startsWith('feathers')) &&
    (coat.intensity ?? 1.0) > 0.05;
  if (!wantCoat) return;

  const posAttr = bodyGeo.attributes.position as THREE.BufferAttribute;
  const normAttr = bodyGeo.attributes.normal as THREE.BufferAttribute;
  const colAttr = bodyGeo.attributes.color as THREE.BufferAttribute;
  const skinIdxAttr = bodyGeo.attributes.skinIndex as THREE.BufferAttribute;
  const skinWAttr = bodyGeo.attributes.skinWeight as THREE.BufferAttribute;
  const indexAttr = bodyGeo.index;
  if (!posAttr || !normAttr || !colAttr || !skinIdxAttr || !skinWAttr || !indexAttr) return;

  const isFeathers = coat.mode.startsWith('feathers');
  const isFine = coat.mode === 'furFine';
  const isShort = coat.mode === 'furShort';
  const isLong = coat.mode === 'furLong';
  const isBear = coat.mode === 'furThickBear';
  const isClumped = coat.mode === 'furClumped' || isBear;

  const densityMult = THREE.MathUtils.clamp(coat.density ?? 1.0, 0.25, 2.0);
  const scaleSize = THREE.MathUtils.clamp(coat.scaleSize ?? 1.0, 0.4, 2.2);
  const furLenMult = THREE.MathUtils.clamp(coat.furLength ?? 1.0, 0.35, 2.4);
  const furThickMult = THREE.MathUtils.clamp(coat.furThickness ?? 1.0, 0.35, 2.4);
  const firmness = THREE.MathUtils.clamp(coat.furSoftness ?? 0.36, 0, 1);
  const clumpiness = THREE.MathUtils.clamp(coat.clumpiness ?? 0.45, 0, 1);
  const tipBlend = THREE.MathUtils.clamp(coat.tipBlend ?? 0.62, 0, 1);

  const faceLenScale = THREE.MathUtils.clamp(coat.faceLengthScale ?? 0.52, 0.1, 1.6);
  const torsoLenScale = THREE.MathUtils.clamp(coat.torsoLengthScale ?? 1.1, 0.2, 2.0);
  const limbLenScale = THREE.MathUtils.clamp(coat.limbLengthScale ?? 0.95, 0.2, 2.0);
  const tailLenScale = THREE.MathUtils.clamp(coat.tailLengthScale ?? 1.25, 0.2, 2.2);

  const baseModeLen = isFine
    ? 0.035
    : isShort
    ? 0.05
    : isLong
    ? 0.088
    : isBear
    ? 0.102
    : isFeathers
    ? 0.072
    : 0.075;
  const baseModeWidth = isFine
    ? 0.016
    : isShort
    ? 0.022
    : isLong
    ? 0.03
    : isBear
    ? 0.044
    : isFeathers
    ? 0.038
    : 0.032;

  const masterLen =
    baseModeLen * scaleSize * furLenMult * (0.55 + THREE.MathUtils.clamp(coat.intensity ?? 0.8, 0.1, 1) * 0.6);
  const masterWidth = baseModeWidth * scaleSize * furThickMult;

  // Feathers: 4 broad aerodynamic contour shingles
  const featherBladeSpecs = [
    { offX: -0.62, splayX: -0.55, hScale: 0.88, wScale: 1.55, archN: 0.04 },
    { offX: 0.62, splayX: 0.55, hScale: 0.88, wScale: 1.55, archN: 0.04 },
    { offX: -0.28, splayX: -0.25, hScale: 1.04, wScale: 1.35, archN: 0.08 },
    { offX: 0.28, splayX: 0.25, hScale: 1.06, wScale: 1.35, archN: 0.08 },
  ];
  // Fur: 5 plush overlapping blades (2 broad undercoat fill cards + 3 sculpted guard blades)
  const furBladeSpecs = [
    { offX: -0.52, splayX: -0.72, hScale: 0.84, wScale: 1.55, archN: 0.04 },
    { offX: 0.52, splayX: 0.72, hScale: 0.84, wScale: 1.55, archN: 0.04 },
    { offX: -0.75, splayX: -1.05, hScale: 0.94, wScale: 1.02, archN: 0.16 },
    { offX: 0.0, splayX: 0.0, hScale: 1.08, wScale: 1.06, archN: 0.22 },
    { offX: 0.75, splayX: 1.05, hScale: 0.96, wScale: 1.02, archN: 0.16 },
  ];
  const bladeSpecs = isFeathers ? featherBladeSpecs : furBladeSpecs;

  // Precompute bone flow directions for quadrupeds
  const boneFlowDirs: THREE.Vector3[] = bones.map((b) => {
    const name = b.name;
    if (name.includes('Head') || name.includes('Muzzle') || name.includes('Jaw')) {
      return new THREE.Vector3(0, -0.65, -0.75).normalize();
    }
    if (name.includes('Neck')) {
      return new THREE.Vector3(0, -0.6, -0.8).normalize();
    }
    if (name.includes('Chest') || name.includes('Torso') || name.includes('Hips') || name.includes('Pivot') || name.includes('Root')) {
      return new THREE.Vector3(0, -0.48, -0.88).normalize();
    }
    if (name.includes('Leg')) {
      return new THREE.Vector3(0, -1, 0);
    }
    if (name.includes('Tail')) {
      return new THREE.Vector3(0, -0.25, -0.96).normalize();
    }
    if (name.includes('Wing')) {
      return new THREE.Vector3(0.8, -0.4, -0.4).normalize();
    }
    return new THREE.Vector3(0, -1, 0);
  });

  const getQuadrupedRegionMetrics = (vIdx: number) => {
    if (!partWeights || vIdx * 15 + 14 >= partWeights.length) {
      return { lenMult: torsoLenScale, thickMult: 1.0, densityMult: 1.0 };
    }
    const base = vIdx * 15;
    const wChest = partWeights[base + 0] / 255;
    const wTorso = partWeights[base + 1] / 255;
    const wHips = partWeights[base + 2] / 255;
    const wBelly = partWeights[base + 3] / 255;
    const wNeck = partWeights[base + 4] / 255;
    const wHead = partWeights[base + 5] / 255;
    const wMuzzle = partWeights[base + 6] / 255;
    const wLegs = (partWeights[base + 7] + partWeights[base + 8] + partWeights[base + 9]) / 255;
    const wTail = partWeights[base + 10] / 255;
    const wHeadExtra = (partWeights[base + 11] + partWeights[base + 12]) / 255;
    const wHorns = partWeights[base + 13] / 255;
    const wSpikes = partWeights[base + 14] / 255;

    if (wHorns > 0.35 || (!allowSpikeFur && wSpikes > 0.35)) {
      return { lenMult: faceLenScale * 0.5, thickMult: 0.7, densityMult: 0 };
    }

    const totalW = Math.max(
      1e-4,
      wChest + wTorso + wHips + wBelly + wNeck + wHead + wMuzzle + wLegs + wTail + wHeadExtra + (allowSpikeFur ? wSpikes : 0)
    );
    const nHead = (wHead + wMuzzle + wHeadExtra) / totalW;
    const nBody = (wChest + wTorso + wHips + wBelly + wNeck + (allowSpikeFur ? wSpikes : 0)) / totalW;
    const nBelly = wBelly / totalW;
    const nLegs = wLegs / totalW;
    const nTail = wTail / totalW;

    const bellyLenMult = THREE.MathUtils.clamp(coat.bellyFurLength ?? torsoLenScale, 0.1, 2.4);
    const bellyDensMult = THREE.MathUtils.clamp(coat.bellyFurDensity ?? 1.0, 0.0, 2.5);
    const lenMult =
      nHead * faceLenScale +
      Math.max(0, nBody - nBelly) * torsoLenScale +
      nBelly * bellyLenMult +
      nLegs * limbLenScale +
      nTail * tailLenScale;
    const thickMult = nHead * 0.72 + (nBody + nLegs + nTail) * 1.0;
    const regionalDensityMult = Math.max(0.05, 1 - nBelly + nBelly * bellyDensMult);
    return { lenMult, thickMult, densityMult: regionalDensityMult };
  };

  const triCount = indexAttr.count / 3;
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const edge1 = new THREE.Vector3();
  const edge2 = new THREE.Vector3();
  const crossVec = new THREE.Vector3();

  interface QuadTri {
    i0: number;
    i1: number;
    i2: number;
    weight: number;
    lenMult: number;
    thickMult: number;
    hostIdx: number;
  }
  const candidates: QuadTri[] = [];
  let totalAreaWeight = 0;
  const densityStrokes = coat.furDensityStrokes;
  const hasDensityMap = Boolean(densityStrokes && densityStrokes.length > 0);

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr.getX(t * 3);
    const i1 = indexAttr.getX(t * 3 + 1);
    const i2 = indexAttr.getX(t * 3 + 2);

    pA.fromBufferAttribute(posAttr, i0);
    pB.fromBufferAttribute(posAttr, i1);
    pC.fromBufferAttribute(posAttr, i2);

    edge1.subVectors(pB, pA);
    edge2.subVectors(pC, pA);
    crossVec.crossVectors(edge1, edge2);
    const area = crossVec.length() * 0.5;
    if (area < 1e-7) continue;

    const m0 = getQuadrupedRegionMetrics(i0);
    const m1 = getQuadrupedRegionMetrics(i1);
    const m2 = getQuadrupedRegionMetrics(i2);
    const regDens = (m0.densityMult + m1.densityMult + m2.densityMult) / 3;
    if (regDens <= 0.01) continue;
    let mapMult = 1.0;
    if (hasDensityMap) {
      const cx = (pA.x + pB.x + pC.x) / 3;
      const cy = (pA.y + pB.y + pC.y) / 3;
      const cz = (pA.z + pB.z + pC.z) / 3;
      mapMult = THREE.MathUtils.clamp(
        evaluateFurDensityMultiplierAt(cx, cy, cz, densityStrokes).multiplier,
        0,
        3.8
      );
      if (mapMult < 0.04) continue;
    }

    const weight = area * regDens * mapMult;
    totalAreaWeight += weight;
    candidates.push({
      i0,
      i1,
      i2,
      weight,
      lenMult: (m0.lenMult + m1.lenMult + m2.lenMult) / 3,
      thickMult: (m0.thickMult + m1.thickMult + m2.thickMult) / 3,
      hostIdx: -1,
    });
  }

  interface PreparedHostData {
    pos: Float32Array;
    norm: Float32Array;
    col: THREE.Color;
    boneIndex: number;
  }
  const preparedHosts: PreparedHostData[] = [];
  if (extraHosts && extraHosts.length > 0) {
    const tmpP = new THREE.Vector3();
    const tmpN = new THREE.Vector3();
    const nMat = new THREE.Matrix3();
    for (const host of extraHosts) {
      const hPos = host.geometry.attributes.position as THREE.BufferAttribute | undefined;
      const hNorm = host.geometry.attributes.normal as THREE.BufferAttribute | undefined;
      const hIdx = host.geometry.index;
      if (!hPos || !hNorm) continue;
      nMat.getNormalMatrix(host.worldMatrix);
      const posArr = new Float32Array(hPos.count * 3);
      const normArr = new Float32Array(hPos.count * 3);
      for (let vi = 0; vi < hPos.count; vi++) {
        tmpP.fromBufferAttribute(hPos, vi).applyMatrix4(host.worldMatrix);
        tmpN.fromBufferAttribute(hNorm, vi).applyMatrix3(nMat).normalize();
        posArr[vi * 3] = tmpP.x;
        posArr[vi * 3 + 1] = tmpP.y;
        posArr[vi * 3 + 2] = tmpP.z;
        normArr[vi * 3] = tmpN.x;
        normArr[vi * 3 + 1] = tmpN.y;
        normArr[vi * 3 + 2] = tmpN.z;
      }
      const hostIdx = preparedHosts.length;
      preparedHosts.push({
        pos: posArr,
        norm: normArr,
        col: new THREE.Color(host.colorHex || '#9CA3AF'),
        boneIndex: host.boneIndex,
      });
      const hTriCount = hIdx ? hIdx.count / 3 : hPos.count / 3;
      for (let t = 0; t < hTriCount; t++) {
        const i0 = hIdx ? hIdx.getX(t * 3) : t * 3;
        const i1 = hIdx ? hIdx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = hIdx ? hIdx.getX(t * 3 + 2) : t * 3 + 2;
        pA.set(posArr[i0 * 3], posArr[i0 * 3 + 1], posArr[i0 * 3 + 2]);
        pB.set(posArr[i1 * 3], posArr[i1 * 3 + 1], posArr[i1 * 3 + 2]);
        pC.set(posArr[i2 * 3], posArr[i2 * 3 + 1], posArr[i2 * 3 + 2]);
        edge1.subVectors(pB, pA);
        edge2.subVectors(pC, pA);
        crossVec.crossVectors(edge1, edge2);
        const area = crossVec.length() * 0.5;
        if (area < 1e-7) continue;
        const weight = area * 0.85;
        totalAreaWeight += weight;
        candidates.push({
          i0,
          i1,
          i2,
          weight,
          lenMult: faceLenScale * 0.72,
          thickMult: 0.68,
          hostIdx,
        });
      }
    }
  }

  if (candidates.length === 0 || totalAreaWeight <= 0) return;

  const baseClusterTarget = isBear ? 5400 : isFine ? 5600 : isFeathers ? 5400 : isShort ? 5000 : 4600;
  const shortFurBoost = Math.max(1.0, 1.45 - masterLen * 7.0);
  const targetClusters = Math.min(
    7600,
    Math.max(1200, Math.round(baseClusterTarget * densityMult * shortFurBoost))
  );

  const furPositions: number[] = [];
  const furNormals: number[] = [];
  const furColors: number[] = [];
  const furSkinIndices: number[] = [];
  const furSkinWeights: number[] = [];
  const furIndices: number[] = [];

  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  const nC = new THREE.Vector3();
  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const cC = new THREE.Color();

  const samplePos = new THREE.Vector3();
  const sampleNorm = new THREE.Vector3();
  const sampleCol = new THREE.Color();
  const rootCol = new THREE.Color();
  const midCol = new THREE.Color();
  const tipColFinal = new THREE.Color();
  const flowDir = new THREE.Vector3();
  const poleSweepDir = new THREE.Vector3();
  const sideDir = new THREE.Vector3();
  const bladeNorm = new THREE.Vector3();
  const coatTipCol = new THREE.Color(coat.tipColor || '#FDE68A');
  const customBaseCol =
    (coat.useCustomBaseColor || coat.customBaseColorEnabled) && coat.baseColor
      ? new THREE.Color(coat.baseColor)
      : null;

  let acc = hashInt01(73) * (totalAreaWeight / targetClusters);
  const stepWeight = totalAreaWeight / targetClusters;
  let sampleCounter = 0;

  for (let ci = 0; ci < candidates.length; ci++) {
    const tri = candidates[ci];
    acc += tri.weight;
    if (acc < stepWeight) continue;

    const countHere = Math.min(4, Math.floor(acc / stepWeight));
    acc -= countHere * stepWeight;

    const host = tri.hostIdx >= 0 ? preparedHosts[tri.hostIdx] : null;
    if (host) {
      pA.set(host.pos[tri.i0 * 3], host.pos[tri.i0 * 3 + 1], host.pos[tri.i0 * 3 + 2]);
      pB.set(host.pos[tri.i1 * 3], host.pos[tri.i1 * 3 + 1], host.pos[tri.i1 * 3 + 2]);
      pC.set(host.pos[tri.i2 * 3], host.pos[tri.i2 * 3 + 1], host.pos[tri.i2 * 3 + 2]);

      nA.set(host.norm[tri.i0 * 3], host.norm[tri.i0 * 3 + 1], host.norm[tri.i0 * 3 + 2]);
      nB.set(host.norm[tri.i1 * 3], host.norm[tri.i1 * 3 + 1], host.norm[tri.i1 * 3 + 2]);
      nC.set(host.norm[tri.i2 * 3], host.norm[tri.i2 * 3 + 1], host.norm[tri.i2 * 3 + 2]);

      cA.copy(host.col);
      cB.copy(host.col);
      cC.copy(host.col);
    } else {
      pA.fromBufferAttribute(posAttr, tri.i0);
      pB.fromBufferAttribute(posAttr, tri.i1);
      pC.fromBufferAttribute(posAttr, tri.i2);

      nA.fromBufferAttribute(normAttr, tri.i0);
      nB.fromBufferAttribute(normAttr, tri.i1);
      nC.fromBufferAttribute(normAttr, tri.i2);

      cA.setRGB(colAttr.getX(tri.i0), colAttr.getY(tri.i0), colAttr.getZ(tri.i0));
      cB.setRGB(colAttr.getX(tri.i1), colAttr.getY(tri.i1), colAttr.getZ(tri.i1));
      cC.setRGB(colAttr.getX(tri.i2), colAttr.getY(tri.i2), colAttr.getZ(tri.i2));
    }

    for (let k = 0; k < countHere; k++) {
      sampleCounter++;
      const h1 = hashInt01(sampleCounter * 197 + 17);
      const h2 = hashInt01(sampleCounter * 313 + 53);
      const h3 = hashInt01(sampleCounter * 461 + 89);

      const r1 = Math.sqrt(h1);
      const u = 1 - r1;
      const v = r1 * (1 - h2);
      const w = r1 * h2;

      samplePos.set(0, 0, 0).addScaledVector(pA, u).addScaledVector(pB, v).addScaledVector(pC, w);
      sampleNorm.set(0, 0, 0).addScaledVector(nA, u).addScaledVector(nB, v).addScaledVector(nC, w).normalize();

      const domVert = u >= v && u >= w ? tri.i0 : v >= w ? tri.i1 : tri.i2;
      const domBone = host ? host.boneIndex : skinIdxAttr.getX(domVert);
      const si0 = host ? host.boneIndex : skinIdxAttr.getX(domVert);
      const si1 = host ? 0 : skinIdxAttr.getY(domVert);
      const si2 = host ? 0 : skinIdxAttr.getZ(domVert);
      const si3 = host ? 0 : skinIdxAttr.getW(domVert);
      const sw0 = host ? 1 : skinWAttr.getX(domVert);
      const sw1 = host ? 0 : skinWAttr.getY(domVert);
      const sw2 = host ? 0 : skinWAttr.getZ(domVert);
      const sw3 = host ? 0 : skinWAttr.getW(domVert);

      const baseBoneFlow = boneFlowDirs[domBone] ?? new THREE.Vector3(0, -1, 0);
      flowDir.copy(baseBoneFlow);

      const nDotF = sampleNorm.dot(flowDir);
      flowDir.addScaledVector(sampleNorm, -nDotF);
      const projLen = flowDir.length();
      let poleBlend = 0;

      // Eliminate radial "cowlick / starburst" bald poles on the forehead crown & muzzle tip:
      // when surface normal directly opposes flowDir (nDotF -> -1), smoothly blend into a
      // consistent non-radial sweep direction (sweeping back over the crown or up the nose bridge)
      // instead of parting all surrounding fur tufts outward away from the pole.
      if (nDotF < -0.52) {
        poleBlend = THREE.MathUtils.smoothstep(-nDotF, 0.52, 0.94);
        // On forward-facing muzzle tips (normal.z > 0.78), sweep upward over the nose bridge;
        // on upward-facing crowns/foreheads, sweep smoothly backward toward the ears/neck.
        if (sampleNorm.z > 0.78 && Math.abs(sampleNorm.y) < 0.55) {
          poleSweepDir.set(0.05, 0.96, -0.26).normalize();
        } else {
          poleSweepDir.set(0.06, 0.22, -0.97).normalize();
        }
        poleSweepDir.addScaledVector(sampleNorm, -sampleNorm.dot(poleSweepDir));
        if (poleSweepDir.lengthSq() < 1e-4) {
          poleSweepDir.set(1, 0, 0).addScaledVector(sampleNorm, -sampleNorm.x);
        }
        poleSweepDir.normalize();

        if (projLen > 1e-4) {
          flowDir.divideScalar(projLen).lerp(poleSweepDir, poleBlend).normalize();
        } else {
          flowDir.copy(poleSweepDir);
        }
      } else if (projLen < 1e-4) {
        flowDir.set(0, -1, 0).addScaledVector(sampleNorm, sampleNorm.y);
        if (flowDir.lengthSq() < 1e-4) {
          flowDir.set(0, 0, -1).addScaledVector(sampleNorm, sampleNorm.z);
        }
        flowDir.normalize();
      } else {
        flowDir.divideScalar(projLen);
      }

      const clumpWave = Math.sin(samplePos.y * 22 + samplePos.x * 16 + samplePos.z * 20) * 0.22 * clumpiness;
      const randomJitter = (h3 - 0.5) * 0.2 * (1 - clumpiness * 0.45);

      sideDir.crossVectors(sampleNorm, flowDir).normalize();
      flowDir.addScaledVector(sideDir, clumpWave + randomJitter).normalize();
      sideDir.crossVectors(sampleNorm, flowDir).normalize();

      const poleLiftBoost = poleBlend * 0.24;
      const normalLift =
        (isFeathers
          ? THREE.MathUtils.lerp(0.006, 0.28, Math.pow(firmness, 1.4))
          : THREE.MathUtils.lerp(0.005, 0.72, Math.pow(firmness, 1.4))) + poleLiftBoost;
      const gravityDroop = THREE.MathUtils.lerp(0.38, -0.05, firmness);
      const archMult = THREE.MathUtils.lerp(0.12, 1.0, firmness);

      const tuftLen = masterLen * tri.lenMult * (0.82 + h3 * 0.38) * (isClumped && h2 > 0.6 ? 1.16 : 1.0);
      const tuftHalfW = masterWidth * 0.5 * tri.thickMult * (0.88 + h1 * 0.26) * (isClumped ? 1.2 : 1.0);

      if (customBaseCol) {
        sampleCol.copy(customBaseCol);
      } else {
        sampleCol.setRGB(
          cA.r * u + cB.r * v + cC.r * w,
          cA.g * u + cB.g * v + cC.g * w,
          cA.b * u + cB.b * v + cC.b * w
        );
      }
      rootCol.copy(sampleCol).multiplyScalar(0.84);
      midCol.copy(sampleCol).lerp(coatTipCol, tipBlend * 0.34);
      tipColFinal.copy(sampleCol).lerp(coatTipCol, tipBlend);

      const splayFactor = THREE.MathUtils.lerp(1.15, 0.42, clumpiness);

      for (let bi = 0; bi < bladeSpecs.length; bi++) {
        const sp = bladeSpecs[bi];
        const vStart = furPositions.length / 3;
        const bLen = tuftLen * sp.hScale;
        const bHw = tuftHalfW * sp.wScale;

        const rootOffX = sp.offX * bHw * 0.75;
        const tipSplayX = (sp.offX * 0.65 + sp.splayX * splayFactor) * bHw;

        const alongFlow1 = bLen * 0.48;
        const alongNorm1 = bLen * (normalLift * 0.48 + sp.archN * 0.5 * archMult);
        const alongFlow2 = bLen * (0.96 + gravityDroop * 0.18);
        const alongNorm2 = bLen * (normalLift * 0.78 + (sp.archN - gravityDroop * 0.22) * archMult);

        const vFoldDepth = bHw * (isFeathers ? 0.14 : 0.26);
        const rootHw = bHw * (isFeathers ? 0.38 : 0.58);
        const rootEmbed = 0.0032;
        // Shift blade root slightly backward along -flowDir so tufts overlap across crowns & snout tips with zero bare skin gaps
        const rootBack = bLen * (0.12 + poleBlend * 0.16);

        furPositions.push(
          samplePos.x + sideDir.x * (rootOffX - rootHw) - flowDir.x * rootBack - sampleNorm.x * rootEmbed,
          samplePos.y + sideDir.y * (rootOffX - rootHw) - flowDir.y * rootBack - sampleNorm.y * rootEmbed,
          samplePos.z + sideDir.z * (rootOffX - rootHw) - flowDir.z * rootBack - sampleNorm.z * rootEmbed
        );
        furPositions.push(
          samplePos.x + sideDir.x * (rootOffX + rootHw) - flowDir.x * rootBack - sampleNorm.x * rootEmbed,
          samplePos.y + sideDir.y * (rootOffX + rootHw) - flowDir.y * rootBack - sampleNorm.y * rootEmbed,
          samplePos.z + sideDir.z * (rootOffX + rootHw) - flowDir.z * rootBack - sampleNorm.z * rootEmbed
        );

        const midX = (rootOffX + tipSplayX) * 0.5;
        const midHw = bHw * (isFeathers ? 0.88 : 0.72);
        furPositions.push(
          samplePos.x + sideDir.x * (midX - midHw) + flowDir.x * alongFlow1 + sampleNorm.x * (alongNorm1 - vFoldDepth),
          samplePos.y + sideDir.y * (midX - midHw) + flowDir.y * alongFlow1 + sampleNorm.y * (alongNorm1 - vFoldDepth),
          samplePos.z + sideDir.z * (midX - midHw) + flowDir.z * alongFlow1 + sampleNorm.z * (alongNorm1 - vFoldDepth)
        );
        furPositions.push(
          samplePos.x + sideDir.x * (midX + midHw) + flowDir.x * alongFlow1 + sampleNorm.x * (alongNorm1 + vFoldDepth),
          samplePos.y + sideDir.y * (midX + midHw) + flowDir.y * alongFlow1 + sampleNorm.y * (alongNorm1 + vFoldDepth),
          samplePos.z + sideDir.z * (midX + midHw) + flowDir.z * alongFlow1 + sampleNorm.z * (alongNorm1 + vFoldDepth)
        );

        furPositions.push(
          samplePos.x + sideDir.x * tipSplayX + flowDir.x * alongFlow2 + sampleNorm.x * alongNorm2,
          samplePos.y + sideDir.y * tipSplayX + flowDir.y * alongFlow2 + sampleNorm.y * alongNorm2,
          samplePos.z + sideDir.z * tipSplayX + flowDir.z * alongFlow2 + sampleNorm.z * alongNorm2
        );

        for (let vi = 0; vi < 5; vi++) {
          const sideTilt = vi === 0 || vi === 2 ? -0.28 : vi === 1 || vi === 3 ? 0.28 : 0.0;
          bladeNorm.copy(sampleNorm).addScaledVector(sideDir, sideTilt).addScaledVector(flowDir, vi === 4 ? 0.25 : 0.08).normalize();
          furNormals.push(bladeNorm.x, bladeNorm.y, bladeNorm.z);

          const c = vi < 2 ? rootCol : vi < 4 ? midCol : tipColFinal;
          furColors.push(c.r, c.g, c.b);
          furSkinIndices.push(si0, si1, si2, si3);
          furSkinWeights.push(sw0, sw1, sw2, sw3);
        }

        furIndices.push(
          vStart + 0, vStart + 1, vStart + 2,
          vStart + 2, vStart + 1, vStart + 3,
          vStart + 2, vStart + 3, vStart + 4
        );
      }
    }
  }

  if (furPositions.length > 0) {
    const furGeo = new THREE.BufferGeometry();
    furGeo.setAttribute('position', new THREE.Float32BufferAttribute(furPositions, 3));
    furGeo.setAttribute('normal', new THREE.Float32BufferAttribute(furNormals, 3));
    furGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((furPositions.length / 3) * 2), 2));
    furGeo.setAttribute('color', new THREE.Float32BufferAttribute(furColors, 3));
    furGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(furSkinIndices, 4));
    furGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(furSkinWeights, 4));

    const furTipWeights = new Float32Array(furPositions.length / 3);
    for (let i = 0; i < furTipWeights.length; i++) {
      const vi = i % 5;
      furTipWeights[i] = vi < 2 ? 0.0 : vi < 4 ? 0.35 : 1.0;
    }
    furGeo.setAttribute('furTipWeight', new THREE.BufferAttribute(furTipWeights, 1));

    furGeo.setIndex(furIndices);
    furGeo.computeBoundingBox();
    furGeo.computeBoundingSphere();

    const furMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: isFine ? 0.78 : 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    const furUniforms = {
      uTime: { value: 0 },
      uWindStrength: { value: 0.38 },
    };
    furMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = furUniforms.uTime;
      shader.uniforms.uWindStrength = furUniforms.uWindStrength;
      shader.vertexShader = `
        uniform float uTime;
        uniform float uWindStrength;
        attribute float furTipWeight;
        ${shader.vertexShader}
      `;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float windPhase = uTime * 3.2 + transformed.y * 5.2 + transformed.x * 3.2;
        vec3 windOffset = vec3(
          sin(windPhase) * 0.015 + cos(windPhase * 0.7) * 0.008,
          cos(windPhase * 0.85) * 0.006,
          sin(windPhase * 1.1) * 0.012
        ) * furTipWeight * uWindStrength;
        transformed += windOffset;
        `
      );
    };

    const furSkinnedMesh = new THREE.SkinnedMesh(furGeo, furMat);
    furSkinnedMesh.name = 'MonsterFurSkinnedMesh';
    furSkinnedMesh.castShadow = false;
    furSkinnedMesh.receiveShadow = true;
    root.add(furSkinnedMesh);
    furSkinnedMesh.bind(skeleton);
    furSkinnedMesh.onBeforeRender = () => {
      furUniforms.uTime.value = performance.now() * 0.001;
    };
  }
}

