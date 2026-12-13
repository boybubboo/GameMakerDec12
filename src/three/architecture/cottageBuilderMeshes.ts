import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BuildingMaterialId, PlayerBuiltPiece } from '../../types/maker';
import {
  applyPieceSurfaceGrungeAndWeathering,
  createBuildingSurfaceMaterial,
  createCustomBuildingSurfaceMaterial,
  createDarkWoodMaterial,
  createIronHardwareMaterial,
  createOrganicStoneBoxGeometry,
  normalizeWorldSpaceUVs,
  type DoorAnimationControl,
} from './buildingBlocks';
import { COTTAGE_PIECE_BY_ID } from '../../data/cottageBuildingCatalog';
import { buildVillagePieceMesh } from './villagePieceMeshes';
import {
  buildStylizedFireAssembly,
  createStylizedLanternHaloMesh,
  updateStylizedVfxUniforms,
} from '../rendering/stylizedVfxMaterials';
import { buildArchitecturalElementGroup } from './architecturalElements';

function mulberry32(seed: number): () => number {
  let a = (seed | 0) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashPieceSeed(x: number, y: number, z: number, variantSeed: number): number {
  const ix = Math.round(x * 10);
  const iy = Math.round(y * 10);
  const iz = Math.round(z * 10);
  let h = (ix * 374761393) ^ (iy * 668265263) ^ (iz * 2147483647) ^ (variantSeed * 1597334677);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Gently perturbs vertices of a subdivided BoxGeometry so cottage walls, roofs,
 * and timber planks read as hand-troweled or hand-hewn rather than sharp primitives.
 */
function sculptHandCraftedBox(
  w: number,
  h: number,
  d: number,
  segX: number,
  segY: number,
  segZ: number,
  seed: number,
  amp = 0.028,
  ridgeSag = 0
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, segX, segY, segZ);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const pA = (seed % 97) * 0.17 + 0.5;
  const pB = ((seed >> 5) % 89) * 0.21 + 1.3;
  const halfW = Math.max(0.01, w * 0.5);
  const halfH = Math.max(0.01, h * 0.5);

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);

    const nx = vx / halfW;
    const ny = vy / halfH;
    const wave =
      Math.sin(vx * 2.4 + pA) * Math.cos(vy * 2.1 + pB) * 0.6 +
      Math.sin(vz * 3.1 - vx * 1.9 + pB) * 0.4;
    const edgeMask = 1 - Math.min(1, Math.abs(nx) * 0.35);

    vz += wave * amp * edgeMask;
    vx += Math.sin(vy * 2.8 + pA) * amp * 0.45;
    if (ridgeSag !== 0) {
      // Gentle catenary sag along center of old cottage roof / beam
      const sagFactor = Math.max(0, 1 - nx * nx);
      vy -= sagFactor * ridgeSag * (0.45 + 0.55 * (ny * 0.5 + 0.5));
    }
    pos.setXYZ(i, vx, vy, vz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// SHARED POOLED MATERIALS (dramatically cuts shader/material count & enables
// cross-village static batching; tagged so disposeObject3D never disposes them)
// ============================================================================
const _pooledSurfaceMats = new Map<string, THREE.MeshStandardMaterial>();
const _pooledMossMats: (THREE.MeshStandardMaterial | null)[] = [null, null];
const _pooledWarmGlowMats: (THREE.MeshStandardMaterial | null)[] = [null, null];
let _pooledDarkWoodMat: THREE.MeshStandardMaterial | null = null;
let _pooledIronMat: THREE.MeshStandardMaterial | null = null;
let _pooledTransparentGlassMat: THREE.MeshStandardMaterial | null = null;
let _pooledAlcoveBackMat: THREE.MeshStandardMaterial | null = null;
let _pooledVertexColorMat: THREE.MeshStandardMaterial | null = null;

const _pooledVertexColorMats = new Map<string, THREE.MeshStandardMaterial>();
const _pooledTexturedVertexColorMats = new Map<string, THREE.MeshStandardMaterial>();

function markSharedPooled<T extends THREE.Material>(mat: T): T {
  mat.userData.isSharedPooledMaterial = true;
  return mat;
}

function getSharedDarkWoodMaterial(): THREE.MeshStandardMaterial {
  if (!_pooledDarkWoodMat) {
    _pooledDarkWoodMat = markSharedPooled(createDarkWoodMaterial());
  }
  return _pooledDarkWoodMat;
}

function getSharedIronHardwareMaterial(): THREE.MeshStandardMaterial {
  if (!_pooledIronMat) {
    _pooledIronMat = markSharedPooled(createIronHardwareMaterial());
  }
  return _pooledIronMat;
}

export function getSharedVertexColorMaterialFor(
  roughness = 0.84,
  metalness = 0.04,
  emissiveHex = 0x000000,
  emissiveIntensity = 0,
  side: THREE.Side = THREE.FrontSide
): THREE.MeshStandardMaterial {
  const rQ = Math.round(THREE.MathUtils.clamp(roughness, 0, 1) * 5) / 5;
  const mQ = Math.round(THREE.MathUtils.clamp(metalness, 0, 1) * 5) / 5;
  const eQ = emissiveIntensity > 0.02 ? Math.round(emissiveIntensity * 4) / 4 : 0;
  const eHex = eQ > 0 ? emissiveHex : 0;
  const key = `${rQ}|${mQ}|${eHex}|${eQ}|${side}`;
  let mat = _pooledVertexColorMats.get(key);
  if (!mat) {
    mat = markSharedPooled(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        vertexColors: true,
        roughness: rQ,
        metalness: mQ,
        emissive: eHex,
        emissiveIntensity: eQ,
        side,
      })
    );
    _pooledVertexColorMats.set(key, mat);
  }
  return mat;
}

export function getSharedTexturedVertexColorMaterialFor(
  src: THREE.MeshStandardMaterial
): THREE.MeshStandardMaterial {
  if (!src.map && !src.bumpMap && !src.normalMap && !src.roughnessMap) {
    return getSharedVertexColorMaterialFor(
      src.roughness,
      src.metalness,
      src.emissive.getHex(),
      src.emissiveIntensity,
      src.side
    );
  }
  const rQ = Math.round(THREE.MathUtils.clamp(src.roughness, 0, 1) * 5) / 5;
  const mQ = Math.round(THREE.MathUtils.clamp(src.metalness, 0, 1) * 5) / 5;
  const eQ = src.emissiveIntensity > 0.02 ? Math.round(src.emissiveIntensity * 4) / 4 : 0;
  const eHex = eQ > 0 ? src.emissive.getHex() : 0;
  const bumpQ = src.bumpMap ? Math.round((src.bumpScale ?? 1) * 20) / 20 : 0;
  const key = `${src.map?.uuid ?? ''}|${src.bumpMap?.uuid ?? ''}|${bumpQ}|${
    src.normalMap?.uuid ?? ''
  }|${src.roughnessMap?.uuid ?? ''}|${rQ}|${mQ}|${eHex}|${eQ}|${src.side}`;
  let mat = _pooledTexturedVertexColorMats.get(key);
  if (!mat) {
    mat = markSharedPooled(
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        vertexColors: true,
        map: src.map ?? null,
        bumpMap: src.bumpMap ?? null,
        bumpScale: bumpQ,
        normalMap: src.normalMap ?? null,
        roughnessMap: src.roughnessMap ?? null,
        roughness: rQ,
        metalness: mQ,
        emissive: eHex,
        emissiveIntensity: eQ,
        side: src.side,
      })
    );
    _pooledTexturedVertexColorMats.set(key, mat);
  }
  return mat;
}

function getSharedVertexColorMaterial(): THREE.MeshStandardMaterial {
  if (!_pooledVertexColorMat) {
    _pooledVertexColorMat = getSharedVertexColorMaterialFor(0.84, 0.04, 0, 0, THREE.FrontSide);
  }
  return _pooledVertexColorMat;
}

function createMossMaterial(seed: number): THREE.MeshStandardMaterial {
  const bucket = Math.abs(seed | 0) % 2;
  let mat = _pooledMossMats[bucket];
  if (!mat) {
    const rand = mulberry32(bucket * 911 + 17);
    const hue = 0.23 + (rand() - 0.5) * 0.03;
    const col = new THREE.Color().setHSL(hue, 0.45 + rand() * 0.08, 0.28 + rand() * 0.06);
    mat = markSharedPooled(
      new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.94,
        metalness: 0.0,
      })
    );
    _pooledMossMats[bucket] = mat;
  }
  return mat;
}

function createWarmWindowGlassMaterial(seed = 0): THREE.MeshStandardMaterial {
  const bucket = Math.abs(seed | 0) % 2;
  let mat = _pooledWarmGlowMats[bucket];
  if (!mat) {
    mat = markSharedPooled(
      new THREE.MeshStandardMaterial({
        color: '#F5E7C6',
        emissive: '#FF9E2C',
        emissiveIntensity: 0.0,
        roughness: 0.24,
        metalness: 0.08,
      })
    );
    mat.userData.isPooledNightGlow = true;
    mat.userData.glowPhaseBucket = bucket;
    _pooledWarmGlowMats[bucket] = mat;
  }
  return mat;
}

function createTransparentWindowGlassMaterial(): THREE.MeshStandardMaterial {
  if (!_pooledTransparentGlassMat) {
    // Fast StandardMaterial instead of expensive MeshPhysicalMaterial clearcoat shader
    _pooledTransparentGlassMat = markSharedPooled(
      new THREE.MeshStandardMaterial({
        color: '#CFE8F2',
        emissive: '#FFB14D',
        emissiveIntensity: 0.12,
        roughness: 0.08,
        metalness: 0.22,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    _pooledTransparentGlassMat.userData.isPooledNightGlow = true;
    _pooledTransparentGlassMat.userData.isTransparentWindowMat = true;
  }
  return _pooledTransparentGlassMat;
}

function createRecessedAlcoveBackingMaterial(): THREE.MeshStandardMaterial {
  if (!_pooledAlcoveBackMat) {
    _pooledAlcoveBackMat = markSharedPooled(
      new THREE.MeshStandardMaterial({
        color: '#3A281A',
        emissive: '#7A471E',
        emissiveIntensity: 0.22,
        roughness: 0.88,
        metalness: 0.0,
      })
    );
  }
  return _pooledAlcoveBackMat;
}

function createSubtleTintedMaterial(
  materialId: BuildingMaterialId,
  seed: number,
  tintRange = 0.055
): THREE.MeshStandardMaterial {
  // Pool into 3 subtle hand-crafted shade buckets per materialId so walls keep organic variation
  // while collapsing hundreds of duplicate materials down to a few dozen shared ones.
  const bucket = Math.abs(seed | 0) % 3;
  const key = `${materialId}|${bucket}`;
  const cached = _pooledSurfaceMats.get(key);
  if (cached) return cached;

  const mat = markSharedPooled(createBuildingSurfaceMaterial(materialId));
  const offset = (bucket - 1) * 0.5; // -0.5, 0, +0.5
  const hsl = { h: 0, s: 0, l: 0 };
  mat.color.getHSL(hsl);
  mat.color.setHSL(
    (hsl.h + offset * 0.012 + 1) % 1,
    THREE.MathUtils.clamp(hsl.s + offset * 0.03, 0, 1),
    THREE.MathUtils.clamp(hsl.l + offset * Math.min(0.06, tintRange), 0.15, 0.98)
  );
  _pooledSurfaceMats.set(key, mat);
  return mat;
}

/**
 * Updates all shared night-lantern and warm-window glow materials in O(1) per frame.
 */
export function updatePooledCottageGlowMaterials(elapsed: number, nightLampFactor: number): void {
  for (let i = 0; i < _pooledWarmGlowMats.length; i++) {
    const mat = _pooledWarmGlowMats[i];
    if (!mat) continue;
    const flicker = 0.94 + Math.sin(elapsed * 4.2 + i * 2.15) * 0.06;
    mat.emissiveIntensity = 1.9 * nightLampFactor * 1.45 * flicker;
  }
  if (_pooledTransparentGlassMat) {
    const gentle = 0.96 + Math.sin(elapsed * 3.1) * 0.04;
    _pooledTransparentGlassMat.emissiveIntensity =
      nightLampFactor > 0.01 ? (0.1 + nightLampFactor * 0.42) * gentle : 0.06;
  }
  updateStylizedVfxUniforms(nightLampFactor);
}

/**
 * Adds a mossy stone terrain-hugging foundation skirt extending below Y=0
 * so cottages on forest slopes never show floating undersides.
 */
function addTerrainFoundationSkirt(
  group: THREE.Group,
  width: number,
  depth: number,
  seed: number,
  skirtDepth = 1.15
): void {
  const skirtMat = createSubtleTintedMaterial('mossyFieldstone', seed + 77, 0.04);
  const skirtGeo = createOrganicStoneBoxGeometry(
    width * 1.02,
    skirtDepth,
    depth * 1.02,
    1,
    1,
    1,
    0.36,
    seed + 77,
    0.045
  );
  const skirt = new THREE.Mesh(skirtGeo, skirtMat);
  skirt.position.y = -skirtDepth * 0.5 + 0.06;
  skirt.userData.noUvNormalize = true;
  skirt.userData.isFoundationSkirt = true;
  group.add(skirt);
}

/**
 * Adds organic sculpted moss cushions clinging to roof ridges, eaves, or stone bases.
 */
function addMossPillows(
  group: THREE.Group,
  rand: () => number,
  mossMat: THREE.MeshStandardMaterial,
  count: number,
  placer: (idx: number) => [number, number, number, number, number, number]
): void {
  const baseGeo = new THREE.DodecahedronGeometry(0.18, 0);
  for (let i = 0; i < count; i++) {
    const [x, y, z, sx, sy, sz] = placer(i);
    const clump = new THREE.Mesh(baseGeo, mossMat);
    clump.position.set(x, y, z);
    clump.scale.set(sx, sy, sz);
    clump.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
    clump.userData.noUvNormalize = true;
    group.add(clump);
  }
}

/**
 * Builds a lush overflowing cottage flower box (usable standalone or attached under windows).
 */
function buildFlowerBoxAssembly(
  width: number,
  seed: number,
  boxMat: THREE.MeshStandardMaterial
): THREE.Group {
  const rand = mulberry32(seed + 412);
  const boxGroup = new THREE.Group();
  const soilMat = new THREE.MeshStandardMaterial({ color: '#463120', roughness: 0.96 });
  const leafMat = createMossMaterial(seed + 31);
  const bloomPalette = ['#E27AA8', '#B889E8', '#F2C94C', '#F299B8', '#FFFFFF', '#E68A5C'];

  // Hand-nailed timber planter trough + support corbels
  const trough = new THREE.Mesh(sculptHandCraftedBox(width, 0.22, 0.28, 5, 2, 2, seed, 0.012), boxMat);
  trough.position.y = 0.11;
  const soil = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.06, 0.22), soilMat);
  soil.position.y = 0.2;
  boxGroup.add(trough, soil);

  for (const bx of [-width * 0.36, width * 0.36]) {
    const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.2), boxMat);
    corbel.position.set(bx, -0.05, -0.03);
    corbel.rotation.x = 0.22;
    boxGroup.add(corbel);
  }

  // Trailing foliage mounds & varied woodland blossoms
  const foliCount = Math.max(6, Math.round(width * 8));
  const foliageGeo = new THREE.DodecahedronGeometry(0.11, 0);
  const bloomGeo = new THREE.DodecahedronGeometry(0.058, 0);
  const swayGroup = new THREE.Group();
  swayGroup.userData.breezeSway = true;
  swayGroup.userData.swayPhase = rand() * Math.PI * 2;

  for (let i = 0; i < foliCount; i++) {
    const t = foliCount > 1 ? i / (foliCount - 1) - 0.5 : 0;
    const fx = t * (width - 0.12) + (rand() - 0.5) * 0.08;
    const fz = (rand() - 0.35) * 0.16;
    const fy = 0.24 + rand() * 0.11;
    const leaf = new THREE.Mesh(foliageGeo, leafMat);
    leaf.position.set(fx, fy, fz);
    leaf.scale.set(0.9 + rand() * 0.65, 0.75 + rand() * 0.55, 0.9 + rand() * 0.6);
    leaf.userData.noUvNormalize = true;
    swayGroup.add(leaf);

    // Occasional trailing vine spilling over the front rim
    if (rand() > 0.45) {
      const drape = new THREE.Mesh(foliageGeo, leafMat);
      drape.position.set(fx, 0.14 - rand() * 0.12, 0.15 + rand() * 0.05);
      drape.scale.set(0.65, 1.1 + rand() * 0.6, 0.55);
      drape.userData.noUvNormalize = true;
      swayGroup.add(drape);
    }
  }

  const bloomCount = Math.max(9, Math.round(width * 13));
  for (let i = 0; i < bloomCount; i++) {
    const colorHex = bloomPalette[Math.floor(rand() * bloomPalette.length)];
    const bMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.72 });
    const bloom = new THREE.Mesh(bloomGeo, bMat);
    bloom.position.set(
      (rand() - 0.5) * (width - 0.08),
      0.27 + rand() * 0.17,
      (rand() - 0.3) * 0.22
    );
    bloom.scale.setScalar(0.75 + rand() * 0.65);
    bloom.userData.noUvNormalize = true;
    swayGroup.add(bloom);
  }
  boxGroup.add(swayGroup);
  return boxGroup;
}

/**
 * Builds an organically imperfect whitewashed (or natural wood) picket fence segment
 * where every single picket pale has seeded height, lean, width, and tip wear.
 */
function buildOrganicPicketFenceMesh(
  piece: PlayerBuiltPiece,
  mat: THREE.MeshStandardMaterial,
  seed: number,
  isGate: boolean
): THREE.Group {
  const group = new THREE.Group();
  const rand = mulberry32(seed);
  const ironMat = getSharedIronHardwareMaterial();
  const slope = THREE.MathUtils.clamp(piece.slopeRad ?? 0, -0.45, 0.45);
  const totalW = isGate ? 1.5 : 2.0;
  const halfW = totalW * 0.5;

  // Hand-set end posts with slightly uneven lean and weathered cap finials
  const postPositions = [-halfW + 0.09, halfW - 0.09];
  for (let pi = 0; pi < postPositions.length; pi++) {
    const px = postPositions[pi];
    const postH = 0.96 + (rand() - 0.5) * 0.08;
    const postYOff = Math.tan(slope) * px;
    const post = new THREE.Mesh(
      sculptHandCraftedBox(0.145, postH, 0.145, 2, 5, 2, seed + pi * 31, 0.014),
      createSubtleTintedMaterial(piece.material, seed + pi * 19, 0.06)
    );
    post.position.set(px, postH * 0.5 + postYOff - 0.06, (rand() - 0.5) * 0.015);
    post.rotation.z = (rand() - 0.5) * 0.055;
    post.rotation.x = (rand() - 0.5) * 0.04;
    group.add(post);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.105, 0.085, 6),
      mat
    );
    cap.position.set(px, postH + postYOff - 0.03, post.position.z);
    cap.rotation.y = Math.PI / 6 + (rand() - 0.5) * 0.15;
    group.add(cap);
  }

  const buildPicketSlats = (
    parent: THREE.Group,
    spanW: number,
    offsetX: number,
    picketCount: number,
    applySlope: boolean
  ) => {
    // Upper & lower horizontal stringer rails (slightly bowed / hand-sawn)
    for (const railY of [0.26, 0.68]) {
      const rail = new THREE.Mesh(
        sculptHandCraftedBox(spanW, 0.072, 0.048, 6, 1, 1, seed + Math.round(railY * 100), 0.01, 0.014),
        mat
      );
      rail.position.set(offsetX, railY + (applySlope ? Math.tan(slope) * offsetX : 0), -0.025);
      if (applySlope) rail.rotation.z = slope;
      parent.add(rail);
    }

    // Individual organically imperfect pickets: varied heights, leans, widths & pointed tips!
    const step = spanW / (picketCount + 0.6);
    for (let i = 0; i < picketCount; i++) {
      const localX = offsetX - spanW * 0.5 + step * (i + 0.8) + (rand() - 0.5) * 0.022;
      const ySlope = applySlope ? Math.tan(slope) * localX : 0;
      const pW = 0.115 + (rand() - 0.5) * 0.024;
      const pH = 0.78 + (rand() - 0.5) * 0.11 + (isGate ? Math.sin((i / Math.max(1, picketCount - 1)) * Math.PI) * 0.1 : 0);
      const pD = 0.032 + (rand() - 0.5) * 0.008;
      const pMat = createSubtleTintedMaterial(piece.material, seed + i * 29 + 7, 0.085);

      const slatGroup = new THREE.Group();
      slatGroup.position.set(localX, 0.04 + ySlope, 0.02 + (rand() - 0.5) * 0.012);
      slatGroup.rotation.z = (rand() - 0.5) * 0.085; // signature crooked charm
      slatGroup.rotation.x = (rand() - 0.5) * 0.05;
      slatGroup.rotation.y = (rand() - 0.5) * 0.07;

      const body = new THREE.Mesh(
        sculptHandCraftedBox(pW, pH, pD, 2, 4, 1, seed + i * 43, 0.008),
        pMat
      );
      body.position.y = pH * 0.5;
      slatGroup.add(body);

      // Hand-sawn pointed or rounded picket tip
      const tipH = 0.095 + (rand() - 0.5) * 0.025;
      const tipGeo = new THREE.ConeGeometry(pW * 0.66, tipH, 4);
      tipGeo.rotateY(Math.PI / 4);
      tipGeo.scale(1.0, 1.0, pD / (pW * 0.85));
      const tip = new THREE.Mesh(tipGeo, pMat);
      tip.position.y = pH + tipH * 0.45;
      slatGroup.add(tip);

      // Tiny dark iron nail heads at the two rails
      for (const ny of [0.22, 0.64]) {
        const nail = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.012), ironMat);
        nail.position.set((rand() - 0.5) * 0.015, ny, pD * 0.55);
        slatGroup.add(nail);
      }

      parent.add(slatGroup);
    }
  };

  if (isGate) {
    const clearW = totalW - 0.24;
    const pivot = new THREE.Group();
    pivot.position.set(-clearW * 0.5, 0, 0);
    buildPicketSlats(pivot, clearW - 0.04, clearW * 0.5, 5, false);

    // Diagonal brace + wrought-iron hinges and ring latch
    const diagLen = Math.hypot(clearW * 0.82, 0.46);
    const diag = new THREE.Mesh(new THREE.BoxGeometry(diagLen, 0.065, 0.042), mat);
    diag.position.set(clearW * 0.5, 0.47, -0.045);
    diag.rotation.z = Math.atan2(0.46, clearW * 0.82);
    pivot.add(diag);

    for (const hy of [0.26, 0.68]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.065), ironMat);
      hinge.position.set(0.11, hy, 0.01);
      pivot.add(hinge);
    }
    const latch = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.014, 6, 12), ironMat);
    latch.position.set(clearW - 0.14, 0.58, 0.06);
    pivot.add(latch);

    group.add(pivot);
    const control: DoorAnimationControl = {
      openMode: 'hingedSide',
      pivotLeft: pivot,
      openProgress: 0,
    };
    group.userData.doorControl = control;
  } else {
    buildPicketSlats(group, totalW - 0.16, 0, 7, true);
    // Occasional little clump of meadow moss / grass hugging one fence post base
    if (rand() > 0.35) {
      const mossMat = createMossMaterial(seed + 11);
      addMossPillows(group, rand, mossMat, 2, (i) => [
        postPositions[i % 2] + (rand() - 0.5) * 0.14,
        0.06,
        (rand() - 0.5) * 0.14,
        0.75 + rand() * 0.5,
        0.45 + rand() * 0.3,
        0.75 + rand() * 0.5,
      ]);
    }
  }

  return group;
}

/**
 * Main procedural factory for every in-game Woodland Cottage & Village piece.
 */
export function buildCottagePieceMesh(piece: PlayerBuiltPiece): THREE.Group {
  const group = new THREE.Group();
  const seed = hashPieceSeed(
    piece.worldPos[0],
    piece.worldPos[1],
    piece.worldPos[2],
    piece.variantSeed
  );
  const rand = mulberry32(seed);
  const mat = piece.surfaceTreatment
    ? createCustomBuildingSurfaceMaterial(piece.material, seed, piece.surfaceTreatment, 0.06)
    : createSubtleTintedMaterial(piece.material, seed, 0.06);
  const trimWoodMat = getSharedDarkWoodMaterial();
  const ironMat = getSharedIronHardwareMaterial();
  const mossMat = createMossMaterial(seed);
  const stoneAccentMat = createSubtleTintedMaterial('mossyFieldstone', seed + 19, 0.06);
  const glassMat = createWarmWindowGlassMaterial(seed);
  const winGlassMat = createTransparentWindowGlassMaterial();
  const alcoveBackMat = createRecessedAlcoveBackingMaterial();

  const registerGlowMesh = (mesh: THREE.Mesh, baseIntensity = 0.72) => {
    mesh.userData.cottageGlowMesh = true;
    mesh.userData.baseGlowIntensity = baseIntensity;
  };
  const configureTransparentGlassMesh = (mesh: THREE.Mesh, baseIntensity = 0.22) => {
    mesh.userData.noUvNormalize = true;
    mesh.userData.isTransparentGlass = true;
    mesh.renderOrder = 4;
    registerGlowMesh(mesh, baseIntensity);
  };
  const isPlasterMaterial = (m: string) =>
    m === 'wattlePlaster' || m === 'roughTrowelStucco' || m === 'weatheredDaubPlaster' || m === 'agedWhitewash';

  switch (piece.pieceId) {
    // ===================== STRUCTURE =====================
    case 'cottageFoundation': {
      const plinthGeo = createOrganicStoneBoxGeometry(2.04, 0.34, 2.04, 1, 1, 1, 0.26, seed, 0.04);
      const plinth = new THREE.Mesh(plinthGeo, mat);
      plinth.position.y = 0.17;
      plinth.userData.noUvNormalize = true;
      group.add(plinth);

      // Warm rustic wooden interior floorboards recessed neatly into the stone plinth
      const woodMat = createSubtleTintedMaterial('timberPlank', seed + 5, 0.05);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.06, 1.88, 4, 1, 4), woodMat);
      deck.position.y = 0.33;
      group.add(deck);

      addTerrainFoundationSkirt(group, 1.98, 1.98, seed, 1.25);
      addMossPillows(group, rand, mossMat, 3, () => [
        (rand() > 0.5 ? 1 : -1) * (0.85 + rand() * 0.16),
        0.12 + rand() * 0.14,
        (rand() - 0.5) * 1.7,
        0.7 + rand() * 0.5,
        0.45 + rand() * 0.25,
        0.8 + rand() * 0.6,
      ]);
      break;
    }

    case 'cottageWall': {
      const isPlaster = isPlasterMaterial(piece.material);
      const wallGeo = isPlaster
        ? sculptHandCraftedBox(2.0, 2.15, 0.38, 8, 7, 2, seed, 0.032)
        : createOrganicStoneBoxGeometry(2.0, 2.15, 0.4, 1, 1, 1, 0.28, seed, 0.035);
      const wall = new THREE.Mesh(wallGeo, mat);
      wall.position.y = 1.075;
      if (!isPlaster) wall.userData.noUvNormalize = true;
      group.add(wall);

      // Stone base plinth course only on ground-story walls; stacked upper walls get a clean oak floor-band sill!
      if (!piece.isUpperStory) {
        const baseCourse = new THREE.Mesh(
          createOrganicStoneBoxGeometry(2.04, 0.44, 0.46, 1, 1, 1, 0.32, seed + 13, 0.04),
          stoneAccentMat
        );
        baseCourse.position.y = 0.22;
        baseCourse.userData.noUvNormalize = true;
        group.add(baseCourse);
      } else {
        const upperSill = new THREE.Mesh(
          sculptHandCraftedBox(2.08, 0.16, 0.48, 6, 1, 2, seed + 14, 0.012),
          trimWoodMat
        );
        upperSill.position.y = 0.08;
        group.add(upperSill);
      }

      // Half-timber framing beams on plaster/whitewash walls (with organic slight crookedness)
      if (isPlaster) {
        const postL = new THREE.Mesh(sculptHandCraftedBox(0.16, 2.18, 0.44, 2, 6, 2, seed + 3, 0.012), trimWoodMat);
        postL.position.set(-0.94, 1.09, 0);
        const postR = new THREE.Mesh(sculptHandCraftedBox(0.16, 2.18, 0.44, 2, 6, 2, seed + 4, 0.012), trimWoodMat);
        postR.position.set(0.94, 1.09, 0);
        const topPlate = new THREE.Mesh(sculptHandCraftedBox(2.06, 0.16, 0.45, 6, 2, 2, seed + 5, 0.012, 0.015), trimWoodMat);
        topPlate.position.set(0, 2.08, 0);
        const midRail = new THREE.Mesh(sculptHandCraftedBox(1.96, 0.12, 0.43, 6, 1, 1, seed + 6, 0.01), trimWoodMat);
        midRail.position.set(0, 1.04 + (rand() - 0.5) * 0.06, 0);
        group.add(postL, postR, topPlate, midRail);

        // Varied timber diagonal brace pattern based on seed so adjacent walls don't clone
        const braceVariant = seed % 3;
        if (braceVariant === 0 || braceVariant === 1) {
          const dir = braceVariant === 0 ? 1 : -1;
          const brace = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.43), trimWoodMat);
          brace.position.set(dir * 0.42, 1.56, 0);
          brace.rotation.z = dir * 0.72;
          group.add(brace);
        } else {
          const midStud = new THREE.Mesh(sculptHandCraftedBox(0.12, 1.06, 0.43, 1, 4, 1, seed + 9, 0.01), trimWoodMat);
          midStud.position.set((rand() - 0.5) * 0.06, 1.56, 0);
          group.add(midStud);
        }
      } else {
        // Rough-hewn timber wall plate on top of fieldstone walls
        const header = new THREE.Mesh(sculptHandCraftedBox(2.04, 0.14, 0.44, 5, 1, 1, seed + 12, 0.012), trimWoodMat);
        header.position.set(0, 2.1, 0);
        group.add(header);
      }

      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.46, seed, 0.85);
      }
      break;
    }

    case 'cottageHalfWall': {
      // 1.1m hand-crafted half-wall to raise ceilings, form loft knee-walls, or frame porches
      const isPlaster = isPlasterMaterial(piece.material);
      const wallH = 1.1;
      const bodyGeo = isPlaster
        ? sculptHandCraftedBox(2.0, wallH, 0.38, 8, 4, 2, seed, 0.025)
        : createOrganicStoneBoxGeometry(2.0, wallH, 0.4, 1, 1, 1, 0.28, seed, 0.032);
      const body = new THREE.Mesh(bodyGeo, mat);
      body.position.y = wallH * 0.5;
      if (!isPlaster) body.userData.noUvNormalize = true;
      group.add(body);

      const sill = new THREE.Mesh(sculptHandCraftedBox(2.06, 0.13, 0.45, 5, 1, 1, seed + 2, 0.01), trimWoodMat);
      sill.position.y = 0.065;
      const cap = new THREE.Mesh(sculptHandCraftedBox(2.08, 0.14, 0.46, 5, 1, 1, seed + 3, 0.012, 0.01), trimWoodMat);
      cap.position.y = wallH - 0.06;
      group.add(sill, cap);

      if (isPlaster) {
        const pL = new THREE.Mesh(sculptHandCraftedBox(0.15, wallH, 0.43, 2, 3, 2, seed + 4, 0.01), trimWoodMat);
        pL.position.set(-0.94, wallH * 0.5, 0);
        const pR = new THREE.Mesh(sculptHandCraftedBox(0.15, wallH, 0.43, 2, 3, 2, seed + 5, 0.01), trimWoodMat);
        pR.position.set(0.94, wallH * 0.5, 0);
        const stud = new THREE.Mesh(sculptHandCraftedBox(0.12, wallH - 0.14, 0.42, 1, 3, 1, seed + 6, 0.01), trimWoodMat);
        stud.position.set((rand() - 0.5) * 0.08, wallH * 0.5, 0);
        group.add(pL, pR, stud);
      }
      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.45, seed, 0.72);
      }
      break;
    }

    case 'cottageLoftWindow': {
      // 1.1m upper-story / clerestory glowing cottage half-window wall
      const wallH = 1.1;
      const sillBand = new THREE.Mesh(sculptHandCraftedBox(2.0, 0.28, 0.4, 6, 2, 2, seed, 0.016), mat);
      sillBand.position.y = 0.14;
      const headBand = new THREE.Mesh(sculptHandCraftedBox(2.0, 0.22, 0.4, 6, 1, 2, seed + 1, 0.016), mat);
      headBand.position.y = wallH - 0.11;
      const pierL = new THREE.Mesh(sculptHandCraftedBox(0.42, 0.62, 0.4, 2, 3, 2, seed + 2, 0.014), mat);
      pierL.position.set(-0.79, 0.58, 0);
      const pierR = new THREE.Mesh(sculptHandCraftedBox(0.42, 0.62, 0.4, 2, 3, 2, seed + 3, 0.014), mat);
      pierR.position.set(0.79, 0.58, 0);
      group.add(sillBand, headBand, pierL, pierR);

      // Timber beams & warm leaded glass panes
      const topPlate = new THREE.Mesh(sculptHandCraftedBox(2.08, 0.13, 0.46, 5, 1, 1, seed + 4, 0.01), trimWoodMat);
      topPlate.position.y = wallH - 0.055;
      const sillBeam = new THREE.Mesh(sculptHandCraftedBox(1.36, 0.1, 0.5, 4, 1, 1, seed + 5, 0.01), trimWoodMat);
      sillBeam.position.set(0, 0.27, 0.02);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.56, 0.045), winGlassMat);
      glass.position.set(0, 0.58, 0);
      configureTransparentGlassMesh(glass, 0.22);
      const mullionC = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.14), trimWoodMat);
      mullionC.position.set(0, 0.58, 0);
      const mullionL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.58, 0.13), trimWoodMat);
      mullionL.position.set(-0.34, 0.58, 0);
      const mullionR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.58, 0.13), trimWoodMat);
      mullionR.position.set(0.34, 0.58, 0);
      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.045, 0.13), trimWoodMat);
      mullionH.position.set(0, 0.58, 0);
      group.add(topPlate, sillBeam, glass, mullionC, mullionL, mullionR, mullionH);

      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.45, seed, 0.72);
      }
      break;
    }

    case 'archedWindowWall': {
      const isPlaster = isPlasterMaterial(piece.material);
      // Lower sill masonry + left/right wall piers + arched header wall
      const lower = new THREE.Mesh(
        sculptHandCraftedBox(2.0, 0.86, 0.4, 6, 3, 2, seed, 0.022),
        mat
      );
      lower.position.y = 0.43;
      const pierL = new THREE.Mesh(sculptHandCraftedBox(0.5, 0.94, 0.4, 3, 4, 2, seed + 2, 0.018), mat);
      pierL.position.set(-0.75, 1.33, 0);
      const pierR = new THREE.Mesh(sculptHandCraftedBox(0.5, 0.94, 0.4, 3, 4, 2, seed + 3, 0.018), mat);
      pierR.position.set(0.75, 1.33, 0);
      const upper = new THREE.Mesh(sculptHandCraftedBox(2.0, 0.36, 0.4, 6, 2, 2, seed + 4, 0.02), mat);
      upper.position.y = 1.98;
      group.add(lower, pierL, pierR, upper);

      // Stone or brick arched voussoir surround around the cottage window
      const archMat = isPlaster ? trimWoodMat : createSubtleTintedMaterial('masonryBrick', seed + 11, 0.06);
      for (let i = 0; i < 7; i++) {
        const theta = Math.PI * 0.08 + (i / 6) * Math.PI * 0.84;
        const vStone = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.46), archMat);
        vStone.position.set(-Math.cos(theta) * 0.54, 1.48 + Math.sin(theta) * 0.38, 0);
        vStone.rotation.z = theta - Math.PI / 2 + (rand() - 0.5) * 0.04;
        group.add(vStone);
      }

      // Corner masonry/plaster spandrel infill outside the arched opening (y: 1.44..1.84) so transparent glass shows a clean arch
      for (const side of [-1, 1]) {
        const spShape = new THREE.Shape();
        spShape.moveTo(side * 0.52, 0.0);
        spShape.lineTo(side * 0.52, 0.42);
        spShape.lineTo(0, 0.42);
        const steps = 6;
        for (let k = 0; k <= steps; k++) {
          const ang = Math.PI * 0.5 + side * (-k / steps) * (Math.PI * 0.5);
          const ax = Math.cos(ang) * 0.48;
          const ay = Math.max(0, Math.sin(ang) * 0.42);
          spShape.lineTo(ax, ay);
        }
        spShape.closePath();
        const spGeo = new THREE.ExtrudeGeometry(spShape, { depth: 0.38, bevelEnabled: false });
        spGeo.translate(0, 1.44, -0.19);
        const spMesh = new THREE.Mesh(spGeo, mat);
        group.add(spMesh);
      }

      // Transparent leaded arched window glass + wooden muntins
      const winShape = new THREE.Shape();
      winShape.moveTo(-0.48, -0.44);
      winShape.lineTo(0.48, -0.44);
      winShape.lineTo(0.48, 0.12);
      winShape.absarc(0, 0.12, 0.48, 0, Math.PI, false);
      winShape.closePath();
      const glassGeo = new THREE.ExtrudeGeometry(winShape, { depth: 0.036, bevelEnabled: false });
      glassGeo.translate(0, 0, -0.018);
      const glass = new THREE.Mesh(glassGeo, winGlassMat);
      glass.position.set(0, 1.32, 0);
      configureTransparentGlassMesh(glass, 0.22);
      group.add(glass);

      // Mullions & deep weathered stone sill
      const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.98, 0.12), trimWoodMat);
      mullV.position.set(0, 1.38, 0);
      const mullH1 = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.12), trimWoodMat);
      mullH1.position.set(0, 1.18, 0);
      const mullH2 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.12), trimWoodMat);
      mullH2.position.set(0, 1.5, 0);
      const sill = new THREE.Mesh(
        createOrganicStoneBoxGeometry(1.18, 0.11, 0.56, 1, 1, 1, 0.25, seed + 8, 0.02),
        stoneAccentMat
      );
      sill.position.set(0, 0.85, 0.04);
      sill.userData.noUvNormalize = true;
      group.add(mullV, mullH1, mullH2, sill);

      // Integrated overflowing flower box right under the cottage window
      if (piece.hasFlowerBox !== false) {
        const flowerBox = buildFlowerBoxAssembly(1.06, seed + 99, trimWoodMat);
        flowerBox.position.set(0, 0.62, 0.29);
        group.add(flowerBox);
      }

      if (isPlaster) {
        for (const px of [-0.94, 0.94]) {
          const post = new THREE.Mesh(sculptHandCraftedBox(0.15, 2.16, 0.44, 2, 5, 2, seed + px * 10, 0.01), trimWoodMat);
          post.position.set(px, 1.08, 0);
          group.add(post);
        }
      }
      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.46, seed, 0.85);
      } else {
        const upperSill = new THREE.Mesh(
          sculptHandCraftedBox(2.08, 0.14, 0.48, 5, 1, 1, seed + 61, 0.01),
          trimWoodMat
        );
        upperSill.position.y = 0.07;
        group.add(upperSill);
      }
      break;
    }

    case 'archedDoorway':
    case 'hobbitDoor': {
      const isHobbit = piece.pieceId === 'hobbitDoor';
      // Generously tall & wide all-wood arched doorway (clear peak ~2.68m, clear width ~1.40m)
      // so characters walk through cleanly with ample headroom and zero stone cutting off the top!
      const pierH = 2.82;
      const pierW = 0.3;
      const jambL = new THREE.Mesh(
        createOrganicStoneBoxGeometry(pierW, pierH, 0.48, 1, 1, 1, 0.3, seed + 1, 0.025),
        mat
      );
      jambL.position.set(-1.0 + pierW * 0.5, pierH * 0.5, 0);
      jambL.userData.noUvNormalize = true;
      const jambR = new THREE.Mesh(
        createOrganicStoneBoxGeometry(pierW, pierH, 0.48, 1, 1, 1, 0.3, seed + 2, 0.025),
        mat
      );
      jambR.position.set(1.0 - pierW * 0.5, pierH * 0.5, 0);
      jambR.userData.noUvNormalize = true;
      group.add(jambL, jambR);

      // Carved all-wood arched surround frame (zero stone cutting off the top of the door!)
      const clearW = 1.4;
      const halfClearW = clearW * 0.5; // 0.70m
      const archSpringY = isHobbit ? 1.88 : 1.98;
      const archRad = halfClearW; // 0.70m -> arch peak at 2.68m!
      const frameSegments = 12;
      for (let i = 0; i < frameSegments; i++) {
        const theta = (i / (frameSegments - 1)) * Math.PI;
        const archTrim = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.16, 0.54),
          trimWoodMat
        );
        archTrim.position.set(
          -Math.cos(theta) * (archRad + 0.06),
          archSpringY + Math.sin(theta) * (archRad + 0.06),
          0
        );
        archTrim.rotation.z = theta - Math.PI / 2;
        group.add(archTrim);
      }

      // Slim timber header beam strictly ABOVE the arch peak (y = 2.76m) so it never cuts into the opening
      const topBeam = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.14, 0.5),
        trimWoodMat
      );
      topBeam.position.set(0, pierH - 0.05, 0);
      group.add(topBeam);

      // Hinged swinging tall all-wood arched door leaf extending all the way up into the arch!
      const pivot = new THREE.Group();
      pivot.position.set(-halfClearW, 0.03, 0);
      const doorWoodMat = createSubtleTintedMaterial('timberPlank', seed + 33, 0.08);
      const brassMat = new THREE.MeshStandardMaterial({ color: '#DDA842', roughness: 0.32, metalness: 0.82 });

      const bullY = isHobbit ? 1.88 : 1.96;
      const doorShape = new THREE.Shape();
      const leafHalfW = halfClearW - 0.02; // 0.68m
      if (isHobbit) {
        doorShape.moveTo(-leafHalfW, 0);
        doorShape.lineTo(leafHalfW, 0);
        doorShape.lineTo(leafHalfW, archSpringY - 0.04);
        doorShape.absarc(0, archSpringY - 0.04, leafHalfW, 0, Math.PI, false);
        doorShape.lineTo(-leafHalfW, 0);
      } else {
        doorShape.moveTo(-leafHalfW, 0);
        doorShape.lineTo(leafHalfW, 0);
        doorShape.lineTo(leafHalfW, archSpringY - 0.03);
        doorShape.absarc(0, archSpringY - 0.03, leafHalfW, 0, Math.PI, false);
        doorShape.lineTo(-leafHalfW, 0);
      }
      // Cut out a real round bullseye window opening through the wooden door leaf!
      const bullHole = new THREE.Path();
      bullHole.absarc(0, bullY, 0.22, 0, Math.PI * 2, true);
      doorShape.holes.push(bullHole);

      const leafGeo = new THREE.ExtrudeGeometry(doorShape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      leafGeo.translate(0, 0, -0.06);
      const leafMesh = new THREE.Mesh(leafGeo, doorWoodMat);
      leafMesh.position.x = halfClearW;
      pivot.add(leafMesh);

      // Transparent round bullseye cottage door window
      const bullseye = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.04, 16), winGlassMat);
      bullseye.rotation.x = Math.PI / 2;
      bullseye.position.set(halfClearW, bullY, 0);
      configureTransparentGlassMesh(bullseye, 0.2);
      const bullRim = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.028, 6, 16), trimWoodMat);
      bullRim.position.set(halfClearW, bullY, 0.065);
      const bullRimBack = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.028, 6, 16), trimWoodMat);
      bullRimBack.position.set(halfClearW, bullY, -0.065);
      const bullCrossV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.45, 0.08), trimWoodMat);
      bullCrossV.position.set(halfClearW, bullY, 0);
      const bullCrossH = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.032, 0.08), trimWoodMat);
      bullCrossH.position.set(halfClearW, bullY, 0);
      pivot.add(bullseye, bullRim, bullRimBack, bullCrossV, bullCrossH);

      // Wrought-iron straps & central brass hobbit knob / cottage ring
      for (const sy of [0.55, 1.48]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.055, 0.17), ironMat);
        strap.position.set(0.36, sy, 0);
        pivot.add(strap);
      }
      const knob = new THREE.Mesh(
        isHobbit ? new THREE.SphereGeometry(0.068, 10, 8) : new THREE.TorusGeometry(0.078, 0.02, 6, 12),
        brassMat
      );
      knob.position.set(isHobbit ? halfClearW : clearW - 0.24, 1.08, 0.1);
      const knobBack = knob.clone();
      knobBack.position.z = -0.1;
      pivot.add(knob, knobBack);

      group.add(pivot);

      // Flanking warm miniature cottage sconces beside the taller doorway
      for (const lx of [-0.86, 0.86]) {
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 0.16, 6), glassMat);
        lamp.position.set(lx, 2.02, 0.3);
        lamp.userData.noUvNormalize = true;
        lamp.userData.isLanternSource = true;
        registerGlowMesh(lamp, 1.45);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.08, 6), ironMat);
        cap.position.set(lx, 2.13, 0.3);
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.14), ironMat);
        bracket.position.set(lx, 2.09, 0.24);
        group.add(lamp, cap, bracket);
      }

      const control: DoorAnimationControl = {
        openMode: 'hingedSide',
        pivotLeft: pivot,
        openProgress: 0,
      };
      group.userData.doorControl = control;
      if (!piece.isUpperStory) {
        addTerrainFoundationSkirt(group, 1.98, 0.5, seed, 0.85);
      }
      break;
    }

    case 'cottageTurret': {
      // Gently tapered, hand-plastered or fieldstone round fairytale tower — resizable width & height,
      // and stretches downward cleanly onto sloped rooftops via roofDropDepth!
      const isRoofMounted = Boolean(piece.attachedToRoofId || (piece.roofDropDepth ?? 0) > 0.05);
      const diam = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 2.3, 1.35, 5.2);
      const aboveH = THREE.MathUtils.clamp(
        piece.customDimensions?.height ?? (isRoofMounted ? 1.95 : 3.05),
        0.9,
        7.5
      );
      const dropDepth = isRoofMounted
        ? THREE.MathUtils.clamp(piece.roofDropDepth ?? 0.9, 0.35, 3.4)
        : 0;
      const totalCylH = aboveH + dropDepth;
      const radTop = diam * 0.46;
      const radBot = diam * 0.51;
      const hSegs = Math.max(6, Math.min(18, Math.round(totalCylH * 2.5)));

      const towerGeo = new THREE.CylinderGeometry(radTop, radBot, totalCylH, 18, hSegs);
      const tPos = towerGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < tPos.count; i++) {
        const vx = tPos.getX(i);
        const vy = tPos.getY(i);
        const vz = tPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const bump = Math.sin(ang * 4 + seed) * Math.cos(vy * 1.9) * 0.032;
        const r = Math.hypot(vx, vz) || 1;
        tPos.setXYZ(i, vx + (vx / r) * bump, vy, vz + (vz / r) * bump);
      }
      tPos.needsUpdate = true;
      towerGeo.computeVertexNormals();
      const tower = new THREE.Mesh(towerGeo, mat);
      tower.position.y = (aboveH - dropDepth) * 0.5;
      group.add(tower);

      // Stone plinth / roof-flashing collar anchoring the turret base
      const collarH = isRoofMounted ? Math.max(0.44, dropDepth * 0.65) : 0.52;
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(radBot * 1.03, radBot * 1.09, collarH, 16),
        stoneAccentMat
      );
      collar.position.y = isRoofMounted ? -dropDepth * 0.48 + 0.1 : collarH * 0.5;
      group.add(collar);

      // Adaptive leaded casement windows spaced naturally along revealed turret cylinder height
      const winCount = Math.max(1, Math.min(4, Math.floor(aboveH / 0.85)));
      const winAngles = [0, 0.45, Math.PI * 0.55, -Math.PI * 0.45];
      for (let wi = 0; wi < winCount; wi++) {
        const frac = winCount === 1 ? 0.52 : 0.28 + (wi / (winCount - 1)) * 0.5;
        const wy = THREE.MathUtils.clamp(aboveH * frac, 0.62, aboveH - 0.55);
        const rotY = winAngles[wi % winAngles.length];
        const rAtY = THREE.MathUtils.lerp(radBot, radTop, THREE.MathUtils.clamp((wy + dropDepth) / totalCylH, 0, 1));
        const wGrp = new THREE.Group();
        wGrp.position.set(0, wy, 0);
        wGrp.rotation.y = rotY;
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.66, 0.18), trimWoodMat);
        frame.position.z = rAtY - 0.05;
        const alcove = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.04), alcoveBackMat);
        alcove.position.z = rAtY + 0.01;
        const pane = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.03), winGlassMat);
        pane.position.z = rAtY + 0.055;
        configureTransparentGlassMesh(pane, 0.24);
        const mulV = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.54, 0.05), trimWoodMat);
        mulV.position.z = rAtY + 0.055;
        const mulH = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.032, 0.05), trimWoodMat);
        mulH.position.z = rAtY + 0.055;
        const sill = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.3), stoneAccentMat);
        sill.position.set(0, -0.35, rAtY + 0.02);
        wGrp.add(frame, alcove, pane, mulV, mulH, sill);
        group.add(wGrp);
      }

      group.userData.roofMetrics = {
        kind: 'conical',
        width: diam,
        length: diam,
        height: aboveH,
        radius: radBot,
        eaveY: 0,
        peakY: aboveH,
      };

      if (!isRoofMounted && !piece.isUpperStory) {
        addTerrainFoundationSkirt(group, diam * 0.98, diam * 0.98, seed, 1.15);
      }
      break;
    }

    case 'timberBeamPost': {
      const post = new THREE.Mesh(
        sculptHandCraftedBox(0.24, 2.2, 0.24, 2, 7, 2, seed, 0.018),
        mat
      );
      post.position.y = 1.1;
      const plinth = new THREE.Mesh(
        createOrganicStoneBoxGeometry(0.36, 0.22, 0.36, 1, 1, 1, 0.28, seed + 5, 0.025),
        stoneAccentMat
      );
      plinth.position.y = 0.11;
      plinth.userData.noUvNormalize = true;
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.14), mat);
      brace.position.set(0.22, 1.88, 0);
      brace.rotation.z = Math.PI / 4;
      group.add(post, plinth, brace);
      break;
    }

    // ===================== ROOFS =====================
    case 'mossyThatchRoof':
    case 'scallopedSlateRoof': {
      const isThatch =
        piece.pieceId === 'mossyThatchRoof' ||
        piece.material === 'mossyThatch' ||
        piece.material === 'thatchedStraw';
      const roofW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 2.48, 1.6, 16.0);
      const roofL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 2.24, 1.6, 16.0);
      const peakY = THREE.MathUtils.clamp(
        piece.customDimensions?.height ?? (isThatch ? 1.44 : 1.54),
        0.75,
        5.2
      );
      const eaveX = roofW * 0.5;
      const eaveY = -0.06;
      const pitch = Math.atan2(peakY - eaveY, eaveX);
      const slopeLen = Math.hypot(eaveX, peakY - eaveY) + 0.16;
      const deckThick = isThatch ? 0.24 : 0.14;

      const segU = Math.max(6, Math.min(10, Math.round(slopeLen * 2.2)));
      const segZ = Math.max(5, Math.min(12, Math.round(roofL * 1.8)));
      const sagAmt = Math.min(0.13, 0.05 + roofL * 0.009);

      // Shared storybook bell-skirt profile: steep dramatic descent from ridge (top 2/3),
      // then graceful outward flared skirt curve in the bottom 1/3 toward the eaves!
      const evalStorybookBellY = (uRaw: number): number => {
        const u = Math.max(0, Math.min(1, uRaw));
        const steepBell = Math.pow(u, 1.62);
        const skirtFlare = Math.pow(Math.max(0, 1 - u * 2.2), 2.2) * 0.14;
        return eaveY + (peakY - eaveY) * steepBell + skirtFlare;
      };

      // Swept curved roof slope deck (dramatic storybook concave bell-skirt + old-timber ridge sag)
      const buildSweptSlope = (side: -1 | 1, seedOff: number): THREE.BufferGeometry => {
        const geo = new THREE.BoxGeometry(1, deckThick, roofL, Math.max(10, segU), 2, segZ);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        const pA = ((seed + seedOff) % 97) * 0.19;
        for (let i = 0; i < pos.count; i++) {
          const uRaw = pos.getX(i) + 0.5; // 0 = outer eave, 1 = ridge peak
          const localY = pos.getY(i);
          const vz = pos.getZ(i);
          const zNorm = vz / Math.max(0.1, roofL * 0.5);
          const sag = (1 - Math.min(1, zNorm * zNorm)) * sagAmt;
          const xPos = side * (eaveX + 0.22) * (1 - uRaw);
          const ridgeDrop = sag * (0.25 + 0.75 * uRaw);
          const wave = Math.sin(vz * 2.8 + uRaw * 4.5 + pA) * (isThatch ? 0.03 : 0.014);
          const yPos = evalStorybookBellY(uRaw) - ridgeDrop + localY + wave;
          pos.setXYZ(i, xPos, yPos, vz);
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        return geo;
      };

      const leftSlope = new THREE.Mesh(buildSweptSlope(-1, 1), mat);
      const rightSlope = new THREE.Mesh(buildSweptSlope(1, 2), mat);
      group.add(leftSlope, rightSlope);

      // Solid curved storybook gable-end wall infill following the EXACT bell-skirt roof curve!
      const gableHalfW = Math.max(0.5, eaveX - 0.04);
      const gableShape = new THREE.Shape();
      const curveSteps = 14;
      gableShape.moveTo(-gableHalfW, eaveY + 0.02);
      for (let k = 0; k <= curveSteps; k++) {
        const u = k / curveSteps; // 0 = left eave -> 1 = ridge peak
        const gx = -gableHalfW * (1 - u);
        const gy = Math.max(eaveY + 0.02, evalStorybookBellY(u) - 0.05);
        gableShape.lineTo(gx, gy);
      }
      for (let k = curveSteps - 1; k >= 0; k--) {
        const u = k / curveSteps; // 1 = ridge peak -> 0 = right eave
        const gx = gableHalfW * (1 - u);
        const gy = Math.max(eaveY + 0.02, evalStorybookBellY(u) - 0.05);
        gableShape.lineTo(gx, gy);
      }
      gableShape.closePath();
      const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
        depth: 0.2,
        bevelEnabled: false,
      });
      gableGeo.translate(0, 0, -0.1);
      const gableWallMat =
        piece.stylePackId === 'storybookStone' ? stoneAccentMat : trimWoodMat;
      for (const gz of [-roofL * 0.5 + 0.2, roofL * 0.5 - 0.2]) {
        const gableMesh = new THREE.Mesh(gableGeo, gableWallMat);
        gableMesh.position.set(0, 0, gz);
        gableMesh.castShadow = true;
        gableMesh.receiveShadow = true;
        group.add(gableMesh);
      }

      if (isThatch) {
        // Thick plump rolled thatch eaves & curved ridge bolster + lush 3D moss pillows
        const rollGeo = sculptHandCraftedBox(0.32, 0.28, roofL + 0.06, 2, 2, segZ, seed + 7, 0.024, sagAmt * 0.4);
        const rollL = new THREE.Mesh(rollGeo, mat);
        rollL.position.set(-eaveX + 0.01, eaveY + 0.07, 0);
        const rollR = new THREE.Mesh(rollGeo, mat);
        rollR.position.set(eaveX - 0.01, eaveY + 0.07, 0);
        const ridgeRoll = new THREE.Mesh(
          sculptHandCraftedBox(0.38, 0.34, roofL + 0.12, 3, 2, segZ, seed + 9, 0.026, sagAmt),
          mat
        );
        ridgeRoll.position.set(0, peakY + 0.06, 0);
        group.add(rollL, rollR, ridgeRoll);

        const evalRoofSurface = (side: -1 | 1, uRaw: number, vz: number): [number, number] => {
          const zNorm = vz / Math.max(0.1, roofL * 0.5);
          const sag = (1 - Math.min(1, zNorm * zNorm)) * sagAmt;
          const xPos = side * (eaveX + 0.22) * (1 - uRaw);
          const ridgeDrop = sag * (0.25 + 0.75 * uRaw);
          const yPos = evalStorybookBellY(uRaw) - ridgeDrop + deckThick * 0.44;
          return [xPos, yPos];
        };

        const mossCount = Math.min(20, Math.max(6, Math.round((roofW * roofL) * 0.95)));
        const mossGeo = new THREE.SphereGeometry(0.24, 8, 6);
        for (let i = 0; i < mossCount; i++) {
          const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
          const u = 0.18 + rand() * 0.68;
          const vz = (rand() - 0.5) * (roofL - 0.55);
          const [mx, my] = evalRoofSurface(side, u, vz);
          const [mx2, my2] = evalRoofSurface(side, Math.min(0.98, u + 0.04), vz);
          const slopeRotZ = Math.atan2(my2 - my, mx2 - mx);

          const mMesh = new THREE.Mesh(mossGeo, mossMat);
          mMesh.position.set(mx, my, vz);
          mMesh.rotation.set(0, (rand() - 0.5) * 0.25, slopeRotZ);
          mMesh.scale.set(1.0 + rand() * 0.75, 0.22 + rand() * 0.14, 1.1 + rand() * 0.9);
          mMesh.receiveShadow = true;
          group.add(mMesh);
        }
      } else {
        // Individualized thick rounded shingles (InstancedMesh) with pitch/yaw/scale jitter + per-instance slate hues
        const rows = Math.max(4, Math.min(8, Math.round(slopeLen / 0.48)));
        const cols = Math.max(5, Math.min(16, Math.round(roofL / 0.44)));
        const totalShingles = rows * cols * 2;
        const shW = Math.min(0.46, Math.max(0.28, slopeLen / rows + 0.08));
        const shL = Math.min(0.48, Math.max(0.28, roofL / cols + 0.06));
        const shGeo = new THREE.BoxGeometry(shW, 0.055, shL, 2, 1, 2);
        const shPos = shGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < shPos.count; i++) {
          const sx = shPos.getX(i);
          const sy = shPos.getY(i);
          const sz = shPos.getZ(i);
          // Bevel & subtly round bottom edge of each shingle
          const edgeDrop = (Math.abs(sz) / Math.max(0.01, shL * 0.5)) * 0.012;
          shPos.setXYZ(i, sx, sy - edgeDrop + Math.sin((sx / shW) * Math.PI) * 0.012, sz);
        }
        shPos.needsUpdate = true;
        shGeo.computeVertexNormals();

        const shMat = new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          roughness: 0.86,
          metalness: 0.05,
        });
        const shInst = new THREE.InstancedMesh(shGeo, shMat, totalShingles);
        shInst.castShadow = true;
        shInst.receiveShadow = true;
        shInst.frustumCulled = true;
        const dummy = new THREE.Object3D();
        const col = new THREE.Color();
        const baseColor = mat.color ? mat.color.clone() : new THREE.Color('#5A6475');
        let idx = 0;
        for (const side of [-1, 1] as const) {
          for (let r = 0; r < rows; r++) {
            const uRaw = 0.06 + (r / Math.max(1, rows - 1)) * 0.86;
            const stagger = r % 2 === 0 ? 0 : (roofL / cols) * 0.45;
            for (let c = 0; c < cols; c++) {
              const zPos = -roofL * 0.46 + (c / Math.max(1, cols - 1)) * (roofL * 0.92) + (stagger * 0.45 * (c % 2 === 0 ? 1 : -1));
              const clampedZ = THREE.MathUtils.clamp(zPos, -roofL * 0.47, roofL * 0.47);
              const zNorm = clampedZ / Math.max(0.1, roofL * 0.5);
              const sag = (1 - Math.min(1, zNorm * zNorm)) * sagAmt;
              const px = side * (eaveX + 0.18) * (1 - uRaw);
              const py = evalStorybookBellY(uRaw) - sag * (0.25 + 0.75 * uRaw) + 0.085;
              const px2 = side * (eaveX + 0.18) * (1 - Math.min(0.99, uRaw + 0.04));
              const py2 = evalStorybookBellY(Math.min(0.99, uRaw + 0.04)) - sag * (0.25 + 0.75 * Math.min(0.99, uRaw + 0.04)) + 0.085;
              const localSlopeRotZ = Math.atan2(py2 - py, px2 - px);

              dummy.position.set(px, py, clampedZ);
              dummy.rotation.set(
                (rand() - 0.5) * 0.05,
                (rand() - 0.5) * 0.09,
                localSlopeRotZ + (rand() - 0.5) * 0.04
              );
              dummy.scale.set(0.92 + rand() * 0.18, 0.88 + rand() * 0.28, 0.92 + rand() * 0.18);
              dummy.updateMatrix();
              shInst.setMatrixAt(idx, dummy.matrix);

              col.copy(baseColor).offsetHSL((rand() - 0.5) * 0.025, (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.075);
              shInst.setColorAt(idx, col);
              idx++;
            }
          }
        }
        shInst.instanceMatrix.needsUpdate = true;
        if (shInst.instanceColor) shInst.instanceColor.needsUpdate = true;
        shInst.computeBoundingSphere();
        group.add(shInst);

        const ridgeCap = new THREE.Mesh(
          sculptHandCraftedBox(0.28, 0.24, roofL + 0.12, 3, 2, segZ, seed + 15, 0.018, sagAmt),
          mat
        );
        ridgeCap.position.set(0, peakY + 0.07, 0);
        group.add(ridgeCap);

        const ridgeMossCount = Math.min(10, Math.max(3, Math.round(roofL * 1.2)));
        addMossPillows(group, rand, mossMat, ridgeMossCount, () => [
          (rand() - 0.5) * 0.18,
          peakY + 0.14 - sagAmt * 0.4,
          (rand() - 0.5) * (roofL - 0.4),
          0.65 + rand() * 0.4,
          0.38,
          0.95 + rand() * 0.7,
        ]);
      }

      // Hand-hewn curved timber bargeboards hugging the exact storybook bell-skirt curve!
      const bargeZ = Math.max(0.6, roofL * 0.5 - 0.08);
      for (const bz of [-bargeZ, bargeZ]) {
        for (const side of [-1, 1] as const) {
          const pts: THREE.Vector3[] = [];
          const segs = 12;
          for (let k = 0; k <= segs; k++) {
            const u = k / segs;
            const bx = side * (eaveX + 0.2) * (1 - u);
            const by = evalStorybookBellY(u) - 0.05;
            pts.push(new THREE.Vector3(bx, by, bz));
          }
          const bargeMesh = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.075, 6, false),
            trimWoodMat
          );
          bargeMesh.castShadow = true;
          group.add(bargeMesh);
        }
      }
      const purlin = new THREE.Mesh(
        sculptHandCraftedBox(0.16, 0.16, roofL + 0.24, 2, 2, segZ, seed + 67, 0.012, sagAmt),
        trimWoodMat
      );
      purlin.position.set(0, peakY - 0.1, 0);
      group.add(purlin);

      // Expose exact slope geometry so dormers, windows & chimneys attach cleanly onto any resized roof!
      group.userData.roofMetrics = {
        kind: 'pitched',
        width: roofW,
        length: roofL,
        height: peakY,
        halfSpan: eaveX,
        eaveY,
        peakY,
      };
      break;
    }

    case 'cottageGable': {
      const gableW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 2.04, 1.2, 14.0);
      const peakH = THREE.MathUtils.clamp(piece.customDimensions?.height ?? 1.48, 0.65, 4.8);
      const wingLen = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 0.52, 0.42, 16.0);
      const hasRoofWing = wingLen > 0.65;
      const halfW = gableW * 0.5;

      // Front triangular half-timber facade stays anchored right at z = 0 above its front wall
      const gGeo = new THREE.BoxGeometry(gableW, peakH, 0.42, 8, 6, 2);
      const pos = gGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const yNorm = THREE.MathUtils.clamp((vy + peakH * 0.5) / peakH, 0, 1);
        const wave = Math.sin(vx * 3.1 + seed * 0.13) * Math.cos(yNorm * 4.2) * 0.014;
        pos.setX(i, vx * (1 - yNorm * 0.985));
        pos.setY(i, vy + peakH * 0.5);
        pos.setZ(i, vz + wave);
      }
      pos.needsUpdate = true;
      gGeo.computeVertexNormals();
      const wall = new THREE.Mesh(gGeo, mat);
      wall.userData.usePlanarMeterUV = true;
      group.add(wall);

      // Hand-hewn timber truss + warm miniature attic window on the front face
      const rAngle = Math.atan2(peakH, halfW);
      const rLen = Math.hypot(halfW, peakH) + 0.16;
      for (const side of [-1, 1]) {
        const raf = new THREE.Mesh(
          sculptHandCraftedBox(rLen, 0.14, 0.48, 5, 2, 1, seed + 71 + side, 0.013, 0.025),
          trimWoodMat
        );
        raf.position.set(side * halfW * 0.5, peakH * 0.5, 0);
        raf.rotation.z = -side * rAngle;
        group.add(raf);
      }
      const tie = new THREE.Mesh(
        sculptHandCraftedBox(gableW + 0.06, 0.15, 0.48, 5, 2, 1, seed + 79, 0.012, 0.02),
        trimWoodMat
      );
      tie.position.y = 0.07;
      const atticFrame = new THREE.Mesh(
        sculptHandCraftedBox(0.58, 0.54, 0.46, 2, 2, 1, seed + 83, 0.01),
        trimWoodMat
      );
      atticFrame.position.set(0, Math.min(peakH * 0.44, 0.95), 0);
      const atticBack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.47), alcoveBackMat);
      atticBack.position.set(0, Math.min(peakH * 0.44, 0.95), 0);
      const atticGlass = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.51), winGlassMat);
      atticGlass.position.set(0, Math.min(peakH * 0.44, 0.95), 0);
      configureTransparentGlassMesh(atticGlass, 0.22);
      group.add(tie, atticFrame, atticBack, atticGlass);

      // Auto-connected curved cross-gable pitched roof body extending backward (-Z) into the main roof!
      if (hasRoofWing) {
        const wingMatId = piece.roofWingMaterial ?? 'mossyThatch';
        const wingMat = createSubtleTintedMaterial(wingMatId, seed + 51, 0.045);
        const wingIsThatch = wingMatId === 'mossyThatch' || wingMatId === 'thatchedStraw';
        const eaveX = halfW + 0.14;
        const eaveY = -0.05;
        const slopeLen = Math.hypot(eaveX, peakH - eaveY) + 0.14;
        const totalRoofZ = wingLen + 0.24;
        const wingCenterZ = 0.2 - totalRoofZ * 0.5;
        const deckThick = wingIsThatch ? 0.22 : 0.15;
        const segU = Math.max(5, Math.min(9, Math.round(slopeLen * 2.0)));
        const segZ = Math.max(4, Math.min(9, Math.round(totalRoofZ * 1.6)));
        const sagAmt = Math.min(0.1, 0.035 + totalRoofZ * 0.007);

        const buildWingSlope = (side: -1 | 1, sOff: number) => {
          const geo = new THREE.BoxGeometry(1, deckThick, totalRoofZ, segU, 2, segZ);
          const p = geo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < p.count; i++) {
            const uRaw = p.getX(i) + 0.5;
            const ly = p.getY(i);
            const vz = p.getZ(i);
            const zNorm = vz / Math.max(0.1, totalRoofZ * 0.5);
            const sag = (1 - Math.min(1, zNorm * zNorm)) * sagAmt;
            const bell = Math.pow(uRaw, 1.15) - Math.sin(uRaw * Math.PI) * 0.055;
            const flare = Math.pow(Math.max(0, 1 - uRaw * 2.4), 2) * 0.065;
            p.setXYZ(
              i,
              side * eaveX * (1 - uRaw),
              eaveY + (peakH - eaveY) * bell + flare - sag * (0.3 + 0.7 * uRaw) + ly + Math.sin(vz * 3.1 + sOff) * 0.015,
              vz + wingCenterZ
            );
          }
          p.needsUpdate = true;
          geo.computeVertexNormals();
          return geo;
        };
        group.add(new THREE.Mesh(buildWingSlope(-1, 11), wingMat), new THREE.Mesh(buildWingSlope(1, 12), wingMat));

        const coreSpan = Math.max(0.8, gableW - 0.18);
        const coreH = Math.max(0.45, peakH - 0.06);
        const coreShape = new THREE.Shape();
        coreShape.moveTo(-coreSpan * 0.5, 0);
        coreShape.lineTo(coreSpan * 0.5, 0);
        coreShape.lineTo(0, coreH);
        coreShape.closePath();
        const coreGeo = new THREE.ExtrudeGeometry(coreShape, { depth: Math.max(0.3, wingLen - 0.1), bevelEnabled: false });
        coreGeo.translate(0, 0.02, -wingLen + 0.05);
        const coreMesh = new THREE.Mesh(coreGeo, mat);
        coreMesh.userData.usePlanarMeterUV = true;
        group.add(coreMesh);

        const ridgeRoll = new THREE.Mesh(
          sculptHandCraftedBox(wingIsThatch ? 0.34 : 0.24, wingIsThatch ? 0.3 : 0.22, totalRoofZ + 0.08, 3, 2, segZ, seed + 19, 0.02, sagAmt),
          wingMat
        );
        ridgeRoll.position.set(0, peakH + 0.06, wingCenterZ);
        group.add(ridgeRoll);

        const purlin = new THREE.Mesh(
          sculptHandCraftedBox(0.14, 0.14, totalRoofZ + 0.12, 2, 2, segZ, seed + 23, 0.012, sagAmt),
          trimWoodMat
        );
        purlin.position.set(0, peakH - 0.09, wingCenterZ);
        group.add(purlin);

        if (wingIsThatch) {
          const eRollGeo = sculptHandCraftedBox(0.28, 0.24, totalRoofZ + 0.04, 2, 2, segZ, seed + 29, 0.018, sagAmt * 0.4);
          const erL = new THREE.Mesh(eRollGeo, wingMat);
          erL.position.set(-eaveX + 0.03, eaveY + 0.04, wingCenterZ);
          const erR = new THREE.Mesh(eRollGeo, wingMat);
          erR.position.set(eaveX - 0.03, eaveY + 0.04, wingCenterZ);
          group.add(erL, erR);
        }

        addMossPillows(group, rand, mossMat, Math.min(8, Math.max(3, Math.round(totalRoofZ * 1.4))), (i) => {
          const side = i % 2 === 0 ? -1 : 1;
          const frac = 0.25 + rand() * 0.65;
          return [
            side * eaveX * (1 - frac),
            eaveY + (peakH - eaveY) * frac + 0.12,
            0.1 - rand() * (totalRoofZ - 0.25),
            0.9 + rand() * 0.6,
            0.3,
            1.0 + rand() * 0.8,
          ];
        });
      }

      group.userData.roofMetrics = {
        kind: 'pitched',
        width: gableW,
        length: wingLen,
        height: peakH,
        halfSpan: halfW + 0.14,
        eaveY: -0.05,
        peakY: peakH,
      };
      break;
    }

    case 'eyebrowDormer': {
      // Curved arched eyebrow dormer roof with dynamic downward cheek apron & resizable W/L/H!
      const dormW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 1.35, 0.75, 4.2);
      const dormL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 1.65, 0.9, 5.0);
      const dormH = THREE.MathUtils.clamp(piece.customDimensions?.height ?? 1.25, 0.75, 3.6);
      const sx = dormW / 1.35;
      const sz = dormL / 1.65;
      const sy = dormH / 1.25;
      const winScale = Math.min(sx, sy);

      const dropDepth = THREE.MathUtils.clamp(piece.roofDropDepth ?? 0.65, 0.45, 2.4);
      const cheekMat = createSubtleTintedMaterial('wattlePlaster', seed + 9, 0.05);
      const boxH = 0.72 * sy + dropDepth;
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.0 * sx, boxH, 1.54 * sz), cheekMat);
      box.position.set(0, 0.74 * sy - boxH * 0.5, -0.31 * sz);
      group.add(box);

      // Sweeping curved eyebrow roof shell extending deep backward into the main roof slope
      const hoodGeo = new THREE.CylinderGeometry(0.68, 0.78, 1.84, 16, 3, false, 0, Math.PI);
      hoodGeo.rotateZ(Math.PI / 2);
      hoodGeo.rotateY(Math.PI / 2);
      const hood = new THREE.Mesh(hoodGeo, mat);
      hood.scale.set(sx, sy, sz);
      hood.position.set(0, 0.54 * sy, -0.24 * sz);
      group.add(hood);

      // Soft moss sprig tucked along the curved dormer brow
      addMossPillows(group, rand, mossMat, 2, (i) => [
        (i === 0 ? -0.35 : 0.32) * sx,
        1.14 * sy,
        (0.18 + rand() * 0.22) * sz,
        0.55 * sx,
        0.24 * sy,
        0.65 * sz,
      ]);

      const winY = 0.5 * sy;
      const dBack = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * winScale, 0.34 * winScale, 0.04, 14), alcoveBackMat);
      dBack.rotation.x = Math.PI / 2;
      dBack.position.set(0, winY, 0.48 * sz);
      const pane = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * winScale, 0.34 * winScale, 0.04, 14), winGlassMat);
      pane.rotation.x = Math.PI / 2;
      pane.position.set(0, winY, 0.56 * sz);
      configureTransparentGlassMesh(pane, 0.25);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34 * winScale, 0.045, 6, 14), trimWoodMat);
      rim.position.set(0, winY, 0.59 * sz);
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.64 * winScale, 0.09), trimWoodMat);
      crossV.position.set(0, winY, 0.57 * sz);
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.64 * winScale, 0.038, 0.09), trimWoodMat);
      crossH.position.set(0, winY, 0.57 * sz);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.86 * sx, 0.09, 0.22), trimWoodMat);
      sill.position.set(0, 0.14 * sy, 0.58 * sz);
      group.add(dBack, pane, rim, crossV, crossH, sill);

      group.userData.roofMetrics = {
        kind: 'pitched',
        width: dormW,
        length: dormL,
        height: dormH,
        halfSpan: dormW * 0.5 + 0.08,
        eaveY: 0.06,
        peakY: dormH,
      };
      break;
    }

    case 'roofGableWindow': {
      // Peaked storybook pitched roof dormer with deep downward cheek apron & resizable W/L/H!
      const dormW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 1.38, 0.78, 4.5);
      const dormL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 1.75, 0.95, 5.2);
      const dormH = THREE.MathUtils.clamp(piece.customDimensions?.height ?? 1.38, 0.8, 3.8);
      const sx = dormW / 1.38;
      const sz = dormL / 1.75;
      const sy = dormH / 1.38;

      const dropDepth = THREE.MathUtils.clamp(piece.roofDropDepth ?? 0.68, 0.45, 2.4);
      const cheekMat = createSubtleTintedMaterial('wattlePlaster', seed + 17, 0.05);
      const bodyH = 0.8 * sy + dropDepth;
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.04 * sx, bodyH, 1.72 * sz), cheekMat);
      body.position.set(0, 0.82 * sy - bodyH * 0.5, -0.28 * sz);
      group.add(body);

      // Front triangular dormer gable infill
      const triShape = new THREE.Shape();
      triShape.moveTo(-0.54 * sx, 0);
      triShape.lineTo(0.54 * sx, 0);
      triShape.lineTo(0, 0.56 * sy);
      triShape.closePath();
      const triGeo = new THREE.ExtrudeGeometry(triShape, { depth: 1.72 * sz, bevelEnabled: false });
      triGeo.translate(0, 0.82 * sy, -1.14 * sz);
      const triMesh = new THREE.Mesh(triGeo, cheekMat);
      group.add(triMesh);

      // Miniature pitched dormer roof slopes extending backward to splice cleanly into the main roof
      const dHalfW = 0.56 * sx;
      const dRise = 0.56 * sy;
      const dSlopeLen = Math.hypot(dHalfW + 0.14, dRise) + 0.12;
      const dPitch = Math.atan2(dRise, dHalfW + 0.14);
      const dSlopeGeo = sculptHandCraftedBox(dSlopeLen, 0.14, 1.92 * sz, 4, 2, 5, seed + 25, 0.018, 0.02);
      const dL = new THREE.Mesh(dSlopeGeo, mat);
      dL.position.set(-dHalfW * 0.62, 0.82 * sy + dRise * 0.54, -0.24 * sz);
      dL.rotation.z = dPitch;
      const dR = new THREE.Mesh(dSlopeGeo, mat);
      dR.position.set(dHalfW * 0.62, 0.82 * sy + dRise * 0.54, -0.24 * sz);
      dR.rotation.z = -dPitch;
      const dRidge = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 1.96 * sz, 8).rotateX(Math.PI / 2),
        mat
      );
      dRidge.position.set(0, 1.44 * sy, -0.24 * sz);
      group.add(dL, dR, dRidge);

      // Transparent leaded casement window + recessed alcove + miniature flower box sill on the front face
      const wW = Math.max(0.38, 0.62 * sx);
      const wH = Math.max(0.36, 0.58 * sy);
      const winY = 0.54 * sy;
      const winZ = 0.58 * sz;
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(wW + 0.14, wH + 0.14, 0.08), trimWoodMat);
      winFrame.position.set(0, winY, winZ - 0.02);
      const winBack = new THREE.Mesh(new THREE.BoxGeometry(wW, wH, 0.04), alcoveBackMat);
      winBack.position.set(0, winY, winZ - 0.08);
      const winGlass = new THREE.Mesh(new THREE.BoxGeometry(wW, wH, 0.035), winGlassMat);
      winGlass.position.set(0, winY, winZ);
      configureTransparentGlassMesh(winGlass, 0.25);
      const mulV = new THREE.Mesh(new THREE.BoxGeometry(0.04, wH + 0.02, 0.09), trimWoodMat);
      mulV.position.set(0, winY, winZ);
      const mulH = new THREE.Mesh(new THREE.BoxGeometry(wW + 0.02, 0.04, 0.09), trimWoodMat);
      mulH.position.set(0, winY, winZ);
      group.add(winFrame, winBack, winGlass, mulV, mulH);

      const miniBox = buildFlowerBoxAssembly(Math.max(0.55, 0.84 * sx), seed + 41, trimWoodMat);
      miniBox.position.set(0, 0.08 * sy, winZ + 0.08);
      group.add(miniBox);

      addMossPillows(group, rand, mossMat, 2, (i) => [
        (i === 0 ? -0.28 : 0.28) * sx,
        1.28 * sy,
        (0.15 + rand() * 0.25) * sz,
        0.52 * sx,
        0.24 * sy,
        0.65 * sz,
      ]);

      group.userData.roofMetrics = {
        kind: 'pitched',
        width: dormW,
        length: dormL,
        height: dormH,
        halfSpan: dormW * 0.5 + 0.1,
        eaveY: 0.08,
        peakY: dormH,
      };
      break;
    }

    case 'conicalTurretRoof': {
      // Multi-tiered fairytale conical turret spire resizable in width & height,
      // with automatic cylindrical cupola drum downward when seated directly onto a sloped roof!
      const radScale = THREE.MathUtils.clamp((piece.customDimensions?.width ?? 2.7) / 2.7, 0.4, 3.5);
      const hScale = THREE.MathUtils.clamp((piece.customDimensions?.height ?? 2.35) / 2.35, 0.36, 2.8);
      const conePoints: THREE.Vector2[] = [
        new THREE.Vector2(1.42 * radScale, 0.0),
        new THREE.Vector2(1.18 * radScale, 0.52 * hScale),
        new THREE.Vector2(0.86 * radScale, 1.15 * hScale),
        new THREE.Vector2(0.48 * radScale, 1.75 * hScale),
        new THREE.Vector2(0.14 * radScale, 2.22 * hScale),
        new THREE.Vector2(0.0, 2.38 * hScale),
      ];
      const coneGeo = new THREE.LatheGeometry(conePoints, 20);
      const cPos = coneGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < cPos.count; i++) {
        const vx = cPos.getX(i);
        const vy = cPos.getY(i);
        const vz = cPos.getZ(i);
        const ang = Math.atan2(vz, vx);
        const wave = Math.sin(ang * 5 + seed) * 0.025 * (1 - vy / (2.4 * hScale));
        cPos.setY(i, vy + wave);
      }
      cPos.needsUpdate = true;
      coneGeo.computeVertexNormals();
      const spire = new THREE.Mesh(coneGeo, mat);
      group.add(spire);

      // Decorative wooden finial knob at the peak & soft moss tufts along eaves
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), trimWoodMat);
      finial.position.y = 2.4 * hScale;
      const eaveRim = new THREE.Mesh(new THREE.TorusGeometry(1.36 * radScale, 0.07, 6, 20), trimWoodMat);
      eaveRim.rotation.x = Math.PI / 2;
      eaveRim.position.y = 0.04;
      group.add(finial, eaveRim);

      // Automatic cylindrical plaster/stone drum beneath the spire when placed directly on a main roof
      if ((piece.roofDropDepth ?? 0) > 0.08) {
        const dropD = THREE.MathUtils.clamp(piece.roofDropDepth ?? 0.9, 0.35, 3.0);
        const drumMat = createSubtleTintedMaterial('wattlePlaster', seed + 63, 0.05);
        const drumR = 1.14 * radScale;
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(drumR * 0.96, drumR * 1.04, dropD, 18), drumMat);
        drum.position.y = -dropD * 0.5 + 0.06;
        const drumCollar = new THREE.Mesh(
          new THREE.CylinderGeometry(drumR * 1.05, drumR * 1.1, Math.min(0.45, dropD * 0.55), 16),
          stoneAccentMat
        );
        drumCollar.position.y = -dropD * 0.45;
        group.add(drum, drumCollar);
      }

      addMossPillows(group, rand, mossMat, 6, (i) => {
        const ang = (i / 6) * Math.PI * 2 + rand() * 0.5;
        const h = (0.25 + rand() * 0.9) * hScale;
        const r = THREE.MathUtils.lerp(1.28, 0.72, h / (1.4 * hScale)) * radScale;
        return [Math.cos(ang) * r, h, Math.sin(ang) * r, 0.9 * radScale, 0.35, 0.9 * radScale];
      });

      group.userData.roofMetrics = {
        kind: 'conical',
        width: 2.7 * radScale,
        length: 2.7 * radScale,
        height: 2.38 * hScale,
        radius: 1.42 * radScale,
        eaveY: 0,
        peakY: 2.38 * hScale,
      };
      break;
    }

    case 'stoneChimney': {
      // Tapered fieldstone stack with automatic downward roof-drop shaft & resizable width/height
      const dropDepth = THREE.MathUtils.clamp(piece.roofDropDepth ?? 0.5, 0.2, 2.8);
      const chimW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 0.96, 0.65, 2.4);
      const totalH = THREE.MathUtils.clamp(piece.customDimensions?.height ?? 2.65, 1.3, 6.5);
      const sx = chimW / 0.96;
      const baseH = totalH * 0.52 + dropDepth;
      const upperH = totalH * 0.44;
      const baseStack = new THREE.Mesh(
        createOrganicStoneBoxGeometry(0.96 * sx, baseH, 0.96 * sx, 1, 1, 1, 0.34, seed + 1, 0.045),
        mat
      );
      baseStack.position.y = (totalH * 0.52 - dropDepth) * 0.5;
      baseStack.userData.noUvNormalize = true;
      const upperStack = new THREE.Mesh(
        createOrganicStoneBoxGeometry(0.72 * sx, upperH, 0.72 * sx, 1, 1, 1, 0.32, seed + 2, 0.04),
        mat
      );
      upperStack.position.y = totalH * 0.52 + upperH * 0.5 - 0.06;
      upperStack.userData.noUvNormalize = true;
      const crown = new THREE.Mesh(
        createOrganicStoneBoxGeometry(0.86 * sx, 0.16, 0.86 * sx, 1, 1, 1, 0.24, seed + 3, 0.03),
        stoneAccentMat
      );
      crown.position.y = totalH * 0.96 + 0.04;
      crown.userData.noUvNormalize = true;
      const potMat = new THREE.MeshStandardMaterial({ color: '#8F4933', roughness: 0.85 });
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * sx, 0.21 * sx, 0.32, 10), potMat);
      pot.position.y = totalH * 0.96 + 0.24;
      group.add(baseStack, upperStack, crown, pot);
      group.userData.chimneyTopLocalY = totalH * 0.96 + 0.42;
      group.userData.roofMetrics = {
        kind: 'pitched',
        width: chimW,
        length: chimW,
        height: totalH,
        halfSpan: chimW * 0.54,
        eaveY: 0,
        peakY: totalH + 0.35,
      };
      break;
    }

    // ===================== PORCH & TRIM =====================
    case 'timberPorchShelter': {
      // Tall rough-hewn gabled entry porch with hanging lantern & resizable W/L/H
      const porchW = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 2.25, 1.5, 6.0);
      const porchL = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 1.65, 1.1, 4.5);
      const porchH = THREE.MathUtils.clamp(piece.customDimensions?.height ?? 2.85, 2.1, 4.6);
      const postH = porchH - 0.47;
      const postX = porchW * 0.425;
      const postZ = porchL * 0.375;

      const postPositions: [number, number][] = [
        [-postX, postZ],
        [postX, postZ],
        [-postX, -postZ],
        [postX, -postZ],
      ];
      for (let i = 0; i < postPositions.length; i++) {
        const [px, pz] = postPositions[i];
        const post = new THREE.Mesh(
          sculptHandCraftedBox(0.16, postH, 0.16, 2, 6, 2, seed + i * 11, 0.015),
          trimWoodMat
        );
        post.position.set(px, postH * 0.5, pz);
        post.rotation.z = (rand() - 0.5) * 0.035;
        const stoneBase = new THREE.Mesh(
          createOrganicStoneBoxGeometry(0.28, 0.26, 0.28, 1, 1, 1, 0.3, seed + i * 7, 0.02),
          stoneAccentMat
        );
        stoneBase.position.set(px, 0.13, pz);
        stoneBase.userData.noUvNormalize = true;
        group.add(post, stoneBase);
      }

      // Tie beam & knee braces
      const frontBeam = new THREE.Mesh(sculptHandCraftedBox(porchW - 0.11, 0.16, 0.16, 5, 1, 1, seed + 40, 0.014, 0.015), trimWoodMat);
      frontBeam.position.set(0, postH - 0.04, postZ);
      group.add(frontBeam);
      for (const side of [-1, 1]) {
        const knee = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.11, 0.11), trimWoodMat);
        knee.position.set(side * Math.max(0.38, postX - 0.24), postH - 0.26, postZ);
        knee.rotation.z = side * (Math.PI / 4);
        group.add(knee);
      }

      // Pitched mossy porch roof overhang
      const roofHalfW = porchW * 0.5 + 0.12;
      const roofRise = Math.max(0.45, Math.min(0.95, porchW * 0.26));
      const pSlopeLen = Math.hypot(roofHalfW, roofRise) + 0.12;
      const pAngle = Math.atan2(roofRise, roofHalfW);
      const pSlopeGeo = sculptHandCraftedBox(pSlopeLen, 0.18, porchL + 0.08, 5, 2, 5, seed + 55, 0.025, 0.03);
      const pL = new THREE.Mesh(pSlopeGeo, mat);
      pL.position.set(-roofHalfW * 0.5, postH + roofRise * 0.5, 0);
      pL.rotation.z = pAngle;
      const pR = new THREE.Mesh(pSlopeGeo, mat);
      pR.position.set(roofHalfW * 0.5, postH + roofRise * 0.5, 0);
      pR.rotation.z = -pAngle;
      group.add(pL, pR);

      // Warm hanging porch lantern under the gable peak
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.34, 6), ironMat);
      chain.position.set(0, postH + roofRise * 0.55 - 0.1, postZ - 0.1);
      const lanternBody = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.2, 6), glassMat);
      lanternBody.position.set(0, postH + roofRise * 0.55 - 0.34, postZ - 0.1);
      lanternBody.userData.noUvNormalize = true;
      lanternBody.userData.isLanternSource = true;
      registerGlowMesh(lanternBody, 1.75);
      const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.09, 6), ironMat);
      lanternCap.position.set(0, postH + roofRise * 0.55 - 0.21, postZ - 0.1);
      const lanternHalo = createStylizedLanternHaloMesh(0.44, true);
      lanternHalo.position.set(0, postH + roofRise * 0.55 - 0.34, postZ - 0.1);
      group.add(chain, lanternBody, lanternCap, lanternHalo);

      addMossPillows(group, rand, mossMat, 4, (i) => [
        (i % 2 === 0 ? -1 : 1) * (0.3 + rand() * 0.45) * (porchW / 2.25),
        postH + roofRise * 0.55 + rand() * 0.15,
        (rand() - 0.5) * porchL * 0.72,
        0.85,
        0.32,
        0.95,
      ]);

      group.userData.roofMetrics = {
        kind: 'pitched',
        width: porchW,
        length: porchL,
        height: porchH,
        halfSpan: roofHalfW,
        eaveY: postH - 0.08,
        peakY: postH + roofRise + 0.08,
      };
      break;
    }

    case 'stonePorchSteps': {
      // 3 organic hand-laid mossy flagstones rising gently (Screenshot #4!)
      for (let i = 0; i < 3; i++) {
        const w = 1.98 - i * 0.08 + (rand() - 0.5) * 0.1;
        const h = 0.13 + i * 0.12;
        const zPos = 0.38 - i * 0.36;
        const tread = new THREE.Mesh(
          createOrganicStoneBoxGeometry(w, h, 0.42, 1, 1, 1, 0.36, seed + i * 23, 0.04),
          createSubtleTintedMaterial(piece.material, seed + i * 17, 0.07)
        );
        tread.position.set((rand() - 0.5) * 0.04, h * 0.5, zPos);
        tread.rotation.y = (rand() - 0.5) * 0.04;
        tread.userData.noUvNormalize = true;
        group.add(tread);
      }
      addMossPillows(group, rand, mossMat, 3, (i) => [
        (i % 2 === 0 ? -0.92 : 0.92),
        0.1 + i * 0.08,
        0.2 - i * 0.25,
        0.65,
        0.35,
        0.7,
      ]);
      break;
    }

    case 'windowFlowerBox': {
      const fb = buildFlowerBoxAssembly(1.12, seed, mat);
      group.add(fb);
      break;
    }

    case 'climbingIvyDrape': {
      // Sculpted organic cascading ivy vines & wild cottage roses hugging walls/eaves (Screenshots #1, #4, #5!)
      const vineWoodMat = new THREE.MeshStandardMaterial({ color: '#3E4A29', roughness: 0.92 });
      const leafPalette = ['#2F5E2E', '#3E7334', '#4E863C', '#2A4E29'];
      const rosePalette = ['#E47EA6', '#F2A2BF', '#F7D06B', '#FFFFFF'];
      const leafGeo = new THREE.DodecahedronGeometry(0.11, 0);
      const roseGeo = new THREE.DodecahedronGeometry(0.055, 0);

      const swayGrp = new THREE.Group();
      swayGrp.userData.breezeSway = true;
      swayGrp.userData.swayPhase = rand() * Math.PI * 2;

      const strands = 4;
      for (let s = 0; s < strands; s++) {
        const startX = -0.78 + (s / (strands - 1)) * 1.56 + (rand() - 0.5) * 0.16;
        const pts: THREE.Vector3[] = [];
        const steps = 6;
        for (let k = 0; k < steps; k++) {
          const t = k / (steps - 1);
          pts.push(
            new THREE.Vector3(
              startX + Math.sin(t * Math.PI * 2.2 + s * 1.7 + seed) * 0.24,
              1.85 - t * (1.45 + rand() * 0.35),
              0.08 + Math.sin(t * Math.PI) * 0.08
            )
          );
        }
        const curve = new THREE.CatmullRomCurve3(pts);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.024, 5, false), vineWoodMat);
        tube.userData.noUvNormalize = true;
        swayGrp.add(tube);

        for (let l = 0; l < 11; l++) {
          const p = curve.getPoint(l / 10);
          const lMat = new THREE.MeshStandardMaterial({
            color: leafPalette[Math.floor(rand() * leafPalette.length)],
            roughness: 0.86,
          });
          const cluster = new THREE.Mesh(leafGeo, lMat);
          cluster.position.set(
            p.x + (rand() - 0.5) * 0.22,
            p.y + (rand() - 0.5) * 0.14,
            p.z + 0.04 + rand() * 0.07
          );
          cluster.scale.set(0.85 + rand() * 0.75, 0.65 + rand() * 0.55, 0.55 + rand() * 0.45);
          cluster.userData.noUvNormalize = true;
          swayGrp.add(cluster);

          if (rand() > 0.74) {
            const rose = new THREE.Mesh(
              roseGeo,
              new THREE.MeshStandardMaterial({
                color: rosePalette[Math.floor(rand() * rosePalette.length)],
                roughness: 0.7,
              })
            );
            rose.position.set(cluster.position.x, cluster.position.y + 0.03, cluster.position.z + 0.07);
            rose.userData.noUvNormalize = true;
            swayGrp.add(rose);
          }
        }
      }
      group.add(swayGrp);
      break;
    }

    case 'cottageLantern': {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.05), ironMat);
      plate.position.set(0, 0.28, 0.025);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.28), ironMat);
      arm.position.set(0, 0.38, 0.16);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.24, 6), glassMat);
      glass.position.set(0, 0.22, 0.26);
      glass.userData.noUvNormalize = true;
      glass.userData.isLanternSource = true;
      registerGlowMesh(glass, 1.85);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.11, 6), ironMat);
      roof.position.set(0, 0.38, 0.26);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.06, 6), ironMat);
      base.position.set(0, 0.09, 0.26);
      const halo = createStylizedLanternHaloMesh(0.46, true);
      halo.position.set(0, 0.22, 0.26);
      group.add(plate, arm, glass, roof, base, halo);
      break;
    }

    // ===================== YARD & FENCE =====================
    case 'organicPicketFence':
      return (() => {
        const fGrp = buildOrganicPicketFenceMesh(piece, mat, seed, false);
        optimizeBuiltPieceGroup(fGrp, piece);
        if (piece.scale !== 1) fGrp.scale.setScalar(piece.scale);
        return fGrp;
      })();

    case 'picketGardenGate':
      return (() => {
        const gGrp = buildOrganicPicketFenceMesh(piece, mat, seed, true);
        optimizeBuiltPieceGroup(gGrp, piece);
        if (piece.scale !== 1) gGrp.scale.setScalar(piece.scale);
        return gGrp;
      })();

    case 'steppingStonePath': {
      // Winding irregular garden flagstones settled into grass with clover/moss tufts (Screenshot #2!)
      const stoneCoords: [number, number, number, number][] = [
        [-0.22, -0.72, 0.44, 0.36],
        [0.24, -0.44, 0.38, 0.32],
        [-0.14, -0.08, 0.48, 0.38],
        [0.26, 0.28, 0.4, 0.34],
        [-0.18, 0.64, 0.46, 0.36],
        [0.2, 0.88, 0.32, 0.28],
      ];
      for (let i = 0; i < stoneCoords.length; i++) {
        const [sx, sz, rw, rd] = stoneCoords[i];
        const jx = sx + (rand() - 0.5) * 0.14;
        const jz = sz + (rand() - 0.5) * 0.12;
        const sMat = createSubtleTintedMaterial(piece.material, seed + i * 29, 0.09);
        const discGeo = new THREE.CylinderGeometry(
          (rw + rd) * 0.48,
          (rw + rd) * 0.54,
          0.08,
          7 + (i % 3)
        );
        discGeo.scale(rw / ((rw + rd) * 0.5), 1, rd / ((rw + rd) * 0.5));
        const stone = new THREE.Mesh(discGeo, sMat);
        stone.position.set(jx, 0.032 + (rand() - 0.5) * 0.012, jz);
        stone.rotation.y = rand() * Math.PI * 2;
        group.add(stone);
      }
      addMossPillows(group, rand, mossMat, 4, () => [
        (rand() - 0.5) * 1.15,
        0.04,
        (rand() - 0.5) * 1.6,
        0.55 + rand() * 0.45,
        0.22,
        0.55 + rand() * 0.45,
      ]);
      break;
    }

    case 'wildflowerBed': {
      // Swaying woodland foxgloves, lavender spikes, daisies & ferns (Screenshot #2!)
      const swayGrp = new THREE.Group();
      swayGrp.userData.breezeSway = true;
      swayGrp.userData.swayPhase = rand() * Math.PI * 2;

      const foliageColors = ['#3B6D34', '#4B823D', '#2F592C', '#628E45'];
      const flowerColors = ['#DF86B8', '#B792EB', '#F6D365', '#F9F6EE', '#EC8D67', '#9BBDF5'];
      const tuftGeo = new THREE.DodecahedronGeometry(0.18, 0);
      const stalkGeo = new THREE.ConeGeometry(0.065, 0.42, 6);
      const daisyGeo = new THREE.DodecahedronGeometry(0.065, 0);

      for (let i = 0; i < 11; i++) {
        const fx = (rand() - 0.5) * 1.45;
        const fz = (rand() - 0.5) * 0.92;
        const tuft = new THREE.Mesh(
          tuftGeo,
          new THREE.MeshStandardMaterial({
            color: foliageColors[Math.floor(rand() * foliageColors.length)],
            roughness: 0.9,
          })
        );
        tuft.position.set(fx, 0.14 + rand() * 0.08, fz);
        tuft.scale.set(0.85 + rand() * 0.8, 0.65 + rand() * 0.55, 0.85 + rand() * 0.75);
        tuft.userData.noUvNormalize = true;
        swayGrp.add(tuft);
      }

      for (let i = 0; i < 16; i++) {
        const fx = (rand() - 0.5) * 1.45;
        const fz = (rand() - 0.5) * 0.92;
        const col = flowerColors[Math.floor(rand() * flowerColors.length)];
        const bMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 });
        if (i % 3 === 0) {
          // Tall foxglove / lavender spire
          const spire = new THREE.Mesh(stalkGeo, bMat);
          spire.position.set(fx, 0.36 + rand() * 0.18, fz);
          spire.rotation.z = (rand() - 0.5) * 0.2;
          spire.userData.noUvNormalize = true;
          swayGrp.add(spire);
        } else {
          const bloom = new THREE.Mesh(daisyGeo, bMat);
          bloom.position.set(fx, 0.24 + rand() * 0.22, fz);
          bloom.scale.setScalar(0.8 + rand() * 0.6);
          bloom.userData.noUvNormalize = true;
          swayGrp.add(bloom);
        }
      }
      group.add(swayGrp);
      break;
    }

    case 'woodlandHedge': {
      const bushColors = ['#2E5B2D', '#3D6E35', '#4D803E'];
      const lobeGeo = new THREE.DodecahedronGeometry(0.44, 0);
      for (let i = 0; i < 7; i++) {
        const bx = -0.82 + (i / 6) * 1.64 + (rand() - 0.5) * 0.14;
        const lobe = new THREE.Mesh(
          lobeGeo,
          new THREE.MeshStandardMaterial({
            color: bushColors[i % bushColors.length],
            roughness: 0.92,
          })
        );
        lobe.position.set(bx, 0.42 + (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.16);
        lobe.scale.set(0.95 + rand() * 0.35, 0.9 + rand() * 0.35, 0.85 + rand() * 0.3);
        lobe.rotation.set(rand(), rand(), rand());
        lobe.userData.noUvNormalize = true;
        group.add(lobe);
      }
      // Tiny meadow berries/flowers nestled on top
      const berryGeo = new THREE.DodecahedronGeometry(0.055, 0);
      const berryColors = ['#E88FB4', '#F5D061', '#FFFFFF'];
      for (let b = 0; b < 8; b++) {
        const dot = new THREE.Mesh(
          berryGeo,
          new THREE.MeshStandardMaterial({ color: berryColors[b % berryColors.length], roughness: 0.72 })
        );
        dot.position.set((rand() - 0.5) * 1.7, 0.65 + rand() * 0.24, (rand() - 0.5) * 0.48);
        dot.userData.noUvNormalize = true;
        group.add(dot);
      }
      break;
    }

    case 'gardenBench': {
      const seat = new THREE.Mesh(sculptHandCraftedBox(1.48, 0.09, 0.44, 5, 1, 2, seed, 0.012, 0.01), mat);
      seat.position.set(0, 0.44, 0.04);
      const back = new THREE.Mesh(sculptHandCraftedBox(1.46, 0.24, 0.07, 5, 2, 1, seed + 2, 0.01), mat);
      back.position.set(0, 0.72, -0.18);
      back.rotation.x = -0.18;
      group.add(seat, back);
      for (const lx of [-0.56, 0.56]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.44, 7), trimWoodMat);
        leg.position.set(lx, 0.22, 0.04);
        const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.08), trimWoodMat);
        backPost.position.set(lx, 0.62, -0.16);
        backPost.rotation.x = -0.16;
        group.add(leg, backPost);
      }
      break;
    }

    case 'stoneWell': {
      // Mossy cobbled village wishing well with crank, bucket & tiny mossy A-frame roof
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.84, 0.82, 12), mat);
      rim.position.y = 0.41;
      const waterMat = new THREE.MeshStandardMaterial({
        color: '#2F6F8F',
        roughness: 0.18,
        metalness: 0.15,
      });
      const water = new THREE.Mesh(new THREE.CircleGeometry(0.58, 12), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.y = 0.74;
      group.add(rim, water);

      for (const px of [-0.66, 0.66]) {
        const post = new THREE.Mesh(sculptHandCraftedBox(0.12, 1.38, 0.12, 1, 5, 1, seed + px * 10, 0.01), trimWoodMat);
        post.position.set(px, 1.38, 0);
        group.add(post);
      }
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.56, 8), trimWoodMat);
      axle.rotation.z = Math.PI / 2;
      axle.position.y = 1.48;
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.24, 8), trimWoodMat);
      bucket.position.set(0, 1.08, 0);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 5), new THREE.MeshStandardMaterial({ color: '#B69A6B', roughness: 0.95 }));
      rope.position.set(0, 1.28, 0);
      group.add(axle, bucket, rope);

      const wellRoofMat = createSubtleTintedMaterial('mossyThatch', seed + 31, 0.06);
      const rSlope = new THREE.BoxGeometry(0.96, 0.12, 1.52);
      const wL = new THREE.Mesh(rSlope, wellRoofMat);
      wL.position.set(-0.38, 2.08, 0);
      wL.rotation.z = 0.65;
      const wR = new THREE.Mesh(rSlope, wellRoofMat);
      wR.position.set(0.38, 2.08, 0);
      wR.rotation.z = -0.65;
      group.add(wL, wR);
      break;
    }

    // ===================== INTERIOR =====================
    case 'stoneHearth': {
      const body = new THREE.Mesh(
        createOrganicStoneBoxGeometry(1.62, 1.88, 0.84, 1, 1, 1, 0.32, seed, 0.04),
        mat
      );
      body.position.y = 0.94;
      body.userData.noUvNormalize = true;
      const firebox = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.78, 0.34),
        new THREE.MeshBasicMaterial({ color: '#1A100B' })
      );
      firebox.position.set(0, 0.42, 0.29);

      // Firewood logs & glowing coal bed inside firebox
      const logMat = new THREE.MeshStandardMaterial({ color: '#2F1F16', roughness: 0.95 });
      for (const [lx, ry, rz] of [
        [-0.08, 0.32, 0.12],
        [0.08, -0.28, -0.1],
      ] as [number, number, number][]) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.56, 7), logMat);
        log.position.set(lx, 0.22, 0.34);
        log.rotation.set(rz, ry, Math.PI * 0.48);
        log.userData.noUvNormalize = true;
        group.add(log);
      }

      const embersMat = new THREE.MeshStandardMaterial({
        color: '#FF8524',
        emissive: '#FF4E00',
        emissiveIntensity: 1.9,
        roughness: 0.35,
      });
      const embers = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), embersMat);
      embers.scale.set(1.2, 0.52, 0.88);
      embers.position.set(0, 0.18, 0.34);
      embers.userData.noUvNormalize = true;
      embers.userData.isHearthGlow = true;
      registerGlowMesh(embers, 2.0);

      // Breath of the Wild stylized painterly hearth flames & warm firebox glow aura (active during Fall & Winter)
      const fireGroup = buildStylizedFireAssembly({
        variant: 'hearth',
        width: 0.58,
        height: 0.56,
        glowRadius: 0.54,
        includeSideLicks: true,
      });
      fireGroup.position.set(0, 0.2, 0.34);

      const mantel = new THREE.Mesh(sculptHandCraftedBox(1.82, 0.16, 0.96, 5, 1, 2, seed + 8, 0.015), trimWoodMat);
      mantel.position.set(0, 1.18, 0.06);
      group.add(body, firebox, embers, fireGroup, mantel);
      group.userData.chimneyTopLocalY = 2.6;
      group.userData.hearthFireGroup = fireGroup;
      group.userData.hearthEmberMat = embersMat;
      break;
    }

    case 'cottageTable': {
      const top = new THREE.Mesh(sculptHandCraftedBox(1.56, 0.09, 0.84, 5, 1, 3, seed, 0.01), mat);
      top.position.y = 0.74;
      group.add(top);
      for (const [lx, lz] of [
        [-0.62, -0.3],
        [0.62, -0.3],
        [-0.62, 0.3],
        [0.62, 0.3],
      ]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.72, 6), trimWoodMat);
        leg.position.set(lx, 0.36, lz);
        group.add(leg);
      }
      for (const bz of [-0.62, 0.62]) {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.07, 0.26), mat);
        bench.position.set(0, 0.4, bz);
        group.add(bench);
      }
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.16, 8), glassMat);
      candle.position.set(0, 0.86, 0);
      candle.userData.noUvNormalize = true;
      candle.userData.isLanternSource = true;
      registerGlowMesh(candle, 1.6);
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.13, 8), new THREE.MeshStandardMaterial({ color: '#B86A48', roughness: 0.65 }));
      mug.position.set(-0.35, 0.84, 0.15);
      group.add(candle, mug);
      break;
    }

    case 'quiltBed': {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.32, 1.84), trimWoodMat);
      frame.position.y = 0.22;
      const headboard = new THREE.Mesh(sculptHandCraftedBox(1.26, 0.78, 0.1, 4, 3, 1, seed + 5, 0.01), trimWoodMat);
      headboard.position.set(0, 0.45, -0.88);
      const quiltColors = ['#B54B3E', '#4F6E52', '#4D6B8A', '#B88438'];
      const quilt = new THREE.Mesh(
        new THREE.BoxGeometry(1.12, 0.18, 1.66),
        new THREE.MeshStandardMaterial({
          color: quiltColors[seed % quiltColors.length],
          roughness: 0.86,
        })
      );
      quilt.position.set(0, 0.44, 0.04);
      const pillow = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.14, 0.38),
        new THREE.MeshStandardMaterial({ color: '#F5EFE2', roughness: 0.82 })
      );
      pillow.position.set(0, 0.56, -0.58);
      group.add(frame, headboard, quilt, pillow);
      break;
    }

    case 'bookshelf': {
      const shell = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.8, 0.4), mat);
      shell.position.y = 0.9;
      group.add(shell);
      const spineColors = ['#8C3B2B', '#2F5E4E', '#3A537A', '#A8742A', '#6E456B'];
      for (let row = 0; row < 4; row++) {
        const sy = 0.32 + row * 0.38;
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.04, 0.42), trimWoodMat);
        shelf.position.set(0, sy - 0.12, 0.02);
        group.add(shelf);
        for (let b = 0; b < 7; b++) {
          const bh = 0.2 + rand() * 0.09;
          const book = new THREE.Mesh(
            new THREE.BoxGeometry(0.11, bh, 0.22),
            new THREE.MeshStandardMaterial({
              color: spineColors[(row * 7 + b + seed) % spineColors.length],
              roughness: 0.78,
            })
          );
          book.position.set(-0.48 + b * 0.155, sy - 0.1 + bh * 0.5, 0.12);
          book.rotation.z = (rand() - 0.5) * 0.12;
          group.add(book);
        }
      }
      break;
    }

    case 'wovenRug': {
      const ringColors = ['#C49B58', '#8C523B', '#58704B', '#DFCFA8'];
      for (let r = 0; r < 4; r++) {
        const rad = 0.92 - r * 0.2;
        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(rad, rad + 0.02, 0.028 + r * 0.004, 20),
          new THREE.MeshStandardMaterial({
            color: ringColors[(r + seed) % ringColors.length],
            roughness: 0.94,
          })
        );
        disc.position.y = 0.018 + r * 0.002;
        group.add(disc);
      }
      break;
    }

    default: {
      if (COTTAGE_PIECE_BY_ID[piece.pieceId]?.category === 'elements') {
        const elemGroup = buildArchitecturalElementGroup(piece, mat, ironMat, stoneAccentMat, seed);
        if (elemGroup) {
          group.add(elemGroup);
          break;
        }
      }
      buildVillagePieceMesh(
        piece,
        group,
        seed,
        rand,
        mat,
        trimWoodMat,
        ironMat,
        mossMat,
        stoneAccentMat,
        glassMat,
        winGlassMat,
        alcoveBackMat,
        {
          mulberry32,
          sculptHandCraftedBox,
          createSubtleTintedMaterial,
          createMossMaterial,
          addTerrainFoundationSkirt,
          addMossPillows,
          registerGlowMesh,
          configureTransparentGlassMesh,
          buildFlowerBoxAssembly,
        }
      );
      break;
    }

    case 'parametricStairs': {
      const cfg = piece.stairConfig;
      const style = cfg?.style ?? 'spiral';
      const rise = THREE.MathUtils.clamp(cfg?.rise ?? piece.customDimensions?.height ?? 3.2, 1.2, 12.0);
      const stepCount = Math.max(6, Math.min(36, Math.round(cfg?.steps ?? rise * 4.2)));
      const stepH = rise / stepCount;

      if (style === 'spiral') {
        const radius = THREE.MathUtils.clamp(cfg?.radius ?? 1.15, 0.7, 2.6);
        const turns = THREE.MathUtils.clamp(cfg?.turns ?? Math.max(0.85, rise / 3.2), 0.5, 3.5);
        const coreCol = new THREE.Mesh(
          new THREE.CylinderGeometry(radius * 0.22, radius * 0.25, rise + 0.6, 10),
          mat
        );
        coreCol.position.y = rise * 0.5;
        coreCol.castShadow = true;
        coreCol.receiveShadow = true;
        group.add(coreCol);

        const railPts: THREE.Vector3[] = [];
        for (let i = 0; i < stepCount; i++) {
          const frac = i / stepCount;
          const angle = frac * turns * Math.PI * 2;
          const y = (i + 0.5) * stepH;
          const treadLen = radius * 0.85;
          const treadW = Math.max(0.28, ((2 * Math.PI * radius * turns) / stepCount) * 1.05);
          const tread = new THREE.Mesh(
            new THREE.BoxGeometry(treadLen, Math.max(0.12, stepH * 0.65), treadW),
            mat
          );
          tread.position.set(
            Math.cos(angle) * (radius * 0.56),
            y,
            Math.sin(angle) * (radius * 0.56)
          );
          tread.rotation.y = -angle;
          tread.castShadow = true;
          tread.receiveShadow = true;
          group.add(tread);

          railPts.push(
            new THREE.Vector3(
              Math.cos(angle) * (radius * 0.96),
              y + 0.82,
              Math.sin(angle) * (radius * 0.96)
            )
          );
        }
        if (railPts.length >= 2) {
          const rail = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), stepCount * 2, 0.045, 6, false),
            trimWoodMat
          );
          group.add(rail);
        }
      } else {
        const stairW = THREE.MathUtils.clamp(cfg?.width ?? piece.customDimensions?.width ?? 1.45, 0.9, 3.6);
        const totalRun = THREE.MathUtils.clamp(piece.customDimensions?.length ?? stepCount * 0.34, 1.8, 10.0);
        const stepRun = totalRun / stepCount;
        for (let i = 0; i < stepCount; i++) {
          const y = (i + 0.5) * stepH;
          const z = totalRun * 0.5 - (i + 0.5) * stepRun;
          const stepMesh = new THREE.Mesh(
            new THREE.BoxGeometry(stairW, stepH * 1.15, stepRun + 0.04),
            mat
          );
          stepMesh.position.set(0, y, z);
          stepMesh.castShadow = true;
          stepMesh.receiveShadow = true;
          group.add(stepMesh);
        }
        for (const sx of [-stairW * 0.5 + 0.06, stairW * 0.5 - 0.06]) {
          const railCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(sx, 0.85, totalRun * 0.5),
            new THREE.Vector3(sx, rise + 0.85, -totalRun * 0.5),
          ]);
          const rail = new THREE.Mesh(
            new THREE.TubeGeometry(railCurve, 6, 0.045, 6, false),
            trimWoodMat
          );
          group.add(rail);
        }
      }
      break;
    }

    case 'carpetRunner': {
      const rw = THREE.MathUtils.clamp(piece.customDimensions?.width ?? 1.6, 0.6, 6.0);
      const rl = THREE.MathUtils.clamp(piece.customDimensions?.length ?? 4.5, 1.0, 18.0);
      const mainHex = piece.customColorHex || '#9B1B2B';
      const trimHex = piece.customAccentHex || '#D9A441';
      const mainMat = new THREE.MeshStandardMaterial({ color: mainHex, roughness: 0.92, metalness: 0.02 });
      const borderMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.65, metalness: 0.25 });

      const base = new THREE.Mesh(new THREE.BoxGeometry(rw, 0.035, rl), mainMat);
      base.position.y = 0.018;
      base.receiveShadow = true;
      group.add(base);

      for (const sx of [-rw * 0.5 + 0.09, rw * 0.5 - 0.09]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, rl - 0.08), borderMat);
        stripe.position.set(sx, 0.02, 0);
        group.add(stripe);
      }
      for (const sz of [-rl * 0.5 + 0.06, rl * 0.5 - 0.06]) {
        const endTrim = new THREE.Mesh(new THREE.BoxGeometry(rw - 0.04, 0.04, 0.1), borderMat);
        endTrim.position.set(0, 0.02, sz);
        group.add(endTrim);
      }
      break;
    }

    case 'customCraftedProp': {
      const parts = piece.customPropParts ?? [];
      for (let i = 0; i < parts.length; i++) {
        const pt = parts[i];
        const sx = Math.max(0.02, Math.min(8, pt.size?.[0] ?? 0.5));
        const sy = Math.max(0.02, Math.min(8, pt.size?.[1] ?? 0.5));
        const sz = Math.max(0.02, Math.min(8, pt.size?.[2] ?? 0.5));
        let geo: THREE.BufferGeometry;
        if (pt.shape === 'cylinder') {
          geo = new THREE.CylinderGeometry(sx * 0.5, sz * 0.5, sy, 12);
        } else if (pt.shape === 'sphere') {
          geo = new THREE.SphereGeometry(0.5, 12, 10);
          geo.scale(sx, sy, sz);
        } else if (pt.shape === 'cone') {
          geo = new THREE.ConeGeometry(sx * 0.5, sy, 10);
        } else if (pt.shape === 'torus') {
          geo = new THREE.TorusGeometry(sx * 0.5, Math.max(0.03, sy * 0.18), 8, 18);
        } else {
          geo = new THREE.BoxGeometry(sx, sy, sz);
        }
        const pMat = new THREE.MeshStandardMaterial({
          color: pt.color || '#C89B54',
          roughness: pt.roughness ?? 0.65,
          metalness: pt.metalness ?? 0.15,
          ...(pt.emissive
            ? { emissive: new THREE.Color(pt.emissive), emissiveIntensity: 1.6 }
            : {}),
        });
        const mesh = new THREE.Mesh(geo, pMat);
        mesh.position.set(pt.pos?.[0] ?? 0, pt.pos?.[1] ?? sy * 0.5, pt.pos?.[2] ?? 0);
        if (pt.rot) {
          mesh.rotation.set(pt.rot[0] ?? 0, pt.rot[1] ?? 0, pt.rot[2] ?? 0);
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      break;
    }
  }

  normalizeWorldSpaceUVs(group, piece.scale, piece.scale, piece.scale);
  applyPieceSurfaceGrungeAndWeathering(group, piece, seed);
  optimizeBuiltPieceGroup(group, piece);
  if (piece.scale !== 1) {
    group.scale.setScalar(piece.scale);
  }
  // Honor custom wall height on standard wall modules so ground floors match tall 2.82m doors flush
  if (
    piece.customDimensions?.height &&
    (piece.pieceId === 'cottageWall' ||
      piece.pieceId === 'ashlarBankWall' ||
      piece.pieceId === 'crossbeamTimberWall' ||
      piece.pieceId === 'archedWindowWall' ||
      piece.pieceId === 'shutteredWindowWall' ||
      piece.pieceId === 'pictureBayWindowWall')
  ) {
    const baseH = COTTAGE_PIECE_BY_ID[piece.pieceId]?.footprint[1] ?? 2.2;
    if (baseH > 0.1 && Math.abs(piece.customDimensions.height - baseH) > 0.05) {
      group.scale.y *= piece.customDimensions.height / baseH;
    }
  }
  return group;
}

const NO_CAST_SHADOW_PIECES = new Set<string>([
  'cobbleRoadPatch',
  'steppingStonePath',
  'wovenRug',
  'wildflowerBed',
  'climbingIvy',
  'climbingIvyDrape',
  'meadowHedge',
  'woodlandHedge',
  'windowFlowerBox',
  'cottageLantern',
  'streetLampPost',
  'gardenBench',
  'cottageTable',
  'quiltBed',
  'bookshelf',
  'signBlacksmith',
  'signBakery',
  'signMercantile',
  'signBank',
  'signButcher',
  'signGreengrocer',
  'signApothecary',
  'signTavern',
  'hangingHerbBundles',
  'bakeryDisplayRack',
  'apothecaryPotionShelf',
  'butcherCounterBlock',
  'weaponToolRack',
  'mercantileCounter',
  'bankTellerCounter',
  'tavernBarCounter',
  'riverDock',
  'woodenRowboat',
]);

function isBakeableToVertexColor(mat: THREE.Material): mat is THREE.MeshStandardMaterial {
  if (mat.constructor !== THREE.MeshStandardMaterial) return false;
  const std = mat as THREE.MeshStandardMaterial;
  if (std.userData?.isPooledNightGlow) return false;
  if (std.transparent) return false;
  if (std.alphaMap || std.emissiveMap) return false;
  return true;
}

function prepareGeoForMerge(
  srcGeo: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  vertexColor: THREE.Color | null,
  hadVertexColors = false
): THREE.BufferGeometry | null {
  const posAttr = srcGeo.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;
  const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  g.applyMatrix4(matrix);

  // Flip winding if matrix has negative determinant so normals stay outward
  if (matrix.determinant() < 0) {
    const p = g.getAttribute('position');
    for (let i = 0; i + 2 < p.count; i += 3) {
      const x1 = p.getX(i + 1), y1 = p.getY(i + 1), z1 = p.getZ(i + 1);
      p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
      p.setXYZ(i + 2, x1, y1, z1);
    }
    p.needsUpdate = true;
    g.deleteAttribute('normal');
  }

  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
      g.deleteAttribute(attrName);
    }
  }
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  const vCount = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
  }
  if (vertexColor) {
    const existingColor = g.getAttribute('color') as THREE.BufferAttribute | undefined;
    const colors = new Float32Array(vCount * 3);
    const r = vertexColor.r;
    const gr = vertexColor.g;
    const b = vertexColor.b;
    if (existingColor && hadVertexColors) {
      for (let i = 0; i < vCount; i++) {
        colors[i * 3] = existingColor.getX(i) * r;
        colors[i * 3 + 1] = existingColor.getY(i) * gr;
        colors[i * 3 + 2] = existingColor.getZ(i) * b;
      }
    } else {
      for (let i = 0; i < vCount; i++) {
        colors[i * 3] = r;
        colors[i * 3 + 1] = gr;
        colors[i * 3 + 2] = b;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return g;
}

function mergeStaticChildrenIntoContainer(
  container: THREE.Object3D,
  candidateMeshes: THREE.Mesh[],
  pieceCastsShadow: boolean,
  protectedGeos?: Set<THREE.BufferGeometry>,
  protectedMats?: Set<THREE.Material>
): void {
  if (candidateMeshes.length === 0) return;
  container.updateMatrixWorld(true);
  const invContainer = container.matrixWorld.clone().invert();
  const relMatrix = new THREE.Matrix4();

  interface MergeBucket {
    mat: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    isTransparentGlass: boolean;
    isPooledGlow: boolean;
    geos: THREE.BufferGeometry[];
  }
  const buckets = new Map<string, MergeBucket>();
  const matIds = new WeakMap<THREE.Material, number>();
  let nextMatId = 1;
  const getMatId = (m: THREE.Material) => {
    let id = matIds.get(m);
    if (!id) {
      id = nextMatId++;
      matIds.set(m, id);
    }
    return id;
  };

  const toDisposeGeos = new Set<THREE.BufferGeometry>();
  const toDisposeMats = new Set<THREE.Material>();

  for (let i = 0; i < candidateMeshes.length; i++) {
    const mesh = candidateMeshes[i];
    if (Array.isArray(mesh.material)) continue;
    const srcMat = mesh.material;
    if (!srcMat) continue;

    const isGlass = Boolean(mesh.userData?.isTransparentGlass || srcMat.userData?.isTransparentWindowMat);
    const isLanternGlow = Boolean(mesh.userData?.isLanternSource || srcMat.userData?.isPooledNightGlow);
    const isVfxMat = Boolean(mesh.userData?.isLanternHalo || srcMat.userData?.isStylizedVfxMaterial);
    const bakeVC = !isGlass && !isLanternGlow && !isVfxMat && isBakeableToVertexColor(srcMat);
    const targetMat: THREE.Material = bakeVC
      ? getSharedTexturedVertexColorMaterialFor(srcMat)
      : srcMat;
    const castShadow = pieceCastsShadow && !isGlass && !isLanternGlow && !isVfxMat && !srcMat.transparent;
    const receiveShadow = !isGlass && !isLanternGlow && !isVfxMat;
    const renderOrder = isGlass ? 4 : mesh.renderOrder || 0;

    relMatrix.multiplyMatrices(invContainer, mesh.matrixWorld);
    const prepared = prepareGeoForMerge(
      mesh.geometry,
      relMatrix,
      bakeVC ? srcMat.color : null,
      bakeVC ? srcMat.vertexColors : false
    );
    if (!prepared) continue;

    const bKey = `${getMatId(targetMat)}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}|${renderOrder}`;
    let bucket = buckets.get(bKey);
    if (!bucket) {
      bucket = {
        mat: targetMat,
        castShadow,
        receiveShadow,
        renderOrder,
        isTransparentGlass: isGlass,
        isPooledGlow: isLanternGlow,
        geos: [],
      };
      buckets.set(bKey, bucket);
    }
    bucket.geos.push(prepared);
    if (!protectedGeos?.has(mesh.geometry)) {
      toDisposeGeos.add(mesh.geometry);
    }
    if (bakeVC && !srcMat.userData?.isSharedPooledMaterial && !protectedMats?.has(srcMat)) {
      toDisposeMats.add(srcMat);
    }
    mesh.parent?.remove(mesh);
  }

  buckets.forEach((bucket) => {
    if (bucket.geos.length === 0) return;
    const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (bucket.geos.length > 1) {
      for (let i = 0; i < bucket.geos.length; i++) bucket.geos[i].dispose();
    }
    if (!merged) return;
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const outMesh = new THREE.Mesh(merged, bucket.mat);
    outMesh.castShadow = bucket.castShadow;
    outMesh.receiveShadow = bucket.receiveShadow;
    outMesh.renderOrder = bucket.renderOrder;
    if (bucket.isTransparentGlass) outMesh.userData.isTransparentGlass = true;
    if (bucket.isPooledGlow) outMesh.userData.cottageGlowMesh = true;
    container.add(outMesh);
  });

  toDisposeGeos.forEach((g) => g.dispose());
  toDisposeMats.forEach((m) => m.dispose());
}

/**
 * Merges static sub-meshes inside a freshly built cottage/village piece down to 1-4 draw calls
 * while preserving every animated pivot (doors, shutters, waterwheel, bellows, hearths, sway flora),
 * baking lantern PointLight offsets, and disabling shadow-casting on flat ground/glass/glow parts.
 */
function optimizeBuiltPieceGroup(group: THREE.Group, piece: PlayerBuiltPiece): void {
  const pieceCastsShadow = !NO_CAST_SHADOW_PIECES.has(piece.pieceId);
  group.updateMatrixWorld(true);

  // 1. Bake lantern local offsets BEFORE merging so dynamic PointLights stay 100% accurate
  const bakedLanternOffsets: THREE.Vector3[] = [];
  group.traverse((child) => {
    if (child.userData?.isLanternSource) {
      const worldPos = new THREE.Vector3().setFromMatrixPosition(child.matrixWorld);
      bakedLanternOffsets.push(worldPos);
    }
  });
  if (bakedLanternOffsets.length > 0) {
    group.userData.bakedLanternOffsets = bakedLanternOffsets;
  }

  // 2. Collect protected animated roots (never merged into root group)
  const protectedRoots = new Set<THREE.Object3D>();
  const dc = group.userData.doorControl as DoorAnimationControl | undefined;
  if (dc) {
    if (dc.pivotLeft) protectedRoots.add(dc.pivotLeft);
    if (dc.pivotRight) protectedRoots.add(dc.pivotRight);
    if (dc.slidingLeaf) protectedRoots.add(dc.slidingLeaf);
  }
  if (group.userData.hearthFireGroup) protectedRoots.add(group.userData.hearthFireGroup as THREE.Object3D);
  if (group.userData.spinningWaterwheel) protectedRoots.add(group.userData.spinningWaterwheel as THREE.Object3D);
  if (group.userData.bellowsPivot) protectedRoots.add(group.userData.bellowsPivot as THREE.Object3D);
  if (group.userData.fountainStream) protectedRoots.add(group.userData.fountainStream as THREE.Object3D);

  const swayRoots: THREE.Object3D[] = [];
  group.traverse((child) => {
    if (child === group) return;
    if (child.userData?.breezeSway) {
      protectedRoots.add(child);
      swayRoots.push(child);
    }
    if (child.userData?.isStylizedVfx) {
      protectedRoots.add(child);
    }
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && mesh.userData?.cottageGlowMesh) {
      const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!mat?.userData?.isPooledNightGlow) {
        protectedRoots.add(mesh);
      }
    }
  });

  const isInsideProtected = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== group) {
      if (protectedRoots.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  // 3. Optimize flora inside each breezeSway group into 1-2 vertex-colored meshes
  for (let si = 0; si < swayRoots.length; si++) {
    const sRoot = swayRoots[si];
    const swayMeshes: THREE.Mesh[] = [];
    sRoot.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh && !Array.isArray(m.material)) {
        swayMeshes.push(m);
      }
    });
    if (swayMeshes.length > 1) {
      mergeStaticChildrenIntoContainer(sRoot, swayMeshes, false);
    } else if (swayMeshes.length === 1) {
      swayMeshes[0].castShadow = false;
      swayMeshes[0].receiveShadow = true;
    }
  }

  // 3b. Merge static sub-meshes inside rigid animated pivots (shutters, doors, gates, waterwheels, bellows)
  // while keeping each pivot's rotation origin intact (slashing PlayerVillageDynamic draw/shadow calls 4x-6x!)
  const isShutterPiece = Boolean(group.userData?.isWindowShutter);
  const rigidPivots: { root: THREE.Object3D; castShadow: boolean }[] = [];
  if (dc?.pivotLeft) rigidPivots.push({ root: dc.pivotLeft, castShadow: pieceCastsShadow && !isShutterPiece });
  if (dc?.pivotRight) rigidPivots.push({ root: dc.pivotRight, castShadow: pieceCastsShadow && !isShutterPiece });
  if (dc?.slidingLeaf) rigidPivots.push({ root: dc.slidingLeaf, castShadow: pieceCastsShadow && !isShutterPiece });
  if (group.userData.spinningWaterwheel) {
    rigidPivots.push({ root: group.userData.spinningWaterwheel as THREE.Object3D, castShadow: pieceCastsShadow });
  }
  if (group.userData.bellowsPivot) {
    rigidPivots.push({ root: group.userData.bellowsPivot as THREE.Object3D, castShadow: false });
  }
  for (let pi = 0; pi < rigidPivots.length; pi++) {
    const { root: pRoot, castShadow: pShadow } = rigidPivots[pi];
    const pMeshes: THREE.Mesh[] = [];
    pRoot.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh && !Array.isArray(m.material)) {
        pMeshes.push(m);
      }
    });
    if (pMeshes.length > 0) {
      mergeStaticChildrenIntoContainer(pRoot, pMeshes, pShadow);
      for (let ci = pRoot.children.length - 1; ci >= 0; ci--) {
        const ch = pRoot.children[ci];
        if (!(ch as THREE.Mesh).isMesh && ch.children.length === 0) {
          pRoot.remove(ch);
        }
      }
    }
  }

  // 4. Collect all static (non-protected) meshes in the piece and merge by material
  const staticMeshes: THREE.Mesh[] = [];
  const protectedGeos = new Set<THREE.BufferGeometry>();
  const protectedMats = new Set<THREE.Material>();
  group.traverse((child) => {
    const m = child as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    if (isInsideProtected(m)) {
      protectedGeos.add(m.geometry);
      protectedMats.add(m.material);
      const isRigidPivot = rigidPivots.some((rp) => {
        let cur: THREE.Object3D | null = m;
        while (cur && cur !== group) {
          if (cur === rp.root) return true;
          cur = cur.parent;
        }
        return false;
      });
      if (!isRigidPivot) {
        const mat = m.material;
        const isGlass = Boolean(m.userData?.isTransparentGlass || mat?.userData?.isTransparentWindowMat);
        const isGlow = Boolean(m.userData?.cottageGlowMesh || m.userData?.isLanternSource || m.userData?.isStylizedVfx || mat?.userData?.isStylizedVfxMaterial);
        const isSwayChild = swayRoots.some((sr) => {
          let cur: THREE.Object3D | null = m;
          while (cur && cur !== group) {
            if (cur === sr) return true;
            cur = cur.parent;
          }
          return false;
        });
        m.castShadow = pieceCastsShadow && !isSwayChild && !isGlass && !isGlow && !mat.transparent;
        m.receiveShadow = !isGlass && !isGlow;
      }
      return;
    }
    staticMeshes.push(m);
  });

  if (staticMeshes.length > 0) {
    mergeStaticChildrenIntoContainer(group, staticMeshes, pieceCastsShadow, protectedGeos, protectedMats);
  }

  // 5. Prune empty non-protected wrapper Groups left behind after extracting meshes
  const pruneEmpty = (node: THREE.Object3D) => {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const ch = node.children[i];
      if (protectedRoots.has(ch)) continue;
      if (!(ch as THREE.Mesh).isMesh) {
        pruneEmpty(ch);
        if (ch.children.length === 0) {
          node.remove(ch);
        }
      }
    }
  };
  pruneEmpty(group);
}

/**
 * Samples walkable floor/step surface Y for any player-built cottage piece.
 */
export function samplePlayerPieceSurfaceY(
  piece: PlayerBuiltPiece,
  actorX: number,
  actorZ: number,
  actorY: number
): number | null {
  const def = COTTAGE_PIECE_BY_ID[piece.pieceId];
  if (!def || !def.walkableHeight) return null;

  const s = Math.max(0.4, piece.scale || 1);
  const [wx, wy, wz] = piece.worldPos;
  const effW = piece.customDimensions?.width ?? def.footprint[0];
  const effD = piece.customDimensions?.length ?? def.footprint[2];
  const dx = actorX - wx;
  const dz = actorZ - wz;
  // Fast 2D broad-phase rejection BEFORE trig (skips 99% of pieces in O(1))
  const broadR = (effW + effD) * 0.56 * s + (piece.pieceId === 'blacksmithPlatform' ? 1.5 * s : 0.35);
  if (dx > broadR || dx < -broadR || dz > broadR || dz < -broadR) return null;

  const yaw = (piece.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const halfW = effW * 0.52 * s;
  const halfD = effD * 0.52 * s;

  if (piece.pieceId === 'blacksmithPlatform') {
    const deckHalfW = 2.75 * s;
    const deckHalfD = 2.35 * s;
    const stairOutD = 1.2 * s;
    if (Math.abs(lx) > deckHalfW || lz < -deckHalfD || lz > deckHalfD + stairOutD) return null;
    if (lz > deckHalfD && Math.abs(lx) <= 1.32 * s) {
      const t = THREE.MathUtils.clamp((deckHalfD + stairOutD - lz) / stairOutD, 0, 1);
      const stairY = wy + (0.08 + t * (def.walkableHeight - 0.08)) * s;
      return stairY <= actorY + 1.15 ? stairY : null;
    }
    if (Math.abs(lz) <= deckHalfD) {
      const topY = wy + def.walkableHeight * s;
      return topY <= actorY + 1.15 ? topY : null;
    }
    return null;
  }

  if (Math.abs(lx) > halfW || Math.abs(lz) > halfD) return null;

  if (piece.pieceId === 'coveredWoodBridge') {
    const tNorm = THREE.MathUtils.clamp(lz / Math.max(0.1, effD * 0.5 * s), -1, 1);
    const camberY = Math.cos(tNorm * Math.PI * 0.5) * 0.44;
    const bridgeTopY = wy + (def.walkableHeight + camberY) * s;
    return bridgeTopY <= actorY + 0.88 ? bridgeTopY : null;
  }

  if (piece.pieceId === 'ropeSlatBridge') {
    const tNorm = THREE.MathUtils.clamp(lz / Math.max(0.1, effD * 0.5 * s), -1, 1);
    const sag = Math.min(1.85, Math.max(0.32, effD * 0.055));
    const sagY = -sag * (1 - tNorm * tNorm);
    const bridgeTopY = wy + (def.walkableHeight + sagY) * s;
    return bridgeTopY <= actorY + 1.15 ? bridgeTopY : null;
  }

  if (piece.pieceId === 'stoneArchBridge') {
    const tNorm = THREE.MathUtils.clamp(lz / Math.max(0.1, effD * 0.5 * s), -1, 1);
    const archRise = Math.min(1.05, Math.max(0.45, effD * 0.052));
    const camberY = Math.cos(tNorm * Math.PI * 0.5) * archRise;
    const bridgeTopY = wy + (def.walkableHeight + camberY) * s;
    return bridgeTopY <= actorY + 0.95 ? bridgeTopY : null;
  }

  if (piece.pieceId === 'timberFootbridge') {
    const tNorm = THREE.MathUtils.clamp(lz / Math.max(0.1, effD * 0.5 * s), -1, 1);
    const camberY = Math.cos(tNorm * Math.PI * 0.5) * 0.36;
    const bridgeTopY = wy + (def.walkableHeight + camberY) * s;
    return bridgeTopY <= actorY + 0.92 ? bridgeTopY : null;
  }

  if (piece.pieceId === 'logCrossingBridge') {
    const bridgeTopY = wy + def.walkableHeight * s;
    return bridgeTopY <= actorY + 0.92 ? bridgeTopY : null;
  }

  if (piece.pieceId === 'stonePorchSteps') {
    const t = THREE.MathUtils.clamp((halfD - lz) / Math.max(0.05, halfD * 2), 0, 1);
    const stepY = wy + (0.08 + t * def.walkableHeight) * s;
    return stepY <= actorY + 1.05 ? stepY : null;
  }

  const topY = wy + def.walkableHeight * s;
  return topY <= actorY + 1.0 ? topY : null;
}

/**
 * Resolves horizontal player collision against solid player-built walls, turrets,
 * picket fences, and closed doors/gates (automatically allowing pass-through when open!).
 */
export function resolvePlayerPiecesCollision(
  pieces: PlayerBuiltPiece[],
  x: number,
  z: number,
  y: number,
  radius: number,
  openedIds: Set<string>
): [number, number] {
  let outX = x;
  let outZ = z;

  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    const def = COTTAGE_PIECE_BY_ID[p.pieceId];
    if (!def || !def.isSolid) continue;
    // Skip roof or wall accents above hero head
    const [wx, wy, wz] = p.worldPos;
    const s = Math.max(0.4, p.scale || 1);
    const effHeight = p.customDimensions?.height ?? def.footprint[1];
    const topY = wy + effHeight * s;
    if (y > topY - 0.15 || y + 1.55 < wy) continue;

    // Fast 2D broad-phase rejection BEFORE trig
    const effW = p.customDimensions?.width ?? def.footprint[0];
    const effD = p.customDimensions?.length ?? def.footprint[2];
    const broadR = (effW + effD) * 0.58 * s + radius + 0.6;
    const dx = outX - wx;
    const dz = outZ - wz;
    if (dx > broadR || dx < -broadR || dz > broadR || dz < -broadR) continue;

    // Open doorways & garden gates only collide with their left/right frame piers, not the clear center!
    const isOpenDoor = Boolean(def.isDoor && openedIds.has(p.id));

    const yaw = (p.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;

    if (
      p.pieceId === 'cottageTurret' ||
      p.pieceId === 'stoneWell' ||
      p.pieceId === 'townSquareFountain' ||
      p.pieceId === 'greatVillageOak' ||
      p.pieceId === 'grainSilo'
    ) {
      const baseDiam =
        p.pieceId === 'greatVillageOak'
          ? 1.75
          : p.pieceId === 'townSquareFountain'
            ? 3.75
            : p.pieceId === 'grainSilo'
              ? 3.25
              : (p.customDimensions?.width ?? def.footprint[0]);
      const rSolid = (baseDiam * 0.5) * s + radius;
      const distSq = lx * lx + lz * lz;
      if (distSq < rSolid * rSolid && distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = rSolid - dist;
        const nlx = lx + (lx / dist) * push;
        const nlz = lz + (lz / dist) * push;
        outX = wx + nlx * cos + nlz * sin;
        outZ = wz - nlx * sin + nlz * cos;
      }
      continue;
    }

    // Pass-through architectural openings: bridge deck, entrance archway, raised blacksmith deck
    if (p.pieceId === 'villageEntranceArch') {
      for (const px of [-2.45 * s, 2.45 * s]) {
        const rPost = 0.36 * s + radius;
        const pdx = lx - px;
        const distSq = pdx * pdx + lz * lz;
        if (distSq < rPost * rPost && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = rPost - dist;
          const nlx = lx + (pdx / dist) * push;
          const nlz = lz + (lz / dist) * push;
          outX = wx + nlx * cos + nlz * sin;
          outZ = wz - nlx * sin + nlz * cos;
        }
      }
      continue;
    }

    if (
      p.pieceId === 'coveredWoodBridge' ||
      p.pieceId === 'ropeSlatBridge' ||
      p.pieceId === 'stoneArchBridge' ||
      p.pieceId === 'timberFootbridge' ||
      p.pieceId === 'logCrossingBridge'
    ) {
      // Allow swimming, walking, or passing underneath any bridge deck unimpeded by side rails/parapets
      const deckY = wy + (def.walkableHeight ?? 0.36) * s;
      const underMargin = p.pieceId === 'ropeSlatBridge' ? 2.1 : 0.55;
      if (y < deckY - underMargin) {
        continue;
      }
      const bridgeW = (p.customDimensions?.width ?? def.footprint[0]) * s;
      const bridgeL = (p.customDimensions?.length ?? def.footprint[2]) * s;
      const postX = bridgeW * 0.5 - 0.18 * s;
      const halfL = bridgeL * 0.5 + 0.15 * s;
      if (Math.abs(lz) <= halfL) {
        const railR = 0.2 * s + radius;
        const railSides = p.pieceId === 'logCrossingBridge' ? [postX] : [-postX, postX];
        for (const rx of railSides) {
          const pdx = lx - rx;
          if (Math.abs(pdx) < railR) {
            const nlx = rx + (pdx >= 0 ? 1 : -1) * railR;
            outX = wx + nlx * cos + lz * sin;
            outZ = wz - nlx * sin + lz * cos;
          }
        }
      }
      continue;
    }

    if (p.pieceId === 'blacksmithPlatform') {
      // Allow climbing front stairs and walking freely across platform; only collide with oak shelter posts
      const postCoords: [number, number][] = [
        [-2.42 * s, 2.02 * s],
        [2.42 * s, 2.02 * s],
        [-2.42 * s, 0],
        [2.42 * s, 0],
        [-2.42 * s, -2.02 * s],
        [2.42 * s, -2.02 * s],
      ];
      const rPost = 0.22 * s + radius;
      let nlx = lx;
      let nlz = lz;
      for (const [px, pz] of postCoords) {
        const pdx = nlx - px;
        const pdz = nlz - pz;
        const distSq = pdx * pdx + pdz * pdz;
        if (distSq < rPost * rPost && distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = rPost - dist;
          nlx += (pdx / dist) * push;
          nlz += (pdz / dist) * push;
        }
      }
      outX = wx + nlx * cos + nlz * sin;
      outZ = wz - nlx * sin + nlz * cos;
      continue;
    }

    const halfW = (p.customDimensions?.width ?? def.footprint[0]) * 0.5 * s;
    const halfD = Math.max(0.18, (p.customDimensions?.length ?? def.footprint[2]) * 0.5) * s;

    if (isOpenDoor) {
      // Clear center passage width when door or gate is open
      const clearHalf = (p.pieceId === 'rusticTimberGate' ? 0.92 : p.pieceId === 'picketGardenGate' ? 0.58 : 0.6) * s;
      if (Math.abs(lx) < clearHalf - radius * 0.35) {
        continue;
      }
    }

    const clampX = THREE.MathUtils.clamp(lx, -halfW, halfW);
    const clampZ = THREE.MathUtils.clamp(lz, -halfD, halfD);
    const diffX = lx - clampX;
    const diffZ = lz - clampZ;
    const distSq = diffX * diffX + diffZ * diffZ;

    if (distSq < radius * radius) {
      let nlx = lx;
      let nlz = lz;
      if (distSq > 1e-6) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        nlx += (diffX / dist) * push;
        nlz += (diffZ / dist) * push;
      } else {
        // Inside AABB: push out along shortest axis
        const penX = halfW + radius - Math.abs(lx);
        const penZ = halfD + radius - Math.abs(lz);
        if (penX < penZ) {
          nlx = (lx >= 0 ? 1 : -1) * (halfW + radius);
        } else {
          nlz = (lz >= 0 ? 1 : -1) * (halfD + radius);
        }
      }
      outX = wx + nlx * cos + nlz * sin;
      outZ = wz - nlx * sin + nlz * cos;
    }
  }

  return [outX, outZ];
}
