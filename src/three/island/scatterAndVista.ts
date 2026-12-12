import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  attribute,
  clamp,
  cos,
  float,
  length,
  max,
  min,
  mix,
  normalView,
  normalWorld,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  vec3,
  vec4,
} from 'three/tsl';
import {
  applyBotwStyleToObject,
  getSharedBotwUniforms,
} from '../rendering/botwStyleUtils';
import { isIOSDevice } from '../rendering/webglUtils';
import {
  createCurvedLeafGeometry,
  getFallingLeafSpriteTexture,
  getSnowflakeSpriteTexture,
} from '../world/snowWeatherSystem';
import {
  buildBatchedGeometryInstances,
  createScatterBatchMaterialInstance,
  normalizeGeometryForBatch,
  type BatchEntryRef,
  type BatchInstanceSpec,
} from '../foliage/batchedScatterBuilder';
import {
  buildBushByPresetKey,
  buildBushGroupFromRecipe,
} from '../foliage/bushMakerBuilder';
import {
  getBiome,
} from '../../data/registries';
import type {
  CustomAssetMeta,
  GameLevel,
  RockPatternKind,
  RockShapeKind,
  RockSizeClass,
  ScatterItem,
  SceneryTextureSlot,
  StylizedCanopyConfig,
  TerrainData,
  VistaPresetId,
  VisualStyleId,
} from '../../types/maker';
import {
  sampleWorldMapAtWorld,
} from '../../utils/world/worldMap';
import {
  applySeamlessBoxUVs,
  applySurfaceTextureToMaterial,
} from '../rendering/customTextureManager';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  evaluateVistaHeight,
  getTerrainRadius,
  IslandTerrain,
  sampleTerrainHeight,
} from '../../utils/terrain';
import {
  instantiateCustomModel,
} from '../rendering/gltfAssetManager';
import {
  getTerrainTextureAtlas,
} from '../rendering/proceduralTextures';
import {
  createBroadleafPlantGeometry,
  createCurvedGrassTuftGeometries,
  createDetailedPineTierGeometry,
  createFernRosetteGeometry,
  createStemmedPinnateFernGeometry,
  getPinnateFernFrondTexture,
  createMushroomClusterGeometries,
  createOrganicTrunkGeometry,
  createSculptedCanopyLobeGeometry,
  createShrubBerryClusterGeometry,
  buildBotanicalFlowerClusterGeometry,
  buildBotanicalBerryClusterGeometry,
} from '../foliage/treeGeometry';
import {
  buildSculptedRockGeometry,
  getOrCreateRockPatternTexture,
  inferRockSizeClass,
} from '../world/rockBuilder';
import {
  buildBotanicalPresetDocByKey,
} from '../foliage/plantMakerBuilder';
import {
  buildObjectMakerSceneGroup,
} from '../rendering/objectMakerBuilder';
import {
  buildProceduralCanopyForest,
  buildSingleCanopyTreeGroup,
  type CanopyPuffTransform,
} from '../foliage/canopyClusterBuilder';
import {
  buildVistaRockFlatCardInstancedMesh,
  buildVistaTreeSpeciesInstancedGroup,
} from '../foliage/vistaTreeBatcher';
import {
  resolveEffectiveVistaTreeConfig,
} from '../../utils/vaults/defaultTreeStyles';
import {
  createDefaultSpeciesConfig,
  mergeTreeMossOverride,
  resolveSpeciesConfig,
} from '../../data/canopyEnginePresets';
import {
  runDeferredSteps,
  type DeferredStep,
} from '../../utils/runtime/deferredLoader';
import type { ChoppableTreeHandle, HarvestableScatterHandle, WorldMapRenderContext } from './types';
import { hydrateCustomScatterListAsync } from './indoorScenes';

export function createFacetedRockGeometry(
  radius: number,
  sx = 1.2,
  sy = 0.82,
  sz = 1.05,
  seed = 7
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.max(0.0001, Math.hypot(x, y, z));
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    // Continuous multi-frequency directional carving so facets curve organically around the rock
    const w1 = Math.sin(nx * 2.9 + seed * 1.1) * Math.cos(nz * 2.7 - seed * 0.6) * 0.14;
    const w2 = Math.cos(ny * 3.8 + nx * 2.2 + seed * 0.4) * 0.08;
    const w3 = Math.sin((nx - nz) * 4.5 + ny * 3.1 + seed) * 0.045;
    const radial = 0.94 + w1 + w2 + w3;
    // Subtle flattened weathered shelf on top and broad seated base
    const curvedY =
      y > radius * 0.52
        ? radius * 0.54 + (y - radius * 0.52) * 0.42
        : y < -radius * 0.45
        ? -radius * 0.45 + (y + radius * 0.45) * 0.55
        : y;
    pos.setXYZ(i, x * sx * radial, curvedY * sy * (0.96 + w2 * 0.4), z * sz * radial);
  }
  geo.computeVertexNormals();
  applySeamlessBoxUVs(geo, 0.78);
  return geo;
}

// Gracefully curved, arching botanical reed blade
export function createCurvedReedBladeGeometry(
  baseWidth: number,
  height: number,
  archDist: number,
  rotY: number
): THREE.BufferGeometry {
  const segs = 5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = baseWidth * (1 - t * 0.88) * (0.82 + Math.sin(t * Math.PI) * 0.25);
    const y = -0.18 + t * height;
    const bend = t * t * archDist;
    const lx = bend;
    const lzL = -w * 0.5;
    const lzR = w * 0.5;
    const rxL = lx * c - lzL * s;
    const rzL = lx * s + lzL * c;
    const rxR = lx * c - lzR * s;
    const rzR = lx * s + lzR * c;
    positions.push(rxL, y, rzL, rxR, y, rzR);
    uvs.push(0, t, 1, t);
    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Detailed multi-petal sculpted 3D wildflower (curved stem, 2 arched leaves, 6 individual cupped petals, domed pollen cushion)
export function createDetailedWildflowerGeometries(): {
  stemGeo: THREE.BufferGeometry;
  leafGeo: THREE.BufferGeometry;
  petalGeo: THREE.BufferGeometry;
  centerGeo: THREE.BufferGeometry;
} {
  // 1. Gently arched slender tapered stem
  const stemGeo = new THREE.CylinderGeometry(0.018, 0.032, 0.56, 7, 5);
  stemGeo.translate(0, 0.16, 0);
  const sPos = stemGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const y = sPos.getY(i);
    const t = Math.max(0, (y + 0.12) / 0.56);
    sPos.setX(i, sPos.getX(i) + Math.sin(t * Math.PI * 0.65) * 0.045);
  }
  stemGeo.computeVertexNormals();

  // 2. Pair of gracefully arched, pointed cupped basal leaves
  const leafPositions: number[] = [];
  const leafUvs: number[] = [];
  const leafIndices: number[] = [];
  const addArchedLeaf = (yaw: number, len: number, maxW: number, rise: number, yStart: number) => {
    const segs = 4;
    const baseVert = leafPositions.length / 3;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const dist = t * len;
      const y = yStart + Math.sin(t * Math.PI * 0.72) * rise - t * t * rise * 0.35;
      const halfW = Math.sin(Math.pow(t, 0.72) * Math.PI) * maxW;
      const cup = halfW * 0.28;
      // Left edge, center mid-rib, right edge for genuine 3D V-cupped botanical leaf
      const pts: [number, number, number][] = [
        [dist, y + cup, -halfW],
        [dist, y, 0],
        [dist, y + cup, halfW],
      ];
      for (let k = 0; k < 3; k++) {
        const [lx, ly, lz] = pts[k];
        leafPositions.push(lx * cy - lz * sy, ly, lx * sy + lz * cy);
        leafUvs.push(k * 0.5, t);
      }
      if (i < segs) {
        const r0 = baseVert + i * 3;
        const r1 = baseVert + (i + 1) * 3;
        leafIndices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
        leafIndices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
      }
    }
  };
  addArchedLeaf(0.25, 0.28, 0.068, 0.14, 0.04);
  addArchedLeaf(3.25, 0.24, 0.06, 0.12, 0.08);
  const leafGeo = new THREE.BufferGeometry();
  leafGeo.setAttribute('position', new THREE.Float32BufferAttribute(leafPositions, 3));
  leafGeo.setAttribute('uv', new THREE.Float32BufferAttribute(leafUvs, 2));
  leafGeo.setIndex(leafIndices);
  leafGeo.computeVertexNormals();

  // 3. Six individual cupped, overlapping 3D blossom petals around the flower crown
  const petalPositions: number[] = [];
  const petalUvs: number[] = [];
  const petalIndices: number[] = [];
  const petalCount = 6;
  const crownX = 0.042;
  const crownY = 0.43;

  for (let p = 0; p < petalCount; p++) {
    const yaw = (p / petalCount) * Math.PI * 2;
    const altLift = (p % 2 === 0 ? 0.014 : -0.004);
    const petalLen = 0.215;
    const maxHalfW = 0.078;
    const segs = 4;
    const baseVert = petalPositions.length / 3;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const dist = 0.032 + t * petalLen;
      // Softly cupped upward bell curve with delicate tip flare
      const y = crownY + altLift + Math.sin(t * Math.PI * 0.78) * 0.052 + t * 0.018;
      // Rounded obovate petal silhouette (narrow claw -> broad rounded blade -> soft tip)
      const shapeW = Math.sin(Math.pow(t, 0.62) * Math.PI) * (0.65 + 0.35 * Math.sin(t * Math.PI));
      const halfW = Math.max(0.004, shapeW * maxHalfW);
      const cupLift = halfW * 0.34;
      const pts: [number, number, number][] = [
        [dist, y + cupLift, -halfW],
        [dist, y, 0],
        [dist, y + cupLift, halfW],
      ];
      for (let k = 0; k < 3; k++) {
        const [lx, ly, lz] = pts[k];
        petalPositions.push(crownX + lx * cy - lz * sy, ly, lx * sy + lz * cy);
        petalUvs.push(k * 0.5, t);
      }
      if (i < segs) {
        const r0 = baseVert + i * 3;
        const r1 = baseVert + (i + 1) * 3;
        petalIndices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
        petalIndices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
      }
    }
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.Float32BufferAttribute(petalPositions, 3));
  petalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(petalUvs, 2));
  petalGeo.setIndex(petalIndices);
  petalGeo.computeVertexNormals();

  // 4. Rounded golden pollen cushion
  const centerGeo = new THREE.SphereGeometry(0.064, 10, 7);
  centerGeo.scale(1, 0.58, 1);
  centerGeo.translate(crownX, crownY + 0.025, 0);

  return { stemGeo, leafGeo, petalGeo, centerGeo };
}

/**
 * Builds an atmospheric gnarled swamp dead tree (`barkGeo`) with crooked reaching boughs
 * and delicate pendulous hanging Spanish moss curtains (`mossGeo`).
 */
export function createDeadSwampTreeGeometries(variantSeed = 1): {
  barkGeo: THREE.BufferGeometry;
  mossGeo: THREE.BufferGeometry;
} {
  const dir = variantSeed % 2 === 0 ? 1 : -1;
  const branchSpecs = [
    { startY: 3.35, length: 2.35, rBottom: 0.16, rTop: 0.045, tilt: 0.86, yaw: 0.4 * dir, bend: 0.24 },
    { startY: 3.75, length: 2.15, rBottom: 0.14, rTop: 0.038, tilt: 0.92, yaw: 2.35 * dir, bend: 0.22 },
    { startY: 4.05, length: 1.95, rBottom: 0.125, rTop: 0.034, tilt: 0.78, yaw: -1.75 * dir, bend: 0.19 },
    { startY: 4.45, length: 1.75, rBottom: 0.105, rTop: 0.026, tilt: 0.68, yaw: 3.75 * dir, bend: 0.17 },
    { startY: 4.75, length: 1.45, rBottom: 0.085, rTop: 0.02, tilt: 0.48, yaw: -0.65 * dir, bend: 0.14 },
  ];

  const mainTrunk = createOrganicTrunkGeometry({
    rTop: 0.075,
    rBottom: 0.56,
    height: 5.35,
    yOffset: -0.5,
    radialSegs: 13,
    heightSegs: 10,
    rootCount: 6,
    rootFlare: 0.72,
    curveX: 0.36 * dir,
    curveZ: -0.22 * dir,
    barkFlute: 0.11,
    uvScaleU: 2.1,
    uvScaleV: 2.6,
    branches: branchSpecs,
  });

  const barkParts: THREE.BufferGeometry[] = [mainTrunk];
  const mossAnchors: { x: number; y: number; z: number; yaw: number; len: number; width: number }[] = [];

  // Build tapering forked twig limbs & collect realistic Spanish moss drape anchors along each bough
  for (let bIdx = 0; bIdx < branchSpecs.length; bIdx++) {
    const b = branchSpecs[bIdx];
    const startH = b.startY - 0.5;
    const bx0 = Math.sin((b.startY / 5.35) * Math.PI * 0.95) * (0.36 * dir);
    const bz0 = Math.sin((b.startY / 5.35) * Math.PI * 1.15 + 0.6) * (-0.22 * dir);

    const sinTilt = Math.sin(b.tilt);
    const cosTilt = Math.cos(b.tilt);
    const cosYaw = Math.cos(b.yaw);
    const sinYaw = Math.sin(b.yaw);

    const pointAlongBranch = (frac: number) => {
      const lx = b.length * frac * sinTilt;
      const ly = b.length * frac * cosTilt + Math.sin(frac * Math.PI) * b.bend * 0.65;
      return {
        x: bx0 + lx * cosYaw,
        y: startH + ly,
        z: bz0 - lx * sinYaw,
      };
    };

    const pMid = pointAlongBranch(0.56);
    const pTip = pointAlongBranch(0.92);
    mossAnchors.push({
      x: pMid.x,
      y: pMid.y - 0.04,
      z: pMid.z,
      yaw: b.yaw + 0.5,
      len: 1.35 + (bIdx % 3) * 0.38,
      width: 0.42 + (bIdx % 2) * 0.14,
    });
    mossAnchors.push({
      x: pTip.x,
      y: pTip.y - 0.03,
      z: pTip.z,
      yaw: b.yaw - 0.9,
      len: 1.05 + ((bIdx + 1) % 3) * 0.32,
      width: 0.32 + (bIdx % 2) * 0.1,
    });

    // Crooked secondary sub-fork off mid-branch
    const forkLen = 1.05 + (bIdx % 2) * 0.25;
    const forkGeo = new THREE.CylinderGeometry(0.014, b.rBottom * 0.48, forkLen, 6, 4);
    const fPos = forkGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < fPos.count; vi++) {
      const fy = fPos.getY(vi) + forkLen * 0.5;
      const ft = fy / forkLen;
      fPos.setXYZ(
        vi,
        fPos.getX(vi) + Math.sin(ft * Math.PI) * 0.12 * dir,
        fy,
        fPos.getZ(vi) - ft * ft * 0.08
      );
    }
    forkGeo.rotateZ(-(b.tilt + 0.26));
    forkGeo.rotateY(b.yaw + (bIdx % 2 === 0 ? 0.65 : -0.62));
    forkGeo.translate(pMid.x, pMid.y, pMid.z);
    forkGeo.computeVertexNormals();
    barkParts.push(forkGeo);
  }

  const normalizedBark = barkParts.map((g) => (g.index ? g.toNonIndexed() : g));
  const barkGeo = mergeGeometries(normalizedBark, false) ?? mainTrunk;
  for (const g of normalizedBark) {
    if (g !== barkGeo) g.dispose();
  }
  barkGeo.computeVertexNormals();

  // Build layered pendulous Spanish moss curtains (crisscrossed organic frayed ribbons)
  const mossPositions: number[] = [];
  const mossUvs: number[] = [];
  const mossIndices: number[] = [];

  for (let aIdx = 0; aIdx < mossAnchors.length; aIdx++) {
    const anch = mossAnchors[aIdx];
    const planes = 2; // two crossed curved ribbons at 65° for volumetric silhouette from every view
    for (let p = 0; p < planes; p++) {
      const yaw = anch.yaw + p * 1.15;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const rows = 6;
      const cols = 4; // 5 vertices across with frayed wavy drop lengths per column
      const baseV = mossPositions.length / 3;

      for (let r = 0; r <= rows; r++) {
        const vt = r / rows;
        // Narrow collar where moss wraps branch -> swells gently -> tapers into ragged wisps at tips
        const widthEnv = Math.sin(Math.pow(vt, 0.55) * Math.PI * 0.92) * 0.85 + (1 - vt) * 0.25;
        const driftX = Math.sin(vt * 2.6 + aIdx + p) * 0.09;
        for (let c = 0; c <= cols; c++) {
          const ut = c / cols;
          const uCenter = ut - 0.5;
          // Distinct frayed strand lengths across the width so bottom edge looks wispy, never rectangular
          const strandScale = 0.62 + 0.38 * Math.abs(Math.sin(ut * Math.PI * 2.2 + aIdx * 1.7 + p));
          const dropY = vt * anch.len * strandScale;
          const lx = uCenter * anch.width * widthEnv;
          const lz = Math.cos(ut * Math.PI) * 0.045 + driftX;
          const wx = anch.x + lx * cy - lz * sy;
          const wy = anch.y - dropY;
          const wz = anch.z + lx * sy + lz * cy;
          mossPositions.push(wx, wy, wz);
          mossUvs.push(ut, 1 - vt);
        }
      }

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i0 = baseV + r * (cols + 1) + c;
          const i1 = i0 + 1;
          const i2 = i0 + (cols + 1);
          const i3 = i2 + 1;
          mossIndices.push(i0, i2, i1, i1, i2, i3);
        }
      }
    }
  }

  const mossGeo = new THREE.BufferGeometry();
  mossGeo.setAttribute('position', new THREE.Float32BufferAttribute(mossPositions, 3));
  mossGeo.setAttribute('uv', new THREE.Float32BufferAttribute(mossUvs, 2));
  mossGeo.setIndex(mossIndices);
  mossGeo.computeVertexNormals();

  return { barkGeo, mossGeo };
}

/**
 * Builds notched gently-cupped water-lily pads (single + twin cluster) and a delicate
 * multi-petal lotus blossom (outer cupped petals + golden stamen center).
 */
export function createLilypadGeometries(): {
  padSingleGeo: THREE.BufferGeometry;
  padTwinGeo: THREE.BufferGeometry;
  bloomPetalGeo: THREE.BufferGeometry;
  bloomCenterGeo: THREE.BufferGeometry;
} {
  const buildSinglePad = (radius: number, notchYaw: number, ox = 0, oz = 0, tiltX = 0): THREE.BufferGeometry => {
    const radialSegs = 22;
    const rings = 3;
    const notchHalf = 0.24; // ~27 deg V-notch
    const startAngle = notchYaw + notchHalf;
    const sweepAngle = Math.PI * 2 - notchHalf * 2;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // Center vertex slightly dimpled
    positions.push(ox, 0.008, oz);
    uvs.push(0.5, 0.5);

    for (let r = 1; r <= rings; r++) {
      const rt = r / rings;
      for (let s = 0; s <= radialSegs; s++) {
        const ang = startAngle + (s / radialSegs) * sweepAngle;
        const rimWave = 1 + Math.sin(ang * 5 + notchYaw) * 0.032 + Math.cos(ang * 9) * 0.018;
        const rr = radius * rt * rimWave;
        const lx = Math.cos(ang) * rr;
        const lz = Math.sin(ang) * rr;
        // Subtle radial leaf veins & curled water-kissed outer rim
        const vein = Math.sin((s / radialSegs) * Math.PI * 10) * 0.004 * rt;
        const rimCurl = Math.pow(rt, 3.2) * 0.024;
        const ly = 0.008 + rimCurl + vein + lz * tiltX;
        positions.push(ox + lx, ly, oz + lz);
        uvs.push(0.5 + (lx / (radius * 2)), 0.5 + (lz / (radius * 2)));
      }
    }

    const ringStride = radialSegs + 1;
    // Inner fan triangles
    for (let s = 0; s < radialSegs; s++) {
      indices.push(0, 1 + s + 1, 1 + s);
    }
    // Outer ring quads
    for (let r = 1; r < rings; r++) {
      const rowA = 1 + (r - 1) * ringStride;
      const rowB = 1 + r * ringStride;
      for (let s = 0; s < radialSegs; s++) {
        indices.push(rowA + s, rowA + s + 1, rowB + s, rowA + s + 1, rowB + s + 1, rowB + s);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  };

  const padSingleGeo = buildSinglePad(0.46, 0.45);
  const padA = buildSinglePad(0.42, 0.8, -0.14, -0.06, 0.02);
  const padB = buildSinglePad(0.28, -1.9, 0.34, 0.24, -0.015);
  const padTwinGeo =
    mergeGeometries([padA.toNonIndexed(), padB.toNonIndexed()], false) ?? buildSinglePad(0.44, 1.2);
  padA.dispose();
  padB.dispose();
  padTwinGeo.computeVertexNormals();

  // Multi-petal cupped lotus bloom
  const petalPositions: number[] = [];
  const petalUvs: number[] = [];
  const petalIndices: number[] = [];
  const addBloomTier = (count: number, len: number, maxW: number, lift: number, yawOffset: number) => {
    for (let p = 0; p < count; p++) {
      const yaw = yawOffset + (p / count) * Math.PI * 2;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const segs = 4;
      const baseV = petalPositions.length / 3;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const dist = 0.022 + t * len;
        const y = 0.028 + Math.pow(t, 1.25) * lift;
        const halfW = Math.max(0.003, Math.sin(Math.pow(t, 0.68) * Math.PI) * maxW);
        const cup = halfW * 0.45;
        const pts: [number, number, number][] = [
          [dist, y + cup, -halfW],
          [dist, y, 0],
          [dist, y + cup, halfW],
        ];
        for (let k = 0; k < 3; k++) {
          const [lx, ly, lz] = pts[k];
          petalPositions.push(-0.04 + lx * cy - lz * sy, ly, 0.02 + lx * sy + lz * cy);
          petalUvs.push(k * 0.5, t);
        }
        if (i < segs) {
          const r0 = baseV + i * 3;
          const r1 = baseV + (i + 1) * 3;
          petalIndices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
          petalIndices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
        }
      }
    }
  };
  addBloomTier(7, 0.165, 0.048, 0.068, 0.15);
  addBloomTier(5, 0.125, 0.036, 0.092, 0.62);
  const bloomPetalGeo = new THREE.BufferGeometry();
  bloomPetalGeo.setAttribute('position', new THREE.Float32BufferAttribute(petalPositions, 3));
  bloomPetalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(petalUvs, 2));
  bloomPetalGeo.setIndex(petalIndices);
  bloomPetalGeo.computeVertexNormals();

  const bloomCenterGeo = new THREE.SphereGeometry(0.042, 8, 6);
  bloomCenterGeo.scale(1, 0.65, 1);
  bloomCenterGeo.translate(-0.04, 0.062, 0.02);

  return { padSingleGeo, padTwinGeo, bloomPetalGeo, bloomCenterGeo };
}

export function createScatterBuildPlan(
  level: GameLevel,
  terrain: TerrainData,
  scatter: ScatterItem[],
  style: VisualStyleId,
  timeUniform: { value: number },
  windUniform: { value: number },
  customAssets: CustomAssetMeta[],
  instancedGroup: THREE.Group,
  _customScatterGroups: THREE.Group,
  choppableTrees: ChoppableTreeHandle[],
  harvestableScatter: HarvestableScatterHandle[],
  worldMapContext?: WorldMapRenderContext
) {
  const biome = getBiome(level.biome);
  const atlas = getTerrainTextureAtlas();

  const addBatchMeshes = (...meshes: THREE.Object3D[]) => {
    for (const m of meshes) {
      applyBotwStyleToObject(m, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
      instancedGroup.add(m);
    }
  };

  // Sample exact rendered terrain height using lowest footprint corner so nothing floats on slopes/cliffs
  const groundAt = (x: number, z: number, footprintRadius = 0): { y: number; maxSlope: number } => {
    const center = sampleTerrainHeight(terrain, x, z);
    if (footprintRadius <= 0) return { y: center, maxSlope: 0 };
    const hN = sampleTerrainHeight(terrain, x, z - footprintRadius);
    const hS = sampleTerrainHeight(terrain, x, z + footprintRadius);
    const hE = sampleTerrainHeight(terrain, x + footprintRadius, z);
    const hW = sampleTerrainHeight(terrain, x - footprintRadius, z);
    const minH = Math.min(center, hN, hS, hE, hW);
    const maxH = Math.max(center, hN, hS, hE, hW);
    return { y: minH, maxSlope: maxH - minH };
  };

  // Compensate for steep slopes & coarse distant terrain LOD1/LOD2 triangle chord drop on mountain ridges
  const treeGroundAt = (x: number, z: number, itemSize = 1): number => {
    const center = sampleTerrainHeight(terrain, x, z);
    const rNear = Math.max(0.75, 0.55 * itemSize);
    const minNear = Math.min(
      center,
      sampleTerrainHeight(terrain, x, z - rNear),
      sampleTerrainHeight(terrain, x, z + rNear),
      sampleTerrainHeight(terrain, x + rNear, z),
      sampleTerrainHeight(terrain, x - rNear, z)
    );
    const rLod = 3.6;
    const hXp = sampleTerrainHeight(terrain, x + rLod, z);
    const hXn = sampleTerrainHeight(terrain, x - rLod, z);
    const hZp = sampleTerrainHeight(terrain, x, z + rLod);
    const hZn = sampleTerrainHeight(terrain, x, z - rLod);
    const convexSag = Math.max(0, center - (hXp + hXn) * 0.5, center - (hZp + hZn) * 0.5);
    const slopeDrop = Math.max(0, center - minNear);
    return minNear - Math.min(0.85, convexSag * 0.72 + slopeDrop * 0.2);
  };

  const pines: ScatterItem[] = [];
  const oaks: ScatterItem[] = [];
  const birches: ScatterItem[] = [];
  const stylizedCanopyTrees: { item: ScatterItem; y: number; config: NonNullable<GameLevel['canopyEngine']> }[] = [];
  const rocks: ScatterItem[] = [];
  const flowers: ScatterItem[] = [];
  const botanicalItems: ScatterItem[] = [];
  const bushes: ScatterItem[] = [];
  const berryBushes: ScatterItem[] = [];
  const ferns: ScatterItem[] = [];
  const stemmedFerns: ScatterItem[] = [];
  const broadleafs: ScatterItem[] = [];
  const mushrooms: ScatterItem[] = [];
  const reeds: ScatterItem[] = [];
  const cattails: ScatterItem[] = [];
  const deadTrees: ScatterItem[] = [];
  const lilypads: ScatterItem[] = [];
  const tallGrasses: ScatterItem[] = [];
  const customItems: ScatterItem[] = [];

  const canopyCfg = level.canopyEngine;
  const canopyActive = Boolean(canopyCfg?.enabled && canopyCfg.targetTrees !== 'placedOnly');
  const activeType = canopyCfg?.treeType ?? 'oak';
  const coniferProfile = canopyCfg ? resolveSpeciesConfig(canopyCfg, 'conifer') : null;
  const oakProfile = canopyCfg
    ? activeType === 'fantasy' || activeType === 'custom'
      ? canopyCfg
      : resolveSpeciesConfig(canopyCfg, 'oak')
    : null;
  const birchProfile = canopyCfg ? resolveSpeciesConfig(canopyCfg, 'birch') : null;

  const filterOtherLand =
    worldMapContext?.mode === 'land' &&
    Boolean(worldMapContext.worldMap) &&
    (worldMapContext.activeRegionCode ?? 0) > 0;
  const activeOriginX = worldMapContext?.activeRegionOrigin?.[0] ?? 0;
  const activeOriginZ = worldMapContext?.activeRegionOrigin?.[1] ?? 0;

  const isRpgJungle =
    level.rpgConfig?.scenario === 'jungleRuins' ||
    (level.gameplayMode === 'rpg' && level.biome === 'swamp');
  const isRpgInterior = Boolean(level.rpgConfig?.isInterior);

  // Deterministically pick ~30% of oak trees near town (or on standard maps), thinning distant outer forest fruit meshes so huge worlds stay fast
  const isOrchardOakIndex = (oakOrdinal: number, x = 0, z = 0, totalOaks = 0): boolean => {
    const m = ((oakOrdinal % 10) + 10) % 10;
    const isClassicOrchard = m === 0 || m === 3 || m === 7;
    if (totalOaks <= 240) return isClassicOrchard;
    if (Math.hypot(x, z) < 110) return isClassicOrchard;
    return ((oakOrdinal % 20) + 20) % 20 === 0;
  };
  let stylizedOakCount = 0;

  for (const item of scatter) {
    if (isRpgInterior && Math.hypot(item.x, item.z) < 34) {
      continue;
    }
    if (filterOtherLand && worldMapContext?.worldMap) {
      const wmSample = sampleWorldMapAtWorld(
        worldMapContext.worldMap,
        activeOriginX + item.x,
        activeOriginZ + item.z
      );
      if (wmSample.land === 1 && wmSample.regionCode !== worldMapContext.activeRegionCode) {
        continue;
      }
    }
    const { y } = groundAt(item.x, item.z);
    if (item.kind !== 'lilypad') {
      const minY =
        item.kind === 'rock' && item.rockClass === 'pebble'
          ? IslandTerrain.waterLevel - 1.38
          : item.kind === 'deadTree'
          ? IslandTerrain.waterLevel - 1.15
          : item.kind === 'reed' || item.kind === 'cattail' || item.kind === 'rock'
          ? IslandTerrain.waterLevel - 1.05
          : IslandTerrain.waterLevel + 0.15;
      if (y < minY) continue;
    }

    if (isRpgJungle && (item.kind === 'pine' || item.kind === 'birch')) {
      if (item.kind === 'pine') {
        ferns.push({ ...item, kind: 'fern', size: Math.min(1.65, item.size * 1.25) });
      } else {
        broadleafs.push({ ...item, kind: 'broadleaf', size: Math.min(1.65, item.size * 1.25) });
      }
      continue;
    }

    const q4 = (v: number) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 4) / 4;
    const applyTreeScatterOverrides = (
      cfg: StylizedCanopyConfig,
      scatterItem: ScatterItem
    ): StylizedCanopyConfig => {
      if (scatterItem.treeGnarl === undefined && scatterItem.treeRandomness === undefined) {
        return cfg;
      }
      const next = { ...cfg };
      if (scatterItem.treeGnarl !== undefined) {
        const g = q4(scatterItem.treeGnarl);
        if (g <= 0.05) {
          next.gnarlAmount = 0;
          next.trunkLean = 0.02;
          next.trunkBendStyle = 'straight';
          next.trunkVariety = Math.min(next.trunkVariety ?? 0.25, 0.12);
        } else {
          next.gnarlAmount = g;
          next.trunkLean = Math.max(next.trunkLean ?? 0.16, 0.12 + g * 0.45);
          next.trunkBendStyle =
            next.trunkBendStyle && next.trunkBendStyle !== 'straight'
              ? next.trunkBendStyle
              : 'auto';
        }
      }
      if (scatterItem.treeRandomness !== undefined) {
        const r = q4(scatterItem.treeRandomness);
        next.forestRandomness = r;
        next.trunkVariety = 0.06 + r * 0.64;
        next.heightVariation = 0.04 + r * 0.46;
        next.sizeVariation = 0.04 + r * 0.44;
        next.hueVariation = 0.03 + r * 0.36;
      }
      return next;
    };

    if (item.kind === 'pine' || item.kind === 'tree') {
      if (canopyActive && canopyCfg && (canopyCfg.targetTrees === 'all' || canopyCfg.targetTrees === 'matching')) {
        const groundY = treeGroundAt(item.x, item.z, item.size);
        const rawPineCfg =
          canopyCfg.targetTrees === 'matching' && coniferProfile ? coniferProfile : canopyCfg;
        const basePineCfg = rawPineCfg.fruitEnabled ? { ...rawPineCfg, fruitEnabled: false } : rawPineCfg;
        stylizedCanopyTrees.push({
          item,
          y: groundY,
          config: applyTreeScatterOverrides(
            mergeTreeMossOverride(basePineCfg, item.mossOverride),
            item
          ),
        });
      } else {
        pines.push(item);
      }
    } else if (item.kind === 'oak') {
      if (
        canopyActive &&
        canopyCfg &&
        (canopyCfg.targetTrees === 'matching' ||
          canopyCfg.targetTrees === 'broadleaf' ||
          canopyCfg.targetTrees === 'oak' ||
          canopyCfg.targetTrees === 'all')
      ) {
        const groundY = treeGroundAt(item.x, item.z, item.size);
        const rawOakCfg =
          canopyCfg.targetTrees === 'matching' && oakProfile ? oakProfile : canopyCfg;
        const effectiveOakCfg = rawOakCfg.fruitEnabled
          ? { ...rawOakCfg, fruitEnabled: false }
          : rawOakCfg;
        stylizedCanopyTrees.push({
          item,
          y: groundY,
          config: applyTreeScatterOverrides(
            mergeTreeMossOverride(effectiveOakCfg, item.mossOverride),
            item
          ),
        });
      } else {
        oaks.push(item);
      }
    } else if (item.kind === 'birch') {
      if (
        canopyActive &&
        canopyCfg &&
        (canopyCfg.targetTrees === 'matching' ||
          canopyCfg.targetTrees === 'broadleaf' ||
          canopyCfg.targetTrees === 'all')
      ) {
        const groundY = treeGroundAt(item.x, item.z, item.size);
        const rawBirchCfg =
          canopyCfg.targetTrees === 'matching' && birchProfile ? birchProfile : canopyCfg;
        const baseBirchCfg = rawBirchCfg.fruitEnabled ? { ...rawBirchCfg, fruitEnabled: false } : rawBirchCfg;
        stylizedCanopyTrees.push({
          item,
          y: groundY,
          config: applyTreeScatterOverrides(
            mergeTreeMossOverride(baseBirchCfg, item.mossOverride),
            item
          ),
        });
      } else {
        birches.push(item);
      }
    } else if (item.kind === 'rock') rocks.push(item);
    else if (item.kind === 'flower') {
      if (item.botanicalPresetId || item.customAssetId) {
        botanicalItems.push(item);
      } else {
        flowers.push(item);
      }
    } else if (item.kind === 'plant') {
      botanicalItems.push(item);
    }
    else if (item.kind === 'bush') {
      if (item.botanicalPresetId || item.customAssetId) {
        botanicalItems.push(item);
      } else {
        bushes.push(item);
      }
    }
    else if (item.kind === 'berryBush') berryBushes.push(item);
    else if (item.kind === 'fern') {
      if (item.botanicalPresetId === 'fern:stemmed') {
        stemmedFerns.push(item);
      } else {
        ferns.push(item);
      }
    }
    else if (item.kind === 'broadleaf') broadleafs.push(item);
    else if (item.kind === 'mushroom') mushrooms.push(item);
    else if (item.kind === 'reed') reeds.push(item);
    else if (item.kind === 'cattail') cattails.push(item);
    else if (item.kind === 'deadTree') deadTrees.push(item);
    else if (item.kind === 'lilypad') lilypads.push(item);
    else if (item.kind === 'tallGrass') tallGrasses.push(item);
    else if (item.kind === 'custom') customItems.push(item);
  }

  const baseLeafCol = new THREE.Color(biome.ground).lerp(new THREE.Color('#52A441'), 0.58);
  const fallbackLeafHex = `#${baseLeafCol.getHexString()}`;
  const pushForestRecords = (
    records: ReturnType<typeof buildProceduralCanopyForest>['records']
  ) => {
    const dummyApple = new THREE.Object3D();
    // Shared slightly smaller orchard apple geometry & materials for oak canopy fruit
    let sharedAppleGeo: THREE.BufferGeometry | null = null;
    let sharedAppleMat: THREE.MeshStandardMaterial | null = null;
    let sharedStemGeo: THREE.BufferGeometry | null = null;
    let sharedStemMat: THREE.MeshStandardMaterial | null = null;
    const ensureSharedOrchardAssets = () => {
      if (!sharedAppleGeo) {
        sharedAppleGeo = new THREE.SphereGeometry(0.112, 10, 8);
        sharedAppleGeo.scale(1, 0.92, 1);
      }
      if (!sharedAppleMat) {
        sharedAppleMat = new THREE.MeshStandardMaterial({
          color: '#DF3A2F',
          roughness: 0.32,
          metalness: 0.05,
        });
      }
      if (!sharedStemGeo) {
        sharedStemGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.11, 5);
      }
      if (!sharedStemMat) {
        sharedStemMat = new THREE.MeshStandardMaterial({
          color: '#594230',
          roughness: 0.85,
        });
      }
    };

    const leafBoundsBox = new THREE.Box3();
    const childBox = new THREE.Box3();
    let forestOakOrdinal = 0;

    for (let rIdx = 0; rIdx < records.length; rIdx++) {
      const rec = records[rIdx];
      const kind = rec.item.kind === 'pine' ? 'pine' : rec.item.kind === 'birch' ? 'birch' : 'oak';
      const oakOrdinal = kind === 'oak' ? forestOakOrdinal++ : -1;
      const treeScale = rec.baseScale ?? rec.treeGroup?.scale.y ?? 1;

      let hasFruit = false;
      let fruitMeshes: THREE.InstancedMesh[] = [];
      let fruitStemMesh: THREE.InstancedMesh | null = null;
      let fruitInstanceCount = 0;
      const fruitSearchRoot = rec.fruitGroup ?? rec.treeGroup;
      if (fruitSearchRoot) {
        fruitSearchRoot.traverse((ch) => {
          if (ch.name === 'canopy-fruit-group') {
            if (kind !== 'oak') {
              // Restrict orchard fruit strictly to default oak trees
              ch.visible = false;
              return;
            }
            hasFruit = true;
            const ims = ch.userData.fruitInstMeshes as THREE.InstancedMesh[] | undefined;
            if (ims && ims.length > 0) {
              fruitMeshes = ims;
              fruitInstanceCount = ims[0].count;
            }
            const sm = ch.userData.fruitStemInst as THREE.InstancedMesh | null | undefined;
            if (sm) fruitStemMesh = sm;
          }
        });
      }

      // Compute raised canopy local vertical bounds for accurate fruit placement & Play Mode climbing
      const storedBounds =
        rec.canopyBounds ??
        (rec.treeGroup?.userData.canopyBounds as { minY: number; maxY: number } | undefined);
      const storedPuffs =
        rec.canopyPuffs ??
        (rec.treeGroup?.userData.canopyPuffs as
          | { x: number; y: number; z: number; scaleX: number; scaleY: number; scaleZ: number }[]
          | undefined);

      let localCanopyMinY = storedBounds?.minY ?? 4.65;
      let localCanopyMaxY = storedBounds?.maxY ?? 6.85;
      let localCanopyCenterX = 0;
      let localCanopyCenterZ = 0;
      let localCanopyRadius = 1.45;

      if (rec.treeGroup && (!storedBounds || !storedPuffs || storedPuffs.length === 0)) {
        // Measure leaf meshes directly in local tree space (handles EZ-Tree leaf cards & custom GLB oaks)
        const prevPos = rec.treeGroup.position.clone();
        const prevRot = rec.treeGroup.rotation.clone();
        const prevScale = rec.treeGroup.scale.clone();
        rec.treeGroup.position.set(0, 0, 0);
        rec.treeGroup.rotation.set(0, 0, 0);
        rec.treeGroup.scale.set(1, 1, 1);
        rec.treeGroup.updateMatrixWorld(true);
        leafBoundsBox.makeEmpty();
        rec.treeGroup.traverse((ch) => {
          const m = ch as THREE.Mesh;
          if (!m.isMesh || !m.geometry) return;
          if (m.userData.paintPart === 'leaves') {
            childBox.setFromObject(m);
            if (!childBox.isEmpty()) leafBoundsBox.union(childBox);
          }
        });
        if (leafBoundsBox.isEmpty()) {
          childBox.setFromObject(rec.treeGroup);
          if (!childBox.isEmpty()) {
            const totalH = childBox.max.y - childBox.min.y;
            leafBoundsBox.set(
              new THREE.Vector3(childBox.min.x, childBox.min.y + totalH * 0.56, childBox.min.z),
              childBox.max.clone()
            );
          }
        }
        rec.treeGroup.position.copy(prevPos);
        rec.treeGroup.rotation.copy(prevRot);
        rec.treeGroup.scale.copy(prevScale);
        rec.treeGroup.updateMatrixWorld(true);

        if (!leafBoundsBox.isEmpty()) {
          localCanopyMinY = Math.max(3.6, leafBoundsBox.min.y);
          localCanopyMaxY = Math.max(localCanopyMinY + 1.2, leafBoundsBox.max.y);
          localCanopyCenterX = (leafBoundsBox.min.x + leafBoundsBox.max.x) * 0.5;
          localCanopyCenterZ = (leafBoundsBox.min.z + leafBoundsBox.max.z) * 0.5;
          localCanopyRadius = Math.max(
            0.95,
            Math.max(
              leafBoundsBox.max.x - leafBoundsBox.min.x,
              leafBoundsBox.max.z - leafBoundsBox.min.z
            ) * 0.44
          );
        }
      }

      // Populate ~30% of default oak trees with crisp, slightly smaller apples nestled inside the raised canopy!
      const attachedFruitHolder = rec.fruitHolder;
      const naturalOrchard = false;
      void oakOrdinal;
      void isOrchardOakIndex;
      let pendingAppleLocal: THREE.Matrix4[] | undefined;
      let pendingStemLocal: THREE.Matrix4[] | undefined;
      let pendingBaseMatrix: THREE.Matrix4 | undefined;

      if (naturalOrchard) {
        const appleCount = 5;
        const seedHash =
          ((oakOrdinal + 1) * 2654435761) ^ Math.round(rec.item.x * 13 + rec.item.z * 29);
        const pseudo = (n: number) => {
          const x = Math.sin(seedHash * 0.001 + n * 12.9898) * 43758.5453;
          return x - Math.floor(x);
        };

        pendingAppleLocal = [];
        pendingStemLocal = [];
        const baseObj = new THREE.Object3D();
        baseObj.position.set(rec.item.x, rec.y, rec.item.z);
        baseObj.rotation.set(0, rec.item.rotation, 0);
        baseObj.scale.setScalar(treeScale);
        baseObj.updateMatrix();
        pendingBaseMatrix = baseObj.matrix.clone();

        for (let ai = 0; ai < appleCount; ai++) {
          let ax = 0;
          let ay = localCanopyMinY + (localCanopyMaxY - localCanopyMinY) * 0.35;
          let az = 0;

          if (storedPuffs && storedPuffs.length > 0) {
            const puff = storedPuffs[(ai * 2 + oakOrdinal) % storedPuffs.length];
            const theta = (ai / appleCount) * Math.PI * 2 + pseudo(ai + 1) * 0.85;
            // Lower-outer sunlit rim of the raised canopy puff (clearly visible from below & isometric camera!)
            const phi = -0.34 + pseudo(ai + 11) * 0.56;
            const surfR = 0.82 + pseudo(ai + 23) * 0.14;
            ax = puff.x + Math.cos(theta) * Math.cos(phi) * puff.scaleX * surfR;
            ay = puff.y + Math.sin(phi) * puff.scaleY * surfR;
            az = puff.z + Math.sin(theta) * Math.cos(phi) * puff.scaleZ * surfR;
          } else {
            const theta = (ai / appleCount) * Math.PI * 2 + pseudo(ai + 3) * 0.7;
            const r = localCanopyRadius * (0.66 + pseudo(ai + 17) * 0.24);
            const canopyH = Math.max(1.2, localCanopyMaxY - localCanopyMinY);
            ax = localCanopyCenterX + Math.cos(theta) * r;
            ay = localCanopyMinY + canopyH * (0.2 + pseudo(ai + 29) * 0.38);
            az = localCanopyCenterZ + Math.sin(theta) * r;
          }

          const appleScale = 0.9 + pseudo(ai + 41) * 0.2;
          dummyApple.position.set(ax, ay, az);
          dummyApple.rotation.set(0, ai * 1.15, 0);
          dummyApple.scale.setScalar(appleScale);
          dummyApple.updateMatrix();
          pendingAppleLocal.push(dummyApple.matrix.clone());

          dummyApple.position.set(ax, ay + 0.105 * appleScale, az);
          dummyApple.rotation.set(0, ai * 1.15, 0);
          dummyApple.scale.setScalar(appleScale);
          dummyApple.updateMatrix();
          pendingStemLocal.push(dummyApple.matrix.clone());
        }
        fruitInstanceCount = appleCount;
      }

      const bearsFruit = kind === 'oak' && (hasFruit || naturalOrchard);
      const visibleFruitCount = bearsFruit
        ? Math.max(1, Math.min(8, fruitInstanceCount || 5))
        : 0;
      const handle: ChoppableTreeHandle = {
        id: rec.item.id,
        kind,
        x: rec.item.x,
        y: rec.y,
        z: rec.item.z,
        size: rec.item.size,
        rotation: rec.item.rotation,
        colorHex: rec.colorHex,
        instanceIndex: -1,
        meshes: [],
        batchedEntries: rec.batchedEntries,
        baseScale: rec.baseScale,
        treeGroup: rec.treeGroup,
        fruitHolder: attachedFruitHolder,
        hp: 3,
        maxHp: 3,
        chopped: false,
        shakeTimer: 0,
        shakeDirX: 0,
        shakeDirZ: 1,
        hasFruit: bearsFruit,
        fruitCount: visibleFruitCount,
        fruitLabel: bearsFruit ? 'Oak Apple' : undefined,
        fruitMeshes: bearsFruit && fruitMeshes.length > 0 ? fruitMeshes : undefined,
        fruitStemMesh: bearsFruit ? fruitStemMesh : null,
        fruitTotalInstances: bearsFruit ? fruitInstanceCount : 0,
        fruitPickedCount: 0,
        canopyBottomOffsetY: localCanopyMinY * treeScale,
        canopyTopOffsetY: localCanopyMaxY * treeScale,
      };
      if (pendingAppleLocal && pendingStemLocal && pendingBaseMatrix) {
        (handle as ChoppableTreeHandle & { __pendingBaseMat?: THREE.Matrix4 }).__pendingBaseMat = pendingBaseMatrix;
        handle.fruitInstanceRange = {
          start: 0,
          count: pendingAppleLocal.length,
          localAppleMatrices: pendingAppleLocal,
          localStemMatrices: pendingStemLocal,
        };
      }
      choppableTrees.push(handle);
    }

    // Pool all naturalOrchard apples & stems from this forest batch into 2 shared InstancedMeshes
    const pooledOrchardHandles = choppableTrees.filter(
      (h) => Boolean((h as ChoppableTreeHandle & { __pendingBaseMat?: THREE.Matrix4 }).__pendingBaseMat)
    );
    if (pooledOrchardHandles.length > 0) {
      ensureSharedOrchardAssets();
      let totalApples = 0;
      for (const h of pooledOrchardHandles) {
        totalApples += h.fruitInstanceRange!.count;
      }
      const pooledAppleIm = new THREE.InstancedMesh(sharedAppleGeo!, sharedAppleMat!, totalApples);
      const pooledStemIm = new THREE.InstancedMesh(sharedStemGeo!, sharedStemMat!, totalApples);
      pooledAppleIm.name = 'CanopyForestOrchardApples';
      pooledStemIm.name = 'CanopyForestOrchardAppleStems';
      pooledAppleIm.castShadow = false;
      pooledAppleIm.userData.noVertexPaint = true;
      pooledStemIm.userData.noVertexPaint = true;

      const tmpWorld = new THREE.Matrix4();
      let cursor = 0;
      for (const h of pooledOrchardHandles) {
        const range = h.fruitInstanceRange!;
        const baseMat = (h as ChoppableTreeHandle & { __pendingBaseMat?: THREE.Matrix4 }).__pendingBaseMat!;
        delete (h as ChoppableTreeHandle & { __pendingBaseMat?: THREE.Matrix4 }).__pendingBaseMat;
        range.start = cursor;
        for (let ai = 0; ai < range.count; ai++) {
          tmpWorld.multiplyMatrices(baseMat, range.localAppleMatrices[ai]);
          pooledAppleIm.setMatrixAt(cursor + ai, tmpWorld);
          tmpWorld.multiplyMatrices(baseMat, range.localStemMatrices[ai]);
          pooledStemIm.setMatrixAt(cursor + ai, tmpWorld);
        }
        cursor += range.count;
        h.fruitMeshes = [pooledAppleIm];
        h.fruitStemMesh = pooledStemIm;
      }
      pooledAppleIm.instanceMatrix.needsUpdate = true;
      pooledStemIm.instanceMatrix.needsUpdate = true;
      pooledAppleIm.computeBoundingSphere();
      pooledStemIm.computeBoundingSphere();
      instancedGroup.add(pooledAppleIm, pooledStemIm);
    }
  };
  const batchSteps: DeferredStep[] = [];

  const sceneryTex = level.sceneryTextures;
  const applySlotTex = (
    mat: THREE.Material,
    slot: SceneryTextureSlot,
    baseTintHex?: string,
    preserveFlatShading = false
  ): boolean => {
    const st = sceneryTex?.[slot];
    if (!st?.enabled || !st.textureId) return false;
    return applySurfaceTextureToMaterial(
      mat as THREE.MeshStandardMaterial | THREE.MeshToonMaterial,
      st,
      {
        baseTintHex,
        isToon: false,
        preserveFlatShading,
      }
    );
  };
  const slotTintWeight = (slot: SceneryTextureSlot, fallback = 0.2): number => {
    const st = sceneryTex?.[slot];
    if (!st?.enabled || !st.textureId) return 1.0;
    return THREE.MathUtils.clamp(st.tintStrength ?? fallback, 0, 1);
  };
  const slotWeatherCfg = (slot?: SceneryTextureSlot) => {
    const st = slot ? sceneryTex?.[slot] : undefined;
    return {
      weathering: st?.enabled ? st.weathering ?? 'none' : 'none',
      weatheringIntensity: st?.enabled ? st.weatheringIntensity ?? 0.65 : 0.65,
      diffuseRoughnessOverride:
        st?.enabled && typeof st.diffuseRoughness === 'number' ? st.diffuseRoughness : undefined,
      roughnessOverride:
        st?.enabled && typeof st.roughness === 'number' ? st.roughness : undefined,
    };
  };
  const whiteCol = new THREE.Color('#FFFFFF');
  const blendInstColor = (c: THREE.Color, weight: number): THREE.Color =>
    weight >= 0.99 ? c : whiteCol.clone().lerp(c, weight);

  const makeBatchMat = (opts: {
    color: string;
    roughness: number;
    diffuseRoughness?: number;
    doubleSide?: boolean;
    isEvergreen?: boolean;
    map?: THREE.Texture | null;
    bumpMap?: THREE.Texture | null;
    bumpScale?: number;
    alphaTest?: number;
    vertexColors?: boolean;
    slot?: SceneryTextureSlot;
    baseTintHex?: string;
    preserveFlatShading?: boolean;
  }) => {
    const wCfg = slotWeatherCfg(opts.slot);
    const mat = createScatterBatchMaterialInstance({
      style,
      timeUniform,
      color: opts.color,
      roughness: wCfg.roughnessOverride ?? opts.roughness,
      diffuseRoughness: wCfg.diffuseRoughnessOverride ?? opts.diffuseRoughness ?? 0.55,
      doubleSide: opts.doubleSide,
      isEvergreen: opts.isEvergreen,
      map: opts.map ?? null,
      bumpMap: opts.bumpMap ?? null,
      bumpScale: opts.bumpScale ?? 0.1,
      alphaTest: opts.alphaTest,
      vertexColors: opts.vertexColors,
      weathering: wCfg.weathering,
      weatheringIntensity: wCfg.weatheringIntensity,
    });
    if (opts.slot) {
      applySlotTex(mat, opts.slot, opts.baseTintHex, opts.preserveFlatShading);
    }
    return mat;
  };

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // 1. PINE TREES (BatchedMesh trunk + batched 5 sculpted needle tiers with shared referenceAttribute wind shader)
  if (pines.length > 0) {
    batchSteps.push({
      label: 'pines',
      run: () => {
    const trunkGeo = normalizeGeometryForBatch(
      createOrganicTrunkGeometry({
        rTop: 0.06,
        rBottom: 0.44,
        height: 7.35,
        yOffset: -1.05,
        radialSegs: 14,
        heightSegs: 10,
        rootCount: 5,
        rootFlare: 0.36,
        curveX: 0.05,
        curveZ: 0.03,
        barkFlute: 0.05,
        uvScaleU: 2.0,
        uvScaleV: 3.2,
      }),
      0
    );
    const t1Raw = createDetailedPineTierGeometry(1.52, 1.48, 11, 1);
    t1Raw.translate(0, 3.45, 0);
    const t2Raw = createDetailedPineTierGeometry(1.28, 1.38, 11, 2);
    t2Raw.rotateY(0.29);
    t2Raw.translate(0, 4.25, 0);
    const t3Raw = createDetailedPineTierGeometry(1.04, 1.28, 10, 3);
    t3Raw.rotateY(0.61);
    t3Raw.translate(0, 5.0, 0);
    const t4Raw = createDetailedPineTierGeometry(0.78, 1.14, 9, 4);
    t4Raw.rotateY(0.95);
    t4Raw.translate(0, 5.65, 0);
    const t5Raw = createDetailedPineTierGeometry(0.48, 0.94, 7, 5);
    t5Raw.rotateY(0.42);
    t5Raw.translate(0, 6.25, 0);

    const tierGeos = [t1Raw, t2Raw, t3Raw, t4Raw, t5Raw].map((g) =>
      normalizeGeometryForBatch(g, 0.045, 0)
    );

    const pineBarkMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.9,
      diffuseRoughness: 0.9,
      map: atlas.pineBark,
      bumpMap: atlas.pineBarkBump,
      bumpScale: 0.14,
      slot: 'treeBark',
    });
    const leafMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.82,
      diffuseRoughness: 0.45,
      isEvergreen: true,
      map: atlas.pineLeaves,
      bumpMap: atlas.pineLeavesBump,
      bumpScale: 0.12,
      slot: 'treeCanopy',
    });
    const pineCanopyTintW = slotTintWeight('treeCanopy', 0.25);

    const trunkEntries: BatchInstanceSpec[] = [];
    const tierEntries: BatchInstanceSpec[] = [];
    const treeMeta: { x: number; y: number; z: number; item: ScatterItem; colorHex: string }[] = [];

    const basePine = new THREE.Color(biome.detail).lerp(new THREE.Color('#4B9E3D'), 0.68);
    pines.forEach((item, i) => {
      const y = treeGroundAt(item.x, item.z, item.size);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.setScalar(Math.max(1.02, item.size * 1.16));
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();

      trunkEntries.push({ geoIndex: 0, matrix: mat4, color: whiteCol });

      col.copy(basePine).offsetHSL(((i % 5) - 2) * 0.014, 0.04, ((i % 3) - 1) * 0.035);
      tierEntries.push(
        { geoIndex: 0, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0, 0, -0.02), pineCanopyTintW) },
        { geoIndex: 1, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.006, 0, 0.02), pineCanopyTintW) },
        { geoIndex: 2, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.012, 0, 0.055), pineCanopyTintW) },
        { geoIndex: 3, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.016, 0, 0.085), pineCanopyTintW) },
        { geoIndex: 4, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.02, 0, 0.115), pineCanopyTintW) }
      );
      treeMeta.push({ x: item.x, y, z: item.z, item, colorHex: `#${col.getHexString()}` });
    });

    const trunkBatch = buildBatchedGeometryInstances({
      geometries: [trunkGeo],
      material: pineBarkMat,
      entries: trunkEntries,
      castShadow: true,
      receiveShadow: true,
    });
    const tierBatch = buildBatchedGeometryInstances({
      geometries: tierGeos,
      material: leafMat,
      entries: tierEntries,
      castShadow: true,
      receiveShadow: true,
    });
    addBatchMeshes(trunkBatch.batchedMesh, tierBatch.batchedMesh);

    treeMeta.forEach((m, i) => {
      choppableTrees.push({
        id: m.item.id,
        kind: 'pine',
        x: m.x,
        y: m.y,
        z: m.z,
        size: m.item.size,
        rotation: m.item.rotation,
        colorHex: m.colorHex,
        instanceIndex: -1,
        meshes: [],
        batchedEntries: [
          trunkBatch.entryRefs[i],
          tierBatch.entryRefs[i * 5 + 0],
          tierBatch.entryRefs[i * 5 + 1],
          tierBatch.entryRefs[i * 5 + 2],
          tierBatch.entryRefs[i * 5 + 3],
          tierBatch.entryRefs[i * 5 + 4],
        ],
        hp: 3,
        maxHp: 3,
        chopped: false,
        shakeTimer: 0,
        shakeDirX: 0,
        shakeDirZ: 1,
      });
    });
      },
    });
  }

  // 2. OAK TREES (BatchedMesh trunk + 5 sculpted leaf-textured canopy lobes)
  if (oaks.length > 0) {
    batchSteps.push({
      label: 'oaks',
      run: () => {
    const trunkGeo = normalizeGeometryForBatch(
      createOrganicTrunkGeometry({
        rTop: 0.018,
        rBottom: 0.52,
        height: 4.75,
        yOffset: -1.05,
        radialSegs: 14,
        heightSegs: 9,
        rootCount: 5,
        rootFlare: 0.42,
        curveX: 0.12,
        curveZ: 0.07,
        barkFlute: 0.07,
        uvScaleU: 2.0,
        uvScaleV: 2.4,
        branches: [
          { startY: 3.1, length: 1.28, rBottom: 0.16, rTop: 0.012, tilt: 0.56, yaw: 0.55, bend: 0.09 },
          { startY: 3.25, length: 1.2, rBottom: 0.15, rTop: 0.012, tilt: 0.52, yaw: 2.65, bend: 0.08 },
          { startY: 3.4, length: 1.1, rBottom: 0.14, rTop: 0.012, tilt: 0.48, yaw: -1.45, bend: 0.07 },
          { startY: 3.85, length: 0.88, rBottom: 0.09, rTop: 0.008, tilt: 0.42, yaw: 1.65, bend: 0.06 },
          { startY: 4.12, length: 0.72, rBottom: 0.07, rTop: 0.006, tilt: 0.36, yaw: -0.45, bend: 0.05 },
        ],
      }),
      0
    );

    const crown1Geo = createSculptedCanopyLobeGeometry(1.24, 1.18, 0.88, 1.12, 1.2, 11, 8, 2.8, 1.9);
    crown1Geo.translate(0.05, 4.73, 0.02);
    const crown2Geo = createSculptedCanopyLobeGeometry(0.96, 1.08, 0.86, 1.02, 2.7, 10, 7, 2.4, 1.7);
    crown2Geo.translate(0.84, 4.31, 0.5);
    const crown3Geo = createSculptedCanopyLobeGeometry(0.92, 1.04, 0.88, 1.0, 4.1, 10, 7, 2.4, 1.7);
    crown3Geo.translate(-0.8, 4.37, -0.42);
    const crown4Geo = createSculptedCanopyLobeGeometry(0.86, 1.04, 0.84, 1.02, 5.6, 9, 7, 2.3, 1.6);
    crown4Geo.translate(-0.28, 4.23, 0.82);
    const crown5Geo = createSculptedCanopyLobeGeometry(0.82, 1.06, 0.88, 1.0, 7.3, 9, 7, 2.2, 1.6);
    crown5Geo.translate(0.32, 5.23, -0.26);

    const crownGeos = [crown1Geo, crown2Geo, crown3Geo, crown4Geo, crown5Geo].map((g) =>
      normalizeGeometryForBatch(g, 0.045, 0)
    );

    const oakBarkMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.9,
      diffuseRoughness: 0.9,
      map: atlas.oakBark,
      bumpMap: atlas.oakBarkBump,
      bumpScale: 0.16,
      slot: 'treeBark',
    });
    const oakLeafMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.8,
      diffuseRoughness: 0.45,
      map: atlas.oakLeaves,
      bumpMap: atlas.oakLeavesBump,
      bumpScale: 0.13,
      slot: 'treeCanopy',
    });
    const oakCanopyTintW = slotTintWeight('treeCanopy', 0.25);

    const trunkEntries: BatchInstanceSpec[] = [];
    const crownEntries: BatchInstanceSpec[] = [];
    const treeMeta: {
      x: number;
      y: number;
      z: number;
      scale: number;
      mat4: THREE.Matrix4;
      item: ScatterItem;
      colorHex: string;
    }[] = [];

    const baseOak = new THREE.Color(biome.ground).lerp(new THREE.Color('#52A441'), 0.58);
    oaks.forEach((item, i) => {
      const y = treeGroundAt(item.x, item.z, item.size);
      const oakScale = Math.max(0.86, item.size * 1.16);
      const hHash = Math.abs(Math.sin(item.x * 0.173 + item.z * 0.291 + i * 1.37));
      const wHash = Math.abs(Math.cos(item.x * 0.241 - item.z * 0.137 + i * 2.13));
      const scaleY = oakScale * (0.84 + hHash * 0.34);
      const scaleXZ = oakScale * (0.86 + wHash * 0.32);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.set(scaleXZ, scaleY, scaleXZ);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();

      const barkShade = 0.88 + ((wHash * 0.7 + (i % 4) * 0.25) % 1) * 0.18;
      const barkTint = new THREE.Color(barkShade, barkShade * 0.98, barkShade * 0.95);
      trunkEntries.push({ geoIndex: 0, matrix: mat4, color: barkTint });
      const hueJitter = ((i % 7) - 3) * 0.016;
      const lightJitter = (hHash - 0.48) * 0.14 + ((i % 5) - 2) * 0.032;
      col.copy(baseOak).offsetHSL(hueJitter, (wHash - 0.5) * 0.08, lightJitter);
      crownEntries.push(
        { geoIndex: 0, matrix: mat4, color: blendInstColor(col, oakCanopyTintW) },
        { geoIndex: 1, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.014, 0, 0.045), oakCanopyTintW) },
        { geoIndex: 2, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(-0.014, 0, -0.03), oakCanopyTintW) },
        { geoIndex: 3, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.008, 0, -0.04), oakCanopyTintW) },
        { geoIndex: 4, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.02, 0, 0.075), oakCanopyTintW) }
      );
      treeMeta.push({ x: item.x, y, z: item.z, scale: scaleY, mat4, item, colorHex: `#${col.getHexString()}` });
    });

    const trunkBatch = buildBatchedGeometryInstances({
      geometries: [trunkGeo],
      material: oakBarkMat,
      entries: trunkEntries,
      castShadow: true,
      receiveShadow: true,
    });
    const crownBatch = buildBatchedGeometryInstances({
      geometries: crownGeos,
      material: oakLeafMat,
      entries: crownEntries,
      castShadow: true,
      receiveShadow: true,
    });
    crownBatch.batchedMesh.userData.isWinterDeciduousFoliage = true;
    addBatchMeshes(trunkBatch.batchedMesh, crownBatch.batchedMesh);

    // Populate ~30% of built-in default oak trees with slightly smaller apples nestled inside the raised crown lobes!
    const batchedAppleGeo = new THREE.SphereGeometry(0.112, 10, 8);
    batchedAppleGeo.scale(1, 0.92, 1);
    const batchedAppleMat = new THREE.MeshStandardMaterial({
      color: '#DF3A2F',
      roughness: 0.32,
      metalness: 0.05,
    });
    const batchedStemGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.11, 5);
    const batchedStemMat = new THREE.MeshStandardMaterial({
      color: '#594230',
      roughness: 0.85,
    });
    const batchedCanopyAppleOffsets: [number, number, number][] = [
      [1.22, 5.56, 0.86],
      [-1.18, 5.66, -0.68],
      [-0.46, 5.44, 1.24],
      [0.82, 6.26, -0.58],
      [-0.22, 6.08, 0.88],
    ];
    const localFruitMat = new THREE.Matrix4();
    const worldFruitMat = new THREE.Matrix4();
    const fruitDummy = new THREE.Object3D();

    const orchardTreeIndices: number[] = [];
    const countPerTree = batchedCanopyAppleOffsets.length;
    const totalBatchedApples = orchardTreeIndices.length * countPerTree;
    const pooledAppleIm = totalBatchedApples > 0 ? new THREE.InstancedMesh(batchedAppleGeo, batchedAppleMat, totalBatchedApples) : null;
    const pooledStemIm = totalBatchedApples > 0 ? new THREE.InstancedMesh(batchedStemGeo, batchedStemMat, totalBatchedApples) : null;
    if (pooledAppleIm && pooledStemIm) {
      pooledAppleIm.castShadow = false;
      pooledAppleIm.userData.noVertexPaint = true;
      pooledStemIm.userData.noVertexPaint = true;
    }

    let appleCursor = 0;
    treeMeta.forEach((m, i) => {
      const bearsFruit = false;
      let fruitMeshes: THREE.InstancedMesh[] | undefined;
      let fruitStemMesh: THREE.InstancedMesh | null = null;
      let fruitTotalInstances = 0;
      let fruitInstanceRange: ChoppableTreeHandle['fruitInstanceRange'];

      if (bearsFruit && pooledAppleIm && pooledStemIm) {
        const start = appleCursor;
        const localAppleMatrices: THREE.Matrix4[] = [];
        const localStemMatrices: THREE.Matrix4[] = [];
        for (let ai = 0; ai < countPerTree; ai++) {
          const [ax, ay, az] = batchedCanopyAppleOffsets[ai];
          const s = 0.92 + ((i + ai) % 3) * 0.08;
          fruitDummy.position.set(ax, ay, az);
          fruitDummy.rotation.set(0, ai * 1.2, 0);
          fruitDummy.scale.setScalar(s);
          fruitDummy.updateMatrix();
          localFruitMat.copy(fruitDummy.matrix);
          localAppleMatrices.push(localFruitMat.clone());
          worldFruitMat.multiplyMatrices(m.mat4, localFruitMat);
          pooledAppleIm.setMatrixAt(start + ai, worldFruitMat);

          fruitDummy.position.set(ax, ay + 0.105 * s, az);
          fruitDummy.updateMatrix();
          localFruitMat.copy(fruitDummy.matrix);
          localStemMatrices.push(localFruitMat.clone());
          worldFruitMat.multiplyMatrices(m.mat4, localFruitMat);
          pooledStemIm.setMatrixAt(start + ai, worldFruitMat);
        }
        appleCursor += countPerTree;
        fruitMeshes = [pooledAppleIm];
        fruitStemMesh = pooledStemIm;
        fruitTotalInstances = countPerTree;
        fruitInstanceRange = {
          start,
          count: countPerTree,
          localAppleMatrices,
          localStemMatrices,
        };
      }

      choppableTrees.push({
        id: m.item.id,
        kind: 'oak',
        x: m.x,
        y: m.y,
        z: m.z,
        size: m.item.size,
        rotation: m.item.rotation,
        colorHex: m.colorHex,
        instanceIndex: -1,
        meshes: [],
        batchedEntries: [
          trunkBatch.entryRefs[i],
          crownBatch.entryRefs[i * 5 + 0],
          crownBatch.entryRefs[i * 5 + 1],
          crownBatch.entryRefs[i * 5 + 2],
          crownBatch.entryRefs[i * 5 + 3],
          crownBatch.entryRefs[i * 5 + 4],
        ],
        hp: 3,
        maxHp: 3,
        chopped: false,
        shakeTimer: 0,
        shakeDirX: 0,
        shakeDirZ: 1,
        hasFruit: bearsFruit,
        fruitCount: bearsFruit ? fruitTotalInstances : 0,
        fruitLabel: bearsFruit ? 'Oak Apple' : undefined,
        fruitMeshes,
        fruitStemMesh,
        fruitInstanceRange,
        fruitTotalInstances,
        fruitPickedCount: 0,
        canopyBottomOffsetY: 4.95 * m.scale,
        canopyTopOffsetY: 7.45 * m.scale,
      });
    });
    if (pooledAppleIm && pooledStemIm) {
      pooledAppleIm.instanceMatrix.needsUpdate = true;
      pooledStemIm.instanceMatrix.needsUpdate = true;
      pooledAppleIm.computeBoundingSphere();
      pooledStemIm.computeBoundingSphere();
      addBatchMeshes(pooledAppleIm, pooledStemIm);
    }
      },
    });
  }

  // 3. BIRCH TREES (BatchedMesh papery trunk + 4 sculpted birch leaf plumes)
  if (birches.length > 0) {
    batchSteps.push({
      label: 'birches',
      run: () => {
    const trunkGeo = normalizeGeometryForBatch(
      createOrganicTrunkGeometry({
        rTop: 0.014,
        rBottom: 0.28,
        height: 5.1,
        yOffset: -0.95,
        radialSegs: 12,
        heightSegs: 9,
        rootCount: 4,
        rootFlare: 0.28,
        curveX: 0.13,
        curveZ: -0.06,
        barkFlute: 0.03,
        uvScaleU: 1.65,
        uvScaleV: 2.8,
        branches: [
          { startY: 3.35, length: 1.18, rBottom: 0.085, rTop: 0.008, tilt: 0.44, yaw: 0.85, bend: 0.08 },
          { startY: 3.58, length: 1.02, rBottom: 0.075, rTop: 0.008, tilt: 0.4, yaw: -2.1, bend: 0.07 },
          { startY: 4.05, length: 0.82, rBottom: 0.058, rTop: 0.006, tilt: 0.35, yaw: 2.45, bend: 0.06 },
          { startY: 4.38, length: 0.65, rBottom: 0.044, rTop: 0.005, tilt: 0.3, yaw: -0.55, bend: 0.05 },
        ],
      }),
      0
    );
    const leaf1Geo = createSculptedCanopyLobeGeometry(0.92, 0.94, 1.2, 0.92, 3.1, 18, 12, 2.8, 2.0);
    leaf1Geo.translate(0.12, 4.87, -0.04);
    const leaf2Geo = createSculptedCanopyLobeGeometry(0.7, 0.96, 1.08, 0.94, 5.4, 16, 12, 2.4, 1.8);
    leaf2Geo.translate(0.54, 4.35, -0.34);
    const leaf3Geo = createSculptedCanopyLobeGeometry(0.66, 0.93, 1.04, 0.92, 8.2, 16, 12, 2.3, 1.7);
    leaf3Geo.translate(-0.46, 4.45, 0.36);
    const leaf4Geo = createSculptedCanopyLobeGeometry(0.6, 0.9, 1.14, 0.9, 11.1, 14, 10, 2.2, 1.7);
    leaf4Geo.translate(0.06, 5.57, 0.08);

    const leafGeos = [leaf1Geo, leaf2Geo, leaf3Geo, leaf4Geo].map((g) =>
      normalizeGeometryForBatch(g, 0.065, 0)
    );

    const trunkMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.74,
      diffuseRoughness: 0.86,
      map: atlas.birchBark,
      bumpMap: atlas.birchBarkBump,
      bumpScale: 0.09,
      slot: 'treeBark',
    });
    const leafMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.74,
      diffuseRoughness: 0.42,
      map: atlas.birchLeaves,
      bumpMap: atlas.birchLeavesBump,
      bumpScale: 0.11,
      slot: 'treeCanopy',
    });
    const birchCanopyTintW = slotTintWeight('treeCanopy', 0.25);

    const trunkEntries: BatchInstanceSpec[] = [];
    const leafEntries: BatchInstanceSpec[] = [];
    const treeMeta: { x: number; y: number; z: number; item: ScatterItem; colorHex: string }[] = [];

    const baseBirch = new THREE.Color(biome.ground).lerp(new THREE.Color('#86CF4D'), 0.65);
    birches.forEach((item, i) => {
      const y = treeGroundAt(item.x, item.z, item.size);
      const birchBase = Math.max(0.84, item.size * 1.16);
      const hHash = Math.abs(Math.sin(item.x * 0.193 + item.z * 0.271 + i * 1.53));
      const wHash = Math.abs(Math.cos(item.x * 0.229 - item.z * 0.163 + i * 1.91));
      const scaleY = birchBase * (0.82 + hHash * 0.38);
      const scaleXZ = birchBase * (0.84 + wHash * 0.30);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.set(scaleXZ, scaleY, scaleXZ);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();

      const barkShade = 0.91 + ((wHash * 0.65 + (i % 4) * 0.25) % 1) * 0.14;
      const birchBarkTint = new THREE.Color(barkShade, barkShade * 0.99, barkShade * 0.97);
      trunkEntries.push({ geoIndex: 0, matrix: mat4, color: birchBarkTint });
      const hueJitter = ((i % 7) - 3) * 0.018;
      const lightJitter = (hHash - 0.46) * 0.15 + ((i % 5) - 2) * 0.036;
      col.copy(baseBirch).offsetHSL(hueJitter, (wHash - 0.5) * 0.08, lightJitter);
      leafEntries.push(
        { geoIndex: 0, matrix: mat4, color: blendInstColor(col, birchCanopyTintW) },
        { geoIndex: 1, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.018, 0, 0.05), birchCanopyTintW) },
        { geoIndex: 2, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(-0.012, 0, -0.025), birchCanopyTintW) },
        { geoIndex: 3, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.024, 0, 0.08), birchCanopyTintW) }
      );
      treeMeta.push({ x: item.x, y, z: item.z, item, colorHex: `#${col.getHexString()}` });
    });

    const trunkBatch = buildBatchedGeometryInstances({
      geometries: [trunkGeo],
      material: trunkMat,
      entries: trunkEntries,
      castShadow: true,
      receiveShadow: true,
    });
    const leafBatch = buildBatchedGeometryInstances({
      geometries: leafGeos,
      material: leafMat,
      entries: leafEntries,
      castShadow: true,
      receiveShadow: true,
    });
    leafBatch.batchedMesh.userData.isWinterDeciduousFoliage = true;
    addBatchMeshes(trunkBatch.batchedMesh, leafBatch.batchedMesh);

    treeMeta.forEach((m, i) => {
      choppableTrees.push({
        id: m.item.id,
        kind: 'birch',
        x: m.x,
        y: m.y,
        z: m.z,
        size: m.item.size,
        rotation: m.item.rotation,
        colorHex: m.colorHex,
        instanceIndex: -1,
        meshes: [],
        batchedEntries: [
          trunkBatch.entryRefs[i],
          leafBatch.entryRefs[i * 4 + 0],
          leafBatch.entryRefs[i * 4 + 1],
          leafBatch.entryRefs[i * 4 + 2],
          leafBatch.entryRefs[i * 4 + 3],
        ],
        hp: 3,
        maxHp: 3,
        chopped: false,
        shakeTimer: 0,
        shakeDirX: 0,
        shakeDirZ: 1,
      });
    });
      },
    });
  }

  // 4. RIVERBANK REEDS (BatchedMesh 3 arching blades merged per geometry range)
  if (reeds.length > 0) {
    batchSteps.push({
      label: 'reeds',
      run: () => {
    const blade1Geo = createCurvedReedBladeGeometry(0.09, 1.72, 0.34, 0.2);
    blade1Geo.translate(-0.08, 0, 0);
    const blade2Geo = createCurvedReedBladeGeometry(0.082, 1.54, 0.38, 2.35);
    blade2Geo.translate(0.09, 0, 0.05);
    const blade3Geo = createCurvedReedBladeGeometry(0.078, 1.8, 0.32, 4.4);
    blade3Geo.translate(0, 0, -0.08);

    const reedGeos = [blade1Geo, blade2Geo, blade3Geo].map((g) => normalizeGeometryForBatch(g, 0.2, 0));
    const reedMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.72,
      diffuseRoughness: 0.45,
      doubleSide: true,
      slot: 'flowerStems',
    });
    const reedTintW = slotTintWeight('flowerStems', 0.2);
    const entries: BatchInstanceSpec[] = [];

    reeds.forEach((item, i) => {
      const { y } = groundAt(item.x, item.z, 0.2);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.setScalar(item.size);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();
      col.set('#62A84D').offsetHSL(((i % 3) - 1) * 0.02, 0, ((i % 4) - 1) * 0.03);
      entries.push(
        { geoIndex: 0, matrix: mat4, color: blendInstColor(col, reedTintW) },
        { geoIndex: 1, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.01, 0, 0.05), reedTintW) },
        { geoIndex: 2, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(-0.01, 0, -0.04), reedTintW) }
      );
    });
    const batch = buildBatchedGeometryInstances({
      geometries: reedGeos,
      material: reedMat,
      entries,
    });
    addBatchMeshes(batch.batchedMesh);
      },
    });
  }

  // 5. RIVERBANK CATTAILS (BatchedMesh stalks, capsule heads & arching leaves)
  if (cattails.length > 0) {
    batchSteps.push({
      label: 'cattails',
      run: () => {
    const stalkGeo = new THREE.CylinderGeometry(0.03, 0.046, 1.78, 8);
    stalkGeo.translate(0, 0.7, 0);
    const headGeo = new THREE.CapsuleGeometry(0.088, 0.28, 6, 10);
    headGeo.translate(0, 1.32, 0);
    const leafGeo = createCurvedReedBladeGeometry(0.095, 1.42, 0.36, 0.35);
    leafGeo.translate(0.07, 0, 0);

    const catEntries: BatchInstanceSpec[] = [];
    const stalkCol = new THREE.Color('#4B8C42');
    const headCol = new THREE.Color('#5A311D');
    const leafCol = new THREE.Color('#66A652');

    cattails.forEach((item) => {
      const { y } = groundAt(item.x, item.z, 0.2);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.setScalar(item.size);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();
      catEntries.push(
        { geoIndex: 0, matrix: mat4, color: stalkCol },
        { geoIndex: 1, matrix: mat4, color: headCol }
      );
    });

    const catBatch = buildBatchedGeometryInstances({
      geometries: [
        normalizeGeometryForBatch(stalkGeo, 0.16, 0),
        normalizeGeometryForBatch(headGeo, 0.16, 0),
      ],
      material: makeBatchMat({ color: '#FFFFFF', roughness: 0.78, diffuseRoughness: 0.65 }),
      entries: catEntries,
    });
    const leafBatch = buildBatchedGeometryInstances({
      geometries: [normalizeGeometryForBatch(leafGeo, 0.2, 0)],
      material: makeBatchMat({
        color: '#FFFFFF',
        roughness: 0.76,
        diffuseRoughness: 0.45,
        doubleSide: true,
      }),
      entries: cattails.map((item) => {
        const { y } = groundAt(item.x, item.z, 0.2);
        dummy.position.set(item.x, y, item.z);
        dummy.rotation.set(0, item.rotation, 0);
        dummy.scale.setScalar(item.size);
        dummy.updateMatrix();
        return { geoIndex: 0, matrix: dummy.matrix.clone(), color: leafCol };
      }),
    });
    addBatchMeshes(catBatch.batchedMesh, leafBatch.batchedMesh);
      },
    });
  }

  // 6. LUSH CURVED MEADOW & TRAILSIDE GRASS TUFTS (single BatchedMesh for inner/outer V-cupped blades)
  if (tallGrasses.length > 0) {
    batchSteps.push({
      label: 'tallGrass',
      run: () => {
    const { innerGeo, outerGeo } = createCurvedGrassTuftGeometries();
    const grassMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.76,
      diffuseRoughness: 0.55,
      doubleSide: true,
      slot: 'grass',
    });
    const grassTintW = slotTintWeight('grass', 0.22);
    const entries: BatchInstanceSpec[] = [];

    const grassPalette = [
      new THREE.Color(biome.ground).lerp(new THREE.Color('#6BBF46'), 0.56),
      new THREE.Color(biome.ground).lerp(new THREE.Color('#86C94F'), 0.52),
      new THREE.Color(biome.ground).lerp(new THREE.Color('#53A043'), 0.58),
      new THREE.Color(biome.ground).lerp(new THREE.Color('#97BF4D'), 0.45),
    ];
    const deadSwampGrassPalette = [
      new THREE.Color('#7C6636'),
      new THREE.Color('#967D46'),
      new THREE.Color('#68542C'),
      new THREE.Color('#AD9458'),
    ];

    const terrainWorldRadius = getTerrainRadius(terrain);
    tallGrasses.forEach((item, i) => {
      const { y } = groundAt(item.x, item.z, 0.22);
      const inSwamp =
        terrainWorldRadius >= 580 &&
        Math.hypot((item.x + 372) / 168, (item.z - 226) / 182) < 1.0;
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      const sx = item.size * 0.72 * (0.9 + ((i * 7) % 5) * 0.06);
      const sy = item.size * 0.68 * (0.85 + ((i * 11) % 6) * 0.08);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();

      const activePalette = inSwamp ? deadSwampGrassPalette : grassPalette;
      col
        .copy(activePalette[i % activePalette.length])
        .offsetHSL(((i % 5) - 2) * 0.012, inSwamp ? -0.02 : 0.02, ((i % 3) - 1) * 0.032);
      entries.push(
        { geoIndex: 0, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(-0.008, 0.02, -0.045), grassTintW) },
        { geoIndex: 1, matrix: mat4, color: blendInstColor(col.clone().offsetHSL(0.015, 0.01, 0.05), grassTintW) }
      );
    });
    const batch = buildBatchedGeometryInstances({
      geometries: [
        normalizeGeometryForBatch(innerGeo, 0.16, 0),
        normalizeGeometryForBatch(outerGeo, 0.16, 0),
      ],
      material: grassMat,
      entries,
      receiveShadow: true,
    });
    addBatchMeshes(batch.batchedMesh);
      },
    });
  }

  // 7. CHISELED FACETED BOULDERS, INTERACTIVE STONES & PEBBLES (BatchedMesh + procedural noise/patterns)
  if (rocks.length > 0) {
    batchSteps.push({
      label: 'rocks',
      run: () => {
    const legacyRocks: ScatterItem[] = [];
    const styledBuckets = new Map<
      string,
      {
        shape: Exclude<RockShapeKind, 'mixed'>;
        pattern: RockPatternKind;
        primaryHex: string;
        secondaryHex: string;
        isFlatColor: boolean;
        castShadow: boolean;
        noise: number;
        shapeVar: number;
        items: ScatterItem[];
      }
    >();

    for (const item of rocks) {
      if (!item.rockShape && !item.rockPattern && !item.rockPrimaryColor && !item.rockClass) {
        legacyRocks.push(item);
        continue;
      }
      const rawShape: Exclude<RockShapeKind, 'mixed'> = item.rockShape ?? 'crag';
      const shape: Exclude<RockShapeKind, 'mixed'> = rawShape === 'blocky' ? 'crag' : rawShape;
      const pattern: RockPatternKind = item.rockPattern ?? 'speckled';
      const primaryHex = item.rockPrimaryColor ?? item.rockColorHex ?? '#858D96';
      const secondaryHex = item.rockSecondaryColor ?? primaryHex;
      const isFlatColor = primaryHex.toLowerCase() === secondaryHex.toLowerCase();
      const rc = inferRockSizeClass(item.rockClass, item.size);
      const castShadow = rc === 'largeBoulder' || (rc !== 'pebble' && item.size >= 0.85);
      const noise = typeof item.rockPatternNoise === 'number' ? item.rockPatternNoise : 0.5;
      const shapeVar =
        typeof item.rockShapeVariation === 'number' ? item.rockShapeVariation : 0.5;
      const noiseQ = Math.round(noise * 5);
      const varQ = Math.round(shapeVar * 4);
      const colorKey = isFlatColor
        ? 'flat'
        : `${primaryHex.toLowerCase()}|${secondaryHex.toLowerCase()}`;
      const key = `${shape}|${pattern}|${colorKey}|${castShadow ? 1 : 0}|${noiseQ}|${varQ}`;
      let bucket = styledBuckets.get(key);
      if (!bucket) {
        bucket = {
          shape,
          pattern,
          primaryHex,
          secondaryHex,
          isFlatColor,
          castShadow,
          noise,
          shapeVar,
          items: [],
        };
        styledBuckets.set(key, bucket);
      }
      bucket.items.push(item);
    }

    if (legacyRocks.length > 0) {
      const rockGeoRaw = createFacetedRockGeometry(0.74, 1.24, 0.78, 1.06, 7);
      rockGeoRaw.translate(0, 0.16, 0);
      const rockNonIdx = rockGeoRaw.index ? rockGeoRaw.toNonIndexed() : rockGeoRaw;
      if (rockNonIdx !== rockGeoRaw) rockGeoRaw.dispose();
      rockNonIdx.computeVertexNormals();

      const sideRockRaw = createFacetedRockGeometry(0.46, 0.92, 1.12, 0.88, 19);
      sideRockRaw.translate(0.55, 0.12, 0.26);
      const sideNonIdx = sideRockRaw.index ? sideRockRaw.toNonIndexed() : sideRockRaw;
      if (sideNonIdx !== sideRockRaw) sideRockRaw.dispose();
      sideNonIdx.computeVertexNormals();

      const rockMat = makeBatchMat({
        color: '#FFFFFF',
        roughness: 0.86,
        diffuseRoughness: 0.92,
        slot: 'rocks',
        preserveFlatShading: false,
      });
      const rockTintW = slotTintWeight('rocks', 0.12);
      const entries: BatchInstanceSpec[] = [];
      const rockMeta: { id: string; x: number; y: number; z: number; size: number; start: number; count: number }[] = [];

      legacyRocks.forEach((item, i) => {
        const { y } = groundAt(item.x, item.z, 0.45 * item.size);
        dummy.position.set(item.x, y, item.z);
        dummy.rotation.set(0, item.rotation, 0);
        dummy.scale.setScalar(item.size);
        dummy.updateMatrix();
        const mat4 = dummy.matrix.clone();
        const tone = 0.54 + (i % 4) * 0.055;
        const start = entries.length;
        entries.push({
          geoIndex: 0,
          matrix: mat4,
          color: blendInstColor(col.setRGB(tone, tone + 0.03, tone + 0.08), rockTintW),
        });
        if (i % 2 === 0) {
          entries.push({
            geoIndex: 1,
            matrix: mat4,
            color: blendInstColor(col.setRGB(tone - 0.04, tone, tone + 0.05), rockTintW),
          });
        }
        rockMeta.push({ id: item.id, x: item.x, y, z: item.z, size: item.size, start, count: entries.length - start });
      });

      const rockBatch = buildBatchedGeometryInstances({
        geometries: [
          normalizeGeometryForBatch(rockNonIdx, 0, 0),
          normalizeGeometryForBatch(sideNonIdx, 0, 0),
        ],
        material: rockMat,
        entries,
        castShadow: true,
        receiveShadow: true,
      });
      addBatchMeshes(rockBatch.batchedMesh);
      for (const rm of rockMeta) {
        const batchedEntries: BatchEntryRef[] = [];
        for (let k = 0; k < rm.count; k++) {
          batchedEntries.push(rockBatch.entryRefs[rm.start + k]);
        }
        harvestableScatter.push({
          id: rm.id,
          scatterKind: 'rock',
          rockClass: inferRockSizeClass(undefined, rm.size),
          x: rm.x,
          y: rm.y,
          z: rm.z,
          size: rm.size,
          collected: false,
          batchedEntries,
        });
      }
    }

    for (const bucket of styledBuckets.values()) {
      const geoA = buildSculptedRockGeometry(bucket.shape, bucket.shapeVar, 17, 0.72, true);
      const geoB = buildSculptedRockGeometry(bucket.shape, bucket.shapeVar, 43, 0.7, true);
      const patternTex = getOrCreateRockPatternTexture(
        bucket.pattern,
        bucket.isFlatColor ? '#F2F2F2' : bucket.primaryHex,
        bucket.isFlatColor ? '#DCDCDC' : bucket.secondaryHex,
        bucket.noise
      );
      const bucketMat = makeBatchMat({
        color: '#FFFFFF',
        roughness: bucket.shape === 'cobble' ? 0.66 : 0.88,
        diffuseRoughness: 0.9,
        map: patternTex,
        slot: 'rocks',
        preserveFlatShading: false,
      });
      const rockTintW = slotTintWeight('rocks', 0.14);
      const entries: BatchInstanceSpec[] = [];
      const bMeta: {
        id: string;
        rockClass: RockSizeClass;
        x: number;
        y: number;
        z: number;
        size: number;
      }[] = [];

      bucket.items.forEach((item, idx) => {
        const rc = inferRockSizeClass(item.rockClass, item.size);
        const footprint = rc === 'pebble' ? 0.08 : Math.min(1.8, 0.35 * item.size);
        const { y } = groundAt(item.x, item.z, footprint);
        const sinkY = rc === 'largeBoulder' ? Math.min(0.48, 0.14 * item.size) : 0;
        dummy.position.set(item.x, y - sinkY, item.z);
        dummy.rotation.set(0, item.rotation, 0);
        dummy.scale.setScalar(item.size);
        dummy.updateMatrix();
        const itemPrimary = item.rockPrimaryColor ?? item.rockColorHex ?? '#7A828C';
        entries.push({
          geoIndex: idx % 2,
          matrix: dummy.matrix.clone(),
          color: blendInstColor(
            col.set(bucket.isFlatColor ? itemPrimary : '#FFFFFF'),
            rockTintW
          ),
        });
        bMeta.push({
          id: item.id,
          rockClass: rc,
          x: item.x,
          y,
          z: item.z,
          size: item.size,
        });
      });

      const styledBatch = buildBatchedGeometryInstances({
        geometries: [
          normalizeGeometryForBatch(geoA, 0, 0),
          normalizeGeometryForBatch(geoB, 0, 0),
        ],
        material: bucketMat,
        entries,
        castShadow: bucket.castShadow,
        receiveShadow: true,
      });
      addBatchMeshes(styledBatch.batchedMesh);
      bMeta.forEach((rm, idx) => {
        harvestableScatter.push({
          id: rm.id,
          scatterKind: 'rock',
          rockClass: rm.rockClass,
          x: rm.x,
          y: rm.y,
          z: rm.z,
          size: rm.size,
          collected: false,
          batchedEntries: [styledBatch.entryRefs[idx]],
        });
      });
    }


      },
    });
  }

  // 8. BUSHES (Deleted per user request)

  // 8c. WOODLAND FERNS (BatchedMesh arching scalloped fronds)
  if (ferns.length > 0) {
    batchSteps.push({
      label: 'ferns',
      run: () => {
    const fernGeo = createFernRosetteGeometry();
    const fernMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.72,
      diffuseRoughness: 0.5,
      doubleSide: true,
      map: atlas.pineLeaves,
      bumpMap: atlas.pineLeavesBump,
      bumpScale: 0.06,
      slot: 'bushes',
    });
    const fernTintW = slotTintWeight('bushes', 0.25);
    const fernPalette = [
      new THREE.Color('#3C9A47'),
      new THREE.Color('#4EAD4E'),
      new THREE.Color('#2F8746'),
      new THREE.Color('#5DB44C'),
    ];
    const fernHeights: number[] = [];
    const entries: BatchInstanceSpec[] = ferns.map((item, i) => {
      const { y } = groundAt(item.x, item.z, 0.28 * item.size);
      fernHeights.push(y);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.set(item.size, item.size * (0.86 + (i % 4) * 0.08), item.size);
      dummy.updateMatrix();
      col.copy(fernPalette[i % fernPalette.length]).offsetHSL(((i % 5) - 2) * 0.012, 0.02, ((i % 3) - 1) * 0.03);
      return { geoIndex: 0, matrix: dummy.matrix.clone(), color: blendInstColor(col, fernTintW) };
    });
    const fernBatch = buildBatchedGeometryInstances({
      geometries: [normalizeGeometryForBatch(fernGeo, 0.11, 0)],
      material: fernMat,
      entries,
      receiveShadow: true,
    });
    addBatchMeshes(fernBatch.batchedMesh);
    ferns.forEach((item, i) => {
      harvestableScatter.push({
        id: item.id,
        scatterKind: 'fern',
        x: item.x,
        y: fernHeights[i] ?? 0,
        z: item.z,
        size: item.size,
        collected: false,
        batchedEntries: [fernBatch.entryRefs[i]],
      });
    });
      },
    });
  }

  // 8c-ii. STEMMED PINNATE FERNS (Single InstancedMesh draw call, alpha-cutout opposite-leaflet cards)
  if (stemmedFerns.length > 0) {
    batchSteps.push({
      label: 'stemmedFerns',
      run: () => {
    const stemmedGeo = createStemmedPinnateFernGeometry();
    const stemmedMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.68,
      diffuseRoughness: 0.48,
      doubleSide: true,
      map: getPinnateFernFrondTexture(),
      alphaTest: 0.34,
      vertexColors: true,
      slot: 'bushes',
    });
    const stemmedTintW = slotTintWeight('bushes', 0.16);
    const stemmedHeights: number[] = [];
    const entries: BatchInstanceSpec[] = stemmedFerns.map((item, i) => {
      const { y } = groundAt(item.x, item.z, 0.22 * item.size);
      stemmedHeights.push(y);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.set(item.size, item.size * (0.9 + (i % 4) * 0.06), item.size);
      dummy.updateMatrix();
      col.setRGB(
        0.95 + ((i % 3) - 1) * 0.04,
        0.98 + ((i % 4) - 1.5) * 0.03,
        0.92 + ((i % 3) - 1) * 0.04
      );
      return { geoIndex: 0, matrix: dummy.matrix.clone(), color: blendInstColor(col, stemmedTintW) };
    });
    const stemmedBatch = buildBatchedGeometryInstances({
      geometries: [normalizeGeometryForBatch(stemmedGeo, 0.12, 0, true)],
      material: stemmedMat,
      entries,
      receiveShadow: true,
    });
    addBatchMeshes(stemmedBatch.batchedMesh);
    stemmedFerns.forEach((item, i) => {
      harvestableScatter.push({
        id: item.id,
        scatterKind: 'fern',
        x: item.x,
        y: stemmedHeights[i] ?? 0,
        z: item.z,
        size: item.size,
        collected: false,
        batchedEntries: [stemmedBatch.entryRefs[i]],
      });
    });
      },
    });
  }

  // 8d. BROADLEAF FOREST PLANTS / HOSTAS (BatchedMesh cupped ovate leaves)
  if (broadleafs.length > 0) {
    batchSteps.push({
      label: 'broadleafs',
      run: () => {
    const broadGeo = createBroadleafPlantGeometry();
    const broadMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.68,
      diffuseRoughness: 0.5,
      doubleSide: true,
      map: atlas.birchLeaves,
      bumpMap: atlas.birchLeavesBump,
      bumpScale: 0.07,
      slot: 'bushes',
    });
    const broadTintW = slotTintWeight('bushes', 0.25);
    const broadPalette = [
      new THREE.Color('#3F9456'),
      new THREE.Color('#53AA57'),
      new THREE.Color('#347F4B'),
      new THREE.Color('#6BB554'),
    ];
    const broadHeights: number[] = [];
    const entries: BatchInstanceSpec[] = broadleafs.map((item, i) => {
      const { y } = groundAt(item.x, item.z, 0.25 * item.size);
      broadHeights.push(y);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.set(item.size, item.size * (0.9 + (i % 3) * 0.1), item.size);
      dummy.updateMatrix();
      col.copy(broadPalette[i % broadPalette.length]).offsetHSL(((i % 4) - 1.5) * 0.015, 0.02, ((i % 3) - 1) * 0.03);
      return { geoIndex: 0, matrix: dummy.matrix.clone(), color: blendInstColor(col, broadTintW) };
    });
    const broadBatch = buildBatchedGeometryInstances({
      geometries: [normalizeGeometryForBatch(broadGeo, 0.08, 0)],
      material: broadMat,
      entries,
      receiveShadow: true,
    });
    addBatchMeshes(broadBatch.batchedMesh);
    broadleafs.forEach((item, i) => {
      harvestableScatter.push({
        id: item.id,
        scatterKind: 'broadleaf',
        x: item.x,
        y: broadHeights[i] ?? 0,
        z: item.z,
        size: item.size,
        collected: false,
        batchedEntries: [broadBatch.entryRefs[i]],
      });
    });
      },
    });
  }

  // 8e. WOODLAND MUSHROOM CLUSTERS (single BatchedMesh for cream stalks + tinted caps)
  if (mushrooms.length > 0) {
    batchSteps.push({
      label: 'mushrooms',
      run: () => {
    const { stemGeo, capGeo } = createMushroomClusterGeometries();
    const mushMat = makeBatchMat({ color: '#FFFFFF', roughness: 0.68, diffuseRoughness: 0.6 });
    const stemCol = new THREE.Color('#F3EAD8');
    const capPalette = ['#C85A32', '#D98A3A', '#B8322E', '#E3C082', '#A64D2E'];
    const entries: BatchInstanceSpec[] = [];
    const mushHeights: number[] = [];

    mushrooms.forEach((item, i) => {
      const { y } = groundAt(item.x, item.z, 0.18 * item.size);
      mushHeights.push(y);
      dummy.position.set(item.x, y, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.setScalar(item.size);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();
      entries.push(
        { geoIndex: 0, matrix: mat4, color: stemCol },
        { geoIndex: 1, matrix: mat4, color: new THREE.Color(capPalette[i % capPalette.length]) }
      );
    });
    const mushBatch = buildBatchedGeometryInstances({
      geometries: [
        normalizeGeometryForBatch(stemGeo, 0, 0),
        normalizeGeometryForBatch(capGeo, 0, 0),
      ],
      material: mushMat,
      entries,
      receiveShadow: true,
    });
    addBatchMeshes(mushBatch.batchedMesh);
    mushrooms.forEach((item, i) => {
      harvestableScatter.push({
        id: item.id,
        scatterKind: 'mushroom',
        x: item.x,
        y: mushHeights[i] ?? 0,
        z: item.z,
        size: item.size,
        collected: false,
        batchedEntries: [
          mushBatch.entryRefs[i * 2],
          mushBatch.entryRefs[i * 2 + 1],
        ],
      });
    });
      },
    });
  }

  // 9. WILDFLOWERS (BatchedMesh stems/centers + BatchedMesh double-sided leaves/petals)
  if (flowers.length > 0) {
    batchSteps.push({
      label: 'flowers',
      run: () => {
    const { stemGeo, leafGeo, petalGeo: bloomGeo, centerGeo } = createDetailedWildflowerGeometries();

    const singleSidedFlowerMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.62,
      diffuseRoughness: 0.5,
      slot: 'flowerStems',
      baseTintHex: '#FFFFFF',
    });
    const doubleSidedFlowerMat = makeBatchMat({
      color: '#FFFFFF',
      roughness: 0.55,
      diffuseRoughness: 0.45,
      doubleSide: true,
      slot: 'flowerPetals',
      baseTintHex: '#FFFFFF',
    });
    const petalTintW = slotTintWeight('flowerPetals', 0.35);
    const stemTintW = slotTintWeight('flowerStems', 0.2);

    const petalPalette = ['#FB7185', '#FBBF24', '#F8FAFC', '#C084FC', '#FF6B4A', '#60A5FA', '#FDE047', '#F472B6'];
    const stemBaseCol = new THREE.Color('#3F873B');
    const leafBaseCol = new THREE.Color('#54AB49');
    const centerBaseCol = new THREE.Color('#FACC15');

    const singleEntries: BatchInstanceSpec[] = [];
    const doubleEntries: BatchInstanceSpec[] = [];
    const cliffLedgePositions: { x: number; y: number; z: number; size: number; rot: number }[] = [];
    const flowerHeights: number[] = [];

    flowers.forEach((item, i) => {
      const centerY = sampleTerrainHeight(terrain, item.x, item.z);
      const { y, maxSlope } = groundAt(item.x, item.z, 0.42 * item.size);
      let flowerY = y;
      if (maxSlope > 0.32) {
        flowerY = centerY;
        cliffLedgePositions.push({ x: item.x, y: centerY, z: item.z, size: item.size, rot: item.rotation });
      }
      flowerHeights.push(flowerY);
      dummy.position.set(item.x, flowerY, item.z);
      dummy.rotation.set(0, item.rotation, 0);
      dummy.scale.setScalar(item.size);
      dummy.updateMatrix();
      const mat4 = dummy.matrix.clone();

      singleEntries.push(
        { geoIndex: 0, matrix: mat4, color: blendInstColor(stemBaseCol, stemTintW) },
        { geoIndex: 1, matrix: mat4, color: centerBaseCol }
      );
      doubleEntries.push(
        { geoIndex: 0, matrix: mat4, color: blendInstColor(leafBaseCol, stemTintW) },
        { geoIndex: 1, matrix: mat4, color: blendInstColor(col.set(petalPalette[i % petalPalette.length]), petalTintW) }
      );
    });

    const singleBatch = buildBatchedGeometryInstances({
      geometries: [
        normalizeGeometryForBatch(stemGeo, 0.14, 0),
        normalizeGeometryForBatch(centerGeo, 0.14, 0),
      ],
      material: singleSidedFlowerMat,
      entries: singleEntries,
    });
    const doubleBatch = buildBatchedGeometryInstances({
      geometries: [
        normalizeGeometryForBatch(leafGeo, 0.14, 0),
        normalizeGeometryForBatch(bloomGeo, 0.14, 0),
      ],
      material: doubleSidedFlowerMat,
      entries: doubleEntries,
    });
    addBatchMeshes(singleBatch.batchedMesh, doubleBatch.batchedMesh);
    flowers.forEach((item, i) => {
      harvestableScatter.push({
        id: item.id,
        scatterKind: 'flower',
        x: item.x,
        y: flowerHeights[i] ?? 0,
        z: item.z,
        size: item.size,
        collected: false,
        batchedEntries: [
          singleBatch.entryRefs[i * 2],
          singleBatch.entryRefs[i * 2 + 1],
          doubleBatch.entryRefs[i * 2],
          doubleBatch.entryRefs[i * 2 + 1],
        ],
      });
    });

    if (cliffLedgePositions.length > 0) {
      const padGeo = new THREE.CylinderGeometry(0.62, 0.44, 1.15, 6);
      padGeo.translate(0, -0.575, 0);
      const padBatch = buildBatchedGeometryInstances({
        geometries: [normalizeGeometryForBatch(padGeo, 0, 0)],
        material: makeBatchMat({ color: '#5A8A45', roughness: 0.88, diffuseRoughness: 0.9, map: atlas.moss }),
        entries: cliffLedgePositions.map((p) => {
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.rot, 0);
          dummy.scale.setScalar(p.size);
          dummy.updateMatrix();
          return { geoIndex: 0, matrix: dummy.matrix.clone(), color: whiteCol };
        }),
        receiveShadow: true,
      });
      addBatchMeshes(padBatch.batchedMesh);
    }
      },
    });
  }

  // 9b. PREMADE & FLOWER/PLANT-MAKER SCATTER INSTANCES
  if (botanicalItems.length > 0) {
    batchSteps.push({
      label: 'botanicalScatter',
      run: () => {
        const protoCache = new Map<string, THREE.Group>();
        const sharedBotanicalMats = new Set<THREE.Material>();

        for (const item of botanicalItems) {
          const cacheKey = item.customAssetId
            ? `asset:${item.customAssetId}`
            : item.botanicalPresetId ?? '';
          if (!cacheKey) continue;

          let proto = protoCache.get(cacheKey);
          if (!proto) {
            if (item.customAssetId) {
              const meta = customAssets.find((a) => a.id === item.customAssetId);
              if (meta?.bushRecipe) {
                proto = buildBushGroupFromRecipe(meta.bushRecipe, { detail: 'world' });
                applyBotwStyleToObject(proto, style, {
                  rimStrengthScale: 0.78,
                  shadowLiftScale: 0.85,
                });
                protoCache.set(cacheKey, proto);
              } else if (meta?.objectRecipe && meta.objectRecipe.parts.length > 0) {
                const built = buildObjectMakerSceneGroup(meta.objectRecipe);
                proto = built.root;
                applyBotwStyleToObject(proto, style, {
                  rimStrengthScale: 0.78,
                  shadowLiftScale: 0.85,
                });
                protoCache.set(cacheKey, proto);
              } else {
                customItems.push(item);
                continue;
              }
            } else if (item.botanicalPresetId) {
              if (item.botanicalPresetId.startsWith('bush:')) {
                const builtBush = buildBushByPresetKey(item.botanicalPresetId);
                if (!builtBush) continue;
                proto = builtBush;
                applyBotwStyleToObject(proto, style, {
                  rimStrengthScale: 0.78,
                  shadowLiftScale: 0.85,
                });
                protoCache.set(cacheKey, proto);
              } else {
                const doc = buildBotanicalPresetDocByKey(item.botanicalPresetId);
                if (!doc) continue;
                const built = buildObjectMakerSceneGroup(doc);
                proto = built.root;
                applyBotwStyleToObject(proto, style, {
                  rimStrengthScale: 0.78,
                  shadowLiftScale: 0.85,
                });
                protoCache.set(cacheKey, proto);
              }
            }
          }

          if (!proto) continue;
          const clone = proto.clone(true);
          clone.traverse((ch) => {
            const m = (ch as THREE.Mesh).material;
            if (m && !Array.isArray(m)) sharedBotanicalMats.add(m);
          });
          const { y } = groundAt(item.x, item.z, 0.18 * item.size);
          clone.position.set(item.x, y - 0.04 * item.size, item.z);
          clone.rotation.set(0, item.rotation, 0);
          clone.scale.setScalar(item.size * 0.45);
          _customScatterGroups.add(clone);

          harvestableScatter.push({
            id: item.id,
            scatterKind:
              item.kind === 'plant'
                ? 'broadleaf'
                : item.kind === 'bush'
                ? 'bush'
                : 'flower',
            x: item.x,
            y,
            z: item.z,
            size: item.size,
            collected: false,
            hp: item.kind === 'plant' || item.kind === 'bush' ? 2 : 1,
            maxHp: item.kind === 'plant' || item.kind === 'bush' ? 2 : 1,
            batchedEntries: [],
            group: clone,
          });
        }
      },
    });
  }

  // 10. GNARLED SWAMP DEAD TREES WITH HANGING SPANISH MOSS
  if (deadTrees.length > 0) {
    batchSteps.push({
      label: 'deadTrees',
      run: () => {
        const varA = createDeadSwampTreeGeometries(1);
        const varB = createDeadSwampTreeGeometries(2);

        const deadBarkMat = makeBatchMat({
          color: '#FFFFFF',
          roughness: 0.94,
          diffuseRoughness: 0.9,
          map: atlas.oakBark,
          bumpMap: atlas.oakBarkBump,
          bumpScale: 0.18,
          slot: 'treeBark',
        });
        const mossDrapeMat = makeBatchMat({
          color: '#FFFFFF',
          roughness: 0.92,
          diffuseRoughness: 0.56,
          doubleSide: true,
          slot: 'bushes',
        });

        const barkEntries: BatchInstanceSpec[] = [];
        const mossEntries: BatchInstanceSpec[] = [];
        const barkPalette = [
          new THREE.Color('#564F47'),
          new THREE.Color('#47423B'),
          new THREE.Color('#625A4E'),
          new THREE.Color('#3E3B35'),
        ];
        const mossPalette = [
          new THREE.Color('#7B8D72'),
          new THREE.Color('#6B7E65'),
          new THREE.Color('#8A9A7F'),
          new THREE.Color('#5E7059'),
        ];

        deadTrees.forEach((item, i) => {
          const { y } = groundAt(item.x, item.z, 0.35);
          dummy.position.set(item.x, y, item.z);
          dummy.rotation.set(
            Math.sin(i * 2.1) * 0.04,
            item.rotation,
            Math.cos(i * 1.7) * 0.04
          );
          dummy.scale.setScalar(Math.max(0.85, item.size * 1.08));
          dummy.updateMatrix();
          const mat4 = dummy.matrix.clone();
          const vIdx = i % 2;
          barkEntries.push({
            geoIndex: vIdx,
            matrix: mat4,
            color: barkPalette[i % barkPalette.length].clone().offsetHSL(0, 0, ((i % 3) - 1) * 0.03),
          });
          mossEntries.push({
            geoIndex: vIdx,
            matrix: mat4,
            color: mossPalette[i % mossPalette.length].clone().offsetHSL(((i % 3) - 1) * 0.015, 0, ((i % 4) - 1.5) * 0.025),
          });
        });

        const barkBatch = buildBatchedGeometryInstances({
          geometries: [
            normalizeGeometryForBatch(varA.barkGeo, 0, 0),
            normalizeGeometryForBatch(varB.barkGeo, 0, 0),
          ],
          material: deadBarkMat,
          entries: barkEntries,
          castShadow: true,
          receiveShadow: true,
        });
        const mossBatch = buildBatchedGeometryInstances({
          geometries: [
            normalizeGeometryForBatch(varA.mossGeo, 0.024, 0.4),
            normalizeGeometryForBatch(varB.mossGeo, 0.024, 0.4),
          ],
          material: mossDrapeMat,
          entries: mossEntries,
          castShadow: false,
          receiveShadow: true,
        });
        addBatchMeshes(barkBatch.batchedMesh, mossBatch.batchedMesh);
      },
    });
  }

  // 11. FLOATING POND LILYPADS & LOTUS BLOSSOMS
  if (lilypads.length > 0) {
    batchSteps.push({
      label: 'lilypads',
      run: () => {
        const { padSingleGeo, padTwinGeo, bloomPetalGeo, bloomCenterGeo } = createLilypadGeometries();
        const padMat = makeBatchMat({
          color: '#FFFFFF',
          roughness: 0.46,
          diffuseRoughness: 0.42,
          doubleSide: true,
          slot: 'bushes',
        });
        const bloomMat = makeBatchMat({
          color: '#FFFFFF',
          roughness: 0.42,
          diffuseRoughness: 0.35,
          doubleSide: true,
          slot: 'flowerPetals',
        });

        const bodies = terrain.waterBodies ?? [];
        const waterSurfaceAt = (x: number, z: number): number => {
          for (const wb of bodies) {
            if (wb.kind === 'lake' || wb.kind === 'pond') {
              const rx = Math.max(2, wb.radiusX) * 1.22;
              const rz = Math.max(2, wb.radiusZ) * 1.22;
              const u = Math.hypot((x - wb.center[0]) / rx, (z - wb.center[1]) / rz);
              if (u <= 1.0) return IslandTerrain.waterLevel + wb.waterLevelOffset + 0.03;
            } else if ((wb.kind === 'river' || wb.kind === 'stream') && wb.points && wb.points.length >= 2) {
              const rTol = Math.max(2, wb.width * 0.68);
              for (let k = 0; k < wb.points.length - 1; k++) {
                const [ax, az] = wb.points[k];
                const [bx, bz] = wb.points[k + 1];
                const abx = bx - ax;
                const abz = bz - az;
                const lenSq = abx * abx + abz * abz || 1;
                const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / lenSq));
                if (Math.hypot(x - (ax + abx * t), z - (az + abz * t)) <= rTol) {
                  return IslandTerrain.waterLevel + wb.waterLevelOffset + 0.03;
                }
              }
            }
          }
          return IslandTerrain.waterLevel + 0.025;
        };

        const padPalette = [
          new THREE.Color('#479444'),
          new THREE.Color('#3B823B'),
          new THREE.Color('#56A349'),
          new THREE.Color('#407D42'),
        ];
        const bloomPalette = [
          new THREE.Color('#FFF8FA'),
          new THREE.Color('#FBCFE8'),
          new THREE.Color('#FDE68A'),
          new THREE.Color('#FCE7F3'),
        ];
        const centerCol = new THREE.Color('#FACC15');

        const padEntries: BatchInstanceSpec[] = [];
        const bloomEntries: BatchInstanceSpec[] = [];

        lilypads.forEach((item, i) => {
          const waterY = waterSurfaceAt(item.x, item.z);
          const bedY = sampleTerrainHeight(terrain, item.x, item.z);
          if (bedY > waterY - 0.05) return; // keep strictly inside real water basins

          dummy.position.set(item.x, waterY + 0.016, item.z);
          dummy.rotation.set(0, item.rotation, 0);
          dummy.scale.setScalar(item.size);
          dummy.updateMatrix();
          const mat4 = dummy.matrix.clone();

          padEntries.push({
            geoIndex: i % 3 === 0 ? 1 : 0,
            matrix: mat4,
            color: padPalette[i % padPalette.length].clone().offsetHSL(((i % 5) - 2) * 0.012, 0, ((i % 3) - 1) * 0.03),
          });

          // ~38% of pads carry a delicate blooming lotus
          if (i % 5 === 0 || i % 7 === 0) {
            bloomEntries.push(
              { geoIndex: 0, matrix: mat4, color: bloomPalette[i % bloomPalette.length] },
              { geoIndex: 1, matrix: mat4, color: centerCol }
            );
          }
        });

        if (padEntries.length > 0) {
          const padBatch = buildBatchedGeometryInstances({
            geometries: [
              normalizeGeometryForBatch(padSingleGeo, 0.008, 0),
              normalizeGeometryForBatch(padTwinGeo, 0.008, 0),
            ],
            material: padMat,
            entries: padEntries,
            receiveShadow: true,
          });
          addBatchMeshes(padBatch.batchedMesh);
        } else {
          padSingleGeo.dispose();
          padTwinGeo.dispose();
        }

        if (bloomEntries.length > 0) {
          const bloomBatch = buildBatchedGeometryInstances({
            geometries: [
              normalizeGeometryForBatch(bloomPetalGeo, 0.008, 0),
              normalizeGeometryForBatch(bloomCenterGeo, 0.008, 0),
            ],
            material: bloomMat,
            entries: bloomEntries,
          });
          addBatchMeshes(bloomBatch.batchedMesh);
        } else {
          bloomPetalGeo.dispose();
          bloomCenterGeo.dispose();
        }
      },
    });
  }

  return {
    stylizedCanopyTrees,
    fallbackLeafHex,
    pushForestRecords,
    batchSteps,
    customItems,
    groundAt,
  };
}

export function buildDistantVista(
  level: GameLevel,
  customAssets: CustomAssetMeta[],
  style: VisualStyleId,
  innerRadius: number
): THREE.Group;
export function buildDistantVista(
  level: GameLevel,
  customAssets: CustomAssetMeta[],
  style: VisualStyleId,
  innerRadius: number,
  deferSignal: AbortSignal | undefined,
  targetContainer: THREE.Group
): Promise<THREE.Group | null>;
export function buildDistantVista(
  level: GameLevel,
  customAssets: CustomAssetMeta[],
  style: VisualStyleId,
  innerRadius: number,
  deferSignal?: AbortSignal,
  targetContainer?: THREE.Group
): THREE.Group | Promise<THREE.Group | null> {
  const vistaGroup = new THREE.Group();
  const preset: VistaPresetId = level.vistaPreset ?? 'alpineValley';
  const isIOS = isIOSDevice();
  const baseDensity = THREE.MathUtils.clamp(
    level.vistaDensity ?? 0.85,
    0.1,
    isIOS ? 0.42 : 1.5
  );
  const treeDensity = THREE.MathUtils.clamp(
    level.vistaTreeDensity ?? baseDensity,
    0,
    isIOS ? 0.36 : 1.5
  );
  const mountainScale = THREE.MathUtils.clamp(level.vistaMountainScale ?? 1.0, 0, 1.8);
  const treeScaleMult = THREE.MathUtils.clamp(level.vistaTreeScale ?? 1.0, 0.5, 2.2);
  const vistaDistOffset = THREE.MathUtils.clamp(level.vistaDistance ?? 0, -40, 280);
  const effectiveInnerRadius = Math.max(innerRadius < 140 ? 68 : 145, innerRadius + vistaDistOffset);
  const ringBandSpan = 270 + Math.max(0, vistaDistOffset) * 0.38;
  const outerRadius = effectiveInnerRadius + ringBandSpan;

  const items = level.vistaItems ?? [];
  if (preset === 'none' && items.length === 0) {
    if (targetContainer) targetContainer.add(vistaGroup);
    return vistaGroup;
  }

  const biome = getBiome(level.biome);
  const atlas = getTerrainTextureAtlas();

  const coniferVistaCfg = resolveEffectiveVistaTreeConfig(level, 'conifer');
  const oakVistaCfg = resolveEffectiveVistaTreeConfig(level, 'oak');
  const birchVistaCfg = resolveEffectiveVistaTreeConfig(level, 'birch');

  const vistaMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const makeVistaMat = (color: string) => {
    let mat = vistaMatCache.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.88,
        metalness: 0.02,
        flatShading: style !== 'celToon',
      });
      vistaMatCache.set(color, mat);
    }
    return mat;
  };
  const vistaBotwCache = new Map<THREE.Material, THREE.Material>();
  const vistaTimeUniform = getSharedBotwUniforms().uTime;

  const steps: DeferredStep[] = [];

  if (preset !== 'none') {
    const pinePts: { x: number; y: number; z: number; s: number; rot: number }[] = [];
    const oakPts: { x: number; y: number; z: number; s: number; rot: number }[] = [];
    const birchPts: { x: number; y: number; z: number; s: number; rot: number }[] = [];
    const rockPts: { x: number; y: number; z: number; s: number; rot: number }[] = [];

    steps.push({
      label: 'vistaTerrain',
      run: () => {
        // 1. High-Resolution Continuous Polar-Grid Distant Foothills, Stratified Ledges & Alpine Mountain Ring
        const radialSegs = isIOS ? 22 : 40;
        const angSegs = isIOS ? 88 : 180;
        const vPos = new Float32Array((radialSegs + 1) * (angSegs + 1) * 3);
        const vCol = new Float32Array((radialSegs + 1) * (angSegs + 1) * 3);
        const vIdx: number[] = [];

        const grassC = new THREE.Color(biome.ground).lerp(new THREE.Color('#478242'), 0.38);
        const mossC = new THREE.Color(biome.detail).lerp(new THREE.Color('#2E5936'), 0.48);
        const rockC = new THREE.Color(preset === 'volcanicPeaks' ? '#494754' : '#6A717D');
        const capC = new THREE.Color(preset === 'volcanicPeaks' ? '#7D3B2B' : '#EFF5FA');
        const sandTintC = new THREE.Color('#B8A377');
        const tmpC = new THREE.Color();

        for (let r = 0; r <= radialSegs; r++) {
          const rt = r / radialSegs;
          const rad = effectiveInnerRadius + rt * rt * (outerRadius - effectiveInnerRadius);
          for (let a = 0; a <= angSegs; a++) {
            const theta = (a / angSegs) * Math.PI * 2;
            const vx = Math.cos(theta) * rad;
            const vz = Math.sin(theta) * rad;
            const h = evaluateVistaHeight(vx, vz, effectiveInnerRadius, preset, mountainScale);
            const vi = r * (angSegs + 1) + a;
            vPos[vi * 3] = vx;
            vPos[vi * 3 + 1] = h;
            vPos[vi * 3 + 2] = vz;

            if (h < IslandTerrain.waterLevel + 0.9) {
              tmpC.copy(rockC).lerp(sandTintC, 0.42);
            } else if (h < 9) {
              tmpC.copy(grassC).lerp(mossC, (h - IslandTerrain.waterLevel) / 11);
            } else if (h < 23) {
              tmpC.copy(mossC).lerp(rockC, (h - 9) / 14);
            } else {
              tmpC.copy(rockC).lerp(capC, Math.min(1, (h - 23) / 19));
            }
            vCol[vi * 3] = tmpC.r;
            vCol[vi * 3 + 1] = tmpC.g;
            vCol[vi * 3 + 2] = tmpC.b;
          }
        }

        for (let r = 0; r < radialSegs; r++) {
          for (let a = 0; a < angSegs; a++) {
            const i0 = r * (angSegs + 1) + a;
            const i1 = i0 + 1;
            const i2 = (r + 1) * (angSegs + 1) + a;
            const i3 = i2 + 1;
            vIdx.push(i0, i1, i2, i1, i3, i2);
          }
        }

        const landGeo = new THREE.BufferGeometry();
        landGeo.setAttribute('position', new THREE.BufferAttribute(vPos, 3));
        landGeo.setAttribute('color', new THREE.BufferAttribute(vCol, 3));
        landGeo.setIndex(vIdx);
        landGeo.computeVertexNormals();

        // Stratified grey granite cliff shader with horizontal sedimentary bands, white snow ledges & evergreen shelves
        const isVolcanicVista = preset === 'volcanicPeaks';
        const landMat = new MeshStandardNodeMaterial({
          vertexColors: true,
          roughness: 0.92,
          metalness: 0.02,
          flatShading: false,
        });
        landMat.colorNode = Fn(() => {
          const wp = positionWorld;
          const wn = normalize(normalWorld);
          const vColAttr = attribute('color', 'vec3');
          const slope = clamp(float(1.0).sub(abs(wn.y)), 0.0, 1.0);
          const elev = wp.y;

          // Multi-frequency tectonic strata + carved vertical/diagonal couloir crevices for rich distance legibility
          const strataWarp = sin(wp.x.mul(0.018).add(wp.z.mul(0.015)))
            .mul(2.4)
            .add(cos(wp.z.mul(0.032).sub(wp.x.mul(0.024))).mul(1.2));
          const band1 = sin(elev.mul(0.46).add(strataWarp)).mul(0.5).add(0.5);
          const band2 = sin(elev.mul(1.28).sub(strataWarp.mul(1.4))).mul(0.5).add(0.5);
          const strataShade = band1.mul(0.65).add(band2.mul(0.35));

          // Sculpted rock crevices & steep erosion gullies (dark slate-indigo fissures cutting down mountain faces)
          const gully1 = abs(sin(wp.x.mul(0.055).add(wp.z.mul(0.042)).add(sin(elev.mul(0.16)).mul(0.9))));
          const gully2 = abs(sin(wp.x.mul(0.115).sub(wp.z.mul(0.092)).add(cos(elev.mul(0.28)).mul(0.65))));
          const creviceMask = float(1.0)
            .sub(smoothstep(0.04, 0.34, gully1))
            .mul(0.65)
            .add(float(1.0).sub(smoothstep(0.05, 0.28, gully2)).mul(0.45));
          const creviceAO = clamp(creviceMask.mul(smoothstep(0.14, 0.45, slope)), 0.0, 0.85);

          // Rich layered granite & slate palette: deep shadowed crevices, cool granite midtones, warm weathered ribs
          const abyssCrevice = isVolcanicVista ? vec3(0.11, 0.1, 0.14) : vec3(0.14, 0.18, 0.24);
          const darkSlate = isVolcanicVista ? vec3(0.18, 0.17, 0.21) : vec3(0.24, 0.28, 0.34);
          const midGranite = isVolcanicVista ? vec3(0.32, 0.29, 0.33) : vec3(0.43, 0.47, 0.52);
          const warmRib = isVolcanicVista ? vec3(0.46, 0.32, 0.25) : vec3(0.58, 0.57, 0.54);

          const rockCol = mix(darkSlate, midGranite, smoothstep(0.18, 0.72, strataShade)).toVar();
          const ribLayer = smoothstep(0.74, 0.93, band1.mul(0.55).add(band2.mul(0.45)));
          rockCol.assign(mix(rockCol, warmRib, ribLayer.mul(0.44)));
          rockCol.assign(mix(rockCol, abyssCrevice, creviceAO.mul(0.68)));

          // Expose stratified rock on cliffs (slope > 0.22) and upper mountain flanks (elev > 11m)
          const cliffRockMask = smoothstep(0.18, 0.46, slope);
          const elevRockMask = smoothstep(11.0, 24.0, elev).mul(0.78);
          const rockMask = clamp(max(cliffRockMask, elevRockMask), 0.0, 1.0);

          const baseCol = mix(vColAttr, rockCol, rockMask).toVar();

          // Lush dark alpine evergreen/pine forest bands tucked along mid-elevation shelves & ridges
          const ledgeFlat = float(1.0).sub(smoothstep(0.18, 0.44, slope));
          const midLedgeMask = ledgeFlat
            .mul(smoothstep(3.5, 11.0, elev))
            .mul(float(1.0).sub(smoothstep(26.0, 38.0, elev)));
          const forestTex = sin(wp.x.mul(0.19).add(cos(wp.z.mul(0.17)).mul(1.8))).mul(0.5).add(0.5);
          const alpinePineTone = mix(vec3(0.11, 0.24, 0.15), vec3(0.2, 0.36, 0.22), forestTex);
          baseCol.assign(mix(baseCol, alpinePineTone, midLedgeMask.mul(0.72)));

          // Refined alpine snow: frost-dusted high summits & delicate gully/ledge veins so rock & crevices stay bold
          if (!isVolcanicVista) {
            const snowNoise = sin(wp.x.mul(0.035).add(wp.z.mul(0.028))).mul(3.4);
            const highSnow = smoothstep(31.0, 46.0, elev.add(snowNoise));
            const ledgeSnow = ledgeFlat
              .mul(smoothstep(23.5, 34.0, elev.add(snowNoise.mul(0.7))))
              .mul(0.62);
            const gullySnowVein = creviceAO
              .mul(smoothstep(21.0, 33.0, elev))
              .mul(0.36);
            const sheerShed = float(1.0).sub(smoothstep(0.34, 0.64, slope).mul(0.88));
            const snowMask = clamp(
              max(max(highSnow.mul(sheerShed), ledgeSnow), gullySnowVein),
              0.0,
              0.82
            );
            const snowTone = mix(vec3(0.74, 0.81, 0.9), vec3(0.92, 0.95, 0.98), smoothstep(0.28, 0.88, wn.y));
            baseCol.assign(mix(baseCol, snowTone, snowMask));
          }

          return vec4(baseCol, float(1.0));
        })();

        const landMesh = new THREE.Mesh(landGeo, landMat);
        landMesh.receiveShadow = false;
        applyBotwStyleToObject(landMesh, style, { rimStrengthScale: 0.72, shadowLiftScale: 0.82 });
        vistaGroup.add(landMesh);

        // Light, wispy clouds drifting softly around the tallest distant mountain peaks (1 instanced draw call)
        if (mountainScale > 0.15) {
          const peakCloudPts: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number }> = [];
          const cloudSampleRings = 3;
          for (let ci = 0; ci < 96 && peakCloudPts.length < 34; ci++) {
            const theta = (ci * 2.399963 + 0.4) % (Math.PI * 2);
            const ringIdx = ci % cloudSampleRings;
            const dist = effectiveInnerRadius + 38 + ringIdx * (ringBandSpan * 0.24) + ((ci * 19.3) % 34);
            const cx = Math.cos(theta) * dist;
            const cz = Math.sin(theta) * dist;
            const peakY = evaluateVistaHeight(cx, cz, effectiveInnerRadius, preset, mountainScale);
            if (peakY < 24 * Math.max(0.7, Math.min(1.25, mountainScale))) continue;
            // Tuck wisps slightly below and across the summit crest so the peaks pierce gracefully through
            const cloudY = peakY - 1.5 + ((ci % 5) - 2) * 2.2;
            const sx = 24 + (ci % 4) * 9;
            const sy = 4.2 + (ci % 3) * 1.6;
            const sz = 14 + ((ci + 2) % 4) * 6;
            peakCloudPts.push({ x: cx, y: cloudY, z: cz, sx, sy, sz, rot: theta + Math.PI * 0.5 });
          }

          if (peakCloudPts.length > 0) {
            const wispGeo = new THREE.IcosahedronGeometry(1, 2);
            const wispMat = new MeshBasicNodeMaterial({
              transparent: true,
              depthWrite: false,
              fog: false,
            });
            wispMat.positionNode = Fn(() => {
              const p = positionLocal.toVar();
              const drift = sin(vistaTimeUniform.mul(0.09).add(positionLocal.z.mul(1.6))).mul(0.14);
              const bob = cos(vistaTimeUniform.mul(0.07).add(positionLocal.x.mul(1.4))).mul(0.06);
              p.x.addAssign(drift);
              p.y.addAssign(bob);
              return p;
            })();
            wispMat.colorNode = Fn(() => {
              const ly = clamp(positionLocal.y.mul(0.5).add(0.5), 0.0, 1.0);
              const cloudCol = mix(vec3(0.74, 0.83, 0.94), vec3(0.97, 0.98, 1.0), ly);
              return vec4(cloudCol, float(1.0));
            })();
            wispMat.opacityNode = Fn(() => {
              // Soft volumetric puff falloff: opaque core fading smoothly to 0 at silhouette edges
              const edgeSoft = pow(clamp(abs(normalize(normalView).z), 0.0, 1.0), float(1.85));
              const wispNoise = sin(positionWorld.x.mul(0.065).add(vistaTimeUniform.mul(0.12)))
                .mul(cos(positionWorld.z.mul(0.055).sub(vistaTimeUniform.mul(0.08))))
                .mul(0.28)
                .add(0.72);
              return clamp(edgeSoft.mul(wispNoise).mul(0.46), 0.0, 0.48);
            })();

            const cloudInst = new THREE.InstancedMesh(wispGeo, wispMat, peakCloudPts.length);
            cloudInst.name = 'VistaMountainSummitClouds';
            cloudInst.castShadow = false;
            cloudInst.receiveShadow = false;
            cloudInst.renderOrder = 2;
            const cDummy = new THREE.Object3D();
            for (let i = 0; i < peakCloudPts.length; i++) {
              const cp = peakCloudPts[i];
              cDummy.position.set(cp.x, cp.y, cp.z);
              cDummy.rotation.set(0, cp.rot, 0);
              cDummy.scale.set(cp.sx, cp.sy, cp.sz);
              cDummy.updateMatrix();
              cloudInst.setMatrixAt(i, cDummy.matrix);
            }
            cloudInst.instanceMatrix.needsUpdate = true;
            vistaGroup.add(cloudInst);
          }
        }
        if (targetContainer) {
          targetContainer.add(vistaGroup);
        }

        const sampleVistaBaseY = (vx: number, vz: number, centerY: number): number => {
          const r = 3.5;
          const hN = evaluateVistaHeight(vx, vz - r, effectiveInnerRadius, preset, mountainScale);
          const hS = evaluateVistaHeight(vx, vz + r, effectiveInnerRadius, preset, mountainScale);
          const hE = evaluateVistaHeight(vx + r, vz, effectiveInnerRadius, preset, mountainScale);
          const hW = evaluateVistaHeight(vx - r, vz, effectiveInnerRadius, preset, mountainScale);
          const minH = Math.min(centerY, hN, hS, hE, hW);
          const sag = Math.max(0, centerY - (hN + hS) * 0.5, centerY - (hE + hW) * 0.5);
          return minH - 0.55 - Math.min(0.65, sag * 0.5);
        };

        const treeSpan = Math.min(220, ringBandSpan * 0.66);
        const maxTreeElev = 42 * Math.max(0.85, Math.min(1.35, mountainScale));
        const totalTreeSamples = treeDensity > 0 ? Math.round(920 * treeDensity) : 0;
        for (let i = 0; i < totalTreeSamples; i++) {
          const theta = (i * 2.399963) % (Math.PI * 2);
          const dist = effectiveInnerRadius + 14 + ((i * 37.7) % treeSpan);
          const vx = Math.cos(theta) * dist;
          const vz = Math.sin(theta) * dist;
          const y = evaluateVistaHeight(vx, vz, effectiveInnerRadius, preset, mountainScale);
          if (y < IslandTerrain.waterLevel + 0.65 || y > maxTreeElev) continue;

          const baseY = sampleVistaBaseY(vx, vz, y);
          const rot = (i * 1.13) % (Math.PI * 2);
          const elevScale = y > 24 ? 0.82 : 1.0;
          const scale = (1.65 + (i % 5) * 0.35) * elevScale;

          const isVistaJungle =
            level.rpgConfig?.scenario === 'jungleRuins' ||
            (level.gameplayMode === 'rpg' && level.biome === 'swamp');

          if (isVistaJungle) {
            oakPts.push({ x: vx, y: baseY, z: vz, s: scale * 1.18, rot });
          } else if (y > 7.5 || i % 5 < 3) {
            // Mountain ledges & upper foothills richly forested with evergreen conifers
            pinePts.push({ x: vx, y: baseY, z: vz, s: scale * 1.18, rot });
          } else if (i % 5 === 3) {
            oakPts.push({ x: vx, y: baseY, z: vz, s: scale * 1.1, rot });
          } else {
            birchPts.push({ x: vx, y: baseY, z: vz, s: scale * 1.05, rot });
          }
        }

        const rockSampleCount =
          mountainScale > 0.05
            ? Math.round(260 * Math.max(0.2, Math.min(1.5, baseDensity * Math.max(0.4, mountainScale))))
            : 0;
        for (let i = 0; i < rockSampleCount; i++) {
          const theta = (i * 2.399963 + 0.85) % (Math.PI * 2);
          const dist = effectiveInnerRadius + 16 + ((i * 53.3) % treeSpan);
          const vx = Math.cos(theta) * dist;
          const vz = Math.sin(theta) * dist;
          const y = evaluateVistaHeight(vx, vz, effectiveInnerRadius, preset, mountainScale);
          if (y < IslandTerrain.waterLevel + 0.65 || y > maxTreeElev + 16) continue;
          const baseY = sampleVistaBaseY(vx, vz, y);
          const rot = (i * 1.71) % (Math.PI * 2);
          const scale = 1.9 + (i % 5) * 0.48;
          rockPts.push({ x: vx, y: baseY, z: vz, s: scale * 1.32, rot });
        }
      },
    });

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const whiteTint = new THREE.Color('#FFFFFF');

    const makeVistaBatchMat = (
      color: string,
      map?: THREE.Texture,
      roughness = 0.86,
      diffuseRoughness = 0.82,
      isEvergreen = false
    ) =>
      createScatterBatchMaterialInstance({
        style,
        timeUniform: vistaTimeUniform,
        color,
        roughness,
        diffuseRoughness,
        isEvergreen,
        map: map ?? null,
      });

    steps.push({
      label: 'vistaPines',
      run: () => {
        if (pinePts.length === 0) return;
        const pineBase = new THREE.Color(biome.detail).lerp(new THREE.Color('#3F8D3B'), 0.68);
        if (coniferVistaCfg) {
          const grp = buildVistaTreeSpeciesInstancedGroup({
            config: coniferVistaCfg,
            speciesKey: 'conifer',
            style,
            placements: pinePts,
            treeScaleMultiplier: treeScaleMult,
            fallbackBaseColor: `#${pineBase.getHexString()}`,
            sceneryTextures: level.sceneryTextures,
          });
          vistaGroup.add(grp);
          return;
        }
        const pTrunk = new THREE.CylinderGeometry(0.18, 0.38, 3.4, 9);
        pTrunk.translate(0, 1.38, 0);
        const pCone = createDetailedPineTierGeometry(1.82, 4.4, 9, 2);
        pCone.translate(0, 4.35, 0);
        const trunkEntries: BatchInstanceSpec[] = [];
        const crownEntries: BatchInstanceSpec[] = [];
        pinePts.forEach((p, idx) => {
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.rot, 0);
          dummy.scale.setScalar(p.s * treeScaleMult);
          dummy.updateMatrix();
          const mat4 = dummy.matrix.clone();
          trunkEntries.push({ geoIndex: 0, matrix: mat4, color: whiteTint });
          crownEntries.push({
            geoIndex: 0,
            matrix: mat4,
            color: tint.copy(pineBase).offsetHSL(0, 0, ((idx % 3) - 1) * 0.04).clone(),
          });
        });
        vistaGroup.add(
          buildBatchedGeometryInstances({
            geometries: [normalizeGeometryForBatch(pTrunk, 0, 0)],
            material: makeVistaBatchMat('#FFFFFF', atlas.pineBark, 0.88, 0.9),
            entries: trunkEntries,
          }).batchedMesh,
          buildBatchedGeometryInstances({
            geometries: [normalizeGeometryForBatch(pCone, 0, 0)],
            material: makeVistaBatchMat('#FFFFFF', atlas.pineLeaves, 0.84, 0.45, true),
            entries: crownEntries,
          }).batchedMesh
        );
      },
    });

    steps.push({
      label: 'vistaOaks',
      run: () => {
        if (oakPts.length === 0) return;
        const oakBase = new THREE.Color(biome.ground).lerp(new THREE.Color('#4E9A3F'), 0.6);
        if (oakVistaCfg) {
          const grp = buildVistaTreeSpeciesInstancedGroup({
            config: oakVistaCfg,
            speciesKey: 'oak',
            style,
            placements: oakPts,
            treeScaleMultiplier: treeScaleMult,
            fallbackBaseColor: `#${oakBase.getHexString()}`,
            sceneryTextures: level.sceneryTextures,
          });
          vistaGroup.add(grp);
          return;
        }
        const oTrunk = new THREE.CylinderGeometry(0.26, 0.45, 3.3, 9);
        oTrunk.translate(0, 1.38, 0);
        const oCrown = createSculptedCanopyLobeGeometry(1.58, 1.2, 0.95, 1.15, 2.4, 12, 9, 2.4, 1.7);
        oCrown.translate(0, 3.95, 0);
        const trunkEntries: BatchInstanceSpec[] = [];
        const crownEntries: BatchInstanceSpec[] = [];
        oakPts.forEach((p, idx) => {
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.rot, 0);
          dummy.scale.setScalar(p.s * treeScaleMult);
          dummy.updateMatrix();
          const mat4 = dummy.matrix.clone();
          trunkEntries.push({ geoIndex: 0, matrix: mat4, color: whiteTint });
          crownEntries.push({
            geoIndex: 0,
            matrix: mat4,
            color: tint.copy(oakBase).offsetHSL(0, 0, ((idx % 3) - 1) * 0.045).clone(),
          });
        });
        const vistaOakCrownBatch = buildBatchedGeometryInstances({
          geometries: [normalizeGeometryForBatch(oCrown, 0, 0)],
          material: makeVistaBatchMat('#FFFFFF', atlas.oakLeaves, 0.84, 0.45),
          entries: crownEntries,
        }).batchedMesh;
        vistaOakCrownBatch.userData.isWinterDeciduousFoliage = true;
        vistaGroup.add(
          buildBatchedGeometryInstances({
            geometries: [normalizeGeometryForBatch(oTrunk, 0, 0)],
            material: makeVistaBatchMat('#FFFFFF', atlas.oakBark, 0.88, 0.9),
            entries: trunkEntries,
          }).batchedMesh,
          vistaOakCrownBatch
        );
      },
    });

    steps.push({
      label: 'vistaBirchAndRocks',
      run: () => {
        if (birchPts.length > 0) {
          const birchBase = new THREE.Color(biome.ground).lerp(new THREE.Color('#80CF4C'), 0.62);
          if (birchVistaCfg) {
            const grp = buildVistaTreeSpeciesInstancedGroup({
              config: birchVistaCfg,
              speciesKey: 'birch',
              style,
              placements: birchPts,
              treeScaleMultiplier: treeScaleMult,
              fallbackBaseColor: `#${birchBase.getHexString()}`,
              sceneryTextures: level.sceneryTextures,
            });
            vistaGroup.add(grp);
          } else {
            const bTrunk = new THREE.CylinderGeometry(0.13, 0.24, 3.9, 9);
            bTrunk.translate(0, 1.65, 0);
            const bCrown = createSculptedCanopyLobeGeometry(1.16, 0.95, 1.32, 0.95, 4.2, 12, 9, 2.4, 1.8);
            bCrown.translate(0, 4.35, 0);
            const trunkEntries: BatchInstanceSpec[] = [];
            const crownEntries: BatchInstanceSpec[] = [];
            birchPts.forEach((p, idx) => {
              dummy.position.set(p.x, p.y, p.z);
              dummy.rotation.set(0, p.rot, 0);
              dummy.scale.setScalar(p.s * treeScaleMult);
              dummy.updateMatrix();
              const mat4 = dummy.matrix.clone();
              trunkEntries.push({ geoIndex: 0, matrix: mat4, color: whiteTint });
              crownEntries.push({
                geoIndex: 0,
                matrix: mat4,
                color: tint.copy(birchBase).offsetHSL(0, 0, ((idx % 3) - 1) * 0.05).clone(),
              });
            });
            const vistaBirchCrownBatch = buildBatchedGeometryInstances({
              geometries: [normalizeGeometryForBatch(bCrown, 0, 0)],
              material: makeVistaBatchMat('#FFFFFF', atlas.birchLeaves, 0.82, 0.45),
              entries: crownEntries,
            }).batchedMesh;
            vistaBirchCrownBatch.userData.isWinterDeciduousFoliage = true;
            vistaGroup.add(
              buildBatchedGeometryInstances({
                geometries: [normalizeGeometryForBatch(bTrunk, 0, 0)],
                material: makeVistaBatchMat('#FFFFFF', atlas.birchBark, 0.82, 0.86),
                entries: trunkEntries,
              }).batchedMesh,
              vistaBirchCrownBatch
            );
          }
        }

        if (rockPts.length > 0) {
          const rGeo = createFacetedRockGeometry(1.28, 1.28, 0.88, 1.08, 11);
          rGeo.translate(0, 0.35, 0);
          const rNonIdx = rGeo.index ? rGeo.toNonIndexed() : rGeo;
          if (rNonIdx !== rGeo) rGeo.dispose();
          rNonIdx.computeVertexNormals();
          const rockEntries: BatchInstanceSpec[] = rockPts.map((p, idx) => {
            dummy.position.set(p.x, p.y, p.z);
            dummy.rotation.set(0, p.rot, 0);
            dummy.scale.setScalar(p.s);
            dummy.updateMatrix();
            const t = 0.52 + (idx % 4) * 0.05;
            return { geoIndex: 0, matrix: dummy.matrix.clone(), color: tint.setRGB(t, t + 0.03, t + 0.08).clone() };
          });
          vistaGroup.add(
            buildBatchedGeometryInstances({
              geometries: [normalizeGeometryForBatch(rNonIdx, 0, 0)],
              material: makeVistaBatchMat('#FFFFFF', undefined, 0.88, 0.92),
              entries: rockEntries,
            }).batchedMesh
          );
        }
      },
    });
  }

  if (items.length > 0) {
    steps.push({
      label: 'vistaLandmarks',
      run: () => {
        for (const item of items) {
          const rad = (item.angle * Math.PI) / 180;
          const dist = Math.max(effectiveInnerRadius + 8, Math.min(outerRadius - 20, item.distance));
          const vx = Math.cos(rad) * dist;
          const vz = Math.sin(rad) * dist;
          const terrainY = evaluateVistaHeight(vx, vz, effectiveInnerRadius, preset, mountainScale);
          const needsIslet = terrainY < IslandTerrain.waterLevel + 0.3;
          const baseY = needsIslet ? IslandTerrain.waterLevel + 0.35 : terrainY - 0.3;

          const itemGroup = new THREE.Group();
          itemGroup.position.set(vx, baseY, vz);
          itemGroup.rotation.y = rad + Math.PI * 0.5;
          itemGroup.scale.setScalar(item.scale);

          if (needsIslet) {
            const islet = new THREE.Mesh(
              new THREE.CylinderGeometry(7.5, 11.5, 3.2, 7),
              makeVistaMat('#778091')
            );
            islet.position.y = -1.4;
            const grassTop = new THREE.Mesh(
              new THREE.CylinderGeometry(7.4, 7.6, 0.45, 7),
              makeVistaMat(biome.ground)
            );
            grassTop.position.y = 0.05;
            itemGroup.add(islet, grassTop);
          }

          if (item.kind === 'custom' && item.customAssetId) {
            const meta = customAssets.find((a) => a.id === item.customAssetId);
            const inst = instantiateCustomModel(item.customAssetId, meta, {
              scaleAdjust: 4.5,
              visualStyle: style,
            });
            if (inst) {
              itemGroup.add(inst.group);
            }
          } else if (item.kind === 'mountain') {
            const rockMat = makeVistaMat('#586880');
            const shoulderMat = makeVistaMat('#44536A');
            const capMat = makeVistaMat('#DCE9F5');
            const mainPeak = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 13.5, 34, 6), rockMat);
            mainPeak.position.y = 15.5;
            const cap = new THREE.Mesh(new THREE.ConeGeometry(4.5, 8.2, 6), capMat);
            cap.position.y = 35.5;
            const sidePeakL = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 9.2, 23, 5), shoulderMat);
            sidePeakL.position.set(-10.5, 10.2, 2.8);
            const sidePeakR = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 8.5, 19, 5), shoulderMat);
            sidePeakR.position.set(9.8, 8.6, -2.4);
            itemGroup.add(mainPeak, cap, sidePeakL, sidePeakR);
          } else if (item.kind === 'boulderRidge') {
            const mat = makeVistaMat('#7B8494');
            for (const [bx, bz, w, h, s] of [
              [-3.2, 0.6, 2.2, 7.2, 6],
              [-0.4, -0.6, 2.8, 10.5, 6],
              [2.6, 0.4, 2.4, 8.4, 5],
              [4.8, -0.8, 1.8, 5.2, 6],
            ]) {
              const colRock = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.85, w, h, s), mat);
              colRock.position.set(bx, h * 0.45, bz);
              itemGroup.add(colRock);
            }
          } else if (item.kind === 'castleRuins') {
            const stoneM = makeVistaMat('#8D887E');
            const roofM = makeVistaMat('#7C3AED');
            const keep = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 13, 6), stoneM);
            keep.position.y = 6.2;
            const spire = new THREE.Mesh(new THREE.ConeGeometry(3.8, 6.2, 6), roofM);
            spire.position.y = 15.6;
            const sideWall = new THREE.Mesh(new THREE.BoxGeometry(9.5, 6.5, 2.8), stoneM);
            sideWall.position.set(4.5, 3.1, 0);
            itemGroup.add(keep, spire, sideWall);
          } else {
            const activeClusterCfg =
              item.kind === 'birchCluster'
                ? birchVistaCfg
                : item.kind === 'oakCluster'
                ? oakVistaCfg
                : coniferVistaCfg;
            if (activeClusterCfg) {
              const fallbackClusterColor =
                item.kind === 'pineCluster'
                  ? '#4D9E3E'
                  : item.kind === 'oakCluster'
                  ? '#52A441'
                  : '#80CF4C';
              const clusterOffsets: [number, number, number, number][] = [
                [0, 0, 1.25, 0.25],
                [-3.2, 1.4, 0.95, 1.8],
                [3.0, -1.2, 1.05, 3.5],
                [1.1, 2.9, 0.85, 5.1],
              ];
              for (const [idx, [tx, tz, ts, rotY]] of clusterOffsets.entries()) {
                const treeGrp = buildSingleCanopyTreeGroup(
                  activeClusterCfg,
                  `vista_lm_${item.id}_${idx}`,
                  style,
                  vistaTimeUniform,
                  fallbackClusterColor,
                  { sceneryTextures: level.sceneryTextures, detail: 'forest' }
                );
                const clusterScale = ts * 1.15 * treeScaleMult;
                const clusterRootSink =
                  (treeGrp.userData.rootSinkLocal as number | undefined) ?? 0;
                treeGrp.position.set(tx, -clusterRootSink * clusterScale, tz);
                treeGrp.rotation.y = rotY;
                treeGrp.scale.setScalar(clusterScale);
                treeGrp.traverse((ch) => {
                  if ((ch as THREE.Mesh).isMesh) {
                    ch.castShadow = false;
                    ch.receiveShadow = false;
                  }
                });
                itemGroup.add(treeGrp);
              }
            } else {
              const trunkMap =
                item.kind === 'birchCluster'
                  ? atlas.birchBark
                  : item.kind === 'oakCluster'
                  ? atlas.oakBark
                  : atlas.pineBark;
              const crownMap =
                item.kind === 'pineCluster'
                  ? atlas.pineLeaves
                  : item.kind === 'oakCluster'
                  ? atlas.oakLeaves
                  : atlas.birchLeaves;
              const crownColor =
                item.kind === 'pineCluster'
                  ? '#4D9E3E'
                  : item.kind === 'oakCluster'
                  ? '#52A441'
                  : '#80CF4C';
              const tKey = `${item.kind}:trunk`;
              let tMat = vistaMatCache.get(tKey);
              if (!tMat) {
                tMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', map: trunkMap, roughness: 0.88 });
                vistaMatCache.set(tKey, tMat);
              }
              const cKey = `${item.kind}:crown:${crownColor}`;
              let cMat = vistaMatCache.get(cKey);
              if (!cMat) {
                cMat = new THREE.MeshStandardMaterial({ color: crownColor, map: crownMap, roughness: 0.82 });
                vistaMatCache.set(cKey, cMat);
              }
              for (const [tx, tz, ts] of [
                [0, 0, 1.25],
                [-3.2, 1.4, 0.95],
                [3.0, -1.2, 1.05],
                [1.1, 2.9, 0.85],
              ]) {
                const trunk = new THREE.Mesh(
                  new THREE.CylinderGeometry(0.32 * ts * treeScaleMult, 0.52 * ts * treeScaleMult, 4.6 * ts * treeScaleMult, 10),
                  tMat
                );
                trunk.position.set(tx, 2.0 * ts * treeScaleMult, tz);
                const crown =
                  item.kind === 'pineCluster'
                    ? new THREE.Mesh(
                        createDetailedPineTierGeometry(2.5 * ts * treeScaleMult, 6.4 * ts * treeScaleMult, 9, 3),
                        cMat
                      )
                    : new THREE.Mesh(
                        createSculptedCanopyLobeGeometry(2.4 * ts * treeScaleMult, 1.15, 0.95, 1.1, 2.2, 12, 9, 2.4, 1.8),
                        cMat
                      );
                crown.position.set(tx, (item.kind === 'pineCluster' ? 6.1 : 5.2) * ts * treeScaleMult, tz);
                itemGroup.add(trunk, crown);
              }
            }
          }

          applyBotwStyleToObject(itemGroup, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 }, vistaBotwCache);
          vistaGroup.add(itemGroup);
        }
        if (targetContainer && !vistaGroup.parent) {
          targetContainer.add(vistaGroup);
        }
      },
    });
  }

  if (targetContainer && deferSignal) {
    return (async () => {
      const ok = await runDeferredSteps(steps, {
        frameBudgetMs: 4,
        yieldBeforeFirst: false,
        signal: deferSignal,
      });
      if (!ok || deferSignal.aborted) {
        disposeObject3D(vistaGroup);
        return null;
      }
      return vistaGroup;
    })();
  }

  for (const s of steps) {
    void s.run();
  }
  applyBotwStyleToObject(vistaGroup, style, { rimStrengthScale: 0.82, shadowLiftScale: 0.85 });
  return vistaGroup;
}

export function buildWeatherParticles(weather: GameLevel['weather']): THREE.Points | null {
  // Note: 'leaves' weather is rendered by 3D FallLeafDriftSystem (InstancedMesh of curved 3D leaves)
  if (weather === 'none' || weather === 'leaves') return null;
  const atlas = getTerrainTextureAtlas();
  const isFireflies = weather === 'fireflies';
  const isLeaves = false;
  const isStorm = weather === 'storm';
  const isRain = weather === 'rain' || isStorm;
  const isSnow = weather === 'snow';

  // Light, gentle leaf count (82 across 120m box) so autumn feels serene rather than crowded
  const count = isStorm ? 640 : isRain ? 420 : isSnow ? 520 : isFireflies ? 140 : isLeaves ? 82 : 280;
  const spread = 120;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * spread;
    positions[i * 3 + 1] = isFireflies
      ? 0.5 + Math.random() * 6.5
      : isLeaves
      ? 0.6 + Math.random() * 19.5
      : Math.random() * 24;
    positions[i * 3 + 2] = (Math.random() - 0.5) * spread;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));

  if (isLeaves) {
    const leafPalette = [
      new THREE.Color('#FACC15'), // golden yellow
      new THREE.Color('#F59E0B'), // warm amber
      new THREE.Color('#EA580C'), // vibrant orange
      new THREE.Color('#D97706'), // deep copper orange
      new THREE.Color('#DC2626'), // autumn crimson red
      new THREE.Color('#B91C1C'), // deep maple red
    ];
    const colors = new Float32Array(count * 3);
    const cTmp = new THREE.Color();
    for (let i = 0; i < count; i++) {
      cTmp
        .copy(leafPalette[i % leafPalette.length])
        .offsetHSL((Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.08);
      colors[i * 3] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  const mat = new THREE.PointsMaterial({
    color: isStorm
      ? '#9CC8E8'
      : isRain
      ? '#BAE6FD'
      : isFireflies
      ? '#FFE77A'
      : '#FFFFFF',
    vertexColors: isLeaves,
    map: isFireflies
      ? atlas.glowSprite
      : isSnow
      ? getSnowflakeSpriteTexture()
      : isLeaves
      ? getFallingLeafSpriteTexture()
      : null,
    size: isStorm ? 0.28 : isRain ? 0.24 : isFireflies ? 0.30 : isLeaves ? 0.28 : 0.155,
    transparent: true,
    opacity: isStorm ? 0.74 : isRain ? 0.6 : isFireflies ? 0.92 : isSnow ? 1.0 : isLeaves ? 0.94 : 0.85,
    alphaTest: isSnow || isLeaves ? 0.24 : 0,
    blending: isFireflies ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false,
  });

  const pts = new THREE.Points(geo, mat);
  pts.userData.weather = weather;
  return pts;
}

/**
 * Builds a single-draw-call `THREE.InstancedMesh` of scattered autumn leaves (yellow, orange, red)
 * resting naturally across the ground under trees and along meadows & paths during the Fall season.
 */
export function buildFallGroundLeavesGroup(terrain: TerrainData): THREE.InstancedMesh | null {
  const deciduousAnchors: { x: number; z: number; r: number }[] = [];
  const allTreeAnchors: { x: number; z: number; r: number }[] = [];
  for (const item of terrain.scatter ?? []) {
    if (item.kind === 'oak' || item.kind === 'birch') {
      deciduousAnchors.push({
        x: item.x,
        z: item.z,
        r: Math.max(2.8, (item.size ?? 1) * 4.2),
      });
    }
    if (
      item.kind === 'oak' ||
      item.kind === 'birch' ||
      item.kind === 'tree' ||
      item.kind === 'pine'
    ) {
      allTreeAnchors.push({
        x: item.x,
        z: item.z,
        r: Math.max(2.6, (item.size ?? 1) * 3.8),
      });
    }
  }
  const treeAnchors = deciduousAnchors.length > 0 ? deciduousAnchors : allTreeAnchors;

  const terrainRadius = Math.max(24, getTerrainRadius(terrain));
  // Rich carpet of 2,800–4,200 instanced curved leaves painting the landscape in 1 draw call
  const totalLeaves = Math.min(4200, Math.max(2800, allTreeAnchors.length * 42 + 1800));

  // Classic two-curve pointed botanical leaf geometry (two smooth curves joining at stem and tip)
  const leafGeo = createCurvedLeafGeometry(0.25, 0.44, 0.024);

  const leafMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const instMesh = new THREE.InstancedMesh(leafGeo, leafMat, totalLeaves);
  instMesh.name = 'FallGroundLeaves';
  instMesh.castShadow = false;
  instMesh.receiveShadow = true;

  const palette = [
    new THREE.Color('#FACC15'), // golden yellow
    new THREE.Color('#EAB308'), // warm ochre yellow
    new THREE.Color('#F59E0B'), // amber gold
    new THREE.Color('#FB923C'), // bright tangerine
    new THREE.Color('#EA580C'), // deep autumn orange
    new THREE.Color('#C2410C'), // burnt sienna orange
    new THREE.Color('#EF4444'), // bright scarlet red
    new THREE.Color('#DC2626'), // crimson maple red
    new THREE.Color('#991B1B'), // deep burgundy red
    new THREE.Color('#78350F'), // russet brown-orange accent
  ];

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  const upVec = new THREE.Vector3(0, 1, 0);
  const surfNorm = new THREE.Vector3();
  const alignQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();
  const tiltEuler = new THREE.Euler();

  let placed = 0;
  for (let i = 0; i < totalLeaves * 2 && placed < totalLeaves; i++) {
    const h1 = Math.sin(i * 12.9898 + 4.123) * 43758.5453;
    const r1 = h1 - Math.floor(h1);
    const h2 = Math.sin(i * 78.233 + 9.871) * 29432.173;
    const r2 = h2 - Math.floor(h2);
    const h3 = Math.sin(i * 45.164 + 2.718) * 19341.732;
    const r3 = h3 - Math.floor(h3);

    let lx = 0;
    let lz = 0;
    // 64% clustered around tree canopies in drifts, 36% scattered across meadows, hills & trails
    if (treeAnchors.length > 0 && r3 < 0.64) {
      const anchor = treeAnchors[(i * 17) % treeAnchors.length];
      const ang = r1 * Math.PI * 2;
      const dist = (0.18 + Math.pow(r2, 0.72) * 1.45) * anchor.r;
      lx = anchor.x + Math.cos(ang) * dist;
      lz = anchor.z + Math.sin(ang) * dist;
    } else {
      const ang = r1 * Math.PI * 2;
      const dist = Math.sqrt(r2) * (terrainRadius * 0.84);
      lx = Math.cos(ang) * dist;
      lz = Math.sin(ang) * dist;
    }

    const ly = sampleTerrainHeight(terrain, lx, lz);
    if (ly < IslandTerrain.waterLevel + 0.2) continue;

    // Align leaf to local terrain slope with slight natural curl/tilt
    const eps = 0.45;
    const hx = sampleTerrainHeight(terrain, lx + eps, lz) - ly;
    const hz = sampleTerrainHeight(terrain, lx, lz + eps) - ly;
    surfNorm.set(-hx, eps, -hz).normalize();
    if (surfNorm.y < 0.68) continue; // skip steep cliff walls

    alignQuat.setFromUnitVectors(upVec, surfNorm);
    spinQuat.setFromAxisAngle(surfNorm, r1 * Math.PI * 2);
    alignQuat.premultiply(spinQuat);
    tiltEuler.set((r2 - 0.5) * 0.22, 0, (r3 - 0.5) * 0.24);
    tiltQuat.setFromEuler(tiltEuler);
    alignQuat.multiply(tiltQuat);

    const scale = 0.82 + r2 * 0.95;
    dummy.position.set(lx, ly + 0.025 + (i % 5) * 0.004, lz);
    dummy.quaternion.copy(alignQuat);
    dummy.scale.set(scale * (0.86 + r3 * 0.34), 1.0, scale * (0.86 + r1 * 0.36));
    dummy.updateMatrix();
    instMesh.setMatrixAt(placed, dummy.matrix);

    cTmp
      .copy(palette[(i * 5 + Math.floor(r1 * 9)) % palette.length])
      .offsetHSL((r2 - 0.5) * 0.03, (r3 - 0.5) * 0.1, (r1 - 0.5) * 0.08);
    instMesh.setColorAt(placed, cTmp);
    placed++;
  }

  if (placed === 0) {
    leafGeo.dispose();
    leafMat.dispose();
    return null;
  }

  instMesh.count = placed;
  instMesh.instanceMatrix.needsUpdate = true;
  if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
  instMesh.computeBoundingSphere();
  return instMesh;
}

const OWNED_TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'bumpMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
] as const;

export function disposeObject3D(root: THREE.Object3D) {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  const disposeMaterialSafe = (mat: THREE.Material) => {
    if (disposedMaterials.has(mat)) return;
    disposedMaterials.add(mat);
    const matRec = mat as unknown as Record<string, unknown>;
    for (let i = 0; i < OWNED_TEXTURE_KEYS.length; i++) {
      const candidate = matRec[OWNED_TEXTURE_KEYS[i]];
      if (
        candidate &&
        typeof candidate === 'object' &&
        (candidate as THREE.Texture).isTexture &&
        (candidate as THREE.Texture).userData?.ownedByMaterial === true &&
        !disposedTextures.has(candidate as THREE.Texture)
      ) {
        disposedTextures.add(candidate as THREE.Texture);
        (candidate as THREE.Texture).dispose();
      }
    }
    mat.dispose();
  };

  root.traverse((obj) => {
    if (typeof obj.userData?.disposeExtra === 'function') {
      obj.userData.disposeExtra();
    }
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      (obj as THREE.InstancedMesh).dispose?.();
    }
    if ((obj as THREE.BatchedMesh).isBatchedMesh) {
      (obj as THREE.BatchedMesh).dispose?.();
    }
    if (
      (obj as THREE.Mesh).isMesh ||
      (obj as THREE.Points).isPoints ||
      (obj as THREE.Line).isLine ||
      (obj as THREE.Sprite).isSprite
    ) {
      const renderable = obj as THREE.Mesh | THREE.Points | THREE.Line | THREE.Sprite;
      const geom = (renderable as { geometry?: THREE.BufferGeometry }).geometry;
      if (geom && !disposedGeometries.has(geom)) {
        disposedGeometries.add(geom);
        const bvhGeom = geom as THREE.BufferGeometry & { disposeBoundsTree?: () => void };
        if (typeof bvhGeom.disposeBoundsTree === 'function') {
          bvhGeom.disposeBoundsTree();
        }
        geom.dispose();
      }
      const mat = renderable.material;
      if (Array.isArray(mat)) {
        for (const m of mat) {
          if (m) disposeMaterialSafe(m);
        }
      } else if (mat) {
        disposeMaterialSafe(mat);
      }
    }
  });

  if ((root as THREE.Scene).isScene && root.userData) {
    for (const k of Object.keys(root.userData)) {
      delete root.userData[k];
    }
  }
}

