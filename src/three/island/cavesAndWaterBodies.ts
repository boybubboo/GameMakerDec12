import type { IslandSceneHandles } from './types';
import { asIslandFloatUniformNode } from './waterAndMaterials';
import { createFacetedRockGeometry } from './scatterAndVista';
import * as THREE from 'three';
import {
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
} from 'three/webgpu';
import {
  Fn,
  abs,
  cameraWorldMatrix,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  instanceIndex,
  length,
  max,
  min,
  mix,
  normalView,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  sin,
  smoothstep,
  sqrt,
  step,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  createMaterialVariantInstance,
  enableDiffuseRoughnessEon,
  getSharedWeatheringBaseMaterial,
} from '../rendering/nodeMaterialUtils';
import {
  buildCarvedCaveTunnelGeometry,
} from '../world/caveSplineBuilder';
import {
  createOrganicCaveBatInstance,
  createOrganicCaveBatRenderPack,
} from '../procedural/sdfBatBuilder';
import type {
  CaveGrotto,
  DirtAndRoadConfig,
  GameLevel,
  TerrainData,
  VisualStyleId,
  WaterBodyConfig,
} from '../../types/maker';
import {
  applySurfaceTextureToMaterial,
} from '../rendering/customTextureManager';
import {
  createDefaultDirtAndRoadConfig,
  getTerrainRadius,
  getTerrainShoreRadius,
  IslandTerrain,
  MOUNTAIN_CAVE_ROOMS,
  MountainCave,
  normalizeCaveGrotto,
  resolveWaterEcosystemProps,
  sampleLevelHeight,
  sampleMountainCaveLocalSurface,
  sampleTerrainHeight,
  sampleTerrainWeathering,
} from '../../utils/terrain';
import { buildWaterEcosystemPropsGroup } from './waterEcosystemProps';
import {
  getTerrainTextureAtlas,
} from '../rendering/proceduralTextures';
import type { CaveBatRuntimeHandle, CaveDripRuntimeHandle, CaveInteractiveHandles, RiverFishHandle, RiverSwimSpline, RiverSwimSplineSample, TorchLightHandle } from './types';
import { createWaterSurfaceNodes } from './waterAndMaterials';
import { addWallTorch } from './indoorScenes';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getSharedBotwUniforms } from '../rendering/botwStyleUtils';
import { createWaterfallPlungeFoamMaterial, createWaterfallTslMaterial } from './waterfalls';
import {
  buildBotwCaveMouth,
  buildCarvedCavePortalFrame,
  buildSculptedCavernChamberGeometry,
  createChiseledCavernRockGeometry,
  sealBoulderClusterSeams,
} from './botwCaveGeometry';

function normalizeGeometryForMerge(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      g.deleteAttribute(attr);
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

/**
 * Natural travertine dripstone profile (base -> banded waist -> slender needle tip).
 * Oriented pointing UP (+Y from 0 to height); invert rotation.x = Math.PI for stalactites.
 */
function createDripstoneGeometry(
  baseRadius: number,
  height: number,
  radialSegs = 9,
  seed = 17
): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [];
  const rings = 9;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const band = Math.sin(t * Math.PI * 5.0 + seed * 0.7) * 0.08 * (1 - t);
    const taper = Math.pow(1 - t, 1.38);
    const r = Math.max(0.012, baseRadius * (taper * 0.92 + 0.08 * Math.exp(-t * 4.5) + band));
    profile.push(new THREE.Vector2(i === rings ? 0.008 : r, t * height));
  }
  const geo = new THREE.LatheGeometry(profile, radialSegs);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const yFrac = y / Math.max(0.01, height);
    const n = Math.sin(x * 11.3 + y * 5.7 + seed) * Math.cos(z * 10.1 - y * 4.2 + seed * 1.3);
    const disp = 1 + n * 0.14 * (1 - yFrac * 0.65);
    pos.setXYZ(i, x * disp, y, z * disp);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Faceted 3-shard hexagonal quartz crystal cluster for glowing cave veins.
 */
function createHexCrystalClusterGeometry(scale = 1.0): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const shards: Array<[number, number, number, number, number, number, number]> = [
    [0, 0, 0, 0.19 * scale, 1.35 * scale, 0.06, 0.04],
    [0.14 * scale, -0.04 * scale, 0.08 * scale, 0.13 * scale, 0.94 * scale, 0.28, -0.34],
    [-0.13 * scale, -0.06 * scale, -0.07 * scale, 0.11 * scale, 0.74 * scale, -0.32, 0.26],
  ];
  for (let i = 0; i < shards.length; i++) {
    const [ox, oy, oz, rad, h, rx, rz] = shards[i];
    const shaft = new THREE.CylinderGeometry(rad * 0.66, rad, h * 0.76, 6, 1, false);
    shaft.translate(0, h * 0.38, 0);
    const tip = new THREE.ConeGeometry(rad * 0.66, h * 0.32, 6);
    tip.translate(0, h * 0.76 + h * 0.16, 0);
    const mergedShard = mergeGeometries([normalizeGeometryForMerge(shaft), normalizeGeometryForMerge(tip)], false);
    shaft.dispose();
    tip.dispose();
    if (mergedShard) {
      mergedShard.rotateX(rx);
      mergedShard.rotateZ(rz);
      mergedShard.rotateY(i * 1.15);
      mergedShard.translate(ox, oy, oz);
      parts.push(mergedShard);
    }
  }
  const combined = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (combined) {
    combined.computeVertexNormals();
    return combined;
  }
  return new THREE.OctahedronGeometry(0.38 * scale, 0);
}

/**
 * Hand-chiseled masonry step with flat walkable top (+height * 0.5) and chamfered stone riser.
 */
function createChiseledStepGeometry(
  width: number,
  height: number,
  depth: number,
  seed: number
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, height, depth, 10, 3, 3);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const halfH = height * 0.5;
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const isTop = y > halfH - 0.02;
    const isFront = z > halfD - 0.05;
    const n =
      Math.sin(x * 2.3 + seed * 1.7 + z * 3.1) * 0.5 +
      Math.cos(x * 5.1 - y * 4.4 + seed * 2.9) * 0.5;
    if (isTop && isFront) {
      // Subtle weathered chamfer along step nosing without dropping interior tread height
      y -= 0.025;
      z -= 0.03 + Math.max(0, n) * 0.025;
    } else if (!isTop) {
      x += n * 0.045 * (Math.abs(x) > halfW * 0.85 ? 1.5 : 0.4);
      z += n * 0.04;
      if (y > -halfH + 0.03) {
        y += n * 0.018;
      }
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Smooth tapered curved tube geometry (used for sweeping beast horns).
 */
function createTaperedCurveGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegs: number,
  rStart: number,
  rEnd: number,
  radialSegs = 8
): THREE.BufferGeometry {
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const ringVerts = radialSegs + 1;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, c);
    const radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85));
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      if (idx >= pos.count) continue;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(radius).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildMountainCaveInterior(
  stoneMat: THREE.Material,
  darkInteriorMat: THREE.Material,
  mossMat: THREE.Material,
  mossBrightMat: THREE.Material,
  flameMeshes: IslandSceneHandles['flameMeshes'],
  torchLights: TorchLightHandle[],
  timeUniform?: { value: number }
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(MountainCave.x, MountainCave.floorY, MountainCave.z);
  g.rotation.y = MountainCave.yaw;

  const chiseledRockGeo = createChiseledCavernRockGeometry(1.0, 1.0, 1.0, 1.0, 43, 3);
  const boulderGeo = createChiseledCavernRockGeometry(1.0, 1.06, 0.9, 0.96, 89, 3);

  const cavernWallMat = (darkInteriorMat as THREE.MeshStandardMaterial).clone();
  cavernWallMat.color.copy((darkInteriorMat as THREE.MeshStandardMaterial).color).multiplyScalar(0.92);
  cavernWallMat.roughness = 0.93;
  cavernWallMat.envMapIntensity = 0.15;
  cavernWallMat.vertexColors = true;
  cavernWallMat.side = THREE.DoubleSide;

  const cavernFloorMat = (darkInteriorMat as THREE.MeshStandardMaterial).clone();
  cavernFloorMat.color.copy((darkInteriorMat as THREE.MeshStandardMaterial).color).multiplyScalar(0.88);
  cavernFloorMat.roughness = 0.95;
  cavernFloorMat.envMapIntensity = 0.14;
  cavernFloorMat.vertexColors = true;
  cavernFloorMat.side = THREE.DoubleSide;

  const botwPillarMat = (stoneMat as THREE.MeshStandardMaterial).clone();
  botwPillarMat.color.copy((stoneMat as THREE.MeshStandardMaterial).color);
  botwPillarMat.roughness = 0.92;
  botwPillarMat.envMapIntensity = 0.16;
  botwPillarMat.flatShading = true;
  botwPillarMat.vertexColors = true;

  const barkRootMat = new THREE.MeshStandardMaterial({
    color: '#6E5039',
    roughness: 0.92,
  });

  // 1. Breath of the Wild Exterior Cave Mouth (chiseled slate boulders, tree, gnarled roots, vines & trail)
  buildBotwCaveMouth(g, stoneMat, mossMat, mossBrightMat, flameMeshes, torchLights);

  // Local-coordinate wrapper matching physics sampleMountainCaveLocalSurface exactly
  const sampleLocalElev = (lx: number, lz: number) => {
    const s = sampleMountainCaveLocalSurface(lx, lz, 0.35);
    return {
      floorY: s.floorY - MountainCave.floorY,
      ceilingY: s.ceilingY - MountainCave.floorY,
    };
  };

  // 2. Sculpted Lofted Cavern Shells & Contoured Floors for all 8 interconnected underground zones
  const chamberSpecs = [
    {
      // Entry Mouth: narrower stone portal before widening into the Bear Den
      xMin: -3.3,
      xMax: 3.3,
      zMin: -5.4,
      zMax: 2.2,
      floorStartY: 0,
      floorEndY: -1.1,
      ceilingStartY: 4.85,
      ceilingEndY: 4.65,
      rampAxis: 'z' as const,
      openSouth: true,
      openNorth: true,
      zSteps: 6,
      sculptAmp: 0.28,
      seed: 11,
    },
    {
      // Cozy Bear Den: fatter cavern bulge housing the sleeping bear dreaming of honey
      xMin: -7.0,
      xMax: 7.0,
      zMin: -18.2,
      zMax: -4.5,
      floorStartY: -0.65,
      floorEndY: -3.7,
      ceilingStartY: 4.7,
      ceilingEndY: 4.2,
      rampAxis: 'z' as const,
      openSouth: true,
      openNorth: true,
      southPortalHalfW: 3.1,
      southPortalHeight: 4.9,
      northPortalHalfW: 3.2,
      northPortalHeight: 4.6,
      zSteps: 10,
      sculptAmp: 0.42,
      seed: 17,
    },
    {
      // Lower Entry Tail: tapers back cleanly into Echo Crossroads
      xMin: -3.4,
      xMax: 3.4,
      zMin: -25.0,
      zMax: -17.4,
      floorStartY: -3.5,
      floorEndY: -5.0,
      ceilingStartY: 4.3,
      ceilingEndY: 4.05,
      rampAxis: 'z' as const,
      openSouth: true,
      openNorth: true,
      zSteps: 6,
      sculptAmp: 0.3,
      seed: 19,
    },
    {
      // Echo Crossroads: 3-way hub splitting to Root Grotto, Crystal Chasm & Grand Descent
      xMin: -10.6,
      xMax: 10.6,
      zMin: -40.5,
      zMax: -22.0,
      floorStartY: -5.0,
      floorEndY: -8.0,
      ceilingStartY: 3.25,
      ceilingEndY: 1.65,
      rampAxis: 'z' as const,
      openSouth: true,
      openNorth: true,
      southPortalHalfW: 3.1,
      southPortalHeight: 4.35,
      northPortalHalfW: 4.3,
      northPortalHeight: 5.85,
      openWest: true,
      openEast: true,
      sideOpenZMin: -37.8,
      sideOpenZMax: -24.2,
      zSteps: 12,
      sculptAmp: 0.45,
      seed: 23,
    },
    {
      // West Branch: Root-Bound Waterfall Grotto
      xMin: -28.2,
      xMax: -7.5,
      zMin: -38.6,
      zMax: -23.4,
      floorStartY: -8.0,
      floorEndY: -9.4,
      ceilingStartY: -1.15,
      ceilingEndY: -1.15,
      rampAxis: 'x' as const,
      openEast: true,
      sideOpenZMin: -37.5,
      sideOpenZMax: -24.5,
      zSteps: 10,
      sculptAmp: 0.48,
      seed: 37,
    },
    {
      // East Branch: Whispering Crystal Chasm
      xMin: 7.5,
      xMax: 28.2,
      zMin: -38.6,
      zMax: -23.4,
      floorStartY: -8.0,
      floorEndY: -11.4,
      ceilingStartY: -2.95,
      ceilingEndY: -2.95,
      rampAxis: 'x' as const,
      openWest: true,
      sideOpenZMin: -37.5,
      sideOpenZMax: -24.5,
      zSteps: 10,
      sculptAmp: 0.5,
      seed: 53,
    },
    {
      // Grand Subterranean Descent Stairwell: plunging 11m downward beneath riverbed level
      xMin: -4.5,
      xMax: 4.5,
      zMin: -60.5,
      zMax: -37.5,
      floorStartY: -8.0,
      floorEndY: -19.05,
      ceilingStartY: 0.65,
      ceilingEndY: -5.75,
      rampAxis: 'z' as const,
      openSouth: true,
      openNorth: true,
      zSteps: 14,
      sculptAmp: 0.36,
      seed: 67,
    },
    {
      // The Abyssal Vault: colossal 34m x 32m cathedral with 13.3m ceiling height!
      xMin: -17.1,
      xMax: 17.1,
      zMin: -89.1,
      zMax: -56.9,
      floorStartY: -19.05,
      floorEndY: -19.05,
      ceilingStartY: -5.75,
      ceilingEndY: -5.75,
      openSouth: true,
      southPortalHalfW: 4.3,
      southPortalHeight: 6.4,
      openWest: true,
      openEast: true,
      sideOpenZMin: -83.2,
      sideOpenZMax: -61.8,
      zSteps: 16,
      sculptAmp: 0.65,
      seed: 79,
    },
    {
      // Forgotten Beast Tomb: vast western burial crypt
      xMin: -34.2,
      xMax: -13.4,
      zMin: -84.1,
      zMax: -60.9,
      floorStartY: -19.05,
      floorEndY: -19.05,
      ceilingStartY: -6.35,
      ceilingEndY: -6.35,
      openEast: true,
      sideOpenZMin: -83.0,
      sideOpenZMax: -62.0,
      zSteps: 12,
      sculptAmp: 0.55,
      seed: 97,
    },
    {
      // Sunken Mirror Lake: tranquil luminous subterranean cavern lake & shrine dais
      xMin: 13.4,
      xMax: 34.2,
      zMin: -84.1,
      zMax: -60.9,
      floorStartY: -19.05,
      floorEndY: -19.75,
      ceilingStartY: -6.35,
      ceilingEndY: -6.35,
      rampAxis: 'x' as const,
      openWest: true,
      sideOpenZMin: -83.0,
      sideOpenZMax: -62.0,
      zSteps: 12,
      sculptAmp: 0.52,
      seed: 113,
    },
  ];

  for (const ch of chamberSpecs) {
    const built = buildSculptedCavernChamberGeometry(
      { ...ch, sampleElev: sampleLocalElev },
      { zSteps: ch.zSteps, archSegs: 14, seed: ch.seed, sculptAmp: ch.sculptAmp }
    );
    const shell = new THREE.Mesh(built.shellGeo, cavernWallMat);
    shell.castShadow = false;
    shell.receiveShadow = true;
    g.add(shell);

    const floorMesh = new THREE.Mesh(built.floorGeo, cavernFloorMat);
    floorMesh.receiveShadow = true;
    floorMesh.userData.isGround = true;
    g.add(floorMesh);
  }

  // 3. Recessed Stone Rib Arches along Entry Corridor & Portal Shoulders sealing room-width transitions
  const shoulderRecords: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
  const addRockShoulder = (
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    ry = 0
  ) => {
    const m = new THREE.Mesh(chiseledRockGeo, botwPillarMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(0.06, ry, 0.04);
    m.castShadow = false;
    m.receiveShadow = true;
    g.add(m);
    shoulderRecords.push({ x, y, z, sx, sy, sz });
  };

  // Entry Corridor & Bear Den carved stone arch ribs framing perspective down into the earth
  for (const rz of [-4.2, -19.8]) {
    const { floorY, ceilingY } = sampleLocalElev(0, rz);
    const h = ceilingY - floorY;
    addRockShoulder(-3.2, floorY + h * 0.45, rz, 1.25, h * 0.64, 1.35, 0.2);
    addRockShoulder(3.2, floorY + h * 0.45, rz, 1.25, h * 0.64, 1.35, -0.2);
    addRockShoulder(0, ceilingY + 0.25, rz, 3.9, 1.15, 1.35, rz * 0.1);
  }
  for (const rz of [-9.8, -15.2]) {
    const { floorY, ceilingY } = sampleLocalElev(0, rz);
    const h = ceilingY - floorY;
    addRockShoulder(-6.8, floorY + h * 0.45, rz, 1.35, h * 0.68, 1.5, 0.16);
    addRockShoulder(6.8, floorY + h * 0.45, rz, 1.35, h * 0.68, 1.5, -0.16);
  }

  // Portal shoulders framing Bear Den & Echo Crossroads portals
  const transitionShoulders: Array<[number, number, number, number, number, number, number]> = [
    // Entry Mouth -> Bear Den (±3.2 into ±6.8)
    [-5.2, 2.2, -4.7, 2.8, 5.4, 1.8, 0.24],
    [5.2, 2.2, -4.7, 2.8, 5.4, 1.8, -0.24],
    // Bear Den -> Lower Entry Tail (±6.8 into ±3.3)
    [-5.2, 0.2, -17.8, 2.8, 5.4, 1.8, -0.24],
    [5.2, 0.2, -17.8, 2.8, 5.4, 1.8, 0.24],
    // Entry -> Echo Crossroads (entry width ±3.2 into ±10.5)
    [-7.1, -3.5, -22.2, 4.6, 6.8, 2.3, 0.28],
    [7.1, -3.5, -22.2, 4.6, 6.8, 2.3, -0.28],
    // Echo Crossroads -> Grand Stairwell (±10.5 into ±4.4)
    [-7.6, -4.2, -40.3, 4.2, 6.4, 2.4, -0.25],
    [7.6, -4.2, -40.3, 4.2, 6.4, 2.4, 0.25],
    // Grand Stairwell -> Abyssal Vault (±4.4 into ±17.0)
    [-11.2, -13.2, -57.2, 7.8, 8.4, 2.9, 0.22],
    [11.2, -13.2, -57.2, 7.8, 8.4, 2.9, -0.22],
  ];
  for (const [x, y, z, sx, sy, sz, ry] of transitionShoulders) {
    addRockShoulder(x, y, z, sx, sy, sz, ry);
  }
  sealBoulderClusterSeams(
    g,
    shoulderRecords,
    boulderGeo,
    botwPillarMat,
    mossMat,
    mossBrightMat,
    barkRootMat
  );

  // 4. Carved Stone Masonry Steps (24-step Grand Subterranean Descent + branch terraces)
  const stepStoneMat = botwPillarMat;
  // 24 wide chiseled flagstone steps descending from lz = -40.5 (y=-8.0) to lz = -57.5 (y=-19.05)
  const stairSteps = 24;
  const stairZ0 = -40.5;
  const stairZ1 = -57.5;
  const stairStartY = -8.0;
  const stairEndY = -19.05;
  const stepDepth = Math.abs(stairZ1 - stairZ0) / stairSteps;
  const stepWidth = 8.4;
  const stepVariants = [
    createChiseledStepGeometry(stepWidth, 0.62, stepDepth + 0.16, 11),
    createChiseledStepGeometry(stepWidth, 0.62, stepDepth + 0.16, 29),
    createChiseledStepGeometry(stepWidth, 0.62, stepDepth + 0.16, 47),
  ];
  for (let si = 0; si < stairSteps; si++) {
    const t = (si + 0.5) / stairSteps;
    const sz = stairZ0 - (si + 0.5) * stepDepth;
    const sy = THREE.MathUtils.lerp(stairStartY, stairEndY, t);
    const stepMesh = new THREE.Mesh(stepVariants[si % stepVariants.length], stepStoneMat);
    stepMesh.position.set(0, sy - 0.31, sz);
    stepMesh.receiveShadow = true;
    stepMesh.castShadow = false;
    stepMesh.userData.isGround = true;
    g.add(stepMesh);
  }
  // Carved sloped stone balustrades flanking the 24-step descent (matches collision at lx = ±4.55)
  const stairLen = Math.hypot(Math.abs(stairZ1 - stairZ0), stairStartY - stairEndY);
  const stairPitch = Math.atan2(stairStartY - stairEndY, Math.abs(stairZ1 - stairZ0));
  const curbGeo = createChiseledStepGeometry(0.72, 1.35, stairLen + 1.2, 63);
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(curbGeo, stepStoneMat);
    curb.position.set(side * 4.55, (stairStartY + stairEndY) * 0.5 + 0.42, (stairZ0 + stairZ1) * 0.5);
    curb.rotation.x = stairPitch;
    curb.castShadow = false;
    curb.receiveShadow = true;
    g.add(curb);
  }

  // Carved stone steps into West Root Grotto & East Crystal Chasm & Mirror Lake
  const stepWGeo = createChiseledStepGeometry(1.48, 0.48, 12.2, 71);
  const stepEGeo = createChiseledStepGeometry(1.58, 0.55, 12.2, 83);
  const stepLakeGeo = createChiseledStepGeometry(1.14, 0.32, 16.0, 97);
  for (let i = 0; i < 4; i++) {
    const t = (i + 1) / 4;
    const stepW = new THREE.Mesh(stepWGeo, stepStoneMat);
    stepW.position.set(-10.5 - (i + 0.5) * 1.375, THREE.MathUtils.lerp(-8.0, -9.4, t) - 0.22, -31.0);
    stepW.receiveShadow = true;
    stepW.userData.isGround = true;
    g.add(stepW);

    const stepE = new THREE.Mesh(stepEGeo, stepStoneMat);
    stepE.position.set(10.5 + (i + 0.5) * 1.5, THREE.MathUtils.lerp(-8.0, -11.4, t) - 0.25, -31.0);
    stepE.receiveShadow = true;
    stepE.userData.isGround = true;
    g.add(stepE);

    const stepLake = new THREE.Mesh(stepLakeGeo, stepStoneMat);
    stepLake.position.set(17.0 + (i + 0.5) * 1.0, THREE.MathUtils.lerp(-19.05, -19.75, t) - 0.14, -72.5);
    stepLake.receiveShadow = true;
    stepLake.userData.isGround = true;
    g.add(stepLake);
  }

  // 5. Soaring Fluted Chiseled Cavern Columns (exact positions & radii matching collision.ts!)
  const addCavernColumn = (x: number, z: number, floorY: number, ceilingY: number, radius: number, seedVal: number) => {
    const height = Math.max(4.5, ceilingY - floorY + 0.6);
    const segs = 5;
    for (let s = 0; s < segs; s++) {
      const u = s / (segs - 1);
      const flare = 1.0 + Math.pow(Math.abs(u - 0.5) * 2, 1.8) * 0.34;
      const segM = new THREE.Mesh(chiseledRockGeo, botwPillarMat);
      segM.position.set(x, floorY + u * (height - 0.4), z);
      segM.scale.set(radius * flare, (height / segs) * 0.85, radius * flare);
      segM.rotation.y = seedVal * 0.7 + s * 0.65;
      segM.castShadow = false;
      segM.receiveShadow = true;
      g.add(segM);
    }
  };

  // Echo Crossroads twin pillars at (±6.2, -31.0)
  addCavernColumn(-6.2, -31.0, -8.0, 2.2, 1.18, 1);
  addCavernColumn(6.2, -31.0, -8.0, 2.2, 1.18, 2);

  // The Abyssal Vault: 4 colossal 13.3m towering cathedral pillars!
  addCavernColumn(-9.2, -66.5, -19.05, -5.75, 1.48, 3);
  addCavernColumn(9.2, -66.5, -19.05, -5.75, 1.48, 4);
  addCavernColumn(-9.2, -79.5, -19.05, -5.75, 1.48, 5);
  addCavernColumn(9.2, -79.5, -19.05, -5.75, 1.48, 6);

  // 6. Monumental Sculpted Travertine Ceiling Stalactites & Rim Dripstones
  const stalactiteGeo = createDripstoneGeometry(0.46, 2.55, 10, 19);
  const stalactiteSpots: Array<[number, number, number, number]> = [
    [-2.0, 3.8, -10.5, 0.75],
    [2.1, 3.7, -17.5, 0.82],
    [-4.2, 1.9, -27.5, 0.9],
    [4.4, 1.9, -35.2, 0.88],
    [-20.5, -1.2, -29.0, 1.05],
    [20.8, -3.0, -30.5, 1.1],
    [-4.5, -5.8, -64.0, 1.55],
    [4.8, -5.8, -65.5, 1.45],
    [0.2, -5.8, -72.0, 1.75],
    [-6.2, -5.8, -76.5, 1.6],
    [5.8, -5.8, -81.0, 1.5],
    [-12.5, -5.8, -71.5, 1.4],
    [12.2, -5.8, -74.0, 1.35],
    [-21.0, -6.4, -67.0, 1.35],
    [-26.5, -6.4, -77.5, 1.45],
    [22.5, -6.4, -66.5, 1.35],
    [28.0, -6.4, -77.0, 1.4],
  ];
  for (let i = 0; i < stalactiteSpots.length; i++) {
    const [sx, sy, sz, sc] = stalactiteSpots[i];
    const st = new THREE.Mesh(stalactiteGeo, botwPillarMat);
    st.position.set(sx, sy + 0.25, sz);
    st.rotation.set(Math.PI, i * 0.8, 0);
    st.scale.set(sc * 0.86, sc, sc * 0.86);
    g.add(st);
  }

  const activeTimeUniform = timeUniform ?? getSharedBotwUniforms().uTime;
  const uShaftTime = asIslandFloatUniformNode(activeTimeUniform, 0);

  /**
   * Builds a diffused, Gaussian-blurred volumetric cave light shaft (zero geometric cone edges)
   * paired with GPU-billboarded dust motes that circulate and illuminate strictly inside the beam.
   */
  const addDiffusedCaveLightShaft = (opts: {
    x: number;
    y: number;
    z: number;
    topRadius: number;
    bottomRadius: number;
    height: number;
    colorHex: string;
    coreHex?: string;
    rotX?: number;
    rotZ?: number;
    opacity?: number;
    moteCount?: number;
    floorPoolY?: number;
  }) => {
    const shaftGroup = new THREE.Group();
    shaftGroup.position.set(opts.x, opts.y, opts.z);
    if (opts.rotX) shaftGroup.rotation.x = opts.rotX;
    if (opts.rotZ) shaftGroup.rotation.z = opts.rotZ;
    shaftGroup.userData.skipBotwStyle = true;

    const baseCol = new THREE.Color(opts.colorHex);
    const coreCol = new THREE.Color(opts.coreHex ?? '#FFFFFF').lerp(baseCol, 0.35);
    const maxAlpha = opts.opacity ?? 0.14;

    const buildDiffusedBeamMat = (layerScale: number, fresnelPower: number) => {
      const mat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        toneMapped: false,
      });
      mat.userData.skipBotwStyle = true;
      mat.colorNode = Fn(() => {
        const uCoord = uv().x;
        const vCoord = uv().y; // 1 = top fissure, 0 = cavern floor
        const t = uShaftTime;

        // True view-space Gaussian Fresnel blur erases the cylinder/cone silhouette from every angle
        const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
        const edgeBlur = pow(smoothstep(float(0.0), float(0.94), ndotv), float(fresnelPower));

        // Soft vertical top & bottom diffusion (melts smoothly into cavern ceiling & floor mist)
        const topBlur = pow(smoothstep(float(1.0), float(0.68), vCoord), float(1.4));
        const bottomBlur = pow(smoothstep(float(0.0), float(0.48), vCoord), float(1.65));
        const verticalEnvelope = topBlur.mul(bottomBlur);

        // Slow, soft atmospheric ray curtains & misty light diffusion
        const curtainA = sin(uCoord.mul(12.566).add(t.mul(0.28)).add(vCoord.mul(3.2))).mul(0.5).add(0.5);
        const curtainB = cos(uCoord.mul(25.132).sub(t.mul(0.36)).sub(vCoord.mul(4.5))).mul(0.5).add(0.5);
        const mistWave = float(0.72).add(curtainA.mul(0.18)).add(curtainB.mul(0.14));

        const col = mix(
          vec3(baseCol.r, baseCol.g, baseCol.b),
          vec3(coreCol.r, coreCol.g, coreCol.b),
          edgeBlur.mul(vCoord.mul(0.5).add(0.35))
        );
        const alpha = clamp(
          edgeBlur.mul(verticalEnvelope).mul(mistWave).mul(float(maxAlpha * layerScale)),
          float(0.0),
          float(0.42)
        );
        return vec4(col, alpha);
      })();
      return mat;
    };

    // Inner bright core shaft + wider outer Gaussian-blurred atmospheric haze
    const coreGeo = new THREE.CylinderGeometry(
      opts.topRadius * 0.72,
      opts.bottomRadius * 0.78,
      opts.height,
      28,
      6,
      true
    );
    const coreMesh = new THREE.Mesh(coreGeo, buildDiffusedBeamMat(1.0, 3.8));
    coreMesh.renderOrder = 16;
    coreMesh.userData.skipBotwStyle = true;

    const outerBlurGeo = new THREE.CylinderGeometry(
      opts.topRadius * 1.18,
      opts.bottomRadius * 1.25,
      opts.height * 1.04,
      28,
      6,
      true
    );
    const outerBlurMesh = new THREE.Mesh(outerBlurGeo, buildDiffusedBeamMat(0.62, 2.7));
    outerBlurMesh.renderOrder = 15;
    outerBlurMesh.userData.skipBotwStyle = true;
    shaftGroup.add(outerBlurMesh, coreMesh);

    // Soft Gaussian floor light pool where the diffused beam meets the cavern floor
    if (typeof opts.floorPoolY === 'number') {
      const poolMat = new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      poolMat.userData.skipBotwStyle = true;
      poolMat.colorNode = Fn(() => {
        const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
        const r = length(p);
        const gaussian = pow(smoothstep(float(1.0), float(0.0), r), float(2.8));
        const shimmer = float(0.92).add(sin(uShaftTime.mul(1.4).add(r.mul(4.0))).mul(0.08));
        const col = mix(
          vec3(baseCol.r, baseCol.g, baseCol.b),
          vec3(coreCol.r, coreCol.g, coreCol.b),
          gaussian
        );
        return vec4(col, gaussian.mul(shimmer).mul(float(maxAlpha * 1.35)));
      })();
      const poolR = opts.bottomRadius * 1.15;
      const poolMesh = new THREE.Mesh(new THREE.PlaneGeometry(poolR * 2, poolR * 2), poolMat);
      poolMesh.rotation.x = -Math.PI / 2;
      poolMesh.position.set(opts.x, opts.floorPoolY, opts.z);
      poolMesh.renderOrder = 14;
      poolMesh.userData.skipBotwStyle = true;
      g.add(poolMesh);
    }

    // GPU-billboarded dust motes strictly confined inside the conical shaft volume and reacting to beam intensity
    const moteCount = opts.moteCount ?? 64;
    const moteGeo = new THREE.PlaneGeometry(1, 1);
    const moteMat = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    moteMat.userData.skipBotwStyle = true;

    const hashMote = (idx: any, salt: number) =>
      fract(sin(float(idx).add(salt).mul(12.9898)).mul(43758.5453));

    const topRNode = float(opts.topRadius * 0.88);
    const btmRNode = float(opts.bottomRadius * 0.88);
    const heightNode = float(opts.height);

    moteMat.positionNode = Fn(() => {
      const i = instanceIndex;
      const rx = hashMote(i, 1.31);
      const ry = hashMote(i, 7.73);
      const rz = hashMote(i, 15.19);
      const speed = float(0.025).add(hashMote(i, 23.41).mul(0.045));

      // Vertical position fraction (0 = bottom of shaft, 1 = top of shaft) with gentle thermal drift
      const hFrac = fract(ry.add(uShaftTime.mul(speed)));
      const localY = hFrac.sub(0.5).mul(heightNode);

      // Exact conical shaft radius at this height so motes stay strictly inside the beam cone
      const maxConeR = mix(btmRNode, topRNode, hFrac);
      const rNorm = sqrt(rx).mul(float(0.82).add(sin(uShaftTime.mul(0.7).add(rz.mul(6.283))).mul(0.14)));
      const radialDist = clamp(rNorm, float(0.02), float(0.98)).mul(maxConeR);
      const swirlAngle = rz.mul(6.28318).add(uShaftTime.mul(float(0.28).add(rx.mul(0.22))));

      const localX = cos(swirlAngle).mul(radialDist);
      const localZ = sin(swirlAngle).mul(radialDist);

      const twinkle = sin(uShaftTime.mul(2.4).add(rx.mul(18.84))).mul(0.25).add(0.9);
      const moteSize = float(0.075).add(hashMote(i, 31.7).mul(0.11)).mul(twinkle);

      // Camera-aligned billboard offset in local shaft space
      const billboard = cameraWorldMatrix.mul(
        vec4(positionLocal.x.mul(moteSize), positionLocal.y.mul(moteSize), 0.0, 0.0)
      ).xyz;

      return vec3(localX, localY, localZ).add(billboard);
    })();

    moteMat.colorNode = Fn(() => {
      const i = instanceIndex;
      const rx = hashMote(i, 1.31);
      const ry = hashMote(i, 7.73);
      const rz = hashMote(i, 15.19);
      const speed = float(0.025).add(hashMote(i, 23.41).mul(0.045));
      const hFrac = fract(ry.add(uShaftTime.mul(speed)));
      const rNorm = clamp(
        sqrt(rx).mul(float(0.82).add(sin(uShaftTime.mul(0.7).add(rz.mul(6.283))).mul(0.14))),
        float(0.0),
        float(1.0)
      );

      // Soft circular bokeh dust particle shape
      const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
      const d = length(p);
      const bokeh = pow(max(float(0.0), float(1.0).sub(d)), float(2.4));

      // Motes react to the light shaft: glowing brightest in the central core of the beam
      // and fading to 0 as they approach the blurred outer boundary or top/bottom of the shaft!
      const radialBeamReact = pow(smoothstep(float(1.0), float(0.12), rNorm), float(1.85));
      const verticalBeamReact = smoothstep(float(0.02), float(0.22), hFrac).mul(
        smoothstep(float(0.98), float(0.76), hFrac)
      );
      const glint = float(0.68).add(sin(uShaftTime.mul(3.1).add(rx.mul(25.13))).mul(0.32));

      const moteCol = mix(
        vec3(baseCol.r, baseCol.g, baseCol.b),
        vec3(1.0, 0.98, 0.9),
        radialBeamReact.mul(0.65)
      );
      const alpha = clamp(
        bokeh.mul(radialBeamReact).mul(verticalBeamReact).mul(glint).mul(0.85),
        float(0.0),
        float(0.95)
      );
      return vec4(moteCol, alpha);
    })();

    const moteInst = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    moteInst.frustumCulled = false;
    moteInst.renderOrder = 17;
    moteInst.userData.skipBotwStyle = true;
    const ident = new THREE.Matrix4();
    for (let mi = 0; mi < moteCount; mi++) {
      moteInst.setMatrixAt(mi, ident);
    }
    moteInst.instanceMatrix.needsUpdate = true;
    shaftGroup.add(moteInst);

    g.add(shaftGroup);
  };

  // 1) Abyssal Vault Skylight Fissure Beam + reactive in-beam dust motes
  addDiffusedCaveLightShaft({
    x: 0.0,
    y: -12.3,
    z: -72.5,
    topRadius: 1.45,
    bottomRadius: 4.5,
    height: 13.5,
    colorHex: '#A5F3FC',
    coreHex: '#ECFEFF',
    rotZ: 0.06,
    opacity: 0.13,
    moteCount: 72,
    floorPoolY: -18.98,
  });

  // 2) Root-Bound Waterfall Grotto Skylight Shaft + reactive in-beam dust motes
  addDiffusedCaveLightShaft({
    x: -21.8,
    y: -5.25,
    z: -30.8,
    topRadius: 0.95,
    bottomRadius: 2.85,
    height: 8.1,
    colorHex: '#6EE7B7',
    coreHex: '#ECFDF5',
    rotX: 0.05,
    rotZ: -0.08,
    opacity: 0.12,
    moteCount: 48,
    floorPoolY: -9.26,
  });

  // 3) Sunlit Cave Entrance Threshold Sunbeam + reactive in-beam dust motes
  addDiffusedCaveLightShaft({
    x: 0.0,
    y: 2.25,
    z: -1.6,
    topRadius: 1.15,
    bottomRadius: 2.8,
    height: 5.2,
    colorHex: '#FDE68A',
    coreHex: '#FFFBEB',
    rotX: -0.34,
    rotZ: 0.05,
    opacity: 0.13,
    moteCount: 48,
  });

  // 7. Root-Bound Waterfall Grotto (West Branch: twisted descending ceiling roots + glowing waterfall)
  const ceilingRoots: Array<[number, number, number, number]> = [
    [-19.5, -1.2, -28.0, -9.4],
    [-23.5, -1.2, -32.5, -9.4],
    [-25.2, -1.2, -26.5, -9.4],
    [-16.2, -1.2, -35.2, -9.4],
  ];
  for (let ri = 0; ri < ceilingRoots.length; ri++) {
    const [rx, topY, rz, botY] = ceilingRoots[ri];
    const midY = (topY + botY) * 0.5;
    const pts = [
      new THREE.Vector3(rx, topY + 0.4, rz),
      new THREE.Vector3(rx + Math.sin(ri * 2.1) * 0.8, midY + 1.2, rz + Math.cos(ri) * 0.6),
      new THREE.Vector3(rx - Math.cos(ri * 1.4) * 0.6, midY - 1.4, rz - Math.sin(ri) * 0.5),
      new THREE.Vector3(rx + 0.3, botY - 0.1, rz + 0.2),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const rootMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.28, 7, false), barkRootMat);
    rootMesh.castShadow = false;
    g.add(rootMesh);
  }
  // Cascading TSL Animated Waterfall Curtain + Plunge Foam down the western wall of Root-Bound Grotto
  const waterfallMat = createWaterfallTslMaterial(activeTimeUniform, {
    isCave: true,
    baseColorHex: '#35C9E8',
    foamColorHex: '#E0FAFF',
    flowSpeed: 0.96,
    opacity: 0.9,
  });
  const waterfallSheet = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 8.35, 10, 14), waterfallMat);
  waterfallSheet.position.set(-26.95, -5.28, -31.0);
  waterfallSheet.rotation.y = Math.PI * 0.5;
  waterfallSheet.userData.skipBotwStyle = true;
  g.add(waterfallSheet);

  const grottoPlungeMat = createWaterfallPlungeFoamMaterial(activeTimeUniform, '#DCF9FF', 0.96);
  const grottoPlungeFoam = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24), grottoPlungeMat);
  grottoPlungeFoam.rotation.x = -Math.PI / 2;
  grottoPlungeFoam.position.set(-25.8, -9.24, -31.0);
  grottoPlungeFoam.userData.skipBotwStyle = true;
  g.add(grottoPlungeFoam);

  // 8. Forgotten Beast Tomb (West Deep Chamber): Elevated Mossy Tomb Plinth + Beast Carcass + Rune Monoliths
  const tombPlinth = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.72, 4.2), stepStoneMat);
  tombPlinth.position.set(-24.2, -19.05 + 0.26, -72.5);
  tombPlinth.castShadow = false;
  tombPlinth.receiveShadow = true;
  tombPlinth.userData.isGround = true;
  g.add(tombPlinth);

  const tombMossPad = new THREE.Mesh(boulderGeo, mossMat);
  tombMossPad.position.set(-24.2, -19.05 + 0.6, -72.5);
  tombMossPad.scale.set(2.9, 0.14, 1.95);
  g.add(tombMossPad);

  // 4 Ancient Rune Monoliths encircling the Beast Tomb
  const monolithRuneMat = new THREE.MeshStandardMaterial({
    color: '#34D399',
    emissive: '#10B981',
    emissiveIntensity: 1.35,
    roughness: 0.3,
  });
  for (const [mx, mz, rot] of [
    [-29.2, -67.0, 0.45],
    [-19.2, -67.0, -0.45],
    [-29.2, -78.0, -0.45],
    [-19.2, -78.0, 0.45],
  ]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 4.8, 0.65), stepStoneMat);
    slab.position.set(mx, -19.05 + 2.25, mz);
    slab.rotation.y = rot;
    slab.castShadow = false;
    g.add(slab);
    const rune = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.4, 0.7), monolithRuneMat);
    rune.position.set(mx, -19.05 + 2.4, mz);
    rune.rotation.y = rot;
    g.add(rune);
  }

  // 9. Sunken Mirror Lake Center Shrine Dais (East Deep Chamber at (25.2, -72.5), matching collision r=1.05!)
  const shrineDais = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.85, 0.72, 16), stepStoneMat);
  shrineDais.position.set(25.2, -19.75 + 0.34, -72.5);
  shrineDais.receiveShadow = true;
  shrineDais.userData.isGround = true;
  g.add(shrineDais);

  const shrineSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.98, 4.2, 8), stepStoneMat);
  shrineSpire.position.set(25.2, -19.75 + 2.55, -72.5);
  shrineSpire.castShadow = false;
  g.add(shrineSpire);

  const shrineGem = new THREE.Mesh(
    createHexCrystalClusterGeometry(0.95),
    new THREE.MeshStandardMaterial({
      color: '#67E8F9',
      emissive: '#06B6D4',
      emissiveIntensity: 1.6,
      roughness: 0.18,
    })
  );
  shrineGem.position.set(25.2, -19.75 + 4.7, -72.5);
  shrineGem.userData.floatSpin = true;
  g.add(shrineGem);

  // Soft radial-Gaussian shrine water halo (replaces rigid RingGeometry)
  const shrineHaloMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  shrineHaloMat.userData.skipBotwStyle = true;
  shrineHaloMat.colorNode = Fn(() => {
    const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = length(p);
    const ringBand = exp(pow(r.sub(0.76).div(0.14), float(2.0)).negate());
    const coreGlow = pow(smoothstep(float(0.85), float(0.0), r), float(2.4)).mul(0.45);
    const pulse = float(0.88).add(sin(uShaftTime.mul(1.8).sub(r.mul(5.0))).mul(0.12));
    const alpha = clamp(ringBand.mul(0.32).add(coreGlow).mul(pulse), float(0.0), float(0.48));
    return vec4(vec3(0.4, 0.91, 0.98), alpha);
  })();
  const shrineHalo = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 10.8), shrineHaloMat);
  shrineHalo.rotation.x = -Math.PI / 2;
  shrineHalo.position.set(25.2, -19.26, -72.5);
  shrineHalo.userData.skipBotwStyle = true;
  g.add(shrineHalo);

  // 10. Flickering Wall Torches on BOTH sides of Entry Corridor, Echo Crossroads & 24-step Grand Stairwell
  // Key strategic torches carry dynamic PointLights (capped cleanly for WebGPU performance)
  const torchPositions: [number, number, number, number, number, boolean, number][] = [
    // Entry corridor: 6 pairs (BOTH left & right walls!)
    [-2.75, 2.15, -2.5, 1.0, 0.0, false, 0.3],
    [2.75, 2.15, -2.5, -1.0, 0.0, true, 1.1],
    [-2.75, 1.15, -6.8, 1.0, 0.0, true, 1.9],
    [2.75, 1.15, -6.8, -1.0, 0.0, false, 2.7],
    [-2.75, 0.05, -11.4, 1.0, 0.0, false, 3.5],
    [2.75, 0.05, -11.4, -1.0, 0.0, true, 4.2],
    [-2.75, -1.1, -16.0, 1.0, 0.0, true, 5.0],
    [2.75, -1.1, -16.0, -1.0, 0.0, false, 5.8],
    [-2.75, -2.25, -20.5, 1.0, 0.0, false, 6.6],
    [2.75, -2.25, -20.5, -1.0, 0.0, true, 7.4],
    // Echo Crossroads junction torches
    [-9.6, -5.7, -25.2, 0.8, 0.5, false, 8.1],
    [9.6, -5.7, -25.2, -0.8, 0.5, false, 8.8],
    [-6.2, -5.7, -31.0, 0.0, 1.0, true, 9.5],
    [6.2, -5.7, -31.0, 0.0, 1.0, false, 10.2],
    [-9.6, -5.7, -37.2, 0.8, -0.5, false, 10.9],
    [9.6, -5.7, -37.2, -0.8, -0.5, false, 11.6],
    // 24-step Grand Subterranean Descent: 5 torch pairs lighting BOTH flanks down to -17.5m
    [-3.95, -6.8, -42.5, 1.0, 0.0, false, 12.1],
    [3.95, -6.8, -42.5, -1.0, 0.0, true, 12.7],
    [-3.95, -9.4, -46.5, 1.0, 0.0, false, 13.3],
    [3.95, -9.4, -46.5, -1.0, 0.0, false, 13.9],
    [-3.95, -12.0, -50.5, 1.0, 0.0, true, 14.5],
    [3.95, -12.0, -50.5, -1.0, 0.0, false, 15.1],
    [-3.95, -14.6, -54.5, 1.0, 0.0, false, 15.7],
    [3.95, -14.6, -54.5, -1.0, 0.0, true, 16.3],
    // Abyssal Vault Columns & North Wall + Beast Tomb Arch
    [-9.2, -16.6, -65.1, 0.0, 1.0, false, 17.0],
    [9.2, -16.6, -65.1, 0.0, 1.0, false, 17.6],
    [-9.2, -16.6, -78.1, 0.0, 1.0, true, 18.2],
    [9.2, -16.6, -78.1, 0.0, 1.0, false, 18.8],
    [-6.0, -16.6, -87.8, 0.0, 1.0, false, 19.4],
    [6.0, -16.6, -87.8, 0.0, 1.0, false, 20.0],
    [-24.2, -16.6, -62.5, 0.0, 1.0, true, 20.6],
    [-24.2, -16.6, -82.5, 0.0, -1.0, false, 21.2],
  ];
  for (const [tx, ty, tz, nx, nz, realPt, ph] of torchPositions) {
    addWallTorch(g, tx, ty, tz, nx, nz, flameMeshes, torchLights, realPt, ph);
  }

  // 11. Chamber Floor Boulders & Moss Accents tucked safely against outer walls (corridors kept wide open)
  const wallBoulders: Array<[number, number, number, number, number, boolean]> = [
    [-2.8, 0.35, -3.5, 0.85, 0.65, true],
    [2.8, 0.35, -3.8, 0.82, 0.62, true],
    [-9.8, -7.5, -24.5, 1.35, 0.95, true],
    [9.8, -7.5, -24.5, 1.35, 0.95, true],
    [-25.5, -8.8, -25.8, 1.55, 1.1, true],
    [25.5, -10.8, -25.8, 1.55, 1.1, false],
    [-15.6, -18.3, -59.5, 1.85, 1.35, true],
    [15.6, -18.3, -59.5, 1.85, 1.35, false],
    [-32.0, -18.3, -64.0, 1.8, 1.3, true],
    [-32.0, -18.3, -81.0, 1.8, 1.3, true],
    [32.0, -19.0, -64.0, 1.7, 1.2, false],
    [32.0, -19.0, -81.0, 1.7, 1.2, false],
  ];
  for (let i = 0; i < wallBoulders.length; i++) {
    const [x, y, z, r, h, hasMoss] = wallBoulders[i];
    const rock = new THREE.Mesh(boulderGeo, botwPillarMat);
    rock.position.set(x, y, z);
    rock.scale.set(r, h, r * 0.9);
    rock.rotation.set(i * 0.3, i * 1.1, i * 0.2);
    rock.castShadow = false;
    rock.receiveShadow = true;
    g.add(rock);

    if (hasMoss) {
      const cap = new THREE.Mesh(boulderGeo, i % 2 === 0 ? mossMat : mossBrightMat);
      cap.position.set(x, y + h * 0.56, z);
      cap.scale.set(r * 0.82, h * 0.35, r * 0.78);
      cap.rotation.y = i * 0.9;
      g.add(cap);
    }
  }

  // 12. Stylized Mid-Poly Beast Carcass resting atop the Tomb Plinth in Forgotten Beast Tomb (-24.2, -72.5)!
  const boneMat = new THREE.MeshStandardMaterial({
    color: '#E5DCC4',
    roughness: 0.78,
    flatShading: true,
  });
  const agedBoneMat = new THREE.MeshStandardMaterial({
    color: '#C7BC9F',
    roughness: 0.84,
    flatShading: true,
  });
  const socketMat = new THREE.MeshStandardMaterial({
    color: '#1A1C22',
    roughness: 0.95,
  });

  const carcass = new THREE.Group();
  const vertGeo = new THREE.CylinderGeometry(0.11, 0.135, 0.36, 8);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const vx = Math.sin(t * 2.1) * 0.42;
    const vz = -1.65 + t * 3.1;
    const vy = 0.14 + Math.sin(t * Math.PI) * 0.08;
    const vert = new THREE.Mesh(vertGeo, i % 2 === 0 ? boneMat : agedBoneMat);
    vert.position.set(vx, vy, vz);
    vert.rotation.x = Math.PI / 2;
    vert.rotation.z = -Math.cos(t * 2.1) * 0.35;
    vert.castShadow = false;
    carcass.add(vert);
  }
  for (let i = 0; i < 6; i++) {
    const t = (i + 1.3) / 8;
    const rx = Math.sin(t * 2.1) * 0.42;
    const rz = -1.65 + t * 3.1;
    const ribScale = 0.76 + Math.sin((i / 5) * Math.PI) * 0.44;
    for (const side of [-1, 1]) {
      const broken = i === 4 && side === 1;
      const ribGroup = new THREE.Group();
      ribGroup.position.set(rx, 0.16, rz);
      ribGroup.rotation.y = -Math.cos(t * 2.1) * 0.25;
      if (broken) {
        const lowerCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.06, 0.0, 0.0),
          new THREE.Vector3(side * 0.38 * ribScale, 0.18 * ribScale, 0.0),
          new THREE.Vector3(side * 0.56 * ribScale, 0.44 * ribScale, -0.02),
        ]);
        const lowerMesh = new THREE.Mesh(
          createTaperedCurveGeometry(lowerCurve, 8, 0.052, 0.036, 6),
          boneMat
        );
        lowerMesh.castShadow = false;
        const snappedCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.54, 0.02, 0.12),
          new THREE.Vector3(side * 0.74, 0.05, 0.24),
          new THREE.Vector3(side * 0.88, 0.03, 0.36),
        ]);
        const snappedMesh = new THREE.Mesh(
          createTaperedCurveGeometry(snappedCurve, 6, 0.038, 0.024, 6),
          agedBoneMat
        );
        snappedMesh.castShadow = false;
        ribGroup.add(lowerMesh, snappedMesh);
      } else {
        const ribCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.06, 0.0, 0.0),
          new THREE.Vector3(side * 0.46 * ribScale, 0.26 * ribScale, 0.0),
          new THREE.Vector3(side * 0.62 * ribScale, 0.64 * ribScale, 0.01),
          new THREE.Vector3(side * 0.38 * ribScale, 0.96 * ribScale, 0.02),
        ]);
        const ribMesh = new THREE.Mesh(
          createTaperedCurveGeometry(ribCurve, 12, 0.055, 0.026, 6),
          i % 2 === 0 ? boneMat : agedBoneMat
        );
        ribMesh.castShadow = false;
        ribGroup.add(ribMesh);
      }
      carcass.add(ribGroup);
    }
  }
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 7), agedBoneMat);
  pelvis.scale.set(1.55, 0.52, 0.92);
  pelvis.position.set(0.02, 0.18, -1.68);
  pelvis.castShadow = false;
  carcass.add(pelvis);

  const skull = new THREE.Group();
  skull.position.set(0.42, 0.22, 1.72);
  skull.rotation.set(0.08, 0.42, -0.22);
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 9), boneMat);
  cranium.scale.set(0.92, 0.74, 1.18);
  cranium.castShadow = false;
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.25, 0.62, 8), boneMat);
  snout.rotation.x = Math.PI / 2 + 0.06;
  snout.scale.set(1.05, 1.0, 0.72);
  snout.position.set(0, -0.05, 0.44);
  snout.castShadow = false;
  const jawCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.16, -0.14, -0.04),
    new THREE.Vector3(-0.14, -0.21, 0.26),
    new THREE.Vector3(0.0, -0.23, 0.52),
    new THREE.Vector3(0.14, -0.21, 0.26),
    new THREE.Vector3(0.16, -0.14, -0.04),
  ]);
  const jaw = new THREE.Mesh(createTaperedCurveGeometry(jawCurve, 12, 0.055, 0.055, 6), agedBoneMat);
  jaw.rotation.set(0.14, 0.1, 0);
  jaw.castShadow = false;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), socketMat);
  eyeL.position.set(-0.19, 0.04, 0.22);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.19;
  const hornCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, 0.12, -0.05),
    new THREE.Vector3(-0.42, 0.34, -0.18),
    new THREE.Vector3(-0.56, 0.56, -0.34),
    new THREE.Vector3(-0.46, 0.74, -0.52),
  ]);
  const hornL = new THREE.Mesh(createTaperedCurveGeometry(hornCurveL, 12, 0.088, 0.014, 7), agedBoneMat);
  hornL.castShadow = false;
  const hornCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.22, 0.12, -0.05),
    new THREE.Vector3(0.36, 0.27, -0.14),
    new THREE.Vector3(0.45, 0.36, -0.22),
  ]);
  const hornR = new THREE.Mesh(createTaperedCurveGeometry(hornCurveR, 7, 0.085, 0.046, 7), agedBoneMat);
  hornR.castShadow = false;
  skull.add(cranium, snout, jaw, eyeL, eyeR, hornL, hornR);
  carcass.add(skull);

  carcass.position.set(-24.2, -19.05 + 0.64, -72.5);
  carcass.rotation.y = 0.24;
  g.add(carcass);

  // 13. Moody Cavern Room Accent Lighting (complementing flickering torches smoothly)
  const mouthBounce = new THREE.PointLight('#84B4E0', 3.2, 18, 1.45);
  mouthBounce.position.set(0, 3.2, -2.0);
  g.add(mouthBounce);

  const waterfallMistLight = new THREE.PointLight('#34D399', 3.4, 24, 1.3);
  waterfallMistLight.position.set(-20.0, -4.5, -31.0);
  g.add(waterfallMistLight);

  const crystalChasmLight = new THREE.PointLight('#38BDF8', 3.6, 24, 1.3);
  crystalChasmLight.position.set(19.5, -6.5, -31.0);
  g.add(crystalChasmLight);

  const abyssalVaultGlow = new THREE.PointLight('#67E8F9', 4.2, 38, 1.15);
  abyssalVaultGlow.position.set(0, -10.5, -72.5);
  g.add(abyssalVaultGlow);

  return g;
}

const MIN_FISH_WATER_DEPTH = 0.34;
const FISH_BANK_CLEARANCE = 0.45;

function buildVerifiedWetSplines(
  terrain: TerrainData,
  pts: [number, number][],
  width: number,
  levelY: number,
  isLoop: boolean
): RiverSwimSpline[] {
  if (pts.length < 2) return [];
  const vecPts = pts.map(([px, pz]) => new THREE.Vector3(px, 0, pz));
  const curve = new THREE.CatmullRomCurve3(vecPts, isLoop, 'centripetal', 0.5);
  const rawLength = curve.getLength();
  if (rawLength < 0.8) return [];

  const sampleCount = Math.max(20, Math.min(360, Math.round(rawLength / 0.85)));
  const spaced = curve.getSpacedPoints(sampleCount);
  const halfWidth = Math.max(0.8, width * 0.48);

  const probeAsymmetricMargins = (
    cx: number,
    cz: number,
    nx: number,
    nz: number
  ): { safeLeft: number; safeRight: number } => {
    const probeSteps = 8;
    let maxLeft = 0;
    let maxRight = 0;
    for (let p = 1; p <= probeSteps; p++) {
      const off = (halfWidth * p) / probeSteps;
      const hL = sampleTerrainHeight(terrain, cx - nx * off, cz - nz * off);
      if (levelY - hL >= MIN_FISH_WATER_DEPTH) {
        maxLeft = off;
      } else {
        break;
      }
    }
    for (let p = 1; p <= probeSteps; p++) {
      const off = (halfWidth * p) / probeSteps;
      const hR = sampleTerrainHeight(terrain, cx + nx * off, cz + nz * off);
      if (levelY - hR >= MIN_FISH_WATER_DEPTH) {
        maxRight = off;
      } else {
        break;
      }
    }
    return {
      safeLeft: Math.max(0, maxLeft - FISH_BANK_CLEARANCE),
      safeRight: Math.max(0, maxRight - FISH_BANK_CLEARANCE),
    };
  };

  const annotated: Array<{ sample: RiverSwimSplineSample; isWet: boolean }> = [];

  for (let i = 0; i <= sampleCount; i++) {
    const cur = spaced[i];
    const prev = isLoop
      ? spaced[(i - 1 + sampleCount) % sampleCount]
      : spaced[Math.max(0, i - 1)];
    const next = isLoop
      ? spaced[(i + 1) % sampleCount]
      : spaced[Math.min(sampleCount, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tLen = Math.max(0.0001, Math.hypot(tx, tz));
    tx /= tLen;
    tz /= tLen;
    const nx = -tz;
    const nz = tx;

    let cx = cur.x;
    let cz = cur.z;
    let bedY = sampleTerrainHeight(terrain, cx, cz);

    // If centerline drifted onto a bend bank, recenter onto the deepest genuine water nearby
    if (levelY - bedY < MIN_FISH_WATER_DEPTH) {
      let bestBed = bedY;
      let bestX = cx;
      let bestZ = cz;
      for (let step = 1; step <= 6; step++) {
        const off = (halfWidth * step) / 6;
        for (const sign of [-1, 1] as const) {
          const px = cx + nx * off * sign;
          const pz = cz + nz * off * sign;
          const h = sampleTerrainHeight(terrain, px, pz);
          if (h < bestBed) {
            bestBed = h;
            bestX = px;
            bestZ = pz;
          }
        }
      }
      cx = bestX;
      cz = bestZ;
      bedY = bestBed;
    }

    const isWet = levelY - bedY >= MIN_FISH_WATER_DEPTH;
    const { safeLeft, safeRight } = isWet
      ? probeAsymmetricMargins(cx, cz, nx, nz)
      : { safeLeft: 0, safeRight: 0 };

    annotated.push({
      isWet,
      sample: {
        x: cx,
        z: cz,
        tx,
        tz,
        nx,
        nz,
        safeHalfW: Math.min(safeLeft, safeRight),
        safeLeft,
        safeRight,
        bedY,
      },
    });
  }

  // If the entire closed loop is genuinely submerged, keep it as a single closed loop!
  if (isLoop && annotated.every((a) => a.isWet)) {
    return [
      {
        samples: annotated.map((a) => a.sample),
        length: rawLength,
        isLoop: true,
        levelY,
        halfWidth,
        terrain,
      },
    ];
  }

  // Otherwise split into strictly wet contiguous open sub-segments so fish NEVER cross dry land!
  const result: RiverSwimSpline[] = [];
  let run: RiverSwimSplineSample[] = [];
  const flushRun = () => {
    if (run.length >= 3) {
      let segLen = 0;
      for (let i = 1; i < run.length; i++) {
        segLen += Math.hypot(run[i].x - run[i - 1].x, run[i].z - run[i - 1].z);
      }
      if (segLen >= 1.6) {
        // Recompute clean unit tangents/normals on the verified wet sub-segment
        for (let i = 0; i < run.length; i++) {
          const p0 = run[Math.max(0, i - 1)];
          const p1 = run[Math.min(run.length - 1, i + 1)];
          let tx = p1.x - p0.x;
          let tz = p1.z - p0.z;
          const l = Math.max(0.0001, Math.hypot(tx, tz));
          tx /= l;
          tz /= l;
          run[i].tx = tx;
          run[i].tz = tz;
          run[i].nx = -tz;
          run[i].nz = tx;
        }
        result.push({
          samples: run,
          length: segLen,
          isLoop: false,
          levelY,
          halfWidth,
          terrain,
        });
      }
    }
    run = [];
  };

  for (let i = 0; i < annotated.length; i++) {
    if (annotated[i].isWet) {
      run.push(annotated[i].sample);
    } else {
      flushRun();
    }
  }
  flushRun();

  return result;
}

function sampleRiverSwimSpline(
  spline: RiverSwimSpline,
  sInput: number,
  out: RiverSwimSplineSample
): void {
  const n = spline.samples.length - 1;
  let s = sInput;
  if (spline.isLoop) {
    s = ((s % spline.length) + spline.length) % spline.length;
  } else {
    s = Math.max(0, Math.min(spline.length, s));
  }
  const fIdx = (s / Math.max(0.001, spline.length)) * n;
  const i0 = Math.min(n - 1, Math.max(0, Math.floor(fIdx)));
  const i1 = i0 + 1;
  const frac = fIdx - i0;
  const a = spline.samples[i0];
  const b = spline.samples[i1];

  out.x = a.x + (b.x - a.x) * frac;
  out.z = a.z + (b.z - a.z) * frac;
  let tx = a.tx + (b.tx - a.tx) * frac;
  let tz = a.tz + (b.tz - a.tz) * frac;
  const tLen = Math.max(0.0001, Math.hypot(tx, tz));
  tx /= tLen;
  tz /= tLen;
  out.tx = tx;
  out.tz = tz;
  out.nx = -tz;
  out.nz = tx;
  out.safeHalfW = a.safeHalfW + (b.safeHalfW - a.safeHalfW) * frac;
  out.safeLeft = a.safeLeft + (b.safeLeft - a.safeLeft) * frac;
  out.safeRight = a.safeRight + (b.safeRight - a.safeRight) * frac;
  out.bedY = a.bedY + (b.bedY - a.bedY) * frac;
}

const _fishSplineSample: RiverSwimSplineSample = {
  x: 0,
  z: 0,
  tx: 0,
  tz: 1,
  nx: -1,
  nz: 0,
  safeHalfW: 0.5,
  safeLeft: 0.5,
  safeRight: 0.5,
  bedY: -1,
};

export function buildRiverFishGroup(
  terrain: TerrainData,
  islandGroup: THREE.Group,
  _timeUniform: { value: number }
): RiverFishHandle[] {
  const waterBodies = terrain.waterBodies ?? [];
  const wmCfg = terrain.waterMakerConfig;
  const rootFishSlot = wmCfg
    ? resolveWaterEcosystemProps(wmCfg).find((s) => s.kind === 'fish')
    : undefined;

  const hasPerBodyFish = waterBodies.some((wb) => {
    const slot = wb.ecosystemProps?.find((s) => s.kind === 'fish') ?? rootFishSlot;
    return Boolean(slot && slot.enabled && slot.density > 0.02);
  });

  if (wmCfg) {
    const rootEnabled = Boolean(rootFishSlot && rootFishSlot.enabled && rootFishSlot.density > 0.02);
    if (!hasPerBodyFish && !(rootEnabled && wmCfg.includeOceanLife)) return [];
    if (waterBodies.length === 0 && !wmCfg.includeOceanLife) return [];
  } else if (terrain.freeformWorld && !hasPerBodyFish) {
    // User-created freeform worlds without explicit fish water bodies start depopulated
    return [];
  }

  const fishDensity = rootFishSlot ? rootFishSlot.density : 0.8;
  const handles: RiverFishHandle[] = [];
  const riverSplines: { spline: RiverSwimSpline; pts: [number, number][] }[] = [];

  for (const wb of waterBodies) {
    const bodyFishSlot = wb.ecosystemProps?.find((s) => s.kind === 'fish') ?? rootFishSlot;
    if (bodyFishSlot && (!bodyFishSlot.enabled || bodyFishSlot.density <= 0.02)) {
      continue;
    }
    const levelY = IslandTerrain.waterLevel + Math.max(0, wb.waterLevelOffset ?? 0);
    if ((wb.kind === 'river' || wb.kind === 'stream') && (wb.points?.length ?? 0) >= 2) {
      const w = Math.max(1.8, wb.width || 4.0);
      const wetSplines = buildVerifiedWetSplines(terrain, wb.points!, w, levelY, false);
      for (const spline of wetSplines) {
        riverSplines.push({ spline, pts: wb.points! });
      }
    } else if (wb.kind === 'lake' || wb.kind === 'pond') {
      const hasLongPath =
        wb.points &&
        wb.points.length >= 2 &&
        Math.hypot(
          wb.points[wb.points.length - 1][0] - wb.points[0][0],
          wb.points[wb.points.length - 1][1] - wb.points[0][1]
        ) >= 3.2;

      if (hasLongPath && wb.points) {
        const w = Math.max(2.2, (wb.width || 6.0) * 0.72);
        const wetSplines = buildVerifiedWetSplines(terrain, wb.points, w, levelY, false);
        for (const spline of wetSplines) {
          riverSplines.push({ spline, pts: wb.points });
        }
      } else {
        // Smooth closed elliptical swim loop strictly inside the verified submerged lake basin
        const rx = Math.max(1.4, (wb.radiusX || wb.width * 0.5 || 5) * 0.48);
        const rz = Math.max(1.4, (wb.radiusZ || wb.width * 0.5 || 5) * 0.48);
        const loopPts: [number, number][] = [];
        for (let s = 0; s < 12; s++) {
          const a = (s / 12) * Math.PI * 2;
          loopPts.push([wb.center[0] + Math.cos(a) * rx, wb.center[1] + Math.sin(a) * rz]);
        }
        const wetSplines = buildVerifiedWetSplines(
          terrain,
          loopPts,
          Math.min(rx, rz) * 0.7,
          levelY,
          true
        );
        for (const spline of wetSplines) {
          riverSplines.push({ spline, pts: loopPts });
        }
      }
    }
  }

  // Optional coastal reef fish schools when Ocean Life is enabled (strictly verified over deep ocean water!)
  if (riverSplines.length === 0 && wmCfg?.includeOceanLife) {
    const landRadius = getTerrainRadius(terrain);
    const oceanY = IslandTerrain.waterLevel;
    const candidatePools: Array<[number, number]> = [];
    for (let i = 0; i < 64 && candidatePools.length < 4; i++) {
      const ang = i * 2.39996;
      const rad = landRadius * (0.35 + ((i * 0.17) % 0.55));
      const cx = Math.cos(ang) * rad;
      const cz = Math.sin(ang) * rad;
      const centerBed = sampleTerrainHeight(terrain, cx, cz);
      if (centerBed > oceanY - 0.75 || centerBed < oceanY - 4.2) continue;
      // Ensure an entire 3.6m swim ring around this reef spot is strictly deep underwater
      let ringAllWet = true;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const h = sampleTerrainHeight(terrain, cx + Math.cos(a) * 3.6, cz + Math.sin(a) * 3.6);
        if (h > oceanY - 0.55) {
          ringAllWet = false;
          break;
        }
      }
      if (!ringAllWet) continue;
      if (candidatePools.some(([px, pz]) => Math.hypot(px - cx, pz - cz) < 14)) continue;
      candidatePools.push([cx, cz]);
      const loopPts: [number, number][] = [];
      for (let s = 0; s < 10; s++) {
        const a = (s / 10) * Math.PI * 2;
        loopPts.push([cx + Math.cos(a) * 2.4, cz + Math.sin(a) * 2.4]);
      }
      const wetSplines = buildVerifiedWetSplines(terrain, loopPts, 2.2, oceanY, true);
      for (const spline of wetSplines) {
        riverSplines.push({ spline, pts: loopPts });
      }
    }
  }

  if (riverSplines.length === 0) return [];

  // Articulated 3-segment trout/koi silhouette (front head+torso, mid-body, forked caudal tail + sculling pectoral fins)
  const frontTorsoRaw = new THREE.SphereGeometry(0.15, 10, 8);
  frontTorsoRaw.scale(0.52, 0.72, 1.48);
  frontTorsoRaw.translate(0, 0, 0.08);

  const dorsalRaw = new THREE.ConeGeometry(0.055, 0.16, 4);
  dorsalRaw.scale(0.42, 1.0, 1.35);
  dorsalRaw.rotateX(-Math.PI * 0.28);
  dorsalRaw.translate(0, 0.115, -0.02);

  const frontParts = [
    normalizeGeometryForMerge(frontTorsoRaw),
    normalizeGeometryForMerge(dorsalRaw),
  ];
  frontTorsoRaw.dispose();
  dorsalRaw.dispose();
  const fishFrontGeo = mergeGeometries(frontParts, false) ?? new THREE.BufferGeometry();
  frontParts.forEach((p) => p.dispose());

  // Tapered mid-body segment (pivots smoothly behind front torso for traveling S-wave)
  const midRaw = new THREE.ConeGeometry(0.11, 0.30, 8);
  midRaw.rotateX(-Math.PI / 2);
  midRaw.scale(0.54, 0.86, 1.0);
  midRaw.translate(0, 0, -0.11);
  const pelvicRaw = new THREE.ConeGeometry(0.036, 0.09, 4);
  pelvicRaw.scale(0.45, 1.0, 1.1);
  pelvicRaw.rotateX(Math.PI * 0.72);
  pelvicRaw.translate(0, -0.068, -0.08);
  const midParts = [
    normalizeGeometryForMerge(midRaw),
    normalizeGeometryForMerge(pelvicRaw),
  ];
  midRaw.dispose();
  pelvicRaw.dispose();
  const fishMidGeo = mergeGeometries(midParts, false) ?? new THREE.BufferGeometry();
  midParts.forEach((p) => p.dispose());

  // Graceful forked crescent caudal tail fin
  const tailUpperRaw = new THREE.ConeGeometry(0.075, 0.22, 4);
  tailUpperRaw.scale(0.28, 1.0, 0.85);
  tailUpperRaw.rotateX(-Math.PI * 0.64);
  tailUpperRaw.translate(0, 0.055, -0.09);
  const tailLowerRaw = new THREE.ConeGeometry(0.07, 0.21, 4);
  tailLowerRaw.scale(0.28, 1.0, 0.85);
  tailLowerRaw.rotateX(-Math.PI * 0.36);
  tailLowerRaw.translate(0, -0.05, -0.09);
  const tailParts = [
    normalizeGeometryForMerge(tailUpperRaw),
    normalizeGeometryForMerge(tailLowerRaw),
  ];
  tailUpperRaw.dispose();
  tailLowerRaw.dispose();
  const fishTailGeo = mergeGeometries(tailParts, false) ?? new THREE.BufferGeometry();
  tailParts.forEach((p) => p.dispose());

  // Translucent delicate pectoral fins for gentle sculling
  const pectGeo = new THREE.ConeGeometry(0.048, 0.14, 4);
  pectGeo.scale(0.32, 1.0, 0.85);
  pectGeo.rotateZ(Math.PI * 0.45);
  pectGeo.rotateY(-0.35);
  pectGeo.translate(-0.05, -0.01, -0.02);

  const eyeGeo = new THREE.SphereGeometry(0.017, 6, 5);
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.15, metalness: 0.2 });

  const fishPalette =
    wmCfg?.presetId === 'oceanReef'
      ? [
          { body: '#38BDF8', fin: '#7DD3FC' }, // blue reef tang
          { body: '#FACC15', fin: '#FEF08A' }, // yellow butterflyfish
          { body: '#FB7185', fin: '#FDA4AF' }, // coral clownfish
          { body: '#F97316', fin: '#FDBA74' }, // bright reef anthias
          { body: '#34D399', fin: '#6EE7B7' }, // emerald wrasse
        ]
      : [
          { body: '#FF8433', fin: '#FFB067' }, // sunset koi orange
          { body: '#F4C44E', fin: '#FFE08A' }, // golden river carp
          { body: '#D95B43', fin: '#F08A72' }, // brook trout coral
          { body: '#E59A4B', fin: '#F7C686' }, // warm amber trout
          { body: '#6BB8B0', fin: '#9FDAD4' }, // silver-jade river dace
        ];
  const fishMats = fishPalette.map((p) => ({
    body: new THREE.MeshStandardMaterial({
      color: p.body,
      emissive: new THREE.Color(p.body),
      emissiveIntensity: 0.18,
      roughness: 0.24,
      metalness: 0.08,
    }),
    fin: new THREE.MeshStandardMaterial({
      color: p.fin,
      emissive: new THREE.Color(p.fin),
      emissiveIntensity: 0.12,
      roughness: 0.32,
      metalness: 0.04,
      transparent: true,
      opacity: 0.88,
    }),
  }));

  const totalCount = Math.min(
    48,
    Math.max(4, Math.round(Math.max(10, riverSplines.length * 10) * fishDensity))
  );
  for (let i = 0; i < totalCount; i++) {
    const entry = riverSplines[i % riverSplines.length];
    const spline = entry.spline;

    // Pair nearby fish into calm small schools cruising smoothly along the verified wet channel
    const schoolCluster = Math.floor(i / 2);
    const pairMember = i % 2;
    const baseProg = ((schoolCluster * 0.13 + pairMember * 0.018) % 0.8) + 0.1;
    const initS = baseProg * spline.length;
    const dir: 1 | -1 = spline.isLoop ? 1 : schoolCluster % 2 === 0 ? 1 : -1;

    sampleRiverSwimSpline(spline, initS, _fishSplineSample);
    const laneNorm = ((i % 5) - 2) / 2; // -1..+1
    const rawLat =
      laneNorm < 0
        ? laneNorm * _fishSplineSample.safeLeft * 0.72
        : laneNorm * _fishSplineSample.safeRight * 0.72;
    let initLat = rawLat;
    let wx = _fishSplineSample.x + _fishSplineSample.nx * initLat;
    let wz = _fishSplineSample.z + _fishSplineSample.nz * initLat;
    let actualBedY = sampleTerrainHeight(terrain, wx, wz);

    // Fallback to verified wet centerline if offset spot is too shallow
    if (spline.levelY - actualBedY < MIN_FISH_WATER_DEPTH) {
      initLat = 0;
      wx = _fishSplineSample.x;
      wz = _fishSplineSample.z;
      actualBedY = sampleTerrainHeight(terrain, wx, wz);
      if (spline.levelY - actualBedY < MIN_FISH_WATER_DEPTH) continue;
    }

    const maxWy = spline.levelY - 0.14;
    const minWy = Math.min(maxWy, actualBedY + 0.12);
    const initDepthOffset = 0.2 + (i % 3) * 0.1;
    const wy = THREE.MathUtils.clamp(spline.levelY - initDepthOffset, minWy, maxWy);
    const initYaw = Math.atan2(_fishSplineSample.tx * dir, _fishSplineSample.tz * dir);

    const grp = new THREE.Group();
    const palette = fishMats[i % fishMats.length];

    const bodyGroup = new THREE.Group();
    const frontMesh = new THREE.Mesh(fishFrontGeo, palette.body);
    bodyGroup.add(frontMesh);

    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.056, 0.022, 0.205);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.056, 0.022, 0.205);
    bodyGroup.add(eyeL, eyeR);

    const pectoralL = new THREE.Mesh(pectGeo, palette.fin);
    pectoralL.position.set(-0.068, -0.025, 0.09);
    const pectoralR = new THREE.Mesh(pectGeo, palette.fin);
    pectoralR.scale.x = -1;
    pectoralR.position.set(0.068, -0.025, 0.09);
    bodyGroup.add(pectoralL, pectoralR);

    const midBodyGroup = new THREE.Group();
    midBodyGroup.position.set(0, 0, -0.06);
    const midMesh = new THREE.Mesh(fishMidGeo, palette.body);
    midBodyGroup.add(midMesh);

    const tailGroup = new THREE.Group();
    tailGroup.position.set(0, 0, -0.22);
    const tailMesh = new THREE.Mesh(fishTailGeo, palette.fin);
    tailGroup.add(tailMesh);

    midBodyGroup.add(tailGroup);
    bodyGroup.add(midBodyGroup);
    grp.add(bodyGroup);

    const scale = 1.05 + (i % 4) * 0.16;
    grp.scale.setScalar(scale);
    grp.position.set(wx, wy, wz);
    grp.rotation.set(0, initYaw, 0);
    islandGroup.add(grp);

    const cruiseSpeed = 0.78 + (i % 5) * 0.16; // calm natural 0.78–1.42 m/s
    handles.push({
      group: grp,
      bodyGroup,
      midBodyGroup,
      tailGroup,
      pectoralL,
      pectoralR,
      spline,
      riverPoints: entry.pts,
      baseProgress: baseProg,
      speed: dir * cruiseSpeed,
      lateralOffset: initLat,
      depthY: wy,
      phase: i * 1.73,
      s: initS,
      dir,
      wx,
      wy,
      wz,
      yaw: initYaw,
      yawRate: 0,
      pitch: 0,
      roll: 0,
      currentSpeed: cruiseSpeed * 0.8,
      cruiseSpeed,
      cyclePeriod: 3.1 + (i % 5) * 0.55,
      swimPhase: i * 2.1,
      lat: initLat,
      targetLat: initLat,
      latTimer: 2.0 + (i % 4) * 1.4,
      depthOffset: initDepthOffset,
      targetDepthOffset: initDepthOffset,
      lastElapsed: -1,
    });
  }
  return handles;
}

/**
 * Populates riverbeds, streams, and lakes with tactile underwater scenery in GPU-instanced draw calls.
 */
export function buildRiverbedEcosystemGroup(
  terrain: TerrainData,
  timeUniform: { value: number }
): THREE.Group | null {
  return buildWaterEcosystemPropsGroup(terrain, timeUniform);
}

const _fishTargetSample: RiverSwimSplineSample = {
  x: 0,
  z: 0,
  tx: 0,
  tz: 1,
  nx: -1,
  nz: 0,
  safeHalfW: 0.5,
  safeLeft: 0.5,
  safeRight: 0.5,
  bedY: -1,
};

export function updateRiverFishAnimations(
  fishList: RiverFishHandle[] | undefined,
  elapsedTime: number,
  playerX?: number,
  playerZ?: number
): void {
  if (!fishList || fishList.length === 0) return;
  const checkDist = playerX !== undefined && playerZ !== undefined;
  const maxDistSq = 58 * 58;

  for (let i = 0; i < fishList.length; i++) {
    const f = fishList[i];
    const spline = f.spline;
    if (!spline || spline.samples.length < 2) continue;

    const dt =
      f.lastElapsed < 0
        ? 0.016
        : Math.min(0.05, Math.max(0.0, elapsedTime - f.lastElapsed));
    f.lastElapsed = elapsedTime;
    if (dt <= 0) continue;

    // Distance culling check against current fish position before heavy updates
    if (checkDist) {
      const dpx = f.wx - playerX!;
      const dpz = f.wz - playerZ!;
      const vis = dpx * dpx + dpz * dpz <= maxDistSq;
      f.group.visible = vis;
      if (!vis) {
        f.s += f.dir * f.cruiseSpeed * 0.75 * dt;
        if (spline.isLoop) {
          f.s = ((f.s % spline.length) + spline.length) % spline.length;
        } else {
          const pad = Math.min(3.5, spline.length * 0.15);
          if (f.s > spline.length - pad) {
            f.s = spline.length - pad;
            f.dir = -1;
          } else if (f.s < pad) {
            f.s = pad;
            f.dir = 1;
          }
        }
        sampleRiverSwimSpline(spline, f.s, _fishSplineSample);
        const clampedLat = THREE.MathUtils.clamp(
          f.lat,
          -_fishSplineSample.safeLeft * 0.75,
          _fishSplineSample.safeRight * 0.75
        );
        f.wx = _fishSplineSample.x + _fishSplineSample.nx * clampedLat;
        f.wz = _fishSplineSample.z + _fishSplineSample.nz * clampedLat;
        f.yaw = Math.atan2(_fishSplineSample.tx * f.dir, _fishSplineSample.tz * f.dir);
        continue;
      }
    }

    // 1. Burst-and-glide propulsion envelope (2-3 tail strokes, then smooth hydrodynamic coasting)
    const cyclePos = ((elapsedTime / f.cyclePeriod + f.phase * 0.17) % 1 + 1) % 1;
    const burstRaw =
      cyclePos < 0.46 ? Math.sin((cyclePos / 0.46) * Math.PI) : 0;
    const effort = 0.22 + 0.78 * (burstRaw * burstRaw);
    const targetSpeed = f.cruiseSpeed * (0.56 + 0.62 * effort);
    f.currentSpeed = THREE.MathUtils.damp(f.currentSpeed, targetSpeed, 2.8, dt);

    // 2. Leisurely lateral lane & depth meandering strictly inside verified asymmetric wet bank bounds
    f.latTimer -= dt;
    sampleRiverSwimSpline(spline, f.s, _fishSplineSample);
    const minSafeLat = -_fishSplineSample.safeLeft * 0.76;
    const maxSafeLat = _fishSplineSample.safeRight * 0.76;
    if (f.latTimer <= 0) {
      f.latTimer = 4.2 + ((Math.sin(elapsedTime * 1.1 + f.phase * 3.1) * 0.5 + 0.5) * 4.5);
      const lanePick = Math.sin(elapsedTime * 0.53 + f.phase * 2.3);
      f.targetLat = lanePick < 0 ? lanePick * (-minSafeLat) : lanePick * maxSafeLat;
      f.targetDepthOffset = 0.18 + (Math.cos(elapsedTime * 0.41 + f.phase * 1.9) * 0.5 + 0.5) * 0.28;
    }
    f.targetLat = THREE.MathUtils.clamp(f.targetLat, minSafeLat, maxSafeLat);
    f.lat = THREE.MathUtils.damp(f.lat, f.targetLat, 0.85, dt);
    f.depthOffset = THREE.MathUtils.damp(f.depthOffset, f.targetDepthOffset, 0.9, dt);

    // 3. Advance spline anchor along current travel direction & gracefully reverse before ends
    const toAnchorX = _fishSplineSample.x - f.wx;
    const toAnchorZ = _fishSplineSample.z - f.wz;
    const alongAnchor =
      toAnchorX * (_fishSplineSample.tx * f.dir) + toAnchorZ * (_fishSplineSample.tz * f.dir);
    const anchorAdvance = alongAnchor < 1.2 ? f.currentSpeed * dt : f.currentSpeed * 0.35 * dt;
    f.s += f.dir * anchorAdvance;

    if (spline.isLoop) {
      f.s = ((f.s % spline.length) + spline.length) % spline.length;
    } else {
      const turnPad = Math.min(3.8, spline.length * 0.18);
      if (f.dir === 1 && f.s >= spline.length - turnPad) {
        f.dir = -1;
        f.targetLat = f.lat >= 0 ? minSafeLat * 0.6 : maxSafeLat * 0.6;
      } else if (f.dir === -1 && f.s <= turnPad) {
        f.dir = 1;
        f.targetLat = f.lat >= 0 ? minSafeLat * 0.6 : maxSafeLat * 0.6;
      }
      f.s = THREE.MathUtils.clamp(f.s, 0.4, Math.max(0.4, spline.length - 0.4));
    }

    // 4. Smooth look-ahead steering inside verified water lane
    const lookAhead = Math.min(2.6, Math.max(1.0, spline.halfWidth * 0.65));
    sampleRiverSwimSpline(spline, f.s + f.dir * lookAhead, _fishTargetSample);
    const clampedTargetLat = THREE.MathUtils.clamp(
      f.lat,
      -_fishTargetSample.safeLeft * 0.74,
      _fishTargetSample.safeRight * 0.74
    );
    const goalX = _fishTargetSample.x + _fishTargetSample.nx * clampedTargetLat;
    const goalZ = _fishTargetSample.z + _fishTargetSample.nz * clampedTargetLat;

    const desiredYaw = Math.atan2(goalX - f.wx, goalZ - f.wz);
    const yawErr = Math.atan2(Math.sin(desiredYaw - f.yaw), Math.cos(desiredYaw - f.yaw));
    const maxTurnRate = 2.65;
    const desiredYawRate = THREE.MathUtils.clamp(yawErr * 3.1, -maxTurnRate, maxTurnRate);
    f.yawRate = THREE.MathUtils.damp(f.yawRate, desiredYawRate, 6.0, dt);
    f.yaw += f.yawRate * dt;

    // 5. Move nose-first, then enforce hard channel & live terrain-depth water containment!
    let nextWx = f.wx + Math.sin(f.yaw) * f.currentSpeed * dt;
    let nextWz = f.wz + Math.cos(f.yaw) * f.currentSpeed * dt;

    // Hard lateral clamp against verified wet bank clearance so turns never cut across dry bends
    const relX = nextWx - _fishSplineSample.x;
    const relZ = nextWz - _fishSplineSample.z;
    const curLat = relX * _fishSplineSample.nx + relZ * _fishSplineSample.nz;
    if (curLat < minSafeLat || curLat > maxSafeLat) {
      const clampedLat = THREE.MathUtils.clamp(curLat, minSafeLat, maxSafeLat);
      const excess = curLat - clampedLat;
      nextWx -= _fishSplineSample.nx * excess;
      nextWz -= _fishSplineSample.nz * excess;
    }

    // Direct live terrain height guard at both body & nose-ahead so fish can NEVER enter dry land!
    let bedAtPos = sampleTerrainHeight(spline.terrain, nextWx, nextWz);
    const noseBed = sampleTerrainHeight(
      spline.terrain,
      nextWx + Math.sin(f.yaw) * 0.45,
      nextWz + Math.cos(f.yaw) * 0.45
    );
    if (
      spline.levelY - bedAtPos < MIN_FISH_WATER_DEPTH - 0.04 ||
      spline.levelY - noseBed < MIN_FISH_WATER_DEPTH - 0.08
    ) {
      // Pull directly back onto the verified wet spline centerline and re-aim along channel
      const centerBed = sampleTerrainHeight(
        spline.terrain,
        _fishSplineSample.x,
        _fishSplineSample.z
      );
      if (spline.levelY - centerBed >= MIN_FISH_WATER_DEPTH - 0.06) {
        const snapT = spline.levelY - bedAtPos < MIN_FISH_WATER_DEPTH - 0.04 ? 1.0 : 0.45;
        nextWx = THREE.MathUtils.lerp(nextWx, _fishSplineSample.x, snapT);
        nextWz = THREE.MathUtils.lerp(nextWz, _fishSplineSample.z, snapT);
        bedAtPos = sampleTerrainHeight(spline.terrain, nextWx, nextWz);
      } else {
        // Keep previous wet coordinates if spline anchor is somehow shallow
        nextWx = f.wx;
        nextWz = f.wz;
        bedAtPos = sampleTerrainHeight(spline.terrain, nextWx, nextWz);
      }
      const channelYaw = Math.atan2(_fishSplineSample.tx * f.dir, _fishSplineSample.tz * f.dir);
      const corrErr = Math.atan2(Math.sin(channelYaw - f.yaw), Math.cos(channelYaw - f.yaw));
      f.yaw += corrErr * Math.min(1, dt * 8.0);
    }

    f.wx = nextWx;
    f.wz = nextWz;

    // Final safety visibility gate: never render a fish if terrain at its position isn't genuinely submerged
    if (spline.levelY - bedAtPos < 0.24) {
      f.group.visible = false;
      continue;
    }
    f.group.visible = true;

    // 6. Strict submerged vertical depth tracking (always beneath water surface AND above riverbed)
    const maxWy = spline.levelY - 0.14;
    const minWy = Math.min(maxWy, bedAtPos + 0.12);
    const desiredY = THREE.MathUtils.clamp(
      spline.levelY - f.depthOffset + Math.sin(elapsedTime * 1.15 + f.phase) * 0.025,
      minWy,
      maxWy
    );
    const prevY = f.wy;
    f.wy = THREE.MathUtils.clamp(THREE.MathUtils.damp(f.wy, desiredY, 3.2, dt), minWy, maxWy);
    const vy = (f.wy - prevY) / Math.max(0.001, dt);

    const targetPitch = THREE.MathUtils.clamp(-Math.atan2(vy, Math.max(0.45, f.currentSpeed)), -0.24, 0.24);
    const targetRoll = THREE.MathUtils.clamp(-f.yawRate * 0.22, -0.32, 0.32);
    f.pitch = THREE.MathUtils.damp(f.pitch, targetPitch, 5.0, dt);
    f.roll = THREE.MathUtils.damp(f.roll, targetRoll, 5.0, dt);

    f.group.position.set(f.wx, f.wy, f.wz);
    f.group.rotation.order = 'YXZ';
    f.group.rotation.set(f.pitch, f.yaw, f.roll);

    // 7. Traveling carangiform S-wave body undulation + turn-body curvature + pectoral sculling
    const turnIntensity = Math.min(1.0, Math.abs(f.yawRate) / maxTurnRate);
    f.swimPhase += dt * (2.6 + effort * 6.2 + turnIntensity * 2.8);
    const waveAmp = 0.24 + 0.76 * effort + turnIntensity * 0.28;
    const turnBend = THREE.MathUtils.clamp(f.yawRate * 0.24, -0.42, 0.42);

    f.bodyGroup.rotation.y = Math.sin(f.swimPhase) * 0.05 * waveAmp;
    f.midBodyGroup.rotation.y =
      Math.sin(f.swimPhase - 0.95) * 0.17 * waveAmp - turnBend * 0.55;
    f.tailGroup.rotation.y =
      Math.sin(f.swimPhase - 1.95) * 0.36 * waveAmp - turnBend * 0.65;

    if (f.pectoralL && f.pectoralR) {
      const glideFeather = 1.0 - effort * 0.52;
      const scull = Math.sin(f.swimPhase * 0.58 + 0.4) * 0.22 * glideFeather;
      const tuck = effort * 0.24;
      f.pectoralL.rotation.y = tuck + scull;
      f.pectoralR.rotation.y = -(tuck - scull);
    }
  }
}

export interface WaterBodyUniformBundle {
  uWaterCol: { value: THREE.Color };
  uMurkCol: { value: THREE.Color };
  uOpacity: { value: number };
  uClarity: { value: number };
  uMurkiness: { value: number };
  uDepth: { value: number };
  uFoam: { value: number };
  uWaveSpeed: { value: number };
  uWindRipple: { value: number };
  uFlowSpeed: { value: number };
  uFlowDirX: { value: number };
  uFlowDirZ: { value: number };
  uSelected: { value: number };
  mesh: THREE.Mesh;
}

export function buildWaterBodiesGroup(
  waterBodies: WaterBodyConfig[],
  waterDepthTex: THREE.DataTexture,
  waterDepthTexSize: number,
  timeUniform: { value: number },
  style: VisualStyleId,
  terrainWorldRadius: number = IslandTerrain.radius
): {
  group: THREE.Group;
  updateUniforms: (bodies?: WaterBodyConfig[], selectedWaterBodyId?: string | null) => void;
} {
  const group = new THREE.Group();
  const bundleMap = new Map<string, WaterBodyUniformBundle>();

  for (const wb of waterBodies) {
    let geo: THREE.BufferGeometry;
    if (wb.points && wb.points.length >= 2) {
      const pts3 = wb.points.map(([px, pz]) => new THREE.Vector3(px, 0, pz));
      const curve = new THREE.CatmullRomCurve3(pts3);
      const segs = Math.max(22, pts3.length * 10);
      const samples = curve.getSpacedPoints(segs);
      const isBasinRibbon = wb.kind === 'lake' || wb.kind === 'pond';
      const halfW = Math.max(0.8, wb.width * (isBasinRibbon ? 0.66 : 0.56));
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      let accumDist = 0;

      for (let i = 0; i < samples.length; i++) {
        const cur = samples[i];
        if (i > 0) accumDist += cur.distanceTo(samples[i - 1]);
        const prev = samples[Math.max(0, i - 1)];
        const next = samples[Math.min(samples.length - 1, i + 1)];
        let tx = next.x - prev.x;
        let tz = next.z - prev.z;
        const len = Math.max(0.0001, Math.hypot(tx, tz));
        tx /= len;
        tz /= len;
        const nx = -tz;
        const nz = tx;
        const edgeWobble = Math.sin(i * 0.72 + wb.center[0] * 0.3) * (wb.shoreNoise * 0.32 * halfW);
        const w = halfW + edgeWobble;
        positions.push(cur.x - nx * w, 0, cur.z - nz * w);
        positions.push(cur.x + nx * w, 0, cur.z + nz * w);
        uvs.push(0, accumDist * 0.2);
        uvs.push(1, accumDist * 0.2);
        if (i < samples.length - 1) {
          const base = i * 2;
          indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      }

      // Add organic rounded start & end caps so painted creeks/rivers/lakes never end in blunt square edges
      const addCap = (center: THREE.Vector3, dirX: number, dirZ: number, capR: number) => {
        const capCenterIdx = positions.length / 3;
        positions.push(center.x, 0, center.z);
        uvs.push(0.5, 0.5);
        const capSegs = 12;
        const baseAngle = Math.atan2(dirZ, dirX) - Math.PI * 0.5;
        for (let ci = 0; ci <= capSegs; ci++) {
          const a = baseAngle + (ci / capSegs) * Math.PI;
          positions.push(center.x + Math.cos(a) * capR, 0, center.z + Math.sin(a) * capR);
          uvs.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
          if (ci < capSegs) {
            indices.push(capCenterIdx, capCenterIdx + 1 + ci, capCenterIdx + 2 + ci);
          }
        }
      };
      if (samples.length >= 2) {
        const s0 = samples[0];
        const s1 = samples[1];
        const len0 = Math.max(0.0001, Math.hypot(s0.x - s1.x, s0.z - s1.z));
        addCap(s0, (s0.x - s1.x) / len0, (s0.z - s1.z) / len0, halfW);
        const e0 = samples[samples.length - 1];
        const e1 = samples[samples.length - 2];
        const lenE = Math.max(0.0001, Math.hypot(e0.x - e1.x, e0.z - e1.z));
        addCap(e0, (e0.x - e1.x) / lenE, (e0.z - e1.z) / lenE, halfW);
      }

      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
    } else {
      const radialSegs = 40;
      const rings = 4;
      geo = new THREE.CircleGeometry(1, radialSegs);
      geo.rotateX(-Math.PI / 2);
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        const r = Math.hypot(vx, vz);
        if (r > 0.001) {
          const ang = Math.atan2(vz, vx);
          const jitter =
            1 +
            (Math.sin(ang * 3 + wb.center[0] * 0.25) * 0.14 +
              Math.cos(ang * 5 - wb.center[1] * 0.3) * 0.08) *
              wb.shoreNoise;
          posAttr.setXYZ(
            i,
            vx * wb.radiusX * jitter,
            0,
            vz * wb.radiusZ * jitter
          );
        }
      }
      void rings;
      geo.translate(wb.center[0], 0, wb.center[1]);
      geo.computeVertexNormals();
    }

    const uWaterCol = uniform(new THREE.Color(wb.waterColor));
    const uMurkCol = uniform(new THREE.Color(wb.deepMurkColor));
    const uOpacity = uniform(THREE.MathUtils.clamp(wb.opacity, 0.2, 1));
    const uClarity = uniform(THREE.MathUtils.clamp(wb.clarity ?? 0.76, 0, 1));
    const uMurkiness = uniform(THREE.MathUtils.clamp(wb.murkiness ?? 0.22, 0, 1));
    const uDepth = uniform(Math.max(0.25, wb.depth));
    const uFoam = uniform(Math.max(0, wb.foamAmount));
    const uWaveSpeed = uniform(Math.max(0, wb.waveSpeed));
    const uWindRipple = uniform(Math.max(0, wb.windRipple));
    const uFlowSpeed = uniform(Math.max(0, wb.flowSpeed));
    const rad = (wb.flowAngleDeg * Math.PI) / 180;
    const uFlowDirX = uniform(Math.cos(rad));
    const uFlowDirZ = uniform(Math.sin(rad));
    const uSelected = uniform(wb.highlighted ? 1 : 0);

    const mat = new MeshStandardNodeMaterial({
      color: new THREE.Color(wb.waterColor),
      roughness: style === 'celToon' ? 0.28 : 0.14,
      metalness: 0.08,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const uTime = asIslandFloatUniformNode(timeUniform, 0);
    const bodyNodes = createWaterSurfaceNodes({
      waterDepthTex,
      waterDepthTexSize,
      terrainWorldRadius,
      surfaceYNode: float(IslandTerrain.waterLevel + wb.waterLevelOffset + 0.03),
      timeNode: uTime,
      baseColorNode: uWaterCol,
      deepColorNode: uMurkCol,
      maxDepthNode: uDepth,
      opacityNode: uOpacity,
      clarityNode: uClarity,
      murkinessNode: uMurkiness,
      foamAmountNode: uFoam,
      waveSpeedNode: uWaveSpeed,
      windRippleNode: uWindRipple,
      flowVecNode: vec2(uFlowDirX, uFlowDirZ).mul(uFlowSpeed),
      selectedGlowNode: uSelected,
      boundsFade: false,
    });
    mat.positionNode = bodyNodes.positionNode;
    mat.normalNode = bodyNodes.normalNode;
    mat.colorNode = bodyNodes.colorNode;

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = IslandTerrain.waterLevel + wb.waterLevelOffset + 0.03;
    mesh.receiveShadow = true;
    mesh.userData.waterBodyId = wb.id;
    mesh.userData.skipBotwStyle = true;
    group.add(mesh);

    // Floating layered surface mist blanket hovering directly over murky swamp mires
    const showMist =
      wb.swampMist === true ||
      (wb.swampMist !== false && (wb.murkiness ?? 0) >= 0.8 && wb.kind !== 'river');
    if (showMist) {
      const mistLayers: Array<{ yOff: number; alphaMax: number; speed: number; scale: number; tint: THREE.Color }> = [
        { yOff: 0.24, alphaMax: 0.34, speed: 0.14, scale: 0.068, tint: new THREE.Color('#C4D3BE') },
        { yOff: 0.78, alphaMax: 0.22, speed: -0.1, scale: 0.048, tint: new THREE.Color('#DCE6D8') },
      ];
      const cx = wb.center[0];
      const cz = wb.center[1];
      const invRx = 1 / Math.max(8, wb.radiusX * 1.05);
      const invRz = 1 / Math.max(8, wb.radiusZ * 1.05);

      for (let li = 0; li < mistLayers.length; li++) {
        const ml = mistLayers[li];
        const mistGeo = new THREE.PlaneGeometry(wb.radiusX * 2.18, wb.radiusZ * 2.18, 22, 22);
        mistGeo.rotateX(-Math.PI / 2);
        mistGeo.translate(cx, 0, cz);
        const mistMat = new MeshBasicNodeMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: true,
        });
        const phaseOff = float(li * 2.7);
        const mScale = float(ml.scale);
        const mSpeed = float(ml.speed);
        const mAlphaMax = float(ml.alphaMax);
        const mTint = vec3(ml.tint.r, ml.tint.g, ml.tint.b);

        mistMat.positionNode = Fn(() => {
          const p = positionLocal.toVar();
          const drift = uTime.mul(mSpeed).add(phaseOff);
          const billow = sin(p.x.mul(0.08).add(drift))
            .mul(cos(p.z.mul(0.075).sub(drift.mul(0.8))))
            .mul(0.24);
          return vec3(p.x, p.y.add(billow), p.z);
        })();

        mistMat.colorNode = Fn(() => {
          const wp = positionWorld;
          const dx = wp.x.sub(float(cx)).mul(float(invRx));
          const dz = wp.z.sub(float(cz)).mul(float(invRz));
          const rad = length(vec2(dx, dz));
          const edgeFade = float(1.0).sub(smoothstep(0.55, 1.0, rad));

          const t = uTime.mul(mSpeed);
          const w1 = sin(wp.x.mul(mScale).add(t.mul(1.6)).add(sin(wp.z.mul(mScale.mul(0.85)).sub(t))))
            .mul(0.5)
            .add(0.5);
          const w2 = cos(wp.z.mul(mScale.mul(1.35)).sub(t.mul(1.2)).add(cos(wp.x.mul(mScale.mul(1.1)).add(t.mul(0.9)))))
            .mul(0.5)
            .add(0.5);
          const wisp = smoothstep(0.22, 0.88, w1.mul(0.58).add(w2.mul(0.42)));
          const alpha = clamp(wisp.mul(edgeFade).mul(mAlphaMax), 0.0, 0.45);
          const col = mix(mTint.mul(0.82), mTint.mul(1.12), wisp);
          return vec4(col, alpha);
        })();

        const mistMesh = new THREE.Mesh(mistGeo, mistMat);
        mistMesh.position.y = IslandTerrain.waterLevel + wb.waterLevelOffset + ml.yOff;
        mistMesh.renderOrder = 3 + li;
        mistMesh.userData.skipBotwStyle = true;
        group.add(mistMesh);
      }
    }

    bundleMap.set(wb.id, {
      uWaterCol,
      uMurkCol,
      uOpacity,
      uClarity,
      uMurkiness,
      uDepth,
      uFoam,
      uWaveSpeed,
      uWindRipple,
      uFlowSpeed,
      uFlowDirX,
      uFlowDirZ,
      uSelected,
      mesh,
    });
  }

  return {
    group,
    updateUniforms: (bodies?: WaterBodyConfig[], selectedWaterBodyId?: string | null) => {
      for (const wb of bodies ?? []) {
        const b = bundleMap.get(wb.id);
        if (!b) continue;
        b.uWaterCol.value.set(wb.waterColor);
        b.uMurkCol.value.set(wb.deepMurkColor);
        b.uOpacity.value = THREE.MathUtils.clamp(wb.opacity, 0.2, 1);
        b.uClarity.value = THREE.MathUtils.clamp(wb.clarity ?? 0.76, 0, 1);
        b.uMurkiness.value = THREE.MathUtils.clamp(wb.murkiness ?? 0.22, 0, 1);
        b.uDepth.value = Math.max(0.25, wb.depth);
        b.uFoam.value = Math.max(0, wb.foamAmount);
        b.uWaveSpeed.value = Math.max(0, wb.waveSpeed);
        b.uWindRipple.value = Math.max(0, wb.windRipple);
        b.uFlowSpeed.value = Math.max(0, wb.flowSpeed);
        const rad = (wb.flowAngleDeg * Math.PI) / 180;
        b.uFlowDirX.value = Math.cos(rad);
        b.uFlowDirZ.value = Math.sin(rad);
        b.uSelected.value = wb.highlighted || selectedWaterBodyId === wb.id ? 1 : 0;
        b.mesh.position.y = IslandTerrain.waterLevel + wb.waterLevelOffset + 0.03;
      }
    },
  };
}

function createRoadGrassClumpGeometry(): THREE.BufferGeometry {
  // Compact 5-blade hardy road-tuft clump (low ~0.22m height so players stride cleanly over it)
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const bladeCount = 5;
  for (let b = 0; b < bladeCount; b++) {
    const ang = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.25;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const lean = 0.065 + (b % 3) * 0.025;
    const h = 0.16 + (b % 3) * 0.055;
    const halfW = 0.028;
    const ox = ca * 0.025;
    const oz = sa * 0.025;
    const px = -sa * halfW;
    const pz = ca * halfW;
    const baseIdx = b * 5;
    // Left base, right base, left mid, right mid, tapered tip
    positions.push(
      ox - px, 0, oz - pz,
      ox + px, 0, oz + pz,
      ox - px * 0.62 + ca * lean * 0.45, h * 0.55, oz - pz * 0.62 + sa * lean * 0.45,
      ox + px * 0.62 + ca * lean * 0.45, h * 0.55, oz + pz * 0.62 + sa * lean * 0.45,
      ox + ca * lean, h, oz + sa * lean
    );
    for (let v = 0; v < 5; v++) {
      normals.push(ca * 0.35, 0.92, sa * 0.35);
    }
    indices.push(
      baseIdx, baseIdx + 1, baseIdx + 2,
      baseIdx + 1, baseIdx + 3, baseIdx + 2,
      baseIdx + 2, baseIdx + 3, baseIdx + 4
    );
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createRoadPuddleDiscGeometry(): THREE.BufferGeometry {
  // Organic irregular 12-lobe flat puddle sheet (radius ~0.44m)
  const segs = 12;
  const positions: number[] = [0, 0, 0];
  const normals: number[] = [0, 1, 0];
  const indices: number[] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const rMod = 0.42 * (0.82 + 0.22 * Math.sin(a * 3 + 0.6) + 0.12 * Math.cos(a * 2 - 0.4));
    positions.push(Math.cos(a) * rMod, 0, Math.sin(a) * rMod);
    normals.push(0, 1, 0);
  }
  for (let i = 0; i < segs; i++) {
    const next = ((i + 1) % segs) + 1;
    indices.push(0, next, i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

export function buildDirtPebblesGroup(
  terrain: TerrainData,
  dirtConfig?: DirtAndRoadConfig
): THREE.Group | null {
  const cfg = dirtConfig ?? createDefaultDirtAndRoadConfig();
  const pebblesActive = cfg.roadPebblesEnabled !== false && cfg.pebbleDensity > 0.02;
  const grassDensity = cfg.roadGrassDensity ?? 0.52;
  const grassActive = cfg.roadGrassClumpsEnabled !== false && grassDensity > 0.02;
  const effectivePuddleDensity = Math.max(
    cfg.puddleDensity ?? 0,
    cfg.surfaceTextureStyle === 'puddles' ? 0.58 : 0
  );
  const puddlesActive = cfg.roadPuddleObjectsEnabled !== false && effectivePuddleDensity > 0.02;

  if (!pebblesActive && !grassActive && !puddlesActive) return null;

  const width = terrain.size + 1;
  const terrainRadius = getTerrainRadius(terrain);
  const step = (terrainRadius * 2) / terrain.size;
  const shoreLimit = getTerrainShoreRadius(terrain) - 4;

  const hasBareEarthDefault = Boolean(terrain.freeformWorld);
  const strokes = terrain.paintedRoadStrokes ?? [];
  const liveHalfW = Math.max(1.2, cfg.defaultRoadWidth ?? 3.2);

  // Distance to nearest painted road centerline (normalized u in [0..∞] where 1.0 = outer edge)
  const sampleMinStrokeNormDist = (wx: number, wz: number): number => {
    if (strokes.length === 0) return Infinity;
    let bestNorm = Infinity;
    for (let si = 0; si < strokes.length; si++) {
      const st = strokes[si];
      const pts = st.points;
      if (pts.length === 0) continue;
      const hw = liveHalfW * (st.widthScale ?? 1);
      if (pts.length === 1) {
        const d = Math.hypot(wx - pts[0][0], wz - pts[0][1]) / hw;
        if (d < bestNorm) bestNorm = d;
        continue;
      }
      for (let pi = 0; pi < pts.length - 1; pi++) {
        const ax = pts[pi][0];
        const az = pts[pi][1];
        const bx = pts[pi + 1][0];
        const bz = pts[pi + 1][1];
        const abx = bx - ax;
        const abz = bz - az;
        const lenSq = abx * abx + abz * abz;
        let t = 0;
        if (lenSq > 0.0001) {
          t = Math.max(0, Math.min(1, ((wx - ax) * abx + (wz - az) * abz) / lenSq));
        }
        const px = ax + abx * t;
        const pz = az + abz * t;
        const d = Math.hypot(wx - px, wz - pz) / hw;
        if (d < bestNorm) bestNorm = d;
      }
    }
    return bestNorm;
  };

  // Classify road/dirt cells into full-road vs center-strip (middle) vs flat puddle hollows
  const allPebbleCells: [number, number][] = [];
  const allRoadCells: [number, number][] = [];
  const centerRoadCells: [number, number][] = [];
  const puddleRoadCells: [number, number][] = [];

  for (let row = 1; row < terrain.size; row++) {
    for (let col = 1; col < terrain.size; col++) {
      const idx = row * width + col;
      const layer = terrain.layers[idx];
      const h = terrain.heights[idx];
      if (h <= IslandTerrain.waterLevel + 0.1) continue;
      // On freeform worlds, unpainted bare earth is layer 6; only layer 8 represents painted road beds!
      const isRoadLayer = hasBareEarthDefault ? layer === 8 : layer === 6 || layer === 8;
      if (!isRoadLayer && (hasBareEarthDefault || layer !== 1)) continue;

      const wx = -terrainRadius + col * step;
      const wz = -terrainRadius + row * step;
      if (!terrain.freeformWorld && Math.hypot(wx, wz) >= shoreLimit) continue;

      allPebbleCells.push([wx, wz]);
      if (!isRoadLayer) continue;

      allRoadCells.push([wx, wz]);
      const strokeU = sampleMinStrokeNormDist(wx, wz);
      if (strokeU < Infinity) {
        if (strokeU <= 0.34) {
          centerRoadCells.push([wx, wz]);
        }
      } else {
        const lN = terrain.layers[(row - 1) * width + col];
        const lS = terrain.layers[(row + 1) * width + col];
        const lW = terrain.layers[row * width + (col - 1)];
        const lE = terrain.layers[row * width + (col + 1)];
        const allNeighborsRoad = hasBareEarthDefault
          ? lN === 8 && lS === 8 && lW === 8 && lE === 8
          : (lN === 6 || lN === 8) &&
            (lS === 6 || lS === 8) &&
            (lW === 6 || lW === 8) &&
            (lE === 6 || lE === 8);
        if ((!hasBareEarthDefault && layer === 8) || allNeighborsRoad) {
          centerRoadCells.push([wx, wz]);
        }
      }

      // Check local flatness for 3D road puddles (sit only on gentle flat trail hollows)
      const hN = terrain.heights[(row - 1) * width + col];
      const hS = terrain.heights[(row + 1) * width + col];
      const hW = terrain.heights[row * width + (col - 1)];
      const hE = terrain.heights[row * width + (col + 1)];
      const localSlope = Math.hypot((hE - hW) / (2 * step), (hS - hN) / (2 * step));
      const avgNeighborH = (hN + hS + hW + hE) * 0.25;
      if (localSlope < 0.18 && h <= avgNeighborH + 0.06) {
        puddleRoadCells.push([wx, wz]);
      }
    }
  }

  if (allPebbleCells.length === 0 && allRoadCells.length === 0) return null;

  const group = new THREE.Group();
  group.name = 'RoadSurfaceObjectsGroup';
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  // 1. ACTUAL 3D SMALL PEBBLES ON THE ROAD (strictly small pebbles — never large boulders!)
  const pebbleSource =
    cfg.pebblePlacement === 'middle'
      ? centerRoadCells.length > 0
        ? centerRoadCells
        : allRoadCells
      : allPebbleCells;
  if (pebblesActive && pebbleSource.length > 0) {
    const maxPebbles = terrain.size >= 256 ? 2400 : 840;
    const targetCount = Math.min(
      maxPebbles,
      Math.max(16, Math.round(pebbleSource.length * cfg.pebbleDensity * 1.18))
    );
    // Small pebble geometry (radius 0.068m -> ~5cm to 13cm stones, never boulders)
    const pebbleGeo = createFacetedRockGeometry(0.068, 1.18, 0.56, 1.04, 19);
    const pebbleMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.88,
      flatShading: true,
    });
    const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, targetCount);
    pebbleMesh.castShadow = false;
    pebbleMesh.receiveShadow = true;

    const baseColor = new THREE.Color(cfg.pebbleColor || '#7B746C');
    const centerTight = cfg.pebblePlacement === 'middle' ? 0.42 : 1.0;
    let placed = 0;
    for (let i = 0; i < targetCount; i++) {
      const cellIdx = (i * 37 + 11) % pebbleSource.length;
      const [cx, cz] = pebbleSource[cellIdx];
      const h1 = Math.sin(i * 12.9898 + cx * 0.47 + cz * 0.83) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 78.233 - cz * 0.61) * 29432.1234;
      const r2 = h2 - Math.floor(h2);
      const h3 = Math.sin(i * 45.164 + cx * 0.91) * 19341.732;
      const r3 = h3 - Math.floor(h3);

      const spreadRange = (0.28 + cfg.pebbleSpread * 1.15) * step * centerTight;
      const px = cx + (r1 - 0.5) * spreadRange;
      const pz = cz + (r2 - 0.5) * spreadRange;
      const py = sampleTerrainHeight(terrain, px, pz);
      if (py < IslandTerrain.waterLevel + 0.12) continue;

      const jitter = cfg.pebbleShapeRandomness;
      // Strictly clamped small pebble scale (never boulders on the road!)
      const baseScale = 0.45 + r3 * 0.62;
      const sx = baseScale * (1 + (r1 - 0.5) * 0.55 * jitter);
      const sy = baseScale * (0.58 + (r2 - 0.5) * 0.42 * jitter);
      const sz = baseScale * (1 + (r3 - 0.5) * 0.55 * jitter);

      dummy.position.set(px, py + 0.015 * sy, pz);
      dummy.rotation.set((r1 - 0.5) * 0.5 * jitter, r2 * Math.PI * 2, (r3 - 0.5) * 0.5 * jitter);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      pebbleMesh.setMatrixAt(placed, dummy.matrix);

      tmpColor.copy(baseColor).offsetHSL(
        (r1 - 0.5) * 0.08 * cfg.pebbleHueVariance,
        (r2 - 0.5) * 0.14 * cfg.pebbleHueVariance,
        (r3 - 0.5) * 0.22 * cfg.pebbleHueVariance
      );
      pebbleMesh.setColorAt(placed, tmpColor);
      placed++;
    }
    pebbleMesh.count = placed;
    pebbleMesh.instanceMatrix.needsUpdate = true;
    if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
    if (placed > 0) group.add(pebbleMesh);
  }

  // 2. ACTUAL 3D CLUMPS OF GRASS ON THE ROAD (Middle Center Crown vs Random across path)
  const grassPlacement = cfg.roadGrassPlacement ?? 'middle';
  const grassSource =
    grassPlacement === 'middle'
      ? centerRoadCells.length > 0
        ? centerRoadCells
        : allRoadCells
      : allRoadCells;
  if (grassActive && grassSource.length > 0) {
    const maxClumps = terrain.size >= 256 ? 1800 : 680;
    const targetCount = Math.min(
      maxClumps,
      Math.max(12, Math.round(grassSource.length * grassDensity * 0.95))
    );
    const clumpGeo = createRoadGrassClumpGeometry();
    const clumpMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.86,
      side: THREE.DoubleSide,
    });
    const grassMesh = new THREE.InstancedMesh(clumpGeo, clumpMat, targetCount);
    grassMesh.castShadow = false;
    grassMesh.receiveShadow = true;

    const baseGrassCol = new THREE.Color(cfg.roadGrassColor || '#5E8B3D');
    const grassSpread = cfg.roadGrassSpread ?? 0.55;
    const grassShapeJitter = cfg.roadGrassShapeRandomness ?? 0.62;
    const grassHueVar = cfg.roadGrassHueVariance ?? 0.32;
    const centerTight = grassPlacement === 'middle' ? 0.38 : 0.95;

    let placed = 0;
    for (let i = 0; i < targetCount; i++) {
      const cellIdx = (i * 53 + 17) % grassSource.length;
      const [cx, cz] = grassSource[cellIdx];
      const h1 = Math.sin(i * 19.137 + cx * 0.63 + cz * 0.41) * 31874.213;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 67.419 - cz * 0.77) * 23819.731;
      const r2 = h2 - Math.floor(h2);
      const h3 = Math.sin(i * 33.911 + cx * 0.89) * 17921.447;
      const r3 = h3 - Math.floor(h3);

      const spreadRange = (0.24 + grassSpread * 1.1) * step * centerTight;
      const gx = cx + (r1 - 0.5) * spreadRange;
      const gz = cz + (r2 - 0.5) * spreadRange;
      const gy = sampleTerrainHeight(terrain, gx, gz);
      if (gy < IslandTerrain.waterLevel + 0.14) continue;

      const baseScale = 0.62 + r3 * 0.78;
      const sx = baseScale * (0.85 + (r1 - 0.5) * 0.65 * grassShapeJitter);
      const sy = baseScale * (0.75 + (r2 - 0.5) * 0.72 * grassShapeJitter);
      const sz = baseScale * (0.85 + (r3 - 0.5) * 0.65 * grassShapeJitter);

      dummy.position.set(gx, gy - 0.012, gz);
      dummy.rotation.set((r1 - 0.5) * 0.18 * grassShapeJitter, r2 * Math.PI * 2, (r3 - 0.5) * 0.18 * grassShapeJitter);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(placed, dummy.matrix);

      tmpColor.copy(baseGrassCol).offsetHSL(
        (r1 - 0.5) * 0.08 * grassHueVar,
        (r2 - 0.5) * 0.22 * grassHueVar,
        (r3 - 0.5) * 0.2 * grassHueVar
      );
      grassMesh.setColorAt(placed, tmpColor);
      placed++;
    }
    grassMesh.count = placed;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    if (placed > 0) group.add(grassMesh);
  }

  // 3. ACTUAL 3D REFLECTIVE WATER PUDDLES ON FLAT ROAD DEPRESSIONS
  if (puddlesActive && puddleRoadCells.length > 0) {
    const maxPuddles = terrain.size >= 256 ? 320 : 120;
    const puddleScale = Math.max(0.4, Math.min(2.0, cfg.puddleScale ?? 1.0));
    const targetCount = Math.min(
      maxPuddles,
      Math.max(4, Math.round(puddleRoadCells.length * effectivePuddleDensity * 0.14))
    );
    const puddleGeo = createRoadPuddleDiscGeometry();
    const puddleMat = new THREE.MeshStandardMaterial({
      color: '#4B6B7F',
      roughness: 0.07,
      metalness: 0.28,
      transparent: true,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const puddleMesh = new THREE.InstancedMesh(puddleGeo, puddleMat, targetCount);
    puddleMesh.castShadow = false;
    puddleMesh.receiveShadow = true;

    const placedPts: [number, number][] = [];
    const minPuddleSep = Math.max(1.2, 1.35 * puddleScale);
    let placed = 0;
    for (let i = 0; i < targetCount * 2 && placed < targetCount; i++) {
      const cellIdx = (i * 71 + 29) % puddleRoadCells.length;
      const [cx, cz] = puddleRoadCells[cellIdx];
      const h1 = Math.sin(i * 23.71 + cx * 0.37 + cz * 0.59) * 39127.31;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 51.19 - cz * 0.43) * 28411.17;
      const r2 = h2 - Math.floor(h2);
      const h3 = Math.sin(i * 89.31 + cx * 0.29) * 19231.91;
      const r3 = h3 - Math.floor(h3);

      const px = cx + (r1 - 0.5) * step * 0.6;
      const pz = cz + (r2 - 0.5) * step * 0.6;
      let overlaps = false;
      for (const [ox, oz] of placedPts) {
        if (Math.hypot(ox - px, oz - pz) < minPuddleSep) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      const py = sampleTerrainHeight(terrain, px, pz);
      if (py < IslandTerrain.waterLevel + 0.18) continue;

      const s = (0.72 + r3 * 0.55) * puddleScale;
      const aspect = 0.72 + r1 * 0.62;
      dummy.position.set(px, py + 0.028, pz);
      dummy.rotation.set(0, r2 * Math.PI * 2, 0);
      dummy.scale.set(s * aspect, 1, s / Math.sqrt(aspect));
      dummy.updateMatrix();
      puddleMesh.setMatrixAt(placed, dummy.matrix);
      placedPts.push([px, pz]);
      placed++;
    }
    puddleMesh.count = placed;
    puddleMesh.instanceMatrix.needsUpdate = true;
    if (placed > 0) group.add(puddleMesh);
  }

  return group.children.length > 0 ? group : null;
}

export function buildCavesGroup(
  level: GameLevel,
  caves: CaveGrotto[],
  timeUniform: { value: number },
  flameMeshes: IslandSceneHandles['flameMeshes'],
  torchLights: TorchLightHandle[],
  caveInteractiveHandles?: CaveInteractiveHandles
): THREE.Group {
  const group = new THREE.Group();
  const uCaveTime = asIslandFloatUniformNode(timeUniform, 0);
  const atlas = getTerrainTextureAtlas();
  const customCaveTex = level.sceneryTextures?.cave;

  const markXRayMesh = <T extends THREE.Object3D>(obj: T, order = 42): T => {
    obj.renderOrder = order;
    obj.userData.skipBotwStyle = true;
    obj.traverse((c) => {
      c.renderOrder = order;
      c.userData.skipBotwStyle = true;
    });
    return obj;
  };

  // Shared see-through X-Ray materials (depthTest: false) so carved cave interiors are visible right through the solid mountain
  const xRaySafeDomeMat = new THREE.MeshBasicMaterial({
    color: '#38BDF8',
    transparent: true,
    opacity: 0.22,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const xRaySafeWireMat = new THREE.MeshBasicMaterial({
    color: '#38BDF8',
    transparent: true,
    opacity: 0.58,
    depthTest: false,
    depthWrite: false,
    wireframe: true,
  });
  const xRayFloorDiscMat = new THREE.MeshBasicMaterial({
    color: '#0EA5E9',
    transparent: true,
    opacity: 0.34,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const registerXRayOverlay = (overlay: THREE.Object3D) => {
    overlay.visible = false;
    markXRayMesh(overlay, 42);
    caveInteractiveHandles?.xRayOverlays?.push(overlay);
  };

  const resolveCaveMaterialPair = (x: number, z: number) => {
    let wPreset = customCaveTex?.enabled && customCaveTex.weathering ? customCaveTex.weathering : 'none';
    let wIntensity = customCaveTex?.enabled ? customCaveTex.weatheringIntensity ?? 0.65 : 0.65;
    if (wPreset === 'none') {
      const tw = sampleTerrainWeathering(level.terrain, x, z);
      const candidates: Array<{ p: 'moss' | 'cracked' | 'scorched' | 'muddy' | 'snow'; v: number }> = [
        { p: 'cracked', v: tw.cracks },
        { p: 'moss', v: tw.moss },
        { p: 'scorched', v: tw.scorch },
        { p: 'muddy', v: tw.mud },
        { p: 'snow', v: tw.frost },
      ];
      let best = candidates[0];
      for (const c of candidates) {
        if (c.v > best.v) best = c;
      }
      if (best.v > 0.1) {
        wPreset = best.p;
        wIntensity = Math.min(1, best.v * 1.15);
      }
    }

    const mountainRockTex = level.sceneryTextures?.rocks;
    const buildPair = (useVertexColors: boolean, doubleSide: boolean) => {
      // Match mountain terrain's warm beige rock coloration while preserving the exact atlas.rock texture:
      // compensates for atlas.rock's built-in cool blue-slate bias and matches terrain cScree/granite luminance.
      const baseStone = enableDiffuseRoughnessEon(
        new THREE.MeshStandardMaterial({
          map: atlas.rock,
          color: '#FFFFFF',
          roughness: 0.94,
          metalness: 0.0,
          envMapIntensity: 0.16,
          flatShading: true,
          vertexColors: useVertexColors,
          side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        }),
        0.9
      ) as THREE.MeshStandardMaterial;
      baseStone.color.setRGB(1.42, 1.18, 0.86);

      const baseDark = enableDiffuseRoughnessEon(
        new THREE.MeshStandardMaterial({
          map: atlas.rock,
          color: '#FFFFFF',
          roughness: 0.95,
          metalness: 0.0,
          envMapIntensity: 0.14,
          flatShading: true,
          vertexColors: useVertexColors,
          side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        }),
        0.92
      ) as THREE.MeshStandardMaterial;
      baseDark.color.setRGB(1.24, 1.03, 0.75);

      const activeRockTex =
        customCaveTex?.enabled && customCaveTex.textureId
          ? customCaveTex
          : mountainRockTex?.enabled && mountainRockTex.textureId
            ? mountainRockTex
            : null;

      if (activeRockTex) {
        applySurfaceTextureToMaterial(baseStone, activeRockTex, {
          baseTintHex: '#E5D3B8',
          preserveFlatShading: true,
        });
        applySurfaceTextureToMaterial(baseDark, activeRockTex, {
          baseTintHex: '#CFBFA3',
          preserveFlatShading: true,
        });
        baseDark.color.multiplyScalar(0.92);
      }

      if (wPreset === 'none') {
        return { stone: baseStone as THREE.Material, dark: baseDark as THREE.Material };
      }

      const wrap = (src: THREE.MeshStandardMaterial, roughFallback: number): THREE.Material => {
        const base = getSharedWeatheringBaseMaterial({
          hasMap: Boolean(src.map),
          doubleSide: src.side === THREE.DoubleSide,
          transparent: src.transparent,
          vertexColors: src.vertexColors,
        });
        const inst = createMaterialVariantInstance(base, {
          colorHex: `#${src.color.getHexString()}`,
          roughness: src.roughness ?? roughFallback,
          metalness: src.metalness ?? 0.0,
          diffuseRoughness: 0.9,
          map: src.map ?? null,
          normalMap: src.normalMap ?? null,
          bumpMap: src.bumpMap ?? null,
          bumpScale: src.bumpScale ?? 1,
          weathering: wPreset,
          weatheringIntensity: wIntensity,
        });
        // Preserve HDR linear tint above 1.0 (clamped by getHexString) so weathered caves match mountain beige
        (inst as unknown as { color?: THREE.Color }).color?.copy(src.color);
        (inst as unknown as { envMapIntensity?: number }).envMapIntensity = src.envMapIntensity ?? 0.16;
        src.dispose();
        return inst;
      };

      return {
        stone: wrap(baseStone, 0.94),
        dark: wrap(baseDark, 0.95),
      };
    };

    const std = buildPair(false, false);
    const vc = buildPair(true, true);
    return {
      stone: std.stone,
      dark: std.dark,
      vcStone: vc.stone,
      vcDark: vc.dark,
    };
  };

  const mossMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      map: atlas.moss,
      color: '#4D8B4C',
      roughness: 0.84,
      flatShading: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    0.88
  ) as THREE.MeshStandardMaterial;
  const mossBrightMat = enableDiffuseRoughnessEon(
    new THREE.MeshStandardMaterial({
      map: atlas.moss,
      color: '#62A354',
      roughness: 0.82,
      flatShading: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    0.86
  ) as THREE.MeshStandardMaterial;

  const buildOrganicPuddleGeometry = (baseR: number, seed: number, segments = 32): THREE.BufferGeometry => {
    const s = Math.abs(seed);
    const p1 = (((s * 1.73) % 10) / 10) * Math.PI * 2;
    const p2 = (((s * 3.41) % 10) / 10) * Math.PI * 2;
    const p3 = (((s * 5.17) % 10) / 10) * Math.PI * 2;
    const elong = 0.76 + (((s * 7.23) % 10) / 10) * 0.44;
    const invElong = 1 / Math.sqrt(elong);
    const rot = (((s * 11.19) % 10) / 10) * Math.PI * 2;
    const cosRot = Math.cos(rot);
    const sinRot = Math.sin(rot);

    const ringPts: [number, number, number][] = [];
    const ringUvs: [number, number][] = [];

    for (let i = 0; i <= segments; i++) {
      const ang = (i / segments) * Math.PI * 2;
      // Multi-harmonic natural lobe deformations so the puddle is an organic amoeba, not a circle
      const rHarmonic =
        0.82 +
        0.18 * Math.sin(2 * ang + p1) +
        0.12 * Math.cos(3 * ang + p2) +
        0.07 * Math.sin(5 * ang + p3);
      const r = baseR * Math.max(0.38, rHarmonic);

      const rawX = Math.cos(ang) * r * elong;
      const rawZ = -Math.sin(ang) * r * invElong;
      const wx = rawX * cosRot - rawZ * sinRot;
      const wz = rawX * sinRot + rawZ * cosRot;

      ringPts.push([wx, 0, wz]);
      const maxBound = baseR * 1.42;
      const u = 0.5 + wx / (maxBound * 2);
      const v = 0.5 + wz / (maxBound * 2);
      ringUvs.push([u, v]);
    }

    const positions: number[] = [];
    const uvs: number[] = [];
    for (let i = 0; i < segments; i++) {
      const pA = ringPts[i];
      const pB = ringPts[i + 1];

      positions.push(0, 0, 0);
      positions.push(pA[0], pA[1], pA[2]);
      positions.push(pB[0], pB[1], pB[2]);

      uvs.push(0.5, 0.5);
      uvs.push(ringUvs[i][0], ringUvs[i][1]);
      uvs.push(ringUvs[i + 1][0], ringUvs[i + 1][1]);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  };

  const sharedCavePuddleDampRimMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  sharedCavePuddleDampRimMat.userData.skipBotwStyle = true;
  sharedCavePuddleDampRimMat.colorNode = Fn(() => {
    const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = length(p);
    // Dark wet rock halo: darkens damp stone around puddle perimeter and smoothly blends into rock floor
    const wetFalloff = pow(smoothstep(float(1.0), float(0.25), r), float(1.8));
    return vec4(vec3(0.06, 0.08, 0.1), wetFalloff.mul(0.54));
  })();

  const sharedCavePuddleWaterMat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  sharedCavePuddleWaterMat.userData.skipBotwStyle = true;
  sharedCavePuddleWaterMat.colorNode = Fn(() => {
    const p = uv().sub(vec2(0.5, 0.5)).mul(2.0);
    const r = length(p);

    // Soft shoreline meniscus: water surface tension feathers smoothly into the wet stone
    const shorelineFeather = pow(smoothstep(float(0.96), float(0.12), r), float(1.3));

    // Purely radial, organic concentric water ripples (strictly radial from droplet impact, zero Cartesian grids)
    const waveA = sin(r.mul(14.0).sub(uCaveTime.mul(2.2))).mul(0.5).add(0.5);
    const waveB = cos(r.mul(8.5).sub(uCaveTime.mul(1.6))).mul(0.5).add(0.5);
    const gentleRipple = waveA.mul(0.04).add(waveB.mul(0.03));

    // Natural Fresnel water surface sheen when viewed at glancing angles
    const ndotv = clamp(abs(dot(normalView, positionViewDirection)), float(0.0), float(1.0));
    const fresnelGlint = pow(float(1.0).sub(ndotv), float(3.2)).mul(0.26);

    // Deep subterranean mineral teal in pool center -> clear turquoise near edge
    const deepColor = vec3(0.07, 0.22, 0.30); // serene deep water
    const shallowColor = vec3(0.19, 0.45, 0.53); // clear shallow water
    const glintColor = vec3(0.72, 0.92, 0.98); // soft aquatic shimmer

    const waterCol = mix(deepColor, shallowColor, r.mul(0.55));
    const colWithGlint = mix(waterCol, glintColor, fresnelGlint.add(gentleRipple));

    const alpha = clamp(
      shorelineFeather.mul(float(0.78).add(fresnelGlint)),
      float(0.0),
      float(0.92)
    );

    return vec4(colWithGlint, alpha);
  })();

  const buildOrganicPuddleMeshGroup = (
    baseR: number,
    seed: number,
    px: number,
    py: number,
    pz: number,
    opts?: { satelliteCount?: number }
  ): THREE.Group => {
    const puddleGroup = new THREE.Group();
    puddleGroup.position.set(px, py, pz);
    puddleGroup.userData.skipBotwStyle = true;

    const buildSinglePuddle = (r: number, s: number, ox = 0, oz = 0, yOffset = 0) => {
      const waterGeo = buildOrganicPuddleGeometry(r, s, 32);
      const rimGeo = buildOrganicPuddleGeometry(r * 1.18, s, 32);

      const rimMesh = new THREE.Mesh(rimGeo, sharedCavePuddleDampRimMat);
      rimMesh.position.set(ox, yOffset, oz);
      rimMesh.renderOrder = 8;
      rimMesh.userData.skipBotwStyle = true;

      const waterMesh = new THREE.Mesh(waterGeo, sharedCavePuddleWaterMat);
      waterMesh.position.set(ox, yOffset + 0.003, oz);
      waterMesh.renderOrder = 9;
      waterMesh.userData.skipBotwStyle = true;

      puddleGroup.add(rimMesh, waterMesh);
    };

    // Main organic water body
    buildSinglePuddle(baseR, seed, 0, 0, 0);

    // 1-2 small satellite splash puddlelets clustered naturally near the main pool
    const s = Math.abs(seed);
    const satCount = opts?.satelliteCount ?? (s % 3 === 0 ? 2 : 1);
    for (let si = 0; si < satCount; si++) {
      const ang = (si / Math.max(1, satCount)) * Math.PI * 2 + (((s * 2.3) % 10) / 10) * Math.PI * 2;
      const satDist = baseR * (0.85 + (((s + si * 17) % 7) / 7) * 0.45);
      const satR = baseR * (0.22 + (((s + si * 23) % 5) / 5) * 0.18);
      const sox = Math.cos(ang) * satDist;
      const soz = Math.sin(ang) * satDist;
      buildSinglePuddle(satR, s + si * 37 + 101, sox, soz, 0.001 * (si + 1));
    }

    return puddleGroup;
  };
  const caveGrassMat = new THREE.MeshStandardMaterial({
    color: '#539E46',
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const dripDropGeo = new THREE.SphereGeometry(0.065, 6, 6);
  dripDropGeo.scale(0.72, 1.6, 0.72);
  const dripDropMat = new THREE.MeshStandardMaterial({
    color: '#BAE6FD',
    emissive: '#38BDF8',
    emissiveIntensity: 0.45,
    roughness: 0.08,
    transparent: true,
    opacity: 0.9,
  });
  const dripRippleGeo = new THREE.RingGeometry(0.11, 0.24, 18);
  dripRippleGeo.rotateX(-Math.PI / 2);

  // Lazily initialized shared organic SDF cave bat geometries & velvety fur / veined leather wing materials
  let organicBatPack: ReturnType<typeof createOrganicCaveBatRenderPack> | null = null;

  const spawnCeilingDrip = (
    parent: THREE.Group,
    localX: number,
    startY: number,
    endY: number,
    localZ: number,
    worldX: number,
    worldZ: number,
    rate: number,
    phase: number
  ) => {
    const dropMesh = new THREE.Mesh(dripDropGeo, dripDropMat);
    dropMesh.position.set(localX, startY, localZ);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: '#7DD3FC',
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const rippleMesh = new THREE.Mesh(dripRippleGeo, rippleMat);
    rippleMesh.position.set(localX, endY + 0.075, localZ);
    parent.add(dropMesh, rippleMesh);
    caveInteractiveHandles?.drips.push({
      dropMesh,
      rippleMesh,
      startY,
      endY,
      x: worldX,
      z: worldZ,
      speed: 0.55 + Math.max(0.15, rate) * 0.65,
      phase,
    });
  };

  const spawnHangingBat = (
    parent: THREE.Group,
    caveId: string,
    localX: number,
    hangY: number,
    localZ: number,
    worldX: number,
    worldY: number,
    worldZ: number,
    scareRadius: number,
    phase: number
  ) => {
    if (!organicBatPack) {
      organicBatPack = createOrganicCaveBatRenderPack();
    }
    const batInst = createOrganicCaveBatInstance(organicBatPack.geos, organicBatPack.mats);
    const batGroup = batInst.group;
    const baseScale = 0.84 + ((Math.abs(Math.sin(phase * 3.17)) * 1000) % 1) * 0.28;
    batGroup.scale.setScalar(baseScale);
    batGroup.position.set(localX, hangY, localZ);
    // Hang upside-down with curved roosting claws gripping the ceiling
    batGroup.rotation.set(0, phase, Math.PI);

    // Wrap 2-joint wings neatly around the torso like a dark cloak while roosting
    batInst.leftWing.rotation.set(0.14, 1.02, 0.26);
    batInst.rightWing.rotation.set(0.14, -1.02, -0.26);
    batInst.leftWingOuter.rotation.set(0.06, 1.18, -0.18);
    batInst.rightWingOuter.rotation.set(0.06, -1.18, 0.18);

    parent.add(batGroup);

    caveInteractiveHandles?.bats.push({
      caveId,
      group: batGroup,
      leftWing: batInst.leftWing,
      rightWing: batInst.rightWing,
      leftWingOuter: batInst.leftWingOuter,
      rightWingOuter: batInst.rightWingOuter,
      baseScale,
      roostPos: [localX, hangY, localZ],
      roostWorldPos: [worldX, worldY, worldZ],
      scareRadius: Math.max(2, scareRadius),
      phase,
      state: 'hanging',
      scareTime: 0,
      flightDir: [Math.cos(phase * 1.7), 0.18, Math.sin(phase * 1.7)],
    });
  };

  const spawnCaveGrassTuft = (parent: THREE.Group, lx: number, ly: number, lz: number, scale: number, seed: number) => {
    const tuft = new THREE.Group();
    tuft.position.set(lx, ly, lz);
    for (let b = 0; b < 4; b++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.06 * scale, 0.42 * scale, 4), caveGrassMat);
      const ang = (b / 4) * Math.PI * 2 + seed;
      blade.position.set(Math.cos(ang) * 0.08 * scale, 0.18 * scale, Math.sin(ang) * 0.08 * scale);
      blade.rotation.z = Math.cos(ang) * 0.25;
      blade.rotation.x = Math.sin(ang) * 0.25;
      tuft.add(blade);
    }
    parent.add(tuft);
  };

  const tagCaveId = (root: THREE.Object3D, caveId: string) => {
    root.userData.caveId = caveId;
    root.traverse((child) => {
      child.userData.caveId = caveId;
    });
  };

  const mergeStaticCaveSubtree = (caveRoot: THREE.Group, caveId: string) => {
    const protectedObjects = new Set<THREE.Object3D>();
    const protectSubtree = (obj: THREE.Object3D | null | undefined) => {
      if (!obj) return;
      obj.traverse((c) => protectedObjects.add(c));
    };

    if (caveInteractiveHandles) {
      for (const d of caveInteractiveHandles.drips) {
        protectSubtree(d.dropMesh);
        protectSubtree(d.rippleMesh);
      }
      for (const b of caveInteractiveHandles.bats) {
        protectSubtree(b.group);
      }
      if (caveInteractiveHandles.xRayOverlays) {
        for (const ov of caveInteractiveHandles.xRayOverlays) {
          protectSubtree(ov);
        }
      }
    }
    if (flameMeshes) {
      for (const f of flameMeshes) {
        protectSubtree(f.mesh);
      }
    }

    caveRoot.traverse((obj) => {
      if (obj.userData?.grabbableWallTorch) {
        protectedObjects.add(obj);
        const removable = obj.userData.wallTorchRemovableParts as THREE.Object3D[] | undefined;
        if (Array.isArray(removable)) {
          for (const part of removable) {
            protectSubtree(part);
          }
        }
      }
    });

    caveRoot.updateMatrixWorld(true);
    const invRoot = caveRoot.matrixWorld.clone().invert();
    const relMat = new THREE.Matrix4();

    interface CaveMergeBucket {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      renderOrder: number;
      geos: THREE.BufferGeometry[];
    }
    const buckets = new Map<string, CaveMergeBucket>();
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

    const meshesToRemove: THREE.Mesh[] = [];
    caveRoot.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
      if (protectedObjects.has(mesh)) return;
      if (mesh.userData?.floatSpin || mesh.userData?.skipBotwStyle || mesh.userData?.isSurfaceVine) return;
      if (Array.isArray(mesh.material) || !mesh.material || !mesh.geometry) return;
      const nodeMat = mesh.material as THREE.Material & {
        colorNode?: unknown;
        positionNode?: unknown;
      };
      if (nodeMat.colorNode || nodeMat.positionNode) return;
      const posAttr = mesh.geometry.getAttribute('position');
      if (!posAttr || posAttr.count === 0) return;

      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      relMat.multiplyMatrices(invRoot, mesh.matrixWorld);
      g.applyMatrix4(relMat);

      if (relMat.determinant() < 0) {
        const p = g.getAttribute('position');
        for (let i = 0; i + 2 < p.count; i += 3) {
          const x1 = p.getX(i + 1),
            y1 = p.getY(i + 1),
            z1 = p.getZ(i + 1);
          p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
          p.setXYZ(i + 2, x1, y1, z1);
        }
        p.needsUpdate = true;
        g.deleteAttribute('normal');
      }

      const vCount = g.getAttribute('position').count;
      const hasColor = Boolean(g.getAttribute('color'));
      for (const attrName of Object.keys(g.attributes)) {
        if (
          attrName !== 'position' &&
          attrName !== 'normal' &&
          attrName !== 'uv' &&
          !(hasColor && attrName === 'color')
        ) {
          g.deleteAttribute(attrName);
        }
      }
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      if (!g.getAttribute('uv')) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
      }

      const key = `${getMatId(mesh.material)}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${
        mesh.renderOrder || 0
      }|${hasColor ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          mat: mesh.material,
          castShadow: mesh.castShadow,
          receiveShadow: mesh.receiveShadow,
          renderOrder: mesh.renderOrder || 0,
          geos: [],
        };
        buckets.set(key, bucket);
      }
      bucket.geos.push(g);
      meshesToRemove.push(mesh);
    });

    for (const m of meshesToRemove) {
      m.parent?.remove(m);
    }

    buckets.forEach((bucket) => {
      if (bucket.geos.length === 0) return;
      const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
      if (bucket.geos.length > 1) {
        for (const g of bucket.geos) g.dispose();
      }
      if (!merged) return;
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const batchMesh = new THREE.Mesh(merged, bucket.mat);
      batchMesh.castShadow = bucket.castShadow;
      batchMesh.receiveShadow = bucket.receiveShadow;
      batchMesh.renderOrder = bucket.renderOrder;
      batchMesh.userData.caveId = caveId;
      caveRoot.add(batchMesh);
    });
  };

  const attachInteriorSpring = (
    parent: THREE.Group,
    cx: number,
    cz: number,
    widthSpan: number,
    depthSpan: number,
    flow: number,
    localY = 0.08
  ) => {
    const springMat = new MeshStandardNodeMaterial({
      color: new THREE.Color('#2AA8DF'),
      roughness: 0.16,
      metalness: 0.08,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    springMat.colorNode = Fn(() => {
      const p = positionLocal;
      const shimmer = sin(p.z.mul(2.4).add(uCaveTime.mul(2.5 * Math.max(0.2, flow)))).mul(0.08);
      return vec4(vec3(0.18, 0.68, 0.88).add(vec3(0.1, 0.14, 0.16).mul(shimmer)), 0.84);
    })();
    const creek = new THREE.Mesh(
      new THREE.PlaneGeometry(widthSpan, depthSpan, 8, 12),
      springMat
    );
    creek.rotation.x = -Math.PI / 2;
    creek.position.set(cx, localY, cz);
    parent.add(creek);
  };

  const renderCarvedTunnelNodes = (
    cave: CaveGrotto,
    mats: { stone: THREE.Material; dark: THREE.Material; vcStone: THREE.Material; vcDark: THREE.Material },
    crystalMat: THREE.Material
  ) => {
    if (!cave.tunnelNodes || cave.tunnelNodes.length === 0) return;

    const tunnelGroup = new THREE.Group();
    const xRayTunnelGroup = new THREE.Group();
    const baseFloorY =
      cave.floorElevation ??
      cave.tunnelNodes[0]?.floorY ??
      sampleLevelHeight(level, cave.x, cave.z);

    // 1. Continuous organically sculpted rock tunnel shell, walkable floor & unified vertex-colored X-ray vault
    const tunnelGeo = buildCarvedCaveTunnelGeometry(
      cave.tunnelNodes,
      baseFloorY,
      (x, z) => sampleTerrainHeight(level.terrain, x, z),
      cave.rotation
    );

    const rockWallMesh = new THREE.Mesh(tunnelGeo.rockWallGeo, mats.vcStone);
    rockWallMesh.castShadow = false;
    rockWallMesh.receiveShadow = true;
    tunnelGroup.add(rockWallMesh);

    const rockFloorMesh = new THREE.Mesh(tunnelGeo.rockFloorGeo, mats.vcStone);
    rockFloorMesh.receiveShadow = true;
    rockFloorMesh.userData.isGround = true;
    tunnelGroup.add(rockFloorMesh);

    // Tailored watertight rock portal collars + side framing around entrance & any open exit
    const sampleTerrainFn = (wx: number, wz: number) => sampleTerrainHeight(level.terrain, wx, wz);
    if (tunnelGeo.startPortal.isOpen) {
      buildCarvedCavePortalFrame(
        tunnelGroup,
        tunnelGeo.startPortal,
        mats.vcStone,
        mats.vcDark,
        mossMat,
        mossBrightMat,
        sampleTerrainFn,
        17
      );
    }
    if (tunnelGeo.endPortal.isOpen && tunnelGeo.sampledFrames.length > 1) {
      buildCarvedCavePortalFrame(
        tunnelGroup,
        tunnelGeo.endPortal,
        mats.vcStone,
        mats.vcDark,
        mossMat,
        mossBrightMat,
        sampleTerrainFn,
        93
      );
    }

    // Unified X-ray see-through vault + wireframe + floor ribbon (vertex-colored by mountain clearance)
    const xRayVaultMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.24,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const xRayVaultWireMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.64,
      depthTest: false,
      depthWrite: false,
      wireframe: true,
    });
    const xRayRibbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const xVaultMesh = new THREE.Mesh(tunnelGeo.xRayVaultGeo, xRayVaultMat);
    markXRayMesh(xVaultMesh, 41);
    const xWireMesh = new THREE.Mesh(tunnelGeo.xRayVaultGeo, xRayVaultWireMat);
    markXRayMesh(xWireMesh, 43);
    const xFloorMesh = new THREE.Mesh(tunnelGeo.xRayFloorGeo, xRayRibbonMat);
    markXRayMesh(xFloorMesh, 42);
    xRayTunnelGroup.add(xVaultMesh, xWireMesh, xFloorMesh);

    // 2. Collect raw interior indices strictly inside the mountain volume (never at open entrance/exit air)
    const frames = tunnelGeo.sampledFrames;
    const interiorIndices: number[] = [];
    for (let i = 1; i < frames.length - 1; i++) {
      if (frames[i].clearance > 0.35) {
        interiorIndices.push(i);
      }
    }
    const activeIndices =
      interiorIndices.length > 0
        ? interiorIndices
        : frames.length > 2
          ? frames.slice(1, -1).map((_, idx) => idx + 1)
          : [0];

    // Warm beige-sandstone bounce fill lights along the cavern interior so carved rock matches sunlit mountain stone
    const fillCount = Math.min(5, Math.max(2, Math.round(tunnelGeo.totalLength / 9)));
    for (let li = 0; li < fillCount; li++) {
      const aPos = Math.min(
        activeIndices.length - 1,
        Math.floor(((li + 0.5) / fillCount) * activeIndices.length)
      );
      const rawIdx = activeIndices[aPos];
      const f = frames[rawIdx];
      const fillLight = new THREE.PointLight('#F5DFC2', 4.6, Math.max(26, f.radius * 6.4), 1.15);
      fillLight.position.set(f.x, f.y + f.height * 0.62, f.z);
      tunnelGroup.add(fillLight);
    }

    // 3. Collect instanced matrices anchored directly to exact sculpted rock wall / ceiling / floor samples
    const mossMatrices: THREE.Matrix4[] = [];
    const stalactiteMatrices: THREE.Matrix4[] = [];
    const stalagmiteMatrices: THREE.Matrix4[] = [];
    const crystalMatrices: THREE.Matrix4[] = [];
    const grassMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    const upVec = new THREE.Vector3(0, 1, 0);
    const leanVec = new THREE.Vector3();
    let torchLightCount = 0;

    // Deterministic organic pseudo-random generator (avoids rigid parity rows)
    const caveHash = (a: number, b: number, c: number): number => {
      const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + cave.x * 19.3 + cave.z * 23.1) * 43758.5453123;
      return v - Math.floor(v);
    };

    // A. Wall-Mounted Torches & Lanterns (Sampled directly on sculpted stone walls at shoulder height, NEVER floating)
    const torchTotal = Math.max(0, cave.torchCount ?? 3);
    if (torchTotal > 0 && activeIndices.length > 0) {
      for (let ti = 0; ti < torchTotal; ti++) {
        const slotJitter = (caveHash(ti, 7, 1) - 0.5) * 0.14;
        const normSlot = Math.max(0.05, Math.min(0.95, (ti + 0.5) / torchTotal + slotJitter));
        const slot = Math.min(
          activeIndices.length - 1,
          Math.floor(normSlot * activeIndices.length)
        );
        const rawIdx = activeIndices[slot];
        const f = frames[rawIdx];
        const side = caveHash(ti, rawIdx, 13) > 0.5 ? 1 : -1;
        // theta ~ 0.52 (right wall shoulder) or PI - 0.52 (left wall shoulder)
        const theta = side > 0 ? 0.52 : Math.PI - 0.52;
        const wp = tunnelGeo.sampleWallPoint(rawIdx, theta);
        const horizLen = Math.hypot(wp.nx, wp.nz);
        const nx = horizLen > 0.05 ? wp.nx / horizLen : -side * f.rx;
        const nz = horizLen > 0.05 ? wp.nz / horizLen : -side * f.rz;
        const clampedY = Math.min(f.y + 2.35, Math.max(f.y + 1.35, wp.y));
        const addLight = torchLightCount < 4;
        if (addLight) torchLightCount++;
        addWallTorch(
          tunnelGroup,
          wp.x + nx * 0.03,
          clampedY,
          wp.z + nz * 0.03,
          nx,
          nz,
          flameMeshes,
          torchLights,
          addLight,
          ti * 1.9 + rawIdx
        );
      }
    }

    // B. Organic Ecosystem Formations Distributed in Natural Asymmetric Clusters (Never Uniform Rows)
    const stalAmt = cave.stalactiteDensity ?? 0.65;
    const stagAmt = cave.stalagmiteDensity ?? 0.5;
    const cryAmt = cave.crystalDensity ?? 0.45;
    const mossAmt = cave.mossDensity ?? 0.65;
    const grassAmt = cave.grassDensity ?? 0.25;
    const puddleAmt = cave.puddleDensity ?? 0.45;
    const hasDrips = cave.hasCeilingDrips !== false && (cave.dripRate ?? 0.6) > 0.05;
    const caveSeed = cave.x * 0.17 + cave.z * 0.29;
    let lastPuddleDist = -10;
    let lastDripDist = -10;
    let lastCrystalPocketIdx = -99;

    for (let ai = 0; ai < activeIndices.length; ai++) {
      const rawIdx = activeIndices[ai];
      const f = frames[rawIdx];
      const rad = f.radius;
      const distAlong =
        frames.length > 1 ? (rawIdx / (frames.length - 1)) * tunnelGeo.totalLength : ai * 0.9;

      // Low-frequency organic cavern micro-climate envelopes (bare stone stretches between natural pockets)
      const wetWave =
        Math.sin(distAlong * 0.26 + caveSeed) * 0.55 +
        Math.cos(distAlong * 0.47 - caveSeed * 1.3) * 0.45;
      const mineralWave =
        Math.sin(distAlong * 0.33 - caveSeed * 0.8) * 0.5 +
        Math.cos(distAlong * 0.61 + caveSeed * 1.7) * 0.5;
      const stoneWave =
        Math.cos(distAlong * 0.29 + caveSeed * 2.1) * 0.5 +
        Math.sin(distAlong * 0.53 - caveSeed * 0.5) * 0.5;

      // 1. Ceiling Stalactites (clustered unevenly across damp & stone pockets, wide ceiling arc)
      const stalProb = (0.08 + stalAmt * 0.32) * (wetWave > -0.15 ? 1.35 : 0.48);
      if (stalAmt > 0.08 && caveHash(rawIdx, 101, 1) < stalProb) {
        const count = 1 + Math.floor(caveHash(rawIdx, 102, 2) * Math.max(1, Math.round(stalAmt * 3.8)));
        const pocketSideBias = (caveHash(Math.floor(distAlong / 5.5), 119, 3) - 0.5) * 0.34;
        for (let si = 0; si < count; si++) {
          const thetaFrac = THREE.MathUtils.clamp(
            0.14 + pocketSideBias + caveHash(rawIdx, si, 103) * 0.72,
            0.14,
            0.86
          );
          const theta = Math.PI * thetaFrac;
          const wp = tunnelGeo.sampleWallPoint(rawIdx, theta);
          const alongJit = (caveHash(rawIdx, si, 104) - 0.5) * 1.45;
          const sx = wp.x + f.tx * alongJit;
          const sz = wp.z + f.tz * alongJit;
          const sc = 0.42 + Math.pow(caveHash(rawIdx, si, 105), 1.35) * 0.96;
          dummy.position.set(sx, wp.y + 0.08, sz);
          dummy.rotation.set(
            Math.PI + (caveHash(rawIdx, si, 106) - 0.5) * 0.14,
            caveHash(rawIdx, si, 107) * Math.PI * 2,
            (caveHash(rawIdx, si, 108) - 0.5) * 0.14
          );
          dummy.scale.set(sc, sc * (0.85 + caveHash(rawIdx, si, 109) * 0.65), sc);
          dummy.updateMatrix();
          stalactiteMatrices.push(dummy.matrix.clone());

          // Sparse atmospheric water drips inside damp pockets (spaced at least ~3.4m apart)
          if (
            hasDrips &&
            distAlong - lastDripDist >= 3.4 &&
            wetWave > 0.05 &&
            caveHash(rawIdx, si, 110) < 0.45
          ) {
            lastDripDist = distAlong;
            const fpBelow = tunnelGeo.sampleFloorPoint(rawIdx, Math.cos(theta) * 0.72);
            const tipStartY = wp.y - 0.88 * sc;
            spawnCeilingDrip(
              tunnelGroup,
              sx,
              tipStartY,
              fpBelow.y + 0.02,
              sz,
              sx,
              sz,
              cave.dripRate ?? 0.6,
              caveHash(rawIdx, si, 111) * 10
            );
          }
        }
      }

      // 2. Floor Stalagmites (isolated multi-scale clumps separated by clear rocky stretches)
      const stagProb = (0.06 + stagAmt * 0.24) * (stoneWave > -0.1 ? 1.4 : 0.35);
      if (stagAmt > 0.08 && caveHash(rawIdx, 201, 1) < stagProb) {
        const clumpAnchorSide = caveHash(Math.floor(distAlong / 4.8), 215, 2) < 0.5 ? -1 : 1;
        const clumpBaseLat = 0.52 + caveHash(rawIdx, 216, 3) * 0.36;
        const clusterCount = 1 + Math.floor(caveHash(rawIdx, 202, 2) * Math.max(1, Math.round(stagAmt * 3.5)));
        for (let smi = 0; smi < clusterCount; smi++) {
          const useOpp = smi > 0 && caveHash(rawIdx, smi, 203) < 0.18;
          const side = useOpp ? -clumpAnchorSide : clumpAnchorSide;
          const latMag = THREE.MathUtils.clamp(
            clumpBaseLat + (caveHash(rawIdx, smi, 204) - 0.5) * 0.24,
            0.48,
            0.91
          );
          const fp = tunnelGeo.sampleFloorPoint(rawIdx, side * latMag);
          const alongJit = (caveHash(rawIdx, smi, 205) - 0.5) * 1.55;
          const sc = 0.38 + Math.pow(caveHash(rawIdx, smi, 206), 1.45) * 1.02;
          dummy.position.set(fp.x + f.tx * alongJit, fp.y - 0.06 * sc, fp.z + f.tz * alongJit);
          dummy.rotation.set(
            (caveHash(rawIdx, smi, 207) - 0.5) * 0.18,
            caveHash(rawIdx, smi, 208) * Math.PI * 2,
            (caveHash(rawIdx, smi, 209) - 0.5) * 0.18
          );
          dummy.scale.set(sc, sc * (0.85 + caveHash(rawIdx, smi, 210) * 0.65), sc);
          dummy.updateMatrix();
          stalagmiteMatrices.push(dummy.matrix.clone());
        }
      }

      // 3. Glowing Mineral Crystal Veins (tight radiating starburst clusters, some perched on lower rock wall ledges)
      const crystalPocketIdx = Math.floor(distAlong / 4.6 + caveHash(Math.floor(distAlong / 4.6), 300, 1) * 0.4);
      const cryGate = (0.08 + cryAmt * 0.26) * (mineralWave > -0.05 ? 1.55 : 0.25);
      if (
        cryAmt > 0.08 &&
        crystalPocketIdx !== lastCrystalPocketIdx &&
        caveHash(rawIdx, 301, 1) < cryGate
      ) {
        lastCrystalPocketIdx = crystalPocketIdx;
        const veinCount = 2 + Math.floor(caveHash(rawIdx, 302, 2) * Math.max(2, Math.round(cryAmt * 4.5)));
        const clusterSide = caveHash(crystalPocketIdx, 303, 3) < 0.5 ? -1 : 1;
        const baseLat = 0.56 + caveHash(rawIdx, 315, 4) * 0.3;
        const baseAlong = (caveHash(rawIdx, 316, 5) - 0.5) * 0.8;
        const onLowerWall = caveHash(rawIdx, 317, 6) < 0.32;

        for (let ci = 0; ci < veinCount; ci++) {
          const side = caveHash(rawIdx, ci, 304) < 0.14 ? -clusterSide : clusterSide;
          const alongJit = baseAlong + (caveHash(rawIdx, ci, 306) - 0.5) * 1.15;
          if (onLowerWall && ci < 2) {
            // Embed crystal directly into curved lower rock wall angled inward
            const wallFrac = 0.09 + caveHash(rawIdx, ci, 318) * 0.18;
            const theta = side > 0 ? Math.PI * wallFrac : Math.PI * (1 - wallFrac);
            const wp = tunnelGeo.sampleWallPoint(rawIdx, theta);
            dummy.position.set(wp.x + f.tx * alongJit, wp.y, wp.z + f.tz * alongJit);
            leanVec
              .set(
                wp.nx + f.tx * (caveHash(rawIdx, ci, 308) - 0.5) * 0.45,
                Math.max(0.25, wp.ny + 0.55),
                wp.nz + f.tz * (caveHash(rawIdx, ci, 308) - 0.5) * 0.45
              )
              .normalize();
          } else {
            const latMag = THREE.MathUtils.clamp(
              baseLat + (caveHash(rawIdx, ci, 305) - 0.5) * 0.24,
              0.52,
              0.92
            );
            const fp = tunnelGeo.sampleFloorPoint(rawIdx, side * latMag);
            const leanAmt = 0.18 + caveHash(rawIdx, ci, 307) * 0.48;
            dummy.position.set(fp.x + f.tx * alongJit, fp.y - 0.05, fp.z + f.tz * alongJit);
            leanVec
              .set(
                -side * f.rx * leanAmt + f.tx * (caveHash(rawIdx, ci, 308) - 0.5) * 0.42,
                1,
                -side * f.rz * leanAmt + f.tz * (caveHash(rawIdx, ci, 308) - 0.5) * 0.42
              )
              .normalize();
          }
          dummy.quaternion.setFromUnitVectors(upVec, leanVec);
          dummy.rotateY(caveHash(rawIdx, ci, 309) * Math.PI * 2);
          // Starburst cluster: 1–2 tall crystals + small crystal buds
          const isBud = ci > 1 && caveHash(rawIdx, ci, 312) < 0.62;
          const cScale = isBud
            ? 0.34 + caveHash(rawIdx, ci, 310) * 0.34
            : 0.62 + caveHash(rawIdx, ci, 310) * 0.68;
          dummy.scale.set(cScale, cScale * (1.1 + caveHash(rawIdx, ci, 311) * 0.72), cScale);
          dummy.updateMatrix();
          crystalMatrices.push(dummy.matrix.clone());
        }
      }

      // 4. Reflective Floor Puddles (natural irregular pools spaced >= 4.4m apart in damp hollows)
      if (
        puddleAmt > 0.12 &&
        distAlong - lastPuddleDist >= 4.4 &&
        wetWave > -0.18 &&
        caveHash(rawIdx, 401, 1) < 0.16 + puddleAmt * 0.34
      ) {
        lastPuddleDist = distAlong;
        const pR = Math.min(
          rad * 0.46,
          (0.55 + caveHash(rawIdx, 402, 2) * (0.65 + puddleAmt * 0.7)) * (rad / 3.4)
        );
        const latOff = (caveHash(rawIdx, 403, 3) - 0.5) * 0.78;
        const fp = tunnelGeo.sampleFloorPoint(rawIdx, latOff);
        const puddleGroup = buildOrganicPuddleMeshGroup(
          pR,
          Math.floor(caveHash(rawIdx, 404, 4) * 900) + rawIdx * 17,
          fp.x,
          fp.y + 0.025,
          fp.z
        );
        tunnelGroup.add(puddleGroup);
      }

      // 5. Damp Moss Pockets (concentrated organically around wet zones, leaving dry stone stretches bare)
      const mossGate = (0.08 + mossAmt * 0.3) * (wetWave > -0.1 ? 1.5 : 0.3);
      if (mossAmt > 0.08 && caveHash(rawIdx, 501, 1) < mossGate) {
        const mCount = 1 + Math.floor(caveHash(rawIdx, 502, 2) * Math.max(1, Math.round(mossAmt * 3.2)));
        const pocketSide = caveHash(Math.floor(distAlong / 5.0), 515, 3) < 0.5 ? -1 : 1;
        for (let mi = 0; mi < mCount; mi++) {
          const side = caveHash(rawIdx, mi, 503) < 0.25 ? -pocketSide : pocketSide;
          const lat = side * (0.54 + caveHash(rawIdx, mi, 504) * 0.34);
          const fp = tunnelGeo.sampleFloorPoint(rawIdx, lat);
          const alongJit = (caveHash(rawIdx, mi, 505) - 0.5) * 1.4;
          dummy.position.set(fp.x + f.tx * alongJit, fp.y + 0.015 + mi * 0.004, fp.z + f.tz * alongJit);
          dummy.rotation.set(0, caveHash(rawIdx, mi, 506) * Math.PI * 2, 0);
          const mSpread = 0.36 + Math.pow(caveHash(rawIdx, mi, 507), 1.2) * (0.45 + mossAmt * 0.45);
          dummy.scale.set(mSpread, 0.07, mSpread * (0.68 + caveHash(rawIdx, mi, 508) * 0.55));
          dummy.updateMatrix();
          mossMatrices.push(dummy.matrix.clone());
        }
      }

      // 6. Cave Grass Tufts (natural sparse clumps in damp mossy or sunlit mouth zones)
      const grassGate = (0.05 + grassAmt * 0.26) * (f.clearance < 2.4 || wetWave > 0.1 ? 1.55 : 0.25);
      if (grassAmt > 0.08 && caveHash(rawIdx, 601, 1) < grassGate) {
        const side = caveHash(rawIdx, 602, 2) < 0.5 ? -1 : 1;
        const lat = side * (0.58 + caveHash(rawIdx, 603, 3) * 0.28);
        const fp = tunnelGeo.sampleFloorPoint(rawIdx, lat);
        const alongJit = (caveHash(rawIdx, 606, 4) - 0.5) * 1.1;
        const sc = 0.52 + caveHash(rawIdx, 604, 4) * 0.55;
        const bladeCount = 2 + Math.floor(caveHash(rawIdx, 607, 5) * 3);
        for (let b = 0; b < bladeCount; b++) {
          const bAng = (b / bladeCount) * Math.PI * 2 + caveHash(rawIdx, b, 605) * 2.1;
          dummy.position.set(
            fp.x + f.tx * alongJit + Math.cos(bAng) * 0.1 * sc,
            fp.y + 0.14 * sc,
            fp.z + f.tz * alongJit + Math.sin(bAng) * 0.1 * sc
          );
          dummy.rotation.set(Math.sin(bAng) * 0.28, bAng, Math.cos(bAng) * 0.28);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          grassMatrices.push(dummy.matrix.clone());
        }
      }
    }

    // C. Upside-Down Hanging Bats (Roosting directly from sculpted high ceiling crown)
    const wantsBats = cave.hasHangingBats !== false && (cave.batCount ?? 5) > 0;
    if (wantsBats && activeIndices.length > 0) {
      const deepIndices = activeIndices.filter((idx) => frames[idx].clearance > 0.85);
      const batTargetIndices = deepIndices.length > 0 ? deepIndices : activeIndices;
      const batTotal = Math.min(16, Math.max(1, cave.batCount ?? 5));
      for (let bi = 0; bi < batTotal; bi++) {
        const rawIdx = batTargetIndices[Math.floor((bi / batTotal) * batTargetIndices.length)];
        const jitter = (((bi * 37) % 7) / 7 - 0.5) * 0.48;
        const wp = tunnelGeo.sampleWallPoint(rawIdx, Math.PI * 0.5 + jitter);
        const hangY = wp.y - 0.18;
        spawnHangingBat(
          tunnelGroup,
          cave.id,
          wp.x,
          hangY,
          wp.z,
          wp.x,
          hangY,
          wp.z,
          cave.batScareRadius ?? 6.5,
          bi * 1.55 + rawIdx
        );
      }
    }

    const addInstancedBatch = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      matrices: THREE.Matrix4[],
      castShadow = false
    ) => {
      if (matrices.length === 0) {
        geo.dispose();
        return;
      }
      const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) {
        inst.setMatrixAt(i, matrices[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = castShadow;
      inst.receiveShadow = true;
      tunnelGroup.add(inst);
    };

    addInstancedBatch(createFacetedRockGeometry(1.0, 1.0, 1.0, 1.0, 73), mossMat, mossMatrices);
    addInstancedBatch(createDripstoneGeometry(0.18, 0.92, 8, 31), mats.stone, stalactiteMatrices);
    addInstancedBatch(createDripstoneGeometry(0.22, 1.02, 8, 47), mats.stone, stalagmiteMatrices);
    addInstancedBatch(createHexCrystalClusterGeometry(0.48), crystalMat, crystalMatrices);
    addInstancedBatch(new THREE.ConeGeometry(0.06, 0.42, 4), caveGrassMat, grassMatrices);

    registerXRayOverlay(xRayTunnelGroup);
    tunnelGroup.add(xRayTunnelGroup);
    mergeStaticCaveSubtree(tunnelGroup, cave.id);
    tagCaveId(tunnelGroup, cave.id);
    group.add(tunnelGroup);
  };

  let builtMainMountainCave = false;
  for (const rawCave of caves) {
    const cave = normalizeCaveGrotto(rawCave);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: cave.crystalColor ?? '#6CE5FF',
      emissive: cave.crystalColor ?? '#38BDF8',
      emissiveIntensity: 1.45,
      roughness: 0.2,
    });

    // Primary reachable Mountain-Base Cave with full multi-room enterable interior
    if (!builtMainMountainCave && Math.hypot(cave.x - MountainCave.x, cave.z - MountainCave.z) < 6) {
      builtMainMountainCave = true;
      const mats = resolveCaveMaterialPair(cave.x, cave.z);
      const mainG = buildMountainCaveInterior(
        mats.stone,
        mats.dark,
        mossMat,
        mossBrightMat,
        flameMeshes,
        torchLights,
        timeUniform
      );
      mainG.scale.set(
        cave.entranceWidth ?? 1,
        cave.entranceHeight ?? 1,
        cave.cavityDepth ?? 1
      );

      // X-Ray see-through interior overlay for all 8 stepped & subterranean chambers of Shadowrock Cavern
      const mainXRayGroup = new THREE.Group();
      for (let rIdx = 0; rIdx < MOUNTAIN_CAVE_ROOMS.length; rIdx++) {
        const r = MOUNTAIN_CAVE_ROOMS[rIdx];
        const rw = r.xMax - r.xMin;
        const rd = r.zMax - r.zMin;
        const rcx = (r.xMin + r.xMax) * 0.5;
        const rcz = (r.zMin + r.zMax) * 0.5;
        const localBaseY = r.floorY - MountainCave.floorY;
        const localTopY = r.ceilingY - MountainCave.floorY;
        const rh = Math.max(3.6, localTopY - localBaseY);
        const roomBoxGeo = new THREE.BoxGeometry(rw, rh, rd, 2, 2, 3);
        const roomShell = new THREE.Mesh(roomBoxGeo, xRaySafeDomeMat);
        roomShell.position.set(rcx, localBaseY + rh * 0.5, rcz);
        const roomWire = new THREE.Mesh(roomBoxGeo, xRaySafeWireMat);
        roomWire.position.set(rcx, localBaseY + rh * 0.5, rcz);
        const roomFloor = new THREE.Mesh(new THREE.PlaneGeometry(rw * 0.94, rd * 0.94), xRayFloorDiscMat);
        roomFloor.rotation.x = -Math.PI / 2;
        roomFloor.position.set(rcx, localBaseY + 0.08 + rIdx * 0.005, rcz);
        mainXRayGroup.add(roomShell, roomWire, roomFloor);
      }
      registerXRayOverlay(mainXRayGroup);
      mainG.add(mainXRayGroup);

      // Glowing Clustered Hexagonal Quartz Spires across Whispering Crystal Chasm, Abyssal Vault & Mirror Lake
      if ((cave.crystalDensity ?? 0.5) > 0.1) {
        const clusterGeo = createHexCrystalClusterGeometry(1.1);
        const extraCrystals = Math.max(8, Math.round((cave.crystalDensity ?? 0.5) * 14));
        for (let ci = 0; ci < extraCrystals; ci++) {
          const crys = new THREE.Mesh(clusterGeo, crystalMat);
          const cx = 15.5 + (ci % 4) * 2.9;
          const cz = -25.2 - ((ci * 2.15) % 11.5);
          const localFloor = sampleMountainCaveLocalSurface(cx, cz).floorY - MountainCave.floorY;
          crys.position.set(cx, localFloor - 0.05, cz);
          const sc = 0.8 + (ci % 3) * 0.28;
          crys.scale.set(sc, sc * 1.12, sc);
          crys.rotation.set(0.12, ci * 0.7, 0.1);
          mainG.add(crys);
        }
        // Colossal Abyssal Vault & Mirror Lake glowing crystal clusters
        const subCrystalSpots: [number, number, number, number][] = [
          [-15.2, -18.4, -64.0, 1.3],
          [15.2, -18.4, -64.0, 1.3],
          [-15.2, -83.5, -83.5, 1.4],
          [15.2, -18.4, -83.5, 1.4],
          [0.0, -18.3, -87.4, 1.75],
          [30.8, -19.0, -65.5, 1.35],
          [30.8, -19.0, -79.5, 1.35],
        ];
        for (let si = 0; si < subCrystalSpots.length; si++) {
          const [sx, _, sz, sc] = subCrystalSpots[si];
          const localFloor = sampleMountainCaveLocalSurface(sx, sz).floorY - MountainCave.floorY;
          const crys = new THREE.Mesh(clusterGeo, crystalMat);
          crys.position.set(sx, localFloor - 0.06, sz);
          crys.scale.set(sc, sc * 1.18, sc);
          crys.rotation.y = si * 0.9;
          mainG.add(crys);
        }
      }
      // Root-Bound Grotto plunge pool (-7.85m world) & Sunken Mirror Lake (-18.2m world)
      if (cave.hasSpring !== false) {
        attachInteriorSpring(mainG, -22.2, -31.0, 9.6, 12.2, cave.springFlow ?? 0.75, -9.32);
        attachInteriorSpring(mainG, 26.8, -72.5, 12.6, 18.8, cave.springFlow ?? 0.75, -19.32);
      }
      // Organic Reflective Floor Puddles across entry, crossroads & towering cathedral floor
      if ((cave.puddleDensity ?? 0.45) > 0.08) {
        const puddleSpots: [number, number, number][] = [
          [-1.2, -7.2, 1.4],
          [1.6, -15.4, 1.6],
          [-2.8, -30.5, 2.4],
          [3.6, -34.2, 2.1],
          [-3.8, -68.4, 3.2],
          [4.2, -77.6, 2.9],
        ];
        puddleSpots.forEach(([px, pz, pr], pIdx) => {
          const localY = sampleMountainCaveLocalSurface(px, pz).floorY - MountainCave.floorY;
          const pGroup = buildOrganicPuddleMeshGroup(
            pr * (0.65 + (cave.puddleDensity ?? 0.45) * 0.55),
            pIdx * 73 + 17,
            px,
            localY + 0.045 + pIdx * 0.004,
            pz
          );
          mainG.add(pGroup);
        });
      }
      // Subterranean cave moss & grass tufts near sunlit mouth + Root-Bound Waterfall Grotto
      if ((cave.grassDensity ?? 0.25) > 0.08) {
        const tuftCount = Math.round((cave.grassDensity ?? 0.25) * 16);
        for (let gi = 0; gi < tuftCount; gi++) {
          const inGrotto = gi % 2 === 1;
          const gx = inGrotto ? -19.5 - (gi % 4) * 1.4 : ((gi % 4) - 1.5) * 1.3;
          const gz = inGrotto ? -26.5 - (gi % 5) * 1.9 : -1.5 - gi * 1.6;
          const localY = sampleMountainCaveLocalSurface(gx, gz).floorY - MountainCave.floorY;
          spawnCaveGrassTuft(mainG, gx, localY + 0.01, gz, 0.95, gi);
        }
      }
      // Ceiling Drips falling smoothly from exact sculpted ceiling heights across chambers
      if (cave.hasCeilingDrips !== false && (cave.dripRate ?? 0.6) > 0.05) {
        const dripAnchors: [number, number][] = [
          [-1.2, -7.2],
          [1.6, -15.4],
          [-21.4, -30.5],
          [19.5, -31.0],
          [-3.8, -68.4],
          [23.5, -67.5],
        ];
        dripAnchors.forEach(([dx, dz], idx) => {
          const surf = sampleMountainCaveLocalSurface(dx, dz);
          const localFloorY = surf.floorY - MountainCave.floorY;
          const localCeilY = surf.ceilingY - MountainCave.floorY - 0.35;
          const [worldX, worldZ] = [
            MountainCave.x + dx * Math.cos(MountainCave.yaw) + dz * Math.sin(MountainCave.yaw),
            MountainCave.z - dx * Math.sin(MountainCave.yaw) + dz * Math.cos(MountainCave.yaw),
          ];
          spawnCeilingDrip(
            mainG,
            dx,
            localCeilY,
            localFloorY + 0.02,
            dz,
            worldX,
            worldZ,
            cave.dripRate ?? 0.6,
            idx * 1.45
          );
        });
      }
      // Upside-down Hanging Organic SDF Bats clustered on Shadowrock Cavern vaulted ceilings
      // Placed at verified interior coordinates starting right inside the entrance throat & Bear Den
      if (cave.hasHangingBats !== false) {
        const roostSpots: Array<[number, number, number]> = [
          // Entrance throat & arch ceiling (immediately visible as you walk in!)
          [-1.35, -1.9, 6.5],
          [1.25, -2.8, 6.5],
          [-0.55, -4.1, 7.0],
          [1.55, -5.2, 7.0],
          // Cozy Bear Den vaulted ceiling cluster
          [-3.1, -8.4, 8.0],
          [2.4, -9.2, 8.0],
          [-1.2, -11.5, 8.0],
          [3.6, -13.4, 8.5],
          [-2.8, -15.8, 8.5],
          // Lower Entry & Echo Crossroads vaults
          [0.9, -20.5, 8.5],
          [-4.2, -28.0, 9.0],
          [4.5, -31.5, 9.0],
          [-1.5, -36.5, 9.0],
          // Grand Descent & Abyssal Vault approach
          [1.8, -46.0, 9.5],
        ];
        const desiredBats = Math.max(roostSpots.length, cave.batCount ?? roostSpots.length);
        const cosY = Math.cos(MountainCave.yaw);
        const sinY = Math.sin(MountainCave.yaw);
        for (let bi = 0; bi < desiredBats; bi++) {
          const preset = roostSpots[bi % roostSpots.length];
          const extraJitter = bi >= roostSpots.length ? (((bi * 19) % 7) - 3) * 0.45 : 0;
          const bx = preset[0] + extraJitter;
          const bz = preset[1] - (bi >= roostSpots.length ? 3.5 : 0);
          const surf = sampleMountainCaveLocalSurface(bx, bz);
          const by = (surf.inside ? surf.ceilingY : MountainCave.floorY + 4.4) - MountainCave.floorY - 0.34;
          spawnHangingBat(
            mainG,
            cave.id,
            bx,
            by,
            bz,
            MountainCave.x + bx * cosY + bz * sinY,
            MountainCave.floorY + by,
            MountainCave.z - bx * sinY + bz * cosY,
            Math.max(preset[2], cave.batScareRadius ?? 7.5),
            bi * 1.37
          );
        }
      }
      if (cave.tunnelNodes && cave.tunnelNodes.length > 0) {
        renderCarvedTunnelNodes(cave, mats, crystalMat);
      }
      mergeStaticCaveSubtree(mainG, cave.id);
      tagCaveId(mainG, cave.id);
      group.add(mainG);
      continue;
    }

    const mats = resolveCaveMaterialPair(cave.x, cave.z);
    const y = cave.floorElevation ?? sampleLevelHeight(level, cave.x, cave.z);
    const g = new THREE.Group();
    g.position.set(cave.x, y, cave.z);
    g.rotation.y = cave.rotation;
    g.scale.setScalar(cave.scale);

    const ew = cave.entranceWidth ?? 1.0;
    const eh = cave.entranceHeight ?? 1.0;
    const cw = cave.cavityWidth ?? 1.0;
    const cd = cave.cavityDepth ?? 1.0;
    const archSharp = cave.archSharpness ?? 0.45;
    const hasCarvedTunnel = Boolean(cave.tunnelNodes && cave.tunnelNodes.length > 0);

    // Carved tunnel caves are 100% self-contained seamless rock tunnels.
    // Skip building legacy grotto box shells or entrance boulder piles that clutter the passage with mesh trash!
    if (hasCarvedTunnel) {
      renderCarvedTunnelNodes(cave, mats, crystalMat);
      continue;
    }

    // X-Ray see-through interior overlay for standard non-tunnel grotto
    const grottoXRayG = new THREE.Group();
      const grottoDomeGeo = new THREE.SphereGeometry(1.65 * Math.max(cw, cd), 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.52);
      const grottoXDome = new THREE.Mesh(grottoDomeGeo, xRaySafeDomeMat);
      grottoXDome.position.set(0, 0.1, -0.95 * cd);
      grottoXDome.scale.set(cw / Math.max(cw, cd), (1.8 * eh) / Math.max(1, 1.65 * Math.max(cw, cd)), cd / Math.max(cw, cd));
      const grottoXWire = new THREE.Mesh(grottoDomeGeo, xRaySafeWireMat);
      grottoXWire.position.copy(grottoXDome.position);
      grottoXWire.scale.copy(grottoXDome.scale);
      const grottoXFloor = new THREE.Mesh(new THREE.CircleGeometry(1.45 * Math.min(cw, cd), 20), xRayFloorDiscMat);
      grottoXFloor.rotation.x = -Math.PI / 2;
      grottoXFloor.position.set(0, 0.09, -0.9 * cd);
      grottoXRayG.add(grottoXDome, grottoXWire, grottoXFloor);
      registerXRayOverlay(grottoXRayG);
      g.add(grottoXRayG);

    // 1. Continuous Sculpted Bedrock Chamber Shell & Flared Entrance Collar behind the grotto boulders
    // Ensures 100% solid rock backing with zero gaps between boulders or terrain triangles!
    const grottoShell = buildSculptedCavernChamberGeometry(
      {
        xMin: -1.85 * Math.max(ew, cw),
        xMax: 1.85 * Math.max(ew, cw),
        zMin: -2.15 * cd,
        zMax: 0.45 * cd,
        floorStartY: 0,
        floorEndY: -0.05,
        ceilingStartY: 2.95 * eh,
        ceilingEndY: 2.65 * eh,
        rampAxis: 'z',
        openSouth: true,
        openNorth: hasCarvedTunnel,
        southPortalHalfW: 1.32 * ew,
        southPortalHeight: 2.45 * eh,
      },
      { zSteps: 7, archSegs: 12, seed: 47, sculptAmp: 0.28 }
    );
    const grottoWallMesh = new THREE.Mesh(grottoShell.shellGeo, mats.dark);
    grottoWallMesh.castShadow = true;
    grottoWallMesh.receiveShadow = true;
    g.add(grottoWallMesh);
    if (!hasCarvedTunnel) {
      const grottoFloorMesh = new THREE.Mesh(grottoShell.floorGeo, mats.dark);
      grottoFloorMesh.receiveShadow = true;
      grottoFloorMesh.userData.isGround = true;
      g.add(grottoFloorMesh);
    } else {
      grottoShell.floorGeo.dispose();
    }

    // 2. Superellipsoid Interlocking Chiseled Portal Boulders + Automatic Rock/Moss/Root Seam Fillets
    const pillarGeo = createChiseledCavernRockGeometry(1.48, 1.04, 1.0, 1.04, 31, 2);
    const leftP = new THREE.Mesh(pillarGeo, mats.stone);
    leftP.scale.set(1.15 + archSharp * 0.2, 1.95 * eh, 1.65 * cd);
    leftP.position.set(-1.58 * ew, 1.1 * eh, 0);
    leftP.castShadow = true;
    leftP.receiveShadow = true;

    const rightP = new THREE.Mesh(pillarGeo, mats.stone);
    rightP.scale.set(1.15 + archSharp * 0.2, 1.95 * eh, 1.65 * cd);
    rightP.position.set(1.58 * ew, 1.1 * eh, 0);
    rightP.castShadow = true;
    rightP.receiveShadow = true;

    const arch = new THREE.Mesh(createChiseledCavernRockGeometry(1.9, 1.06, 0.96, 1.04, 41, 2), mats.stone);
    arch.scale.set(1.88 * ew, (0.76 + archSharp * 0.35) * eh, 1.72 * cd);
    arch.position.set(0, 2.68 * eh, -0.18 * cd);
    arch.castShadow = true;

    const sideWallL = new THREE.Mesh(pillarGeo, mats.dark);
    sideWallL.scale.set(0.95, 1.65 * eh, 1.95 * cd);
    sideWallL.position.set(-1.68 * cw, 1.2 * eh, -1.15 * cd);
    const sideWallR = sideWallL.clone();
    sideWallR.position.x = 1.68 * cw;

    const mossCap = new THREE.Mesh(createFacetedRockGeometry(1.5, 1.0, 1.0, 1.0, 67), mossMat);
    mossCap.scale.set(1.55 * ew, 0.4, 1.38 * cd);
    mossCap.position.set(0, 3.22 * eh, -0.15 * cd);

    g.add(leftP, rightP, arch, sideWallL, sideWallR, mossCap);
    const grottoBoulders: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [
      { x: leftP.position.x, y: leftP.position.y, z: leftP.position.z, sx: leftP.scale.x * 1.35, sy: leftP.scale.y * 1.35, sz: leftP.scale.z * 1.35 },
      { x: rightP.position.x, y: rightP.position.y, z: rightP.position.z, sx: rightP.scale.x * 1.35, sy: rightP.scale.y * 1.35, sz: rightP.scale.z * 1.35 },
      { x: arch.position.x, y: arch.position.y, z: arch.position.z, sx: arch.scale.x * 1.6, sy: arch.scale.y * 1.6, sz: arch.scale.z * 1.6 },
      { x: sideWallL.position.x, y: sideWallL.position.y, z: sideWallL.position.z, sx: sideWallL.scale.x * 1.35, sy: sideWallL.scale.y * 1.35, sz: sideWallL.scale.z * 1.35 },
      { x: sideWallR.position.x, y: sideWallR.position.y, z: sideWallR.position.z, sx: sideWallR.scale.x * 1.35, sy: sideWallR.scale.y * 1.35, sz: sideWallR.scale.z * 1.35 },
    ];
    if (!hasCarvedTunnel) {
      const backWall = new THREE.Mesh(createChiseledCavernRockGeometry(1.8, 1.05, 1.0, 1.02, 53, 2), mats.dark);
      backWall.scale.set(1.65 * cw, 1.72 * eh, 1.1 * cd);
      backWall.position.set(0, 1.35 * eh, -1.85 * cd);
      backWall.castShadow = false;
      g.add(backWall);
      grottoBoulders.push({
        x: backWall.position.x,
        y: backWall.position.y,
        z: backWall.position.z,
        sx: backWall.scale.x * 1.5,
        sy: backWall.scale.y * 1.5,
        sz: backWall.scale.z * 1.5,
      });
    }
    sealBoulderClusterSeams(g, grottoBoulders, pillarGeo, mats.stone, mossMat, mossBrightMat);

    // Multi-Surface Floor Moss Patches
    const mossDensity = cave.mossDensity ?? 0.65;
    if (mossDensity > 0.08) {
      const mossPadCount = Math.max(1, Math.round(mossDensity * 4));
      for (let mi = 0; mi < mossPadCount; mi++) {
        const mPad = new THREE.Mesh(pillarGeo, mi % 2 === 0 ? mossMat : mossBrightMat);
        mPad.position.set(
          ((mi % 2 === 0 ? -1 : 1) * 0.65 + (mi - 1.5) * 0.25) * cw,
          0.08 + mi * 0.004,
          -0.35 - mi * 0.38 * cd
        );
        mPad.scale.set(0.55 * cw, 0.08, 0.45 * cd);
        g.add(mPad);
      }
    }

    // Organic Multi-Surface Reflective Puddles
    const puddleDensity = cave.puddleDensity ?? 0.45;
    if (puddleDensity > 0.08) {
      const puddleGroup = buildOrganicPuddleMeshGroup(
        (0.55 + puddleDensity * 0.65) * Math.min(cw, cd),
        89,
        0,
        0.065,
        -0.82 * cd
      );
      g.add(puddleGroup);
    }

    // Multi-Surface Subterranean Grass Tufts
    const grassDensity = cave.grassDensity ?? 0.25;
    if (grassDensity > 0.08) {
      const gCount = Math.max(2, Math.round(grassDensity * 6));
      for (let gi = 0; gi < gCount; gi++) {
        const gx = (((gi * 31) % 10) / 10 - 0.5) * 1.8 * cw;
        const gz = -0.25 - (gi / gCount) * 1.35 * cd;
        spawnCaveGrassTuft(g, gx, 0.03, gz, 0.85, gi);
      }
    }

    // Sculpted Travertine Stalactites
    const stalCount = Math.round((cave.stalactiteDensity ?? 0.65) * 6);
    if (stalCount > 0) {
      const stGeo = createDripstoneGeometry(0.17, 0.82, 8, 59);
      for (let i = 0; i < stalCount; i++) {
        const st = new THREE.Mesh(stGeo, mats.dark);
        const rx = (((i * 37) % 10) / 10 - 0.5) * 1.9 * cw;
        const rz = -0.35 - ((i + 1) / (stalCount + 1)) * 1.45 * cd;
        st.position.set(rx, 2.58 * eh, rz);
        st.rotation.set(Math.PI, i * 0.9, 0);
        st.scale.setScalar(0.75 + (i % 3) * 0.25);
        g.add(st);
      }
    }

    // Sculpted Travertine Stalagmites
    const stagCount = Math.round((cave.stalagmiteDensity ?? 0.5) * 5);
    if (stagCount > 0) {
      const smGeo = createDripstoneGeometry(0.21, 0.95, 8, 73);
      for (let i = 0; i < stagCount; i++) {
        const sm = new THREE.Mesh(smGeo, mats.dark);
        const side = i % 2 === 0 ? -1 : 1;
        sm.position.set(side * (0.9 + (i % 2) * 0.4) * cw, 0.0, -0.4 - i * 0.28 * cd);
        sm.rotation.y = i * 1.1;
        sm.scale.setScalar(0.75 + (i % 3) * 0.22);
        g.add(sm);
      }
    }

    // Glowing Hexagonal Quartz Clusters
    const cryCount = Math.max(0, Math.round((cave.crystalDensity ?? 0.5) * 5));
    if (cryCount > 0) {
      const grottoCrystalGeo = createHexCrystalClusterGeometry(0.62);
      for (let i = 0; i < cryCount; i++) {
        const crystal = new THREE.Mesh(grottoCrystalGeo, crystalMat);
        crystal.position.set(
          (((i * 29) % 10) / 10 - 0.5) * 1.4 * cw,
          0.0,
          -0.55 - (i / Math.max(1, cryCount)) * 1.15 * cd
        );
        crystal.scale.setScalar(0.85 + (i % 2) * 0.22);
        crystal.rotation.set((i % 3) * 0.14, i * 0.8, 0.12);
        g.add(crystal);
      }
    }

    // Ceiling Drips -> Puddle below
    if (cave.hasCeilingDrips !== false && (cave.dripRate ?? 0.6) > 0.05) {
      const dripCount = Math.max(1, Math.round((cave.dripRate ?? 0.6) * 3));
      for (let di = 0; di < dripCount; di++) {
        const lx = ((di - (dripCount - 1) * 0.5) * 0.55) * cw;
        const lz = (-0.55 - di * 0.35) * cd;
        spawnCeilingDrip(
          g,
          lx,
          2.2 * eh,
          0.03,
          lz,
          cave.x + lx,
          cave.z + lz,
          cave.dripRate ?? 0.6,
          di * 1.9
        );
      }
    }

    // Upside-Down Hanging Bats with Scare & Fly-Away Rule
    if (cave.hasHangingBats !== false && (cave.batCount ?? 5) > 0) {
      const batCount = Math.min(8, Math.max(1, cave.batCount ?? 5));
      for (let bi = 0; bi < batCount; bi++) {
        const lx = (((bi * 41) % 9) / 9 - 0.5) * 1.5 * cw;
        const lz = (-0.45 - (bi / batCount) * 1.1) * cd;
        const hangY = 2.22 * eh;
        spawnHangingBat(
          g,
          cave.id,
          lx,
          hangY,
          lz,
          cave.x + lx * cave.scale,
          y + hangY * cave.scale,
          cave.z + lz * cave.scale,
          cave.batScareRadius ?? 6.5,
          bi * 1.55
        );
      }
    }

    // Wall Torches inside Grotto
    const torchCount = Math.max(0, cave.torchCount ?? 2);
    for (let ti = 0; ti < Math.min(4, torchCount); ti++) {
      const side = ti % 2 === 0 ? -1 : 1;
      const tz = -0.35 - Math.floor(ti / 2) * 0.85 * cd;
      addWallTorch(
        g,
        side * 1.28 * ew,
        1.45 * eh,
        tz,
        -side,
        0,
        flameMeshes,
        torchLights,
        ti < 2,
        ti * 2.1
      );
    }

    // Optional Interior Spring / Creek
    if (cave.hasSpring) {
      attachInteriorSpring(g, 0, -0.75 * cd, 1.8 * cw, 2.2 * cd, cave.springFlow ?? 0.75);
    }

    mergeStaticCaveSubtree(g, cave.id);
    tagCaveId(g, cave.id);
    group.add(g);
  }

  return group;
}

export function updateCaveInteractiveAnimations(
  handles: CaveInteractiveHandles | undefined,
  elapsedTime: number,
  playerWorldPos?: [number, number, number] | null,
  forceScareCaveId?: string | null
): void {
  if (!handles) return;

  // 1. Animate falling ceiling water drips & expanding puddle splash rings
  for (let i = 0; i < handles.drips.length; i++) {
    const d = handles.drips[i];
    const cycle = (elapsedTime * d.speed + d.phase) % 1;
    if (cycle < 0.72) {
      // Falling droplet accelerating under gravity
      const t = cycle / 0.72;
      const gravT = t * t;
      d.dropMesh.visible = true;
      d.dropMesh.position.y = THREE.MathUtils.lerp(d.startY, d.endY, gravT);
      d.rippleMesh.visible = false;
    } else {
      // Puddle impact -> expanding concentric ripple ring
      const rt = (cycle - 0.72) / 0.28;
      d.dropMesh.visible = false;
      d.rippleMesh.visible = true;
      const rippleScale = 0.35 + rt * 2.35;
      d.rippleMesh.scale.set(rippleScale, rippleScale, 1);
      const rMat = d.rippleMesh.material as THREE.MeshBasicMaterial;
      if (rMat) {
        rMat.opacity = Math.max(0, (1 - rt) * 0.82);
      }
    }
  }

  // 2. Animate upside-down hanging bats & proximity scare-and-fly-away rule
  for (let i = 0; i < handles.bats.length; i++) {
    const b = handles.bats[i];
    let shouldScare = Boolean(forceScareCaveId && (forceScareCaveId === 'all' || forceScareCaveId === b.caveId));
    if (!shouldScare && playerWorldPos) {
      const dx = playerWorldPos[0] - b.roostWorldPos[0];
      const dy = playerWorldPos[1] - b.roostWorldPos[1];
      const dz = playerWorldPos[2] - b.roostWorldPos[2];
      const dist = Math.hypot(dx, dy * 0.55, dz);
      if (dist <= b.scareRadius) {
        shouldScare = true;
      }
    }

    if (b.state === 'hanging') {
      if (shouldScare) {
        b.state = 'flying';
        b.scareTime = elapsedTime;
      } else {
        // Hanging upside down with wrapped 2-joint cloak wings & gentle breathing sway
        const breath = Math.sin(elapsedTime * 2.1 + b.phase);
        const twitch = Math.pow(Math.max(0, Math.sin(elapsedTime * 0.75 + b.phase * 2.3)), 14);
        b.group.position.set(b.roostPos[0], b.roostPos[1], b.roostPos[2]);
        b.group.rotation.set(
          breath * 0.045,
          b.phase + twitch * 0.16,
          Math.PI + Math.cos(elapsedTime * 1.45 + b.phase) * 0.045
        );
        const foldBreath = breath * 0.035;
        b.leftWing.rotation.set(0.14, 1.02 + foldBreath, 0.26);
        b.rightWing.rotation.set(0.14, -(1.02 + foldBreath), -0.26);
        if (b.leftWingOuter && b.rightWingOuter) {
          b.leftWingOuter.rotation.set(0.06, 1.18 - foldBreath * 0.5, -0.18);
          b.rightWingOuter.rotation.set(0.06, -(1.18 - foldBreath * 0.5), 0.18);
        }
      }
    } else {
      const flightElapsed = elapsedTime - b.scareTime;
      const flightDuration = 5.4;
      if (flightElapsed >= flightDuration && !shouldScare) {
        b.state = 'hanging';
      } else {
        // Smooth takeoff unfurl and gentle return-to-roost fold
        const takeoffRaw = Math.min(1, flightElapsed / 0.45);
        const takeoffBlend = takeoffRaw * takeoffRaw * (3 - 2 * takeoffRaw);
        const loopT = Math.min(1, flightElapsed / flightDuration);
        const returnRaw = loopT > 0.76 && !shouldScare ? (loopT - 0.76) / 0.24 : 0;
        const returnBlend = returnRaw * returnRaw * (3 - 2 * returnRaw);
        const flyBlend = takeoffBlend * (1 - returnBlend);

        // Two-joint fluid bat wingbeat: outer wing whips with aerodynamic phase lag behind inner arm
        const beatPhase = elapsedTime * 16.5 + b.phase;
        const innerFlap = Math.sin(beatPhase) * 0.78 - 0.06;
        const outerFlap = Math.sin(beatPhase - 0.85) * 0.58 - 0.1;
        const wingSweep = Math.cos(beatPhase) * 0.22;
        const wingPitch = Math.cos(beatPhase) * 0.16;

        b.leftWing.rotation.set(
          THREE.MathUtils.lerp(0.14, wingPitch, flyBlend),
          THREE.MathUtils.lerp(1.02, 0.1 + wingSweep, flyBlend),
          THREE.MathUtils.lerp(0.26, innerFlap, flyBlend)
        );
        b.rightWing.rotation.set(
          THREE.MathUtils.lerp(0.14, wingPitch, flyBlend),
          THREE.MathUtils.lerp(-1.02, -(0.1 + wingSweep), flyBlend),
          THREE.MathUtils.lerp(-0.26, -innerFlap, flyBlend)
        );
        if (b.leftWingOuter && b.rightWingOuter) {
          const outerFlexY = Math.max(0, -Math.sin(beatPhase - 0.65)) * 0.34;
          b.leftWingOuter.rotation.set(
            THREE.MathUtils.lerp(0.06, -wingPitch * 0.5, flyBlend),
            THREE.MathUtils.lerp(1.18, outerFlexY, flyBlend),
            THREE.MathUtils.lerp(-0.18, outerFlap, flyBlend)
          );
          b.rightWingOuter.rotation.set(
            THREE.MathUtils.lerp(0.06, -wingPitch * 0.5, flyBlend),
            THREE.MathUtils.lerp(-1.18, -outerFlexY, flyBlend),
            THREE.MathUtils.lerp(0.18, -outerFlap, flyBlend)
          );
        }

        const dirSign = (i & 1) === 0 ? 1 : -1;
        const orbitSpeed = (2.25 + (i % 3) * 0.22) * dirSign;
        const orbitAngle = flightElapsed * orbitSpeed + b.phase;
        const swoopRadiusX = (1.55 + (i % 3) * 0.42) * flyBlend;
        const swoopRadiusZ = (1.35 + ((i + 1) % 3) * 0.38) * flyBlend;
        const flyX = b.roostPos[0] + Math.cos(orbitAngle) * swoopRadiusX;
        const flyZ = b.roostPos[2] + Math.sin(orbitAngle) * swoopRadiusZ;
        const beatLift = -Math.sin(beatPhase) * 0.065 * flyBlend;
        const dropDip = (0.75 + Math.sin(flightElapsed * 1.9 + b.phase) * 0.38) * flyBlend;
        const flyY = b.roostPos[1] - dropDip + beatLift;

        // Compute true forward heading tangent so the bat flies head-first & banks into its swoop
        const velX = -Math.sin(orbitAngle) * orbitSpeed * Math.max(0.25, swoopRadiusX);
        const velZ = Math.cos(orbitAngle) * orbitSpeed * Math.max(0.25, swoopRadiusZ);
        const headingYaw = Math.atan2(velX, velZ);
        const bankRoll = -dirSign * 0.32 * flyBlend;

        b.group.position.set(flyX, flyY, flyZ);
        b.group.rotation.set(
          (0.56 + Math.sin(beatPhase) * 0.08) * flyBlend,
          headingYaw,
          THREE.MathUtils.lerp(Math.PI, bankRoll, flyBlend)
        );
      }
    }
  }
}

