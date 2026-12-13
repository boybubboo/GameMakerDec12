import * as THREE from 'three';
import { mergeAndOptimizeGeometries } from '../rendering/webglUtils';
import type {
  FeatureFrequency,
  SceneryTextureSlot,
  StylizedCanopyConfig,
  SurfaceTextureSettings,
  TreeBarkStyle,
  TreeSpeciesType,
  VisualStyleId,
} from '../../types/maker';
import { applySurfaceTextureToMaterial } from '../rendering/customTextureManager';
import { getCachedAssetSync } from '../rendering/gltfAssetManager';
import { getTerrainTextureAtlas } from '../rendering/proceduralTextures';
import { getProceduralBarkTextures, getProceduralTreeMossTextures } from './treeBarkTextures';
import { stitchCoincidentSeamNormals, stitchGridSeamNormals } from './treeGeometry';
import { resolveTreeMossSettings, shouldTreeHaveMoss } from '../../data/canopyEnginePresets';

export interface TwigAttachment {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  scale: number;
}

export interface BranchAnchor {
  origin: THREE.Vector3;
  mid: THREE.Vector3;
  tip: THREE.Vector3;
  length: number;
  thickness: number;
  yaw: number;
}

export interface EnterableHollowSpec {
  centerX: number;
  centerY: number;
  centerZ: number;
  floorY: number;
  ceilingY: number;
  chamberRadius: number;
  doorHalfW: number;
  doorHalfH: number;
  doorYaw: number;
  trunkRadius: number;
}

export interface BuiltTreeBase {
  group: THREE.Group;
  trunkTopY: number;
  trunkCurve: THREE.CatmullRomCurve3;
  branchTips: THREE.Vector3[];
  branchAnchors: BranchAnchor[];
  twigAttachments: TwigAttachment[];
  hasHollow: boolean;
  hasRoots: boolean;
  hasMoss?: boolean;
  /** Local-space vertical sink offset so root undersides closest to the trunk sit below ground while top arches show above. */
  rootSinkLocal: number;
  /** Present only on opt-in hero trees with hollowEnterable enabled. */
  hollowChamberSpec?: EnterableHollowSpec;
}

export function hashTreeSeed(input: string, masterSeed: number): number {
  let h = (masterSeed | 0) ^ 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    h = Math.imul(h ^ input.charCodeAt(i), 0x85ebca6b);
    h = (h ^ (h >>> 13)) >>> 0;
  }
  return h >>> 0;
}

export function createTreePrng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shouldTriggerFrequency(
  mode: FeatureFrequency | undefined,
  randVal: number,
  previewIndex?: number
): boolean {
  if (!mode || mode === 'none') return false;
  if (mode === 'all') return true;
  if (previewIndex !== undefined) {
    // Ensure Studio 3-tree preview reliably demonstrates 'some' (1 of 3) and 'lots' (2 of 3)
    if (mode === 'some') return previewIndex === 1;
    if (mode === 'lots') return previewIndex !== 0;
  }
  if (mode === 'some') return randVal < 0.36;
  return randVal < 0.72;
}

/**
 * Computes twist-free parallel-transport (Bishop) frames along a curve so bark UVs
 * never pinch or flip on curved trunks, limbs, or arching roots.
 */
function computeParallelTransportFrames(
  curve: THREE.CatmullRomCurve3,
  segments: number
): { tangents: THREE.Vector3[]; normals: THREE.Vector3[]; binormals: THREE.Vector3[] } {
  const tangents: THREE.Vector3[] = [];
  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];

  for (let i = 0; i <= segments; i++) {
    tangents.push(curve.getTangentAt(i / segments).normalize());
  }

  // Pick a stable initial normal perpendicular to tangents[0]
  const t0 = tangents[0];
  const ref = Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(ref, t0).normalize();
  const b0 = new THREE.Vector3().crossVectors(t0, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let i = 1; i <= segments; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const n = normals[i - 1].clone();
    axis.crossVectors(prevT, currT);
    const axisLen = axis.length();
    if (axisLen > 1e-5) {
      axis.divideScalar(axisLen);
      const angle = Math.acos(THREE.MathUtils.clamp(prevT.dot(currT), -1, 1));
      q.setFromAxisAngle(axis, angle);
      n.applyQuaternion(q);
    }
    // Re-orthogonalize to prevent drift
    n.addScaledVector(currT, -n.dot(currT)).normalize();
    const b = new THREE.Vector3().crossVectors(currT, n).normalize();
    normals.push(n);
    binormals.push(b);
  }

  return { tangents, normals, binormals };
}

/**
 * Builds a solid, outward-facing, tapered, optionally gnarled curved tube along a CatmullRomCurve3.
 * Uses twist-free parallel-transport frames and outward triangle winding so bark textures stay
 * completely solid and seamless across trunks, branches, and roots!
 */
export function buildTaperedCurveTube(opts: {
  curve: THREE.CatmullRomCurve3;
  tubularSegs: number;
  radialSegs: number;
  rStart: number;
  rEnd: number;
  uvScaleU?: number;
  uvScaleV?: number;
  uvOffsetV?: number;
  capEnd?: boolean;
  radiusMod?: (t: number, angle: number) => number;
  skipQuad?: (cx: number, cy: number, cz: number) => boolean;
}): THREE.BufferGeometry {
  const {
    curve,
    tubularSegs,
    radialSegs,
    rStart,
    rEnd,
    uvScaleU = 1.6,
    uvScaleV = 0.65,
    uvOffsetV = 0,
    capEnd = true,
    radiusMod,
    skipQuad,
  } = opts;

  const frames = computeParallelTransportFrames(curve, tubularSegs);
  const length = Math.max(0.05, curve.getLength());
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const vPos = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    normal.copy(frames.normals[i]);
    binormal.copy(frames.binormals[i]);

    const baseR = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.88));
    const vCoord = uvOffsetV + t * length * uvScaleV;

    for (let j = 0; j <= radialSegs; j++) {
      const uFrac = j / radialSegs;
      const angle = uFrac * Math.PI * 2;
      const mod = radiusMod ? radiusMod(t, angle) : 1.0;
      const r = Math.max(0.0015, baseR * mod);

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      vPos
        .copy(pt)
        .addScaledVector(normal, cosA * r)
        .addScaledVector(binormal, sinA * r);

      positions.push(vPos.x, vPos.y, vPos.z);
      // Integer circumferential repeat guarantees zero vertical seam where uFrac=1 meets uFrac=0
      const seamlessU = Math.max(1, Math.round(uvScaleU));
      uvs.push(uFrac * seamlessU, vCoord);
    }
  }

  // Strictly OUTWARD-facing counter-clockwise winding: (d - a) x (b - a) = thetaHat x T = +R
  const ringStride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      if (skipQuad) {
        const cx =
          (positions[a * 3] + positions[b * 3] + positions[c * 3] + positions[d * 3]) * 0.25;
        const cy =
          (positions[a * 3 + 1] +
            positions[b * 3 + 1] +
            positions[c * 3 + 1] +
            positions[d * 3 + 1]) *
          0.25;
        const cz =
          (positions[a * 3 + 2] +
            positions[b * 3 + 2] +
            positions[c * 3 + 2] +
            positions[d * 3 + 2]) *
          0.25;
        if (skipQuad(cx, cy, cz)) continue;
      }
      indices.push(a, d, b, b, d, c);
    }
  }

  if (capEnd) {
    const tipIdx = positions.length / 3;
    const tipPt = curve.getPointAt(1);
    positions.push(tipPt.x, tipPt.y, tipPt.z);
    uvs.push(0.5, uvOffsetV + length * uvScaleV);
    const lastRing = tubularSegs * ringStride;
    for (let j = 0; j < radialSegs; j++) {
      indices.push(lastRing + j, lastRing + j + 1, tipIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  stitchGridSeamNormals(geo, radialSegs, tubularSegs);
  return geo;
}

const treeMossMaterialCache = new Map<string, THREE.Material>();

export function createTreeMossMaterial(
  mossColor: string,
  style: VisualStyleId
): THREE.Material {
  const key = `${style}|${mossColor.toLowerCase()}`;
  const cached = treeMossMaterialCache.get(key);
  if (cached) return cached;

  const mossTex = getProceduralTreeMossTextures();
  const baseCol = new THREE.Color(mossColor || '#5D8E34');
  const mat =
    style === 'celToon'
      ? new THREE.MeshToonMaterial({
          color: baseCol,
          map: mossTex.map,
          normalMap: mossTex.normalMap,
          normalScale: new THREE.Vector2(0.55, 0.55),
          vertexColors: true,
          gradientMap: getTerrainTextureAtlas().toonGradient,
        })
      : new THREE.MeshStandardMaterial({
          color: baseCol,
          map: mossTex.map,
          normalMap: mossTex.normalMap,
          normalScale: new THREE.Vector2(0.72, 0.72),
          vertexColors: true,
          roughness: 0.94,
          metalness: 0.0,
          envMapIntensity: 0.22,
        });

  treeMossMaterialCache.set(key, mat);
  return mat;
}

function createMossCushionGeometry(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  isForest: boolean
): THREE.BufferGeometry {
  const wSegs = isForest ? 6 : 9;
  const hSegs = isForest ? 5 : 7;
  const geo = new THREE.SphereGeometry(1, wSegs, hSegs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i);
    const uz = pos.getZ(i);

    // Pillowy organic moss clump bumps keyed on unit direction (100% seamless)
    const bump =
      1.0 +
      Math.sin(ux * 4.3 + seed * 1.7) * Math.cos(uy * 3.9 - seed * 1.1) * 0.16 +
      Math.cos(uz * 5.2 + ux * 3.7 + seed * 2.3) * 0.11;

    // Flatten the bark-hugging back side (-Z in cushion local space) so cushions sit flush on bark
    const backSquash = uz < 0 ? 0.42 : 1.0;
    const x = ux * rx * bump;
    const y = uy * ry * bump;
    const z = uz * rz * bump * backSquash;
    pos.setXYZ(i, x, y, z);

    // Velvety shading: bright sunlit moss crest on outer/top edge, rich deep emerald crevice near bark
    const crest = THREE.MathUtils.clamp(0.62 + uz * 0.26 + uy * 0.18 + (bump - 1.0) * 0.45, 0.46, 1.12);
    colors[i * 3] = Math.min(1.0, crest * 0.98);
    colors[i * 3 + 1] = Math.min(1.0, crest * 1.03);
    colors[i * 3 + 2] = Math.min(1.0, crest * 0.9);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  stitchGridSeamNormals(geo, wSegs, hSegs);
  return geo;
}

export interface BuildTreeMossOptions {
  config: StylizedCanopyConfig;
  treeKey: string;
  style: VisualStyleId;
  trunkCurve: THREE.CatmullRomCurve3;
  rBottom: number;
  rTop: number;
  branchAnchors?: BranchAnchor[];
  rootCurves?: { curve: THREE.CatmullRomCurve3; rStart: number; rEnd: number }[];
  detail?: 'studio' | 'forest';
  previewIndex?: number;
}

/**
 * Generates a single merged 3D velvety moss mesh conforming to the tree's trunk, roots, and/or branches.
 * Returns null if moss is disabled or does not roll for this tree according to mossMode/mossTreeChance.
 */
export function buildTreeMossMesh(opts: BuildTreeMossOptions): THREE.Mesh | null {
  const {
    config,
    treeKey,
    style,
    trunkCurve,
    rBottom,
    rTop,
    branchAnchors = [],
    rootCurves = [],
    detail = 'studio',
    previewIndex,
  } = opts;

  if (!shouldTreeHaveMoss(treeKey, config, previewIndex)) {
    return null;
  }

  const moss = resolveTreeMossSettings(config);
  const isForest = detail === 'forest';
  const rand = createTreePrng(hashTreeSeed(`${treeKey}:moss`, config.seed));
  const trunkSegs = isForest ? 12 : 18;
  const frames = computeParallelTransportFrames(trunkCurve, trunkSegs);
  const trunkLen = Math.max(1.2, trunkCurve.getLength());

  const parts: THREE.BufferGeometry[] = [];
  const pt = new THREE.Vector3();
  const nVec = new THREE.Vector3();
  const bVec = new THREE.Vector3();
  const tVec = new THREE.Vector3();
  const radialDir = new THREE.Vector3();
  const sideDir = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();
  const posMat = new THREE.Matrix4();
  const upVec = new THREE.Vector3(0, 1, 0);

  const sampleTrunkFrame = (tRaw: number) => {
    const t = THREE.MathUtils.clamp(tRaw, 0, 1);
    const fIdx = Math.min(trunkSegs, Math.max(0, Math.round(t * trunkSegs)));
    trunkCurve.getPointAt(t, pt);
    nVec.copy(frames.normals[fIdx]);
    bVec.copy(frames.binormals[fIdx]);
    tVec.copy(frames.tangents[fIdx]);
    const baseR = THREE.MathUtils.lerp(rBottom, rTop, Math.pow(t, 0.88));
    // Account for lower buttress root flare so moss never hides inside the bark
    const flareT = Math.pow(Math.max(0, 1 - t / 0.34), 2.0);
    const r = baseR * (1 + flareT * 0.28);
    return { r, t };
  };

  const pushOrientedCushion = (
    center: THREE.Vector3,
    outDir: THREE.Vector3,
    alongDir: THREE.Vector3,
    rx: number,
    ry: number,
    rz: number,
    seed: number
  ) => {
    const geo = createMossCushionGeometry(rx, ry, rz, seed, isForest);
    const zAxis = outDir.clone().normalize();
    const yAxis = alongDir.clone().addScaledVector(zAxis, -alongDir.dot(zAxis));
    if (yAxis.lengthSq() < 1e-5) {
      yAxis.set(0, 1, 0).addScaledVector(zAxis, -zAxis.y);
      if (yAxis.lengthSq() < 1e-5) yAxis.set(1, 0, 0);
    }
    yAxis.normalize();
    const xAxis = sideDir.crossVectors(yAxis, zAxis).normalize();
    basisMat.makeBasis(xAxis, yAxis, zAxis);
    posMat.makeTranslation(
      center.x + zAxis.x * rz * 0.26,
      center.y + zAxis.y * rz * 0.26,
      center.z + zAxis.z * rz * 0.26
    );
    posMat.multiply(basisMat);
    geo.applyMatrix4(posMat);
    parts.push(geo);
  };

  const thicknessMeters = Math.max(0.028, rBottom * 0.145 * moss.thickness);
  const density = moss.density;
  const reach = moss.heightReach;
  const placement = moss.placement;
  const sideRad = (moss.sideAngleDeg * Math.PI) / 180;

  const hasTrunkMoss =
    placement === 'base' ||
    placement === 'lowerTrunk' ||
    placement === 'shadedSide' ||
    placement === 'fullTrunk' ||
    placement === 'trunkAndBranches';

  if (hasTrunkMoss) {
    const tMax =
      placement === 'base'
        ? Math.min(0.32, 0.14 + reach * 0.22)
        : placement === 'lowerTrunk'
        ? Math.min(0.72, 0.24 + reach * 0.48)
        : Math.min(0.95, 0.34 + reach * 0.62);

    const baseCount =
      placement === 'base'
        ? Math.round((isForest ? 10 : 18) * (0.55 + density * 0.9))
        : placement === 'lowerTrunk'
        ? Math.round((isForest ? 15 : 28) * (0.55 + density * 0.95))
        : placement === 'shadedSide'
        ? Math.round((isForest ? 14 : 26) * (0.55 + density * 0.95))
        : Math.round((isForest ? 20 : 38) * (0.55 + density * 0.95));

    // Organic creeping ribbons + cushion islands along the trunk
    const clusterSeeds = Math.max(3, Math.round(3 + density * 5));
    const ribbonAngles: number[] = [];
    for (let c = 0; c < clusterSeeds; c++) {
      if (placement === 'shadedSide') {
        ribbonAngles.push(sideRad + (rand() - 0.5) * 1.15);
      } else {
        ribbonAngles.push((c / clusterSeeds) * Math.PI * 2 + (rand() - 0.5) * 0.75);
      }
    }

    for (let i = 0; i < baseCount; i++) {
      const biasPow = placement === 'base' ? 1.85 : placement === 'lowerTrunk' ? 1.45 : 1.05;
      const tNorm = Math.pow(rand(), biasPow);
      const t = THREE.MathUtils.clamp(0.015 + tNorm * tMax, 0.015, 0.94);
      const { r } = sampleTrunkFrame(t);

      let angle: number;
      if (placement === 'shadedSide') {
        const ribbon = ribbonAngles[i % ribbonAngles.length];
        angle = ribbon + (rand() - 0.5) * (0.65 + (1 - tNorm) * 0.35);
      } else if (placement === 'base') {
        angle = (i / Math.max(1, baseCount)) * Math.PI * 2 + (rand() - 0.5) * 0.65;
      } else {
        const ribbon = ribbonAngles[i % ribbonAngles.length];
        angle = ribbon + (rand() - 0.5) * (0.85 + density * 0.65);
      }

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      radialDir
        .set(0, 0, 0)
        .addScaledVector(nVec, cosA)
        .addScaledVector(bVec, sinA)
        .normalize();

      const surfPt = pt.clone().addScaledVector(radialDir, r * 0.98);
      // Cushions are fuller near the damp base and sleeker higher up
      const heightFalloff = THREE.MathUtils.lerp(1.18, 0.68, tNorm);
      const widthArc = r * (0.34 + rand() * 0.34) * (0.75 + density * 0.45);
      const heightSpan = Math.min(trunkLen * 0.16, r * (0.58 + rand() * 0.72) * heightFalloff);
      const depth = thicknessMeters * heightFalloff * (0.72 + rand() * 0.58);

      pushOrientedCushion(surfPt, radialDir, tVec, widthArc, heightSpan, depth, i * 1.37 + rand() * 10);
    }
  }

  // Root collar moss cushions hugging the upper curved backs of roots
  if (
    rootCurves.length > 0 &&
    (placement === 'base' || placement === 'lowerTrunk' || placement === 'trunkAndBranches')
  ) {
    const patchesPerRoot = Math.max(1, Math.round((isForest ? 2 : 3) * (0.5 + density * 0.75)));
    for (let rIdx = 0; rIdx < rootCurves.length; rIdx++) {
      const rc = rootCurves[rIdx];
      for (let p = 0; p < patchesPerRoot; p++) {
        const rt = 0.12 + (p / Math.max(1, patchesPerRoot)) * 0.52 + rand() * 0.12;
        const rPt = rc.curve.getPointAt(THREE.MathUtils.clamp(rt, 0.08, 0.76));
        if (rPt.y < -0.05) continue;
        const rTan = rc.curve.getTangentAt(THREE.MathUtils.clamp(rt, 0.08, 0.76)).normalize();
        const rRad = THREE.MathUtils.lerp(rc.rStart, rc.rEnd, rt);
        const topOut = upVec.clone().addScaledVector(rTan, -upVec.dot(rTan)).normalize();
        const surfPt = rPt.clone().addScaledVector(topOut, rRad * 0.94);
        const rx = rRad * (0.68 + rand() * 0.38);
        const ry = rRad * (0.95 + rand() * 0.65);
        const rz = Math.max(0.022, thicknessMeters * 0.78 * (0.7 + rand() * 0.45));
        pushOrientedCushion(surfPt, topOut, rTan, rx, ry, rz, rIdx * 7.1 + p * 2.3);
      }
    }
  }

  // Branch moss cushions perched along the upper rain-catching ridge of major boughs
  if (
    branchAnchors.length > 0 &&
    (placement === 'trunkAndBranches' || placement === 'branches')
  ) {
    const patchesPerBranch = Math.max(
      2,
      Math.round((isForest ? 2 : 4) * (0.6 + density * 0.85))
    );
    for (let bIdx = 0; bIdx < branchAnchors.length; bIdx++) {
      const br = branchAnchors[bIdx];
      const bCurve = new THREE.CatmullRomCurve3([br.origin, br.mid, br.tip]);
      for (let p = 0; p < patchesPerBranch; p++) {
        const bt = 0.14 + (p / Math.max(1, patchesPerBranch)) * 0.64 + (rand() - 0.5) * 0.08;
        const clampedT = THREE.MathUtils.clamp(bt, 0.1, 0.84);
        const bPt = bCurve.getPointAt(clampedT);
        const bTan = bCurve.getTangentAt(clampedT).normalize();
        const bRad = Math.max(0.025, br.thickness * THREE.MathUtils.lerp(0.95, 0.38, clampedT));
        const topDir = upVec.clone().addScaledVector(bTan, -upVec.dot(bTan));
        if (topDir.lengthSq() < 1e-4) topDir.set(1, 0, 0);
        topDir.normalize();
        const surfPt = bPt.clone().addScaledVector(topDir, bRad * 0.92);
        const rx = bRad * (0.78 + rand() * 0.44);
        const ry = Math.max(bRad * 1.1, br.length * (0.14 + rand() * 0.1));
        const rz = Math.max(0.022, thicknessMeters * 0.76 * (0.7 + rand() * 0.45));
        pushOrientedCushion(surfPt, topDir, bTan, rx, ry, rz, bIdx * 11.3 + p * 3.1);
      }
    }
  }

  // Fallback for trees with 0 major branches (e.g. conifers) when user picks 'branches'
  if (parts.length === 0) {
    const count = Math.round((isForest ? 10 : 18) * (0.5 + density * 0.8));
    for (let i = 0; i < count; i++) {
      const t = THREE.MathUtils.clamp(0.45 + rand() * 0.44, 0.4, 0.92);
      const { r } = sampleTrunkFrame(t);
      const angle = rand() * Math.PI * 2;
      radialDir
        .set(0, 0, 0)
        .addScaledVector(nVec, Math.cos(angle))
        .addScaledVector(bVec, Math.sin(angle))
        .normalize();
      const surfPt = pt.clone().addScaledVector(radialDir, r * 0.98);
      pushOrientedCushion(
        surfPt,
        radialDir,
        tVec,
        r * (0.4 + rand() * 0.35),
        r * (0.7 + rand() * 0.6),
        thicknessMeters * 0.75 * (0.7 + rand() * 0.45),
        i * 4.7
      );
    }
  }

  const mergedMoss = mergeAndOptimizeGeometries(parts, {
    computeNormals: false,
    computeBounds: true,
  });
  if (!mergedMoss) return null;

  const mossMat = createTreeMossMaterial(moss.color, style);
  const mossMesh = new THREE.Mesh(mergedMoss, mossMat);
  mossMesh.name = 'TreeMossMesh';
  mossMesh.castShadow = !isForest;
  mossMesh.receiveShadow = true;
  mossMesh.userData.paintPart = 'moss';
  mossMesh.userData.noVertexPaint = true;
  return mossMesh;
}

export function createTreeBarkMaterial(
  config: StylizedCanopyConfig,
  style: VisualStyleId,
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>
): THREE.Material {
  const barkStyle: TreeBarkStyle = config.barkStyle ?? 'oak';
  const barkColor = config.barkColor || '#72503A';
  const lineIntensity = config.barkLineIntensity ?? 0.58;
  const lineDensity = config.barkLineDensity ?? 1.0;
  const bumpStrength = config.barkBumpStrength ?? 0.45;

  const customBarkTex =
    config.barkTexture?.enabled && config.barkTexture.textureId
      ? config.barkTexture
      : sceneryTextures?.treeBark?.enabled && sceneryTextures.treeBark.textureId
      ? sceneryTextures.treeBark
      : undefined;

  if (customBarkTex) {
    const isToon = style === 'celToon' || barkStyle === 'cartoony';
    const customMat = isToon
      ? new THREE.MeshToonMaterial({
          color: '#FFFFFF',
          gradientMap: getTerrainTextureAtlas().toonGradient,
        })
      : new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          roughness: customBarkTex.roughness ?? 0.88,
          metalness: barkStyle === 'fantasy' ? 0.08 : 0.01,
        });
    if (
      applySurfaceTextureToMaterial(customMat, customBarkTex, {
        baseTintHex: barkColor,
        isToon,
      })
    ) {
      if (!isToon && barkStyle === 'fantasy' && 'emissive' in customMat) {
        customMat.emissive = new THREE.Color('#3B2A6E');
        customMat.emissiveIntensity = 0.22;
      }
      customMat.userData.isTreeBark = true;
      return customMat;
    }
    customMat.dispose();
  }

  const { map, normalMap } = getProceduralBarkTextures(
    barkStyle,
    barkColor,
    lineIntensity,
    lineDensity
  );

  const roughness =
    barkStyle === 'birch'
      ? 0.72
      : barkStyle === 'cartoony' || barkStyle === 'painterly'
      ? 0.82
      : barkStyle === 'rough' ||
        barkStyle === 'knotty' ||
        barkStyle === 'craggyRidge' ||
        barkStyle === 'plated'
      ? 0.92
      : 0.86;

  const normScale = bumpStrength * 2.2;

  if (style === 'celToon' || barkStyle === 'cartoony') {
    const atlas = getTerrainTextureAtlas();
    const toonBark = new THREE.MeshToonMaterial({
      color: '#FFFFFF',
      map,
      normalMap: bumpStrength > 0.01 ? normalMap : null,
      normalScale: new THREE.Vector2(normScale * 0.85, normScale * 0.85),
      gradientMap: atlas.toonGradient,
    });
    toonBark.userData.isTreeBark = true;
    return toonBark;
  }

  const mat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map,
    normalMap: bumpStrength > 0.01 ? normalMap : null,
    normalScale: new THREE.Vector2(normScale, normScale),
    roughness,
    metalness: barkStyle === 'fantasy' ? 0.08 : 0.01,
  });

  if (barkStyle === 'fantasy') {
    mat.emissive = new THREE.Color('#3B2A6E');
    mat.emissiveIntensity = 0.22;
  }

  mat.userData.isTreeBark = true;
  return mat;
}

/**
 * Builds an organic tree base (gnarled trunk + separate major canopy branches + fine birch twigs
 * + curved arching ground roots + sculpted owl hollow hole) with deterministic per-tree variety!
 */
export function buildProceduralTreeBase(
  config: StylizedCanopyConfig,
  treeKey: string,
  style: VisualStyleId,
  previewIndex?: number,
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>,
  detail: 'studio' | 'forest' = 'studio'
): BuiltTreeBase {
  const isForest = detail === 'forest';
  const species: TreeSpeciesType = config.treeType ?? 'oak';
  const rand = createTreePrng(hashTreeSeed(`${treeKey}_base`, config.seed));
  const group = new THREE.Group();

  const variety = config.trunkVariety ?? 0.35;
  const hMult = 1 + (rand() - 0.5) * 2 * variety * 0.28;
  const tMult = 1 + (rand() - 0.5) * 2 * variety * 0.24;

  const minTrunkH = species === 'conifer' ? 3.8 : 3.0;
  const trunkHeight = Math.max(minTrunkH, config.trunkHeight * 0.74) * hMult;
  const thick = Math.max(0.35, config.trunkThickness * tMult);
  const taper = THREE.MathUtils.clamp(config.trunkTaper ?? 0.45, 0.14, 0.88);
  const leanAmt = config.trunkLean ?? 0.28;
  const gnarl = config.gnarlAmount ?? (species === 'fantasy' ? 0.72 : species === 'oak' ? 0.35 : 0.12);
  const trunkNoise = THREE.MathUtils.clamp(
    config.trunkNoise ?? (species === 'fantasy' ? 0.55 : species === 'oak' ? 0.34 : 0.12),
    0,
    1
  );

  const rBottom = 0.34 * thick;
  const rTop = Math.max(0.045, rBottom * taper);

  // Build organic trunk spine supporting straight, simple arc bow, straightening S-curve, and helical twist
  const requestedBendStyle = config.trunkBendStyle ?? 'auto';
  const isStraightTrunk =
    requestedBendStyle === 'straight' || (gnarl <= 0.05 && leanAmt <= 0.05);
  const bendRoll = rand();
  const activeBendMode: 'straight' | 'arc' | 'scurve' | 'twist' = isStraightTrunk
    ? 'straight'
    : requestedBendStyle !== 'auto'
    ? requestedBendStyle
    : bendRoll < 0.36
    ? 'arc'
    : bendRoll < 0.74
    ? 'scurve'
    : 'twist';

  const leanDir = rand() * Math.PI * 2;
  const cosL = Math.cos(leanDir);
  const sinL = Math.sin(leanDir);
  const perpDir = leanDir + (rand() > 0.5 ? Math.PI * 0.5 : -Math.PI * 0.5);
  const cosP = Math.cos(perpDir);
  const sinP = Math.sin(perpDir);
  const twistSign = rand() > 0.5 ? 1 : -1;

  const p0 = new THREE.Vector3(0, -0.32, 0);
  let trunkPoints: THREE.Vector3[];

  if (activeBendMode === 'straight') {
    trunkPoints = [
      p0,
      new THREE.Vector3(0, trunkHeight * 0.33, 0),
      new THREE.Vector3(0, trunkHeight * 0.68, 0),
      new THREE.Vector3(0, trunkHeight, 0),
    ];
  } else {
    const gnarlStrength = THREE.MathUtils.clamp(
      gnarl * 0.85 + leanAmt * 0.32 + trunkNoise * 0.14 + variety * 0.06,
      0.08,
      1.35
    );
    if (activeBendMode === 'scurve') {
      // Bows outward lower down, reverses through an S inflection, then aligns vertically so the crown grows straight back up
      const sAmp = trunkHeight * (0.065 + gnarlStrength * 0.175);
      const endOffset = sAmp * 0.12;
      const endX = cosL * endOffset;
      const endZ = sinL * endOffset;
      trunkPoints = [
        p0,
        new THREE.Vector3(
          cosL * sAmp * 0.9 + cosP * sAmp * 0.14,
          trunkHeight * 0.24,
          sinL * sAmp * 0.9 + sinP * sAmp * 0.14
        ),
        new THREE.Vector3(
          cosL * sAmp * 0.06 - cosP * sAmp * 0.16,
          trunkHeight * 0.5,
          sinL * sAmp * 0.06 - sinP * sAmp * 0.16
        ),
        new THREE.Vector3(
          endX - cosL * sAmp * 0.04,
          trunkHeight * 0.77,
          endZ - sinL * sAmp * 0.04
        ),
        new THREE.Vector3(endX, trunkHeight, endZ),
      ];
    } else if (activeBendMode === 'twist') {
      // Gentle spiraling helical spine paired with twisted bark flutes
      const helixR = trunkHeight * (0.04 + gnarlStrength * 0.095);
      trunkPoints = [
        p0,
        new THREE.Vector3(
          Math.cos(leanDir + 1.15 * twistSign) * helixR * 0.72,
          trunkHeight * 0.26,
          Math.sin(leanDir + 1.15 * twistSign) * helixR * 0.72
        ),
        new THREE.Vector3(
          Math.cos(leanDir + 2.55 * twistSign) * helixR,
          trunkHeight * 0.52,
          Math.sin(leanDir + 2.55 * twistSign) * helixR
        ),
        new THREE.Vector3(
          Math.cos(leanDir + 3.95 * twistSign) * helixR * 0.65,
          trunkHeight * 0.78,
          Math.sin(leanDir + 3.95 * twistSign) * helixR * 0.65
        ),
        new THREE.Vector3(
          Math.cos(leanDir + 4.9 * twistSign) * helixR * 0.26,
          trunkHeight,
          Math.sin(leanDir + 4.9 * twistSign) * helixR * 0.26
        ),
      ];
    } else {
      // Smooth single organic bow curve anchored upright at the roots
      const bow = trunkHeight * (0.055 + gnarlStrength * 0.155);
      const sway = bow * 0.16;
      trunkPoints = [
        p0,
        new THREE.Vector3(
          cosL * bow * 0.1 + cosP * sway * 0.35,
          trunkHeight * 0.18,
          sinL * bow * 0.1 + sinP * sway * 0.35
        ),
        new THREE.Vector3(
          cosL * bow * 0.38 + cosP * sway * 0.7,
          trunkHeight * 0.44,
          sinL * bow * 0.38 + sinP * sway * 0.7
        ),
        new THREE.Vector3(
          cosL * bow * 0.74 + cosP * sway * 0.3,
          trunkHeight * 0.73,
          sinL * bow * 0.74 + sinP * sway * 0.3
        ),
        new THREE.Vector3(cosL * bow, trunkHeight, sinL * bow),
      ];
    }
  }

  const trunkTopPt = trunkPoints[trunkPoints.length - 1];
  const trunkCurve = new THREE.CatmullRomCurve3(trunkPoints);

  // Pre-resolve hollow trigger so enterable hero oaks can carve the open doorway right out of the trunk mesh!
  const supportsHollow = species === 'oak' || species === 'fantasy' || species === 'custom';
  const hollowRoll = rand();
  const hasHollow =
    supportsHollow && shouldTriggerFrequency(config.hollowMode, hollowRoll, previewIndex);
  const isEnterableHollow = hasHollow && Boolean(config.hollowEnterable) && !isForest;
  const hFracPre = THREE.MathUtils.clamp(config.hollowHeight ?? 0.42, 0.16, 0.78);
  const hSizePre = THREE.MathUtils.clamp(config.hollowSize ?? 0.95, 0.4, 2.8);
  const hollowCenterPt = hasHollow ? trunkCurve.getPointAt(hFracPre) : null;
  const hollowTrunkR = hasHollow
    ? THREE.MathUtils.lerp(rBottom, rTop, Math.pow(hFracPre, 0.88))
    : rBottom;
  // Enterable hollows face cleanly forward (+Z) so the player can orient the oak doorway down a hill trail!
  const hollowYawAngle = isEnterableHollow
    ? 0
    : previewIndex !== undefined
    ? 0.15 + (rand() - 0.5) * 0.65
    : rand() * Math.PI * 2;
  const enterCavityW = isEnterableHollow
    ? Math.min(hollowTrunkR * 0.82, Math.max(0.28, 0.22 * hSizePre * Math.max(0.85, thick)))
    : Math.min(hollowTrunkR * 0.68, 0.14 * hSizePre * Math.max(0.8, thick));
  const enterCavityH = enterCavityW * 1.42;

  // Check if user bound a custom trunk GLB
  if (config.trunkAssetId) {
    const cached = getCachedAssetSync(config.trunkAssetId);
    if (cached) {
      cached.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cached.scene);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        const sY = trunkHeight / Math.max(0.01, size.y);
        const sXZ = sY * thick;
        const norm = new THREE.Matrix4()
          .makeScale(sXZ, sY, sXZ)
          .multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));

        cached.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const geo = mesh.geometry.clone();
          geo.applyMatrix4(norm.clone().multiply(mesh.matrixWorld));
          if (!geo.attributes.normal) geo.computeVertexNormals();
          const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const m = new THREE.Mesh(
            geo,
            rawMat ? rawMat.clone() : createTreeBarkMaterial(config, style, sceneryTextures)
          );
          m.castShadow = true;
          m.receiveShadow = true;
          m.userData.paintPart = 'branches';
          group.add(m);
        });
        return {
          group,
          trunkTopY: trunkHeight,
          trunkCurve,
          branchTips: [trunkTopPt.clone()],
          branchAnchors: [],
          twigAttachments: [],
          hasHollow: false,
          hasRoots: false,
          rootSinkLocal: 0,
        };
      }
    }
  }

  const barkMat = createTreeBarkMaterial(config, style, sceneryTextures);
  const barkParts: THREE.BufferGeometry[] = [];

  // 1. Sculpted gnarled main trunk with root collar flare, helical flutes, organic noise dents & knots/burls
  const rootLobeCount = 4 + Math.floor(rand() * 3);
  const burlT1 = 0.28 + rand() * 0.24;
  const burlA1 = rand() * Math.PI * 2;
  const burlT2 = 0.54 + rand() * 0.24;
  const burlA2 = burlA1 + 1.8 + rand() * 2.2;
  const dentT1 = 0.22 + rand() * 0.5;
  const dentA1 = burlA1 + 2.4;
  const flutePhase = rand() * Math.PI * 2;
  const noisePhase = rand() * Math.PI * 2;
  const twistRate =
    activeBendMode === 'straight'
      ? 0
      : activeBendMode === 'twist'
      ? (species === 'fantasy' ? 5.6 : 3.6) * Math.max(0.45, gnarl + trunkNoise * 0.35) * twistSign
      : (species === 'fantasy' ? 4.2 : 1.7) * (gnarl + trunkNoise * 0.45) * twistSign;

  const hasPronouncedCurve =
    activeBendMode === 'scurve' || activeBendMode === 'twist' || gnarl > 0.2 || trunkNoise > 0.45;
  const trunkGeo = buildTaperedCurveTube({
    curve: trunkCurve,
    tubularSegs: isEnterableHollow
      ? 24
      : isForest
      ? activeBendMode === 'straight'
        ? 6
        : hasPronouncedCurve
        ? 10
        : 8
      : hasPronouncedCurve
      ? 18
      : 13,
    radialSegs: isEnterableHollow
      ? 22
      : isForest
      ? activeBendMode === 'straight'
        ? 5
        : activeBendMode === 'twist' || hasPronouncedCurve
        ? 7
        : 6
      : hasPronouncedCurve
      ? 16
      : 12,
    rStart: rBottom,
    rEnd: isEnterableHollow ? rTop : Math.min(rTop, 0.008),
    uvScaleU: 2.0,
    uvScaleV: 0.72,
    capEnd: true,
    skipQuad:
      isEnterableHollow && hollowCenterPt
        ? (cx, cy, cz) => {
            const dx = cx - hollowCenterPt.x;
            const dy = cy - hollowCenterPt.y;
            const dz = cz - hollowCenterPt.z;
            if (dz <= 0) return false;
            const nx = dx / Math.max(0.08, enterCavityW * 0.94);
            const ny = dy / Math.max(0.08, enterCavityH * 0.94);
            return nx * nx + ny * ny < 1.0;
          }
        : undefined,
    radiusMod: (t, angle) => {
      // Base buttress flare
      const flareT = Math.pow(Math.max(0, 1 - t / 0.34), 2.0);
      const flareWave = 0.55 + 0.45 * Math.cos(angle * rootLobeCount + flutePhase);
      const flare = 1 + flareT * (0.34 + gnarl * 0.28 + trunkNoise * 0.16) * flareWave;

      // Helical gnarly flutes & bark swelling
      const twistedAngle = angle + t * twistRate;
      const fluteBoost = activeBendMode === 'twist' ? 1.45 : 1.0;
      const flute =
        1 +
        (Math.sin(twistedAngle * 5 + flutePhase) * (0.04 + gnarl * 0.12 + trunkNoise * 0.06) +
          Math.cos(twistedAngle * 3 - t * 6.0) * (0.02 + gnarl * 0.08 + trunkNoise * 0.05)) *
          fluteBoost;

      // Multi-frequency organic bark dents, crevices & weathered imperfections from trunkNoise
      let dentNoise = 0;
      if (trunkNoise > 0.01) {
        const roughWave =
          Math.sin(angle * 7 + t * 11.5 + noisePhase) * 0.045 +
          Math.cos(angle * 4 - t * 16.0 + noisePhase * 1.7) * 0.038 +
          Math.sin(angle * 9 + t * 22.0 - noisePhase * 0.8) * 0.022;
        // Localized weathered hollow/dent indentation
        const ddt = (t - dentT1) / 0.11;
        const dda = Math.atan2(Math.sin(angle - dentA1), Math.cos(angle - dentA1)) / 0.58;
        const dd2 = ddt * ddt + dda * dda;
        const localDent = dd2 < 3.2 ? -Math.exp(-dd2 * 1.6) * 0.16 : 0;
        dentNoise = (roughWave + localDent) * trunkNoise;
      }

      // Raised organic wood burls / knots when gnarl or trunkNoise is elevated
      let burl = 0;
      const burlAmt = Math.max(gnarl, trunkNoise * 0.85);
      if (burlAmt > 0.15) {
        const dt1 = (t - burlT1) / 0.095;
        const da1 = Math.atan2(Math.sin(angle - burlA1), Math.cos(angle - burlA1)) / 0.65;
        const d1 = dt1 * dt1 + da1 * da1;
        if (d1 < 3.5) burl += Math.exp(-d1 * 1.4) * burlAmt * 0.36;

        const dt2 = (t - burlT2) / 0.085;
        const da2 = Math.atan2(Math.sin(angle - burlA2), Math.cos(angle - burlA2)) / 0.62;
        const d2 = dt2 * dt2 + da2 * da2;
        if (d2 < 3.5) burl += Math.exp(-d2 * 1.4) * burlAmt * 0.3;
      }

      // Preserve sturdy trunk girth up through the main fork, then taper smoothly into a fine leader tip
      const baseMod = Math.max(0.55, flare * flute + dentNoise + burl);
      if (isEnterableHollow) return baseMod;
      const leaderHold = t < 0.7 ? 1 + t * 0.24 : 1 + 0.7 * 0.24 * Math.max(0, 1 - (t - 0.7) / 0.3);
      return baseMod * leaderHold;
    },
  });
  barkParts.push(trunkGeo);

  // Underground ground-anchor skirt on world terrain trees so steep slopes & distant LODs never expose a floating trunk base
  if (isForest && !isEnterableHollow) {
    const skirtCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -1.25, 0),
      new THREE.Vector3(0, -0.72, 0),
      new THREE.Vector3(0, -0.24, 0),
    ]);
    barkParts.push(
      buildTaperedCurveTube({
        curve: skirtCurve,
        tubularSegs: 2,
        radialSegs: 4,
        rStart: rBottom * 1.48,
        rEnd: rBottom * 1.24,
        uvScaleU: 2.0,
        uvScaleV: 0.72,
        capEnd: false,
      })
    );
  }

  // 2. Separate Major Branches growing OUT and UP (with bidirectional droop & taper-to-point!)
  const branchTips: THREE.Vector3[] = [];
  const branchAnchors: BranchAnchor[] = [];
  const twigAttachments: TwigAttachment[] = [];
  const majorCount = Math.max(
    0,
    Math.min(7, Math.round(config.majorBranchCount ?? (species === 'conifer' ? 0 : 4)))
  );
  const majorLen = config.majorBranchLength ?? 1.45;
  const majorThick = config.majorBranchThickness ?? 0.95;
  const majorTaper = THREE.MathUtils.clamp(
    config.majorBranchTaper ?? (species === 'birch' ? 0.92 : 0.72),
    0,
    1
  );
  const majorSpread = config.majorBranchSpread ?? 0.84;
  const majorUpward = config.majorBranchUpward ?? 0.52;
  // Bidirectional droop: -1 curves/sweeps upward, 0 = neutral center, +1 droops downward
  const majorDroop = THREE.MathUtils.clamp(config.majorBranchDroop ?? 0.0, -1, 1);
  const birchTwigDensity = config.birchTwigDensity ?? 1.2;
  const birchDroop = config.birchBranchDroop ?? 0.32;

  const trunkLength = trunkCurve.getLength();
  const branchBaseAngle = rand() * Math.PI * 2;

  const minBranchY = Math.max(2.0, trunkHeight * 0.54);
  const upperCrownCount = species !== 'conifer' && majorCount > 0 ? 2 : 0;
  const totalBranchCount = majorCount + upperCrownCount;

  for (let b = 0; b < totalBranchCount; b++) {
    const isUpperCrown = b >= majorCount;
    const upperIdx = b - majorCount;
    const startFrac = isUpperCrown
      ? THREE.MathUtils.clamp(0.77 + upperIdx * 0.08 + (rand() - 0.5) * 0.04, 0.74, 0.9)
      : THREE.MathUtils.clamp(
          (species === 'birch' ? 0.58 : 0.6) + (b / Math.max(1, majorCount)) * 0.22 + (rand() - 0.5) * 0.05,
          0.54,
          0.84
        );
    const origin = trunkCurve.getPointAt(startFrac);
    const yaw = isUpperCrown
      ? branchBaseAngle + Math.PI * 0.45 + upperIdx * Math.PI * 0.92 + (rand() - 0.5) * 0.55
      : branchBaseAngle + (b / majorCount) * Math.PI * 2 + (rand() - 0.5) * 0.42;
    const dirX = Math.cos(yaw);
    const dirZ = Math.sin(yaw);

    const upperLenScale = isUpperCrown ? 0.64 - upperIdx * 0.1 : 1.0;
    const len = majorLen * upperLenScale * (0.82 + rand() * 0.36) * (1 - (startFrac - 0.6) * 0.22);
    const outDist = len * THREE.MathUtils.clamp((isUpperCrown ? 0.38 : 0.45) + majorSpread * 0.54, 0.22, 1.38);
    const upDist = len * THREE.MathUtils.clamp((isUpperCrown ? 0.44 : 0.22) + majorUpward * 0.72, -0.25, 1.35);
    // Negative majorDroop lifts tips upward; positive majorDroop arches them downward!
    const effDroop = species === 'birch' ? majorDroop + birchDroop * 0.32 : majorDroop;
    const droopMag = len * effDroop * (isUpperCrown ? 0.45 : 0.78);

    const midBow = (rand() - 0.5) * len * (0.14 + gnarl * 0.26 + trunkNoise * 0.2);
    const sideX = -dirZ;
    const sideZ = dirX;
    const branchKinkY = (rand() - 0.5) * len * 0.22 * (gnarl * 0.5 + trunkNoise * 0.8);

    const trunkRAtAnchor = THREE.MathUtils.lerp(rBottom, Math.min(rTop, 0.014), Math.pow(startFrac, 0.95));
    // Start slightly embedded inside trunk core so junction has zero cracks/seams
    const bp0 = origin.clone().add(new THREE.Vector3(-dirX * trunkRAtAnchor * 0.12, -0.04, -dirZ * trunkRAtAnchor * 0.12));
    const bp1 = origin.clone().add(
      new THREE.Vector3(
        dirX * outDist * 0.38 + sideX * midBow,
        upDist * 0.48 - droopMag * 0.14 + branchKinkY,
        dirZ * outDist * 0.38 + sideZ * midBow
      )
    );
    const bp2 = origin.clone().add(
      new THREE.Vector3(
        dirX * outDist * 0.76 + sideX * midBow * 0.45 - sideX * midBow * 0.35 * trunkNoise,
        upDist * 0.86 - droopMag * 0.46 - branchKinkY * 0.6,
        dirZ * outDist * 0.76 + sideZ * midBow * 0.45 - sideZ * midBow * 0.35 * trunkNoise
      )
    );
    const bp3 = origin.clone().add(
      new THREE.Vector3(dirX * outDist, upDist - droopMag * 1.05, dirZ * outDist)
    );
    bp1.y = Math.max(minBranchY, bp1.y);
    bp2.y = Math.max(minBranchY, bp2.y);
    bp3.y = Math.max(minBranchY, bp3.y);

    const branchCurve = new THREE.CatmullRomCurve3([bp0, bp1, bp2, bp3]);
    const brStart = Math.min(
      trunkRAtAnchor * (isUpperCrown ? 0.72 : 0.78),
      (isUpperCrown ? 0.105 : 0.155) * thick * majorThick
    );
    const endRatio = THREE.MathUtils.lerp(0.86, 0.006, Math.max(majorTaper, isUpperCrown ? 0.88 : 0.78));
    const brEnd = Math.max(0.0018, brStart * endRatio);

    // Match bark texel scale & V-continuity with the trunk where the limb emerges!
    const branchUvU = Math.max(0.55, 2.0 * (brStart / Math.max(0.08, rBottom)));
    const branchUvVOffset = startFrac * trunkLength * 0.72;
    const brPhase = b * 1.7 + noisePhase;

    barkParts.push(
      buildTaperedCurveTube({
        curve: branchCurve,
        tubularSegs: isForest ? 3 : 11,
        radialSegs: isForest ? 4 : 8,
        rStart: brStart,
        rEnd: brEnd,
        uvScaleU: branchUvU,
        uvScaleV: 0.72,
        uvOffsetV: branchUvVOffset,
        capEnd: true,
        // Gentle organic shoulder collar flare + gnarled bark knots & dents along each bough
        radiusMod: (t, angle) => {
          const collar = t < 0.28 ? 1 + Math.pow(1 - t / 0.28, 2.0) * 0.38 : 1.0;
          const bNoise =
            trunkNoise > 0.01 || gnarl > 0.2
              ? 1 +
                (Math.sin(t * 14.0 + angle * 3 + brPhase) * 0.085 +
                  Math.cos(t * 9.0 - angle * 4 + brPhase) * 0.06) *
                  Math.max(trunkNoise, gnarl * 0.6)
              : 1.0;
          return collar * bNoise;
        },
      })
    );

    branchTips.push(bp3.clone());
    branchAnchors.push({
      origin: origin.clone(),
      mid: bp2.clone(),
      tip: bp3.clone(),
      length: len,
      thickness: brStart,
      yaw,
    });

    // Forked fine tapered sub-branches / twigs (inheriting branch taper so twigs can taper to a point too!)
    const subCount =
      species === 'birch'
        ? Math.max(1, Math.round((isForest ? 2.0 : 3.5) * birchTwigDensity))
        : isForest
        ? 0
        : species === 'fantasy'
        ? 2
        : gnarl > 0.35 || majorCount >= 3
        ? 1
        : 0;

    for (let s = 0; s < subCount; s++) {
      const st = THREE.MathUtils.clamp(
        0.42 + (s / Math.max(1, subCount)) * 0.46 + (rand() - 0.5) * 0.1,
        0.32,
        0.88
      );
      const subOrigin = branchCurve.getPointAt(st);
      const subYaw = yaw + (s % 2 === 0 ? 1 : -1) * (0.48 + rand() * 0.55);
      const subLen =
        species === 'birch' ? len * (0.48 + rand() * 0.38) : len * (0.38 + rand() * 0.24);
      const subOut = subLen * (0.68 + rand() * 0.32);
      const subUp = subLen * (species === 'birch' ? 0.28 - birchDroop * 0.42 : 0.38 - effDroop * 0.35);
      const subDroop =
        species === 'birch'
          ? subLen * (0.24 + birchDroop * 0.65 + majorDroop * 0.35)
          : subLen * effDroop * 0.55;

      const sp1 = subOrigin
        .clone()
        .add(
          new THREE.Vector3(
            Math.cos(subYaw) * subOut * 0.52,
            subUp * 0.65 - subDroop * 0.25,
            Math.sin(subYaw) * subOut * 0.52
          )
        );
      const sp2 = subOrigin
        .clone()
        .add(new THREE.Vector3(Math.cos(subYaw) * subOut, subUp - subDroop, Math.sin(subYaw) * subOut));
      sp1.y = Math.max(minBranchY, sp1.y);
      sp2.y = Math.max(minBranchY, sp2.y);

      const subCurve = new THREE.CatmullRomCurve3([subOrigin, sp1, sp2]);
      const srStart = Math.max(0.012, THREE.MathUtils.lerp(brStart, brEnd, Math.pow(st, 0.88)) * 0.66);
      const srEnd = Math.max(0.0016, srStart * THREE.MathUtils.lerp(0.62, 0.01, majorTaper));

      barkParts.push(
        buildTaperedCurveTube({
          curve: subCurve,
          tubularSegs: isForest ? 3 : 6,
          radialSegs: isForest ? 3 : 5,
          rStart: srStart,
          rEnd: srEnd,
          uvScaleU: Math.max(0.45, branchUvU * 0.6),
          uvScaleV: 0.72,
          uvOffsetV: branchUvVOffset + st * len * 0.72,
          capEnd: true,
          radiusMod: (t) => (t < 0.24 ? 1 + Math.pow(1 - t / 0.24, 2.0) * 0.26 : 1.0),
        })
      );

      // Attach birch leaf clusters along the mid-to-tip span of every fine twig
      const tipDir = sp2.clone().sub(sp1).normalize();
      twigAttachments.push({ pos: sp1.clone(), dir: tipDir, scale: 0.85 + rand() * 0.35 });
      twigAttachments.push({ pos: sp2.clone(), dir: tipDir, scale: 0.95 + rand() * 0.4 });
    }

    // Also mount leaf clusters near the main branch tip for Birch
    if (species === 'birch') {
      const bTipDir = bp3.clone().sub(bp2).normalize();
      twigAttachments.push({ pos: bp2.clone(), dir: bTipDir, scale: 1.05 });
      twigAttachments.push({ pos: bp3.clone(), dir: bTipDir, scale: 1.15 });
    }
  }

  // Sort prominent main branches (longest & sturdiest first) for distributed canopy placement
  branchAnchors.sort((a, b) => b.length * b.thickness - a.length * a.thickness);

  // Crown apex twig plume for Birch so the top is airy and full of tapered twigs
  if (species === 'birch') {
    const crownTwigs = Math.max(3, Math.round(4 * birchTwigDensity));
    for (let ct = 0; ct < crownTwigs; ct++) {
      const a = (ct / crownTwigs) * Math.PI * 2 + rand() * 0.5;
      const clen = 0.75 + rand() * 0.65;
      const cOrigin = trunkCurve.getPointAt(0.86 + rand() * 0.13);
      const cp1 = cOrigin
        .clone()
        .add(new THREE.Vector3(Math.cos(a) * clen * 0.45, clen * 0.62, Math.sin(a) * clen * 0.45));
      const cp2 = cOrigin
        .clone()
        .add(
          new THREE.Vector3(
            Math.cos(a) * clen * 0.92,
            clen * (0.85 - birchDroop * 0.45 - majorDroop * 0.35),
            Math.sin(a) * clen * 0.92
          )
        );
      barkParts.push(
        buildTaperedCurveTube({
          curve: new THREE.CatmullRomCurve3([cOrigin, cp1, cp2]),
          tubularSegs: isForest ? 3 : 5,
          radialSegs: isForest ? 3 : 5,
          rStart: Math.max(0.018, rTop * 0.6),
          rEnd: Math.max(0.0018, rTop * THREE.MathUtils.lerp(0.35, 0.008, majorTaper)),
          uvScaleU: 0.65,
          uvScaleV: 0.72,
          uvOffsetV: trunkLength * 0.65,
          capEnd: true,
        })
      );
      const dir = cp2.clone().sub(cp1).normalize();
      twigAttachments.push({ pos: cp1, dir, scale: 0.95 });
      twigAttachments.push({ pos: cp2, dir, scale: 1.1 });
    }
  }

  if (branchTips.length === 0) {
    branchTips.push(trunkTopPt.clone());
  }

  // 3. CURVED GROUND-ENTERING ROOTS (with rootBaseHeight so roots can sit partially underground!)
  const supportsRoots = species === 'oak' || species === 'fantasy' || species === 'custom';
  const hasRoots =
    supportsRoots && shouldTriggerFrequency(config.rootMode, rand(), previewIndex);

  let rootSinkLocal = 0;

  if (hasRoots) {
    const rootCount = Math.max(2, Math.min(10, Math.round(config.rootCount ?? 5)));
    const rootBaseH = THREE.MathUtils.clamp(
      config.rootBaseHeight ?? 0.22,
      -0.45,
      Math.min(1.25, trunkHeight * 0.45)
    );
    const rootReach = Math.max(0.45, config.rootReach ?? 1.45);
    const rootArch = Math.max(0.0, config.rootArchHeight ?? 0.34);
    const rootThick = Math.max(0.35, config.rootThickness ?? 1.0);
    const rootRand = THREE.MathUtils.clamp(config.rootRandomness ?? 0.45, 0, 1);
    const rootStartAngle = rand() * Math.PI * 2;
    let archBottomSum = 0;
    let archTopSum = 0;
    let rootGeomCount = 0;
    const builtRootCurves: { curve: THREE.CatmullRomCurve3; rStart: number; rEnd: number }[] = [];

    for (let r = 0; r < rootCount; r++) {
      const baseAngle = rootStartAngle + (r / rootCount) * Math.PI * 2;
      const angle = baseAngle + (rand() - 0.5) * (1.25 * rootRand);
      const reach = rootReach * (1 + (rand() - 0.5) * 0.72 * rootRand);
      const arch = rootArch * (0.68 + rand() * 0.62 * (0.5 + rootRand));
      const wiggle = (rand() - 0.5) * reach * 0.42 * rootRand;

      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      const sx = -dz;
      const sz = dx;

      // Starts at user-controlled rootBaseHeight (can be low/negative so roots weave partially under soil!)
      const collarY = rootBaseH + (rand() - 0.5) * 0.14 * rootRand;
      const rp0 = new THREE.Vector3(dx * rBottom * 0.22, collarY, dz * rBottom * 0.22);
      const rp1 = new THREE.Vector3(
        dx * (rBottom * 0.75 + reach * 0.38) + sx * wiggle * 0.45,
        collarY * 0.58 + arch * 0.85,
        dz * (rBottom * 0.75 + reach * 0.38) + sz * wiggle * 0.45
      );
      const rp2 = new THREE.Vector3(
        dx * (rBottom * 0.75 + reach * 0.78) + sx * wiggle,
        collarY * 0.18 + arch * 0.26 - 0.04,
        dz * (rBottom * 0.75 + reach * 0.78) + sz * wiggle
      );
      const rp3 = new THREE.Vector3(
        dx * (rBottom * 0.75 + reach) + sx * wiggle * 0.85,
        Math.min(isForest ? -0.95 : -0.52, collarY - (isForest ? 0.85 : 0.6)),
        dz * (rBottom * 0.75 + reach) + sz * wiggle * 0.85
      );

      const rootCurve = new THREE.CatmullRomCurve3([rp0, rp1, rp2, rp3]);
      const rrStart = Math.max(0.06, rBottom * 0.46 * rootThick * (0.85 + rand() * 0.3));
      const rrEnd = Math.max(0.018, rrStart * 0.22);
      builtRootCurves.push({ curve: rootCurve, rStart: rrStart, rEnd: rrEnd });
      const rootUvU = Math.max(0.65, 2.0 * (rrStart / Math.max(0.08, rBottom)));

      // Track the near-trunk curved arch bottom & top so the tree can sink cleanly into the ground
      const archRad = rrStart * 0.86;
      archBottomSum += rp1.y - archRad;
      archTopSum += rp1.y + archRad;
      rootGeomCount++;

      const rtPhase = r * 2.1 + noisePhase;
      barkParts.push(
        buildTaperedCurveTube({
          curve: rootCurve,
          tubularSegs: isForest ? 3 : 11,
          radialSegs: isForest ? 4 : 8,
          rStart: rrStart,
          rEnd: rrEnd,
          uvScaleU: rootUvU,
          uvScaleV: 0.72,
          capEnd: true,
          radiusMod: (t, angle) => {
            const collar = t < 0.26 ? 1 + Math.pow(1 - t / 0.26, 2.0) * 0.34 : 1.0;
            const rNoise =
              trunkNoise > 0.01 || gnarl > 0.2
                ? 1 +
                  (Math.sin(t * 13.0 + angle * 3 + rtPhase) * 0.11 +
                    Math.cos(t * 8.0 - angle * 4 + rtPhase) * 0.07) *
                    Math.max(trunkNoise, gnarl * 0.55)
                : 1.0;
            return collar * rNoise;
          },
        })
      );

      // Occasional secondary root fork on gnarly/random trees (skip in forest LOD to save bark tris)
      if (!isForest && rootRand > 0.45 && rand() < 0.42) {
        const forkStart = rootCurve.getPointAt(0.45);
        const fAngle = angle + (rand() > 0.5 ? 0.52 : -0.52);
        const fReach = reach * 0.48;
        const fp1 = forkStart
          .clone()
          .add(new THREE.Vector3(Math.cos(fAngle) * fReach * 0.55, 0.02, Math.sin(fAngle) * fReach * 0.55));
        const fp2 = forkStart
          .clone()
          .add(new THREE.Vector3(Math.cos(fAngle) * fReach, isForest ? -0.82 : -0.42, Math.sin(fAngle) * fReach));
        barkParts.push(
          buildTaperedCurveTube({
            curve: new THREE.CatmullRomCurve3([forkStart, fp1, fp2]),
            tubularSegs: 5,
            radialSegs: 5,
            rStart: rrStart * 0.52,
            rEnd: 0.015,
            uvScaleU: Math.max(0.5, rootUvU * 0.65),
            uvScaleV: 0.72,
            capEnd: true,
          })
        );
      }
    }

    if (rootGeomCount > 0) {
      const avgArchBottomY = archBottomSum / rootGeomCount;
      const avgArchTopY = archTopSum / rootGeomCount;
      // Sink rooted trees so the bottom part of the roots closest to the trunk sits cleanly
      // below ground (-0.04m), leaving only the top curved backs of the roots showing above!
      const desiredSink = Math.max(0, avgArchBottomY + 0.04);
      const maxSafeSink = Math.max(0, avgArchTopY - 0.14);
      rootSinkLocal = THREE.MathUtils.clamp(Math.min(desiredSink, maxSafeSink), 0, 0.48);
    }
    group.userData._rootCurves = builtRootCurves;
  }

  // Build sculpted decorative owl-hollow bark rim in-place and merge directly into barkParts in forest mode
  // so regular forest trees emit 1 single merged bark mesh instead of splitting hollow rims into extra batches.
  let bakedHollowRimIntoBark = false;
  if (hasHollow && hollowCenterPt && isForest && !isEnterableHollow) {
    const rimGeo = new THREE.TorusGeometry(enterCavityW, enterCavityW * 0.36, 5, 9);
    const rimPos = rimGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < rimPos.count; vi++) {
      const rx = rimPos.getX(vi);
      const ry = rimPos.getY(vi);
      const rz = rimPos.getZ(vi);
      const ang = Math.atan2(ry, rx);
      const knot =
        1 +
        Math.sin(ang * 5 + 0.6) * (0.06 + trunkNoise * 0.08) +
        Math.cos(ang * 3 - 0.9) * (0.05 + gnarl * 0.07);
      rimPos.setXYZ(vi, rx * knot, ry * 1.38 * knot, rz * 0.72);
    }
    rimGeo.computeVertexNormals();
    stitchCoincidentSeamNormals(rimGeo, 0.25);
    rimGeo.rotateY(hollowYawAngle);
    rimGeo.translate(
      hollowCenterPt.x + Math.sin(hollowYawAngle) * hollowTrunkR * 0.84,
      hollowCenterPt.y,
      hollowCenterPt.z + Math.cos(hollowYawAngle) * hollowTrunkR * 0.84
    );
    barkParts.push(rimGeo);
    bakedHollowRimIntoBark = true;
  }

  // Merge all bark geometry (trunk + major branches + twigs + roots) into 1 crisp mesh,
  // preserving the smoothly stitched cylindrical seam normals from each tube!
  const mergedBark = mergeAndOptimizeGeometries(barkParts, {
    computeNormals: false,
    computeBounds: true,
  });
  if (mergedBark) {
    const barkMesh = new THREE.Mesh(mergedBark, barkMat);
    barkMesh.castShadow = true;
    barkMesh.receiveShadow = true;
    barkMesh.userData.paintPart = 'branches';
    group.add(barkMesh);
  }

  // 3b. Optional 3D Velvety Tree Moss Cushions (single merged draw call!)
  const rootCurvesForMoss = (group.userData._rootCurves as
    | { curve: THREE.CatmullRomCurve3; rStart: number; rEnd: number }[]
    | undefined) ?? [];
  delete group.userData._rootCurves;
  const mossMesh = buildTreeMossMesh({
    config,
    treeKey,
    style,
    trunkCurve,
    rBottom,
    rTop,
    branchAnchors,
    rootCurves: rootCurvesForMoss,
    detail,
    previewIndex,
  });
  const hasMoss = Boolean(mossMesh);
  if (mossMesh) {
    group.add(mossMesh);
  }

  // 4. OWL HOLLOW HOLE — decorative knot hollow OR special opt-in meshed enterable Wise Owl Den chamber!
  let hollowChamberSpec: EnterableHollowSpec | undefined;

  if (hasHollow && hollowCenterPt) {
    const centerPt = hollowCenterPt;
    const trunkRHere = hollowTrunkR;
    const hAngle = hollowYawAngle;
    const outX = Math.sin(hAngle);
    const outZ = Math.cos(hAngle);

    const cavityW = enterCavityW;
    const cavityH = enterCavityH;

    const hollowGroup = new THREE.Group();
    hollowGroup.position.set(
      centerPt.x + outX * trunkRHere * (isEnterableHollow ? 0.92 : 0.84),
      centerPt.y,
      centerPt.z + outZ * trunkRHere * (isEnterableHollow ? 0.92 : 0.84)
    );
    hollowGroup.rotation.y = hAngle;

    if (!bakedHollowRimIntoBark) {
      // Bulbous, gnarled, wobbly knot-frame collar around the big hollow entrance
      const rimThicknessMult = THREE.MathUtils.clamp(config.hollowRimThickness ?? 0.75, 0.25, 1.8);
      const rimGeo = new THREE.TorusGeometry(
        cavityW * (isEnterableHollow ? 1.04 : 1.0),
        cavityW * (isEnterableHollow ? 0.34 : 0.32) * rimThicknessMult,
        isForest ? 5 : isEnterableHollow ? 16 : 9,
        isForest ? 9 : isEnterableHollow ? 32 : 18
      );
      // Sculpt organic bulbous gnarly knot waves & burl lobes around the doorway arch lip!
      const rimPos = rimGeo.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < rimPos.count; vi++) {
        const rx = rimPos.getX(vi);
        const ry = rimPos.getY(vi);
        const rz = rimPos.getZ(vi);
        const ang = Math.atan2(ry, rx);
        const knot =
          1 +
          Math.sin(ang * 5 + 0.6) * (0.09 + trunkNoise * 0.11) +
          Math.cos(ang * 3 - 0.9) * (0.08 + gnarl * 0.1) +
          Math.sin(ang * 7 + 1.4) * (isEnterableHollow ? 0.055 : 0.02);
        const burlBulge = isEnterableHollow
          ? 1 + Math.max(0, Math.sin(ang * 2 + 0.4)) * 0.14
          : 1;
        rimPos.setXYZ(
          vi,
          rx * knot * burlBulge,
          ry * 1.38 * knot,
          rz * (isEnterableHollow ? 1.34 * burlBulge : 0.72)
        );
      }
      rimGeo.computeVertexNormals();
      stitchCoincidentSeamNormals(rimGeo, 0.25);
      const rimMesh = new THREE.Mesh(rimGeo, barkMat);
      rimMesh.castShadow = !isForest;
      rimMesh.receiveShadow = true;
      rimMesh.userData.paintPart = 'branches';
      hollowGroup.add(rimMesh);
    }

    if (isEnterableHollow) {
      // SPECIAL OPT-IN ENTERABLE SQUIRREL / OWL TREE HOME CHAMBER:
      // 1) Carved hollow wooden interior vault (inward-facing sphere with front doorway cleanly cut open!)
      const chamberR = Math.max(trunkRHere * 0.86, cavityW * 1.28);
      const chamberSy = Math.max(1.12, (cavityH * 1.38) / Math.max(0.2, chamberR));
      const chamberGeo = new THREE.SphereGeometry(chamberR, 24, 16);
      chamberGeo.scale(0.95, chamberSy, 0.95);

      // Cut out front doorway triangles from the interior vault so there is zero wall blocking entry
      const cPos = chamberGeo.attributes.position as THREE.BufferAttribute;
      const cIdx = chamberGeo.index;
      if (cIdx) {
        const kept: number[] = [];
        for (let k = 0; k < cIdx.count; k += 3) {
          const ia = cIdx.getX(k);
          const ib = cIdx.getX(k + 1);
          const ic = cIdx.getX(k + 2);
          const mx = (cPos.getX(ia) + cPos.getX(ib) + cPos.getX(ic)) / 3;
          const my = (cPos.getY(ia) + cPos.getY(ib) + cPos.getY(ic)) / 3;
          const mz = (cPos.getZ(ia) + cPos.getZ(ib) + cPos.getZ(ic)) / 3;
          if (mz > chamberR * 0.2) {
            const ex = mx / Math.max(0.08, cavityW * 0.98);
            const ey = my / Math.max(0.08, cavityH * 0.98);
            if (ex * ex + ey * ey < 1.0) continue;
          }
          kept.push(ia, ib, ic);
        }
        chamberGeo.setIndex(kept);
      }

      const chamberMat = new THREE.MeshStandardMaterial({
        color: '#4F321E',
        roughness: 0.94,
        metalness: 0.0,
        side: THREE.BackSide,
      });
      const chamberMesh = new THREE.Mesh(chamberGeo, chamberMat);
      chamberMesh.position.set(centerPt.x, centerPt.y, centerPt.z);
      chamberMesh.receiveShadow = true;
      chamberMesh.userData.noVertexPaint = true;
      group.add(chamberMesh);

      // 2) Walkable carved hollow wooden floor slab recessed a little BELOW the knot hole base!
      const floorY = centerPt.y - cavityH * 1.04;
      const floorGeo = new THREE.CylinderGeometry(chamberR * 0.92, chamberR * 0.96, 0.14, 20);
      const floorMat = new THREE.MeshStandardMaterial({
        color: '#6B472B',
        roughness: 0.9,
        metalness: 0.0,
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.position.set(centerPt.x, floorY - 0.07, centerPt.z);
      floorMesh.receiveShadow = true;
      floorMesh.userData.isWalkableFloor = true;
      floorMesh.userData.isHollowTreeFloor = true;
      floorMesh.userData.noVertexPaint = true;
      group.add(floorMesh);

      // Entry threshold sill at the hole base + tiny inner wooden step down onto the recessed floor
      const sillGeo = new THREE.CylinderGeometry(cavityW * 0.84, cavityW * 0.94, 0.12, 12);
      sillGeo.scale(1.12, 1.0, 0.65);
      const sillMesh = new THREE.Mesh(sillGeo, barkMat);
      sillMesh.position.set(0, -cavityH * 0.82, cavityW * 0.18);
      sillMesh.receiveShadow = true;
      sillMesh.userData.paintPart = 'branches';
      hollowGroup.add(sillMesh);

      const innerStep = new THREE.Mesh(
        new THREE.BoxGeometry(cavityW * 0.95, 0.1, cavityW * 0.42),
        floorMat
      );
      innerStep.position.set(centerPt.x, floorY + 0.05, centerPt.z + chamberR * 0.56);
      innerStep.receiveShadow = true;
      innerStep.userData.noVertexPaint = true;
      group.add(innerStep);

      // 3) Quaintly decorated squirrel/owl home interior!
      const decorScale = Math.max(0.45, chamberR * 0.85);
      const homeDecor = new THREE.Group();
      homeDecor.position.set(centerPt.x, floorY, centerPt.z);
      homeDecor.userData.noVertexPaint = true;

      // Cozy woven round rag rug in the center
      const rugColors = ['#B55239', '#E6D3B1', '#4E7A44'];
      rugColors.forEach((hex, rIdx) => {
        const rugRing = new THREE.Mesh(
          new THREE.CylinderGeometry(
            decorScale * (0.58 - rIdx * 0.16),
            decorScale * (0.59 - rIdx * 0.16),
            0.018,
            18
          ),
          new THREE.MeshStandardMaterial({ color: hex, roughness: 0.96 })
        );
        rugRing.position.set(0, 0.009 + rIdx * 0.003, decorScale * 0.06);
        rugRing.receiveShadow = true;
        homeDecor.add(rugRing);
      });

      // Cozy mossy nest-bed nook tucked on the left-back curve
      const bedGroup = new THREE.Group();
      bedGroup.position.set(-decorScale * 0.46, 0, -decorScale * 0.24);
      bedGroup.rotation.y = 0.42;
      const bedFrame = new THREE.Mesh(
        new THREE.TorusGeometry(decorScale * 0.28, decorScale * 0.075, 8, 16),
        new THREE.MeshStandardMaterial({ color: '#5D7A36', roughness: 0.95 })
      );
      bedFrame.rotation.x = Math.PI / 2;
      bedFrame.position.y = decorScale * 0.075;
      const bedMattress = new THREE.Mesh(
        new THREE.CylinderGeometry(decorScale * 0.26, decorScale * 0.27, decorScale * 0.09, 14),
        new THREE.MeshStandardMaterial({ color: '#D4A857', roughness: 0.92 })
      );
      bedMattress.position.y = decorScale * 0.055;
      const quilt = new THREE.Mesh(
        new THREE.BoxGeometry(decorScale * 0.34, decorScale * 0.05, decorScale * 0.28),
        new THREE.MeshStandardMaterial({ color: '#C2543E', roughness: 0.9 })
      );
      quilt.position.set(decorScale * 0.02, decorScale * 0.11, decorScale * 0.04);
      const pillow = new THREE.Mesh(
        new THREE.BoxGeometry(decorScale * 0.2, decorScale * 0.07, decorScale * 0.12),
        new THREE.MeshStandardMaterial({ color: '#F2E7D2', roughness: 0.88 })
      );
      pillow.position.set(-decorScale * 0.02, decorScale * 0.13, -decorScale * 0.12);
      pillow.rotation.x = 0.22;
      bedGroup.add(bedFrame, bedMattress, quilt, pillow);
      homeDecor.add(bedGroup);

      // Tiny wooden stump table on the right-center with teacup, acorn bowl & warm glowing lantern
      const tableGroup = new THREE.Group();
      tableGroup.position.set(decorScale * 0.42, 0, -decorScale * 0.14);
      const stumpBase = new THREE.Mesh(
        new THREE.CylinderGeometry(decorScale * 0.14, decorScale * 0.18, decorScale * 0.28, 10),
        new THREE.MeshStandardMaterial({ color: '#6A4426', roughness: 0.92 })
      );
      stumpBase.position.y = decorScale * 0.14;
      const tableTop = new THREE.Mesh(
        new THREE.CylinderGeometry(decorScale * 0.26, decorScale * 0.25, decorScale * 0.045, 14),
        new THREE.MeshStandardMaterial({ color: '#9E6E42', roughness: 0.85 })
      );
      tableTop.position.y = decorScale * 0.29;
      // Miniature teacup
      const teacup = new THREE.Mesh(
        new THREE.CylinderGeometry(decorScale * 0.04, decorScale * 0.03, decorScale * 0.05, 8),
        new THREE.MeshStandardMaterial({ color: '#EFE5D1', roughness: 0.4 })
      );
      teacup.position.set(-decorScale * 0.09, decorScale * 0.34, decorScale * 0.05);
      // Tiny bowl of acorns
      const acornBowl = new THREE.Mesh(
        new THREE.CylinderGeometry(decorScale * 0.07, decorScale * 0.045, decorScale * 0.04, 10),
        new THREE.MeshStandardMaterial({ color: '#7D4E2B', roughness: 0.85 })
      );
      acornBowl.position.set(decorScale * 0.08, decorScale * 0.33, decorScale * 0.06);
      // Warm glowing brass & glass table lantern
      const lanternGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(decorScale * 0.055, decorScale * 0.05, decorScale * 0.11, 8),
        new THREE.MeshStandardMaterial({
          color: '#FFF1B8',
          emissive: new THREE.Color('#FFAE38'),
          emissiveIntensity: 2.4,
          roughness: 0.25,
        })
      );
      lanternGlass.position.set(0, decorScale * 0.37, -decorScale * 0.07);
      const lanternCap = new THREE.Mesh(
        new THREE.ConeGeometry(decorScale * 0.075, decorScale * 0.05, 8),
        new THREE.MeshStandardMaterial({ color: '#4A3A28', roughness: 0.55, metalness: 0.5 })
      );
      lanternCap.position.set(0, decorScale * 0.45, -decorScale * 0.07);
      tableGroup.add(stumpBase, tableTop, teacup, acornBowl, lanternGlass, lanternCap);
      homeDecor.add(tableGroup);

      // Curved wooden wall shelf on the back inner wall with miniature books & honey jars
      const shelfGroup = new THREE.Group();
      shelfGroup.position.set(0, decorScale * 0.56, -decorScale * 0.62);
      const shelfPlank = new THREE.Mesh(
        new THREE.BoxGeometry(decorScale * 0.68, decorScale * 0.045, decorScale * 0.16),
        new THREE.MeshStandardMaterial({ color: '#8C5B33', roughness: 0.88 })
      );
      shelfGroup.add(shelfPlank);
      const bookColors = ['#8F342A', '#2F5E4E', '#C48A32'];
      bookColors.forEach((bHex, bIdx) => {
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(decorScale * 0.045, decorScale * (0.14 + (bIdx % 2) * 0.03), decorScale * 0.11),
          new THREE.MeshStandardMaterial({ color: bHex, roughness: 0.82 })
        );
        book.position.set(-decorScale * 0.22 + bIdx * decorScale * 0.052, decorScale * 0.095, 0);
        shelfGroup.add(book);
      });
      const honeyJar = new THREE.Mesh(
        new THREE.CylinderGeometry(decorScale * 0.045, decorScale * 0.05, decorScale * 0.11, 8),
        new THREE.MeshStandardMaterial({
          color: '#E69F2E',
          emissive: new THREE.Color('#A86210'),
          emissiveIntensity: 0.35,
          roughness: 0.22,
        })
      );
      honeyJar.position.set(decorScale * 0.18, decorScale * 0.078, 0);
      shelfGroup.add(honeyJar);
      homeDecor.add(shelfGroup);

      // Cozy inner owl/squirrel perch limb spanning across the upper rear of the hollow chamber
      const perchGeo = new THREE.CylinderGeometry(
        Math.max(0.035, cavityW * 0.085),
        Math.max(0.045, cavityW * 0.105),
        chamberR * 1.48,
        8
      );
      perchGeo.rotateZ(Math.PI * 0.48);
      const perchMesh = new THREE.Mesh(perchGeo, barkMat);
      perchMesh.position.set(0, cavityH * 0.85, -chamberR * 0.38);
      perchMesh.userData.paintPart = 'branches';
      homeDecor.add(perchMesh);

      group.add(homeDecor);

      hollowChamberSpec = {
        centerX: centerPt.x,
        centerY: centerPt.y,
        centerZ: centerPt.z,
        floorY,
        ceilingY: centerPt.y + chamberR * chamberSy * 0.9,
        chamberRadius: chamberR,
        doorHalfW: cavityW,
        doorHalfH: cavityH,
        doorYaw: hAngle,
        trunkRadius: Math.max(rBottom, trunkRHere),
      };
    } else {
      // Standard lightweight decorative owl hollow for regular forest trees
      const innerGeo = new THREE.SphereGeometry(cavityW * 0.92, isForest ? 6 : 12, isForest ? 4 : 10);
      innerGeo.scale(0.95, 1.32, 0.38);
      const innerMat = new THREE.MeshStandardMaterial({
        color: '#120B07',
        roughness: 0.98,
        metalness: 0,
      });
      const innerMesh = new THREE.Mesh(innerGeo, innerMat);
      innerMesh.position.z = -cavityW * 0.12;
      innerMesh.userData.noVertexPaint = true;
      hollowGroup.add(innerMesh);

      // Subtle warm golden owl eyes glimmering inside Fantasy hollows for extra charm!
      if (species === 'fantasy') {
        const eyeMat = new THREE.MeshBasicMaterial({ color: '#FFE58A' });
        const eyeGeo = new THREE.SphereGeometry(cavityW * 0.12, 6, 6);
        const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
        const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
        eyeL.userData.noVertexPaint = true;
        eyeR.userData.noVertexPaint = true;
        eyeL.position.set(-cavityW * 0.26, cavityH * 0.06, cavityW * 0.12);
        eyeR.position.set(cavityW * 0.26, cavityH * 0.06, cavityW * 0.12);
        hollowGroup.add(eyeL, eyeR);
      }
    }

    group.add(hollowGroup);
  }

  return {
    group,
    trunkTopY: trunkHeight,
    trunkCurve,
    branchTips,
    branchAnchors,
    twigAttachments,
    hasHollow,
    hasRoots,
    hasMoss,
    rootSinkLocal,
    hollowChamberSpec,
  };
}
