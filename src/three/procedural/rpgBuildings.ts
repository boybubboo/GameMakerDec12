import * as THREE from 'three';
import type {
  LevelEntity,
} from '../../types/maker';
import {
  getTerrainTextureAtlas,
} from '../rendering/proceduralTextures';
import {
  createOrganicTrunkGeometry,
  createSculptedCanopyLobeGeometry,
} from '../foliage/treeGeometry';
import {
  getWalkInBuildingSpec,
  isRopeBridgeEntity,
  isStoneArchBridgeEntity,
  type WalkInBuildingSpec,
} from '../../utils/terrain';
import {
  createSoftVolumetricLightPoolMesh,
  createStylizedLanternHaloMesh,
} from '../rendering/stylizedVfxMaterials';
import { instantiateHumanoidMiniFigure } from '../characters/floatingIslandHumanoidCast';
import type { CustomModelInstance } from '../rendering/gltfAssetManager';
import {
  polygonizeSdfToGeometry,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from '../world/sdfMarchingCubes';
import { isIOSDevice } from '../rendering/webglUtils';
import {
  getStorybookRoofPalette,
  getStorybookTextures,
} from '../architecture/storybookTextures';
import {
  attachStorybookPerimeterLife,
  buildStorybookWatchtowerMesh,
  buildStylizedChimneySmokePuffs,
  type StorybookClothSwayHandle,
  type StorybookSmokePuffHandle,
} from '../architecture/storybookBuildingDetails';
import { buildStorybookCastleMesh } from './storybookCastle';

export function buildRpgRewardCardsShrineMesh(entity: LevelEntity): THREE.Group {
  const root = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#5A626A', roughness: 0.88 });
  const mossMat = new THREE.MeshStandardMaterial({ color: '#3E6B3C', roughness: 0.9 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.25, metalness: 0.85 });

  // Organic stepped octagonal stone pedestal
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.74, 0.22, 8), stoneMat);
  base1.position.y = 0.11;
  base1.castShadow = true;
  base1.receiveShadow = true;
  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.38, 7), stoneMat);
  base2.position.y = 0.4;
  base2.rotation.y = 0.35;
  base2.castShadow = true;
  const mossCap = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.48, 0.08, 7), mossMat);
  mossCap.position.y = 0.6;
  root.add(base1, base2, mossCap);

  // 3 colorful fanned-out reward cards hovering above the shrine
  const cardPivot = new THREE.Group();
  cardPivot.position.set(0, 1.28, 0);
  cardPivot.userData.floatSpin = true;

  const cardSpecs = [
    { color: '#EF4444', border: '#F59E0B', x: -0.36, y: -0.04, z: 0.03, rotZ: 0.28, rotY: 0.18 },
    { color: '#8B5CF6', border: '#FDE047', x: 0, y: 0.06, z: 0.08, rotZ: 0, rotY: 0 },
    { color: '#10B981', border: '#F59E0B', x: 0.36, y: -0.04, z: 0.03, rotZ: -0.28, rotY: -0.18 },
  ];

  for (const spec of cardSpecs) {
    const cardGroup = new THREE.Group();
    cardGroup.position.set(spec.x, spec.y, spec.z);
    cardGroup.rotation.set(0, spec.rotY, spec.rotZ);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.62, 0.04),
      new THREE.MeshStandardMaterial({ color: spec.border, roughness: 0.28, metalness: 0.8 })
    );
    frame.castShadow = true;
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 0.54, 0.05),
      new THREE.MeshStandardMaterial({
        color: spec.color,
        emissive: spec.color,
        emissiveIntensity: 0.45,
        roughness: 0.3,
      })
    );
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), goldMat);
    emblem.position.z = 0.035;
    cardGroup.add(frame, face, emblem);
    cardPivot.add(cardGroup);
  }

  root.add(cardPivot);
  root.userData.isRpgCardShrine = true;
  root.userData.entityTint = entity.styleTint;
  return root;
}

export function buildMiniVillagerFigure(options: {
  tunicColor: string;
  hairColor: string;
  skinColor?: string;
  seated?: boolean;
  apronColor?: string;
  hatColor?: string;
  profileKeyOrSeed?: string;
  customAssets?: import('../../types/maker').CustomAssetMeta[];
}): {
  root: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  torso: THREE.Group;
  rightHandBone?: THREE.Object3D | null;
  leftHandBone?: THREE.Object3D | null;
  customInst?: CustomModelInstance;
} {
  const fig = instantiateHumanoidMiniFigure({
    profileKeyOrSeed:
      options.profileKeyOrSeed ??
      (options.seated ? 'patron_0' : options.apronColor ? 'rpg_bartender' : 'pippin'),
    customAssets: options.customAssets,
    tunicColor: options.tunicColor,
    hairColor: options.hairColor,
    skinColor: options.skinColor,
    apronColor: options.apronColor,
    hatColor: options.hatColor,
    seated: options.seated,
    resolution: 26,
  });
  return {
    root: fig.root,
    head: fig.head,
    armL: fig.armL,
    armR: fig.armR,
    torso: fig.torso,
    rightHandBone: fig.rightHandBone,
    leftHandBone: fig.leftHandBone,
    customInst: fig.customInst,
  };
}

// ============================================================================
// Procedural Hand-Hewn Medieval Architectural Geometry Generators
// (Organic timbers, curved corbels, weathered lime plaster, storybook swept roofs, carved signage)
// ============================================================================

export interface HandHewnTimberOptions {
  bowAmount?: number;
  taper?: number;
  chiselFacets?: number;
  bevelScale?: number;
  seed?: number;
  curveAxis?: 'x' | 'y' | 'z';
  subdivisions?: { w?: number; h?: number; d?: number };
}

/**
 * Creates an organic, hand-hewn timber beam with quadratic camber (sag/bow),
 * adzed chisel facets, natural taper/swelling near joints, and chamfered edges.
 * Replaces sharp, flat CAD box primitives.
 */
export function createHandHewnTimberGeometry(
  width: number,
  height: number,
  depth: number,
  options: HandHewnTimberOptions = {}
): THREE.BufferGeometry {
  const maxDim = Math.max(width, height, depth);
  const axis = options.curveAxis ?? (maxDim === height ? 'y' : maxDim === width ? 'x' : 'z');

  let segW = options.subdivisions?.w ?? Math.max(2, Math.min(6, Math.round(width * 2.5)));
  let segH = options.subdivisions?.h ?? Math.max(2, Math.min(10, Math.round(height * 2.5)));
  let segD = options.subdivisions?.d ?? Math.max(2, Math.min(6, Math.round(depth * 2.5)));

  if (axis === 'y' && segH < 8) segH = 8;
  if (axis === 'x' && segW < 8) segW = 8;
  if (axis === 'z' && segD < 8) segD = 8;

  const geo = new THREE.BoxGeometry(width, height, depth, segW, segH, segD);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const seed = (options.seed ?? 1) * 91.13;
  const bow = options.bowAmount ?? (0.038 + Math.sin(seed) * 0.024);
  const facets = options.chiselFacets ?? 0.016;

  for (let i = 0; i < count; i++) {
    let px = pos.getX(i);
    let py = pos.getY(i);
    let pz = pos.getZ(i);

    let t = 0.5;
    if (axis === 'y') t = py / height + 0.5;
    else if (axis === 'x') t = px / width + 0.5;
    else t = pz / depth + 0.5;
    t = Math.max(0, Math.min(1, t));

    // Quadratic camber: 4 * t * (1 - t) peaks at 1 in middle
    const camber = 4 * t * (1 - t);
    // Swell near timber joints / ends (+14% to -4%)
    const swell = 1 + Math.abs(t - 0.5) * 0.16 - 0.04;

    const facet =
      Math.sin(px * 11.2 + py * 7.4 + pz * 13.1 + seed) * facets +
      Math.cos(px * 5.3 + pz * 9.1 + seed * 1.5) * (facets * 0.65);

    if (axis === 'y') {
      px = px * swell + Math.sin(py * 1.6 + seed) * (bow * camber) + facet;
      pz = pz * swell + Math.cos(py * 1.4 + seed * 1.3) * (bow * 0.75 * camber) + facet * 0.8;
      py += Math.sin(px * 8 + pz * 8 + seed) * (facets * 0.3);
    } else if (axis === 'x') {
      py = py * swell - bow * camber + facet;
      pz = pz * swell + Math.sin(px * 1.5 + seed) * (bow * 0.6 * camber) + facet * 0.7;
      px += Math.cos(py * 8 + pz * 8 + seed) * (facets * 0.3);
    } else {
      py = py * swell - bow * camber + facet;
      px = px * swell + Math.cos(pz * 1.5 + seed) * (bow * 0.6 * camber) + facet * 0.7;
      pz += Math.sin(px * 8 + py * 8 + seed) * (facets * 0.3);
    }

    // Friendly chamfer on sharp 90-degree edges so beams read chunky and storybook-warm
    const bevelKeep = 1 - Math.min(0.28, Math.max(0.04, options.bevelScale ?? 0.15));
    const cx = Math.abs(px) / Math.max(0.001, width * 0.5);
    const cy = Math.abs(py) / Math.max(0.001, height * 0.5);
    const cz = Math.abs(pz) / Math.max(0.001, depth * 0.5);
    if (cx > 0.8 && cz > 0.8) {
      px *= bevelKeep;
      pz *= bevelKeep;
    }
    if (cx > 0.8 && cy > 0.8) {
      px *= bevelKeep;
      py *= bevelKeep;
    }
    if (cy > 0.8 && cz > 0.8) {
      py *= bevelKeep;
      pz *= bevelKeep;
    }

    pos.setXYZ(i, px, py, pz);
  }

  // Vertex colors storing gentle crevice / joint AO (kept bright so caramel wood stays warm!)
  const timberColors: number[] = [];
  for (let i = 0; i < count; i++) {
    let t = 0.5;
    if (axis === 'y') t = pos.getY(i) / height + 0.5;
    else if (axis === 'x') t = pos.getX(i) / width + 0.5;
    else t = pos.getZ(i) / depth + 0.5;
    t = Math.max(0, Math.min(1, t));

    const jointAo = 0.89 + Math.sin(t * Math.PI) * 0.11;
    timberColors.push(jointAo, jointAo * 0.99, jointAo * 0.96);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(timberColors, 3));

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates an organic curved wooden corbel / knee brace supporting jetty overhangs and roof eaves.
 * Based on authentic late-medieval storybook bracket profiles with beveled edges and sweeping concave curve.
 */
export function createCurvedCorbelGeometry(
  armW: number = 0.52,
  armH: number = 0.68,
  thickness: number = 0.16
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(armW, 0);
  shape.lineTo(armW, -0.13);
  shape.bezierCurveTo(
    armW * 0.44, -0.18,
    0.15, -armH * 0.44,
    0.13, -armH
  );
  shape.lineTo(0, -armH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a weathered, hand-troweled lime plaster wall geometry with low-frequency surface waviness
 * and soft settling bulging, removing razor-flat CG planar faces while preserving snug boundary joints.
 * Computes vertex colors encoding height gradient (mossy/earth base) and crevice contact AO.
 */
export function createWeatheredPlasterWallGeometry(
  width: number,
  height: number,
  depth: number,
  options: {
    wobble?: number;
    flareUpper?: boolean;
    seed?: number;
    widthSegs?: number;
    heightSegs?: number;
  } = {}
): THREE.BufferGeometry {
  const wSegs = options.widthSegs ?? Math.max(6, Math.min(16, Math.round(width * 2.2)));
  const hSegs = options.heightSegs ?? Math.max(6, Math.min(12, Math.round(height * 2.0)));
  const geo = new THREE.BoxGeometry(width, height, depth, wSegs, hSegs, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const wobble = options.wobble ?? 0.038;
  const seed = (options.seed ?? 5) * 83.7;

  const halfW = width * 0.5;
  const halfH = height * 0.5;

  for (let i = 0; i < count; i++) {
    let px = pos.getX(i);
    let py = pos.getY(i);
    let pz = pos.getZ(i);

    // Keep perimeter boundary edges relatively snug against timber posts
    const edgeFactorX = 1 - Math.pow(Math.abs(px) / halfW, 4);
    const edgeFactorY = 1 - Math.pow(Math.abs(py) / halfH, 4);
    const edgeMask = Math.max(0, edgeFactorX * edgeFactorY);

    const bump =
      Math.sin(px * 1.5 + py * 2.1 + seed) *
      Math.cos(py * 1.8 + seed * 1.3) *
      wobble * edgeMask;

    pz += bump;

    const settle = Math.sin((py / height + 0.5) * Math.PI) * (wobble * 0.55) * edgeMask;
    if (pz > 0) pz += settle;
    else pz -= settle;

    if (options.flareUpper) {
      const normY = py / height + 0.5;
      if (normY > 0.48) {
        const flare = 1 + (normY - 0.48) * 0.085;
        px *= flare;
        pz *= flare;
      }
    }

    pos.setXYZ(i, px, py, pz);
  }

  // Vertex colors: height gradient (darker/mossy near ground) and crevice contact AO
  const plasterColors: number[] = [];
  for (let i = 0; i < count; i++) {
    const py = pos.getY(i);
    const normH = py / height + 0.5;
    const mossFactor = Math.max(0, 1 - normH * 2.6) * 0.28;
    const creviceAo = 0.84 + Math.sin(normH * Math.PI) * 0.16;
    const r = (1 - mossFactor * 0.3) * creviceAo;
    const g = (1 + mossFactor * 0.15) * creviceAo;
    const b = (1 - mossFactor * 0.4) * creviceAo;
    plasterColors.push(r, g, b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(plasterColors, 3));

  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a storybook swept roof group with concave bell-curved slopes, sagging ridge spine,
 * flared outward eaves, carved bargeboards with scrolled rafter tails, architectural apex finials,
 * exposed rafter tails, under-eave corbels, swept dormer windows, stone chimney with clay pots,
 * and InstancedMesh individualized thick rounded shingles with pitch/yaw jitter and setColorAt variations.
 */
export function createStorybookSweptRoofGroup(options: {
  halfW: number;
  halfD: number;
  peakH: number;
  floorY: number;
  wallH: number;
  roofMat: THREE.Material;
  timberMat: THREE.Material;
  wallMat: THREE.Material;
  stoneMat: THREE.Material;
  darkStoneMat: THREE.Material;
  windowGlassMat: THREE.Material;
  buildingType: string;
  entitySeed?: number;
  tagArchPart: (
    m: THREE.Object3D,
    archPartId: string,
    archPartLabel: string,
    archRole: 'wall' | 'roof' | 'stone' | 'trim' | 'door' | 'sign' | 'floor',
    archExterior: boolean
  ) => void;
}): THREE.Group {
  const roofGroup = new THREE.Group();
  const {
    halfW,
    halfD,
    peakH,
    floorY,
    wallH,
    roofMat,
    timberMat,
    wallMat,
    stoneMat,
    darkStoneMat,
    windowGlassMat,
    buildingType,
    tagArchPart,
  } = options;
  const entitySeed = options.entitySeed ?? 17;
  const isIOS = isIOSDevice();
  const roofPalette = getStorybookRoofPalette(buildingType, entitySeed);

  // Dramatic flared "skirt" eaves bowing wide out at the base like Ghibli / Silke Van Der Smissen rooftops
  const eaveOverhang = 1.18;
  const gableOverhang = 0.72;
  const roofW = halfW + eaveOverhang;
  const roofD = halfD + gableOverhang;
  const roofBaseY = floorY + wallH;

  // Shared concave bell/skirt curve evaluator: steep upper pitch bowing wide & kicking up at the bottom skirt!
  const evalSkirtY = (u: number, normZ: number): number => {
    const ridgeSag = (1 - normZ * normZ) * 0.26;
    const sweep = 1 - Math.pow(Math.max(0, Math.min(1, u)), 0.58);
    let y = (peakH - ridgeSag) * sweep;
    if (u > 0.62) {
      const flareT = (u - 0.62) / 0.38;
      y += Math.pow(flareT, 1.85) * 0.36;
    }
    return y;
  };

  // 1. Dual Swept Concave Skirt Roof Slopes (Left and Right)
  const segU = isIOS ? 12 : 16;
  const segV = isIOS ? 12 : 16;
  const roofThick = 0.22;

  for (const isLeft of [true, false]) {
    const vertices: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];

    for (let layer = 0; layer < 2; layer++) {
      const yOffset = layer === 0 ? 0 : -roofThick;
      for (let iv = 0; iv <= segV; iv++) {
        const v = iv / segV;
        const z = -roofD + v * (roofD * 2);
        const normZ = z / roofD;

        for (let iu = 0; iu <= segU; iu++) {
          const u = iu / segU;
          const x = isLeft ? -u * roofW : u * roofW;
          let y = evalSkirtY(u, normZ);
          y += Math.sin(u * 22 + v * 5) * 0.014 + Math.cos(v * 12) * 0.01;

          vertices.push(x, roofBaseY + y + yOffset, z);
          uvs.push(u, v);
        }
      }
    }

    const rowCount = segU + 1;
    const layerOffset = (segU + 1) * (segV + 1);

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * rowCount + iu;
        const b = a + 1;
        const c = (iv + 1) * rowCount + iu;
        const d = c + 1;
        if (isLeft) {
          indices.push(a, c, b, b, c, d);
        } else {
          indices.push(a, b, c, b, d, c);
        }
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = layerOffset + iv * rowCount + iu;
        const b = a + 1;
        const c = layerOffset + (iv + 1) * rowCount + iu;
        const d = c + 1;
        if (isLeft) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      const topA = iv * rowCount + segU;
      const topB = (iv + 1) * rowCount + segU;
      const botA = layerOffset + topA;
      const botB = layerOffset + topB;
      if (isLeft) {
        indices.push(topA, topB, botA, topB, botB, botA);
      } else {
        indices.push(topA, botA, topB, topB, botA, botB);
      }
    }

    for (let iv = 0; iv < segV; iv++) {
      const topA = iv * rowCount;
      const topB = (iv + 1) * rowCount;
      const botA = layerOffset + topA;
      const botB = layerOffset + topB;
      if (isLeft) {
        indices.push(topA, botA, topB, topB, botA, botB);
      } else {
        indices.push(topA, topB, botA, topB, botA, botB);
      }
    }

    const slopeGeo = new THREE.BufferGeometry();
    slopeGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    slopeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    slopeGeo.setIndex(indices);
    slopeGeo.computeVertexNormals();

    const slopeMesh = new THREE.Mesh(slopeGeo, roofMat);
    slopeMesh.castShadow = true;
    slopeMesh.receiveShadow = true;
    tagArchPart(slopeMesh, 'roofMain', 'Pitched Swept Roof', 'roof', true);
    roofGroup.add(slopeMesh);
  }

  // 1b. Chunky Staggered 3D Clay Roof Tiles (InstancedMesh) following the flared skirt curvature!
  const shingleGeo = new THREE.BoxGeometry(0.56, 0.09, 0.46);
  const shingleRows = isIOS ? 6 : 9;
  const shinglesPerRow = Math.max(5, Math.floor((roofD * 2 - 0.36) / 0.48));
  const totalShingles = 2 * shingleRows * shinglesPerRow;

  const shingleMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.78,
    metalness: 0.04,
  });

  const instancedShingles = new THREE.InstancedMesh(shingleGeo, shingleMat, totalShingles);
  instancedShingles.castShadow = !isIOS;
  instancedShingles.receiveShadow = true;

  const _shingleMat4 = new THREE.Matrix4();
  const _shinglePos = new THREE.Vector3();
  const _shingleRot = new THREE.Euler();
  const _shingleQuat = new THREE.Quaternion();
  const _shingleScale = new THREE.Vector3();
  const _tileColor = new THREE.Color();

  let sInstanceIdx = 0;
  for (const isLeft of [true, false]) {
    for (let r = 0; r < shingleRows; r++) {
      const u = 0.09 + (r / Math.max(1, shingleRows - 1)) * 0.87;
      const eaveMossMix = r >= shingleRows - 2 ? (r === shingleRows - 1 ? 0.56 : 0.24) : 0;

      for (let c = 0; c < shinglesPerRow; c++) {
        const stagger = r % 2 === 0 ? 0 : 0.48;
        const v = Math.min(0.99, (c + stagger) / shinglesPerRow);
        const z = -roofD + 0.34 + v * (roofD * 2 - 0.68);
        const normZ = z / roofD;

        const y0 = evalSkirtY(u, normZ);
        const yPrev = evalSkirtY(Math.max(0.01, u - 0.025), normZ);
        const yNext = evalSkirtY(Math.min(1.0, u + 0.025), normZ);
        const dYdX = (yNext - yPrev) / (0.05 * roofW);
        const slopeAngle = Math.atan(dYdX);
        const x = isLeft ? -u * roofW : u * roofW;

        const seedJitter = (sInstanceIdx + entitySeed * 19) * 13.7;
        const pitchJitter = Math.sin(seedJitter) * 0.045;
        const yawJitter = Math.cos(seedJitter * 0.7) * 0.035;
        const rollJitter = Math.sin(seedJitter * 1.3) * 0.055;
        const scX = 0.92 + Math.sin(seedJitter * 1.7) * 0.12;
        const scY = 0.9 + Math.cos(seedJitter * 2.1) * 0.16;
        const scZ = 0.92 + Math.sin(seedJitter * 1.1) * 0.12;

        _shinglePos.set(x, roofBaseY + y0 + 0.055, z);
        _shingleRot.set(
          pitchJitter,
          yawJitter,
          (isLeft ? -slopeAngle : slopeAngle) + rollJitter
        );
        _shingleQuat.setFromEuler(_shingleRot);
        _shingleScale.set(scX, scY, scZ);

        _shingleMat4.compose(_shinglePos, _shingleQuat, _shingleScale);
        instancedShingles.setMatrixAt(sInstanceIdx, _shingleMat4);

        const baseCol =
          roofPalette.tileColors[(sInstanceIdx * 3 + r * 2 + entitySeed) % roofPalette.tileColors.length];
        _tileColor.copy(baseCol);
        if (eaveMossMix > 0) {
          const mossRand = 0.55 + 0.45 * Math.sin(seedJitter * 2.3);
          _tileColor.lerp(roofPalette.eaveMossTile, eaveMossMix * mossRand);
        }
        instancedShingles.setColorAt(sInstanceIdx, _tileColor);

        sInstanceIdx++;
      }
    }
  }

  if (instancedShingles.instanceColor) {
    instancedShingles.instanceColor.needsUpdate = true;
  }
  instancedShingles.computeBoundingSphere();
  tagArchPart(instancedShingles, 'roofShingles', 'Storybook Roof Shingles', 'roof', true);
  roofGroup.add(instancedShingles);

  // Soft mossy foliage cushions tucked along the lower flared eave skirt
  const eaveMossMat = new THREE.MeshStandardMaterial({ color: '#5F8F3D', roughness: 0.88 });
  const mossCushionGeo = new THREE.DodecahedronGeometry(0.32, 1);
  for (const side of [-1, 1]) {
    for (let m = 0; m < 3; m++) {
      const mz = -roofD * 0.6 + m * (roofD * 0.6);
      const uMoss = 0.78 + (m % 2) * 0.12;
      const cushion = new THREE.Mesh(mossCushionGeo, eaveMossMat);
      cushion.position.set(
        side * uMoss * roofW,
        roofBaseY + evalSkirtY(uMoss, mz / roofD) + 0.1,
        mz
      );
      cushion.scale.set(1.35, 0.42, 1.55);
      cushion.userData.skipArchPick = true;
      roofGroup.add(cushion);
    }
  }

  // 2. Heavy Chunky Beveled Timber Ridge Beam along the top spine
  const ridgeBeamGeo = createHandHewnTimberGeometry(0.32, 0.34, roofD * 2 + 0.52, {
    bowAmount: -0.07,
    bevelScale: 0.17,
    curveAxis: 'z',
    seed: 44 + entitySeed,
  });
  const ridgeBeam = new THREE.Mesh(ridgeBeamGeo, timberMat);
  ridgeBeam.position.set(0, roofBaseY + peakH - 0.02, 0);
  ridgeBeam.castShadow = true;
  tagArchPart(ridgeBeam, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
  roofGroup.add(ridgeBeam);

  // 3. Front and Rear Gables with Swept Half-Timber Pediments & Curved Flared Skirt Bargeboards!
  const buildCurvedBargeboardGeo = (side: -1 | 1): THREE.BufferGeometry => {
    const shape = new THREE.Shape();
    const steps = 14;
    const thick = 0.28;
    // Upper edge from proud upturned gable prow at ridge down to flared upturned skirt tip!
    shape.moveTo(-side * 0.14, peakH + 0.56);
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const x = side * u * (roofW + 0.14);
      const y = evalSkirtY(u, 1.0) + 0.18;
      shape.lineTo(x, y);
    }
    // Lower edge returning back toward apex
    for (let s = steps; s >= 0; s--) {
      const u = s / steps;
      const x = side * u * (roofW + 0.08);
      const y = evalSkirtY(u, 1.0) - thick;
      shape.lineTo(x, y);
    }
    shape.lineTo(-side * 0.14, peakH + 0.12);
    shape.closePath();

    const g = new THREE.ExtrudeGeometry(shape, {
      steps: 1,
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 2,
    });
    g.translate(0, 0, -0.12);
    g.computeVertexNormals();
    return g;
  };
  const leftBargeGeo = buildCurvedBargeboardGeo(-1);
  const rightBargeGeo = buildCurvedBargeboardGeo(1);

  for (const zGable of [-halfD - 0.05, halfD + 0.05]) {
    const isFront = zGable > 0;
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfW, 0);
    const gableSteps = 12;
    for (let s = gableSteps; s >= 0; s--) {
      const uWall = s / gableSteps;
      const uRoof = (uWall * halfW) / roofW;
      gableShape.lineTo(-uWall * halfW, evalSkirtY(uRoof, 0.92));
    }
    for (let s = 1; s <= gableSteps; s++) {
      const uWall = s / gableSteps;
      const uRoof = (uWall * halfW) / roofW;
      gableShape.lineTo(uWall * halfW, evalSkirtY(uRoof, 0.92));
    }
    gableShape.lineTo(halfW, 0);
    gableShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
      steps: 1,
      depth: 0.18,
      bevelEnabled: false,
    });
    gableGeo.translate(0, 0, -0.09);
    const gableMesh = new THREE.Mesh(gableGeo, wallMat);
    gableMesh.position.set(0, roofBaseY, zGable);
    gableMesh.castShadow = true;
    tagArchPart(gableMesh, isFront ? 'frontGable' : 'rearGable', 'Gable Wall', 'wall', true);
    roofGroup.add(gableMesh);

    const trimZ = zGable + (isFront ? 0.11 : -0.11);
    // Chunky beveled king post & collar tie beam across the gable
    const kingPost = new THREE.Mesh(
      createHandHewnTimberGeometry(0.24, peakH + 0.06, 0.2, { curveAxis: 'y', bevelScale: 0.16, seed: 33 }),
      timberMat
    );
    kingPost.position.set(0, roofBaseY + peakH * 0.5, trimZ);
    kingPost.castShadow = true;
    tagArchPart(kingPost, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
    roofGroup.add(kingPost);

    const collarTie = new THREE.Mesh(
      createHandHewnTimberGeometry(halfW * 1.18, 0.2, 0.2, { curveAxis: 'x', bevelScale: 0.16, seed: 39 }),
      timberMat
    );
    collarTie.position.set(0, roofBaseY + peakH * 0.36, trimZ);
    tagArchPart(collarTie, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
    roofGroup.add(collarTie);

    // Friendly angled V-struts framing the plaster gable
    const strutLen = Math.hypot(halfW * 0.44, peakH * 0.42);
    const strutAng = Math.atan2(peakH * 0.42, halfW * 0.44);
    for (const side of [-1, 1]) {
      const strut = new THREE.Mesh(
        createHandHewnTimberGeometry(strutLen, 0.18, 0.18, { curveAxis: 'x', bevelScale: 0.16, seed: 55 + side }),
        timberMat
      );
      strut.position.set(side * halfW * 0.34, roofBaseY + peakH * 0.24, trimZ);
      strut.rotation.z = side * strutAng;
      tagArchPart(strut, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      roofGroup.add(strut);
    }

    // Thick Curved Flared Skirt Bargeboards with Upturned Gable Prows!
    const bargeZ = zGable + (isFront ? gableOverhang : -gableOverhang);
    for (const bg of [leftBargeGeo, rightBargeGeo]) {
      const bboard = new THREE.Mesh(bg, timberMat);
      bboard.position.set(0, roofBaseY, bargeZ);
      bboard.castShadow = true;
      tagArchPart(bboard, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      roofGroup.add(bboard);
    }

    // Under-gable projecting timber purlin beams supporting the deep gable overhang
    for (const side of [-1, 1]) {
      for (const uPurlin of [0.38, 0.72]) {
        const purlin = new THREE.Mesh(
          createHandHewnTimberGeometry(0.22, 0.22, gableOverhang + 0.38, { curveAxis: 'z', bevelScale: 0.16, seed: 71 }),
          timberMat
        );
        purlin.position.set(
          side * uPurlin * roofW,
          roofBaseY + evalSkirtY(uPurlin, 0.96) - 0.22,
          zGable + (isFront ? gableOverhang * 0.5 : -gableOverhang * 0.5)
        );
        tagArchPart(purlin, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
        roofGroup.add(purlin);
      }
    }
  }

  // 4. Chunky Exposed Beveled Wooden Rafters & Curved Knee-Braces underneath the Wide Flared Skirt Eaves!
  const rafterCount = Math.max(5, Math.floor((roofD * 2) / 0.95));
  for (let r = 0; r <= rafterCount; r++) {
    const rz = -roofD + 0.32 + r * ((roofD * 2 - 0.64) / Math.max(1, rafterCount));
    for (const side of [-1, 1]) {
      const rafterTail = new THREE.Mesh(
        createHandHewnTimberGeometry(eaveOverhang * 0.96, 0.17, 0.16, {
          curveAxis: 'x',
          bevelScale: 0.16,
          seed: 80 + r,
        }),
        timberMat
      );
      rafterTail.position.set(side * (halfW + eaveOverhang * 0.46), roofBaseY - 0.04, rz);
      rafterTail.rotation.z = side * 0.12;
      rafterTail.castShadow = !isIOS;
      tagArchPart(rafterTail, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      roofGroup.add(rafterTail);
    }
  }

  const corbelCount = Math.max(3, Math.floor(halfD / 1.45));
  const eaveCorbelGeo = createCurvedCorbelGeometry(0.76, 0.88, 0.2);
  for (let c = 0; c <= corbelCount; c++) {
    const cz = -halfD + 0.65 + c * ((halfD * 2 - 1.3) / Math.max(1, corbelCount));
    for (const side of [-1, 1]) {
      const corbelMesh = new THREE.Mesh(eaveCorbelGeo, timberMat);
      corbelMesh.position.set(side * halfW, roofBaseY - 0.04, cz);
      corbelMesh.rotation.y = side > 0 ? 0 : Math.PI;
      corbelMesh.castShadow = !isIOS;
      tagArchPart(corbelMesh, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      roofGroup.add(corbelMesh);
    }
  }

  // 5. Storybook Stone Chimney with Corbel Cap, Clay Flue Pots & Rising Stylized Smoke Puffs!
  const chimneyH = Math.max(2.95, peakH * 0.88);
  const chX = -halfW * 0.48;
  const chZ = -halfD * 0.44;
  const chimneyGeo = createWeatheredPlasterWallGeometry(1.18, chimneyH, 1.18, { wobble: 0.042, seed: 99 + entitySeed });
  const chimney = new THREE.Mesh(chimneyGeo, stoneMat);
  chimney.position.set(chX, roofBaseY + chimneyH * 0.5, chZ);
  chimney.castShadow = true;
  tagArchPart(chimney, 'chimney', 'Stone Chimney', 'stone', true);

  const chimneyCap = new THREE.Mesh(
    createHandHewnTimberGeometry(1.44, 0.22, 1.44, { bevelScale: 0.14, seed: 102 }),
    darkStoneMat
  );
  chimneyCap.position.set(chX, roofBaseY + chimneyH + 0.1, chZ);
  tagArchPart(chimneyCap, 'chimney', 'Stone Chimney', 'stone', true);

  for (const cpx of [-0.22, 0.22]) {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.17, 0.44, 8),
      new THREE.MeshStandardMaterial({ color: '#B55B41', roughness: 0.78 })
    );
    pot.position.set(chX + cpx, roofBaseY + chimneyH + 0.4, chZ);
    roofGroup.add(pot);
  }
  roofGroup.add(chimney, chimneyCap);

  const smokePuffs = buildStylizedChimneySmokePuffs(
    roofGroup,
    chX,
    roofBaseY + chimneyH + 0.58,
    chZ,
    entitySeed
  );
  roofGroup.userData.chimneySmokePuffs = smokePuffs;

  return roofGroup;
}

/**
 * Creates a hand-carved hanging trade sign with forged iron gallows bracket and drop chains.
 * Tavern: 3D carved wooden beer tankard with overflowing foam head and ear handle.
 * Blacksmith: Carved wooden shield with golden anvil and horseshoe.
 * Cottage: Storybook oval shop board with brass accents.
 */
export function createHandCarvedSignboardMesh(
  buildingType: string,
  floorY: number,
  wallH: number,
  hangZ: number,
  timberMat: THREE.Material,
  ironMat: THREE.Material,
  goldMat: THREE.Material,
  tagArchPart: (
    m: THREE.Object3D,
    archPartId: string,
    archPartLabel: string,
    archRole: 'wall' | 'roof' | 'stone' | 'trim' | 'door' | 'sign' | 'floor',
    archExterior: boolean
  ) => void,
  signSeed = 0
): THREE.Group {
  const signGroup = new THREE.Group();
  const signY = floorY + Math.min(wallH - 0.35, 3.85);
  signGroup.position.set(0, signY, hangZ);

  // 1. Friendly Chunky Beveled Timber Gallows Arm + Curved Knee Brace (reference-image timber bracket!)
  const armLen = 1.55;
  const arm = new THREE.Mesh(
    createHandHewnTimberGeometry(0.18, 0.18, armLen, { curveAxis: 'z', bevelScale: 0.16, seed: 211 + signSeed }),
    timberMat
  );
  arm.position.set(0, 0, armLen * 0.5);
  arm.castShadow = true;

  const brace = new THREE.Mesh(createCurvedCorbelGeometry(0.75, 0.72, 0.16), timberMat);
  brace.position.set(0, -0.06, 0.04);
  brace.rotation.y = -Math.PI / 2;

  const ironCap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.1), ironMat);
  ironCap.position.set(0, 0, armLen);

  signGroup.add(arm, brace, ironCap);

  // 2. Hanging Drop Chains
  const chainDrop = 0.38;
  for (const cz of [armLen * 0.44, armLen * 0.88]) {
    for (let l = 0; l < 3; l++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.012, 6, 8), ironMat);
      link.position.set(0, -0.1 - l * 0.09, cz);
      link.rotation.y = l % 2 === 0 ? 0 : Math.PI / 2;
      signGroup.add(link);
    }
  }

  // 3. Hand-Carved 3D Emblem / Plaque suspended from the chains
  const boardCenterZ = armLen * 0.65;
  const boardCenterY = -chainDrop - 0.42;

  if (buildingType === 'tavern') {
    // 3D Carved Wooden Beer Tankard / Stein with foam head & sturdy handle
    const tankardGroup = new THREE.Group();
    tankardGroup.position.set(0, boardCenterY, boardCenterZ);

    const mugMat = new THREE.MeshStandardMaterial({ color: '#6A3D1E', roughness: 0.78 });
    const foamMat = new THREE.MeshStandardMaterial({ color: '#FFFBEB', roughness: 0.65 });

    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.29, 0.68, 12), mugMat);
    mug.castShadow = true;

    const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.27, 0.045, 12), ironMat);
    band1.position.y = 0.16;
    const band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.29, 0.045, 12), ironMat);
    band2.position.y = -0.16;

    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16, Math.PI * 1.3), mugMat);
    handle.rotation.z = Math.PI * 0.35;
    handle.position.set(0.26, 0, 0);

    const foamCap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), foamMat);
    foamCap.position.y = 0.32;

    const drip1 = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), foamMat);
    drip1.position.set(-0.2, 0.28, 0.12);
    const drip2 = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), foamMat);
    drip2.position.set(0.12, 0.26, -0.2);

    tankardGroup.add(mug, band1, band2, handle, foamCap, drip1, drip2);
    tagArchPart(tankardGroup, 'signBoard', 'Hanging Tavern Sign (Beer Tankard)', 'sign', true);
    signGroup.add(tankardGroup);
  } else if (buildingType === 'blacksmith') {
    // Carved Wooden Shield Plaque with Golden Anvil & Horseshoe
    const plaqueMat = new THREE.MeshStandardMaterial({ color: '#452A18', roughness: 0.82 });
    const plaqueGeo = createHandHewnTimberGeometry(0.12, 0.85, 0.95, { seed: 12 });
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.set(0, boardCenterY, boardCenterZ);
    plaque.castShadow = true;

    for (const side of [-1, 1]) {
      const emblemGroup = new THREE.Group();
      emblemGroup.position.set(side * 0.07, boardCenterY, boardCenterZ);
      emblemGroup.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;

      const shoe = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.04, 8, 14, Math.PI * 1.4), goldMat);
      shoe.rotation.z = Math.PI * 0.3;
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.05), ironMat);
      anvil.position.y = -0.04;
      emblemGroup.add(shoe, anvil);
      signGroup.add(emblemGroup);
    }
    tagArchPart(plaque, 'signBoard', 'Hanging Blacksmith Sign', 'sign', true);
    signGroup.add(plaque);
  } else if (buildingType === 'apothecary') {
    // Apothecary Emblem: Carved Dark Oak Plaque with Glowing Emerald Potion Flask & Golden Crescent Moon
    const plaqueMat = new THREE.MeshStandardMaterial({ color: '#38253E', roughness: 0.82 });
    const plaqueGeo = createHandHewnTimberGeometry(0.12, 0.88, 0.96, { seed: 21 });
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.set(0, boardCenterY, boardCenterZ);
    plaque.castShadow = true;
    const potionGlowMat = new THREE.MeshStandardMaterial({
      color: '#34D399',
      emissive: '#10B981',
      emissiveIntensity: 1.4,
      roughness: 0.25,
    });
    for (const side of [-1, 1]) {
      const emblem = new THREE.Group();
      emblem.position.set(side * 0.075, boardCenterY, boardCenterZ);
      emblem.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const flask = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), potionGlowMat);
      flask.position.y = -0.08;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.18, 8), goldMat);
      neck.position.y = 0.09;
      const crescent = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 6, 14, Math.PI * 1.15), goldMat);
      crescent.rotation.z = Math.PI * 0.45;
      emblem.add(flask, neck, crescent);
      signGroup.add(emblem);
    }
    tagArchPart(plaque, 'signBoard', 'Hanging Apothecary Sign', 'sign', true);
    signGroup.add(plaque);
  } else if (buildingType === 'bakery') {
    // Bakery Emblem: Golden Crusted Loaf & Wheat Sheaf Signboard
    const plaqueMat = new THREE.MeshStandardMaterial({ color: '#6E4223', roughness: 0.8 });
    const plaqueGeo = createHandHewnTimberGeometry(0.12, 0.82, 1.05, { seed: 25 });
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.set(0, boardCenterY, boardCenterZ);
    plaque.castShadow = true;
    const crustMat = new THREE.MeshStandardMaterial({ color: '#E8A84C', roughness: 0.65 });
    for (const side of [-1, 1]) {
      const emblem = new THREE.Group();
      emblem.position.set(side * 0.075, boardCenterY, boardCenterZ);
      emblem.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), crustMat);
      loaf.scale.set(1.35, 0.72, 0.45);
      loaf.position.y = -0.05;
      const wheat = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.024, 6, 16), goldMat);
      emblem.add(loaf, wheat);
      signGroup.add(emblem);
    }
    tagArchPart(plaque, 'signBoard', 'Hanging Bakery Sign', 'sign', true);
    signGroup.add(plaque);
  } else if (buildingType === 'butcher') {
    // Butcher Emblem: Carved Cleaver & Linked Sausages Sign
    const plaqueMat = new THREE.MeshStandardMaterial({ color: '#5A2A24', roughness: 0.82 });
    const plaqueGeo = createHandHewnTimberGeometry(0.12, 0.82, 1.02, { seed: 29 });
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.set(0, boardCenterY, boardCenterZ);
    plaque.castShadow = true;
    const sausageMat = new THREE.MeshStandardMaterial({ color: '#B44332', roughness: 0.52 });
    for (const side of [-1, 1]) {
      const emblem = new THREE.Group();
      emblem.position.set(side * 0.075, boardCenterY, boardCenterZ);
      emblem.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      for (const sx of [-0.14, 0, 0.14]) {
        const link = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.16, 4, 8), sausageMat);
        link.position.set(sx, 0.02, 0);
        link.rotation.z = sx * 1.1;
        emblem.add(link);
      }
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.04), ironMat);
      blade.position.y = -0.16;
      emblem.add(blade);
      signGroup.add(emblem);
    }
    tagArchPart(plaque, 'signBoard', 'Hanging Butcher Sign', 'sign', true);
    signGroup.add(plaque);
  } else if (buildingType === 'greengrocer') {
    // Greengrocer Emblem: Orchard Harvest Apple & Leaf Wreath Sign
    const plaqueMat = new THREE.MeshStandardMaterial({ color: '#3E5730', roughness: 0.82 });
    const plaqueGeo = createHandHewnTimberGeometry(0.12, 0.82, 1.02, { seed: 31 });
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.set(0, boardCenterY, boardCenterZ);
    plaque.castShadow = true;
    const appleMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.45 });
    const pumpkinMat = new THREE.MeshStandardMaterial({ color: '#EA580C', roughness: 0.55 });
    for (const side of [-1, 1]) {
      const emblem = new THREE.Group();
      emblem.position.set(side * 0.075, boardCenterY, boardCenterZ);
      emblem.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const apple = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), appleMat);
      apple.position.set(-0.1, 0.04, 0);
      const pumpkin = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), pumpkinMat);
      pumpkin.scale.set(1.2, 0.85, 0.7);
      pumpkin.position.set(0.11, -0.05, 0);
      emblem.add(apple, pumpkin);
      signGroup.add(emblem);
    }
    tagArchPart(plaque, 'signBoard', 'Hanging Greengrocer Sign', 'sign', true);
    signGroup.add(plaque);
  } else if (signSeed % 2 === 0) {
    // Reference-Image Carved Wooden Cobbler Boot Plaque!
    const boardMat = new THREE.MeshStandardMaterial({ color: '#A36B3D', roughness: 0.78 });
    const bootMat = new THREE.MeshStandardMaterial({ color: '#643A20', roughness: 0.76 });
    const board = new THREE.Mesh(
      createHandHewnTimberGeometry(0.12, 0.96, 0.78, { bevelScale: 0.16, seed: 15 + signSeed }),
      boardMat
    );
    board.position.set(0, boardCenterY, boardCenterZ);
    board.castShadow = true;
    for (const side of [-1, 1]) {
      const bootG = new THREE.Group();
      bootG.position.set(side * 0.075, boardCenterY, boardCenterZ);
      bootG.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.46, 0.06), bootMat);
      shaft.position.set(-0.04, 0.08, 0);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.06), bootMat);
      foot.position.set(0.06, -0.14, 0);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.07), goldMat);
      cuff.position.set(-0.04, 0.3, 0);
      bootG.add(shaft, foot, cuff);
      signGroup.add(bootG);
    }
    tagArchPart(board, 'signBoard', 'Hanging Cobbler Boot Sign', 'sign', true);
    signGroup.add(board);
  } else {
    // Reference-Image Carved Wooden Fish Shop Plaque!
    const boardMat = new THREE.MeshStandardMaterial({ color: '#9E683C', roughness: 0.78 });
    const fishMat = new THREE.MeshStandardMaterial({ color: '#587A88', roughness: 0.7 });
    const board = new THREE.Mesh(
      createHandHewnTimberGeometry(0.12, 0.72, 1.15, { bevelScale: 0.16, seed: 19 + signSeed }),
      boardMat
    );
    board.position.set(0, boardCenterY, boardCenterZ);
    board.castShadow = true;
    for (const side of [-1, 1]) {
      const fishG = new THREE.Group();
      fishG.position.set(side * 0.075, boardCenterY, boardCenterZ);
      fishG.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), fishMat);
      body.scale.set(1.6, 0.72, 0.25);
      body.position.x = -0.06;
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.24, 4), fishMat);
      tail.rotation.z = Math.PI / 2;
      tail.scale.set(1, 1, 0.3);
      tail.position.x = 0.28;
      fishG.add(body, tail);
      signGroup.add(fishG);
    }
    tagArchPart(board, 'signBoard', 'Hanging Fishmonger Sign', 'sign', true);
    signGroup.add(board);
  }

  return signGroup;
}

export function buildWalkInBuildingMesh(entity: LevelEntity, spec: WalkInBuildingSpec): THREE.Group {
  if (spec.buildingType === 'castle') {
    return buildStorybookCastleMesh(entity, spec);
  }
  const root = new THREE.Group();
  // Walk-in building coordinates in spec are scaled by entity.scale in terrain.ts,
  // while Three.js scales the root group by entity.scale automatically. Use unscaled base dimensions here!
  const s = Math.max(0.65, entity.scale ?? 1);
  const halfW = spec.halfW / s;
  const halfD = spec.halfD / s;
  const doorHalfW = spec.doorHalfW / s;
  const floorY = spec.floorOffset;
  const isTwoStory = Boolean(
    spec.hasSecondStory ??
    (spec.buildingType === 'tavern' ||
      spec.buildingType === 'cottage' ||
      spec.buildingType === 'apothecary' ||
      spec.buildingType === 'bakery' ||
      spec.buildingType === 'butcher' ||
      spec.buildingType === 'greengrocer' ||
      spec.buildingType === 'modernBuilding' ||
      spec.buildingType === 'scifiBuilding')
  );
  const wallH = isTwoStory ? Math.max(5.8, spec.wallHeight / s) : (spec.wallHeight / s) * 0.62;
  const secondFloorOffset = spec.secondStoryFloorOffset ? spec.secondStoryFloorOffset / s : 2.8;
  const loftY = floorY + secondFloorOffset;
  const wallT = spec.wallThick / s;

  const isScifi = spec.buildingType === 'scifiBuilding';
  const isModern = spec.buildingType === 'modernBuilding';
  const isTemple = spec.buildingType === 'stoneShrine';
  const isOrganicVillage = !isScifi && !isModern;

  // Deterministic per-building seed for varied roofs, signs, carts & foliage
  let entitySeed = 17;
  const seedKey = `${entity.id}:${entity.name}:${Math.round(entity.position.x)}`;
  for (let i = 0; i < seedKey.length; i++) {
    entitySeed = (entitySeed * 31 + seedKey.charCodeAt(i)) & 0x7fffffff;
  }
  const storybookTex = isOrganicVillage ? getStorybookTextures() : null;
  const roofPalette = isOrganicVillage && !isTemple
    ? getStorybookRoofPalette(spec.buildingType, entitySeed)
    : null;
  const jettyOut = isOrganicVillage && !isTemple && isTwoStory ? 0.44 : 0;
  const upperHalfW = halfW + jettyOut;
  const upperHalfD = halfD + jettyOut;

  const stoneMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#1E293B' : isModern ? '#334155' : '#AEA79A',
    map: storybookTex?.stoneMap ?? null,
    bumpMap: storybookTex?.stoneBump ?? null,
    bumpScale: 0.042,
    roughness: isScifi ? 0.45 : 0.88,
    metalness: isScifi ? 0.55 : 0.04,
    vertexColors: isOrganicVillage,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#0F172A' : '#736E66',
    map: storybookTex?.stoneMap ?? null,
    roughness: 0.88,
  });
  const woodFloorMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#1E293B' : isTemple ? '#57534E' : isModern ? '#855836' : '#855836',
    map: storybookTex?.timberMap ?? null,
    roughness: isModern ? 0.55 : 0.82,
    metalness: isScifi ? 0.45 : 0.04,
  });
  const plankSeamMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#0EA5E9' : isTemple ? '#44403C' : '#56361F',
    emissive: isScifi ? '#0284C7' : '#000000',
    emissiveIntensity: isScifi ? 0.45 : 0,
    roughness: 0.85,
  });
  const defaultWallColor = isScifi
    ? '#334155'
    : isModern
      ? '#F1F5F9'
      : isTemple
        ? '#78716C'
        : spec.buildingType === 'blacksmith'
          ? '#E6DAC6'
          : spec.buildingType === 'apothecary'
            ? '#EFE8DC'
            : spec.buildingType === 'bakery'
              ? '#F9EEDB'
              : spec.buildingType === 'butcher'
                ? '#F3E5D2'
                : spec.buildingType === 'greengrocer'
                  ? '#F6EFE0'
                  : '#F4EBDC';
  const wallMat = new THREE.MeshStandardMaterial({
    color: entity.styleTint ?? defaultWallColor,
    map: storybookTex?.plasterMap ?? null,
    bumpMap: storybookTex?.plasterBump ?? null,
    bumpScale: 0.036,
    roughness: isScifi ? 0.38 : 0.88,
    metalness: isScifi ? 0.42 : 0.02,
    vertexColors: isOrganicVillage,
  });
  // Friendly warm-caramel beveled timber beams (paired with high-value wood grain map so never muddy/black!)
  const timberMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#0F172A' : isModern ? '#1E293B' : '#8D5B34',
    map: storybookTex?.timberMap ?? null,
    bumpMap: storybookTex?.timberBump ?? null,
    bumpScale: 0.03,
    roughness: 0.82,
    vertexColors: isOrganicVillage,
  });
  const furnitureWoodMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#334155' : '#A0693F',
    map: storybookTex?.timberMap ?? null,
    roughness: 0.78,
  });
  const roofColor = isScifi
    ? '#0F172A'
    : isModern
      ? '#1E293B'
      : isTemple
        ? '#57534E'
        : roofPalette?.baseHex ?? '#7D415A';
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofColor,
    map: storybookTex?.roofMap ?? null,
    roughness: 0.8,
  });
  const mossMat = new THREE.MeshStandardMaterial({ color: '#588B38', roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.35, metalness: 0.82 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.32, metalness: 0.72 });
  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#38BDF8' : '#FFD584',
    emissive: isScifi ? '#0EA5E9' : '#FF8F00',
    emissiveIntensity: 1.75,
    roughness: 0.2,
  });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: isScifi ? '#7DD3FC' : '#7999B8',
    emissive: isScifi ? '#0284C7' : '#F59E0B',
    emissiveIntensity: isScifi ? 0.68 : 0.42,
    transparent: true,
    opacity: 0.84,
    roughness: 0.2,
  });

  // Helper to tag paintable architectural sub-meshes consistently
  const tagArchPart = (
    m: THREE.Object3D,
    archPartId: string,
    archPartLabel: string,
    archRole: 'wall' | 'roof' | 'stone' | 'trim' | 'door' | 'sign' | 'floor',
    archExterior: boolean
  ) => {
    m.userData.archPartId = archPartId;
    m.userData.archPartLabel = archPartLabel;
    m.userData.archRole = archRole;
    m.userData.archExterior = archExterior;
  };

  // 1. Irregular Stone Foundation Plinth & Detailed Wooden Plank Floor
  const plinthGeo = isOrganicVillage
    ? createWeatheredPlasterWallGeometry(halfW * 2 + 0.72, Math.max(0.28, floorY + 0.18), halfD * 2 + 0.72, {
        wobble: 0.055,
        seed: 3,
      })
    : new THREE.BoxGeometry(halfW * 2 + 0.6, floorY, halfD * 2 + 0.6, 8, 2, 8);
  plinthGeo.translate(0, floorY * 0.5, 0);
  const plinth = new THREE.Mesh(plinthGeo, stoneMat);
  plinth.position.y = 0;
  plinth.receiveShadow = true;
  tagArchPart(plinth, 'foundation', 'Stone Foundation', 'stone', true);
  root.add(plinth);

  const floorDeck = new THREE.Mesh(
    new THREE.BoxGeometry(halfW * 2 - 0.1, 0.08, halfD * 2 - 0.1, 8, 1, 8),
    woodFloorMat
  );
  floorDeck.position.y = floorY + 0.02;
  floorDeck.receiveShadow = true;
  tagArchPart(floorDeck, 'woodFloor', 'Wood Plank Floor', 'floor', false);
  root.add(floorDeck);

  // Visible wooden plank floor boards & entrance stone threshold
  const plankCount = Math.floor((halfW * 2 - 0.6) / 0.85);
  for (let i = 0; i <= plankCount; i++) {
    const px = -halfW + 0.4 + i * 0.85;
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, halfD * 2 - 0.3), plankSeamMat);
    seam.position.set(px, floorY + 0.055, 0);
    seam.userData.skipArchPick = true;
    root.add(seam);
  }
  const threshold = new THREE.Mesh(
    isOrganicVillage
      ? createHandHewnTimberGeometry(doorHalfW * 2.45, 0.14, 1.42, { seed: 9, bowAmount: 0.02 })
      : new THREE.BoxGeometry(doorHalfW * 2.4, 0.1, 1.35, 4, 1, 2),
    darkStoneMat
  );
  threshold.position.set(0, floorY * 0.65, halfD + 0.32);
  threshold.receiveShadow = true;
  tagArchPart(threshold, 'foundation', 'Stone Foundation', 'stone', true);
  root.add(threshold);

  // Base organic grounding: foundation skirt boulders, grass tufts, and climbing autumn/moss ivy at corners
  if (isOrganicVillage) {
    const bGeo = new THREE.DodecahedronGeometry(0.32, 1);
    const seedBase = Math.round(halfW * 13 + halfD * 7);
    const addFoundationStone = (fx: number, fz: number, idx: number) => {
      const rock = new THREE.Mesh(bGeo, idx % 2 === 0 ? stoneMat : darkStoneMat);
      const sx = 0.75 + ((idx * 37 + seedBase) % 5) * 0.14;
      const sy = 0.48 + ((idx * 19 + seedBase) % 4) * 0.12;
      const sz = 0.72 + ((idx * 23 + seedBase) % 5) * 0.13;
      rock.scale.set(sx, sy, sz);
      rock.position.set(fx, Math.max(0.06, floorY * 0.42), fz);
      rock.rotation.set(0.12 * (idx % 3), idx * 0.85, 0.08 * ((idx + 1) % 3));
      rock.castShadow = true;
      rock.receiveShadow = true;
      tagArchPart(rock, 'foundation', 'Stone Foundation', 'stone', true);
      root.add(rock);
    };
    let sIdx = 0;
    for (let px = -halfW - 0.15; px <= halfW + 0.15; px += 1.05) {
      addFoundationStone(px, -halfD - 0.28, sIdx++);
      if (Math.abs(px) > doorHalfW + 0.55) {
        addFoundationStone(px, halfD + 0.28, sIdx++);
      }
    }
    for (let pz = -halfD + 0.65; pz <= halfD - 0.65; pz += 1.05) {
      addFoundationStone(-halfW - 0.28, pz, sIdx++);
      addFoundationStone(halfW + 0.28, pz, sIdx++);
    }
    // Wider chamfered stone plinth skirt band anchoring the ground floor
    const stoneSkirtH = 0.88;
    const skirtBack = new THREE.Mesh(
      createWeatheredPlasterWallGeometry(halfW * 2 + 0.42, stoneSkirtH, 0.28, { wobble: 0.03, seed: 12 }),
      stoneMat
    );
    skirtBack.position.set(0, floorY + stoneSkirtH * 0.5, -halfD - 0.1);
    skirtBack.receiveShadow = true;
    tagArchPart(skirtBack, 'foundation', 'Stone Foundation', 'stone', true);
    root.add(skirtBack);
    for (const side of [-1, 1]) {
      const skirtSide = new THREE.Mesh(
        createWeatheredPlasterWallGeometry(0.28, stoneSkirtH, halfD * 2 + 0.42, { wobble: 0.03, seed: 14 + side }),
        stoneMat
      );
      skirtSide.position.set(side * (halfW + 0.1), floorY + stoneSkirtH * 0.5, 0);
      skirtSide.receiveShadow = true;
      tagArchPart(skirtSide, 'foundation', 'Stone Foundation', 'stone', true);
      root.add(skirtSide);
    }
  }

  // 2. Perimeter Walls with Front Doorway Gap & Framed Windows (hand-hewn plaster with upper-story taper/flare)
  const wallWobble = isOrganicVillage ? 0.052 : 0.01;
  const backWallGeo = isOrganicVillage
    ? createWeatheredPlasterWallGeometry(halfW * 2, wallH, wallT, {
        wobble: wallWobble,
        flareUpper: isTwoStory,
        seed: 11,
      })
    : new THREE.BoxGeometry(halfW * 2, wallH, wallT, 10, 6, 1);
  backWallGeo.translate(0, wallH * 0.5, 0);
  const backWall = new THREE.Mesh(backWallGeo, wallMat);
  backWall.position.set(0, floorY, -halfD);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  tagArchPart(backWall, 'backWall', 'Back Wall', 'wall', true);

  const leftWallGeo = isOrganicVillage
    ? createWeatheredPlasterWallGeometry(wallT, wallH, halfD * 2, {
        wobble: wallWobble,
        flareUpper: isTwoStory,
        seed: 22,
      })
    : new THREE.BoxGeometry(wallT, wallH, halfD * 2, 1, 6, 10);
  leftWallGeo.translate(0, wallH * 0.5, 0);
  const leftWall = new THREE.Mesh(leftWallGeo, wallMat);
  leftWall.position.set(-halfW, floorY, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  tagArchPart(leftWall, 'leftWall', 'Left Wall', 'wall', true);

  const rightWallGeo = isOrganicVillage
    ? createWeatheredPlasterWallGeometry(wallT, wallH, halfD * 2, {
        wobble: wallWobble,
        flareUpper: isTwoStory,
        seed: 33,
      })
    : new THREE.BoxGeometry(wallT, wallH, halfD * 2, 1, 6, 10);
  rightWallGeo.translate(0, wallH * 0.5, 0);
  const rightWall = new THREE.Mesh(rightWallGeo, wallMat);
  rightWall.position.set(halfW, floorY, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  tagArchPart(rightWall, 'rightWall', 'Right Wall', 'wall', true);

  const frontSegW = Math.max(0.6, halfW - doorHalfW);
  const frontSegCenter = doorHalfW + frontSegW * 0.5;
  const frontLeftWallGeo = isOrganicVillage
    ? createWeatheredPlasterWallGeometry(frontSegW, wallH, wallT, {
        wobble: wallWobble,
        flareUpper: isTwoStory,
        seed: 44,
      })
    : new THREE.BoxGeometry(frontSegW, wallH, wallT, 5, 6, 1);
  frontLeftWallGeo.translate(0, wallH * 0.5, 0);
  const frontLeftWall = new THREE.Mesh(frontLeftWallGeo, wallMat);
  frontLeftWall.position.set(-frontSegCenter, floorY, halfD);
  frontLeftWall.castShadow = true;
  frontLeftWall.receiveShadow = true;
  tagArchPart(frontLeftWall, 'frontLeftWall', 'Front Left Wall', 'wall', true);

  const frontRightWallGeo = isOrganicVillage
    ? createWeatheredPlasterWallGeometry(frontSegW, wallH, wallT, {
        wobble: wallWobble,
        flareUpper: isTwoStory,
        seed: 55,
      })
    : new THREE.BoxGeometry(frontSegW, wallH, wallT, 5, 6, 1);
  frontRightWallGeo.translate(0, wallH * 0.5, 0);
  const frontRightWall = new THREE.Mesh(frontRightWallGeo, wallMat);
  frontRightWall.position.set(frontSegCenter, floorY, halfD);
  frontRightWall.castShadow = true;
  frontRightWall.receiveShadow = true;
  tagArchPart(frontRightWall, 'frontRightWall', 'Front Right Wall', 'wall', true);

  // Doorway header beam & plaster above front entrance
  const doorH = Math.min(wallH - 0.55, 2.55);
  const doorHeaderH = Math.max(0.35, wallH - doorH);
  const doorHeaderGeo = isOrganicVillage
    ? createHandHewnTimberGeometry(doorHalfW * 2 + 0.24, doorHeaderH, wallT + 0.08, {
        curveAxis: 'x',
        bowAmount: 0.03,
        seed: 61,
      })
    : new THREE.BoxGeometry(doorHalfW * 2 + 0.2, doorHeaderH, wallT + 0.06, 4, 2, 1);
  const doorHeader = new THREE.Mesh(doorHeaderGeo, timberMat);
  doorHeader.position.set(0, floorY + doorH + doorHeaderH * 0.5, halfD);
  tagArchPart(doorHeader, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
  root.add(backWall, leftWall, rightWall, frontLeftWall, frontRightWall, doorHeader);

  // Corner & intermediate hand-hewn timber framing posts + irregular corner quoins + curved bracing
  let pSeed = 101;
  for (const px of [-halfW, -doorHalfW, doorHalfW, halfW]) {
    for (const pz of [-halfD, halfD]) {
      if (Math.abs(px) === doorHalfW && pz < 0) continue;
      pSeed += 7;
      const postGeo = isOrganicVillage
        ? createHandHewnTimberGeometry(wallT + 0.16, wallH + 0.14, wallT + 0.16, {
            curveAxis: 'y',
            bowAmount: 0.028,
            seed: pSeed,
          })
        : new THREE.BoxGeometry(wallT + 0.14, wallH + 0.12, wallT + 0.14, 1, 5, 1);
      const post = new THREE.Mesh(postGeo, timberMat);
      post.position.set(px, floorY + wallH * 0.5, pz);
      post.castShadow = true;
      tagArchPart(post, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      root.add(post);
      if (isOrganicVillage && Math.abs(px) === halfW) {
        // Staggered chamfered corner stone quoins anchoring timber corners into plinth
        for (let q = 0; q < 4; q++) {
          const qW = wallT + 0.22 + (q % 2) * 0.08;
          const qGeo = createHandHewnTimberGeometry(qW, 0.34, qW, {
            bowAmount: 0.012,
            bevelScale: 0.06,
            seed: pSeed + q * 3,
          });
          const quoin = new THREE.Mesh(qGeo, q % 2 === 0 ? stoneMat : darkStoneMat);
          quoin.position.set(px + (q % 2 === 0 ? 0.02 : -0.02), floorY + 0.22 + q * 0.42, pz);
          quoin.rotation.y = ((q % 3) - 1) * 0.04;
          quoin.castShadow = true;
          tagArchPart(quoin, 'stoneTrim', 'Corner Stonework & Sills', 'stone', true);
          root.add(quoin);
        }
      }
    }
  }

  if (!isScifi && !isModern && !isTemple) {
    // 2b. True Overhanging Second Story (Jettying) with Angled 3D Wooden Knee-Braces & Chunky Beveled Framing!
    const upperWallH = Math.max(1.8, floorY + wallH - loftY);
    if (isTwoStory && jettyOut > 0.01) {
      // Exterior jettied upper-story plaster shell stepping OUT by jettyOut around all 4 sides
      // (keeps walkable interior & stairs 100% unobstructed!)
      const jFront = new THREE.Mesh(
        createWeatheredPlasterWallGeometry(upperHalfW * 2, upperWallH, jettyOut + 0.12, { wobble: 0.04, seed: 201 }),
        wallMat
      );
      jFront.position.set(0, loftY + upperWallH * 0.5, halfD + jettyOut * 0.5);
      jFront.castShadow = true;
      jFront.receiveShadow = true;
      tagArchPart(jFront, 'frontLeftWall', 'Upper Overhang Wall', 'wall', true);

      const jBack = new THREE.Mesh(
        createWeatheredPlasterWallGeometry(upperHalfW * 2, upperWallH, jettyOut + 0.12, { wobble: 0.04, seed: 202 }),
        wallMat
      );
      jBack.position.set(0, loftY + upperWallH * 0.5, -halfD - jettyOut * 0.5);
      jBack.castShadow = true;
      jBack.receiveShadow = true;
      tagArchPart(jBack, 'backWall', 'Upper Overhang Wall', 'wall', true);

      const jLeft = new THREE.Mesh(
        createWeatheredPlasterWallGeometry(jettyOut + 0.12, upperWallH, upperHalfD * 2, { wobble: 0.04, seed: 203 }),
        wallMat
      );
      jLeft.position.set(-halfW - jettyOut * 0.5, loftY + upperWallH * 0.5, 0);
      jLeft.castShadow = true;
      jLeft.receiveShadow = true;
      tagArchPart(jLeft, 'leftWall', 'Upper Overhang Wall', 'wall', true);

      const jRight = new THREE.Mesh(
        createWeatheredPlasterWallGeometry(jettyOut + 0.12, upperWallH, upperHalfD * 2, { wobble: 0.04, seed: 204 }),
        wallMat
      );
      jRight.position.set(halfW + jettyOut * 0.5, loftY + upperWallH * 0.5, 0);
      jRight.castShadow = true;
      jRight.receiveShadow = true;
      tagArchPart(jRight, 'rightWall', 'Upper Overhang Wall', 'wall', true);
      root.add(jFront, jBack, jLeft, jRight);

      // Heavy beveled jetty floor beams, upper wall plates, corner posts & X-bracing on the overhanging story
      const jettyCornerPosts: Array<[number, number]> = [
        [-upperHalfW, upperHalfD],
        [upperHalfW, upperHalfD],
        [-upperHalfW, -upperHalfD],
        [upperHalfW, -upperHalfD],
        [-upperHalfW * 0.36, upperHalfD],
        [upperHalfW * 0.36, upperHalfD],
        [-upperHalfW * 0.36, -upperHalfD],
        [upperHalfW * 0.36, -upperHalfD],
      ];
      for (let i = 0; i < jettyCornerPosts.length; i++) {
        const [jpx, jpz] = jettyCornerPosts[i];
        const jPost = new THREE.Mesh(
          createHandHewnTimberGeometry(0.28, upperWallH + 0.18, 0.28, { curveAxis: 'y', bevelScale: 0.16, seed: 210 + i }),
          timberMat
        );
        jPost.position.set(jpx, loftY + upperWallH * 0.5, jpz);
        jPost.castShadow = true;
        tagArchPart(jPost, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
        root.add(jPost);
      }

      for (const zEdge of [-upperHalfD, upperHalfD]) {
        for (const beamY of [loftY + 0.04, floorY + wallH - 0.1]) {
          const jBeam = new THREE.Mesh(
            createHandHewnTimberGeometry(upperHalfW * 2 + 0.36, 0.28, 0.3, { curveAxis: 'x', bevelScale: 0.16, seed: 225 }),
            timberMat
          );
          jBeam.position.set(0, beamY, zEdge);
          jBeam.castShadow = true;
          tagArchPart(jBeam, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
          root.add(jBeam);
        }
      }
      for (const xEdge of [-upperHalfW, upperHalfW]) {
        for (const beamY of [loftY + 0.04, floorY + wallH - 0.1]) {
          const jSideBeam = new THREE.Mesh(
            createHandHewnTimberGeometry(0.3, 0.28, upperHalfD * 2 + 0.36, { curveAxis: 'z', bevelScale: 0.16, seed: 230 }),
            timberMat
          );
          jSideBeam.position.set(xEdge, beamY, 0);
          jSideBeam.castShadow = true;
          tagArchPart(jSideBeam, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
          root.add(jSideBeam);
        }
      }

      // Bold angled/curved 3D wooden knee-braces supporting the overhanging second story on all 4 sides!
      const jettyCorbelGeo = createCurvedCorbelGeometry(0.68, 0.86, 0.21);
      const frontBraceXs = [-halfW + 0.35, -doorHalfW - 0.45, doorHalfW + 0.45, halfW - 0.35];
      for (const bx of frontBraceXs) {
        for (const zDir of [-1, 1]) {
          const kb = new THREE.Mesh(jettyCorbelGeo, timberMat);
          kb.position.set(bx, loftY - 0.04, zDir * halfD);
          kb.rotation.y = zDir > 0 ? -Math.PI / 2 : Math.PI / 2;
          kb.castShadow = !isIOSDevice();
          tagArchPart(kb, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
          root.add(kb);
        }
      }
      const sideBraceCount = Math.max(3, Math.floor(halfD / 1.45));
      for (let sb = 0; sb <= sideBraceCount; sb++) {
        const bz = -halfD + 0.55 + sb * ((halfD * 2 - 1.1) / Math.max(1, sideBraceCount));
        for (const xDir of [-1, 1]) {
          const kb = new THREE.Mesh(jettyCorbelGeo, timberMat);
          kb.position.set(xDir * halfW, loftY - 0.04, bz);
          kb.rotation.y = xDir > 0 ? 0 : Math.PI;
          kb.castShadow = !isIOSDevice();
          tagArchPart(kb, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
          root.add(kb);
        }
      }
    } else {
      // Single-story wall plates & beams
      for (const zWall of [-halfD, halfD]) {
        const topPlate = new THREE.Mesh(
          createHandHewnTimberGeometry(halfW * 2 + 0.24, 0.22, wallT + 0.18, { curveAxis: 'x', bevelScale: 0.16, seed: 112 }),
          timberMat
        );
        topPlate.position.set(0, floorY + wallH - 0.12, zWall);
        tagArchPart(topPlate, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
        root.add(topPlate);
      }
      for (const side of [-1, 1]) {
        const sidePlate = new THREE.Mesh(
          createHandHewnTimberGeometry(wallT + 0.18, 0.22, halfD * 2 + 0.24, { curveAxis: 'z', bevelScale: 0.16, seed: 141 + side }),
          timberMat
        );
        sidePlate.position.set(side * halfW, floorY + wallH - 0.12, 0);
        tagArchPart(sidePlate, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
        root.add(sidePlate);
      }
    }

    // Protruding 3D Ground-Floor Mid-Rails & Cross-Bracing (never flat planes!)
    for (const zWall of [-halfD, halfD]) {
      const midRail = new THREE.Mesh(
        createHandHewnTimberGeometry(halfW * 2 + 0.16, 0.18, wallT + 0.18, { curveAxis: 'x', bevelScale: 0.16, seed: 118 }),
        timberMat
      );
      midRail.position.set(0, floorY + (isTwoStory ? 2.68 : wallH * 0.44), zWall);
      tagArchPart(midRail, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      root.add(midRail);
    }
    const braceLen = Math.hypot(frontSegW * 0.84, (isTwoStory ? 2.45 : wallH * 0.48));
    const braceAng = Math.atan2(isTwoStory ? 2.45 : wallH * 0.48, frontSegW * 0.84);
    for (const side of [-1, 1]) {
      for (const diag of [-1, 1]) {
        const brace = new THREE.Mesh(
          createHandHewnTimberGeometry(braceLen, 0.16, wallT + 0.18, { curveAxis: 'x', bevelScale: 0.16, seed: 130 + side + diag }),
          timberMat
        );
        brace.position.set(side * frontSegCenter, floorY + 1.48, halfD);
        brace.rotation.z = diag * braceAng;
        tagArchPart(brace, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
        root.add(brace);
      }
    }
  }

  // Hand-Hewn Recessed Leaded-Diamond Windows with Beveled Wooden Shutters & Jutting Flower Boxes!
  const shutterWoodMat = new THREE.MeshStandardMaterial({
    color: spec.buildingType === 'apothecary' ? '#5A4A7E' : spec.buildingType === 'bakery' ? '#9C5E34' : '#4C6F42',
    map: storybookTex?.timberMap ?? null,
    roughness: 0.82,
  });
  const flowerColors = ['#F43F5E', '#FBBF24', '#EC4899', '#FB923C'];
  const addWindow = (wx: number, wy: number, wz: number, rotY: number, winW = 1.38, winH = 1.12, addFlowerBox = true) => {
    const winGroup = new THREE.Group();
    winGroup.position.set(wx, wy, wz);
    winGroup.rotation.y = rotY;
    const fT = 0.16;
    const fD = wallT + 0.24;

    if (isOrganicVillage) {
      // 4-piece deep beveled timber window reveal framing recessed leaded-diamond glass!
      const topLintel = new THREE.Mesh(
        createHandHewnTimberGeometry(winW + fT * 2.4, fT * 1.15, fD + 0.08, { bevelScale: 0.16, seed: Math.round(wx * 7 + wy) }),
        timberMat
      );
      topLintel.position.set(0, winH * 0.5 + fT * 0.5, 0.04);
      const sill = new THREE.Mesh(
        createHandHewnTimberGeometry(winW + 0.42, 0.16, fD + 0.28, { bevelScale: 0.16, seed: Math.round(wz * 11) }),
        timberMat
      );
      sill.position.set(0, -winH * 0.5 - 0.08, 0.12);
      const jambL = new THREE.Mesh(
        createHandHewnTimberGeometry(fT, winH + 0.04, fD, { curveAxis: 'y', bevelScale: 0.16, seed: 311 }),
        timberMat
      );
      jambL.position.set(-winW * 0.5 - fT * 0.45, 0, 0.02);
      const jambR = jambL.clone();
      jambR.position.x = winW * 0.5 + fT * 0.45;

      // Recessed glass pane set cleanly inside the deep timber reveal
      const pane = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, wallT * 0.65), windowGlassMat);
      pane.position.z = -0.02;
      pane.userData.skipArchPick = true;
      pane.userData.noVertexWeathering = true;

      // 3D Center Mullion + Crisp Diagonal Leaded-Diamond Lattice Bars (+45 / -45 deg)!
      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.08, winH, wallT + 0.12), timberMat);
      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.075, wallT + 0.12), timberMat);
      const diagLen = Math.min(winW, winH) * 0.92;
      for (const ox of [-winW * 0.24, winW * 0.24]) {
        for (const ang of [Math.PI / 4, -Math.PI / 4]) {
          const leadBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, diagLen, 0.04), ironMat);
          leadBar.position.set(ox, 0, wallT * 0.34);
          leadBar.rotation.z = ang;
          leadBar.userData.skipArchPick = true;
          winGroup.add(leadBar);
        }
      }

      tagArchPart(topLintel, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      tagArchPart(sill, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      tagArchPart(jambL, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      tagArchPart(jambR, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      tagArchPart(mullionV, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      tagArchPart(mullionH, 'timberTrim', 'Timber Framing & Beams', 'trim', true);
      winGroup.add(topLintel, sill, jambL, jambR, pane, mullionV, mullionH);

      // Slightly asymmetrical beveled wooden exterior shutters
      const shW = Math.min(0.44, winW * 0.34);
      for (const side of [-1, 1]) {
        const shutter = new THREE.Mesh(
          createHandHewnTimberGeometry(shW, winH - 0.02, 0.08, { bevelScale: 0.16, seed: Math.round(wx + side * 9) }),
          shutterWoodMat
        );
        shutter.position.set(side * (winW * 0.5 + shW * 0.54 + 0.06), 0, wallT * 0.5 + 0.09);
        shutter.rotation.y = side * (0.1 + ((Math.abs(wx) + wy) % 3) * 0.05);
        shutter.rotation.z = side * 0.015;
        shutter.castShadow = !isIOSDevice();
        winGroup.add(shutter);
      }

      if (addFlowerBox) {
        const box = new THREE.Mesh(
          createHandHewnTimberGeometry(winW + 0.24, 0.24, 0.32, { bevelScale: 0.15, seed: 404 }),
          furnitureWoodMat
        );
        box.position.set(0, -winH * 0.5 - 0.22, wallT * 0.5 + 0.2);
        winGroup.add(box);
        const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), mossMat);
        leaf.scale.set(winW * 1.95, 0.58, 0.78);
        leaf.position.set(0, -winH * 0.5 - 0.08, wallT * 0.5 + 0.21);
        winGroup.add(leaf);
        for (let f = -1; f <= 1; f++) {
          const bloom = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.075, 0),
            new THREE.MeshStandardMaterial({
              color: flowerColors[Math.abs(Math.round(wx + f + wy)) % flowerColors.length],
              roughness: 0.65,
            })
          );
          bloom.position.set(f * 0.34, -winH * 0.5 - 0.01, wallT * 0.5 + 0.24);
          winGroup.add(bloom);
        }
      }
    } else {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.18, winH + 0.18, wallT + 0.12), timberMat);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, wallT + 0.18), windowGlassMat);
      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.075, winH, wallT + 0.2), timberMat);
      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.075, wallT + 0.2), timberMat);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.34, 0.1, wallT + 0.32), stoneMat);
      sill.position.y = -winH * 0.5 - 0.06;
      pane.userData.skipArchPick = true;
      pane.userData.noVertexWeathering = true;
      winGroup.add(frame, pane, mullionV, mullionH, sill);
    }
    root.add(winGroup);
  };

  // Ground Floor Windows
  const gWinY = floorY + 1.5;
  addWindow(-frontSegCenter, gWinY, halfD, 0, 1.44, 1.14, spec.buildingType !== 'butcher');
  addWindow(frontSegCenter, gWinY, halfD, 0, 1.44, 1.14, spec.buildingType !== 'butcher');
  addWindow(-halfW, gWinY, -halfD * 0.32, Math.PI / 2);
  addWindow(-halfW, gWinY, halfD * 0.34, Math.PI / 2);
  addWindow(halfW, gWinY, -halfD * 0.32, -Math.PI / 2);
  addWindow(halfW, gWinY, halfD * 0.34, -Math.PI / 2);
  addWindow(-halfW * 0.45, gWinY, -halfD, Math.PI);
  addWindow(halfW * 0.45, gWinY, -halfD, Math.PI);

  // Dedicated Second-Story Windows mounted flush on the Overhanging Jetty Facades + Projecting Timber Oriel Bay!
  if (isTwoStory) {
    const uWinY = loftY + 1.45;
    addWindow(-frontSegCenter, uWinY, upperHalfD, 0);
    addWindow(frontSegCenter, uWinY, upperHalfD, 0);
    if (halfW > 5.2) {
      addWindow(0, uWinY, upperHalfD, 0);
    }
    addWindow(-upperHalfW, uWinY, -halfD * 0.32, Math.PI / 2);
    addWindow(-upperHalfW, uWinY, halfD * 0.34, Math.PI / 2);
    addWindow(upperHalfW, uWinY, -halfD * 0.32, -Math.PI / 2);
    addWindow(upperHalfW, uWinY, halfD * 0.34, -Math.PI / 2);
    addWindow(-halfW * 0.45, uWinY, -upperHalfD, Math.PI);
    addWindow(halfW * 0.45, uWinY, -upperHalfD, Math.PI);

    // Reference-Image Projecting Timber-Clad Upper Gallery / Oriel Bay with Mini Flared Clay-Shingle Pent Roof!
    if (isOrganicVillage && !isTemple) {
      const bayW = Math.min(halfW * 1.15, spec.buildingType === 'tavern' ? 5.6 : 4.2);
      const bayH = 1.62;
      const bayD = 0.88;
      const bayY = loftY + 0.12;
      const bayZ = upperHalfD + bayD * 0.48;

      const bayGroup = new THREE.Group();
      bayGroup.position.set(0, bayY, bayZ);

      // Slatted vertical timber box body
      const bayCore = new THREE.Mesh(
        createHandHewnTimberGeometry(bayW, bayH, bayD, { bevelScale: 0.14, seed: 520 + entitySeed }),
        furnitureWoodMat
      );
      bayCore.position.y = bayH * 0.5;
      bayCore.castShadow = true;
      bayCore.receiveShadow = true;
      tagArchPart(bayCore, 'timberTrim', 'Overhanging Timber Gallery', 'trim', true);
      bayGroup.add(bayCore);

      // Heavy top & bottom gallery beams + rhythmic vertical beveled timber studs
      for (const ry of [0.06, bayH - 0.08]) {
        const rail = new THREE.Mesh(
          createHandHewnTimberGeometry(bayW + 0.22, 0.18, bayD + 0.16, { curveAxis: 'x', bevelScale: 0.16, seed: 525 }),
          timberMat
        );
        rail.position.y = ry;
        bayGroup.add(rail);
      }
      const winCount = bayW > 4.6 ? 4 : 3;
      const bayCellW = bayW / winCount;
      for (let w = 0; w <= winCount; w++) {
        const sx = -bayW * 0.5 + w * bayCellW;
        const stud = new THREE.Mesh(
          createHandHewnTimberGeometry(0.18, bayH + 0.1, 0.2, { curveAxis: 'y', bevelScale: 0.16, seed: 530 + w }),
          timberMat
        );
        stud.position.set(sx, bayH * 0.5, bayD * 0.5 + 0.02);
        bayGroup.add(stud);
      }

      // Row of small recessed leaded-diamond gallery windows with chunky sills
      for (let w = 0; w < winCount; w++) {
        const wx = -bayW * 0.5 + (w + 0.5) * bayCellW;
        const smPane = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.08), windowGlassMat);
        smPane.position.set(wx, bayH * 0.56, bayD * 0.5 + 0.01);
        smPane.userData.skipArchPick = true;
        smPane.userData.noVertexWeathering = true;
        bayGroup.add(smPane);
        for (const ang of [Math.PI / 4, -Math.PI / 4]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.64, 0.04), ironMat);
          bar.position.set(wx, bayH * 0.56, bayD * 0.5 + 0.06);
          bar.rotation.z = ang;
          bar.userData.skipArchPick = true;
          bayGroup.add(bar);
        }
        const smSill = new THREE.Mesh(
          createHandHewnTimberGeometry(0.72, 0.12, 0.22, { bevelScale: 0.16, seed: 540 + w }),
          timberMat
        );
        smSill.position.set(wx, bayH * 0.56 - 0.34, bayD * 0.5 + 0.09);
        bayGroup.add(smSill);
      }

      // Chunky knee-braces supporting the projecting gallery bay underneath
      const bayCorbelGeo = createCurvedCorbelGeometry(0.72, 0.76, 0.18);
      for (const cx of [-bayW * 0.38, 0, bayW * 0.38]) {
        const corbel = new THREE.Mesh(bayCorbelGeo, timberMat);
        corbel.position.set(cx, 0.02, -bayD * 0.45);
        corbel.rotation.y = -Math.PI / 2;
        bayGroup.add(corbel);
      }

      // Cute mini flared clay-tile pent-roof skirt crowning the gallery bay!
      const pentRoof = new THREE.Mesh(new THREE.BoxGeometry(bayW + 0.46, 0.16, bayD + 0.58), roofMat);
      pentRoof.position.set(0, bayH + 0.26, 0.14);
      pentRoof.rotation.x = 0.44;
      pentRoof.castShadow = !isIOSDevice();
      tagArchPart(pentRoof, 'roofMain', 'Gallery Pent Roof', 'roof', true);
      bayGroup.add(pentRoof);

      root.add(bayGroup);
    }
  }

  // 3. Hinged Interactive Front Door (swings open when player presses E / Use)
  const frontDoorPivot = new THREE.Group();
  frontDoorPivot.position.set(-doorHalfW, floorY, halfD);
  const doorW = doorHalfW * 2;
  const doorLeaf = new THREE.Mesh(
    new THREE.BoxGeometry(doorW, doorH, 0.16, 4, 5, 1),
    new THREE.MeshStandardMaterial({
      color: isScifi ? '#0284C7' : '#5C371C',
      roughness: 0.75,
      metalness: isScifi ? 0.5 : 0.08,
    })
  );
  doorLeaf.position.set(doorW * 0.5, doorH * 0.5, 0);
  doorLeaf.castShadow = true;
  tagArchPart(doorLeaf, 'frontDoor', 'Front Door', 'door', true);
  frontDoorPivot.add(doorLeaf);

  // Iron hinge straps & brass door ring handle on both faces of door
  for (const hy of [0.55, doorH - 0.55]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.72, 0.1, 0.2), ironMat);
    strap.position.set(doorW * 0.38, hy, 0);
    strap.userData.skipArchPick = true;
    frontDoorPivot.add(strap);
  }
  const doorHandle = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.025, 8, 14), goldMat);
  doorHandle.position.set(doorW - 0.32, doorH * 0.48, 0.12);
  doorHandle.userData.skipArchPick = true;
  const doorHandleBack = doorHandle.clone();
  doorHandleBack.position.z = -0.12;
  doorHandleBack.userData.skipArchPick = true;
  frontDoorPivot.add(doorHandle, doorHandleBack);
  root.add(frontDoorPivot);

  // 4. Interior Wall Lanterns & Framed Wall Pictures (for ALL walk-in buildings)
  const addWallLantern = (lx: number, ly: number, lz: number, isInterior = true) => {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.24), ironMat);
    bracket.position.set(lx, ly + 0.14, lz);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.28, 6), lanternGlowMat);
    lantern.position.set(lx, ly, lz);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 6), ironMat);
    cap.position.set(lx, ly + 0.18, lz);
    const halo = createStylizedLanternHaloMesh(0.38, false);
    halo.position.set(lx, ly, lz);
    bracket.userData.skipArchPick = true;
    lantern.userData.skipArchPick = true;
    cap.userData.skipArchPick = true;
    halo.userData.skipArchPick = true;
    halo.userData.noVertexWeathering = true;
    root.add(bracket, lantern, cap, halo);

    // Only outdoor front-door lanterns receive an exterior downward light pool;
    // interior lanterns must never project wide volumetric cones through exterior plaster walls!
    if (!isInterior) {
      const lightPool = createSoftVolumetricLightPoolMesh(0.14, 0.72, 1.5, false);
      lightPool.position.set(lx, ly - 0.75, lz + 0.14);
      lightPool.userData.skipArchPick = true;
      lightPool.userData.noVertexWeathering = true;
      root.add(lightPool);
    }
  };
  addWallLantern(-halfW + 0.32, floorY + wallH * 0.68, -halfD * 0.45, true);
  addWallLantern(-halfW + 0.32, floorY + wallH * 0.68, halfD * 0.45, true);
  addWallLantern(halfW - 0.32, floorY + wallH * 0.68, -halfD * 0.45, true);
  addWallLantern(halfW - 0.32, floorY + wallH * 0.68, halfD * 0.45, true);
  addWallLantern(-doorHalfW - 0.45, floorY + 2.15, halfD + 0.28, false);
  addWallLantern(doorHalfW + 0.45, floorY + 2.15, halfD + 0.28, false);

  // Framed Wall Pictures / Paintings hanging on interior walls
  const pictureColors = ['#1D4ED8', '#15803D', '#B45309', '#7E22CE', '#BE123C'];
  const addFramedPicture = (px: number, py: number, pz: number, rotY: number, colorIdx: number) => {
    const picGroup = new THREE.Group();
    picGroup.position.set(px, py, pz);
    picGroup.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.82, 0.08), goldMat);
    const canvas = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.66, 0.1),
      new THREE.MeshStandardMaterial({
        color: pictureColors[colorIdx % pictureColors.length],
        roughness: 0.55,
      })
    );
    const sunMotif = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), lanternGlowMat);
    sunMotif.position.set(0.18, 0.1, 0.06);
    picGroup.add(frame, canvas, sunMotif);
    root.add(picGroup);
  };
  addFramedPicture(0.2, floorY + wallH * 0.58, -halfD + 0.22, 0, 0);
  addFramedPicture(-halfW + 0.22, floorY + wallH * 0.58, 0, Math.PI / 2, 1);
  addFramedPicture(halfW - 0.22, floorY + wallH * 0.58, 0, -Math.PI / 2, 2);

  // Helper to build a refined compact dining table with benches
  const addTableWithBenches = (tx: number, tz: number, tableW = 1.85, tableD = 0.92, withCandles = true) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, floorY, tz);
    const top = new THREE.Mesh(new THREE.BoxGeometry(tableW, 0.1, tableD), furnitureWoodMat);
    top.position.y = 0.74;
    top.castShadow = true;
    top.receiveShadow = true;
    tGroup.add(top);
    for (const [lx, lz] of [
      [-tableW * 0.42, -tableD * 0.38],
      [tableW * 0.42, -tableD * 0.38],
      [-tableW * 0.42, tableD * 0.38],
      [tableW * 0.42, tableD * 0.38],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.72, 6), timberMat);
      leg.position.set(lx, 0.36, lz);
      tGroup.add(leg);
    }
    for (const bz of [-tableD * 0.78, tableD * 0.78]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(tableW * 0.9, 0.075, 0.32), furnitureWoodMat);
      bench.position.set(0, 0.42, bz);
      bench.castShadow = true;
      tGroup.add(bench);
    }
    if (withCandles) {
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 0.16, 8), lanternGlowMat);
      candle.position.set(0, 0.87, 0);
      const mug1 = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.074, 0.15, 8), timberMat);
      mug1.position.set(-0.42, 0.86, 0.18);
      const mug2 = mug1.clone();
      mug2.position.set(0.44, 0.86, -0.18);
      tGroup.add(candle, mug1, mug2);
    }
    root.add(tGroup);
  };

  // Helper to build a solid architectural second story with realistic staircase, safety mezzanine balustrade, and rich furnishings
  const populateSecondStory = (bType: WalkInBuildingSpec['buildingType']) => {
    // 1. Deck Coordinates & Dimensions
    const deckMinX = spec.secondStoryDeck ? spec.secondStoryDeck.minX / s : -halfW + 0.35;
    const deckMaxX = spec.secondStoryDeck ? spec.secondStoryDeck.maxX / s : halfW - 0.35;
    const deckMinZ = spec.secondStoryDeck ? spec.secondStoryDeck.minZ / s : -halfD + 0.35;
    const deckMaxZ = spec.secondStoryDeck ? spec.secondStoryDeck.maxZ / s : 0.45;
    const deckW = deckMaxX - deckMinX;
    const deckD = deckMaxZ - deckMinZ;
    const deckCenterX = (deckMinX + deckMaxX) * 0.5;
    const deckCenterZ = (deckMinZ + deckMaxZ) * 0.5;

    // 2. Staircase Coordinates
    const stairMinX = spec.staircase ? spec.staircase.minX / s : -halfW + 0.35;
    const stairMaxX = spec.staircase ? spec.staircase.maxX / s : -halfW + 2.05;
    const stairW = stairMaxX - stairMinX;
    const stairCenterX = (stairMinX + stairMaxX) * 0.5;
    const stairBottomZ = spec.staircase ? spec.staircase.bottomZ / s : 3.55;
    const stairTopZ = spec.staircase ? spec.staircase.topZ / s : 0.45;
    const stairBottomY = spec.staircase ? spec.staircase.bottomY / s : floorY;
    const stairTopY = spec.staircase ? spec.staircase.topY / s : loftY;
    const stairRun = stairBottomZ - stairTopZ;
    const stairRise = stairTopY - stairBottomY;

    // A. Solid Second-Story Floor Deck
    const secondFloorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(deckW, 0.16, deckD, 8, 1, 8),
      woodFloorMat
    );
    secondFloorMesh.position.set(deckCenterX, loftY, deckCenterZ);
    secondFloorMesh.castShadow = true;
    secondFloorMesh.receiveShadow = true;
    tagArchPart(secondFloorMesh, 'woodFloorUpper', 'Second Story Floor', 'floor', false);
    root.add(secondFloorMesh);

    // Floorboard seams on upper surface
    const floorboardCount = Math.floor(deckW / 0.85);
    for (let i = 0; i <= floorboardCount; i++) {
      const px = deckMinX + 0.4 + i * 0.85;
      if (px < deckMaxX - 0.2) {
        const seam = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, deckD - 0.2), plankSeamMat);
        seam.position.set(px, loftY + 0.085, deckCenterZ);
        seam.userData.skipArchPick = true;
        root.add(seam);
      }
    }

    // Heavy structural timber ceiling support beams underneath the deck
    const beamCount = Math.max(3, Math.floor(deckD / 1.35));
    for (let b = 0; b <= beamCount; b++) {
      const bz = deckMinZ + 0.4 + b * ((deckD - 0.8) / Math.max(1, beamCount));
      const girder = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.1, 0.22, 0.2), timberMat);
      girder.position.set(deckCenterX, loftY - 0.14, bz);
      girder.castShadow = true;
      tagArchPart(girder, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
      root.add(girder);
    }

    // Front edge mezzanine fascia / girder beam along z = deckMaxZ
    const fasciaBeam = new THREE.Mesh(new THREE.BoxGeometry(deckW + 0.12, 0.26, 0.16), timberMat);
    fasciaBeam.position.set(deckCenterX, loftY - 0.05, deckMaxZ);
    tagArchPart(fasciaBeam, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
    root.add(fasciaBeam);

    // B. Architectural Solid Staircase (12 Steps, Closed Risers, Structural Side Stringers, Rails & Posts)
    const stepCount = 12;
    const riserH = stairRise / stepCount;
    const treadDepth = (stairRun / stepCount) + 0.06;

    for (let sIdx = 0; sIdx < stepCount; sIdx++) {
      const t = (sIdx + 0.5) / stepCount;
      const stepZ = stairBottomZ - t * stairRun;
      const stepY = stairBottomY + (sIdx + 1) * riserH;

      // Solid wooden tread
      const tread = new THREE.Mesh(new THREE.BoxGeometry(stairW, 0.075, treadDepth), furnitureWoodMat);
      tread.position.set(stairCenterX, stepY, stepZ);
      tread.castShadow = true;
      tread.receiveShadow = true;
      tagArchPart(tread, 'stairTread', 'Stairway Treads', 'trim', false);
      root.add(tread);

      // Closed solid riser beneath tread
      const riser = new THREE.Mesh(new THREE.BoxGeometry(stairW - 0.02, riserH, 0.04), timberMat);
      riser.position.set(stairCenterX, stepY - riserH * 0.5, stepZ - treadDepth * 0.4);
      tagArchPart(riser, 'stairRiser', 'Stairway Risers', 'trim', false);
      root.add(riser);
    }

    // Diagonal Stringers / Carriage Beams supporting the staircase on both sides
    const stairLen = Math.hypot(stairRun, stairRise);
    const stairAngle = Math.atan2(stairRise, stairRun);
    const stairMidZ = (stairBottomZ + stairTopZ) * 0.5;
    const stairMidY = (stairBottomY + stairTopY) * 0.5;

    for (const sideX of [stairMinX + 0.05, stairMaxX - 0.05]) {
      const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, stairLen), timberMat);
      stringer.position.set(sideX, stairMidY - 0.06, stairMidZ);
      stringer.rotation.x = stairAngle;
      stringer.castShadow = true;
      tagArchPart(stringer, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
      root.add(stringer);
    }

    // Handrail along the inner/room side of the staircase
    const isStairOnLeft = stairCenterX < 0;
    const openHandrailX = isStairOnLeft ? stairMaxX - 0.06 : stairMinX + 0.06;

    // Sloped handrail beam
    const handrailLen = stairLen + 0.25;
    const handrail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, handrailLen), timberMat);
    handrail.position.set(openHandrailX, stairMidY + 0.9, stairMidZ);
    handrail.rotation.x = stairAngle;
    tagArchPart(handrail, 'stairRailing', 'Stair Handrail', 'trim', false);
    root.add(handrail);

    // Balusters supporting the sloped handrail every 2 steps
    for (let bIdx = 0; bIdx < stepCount; bIdx += 2) {
      const t = (bIdx + 0.5) / stepCount;
      const bZ = stairBottomZ - t * stairRun;
      const bY = stairBottomY + (bIdx + 1) * riserH;
      const balusterH = 0.86;
      const baluster = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, balusterH, 6), timberMat);
      baluster.position.set(openHandrailX, bY + balusterH * 0.5, bZ);
      baluster.castShadow = true;
      tagArchPart(baluster, 'stairRailing', 'Stair Balusters', 'trim', false);
      root.add(baluster);
    }

    // Sturdy Newel Posts at bottom & top of the staircase
    const bottomNewel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.18, 0.16), timberMat);
    bottomNewel.position.set(openHandrailX, stairBottomY + 0.59, stairBottomZ + 0.12);
    const bottomNewelCap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.2), goldMat);
    bottomNewelCap.position.set(openHandrailX, stairBottomY + 1.2, stairBottomZ + 0.12);
    tagArchPart(bottomNewel, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
    root.add(bottomNewel, bottomNewelCap);

    const topNewel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.18, 0.16), timberMat);
    topNewel.position.set(openHandrailX, stairTopY + 0.59, stairTopZ);
    const topNewelCap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.2), goldMat);
    topNewelCap.position.set(openHandrailX, stairTopY + 1.2, stairTopZ);
    tagArchPart(topNewel, 'timberTrim', 'Timber Framing & Beams', 'trim', false);
    root.add(topNewel, topNewelCap);

    // C. Upper Floor Mezzanine Safety Balustrade / Railing (along z = deckMaxZ, leaving stair landing clear)
    const addBalustradeSegment = (xStart: number, xEnd: number) => {
      const segW = Math.abs(xEnd - xStart);
      if (segW < 0.4) return;
      const segCenterX = (xStart + xEnd) * 0.5;
      const railH = 0.88;

      // Top rail
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(segW, 0.08, 0.09), timberMat);
      topRail.position.set(segCenterX, loftY + railH, deckMaxZ);
      // Bottom shoe rail
      const shoeRail = new THREE.Mesh(new THREE.BoxGeometry(segW, 0.06, 0.08), timberMat);
      shoeRail.position.set(segCenterX, loftY + 0.12, deckMaxZ);
      tagArchPart(topRail, 'stairRailing', 'Mezzanine Railing', 'trim', false);
      tagArchPart(shoeRail, 'stairRailing', 'Mezzanine Railing', 'trim', false);
      root.add(topRail, shoeRail);

      // Balusters every 0.35m
      const balCount = Math.max(1, Math.floor(segW / 0.35));
      for (let i = 0; i <= balCount; i++) {
        const bx = Math.min(xEnd - 0.08, xStart + 0.08 + i * ((segW - 0.16) / Math.max(1, balCount)));
        const balMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, railH - 0.14, 6), timberMat);
        balMesh.position.set(bx, loftY + 0.12 + (railH - 0.14) * 0.5, deckMaxZ);
        balMesh.castShadow = true;
        tagArchPart(balMesh, 'stairRailing', 'Mezzanine Balusters', 'trim', false);
        root.add(balMesh);
      }
    };

    if (isStairOnLeft) {
      addBalustradeSegment(stairMaxX + 0.15, deckMaxX);
      if (stairMinX > deckMinX + 0.4) {
        addBalustradeSegment(deckMinX, stairMinX - 0.1);
      }
    } else {
      addBalustradeSegment(deckMinX, stairMinX - 0.15);
      if (stairMaxX < deckMaxX - 0.4) {
        addBalustradeSegment(stairMaxX + 0.1, deckMaxX);
      }
    }

    // D. Rich Upstairs Interior Furnishings
    // 1. Double Master Bed Suite
    const quiltMat = new THREE.MeshStandardMaterial({
      color: bType === 'tavern' ? '#B91C1C' : bType === 'cottage' ? '#047857' : bType === 'modernBuilding' ? '#475569' : '#0284C7',
      roughness: 0.76,
    });
    const pillowMat = new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.72 });
    const sheetMat = new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.8 });

    const bedX = isStairOnLeft ? deckCenterX + 2.2 : deckCenterX - 2.2;
    const bedZ = deckMinZ + 1.65;
    const bedFrameW = 1.95;
    const bedFrameL = 2.25;

    const bedFrame = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW, 0.32, bedFrameL), timberMat);
    bedFrame.position.set(bedX, loftY + 0.22, bedZ);
    bedFrame.castShadow = true;
    const headboard = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW + 0.12, 1.25, 0.12), timberMat);
    headboard.position.set(bedX, loftY + 0.72, bedZ - bedFrameL * 0.5 + 0.05);
    headboard.castShadow = true;
    const footboard = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW + 0.08, 0.65, 0.1), timberMat);
    footboard.position.set(bedX, loftY + 0.42, bedZ + bedFrameL * 0.5 - 0.04);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW - 0.12, 0.24, bedFrameL - 0.18), sheetMat);
    mattress.position.set(bedX, loftY + 0.42, bedZ);
    const quilt = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW - 0.08, 0.12, bedFrameL * 0.72), quiltMat);
    quilt.position.set(bedX, loftY + 0.51, bedZ + 0.22);
    const pillow1 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.42), pillowMat);
    pillow1.position.set(bedX - 0.46, loftY + 0.58, bedZ - bedFrameL * 0.34);
    const pillow2 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.42), pillowMat);
    pillow2.position.set(bedX + 0.46, loftY + 0.58, bedZ - bedFrameL * 0.34);
    root.add(bedFrame, headboard, footboard, mattress, quilt, pillow1, pillow2);

    // Bedside Nightstands with glowing brass lanterns
    for (const nSide of [-1, 1]) {
      const nX = bedX + nSide * (bedFrameW * 0.5 + 0.42);
      const nZ = bedZ - bedFrameL * 0.32;
      const nightstand = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.62, 0.54), furnitureWoodMat);
      nightstand.position.set(nX, loftY + 0.34, nZ);
      nightstand.castShadow = true;
      const nLantern = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.26, 0.18), lanternGlowMat);
      nLantern.position.set(nX, loftY + 0.76, nZ);
      root.add(nightstand, nLantern);
    }

    // Woven Decorative Bedside Floor Rug
    const rugMat = new THREE.MeshStandardMaterial({
      color: bType === 'tavern' ? '#991B1B' : bType === 'cottage' ? '#065F46' : '#334155',
      roughness: 0.92,
    });
    const floorRug = new THREE.Mesh(new THREE.BoxGeometry(bedFrameW + 1.4, 0.02, bedFrameL + 1.1), rugMat);
    floorRug.position.set(bedX, loftY + 0.09, bedZ + 0.15);
    floorRug.receiveShadow = true;
    root.add(floorRug);

    // 2. Scholar Study Writing Desk & Library Bookshelf
    const studyX = isStairOnLeft ? deckCenterX - 0.5 : deckCenterX + 0.5;
    const studyZ = deckMinZ + 1.5;

    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.09, 0.85), furnitureWoodMat);
    deskTop.position.set(studyX, loftY + 0.82, studyZ);
    deskTop.castShadow = true;
    for (const legX of [-0.72, 0.72]) {
      for (const legZ of [-0.34, 0.34]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6), timberMat);
        leg.position.set(studyX + legX, loftY + 0.42, studyZ + legZ);
        root.add(leg);
      }
    }
    const drawerL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.72), timberMat);
    drawerL.position.set(studyX - 0.55, loftY + 0.62, studyZ);
    const drawerR = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.72), timberMat);
    drawerR.position.set(studyX + 0.55, loftY + 0.62, studyZ);
    root.add(deskTop, drawerL, drawerR);

    // Study Chair
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.52), furnitureWoodMat);
    chairSeat.position.set(studyX, loftY + 0.48, studyZ + 0.68);
    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.62, 0.06), timberMat);
    chairBack.position.set(studyX, loftY + 0.8, studyZ + 0.92);
    for (const clX of [-0.22, 0.22]) {
      for (const clZ of [-0.2, 0.2]) {
        const cLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.46, 6), timberMat);
        cLeg.position.set(studyX + clX, loftY + 0.24, studyZ + 0.68 + clZ);
        root.add(cLeg);
      }
    }
    root.add(chairSeat, chairBack);

    // Desk Props: Open manuscript / parchment & inkwell
    const parchmentMat = new THREE.MeshStandardMaterial({ color: '#FEF3C7', roughness: 0.8 });
    const parchment = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.015, 0.34), parchmentMat);
    parchment.position.set(studyX - 0.12, loftY + 0.88, studyZ - 0.04);
    parchment.rotation.y = 0.12;
    const inkwell = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.08, 8), darkStoneMat);
    inkwell.position.set(studyX + 0.26, loftY + 0.91, studyZ - 0.14);
    const quill = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.24, 4), goldMat);
    quill.position.set(studyX + 0.28, loftY + 0.98, studyZ - 0.12);
    quill.rotation.z = -0.35;
    const deskLantern = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.14), lanternGlowMat);
    deskLantern.position.set(studyX + 0.55, loftY + 0.98, studyZ - 0.16);
    root.add(parchment, inkwell, quill, deskLantern);

    // Tall Multi-Shelf Bookshelf with Colorful Books
    const bookX = isStairOnLeft ? deckCenterX - 2.8 : deckCenterX + 2.8;
    const bookZ = deckMinZ + 0.65;
    const bCaseW = 1.75;
    const bCaseH = 2.45;
    const bCaseD = 0.44;

    const bCase = new THREE.Mesh(new THREE.BoxGeometry(bCaseW, bCaseH, bCaseD), furnitureWoodMat);
    bCase.position.set(bookX, loftY + bCaseH * 0.5 + 0.05, bookZ);
    bCase.castShadow = true;
    root.add(bCase);

    const bookColors = ['#991B1B', '#1E3A8A', '#065F46', '#78350F', '#4C1D95', '#B45309'];
    for (let shelf = 0; shelf < 4; shelf++) {
      const shelfY = loftY + 0.42 + shelf * 0.56;
      for (let bk = 0; bk < 7; bk++) {
        const bkColor = bookColors[(shelf + bk) % bookColors.length];
        const bkMat = new THREE.MeshStandardMaterial({ color: bkColor, roughness: 0.72 });
        const bkMesh = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.36 + (bk % 3) * 0.05, 0.26), bkMat);
        bkMesh.position.set(bookX - 0.65 + bk * 0.19, shelfY + 0.18, bookZ + 0.08);
        root.add(bkMesh);
      }
    }

    // 3. Washstand & Ceramic Basin
    const washX = isStairOnLeft ? stairMaxX + 0.9 : stairMinX - 0.9;
    const washZ = deckMinZ + 1.2;
    const washTable = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.78, 0.55), furnitureWoodMat);
    washTable.position.set(washX, loftY + 0.41, washZ);
    washTable.castShadow = true;
    const basinMat = new THREE.MeshStandardMaterial({ color: '#E0F2FE', roughness: 0.25 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.16, 0.14, 12, 1, true), basinMat);
    basin.position.set(washX - 0.12, loftY + 0.87, washZ);
    const pitcher = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.32, 10), basinMat);
    pitcher.position.set(washX + 0.22, loftY + 0.96, washZ);
    root.add(washTable, basin, pitcher);

    // 4. Large Armoire / Wardrobe with Iron Latches
    const armoireX = isStairOnLeft ? deckMaxX - 0.9 : deckMinX + 0.9;
    const armoireZ = deckMinZ + 0.75;
    const armoire = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.35, 0.62), timberMat);
    armoire.position.set(armoireX, loftY + 1.2, armoireZ);
    armoire.castShadow = true;
    const armoireCap = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.14, 0.72), furnitureWoodMat);
    armoireCap.position.set(armoireX, loftY + 2.42, armoireZ);
    const handleL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), ironMat);
    handleL.position.set(armoireX - 0.08, loftY + 1.2, armoireZ + 0.33);
    const handleR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.06), ironMat);
    handleR.position.set(armoireX + 0.08, loftY + 1.2, armoireZ + 0.33);
    root.add(armoire, armoireCap, handleL, handleR);

    // 5. Hallway Travel Chest / Trunk
    const chestX = deckCenterX;
    const chestZ = deckMaxZ - 0.65;
    const chestBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.54, 0.62), furnitureWoodMat);
    chestBody.position.set(chestX, loftY + 0.3, chestZ);
    chestBody.castShadow = true;
    const chestLid = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 1.15, 8, 1, false, 0, Math.PI), timberMat);
    chestLid.rotation.z = Math.PI * 0.5;
    chestLid.position.set(chestX, loftY + 0.58, chestZ);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.06), goldMat);
    clasp.position.set(chestX, loftY + 0.44, chestZ + 0.32);
    root.add(chestBody, chestLid, clasp);

    // 6. Upstairs Wall Torch / Lantern Sconces
    for (const sconceX of [deckMinX + 0.25, deckMaxX - 0.25]) {
      const sconceArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.06), ironMat);
      sconceArm.position.set(sconceX < 0 ? sconceX + 0.12 : sconceX - 0.12, loftY + 1.85, deckMinZ + 1.8);
      const sconceLantern = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), lanternGlowMat);
      sconceLantern.position.set(sconceX < 0 ? sconceX + 0.24 : sconceX - 0.24, loftY + 1.95, deckMinZ + 1.8);
      root.add(sconceArm, sconceLantern);
    }
  };

  // 5. Building-Specific Detailed Interiors & Animated NPCs
  if (spec.buildingType === 'tavern') {
    // A. Roaring Stone Fireplace on Back-Left Wall
    const hearth = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.6, 1.3), stoneMat);
    hearth.position.set(-3.2, floorY + 1.3, -halfD + 0.72);
    hearth.castShadow = true;
    const firebox = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 1.15, 0.65),
      new THREE.MeshBasicMaterial({ color: '#1A0F0A' })
    );
    firebox.position.set(-3.2, floorY + 0.62, -halfD + 1.12);
    const embers = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.42, 1),
      new THREE.MeshStandardMaterial({ color: '#FF6D00', emissive: '#FF3D00', emissiveIntensity: 2.1 })
    );
    embers.position.set(-3.2, floorY + 0.42, -halfD + 1.18);
    const mantleBeam = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.22, 1.5), timberMat);
    mantleBeam.position.set(-3.2, floorY + 1.65, -halfD + 0.75);
    root.add(hearth, firebox, embers, mantleBeam);

    // B. Long Oak Bar Counter + Stacked Kegs + Bartender Behind the Bar
    const barCounter = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.12, 0.95), furnitureWoodMat);
    barCounter.position.set(2.2, floorY + 0.56, -2.9);
    barCounter.castShadow = true;
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.12, 1.12), timberMat);
    barTop.position.set(2.2, floorY + 1.14, -2.9);
    root.add(barCounter, barTop);

    // Back bar kegs & bottle shelves
    for (const kx of [0.6, 2.2, 3.8]) {
      const keg = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.78, 10), furnitureWoodMat);
      keg.rotation.x = Math.PI / 2;
      keg.position.set(kx, floorY + 1.35, -halfD + 0.62);
      keg.castShadow = true;
      root.add(keg);
    }

    // Bartender NPC standing behind the bar counter
    const bartender = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_bartender',
      tunicColor: '#7C2D12',
      hairColor: '#451A03',
      apronColor: '#F5F5F4',
    });
    bartender.root.position.set(2.2, floorY, -4.15);
    root.add(bartender.root);

    // C. Multiple Dining Tables & Benches with Seated Patrons Chatting & Raising Mugs
    const tableCoords: [number, number][] = [
      [-3.7, -0.3],
      [-3.7, 2.7],
      [3.1, 0.2],
      [3.1, 2.9],
    ];
    const patronColors = ['#1E40AF', '#9A3412', '#166534', '#6B21A8', '#0F766E', '#991B1B'];
    const tavernPatrons: {
      head: THREE.Group;
      armR: THREE.Group;
      phase: number;
      customInst?: CustomModelInstance;
    }[] = [];
    tableCoords.forEach(([tx, tz], idx) => {
      addTableWithBenches(tx, tz, 2.2, 1.08, true);
      // 1-2 seated patrons per table
      for (const side of idx % 2 === 0 ? [-1, 1] : [1]) {
        const pIdx = tavernPatrons.length;
        const patronSeed = `patron_${pIdx % 6}`;
        const patron = buildMiniVillagerFigure({
          profileKeyOrSeed: patronSeed,
          tunicColor: patronColors[pIdx % patronColors.length],
          hairColor: pIdx % 2 === 0 ? '#3B2314' : '#B45309',
          seated: true,
        });
        patron.root.position.set(tx + (side > 0 ? -0.35 : 0.35), floorY, tz + side * 0.82);
        patron.root.rotation.y = side > 0 ? Math.PI : 0;
        const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.15, 8), goldMat);
        if (patron.rightHandBone) {
          mug.position.set(0, -0.02, 0.055);
          mug.rotation.x = Math.PI * 0.35;
          patron.rightHandBone.add(mug);
        } else {
          patron.armR.rotation.x = -0.85;
          mug.position.set(0, -0.44, 0.08);
          patron.armR.add(mug);
        }
        root.add(patron.root);
        tavernPatrons.push({
          head: patron.head,
          armR: patron.armR,
          phase: pIdx * 1.3,
          customInst: patron.customInst,
        });
      }
    });
    root.userData.tavernPatrons = tavernPatrons;
    root.userData.bartenderNpc = bartender;
    // Add a live Tavern Mandolin Bard by the hearth + Sweeper right outside the front step!
    const bard = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_tavern_bard',
      tunicColor: '#7E22CE',
      hairColor: '#5C3A21',
      hatColor: '#166534',
    });
    bard.root.position.set(-1.35, floorY, -halfD + 1.85);
    bard.root.rotation.y = 0.35;
    const mandolinGroup = new THREE.Group();
    const mBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshStandardMaterial({ color: '#9A5B25', roughness: 0.55 }));
    mBody.scale.set(0.95, 1.25, 0.45);
    const mNeck = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.04), timberMat);
    mNeck.position.y = 0.28;
    mandolinGroup.add(mBody, mNeck);
    mandolinGroup.position.set(0.06, 0.96, 0.24);
    mandolinGroup.rotation.set(0.18, 0.12, -0.52);
    bard.torso.add(mandolinGroup);
    root.add(bard.root);
    root.userData.mandolinBard = {
      torso: bard.torso,
      head: bard.head,
      armR: bard.armR,
      armL: bard.armL,
      customInst: bard.customInst,
      phase: 0.7,
    };

    // Someone sweeping the front stone entrance!
    const sweeper = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_tavern_sweeper',
      tunicColor: '#92400E',
      hairColor: '#451A03',
      apronColor: '#E7E5E4',
    });
    sweeper.root.position.set(doorHalfW + 0.95, 0, halfD + 1.15);
    sweeper.root.rotation.y = -0.35;
    const broomPivot = new THREE.Group();
    broomPivot.position.set(0, 0.85, 0.22);
    const broomShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 6), timberMat);
    broomShaft.rotation.x = 0.55;
    broomShaft.position.set(0, -0.22, 0.18);
    const broomHead = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: '#D4A857', roughness: 0.92 }));
    broomHead.position.set(0, -0.76, 0.55);
    broomPivot.add(broomShaft, broomHead);
    sweeper.torso.add(broomPivot);
    root.add(sweeper.root);
    root.userData.rakingVillager = {
      torso: sweeper.torso,
      armL: sweeper.armL,
      armR: sweeper.armR,
      rakePivot: broomPivot,
      customInst: sweeper.customInst,
    };

    // D. Second Story: Architectural Solid Staircase, Mezzanine Balustrade & Upstairs Patrons Drinking!
    populateSecondStory('tavern');
    const upTableX = 0.4;
    const upTableZ = -halfD + 2.4;
    const upTable = new THREE.Group();
    upTable.position.set(upTableX, loftY + 0.08, upTableZ);
    const upTop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 1.05), furnitureWoodMat);
    upTop.position.y = 0.74;
    upTable.add(upTop);
    for (const bx of [-0.4, 0.4]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.16, 8), goldMat);
      m.position.set(bx, 0.87, 0.12);
      upTable.add(m);
    }
    const upCandle = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 0.16, 8), lanternGlowMat);
    upCandle.position.set(0, 0.87, 0);
    upTable.add(upCandle);
    root.add(upTable);
    for (const [ui, uSide] of [[-1, -0.78], [1, 0.78]] as const) {
      const uPatron = buildMiniVillagerFigure({
        profileKeyOrSeed: `rpg_upstairs_patron_${ui > 0 ? 1 : 2}`,
        tunicColor: ui < 0 ? '#991B1B' : '#1E3A8A',
        hairColor: ui < 0 ? '#3B2314' : '#B45309',
        seated: true,
      });
      uPatron.root.position.set(upTableX + ui * 0.42, loftY + 0.08, upTableZ + uSide);
      uPatron.root.rotation.y = uSide > 0 ? Math.PI : 0;
      const uMug = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.15, 8), goldMat);
      if (uPatron.rightHandBone) {
        uMug.position.set(0, -0.02, 0.055);
        uPatron.rightHandBone.add(uMug);
      } else {
        uPatron.armR.add(uMug);
      }
      root.add(uPatron.root);
      tavernPatrons.push({
        head: uPatron.head,
        armR: uPatron.armR,
        phase: 3.1 + ui * 0.9,
        customInst: uPatron.customInst,
      });
    }
  } else if (spec.buildingType === 'blacksmith') {
    // A. Roaring Red-Hot Coal Forge with Chimney Hood, Rising Flame & Glowing Coals
    const forgeHearth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.25, 2.2), darkStoneMat);
    forgeHearth.position.set(-2.3, floorY + 0.62, -2.5);
    forgeHearth.castShadow = true;
    const forgeHood = new THREE.Mesh(new THREE.ConeGeometry(1.65, 1.85, 4), stoneMat);
    forgeHood.position.set(-2.3, floorY + 2.65, -2.5);
    forgeHood.rotation.y = Math.PI / 4;
    const redHotCoals = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.78, 1),
      new THREE.MeshStandardMaterial({
        color: '#FF5722',
        emissive: '#FF2A00',
        emissiveIntensity: 2.5,
        roughness: 0.3,
      })
    );
    redHotCoals.scale.set(1.25, 0.48, 1.15);
    redHotCoals.position.set(-2.3, floorY + 1.28, -2.35);
    const forgeFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.44, 0.85, 7),
      new THREE.MeshStandardMaterial({
        color: '#FFAB40',
        emissive: '#FF5722',
        emissiveIntensity: 2.2,
        transparent: true,
        opacity: 0.86,
        roughness: 0.2,
      })
    );
    forgeFlame.position.set(-2.3, floorY + 1.66, -2.35);
    root.add(forgeHearth, forgeHood, redHotCoals, forgeFlame);

    // B. Heavy Iron Anvil on Oak Stump beside the Forge with Bright Glowing Horseshoe on Top
    const anvilStump = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.64, 10), timberMat);
    anvilStump.position.set(-0.2, floorY + 0.32, -0.75);
    const anvilBody = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.38, 0.42), ironMat);
    anvilBody.position.set(-0.2, floorY + 0.82, -0.75);
    anvilBody.castShadow = true;
    const anvilHorn = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 6), ironMat);
    anvilHorn.rotation.z = -Math.PI / 2;
    anvilHorn.position.set(0.42, floorY + 0.85, -0.75);
    const hotShoeMat = new THREE.MeshStandardMaterial({
      color: '#FFB74D',
      emissive: '#FF4500',
      emissiveIntensity: 3.4,
      roughness: 0.2,
    });
    const anvilHorseshoe = new THREE.Mesh(
      new THREE.TorusGeometry(0.13, 0.03, 8, 16, Math.PI * 1.45),
      hotShoeMat
    );
    anvilHorseshoe.rotation.x = Math.PI * 0.5;
    anvilHorseshoe.rotation.z = -Math.PI * 0.22;
    anvilHorseshoe.position.set(-0.18, floorY + 1.03, -0.75);
    root.add(anvilStump, anvilBody, anvilHorn, anvilHorseshoe);

    // C. Animated Blacksmith Standing beside Anvil Hammering the Glowing Horseshoe (with Anvil Spark Bursts + Furnace Sparks!)
    const smith = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_blacksmith',
      tunicColor: '#44403C',
      hairColor: '#1C1917',
      skinColor: '#E0AC8B',
      apronColor: '#5C3419',
    });
    smith.root.position.set(-0.32, floorY, -1.55);
    smith.root.rotation.y = Math.atan2(-0.18 - -0.32, -0.75 - -1.55); // faces directly toward the anvil top!

    const hammerGroup = new THREE.Group();
    const hHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.44, 6), timberMat);
    hHandle.rotation.x = Math.PI * 0.42;
    hHandle.position.set(0, -0.02, 0.22);
    const hHead = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.22), ironMat);
    hHead.position.set(0, 0.04, 0.42);
    hammerGroup.add(hHandle, hHead);
    if (smith.rightHandBone) {
      hammerGroup.position.set(0, -0.02, 0.02);
      smith.rightHandBone.add(hammerGroup);
    } else {
      hammerGroup.position.set(0, -0.4, 0.12);
      smith.armR.add(hammerGroup);
    }
    root.add(smith.root);

    // Rising Sparks from BOTH the roaring coal forge and the glowing horseshoe on the anvil!
    const sparksGroup = new THREE.Group();
    sparksGroup.position.set(-0.18, floorY + 1.08, -0.75);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#FDE047' });
    const sparkDirections: [number, number, number][] = [];
    for (let sp = 0; sp < 16; sp++) {
      const ang = (sp / 16) * Math.PI * 2;
      const spMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.044, 0), sparkMat);
      sparksGroup.add(spMesh);
      sparkDirections.push([
        Math.cos(ang) * (0.35 + (sp % 3) * 0.14),
        0.55 + (sp % 4) * 0.22,
        Math.sin(ang) * (0.35 + ((sp + 1) % 3) * 0.14),
      ]);
    }
    const forgeSparksGroup = new THREE.Group();
    forgeSparksGroup.position.set(-2.3, floorY + 1.4, -2.35);
    for (let sp = 0; sp < 10; sp++) {
      const spMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.038, 0), sparkMat);
      forgeSparksGroup.add(spMesh);
    }
    root.add(sparksGroup, forgeSparksGroup);

    root.userData.blacksmithHammerer = {
      armR: smith.armR,
      torso: smith.torso,
      head: smith.head,
      customInst: smith.customInst,
      hotBlade: anvilHorseshoe,
      forgeFlame,
      sparksGroup,
      forgeSparksGroup,
      sparkDirections,
    };

    // D. Weapon Racks, Quenching Barrel & Workbenches
    const quenchBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.4, 0.88, 10), furnitureWoodMat);
    quenchBarrel.position.set(1.1, floorY + 0.44, -1.2);
    const weaponRack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.55, 0.45), timberMat);
    weaponRack.position.set(2.8, floorY + 0.78, -halfD + 0.55);
    root.add(quenchBarrel, weaponRack);
    addTableWithBenches(2.9, 1.4, 2.2, 1.0, true);
  } else if (spec.buildingType === 'apothecary') {
    // Creepy Old Lady Alchemist, Bubbling Cauldron, Bunsen Burner & Potion/Herb/Spell Shelves
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.02, 0.92), timberMat);
    counter.position.set(-0.8, floorY + 0.51, -2.3);
    counter.castShadow = true;
    root.add(counter);

    // Tall apothecary shelves filled with colorful glowing potions, herb bundles & spell scrolls
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.35, 0.48), furnitureWoodMat);
    shelf.position.set(-1.0, floorY + 1.2, -halfD + 0.48);
    root.add(shelf);
    const pColors = ['#10B981', '#EC4899', '#8B5CF6', '#38BDF8', '#F59E0B'];
    for (let sh = 0; sh < 3; sh++) {
      for (let b = 0; b < 6; b++) {
        const col = pColors[(sh * 2 + b) % pColors.length];
        const pMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.8, roughness: 0.2 });
        const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 8), pMat);
        vial.position.set(-2.6 + b * 0.62, floorY + 0.65 + sh * 0.62, -halfD + 0.62);
        root.add(vial);
      }
    }
    // Spell scroll + glowing crystal + Brass Bunsen-style Burner heating a glass flask on the counter
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.44, 8), new THREE.MeshStandardMaterial({ color: '#FEF3C7', roughness: 0.8 }));
    scroll.rotation.z = Math.PI * 0.5;
    scroll.position.set(-1.7, floorY + 1.08, -2.2);
    const burnerBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.08, 10), ironMat);
    burnerBase.position.set(0.25, floorY + 1.06, -2.25);
    const burnerTube = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.24, 8), goldMat);
    burnerTube.position.set(0.25, floorY + 1.2, -2.25);
    const burnerFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.045, 0.14, 8),
      new THREE.MeshStandardMaterial({ color: '#38BDF8', emissive: '#0EA5E9', emissiveIntensity: 2.6, transparent: true, opacity: 0.88 })
    );
    burnerFlame.position.set(0.25, floorY + 1.38, -2.25);
    const retortFlask = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#A855F7', emissive: '#9333EA', emissiveIntensity: 1.2, transparent: true, opacity: 0.78 })
    );
    retortFlask.position.set(0.25, floorY + 1.54, -2.25);
    root.add(scroll, burnerBase, burnerTube, burnerFlame, retortFlask);

    // Bubbling Cast-Iron Cauldron over embers
    const cauldron = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), ironMat);
    cauldron.scale.set(1.0, 0.85, 1.0);
    cauldron.position.set(1.8, floorY + 0.52, -1.6);
    const brewSurface = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: '#34D399', emissive: '#10B981', emissiveIntensity: 1.6 })
    );
    brewSurface.position.set(1.8, floorY + 0.86, -1.6);
    root.add(cauldron, brewSurface);

    // Creepy Old Lady Alchemist stirring the cauldron
    const oldWitch = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_apothecary_oldlady',
      tunicColor: '#3B0764',
      hairColor: '#CBD5E1',
      apronColor: '#1E293B',
      hatColor: '#1E1B4B',
    });
    oldWitch.root.position.set(0.95, floorY, -1.65);
    oldWitch.root.rotation.y = Math.PI * 0.5;
    const ladle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6), timberMat);
    ladle.rotation.x = Math.PI * 0.36;
    ladle.position.set(0, -0.1, 0.42);
    if (oldWitch.rightHandBone) {
      oldWitch.rightHandBone.add(ladle);
    } else {
      oldWitch.armR.add(ladle);
    }
    root.add(oldWitch.root);
    root.userData.potionBrewerNpc = {
      torso: oldWitch.torso,
      head: oldWitch.head,
      armR: oldWitch.armR,
      customInst: oldWitch.customInst,
      burnerFlame,
      brewSurface,
    };
    populateSecondStory('apothecary');
  } else if (spec.buildingType === 'bakery') {
    // Glowing Brick Bakehouse Oven + Baker pulling fresh Bread Loaf out + Baskets & Shelves of Baked Goods
    const ovenBody = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.0), stoneMat);
    ovenBody.position.set(-2.4, floorY + 1.1, -3.2);
    ovenBody.castShadow = true;
    const ovenFire = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#FB923C', emissive: '#EA580C', emissiveIntensity: 2.3 })
    );
    ovenFire.position.set(-2.4, floorY + 0.95, -2.25);
    root.add(ovenBody, ovenFire);

    // Counter & Shelves brimming with Golden Loaves, Pastries & Woven Baskets
    const bakeCounter = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.98, 0.95), furnitureWoodMat);
    bakeCounter.position.set(1.6, floorY + 0.49, -1.5);
    root.add(bakeCounter);
    const breadMat = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.72 });
    const pastryMat = new THREE.MeshStandardMaterial({ color: '#FBBF24', roughness: 0.65 });
    for (let i = 0; i < 6; i++) {
      const loaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), i % 2 === 0 ? breadMat : pastryMat);
      loaf.scale.set(1.35, 0.72, 0.85);
      loaf.position.set(0.35 + i * 0.5, floorY + 1.06, -1.45);
      root.add(loaf);
    }
    // Back bread rack + front wicker bread baskets
    const rack = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.0, 0.44), timberMat);
    rack.position.set(1.8, floorY + 1.0, -halfD + 0.46);
    root.add(rack);
    for (let sh = 0; sh < 3; sh++) {
      for (let b = 0; b < 4; b++) {
        const bLoaf = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), breadMat);
        bLoaf.scale.set(1.4, 0.7, 0.85);
        bLoaf.position.set(0.7 + b * 0.72, floorY + 0.52 + sh * 0.58, -halfD + 0.58);
        root.add(bLoaf);
      }
    }

    // Baker NPC pulling fresh bread loaf from the oven on a long wooden baker's peel!
    const baker = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_baker',
      tunicColor: '#F5F5F4',
      hairColor: '#78350F',
      apronColor: '#E7E5E4',
    });
    baker.root.position.set(-2.2, floorY, -0.7);
    baker.root.rotation.y = Math.PI; // faces the glowing brick oven
    const peelGroup = new THREE.Group();
    const peelPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 1.35, 6), timberMat);
    peelPole.rotation.x = Math.PI * 0.48;
    peelPole.position.set(0, -0.02, 0.55);
    const peelBlade = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.42), furnitureWoodMat);
    peelBlade.position.set(0, -0.04, 1.24);
    const hotLoaf = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), breadMat);
    hotLoaf.scale.set(1.3, 0.72, 0.9);
    hotLoaf.position.set(0, 0.05, 1.24);
    peelGroup.add(peelPole, peelBlade, hotLoaf);
    if (baker.rightHandBone) {
      baker.rightHandBone.add(peelGroup);
    } else {
      baker.armR.add(peelGroup);
    }
    root.add(baker.root);
    root.userData.bakerNpc = {
      torso: baker.torso,
      head: baker.head,
      armR: baker.armR,
      peelGroup,
      customInst: baker.customInst,
    };
    populateSecondStory('bakery');
  } else if (spec.buildingType === 'butcher') {
    // Butcher counter, cleaver chopping block, aproned butcher & HANGING SAUSAGES right inside the front window!
    const butcherCounter = new THREE.Mesh(new THREE.BoxGeometry(3.7, 1.0, 0.95), furnitureWoodMat);
    butcherCounter.position.set(-1.2, floorY + 0.5, -2.1);
    root.add(butcherCounter);
    const blockStump = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.84, 10), timberMat);
    blockStump.position.set(1.8, floorY + 0.42, -1.2);
    const cleaver = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.03), ironMat);
    cleaver.position.set(1.8, floorY + 0.9, -1.2);
    cleaver.rotation.z = 0.25;
    root.add(blockStump, cleaver);

    // Front Window Sausage Display Rack hanging unmistakably inside front-left & front-right windows
    const sausageMat = new THREE.MeshStandardMaterial({ color: '#B44332', roughness: 0.45 });
    const hamMat = new THREE.MeshStandardMaterial({ color: '#C2594A', roughness: 0.55 });
    for (const wx of [-frontSegCenter, frontSegCenter]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 6), ironMat);
      bar.rotation.z = Math.PI * 0.5;
      bar.position.set(wx, floorY + 2.02, halfD - 0.34);
      root.add(bar);
      for (let sIdx = -2; sIdx <= 2; sIdx++) {
        const link = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.24, 5, 8), sIdx === 0 ? hamMat : sausageMat);
        link.position.set(wx + sIdx * 0.22, floorY + 1.72, halfD - 0.34);
        link.rotation.z = Math.sin(sIdx) * 0.12;
        root.add(link);
      }
    }

    const butcherNpc = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_butcher',
      tunicColor: '#F5F5F4',
      hairColor: '#451A03',
      apronColor: '#991B1B',
    });
    butcherNpc.root.position.set(-1.1, floorY, -3.15);
    root.add(butcherNpc.root);
    root.userData.bartenderNpc = butcherNpc;
    populateSecondStory('butcher');
  } else if (spec.buildingType === 'greengrocer') {
    // Overflowing Indoor & Outdoor Produce Stalls + Browsing Village Shoppers!
    const stall = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.94, 0.98), furnitureWoodMat);
    stall.position.set(0.6, floorY + 0.47, -2.1);
    root.add(stall);
    const appleMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.45 });
    const cabbageMat = new THREE.MeshStandardMaterial({ color: '#4ADE80', roughness: 0.65 });
    const pumpkinMat = new THREE.MeshStandardMaterial({ color: '#EA580C', roughness: 0.55 });
    const addCrate = (cx: number, cy: number, cz: number, mat: THREE.Material) => {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.56), timberMat);
      crate.position.set(cx, cy + 0.14, cz);
      root.add(crate);
      for (let g = 0; g < 3; g++) {
        const item = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), mat);
        item.position.set(cx - 0.18 + g * 0.18, cy + 0.32, cz);
        root.add(item);
      }
    };
    addCrate(-0.5, floorY + 0.94, -2.1, appleMat);
    addCrate(0.55, floorY + 0.94, -2.1, cabbageMat);
    addCrate(1.6, floorY + 0.94, -2.1, pumpkinMat);
    // Outdoor front porch display crates right beneath the front windows
    addCrate(-frontSegCenter, 0.08, halfD + 0.85, appleMat);
    addCrate(frontSegCenter, 0.08, halfD + 0.85, pumpkinMat);

    const grocerNpc = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_greengrocer',
      tunicColor: '#15803D',
      hairColor: '#5C3A21',
      apronColor: '#FDE68A',
    });
    grocerNpc.root.position.set(0.6, floorY, -3.2);
    root.add(grocerNpc.root);
    root.userData.bartenderNpc = grocerNpc;

    // Customer outdoors inspecting the fresh produce crates!
    const shopper = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_grocer_shopper',
      tunicColor: '#B45309',
      hairColor: '#3B2314',
      apronColor: '#FEF3C7',
    });
    shopper.root.position.set(-frontSegCenter, 0, halfD + 1.85);
    shopper.root.rotation.y = Math.PI;
    root.add(shopper.root);
    root.userData.tavernPatrons = [
      { head: shopper.head, armR: shopper.armR, phase: 1.4, customInst: shopper.customInst },
    ];
    populateSecondStory('greengrocer');
  } else {
    // Cottage, Stone Temple, Sci-Fi Outpost, or Modern Lodge Interior Furnishings
    addTableWithBenches(-2.1, -0.6, 2.2, 1.05, true);
    addTableWithBenches(2.2, 1.2, 2.0, 0.95, true);

    if (isTemple) {
      const altar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.92, 8), stoneMat);
      altar.position.set(0, floorY + 0.46, -2.4);
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({ color: '#34D399', emissive: '#10B981', emissiveIntensity: 1.5 })
      );
      crystal.position.set(0, floorY + 1.45, -2.4);
      crystal.userData.floatSpin = true;
      root.add(altar, crystal);
    } else {
      if (isTwoStory) {
        populateSecondStory(spec.buildingType);
      }

      if (isScifi) {
        const holoBase = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.85, 12), stoneMat);
        holoBase.position.set(0, floorY + 0.42, -1.8);
        const holoGlobe = new THREE.Mesh(
          new THREE.SphereGeometry(0.62, 14, 12),
          new THREE.MeshStandardMaterial({
            color: '#38BDF8',
            emissive: '#0284C7',
            emissiveIntensity: 1.4,
            wireframe: true,
          })
        );
        holoGlobe.position.set(0, floorY + 1.38, -1.8);
        holoGlobe.userData.floatSpin = true;
        root.add(holoBase, holoGlobe);
      } else {
        // Lit Autumn Fireplace for Cozy Cottage
        const hearth = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.2, 1.05), stoneMat);
        hearth.position.set(0, floorY + 1.1, -halfD + 0.62);
        const embers = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.36, 0),
          new THREE.MeshStandardMaterial({ color: '#FF6D00', emissive: '#FF3D00', emissiveIntensity: 2.1 })
        );
        embers.position.set(0, floorY + 0.42, -halfD + 0.96);
        root.add(hearth, embers);
      }
    }
  }

  // 6. Storybook Swept Flared-Skirt Roof (sits proudly atop overhanging upper story!)
  const cutawayRoofGroup = isOrganicVillage && !isTemple
    ? createStorybookSweptRoofGroup({
        halfW: upperHalfW,
        halfD: upperHalfD,
        peakH: spec.buildingType === 'tavern' ? 3.95 : 3.35,
        floorY,
        wallH,
        roofMat,
        timberMat,
        wallMat,
        stoneMat,
        darkStoneMat,
        windowGlassMat,
        buildingType: spec.buildingType,
        entitySeed,
        tagArchPart,
      })
    : (() => {
        const g = new THREE.Group();
        const roofPeakH = spec.buildingType === 'tavern' ? 3.2 : 2.6;
        const roofCone = new THREE.Mesh(
          new THREE.ConeGeometry(Math.max(halfW, halfD) * 1.46, roofPeakH, 4, 4),
          roofMat
        );
        roofCone.position.y = floorY + wallH + roofPeakH * 0.48;
        roofCone.rotation.y = Math.PI / 4;
        roofCone.scale.set((halfW + 0.55) / Math.max(halfW, halfD), 1, (halfD + 0.55) / Math.max(halfW, halfD));
        roofCone.castShadow = true;
        tagArchPart(roofCone, 'roofMain', 'Pitched Roof', 'roof', true);
        g.add(roofCone);
        return g;
      })();

  // Hand-carved hanging trade sign on chunky beveled timber bracket (mounted off to one side of front overhang!)
  const signBoard = isOrganicVillage
    ? createHandCarvedSignboardMesh(
        spec.buildingType,
        floorY,
        wallH,
        upperHalfD + 0.14,
        timberMat,
        ironMat,
        goldMat,
        tagArchPart,
        entitySeed
      )
    : (() => {
        const sb = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.58, 0.14, 4, 2, 1), goldMat);
        sb.position.set(0, floorY + wallH - 0.15, halfD + 0.32);
        tagArchPart(sb, 'signBoard', 'Hanging Signboard', 'sign', true);
        return sb;
      })();
  if (isOrganicVillage) {
    // Offset sign slightly to the front-right corner so it frames the street view without blocking center bay!
    signBoard.position.x = (entitySeed % 2 === 0 ? 1 : -1) * Math.max(doorHalfW + 0.85, upperHalfW * 0.62);
  }
  root.add(signBoard, cutawayRoofGroup);

  // 7. Environmental Storytelling Perimeter Life (real 3D climbing ivy, eave drapes, mossy boulders,
  // leaning ladders, stacked barrels, apple handcarts, and swaying laundry clotheslines!)
  let swayHandles: StorybookClothSwayHandle[] = [];
  if (isOrganicVillage && !isTemple) {
    swayHandles = attachStorybookPerimeterLife({
      root,
      halfW,
      halfD,
      doorHalfW,
      floorY,
      loftY,
      wallH,
      isTwoStory,
      jettyOut,
      buildingType: spec.buildingType,
      seed: entitySeed,
      timberMat,
      woodMat: furnitureWoodMat,
      ironMat,
      stoneMat,
      mossMat,
    });
  }

  // Safety guarantee: populate white vertex colors on any un-colored mesh whose material uses vertexColors: true
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || !m.geometry || !m.material) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if ((mat as THREE.MeshStandardMaterial).vertexColors && !m.geometry.getAttribute('color')) {
      const count = m.geometry.getAttribute('position')?.count ?? 0;
      if (count > 0) {
        const white = new Float32Array(count * 3);
        white.fill(1.0);
        m.geometry.setAttribute('color', new THREE.BufferAttribute(white, 3));
      }
    }
  });

  root.userData.walkInBuilding = true;
  root.userData.walkInSpec = spec;
  root.userData.cutawayRoofGroup = cutawayRoofGroup;
  root.userData.frontDoorPivot = frontDoorPivot;
  root.userData.chimneyTopLocalPos = new THREE.Vector3(-upperHalfW * 0.48, floorY + wallH + 3.65, -upperHalfD * 0.44);
  if (cutawayRoofGroup.userData.chimneySmokePuffs) {
    root.userData.chimneySmokePuffs = cutawayRoofGroup.userData.chimneySmokePuffs;
  }
  if (swayHandles.length > 0) {
    root.userData.swayingClothItems = swayHandles;
  }
  return root;
}

export function updateRpgLivingVillageAnimations(mesh: THREE.Object3D, elapsed: number): void {
  const ud = mesh.userData;
  if (!ud) return;
  const prevElapsed = typeof ud._prevRpgElapsed === 'number' ? ud._prevRpgElapsed : elapsed - 0.016;
  const dt = THREE.MathUtils.clamp(elapsed - prevElapsed, 0.001, 0.05);
  ud._prevRpgElapsed = elapsed;

  // 1. Blacksmith hammering a glowing red-hot horseshoe on the anvil with rising anvil & forge embers
  if (ud.blacksmithHammerer) {
    const bh = ud.blacksmithHammerer as {
      armR: THREE.Group;
      torso: THREE.Group;
      head: THREE.Group;
      customInst?: CustomModelInstance;
      hotBlade: THREE.Mesh;
      forgeFlame?: THREE.Mesh;
      sparksGroup: THREE.Group;
      forgeSparksGroup?: THREE.Group;
      sparkDirections: [number, number, number][];
    };
    const strikePeriod = 1.15;
    const phase = (elapsed % strikePeriod) / strikePeriod;
    // Lift high on 0..0.55, snap strike down onto anvil on 0.55..0.72, recoil bounce 0.72..1.0
    const strikeCurve =
      phase < 0.55
        ? -Math.sin((phase / 0.55) * Math.PI * 0.5) * 0.95
        : phase < 0.72
          ? -0.95 + ((phase - 0.55) / 0.17) * 1.18
          : 0.23 - ((phase - 0.72) / 0.28) * 0.23;
    const hitFlash = phase >= 0.68 && phase <= 0.95 ? 1 - (phase - 0.68) / 0.27 : 0.15;

    if (bh.customInst) {
      bh.customInst.setAction('tinker', 0.12);
      bh.customInst.setHeadLookTarget(0.06 * Math.sin(elapsed * 2.5), -0.22, 0.85);
      bh.customInst.update(dt, 1.35);
    } else {
      bh.armR.rotation.x = -0.7 + strikeCurve;
      bh.torso.rotation.x = 0.12 + Math.max(0, strikeCurve) * 0.14;
      bh.head.rotation.x = 0.18;
    }

    if (bh.forgeFlame) {
      bh.forgeFlame.scale.set(
        1 + Math.sin(elapsed * 9.5) * 0.12,
        1 + Math.cos(elapsed * 11.2) * 0.18,
        1 + Math.sin(elapsed * 8.1) * 0.12
      );
    }

    bh.sparksGroup.visible = true;
    const children = bh.sparksGroup.children;
    for (let i = 0; i < children.length; i++) {
      const sp = children[i];
      const dir = bh.sparkDirections[i] ?? [0.2, 0.8, 0.2];
      const emberT = phase >= 0.68 ? (phase - 0.68) / 0.32 : (phase + i / children.length) % 1;
      sp.position.set(
        dir[0] * emberT + Math.sin(elapsed * 4.5 + i) * 0.05,
        dir[1] * emberT * 0.95,
        dir[2] * emberT + Math.cos(elapsed * 4.2 + i) * 0.05
      );
      sp.scale.setScalar(Math.max(0.06, (0.9 + hitFlash * 0.75) * (1.15 - emberT * 0.95)));
    }
    if (bh.forgeSparksGroup) {
      const fChildren = bh.forgeSparksGroup.children;
      for (let i = 0; i < fChildren.length; i++) {
        const sp = fChildren[i];
        const dir = bh.sparkDirections[i % bh.sparkDirections.length] ?? [0.15, 0.9, 0.15];
        const ft = (elapsed * 0.6 + i / fChildren.length) % 1;
        sp.position.set(dir[0] * ft * 0.6, dir[1] * ft * 1.25, dir[2] * ft * 0.6);
        sp.scale.setScalar(Math.max(0.08, 1.1 - ft * 0.9));
      }
    }

    const mat = bh.hotBlade.material as THREE.MeshStandardMaterial;
    if (mat && 'emissiveIntensity' in mat) {
      mat.emissiveIntensity = 3.0 + hitFlash * 1.6 + Math.sin(elapsed * 6.5) * 0.4;
    }
  }

  // 2. Tavern seated patrons chatting & toasting mugs + Bartender wiping bar + Mandolin Bard
  if (ud.tavernPatrons) {
    const patrons = ud.tavernPatrons as {
      head: THREE.Group;
      armR: THREE.Group;
      phase: number;
      customInst?: CustomModelInstance;
    }[];
    for (let i = 0; i < patrons.length; i++) {
      const p = patrons[i];
      if (p.customInst) {
        p.customInst.setAction('sit', 0.12);
        p.customInst.setHeadLookTarget(
          Math.sin(elapsed * 1.4 + p.phase) * 0.32,
          Math.cos(elapsed * 1.9 + p.phase) * 0.08,
          0.75
        );
        p.customInst.setSeatedWave(Math.sin(elapsed * 1.3 + p.phase) > 0.35);
        p.customInst.update(dt, 1);
      } else {
        p.head.rotation.y = Math.sin(elapsed * 1.7 + p.phase) * 0.28;
        p.head.rotation.x = Math.cos(elapsed * 2.3 + p.phase) * 0.08;
        const toastWave = Math.max(0, Math.sin(elapsed * 1.4 + p.phase));
        p.armR.rotation.x = -0.85 - toastWave * 0.52;
      }
    }
  }
  if (ud.bartenderNpc) {
    const bt = ud.bartenderNpc as {
      root: THREE.Group;
      head: THREE.Group;
      armR: THREE.Group;
      customInst?: CustomModelInstance;
    };
    bt.root.rotation.y = Math.sin(elapsed * 0.9) * 0.32;
    if (bt.customInst) {
      bt.customInst.setAction('tinker', 0.12);
      bt.customInst.setHeadLookTarget(Math.cos(elapsed * 1.5) * 0.28, -0.08, 0.72);
      bt.customInst.setWaveOverlay(Math.sin(elapsed * 0.9) > 0.55);
      bt.customInst.update(dt, 0.85);
    } else {
      bt.head.rotation.y = Math.cos(elapsed * 1.5) * 0.25;
      bt.armR.rotation.z = Math.sin(elapsed * 4.5) * 0.24;
    }
  }
  if (ud.mandolinBard) {
    const mb = ud.mandolinBard as {
      torso: THREE.Group;
      head: THREE.Group;
      armR: THREE.Group;
      armL?: THREE.Group;
      customInst?: CustomModelInstance;
      phase: number;
    };
    const strum = Math.sin(elapsed * 8.2 + mb.phase);
    const sway = Math.sin(elapsed * 2.4 + mb.phase);
    if (mb.customInst) {
      mb.customInst.setAction('idle', 0.12);
      mb.customInst.setHeadLookTarget(sway * 0.24, Math.sin(elapsed * 3.8) * 0.12, 0.75);
      mb.customInst.setWaveOverlay(true);
      mb.customInst.update(dt, 1.15);
    } else {
      mb.torso.rotation.z = sway * 0.06;
      mb.head.rotation.y = sway * 0.22;
      mb.armR.rotation.x = -0.92 + strum * 0.22;
      if (mb.armL) mb.armL.rotation.x = -0.78;
    }
  }

  // 2b. Apothecary Old Lady Potion Brewer + Cauldron & Bunsen Burner
  if (ud.potionBrewerNpc) {
    const pb = ud.potionBrewerNpc as {
      torso: THREE.Group;
      head: THREE.Group;
      armR: THREE.Group;
      customInst?: CustomModelInstance;
      burnerFlame: THREE.Mesh;
      brewSurface: THREE.Mesh;
    };
    const stir = Math.sin(elapsed * 2.9);
    if (pb.customInst) {
      pb.customInst.setAction('tinker', 0.12);
      pb.customInst.setHeadLookTarget(stir * 0.18, -0.22, 0.7);
      pb.customInst.update(dt, 0.9);
    } else {
      pb.torso.rotation.x = 0.22 + Math.sin(elapsed * 1.8) * 0.04;
      pb.torso.rotation.y = stir * 0.16;
      pb.armR.rotation.x = -0.82 + Math.cos(elapsed * 2.9) * 0.18;
      pb.head.rotation.y = stir * 0.22;
    }
    pb.burnerFlame.scale.set(1 + Math.sin(elapsed * 14) * 0.14, 1 + Math.cos(elapsed * 17) * 0.22, 1);
    pb.brewSurface.position.y = pb.brewSurface.position.y * 0 + (pb.brewSurface.userData.baseY ?? pb.brewSurface.position.y);
    pb.brewSurface.userData.baseY ??= pb.brewSurface.position.y;
    pb.brewSurface.scale.set(1 + Math.sin(elapsed * 4.5) * 0.04, 1, 1 + Math.cos(elapsed * 4.5) * 0.04);
  }

  // 2c. Baker pulling fresh crusty loaf from brick oven
  if (ud.bakerNpc) {
    const bk = ud.bakerNpc as {
      torso: THREE.Group;
      head: THREE.Group;
      armR: THREE.Group;
      peelGroup: THREE.Group;
      customInst?: CustomModelInstance;
    };
    const drawCycle = Math.sin(elapsed * 1.45);
    if (bk.customInst) {
      bk.customInst.setAction('tinker', 0.12);
      bk.customInst.setHeadLookTarget(drawCycle * 0.15, -0.1, 0.8);
      bk.customInst.update(dt, 0.85);
    } else {
      bk.torso.rotation.x = 0.08 + drawCycle * 0.08;
      bk.armR.rotation.x = -0.65 + drawCycle * 0.22;
    }
    bk.peelGroup.position.z = 0.02 + drawCycle * 0.22;
  }

  // 3. Villager raking or sweeping front porch
  if (ud.rakingVillager) {
    const rv = ud.rakingVillager as {
      torso: THREE.Group;
      armL: THREE.Group;
      armR: THREE.Group;
      rakePivot: THREE.Group;
      customInst?: CustomModelInstance;
    };
    const sweep = Math.sin(elapsed * 2.8);
    if (rv.customInst) {
      rv.customInst.setAction('rake', 0.12);
      rv.customInst.setHeadLookTarget(sweep * 0.18, -0.18, 0.65);
      rv.customInst.update(dt, 1);
    } else {
      rv.torso.rotation.y = sweep * 0.24;
      rv.torso.rotation.x = 0.12 + Math.abs(sweep) * 0.08;
    }
    rv.rakePivot.rotation.x = sweep * 0.28;
    rv.rakePivot.rotation.z = Math.cos(elapsed * 2.8) * 0.16;
  }

  // 3b. Old Lady Beating Hanging Rug on Wire with a Broom
  if (ud.rugBeatingLady) {
    const rb = ud.rugBeatingLady as {
      torso: THREE.Group;
      armR: THREE.Group;
      rugPivot: THREE.Group;
      customInst?: CustomModelInstance;
    };
    const beatT = (elapsed * 1.4) % 1;
    const whack = beatT < 0.6 ? -Math.sin((beatT / 0.6) * Math.PI * 0.5) * 0.85 : -0.85 + ((beatT - 0.6) / 0.4) * 1.05;
    if (rb.customInst) {
      rb.customInst.setAction('tinker', 0.12);
      rb.customInst.update(dt, 1.15);
    } else {
      rb.armR.rotation.x = -0.65 + whack;
      rb.torso.rotation.x = 0.16 + Math.max(0, whack) * 0.12;
    }
    const recoil = beatT > 0.85 ? Math.sin(((beatT - 0.85) / 0.15) * Math.PI) * 0.26 : Math.sin(elapsed * 1.6) * 0.04;
    rb.rugPivot.rotation.x = recoil;
  }

  // 3c. Woodsman Chopping Firewood on Stump
  if (ud.woodChopper) {
    const wc = ud.woodChopper as {
      torso: THREE.Group;
      armR: THREE.Group;
      customInst?: CustomModelInstance;
    };
    const chopT = (elapsed * 0.95) % 1;
    const swing = chopT < 0.65 ? -Math.sin((chopT / 0.65) * Math.PI * 0.5) * 1.25 : -1.25 + ((chopT - 0.65) / 0.35) * 1.52;
    if (wc.customInst) {
      wc.customInst.setAction('tinker', 0.12);
      wc.customInst.update(dt, 1.25);
    } else {
      wc.armR.rotation.x = -0.5 + swing;
      wc.torso.rotation.x = Math.max(0, swing) * 0.18;
    }
  }

  // 3d. Gossiping Villagers Cluster
  if (ud.gossipCluster) {
    const gossips = ud.gossipCluster as {
      torso: THREE.Group;
      head: THREE.Group;
      armR: THREE.Group;
      phase: number;
      customInst?: CustomModelInstance;
    }[];
    for (const g of gossips) {
      const talk = Math.sin(elapsed * 3.4 + g.phase);
      if (g.customInst) {
        g.customInst.setAction('idle', 0.12);
        g.customInst.setHeadLookTarget(talk * 0.28, Math.cos(elapsed * 4.2 + g.phase) * 0.12, 0.8);
        g.customInst.setWaveOverlay(talk > 0.35);
        g.customInst.update(dt, 1);
      } else {
        g.head.rotation.y = talk * 0.28;
        g.head.rotation.x = Math.cos(elapsed * 4.5 + g.phase) * 0.1;
        g.armR.rotation.x = -0.45 + Math.max(0, talk) * -0.42;
      }
    }
  }

  // 3e. Children Playing Chase / Hide-and-Seek Loop
  if (ud.chaseKids) {
    const kids = ud.chaseKids as {
      pivot: THREE.Group;
      radiusX: number;
      radiusZ: number;
      speed: number;
      offset: number;
      customInst?: CustomModelInstance;
    }[];
    for (const k of kids) {
      const ang = elapsed * k.speed + k.offset;
      const nx = Math.cos(ang) * k.radiusX;
      const nz = Math.sin(ang * 2) * k.radiusZ * 0.55;
      const dx = -Math.sin(ang) * k.radiusX * k.speed;
      const dz = Math.cos(ang * 2) * k.radiusZ * 0.55 * 2 * k.speed;
      k.pivot.position.set(nx, Math.abs(Math.sin(elapsed * 9.5 + k.offset)) * 0.14, nz);
      k.pivot.rotation.y = Math.atan2(dx, dz);
      if (k.customInst) {
        k.customInst.setAction('run', 0.12);
        k.customInst.update(dt, 1.35);
      }
    }
  }

  // 3f. Child Splashing in Shallow River Bend
  if (ud.splashingChild) {
    const sc = ud.splashingChild as {
      childRoot: THREE.Group;
      splashRing: THREE.Mesh;
      drops: THREE.Group;
      customInst?: CustomModelInstance;
    };
    const splashPhase = (elapsed * 1.9) % 1;
    sc.childRoot.position.y = Math.abs(Math.sin(elapsed * 6.0)) * 0.18;
    sc.childRoot.rotation.y = Math.sin(elapsed * 1.8) * 0.38;
    if (sc.customInst) {
      sc.customInst.setAction('jump', 0.12);
      sc.customInst.update(dt, 1.2);
    }
    const rScale = 0.55 + splashPhase * 1.45;
    sc.splashRing.scale.set(rScale, 1, rScale);
    sc.splashRing.position.y = 0.04;
    const dropChildren = sc.drops.children;
    for (let i = 0; i < dropChildren.length; i++) {
      const a = (i / dropChildren.length) * Math.PI * 2;
      const dtPhase = (splashPhase + i * 0.11) % 1;
      dropChildren[i].position.set(
        Math.cos(a) * (0.25 + dtPhase * 0.65),
        Math.sin(dtPhase * Math.PI) * 0.55,
        Math.sin(a) * (0.25 + dtPhase * 0.65)
      );
      dropChildren[i].scale.setScalar(Math.max(0.1, 1 - dtPhase));
    }
  }

  // 4. Tethered saddle horses outside the tavern & around town oak tree
  if (ud.tetheredHorses) {
    const horses = ud.tetheredHorses as {
      headPivot: THREE.Group;
      tailPivot: THREE.Group;
      phase: number;
    }[];
    for (let i = 0; i < horses.length; i++) {
      const h = horses[i];
      h.headPivot.rotation.x = Math.sin(elapsed * 1.6 + h.phase) * 0.14;
      h.headPivot.rotation.y = Math.cos(elapsed * 1.1 + h.phase) * 0.1;
      h.tailPivot.rotation.z = Math.sin(elapsed * 3.2 + h.phase) * 0.26;
    }
  }

  // 5. River Sawmill Waterwheel & Hilltop Windmill Lattice Sails
  if (ud.spinningWaterwheel) {
    (ud.spinningWaterwheel as THREE.Group).rotation.x = elapsed * 1.15;
  }
  if (ud.spinningWindmillRotor) {
    (ud.spinningWindmillRotor as THREE.Group).rotation.z = elapsed * 0.85;
  }

  // 6. Pasture Livestock, Forest Glade Animals, Cave Sleeping Bear & Swarming Beehive
  if (ud.grazingCow) {
    const gc = ud.grazingCow as { headPivot: THREE.Object3D; tailPivot: THREE.Object3D; phase: number };
    gc.headPivot.rotation.x = 0.22 + Math.sin(elapsed * 1.2 + gc.phase) * 0.18;
    gc.tailPivot.rotation.z = Math.sin(elapsed * 2.8 + gc.phase) * 0.24;
  }
  if (ud.rootingPig) {
    const rp = ud.rootingPig as {
      headPivot: THREE.Object3D;
      tailPivot?: THREE.Object3D;
      phase: number;
    };
    rp.headPivot.rotation.x = 0.16 + Math.sin(elapsed * 3.1 + rp.phase) * 0.17;
    rp.headPivot.rotation.y = Math.cos(elapsed * 1.65 + rp.phase) * 0.14;
    if (rp.tailPivot) {
      rp.tailPivot.rotation.z = Math.sin(elapsed * 5.2 + rp.phase) * 0.28;
      rp.tailPivot.rotation.x = Math.cos(elapsed * 3.4 + rp.phase) * 0.12;
    }
  }
  if (ud.wanderingChicken && mesh.children.length > 0) {
    const wp = typeof ud.wanderPhase === 'number' ? ud.wanderPhase : 0;
    const chickenMesh = mesh.children[0];
    if (chickenMesh && (chickenMesh as THREE.Mesh).isMesh) {
      chickenMesh.rotation.x = Math.max(0, Math.sin(elapsed * 3.6 + wp)) * 0.22;
    }
  }
  if (ud.wanderingDog && !ud.playModeControlled) {
    const wd = ud.wanderingDog as {
      headPivot: THREE.Group;
      tailPivot: THREE.Group;
      phase: number;
      lookUpAngle?: number;
    };
    wd.tailPivot.rotation.z = Math.sin(elapsed * 8.2 + wd.phase) * 0.42;
    wd.headPivot.rotation.x = (wd.lookUpAngle ?? 0) + Math.sin(elapsed * 1.9 + wd.phase) * 0.05;
    wd.headPivot.rotation.y = Math.sin(elapsed * 1.3 + wd.phase) * (wd.lookUpAngle ? 0.08 : 0.22);
    wd.headPivot.rotation.z = Math.cos(elapsed * 1.9 + wd.phase) * 0.08;
  }
  if (ud.freePastureHorse && !ud.playModeControlled) {
    const fph = ud.freePastureHorse as {
      neckPivot: THREE.Group;
      headPivot: THREE.Group;
      tailPivot: THREE.Group;
      phase: number;
    };
    fph.neckPivot.rotation.x = 0.14 + Math.sin(elapsed * 0.85 + fph.phase) * 0.18;
    fph.headPivot.rotation.x = Math.sin(elapsed * 1.3 + fph.phase) * 0.09;
    fph.tailPivot.rotation.z = Math.sin(elapsed * 3.1 + fph.phase) * 0.22;
  }

  // 7. Forest Glade Animal Council (warm campfire flicker + woodland friends nodding)
  if (ud.forestGladeCouncil) {
    const fg = ud.forestGladeCouncil as {
      fireFlames: THREE.Mesh[];
      critters: { group: THREE.Group; phase: number }[];
    };
    for (let i = 0; i < fg.fireFlames.length; i++) {
      const fl = fg.fireFlames[i];
      fl.scale.set(
        1 + Math.sin(elapsed * 10 + i) * 0.15,
        1 + Math.cos(elapsed * 13 + i * 1.4) * 0.26,
        1 + Math.sin(elapsed * 9 + i) * 0.15
      );
    }
    for (const c of fg.critters) {
      c.group.rotation.x = Math.sin(elapsed * 1.8 + c.phase) * 0.09;
      c.group.position.y = (c.group.userData.baseY ?? 0) + Math.max(0, Math.sin(elapsed * 2.2 + c.phase)) * 0.04;
    }
  }

  // 8. Snoring Sleeping Friendly Bear inside the Bear Den dreaming of honey
  if (ud.sleepingBear) {
    const sb = ud.sleepingBear as {
      bellyMesh: THREE.Mesh;
      headGroup: THREE.Group;
      dreamGroup: THREE.Group;
    };
    const snore = Math.sin(elapsed * 1.45);
    sb.bellyMesh.scale.set(1.12 + snore * 0.055, 0.82 + snore * 0.075, 1.38 + snore * 0.04);
    sb.headGroup.rotation.x = 0.12 + snore * 0.06;
    sb.dreamGroup.position.y = 1.45 + Math.sin(elapsed * 1.45 - 0.5) * 0.14;
    sb.dreamGroup.rotation.y = elapsed * 0.45;
  }

  // 9. Gnarly Beehive Tree with Swarming Buzzing Bees
  if (ud.beehiveTree) {
    const bt = ud.beehiveTree as {
      hivePivot: THREE.Group;
      bees: { mesh: THREE.Object3D; phase: number; radius: number; speed: number; yOff: number }[];
    };
    bt.hivePivot.rotation.z = Math.sin(elapsed * 1.7) * 0.05;
    for (const b of bt.bees) {
      const ang = elapsed * b.speed + b.phase;
      const nx = Math.cos(ang) * b.radius;
      const nz = Math.sin(ang * 1.18) * b.radius;
      const ny = b.yOff + Math.sin(elapsed * 5.2 + b.phase) * 0.22;
      b.mesh.position.set(nx, ny, nz);
      b.mesh.rotation.y = -ang;
    }
  }

  // 10. Stylized Rising Chimney Smoke Puffs (Ghibli cream-white billowy curls!)
  if (ud.chimneySmokePuffs) {
    const puffs = ud.chimneySmokePuffs as StorybookSmokePuffHandle[];
    for (let i = 0; i < puffs.length; i++) {
      const pf = puffs[i];
      const life = (elapsed * 0.24 + pf.phase) % 1;
      const swayX = Math.sin(elapsed * 1.1 + pf.phase * 6.28) * 0.26 * life;
      const swayZ = Math.cos(elapsed * 0.9 + pf.phase * 6.28) * 0.2 * life;
      pf.mesh.position.set(
        pf.baseX + pf.driftX * life * life + swayX,
        pf.baseY + pf.maxRise * life,
        pf.baseZ + pf.driftZ * life * life + swayZ
      );
      const puffScale =
        life < 0.14
          ? 0.45 + (life / 0.14) * 0.55
          : life > 0.78
            ? Math.max(0.05, (1 - life) / 0.22) * 1.85
            : 1.0 + life * 1.1;
      pf.mesh.scale.set(puffScale * 1.08, puffScale * 0.92, puffScale);
    }
  }

  // 11. Swaying Clotheslines & Watchtower Pennant Flag
  if (ud.swayingClothItems) {
    const items = ud.swayingClothItems as StorybookClothSwayHandle[];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const breeze =
        Math.sin(elapsed * 2.1 + it.phase) * it.amp +
        Math.sin(elapsed * 4.3 + it.phase * 1.7) * (it.amp * 0.35);
      if (it.axis === 'x') {
        it.mesh.rotation.x = breeze;
      } else {
        it.mesh.rotation.y = breeze * 0.85;
        it.mesh.rotation.z = breeze * 0.22;
      }
    }
  }
}


export function buildRpgCustomPropOrBuildingMesh(entity: LevelEntity): THREE.Group | null {
  const lowerName = entity.name.toLowerCase();
  const lowerNotes = (entity.notes ?? '').toLowerCase();

  // Check if this prop is a Full-Sized Walk-In Building (Medieval, Modern, or Sci-Fi)
  const walkInSpec = getWalkInBuildingSpec(entity);
  if (walkInSpec) {
    return buildWalkInBuildingMesh(entity, walkInSpec);
  }

  const isRpg =
    lowerNotes.includes('rpg') ||
    isRopeBridgeEntity(entity) ||
    isStoneArchBridgeEntity(entity) ||
    lowerName.includes('cutaway') ||
    lowerName.includes('weathered stone') ||
    lowerName.includes('stone path') ||
    lowerName.includes('wandering chicken') ||
    lowerName.includes('chicken') ||
    lowerName.includes('village well') ||
    lowerName.includes('stone well') ||
    lowerName.includes('hollow magic tree') ||
    lowerName.includes('tropical') ||
    lowerName.includes('distressed') ||
    lowerName.includes('fence') ||
    lowerName.includes('hanging lamp') ||
    lowerName.includes('lamp post') ||
    lowerNotes.includes('hanginglamppost') ||
    lowerName.includes('horse') ||
    lowerNotes.includes('tetheredhorses') ||
    lowerNotes.includes('freepasturehorse') ||
    lowerName.includes('dog') ||
    lowerNotes.includes('villagedog') ||
    lowerName.includes('raking') ||
    lowerNotes.includes('rakingvillager') ||
    lowerName.includes('watermill') ||
    lowerName.includes('sawmill') ||
    lowerNotes.includes('watermill') ||
    lowerName.includes('windmill') ||
    lowerNotes.includes('windmill') ||
    lowerName.includes('market stall') ||
    lowerNotes.includes('marketstall') ||
    lowerName.includes('crossroads signpost') ||
    lowerNotes.includes('crossroadssignpost') ||
    lowerName.includes('cow') ||
    lowerName.includes('pig') ||
    lowerNotes.includes('butcherdog') ||
    lowerNotes.includes('rugbeating') ||
    lowerNotes.includes('woodchopper') ||
    lowerNotes.includes('gossip') ||
    lowerNotes.includes('chasekids') ||
    lowerNotes.includes('splashingchild') ||
    lowerNotes.includes('animalmeeting') ||
    lowerNotes.includes('sleepingbear') ||
    lowerNotes.includes('beehive') ||
    lowerNotes.includes('roadrider') ||
    lowerName.includes('watchtower') ||
    lowerNotes.includes('watchtower');

  if (!isRpg) return null;

  // Storybook Village Watchtower (stone plinth, peeled-plaster shaft with corner quoins & climbing ivy,
  // overhanging timber belfry, flared indigo-plum skirt roof, and fluttering crimson pennant flag)
  if (lowerName.includes('watchtower') || lowerNotes.includes('watchtower')) {
    let seed = 42;
    for (let i = 0; i < entity.id.length; i++) {
      seed = (seed * 31 + entity.id.charCodeAt(i)) & 0x7fffffff;
    }
    return buildStorybookWatchtowerMesh(seed);
  }

  const root = new THREE.Group();
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#6E737B', roughness: 0.9 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: '#4B5058', roughness: 0.92 });
  const mossMat = new THREE.MeshStandardMaterial({ color: '#3F6E38', roughness: 0.88 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#5A3A22', roughness: 0.85 });
  const weatheredWoodMat = new THREE.MeshStandardMaterial({ color: '#7D583A', roughness: 0.88 });
  const plasterMat = new THREE.MeshStandardMaterial({ color: entity.styleTint ?? '#DFD3BE', roughness: 0.82 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#6E3224', roughness: 0.82 });
  const warmGlowMat = new THREE.MeshStandardMaterial({
    color: '#FFB74D',
    emissive: '#FF8F00',
    emissiveIntensity: 1.45,
    roughness: 0.25,
  });

  // 1. Cutaway Isometric Interior Diorama
  if (
    lowerNotes.includes('interior') ||
    lowerName.includes('cutaway') ||
    lowerName.includes('interior')
  ) {
    const isCave = lowerNotes.includes('cave') || lowerName.includes('cave');
    const wallMat = isCave ? darkStoneMat : plasterMat;
    const floorMat = isCave
      ? new THREE.MeshStandardMaterial({ color: '#3D4047', roughness: 0.92 })
      : weatheredWoodMat;

    const floor = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.18, 7.6), floorMat);
    floor.position.y = 0.09;
    floor.receiveShadow = true;
    root.add(floor);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.8, 0.28), wallMat);
    backWall.position.set(0, 1.48, -3.66);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.8, 7.6), wallMat);
    leftWall.position.set(-3.66, 1.48, 0);
    leftWall.castShadow = true;
    leftWall.receiveShadow = true;
    root.add(backWall, leftWall);

    const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.85, 0.82), stoneMat);
    hearth.position.set(-1.1, 0.98, -3.15);
    hearth.castShadow = true;
    const fireEmbers = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), warmGlowMat);
    fireEmbers.position.set(-1.1, 0.42, -2.85);
    root.add(hearth, fireEmbers);

    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 1.15), timberMat);
    tableTop.position.set(0.85, 0.76, 0.45);
    tableTop.castShadow = true;
    root.add(tableTop);
    return root;
  }

  // 2. River-Spanning Wooden Slat & Rope Bridge (13.6m span along Z axis across the water gorge)
  if (isRopeBridgeEntity(entity)) {
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#A38655', roughness: 0.92 });
    const halfSpan = 6.8;
    const halfWidth = 1.82;

    // 4 heavy timber anchor bents on the north and south cliff banks + mid-span posts
    for (const pz of [-halfSpan + 0.3, -halfSpan * 0.48, 0, halfSpan * 0.48, halfSpan - 0.3]) {
      const u = Math.min(1, Math.abs(pz) / halfSpan);
      const camberY = (1 - u * u) * 0.28;
      for (const px of [-halfWidth, halfWidth]) {
        const isEndPost = Math.abs(pz) > halfSpan - 0.8;
        const postH = isEndPost ? 1.75 : 1.18;
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(isEndPost ? 0.15 : 0.09, isEndPost ? 0.18 : 0.11, postH, 8),
          timberMat
        );
        post.position.set(px, camberY + postH * 0.48, pz);
        post.rotation.z = px > 0 ? -0.04 : 0.04;
        post.castShadow = true;
        root.add(post);
      }
    }

    // Arched bottom deck cables & upper rope handrails running along both sides
    const segs = 14;
    for (const sideX of [-halfWidth, halfWidth]) {
      for (let i = 0; i < segs; i++) {
        const z0 = -halfSpan + (i / segs) * (halfSpan * 2);
        const z1 = -halfSpan + ((i + 1) / segs) * (halfSpan * 2);
        const zm = (z0 + z1) * 0.5;
        const u = Math.min(1, Math.abs(zm) / halfSpan);
        const camberY = (1 - u * u) * 0.28;
        const segLen = (halfSpan * 2) / segs + 0.06;

        const deckCable = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, segLen, 7), ropeMat);
        deckCable.rotation.x = Math.PI / 2;
        deckCable.position.set(sideX, camberY + 0.1, zm);

        const handrail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, segLen, 7), ropeMat);
        handrail.rotation.x = Math.PI / 2;
        handrail.position.set(sideX, camberY + 1.05, zm);
        root.add(deckCable, handrail);
      }
    }

    // 26 Weathered Wooden Slats across the 13.6m bridge span (with broken/splintered slats for realism)
    const slatCount = 26;
    for (let i = 0; i < slatCount; i++) {
      const sz = -halfSpan + 0.35 + (i / (slatCount - 1)) * (halfSpan * 2 - 0.7);
      const u = Math.min(1, Math.abs(sz) / halfSpan);
      const deckY = (1 - u * u) * 0.28 + 0.14;
      const mat = i % 2 === 0 ? weatheredWoodMat : timberMat;

      if (i === 9 || i === 17) {
        // Broken / splintered wooden slat with a gap in the middle showing the rushing water below
        const leftPiece = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.1, 0.42), mat);
        leftPiece.position.set(-1.02, deckY - 0.01, sz);
        leftPiece.rotation.set(0.05, 0.08, -0.07);
        leftPiece.castShadow = true;
        const rightPiece = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 0.4), mat);
        rightPiece.position.set(1.06, deckY - 0.02, sz);
        rightPiece.rotation.set(-0.06, -0.09, 0.08);
        rightPiece.castShadow = true;
        root.add(leftPiece, rightPiece);
      } else {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.15, 0.11, 0.44), mat);
        slat.position.set(0, deckY, sz);
        slat.rotation.set((i % 3 - 1) * 0.018, (i % 2 === 0 ? 1 : -1) * 0.022, (i % 5 - 2) * 0.01);
        slat.castShadow = true;
        slat.receiveShadow = true;
        root.add(slat);
      }
    }
    return root;
  }

  // 3. Village Hanging Lamp on Curved Timber & Iron Post
  if (
    lowerName.includes('hanging lamp') ||
    lowerName.includes('lamp post') ||
    lowerName.includes('streetlamp') ||
    lowerNotes.includes('hanginglamppost')
  ) {
    const ironMat = new THREE.MeshStandardMaterial({ color: '#27272A', roughness: 0.4, metalness: 0.78 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.38, 8), stoneMat);
    plinth.position.y = 0.19;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.1, 8), timberMat);
    post.position.y = 1.72;
    post.castShadow = true;
    const crossArm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.11, 0.11), timberMat);
    crossArm.position.set(0.42, 3.12, 0);
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.09, 0.09), timberMat);
    brace.position.set(0.26, 2.86, 0);
    brace.rotation.z = Math.PI / 4;

    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), ironMat);
    chain.position.set(0.84, 2.92, 0);
    const lanternCage = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.36, 6), warmGlowMat);
    lanternCage.position.set(0.84, 2.62, 0);
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 6), ironMat);
    lanternCap.position.set(0.84, 2.86, 0);

    const lightPool = createSoftVolumetricLightPoolMesh(0.22, 1.55, 2.55, false);
    lightPool.position.set(0.84, 1.32, 0);
    const lanternHalo = createStylizedLanternHaloMesh(0.56, false);
    lanternHalo.position.set(0.84, 2.62, 0);

    root.add(plinth, post, crossArm, brace, chain, lanternCage, lanternCap, lanternHalo, lightPool);
    return root;
  }

  // 3b. Free-Roaming River-Pasture Horse (Organic SDF Marching Cubes SkinnedMesh + Articulated Legs & Flowing Mane)
  if (
    lowerNotes.includes('freepasturehorse') ||
    lowerNotes.includes('pasturehorse') ||
    lowerName.includes('free pasture horse')
  ) {
    const tint = entity.styleTint?.trim();
    const isDark = tint && tint.toLowerCase().includes('1f');
    const isLight = tint && tint.toLowerCase().includes('b8');
    const coatHex = tint || '#7A3E1D';
    const maneHex = isDark ? '#F3E5AB' : isLight ? '#F8FAFC' : '#24140B';
    const seedPhase = ((entity.id?.charCodeAt(0) ?? 7) % 13) * 0.51;
    return populateOrganicSdfHorse(root, {
      coatHex,
      maneHex,
      hasBlaze: true,
      hasSock: true,
      phase: seedPhase,
      showEquipment: false,
      mode: 'pasture',
    }).root;
  }

  // 3c. Roaming Friendly Village Dog (Organic SDF Marching Cubes SkinnedMesh + Wagging Tail, Collar & Expressive Face)
  if (
    !lowerNotes.includes('butcherdog') &&
    (lowerNotes.includes('villagedog') ||
      lowerName.includes('dog') ||
      lowerName.includes('pugglewuggle') ||
      lowerName.includes('pomeranian'))
  ) {
    const tintLow = (entity.styleTint ?? '').toLowerCase();
    const isPomeranian =
      lowerNotes.includes('pomeranian') ||
      lowerName.includes('pugglewuggle') ||
      lowerName.includes('pomeranian');
    const isCollie = !isPomeranian && (tintLow.includes('1f2937') || lowerName.includes('collie') || lowerName.includes('pip'));
    const isTerrier = !isPomeranian && (tintLow.includes('9a6338') || lowerName.includes('terrier') || lowerName.includes('scruffy'));
    const coatHex = isPomeranian
      ? entity.styleTint || '#DC8B38'
      : isCollie
      ? '#1F2937'
      : isTerrier
      ? '#9A6338'
      : entity.styleTint || '#D99B4E';
    const patchHex = isPomeranian
      ? '#FFF3DC'
      : isCollie
      ? '#F8FAFC'
      : isTerrier
      ? '#E2B478'
      : '#F6E3BA';
    const collarHex = isPomeranian
      ? '#F59E0B'
      : isCollie
      ? '#3B82F6'
      : isTerrier
      ? '#10B981'
      : '#EF4444';
    const breed: SdfDogBreed = isPomeranian
      ? 'pomeranian'
      : isCollie
      ? 'collie'
      : isTerrier
      ? 'terrier'
      : 'golden';
    const seedPhase = ((entity.id?.charCodeAt(0) ?? 5) % 11) * 0.62;
    return populateOrganicSdfVillageDog(root, {
      coatHex,
      patchHex,
      collarHex,
      breed,
      phase: seedPhase,
    });
  }

  // 4. Tethered Saddle Horses at Hitching Post & Water Trough (Outside Tavern)
  if (!lowerNotes.includes('roadrider') && (lowerName.includes('horse') || lowerNotes.includes('tetheredhorses'))) {
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#A38655', roughness: 0.9 });
    // Hitching rail & water trough
    for (const px of [-1.35, 1.35]) {
      const hPost = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 1.15, 7), timberMat);
      hPost.position.set(px, 0.57, -0.78);
      hPost.castShadow = true;
      root.add(hPost);
    }
    const hRail = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.9, 7), weatheredWoodMat);
    hRail.rotation.z = Math.PI / 2;
    hRail.position.set(0, 1.02, -0.78);
    const trough = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.42, 0.54), timberMat);
    trough.position.set(0, 0.21, -1.18);
    const troughWater = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.06, 0.42),
      new THREE.MeshStandardMaterial({ color: '#0284C7', roughness: 0.18 })
    );
    troughWater.position.set(0, 0.39, -1.18);
    root.add(hRail, trough, troughWater);

    // Build two organic SDF horses (Bay & Chestnut) facing -Z toward the hitching rail
    const horseAnims: { headPivot: THREE.Group; tailPivot: THREE.Group; phase: number }[] = [];
    const horseSpecs = [
      { x: -0.78, coat: '#6B3410', mane: '#1F1209', saddle: '#3F2312', phase: 0, hasBlaze: true, hasSock: false },
      { x: 0.78, coat: '#9A5B2C', mane: '#F3E5AB', saddle: '#4A2511', phase: 1.9, hasBlaze: true, hasSock: true },
    ];
    for (const hs of horseSpecs) {
      const hGroup = new THREE.Group();
      hGroup.position.set(hs.x, 0, 0.15);
      hGroup.rotation.y = Math.PI; // SDF horse rig faces +Z; flip so tethered horse faces -Z rail
      const tetheredData = populateOrganicSdfHorse(hGroup, {
        coatHex: hs.coat,
        maneHex: hs.mane,
        saddleHex: hs.saddle,
        hasBlaze: hs.hasBlaze,
        hasSock: hs.hasSock,
        phase: hs.phase,
        showEquipment: true,
        mode: 'tethered',
      });

      // Rope lead tying horse muzzle toward hitching rail
      const ropeLead = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.72, 6), ropeMat);
      ropeLead.position.set(hs.x, 1.24, -0.68);
      ropeLead.rotation.x = 0.75;
      root.add(hGroup, ropeLead);

      horseAnims.push({
        headPivot: tetheredData.headPivot,
        tailPivot: tetheredData.tailPivot,
        phase: hs.phase,
      });
    }
    root.userData.tetheredHorses = horseAnims;
    return root;
  }

  // 5. Villager Raking Their Yard (with animated wooden rake & leaf pile)
  if (lowerName.includes('raking') || lowerNotes.includes('rakingvillager')) {
    const villager = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_raker',
      tunicColor: '#3F6212',
      hairColor: '#713F12',
      apronColor: '#D6D3D1',
      hatColor: '#D97706',
    });
    root.add(villager.root);

    // Long wooden yard rake held across hands
    const rakePivot = new THREE.Group();
    rakePivot.position.set(0.12, 1.05, 0.22);
    const rakeHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.48, 7), weatheredWoodMat);
    rakeHandle.position.set(0, -0.35, 0.25);
    rakeHandle.rotation.x = 0.45;
    const rakeBar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.06), timberMat);
    rakeBar.position.set(0, -0.96, 0.56);
    rakePivot.add(rakeHandle, rakeBar);
    for (let t = -3; t <= 3; t++) {
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.008, 0.14, 5), timberMat);
      tine.position.set(t * 0.085, -1.02, 0.56);
      rakePivot.add(tine);
    }
    if (!villager.customInst) {
      villager.armL.rotation.x = -0.75;
      villager.armR.rotation.x = -0.85;
    }
    root.add(rakePivot);

    // Small pile of raked golden-autumn leaves in front of villager
    const leafColors = ['#D97706', '#B45309', '#65A30D', '#CA8A04'];
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.15 + (i % 3) * 0.04, 0),
        new THREE.MeshStandardMaterial({ color: leafColors[i % leafColors.length], roughness: 0.9 })
      );
      leaf.scale.set(1.3, 0.35, 1.2);
      leaf.position.set(-0.25 + (i % 3) * 0.24, 0.05, 0.72 + Math.floor(i / 3) * 0.18);
      root.add(leaf);
    }

    root.userData.rakingVillager = {
      torso: villager.torso,
      armL: villager.armL,
      armR: villager.armR,
      rakePivot,
      customInst: villager.customInst,
    };
    return root;
  }

  // 6. Weathered Broken Organic Stone Path
  if (lowerName.includes('weathered stone') || lowerNotes.includes('weatheredstone') || lowerName.includes('stone path')) {
    const offsets = [
      { x: -0.78, z: -0.15, r: 0.44, sides: 6, rot: 0.2, y: 0.05 },
      { x: -0.22, z: 0.18, r: 0.52, sides: 7, rot: 0.85, y: 0.06 },
      { x: 0.36, z: -0.12, r: 0.48, sides: 6, rot: 1.4, y: 0.055 },
      { x: 0.88, z: 0.14, r: 0.42, sides: 5, rot: 2.1, y: 0.045 },
      { x: -0.52, z: 0.42, r: 0.24, sides: 5, rot: 0.5, y: 0.04 },
      { x: 0.12, z: -0.44, r: 0.28, sides: 6, rot: 1.8, y: 0.04 },
    ];
    for (let i = 0; i < offsets.length; i++) {
      const o = offsets[i];
      const slab = new THREE.Mesh(
        new THREE.CylinderGeometry(o.r * 0.92, o.r, 0.09, o.sides),
        i % 2 === 0 ? stoneMat : darkStoneMat
      );
      slab.position.set(o.x, o.y, o.z);
      slab.rotation.set((i % 3 - 1) * 0.03, o.rot, ((i + 1) % 3 - 1) * 0.03);
      slab.receiveShadow = true;
      slab.castShadow = true;
      root.add(slab);
    }
    for (const [mx, mz] of [
      [-0.48, 0.02],
      [0.08, 0.05],
      [0.62, -0.02],
    ]) {
      const moss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11, 0), mossMat);
      moss.scale.set(1.4, 0.35, 1.2);
      moss.position.set(mx, 0.04, mz);
      root.add(moss);
    }
    return root;
  }

  // 7. Distressed Organic Split-Rail Wood Fence (Non-Cube Crooked Timber Logs)
  if (lowerName.includes('fence') || lowerNotes.includes('fence')) {
    for (const px of [-1.05, 0, 1.05]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.098, 1.02, 6), timberMat);
      post.position.set(px, 0.48, (px === 0 ? 1 : -1) * 0.04);
      post.rotation.set((px % 2) * 0.08, px * 0.22, (px === 0 ? -1 : 1) * 0.08);
      post.castShadow = true;
      root.add(post);
    }
    for (const [ry, tiltZ, tiltY] of [
      [0.34, 0.05, 0.04],
      [0.72, -0.06, -0.05],
    ]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 2.35, 6), weatheredWoodMat);
      rail.rotation.set(tiltY, 0, Math.PI / 2 + tiltZ);
      rail.position.set(0, ry, 0.04);
      rail.castShadow = true;
      root.add(rail);
    }
    return root;
  }

  // 8. Village Stone Well with Timber Roof & Hanging Bucket
  if (lowerName.includes('well') || lowerNotes.includes('well')) {
    const wellWall = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.62, 12), stoneMat);
    wellWall.position.y = 0.31;
    wellWall.castShadow = true;
    const waterDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 12),
      new THREE.MeshStandardMaterial({ color: '#0284C7', roughness: 0.15, metalness: 0.2 })
    );
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.y = 0.56;
    root.add(wellWall, waterDisc);

    for (const sx of [-0.54, 0.54]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.35, 7), timberMat);
      post.position.set(sx, 0.95, 0);
      post.castShadow = true;
      root.add(post);
    }
    const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 8), weatheredWoodMat);
    spindle.rotation.z = Math.PI / 2;
    spindle.position.y = 1.25;
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.22, 8), timberMat);
    bucket.position.set(0, 0.88, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.88, 0.62, 4), roofMat);
    roof.position.y = 1.82;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    root.add(spindle, bucket, roof);
    return root;
  }

  // 9. Wandering Village Chicken (organic SDF Marching-Cubes creature with pecking & wandering animation)
  if (lowerName.includes('chicken') || lowerNotes.includes('chicken')) {
    return populateOrganicSdfChicken(root, entity);
  }

  // 10. Hollow Magic Forest Tree with Inner Arcane Glow
  if (lowerName.includes('hollow') || lowerNotes.includes('hollowmagictree')) {
    const barkMat = new THREE.MeshStandardMaterial({ color: '#3E2A1D', roughness: 0.94 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#1E4620', roughness: 0.86 });
    const trunk = new THREE.Mesh(
      createOrganicTrunkGeometry({
        rTop: 0.38,
        rBottom: 0.68,
        height: 4.95,
        yOffset: 0,
        radialSegs: 12,
        heightSegs: 7,
        rootFlare: 0.38,
        curveX: 0.12,
      }),
      barkMat
    );
    trunk.castShadow = true;
    const cavity = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.85, 8),
      new THREE.MeshBasicMaterial({ color: '#090D16' })
    );
    cavity.position.set(0, 0.68, 0.32);
    const magicCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 1),
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#0284C7',
        emissiveIntensity: 1.6,
        roughness: 0.15,
      })
    );
    magicCore.position.set(0, 0.75, 0.44);
    magicCore.userData.floatSpin = true;

    const canopy1 = new THREE.Mesh(createSculptedCanopyLobeGeometry(1.45, 1.85, 1.35, 1.05, 4.1, 14, 10, 2.2, 1.6), leafMat);
    canopy1.position.set(0, 4.95, 0);
    canopy1.castShadow = true;
    const canopy2 = new THREE.Mesh(createSculptedCanopyLobeGeometry(1.15, 1.45, 1.15, 0.95, 7.3, 12, 9, 2.1, 1.5), leafMat);
    canopy2.position.set(0.55, 4.55, -0.35);
    canopy2.castShadow = true;
    root.add(trunk, cavity, magicCore, canopy1, canopy2);
    return root;
  }

  // 11. Tropical Jungle Vine Tree (Banyan / Palm with hanging liana vines)
  if (lowerName.includes('tropical') || lowerNotes.includes('tropicaltree')) {
    const barkMat = new THREE.MeshStandardMaterial({ color: '#5C432C', roughness: 0.9 });
    const jungleLeafMat = new THREE.MeshStandardMaterial({ color: '#2D7A32', roughness: 0.78 });
    const vineMat = new THREE.MeshStandardMaterial({ color: '#4D7C0F', roughness: 0.88 });

    const trunk = new THREE.Mesh(
      createOrganicTrunkGeometry({
        rTop: 0.22,
        rBottom: 0.56,
        height: 5.25,
        yOffset: 0,
        radialSegs: 12,
        heightSegs: 8,
        rootFlare: 0.46,
        curveX: 0.18,
        curveZ: -0.12,
      }),
      barkMat
    );
    trunk.castShadow = true;
    root.add(trunk);

    const domes = [
      { x: 0, y: 5.25, z: 0, r: 1.55 },
      { x: 0.85, y: 4.95, z: 0.42, r: 1.15 },
      { x: -0.78, y: 4.88, z: -0.38, r: 1.18 },
    ];
    for (const d of domes) {
      const lobe = new THREE.Mesh(
        createSculptedCanopyLobeGeometry(d.r, d.r * 1.32, d.r * 0.72, 1.1, d.x * 5 + 2.1, 14, 10, 2.3, 1.6),
        jungleLeafMat
      );
      lobe.position.set(d.x, d.y, d.z);
      lobe.castShadow = true;
      root.add(lobe);
    }

    for (const [vx, vz, vh] of [
      [0.68, 0.35, 1.45],
      [-0.62, -0.28, 1.35],
      [0.25, -0.64, 1.55],
      [-0.38, 0.58, 1.25],
    ]) {
      const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.018, vh, 6), vineMat);
      vine.position.set(vx, 4.85 - vh * 0.5, vz);
      vine.rotation.z = vx * 0.08;
      root.add(vine);
    }
    return root;
  }

  // 12. Exotic Giant Jungle Plant / Monstera & Fern Cluster
  if (lowerName.includes('exotic') || lowerName.includes('fern') || lowerName.includes('monstera') || lowerNotes.includes('exoticplant')) {
    const frondMat = new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.72 });
    const bloomMat = new THREE.MeshStandardMaterial({
      color: '#F43F5E',
      emissive: '#E11D48',
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    const frondCount = 9;
    for (let i = 0; i < frondCount; i++) {
      const ang = (i / frondCount) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.98, 5), frondMat);
      frond.scale.set(1.2, 1, 0.25);
      frond.position.set(Math.cos(ang) * 0.38, 0.38, Math.sin(ang) * 0.38);
      frond.rotation.y = -ang + Math.PI / 2;
      frond.rotation.z = -0.68;
      frond.castShadow = true;
      root.add(frond);
    }
    const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), bloomMat);
    bloom.position.y = 0.48;
    root.add(bloom);
    return root;
  }

  // 13. Vine-Wrapped Stone Ruin Pillar
  if (lowerName.includes('pillar') || lowerNotes.includes('stonepillar')) {
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.26, 7), darkStoneMat);
    plinth.position.y = 0.13;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 1.75, 8), stoneMat);
    shaft.position.y = 1.08;
    shaft.rotation.z = 0.04;
    shaft.castShadow = true;
    const vineWrap = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.055, 6, 14), mossMat);
    vineWrap.position.y = 0.95;
    vineWrap.rotation.x = Math.PI / 2 + 0.35;
    const vineWrap2 = vineWrap.clone();
    vineWrap2.position.y = 1.45;
    vineWrap2.rotation.x = Math.PI / 2 - 0.3;
    root.add(plinth, shaft, vineWrap, vineWrap2);
    return root;
  }

  // 14. Chamfered Ashlar Stone Arch Bridge (15m Z-span flush with riverbanks)
  if (isStoneArchBridgeEntity(entity)) {
    const atlas = getTerrainTextureAtlas();
    const ashlarMat = new THREE.MeshStandardMaterial({
      color: '#9AA0A8',
      map: atlas.chamferedAshlarStone,
      roughness: 0.86,
      metalness: 0.05,
    });
    const halfSpan = 7.5;
    const halfWidth = 2.08;
    const segs = 16;

    // Arched stone voussoir deck segments sitting flush with terrain at both ends
    for (let i = 0; i < segs; i++) {
      const z0 = -halfSpan + (i / segs) * (halfSpan * 2);
      const z1 = -halfSpan + ((i + 1) / segs) * (halfSpan * 2);
      const zm = (z0 + z1) * 0.5;
      const u = Math.min(1, Math.abs(zm) / halfSpan);
      const camber = (1 - u * u) * 0.96;
      const deckY = 0.02 + camber;
      const segLen = (halfSpan * 2) / segs + 0.08;
      const tiltX = ((u * 1.92) / halfSpan) * (zm >= 0 ? 1 : -1);

      const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2, 0.34, segLen), ashlarMat);
      deckSlab.position.set(0, deckY - 0.17, zm);
      deckSlab.rotation.x = tiltX;
      deckSlab.castShadow = true;
      deckSlab.receiveShadow = true;
      root.add(deckSlab);

      // Chamfered stone parapets along left and right edges matching terrain colliders
      for (const sideX of [-halfWidth + 0.16, halfWidth - 0.16]) {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, segLen), ashlarMat);
        parapet.position.set(sideX, deckY + 0.34, zm);
        parapet.rotation.x = tiltX;
        parapet.castShadow = true;
        const coping = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, segLen + 0.02), darkStoneMat);
        coping.position.set(sideX, deckY + 0.72, zm);
        coping.rotation.x = tiltX;
        root.add(parapet, coping);
      }
    }

    // Gently sloped stone approach thresholds blending flush into dirt road approaches
    for (const endDir of [-1, 1]) {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.16, 0.28, 1.45), ashlarMat);
      ramp.position.set(0, -0.22, endDir * (halfSpan + 0.55));
      ramp.rotation.x = endDir * 0.22;
      ramp.castShadow = true;
      ramp.receiveShadow = true;
      root.add(ramp);
    }

    // Heavy Stone Riverbank Abutment Piers tucked completely below the approach deck into banks
    for (const endZ of [-halfSpan + 0.95, halfSpan - 0.95]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 0.36, 3.0, 2.0), darkStoneMat);
      pier.position.set(0, -1.54, endZ);
      pier.castShadow = true;
      pier.receiveShadow = true;
      root.add(pier);
    }

    // 4 Carved Stone Entry Bollards with Warm Iron Lanterns flanking the open walkways
    const ironMat = new THREE.MeshStandardMaterial({ color: '#27272A', roughness: 0.38, metalness: 0.78 });
    for (const endZ of [-halfSpan + 0.4, halfSpan - 0.4]) {
      for (const sideX of [-halfWidth + 0.04, halfWidth - 0.04]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.32, 6), ashlarMat);
        bollard.position.set(sideX, 0.62, endZ);
        bollard.castShadow = true;
        const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.26, 6), warmGlowMat);
        lantern.position.set(sideX, 1.38, endZ);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.14, 6), ironMat);
        cap.position.set(sideX, 1.56, endZ);
        root.add(bollard, lantern, cap);
      }
    }
    return root;
  }

  // 15. River Watermill & Timber Sawmill with Rotating Overshot Waterwheel & Flared Storybook Roof
  if (lowerName.includes('watermill') || lowerName.includes('sawmill') || lowerNotes.includes('watermill')) {
    const sbTex = getStorybookTextures();
    const millStoneMat = new THREE.MeshStandardMaterial({
      color: '#ACA598',
      map: sbTex.stoneMap,
      bumpMap: sbTex.stoneBump,
      bumpScale: 0.04,
      roughness: 0.9,
    });
    const millPlasterMat = new THREE.MeshStandardMaterial({
      color: '#F4EBDC',
      map: sbTex.plasterMap,
      bumpMap: sbTex.plasterBump,
      bumpScale: 0.036,
      roughness: 0.88,
    });
    const millTimberMat = new THREE.MeshStandardMaterial({
      color: '#8D5B34',
      map: sbTex.timberMap,
      bumpMap: sbTex.timberBump,
      bumpScale: 0.03,
      roughness: 0.82,
    });
    const millRoofMat = new THREE.MeshStandardMaterial({
      color: '#55657E',
      map: sbTex.roofMap,
      roughness: 0.8,
    });
    const millGlassMat = new THREE.MeshStandardMaterial({
      color: '#7999B8',
      emissive: '#F59E0B',
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    const millPlinth = new THREE.Mesh(new THREE.BoxGeometry(6.1, 1.85, 5.3), millStoneMat);
    millPlinth.position.set(0, 0.45, 0);
    millPlinth.castShadow = true;
    millPlinth.receiveShadow = true;
    const millBody = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3.25, 4.7), millPlasterMat);
    millBody.position.set(0, 2.75, 0);
    millBody.castShadow = true;
    millBody.receiveShadow = true;
    const millRoof = createStorybookSweptRoofGroup({
      halfW: 2.95,
      halfD: 2.55,
      peakH: 2.85,
      floorY: 1.15,
      wallH: 3.22,
      roofMat: millRoofMat,
      timberMat: millTimberMat,
      wallMat: millPlasterMat,
      stoneMat: millStoneMat,
      darkStoneMat: millStoneMat,
      windowGlassMat: millGlassMat,
      buildingType: 'greengrocer',
      entitySeed: 77,
      tagArchPart: () => {},
    });
    root.add(millPlinth, millBody, millRoof);
    if (millRoof.userData.chimneySmokePuffs) {
      root.userData.chimneySmokePuffs = millRoof.userData.chimneySmokePuffs;
    }

    // Friendly beveled timber framing posts
    for (const sx of [-2.72, 2.72]) {
      for (const sz of [-2.32, 2.32]) {
        const beam = new THREE.Mesh(
          createHandHewnTimberGeometry(0.28, 3.35, 0.28, { curveAxis: 'y', bevelScale: 0.16, seed: 88 }),
          millTimberMat
        );
        beam.position.set(sx, 2.75, sz);
        root.add(beam);
      }
    }
    const logStackGroup = new THREE.Group();
    logStackGroup.position.set(3.4, 0.28, 0.8);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3 - row; col++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.4, 8), weatheredWoodMat);
        log.rotation.x = Math.PI / 2;
        log.position.set(col * 0.5 + row * 0.25, row * 0.42, 0);
        log.castShadow = true;
        logStackGroup.add(log);
      }
    }
    root.add(logStackGroup);

    // Spinning Wooden Waterwheel mounted on the river-facing (-X) wall
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(-3.1, 1.35, 0);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.25, 8), timberMat);
    axle.rotation.z = Math.PI / 2;
    wheelGroup.add(axle);
    const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.12, 7, 16), weatheredWoodMat);
    rimOuter.rotation.y = Math.PI / 2;
    rimOuter.position.x = -0.3;
    const rimInner = rimOuter.clone();
    rimInner.position.x = 0.25;
    wheelGroup.add(rimOuter, rimInner);
    for (let p = 0; p < 10; p++) {
      const ang = (p / 10) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.1, 0.12), timberMat);
      spoke.rotation.x = ang;
      wheelGroup.add(spoke);
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.42), weatheredWoodMat);
      paddle.position.set(-0.02, Math.cos(ang) * 1.55, Math.sin(ang) * 1.55);
      paddle.rotation.x = ang;
      paddle.castShadow = true;
      wheelGroup.add(paddle);
    }
    root.add(wheelGroup);
    root.userData.spinningWaterwheel = wheelGroup;
    return root;
  }

  // 16. Hilltop Timber Windmill Tower with Rotating Lattice Sails
  if (lowerName.includes('windmill') || lowerNotes.includes('windmill')) {
    const stoneBase = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.55, 2.1, 8), darkStoneMat);
    stoneBase.position.y = 1.05;
    stoneBase.castShadow = true;
    stoneBase.receiveShadow = true;
    const towerBody = new THREE.Mesh(new THREE.CylinderGeometry(1.52, 2.22, 4.4, 8), plasterMat);
    towerBody.position.y = 4.25;
    towerBody.castShadow = true;
    const capCone = new THREE.Mesh(new THREE.ConeGeometry(1.95, 1.9, 8), roofMat);
    capCone.position.y = 7.35;
    capCone.castShadow = true;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.65, 0.22), timberMat);
    door.position.set(0, 0.85, 2.32);
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.16, 8), weatheredWoodMat);
    balcony.position.y = 2.18;
    root.add(stoneBase, towerBody, capCone, door, balcony);

    const rotor = new THREE.Group();
    rotor.position.set(0, 5.75, 1.95);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.72, 8), timberMat);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);
    const sailMat = new THREE.MeshStandardMaterial({ color: '#F5EFE6', roughness: 0.85 });
    for (let b = 0; b < 4; b++) {
      const armPivot = new THREE.Group();
      armPivot.rotation.z = (b * Math.PI) / 2;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 4.1, 0.14), timberMat);
      spar.position.y = 2.05;
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.05, 0.05), sailMat);
      sail.position.set(0.48, 2.25, 0.04);
      sail.castShadow = true;
      armPivot.add(spar, sail);
      rotor.add(armPivot);
    }
    root.add(rotor);
    root.userData.spinningWindmillRotor = rotor;
    return root;
  }

  // 17. Medieval Market Stall with Striped Canopy & Goods Crates
  if (lowerName.includes('market stall') || lowerNotes.includes('marketstall')) {
    const canopyMat1 = new THREE.MeshStandardMaterial({ color: entity.styleTint ?? '#B91C1C', roughness: 0.78 });
    const canopyMat2 = new THREE.MeshStandardMaterial({ color: '#F5F0E1', roughness: 0.8 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.92, 1.05), weatheredWoodMat);
    counter.position.set(0, 0.46, 0);
    counter.castShadow = true;
    root.add(counter);
    for (const sx of [-1.12, 1.12]) {
      for (const sz of [-0.46, 0.46]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.25, 6), timberMat);
        post.position.set(sx, 1.12, sz);
        root.add(post);
      }
    }
    for (let stripe = 0; stripe < 5; stripe++) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.08, 1.68),
        stripe % 2 === 0 ? canopyMat1 : canopyMat2
      );
      strip.position.set(-1.04 + stripe * 0.52, 2.22, 0.14);
      strip.rotation.x = 0.22;
      strip.castShadow = true;
      root.add(strip);
    }
    const appleMat = new THREE.MeshStandardMaterial({ color: '#DC2626', roughness: 0.5 });
    for (const [cx, cz] of [[-0.65, 0.12], [0.55, -0.05]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 0.52), timberMat);
      crate.position.set(cx, 1.05, cz);
      const goods = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), appleMat);
      goods.position.set(cx, 1.24, cz);
      root.add(crate, goods);
    }
    return root;
  }

  // 18. Forest Crossroads Carved Wooden Signpost
  if (lowerName.includes('crossroads signpost') || lowerNotes.includes('crossroadssignpost')) {
    const cairn = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), stoneMat);
    cairn.scale.set(1.25, 0.55, 1.15);
    cairn.position.y = 0.18;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 2.35, 7), timberMat);
    post.position.y = 1.18;
    post.castShadow = true;
    root.add(cairn, post);
    const armSpecs = [
      { y: 2.02, rotY: 0.08, tiltZ: 0.04 }, // North: Village & Stone Bridge
      { y: 1.68, rotY: -1.35, tiltZ: -0.05 }, // West: Cursed Caves
      { y: 1.36, rotY: 1.22, tiltZ: 0.03 }, // East: Windmill Hill
    ];
    for (const arm of armSpecs) {
      const boardGroup = new THREE.Group();
      boardGroup.position.set(0, arm.y, 0);
      boardGroup.rotation.set(0, arm.rotY, arm.tiltZ);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.26, 0.08), weatheredWoodMat);
      plank.position.x = 0.48;
      plank.castShadow = true;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.24, 4), weatheredWoodMat);
      tip.rotation.z = -Math.PI / 2;
      tip.position.x = 1.12;
      boardGroup.add(plank, tip);
      root.add(boardGroup);
    }
    return root;
  }

  // 19. Pasture Dairy Cow (organic SDF Marching-Cubes creature with grazing head & tail animation)
  if (lowerName.includes('cow') || lowerNotes.includes('pasturecow')) {
    return populateOrganicSdfPastureCow(root, entity);
  }

  // 20. Pasture Farm Pig (organic SDF Marching-Cubes creature with snout-rooting & tail-wiggle animation)
  if (lowerName.includes('pig') || lowerNotes.includes('pasturepig')) {
    return populateOrganicSdfPasturePig(root, entity);
  }

  // 21. Dog Sitting Intently Staring Up at Butcher Sausages
  if (lowerNotes.includes('butcherdog')) {
    populateOrganicSdfVillageDog(root, {
      coatHex: '#C27D38',
      patchHex: '#F3E5D0',
      collarHex: '#B91C1C',
      breed: 'terrier',
      phase: 1.1,
    });
    if (root.userData.wanderingDog) {
      (root.userData.wanderingDog as { lookUpAngle?: number }).lookUpAngle = -0.58;
    }
    return root;
  }

  // 22. Old Lady Beating a Hanging Rug on a Clothesline Wire with a Broom
  if (lowerNotes.includes('rugbeating')) {
    for (const px of [-1.45, 1.45]) {
      const post = new THREE.Mesh(
        createHandHewnTimberGeometry(0.14, 2.35, 0.14, { curveAxis: 'y', seed: px > 0 ? 11 : 12 }),
        timberMat
      );
      post.position.set(px, 1.18, 0);
      post.castShadow = true;
      root.add(post);
    }
    const lineMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.6 });
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 2.9, 6), lineMat);
    wire.rotation.z = Math.PI * 0.5;
    wire.position.set(0, 2.22, 0);
    root.add(wire);

    const rugPivot = new THREE.Group();
    rugPivot.position.set(0, 2.22, 0);
    const rugMat = new THREE.MeshStandardMaterial({ color: '#991B1B', roughness: 0.92, side: THREE.DoubleSide });
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.9 });
    const rugBody = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.25, 0.08, 4, 4, 1), rugMat);
    rugBody.position.y = -0.68;
    rugBody.castShadow = true;
    const rugTrim = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.18, 0.1), stripeMat);
    rugTrim.position.y = -0.95;
    rugPivot.add(rugBody, rugTrim);
    root.add(rugPivot);

    const oldLady = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_rug_beating_lady',
      tunicColor: '#5B21B6',
      hairColor: '#E2E8F0',
      apronColor: '#FEF3C7',
    });
    oldLady.root.position.set(0.15, 0, 1.05);
    oldLady.root.rotation.y = Math.PI;
    const broom = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 6), timberMat);
    shaft.rotation.x = 0.45;
    shaft.position.set(0, -0.15, 0.35);
    const bristles = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.14, 0.14),
      new THREE.MeshStandardMaterial({ color: '#D4A857', roughness: 0.92 })
    );
    bristles.position.set(0, -0.58, 0.65);
    broom.add(shaft, bristles);
    if (oldLady.rightHandBone) {
      oldLady.rightHandBone.add(broom);
    } else {
      oldLady.armR.add(broom);
    }
    root.add(oldLady.root);
    root.userData.rugBeatingLady = {
      torso: oldLady.torso,
      armR: oldLady.armR,
      rugPivot,
      customInst: oldLady.customInst,
    };
    return root;
  }

  // 23. Man Chopping Firewood on Oak Stump beside Stacked Firewood Pile
  if (lowerNotes.includes('woodchopper')) {
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.72, 10), timberMat);
    stump.position.set(0, 0.36, 0);
    stump.castShadow = true;
    const splitLog = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.46, 8), weatheredWoodMat);
    splitLog.position.set(0, 0.95, 0);
    root.add(stump, splitLog);

    // Stacked pyramid pile of split firewood
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4 - row; col++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.72, 7), weatheredWoodMat);
        log.rotation.x = Math.PI * 0.5;
        log.position.set(-1.35 + col * 0.3 + row * 0.15, 0.15 + row * 0.24, -0.45);
        log.castShadow = true;
        root.add(log);
      }
    }

    const chopper = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_wood_chopper',
      tunicColor: '#92400E',
      hairColor: '#451A03',
      apronColor: '#78350F',
    });
    chopper.root.position.set(0, 0, 1.12);
    chopper.root.rotation.y = Math.PI;
    const axe = new THREE.Group();
    const axeHaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.88, 6), timberMat);
    axeHaft.rotation.x = Math.PI * 0.44;
    axeHaft.position.set(0, -0.02, 0.38);
    const axeBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.22, 0.28),
      new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.78, roughness: 0.32 })
    );
    axeBlade.position.set(0, 0.04, 0.78);
    axe.add(axeHaft, axeBlade);
    if (chopper.rightHandBone) {
      chopper.rightHandBone.add(axe);
    } else {
      chopper.armR.add(axe);
    }
    root.add(chopper.root);
    root.userData.woodChopper = {
      torso: chopper.torso,
      armR: chopper.armR,
      customInst: chopper.customInst,
    };
    return root;
  }

  // 24. Gossiping Village Folk Cluster
  if (lowerNotes.includes('gossip')) {
    const colors = ['#0F766E', '#B45309', '#991B1B'];
    const gossips: {
      torso: THREE.Group;
      head: THREE.Group;
      armR: THREE.Group;
      phase: number;
      customInst?: CustomModelInstance;
    }[] = [];
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const fig = buildMiniVillagerFigure({
        profileKeyOrSeed: `rpg_gossip_${i}`,
        tunicColor: colors[i % colors.length],
        hairColor: i === 1 ? '#CBD5E1' : '#451A03',
        apronColor: '#F5F5F4',
      });
      fig.root.position.set(Math.cos(ang) * 0.85, 0, Math.sin(ang) * 0.85);
      fig.root.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
      root.add(fig.root);
      gossips.push({
        torso: fig.torso,
        head: fig.head,
        armR: fig.armR,
        phase: i * 1.9,
        customInst: fig.customInst,
      });
    }
    root.userData.gossipCluster = gossips;
    return root;
  }

  // 25. Children Playing Chase & Hide-and-Seek
  if (lowerNotes.includes('chasekids')) {
    const kidColors = ['#0284C7', '#E11D48', '#16A34A'];
    const kids: {
      pivot: THREE.Group;
      radiusX: number;
      radiusZ: number;
      speed: number;
      offset: number;
      customInst?: CustomModelInstance;
    }[] = [];
    for (let i = 0; i < 3; i++) {
      const fig = buildMiniVillagerFigure({
        profileKeyOrSeed: `rpg_kid_chase_${i}`,
        tunicColor: kidColors[i],
        hairColor: i === 0 ? '#F59E0B' : '#451A03',
      });
      fig.root.scale.setScalar(0.68);
      root.add(fig.root);
      kids.push({
        pivot: fig.root,
        radiusX: 2.6,
        radiusZ: 2.0,
        speed: 1.55,
        offset: i * 1.15,
        customInst: fig.customInst,
      });
    }
    root.userData.chaseKids = kids;
    return root;
  }

  // 26. Child Splashing in Shallow River Bend
  if (lowerNotes.includes('splashingchild')) {
    const child = buildMiniVillagerFigure({
      profileKeyOrSeed: 'rpg_river_splash_kid',
      tunicColor: '#0369A1',
      hairColor: '#78350F',
    });
    child.root.scale.setScalar(0.7);
    root.add(child.root);
    const splashMat = new THREE.MeshStandardMaterial({
      color: '#E0F2FE',
      emissive: '#BAE6FD',
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.72,
    });
    const splashRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 6, 18), splashMat);
    splashRing.rotation.x = Math.PI * 0.5;
    const drops = new THREE.Group();
    const dropGeo = new THREE.SphereGeometry(0.055, 6, 6);
    for (let d = 0; d < 10; d++) {
      drops.add(new THREE.Mesh(dropGeo, splashMat));
    }
    root.add(splashRing, drops);
    root.userData.splashingChild = {
      childRoot: child.root,
      splashRing,
      drops,
      customInst: child.customInst,
    };
    return root;
  }

  // 27. Woodland Forest Glade Animal Council (Mossy Log + Large Mossy Rock + Campfire + Animal Friends)
  if (lowerNotes.includes('animalmeeting')) {
    // Warm Stone Ring & Flickering Campfire
    const stoneRingGeo = new THREE.DodecahedronGeometry(0.2, 0);
    for (let s = 0; s < 9; s++) {
      const a = (s / 9) * Math.PI * 2;
      const st = new THREE.Mesh(stoneRingGeo, stoneMat);
      st.position.set(Math.cos(a) * 0.72, 0.1, Math.sin(a) * 0.72);
      st.scale.set(1.1, 0.72, 1.0);
      root.add(st);
    }
    const coals = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({ color: '#FF5722', emissive: '#FF3D00', emissiveIntensity: 2.2 })
    );
    coals.scale.set(1.2, 0.45, 1.2);
    coals.position.y = 0.14;
    root.add(coals);
    const fireFlames: THREE.Mesh[] = [];
    const fMat = new THREE.MeshStandardMaterial({
      color: '#FBBF24',
      emissive: '#F97316',
      emissiveIntensity: 2.4,
      transparent: true,
      opacity: 0.88,
    });
    for (let f = 0; f < 3; f++) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.18 - f * 0.03, 0.62 - f * 0.1, 7), fMat);
      fl.position.set((f - 1) * 0.1, 0.36, (f % 2 - 0.5) * 0.1);
      root.add(fl);
      fireFlames.push(fl);
    }

    // Large Mossy-Topped Fallen Log on Left + Large Mossy Boulder on Right
    const fallenLog = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 3.2, 10), timberMat);
    fallenLog.rotation.z = Math.PI * 0.5;
    fallenLog.rotation.y = 0.45;
    fallenLog.position.set(-2.05, 0.38, -0.5);
    fallenLog.castShadow = true;
    const logMossCap = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 2.8, 10, 1, false, 0, Math.PI), mossMat);
    logMossCap.rotation.z = Math.PI * 0.5;
    logMossCap.rotation.y = 0.45;
    logMossCap.position.set(-2.05, 0.46, -0.5);
    root.add(fallenLog, logMossCap);

    const mossyRock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 1), darkStoneMat);
    mossyRock.scale.set(1.25, 0.72, 1.15);
    mossyRock.position.set(2.15, 0.52, -0.4);
    mossyRock.castShadow = true;
    const rockMoss = new THREE.Mesh(new THREE.SphereGeometry(1.05, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), mossMat);
    rockMoss.scale.set(1.22, 0.62, 1.12);
    rockMoss.position.set(2.15, 0.68, -0.4);
    root.add(mossyRock, rockMoss);

    // Friendly Woodland Animal Friends Gathered in Council (Fox, Rabbit, Badger/Owl, Squirrel)
    const critters: { group: THREE.Group; phase: number }[] = [];
    const buildCritter = (
      col: string,
      bellCol: string,
      px: number,
      py: number,
      pz: number,
      sc: number,
      hasLongEars: boolean,
      phase: number
    ) => {
      const cg = new THREE.Group();
      cg.position.set(px, py, pz);
      cg.userData.baseY = py;
      cg.rotation.y = Math.atan2(-px, -pz);
      const cMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.78 });
      const bMat = new THREE.MeshStandardMaterial({ color: bellCol, roughness: 0.8 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.28 * sc, 10, 8), cMat);
      body.scale.set(1.0, 1.15, 1.15);
      body.position.y = 0.28 * sc;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2 * sc, 10, 8), cMat);
      head.position.set(0, 0.56 * sc, 0.14 * sc);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.18 * sc, 8, 8), bMat);
      belly.position.set(0, 0.28 * sc, 0.18 * sc);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.08 * sc, 0.26 * sc, 4, 8), cMat);
      tail.position.set(0, 0.26 * sc, -0.3 * sc);
      tail.rotation.x = -0.8;
      cg.add(body, head, belly, tail);
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(
          hasLongEars ? new THREE.CapsuleGeometry(0.04 * sc, 0.22 * sc, 4, 6) : new THREE.ConeGeometry(0.065 * sc, 0.15 * sc, 6),
          cMat
        );
        ear.position.set(side * 0.1 * sc, (hasLongEars ? 0.8 : 0.72) * sc, 0.14 * sc);
        cg.add(ear);
      }
      root.add(cg);
      critters.push({ group: cg, phase });
    };
    buildCritter('#D97706', '#FEF3C7', -1.85, 0.82, -0.35, 1.0, false, 0.3); // Fox perched on mossy log
    buildCritter('#E7E5E4', '#FFFFFF', 2.05, 1.18, -0.32, 0.85, true, 1.5); // White Rabbit perched on mossy boulder
    buildCritter('#78350F', '#D6D3D1', -0.55, 0.0, 1.65, 0.78, false, 2.7); // Woodland Badger/Squirrel by campfire
    buildCritter('#92400E', '#FDE68A', 0.95, 0.0, 1.55, 0.72, false, 4.1); // Squirrel sitting upright
    root.userData.forestGladeCouncil = { fireFlames, critters };
    return root;
  }

  // 28. Friendly Snoring Cave Bear Curled Up Dreaming of Honey
  if (lowerNotes.includes('sleepingbear')) {
    const furMat = new THREE.MeshStandardMaterial({ color: '#6D4226', roughness: 0.86 });
    const muzzleMat = new THREE.MeshStandardMaterial({ color: '#A1744F', roughness: 0.82 });
    const leafBed = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.9, 0.18, 12),
      new THREE.MeshStandardMaterial({ color: '#854D27', roughness: 0.92 })
    );
    leafBed.position.y = 0.09;
    root.add(leafBed);

    const bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.88, 14, 12), furMat);
    bellyMesh.scale.set(1.12, 0.82, 1.38);
    bellyMesh.position.set(0, 0.68, -0.1);
    bellyMesh.castShadow = true;
    root.add(bellyMesh);

    const headGroup = new THREE.Group();
    headGroup.position.set(0.32, 0.65, 0.96);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), furMat);
    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), muzzleMat);
    snout.scale.set(1.0, 0.82, 1.18);
    snout.position.set(0, -0.08, 0.36);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), darkStoneMat);
    nose.position.set(0, -0.02, 0.62);
    headGroup.add(skull, snout, nose);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), furMat);
      ear.position.set(side * 0.3, 0.34, -0.05);
      headGroup.add(ear);
    }
    root.add(headGroup);

    // Paws tucked comfortably around head & side
    for (const [px, py, pz] of [[-0.55, 0.26, 0.88], [0.68, 0.26, 0.72], [-0.72, 0.26, -0.58], [0.72, 0.26, -0.58]]) {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), furMat);
      paw.scale.set(1.15, 0.65, 1.25);
      paw.position.set(px, py, pz);
      root.add(paw);
    }

    // Floating Golden Honey-Pot Dream Bubble above Bear!
    const dreamGroup = new THREE.Group();
    dreamGroup.position.set(0.2, 1.45, 0.9);
    const honeyGlowMat = new THREE.MeshStandardMaterial({
      color: '#FBBF24',
      emissive: '#F59E0B',
      emissiveIntensity: 1.35,
      transparent: true,
      opacity: 0.82,
    });
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), honeyGlowMat);
    const puff1 = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), honeyGlowMat);
    puff1.position.set(0, -0.35, 0);
    const puff2 = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), honeyGlowMat);
    puff2.position.set(0.06, -0.18, 0);
    dreamGroup.add(pot, puff1, puff2);
    root.add(dreamGroup);

    root.userData.sleepingBear = { bellyMesh, headGroup, dreamGroup };
    return root;
  }

  // 29. Gnarly Crooked Tree with Hanging Beehive & Swarming Buzzing Bees
  if (lowerNotes.includes('beehive')) {
    const barkMat = new THREE.MeshStandardMaterial({ color: '#4A321F', roughness: 0.94 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.86 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.86 });
    // Gnarly crooked multi-segment trunk & roots
    const trunkLow = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.68, 2.3, 8), barkMat);
    trunkLow.position.set(0, 1.15, 0);
    trunkLow.rotation.z = 0.08;
    trunkLow.castShadow = true;
    const trunkHigh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 2.1, 8), barkMat);
    trunkHigh.position.set(-0.22, 2.95, 0.08);
    trunkHigh.rotation.z = -0.14;
    trunkHigh.castShadow = true;
    const branchOut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, 2.2, 7), barkMat);
    branchOut.position.set(0.85, 3.15, 0);
    branchOut.rotation.z = -1.18;
    branchOut.castShadow = true;
    root.add(trunkLow, trunkHigh, branchOut);

    for (const [cx, cy, cz, r, m] of [
      [-0.4, 4.35, 0, 1.45, leafMat],
      [0.75, 4.05, 0.45, 1.2, leafMat2],
      [-0.75, 3.85, -0.55, 1.15, leafMat2],
    ] as const) {
      const clump = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), m);
      clump.position.set(cx, cy, cz);
      clump.scale.set(1.15, 0.82, 1.1);
      clump.castShadow = true;
      root.add(clump);
    }

    // Hanging Golden Ribbed Beehive suspended beneath the gnarled limb
    const hivePivot = new THREE.Group();
    hivePivot.position.set(1.55, 3.38, 0);
    const hiveMat = new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.62 });
    const hiveGold = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.55 });
    for (let ring = 0; ring < 4; ring++) {
      const rad = [0.16, 0.24, 0.22, 0.13][ring];
      const tier = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), ring % 2 === 0 ? hiveMat : hiveGold);
      tier.scale.set(1.0, 0.65, 1.0);
      tier.position.y = -0.14 - ring * 0.14;
      hivePivot.add(tier);
    }
    root.add(hivePivot);

    // 14 Swarming Animated Honeybees orbiting the hive!
    const beeMat = new THREE.MeshStandardMaterial({ color: '#FACC15', emissive: '#CA8A04', emissiveIntensity: 0.35 });
    const wingMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.85 });
    const bees: { mesh: THREE.Object3D; phase: number; radius: number; speed: number; yOff: number }[] = [];
    for (let b = 0; b < 14; b++) {
      const bg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), beeMat);
      body.scale.set(0.85, 0.85, 1.45);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.01, 0.05), wingMat);
      wing.position.y = 0.04;
      bg.add(body, wing);
      hivePivot.add(bg);
      bees.push({
        mesh: bg,
        phase: b * 1.1,
        radius: 0.42 + (b % 4) * 0.16,
        speed: 2.2 + (b % 3) * 0.75,
        yOff: -0.35 + ((b % 5) - 2) * 0.14,
      });
    }
    root.userData.beehiveTree = { hivePivot, bees };
    return root;
  }

  // 30. Mounted Road Horseback Rider (Period Villager Riding Saddled Organic SDF Horse along Trails!)
  if (lowerNotes.includes('roadrider')) {
    const horse = populateOrganicSdfHorse(root, {
      coatHex: entity.styleTint ?? '#7C3E1D',
      maneHex: '#24140B',
      saddleHex: '#4B2816',
      hasBlaze: true,
      hasSock: true,
      phase: 0.4,
      showEquipment: true,
      mode: 'pasture',
    });
    const rider = buildMiniVillagerFigure({
      profileKeyOrSeed: `rpg_rider_${entity.id}`,
      tunicColor: '#1E40AF',
      hairColor: '#451A03',
      hatColor: '#78350F',
      seated: true,
    });
    rider.root.position.set(0, 1.24, -0.04);
    root.add(rider.root);
    root.userData.tetheredHorses = [
      { headPivot: horse.headPivot, tailPivot: horse.tailPivot, phase: 0.4 },
    ];
    return root;
  }

  return null;
}

const sdfAnimalOrbCache = new Map<string, THREE.BufferGeometry>();
function getOrBuildSdfAnimalOrbGeo(radius: number, res = 10): THREE.BufferGeometry {
  const key = `${radius.toFixed(4)}_${res}`;
  const cached = sdfAnimalOrbCache.get(key);
  if (cached) return cached;
  const r = Math.max(0.004, radius);
  const evalFn = new SdfFieldEvaluator(
    [
      {
        kind: 'ellipsoid',
        a: [0, 0, 0],
        b: [r, r, r],
        startRadius: r,
        midRadius: r,
        endRadius: r,
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    r * 0.1
  );
  const geo = polygonizeSdfToGeometry(evalFn, 0, res, false).geometry;
  sdfAnimalOrbCache.set(key, geo);
  return geo;
}

const sdfHorseGearGeoCache = new Map<string, THREE.BufferGeometry>();
function getOrBuildSdfHorseGearGeo(
  key: string,
  prims: SdfPrimitive[],
  _halfExtents: [number, number, number],
  k = 0.025,
  res = 16
): THREE.BufferGeometry {
  const cached = sdfHorseGearGeoCache.get(key);
  if (cached) return cached;
  const evalFn = new SdfFieldEvaluator(prims, k);
  const geo = polygonizeSdfToGeometry(evalFn, 0, res, false).geometry;
  sdfHorseGearGeoCache.set(key, geo);
  return geo;
}

type SdfPigVariant = 'rosy' | 'saddleback' | 'peaches';
const sdfPigGeometryCache = new Map<SdfPigVariant, THREE.BufferGeometry>();
let sharedSdfPigClayMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfPigEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfPigSpecMat: THREE.MeshBasicMaterial | null = null;

function getOrBuildOrganicSdfPigGeometry(variant: SdfPigVariant): THREE.BufferGeometry {
  const cached = sdfPigGeometryCache.get(variant);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const basePink = hexToRgb(
    variant === 'peaches' ? '#FBB6CE' : variant === 'saddleback' ? '#F9A8D4' : '#F8A4CE'
  );
  const bellyPink = hexToRgb('#FDE2EE');
  const cheekPink = hexToRgb('#F9A8D4');
  const blushPink = hexToRgb('#F472B6');
  const snoutPink = hexToRgb('#F687B3');
  const snoutDiscPink = hexToRgb('#EC4899');
  const nostrilDark = hexToRgb('#831843');
  const earPink = hexToRgb('#F472B6');
  const hoofDark = hexToRgb('#4A2C2A');
  const spotBrown = hexToRgb('#5C3A28');

  // Bone indices: 0 = bodyBone, 1 = headBone (headPivot), 2 = tailBone (tailPivot)
  const prims: SdfPrimitive[] = [
    // 1. Plump rounded barrel torso, chubby rump & warm rosy belly
    {
      kind: 'capsule',
      a: [0, 0.37, -0.22],
      b: [0, 0.38, 0.21],
      oval: [1.08, 1.0],
      startRadius: 0.245,
      midRadius: 0.295,
      endRadius: 0.25,
      curvature: 0.08,
      blendScale: 1.0,
      color: basePink,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.18,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.39, -0.26],
      b: [0.235, 0.235, 0.215],
      startRadius: 0.23,
      midRadius: 0.23,
      endRadius: 0.23,
      curvature: 0,
      blendScale: 0.9,
      color: basePink,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.285, -0.01],
      b: [0.225, 0.165, 0.27],
      startRadius: 0.2,
      midRadius: 0.2,
      endRadius: 0.2,
      curvature: 0,
      blendScale: 0.85,
      color: bellyPink,
      boneA: 0,
    },

    // 2. Smooth-blended neck bridge, round forehead & chubby jowl cheeks
    {
      kind: 'capsule',
      a: [0, 0.39, 0.16],
      b: [0, 0.425, 0.34],
      startRadius: 0.225,
      midRadius: 0.21,
      endRadius: 0.205,
      curvature: 0.02,
      blendScale: 0.95,
      color: basePink,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.88,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.455, 0.375],
      b: [0.195, 0.195, 0.215],
      startRadius: 0.2,
      midRadius: 0.2,
      endRadius: 0.2,
      curvature: 0,
      blendScale: 0.85,
      color: basePink,
      boneA: 1,
    },
  ];

  // Symmetrical chubby cheeks, blush spots, eye sockets, floppy ears & nostrils
  for (const side of [-1, 1] as const) {
    // Chubby jowl cheek
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.112, 0.385, 0.405],
      b: [0.115, 0.11, 0.125],
      startRadius: 0.11,
      midRadius: 0.11,
      endRadius: 0.11,
      curvature: 0,
      blendScale: 0.78,
      color: cheekPink,
      boneA: 1,
    });
    // Rosy cheek blush marking
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.135, 0.405, 0.455],
      b: [0.062, 0.052, 0.062],
      startRadius: 0.06,
      midRadius: 0.06,
      endRadius: 0.06,
      curvature: 0,
      color: blushPink,
      boneA: 1,
      colorOnly: true,
    });
    // Forward-cupped floppy leaf ear seamlessly fused into crown
    prims.push({
      kind: 'capsule',
      a: [side * 0.128, 0.565, 0.355],
      b: [side * 0.215, 0.515, 0.48],
      oval: [1.36, 0.54],
      startRadius: 0.052,
      midRadius: 0.066,
      endRadius: 0.034,
      curvature: 0.2,
      blendScale: 0.34,
      color: earPink,
      boneA: 1,
    });
    // Inner ear pink concavity paint
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.175, 0.51, 0.435],
      b: [0.045, 0.032, 0.045],
      startRadius: 0.04,
      midRadius: 0.04,
      endRadius: 0.04,
      curvature: 0,
      color: snoutDiscPink,
      boneA: 1,
      colorOnly: true,
    });
    // Subtle organic eye socket dimple
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.106, 0.47, 0.515],
      b: [0.028, 0.028, 0.022],
      startRadius: 0.026,
      midRadius: 0.026,
      endRadius: 0.026,
      curvature: 0,
      blendScale: 0.16,
      color: cheekPink,
      boneA: 1,
    });
  }

  // 3. Upturned organic snout bridge + flat flared snout disc + lower chin smile + carved nostrils
  prims.push(
    {
      kind: 'capsule',
      a: [0, 0.405, 0.445],
      b: [0, 0.398, 0.57],
      oval: [1.14, 0.94],
      startRadius: 0.132,
      midRadius: 0.11,
      endRadius: 0.106,
      curvature: 0.06,
      blendScale: 0.62,
      color: snoutPink,
      boneA: 1,
    },
    {
      kind: 'roundedBox',
      a: [0, 0.402, 0.596],
      b: [0.102, 0.08, 0.035],
      roundness: 0.032,
      startRadius: 0.08,
      midRadius: 0.08,
      endRadius: 0.08,
      curvature: 0,
      blendScale: 0.35,
      color: snoutDiscPink,
      boneA: 1,
    },
    {
      kind: 'capsule',
      a: [-0.042, 0.335, 0.485],
      b: [0.042, 0.335, 0.485],
      startRadius: 0.044,
      midRadius: 0.05,
      endRadius: 0.044,
      curvature: -0.08,
      blendScale: 0.42,
      color: snoutPink,
      boneA: 1,
    }
  );

  for (const side of [-1, 1] as const) {
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.036, 0.404, 0.626],
      b: [0.022, 0.029, 0.025],
      startRadius: 0.024,
      midRadius: 0.024,
      endRadius: 0.024,
      curvature: 0,
      blendScale: 0.14,
      color: nostrilDark,
      boneA: 1,
    });
  }

  // 4. Four chubby tapered legs seamlessly blended into shoulders/hips + dark cloven hooves
  const legCoords: [number, number][] = [
    [-0.142, -0.215],
    [0.142, -0.215],
    [-0.138, 0.195],
    [0.138, 0.195],
  ];
  for (const [lx, lz] of legCoords) {
    prims.push(
      {
        kind: 'capsule',
        a: [lx, 0.295, lz],
        b: [lx * 0.96, 0.095, lz],
        startRadius: 0.092,
        midRadius: 0.066,
        endRadius: 0.052,
        curvature: 0.03,
        blendScale: 0.52,
        color: basePink,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx * 0.96, 0.085, lz - 0.005],
        b: [lx * 0.96, 0.026, lz + 0.016],
        startRadius: 0.05,
        midRadius: 0.054,
        endRadius: 0.057,
        curvature: 0,
        blendScale: 0.22,
        color: hoofDark,
        boneA: 0,
      }
    );
  }

  // 5. Curled piggy tail (bound to tailBone = 2)
  prims.push(
    {
      kind: 'capsule',
      a: [0, 0.45, -0.36],
      b: [0.016, 0.535, -0.445],
      startRadius: 0.038,
      midRadius: 0.03,
      endRadius: 0.024,
      curvature: 0.24,
      blendScale: 0.28,
      color: earPink,
      boneA: 0,
      boneB: 2,
      boneLerp: 0.9,
    },
    {
      kind: 'capsule',
      a: [0.016, 0.535, -0.445],
      b: [-0.024, 0.505, -0.415],
      startRadius: 0.024,
      midRadius: 0.02,
      endRadius: 0.015,
      curvature: 0.3,
      blendScale: 0.18,
      color: earPink,
      boneA: 2,
    }
  );

  // 6. Optional cute heritage spotted saddleback patches
  if (variant === 'saddleback') {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [0.06, 0.52, -0.02],
        b: [0.19, 0.16, 0.18],
        startRadius: 0.17,
        midRadius: 0.17,
        endRadius: 0.17,
        curvature: 0,
        color: spotBrown,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [-0.09, 0.47, -0.23],
        b: [0.15, 0.15, 0.14],
        startRadius: 0.14,
        midRadius: 0.14,
        endRadius: 0.14,
        curvature: 0,
        color: spotBrown,
        boneA: 0,
        colorOnly: true,
      }
    );
  }

  const evaluator = new SdfFieldEvaluator(prims, 0.072);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 3, 44, false);
  sdfPigGeometryCache.set(variant, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfPasturePig(root: THREE.Group, entity: LevelEntity): THREE.Group {
  if (!sharedSdfPigClayMat) {
    sharedSdfPigClayMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.02,
    });
  }
  if (!sharedSdfPigEyeMat) {
    sharedSdfPigEyeMat = new THREE.MeshStandardMaterial({
      color: '#1F1216',
      roughness: 0.14,
      metalness: 0.08,
    });
  }
  if (!sharedSdfPigSpecMat) {
    sharedSdfPigSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }

  // Deterministic cute coat variety across pigs in the pasture
  const seedHash = Math.abs(
    Math.round(
      (entity.position?.x ?? 0) * 1370 +
        (entity.position?.y ?? 0) * 2930 +
        (entity.id?.charCodeAt(0) ?? 7)
    )
  );
  const variant: SdfPigVariant =
    seedHash % 3 === 0 ? 'saddleback' : seedHash % 3 === 1 ? 'peaches' : 'rosy';
  const pigGeo = getOrBuildOrganicSdfPigGeometry(variant);

  // 3-bone skeleton: bodyBone (0), headBone / headPivot (1), tailBone / tailPivot (2)
  const bodyBone = new THREE.Bone();
  bodyBone.name = 'PigBody';
  bodyBone.position.set(0, 0.37, 0);

  const headBone = new THREE.Bone();
  headBone.name = 'PigHead';
  headBone.position.set(0, 0.055, 0.30);

  const tailBone = new THREE.Bone();
  tailBone.name = 'PigTail';
  tailBone.position.set(0, 0.08, -0.36);

  bodyBone.add(headBone, tailBone);
  root.add(bodyBone);

  // Glossy dark-brown bead eyes + white specular catchlights parented to headBone so they move with head rooting
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(0.023, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.0085, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfPigEyeMat);
    // World socket is [side * 0.104, 0.468, 0.505]; headBone world rest pos is [0, 0.425, 0.30]
    eye.position.set(side * 0.104, 0.043, 0.205);
    eye.scale.set(0.92, 1.08, 0.88);
    const catchlight = new THREE.Mesh(specGeo, sharedSdfPigSpecMat);
    catchlight.position.set(side * 0.006, 0.008, 0.017);
    eye.add(catchlight);
    headBone.add(eye);
  }

  const skinnedMesh = new THREE.SkinnedMesh(pigGeo, sharedSdfPigClayMat);
  skinnedMesh.name = 'OrganicSdfPasturePig';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([bodyBone, headBone, tailBone]);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  // Subtle organic size variation (some chubby adults, some smaller piglets)
  const sizeScale = seedHash % 5 === 0 ? 0.82 : 0.96 + (seedHash % 4) * 0.045;
  root.scale.multiplyScalar(sizeScale);

  root.userData.rootingPig = {
    headPivot: headBone,
    tailPivot: tailBone,
    phase: (seedHash % 17) * 0.37,
  };
  return root;
}

// ------------------------------------------------------------------------------------------------
// ORGANIC SDF PASTURE DAIRY COW (Marching Cubes with grazing head & tail rigging)
// ------------------------------------------------------------------------------------------------
type SdfCowVariant = 'holstein' | 'jersey' | 'highland';
const sdfCowGeometryCache = new Map<SdfCowVariant, THREE.BufferGeometry>();
let sharedSdfCowClayMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfCowEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfCowSpecMat: THREE.MeshBasicMaterial | null = null;

function getOrBuildOrganicSdfCowGeometry(variant: SdfCowVariant): THREE.BufferGeometry {
  const cached = sdfCowGeometryCache.get(variant);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const baseCol = hexToRgb(
    variant === 'jersey' ? '#C89A6A' : variant === 'highland' ? '#A2522A' : '#F9FAFB'
  );
  const bellyCol = hexToRgb(
    variant === 'jersey' ? '#DFCBA2' : variant === 'highland' ? '#C27546' : '#F3F4F6'
  );
  const muzzlePink = hexToRgb('#FCA5A5');
  const nosePink = hexToRgb('#F87171');
  const nostrilDark = hexToRgb('#450A0A');
  const udderPink = hexToRgb('#FDA4AF');
  const teatPink = hexToRgb('#F43F5E');
  const hornIvory = hexToRgb('#FEF3C7');
  const hornTip = hexToRgb('#78350F');
  const hoofDark = hexToRgb('#292524');
  const spotDark = hexToRgb(variant === 'jersey' ? '#78350F' : variant === 'highland' ? '#5A260F' : '#18181B');
  const earCol = hexToRgb(variant === 'jersey' ? '#8C4E22' : variant === 'highland' ? '#6E2D12' : '#18181B');

  // Bone indices: 0 = bodyBone, 1 = headBone (headPivot), 2 = tailBone (tailPivot)
  const prims: SdfPrimitive[] = [
    // 1. Plump barrel torso, muscular rump & gentle belly
    {
      kind: 'capsule',
      a: [0, 0.74, -0.38],
      b: [0, 0.76, 0.32],
      oval: [1.08, 1.02],
      startRadius: 0.35,
      midRadius: 0.40,
      endRadius: 0.36,
      curvature: 0.05,
      blendScale: 0.95,
      color: baseCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.78, -0.44],
      b: [0.33, 0.32, 0.28],
      startRadius: 0.31,
      midRadius: 0.31,
      endRadius: 0.31,
      curvature: 0,
      blendScale: 0.85,
      color: baseCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.58, -0.04],
      b: [0.31, 0.22, 0.36],
      startRadius: 0.26,
      midRadius: 0.26,
      endRadius: 0.26,
      curvature: 0,
      blendScale: 0.82,
      color: bellyCol,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [0, 0.76, 0.18],
      b: [0, 0.84, 0.42],
      startRadius: 0.34,
      midRadius: 0.35,
      endRadius: 0.32,
      curvature: 0.04,
      blendScale: 0.9,
      color: baseCol,
      boneA: 0,
    },

    // 2. Soft rounded udder & teats
    {
      kind: 'ellipsoid',
      a: [0, 0.44, -0.26],
      b: [0.16, 0.12, 0.15],
      startRadius: 0.14,
      midRadius: 0.14,
      endRadius: 0.14,
      curvature: 0,
      blendScale: 0.45,
      color: udderPink,
      boneA: 0,
    },
  ];

  // 4 teats
  for (const tx of [-0.065, 0.065] as const) {
    for (const tz of [-0.30, -0.22] as const) {
      prims.push({
        kind: 'capsule',
        a: [tx, 0.38, tz],
        b: [tx, 0.33, tz],
        startRadius: 0.022,
        midRadius: 0.02,
        endRadius: 0.018,
        curvature: 0,
        blendScale: 0.2,
        color: teatPink,
        boneA: 0,
      });
    }
  }

  // 3. Four sturdy muscular legs seamlessly blended into shoulders & hips
  const cowLegs: [number, number, boolean][] = [
    [-0.24, -0.38, false],
    [0.24, -0.38, false],
    [-0.23, 0.32, true],
    [0.23, 0.32, true],
  ];
  for (const [lx, lz, isFront] of cowLegs) {
    prims.push(
      {
        kind: 'capsule',
        a: [lx, 0.68, lz],
        b: [lx * 0.94, 0.32, lz],
        startRadius: 0.16,
        midRadius: 0.12,
        endRadius: 0.092,
        curvature: 0.02,
        blendScale: 0.58,
        color: baseCol,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx * 0.94, 0.32, lz],
        b: [lx * 0.94, 0.07, isFront ? lz + 0.015 : lz - 0.01],
        startRadius: 0.088,
        midRadius: 0.078,
        endRadius: 0.076,
        curvature: 0,
        blendScale: 0.42,
        color: baseCol,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx * 0.94, 0.07, isFront ? lz + 0.015 : lz - 0.01],
        b: [lx * 0.94, 0.015, isFront ? lz + 0.035 : lz + 0.01],
        startRadius: 0.076,
        midRadius: 0.082,
        endRadius: 0.086,
        curvature: 0,
        blendScale: 0.26,
        color: hoofDark,
        boneA: 0,
      }
    );
  }

  // 4. Arched neck, bovine skull & wide friendly pink muzzle (bound to headBone = 1)
  prims.push(
    {
      kind: 'capsule',
      a: [0, 0.77, 0.30],
      b: [0, 0.92, 0.58],
      startRadius: 0.26,
      midRadius: 0.24,
      endRadius: 0.22,
      curvature: 0.03,
      blendScale: 0.92,
      color: baseCol,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.85,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.94, 0.68],
      b: [0.18, 0.19, 0.22],
      startRadius: 0.18,
      midRadius: 0.18,
      endRadius: 0.18,
      curvature: 0,
      blendScale: 0.85,
      color: baseCol,
      boneA: 1,
    },
    {
      kind: 'capsule',
      a: [0, 0.96, 0.62],
      b: [0, 0.91, 0.82],
      startRadius: 0.17,
      midRadius: 0.15,
      endRadius: 0.14,
      curvature: 0,
      blendScale: 0.75,
      color: baseCol,
      boneA: 1,
    },
    {
      kind: 'capsule',
      a: [0, 0.83, 0.82],
      b: [0, 0.82, 0.96],
      oval: [1.32, 0.94],
      startRadius: 0.15,
      midRadius: 0.14,
      endRadius: 0.13,
      curvature: 0,
      blendScale: 0.62,
      color: muzzlePink,
      boneA: 1,
    },
    {
      kind: 'roundedBox',
      a: [0, 0.815, 0.99],
      b: [0.13, 0.075, 0.038],
      roundness: 0.032,
      startRadius: 0.08,
      midRadius: 0.08,
      endRadius: 0.08,
      curvature: 0,
      blendScale: 0.32,
      color: nosePink,
      boneA: 1,
    }
  );

  // Symmetrical nostrils, organic eye sockets, gentle drooping ears & curved horns
  for (const side of [-1, 1] as const) {
    // Carved nostril dimple
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.052, 0.815, 1.01],
      b: [0.024, 0.02, 0.02],
      startRadius: 0.022,
      midRadius: 0.022,
      endRadius: 0.022,
      curvature: 0,
      color: nostrilDark,
      boneA: 1,
    });
    // Organic eye socket dimple
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.155, 0.975, 0.845],
      b: [0.034, 0.034, 0.026],
      startRadius: 0.03,
      midRadius: 0.03,
      endRadius: 0.03,
      curvature: 0,
      blendScale: 0.18,
      color: baseCol,
      boneA: 1,
    });
    // Drooping gentle ear
    prims.push({
      kind: 'capsule',
      a: [side * 0.17, 0.95, 0.65],
      b: [side * 0.30, 0.89, 0.63],
      oval: [1.32, 0.62],
      startRadius: 0.052,
      midRadius: 0.062,
      endRadius: 0.032,
      curvature: 0.18,
      blendScale: 0.36,
      color: earCol,
      boneA: 1,
    });
    // Curved ivory horn
    prims.push(
      {
        kind: 'capsule',
        a: [side * 0.14, 1.02, 0.65],
        b: [side * 0.24, 1.12, 0.68],
        startRadius: 0.044,
        midRadius: 0.034,
        endRadius: 0.016,
        curvature: 0.28,
        blendScale: 0.28,
        color: hornIvory,
        boneA: 1,
      },
      {
        kind: 'capsule',
        a: [side * 0.24, 1.12, 0.68],
        b: [side * 0.26, 1.14, 0.70],
        startRadius: 0.016,
        midRadius: 0.012,
        endRadius: 0.008,
        curvature: 0,
        blendScale: 0.15,
        color: hornTip,
        boneA: 1,
      }
    );
  }

  // 5. Slender swishing tail with fluffy tuft (bound to tailBone = 2)
  prims.push(
    {
      kind: 'capsule',
      a: [0, 0.88, -0.56],
      b: [0, 0.58, -0.66],
      startRadius: 0.036,
      midRadius: 0.028,
      endRadius: 0.022,
      curvature: 0.12,
      blendScale: 0.25,
      color: baseCol,
      boneA: 0,
      boneB: 2,
      boneLerp: 0.88,
    },
    {
      kind: 'capsule',
      a: [0, 0.58, -0.66],
      b: [0, 0.40, -0.68],
      startRadius: 0.022,
      midRadius: 0.02,
      endRadius: 0.018,
      curvature: 0,
      blendScale: 0.2,
      color: baseCol,
      boneA: 2,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.35, -0.68],
      b: [0.044, 0.075, 0.044],
      startRadius: 0.045,
      midRadius: 0.045,
      endRadius: 0.045,
      curvature: 0,
      blendScale: 0.35,
      color: spotDark,
      boneA: 2,
    }
  );

  // 6. Natural heritage coat patches (Holstein large organic spots)
  if (variant === 'holstein') {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [0.18, 0.78, -0.12],
        b: [0.24, 0.22, 0.26],
        startRadius: 0.22,
        midRadius: 0.22,
        endRadius: 0.22,
        curvature: 0,
        color: spotDark,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [-0.16, 0.82, -0.38],
        b: [0.22, 0.20, 0.22],
        startRadius: 0.2,
        midRadius: 0.2,
        endRadius: 0.2,
        curvature: 0,
        color: spotDark,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [-0.17, 0.82, 0.24],
        b: [0.21, 0.21, 0.24],
        startRadius: 0.2,
        midRadius: 0.2,
        endRadius: 0.2,
        curvature: 0,
        color: spotDark,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [0.08, 0.98, 0.66],
        b: [0.14, 0.12, 0.15],
        startRadius: 0.12,
        midRadius: 0.12,
        endRadius: 0.12,
        curvature: 0,
        color: spotDark,
        boneA: 1,
        colorOnly: true,
      }
    );
  }

  const evaluator = new SdfFieldEvaluator(prims, 0.082);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 3, 44, false);
  sdfCowGeometryCache.set(variant, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfPastureCow(root: THREE.Group, entity: LevelEntity): THREE.Group {
  if (!sharedSdfCowClayMat) {
    sharedSdfCowClayMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.02,
    });
  }
  if (!sharedSdfCowEyeMat) {
    sharedSdfCowEyeMat = new THREE.MeshStandardMaterial({
      color: '#1B1412',
      roughness: 0.12,
      metalness: 0.1,
    });
  }
  if (!sharedSdfCowSpecMat) {
    sharedSdfCowSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }

  const seedHash = Math.abs(
    Math.round(
      (entity.position?.x ?? 0) * 1490 +
        (entity.position?.y ?? 0) * 2870 +
        (entity.id?.charCodeAt(0) ?? 11)
    )
  );
  const variant: SdfCowVariant =
    seedHash % 3 === 0 ? 'holstein' : seedHash % 3 === 1 ? 'jersey' : 'highland';
  const cowGeo = getOrBuildOrganicSdfCowGeometry(variant);

  // 3-bone skeleton: bodyBone (0), headBone / headPivot (1), tailBone / tailPivot (2)
  const bodyBone = new THREE.Bone();
  bodyBone.name = 'CowBody';
  bodyBone.position.set(0, 0.75, 0);

  const headBone = new THREE.Bone();
  headBone.name = 'CowHead';
  headBone.position.set(0, 0.19, 0.66);

  const tailBone = new THREE.Bone();
  tailBone.name = 'CowTail';
  tailBone.position.set(0, 0.13, -0.56);

  bodyBone.add(headBone, tailBone);
  root.add(bodyBone);

  // Dark glossy bead eyes with white specular catchlights on headBone
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(0.028, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.009, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfCowEyeMat);
    eye.position.set(side * 0.155, 0.035, 0.185);
    eye.scale.set(0.9, 1.1, 0.9);
    const catchlight = new THREE.Mesh(specGeo, sharedSdfCowSpecMat);
    catchlight.position.set(side * 0.007, 0.009, 0.021);
    eye.add(catchlight);
    headBone.add(eye);
  }

  const skinnedMesh = new THREE.SkinnedMesh(cowGeo, sharedSdfCowClayMat);
  skinnedMesh.name = 'OrganicSdfPastureCow';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([bodyBone, headBone, tailBone]);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  const sizeScale = seedHash % 6 === 0 ? 0.88 : 0.97 + (seedHash % 4) * 0.04;
  root.scale.multiplyScalar(sizeScale);

  root.userData.grazingCow = {
    headPivot: headBone,
    tailPivot: tailBone,
    phase: (seedHash % 19) * 0.33,
  };
  return root;
}

// ------------------------------------------------------------------------------------------------
// ORGANIC SDF WANDERING VILLAGE CHICKEN (Marching Cubes with cute plumage & beak)
// ------------------------------------------------------------------------------------------------
type SdfChickenVariant = 'white' | 'brown' | 'speckled';
const sdfChickenGeometryCache = new Map<SdfChickenVariant, THREE.BufferGeometry>();
let sharedSdfChickenMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfChickenEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfChickenSpecMat: THREE.MeshBasicMaterial | null = null;

function getOrBuildOrganicSdfChickenGeometry(variant: SdfChickenVariant): THREE.BufferGeometry {
  const cached = sdfChickenGeometryCache.get(variant);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const featherCol = hexToRgb(
    variant === 'brown' ? '#9C4221' : variant === 'speckled' ? '#CBD5E1' : '#FFFDF7'
  );
  const breastCol = hexToRgb(
    variant === 'brown' ? '#BA5C34' : variant === 'speckled' ? '#E2E8F0' : '#FFFFFF'
  );
  const combRed = hexToRgb('#DC2626');
  const beakGold = hexToRgb('#F59E0B');
  const footGold = hexToRgb('#D97706');
  const speckleGrey = hexToRgb('#475569');

  const prims: SdfPrimitive[] = [
    // 1. Plump egg-shaped body & rounded proud breast
    {
      kind: 'capsule',
      a: [0, 0.24, -0.06],
      b: [0, 0.27, 0.10],
      oval: [1.02, 1.12],
      startRadius: 0.14,
      midRadius: 0.165,
      endRadius: 0.138,
      curvature: -0.06,
      blendScale: 0.65,
      color: featherCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.28, 0.15],
      b: [0.125, 0.135, 0.12],
      startRadius: 0.12,
      midRadius: 0.12,
      endRadius: 0.12,
      curvature: 0,
      blendScale: 0.65,
      color: breastCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.27, -0.14],
      b: [0.12, 0.13, 0.11],
      startRadius: 0.11,
      midRadius: 0.11,
      endRadius: 0.11,
      curvature: 0,
      blendScale: 0.62,
      color: featherCol,
      boneA: 0,
    },

    // 2. Perky flared tail plume
    {
      kind: 'capsule',
      a: [0, 0.31, -0.15],
      b: [0, 0.46, -0.27],
      oval: [0.65, 1.45],
      startRadius: 0.095,
      midRadius: 0.085,
      endRadius: 0.045,
      curvature: 0.22,
      blendScale: 0.48,
      color: featherCol,
      boneA: 0,
    },

    // 3. Graceful tapered neck & rounded perky head
    {
      kind: 'capsule',
      a: [0, 0.31, 0.12],
      b: [0, 0.44, 0.16],
      startRadius: 0.105,
      midRadius: 0.088,
      endRadius: 0.082,
      curvature: 0.04,
      blendScale: 0.65,
      color: featherCol,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.46, 0.18],
      b: [0.085, 0.095, 0.095],
      startRadius: 0.085,
      midRadius: 0.085,
      endRadius: 0.085,
      curvature: 0,
      blendScale: 0.62,
      color: featherCol,
      boneA: 0,
    },

    // 4. Scalloped red crest comb (3 jaunty lobes on crown)
    {
      kind: 'ellipsoid',
      a: [0, 0.54, 0.19],
      b: [0.02, 0.042, 0.035],
      startRadius: 0.03,
      midRadius: 0.03,
      endRadius: 0.03,
      curvature: 0,
      blendScale: 0.26,
      color: combRed,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.565, 0.15],
      b: [0.022, 0.055, 0.042],
      startRadius: 0.035,
      midRadius: 0.035,
      endRadius: 0.035,
      curvature: 0,
      blendScale: 0.26,
      color: combRed,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.545, 0.10],
      b: [0.018, 0.042, 0.038],
      startRadius: 0.028,
      midRadius: 0.028,
      endRadius: 0.028,
      curvature: 0,
      blendScale: 0.26,
      color: combRed,
      boneA: 0,
    },

    // 5. Red chin wattle
    {
      kind: 'capsule',
      a: [0, 0.41, 0.22],
      b: [0, 0.36, 0.21],
      startRadius: 0.028,
      midRadius: 0.032,
      endRadius: 0.022,
      curvature: 0,
      blendScale: 0.32,
      color: combRed,
      boneA: 0,
    },

    // 6. Golden tapered beak
    {
      kind: 'capsule',
      a: [0, 0.445, 0.23],
      b: [0, 0.43, 0.31],
      oval: [1.1, 0.9],
      startRadius: 0.042,
      midRadius: 0.028,
      endRadius: 0.008,
      curvature: -0.04,
      blendScale: 0.32,
      color: beakGold,
      boneA: 0,
    },
  ];

  // Symmetrical folded wings & golden legs
  for (const side of [-1, 1] as const) {
    // Folded wing flank
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.125, 0.26, 0.01],
      b: [0.042, 0.11, 0.15],
      startRadius: 0.09,
      midRadius: 0.09,
      endRadius: 0.09,
      curvature: 0,
      blendScale: 0.52,
      color: featherCol,
      boneA: 0,
    });

    // Thigh fluff & golden shank
    const lx = side * 0.065;
    prims.push(
      {
        kind: 'capsule',
        a: [lx, 0.19, 0.01],
        b: [lx, 0.13, 0.02],
        startRadius: 0.055,
        midRadius: 0.045,
        endRadius: 0.035,
        curvature: 0,
        blendScale: 0.42,
        color: featherCol,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx, 0.13, 0.02],
        b: [lx, 0.03, 0.03],
        startRadius: 0.022,
        midRadius: 0.018,
        endRadius: 0.018,
        curvature: 0,
        blendScale: 0.25,
        color: footGold,
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [lx, 0.025, 0.02],
        b: [lx, 0.008, 0.07],
        startRadius: 0.016,
        midRadius: 0.014,
        endRadius: 0.01,
        curvature: 0,
        blendScale: 0.2,
        color: footGold,
        boneA: 0,
      }
    );
  }

  // Speckled feather markings
  if (variant === 'speckled') {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [0, 0.28, -0.05],
        b: [0.14, 0.12, 0.16],
        startRadius: 0.13,
        midRadius: 0.13,
        endRadius: 0.13,
        curvature: 0,
        color: speckleGrey,
        boneA: 0,
        colorOnly: true,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.38, -0.21],
        b: [0.08, 0.09, 0.10],
        startRadius: 0.08,
        midRadius: 0.08,
        endRadius: 0.08,
        curvature: 0,
        color: speckleGrey,
        boneA: 0,
        colorOnly: true,
      }
    );
  }

  const evaluator = new SdfFieldEvaluator(prims, 0.048);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 1.5, 42, false);
  sdfChickenGeometryCache.set(variant, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfChicken(root: THREE.Group, entity: LevelEntity): THREE.Group {
  if (!sharedSdfChickenMat) {
    sharedSdfChickenMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.01,
    });
  }
  if (!sharedSdfChickenEyeMat) {
    sharedSdfChickenEyeMat = new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.12,
    });
  }
  if (!sharedSdfChickenSpecMat) {
    sharedSdfChickenSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }

  const seedHash = Math.abs(
    Math.round(
      (entity.position?.x ?? 0) * 1620 +
        (entity.position?.y ?? 0) * 2310 +
        (entity.id?.charCodeAt(0) ?? 13)
    )
  );
  const variant: SdfChickenVariant =
    seedHash % 3 === 0 ? 'white' : seedHash % 3 === 1 ? 'brown' : 'speckled';
  const chickenGeo = getOrBuildOrganicSdfChickenGeometry(variant);

  const mesh = new THREE.Mesh(chickenGeo, sharedSdfChickenMat);
  mesh.name = 'OrganicSdfChicken';
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // Glossy bead eyes with white specular catchlight
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(0.016, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.0055, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfChickenEyeMat);
    eye.position.set(side * 0.068, 0.465, 0.205);
    eye.scale.set(0.85, 1.05, 0.85);
    const catchlight = new THREE.Mesh(specGeo, sharedSdfChickenSpecMat);
    catchlight.position.set(side * 0.004, 0.005, 0.012);
    eye.add(catchlight);
    mesh.add(eye);
  }

  root.add(mesh);

  const sizeScale = seedHash % 5 === 0 ? 0.85 : 0.95 + (seedHash % 4) * 0.04;
  root.scale.multiplyScalar(sizeScale);

  root.userData.wanderingChicken = true;
  root.userData.wanderPhase = (seedHash % 17) * 0.37;
  return root;
}

// ------------------------------------------------------------------------------------------------
// ORGANIC SDF PASTURE & TETHERED HORSE (9-bone Marching Cubes SkinnedMesh + Saddle/Bridle Props)
// ------------------------------------------------------------------------------------------------
const sdfHorseGeometryCache = new Map<string, THREE.BufferGeometry>();
let sharedSdfHorseMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfHorseEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfHorseSpecMat: THREE.MeshBasicMaterial | null = null;

function getOrBuildOrganicSdfHorseGeometry(
  coatHex: string,
  maneHex: string,
  hasBlaze: boolean,
  hasSock: boolean
): THREE.BufferGeometry {
  const key = `${coatHex.toLowerCase()}|${maneHex.toLowerCase()}|${hasBlaze ? 1 : 0}|${hasSock ? 1 : 0}`;
  const cached = sdfHorseGeometryCache.get(key);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const coat = hexToRgb(coatHex);
  const coatShade = hexToRgb(new THREE.Color(coatHex).multiplyScalar(0.84).getStyle());
  const mane = hexToRgb(maneHex);
  const blaze = hexToRgb('#F8FAFC');
  const muzzle = hexToRgb('#3F2A22');
  const nostrilDark = hexToRgb('#1E130E');
  const hoofDark = hexToRgb('#1C1917');
  const innerEar = hexToRgb('#6E493A');

  // Bones: 0=Body, 1=Neck, 2=Head, 3=Tail, 4=LegFL, 5=LegFR, 6=LegBL, 7=LegBR
  const prims: SdfPrimitive[] = [
    // 1. Barrel ribcage, muscular chest & rounded equine hindquarters (bound to HorseBody = 0)
    {
      kind: 'capsule',
      a: [0, 1.12, -0.38],
      b: [0, 1.13, 0.40],
      oval: [0.92, 1.07],
      startRadius: 0.305,
      midRadius: 0.325,
      endRadius: 0.315,
      curvature: 0.03,
      blendScale: 0.9,
      color: coat,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 1.15, 0.45],
      b: [0.30, 0.34, 0.35],
      startRadius: 0.33,
      midRadius: 0.33,
      endRadius: 0.33,
      curvature: 0,
      blendScale: 0.85,
      color: coat,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 1.16, -0.46],
      b: [0.33, 0.35, 0.37],
      startRadius: 0.34,
      midRadius: 0.34,
      endRadius: 0.34,
      curvature: 0,
      blendScale: 0.88,
      color: coat,
      boneA: 0,
    },
    // Subtle belly shadow tinting
    {
      kind: 'ellipsoid',
      a: [0, 0.86, 0.02],
      b: [0.24, 0.14, 0.46],
      startRadius: 0.25,
      midRadius: 0.25,
      endRadius: 0.25,
      curvature: 0,
      color: coatShade,
      boneA: 0,
      colorOnly: true,
    },

    // 2. Graceful arched neck bridging HorseBody (0) -> HorseNeck (1)
    {
      kind: 'capsule',
      a: [0, 1.24, 0.47],
      b: [0, 1.88, 0.84],
      oval: [0.76, 1.1],
      startRadius: 0.245,
      midRadius: 0.19,
      endRadius: 0.142,
      curvature: 0.08,
      blendScale: 0.72,
      color: coat,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.72,
    },

    // 3. Head cranium, cheek jowls & tapered equine muzzle (bound to HorseHead = 2)
    {
      kind: 'ellipsoid',
      a: [0, 1.91, 0.86],
      b: [0.142, 0.156, 0.188],
      startRadius: 0.16,
      midRadius: 0.16,
      endRadius: 0.16,
      curvature: 0,
      blendScale: 0.65,
      color: coat,
      boneA: 1,
      boneB: 2,
      boneLerp: 0.86,
    },
    {
      kind: 'capsule',
      a: [0, 1.88, 0.94],
      b: [0, 1.67, 1.24],
      oval: [0.88, 1.04],
      startRadius: 0.128,
      midRadius: 0.104,
      endRadius: 0.086,
      curvature: -0.02,
      blendScale: 0.56,
      color: coat,
      boneA: 2,
    },
    {
      kind: 'ellipsoid',
      a: [0, 1.66, 1.25],
      b: [0.084, 0.075, 0.078],
      startRadius: 0.08,
      midRadius: 0.08,
      endRadius: 0.08,
      curvature: 0,
      blendScale: 0.45,
      color: muzzle,
      boneA: 2,
    },
    // Subtle mouth line & under-lip groove
    {
      kind: 'capsule',
      op: 'sub',
      a: [-0.048, 1.635, 1.28],
      b: [0.048, 1.635, 1.28],
      startRadius: 0.012,
      midRadius: 0.014,
      endRadius: 0.012,
      curvature: -0.02,
      blendScale: 0.16,
      color: nostrilDark,
      boneA: 2,
    },
    // Sweeping mane forelock between ears
    {
      kind: 'capsule',
      a: [0, 2.04, 0.84],
      b: [0, 1.96, 1.03],
      oval: [0.85, 1.2],
      startRadius: 0.048,
      midRadius: 0.056,
      endRadius: 0.022,
      curvature: 0.08,
      blendScale: 0.25,
      color: mane,
      boneA: 2,
    },
  ];

  // Forehead white blaze paint
  if (hasBlaze) {
    prims.push({
      kind: 'capsule',
      a: [0, 1.95, 1.00],
      b: [0, 1.74, 1.22],
      startRadius: 0.036,
      midRadius: 0.03,
      endRadius: 0.024,
      curvature: 0,
      color: blaze,
      boneA: 2,
      colorOnly: true,
    });
  }

  // Flowing organic SDF mane locks draping smoothly along the neck crest
  for (let mi = 0; mi < 7; mi++) {
    const t = mi / 6;
    const ny = 1.38 + t * 0.56;
    const nz = 0.44 + t * 0.36;
    prims.push({
      kind: 'capsule',
      a: [0.015, ny, nz],
      b: [0.115, ny - 0.12, nz - 0.055],
      oval: [0.58, 1.35],
      startRadius: 0.048,
      midRadius: 0.058,
      endRadius: 0.026,
      curvature: -0.14,
      blendScale: 0.28,
      color: mane,
      boneA: 1,
    });
  }

  // Symmetrical jowls, eye sockets, flared nostrils & perked equine ears
  for (const side of [-1, 1] as const) {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [side * 0.068, 1.84, 0.90],
        b: [0.09, 0.102, 0.112],
        startRadius: 0.095,
        midRadius: 0.095,
        endRadius: 0.095,
        curvature: 0,
        blendScale: 0.52,
        color: coat,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        op: 'sub',
        a: [side * 0.122, 1.935, 0.968],
        b: [0.026, 0.026, 0.024],
        startRadius: 0.024,
        midRadius: 0.024,
        endRadius: 0.024,
        curvature: 0,
        blendScale: 0.14,
        color: coatShade,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        op: 'sub',
        a: [side * 0.042, 1.69, 1.292],
        b: [0.018, 0.024, 0.022],
        startRadius: 0.02,
        midRadius: 0.02,
        endRadius: 0.02,
        curvature: 0,
        blendScale: 0.14,
        color: nostrilDark,
        boneA: 2,
      },
      {
        kind: 'capsule',
        a: [side * 0.082, 2.02, 0.835],
        b: [side * 0.11, 2.18, 0.865],
        oval: [0.75, 1.15],
        startRadius: 0.044,
        midRadius: 0.036,
        endRadius: 0.016,
        curvature: 0.06,
        blendScale: 0.28,
        color: coat,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        a: [side * 0.095, 2.10, 0.875],
        b: [0.018, 0.042, 0.016],
        startRadius: 0.02,
        midRadius: 0.02,
        endRadius: 0.02,
        curvature: 0,
        color: innerEar,
        boneA: 2,
        colorOnly: true,
      }
    );
  }

  // 4. Four contoured legs (upper thigh/shoulder -> knee/hock -> slender cannon -> fetlock -> hoof)
  const horseLegs: { boneIdx: number; lx: number; lz: number; isBack: boolean }[] = [
    { boneIdx: 4, lx: -0.18, lz: 0.45, isBack: false },
    { boneIdx: 5, lx: 0.18, lz: 0.45, isBack: false },
    { boneIdx: 6, lx: -0.20, lz: -0.46, isBack: true },
    { boneIdx: 7, lx: 0.20, lz: -0.46, isBack: true },
  ];
  for (const leg of horseLegs) {
    const zKnee = leg.lz + (leg.isBack ? -0.05 : 0.02);
    const zHoof = leg.lz + (leg.isBack ? -0.035 : 0.025);
    prims.push(
      {
        kind: 'capsule',
        a: [leg.lx, 1.04, leg.lz],
        b: [leg.lx, 0.64, zKnee],
        oval: [0.88, 1.08],
        startRadius: leg.isBack ? 0.132 : 0.112,
        midRadius: 0.092,
        endRadius: 0.066,
        curvature: leg.isBack ? -0.04 : 0.02,
        blendScale: 0.48,
        color: coat,
        boneA: leg.boneIdx,
        boneB: 0,
        boneLerp: 0.18,
      },
      {
        kind: 'capsule',
        a: [leg.lx, 0.64, zKnee],
        b: [leg.lx, 0.12, zHoof],
        startRadius: 0.064,
        midRadius: 0.05,
        endRadius: 0.048,
        curvature: 0,
        blendScale: 0.3,
        color: coat,
        boneA: leg.boneIdx,
      },
      {
        kind: 'capsule',
        a: [leg.lx, 0.115, zHoof],
        b: [leg.lx, 0.028, zHoof + 0.022],
        oval: [1.0, 1.16],
        startRadius: 0.052,
        midRadius: 0.058,
        endRadius: 0.064,
        curvature: 0,
        blendScale: 0.22,
        color: hoofDark,
        boneA: leg.boneIdx,
      }
    );
    if (hasSock && leg.isBack && leg.lx < 0) {
      prims.push({
        kind: 'capsule',
        a: [leg.lx, 0.29, zHoof],
        b: [leg.lx, 0.11, zHoof + 0.008],
        startRadius: 0.066,
        midRadius: 0.064,
        endRadius: 0.064,
        curvature: 0,
        color: blaze,
        boneA: leg.boneIdx,
        colorOnly: true,
      });
    }
  }

  // 5. Sweeping multi-strand SDF Horse Tail (bound to HorseTail = 3)
  prims.push(
    {
      kind: 'capsule',
      a: [0, 1.27, -0.78],
      b: [0, 1.08, -0.94],
      startRadius: 0.072,
      midRadius: 0.078,
      endRadius: 0.068,
      curvature: 0.08,
      blendScale: 0.34,
      color: mane,
      boneA: 3,
      boneB: 0,
      boneLerp: 0.18,
    },
    {
      kind: 'capsule',
      a: [0, 1.08, -0.94],
      b: [0, 0.56, -1.03],
      oval: [1.12, 0.94],
      startRadius: 0.072,
      midRadius: 0.105,
      endRadius: 0.044,
      curvature: -0.08,
      blendScale: 0.26,
      color: mane,
      boneA: 3,
    },
    {
      kind: 'capsule',
      a: [-0.035, 1.02, -0.95],
      b: [-0.065, 0.62, -1.04],
      startRadius: 0.045,
      midRadius: 0.065,
      endRadius: 0.028,
      curvature: -0.06,
      blendScale: 0.22,
      color: mane,
      boneA: 3,
    },
    {
      kind: 'capsule',
      a: [0.035, 1.02, -0.95],
      b: [0.065, 0.62, -1.04],
      startRadius: 0.045,
      midRadius: 0.065,
      endRadius: 0.028,
      curvature: -0.06,
      blendScale: 0.22,
      color: mane,
      boneA: 3,
    }
  );

  const evaluator = new SdfFieldEvaluator(prims, 0.055);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 12, 54, false);
  sdfHorseGeometryCache.set(key, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfHorse(
  root: THREE.Group,
  opts: {
    coatHex: string;
    maneHex: string;
    saddleHex?: string;
    hasBlaze: boolean;
    hasSock: boolean;
    phase: number;
    showEquipment: boolean;
    mode: 'pasture' | 'tethered';
  }
): {
  root: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group;
} {
  if (!sharedSdfHorseMat) {
    sharedSdfHorseMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.66,
      metalness: 0.02,
    });
  }
  if (!sharedSdfHorseEyeMat) {
    sharedSdfHorseEyeMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.14 });
  }
  if (!sharedSdfHorseSpecMat) {
    sharedSdfHorseSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }

  const horseGeo = getOrBuildOrganicSdfHorseGeometry(
    opts.coatHex,
    opts.maneHex,
    opts.hasBlaze,
    opts.hasSock
  );

  // Build 8-bone articulated equine skeleton matching exact world-space rest poses
  const bodyBone = new THREE.Bone();
  bodyBone.name = 'HorseBody';
  bodyBone.position.set(0, 1.12, 0);

  const neckBone = new THREE.Bone();
  neckBone.name = 'HorseNeck';
  neckBone.position.set(0, 0.18, 0.52);

  const headBone = new THREE.Bone();
  headBone.name = 'HorseHead';
  headBone.position.set(0, 0.62, 0.36);

  const tailBone = new THREE.Bone();
  tailBone.name = 'HorseTail';
  tailBone.position.set(0, 0.16, -0.78);

  const legFL = new THREE.Bone();
  legFL.name = 'HorseLegFL';
  legFL.position.set(-0.18, -0.08, 0.45);

  const legFR = new THREE.Bone();
  legFR.name = 'HorseLegFR';
  legFR.position.set(0.18, -0.08, 0.45);

  const legBL = new THREE.Bone();
  legBL.name = 'HorseLegBL';
  legBL.position.set(-0.20, -0.08, -0.46);

  const legBR = new THREE.Bone();
  legBR.name = 'HorseLegBR';
  legBR.position.set(0.20, -0.08, -0.46);

  neckBone.add(headBone);
  bodyBone.add(neckBone, tailBone, legFL, legFR, legBL, legBR);
  root.add(bodyBone);

  // Glossy eyes & specular catchlights attached to HorseHead (rest world [0, 1.92, 0.88])
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(0.032, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.011, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfHorseEyeMat);
    eye.position.set(side * 0.122, 0.015, 0.09);
    const spec = new THREE.Mesh(specGeo, sharedSdfHorseSpecMat);
    spec.position.set(side * 0.008, 0.01, 0.022);
    eye.add(spec);
    headBone.add(eye);
  }

  // Fitted Organic SDF Leather Saddle & Reins (toggled cleanly when riding or tethered)
  const saddleGrp = new THREE.Group();
  saddleGrp.visible = opts.showEquipment;
  const saddleMat = new THREE.MeshStandardMaterial({
    color: opts.saddleHex || '#4B2816',
    roughness: 0.56,
  });
  const saddlePadMat = new THREE.MeshStandardMaterial({ color: '#8C2D19', roughness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#D4A843', roughness: 0.35, metalness: 0.6 });

  const padGeo = getOrBuildSdfHorseGearGeo(
    'horse_pad',
    [
      {
        kind: 'capsule',
        a: [-0.26, 0, 0],
        b: [0.26, 0, 0],
        startRadius: 0.25,
        midRadius: 0.28,
        endRadius: 0.25,
        oval: [0.2, 1.0],
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.42, 0.12, 0.36],
    0.03,
    18
  );
  const seatGeo = getOrBuildSdfHorseGearGeo(
    'horse_seat',
    [
      {
        kind: 'ellipsoid',
        a: [0, 0, 0],
        b: [0.23, 0.055, 0.22],
        startRadius: 0.1,
        midRadius: 0.1,
        endRadius: 0.1,
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [-0.14, 0.055, -0.19],
        b: [0.14, 0.055, -0.19],
        startRadius: 0.048,
        midRadius: 0.062,
        endRadius: 0.048,
        curvature: 0.02,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [-0.11, 0.048, 0.19],
        b: [0.11, 0.048, 0.19],
        startRadius: 0.052,
        midRadius: 0.068,
        endRadius: 0.052,
        curvature: 0.02,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.32, 0.18, 0.32],
    0.035,
    18
  );
  const strapGeo = getOrBuildSdfHorseGearGeo(
    'horse_stirrup_strap',
    [
      {
        kind: 'capsule',
        a: [0, -0.19, 0],
        b: [0, 0.19, 0],
        startRadius: 0.022,
        midRadius: 0.026,
        endRadius: 0.022,
        oval: [0.78, 1.05],
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.06, 0.25, 0.06],
    0.015,
    12
  );
  const cheekStrapGeo = getOrBuildSdfHorseGearGeo(
    'horse_cheek_strap',
    [
      {
        kind: 'capsule',
        a: [0, -0.12, 0],
        b: [0, 0.12, 0],
        startRadius: 0.014,
        midRadius: 0.016,
        endRadius: 0.014,
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.04, 0.18, 0.04],
    0.01,
    10
  );
  const headReinGeo = getOrBuildSdfHorseGearGeo(
    'horse_head_rein',
    [
      {
        kind: 'capsule',
        a: [0, 0, -0.15],
        b: [0, 0, 0.15],
        startRadius: 0.014,
        midRadius: 0.015,
        endRadius: 0.014,
        curvature: 0,
        blendScale: 1,
        color: [1, 1, 1],
        boneA: 0,
      },
    ],
    [0.04, 0.04, 0.21],
    0.01,
    10
  );

  const pad = new THREE.Mesh(padGeo, saddlePadMat);
  pad.position.set(0, 0.305, -0.02);
  pad.castShadow = true;
  const seatBase = new THREE.Mesh(seatGeo, saddleMat);
  seatBase.position.set(0, 0.34, -0.03);
  seatBase.castShadow = true;
  for (const side of [-1, 1] as const) {
    const strap = new THREE.Mesh(strapGeo, saddleMat);
    strap.position.set(side * 0.32, 0.09, 0.02);
    const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 10), brassMat);
    stirrup.position.set(side * 0.32, -0.14, 0.02);
    stirrup.rotation.y = Math.PI * 0.5;
    saddleGrp.add(strap, stirrup);

    const reinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.09, 0.46, 0.18),
      new THREE.Vector3(side * 0.11, 0.45, 0.34),
      new THREE.Vector3(side * 0.13, 0.54, 0.52),
    ]);
    const reinTube = new THREE.Mesh(
      new THREE.TubeGeometry(reinCurve, 10, 0.015, 6, false),
      saddleMat
    );
    reinTube.castShadow = true;
    saddleGrp.add(reinTube);
  }
  const reinLoop = new THREE.Mesh(
    new THREE.TorusGeometry(0.10, 0.014, 6, 12, Math.PI),
    saddleMat
  );
  reinLoop.rotation.x = -Math.PI * 0.35;
  reinLoop.position.set(0, 0.46, 0.22);
  saddleGrp.add(pad, seatBase, reinLoop);
  bodyBone.add(saddleGrp);

  const bridleGrp = new THREE.Group();
  bridleGrp.visible = opts.showEquipment;
  const noseBand = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.015, 6, 12), saddleMat);
  noseBand.position.set(0, -0.18, 0.27);
  noseBand.rotation.x = Math.PI * 0.16;
  const cheekStrapL = new THREE.Mesh(cheekStrapGeo, saddleMat);
  cheekStrapL.position.set(-0.125, -0.04, 0.14);
  cheekStrapL.rotation.x = 0.62;
  const cheekStrapR = cheekStrapL.clone();
  cheekStrapR.position.x = 0.125;
  bridleGrp.add(noseBand, cheekStrapL, cheekStrapR);
  for (const side of [-1, 1] as const) {
    const bitRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.009, 6, 10), brassMat);
    bitRing.position.set(side * 0.12, -0.18, 0.26);
    bitRing.rotation.y = Math.PI * 0.5;
    const headRein = new THREE.Mesh(headReinGeo, saddleMat);
    headRein.position.set(side * 0.125, -0.09, 0.10);
    headRein.rotation.x = -0.58;
    bridleGrp.add(bitRing, headRein);
  }
  headBone.add(bridleGrp);

  const skinnedMesh = new THREE.SkinnedMesh(horseGeo, sharedSdfHorseMat);
  skinnedMesh.name = 'OrganicSdfHorse';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([
    bodyBone,
    neckBone,
    headBone,
    tailBone,
    legFL,
    legFR,
    legBL,
    legBR,
  ]);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  if (opts.mode === 'pasture') {
    root.userData.freePastureHorse = {
      bodyGrp: bodyBone as unknown as THREE.Group,
      saddleGrp,
      bridleGrp,
      neckPivot: neckBone as unknown as THREE.Group,
      headPivot: headBone as unknown as THREE.Group,
      tailPivot: tailBone as unknown as THREE.Group,
      legFL: legFL as unknown as THREE.Group,
      legFR: legFR as unknown as THREE.Group,
      legBL: legBL as unknown as THREE.Group,
      legBR: legBR as unknown as THREE.Group,
      phase: opts.phase,
    };
  }

  return {
    root,
    headPivot: (opts.mode === 'tethered' ? neckBone : headBone) as unknown as THREE.Group,
    tailPivot: tailBone as unknown as THREE.Group,
  };
}

/**
 * Builds the exact organic SDF saddled horse mesh (with leather saddle, stirrups, bridle & reins)
 * for Motion Maker preview when authoring the Hero's `rideHorse` posture.
 */
export function buildStudioRidingHorseMesh(): {
  root: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group;
} {
  const root = new THREE.Group();
  const res = populateOrganicSdfHorse(root, {
    coatHex: '#7A3E1D',
    maneHex: '#24140B',
    saddleHex: '#4B2816',
    hasBlaze: true,
    hasSock: true,
    phase: 0,
    showEquipment: true,
    mode: 'pasture',
  });
  root.scale.setScalar(1.04);
  return res;
}

// ------------------------------------------------------------------------------------------------
// ORGANIC SDF VILLAGE DOG (7-bone Marching Cubes SkinnedMesh for Collie, Terrier, Golden & Pomeranian)
// ------------------------------------------------------------------------------------------------
type SdfDogBreed = 'collie' | 'terrier' | 'golden' | 'pomeranian';
const sdfDogGeometryCache = new Map<string, THREE.BufferGeometry>();
let sharedSdfDogMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfDogEyeMat: THREE.MeshStandardMaterial | null = null;
let sharedSdfDogSpecMat: THREE.MeshBasicMaterial | null = null;
let sharedSdfDogTongueMat: THREE.MeshStandardMaterial | null = null;

function getOrBuildOrganicSdfDogGeometry(
  coatHex: string,
  patchHex: string,
  breed: SdfDogBreed
): THREE.BufferGeometry {
  const key = `${coatHex.toLowerCase()}|${patchHex.toLowerCase()}|${breed}`;
  const cached = sdfDogGeometryCache.get(key);
  if (cached) return cached;

  const hexToRgb = (hex: string): [number, number, number] => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };

  const coat = hexToRgb(coatHex);
  const patch = hexToRgb(patchHex);
  const ruffGold = hexToRgb('#F2BE72');
  const noseDark = hexToRgb('#111827');
  const innerEar = hexToRgb('#E7A4A6');
  const mouthDark = hexToRgb('#2A1215');

  // Bones: 0=Body, 1=Head, 2=Tail, 3=LegFL, 4=LegFR, 5=LegBL, 6=LegBR
  if (breed === 'pomeranian') {
    const pomPrims: SdfPrimitive[] = [
      // 1. Compact, plump fluffy torso + hindquarters fur fringes (DogBody = 0)
      {
        kind: 'capsule',
        a: [0, 0.34, -0.13],
        b: [0, 0.345, 0.135],
        oval: [1.06, 1.02],
        startRadius: 0.142,
        midRadius: 0.156,
        endRadius: 0.152,
        curvature: 0.008,
        blendScale: 0.72,
        color: coat,
        boneA: 0,
      },
      // Billowing creamy-white chest ruff / mane cascading down chest & neck
      {
        kind: 'ellipsoid',
        a: [0, 0.345, 0.17],
        b: [0.155, 0.155, 0.135],
        startRadius: 0.155,
        midRadius: 0.155,
        endRadius: 0.155,
        curvature: 0,
        blendScale: 0.65,
        color: patch,
        boneA: 0,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.255, 0.175],
        b: [0.115, 0.095, 0.095],
        startRadius: 0.1,
        midRadius: 0.1,
        endRadius: 0.1,
        curvature: 0,
        blendScale: 0.55,
        color: patch,
        boneA: 0,
      },
      // Neck bridge DogBody (0) -> DogHead (1)
      {
        kind: 'capsule',
        a: [0, 0.38, 0.15],
        b: [0, 0.48, 0.225],
        startRadius: 0.135,
        midRadius: 0.128,
        endRadius: 0.12,
        curvature: 0.015,
        blendScale: 0.6,
        color: patch,
        boneA: 0,
        boneB: 1,
        boneLerp: 0.65,
      },
      // 2. Round fluffy Pomeranian skull, crown tuft, short dainty cream muzzle, nose & smile (DogHead = 1)
      {
        kind: 'ellipsoid',
        a: [0, 0.508, 0.235],
        b: [0.148, 0.142, 0.138],
        startRadius: 0.144,
        midRadius: 0.144,
        endRadius: 0.144,
        curvature: 0,
        blendScale: 0.58,
        color: coat,
        boneA: 1,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.568, 0.225],
        b: [0.112, 0.085, 0.105],
        startRadius: 0.095,
        midRadius: 0.095,
        endRadius: 0.095,
        curvature: 0,
        blendScale: 0.45,
        color: coat,
        boneA: 1,
      },
      {
        kind: 'capsule',
        a: [0, 0.472, 0.305],
        b: [0, 0.468, 0.388],
        oval: [1.08, 0.88],
        startRadius: 0.062,
        midRadius: 0.052,
        endRadius: 0.042,
        curvature: 0,
        blendScale: 0.35,
        color: patch,
        boneA: 1,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.486, 0.402],
        b: [0.025, 0.021, 0.021],
        startRadius: 0.022,
        midRadius: 0.022,
        endRadius: 0.022,
        curvature: 0,
        blendScale: 0.16,
        color: noseDark,
        boneA: 1,
      },
      {
        kind: 'capsule',
        op: 'sub',
        a: [-0.032, 0.445, 0.365],
        b: [0.032, 0.445, 0.365],
        startRadius: 0.013,
        midRadius: 0.016,
        endRadius: 0.013,
        curvature: -0.022,
        blendScale: 0.14,
        color: mouthDark,
        boneA: 1,
      },
    ];

    // Symmetrical Pomeranian cheek puffs, shoulder ruff puffs, eye dimples & small upright triangle ears
    for (const side of [-1, 1] as const) {
      pomPrims.push(
        {
          kind: 'ellipsoid',
          a: [side * 0.075, 0.32, -0.11],
          b: [0.115, 0.125, 0.115],
          startRadius: 0.115,
          midRadius: 0.115,
          endRadius: 0.115,
          curvature: 0,
          blendScale: 0.55,
          color: ruffGold,
          boneA: 0,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.095, 0.38, 0.16],
          b: [0.095, 0.105, 0.095],
          startRadius: 0.095,
          midRadius: 0.095,
          endRadius: 0.095,
          curvature: 0,
          blendScale: 0.5,
          color: patch,
          boneA: 0,
          boneB: 1,
          boneLerp: 0.45,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.102, 0.495, 0.245],
          b: [0.082, 0.082, 0.082],
          startRadius: 0.08,
          midRadius: 0.08,
          endRadius: 0.08,
          curvature: 0,
          blendScale: 0.45,
          color: ruffGold,
          boneA: 1,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.056, 0.456, 0.302],
          b: [0.062, 0.055, 0.062],
          startRadius: 0.058,
          midRadius: 0.058,
          endRadius: 0.058,
          curvature: 0,
          blendScale: 0.4,
          color: patch,
          boneA: 1,
        },
        {
          kind: 'ellipsoid',
          op: 'sub',
          a: [side * 0.058, 0.532, 0.348],
          b: [0.02, 0.02, 0.018],
          startRadius: 0.018,
          midRadius: 0.018,
          endRadius: 0.018,
          curvature: 0,
          blendScale: 0.12,
          color: coat,
          boneA: 1,
        },
        // Small upright fuzzy triangular Pomeranian ears
        {
          kind: 'capsule',
          a: [side * 0.082, 0.59, 0.21],
          b: [side * 0.098, 0.695, 0.228],
          oval: [0.95, 0.72],
          startRadius: 0.044,
          midRadius: 0.033,
          endRadius: 0.015,
          curvature: 0.02,
          blendScale: 0.22,
          color: coat,
          boneA: 1,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.086, 0.635, 0.236],
          b: [0.018, 0.032, 0.014],
          startRadius: 0.018,
          midRadius: 0.018,
          endRadius: 0.018,
          curvature: 0,
          color: innerEar,
          boneA: 1,
          colorOnly: true,
        }
      );
    }

    // 3. Four short fluffy toy legs + cream paws (bones 3..6)
    const pomLegs: { boneIdx: number; lx: number; lz: number; isBack: boolean }[] = [
      { boneIdx: 3, lx: -0.088, lz: 0.13, isBack: false },
      { boneIdx: 4, lx: 0.088, lz: 0.13, isBack: false },
      { boneIdx: 5, lx: -0.088, lz: -0.13, isBack: true },
      { boneIdx: 6, lx: 0.088, lz: -0.13, isBack: true },
    ];
    for (const leg of pomLegs) {
      pomPrims.push(
        {
          kind: 'capsule',
          a: [leg.lx, 0.30, leg.lz],
          b: [leg.lx, 0.068, leg.lz],
          startRadius: leg.isBack ? 0.052 : 0.045,
          midRadius: 0.04,
          endRadius: 0.034,
          curvature: leg.isBack ? -0.018 : 0.008,
          blendScale: 0.34,
          color: coat,
          boneA: leg.boneIdx,
          boneB: 0,
          boneLerp: 0.18,
        },
        {
          kind: 'ellipsoid',
          a: [leg.lx, 0.046, leg.lz + 0.02],
          b: [0.044, 0.031, 0.052],
          startRadius: 0.04,
          midRadius: 0.04,
          endRadius: 0.04,
          curvature: 0,
          blendScale: 0.22,
          color: patch,
          boneA: leg.boneIdx,
        }
      );
    }

    // 4. Big fluffy cream-gold curled-over-the-back Pomeranian plume tail (DogTail = 2)
    pomPrims.push(
      {
        kind: 'capsule',
        a: [0, 0.41, -0.155],
        b: [0, 0.615, -0.125],
        startRadius: 0.058,
        midRadius: 0.085,
        endRadius: 0.095,
        curvature: -0.05,
        blendScale: 0.35,
        color: ruffGold,
        boneA: 2,
        boneB: 0,
        boneLerp: 0.12,
      },
      {
        kind: 'capsule',
        a: [0, 0.605, -0.12],
        b: [0, 0.575, -0.005],
        startRadius: 0.098,
        midRadius: 0.112,
        endRadius: 0.088,
        curvature: 0.04,
        blendScale: 0.35,
        color: patch,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        a: [0, 0.65, -0.095],
        b: [0.105, 0.078, 0.092],
        startRadius: 0.092,
        midRadius: 0.092,
        endRadius: 0.092,
        curvature: 0,
        blendScale: 0.32,
        color: patch,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        a: [-0.048, 0.59, -0.075],
        b: [0.085, 0.095, 0.095],
        startRadius: 0.088,
        midRadius: 0.088,
        endRadius: 0.088,
        curvature: 0,
        blendScale: 0.32,
        color: patch,
        boneA: 2,
      },
      {
        kind: 'ellipsoid',
        a: [0.048, 0.59, -0.075],
        b: [0.085, 0.095, 0.095],
        startRadius: 0.088,
        midRadius: 0.088,
        endRadius: 0.088,
        curvature: 0,
        blendScale: 0.32,
        color: patch,
        boneA: 2,
      }
    );

    const evaluator = new SdfFieldEvaluator(pomPrims, 0.052);
    const sdfResult = polygonizeSdfToGeometry(evaluator, 7, 46, false);
    sdfDogGeometryCache.set(key, sdfResult.geometry);
    return sdfResult.geometry;
  }

  // Bones: 0=Body, 1=Head, 2=Tail, 3=LegFL, 4=LegFR, 5=LegBL, 6=LegBR
  const prims: SdfPrimitive[] = [
    // 1. Torso ribcage -> tucked waist -> rounded hindquarters (bound to DogBody = 0)
    {
      kind: 'capsule',
      a: [0, 0.36, -0.18],
      b: [0, 0.36, 0.19],
      oval: [0.95, 1.04],
      startRadius: 0.135,
      midRadius: 0.145,
      endRadius: 0.15,
      curvature: 0.01,
      blendScale: 0.72,
      color: coat,
      boneA: 0,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.35, 0.185],
      b: [0.142, 0.148, 0.14],
      startRadius: 0.142,
      midRadius: 0.142,
      endRadius: 0.142,
      curvature: 0,
      blendScale: 0.65,
      color: breed === 'collie' ? patch : coat,
      boneA: 0,
    },
    // Smooth neck bridge DogBody (0) -> DogHead (1)
    {
      kind: 'capsule',
      a: [0, 0.39, 0.18],
      b: [0, 0.49, 0.27],
      startRadius: 0.115,
      midRadius: 0.108,
      endRadius: 0.105,
      curvature: 0.02,
      blendScale: 0.6,
      color: breed === 'collie' ? patch : coat,
      boneA: 0,
      boneB: 1,
      boneLerp: 0.72,
    },

    // 2. Sculpted skull, cheek puffs, tapered muzzle & wet nose (bound to DogHead = 1)
    {
      kind: 'ellipsoid',
      a: [0, 0.51, 0.28],
      b: [0.132, 0.128, 0.142],
      startRadius: 0.132,
      midRadius: 0.132,
      endRadius: 0.132,
      curvature: 0,
      blendScale: 0.56,
      color: coat,
      boneA: 1,
    },
    {
      kind: 'capsule',
      a: [0, 0.475, 0.35],
      b: [0, 0.472, 0.465],
      oval: [1.05, 0.9],
      startRadius: 0.072,
      midRadius: 0.06,
      endRadius: 0.052,
      curvature: 0,
      blendScale: 0.4,
      color: patch,
      boneA: 1,
    },
    {
      kind: 'ellipsoid',
      a: [0, 0.492, 0.488],
      b: [0.032, 0.026, 0.026],
      startRadius: 0.028,
      midRadius: 0.028,
      endRadius: 0.028,
      curvature: 0,
      blendScale: 0.2,
      color: noseDark,
      boneA: 1,
    },
    // Friendly carved smile recess below muzzle
    {
      kind: 'capsule',
      op: 'sub',
      a: [-0.034, 0.448, 0.43],
      b: [0.034, 0.448, 0.43],
      startRadius: 0.012,
      midRadius: 0.014,
      endRadius: 0.012,
      curvature: -0.02,
      blendScale: 0.14,
      color: mouthDark,
      boneA: 1,
    },
  ];

  // Collie facial blaze stripe
  if (breed === 'collie') {
    prims.push({
      kind: 'capsule',
      a: [0, 0.56, 0.35],
      b: [0, 0.50, 0.43],
      startRadius: 0.024,
      midRadius: 0.026,
      endRadius: 0.028,
      curvature: 0,
      color: patch,
      boneA: 1,
      colorOnly: true,
    });
  }

  // Symmetrical dog cheek puffs, eye socket dimples & breed-distinct ears
  for (const side of [-1, 1] as const) {
    prims.push(
      {
        kind: 'ellipsoid',
        a: [side * 0.072, 0.468, 0.325],
        b: [0.068, 0.062, 0.068],
        startRadius: 0.065,
        midRadius: 0.065,
        endRadius: 0.065,
        curvature: 0,
        blendScale: 0.45,
        color: breed === 'collie' ? patch : coat,
        boneA: 1,
      },
      {
        kind: 'ellipsoid',
        op: 'sub',
        a: [side * 0.068, 0.545, 0.382],
        b: [0.022, 0.022, 0.02],
        startRadius: 0.02,
        midRadius: 0.02,
        endRadius: 0.02,
        curvature: 0,
        blendScale: 0.14,
        color: coat,
        boneA: 1,
      }
    );

    if (breed === 'collie') {
      // Perked semi-tipped shepherd ears
      prims.push(
        {
          kind: 'capsule',
          a: [side * 0.078, 0.585, 0.255],
          b: [side * 0.105, 0.695, 0.29],
          oval: [0.75, 1.15],
          startRadius: 0.042,
          midRadius: 0.036,
          endRadius: 0.016,
          curvature: 0.08,
          blendScale: 0.26,
          color: coat,
          boneA: 1,
        },
        {
          kind: 'ellipsoid',
          a: [side * 0.088, 0.635, 0.29],
          b: [0.016, 0.036, 0.014],
          startRadius: 0.018,
          midRadius: 0.018,
          endRadius: 0.018,
          curvature: 0,
          color: innerEar,
          boneA: 1,
          colorOnly: true,
        }
      );
    } else {
      // Soft folded/floppy terrier & golden retriever ears
      prims.push({
        kind: 'capsule',
        a: [side * 0.105, 0.56, 0.27],
        b: [side * 0.132, 0.445, 0.305],
        oval: [0.65, 1.25],
        startRadius: 0.038,
        midRadius: 0.045,
        endRadius: 0.028,
        curvature: -0.08,
        blendScale: 0.24,
        color: coat,
        boneA: 1,
      });
    }
  }

  // 3. Four contoured canine legs + sculpted paws (bones 3..6)
  const dogLegs: { boneIdx: number; lx: number; lz: number; isBack: boolean }[] = [
    { boneIdx: 3, lx: -0.095, lz: 0.18, isBack: false },
    { boneIdx: 4, lx: 0.095, lz: 0.18, isBack: false },
    { boneIdx: 5, lx: -0.095, lz: -0.18, isBack: true },
    { boneIdx: 6, lx: 0.095, lz: -0.18, isBack: true },
  ];
  for (const leg of dogLegs) {
    prims.push(
      {
        kind: 'capsule',
        a: [leg.lx, 0.33, leg.lz],
        b: [leg.lx, 0.068, leg.lz],
        startRadius: leg.isBack ? 0.058 : 0.048,
        midRadius: 0.042,
        endRadius: 0.036,
        curvature: leg.isBack ? -0.025 : 0.01,
        blendScale: 0.36,
        color: coat,
        boneA: leg.boneIdx,
        boneB: 0,
        boneLerp: 0.18,
      },
      {
        kind: 'ellipsoid',
        a: [leg.lx, 0.045, leg.lz + 0.022],
        b: [0.046, 0.032, 0.056],
        startRadius: 0.042,
        midRadius: 0.042,
        endRadius: 0.042,
        curvature: 0,
        blendScale: 0.24,
        color: patch,
        boneA: leg.boneIdx,
      }
    );
  }

  // 4. Sweeping happy wagging canine tail (bound to DogTail = 2)
  prims.push({
    kind: 'capsule',
    a: [0, 0.435, -0.25],
    b: [0, 0.62, -0.42],
    startRadius: 0.04,
    midRadius: 0.048,
    endRadius: 0.028,
    curvature: 0.14,
    blendScale: 0.3,
    color: breed === 'collie' ? patch : coat,
    boneA: 2,
    boneB: 0,
    boneLerp: 0.15,
  });

  const evaluator = new SdfFieldEvaluator(prims, 0.055);
  const sdfResult = polygonizeSdfToGeometry(evaluator, 7, isIOSDevice() ? 28 : 42, false);
  sdfDogGeometryCache.set(key, sdfResult.geometry);
  return sdfResult.geometry;
}

function populateOrganicSdfVillageDog(
  root: THREE.Group,
  opts: {
    coatHex: string;
    patchHex: string;
    collarHex: string;
    breed: SdfDogBreed;
    phase: number;
  }
): THREE.Group {
  if (!sharedSdfDogMat) {
    sharedSdfDogMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.02,
    });
  }
  if (!sharedSdfDogEyeMat) {
    sharedSdfDogEyeMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.14 });
  }
  if (!sharedSdfDogSpecMat) {
    sharedSdfDogSpecMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  }
  if (!sharedSdfDogTongueMat) {
    sharedSdfDogTongueMat = new THREE.MeshStandardMaterial({ color: '#F472B6', roughness: 0.38 });
  }

  const isPom = opts.breed === 'pomeranian';
  const dogGeo = getOrBuildOrganicSdfDogGeometry(opts.coatHex, opts.patchHex, opts.breed);

  // 7-bone canine skeleton matching world rest poses
  const bodyBone = new THREE.Bone();
  bodyBone.name = 'DogBody';
  bodyBone.position.set(0, 0.36, 0);

  const headBone = new THREE.Bone();
  headBone.name = 'DogHead';
  headBone.position.set(0, isPom ? 0.145 : 0.15, isPom ? 0.235 : 0.28);

  const tailBone = new THREE.Bone();
  tailBone.name = 'DogTail';
  tailBone.position.set(0, isPom ? 0.06 : 0.08, isPom ? -0.15 : -0.25);

  const legX = isPom ? 0.088 : 0.095;
  const legZ = isPom ? 0.13 : 0.18;

  const legFL = new THREE.Bone();
  legFL.name = 'DogLegFL';
  legFL.position.set(-legX, -0.04, legZ);

  const legFR = new THREE.Bone();
  legFR.name = 'DogLegFR';
  legFR.position.set(legX, -0.04, legZ);

  const legBL = new THREE.Bone();
  legBL.name = 'DogLegBL';
  legBL.position.set(-legX, -0.04, -legZ);

  const legBR = new THREE.Bone();
  legBR.name = 'DogLegBR';
  legBR.position.set(legX, -0.04, -legZ);

  bodyBone.add(headBone, tailBone, legFL, legFR, legBL, legBR);
  root.add(bodyBone);

  // Leather collar + shiny brass tag parented to DogBody (omit on Pomeranian so the fluffy cream mane shines)
  if (!isPom) {
    const collarMat = new THREE.MeshStandardMaterial({ color: opts.collarHex, roughness: 0.45 });
    const tagMat = new THREE.MeshStandardMaterial({ color: '#FACC15', metalness: 0.8, roughness: 0.25 });
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.022, 6, 14), collarMat);
    collar.rotation.x = Math.PI * 0.38;
    collar.position.set(0, 0.08, 0.25);
    const tag = new THREE.Mesh(getOrBuildSdfAnimalOrbGeo(0.024, 9), tagMat);
    tag.position.set(0, -0.02, 0.33);
    bodyBone.add(collar, tag);
  }

  // Glossy dark eyes + specular catchlights parented to DogHead
  const eyeGeo = getOrBuildSdfAnimalOrbGeo(isPom ? 0.024 : 0.023, 10);
  const specGeo = getOrBuildSdfAnimalOrbGeo(0.008, 8);
  for (const side of [-1, 1] as const) {
    const eye = new THREE.Mesh(eyeGeo, sharedSdfDogEyeMat);
    eye.position.set(side * (isPom ? 0.058 : 0.068), isPom ? 0.026 : 0.035, isPom ? 0.118 : 0.105);
    const spec = new THREE.Mesh(specGeo, sharedSdfDogSpecMat);
    spec.position.set(side * 0.006, 0.007, 0.018);
    eye.add(spec);
    headBone.add(eye);
  }

  // Smiling happy pink Pomeranian tongue peeking from beneath the cream muzzle
  let tongueMesh: THREE.Mesh | undefined;
  if (isPom) {
    tongueMesh = new THREE.Mesh(getOrBuildSdfAnimalOrbGeo(0.02, 9), sharedSdfDogTongueMat);
    tongueMesh.scale.set(1.05, 0.55, 1.25);
    tongueMesh.rotation.x = 0.28;
    tongueMesh.position.set(0, -0.064, 0.138);
    headBone.add(tongueMesh);
  }

  const skinnedMesh = new THREE.SkinnedMesh(dogGeo, sharedSdfDogMat);
  skinnedMesh.name = 'OrganicSdfVillageDog';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  root.add(skinnedMesh);

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton([
    bodyBone,
    headBone,
    tailBone,
    legFL,
    legFR,
    legBL,
    legBR,
  ]);
  skeleton.calculateInverses();
  skinnedMesh.bind(skeleton);

  root.userData.wanderingDog = {
    headPivot: headBone as unknown as THREE.Group,
    tailPivot: tailBone as unknown as THREE.Group,
    legFL: legFL as unknown as THREE.Group,
    legFR: legFR as unknown as THREE.Group,
    legBL: legBL as unknown as THREE.Group,
    legBR: legBR as unknown as THREE.Group,
    tongueMesh,
    phase: opts.phase,
  };
  return root;
}




