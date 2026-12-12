import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { getBotwLeafClusterTexture } from './canopyClusterBuilder';
import { createTreePrng, hashTreeSeed } from './treeBaseBuilder';
import type {
  BotwLeafSpecies,
  BushMakerRecipe,
  BushSphereGroupSpec,
} from '../../types/maker';

export interface BushLeafShapeOption {
  id: BotwLeafSpecies;
  label: string;
  blurb: string;
}

export const BUSH_LEAF_SHAPE_OPTIONS: BushLeafShapeOption[] = [
  { id: 'oak', label: 'Oak Lobed', blurb: 'Classic scalloped BotW oak leaves' },
  { id: 'birch', label: 'Birch Spade', blurb: 'Crisp dense diamond foliage' },
  { id: 'maple', label: 'Maple Star', blurb: 'Sculpted 5-point autumn leaves' },
  { id: 'blossom', label: 'Blossom Mix', blurb: 'Tender spring leaves & florets' },
  { id: 'willow', label: 'Willow Drape', blurb: 'Soft cascading slender blades' },
  { id: 'pine', label: 'Pine Needles', blurb: 'Radiating evergreen needle tufts' },
];

export const DEFAULT_BUSH_SPHERES: BushSphereGroupSpec[] = [
  {
    id: 'sphere_1',
    size: 1.0,
    shapeScale: [1.08, 0.88, 1.04],
    position: [0, 0.44, 0],
  },
  {
    id: 'sphere_2',
    size: 0.78,
    shapeScale: [1.04, 0.86, 1.0],
    position: [-0.46, 0.34, 0.14],
  },
  {
    id: 'sphere_3',
    size: 0.72,
    shapeScale: [1.0, 0.84, 1.06],
    position: [0.45, 0.32, -0.13],
  },
];

export function cloneBushSpheres(spheres?: BushSphereGroupSpec[]): BushSphereGroupSpec[] {
  const src = spheres && spheres.length > 0 ? spheres : DEFAULT_BUSH_SPHERES;
  return [0, 1, 2].map((idx) => {
    const item = src[idx] ?? DEFAULT_BUSH_SPHERES[idx];
    return {
      id: item.id || `sphere_${idx + 1}`,
      size: item.size,
      shapeScale: [...item.shapeScale] as [number, number, number],
      position: [...item.position] as [number, number, number],
    };
  });
}

export function createDefaultBushRecipe(): BushMakerRecipe {
  return {
    id: 'oakWoodland',
    name: 'Woodland Oak Bush',
    overallWidth: 1.05,
    overallHeight: 0.95,
    leafShape: 'oak',
    leafSize: 0.44,
    individualLeafSize: 0.88,
    leafCount: 190,
    perpendicular: 0.34,
    randomness: 0.52,
    sizeRandomness: 0.38,
    normalBlend: 0.88,
    innerCoreEnabled: true,
    leafColor: '#4FA444',
    hueShift: 0,
    hueSpread: 14,
    saturationShift: 0.04,
    valueShift: 0,
    sunCrownGradient: 0.38,
    sphereCount: 3,
    spheres: cloneBushSpheres(DEFAULT_BUSH_SPHERES),
    fruitEnabled: false,
    fruitCount: 18,
    fruitSize: 0.055,
    fruitColor: '#D92B3A',
    flowersEnabled: false,
    flowerCount: 18,
    flowerSize: 0.09,
    flowerColor: '#FFF0F5',
    flowerCenterColor: '#F59E0B',
    seed: 4217,
  };
}

export const BUSH_STARTER_RECIPES: BushMakerRecipe[] = [
  createDefaultBushRecipe(),
  {
    ...createDefaultBushRecipe(),
    id: 'wildBerry',
    name: 'Wild Berry Thicket',
    overallWidth: 1.15,
    overallHeight: 1.0,
    leafShape: 'birch',
    leafSize: 0.4,
    individualLeafSize: 0.78,
    leafCount: 220,
    leafColor: '#3B8C47',
    hueSpread: 16,
    fruitEnabled: true,
    fruitCount: 24,
    fruitSize: 0.056,
    fruitColor: '#D92B3A',
    flowersEnabled: false,
    seed: 5182,
  },
  {
    ...createDefaultBushRecipe(),
    id: 'blossomHedge',
    name: 'Blossom Hedgerow',
    overallWidth: 1.25,
    overallHeight: 0.88,
    leafShape: 'oak',
    leafSize: 0.42,
    individualLeafSize: 0.85,
    leafCount: 185,
    leafColor: '#58B147',
    sphereCount: 2,
    spheres: [
      { id: 'sphere_1', size: 0.96, shapeScale: [1.14, 0.88, 1.05], position: [-0.28, 0.4, 0] },
      { id: 'sphere_2', size: 0.9, shapeScale: [1.1, 0.84, 1.02], position: [0.3, 0.38, 0.06] },
      { ...DEFAULT_BUSH_SPHERES[2] },
    ],
    fruitEnabled: false,
    flowersEnabled: true,
    flowerCount: 22,
    flowerSize: 0.095,
    flowerColor: '#FFF1F7',
    flowerCenterColor: '#F59E0B',
    seed: 6391,
  },
  {
    ...createDefaultBushRecipe(),
    id: 'compactMeadow',
    name: 'Meadow Puff Shrub',
    overallWidth: 0.95,
    overallHeight: 0.92,
    leafShape: 'oak',
    leafSize: 0.46,
    individualLeafSize: 0.92,
    leafCount: 120,
    leafColor: '#63B847',
    sphereCount: 1,
    spheres: [
      { id: 'sphere_1', size: 1.05, shapeScale: [1.15, 0.88, 1.12], position: [0, 0.42, 0] },
      { ...DEFAULT_BUSH_SPHERES[1] },
      { ...DEFAULT_BUSH_SPHERES[2] },
    ],
    seed: 7404,
  },
  {
    ...createDefaultBushRecipe(),
    id: 'autumnMaple',
    name: 'Autumn Maple Bush',
    overallWidth: 1.12,
    overallHeight: 0.98,
    leafShape: 'maple',
    leafSize: 0.48,
    individualLeafSize: 0.92,
    leafCount: 195,
    leafColor: '#D6692C',
    hueSpread: 24,
    saturationShift: 0.08,
    fruitEnabled: true,
    fruitCount: 14,
    fruitSize: 0.048,
    fruitColor: '#F59E0B',
    seed: 8539,
  },
  {
    ...createDefaultBushRecipe(),
    id: 'evergreenPine',
    name: 'Alpine Pine Shrub',
    overallWidth: 1.1,
    overallHeight: 0.85,
    leafShape: 'pine',
    leafSize: 0.44,
    individualLeafSize: 0.82,
    leafCount: 210,
    perpendicular: 0.52,
    randomness: 0.62,
    leafColor: '#2E6E49',
    hueSpread: 10,
    seed: 9125,
  },
];

interface ResolvedBushPuff {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

function resolveBushPuffs(recipe: BushMakerRecipe): ResolvedBushPuff[] {
  const overallW = THREE.MathUtils.clamp(recipe.overallWidth ?? 1.0, 0.35, 3.2);
  const overallH = THREE.MathUtils.clamp(recipe.overallHeight ?? 1.0, 0.3, 2.8);
  const count = THREE.MathUtils.clamp(Math.round(recipe.sphereCount ?? 1), 1, 3);
  const spheres = cloneBushSpheres(recipe.spheres).slice(0, count);

  return spheres.map((s) => {
    const size = THREE.MathUtils.clamp(s.size ?? 1.0, 0.25, 2.4);
    const baseR = 0.52 * size;
    const sx = Math.max(0.12, baseR * THREE.MathUtils.clamp(s.shapeScale[0] ?? 1, 0.35, 2.4) * overallW);
    const sy = Math.max(0.12, baseR * THREE.MathUtils.clamp(s.shapeScale[1] ?? 1, 0.35, 2.4) * overallH);
    const sz = Math.max(0.12, baseR * THREE.MathUtils.clamp(s.shapeScale[2] ?? 1, 0.35, 2.4) * overallW);
    return {
      x: (s.position[0] ?? 0) * overallW,
      y: (s.position[1] ?? 0.4) * overallH,
      z: (s.position[2] ?? 0) * overallW,
      scaleX: sx,
      scaleY: sy,
      scaleZ: sz,
    };
  });
}

function sampleOuterBushPositions(params: {
  puffs: ResolvedBushPuff[];
  puffMats: THREE.Matrix4[];
  puffInvMats: THREE.Matrix4[];
  puffNormalMats: THREE.Matrix3[];
  puffWeights: number[];
  totalWeight: number;
  count: number;
  minDist: number;
  radialBias: number;
  minDirY: number;
  rand: () => number;
}): { pos: THREE.Vector3; norm: THREE.Vector3 }[] {
  const {
    puffs,
    puffMats,
    puffInvMats,
    puffNormalMats,
    puffWeights,
    totalWeight,
    count,
    minDist,
    radialBias,
    minDirY,
    rand,
  } = params;

  const placed: { pos: THREE.Vector3; norm: THREE.Vector3 }[] = [];
  const localDir = new THREE.Vector3();
  const worldPos = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const testLocal = new THREE.Vector3();
  const minDistSq = minDist * minDist;

  // Build cumulative puff weights
  const cumWeights: number[] = [];
  let acc = 0;
  for (let i = 0; i < puffs.length; i++) {
    acc += puffWeights[i] / Math.max(0.001, totalWeight);
    cumWeights.push(acc);
  }

  for (let n = 0; n < count; n++) {
    let bestPos: THREE.Vector3 | null = null;
    let bestNorm: THREE.Vector3 | null = null;

    for (let attempt = 0; attempt < 24; attempt++) {
      const pick = rand();
      let pIdx = puffs.length - 1;
      for (let j = 0; j < cumWeights.length; j++) {
        if (pick <= cumWeights[j]) {
          pIdx = j;
          break;
        }
      }

      const uY = THREE.MathUtils.lerp(minDirY, 0.96, rand());
      const theta = rand() * Math.PI * 2;
      const rSin = Math.sqrt(Math.max(0, 1 - uY * uY));
      localDir.set(Math.cos(theta) * rSin, uY, Math.sin(theta) * rSin);

      const radial = radialBias + (rand() - 0.5) * 0.06;
      worldPos.copy(localDir).multiplyScalar(radial).applyMatrix4(puffMats[pIdx]);
      norm.copy(localDir).applyMatrix3(puffNormalMats[pIdx]).normalize();

      // Reject if buried inside another puff
      let buried = false;
      for (let j = 0; j < puffs.length; j++) {
        if (j === pIdx) continue;
        testLocal.copy(worldPos).applyMatrix4(puffInvMats[j]);
        if (testLocal.lengthSq() < 0.84) {
          buried = true;
          break;
        }
      }
      if (buried) continue;

      // Reject if overlapping a previously placed item
      let crowded = false;
      for (let j = 0; j < placed.length; j++) {
        if (placed[j].pos.distanceToSquared(worldPos) < minDistSq) {
          crowded = true;
          break;
        }
      }
      if (!crowded) {
        bestPos = worldPos.clone();
        bestNorm = norm.clone();
        break;
      }
      if (!bestPos) {
        bestPos = worldPos.clone();
        bestNorm = norm.clone();
      }
    }

    if (bestPos && bestNorm) {
      placed.push({ pos: bestPos, norm: bestNorm });
    }
  }

  return placed;
}

/**
 * Builds a complete, grounded (`minY = 0`) multi-leaf bush using the same
 * cupped 4-triangle leaf cluster shell + smooth shell normal transfer
 * architecture as the stylized Oak tree canopy.
 * Uses GLB-friendly MeshStandardMaterial with embedded alphaTest cutout texture
 * and vertex colors so Plant Maker, AssetThumbnail, Entity placement, and
 * scatterAndVista render identically.
 */
export function buildBushGroupFromRecipe(
  recipe: BushMakerRecipe,
  opts: { detail?: 'studio' | 'world' } = {}
): THREE.Group {
  const detail = opts.detail ?? 'studio';
  const group = new THREE.Group();
  group.name = recipe.name?.trim() || 'StylizedBush';

  const puffs = resolveBushPuffs(recipe);
  const species: BotwLeafSpecies = recipe.leafShape ?? 'oak';
  const rawCount = Math.round(THREE.MathUtils.clamp(recipe.leafCount ?? 180, 30, 600));
  const cardCount =
    detail === 'world' ? Math.max(36, Math.min(360, Math.round(rawCount * 0.85))) : rawCount;

  const overallScaleAvg = Math.sqrt(
    THREE.MathUtils.clamp(recipe.overallWidth ?? 1, 0.35, 3.2) *
      THREE.MathUtils.clamp(recipe.overallHeight ?? 1, 0.3, 2.8)
  );
  const baseCardSize = THREE.MathUtils.clamp(recipe.leafSize ?? 0.44, 0.16, 1.35) * THREE.MathUtils.clamp(0.75 + overallScaleAvg * 0.25, 0.65, 1.45);
  const indivLeafSize = THREE.MathUtils.clamp(recipe.individualLeafSize ?? 0.88, 0.35, 1.5);
  const perpendicular = THREE.MathUtils.clamp(recipe.perpendicular ?? 0.34, 0, 1);
  const randomness = THREE.MathUtils.clamp(recipe.randomness ?? 0.52, 0, 1);
  const sizeRandomness = THREE.MathUtils.clamp(recipe.sizeRandomness ?? 0.38, 0, 1);
  const normalBlend = THREE.MathUtils.clamp(recipe.normalBlend ?? 0.88, 0, 1);

  const hueSpreadNorm = THREE.MathUtils.clamp(recipe.hueSpread ?? 14, 0, 90) / 360;
  const globalHueNorm = THREE.MathUtils.clamp(recipe.hueShift ?? 0, -180, 180) / 360;
  const globalSatShift = THREE.MathUtils.clamp(recipe.saturationShift ?? 0, -0.8, 0.8) * 0.7;
  const globalValShift = THREE.MathUtils.clamp(recipe.valueShift ?? 0, -0.5, 0.5) * 0.7;
  const sunLiftAmt = THREE.MathUtils.clamp(recipe.sunCrownGradient ?? 0.38, 0, 0.6);

  const rand = createTreePrng(hashTreeSeed(`bush_${species}_${recipe.name}`, recipe.seed || 4217));

  const puffMats: THREE.Matrix4[] = [];
  const puffInvMats: THREE.Matrix4[] = [];
  const puffNormalMats: THREE.Matrix3[] = [];
  const puffWeights: number[] = [];
  let totalWeight = 0;

  let crownMinY = Infinity;
  let crownMaxY = -Infinity;
  const crownCenter = new THREE.Vector3();
  const identityQuat = new THREE.Quaternion();
  const sTmp = new THREE.Vector3();
  const pTmp = new THREE.Vector3();

  for (const puff of puffs) {
    sTmp.set(puff.scaleX, puff.scaleY, puff.scaleZ);
    pTmp.set(puff.x, puff.y, puff.z);
    const m = new THREE.Matrix4().compose(pTmp, identityQuat, sTmp);
    puffMats.push(m);
    puffInvMats.push(m.clone().invert());
    puffNormalMats.push(new THREE.Matrix3().getNormalMatrix(m));

    const areaWeight =
      puff.scaleX * puff.scaleY + puff.scaleY * puff.scaleZ + puff.scaleX * puff.scaleZ;
    puffWeights.push(areaWeight);
    totalWeight += areaWeight;
    crownCenter.add(pTmp);
    crownMinY = Math.min(crownMinY, puff.y - puff.scaleY);
    crownMaxY = Math.max(crownMaxY, puff.y + puff.scaleY);
  }
  crownCenter.divideScalar(puffs.length);
  const crownSpanY = Math.max(0.25, crownMaxY - crownMinY);

  // Allocate leaf card count across the 1..3 sphere groups proportionally to surface area
  const perPuffCounts: number[] = new Array(puffs.length).fill(0);
  let assignedTotal = 0;
  for (let p = 0; p < puffs.length; p++) {
    const share = Math.max(6, Math.round((puffWeights[p] / Math.max(0.001, totalWeight)) * cardCount));
    perPuffCounts[p] = share;
    assignedTotal += share;
  }
  while (assignedTotal > cardCount) {
    let maxIdx = 0;
    for (let p = 1; p < puffs.length; p++) {
      if (perPuffCounts[p] > perPuffCounts[maxIdx]) maxIdx = p;
    }
    if (perPuffCounts[maxIdx] <= 6) break;
    perPuffCounts[maxIdx]--;
    assignedTotal--;
  }
  while (assignedTotal < cardCount) {
    perPuffCounts[assignedTotal % puffs.length]++;
    assignedTotal++;
  }

  const baseLeafColor = new THREE.Color(recipe.leafColor || '#4FA444');
  const createdGeometries: THREE.BufferGeometry[] = [];

  // Optional recessed shaded inner core so bush interior has rich depth without solid spheres poking out
  if (recipe.innerCoreEnabled) {
    const unitSphere = new THREE.IcosahedronGeometry(1, detail === 'world' ? 0 : 1);
    const nonIdxSphere = unitSphere.index ? unitSphere.toNonIndexed() : unitSphere;
    if (nonIdxSphere !== unitSphere) unitSphere.dispose();

    const coreDark = baseLeafColor.clone().offsetHSL(globalHueNorm + 0.02, globalSatShift + 0.04, globalValShift - 0.2);
    const coreMid = baseLeafColor.clone().offsetHSL(globalHueNorm + 0.01, globalSatShift + 0.02, globalValShift - 0.1);
    const tmpCoreCol = new THREE.Color();
    const coreParts: THREE.BufferGeometry[] = [];
    const cMat = new THREE.Matrix4();
    const coreScale = 0.62;

    for (let p = 0; p < puffs.length; p++) {
      const puff = puffs[p];
      const part = nonIdxSphere.clone();
      sTmp.set(puff.scaleX * coreScale, puff.scaleY * coreScale, puff.scaleZ * coreScale);
      pTmp.set(puff.x, puff.y, puff.z);
      cMat.compose(pTmp, identityQuat, sTmp);
      part.applyMatrix4(cMat);

      const posAttr = part.attributes.position as THREE.BufferAttribute;
      const vCount = posAttr.count;
      const cols = new Float32Array(vCount * 3);
      for (let v = 0; v < vCount; v++) {
        const wy = posAttr.getY(v);
        const hT = THREE.MathUtils.clamp((wy - crownMinY) / crownSpanY, 0, 1);
        tmpCoreCol.copy(coreDark).lerp(coreMid, hT * 0.72);
        cols[v * 3] = tmpCoreCol.r;
        cols[v * 3 + 1] = tmpCoreCol.g;
        cols[v * 3 + 2] = tmpCoreCol.b;
      }
      part.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      coreParts.push(part);
    }
    nonIdxSphere.dispose();

    const mergedCore = mergeGeometries(coreParts, false);
    coreParts.forEach((pt) => pt.dispose());
    if (mergedCore) {
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.96,
        metalness: 0.0,
        vertexColors: true,
      });
      const coreMesh = new THREE.Mesh(mergedCore, coreMat);
      coreMesh.name = 'BushInnerCore';
      coreMesh.castShadow = true;
      coreMesh.receiveShadow = true;
      coreMesh.userData.paintPart = 'leaves';
      group.add(coreMesh);
      createdGeometries.push(mergedCore);
    }
  }

  // Cupped 4-triangle cluster quad template (identical to Oak canopy leaves)
  const cupDepth = 0.14;
  const edgeBack = -0.05;
  const tplVerts: [number, number, number, number, number, number][] = [
    [0, 0, cupDepth, 0.5, 0.5, 0.14],
    [-0.5, 0.5, edgeBack, 0, 1, 1.0],
    [0.5, 0.5, edgeBack, 1, 1, 1.0],
    [0.5, -0.5, edgeBack, 1, 0, 1.0],
    [-0.5, -0.5, edgeBack, 0, 0, 1.0],
  ];
  const tplTris: [number, number, number][] = [
    [0, 2, 1],
    [0, 3, 2],
    [0, 4, 3],
    [0, 1, 4],
  ];
  const tplTriNormals: THREE.Vector3[] = tplTris.map(([ia, ib, ic]) => {
    const a = new THREE.Vector3(tplVerts[ia][0], tplVerts[ia][1], tplVerts[ia][2]);
    const b = new THREE.Vector3(tplVerts[ib][0], tplVerts[ib][1], tplVerts[ib][2]);
    const c = new THREE.Vector3(tplVerts[ic][0], tplVerts[ic][1], tplVerts[ic][2]);
    return new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  });

  const vertsPerCard = 12;
  const maxVerts = assignedTotal * vertsPerCard;
  const posArr = new Float32Array(maxVerts * 3);
  const normArr = new Float32Array(maxVerts * 3);
  const uvArr = new Float32Array(maxVerts * 2);
  const colArr = new Float32Array(maxVerts * 3);

  const cardColor = new THREE.Color();
  const vertColor = new THREE.Color();

  const localDir = new THREE.Vector3();
  const worldPos = new THREE.Vector3();
  const puffNorm = new THREE.Vector3();
  const crownNorm = new THREE.Vector3();
  const shellNorm = new THREE.Vector3();
  const testLocal = new THREE.Vector3();
  const upRef = new THREE.Vector3();
  const tangentX = new THREE.Vector3();
  const tangentY = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();
  const cardQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();
  const eTmp = new THREE.Euler();
  const cardMatrix = new THREE.Matrix4();
  const cardScaleVec = new THREE.Vector3();
  const vPosTmp = new THREE.Vector3();
  const vNormTmp = new THREE.Vector3();

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  let vertCursor = 0;

  for (let pIdx = 0; pIdx < puffs.length; pIdx++) {
    const countForPuff = perPuffCounts[pIdx];
    const puffMat = puffMats[pIdx];
    const puffNormalMat = puffNormalMats[pIdx];
    const phaseOffset = rand() * Math.PI * 2;
    const puffOutBias = new THREE.Vector3(
      puffs[pIdx].x - crownCenter.x,
      puffs[pIdx].y - crownCenter.y + 0.28,
      puffs[pIdx].z - crownCenter.z
    );
    if (puffOutBias.lengthSq() < 0.001) puffOutBias.set(0, 1, 0);
    else puffOutBias.normalize();

    for (let k = 0; k < countForPuff; k++) {
      const isInnerLayer = k % 5 === 4;
      let accepted = false;
      for (let attempt = 0; attempt < 14; attempt++) {
        let uY: number;
        let theta: number;
        if (attempt === 0) {
          const frac = (k + 0.5) / countForPuff;
          // Concentrate slightly more on upper/side visible dome while wrapping underneath cleanly
          uY = 1 - frac * 1.84;
          uY = THREE.MathUtils.clamp(uY + (rand() - 0.5) * (0.2 + randomness * 0.22), -0.92, 0.98);
          theta = k * goldenAngle + phaseOffset + (rand() - 0.5) * (0.45 + randomness * 0.55);
        } else {
          uY = -0.88 + rand() * 1.84;
          theta = rand() * Math.PI * 2;
        }
        const rSin = Math.sqrt(Math.max(0, 1 - uY * uY));
        localDir.set(Math.cos(theta) * rSin, uY, Math.sin(theta) * rSin);

        const radialShell = isInnerLayer
          ? 0.72 + rand() * 0.12
          : 0.96 + (rand() - 0.5) * (0.1 + randomness * 0.18);
        worldPos.copy(localDir).multiplyScalar(radialShell).applyMatrix4(puffMat);
        puffNorm.copy(localDir).applyMatrix3(puffNormalMat).normalize();

        let buried = false;
        const burySq = isInnerLayer ? 0.45 : 0.72;
        for (let j = 0; j < puffs.length; j++) {
          if (j === pIdx) continue;
          testLocal.copy(worldPos).applyMatrix4(puffInvMats[j]);
          if (testLocal.lengthSq() < burySq) {
            buried = true;
            break;
          }
        }
        if (!buried) {
          accepted = true;
          break;
        }
      }
      if (!accepted) {
        localDir
          .copy(puffOutBias)
          .add(new THREE.Vector3((rand() - 0.5) * 1.2, (rand() - 0.5) * 1.0, (rand() - 0.5) * 1.2))
          .normalize();
        const radialShell = isInnerLayer ? 0.76 : 1.0;
        worldPos.copy(localDir).multiplyScalar(radialShell).applyMatrix4(puffMat);
        puffNorm.copy(localDir).applyMatrix3(puffNormalMat).normalize();
      }

      crownNorm.subVectors(worldPos, crownCenter);
      crownNorm.y += crownSpanY * 0.16;
      if (crownNorm.lengthSq() < 0.0001) crownNorm.set(0, 1, 0);
      else crownNorm.normalize();
      shellNorm.copy(puffNorm).lerp(crownNorm, 0.32).normalize();

      const outwardLift =
        (isInnerLayer ? 0 : 0.02 + perpendicular * 0.05) + (rand() - 0.5) * 0.1 * randomness;
      worldPos.addScaledVector(puffNorm, outwardLift);

      if (Math.abs(puffNorm.y) < 0.92) upRef.set(0, 1, 0);
      else upRef.set(1, 0, 0);
      tangentX.crossVectors(upRef, puffNorm).normalize();
      tangentY.crossVectors(puffNorm, tangentX).normalize();
      basisMat.makeBasis(tangentX, tangentY, puffNorm);
      cardQuat.setFromRotationMatrix(basisMat);

      const spinAngle =
        species === 'willow'
          ? (rand() - 0.5) * (0.45 + randomness * 0.85)
          : rand() * Math.PI * 2;
      spinQuat.setFromAxisAngle(puffNorm, spinAngle);
      cardQuat.premultiply(spinQuat);

      const basePitch = THREE.MathUtils.lerp(0.05, 1.44, perpendicular);
      const pitchJitter = (rand() - 0.5) * 1.0 * randomness;
      const rollJitter = (rand() - 0.5) * 1.08 * randomness;
      const pitchSign = species === 'willow' ? 1 : rand() > 0.5 ? 1 : -1;
      eTmp.set(
        THREE.MathUtils.clamp(basePitch * pitchSign + pitchJitter, -1.55, 1.55),
        (rand() - 0.5) * 0.5 * randomness,
        rollJitter
      );
      tiltQuat.setFromEuler(eTmp);
      cardQuat.multiply(tiltQuat);

      const sizeFactor = THREE.MathUtils.lerp(1.0, 0.68 + rand() * 0.66, sizeRandomness);
      const layerScale = isInnerLayer ? 1.1 : 1.0;
      const sX = baseCardSize * sizeFactor * layerScale * (0.94 + rand() * 0.14);
      const sY =
        baseCardSize *
        sizeFactor *
        layerScale *
        (species === 'willow' ? 1.24 : 0.94 + rand() * 0.14);
      cardScaleVec.set(sX, sY, baseCardSize * sizeFactor * layerScale);
      cardMatrix.compose(worldPos, cardQuat, cardScaleVec);

      const heightNorm = THREE.MathUtils.clamp((worldPos.y - crownMinY) / crownSpanY, 0, 1);
      const hueJitter = (rand() - 0.5) * 2 * hueSpreadNorm;
      const satJitter = (rand() - 0.5) * 0.1;
      const valJitter = (rand() - 0.5) * 0.12;
      const crownSun = (heightNorm - 0.42) * sunLiftAmt * 0.36;
      const undersideAo = THREE.MathUtils.clamp(shellNorm.y * 0.08, -0.09, 0.07);
      const innerDepthAo = isInnerLayer ? -0.11 : 0;
      const warmSunHue = (heightNorm - 0.45) * sunLiftAmt * -0.024 + (isInnerLayer ? 0.02 : 0);

      cardColor
        .copy(baseLeafColor)
        .offsetHSL(
          globalHueNorm + hueJitter + warmSunHue,
          globalSatShift + satJitter,
          globalValShift + valJitter + crownSun + undersideAo + innerDepthAo
        );

      for (let t = 0; t < 4; t++) {
        const tri = tplTris[t];
        vNormTmp.copy(tplTriNormals[t]).applyQuaternion(cardQuat).normalize();
        vNormTmp.lerp(shellNorm, normalBlend).normalize();

        for (let vi = 0; vi < 3; vi++) {
          const tv = tplVerts[tri[vi]];
          vPosTmp.set(tv[0], tv[1], tv[2]).applyMatrix4(cardMatrix);

          const p3 = vertCursor * 3;
          const p2 = vertCursor * 2;
          posArr[p3] = vPosTmp.x;
          posArr[p3 + 1] = vPosTmp.y;
          posArr[p3 + 2] = vPosTmp.z;

          normArr[p3] = vNormTmp.x;
          normArr[p3 + 1] = vNormTmp.y;
          normArr[p3 + 2] = vNormTmp.z;

          uvArr[p2] = tv[3];
          uvArr[p2 + 1] = tv[4];

          const tipLift = tv[5] > 0.5 ? 1.03 : 0.93;
          vertColor.setRGB(
            Math.min(1, cardColor.r * tipLift),
            Math.min(1, cardColor.g * tipLift),
            Math.min(1, cardColor.b * tipLift)
          );
          colArr[p3] = vertColor.r;
          colArr[p3 + 1] = vertColor.g;
          colArr[p3 + 2] = vertColor.b;

          vertCursor++;
        }
      }
    }
  }

  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  shellGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  shellGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  shellGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  shellGeo.computeBoundingBox();
  shellGeo.computeBoundingSphere();

  const clusterTex = getBotwLeafClusterTexture(species, indivLeafSize);
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clusterTex,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
    alphaTest: 0.4,
    vertexColors: true,
  });

  const shellMesh = new THREE.Mesh(shellGeo, leafMat);
  shellMesh.name = 'BushLeafShell';
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  shellMesh.userData.paintPart = 'leaves';
  group.add(shellMesh);
  createdGeometries.push(shellGeo);

  // Tiny fruit spheres scattered across outer bush surface
  if (recipe.fruitEnabled && recipe.fruitCount > 0) {
    const fCount = THREE.MathUtils.clamp(Math.round(recipe.fruitCount), 1, 60);
    const fRadius = THREE.MathUtils.clamp(recipe.fruitSize ?? 0.055, 0.02, 0.16);
    const fruitRand = createTreePrng(hashTreeSeed(`bush_fruit_${recipe.name}`, (recipe.seed || 4217) + 313));
    const placements = sampleOuterBushPositions({
      puffs,
      puffMats,
      puffInvMats,
      puffNormalMats,
      puffWeights,
      totalWeight,
      count: fCount,
      minDist: Math.max(0.08, fRadius * 2.6),
      radialBias: 1.02,
      minDirY: -0.25,
      rand: fruitRand,
    });

    if (placements.length > 0) {
      const unitBerry = new THREE.SphereGeometry(fRadius, 8, 6);
      unitBerry.scale(1, 0.92, 1);
      const nonIdxBerry = unitBerry.index ? unitBerry.toNonIndexed() : unitBerry;
      if (nonIdxBerry !== unitBerry) unitBerry.dispose();

      const berryParts: THREE.BufferGeometry[] = [];
      const bMat = new THREE.Matrix4();
      const bQuat = new THREE.Quaternion();
      const bScale = new THREE.Vector3();

      for (const pl of placements) {
        const b = nonIdxBerry.clone();
        const sVar = 0.84 + fruitRand() * 0.34;
        bScale.set(sVar, sVar, sVar);
        bQuat.identity();
        const outPos = pl.pos.clone().addScaledVector(pl.norm, fRadius * 0.25);
        bMat.compose(outPos, bQuat, bScale);
        b.applyMatrix4(bMat);
        berryParts.push(b);
      }
      nonIdxBerry.dispose();

      const mergedBerries = mergeGeometries(berryParts, false);
      berryParts.forEach((p) => p.dispose());
      if (mergedBerries) {
        const fruitMat = new THREE.MeshStandardMaterial({
          color: recipe.fruitColor || '#D92B3A',
          roughness: 0.34,
          metalness: 0.04,
        });
        const fruitMesh = new THREE.Mesh(mergedBerries, fruitMat);
        fruitMesh.name = 'BushFruits';
        fruitMesh.castShadow = false;
        fruitMesh.receiveShadow = true;
        group.add(fruitMesh);
        createdGeometries.push(mergedBerries);
      }
    }
  }

  // Tiny 5-petal flowers + pollen centers scattered across outer bush surface
  if (recipe.flowersEnabled && recipe.flowerCount > 0) {
    const flCount = THREE.MathUtils.clamp(Math.round(recipe.flowerCount), 1, 60);
    const flSize = THREE.MathUtils.clamp(recipe.flowerSize ?? 0.09, 0.035, 0.24);
    const flRand = createTreePrng(hashTreeSeed(`bush_flower_${recipe.name}`, (recipe.seed || 4217) + 719));
    const placements = sampleOuterBushPositions({
      puffs,
      puffMats,
      puffInvMats,
      puffNormalMats,
      puffWeights,
      totalWeight,
      count: flCount,
      minDist: Math.max(0.11, flSize * 2.2),
      radialBias: 1.03,
      minDirY: -0.15,
      rand: flRand,
    });

    if (placements.length > 0) {
      const unitPetal = new THREE.SphereGeometry(flSize * 0.32, 6, 5);
      unitPetal.scale(0.68, 1.35, 0.28);
      const nonIdxPetal = unitPetal.index ? unitPetal.toNonIndexed() : unitPetal;
      if (nonIdxPetal !== unitPetal) unitPetal.dispose();

      const unitCenter = new THREE.SphereGeometry(flSize * 0.22, 6, 5);
      const nonIdxCenter = unitCenter.index ? unitCenter.toNonIndexed() : unitCenter;
      if (nonIdxCenter !== unitCenter) unitCenter.dispose();

      const petalParts: THREE.BufferGeometry[] = [];
      const centerParts: THREE.BufferGeometry[] = [];
      const zForward = new THREE.Vector3(0, 0, 1);
      const alignQuat = new THREE.Quaternion();
      const spinQ = new THREE.Quaternion();
      const tiltQ = new THREE.Quaternion();
      const mat = new THREE.Matrix4();
      const pVec = new THREE.Vector3();
      const sVec = new THREE.Vector3();

      for (const pl of placements) {
        const sVar = 0.82 + flRand() * 0.38;
        const fPos = pl.pos.clone().addScaledVector(pl.norm, flSize * 0.14);
        alignQuat.setFromUnitVectors(zForward, pl.norm);
        const baseSpin = flRand() * Math.PI * 2;
        spinQ.setFromAxisAngle(pl.norm, baseSpin);
        const floretQuat = spinQ.clone().multiply(alignQuat);

        // Center pollen bud
        const cPart = nonIdxCenter.clone();
        sVec.set(sVar, sVar, sVar * 0.72);
        mat.compose(fPos.clone().addScaledVector(pl.norm, flSize * 0.06), floretQuat, sVec);
        cPart.applyMatrix4(mat);
        centerParts.push(cPart);

        // 5 petals fanned outward around floret center
        for (let k = 0; k < 5; k++) {
          const ang = (k / 5) * Math.PI * 2;
          const pPart = nonIdxPetal.clone();
          const localOffset = new THREE.Vector3(
            Math.cos(ang) * flSize * 0.38 * sVar,
            Math.sin(ang) * flSize * 0.38 * sVar,
            0
          ).applyQuaternion(floretQuat);
          pVec.copy(fPos).add(localOffset);

          const ringSpin = new THREE.Quaternion().setFromAxisAngle(zForward, ang - Math.PI * 0.5);
          tiltQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.34);
          const finalQ = floretQuat.clone().multiply(ringSpin).multiply(tiltQ);
          sVec.set(sVar, sVar, sVar);
          mat.compose(pVec, finalQ, sVec);
          pPart.applyMatrix4(mat);
          petalParts.push(pPart);
        }
      }
      nonIdxPetal.dispose();
      nonIdxCenter.dispose();

      const mergedPetals = mergeGeometries(petalParts, false);
      petalParts.forEach((p) => p.dispose());
      if (mergedPetals) {
        const petalMat = new THREE.MeshStandardMaterial({
          color: recipe.flowerColor || '#FFF0F5',
          roughness: 0.52,
          metalness: 0.0,
        });
        const petalMesh = new THREE.Mesh(mergedPetals, petalMat);
        petalMesh.name = 'BushFlowerPetals';
        petalMesh.castShadow = false;
        petalMesh.receiveShadow = true;
        group.add(petalMesh);
        createdGeometries.push(mergedPetals);
      }

      const mergedCenters = mergeGeometries(centerParts, false);
      centerParts.forEach((c) => c.dispose());
      if (mergedCenters) {
        const centerMat = new THREE.MeshStandardMaterial({
          color: recipe.flowerCenterColor || '#F59E0B',
          roughness: 0.62,
          metalness: 0.0,
        });
        const centerMesh = new THREE.Mesh(mergedCenters, centerMat);
        centerMesh.name = 'BushFlowerCenters';
        centerMesh.castShadow = false;
        centerMesh.receiveShadow = true;
        group.add(centerMesh);
        createdGeometries.push(mergedCenters);
      }
    }
  }

  // Ground cleanly so lowest visible geometry sits flush on y = 0 (ground level)
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (!box.isEmpty() && Math.abs(box.min.y) > 0.0005) {
    const shiftY = -box.min.y;
    for (const geo of createdGeometries) {
      geo.translate(0, shiftY, 0);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
    }
  }

  return group;
}

export function buildBushByPresetKey(key: string): THREE.Group | null {
  if (!key.startsWith('bush:')) return null;
  const id = key.slice('bush:'.length);
  const found = BUSH_STARTER_RECIPES.find((b) => b.id === id);
  return found ? buildBushGroupFromRecipe(found, { detail: 'world' }) : null;
}
