import type { CharacterSpikesConfig } from '../../types/maker';
import type { SdfFieldEvaluator } from '../world/sdfMarchingCubes';
import * as THREE from 'three';
import type {
  CharacterBellyPatchShape,
  CharacterDetailMaterialSpec,
  CharacterMakerDoc,
  CharacterMaterialFinish,
  CharacterSurfaceCoatConfig,
} from '../../types/maker';
import { evaluateFurDensityMultiplierAt } from '../rendering/furDensityPainter';
import type { ExtraFurHostGeo, ResolvedCharacterExtras } from './types';
import { applyDetailMaterialSpec, createClayMaterial } from './materials';

/** Deterministic integer hash 0..1 for stable procedural sampling */
export function hashInt01(n: number): number {
  let x = (n | 0) * 374761393;
  x = (x ^ (x >> 13)) * 1274126177;
  return ((x ^ (x >> 16)) >>> 0) / 4294967295;
}

/** Merges multiple vertex-colored BufferGeometries into one single indexed/non-indexed BufferGeometry */
export function mergeVertexColoredGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;
  let totalVerts = 0;
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw;
    totalVerts += g.attributes.position.count;
    return g;
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of normalized) {
    const posAttr = g.attributes.position as THREE.BufferAttribute;
    const normAttr = g.attributes.normal as THREE.BufferAttribute | undefined;
    const colAttr = g.attributes.color as THREE.BufferAttribute | undefined;
    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const dst = (offset + i) * 3;
      positions[dst] = posAttr.getX(i);
      positions[dst + 1] = posAttr.getY(i);
      positions[dst + 2] = posAttr.getZ(i);
      if (normAttr) {
        normals[dst] = normAttr.getX(i);
        normals[dst + 1] = normAttr.getY(i);
        normals[dst + 2] = normAttr.getZ(i);
      } else {
        normals[dst + 1] = 1;
      }
      if (colAttr) {
        colors[dst] = colAttr.getX(i);
        colors[dst + 1] = colAttr.getY(i);
        colors[dst + 2] = colAttr.getZ(i);
      } else {
        colors[dst] = 1;
        colors[dst + 1] = 1;
        colors[dst + 2] = 1;
      }
    }
    offset += count;
    if (g !== parts[normalized.indexOf(g)]) {
      g.dispose();
    }
  }
  for (const p of parts) p.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

export function paintGeometryGradient(
  geo: THREE.BufferGeometry,
  baseCol: THREE.Color,
  tipCol: THREE.Color,
  minAxisY = 0,
  maxAxisY = 1
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colArr = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  const span = Math.max(0.0001, maxAxisY - minAxisY);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) - minAxisY) / span, 0, 1);
    tmp.copy(baseCol).lerp(tipCol, t);
    colArr[i * 3] = tmp.r;
    colArr[i * 3 + 1] = tmp.g;
    colArr[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  return geo;
}

/** Builds procedural seamless tileable albedo+bump+roughness textures for fur & scales */
export function createSurfaceCoatTextures(coat: CharacterSurfaceCoatConfig): {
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

  // Neutral white base for albedo (preserves vertexColors cleanly!)
  aCtx.fillStyle = '#FFFFFF';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = coat.mode.startsWith('scales') ? '#707070' : '#D0D0D0';
  rCtx.fillRect(0, 0, size, size);

  if (coat.mode.startsWith('fur')) {
    const isFine = coat.mode === 'furFine';
    const isLong = coat.mode === 'furLong';
    const isBear = coat.mode === 'furThickBear';
    const isClump = coat.mode === 'furClumped' || isBear;
    const texContrast = THREE.MathUtils.clamp(coat.textureContrast ?? 1.0, 0.2, 1.5);
    const lenMult = THREE.MathUtils.clamp(coat.furLength ?? 1.0, 0.35, 2.4);
    const thickMult = THREE.MathUtils.clamp(coat.furThickness ?? 1.0, 0.35, 2.4);
    const count = Math.round((isFine ? 920 : isLong ? 540 : isBear ? 640 : 680) * densityMult);
    const baseLen = (isFine ? 14 : isLong ? 34 : isBear ? 32 : isClump ? 26 : 18) * sizeScale * Math.sqrt(lenMult);
    const baseW = (isBear ? 4.8 : isClump ? 4.0 : isFine ? 1.45 : isLong ? 2.5 : 2.0) * sizeScale * Math.sqrt(thickMult);

    for (let i = 0; i < count; i++) {
      const h1 = hashInt01(i * 13 + 7);
      const h2 = hashInt01(i * 29 + 19);
      const h3 = hashInt01(i * 41 + 31);
      let x = h1 * size;
      let y = h2 * size;
      if (isClump || coat.clumpiness > 0.35) {
        const gridN = isBear ? 5 : 6;
        const cx = Math.floor(h1 * gridN) * (size / gridN) + size / (gridN * 2);
        const cy = Math.floor(h2 * gridN) * (size / gridN) + size / (gridN * 2);
        const spread = THREE.MathUtils.lerp(32, 9, coat.clumpiness);
        x = (cx + (h3 - 0.5) * spread + size) % size;
        y = (cy + (hashInt01(i * 53) - 0.5) * spread + size) % size;
      }
      const len = baseLen * (0.68 + h3 * 0.64);
      const angle = (hashInt01(i * 71) - 0.5) * (isFine ? 0.22 : isClump ? 0.48 : 0.32);

      const effIntensity = THREE.MathUtils.clamp(intensity * texContrast, 0.05, 1.35);
      const darkTone = Math.max(95, Math.round(255 - effIntensity * 76));
      const bumpHi = Math.min(255, Math.round(135 + effIntensity * 115));

      // Draw wrapped across tile edges
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = x + ox;
          const py = y + oy;
          if (px < -len || px > size + len || py < -len || py > size + len) continue;
          const ex = px + Math.sin(angle) * len;
          const ey = py + Math.cos(angle) * len;

          // For fur, only draw subtle micro-bump; do NOT stain aCtx albedo with lines so skin vertex colors remain pristine!
          bCtx.strokeStyle = `rgb(${bumpHi},${bumpHi},${bumpHi})`;
          bCtx.lineWidth = baseW;
          bCtx.lineCap = 'round';
          bCtx.beginPath();
          bCtx.moveTo(px, py);
          bCtx.lineTo(ex, ey);
          bCtx.stroke();
        }
      }
    }
  } else {
    // Scales (fish, dragon, hex)
    const isDragon = coat.mode === 'scalesDragon';
    const isHex = coat.mode === 'scalesHex';
    const cols = Math.max(4, Math.round((isDragon ? 8 : 11) * densityMult / sizeScale));
    const rows = cols;
    const cellW = size / cols;
    const cellH = size / rows;
    const outlineTone = Math.round(255 - intensity * 95);

    for (let row = -1; row <= rows + 1; row++) {
      for (let col = -1; col <= cols + 1; col++) {
        const cx = (col + (row % 2 === 0 ? 0 : 0.5)) * cellW;
        const cy = row * cellH;
        const rx = cellW * (isDragon ? 0.52 : 0.55);
        const ry = cellH * (isDragon ? 0.64 : 0.6);

        const drawScale = (ctx: CanvasRenderingContext2D, fill: string, stroke: string, lw: number) => {
          ctx.beginPath();
          if (isDragon) {
            ctx.moveTo(cx, cy - ry);
            ctx.lineTo(cx + rx, cy);
            ctx.lineTo(cx, cy + ry);
            ctx.lineTo(cx - rx, cy);
            ctx.closePath();
          } else if (isHex) {
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
              const px = cx + Math.cos(a) * rx * 0.96;
              const py = cy + Math.sin(a) * ry * 0.96;
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
          } else {
            ctx.arc(cx, cy, rx, 0, Math.PI * 2);
          }
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = lw;
          ctx.stroke();
        };

        const grad = bCtx.createRadialGradient(cx, cy - ry * 0.25, rx * 0.1, cx, cy, Math.max(rx, ry));
        grad.addColorStop(0, `rgb(${Math.min(255, Math.round(180 + intensity * 75))},${Math.min(255, Math.round(180 + intensity * 75))},${Math.min(255, Math.round(180 + intensity * 75))})`);
        grad.addColorStop(1, 'rgb(45,45,45)');
        bCtx.save();
        bCtx.fillStyle = grad;
        drawScale(bCtx, '#C8C8C8', '#222222', Math.max(1.5, cellW * 0.08));
        bCtx.restore();
        if (isDragon) {
          // Dorsal keel ridge along center of each dragon scale
          bCtx.strokeStyle = '#FFFFFF';
          bCtx.lineWidth = Math.max(1.5, cellW * 0.09);
          bCtx.beginPath();
          bCtx.moveTo(cx, cy - ry * 0.72);
          bCtx.lineTo(cx, cy + ry * 0.72);
          bCtx.stroke();
        }

        const tintFill = `rgba(${Math.round(235 + tipRgb.r * 20)},${Math.round(235 + tipRgb.g * 20)},${Math.round(235 + tipRgb.b * 20)},${0.18 * intensity})`;
        drawScale(aCtx, tintFill, `rgba(${outlineTone},${outlineTone},${outlineTone},${0.55 * intensity})`, Math.max(1, cellW * 0.07));
        drawScale(rCtx, isDragon ? '#585858' : '#3C3C3C', '#CCCCCC', Math.max(1, cellW * 0.06));
      }
    }
  }

  const repeat = coat.mode.startsWith('fur') ? 4 : 4; // even repeat keeps seamless UV symmetry
  const makeTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.userData.ownedByMaterial = true;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: makeTex(albedoCanvas, true),
    bumpMap: makeTex(bumpCanvas, false),
    roughnessMap: makeTex(roughCanvas, false),
    bumpScale: (coat.mode.startsWith('scales') ? 0.022 : 0.016) * intensity,
  };
}

export function buildSurfaceCoatAndSpikes(
  root: THREE.Group,
  skeleton: THREE.Skeleton,
  bones: THREE.Bone[],
  bodyGeo: THREE.BufferGeometry,
  partWeights: Uint8Array | undefined,
  coat: CharacterSurfaceCoatConfig,
  spikes: CharacterSpikesConfig,
  headCenterY: number,
  headCenterZ: number,
  excludedBones: Set<number>,
  eyeInfo?: {
    eyeSpacing: number;
    eyeHeight: number;
    eyeRadius: number;
    hasMuzzle: boolean;
    muzzleEndPt: THREE.Vector3;
    eyeCenterZ?: number;
    mouthAnchorY?: number;
    earCenters?: THREE.Vector3[];
    earRadius?: number;
    bellyMainTopY?: number;
  },
  seamZones?: Int16Array,
  extraFurHosts?: ExtraFurHostGeo[],
  sdfEvaluator?: SdfFieldEvaluator,
  bellyPatchEval?: (x: number, y: number, z: number, nz?: number) => number,
  coatMatSpec?: CharacterDetailMaterialSpec,
  spikesMatSpec?: CharacterDetailMaterialSpec
): void {
  const wantCoat = coat.mode !== 'none' && coat.intensity > 0.05;
  const wantSpikes = spikes.enabled;
  if (!wantCoat && !wantSpikes) return;

  const posAttr = bodyGeo.attributes.position as THREE.BufferAttribute;
  const normAttr = bodyGeo.attributes.normal as THREE.BufferAttribute;
  const colAttr = bodyGeo.attributes.color as THREE.BufferAttribute;
  const skinIdxAttr = bodyGeo.attributes.skinIndex as THREE.BufferAttribute;
  const skinWAttr = bodyGeo.attributes.skinWeight as THREE.BufferAttribute;
  const indexAttr = bodyGeo.index;
  const vCount = posAttr.count;
  if (vCount === 0) return;

  // Precompute bone world positions & world inverses once
  const boneWorldPos = bones.map((b) => {
    const wp = new THREE.Vector3();
    b.getWorldPosition(wp);
    return wp;
  });
  const boneWorldInv = bones.map((b) => new THREE.Matrix4().copy(b.matrixWorld).invert());

  // Precompute downward anatomical bone flow direction for every bone in the rig
  const boneIndexByName = new Map<string, number>();
  bones.forEach((b, idx) => boneIndexByName.set(b.name, idx));

  const getFlowTargetDir = (fromIdx: number, toName: string, fallback: THREE.Vector3): THREE.Vector3 => {
    const toIdx = boneIndexByName.get(toName);
    if (toIdx !== undefined && boneWorldPos[fromIdx] && boneWorldPos[toIdx]) {
      const v = new THREE.Vector3().subVectors(boneWorldPos[toIdx], boneWorldPos[fromIdx]);
      if (v.lengthSq() > 1e-5) return v.normalize();
    }
    return fallback.clone().normalize();
  };

  const downVec = new THREE.Vector3(0, -1, 0);
  const boneFlowDirs: THREE.Vector3[] = bones.map((b, idx) => {
    switch (b.name) {
      case 'LeftUpperArm':
        return getFlowTargetDir(idx, 'LeftLowerArm', new THREE.Vector3(0.7, -0.7, 0));
      case 'LeftLowerArm':
      case 'LeftHand': {
        const elIdx = boneIndexByName.get('LeftLowerArm') ?? idx;
        return getFlowTargetDir(elIdx, 'LeftHand', new THREE.Vector3(0.75, -0.65, 0));
      }
      case 'RightUpperArm':
        return getFlowTargetDir(idx, 'RightLowerArm', new THREE.Vector3(-0.7, -0.7, 0));
      case 'RightLowerArm':
      case 'RightHand': {
        const elIdx = boneIndexByName.get('RightLowerArm') ?? idx;
        return getFlowTargetDir(elIdx, 'RightHand', new THREE.Vector3(-0.75, -0.65, 0));
      }
      case 'ExtraLeftUpperArm':
      case 'ExtraLeftLowerArm': {
        const uIdx = boneIndexByName.get('ExtraLeftUpperArm') ?? idx;
        return getFlowTargetDir(uIdx, 'ExtraLeftLowerArm', new THREE.Vector3(0.7, -0.7, 0));
      }
      case 'ExtraRightUpperArm':
      case 'ExtraRightLowerArm': {
        const uIdx = boneIndexByName.get('ExtraRightUpperArm') ?? idx;
        return getFlowTargetDir(uIdx, 'ExtraRightLowerArm', new THREE.Vector3(-0.7, -0.7, 0));
      }
      case 'LeftUpperLeg':
        return getFlowTargetDir(idx, 'LeftLowerLeg', downVec);
      case 'LeftLowerLeg':
      case 'LeftFoot': {
        const kIdx = boneIndexByName.get('LeftLowerLeg') ?? idx;
        return getFlowTargetDir(kIdx, 'LeftFoot', downVec);
      }
      case 'RightUpperLeg':
        return getFlowTargetDir(idx, 'RightLowerLeg', downVec);
      case 'RightLowerLeg':
      case 'RightFoot': {
        const kIdx = boneIndexByName.get('RightLowerLeg') ?? idx;
        return getFlowTargetDir(kIdx, 'RightFoot', downVec);
      }
      case 'ExtraLeftUpperLeg':
      case 'ExtraLeftLowerLeg': {
        const uIdx = boneIndexByName.get('ExtraLeftUpperLeg') ?? idx;
        return getFlowTargetDir(uIdx, 'ExtraLeftLowerLeg', downVec);
      }
      case 'ExtraRightUpperLeg':
      case 'ExtraRightLowerLeg': {
        const uIdx = boneIndexByName.get('ExtraRightUpperLeg') ?? idx;
        return getFlowTargetDir(uIdx, 'ExtraRightLowerLeg', downVec);
      }
      case 'Tail_01':
        return getFlowTargetDir(idx, 'Tail_02', new THREE.Vector3(0, -0.3, -0.95));
      case 'Tail_02':
        return getFlowTargetDir(idx, 'Tail_03', new THREE.Vector3(0, 0.25, -0.96));
      case 'Tail_03': {
        const t2Idx = boneIndexByName.get('Tail_02') ?? idx;
        return getFlowTargetDir(t2Idx, 'Tail_03', new THREE.Vector3(0, -0.25, -0.96));
      }
      case 'Neck':
      case 'Chest':
      case 'Spine':
      case 'Hips':
      default:
        return downVec.clone();
    }
  });

  const upAxis = new THREE.Vector3(0, 1, 0);
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const coatTipCol = new THREE.Color(coat.tipColor || '#FDE68A');
  const muzzleTipCol = new THREE.Color(
    coat.useMuzzleFurColor && coat.muzzleFurColor ? coat.muzzleFurColor : coat.tipColor || '#FDE68A'
  );
  const useBellyFurCol = Boolean(coat.useBellyFurColor && coat.bellyFurColor);
  const bellyFurBaseCol = useBellyFurCol ? new THREE.Color(coat.bellyFurColor) : null;
  const bellyFurTipCol = useBellyFurCol
    ? new THREE.Color(coat.bellyFurTipColor || coat.bellyFurColor)
    : null;
  const customBaseCol =
    coat.useCustomBaseColor && coat.baseColor ? new THREE.Color(coat.baseColor) : null;
  const spikeBaseCol = new THREE.Color(spikes.color || '#292524');
  const spikeTipCol = new THREE.Color(spikes.tipColor || '#FEF3C7');
  const qWorld = new THREE.Quaternion();
  const matLocal = new THREE.Matrix4();

  // ---- 1A. GRASS-STYLE CONTOUR-FLOWING SKINNED 3D FUR & FEATHER COAT ----
  if (wantCoat && (coat.mode.startsWith('fur') || coat.mode.startsWith('feathers')) && indexAttr && skinWAttr) {
    const isFeathers = coat.mode.startsWith('feathers');
    const isFine = coat.mode === 'furFine';
    const isShort = coat.mode === 'furShort';
    const isLong = coat.mode === 'furLong';
    const isBear = coat.mode === 'furThickBear';
    const isClumped = coat.mode === 'furClumped' || isBear;

    const densityMult = THREE.MathUtils.clamp(coat.density, 0.25, 3.0);
    const scaleSize = THREE.MathUtils.clamp(coat.scaleSize, 0.4, 2.2);
    const furLenMult = THREE.MathUtils.clamp(coat.furLength ?? 1.0, 0.04, 2.4);
    const furThickMult = THREE.MathUtils.clamp(coat.furThickness ?? 1.0, 0.08, 2.4);
    const furBaseWidthMult = THREE.MathUtils.clamp(coat.furBaseWidth ?? 0.52, 0.1, 1.5);
    const furSpread = THREE.MathUtils.clamp(coat.furSpread ?? 0.88, 0.0, 1.5);
    // Softness (0 = sleek downward contour hug, 1 = firm fluffy outward lift)
    const firmness = THREE.MathUtils.clamp(coat.furSoftness ?? 0.36, 0, 1);
    const clumpiness = THREE.MathUtils.clamp(coat.clumpiness ?? 0.45, 0, 1);
    const tipBlend = THREE.MathUtils.clamp(coat.tipBlend ?? 0.62, 0, 1);

    const faceLenScale = THREE.MathUtils.clamp(coat.faceLengthScale ?? 0.46, 0.0, 1.6);
    const faceThickScale = THREE.MathUtils.clamp(coat.faceThicknessScale ?? 0.62, 0.1, 1.5);
    const faceDensityScale = THREE.MathUtils.clamp(coat.faceDensityScale ?? 1.45, 0.25, 3.0);
    const torsoLenScale = THREE.MathUtils.clamp(coat.torsoLengthScale ?? 1.05, 0.2, 2.0);
    const torsoDensScale = THREE.MathUtils.clamp(coat.torsoDensityScale ?? 1.25, 0.2, 3.0);
    const limbLenScale = THREE.MathUtils.clamp(coat.limbLengthScale ?? 0.92, 0.2, 2.0);
    const limbDensScale = THREE.MathUtils.clamp(coat.limbDensityScale ?? 1.2, 0.2, 3.0);
    const tailLenScale = THREE.MathUtils.clamp(coat.tailLengthScale ?? 1.25, 0.2, 2.2);
    const tailDensScale = THREE.MathUtils.clamp(coat.tailDensityScale ?? 1.25, 0.2, 3.0);
    const bellyDensScale = THREE.MathUtils.clamp(coat.bellyFurDensity ?? 1.25, 0.2, 3.0);
    const bellyFurOffset = THREE.MathUtils.clamp(coat.bellyFurOffset ?? 0.0065, -0.01, 0.035);
    const bellyTrimOverlap = coat.bellyFurTrimOverlap !== false;

    const earLenScale = THREE.MathUtils.clamp(coat.earFurLengthScale ?? 0.26, 0.0, 1.5);
    const earThickScale = THREE.MathUtils.clamp(coat.earFurThicknessScale ?? 0.46, 0.1, 1.5);
    const earDensityScale = THREE.MathUtils.clamp(coat.earFurDensityScale ?? 1.15, 0.2, 3.0);

    const muzzleEnabled = coat.muzzleFurEnabled !== false && (coat.muzzleFurLength ?? 0.30) > 0.02;
    const muzzleLenScale = THREE.MathUtils.clamp(coat.muzzleFurLength ?? 0.30, 0.0, 1.5);
    const muzzleThickScale = THREE.MathUtils.clamp(coat.muzzleFurThickness ?? 0.52, 0.08, 1.6);
    const muzzleDensityScale = THREE.MathUtils.clamp(coat.muzzleFurDensity ?? 1.4, 0.1, 3.0);

    // Mode base dimensions (slenderized silky strands with fine needle tips)
    const baseModeLen = isFine
      ? 0.032
      : isShort
      ? 0.044
      : isLong
      ? 0.078
      : isBear
      ? 0.082
      : isFeathers
      ? 0.066
      : 0.068;
    const baseModeWidth = isFine
      ? 0.0075
      : isShort
      ? 0.0095
      : isLong
      ? 0.013
      : isBear
      ? 0.015
      : isFeathers
      ? 0.034
      : 0.012;

    const masterLen =
      baseModeLen * scaleSize * furLenMult * (0.55 + THREE.MathUtils.clamp(coat.intensity, 0.1, 1) * 0.55);
    const masterWidth = baseModeWidth * scaleSize * furThickMult;

    const featherBladeSpecs: {
      offX: number;
      splayX: number;
      hScale: number;
      wScale: number;
      archN: number;
      isUndercoat: boolean;
    }[] = [
      { offX: -0.62, splayX: -0.55, hScale: 0.88, wScale: 1.55, archN: 0.04, isUndercoat: true },
      { offX: 0.62, splayX: 0.55, hScale: 0.88, wScale: 1.55, archN: 0.04, isUndercoat: true },
      { offX: -0.28, splayX: -0.25, hScale: 1.04, wScale: 1.35, archN: 0.08, isUndercoat: false },
      { offX: 0.28, splayX: 0.25, hScale: 1.06, wScale: 1.35, archN: 0.08, isUndercoat: false },
    ];

    // Fur: 4 cohesive sculpted strands per cluster (1 soft under-lock + 3 sleek tapered guard hairs)
    const furBladeSpecs: {
      offX: number;
      splayX: number;
      hScale: number;
      wScale: number;
      archN: number;
      isUndercoat: boolean;
    }[] = [
      { offX: 0.0, splayX: 0.0, hScale: 0.82, wScale: 1.05, archN: 0.04, isUndercoat: true },
      { offX: -0.45, splayX: -0.62, hScale: 0.96, wScale: 0.68, archN: 0.14, isUndercoat: false },
      { offX: 0.0, splayX: 0.08, hScale: 1.08, wScale: 0.72, archN: 0.18, isUndercoat: false },
      { offX: 0.45, splayX: 0.62, hScale: 0.98, wScale: 0.68, archN: 0.14, isUndercoat: false },
    ];
    const bladeSpecs = isFeathers ? featherBladeSpecs : furBladeSpecs;

    // Eye, Nose, Mouth & Ear exclusion / framing zones in world space
    const eyeSp = eyeInfo?.eyeSpacing ?? 0.076;
    const eyeY = headCenterY + (eyeInfo?.eyeHeight ?? 0.03);
    const eyeR = Math.max(0.032, (eyeInfo?.eyeRadius ?? 0.045) * 1.08);
    const eyeCenterZ = eyeInfo?.eyeCenterZ ?? (headCenterZ + 0.12);
    const noseTip = eyeInfo?.hasMuzzle
      ? eyeInfo.muzzleEndPt
      : new THREE.Vector3(0, headCenterY - 0.02, headCenterZ + 0.16);
    const mouthY = eyeInfo?.mouthAnchorY ?? (noseTip.y - 0.045);
    const earCenters = eyeInfo?.earCenters ?? [];
    const earProtectR = eyeInfo?.earRadius ?? 0.068;

    // Helper classifying vertex region metrics from partWeights & seamZones
    const getVertexRegionMetrics = (vIdx: number, seamArr?: Int16Array, isExtraEar = false) => {
      let isInnerEar = false;
      let isOuterEar = false;
      let isBellyPad = false;
      let isMuzzleSeam = false;
      let isHorseBridge = false;
      if (seamArr && vIdx < seamArr.length) {
        const sz = seamArr[vIdx];
        if (sz === 89) isInnerEar = true;
        else if (sz === 88) isOuterEar = true;
        else if (sz === 90) isBellyPad = true;
        else if (sz === 98) isHorseBridge = true;
        else if (sz >= 100 && sz <= 104) isMuzzleSeam = true;
      }

      if (isExtraEar || !partWeights || vIdx * 15 + 14 >= partWeights.length) {
        return {
          isMuzzle: isMuzzleSeam,
          isFace: isHorseBridge,
          isInnerEar,
          isOuterEar,
          isBellyPad,
          lenMult: isInnerEar
            ? coat.innerEarFurEnabled
              ? earLenScale * 0.45
              : 0
            : isOuterEar
              ? earLenScale
              : isHorseBridge
                ? faceLenScale
                : torsoLenScale,
          thickMult: isOuterEar || isInnerEar ? earThickScale : isHorseBridge ? faceThickScale : 1.0,
          densityMult:
            isInnerEar && !coat.innerEarFurEnabled
              ? 0
              : (isOuterEar || isInnerEar) && earLenScale <= 0.015
                ? 0
                : isOuterEar
                  ? 1.25 * earDensityScale
                  : isInnerEar
                    ? 0.85 * earDensityScale
                    : isHorseBridge
                      ? faceDensityScale
                      : 1.0,
          muzzleWeight: isMuzzleSeam ? 1.0 : 0,
          faceWeight: isHorseBridge ? 1.0 : 0,
          limbWeight: 0,
          upperArmWeight: 0,
          neckWeight: 0,
          tailWeight: 0,
        };
      }
      const base = vIdx * 15;
      const wHead = (partWeights[base + 0] + partWeights[base + 1] + partWeights[base + 2]) / 255;
      const wMuzzle = partWeights[base + 3] / 255;
      const wTorso =
        (partWeights[base + 4] +
          partWeights[base + 5] +
          partWeights[base + 6] +
          partWeights[base + 7]) /
        255;
      const wBelly = partWeights[base + 6] / 255;
      const wLimb =
        (partWeights[base + 8] +
          partWeights[base + 9] +
          partWeights[base + 10] +
          partWeights[base + 11] +
          partWeights[base + 13] +
          partWeights[base + 14]) /
        255;
      const wTail = partWeights[base + 12] / 255;

      const totalW = Math.max(1e-4, wHead + wMuzzle + wTorso + wLimb + wTail);
      const nHead = wHead / totalW;
      const nMuzzle = wMuzzle / totalW;
      const nTorso = wTorso / totalW;
      const nLimb = wLimb / totalW;
      const nTail = wTail / totalW;
      const nUpperArm = (partWeights[base + 8] + partWeights[base + 13]) / 255 / totalW;
      const nNeck = (partWeights[base + 4] / 255) / totalW;

      const isMuzzle = !isHorseBridge && (isMuzzleSeam || nMuzzle > 0.38);
      const isFace = (nHead > 0.35 || isHorseBridge) && !isMuzzle && !isOuterEar && !isInnerEar;
      const effHead = isHorseBridge ? nHead + nMuzzle : nHead;
      const effMuz = isHorseBridge ? 0 : nMuzzle;

      if (!isBellyPad && bellyPatchEval) {
        const bMaskV = bellyPatchEval(
          posAttr.getX(vIdx),
          posAttr.getY(vIdx),
          posAttr.getZ(vIdx),
          normAttr.getZ(vIdx)
        );
        if (bMaskV >= 0.48) isBellyPad = true;
      } else if (!isBellyPad && !bellyPatchEval && wBelly > 0.45 && posAttr.getZ(vIdx) > 0.02) {
        isBellyPad = true;
      }

      let lenMult =
        effHead * faceLenScale +
        effMuz * muzzleLenScale +
        nTorso * torsoLenScale +
        nLimb * limbLenScale +
        nTail * tailLenScale;

      let thickMult =
        effHead * faceThickScale +
        effMuz * muzzleThickScale +
        (nTorso + nLimb + nTail) * 1.0;

      // Per-part regional density weighting
      let densMult =
        effHead * faceDensityScale +
        effMuz * muzzleDensityScale +
        nTorso * torsoDensScale +
        nLimb * limbDensScale +
        nTail * tailDensScale;

      if (isInnerEar) {
        if (!coat.innerEarFurEnabled || earLenScale <= 0.015) {
          densMult = 0;
          lenMult = 0;
        } else {
          lenMult = earLenScale * 0.45;
          thickMult = earThickScale * 0.65;
          densMult = 0.95 * earDensityScale;
        }
      } else if (isOuterEar) {
        if (earLenScale <= 0.015) {
          densMult = 0;
          lenMult = 0;
        } else {
          lenMult = earLenScale;
          thickMult = earThickScale;
          densMult = 1.2 * earDensityScale;
        }
      } else if (isBellyPad) {
        if (coat.bellyFurEnabled === false) {
          densMult = 0;
          lenMult = 0;
        } else {
          lenMult = torsoLenScale * (coat.bellyFurLength ?? 1.0);
          densMult = bellyDensScale;
        }
      } else if (isMuzzle) {
        if (!muzzleEnabled || muzzleLenScale <= 0.02) {
          densMult = 0;
          lenMult = 0;
        } else {
          densMult = muzzleDensityScale * 1.15;
          lenMult = muzzleLenScale;
          thickMult = muzzleThickScale;
        }
      } else if (isFace && faceLenScale <= 0.015) {
        densMult = 0;
        lenMult = 0;
      }

      return {
        isMuzzle,
        isFace,
        isInnerEar,
        isOuterEar,
        isBellyPad,
        lenMult,
        thickMult,
        densityMult: Math.max(0, densMult),
        muzzleWeight: isHorseBridge ? 0 : isMuzzleSeam ? 1.0 : nMuzzle,
        faceWeight: effHead,
        limbWeight: nLimb,
        upperArmWeight: nUpperArm,
        neckWeight: nNeck,
        tailWeight: nTail,
      };
    };

    const densityStrokes = coat.furDensityStrokes;
    const hasDensityMap = Array.isArray(densityStrokes) && densityStrokes.length > 0;
    let bodyPaintedDens: Float32Array | null = null;
    if (hasDensityMap) {
      bodyPaintedDens = new Float32Array(vCount);
      for (let vi = 0; vi < vCount; vi++) {
        bodyPaintedDens[vi] = evaluateFurDensityMultiplierAt(
          posAttr.getX(vi),
          posAttr.getY(vi),
          posAttr.getZ(vi),
          densityStrokes
        ).multiplier;
      }
    }

    type RegionMetrics = ReturnType<typeof getVertexRegionMetrics>;
    interface CandidateTri {
      sourcePos: THREE.BufferAttribute;
      sourceNorm: THREE.BufferAttribute;
      sourceCol: THREE.BufferAttribute;
      sourceSkinIdx: THREE.BufferAttribute | null;
      sourceSkinW: THREE.BufferAttribute | null;
      sourcePaintedDens: Float32Array | null;
      fixedBoneIndex: number;
      worldMatrix: THREE.Matrix4 | null;
      earCenterWorld: THREE.Vector3 | null;
      i0: number;
      i1: number;
      i2: number;
      weight: number;
      lenMult: number;
      thickMult: number;
      muzzleWeight: number;
      faceWeight: number;
      isOuterEar: boolean;
      m0: RegionMetrics;
      m1: RegionMetrics;
      m2: RegionMetrics;
    }

    const candidates: CandidateTri[] = [];
    let totalAreaWeight = 0;
    let baseAreaWeightSum = 0;

    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const pC = new THREE.Vector3();
    const edge1 = new THREE.Vector3();
    const edge2 = new THREE.Vector3();
    const crossVec = new THREE.Vector3();

    // Collect body mesh candidate triangles
    const triCount = indexAttr.count / 3;
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);

      const b0 = skinIdxAttr.getX(i0);
      if (excludedBones.has(b0)) continue;

      const m0 = getVertexRegionMetrics(i0, seamZones, false);
      const m1 = getVertexRegionMetrics(i1, seamZones, false);
      const m2 = getVertexRegionMetrics(i2, seamZones, false);
      const avgDens = (m0.densityMult + m1.densityMult + m2.densityMult) / 3;
      if (avgDens <= 0.005) continue;

      const avgPainted = bodyPaintedDens
        ? (bodyPaintedDens[i0] + bodyPaintedDens[i1] + bodyPaintedDens[i2]) / 3
        : 1.0;
      if (avgPainted <= 0.01) continue;

      if (!muzzleEnabled && (m0.isMuzzle || m1.isMuzzle || m2.isMuzzle) && (m0.muzzleWeight + m1.muzzleWeight + m2.muzzleWeight) / 3 > 0.25) continue;
      if (coat.bellyFurEnabled === false && m0.isBellyPad && m1.isBellyPad && m2.isBellyPad) continue;
      if (!coat.innerEarFurEnabled && (m0.isInnerEar || m1.isInnerEar || m2.isInnerEar)) continue;

      pA.fromBufferAttribute(posAttr, i0);
      pB.fromBufferAttribute(posAttr, i1);
      pC.fromBufferAttribute(posAttr, i2);

      edge1.subVectors(pB, pA);
      edge2.subVectors(pC, pA);
      crossVec.crossVectors(edge1, edge2);
      const area = crossVec.length() * 0.5;
      if (area < 1e-7) continue;

      const avgLen = (m0.lenMult + m1.lenMult + m2.lenMult) / 3;
      const avgThick = (m0.thickMult + m1.thickMult + m2.thickMult) / 3;
      const avgUpperArm = (m0.upperArmWeight + m1.upperArmWeight + m2.upperArmWeight) / 3;
      const avgLimb = (m0.limbWeight + m1.limbWeight + m2.limbWeight) / 3;
      const avgNeck = (m0.neckWeight + m1.neckWeight + m2.neckWeight) / 3;
      // Regional adaptive compensation: shorter/thinner regions + narrow upper-arms/neck that stretch during idle pose get extra root density
      const limbStretchBoost = 1.0 + avgUpperArm * 0.55 + avgLimb * 0.22 + avgNeck * 0.25;
      const localCompensation = THREE.MathUtils.clamp(
        (1.0 / Math.max(0.28, Math.pow(Math.max(0.12, avgLen) * Math.max(0.22, avgThick), 0.46))) *
          limbStretchBoost,
        1.0,
        2.85
      );
      const baseWeight = area * Math.max(0.25, avgDens) * localCompensation;
      const weight = hasDensityMap
        ? area * Math.max(0.012, avgDens * avgPainted) * localCompensation
        : baseWeight;
      baseAreaWeightSum += baseWeight;
      totalAreaWeight += weight;
      candidates.push({
        sourcePos: posAttr,
        sourceNorm: normAttr,
        sourceCol: colAttr,
        sourceSkinIdx: skinIdxAttr,
        sourceSkinW: skinWAttr,
        sourcePaintedDens: bodyPaintedDens,
        fixedBoneIndex: 0,
        worldMatrix: null,
        earCenterWorld: null,
        i0,
        i1,
        i2,
        weight,
        lenMult: avgLen,
        thickMult: avgThick,
        muzzleWeight: (m0.muzzleWeight + m1.muzzleWeight + m2.muzzleWeight) / 3,
        faceWeight: (m0.faceWeight + m1.faceWeight + m2.faceWeight) / 3,
        isOuterEar: m0.isOuterEar || m1.isOuterEar || m2.isOuterEar,
        m0,
        m1,
        m2,
      });
    }

    // Also collect high-resolution sculpted ear host triangles (outer back & rim)
    if (extraFurHosts && extraFurHosts.length > 0 && earLenScale > 0.015) {
      for (const host of extraFurHosts) {
        const hIdx = host.geometry.index;
        if (!hIdx) continue;
        const hPos = host.geometry.attributes.position as THREE.BufferAttribute;
        const hNorm = host.geometry.attributes.normal as THREE.BufferAttribute;
        const hCol = host.geometry.attributes.color as THREE.BufferAttribute;
        let hostPaintedDens: Float32Array | null = null;
        if (hasDensityMap) {
          hostPaintedDens = new Float32Array(hPos.count);
          for (let vi = 0; vi < hPos.count; vi++) {
            pA.fromBufferAttribute(hPos, vi).applyMatrix4(host.worldMatrix);
            hostPaintedDens[vi] = evaluateFurDensityMultiplierAt(
              pA.x,
              pA.y,
              pA.z,
              densityStrokes
            ).multiplier;
          }
        }
        const hTriCount = hIdx.count / 3;
        for (let t = 0; t < hTriCount; t++) {
          const i0 = hIdx.getX(t * 3);
          const i1 = hIdx.getX(t * 3 + 1);
          const i2 = hIdx.getX(t * 3 + 2);
          const m0 = getVertexRegionMetrics(i0, host.seamZones, true);
          const m1 = getVertexRegionMetrics(i1, host.seamZones, true);
          const m2 = getVertexRegionMetrics(i2, host.seamZones, true);
          const avgDens = (m0.densityMult + m1.densityMult + m2.densityMult) / 3;
          if (avgDens <= 0.005) continue;
          const avgPainted = hostPaintedDens
            ? (hostPaintedDens[i0] + hostPaintedDens[i1] + hostPaintedDens[i2]) / 3
            : 1.0;
          if (avgPainted <= 0.01) continue;
          if (!coat.innerEarFurEnabled && (m0.isInnerEar || m1.isInnerEar || m2.isInnerEar)) continue;

          pA.fromBufferAttribute(hPos, i0).applyMatrix4(host.worldMatrix);
          pB.fromBufferAttribute(hPos, i1).applyMatrix4(host.worldMatrix);
          pC.fromBufferAttribute(hPos, i2).applyMatrix4(host.worldMatrix);
          edge1.subVectors(pB, pA);
          edge2.subVectors(pC, pA);
          crossVec.crossVectors(edge1, edge2);
          const area = crossVec.length() * 0.5;
          if (area < 1e-8) continue;

          const baseWeight = area * Math.max(0.3, avgDens) * 2.2;
          const weight = hasDensityMap
            ? area * Math.max(0.012, avgDens * avgPainted) * 2.2
            : baseWeight;
          baseAreaWeightSum += baseWeight;
          totalAreaWeight += weight;
          candidates.push({
            sourcePos: hPos,
            sourceNorm: hNorm,
            sourceCol: hCol,
            sourceSkinIdx: null,
            sourceSkinW: null,
            sourcePaintedDens: hostPaintedDens,
            fixedBoneIndex: host.boneIndex,
            worldMatrix: host.worldMatrix,
            earCenterWorld: host.earCenterWorld ?? null,
            i0,
            i1,
            i2,
            weight,
            lenMult: (m0.lenMult + m1.lenMult + m2.lenMult) / 3,
            thickMult: (m0.thickMult + m1.thickMult + m2.thickMult) / 3,
            muzzleWeight: 0,
            faceWeight: 0,
            isOuterEar: true,
            m0,
            m1,
            m2,
          });
        }
      }
    }

    if (candidates.length > 0 && totalAreaWeight > 0) {
      // Trade 4-blades-per-spot clumping for up to 4x MORE independent root locations when furSpread is high,
      // filling every gap between tufts across all triangles with zero scanline grid aliasing!
      const baseClusterTarget = isBear
        ? 10500
        : isFine
        ? 11200
        : isFeathers
        ? 8600
        : isShort
        ? 10200
        : 9600;
      const shortBoost = THREE.MathUtils.clamp(1.0 / Math.max(0.40, Math.sqrt(furLenMult)), 1.0, 2.0);
      const thinBoost = THREE.MathUtils.clamp(
        1.0 / Math.max(0.42, Math.sqrt(furThickMult * THREE.MathUtils.lerp(0.50, 1.1, furBaseWidthMult))),
        1.0,
        1.95
      );
      const paintedGlobalScale =
        hasDensityMap && baseAreaWeightSum > 1e-6
          ? THREE.MathUtils.clamp(totalAreaWeight / baseAreaWeightSum, 0.35, 1.75)
          : 1.0;
      const equivalentClusters = Math.min(
        28000,
        Math.max(
          2800,
          Math.round(baseClusterTarget * densityMult * Math.max(shortBoost, thinBoost) * paintedGlobalScale)
        )
      );
      const bladesPerSpot = isFeathers
        ? 4
        : furSpread >= 0.70
          ? 1
          : furSpread >= 0.42
            ? 2
            : furSpread >= 0.20
              ? 3
              : 4;
      const targetSamples = Math.min(
        115000,
        Math.round((equivalentClusters * bladeSpecs.length) / bladesPerSpot)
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
      const normalMat = new THREE.Matrix3();

      const samplePos = new THREE.Vector3();
      const sampleNorm = new THREE.Vector3();
      const sampleCol = new THREE.Color();
      const bladePos = new THREE.Vector3();
      const bladeNormSample = new THREE.Vector3();
      const bladeColSample = new THREE.Color();
      const rootCol = new THREE.Color();
      const midCol = new THREE.Color();
      const tipColFinal = new THREE.Color();
      const flowDir = new THREE.Vector3();
      const bodyFlowTarget = new THREE.Vector3();
      const midFlowDir = new THREE.Vector3();
      const tipFlowDir = new THREE.Vector3();
      const pMid = new THREE.Vector3();
      const pTip = new THREE.Vector3();
      const sideDir = new THREE.Vector3();
      const bladeNorm = new THREE.Vector3();
      const lUpperArmIdx = boneIndexByName.get('LeftUpperArm') ?? -1;
      const rUpperArmIdx = boneIndexByName.get('RightUpperArm') ?? -1;
      const lUpperArmPos = lUpperArmIdx >= 0 ? boneWorldPos[lUpperArmIdx] : null;
      const rUpperArmPos = rUpperArmIdx >= 0 ? boneWorldPos[rUpperArmIdx] : null;

      // Unbiased per-triangle stratified sampling eliminates Marching Cubes scanline stripes / Moiré bald gaps
      const stepWeight = totalAreaWeight / targetSamples;
      let sampleCounter = 0;

      for (let ci = 0; ci < candidates.length; ci++) {
        const tri = candidates[ci];
        const expected = tri.weight / stepWeight;
        const baseCount = Math.floor(expected);
        const frac = expected - baseCount;
        const extra = hashInt01(ci * 7919 + 104729) < frac ? 1 : 0;
        const countHere = Math.min(64, baseCount + extra);
        if (countHere <= 0) continue;

        pA.fromBufferAttribute(tri.sourcePos, tri.i0);
        pB.fromBufferAttribute(tri.sourcePos, tri.i1);
        pC.fromBufferAttribute(tri.sourcePos, tri.i2);

        nA.fromBufferAttribute(tri.sourceNorm, tri.i0);
        nB.fromBufferAttribute(tri.sourceNorm, tri.i1);
        nC.fromBufferAttribute(tri.sourceNorm, tri.i2);

        if (tri.worldMatrix) {
          pA.applyMatrix4(tri.worldMatrix);
          pB.applyMatrix4(tri.worldMatrix);
          pC.applyMatrix4(tri.worldMatrix);
          normalMat.getNormalMatrix(tri.worldMatrix);
          nA.applyMatrix3(normalMat).normalize();
          nB.applyMatrix3(normalMat).normalize();
          nC.applyMatrix3(normalMat).normalize();
        }

        cA.setRGB(tri.sourceCol.getX(tri.i0), tri.sourceCol.getY(tri.i0), tri.sourceCol.getZ(tri.i0));
        cB.setRGB(tri.sourceCol.getX(tri.i1), tri.sourceCol.getY(tri.i1), tri.sourceCol.getZ(tri.i1));
        cC.setRGB(tri.sourceCol.getX(tri.i2), tri.sourceCol.getY(tri.i2), tri.sourceCol.getZ(tri.i2));

        for (let k = 0; k < countHere; k++) {
          sampleCounter++;
          const h1 = hashInt01(sampleCounter * 197 + 17);
          const h2 = hashInt01(sampleCounter * 313 + 53);
          const h3 = hashInt01(sampleCounter * 461 + 89);

          // Uniform barycentric coordinates inside triangle
          const r1 = Math.sqrt(h1);
          const u = 1 - r1;
          const v = r1 * (1 - h2);
          const w = r1 * h2;

          // Painted Fur Density Map per-sample modulation (smooth feathering & gap-fill scatter)
          const samplePainted = tri.sourcePaintedDens
            ? tri.sourcePaintedDens[tri.i0] * u +
              tri.sourcePaintedDens[tri.i1] * v +
              tri.sourcePaintedDens[tri.i2] * w
            : 1.0;
          if (samplePainted <= 0.015) continue;
          if (samplePainted < 0.96 && hashInt01(sampleCounter * 613 + 7) > samplePainted) continue;

          // Per-sample mask checks with interpolated barycentric weights
          const sampleMuzzleWeight = tri.m0.muzzleWeight * u + tri.m1.muzzleWeight * v + tri.m2.muzzleWeight * w;
          const isSampleMuzzle = (tri.m0.isMuzzle ? u : 0) + (tri.m1.isMuzzle ? v : 0) + (tri.m2.isMuzzle ? w : 0);
          if (!muzzleEnabled && (sampleMuzzleWeight > 0.22 || isSampleMuzzle > 0.22)) continue;

          const sampleBellyFrac = (tri.m0.isBellyPad ? u : 0) + (tri.m1.isBellyPad ? v : 0) + (tri.m2.isBellyPad ? w : 0);
          if (coat.bellyFurEnabled === false && sampleBellyFrac > 0.65) continue;

          const sampleInnerEarFrac = (tri.m0.isInnerEar ? u : 0) + (tri.m1.isInnerEar ? v : 0) + (tri.m2.isInnerEar ? w : 0);
          if (!coat.innerEarFurEnabled && sampleInnerEarFrac > 0.15) continue;

          samplePos
            .set(0, 0, 0)
            .addScaledVector(pA, u)
            .addScaledVector(pB, v)
            .addScaledVector(pC, w);
          sampleNorm
            .set(0, 0, 0)
            .addScaledVector(nA, u)
            .addScaledVector(nB, v)
            .addScaledVector(nC, w)
            .normalize();

          const sampleBellyMask =
            bellyPatchEval && !tri.isOuterEar
              ? bellyPatchEval(samplePos.x, samplePos.y, samplePos.z, sampleNorm.z)
              : 0;
          const bellyMainTopY = eyeInfo?.bellyMainTopY ?? 99;
          const isThroatBellyExt =
            Boolean(bellyPatchEval) &&
            samplePos.y > bellyMainTopY - 0.015 &&
            sampleBellyFrac > 0.48;
          const isBellySample = bellyPatchEval
            ? sampleBellyMask >= 0.48 || isThroatBellyExt
            : sampleBellyFrac > 0.45;
          if (coat.bellyFurEnabled === false && isBellySample) continue;

          // Fine facial framing: protect eyeballs/eyelids & smoothly taper & part fur around eye sockets, nose & mouth
          let facialDetailLenScale = 1.0;
          let eyePartDir: THREE.Vector3 | null = null;
          if (!tri.isOuterEar && sampleNorm.z > 0.15) {
            const dLeftEye = Math.hypot(samplePos.x - eyeSp, samplePos.y - eyeY, samplePos.z - eyeCenterZ);
            const dRightEye = Math.hypot(samplePos.x + eyeSp, samplePos.y - eyeY, samplePos.z - eyeCenterZ);
            const nearLeft = dLeftEye <= dRightEye;
            const dEye = nearLeft ? dLeftEye : dRightEye;
            if (sampleNorm.z > 0.3 && dEye < eyeR * 0.92) continue;
            if (dEye < eyeR * 2.25) {
              const eyeT = THREE.MathUtils.smoothstep(dEye, eyeR * 0.92, eyeR * 2.25);
              facialDetailLenScale = Math.min(facialDetailLenScale, THREE.MathUtils.lerp(0.22, 1.0, eyeT));
              const ex = nearLeft ? eyeSp : -eyeSp;
              const away = new THREE.Vector3(samplePos.x - ex, samplePos.y - eyeY, 0);
              if (away.lengthSq() > 1e-6) {
                eyePartDir = away.normalize();
              }
            }

            // Nose leather & mouth rim framing so nose & smile stay crisp and detailed
            const dNose = samplePos.distanceTo(noseTip);
            if (dNose < 0.048) {
              facialDetailLenScale = Math.min(
                facialDetailLenScale,
                THREE.MathUtils.lerp(0.24, 1.0, THREE.MathUtils.smoothstep(dNose, 0.014, 0.048))
              );
            }
            const dMouthY = Math.abs(samplePos.y - mouthY);
            if (samplePos.z > noseTip.z - 0.055 && dMouthY < 0.032 && Math.abs(samplePos.x) < 0.065) {
              facialDetailLenScale = Math.min(
                facialDetailLenScale,
                THREE.MathUtils.lerp(0.26, 1.0, THREE.MathUtils.smoothstep(dMouthY, 0.008, 0.032))
              );
            }
          }

          // Protect front of ear bowl from nearby temple/head fur
          if (!tri.isOuterEar && earCenters.length > 0) {
            for (let ei = 0; ei < earCenters.length; ei++) {
              const ec = earCenters[ei];
              const dEar = samplePos.distanceTo(ec);
              if (dEar < earProtectR * 1.15 && samplePos.z > ec.z - 0.015) {
                const earT = THREE.MathUtils.smoothstep(dEar, earProtectR * 0.65, earProtectR * 1.15);
                facialDetailLenScale = Math.min(facialDetailLenScale, THREE.MathUtils.lerp(0.24, 1.0, earT));
              }
            }
          }

          // Pick nearest vertex for clean 4-bone skin weights
          let domBone = tri.fixedBoneIndex;
          let si0 = tri.fixedBoneIndex;
          let si1 = 0;
          let si2 = 0;
          let si3 = 0;
          let sw0 = 1;
          let sw1 = 0;
          let sw2 = 0;
          let sw3 = 0;
          if (tri.sourceSkinIdx && tri.sourceSkinW) {
            const domVert = u >= v && u >= w ? tri.i0 : v >= w ? tri.i1 : tri.i2;
            domBone = tri.sourceSkinIdx.getX(domVert);
            si0 = tri.sourceSkinIdx.getX(domVert);
            si1 = tri.sourceSkinIdx.getY(domVert);
            si2 = tri.sourceSkinIdx.getZ(domVert);
            si3 = tri.sourceSkinIdx.getW(domVert);
            sw0 = tri.sourceSkinW.getX(domVert);
            sw1 = tri.sourceSkinW.getY(domVert);
            sw2 = tri.sourceSkinW.getZ(domVert);
            sw3 = tri.sourceSkinW.getW(domVert);
          }

          // Compute smooth multi-bone contour flow direction (eliminates abrupt shoulder & neck flow seams)
          if (tri.sourceSkinIdx && tri.sourceSkinW) {
            flowDir.set(0, 0, 0);
            flowDir
              .addScaledVector(boneFlowDirs[si0] ?? downVec, sw0)
              .addScaledVector(boneFlowDirs[si1] ?? downVec, sw1)
              .addScaledVector(boneFlowDirs[si2] ?? downVec, sw2)
              .addScaledVector(boneFlowDirs[si3] ?? downVec, sw3);
            if (flowDir.lengthSq() > 1e-6) {
              flowDir.normalize();
            } else {
              flowDir.copy(boneFlowDirs[domBone] ?? downVec);
            }
          } else {
            flowDir.copy(boneFlowDirs[domBone] ?? downVec);
          }

          const sampleLimbWeight = tri.m0.limbWeight * u + tri.m1.limbWeight * v + tri.m2.limbWeight * w;
          const sampleUpperArmWeight =
            tri.m0.upperArmWeight * u + tri.m1.upperArmWeight * v + tri.m2.upperArmWeight * w;
          const sampleNeckWeight = tri.m0.neckWeight * u + tri.m1.neckWeight * v + tri.m2.neckWeight * w;
          const sampleTailWeight = tri.m0.tailWeight * u + tri.m1.tailWeight * v + tri.m2.tailWeight * w;

          // Shoulder-cap & deltoid rim detection: keep rigid shoulder-shelf fur draping DOWNWARD along the torso/deltoid, never pulled sideways
          let shoulderRimT = 0;
          const shoulderAnchor = samplePos.x >= 0 ? lUpperArmPos : rUpperArmPos;
          const armIdxForSide = samplePos.x >= 0 ? lUpperArmIdx : rUpperArmIdx;
          if (!tri.isOuterEar && !isFeathers && shoulderAnchor && armIdxForSide >= 0) {
            const absShX = Math.max(0.08, Math.abs(shoulderAnchor.x));
            const dxSh = Math.abs(samplePos.x) - absShX * 0.50;
            const dySh = Math.abs(samplePos.y - shoulderAnchor.y);
            if (dxSh > 0 && dySh < 0.11) {
              shoulderRimT =
                THREE.MathUtils.smoothstep(dxSh, 0, absShX * 0.55) *
                (1 - THREE.MathUtils.smoothstep(dySh, 0.035, 0.11));
              if (shoulderRimT > 0.02 && sampleLimbWeight < 0.55) {
                flowDir.lerp(downVec, shoulderRimT * 0.82).normalize();
              }
            }
          }

          const domBoneName = bones[domBone]?.name || '';
          let strandSdfGroup = 0;
          if (domBoneName.startsWith('ExtraLeftUpperArm') || domBoneName.startsWith('ExtraLeftLowerArm')) {
            strandSdfGroup = 3;
          } else if (domBoneName.startsWith('ExtraRightUpperArm') || domBoneName.startsWith('ExtraRightLowerArm')) {
            strandSdfGroup = 4;
          } else if (domBoneName.startsWith('LeftUpperArm') || domBoneName.startsWith('LeftLowerArm') || domBoneName.startsWith('LeftHand')) {
            strandSdfGroup = 1;
          } else if (domBoneName.startsWith('RightUpperArm') || domBoneName.startsWith('RightLowerArm') || domBoneName.startsWith('RightHand')) {
            strandSdfGroup = 2;
          } else if (domBoneName.startsWith('ExtraLeftUpperLeg') || domBoneName.startsWith('ExtraLeftLowerLeg')) {
            strandSdfGroup = 7;
          } else if (domBoneName.startsWith('ExtraRightUpperLeg') || domBoneName.startsWith('ExtraRightLowerLeg')) {
            strandSdfGroup = 8;
          } else if (domBoneName.startsWith('LeftUpperLeg') || domBoneName.startsWith('LeftLowerLeg') || domBoneName.startsWith('LeftFoot')) {
            strandSdfGroup = 5;
          } else if (domBoneName.startsWith('RightUpperLeg') || domBoneName.startsWith('RightLowerLeg') || domBoneName.startsWith('RightFoot')) {
            strandSdfGroup = 6;
          }
          const isArmOrWingBone = domBoneName.includes('Arm') || domBoneName.includes('Hand');
          const isHeadRegion =
            tri.isOuterEar ||
            isFeathers ||
            tri.muzzleWeight > 0.3 ||
            samplePos.y > headCenterY + 0.015 ||
            (tri.faceWeight > 0.35 && sampleNeckWeight < 0.35);

          if (tri.isOuterEar && tri.earCenterWorld) {
            // Outer ear fur flows radially outward & backward (-Z) away from the ear dish so it never covers the inner ear recess!
            const fromEar = new THREE.Vector3().subVectors(samplePos, tri.earCenterWorld);
            fromEar.z -= 0.032;
            if (fromEar.lengthSq() > 1e-6) {
              flowDir.copy(fromEar.normalize());
            }
          } else if (isFeathers && isArmOrWingBone) {
            const sideSign = samplePos.x >= 0 ? 1 : -1;
            const wingSweep = new THREE.Vector3(sideSign * 0.84, -0.42, -0.34).normalize();
            flowDir.lerp(wingSweep, 0.78).normalize();
          } else if (tri.muzzleWeight > 0.3) {
            // Muzzle fur flows radially backward & downward from the nose tip along the snout contour
            const fromNose = new THREE.Vector3().subVectors(samplePos, noseTip);
            fromNose.y -= 0.035;
            if (fromNose.lengthSq() > 1e-5) {
              fromNose.normalize();
              flowDir.lerp(fromNose, Math.min(0.84, tri.muzzleWeight * 1.1)).normalize();
            }
          } else if (samplePos.y > headCenterY + 0.015) {
            // Smooth S-curve lateral sweep across forehead (zero center parting gap!) transitioning smoothly to crown/temples
            const smoothSideX = samplePos.x / Math.hypot(samplePos.x, 0.065);
            const foreheadT = THREE.MathUtils.smoothstep(sampleNorm.z, 0.15, 0.75);
            const upBackY = THREE.MathUtils.lerp(-0.34, 0.36, foreheadT);
            const backZ = THREE.MathUtils.lerp(-0.88, -0.68, foreheadT);
            const crownFlow = new THREE.Vector3(smoothSideX * 0.32, upBackY, backZ).normalize();
            flowDir.lerp(crownFlow, 0.84).normalize();
          } else if (tri.faceWeight > 0.35 && sampleNeckWeight < 0.35) {
            // Face & cheeks flow downward and gently outward toward the cheek contours
            const smoothSideX = samplePos.x / Math.hypot(samplePos.x, 0.055);
            const cheekSweep = new THREE.Vector3(smoothSideX * 0.34, -0.90, -0.25).normalize();
            flowDir.lerp(cheekSweep, Math.min(0.75, tri.faceWeight)).normalize();
          }

          if (eyePartDir) {
            flowDir.lerp(eyePartDir, 0.68).normalize();
          }

          // Ideal draped body-contour target direction BEFORE tangent-plane projection
          if (isHeadRegion) {
            bodyFlowTarget.copy(flowDir);
          } else if (
            (sampleLimbWeight > 0.42 || sampleTailWeight > 0.35) &&
            !domBoneName.includes('Chest')
          ) {
            bodyFlowTarget.copy(boneFlowDirs[domBone] ?? downVec);
          } else {
            bodyFlowTarget.copy(downVec);
          }

          // Project flowDir onto the surface tangent plane at samplePos
          const nDotF = sampleNorm.dot(flowDir);
          flowDir.addScaledVector(sampleNorm, -nDotF);
          if (flowDir.lengthSq() < 1e-5) {
            const sideSign = samplePos.x >= 0 ? 1 : -1;
            flowDir.set(sideSign * 0.5, 0, -0.85);
            const nDotFallback = sampleNorm.dot(flowDir);
            flowDir.addScaledVector(sampleNorm, -nDotFallback);
            if (flowDir.lengthSq() < 1e-5) {
              flowDir.set(1, 0, 0).addScaledVector(sampleNorm, -sampleNorm.x);
            }
          }
          flowDir.normalize();
          if (!Number.isFinite(flowDir.x) || !Number.isFinite(flowDir.y) || !Number.isFinite(flowDir.z)) {
            flowDir.set(0, -1, 0);
          }

          // Clumping / lock grouping: nearby strands share a subtle coherent wave azimuth
          // Attenuate wave parting on narrow limbs & center throat so fur never parts open into bare stripes
          const centerThroatHold = sampleNeckWeight > 0.2 && Math.abs(samplePos.x) < 0.055 ? 0.55 : 1.0;
          const limbFlowCalm = THREE.MathUtils.lerp(1.0, 0.55, Math.max(sampleLimbWeight, shoulderRimT)) * centerThroatHold;
          const clumpWave =
            Math.sin(samplePos.y * 24 + samplePos.x * 18 + samplePos.z * 22) *
            0.22 *
            clumpiness *
            limbFlowCalm;
          const randomJitter = (h3 - 0.5) * 0.22 * (1 - clumpiness * 0.45) * limbFlowCalm;

          sideDir.crossVectors(sampleNorm, flowDir).normalize();
          flowDir.addScaledVector(sideDir, clumpWave + randomJitter).normalize();
          sideDir.crossVectors(sampleNorm, flowDir).normalize();

          // Soft-to-Firm flow control, calibrated for narrow limb/shoulder curvature so arms hug sleekly instead of sticking out like spikes
          const contourHugAtten = isFeathers
            ? 1.0
            : THREE.MathUtils.lerp(1.0, 0.28, Math.min(1.0, sampleLimbWeight * 1.15 + sampleUpperArmWeight * 0.28)) *
              THREE.MathUtils.lerp(1.0, 0.32, shoulderRimT) *
              THREE.MathUtils.lerp(1.0, 0.58, Math.min(1.0, sampleNeckWeight * 1.4));
          const normalLift = (isFeathers
            ? THREE.MathUtils.lerp(0.06, 0.32, Math.pow(firmness, 1.25))
            : THREE.MathUtils.lerp(0.10, 0.64, Math.pow(firmness, 1.25))) * contourHugAtten;
          const gravityDroop = THREE.MathUtils.lerp(0.24, -0.05, firmness);
          const archMult = THREE.MathUtils.lerp(0.22, 0.92, firmness) * contourHugAtten;

          const activeLenMult = isBellySample
            ? torsoLenScale * (coat.bellyFurLength ?? 1.0)
            : tri.lenMult;
          let tuftLen =
            masterLen *
            activeLenMult *
            facialDetailLenScale *
            (0.84 + h3 * 0.34) *
            (isClumped && h2 > 0.6 ? 1.12 : 1.0);
          let overlapTrimLift = 1.0;
          if (
            !isBellySample &&
            bellyTrimOverlap &&
            coat.bellyFurEnabled !== false &&
            bellyPatchEval &&
            !tri.isOuterEar &&
            !isArmOrWingBone &&
            sampleNorm.z > -0.15
          ) {
            const midMask = bellyPatchEval(
              samplePos.x + flowDir.x * tuftLen * 0.55,
              samplePos.y + flowDir.y * tuftLen * 0.55,
              samplePos.z + flowDir.z * tuftLen * 0.55,
              sampleNorm.z
            );
            const tipMask = bellyPatchEval(
              samplePos.x + flowDir.x * tuftLen,
              samplePos.y + flowDir.y * tuftLen,
              samplePos.z + flowDir.z * tuftLen,
              sampleNorm.z
            );
            const overlapVal = Math.max(sampleBellyMask, midMask, tipMask);
            if (overlapVal > 0.14) {
              const trimT = THREE.MathUtils.smoothstep(overlapVal, 0.14, 0.68);
              tuftLen *= THREE.MathUtils.lerp(1.0, 0.28, trimT);
              overlapTrimLift = THREE.MathUtils.lerp(1.0, 0.45, trimT);
              if (Math.abs(samplePos.x) > 0.02) {
                flowDir.x += Math.sign(samplePos.x) * 0.38 * trimT;
                const nDotTrim = sampleNorm.dot(flowDir);
                flowDir.addScaledVector(sampleNorm, -nDotTrim);
                if (flowDir.lengthSq() > 1e-5) {
                  flowDir.normalize();
                  sideDir.crossVectors(sampleNorm, flowDir).normalize();
                }
              }
            }
          }
          if (tuftLen < 0.0018) continue;

          const tuftHalfW =
            masterWidth *
            0.5 *
            tri.thickMult *
            (0.88 + h1 * 0.26) *
            (isClumped ? 1.12 : 1.0);

          // Root-to-tip grass-style color gradient with subtle root ambient occlusion
          if (isBellySample && bellyFurBaseCol) {
            sampleCol.copy(bellyFurBaseCol);
          } else if (customBaseCol && !tri.isOuterEar && !isBellySample) {
            sampleCol.copy(customBaseCol);
          } else {
            sampleCol.setRGB(
              cA.r * u + cB.r * v + cC.r * w,
              cA.g * u + cB.g * v + cC.g * w,
              cA.b * u + cB.b * v + cC.b * w
            );
          }
          const activeTipCol =
            isBellySample && bellyFurTipCol
              ? bellyFurTipCol
              : tri.muzzleWeight > 0.35
                ? muzzleTipCol
                : coatTipCol;
          rootCol.copy(sampleCol).multiplyScalar(0.88);
          midCol.copy(sampleCol).lerp(activeTipCol, tipBlend * 0.36);
          tipColFinal.copy(sampleCol).lerp(activeTipCol, tipBlend);

          const splayFactor =
            THREE.MathUtils.lerp(1.05, 0.36, clumpiness) *
            THREE.MathUtils.lerp(1.0, 0.68, Math.max(sampleLimbWeight, shoulderRimT));
          const paintedExtraScatter = samplePainted > 1.05 ? Math.min(1.0, (samplePainted - 1.0) * 0.55) : 0;
          const localBladesPerSpot = !isFeathers && samplePainted > 1.15 ? 1 : bladesPerSpot;
          const barySpreadBlend =
            !isFeathers && localBladesPerSpot > 1
              ? Math.min(0.94, Math.max(furSpread * 0.85, paintedExtraScatter * 0.85))
              : 0;
          const limbSpreadScale = THREE.MathUtils.lerp(1.0, 0.72, Math.max(sampleLimbWeight, shoulderRimT));
          const effectiveSpread = Math.min(1.5, furSpread + paintedExtraScatter * 0.45);
          const tangentSpreadAmp =
            !isFeathers && !tri.isOuterEar
              ? (tri.muzzleWeight > 0.35 || tri.faceWeight > 0.35 ? 0.0042 : 0.0068) *
                limbSpreadScale *
                Math.max(0, effectiveSpread - 0.15) *
                scaleSize
              : 0;
          const curvK = THREE.MathUtils.lerp(3.8, 10.8, Math.max(sampleLimbWeight, tri.muzzleWeight));

          // Emit either 1 independent evenly-scattered strand per root sample (full coverage) or 2-4 clustered blades when furSpread is low
          for (let bi = 0; bi < localBladesPerSpot; bi++) {
            let isBladeBellyCur = isBellySample;
            const specIdx = localBladesPerSpot === 1 ? (sampleCounter + ci) % bladeSpecs.length : bi;
            const sp = bladeSpecs[specIdx];
            const bLen = tuftLen * sp.hScale;
            const bHw = tuftHalfW * sp.wScale;

            let rootOffX = localBladesPerSpot === 1 ? 0 : sp.offX * bHw * 0.55 * furBaseWidthMult;
            const tipSplayX =
              localBladesPerSpot === 1
                ? (h2 - 0.5) * 0.45 * bHw * splayFactor
                : (sp.offX * 0.5 + sp.splayX * splayFactor) * bHw;
            let curvSink = 0;

            if (localBladesPerSpot === 1) {
              bladePos.copy(samplePos);
              bladeNormSample.copy(sampleNorm);
              if (tangentSpreadAmp > 0) {
                const hb3 = hashInt01(sampleCounter * 389 + 37);
                const hb4 = hashInt01(sampleCounter * 491 + 41);
                const offSide = (hb3 - 0.5) * 2.0 * tangentSpreadAmp;
                const offFlow = (hb4 - 0.5) * 2.0 * tangentSpreadAmp;
                bladePos.addScaledVector(sideDir, offSide).addScaledVector(flowDir, offFlow);
                curvSink = (offSide * offSide + offFlow * offFlow) * curvK;
                if (bladeNormSample.z > 0.25) {
                  const dEyeB = Math.min(
                    Math.hypot(bladePos.x - eyeSp, bladePos.y - eyeY, bladePos.z - eyeCenterZ),
                    Math.hypot(bladePos.x + eyeSp, bladePos.y - eyeY, bladePos.z - eyeCenterZ)
                  );
                  if (dEyeB < eyeR * 0.92) continue;
                }
              }
            } else if (barySpreadBlend > 0.01) {
              const hb1 = hashInt01(sampleCounter * 179 + bi * 59 + 11);
              const hb2 = hashInt01(sampleCounter * 283 + bi * 97 + 23);
              const hb3 = hashInt01(sampleCounter * 389 + bi * 131 + 37);
              const hb4 = hashInt01(sampleCounter * 491 + bi * 167 + 41);
              const r1b = Math.sqrt(hb1);
              const bu2 = 1 - r1b;
              const bv2 = r1b * (1 - hb2);
              const bw2 = r1b * hb2;
              const bu = THREE.MathUtils.lerp(u, bu2, barySpreadBlend);
              const bv = THREE.MathUtils.lerp(v, bv2, barySpreadBlend);
              const bw = THREE.MathUtils.lerp(w, bw2, barySpreadBlend);

              if (!coat.innerEarFurEnabled) {
                const bInnerFrac = (tri.m0.isInnerEar ? bu : 0) + (tri.m1.isInnerEar ? bv : 0) + (tri.m2.isInnerEar ? bw : 0);
                if (bInnerFrac > 0.12) continue;
              }
              if (!muzzleEnabled) {
                const bMuzW = tri.m0.muzzleWeight * bu + tri.m1.muzzleWeight * bv + tri.m2.muzzleWeight * bw;
                if (bMuzW > 0.22) continue;
              }

              bladePos
                .set(0, 0, 0)
                .addScaledVector(pA, bu)
                .addScaledVector(pB, bv)
                .addScaledVector(pC, bw);
              bladeNormSample
                .set(0, 0, 0)
                .addScaledVector(nA, bu)
                .addScaledVector(nB, bv)
                .addScaledVector(nC, bw)
                .normalize();

              if (tangentSpreadAmp > 0) {
                const offSide = (hb3 - 0.5) * 2.0 * tangentSpreadAmp;
                const offFlow = (hb4 - 0.5) * 2.0 * tangentSpreadAmp;
                bladePos.addScaledVector(sideDir, offSide).addScaledVector(flowDir, offFlow);
                curvSink = (offSide * offSide + offFlow * offFlow) * curvK;
              }

              if (!tri.isOuterEar && bladeNormSample.z > 0.25) {
                const dEyeB = Math.min(
                  Math.hypot(bladePos.x - eyeSp, bladePos.y - eyeY, bladePos.z - eyeCenterZ),
                  Math.hypot(bladePos.x + eyeSp, bladePos.y - eyeY, bladePos.z - eyeCenterZ)
                );
                if (dEyeB < eyeR * 0.92) continue;
              }

              const bladeBellyFrac =
                (tri.m0.isBellyPad ? bu : 0) +
                (tri.m1.isBellyPad ? bv : 0) +
                (tri.m2.isBellyPad ? bw : 0);
              const bladeBellyMask =
                bellyPatchEval && !tri.isOuterEar
                  ? bellyPatchEval(bladePos.x, bladePos.y, bladePos.z, bladeNormSample.z)
                  : 0;
              const isBladeBelly = bellyPatchEval
                ? bladeBellyMask >= 0.48 || (bladePos.y > bellyMainTopY - 0.015 && bladeBellyFrac > 0.48)
                : bladeBellyFrac > 0.45;
              if (coat.bellyFurEnabled === false && isBladeBelly) continue;
              isBladeBellyCur = isBladeBelly;
              if (isBladeBelly && bellyFurBaseCol) {
                bladeColSample.copy(bellyFurBaseCol);
              } else if (customBaseCol && !tri.isOuterEar && !isBladeBelly) {
                bladeColSample.copy(customBaseCol);
              } else {
                bladeColSample.setRGB(
                  cA.r * bu + cB.r * bv + cC.r * bw,
                  cA.g * bu + cB.g * bv + cC.g * bw,
                  cA.b * bu + cB.b * bv + cC.b * bw
                );
              }
              const bladeTipCol =
                isBladeBelly && bellyFurTipCol
                  ? bellyFurTipCol
                  : tri.muzzleWeight > 0.35
                    ? muzzleTipCol
                    : coatTipCol;
              rootCol.copy(bladeColSample).multiplyScalar(0.90);
              midCol.copy(bladeColSample).lerp(bladeTipCol, tipBlend * 0.36);
              tipColFinal.copy(bladeColSample).lerp(bladeTipCol, tipBlend);
              rootOffX *= THREE.MathUtils.lerp(1.0, 0.35, furSpread / 1.5);
            } else {
              isBladeBellyCur = isBellySample;
              bladePos.copy(samplePos);
              bladeNormSample.copy(sampleNorm);
            }

            if (
              sdfEvaluator &&
              !tri.isOuterEar &&
              (sdfEvaluator.hasSdfGroups
                ? sdfEvaluator.evaluateGroup(bladePos.x, bladePos.y, bladePos.z, strandSdfGroup)
                : sdfEvaluator.evaluate(bladePos.x, bladePos.y, bladePos.z)) < -0.006
            ) {
              continue;
            }

            const vStart = furPositions.length / 3;
            const bellyLift = isBladeBellyCur ? bellyFurOffset : 0;

            // V-fold ridge offset along normal (strictly non-negative so no edge dips into skin!)
            const vFoldDepth = bHw * (isFeathers ? 0.12 : 0.16) * Math.min(1.0, furBaseWidthMult + 0.35);
            const minMidClear = Math.max(0.0020, bLen * 0.055) + Math.max(0, bellyLift * 0.85);
            const minTipClear = Math.max(0.0028, bLen * 0.075) + Math.max(0, bellyLift);

            const tightLimbOrShoulder = Math.max(sampleLimbWeight, shoulderRimT);
            const maxLimbNormClear =
              !isFeathers && tightLimbOrShoulder > 0.18
                ? THREE.MathUtils.lerp(0.045, 0.011, tightLimbOrShoulder) * scaleSize
                : 0.11;
            const alongFlow1 = bLen * 0.46;
            const alongNorm1 = Math.max(
              minMidClear,
              Math.min(
                maxLimbNormClear * 0.85 + Math.max(0, bellyLift),
                bLen * (normalLift * 0.48 * overlapTrimLift + sp.archN * 0.50 * archMult * overlapTrimLift) + bellyLift
              )
            );

            const alongFlow2 = bLen * (0.96 + gravityDroop * 0.14);
            const alongNorm2 = Math.max(
              minTipClear,
              Math.min(
                maxLimbNormClear + Math.max(0, bellyLift),
                bLen * (normalLift * 0.72 * overlapTrimLift + (sp.archN - gravityDroop * 0.12) * archMult * overlapTrimLift) + bellyLift
              )
            );

            const enableContourWrap = !isHeadRegion && !isFeathers && !tri.isOuterEar;
            if (enableContourWrap) {
              const upShelfFactor = bladeNormSample.y > 0.08 ? Math.min(1.0, bladeNormSample.y * 1.45) : 0;
              const downShelfFactor = bladeNormSample.y < -0.15 ? Math.min(1.0, (-bladeNormSample.y - 0.15) * 1.35) : 0;
              const wrapBase = Math.max(tightLimbOrShoulder, upShelfFactor, downShelfFactor * 0.8);
              const midWrapT = THREE.MathUtils.clamp(0.28 + wrapBase * 0.42, 0.25, 0.72);
              const tipWrapT = THREE.MathUtils.clamp(0.58 + wrapBase * 0.36, 0.55, 0.94);

              midFlowDir.copy(flowDir).lerp(bodyFlowTarget, midWrapT).normalize();
              tipFlowDir.copy(flowDir).lerp(bodyFlowTarget, tipWrapT).normalize();

              pMid
                .copy(bladePos)
                .addScaledVector(midFlowDir, alongFlow1)
                .addScaledVector(bladeNormSample, alongNorm1);

              const tipSegLen = Math.max(0.002, alongFlow2 - alongFlow1);
              const tipTuckNorm =
                wrapBase > 0.18
                  ? -alongNorm1 * THREE.MathUtils.lerp(0.15, 0.42, wrapBase)
                  : Math.max(-alongNorm1 * 0.2, alongNorm2 - alongNorm1);
              pTip
                .copy(pMid)
                .addScaledVector(tipFlowDir, tipSegLen)
                .addScaledVector(bladeNormSample, tipTuckNorm);

              if (sdfEvaluator) {
                const dMid = sdfEvaluator.hasSdfGroups
                  ? sdfEvaluator.evaluateGroup(pMid.x, pMid.y, pMid.z, strandSdfGroup)
                  : sdfEvaluator.evaluate(pMid.x, pMid.y, pMid.z);
                if (dMid < minMidClear) {
                  const [nx, ny, nz] = sdfEvaluator.hasSdfGroups
                    ? sdfEvaluator.evaluateGroupNormal(pMid.x, pMid.y, pMid.z, 0.004, strandSdfGroup)
                    : sdfEvaluator.evaluateNormal(pMid.x, pMid.y, pMid.z, 0.004);
                  const push = minMidClear - dMid;
                  pMid.x += nx * push;
                  pMid.y += ny * push;
                  pMid.z += nz * push;
                }
                const dTip = sdfEvaluator.hasSdfGroups
                  ? sdfEvaluator.evaluateGroup(pTip.x, pTip.y, pTip.z, strandSdfGroup)
                  : sdfEvaluator.evaluate(pTip.x, pTip.y, pTip.z);
                if (dTip < minTipClear) {
                  const [nx, ny, nz] = sdfEvaluator.hasSdfGroups
                    ? sdfEvaluator.evaluateGroupNormal(pTip.x, pTip.y, pTip.z, 0.004, strandSdfGroup)
                    : sdfEvaluator.evaluateNormal(pTip.x, pTip.y, pTip.z, 0.004);
                  const push = minTipClear - dTip;
                  pTip.x += nx * push;
                  pTip.y += ny * push;
                  pTip.z += nz * push;
                }
              }
            } else {
              pMid
                .copy(bladePos)
                .addScaledVector(flowDir, alongFlow1)
                .addScaledVector(bladeNormSample, alongNorm1);
              pTip
                .copy(bladePos)
                .addScaledVector(flowDir, alongFlow2)
                .addScaledVector(bladeNormSample, alongNorm2);

              // Keep torso/belly feathers from plunging back inside curved belly/chest geometry
              if (isFeathers && !isArmOrWingBone && !tri.isOuterEar && sdfEvaluator) {
                const dMid = sdfEvaluator.hasSdfGroups
                  ? sdfEvaluator.evaluateGroup(pMid.x, pMid.y, pMid.z, strandSdfGroup)
                  : sdfEvaluator.evaluate(pMid.x, pMid.y, pMid.z);
                if (dMid < minMidClear) {
                  const [nx, ny, nz] = sdfEvaluator.hasSdfGroups
                    ? sdfEvaluator.evaluateGroupNormal(pMid.x, pMid.y, pMid.z, 0.004, strandSdfGroup)
                    : sdfEvaluator.evaluateNormal(pMid.x, pMid.y, pMid.z, 0.004);
                  const push = minMidClear - dMid;
                  pMid.x += nx * push;
                  pMid.y += ny * push;
                  pMid.z += nz * push;
                }
                const dTip = sdfEvaluator.hasSdfGroups
                  ? sdfEvaluator.evaluateGroup(pTip.x, pTip.y, pTip.z, strandSdfGroup)
                  : sdfEvaluator.evaluate(pTip.x, pTip.y, pTip.z);
                if (dTip < minTipClear) {
                  const [nx, ny, nz] = sdfEvaluator.hasSdfGroups
                    ? sdfEvaluator.evaluateGroupNormal(pTip.x, pTip.y, pTip.z, 0.004, strandSdfGroup)
                    : sdfEvaluator.evaluateNormal(pTip.x, pTip.y, pTip.z, 0.004);
                  const push = minTipClear - dTip;
                  pTip.x += nx * push;
                  pTip.y += ny * push;
                  pTip.z += nz * push;
                }
              }
            }

            // Base width controlled directly by furBaseWidthMult so strands can be slender hairs OR fuller tufts
            const baseShapeFactor = isFeathers ? 0.45 : sp.isUndercoat ? 0.52 : 0.34;
            const rootHw = bHw * baseShapeFactor * furBaseWidthMult;
            const midHw = rootHw * (isFeathers ? 1.45 : 0.72);
            const rootEmbed = 0.0005 + curvSink - THREE.MathUtils.clamp(bellyLift * 0.45, -0.004, 0.014); // Seat flush on surface (or slightly proud when belly offset > 0)

            // Vertex 0: Base Left
            furPositions.push(
              bladePos.x + sideDir.x * (rootOffX - rootHw) - bladeNormSample.x * rootEmbed,
              bladePos.y + sideDir.y * (rootOffX - rootHw) - bladeNormSample.y * rootEmbed,
              bladePos.z + sideDir.z * (rootOffX - rootHw) - bladeNormSample.z * rootEmbed
            );
            // Vertex 1: Base Right
            furPositions.push(
              bladePos.x + sideDir.x * (rootOffX + rootHw) - bladeNormSample.x * rootEmbed,
              bladePos.y + sideDir.y * (rootOffX + rootHw) - bladeNormSample.y * rootEmbed,
              bladePos.z + sideDir.z * (rootOffX + rootHw) - bladeNormSample.z * rootEmbed
            );
            // Vertex 2: Mid Left (outward V-fold, never depressed below skin!)
            const midX = (rootOffX + tipSplayX) * 0.5;
            furPositions.push(
              pMid.x + sideDir.x * (midX - midHw),
              pMid.y + sideDir.y * (midX - midHw),
              pMid.z + sideDir.z * (midX - midHw)
            );
            // Vertex 3: Mid Right (raised V-fold spine)
            furPositions.push(
              pMid.x + sideDir.x * (midX + midHw) + bladeNormSample.x * vFoldDepth,
              pMid.y + sideDir.y * (midX + midHw) + bladeNormSample.y * vFoldDepth,
              pMid.z + sideDir.z * (midX + midHw) + bladeNormSample.z * vFoldDepth
            );
            // Vertex 4: Curved Tapered Tip
            furPositions.push(
              pTip.x + sideDir.x * tipSplayX,
              pTip.y + sideDir.y * tipSplayX,
              pTip.z + sideDir.z * tipSplayX
            );

            // Evaluate mid/tip joint skin weights near shoulder/hip joints so strands spanning Chest->UpperArm bend smoothly with the lowered arm!
            const useJointFlexSkin =
              enableContourWrap &&
              sdfEvaluator &&
              tri.sourceSkinIdx &&
              tri.sourceSkinW &&
              (sampleLimbWeight > 0.02 || shoulderRimT > 0.02 || sampleUpperArmWeight > 0.02);
            const midSkin = useJointFlexSkin
              ? sdfEvaluator.evaluateColorAndWeights(
                  pMid.x,
                  pMid.y,
                  pMid.z,
                  bones.length,
                  undefined,
                  0,
                  strandSdfGroup
                )
              : null;
            const tipSkin = useJointFlexSkin
              ? sdfEvaluator.evaluateColorAndWeights(
                  pTip.x,
                  pTip.y,
                  pTip.z,
                  bones.length,
                  undefined,
                  0,
                  strandSdfGroup
                )
              : null;

            // Smooth normals tilted slightly side-to-side across the V-fold for velvet sheen
            for (let vi = 0; vi < 5; vi++) {
              const sideTilt = vi === 0 || vi === 2 ? -0.26 : vi === 1 || vi === 3 ? 0.26 : 0.0;
              bladeNorm
                .copy(bladeNormSample)
                .addScaledVector(sideDir, sideTilt)
                .addScaledVector(flowDir, vi === 4 ? 0.25 : 0.08)
                .normalize();
              furNormals.push(bladeNorm.x, bladeNorm.y, bladeNorm.z);

              const c = vi < 2 ? rootCol : vi < 4 ? midCol : tipColFinal;
              furColors.push(c.r, c.g, c.b);
              if (vi < 2 || !midSkin || !tipSkin) {
                furSkinIndices.push(si0, si1, si2, si3);
                furSkinWeights.push(sw0, sw1, sw2, sw3);
              } else if (vi < 4) {
                furSkinIndices.push(
                  midSkin.skinIndices[0],
                  midSkin.skinIndices[1],
                  midSkin.skinIndices[2],
                  midSkin.skinIndices[3]
                );
                furSkinWeights.push(
                  midSkin.skinWeights[0],
                  midSkin.skinWeights[1],
                  midSkin.skinWeights[2],
                  midSkin.skinWeights[3]
                );
              } else {
                furSkinIndices.push(
                  tipSkin.skinIndices[0],
                  tipSkin.skinIndices[1],
                  tipSkin.skinIndices[2],
                  tipSkin.skinIndices[3]
                );
                furSkinWeights.push(
                  tipSkin.skinWeights[0],
                  tipSkin.skinWeights[1],
                  tipSkin.skinWeights[2],
                  tipSkin.skinWeights[3]
                );
              }
            }

            // 3 triangles per curved V-fold blade
            furIndices.push(
              vStart + 0,
              vStart + 1,
              vStart + 2,
              vStart + 2,
              vStart + 1,
              vStart + 3,
              vStart + 2,
              vStart + 3,
              vStart + 4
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

        // Vertex tip weight for GPU wind reaction (0 at root, 0.35 at mid, 1.0 at tip)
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
          roughness: coatMatSpec ? coatMatSpec.roughness : isFine ? 0.78 : 0.86,
          metalness: coatMatSpec ? coatMatSpec.metalness : 0.0,
          side: THREE.DoubleSide,
        });

        // Dynamic wind reaction uniform on fur tips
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
              sin(windPhase) * 0.008 + cos(uTime * 1.6 + transformed.z * 4.2) * 0.005,
              cos(windPhase * 0.75) * 0.003,
              sin(windPhase * 1.15 + 0.6) * 0.007
            ) * uWindStrength * furTipWeight;
            transformed += windOffset;
            `
          );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <normal_fragment_begin>',
              `
              float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
              vec3 normal = normalize( vNormal );
              vec3 nonPerturbedNormal = normal;
              `
            )
            .replace(
              '#include <lights_fragment_end>',
              `
              #include <lights_fragment_end>
              float furRim = pow(1.0 - clamp(abs(dot(geometryNormal, geometryViewDir)), 0.0, 1.0), 2.2);
              reflectedLight.indirectDiffuse += diffuseColor.rgb * (furRim * 0.16);
              `
            );
        };
        furMat.userData = furUniforms;

        const furSkinnedMesh = new THREE.SkinnedMesh(furGeo, furMat);
        furSkinnedMesh.name = 'OrganicFurCoatMesh';
        furSkinnedMesh.userData.noVertexPaint = true;
        furSkinnedMesh.castShadow = false;
        furSkinnedMesh.receiveShadow = true;
        furSkinnedMesh.onBeforeRender = () => {
          furUniforms.uTime.value = performance.now() * 0.001;
        };
        root.add(furSkinnedMesh);
        furSkinnedMesh.bind(skeleton);
      }
    }
  } else if (wantCoat && coat.mode.startsWith('scales')) {
    // ---- 1B. RAISED 3D SCALE SHINGLES (Fish, Dragon, Hex) ----
    const coatPartsByBone = new Map<number, THREE.BufferGeometry[]>();
    const isDragon = coat.mode === 'scalesDragon';
    const isHex = coat.mode === 'scalesHex';
    const targetSamples = Math.round(320 * THREE.MathUtils.clamp(coat.density, 0.25, 2.0));
    const stride = Math.max(1, Math.floor(vCount / Math.max(1, targetSamples)));
    const tuftW = 0.026 * coat.scaleSize;

    for (let i = 0; i < vCount; i += stride) {
      const boneIdx = skinIdxAttr.getX(i);
      if (excludedBones.has(boneIdx)) continue;

      tmpPos.fromBufferAttribute(posAttr, i);
      tmpNorm.fromBufferAttribute(normAttr, i).normalize();

      if (tmpPos.y > headCenterY - 0.14 && tmpPos.z > headCenterZ + 0.015 && tmpNorm.z > 0.22) {
        continue;
      }

      tmpColor.setRGB(colAttr.getX(i), colAttr.getY(i), colAttr.getZ(i));
      const scLen = 0.036 * coat.scaleSize;
      const partGeo = new THREE.ConeGeometry(tuftW, scLen, isDragon ? 4 : isHex ? 6 : 5);
      partGeo.scale(1.15, 1, isDragon ? 0.42 : 0.28);
      partGeo.translate(0, scLen * 0.24, 0);
      const dir = tmpNorm
        .clone()
        .multiplyScalar(0.45)
        .add(new THREE.Vector3(0, -0.68, -0.12))
        .normalize();
      paintGeometryGradient(partGeo, tmpColor, coatTipCol, 0, scLen * 0.6);

      qWorld.setFromUnitVectors(upAxis, dir);
      matLocal.compose(tmpPos, qWorld, new THREE.Vector3(1, 1, 1));
      matLocal.premultiply(boneWorldInv[boneIdx]);
      partGeo.applyMatrix4(matLocal);

      let list = coatPartsByBone.get(boneIdx);
      if (!list) {
        list = [];
        coatPartsByBone.set(boneIdx, list);
      }
      list.push(partGeo);
    }

    const coatMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: coatMatSpec ? coatMatSpec.roughness : 0.34,
      metalness: coatMatSpec ? coatMatSpec.metalness : 0.08,
    });
    if (coatMatSpec) applyDetailMaterialSpec(coatMat, coatMatSpec, 'organic', 0.0025);
    coatPartsByBone.forEach((parts, boneIdx) => {
      const merged = mergeVertexColoredGeometries(parts);
      if (merged && bones[boneIdx]) {
        const mesh = new THREE.Mesh(merged, coatMat);
        mesh.name = `CharCoat_${boneIdx}`;
        mesh.castShadow = true;
        bones[boneIdx].add(mesh);
      }
    });
  }

  const spikePartsByBone = new Map<number, THREE.BufferGeometry[]>();

  if (wantSpikes) {
    const spikeSamples = Math.round(
      (spikes.zone === 'fullBody' ? 220 : spikes.zone === 'spine' ? 75 : 140) *
        THREE.MathUtils.clamp(spikes.density, 0.25, 1.8)
    );
    const stride = Math.max(1, Math.floor(vCount / Math.max(1, spikeSamples)));
    const sweepFrac = THREE.MathUtils.clamp(spikes.sweepDeg / 85, -0.25, 0.95);
    const sLen = THREE.MathUtils.clamp(spikes.length, 0.04, 0.45);
    const sRad = 0.02 * THREE.MathUtils.clamp(spikes.thickness, 0.4, 2.2);

    for (let i = 0; i < vCount; i += stride) {
      const boneIdx = skinIdxAttr.getX(i);
      if (excludedBones.has(boneIdx)) continue;

      tmpPos.fromBufferAttribute(posAttr, i);
      tmpNorm.fromBufferAttribute(normAttr, i).normalize();

      // Always protect eyes, brow & front of face
      if (tmpPos.y > headCenterY - 0.14 && tmpPos.z > headCenterZ - 0.01 && tmpNorm.z > 0.12) {
        continue;
      }

      // Filter by requested placement zone
      if (spikes.zone === 'spine') {
        const onBackSpine = Math.abs(tmpPos.x) < 0.095 && tmpNorm.z < -0.25;
        const onCrownRidge = Math.abs(tmpPos.x) < 0.075 && tmpPos.y > headCenterY + 0.03 && tmpNorm.y > 0.35;
        if (!onBackSpine && !onCrownRidge) continue;
      } else if (spikes.zone === 'headAndBack') {
        const onBack = tmpNorm.z < -0.12;
        const onCrown = tmpPos.y > headCenterY + 0.04 && tmpNorm.y > 0.28;
        if (!onBack && !onCrown) continue;
      } else if (spikes.zone === 'shouldersAndBack') {
        const onBackOrShoulder = tmpNorm.z < -0.15 || (tmpNorm.y > 0.45 && Math.abs(tmpPos.x) > 0.08 && tmpPos.y < headCenterY);
        if (!onBackOrShoulder) continue;
      }

      const h = hashInt01(i * 131 + 29);
      const lenThis = sLen * (0.76 + h * 0.48);
      let partGeo: THREE.BufferGeometry;

      if (spikes.style === 'dorsalFins') {
        partGeo = new THREE.ConeGeometry(sRad * 2.1, lenThis * 1.15, 5);
        partGeo.scale(0.32, 1, 1.9);
      } else if (spikes.style === 'crystalSpines') {
        partGeo = new THREE.CylinderGeometry(sRad * 0.25, sRad * 1.05, lenThis, 6);
      } else if (spikes.style === 'boneSpikes') {
        partGeo = new THREE.ConeGeometry(sRad * 1.28, lenThis, 7);
      } else {
        // Porcupine quills: long slender banded needles
        partGeo = new THREE.ConeGeometry(sRad * 0.68, lenThis * 1.18, 6);
      }
      partGeo.translate(0, lenThis * 0.45, 0);
      paintGeometryGradient(partGeo, spikeBaseCol, spikeTipCol, 0, lenThis * 0.95);

      const dir = tmpNorm
        .clone()
        .lerp(new THREE.Vector3(0, -0.18, -1).normalize(), Math.max(0, sweepFrac))
        .normalize();
      if (sweepFrac < 0) {
        dir.lerp(new THREE.Vector3(0, 1, 0), -sweepFrac).normalize();
      }
      qWorld.setFromUnitVectors(upAxis, dir);
      matLocal.compose(tmpPos, qWorld, new THREE.Vector3(1, 1, 1));
      matLocal.premultiply(boneWorldInv[boneIdx]);
      partGeo.applyMatrix4(matLocal);

      let list = spikePartsByBone.get(boneIdx);
      if (!list) {
        list = [];
        spikePartsByBone.set(boneIdx, list);
      }
      list.push(partGeo);
    }

    const spikeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: spikesMatSpec
        ? spikesMatSpec.roughness
        : spikes.style === 'crystalSpines'
          ? 0.16
          : 0.48,
      metalness: spikesMatSpec
        ? spikesMatSpec.metalness
        : spikes.style === 'crystalSpines'
          ? 0.18
          : 0.04,
      flatShading: spikes.style === 'crystalSpines',
    });
    if (spikesMatSpec) applyDetailMaterialSpec(spikeMat, spikesMatSpec, 'organic', 0.003);
    spikePartsByBone.forEach((parts, boneIdx) => {
      const merged = mergeVertexColoredGeometries(parts);
      if (merged && bones[boneIdx]) {
        const mesh = new THREE.Mesh(merged, spikeMat);
        mesh.name = `CharSpikes_${boneIdx}`;
        mesh.castShadow = true;
        bones[boneIdx].add(mesh);
      }
    });
  }
}

