import * as THREE from 'three';
import type {
  CharacterDetailMaterialSpec,
  CharacterEyebrowExpression,
  CharacterMaterialFinish,
  CharacterSurfaceFinishPreset,
} from '../../types/maker';

export interface DetailFinishPresetDef {
  id: CharacterSurfaceFinishPreset;
  label: string;
  roughness: number;
  metalness: number;
  textureGrain: number;
}

export const DETAIL_FINISH_PRESETS: DetailFinishPresetDef[] = [
  { id: 'matte', label: 'Matte', roughness: 0.90, metalness: 0.0, textureGrain: 0.32 },
  { id: 'clay', label: 'Clay', roughness: 0.66, metalness: 0.02, textureGrain: 0.14 },
  { id: 'satin', label: 'Satin', roughness: 0.44, metalness: 0.03, textureGrain: 0.14 },
  { id: 'silk', label: 'Silk', roughness: 0.28, metalness: 0.05, textureGrain: 0.42 },
  { id: 'glossy', label: 'Glossy', roughness: 0.12, metalness: 0.04, textureGrain: 0.04 },
  { id: 'metallic', label: 'Metal', roughness: 0.24, metalness: 0.82, textureGrain: 0.20 },
];

export function resolveDetailMaterialSpec(
  override: Partial<CharacterDetailMaterialSpec> | undefined,
  fallback: CharacterDetailMaterialSpec
): CharacterDetailMaterialSpec {
  const roughness = THREE.MathUtils.clamp(
    Number.isFinite(override?.roughness) ? (override!.roughness as number) : fallback.roughness,
    0.05,
    0.98
  );
  const metalness = THREE.MathUtils.clamp(
    Number.isFinite(override?.metalness) ? (override!.metalness as number) : fallback.metalness,
    0,
    1
  );
  const textureGrain = THREE.MathUtils.clamp(
    Number.isFinite(override?.textureGrain)
      ? (override!.textureGrain as number)
      : fallback.textureGrain,
    0,
    1
  );
  return {
    preset: override?.preset ?? fallback.preset,
    roughness,
    metalness,
    textureGrain,
  };
}

export function bodyFinishToMaterialSpec(finish: CharacterMaterialFinish): CharacterDetailMaterialSpec {
  switch (finish) {
    case 'glossySlime':
      return { preset: 'glossy', roughness: 0.16, metalness: 0.04, textureGrain: 0 };
    case 'toonSatin':
      return { preset: 'satin', roughness: 0.54, metalness: 0.01, textureGrain: 0 };
    case 'velvetCreature':
      return { preset: 'matte', roughness: 0.86, metalness: 0.0, textureGrain: 0.18 };
    case 'clay':
    default:
      return { preset: 'clay', roughness: 0.64, metalness: 0.02, textureGrain: 0.06 };
  }
}

export type DetailMicroTextureKind = 'hair' | 'organic';

interface CachedMicroTexPair {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const microTexCache = new Map<DetailMicroTextureKind, CachedMicroTexPair>();

function hash01Tex(n: number): number {
  let x = (n | 0) * 374761393;
  x = (x ^ (x >> 13)) * 1274126177;
  return ((x ^ (x >> 16)) >>> 0) / 4294967295;
}

/**
 * Generates and caches seamless tileable bump + roughness micro-textures.
 * Cached module-wide (ownedByMaterial is NOT set) so slider drags are instant and disposal is safe.
 */
export function getDetailMicroTextures(kind: DetailMicroTextureKind): CachedMicroTexPair | null {
  if (typeof document === 'undefined') return null;
  const cached = microTexCache.get(kind);
  if (cached) return cached;

  const size = 256;
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  bumpCanvas.width = roughCanvas.width = size;
  bumpCanvas.height = roughCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  if (!bCtx || !rCtx) return null;

  if (kind === 'hair') {
    // Seamless vertical silky strand grooves aligned with lock V axis
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#EAEAEA';
    rCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 180; i++) {
      const x = hash01Tex(i * 19 + 3) * size;
      const w = 0.8 + hash01Tex(i * 31 + 11) * 2.2;
      const hi = i % 2 === 0;
      const bVal = hi ? Math.round(165 + hash01Tex(i * 43) * 80) : Math.round(55 + hash01Tex(i * 47) * 65);
      const rVal = hi ? 255 : 196;
      for (const ox of [-size, 0, size]) {
        bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
        bCtx.fillRect(x + ox, 0, w, size);
        rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rCtx.fillRect(x + ox, 0, w, size);
      }
    }
  } else {
    // Organic fine matte clay / leather / brushed micro-grain
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const n1 = hash01Tex(((x >> 1) * 73856093) ^ ((y >> 1) * 19349663));
        const n2 = hash01Tex((x * 19349663) ^ (y * 83492791));
        const v = Math.round(112 + (n1 * 0.65 + n2 * 0.35 - 0.5) * 90);
        const rv = Math.round(224 + (n1 - 0.5) * 52);
        bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = v;
        bImg.data[idx + 3] = 255;
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(185, Math.min(255, rv));
        rImg.data[idx + 3] = 255;
      }
    }
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }

  const makeTex = (canvas: HTMLCanvasElement, repeatX: number, repeatY: number) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const pair: CachedMicroTexPair = {
    bumpMap: makeTex(bumpCanvas, kind === 'hair' ? 3 : 4, kind === 'hair' ? 1 : 4),
    roughnessMap: makeTex(roughCanvas, kind === 'hair' ? 3 : 4, kind === 'hair' ? 1 : 4),
  };
  microTexCache.set(kind, pair);
  return pair;
}

export function applyDetailMaterialSpec(
  mat: THREE.MeshStandardMaterial,
  spec: CharacterDetailMaterialSpec,
  texKind: DetailMicroTextureKind,
  baseBumpScale = 0.0045
): THREE.MeshStandardMaterial {
  mat.roughness = THREE.MathUtils.clamp(spec.roughness, 0.05, 0.98);
  mat.metalness = THREE.MathUtils.clamp(spec.metalness, 0, 1);
  const grain = THREE.MathUtils.clamp(spec.textureGrain ?? 0, 0, 1);
  if (grain > 0.02) {
    const pair = getDetailMicroTextures(texKind);
    if (pair) {
      mat.bumpMap = pair.bumpMap;
      mat.bumpScale = baseBumpScale * grain;
      if (grain > 0.14) {
        mat.roughnessMap = pair.roughnessMap;
      }
    }
  }
  return mat;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const c = new THREE.Color(hex || '#D4C2B0');
  const out = c.clone().convertLinearToSRGB();
  return [out.r, out.g, out.b];
}

export function createClayMaterial(finish: CharacterMaterialFinish): THREE.MeshStandardMaterial {
  const spec = bodyFinishToMaterialSpec(finish);
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: spec.roughness,
    metalness: spec.metalness,
  });
}

export function tupleVec(v: THREE.Vector3): [number, number, number] {
  return [v.x, v.y, v.z];
}

export function expressionTiltOffset(expr: CharacterEyebrowExpression): number {
  switch (expr) {
    case 'determined':
      return -18;
    case 'friendly':
      return 12;
    case 'surprised':
      return 8;
    case 'sly':
      return -10;
    default:
      return 0;
  }
}

