import * as THREE from 'three';
import type {
  CharacterWardrobe,
  GarmentMaterialKind,
  GarmentSlot,
  GarmentTailoringSpec,
  WardrobeSlotEntry,
} from '../../types/clothing';
import {
  GARMENT_MATERIAL_FINISHES,
  resolveTailoringSpec,
} from './clothingCatalog';
import { disposeObject3D } from '../islandScene';

export interface GarmentSlotDiagnostics {
  slot: GarmentSlot;
  kind: string;
  vertexCount: number;
  triangleCount: number;
  minSignedClearance: number;
  pushedVertices: number;
}

export interface CharacterMakerWardrobeHandle {
  group: THREE.Group;
  mountedNodes: THREE.Object3D[];
  diagnostics: GarmentSlotDiagnostics[];
  reconform: () => GarmentSlotDiagnostics[];
  dispose: () => void;
}

interface BodySurfaceData {
  bodyMesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  bindMatrix: THREE.Matrix4;
  bindMatrixInverse: THREE.Matrix4;
  positions: Float32Array;
  smoothNormals: Float32Array;
  skinIndices: Uint16Array;
  skinWeights: Float32Array;
  vertexCount: number;
  triIndices: Uint32Array;
  triCount: number;
  boneIndexByName: Map<string, number>;
  boneBindPos: Map<string, THREE.Vector3>;
  charHeight: number;
  charScale: number;
  /** Spatial hash grid of body vertices for fast O(1) surface contact verification */
  gridCellSize: number;
  spatialGrid: Map<string, number[]>;
  /** Connected-shell classification per vertex: 0=torso, 1=leftArm, 2=rightArm, 3=leftLeg, 4=rightLeg */
  vertexShellRole: Uint8Array;
}

interface ClippedVertex {
  px: number;
  py: number;
  pz: number;
  nx: number;
  ny: number;
  nz: number;
  si0: number;
  si1: number;
  si2: number;
  si3: number;
  sw0: number;
  sw1: number;
  sw2: number;
  sw3: number;
  /** Bitmask of boundary constraints this vertex lies on */
  boundaryMask: number;
}

interface BoundaryEdge {
  a: ClippedVertex;
  b: ClippedVertex;
  constraintIdx: number;
}

type ClipConstraintFn = (v: ClippedVertex) => number;

const _tmpMat = new THREE.Matrix4();

function cellKey(cx: number, cy: number, cz: number): string {
  return `${cx},${cy},${cz}`;
}

function tagAsWardrobe(obj: THREE.Object3D, slot: GarmentSlot, kind: string): void {
  obj.userData.isWardrobeGarment = true;
  obj.userData.noVertexPaint = true;
  obj.userData.garmentSlot = slot;
  obj.userData.garmentKind = kind;
  obj.traverse((child) => {
    child.userData.isWardrobeGarment = true;
    child.userData.noVertexPaint = true;
    child.userData.garmentSlot = slot;
    child.userData.garmentKind = kind;
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.frustumCulled = false;
    }
  });
}

function createConformingMaterial(
  colorHex: string,
  materialKind: GarmentMaterialKind,
  options?: { doubleSide?: boolean; roughnessDelta?: number }
): THREE.MeshStandardMaterial {
  const finish = GARMENT_MATERIAL_FINISHES[materialKind] ?? GARMENT_MATERIAL_FINISHES.cotton;
  const safeHex = /^#[0-9a-fA-F]{6}$/.test(colorHex) ? colorHex : '#4F7CAC';
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(safeHex),
    roughness: THREE.MathUtils.clamp(finish.roughness + (options?.roughnessDelta ?? 0), 0.14, 0.98),
    metalness: finish.metalness,
    side: options?.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  return mat;
}

/**
 * Computes weld-averaged smooth outward vertex normals for any BufferGeometry so
 * offsetting Marching Cubes or SDF surfaces never cracks along non-indexed seams.
 */
function computeWeldSmoothedNormals(
  posAttr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  triIndices: Uint32Array
): Float32Array {
  const vCount = posAttr.count;
  const accum = new Float32Array(vCount * 3);
  const weldMap = new Map<string, number[]>();
  const quant = 1600; // ~0.6mm spatial weld tolerance

  for (let i = 0; i < vCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const key = `${Math.round(x * quant)},${Math.round(y * quant)},${Math.round(z * quant)}`;
    let list = weldMap.get(key);
    if (!list) {
      list = [];
      weldMap.set(key, list);
    }
    list.push(i);
  }

  for (let t = 0; t < triIndices.length; t += 3) {
    const i0 = triIndices[t];
    const i1 = triIndices[t + 1];
    const i2 = triIndices[t + 2];
    const ax = posAttr.getX(i0);
    const ay = posAttr.getY(i0);
    const az = posAttr.getZ(i0);
    const bx = posAttr.getX(i1) - ax;
    const by = posAttr.getY(i1) - ay;
    const bz = posAttr.getZ(i1) - az;
    const cx = posAttr.getX(i2) - ax;
    const cy = posAttr.getY(i2) - ay;
    const cz = posAttr.getZ(i2) - az;

    const nx = by * cz - bz * cy;
    const ny = bz * cx - bx * cz;
    const nz = bx * cy - by * cx;

    accum[i0 * 3] += nx;
    accum[i0 * 3 + 1] += ny;
    accum[i0 * 3 + 2] += nz;
    accum[i1 * 3] += nx;
    accum[i1 * 3 + 1] += ny;
    accum[i1 * 3 + 2] += nz;
    accum[i2 * 3] += nx;
    accum[i2 * 3 + 1] += ny;
    accum[i2 * 3 + 2] += nz;
  }

  // Sum across coincident welded vertices so seams share an identical outward normal
  const out = new Float32Array(vCount * 3);
  for (const list of weldMap.values()) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let k = 0; k < list.length; k++) {
      const idx = list[k] * 3;
      sx += accum[idx];
      sy += accum[idx + 1];
      sz += accum[idx + 2];
    }
    const len = Math.hypot(sx, sy, sz);
    const inv = len > 1e-8 ? 1 / len : 0;
    const ux = len > 1e-8 ? sx * inv : 0;
    const uy = len > 1e-8 ? sy * inv : 1;
    const uz = len > 1e-8 ? sz * inv : 0;
    for (let k = 0; k < list.length; k++) {
      const idx = list[k] * 3;
      out[idx] = ux;
      out[idx + 1] = uy;
      out[idx + 2] = uz;
    }
  }

  // One gentle neighbor smoothing pass to eliminate micro-ridges before cloth extrusion
  const smoothed = new Float32Array(vCount * 3);
  smoothed.set(out);
  for (let t = 0; t < triIndices.length; t += 3) {
    const i0 = triIndices[t] * 3;
    const i1 = triIndices[t + 1] * 3;
    const i2 = triIndices[t + 2] * 3;
    const mx = out[i0] + out[i1] + out[i2];
    const my = out[i0 + 1] + out[i1 + 1] + out[i2 + 1];
    const mz = out[i0 + 2] + out[i1 + 2] + out[i2 + 2];
    smoothed[i0] += mx * 0.22;
    smoothed[i0 + 1] += my * 0.22;
    smoothed[i0 + 2] += mz * 0.22;
    smoothed[i1] += mx * 0.22;
    smoothed[i1 + 1] += my * 0.22;
    smoothed[i1 + 2] += mz * 0.22;
    smoothed[i2] += mx * 0.22;
    smoothed[i2 + 1] += my * 0.22;
    smoothed[i2 + 2] += mz * 0.22;
  }

  for (const list of weldMap.values()) {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let k = 0; k < list.length; k++) {
      const idx = list[k] * 3;
      sx += smoothed[idx];
      sy += smoothed[idx + 1];
      sz += smoothed[idx + 2];
    }
    const len = Math.hypot(sx, sy, sz);
    const inv = len > 1e-8 ? 1 / len : 0;
    const ux = len > 1e-8 ? sx * inv : 0;
    const uy = len > 1e-8 ? sy * inv : 1;
    const uz = len > 1e-8 ? sz * inv : 0;
    for (let k = 0; k < list.length; k++) {
      const idx = list[k] * 3;
      out[idx] = ux;
      out[idx + 1] = uy;
      out[idx + 2] = uz;
    }
  }

  return out;
}

function getTriangleIndices(geo: THREE.BufferGeometry): Uint32Array {
  const index = geo.getIndex();
  if (index) {
    const out = new Uint32Array(index.count);
    for (let i = 0; i < index.count; i++) {
      out[i] = index.getX(i);
    }
    return out;
  }
  const count = geo.attributes.position.count;
  const out = new Uint32Array(count);
  for (let i = 0; i < count; i++) out[i] = i;
  return out;
}

function extractBodySurfaceData(root: THREE.Object3D): BodySurfaceData | null {
  let bodyMesh: THREE.SkinnedMesh | null = null;
  const named = root.getObjectByName('OrganicBodyMesh');
  if (named instanceof THREE.SkinnedMesh && named.skeleton) {
    bodyMesh = named;
  } else {
    root.traverse((obj) => {
      if (bodyMesh) return;
      if (
        obj instanceof THREE.SkinnedMesh &&
        obj.skeleton &&
        !obj.userData?.isWardrobeGarment &&
        !/handpalm/i.test(obj.name)
      ) {
        bodyMesh = obj;
      }
    });
  }
  if (!bodyMesh || !bodyMesh.skeleton) return null;

  const geo = bodyMesh.geometry;
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const skinIdxAttr = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const skinWtAttr = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  if (!posAttr || !skinIdxAttr || !skinWtAttr) return null;

  const vertexCount = posAttr.count;
  const positions = new Float32Array(vertexCount * 3);
  const skinIndices = new Uint16Array(vertexCount * 4);
  const skinWeights = new Float32Array(vertexCount * 4);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < vertexCount; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    skinIndices[i * 4] = skinIdxAttr.getX(i);
    skinIndices[i * 4 + 1] = skinIdxAttr.getY(i);
    skinIndices[i * 4 + 2] = skinIdxAttr.getZ(i);
    skinIndices[i * 4 + 3] = skinIdxAttr.getW(i);

    skinWeights[i * 4] = skinWtAttr.getX(i);
    skinWeights[i * 4 + 1] = skinWtAttr.getY(i);
    skinWeights[i * 4 + 2] = skinWtAttr.getZ(i);
    skinWeights[i * 4 + 3] = skinWtAttr.getW(i);
  }

  const triIndices = getTriangleIndices(geo);
  const smoothNormals = computeWeldSmoothedNormals(posAttr, triIndices);

  const skeleton = bodyMesh.skeleton;
  const bindMatrix = bodyMesh.bindMatrix.clone();
  const bindMatrixInverse = bodyMesh.bindMatrixInverse.clone();

  const boneIndexByName = new Map<string, number>();
  const boneBindPos = new Map<string, THREE.Vector3>();
  for (let i = 0; i < skeleton.bones.length; i++) {
    const b = skeleton.bones[i];
    const inv = skeleton.boneInverses[i];
    boneIndexByName.set(b.name, i);
    if (inv) {
      // Exact bind-pose bone origin in OrganicBodyMesh geometry space (immune to active animation pose!)
      _tmpMat.copy(inv).invert().premultiply(bindMatrixInverse);
      const p = new THREE.Vector3().setFromMatrixPosition(_tmpMat);
      boneBindPos.set(b.name, p);
    } else {
      boneBindPos.set(b.name, new THREE.Vector3());
    }
  }

  const charHeight = Math.max(0.6, maxY - minY);
  const charScale = THREE.MathUtils.clamp(charHeight / 1.75, 0.45, 2.2);

  // Build spatial hash grid for fast surface-contact checks & skin-weight transfers
  const gridCellSize = Math.max(0.032, 0.042 * charScale);
  const invCell = 1 / gridCellSize;
  const spatialGrid = new Map<string, number[]>();
  for (let i = 0; i < vertexCount; i++) {
    const cx = Math.floor(positions[i * 3] * invCell);
    const cy = Math.floor(positions[i * 3 + 1] * invCell);
    const cz = Math.floor(positions[i * 3 + 2] * invCell);
    const k = cellKey(cx, cy, cz);
    let bucket = spatialGrid.get(k);
    if (!bucket) {
      bucket = [];
      spatialGrid.set(k, bucket);
    }
    bucket.push(i);
  }

  // Classify connected shells (OrganicBodyMesh has separate watertight torso, arm, and leg shells)
  // so shirts never extrude buried upper-leg hip caps!
  const vertexShellRole = new Uint8Array(vertexCount);
  {
    const adj: number[][] = Array.from({ length: vertexCount }, () => []);
    for (let t = 0; t < triIndices.length; t += 3) {
      const a = triIndices[t];
      const b = triIndices[t + 1];
      const c = triIndices[t + 2];
      adj[a].push(b, c);
      adj[b].push(a, c);
      adj[c].push(a, b);
    }
    const lArmSet = new Set<number>();
    const rArmSet = new Set<number>();
    const lLegSet = new Set<number>();
    const rLegSet = new Set<number>();
    for (const n of ['LeftUpperArm', 'LeftLowerArm', 'LeftHand']) {
      const bi = boneIndexByName.get(n);
      if (bi !== undefined) lArmSet.add(bi);
    }
    for (const n of ['RightUpperArm', 'RightLowerArm', 'RightHand']) {
      const bi = boneIndexByName.get(n);
      if (bi !== undefined) rArmSet.add(bi);
    }
    for (const n of ['LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot']) {
      const bi = boneIndexByName.get(n);
      if (bi !== undefined) lLegSet.add(bi);
    }
    for (const n of ['RightUpperLeg', 'RightLowerLeg', 'RightFoot']) {
      const bi = boneIndexByName.get(n);
      if (bi !== undefined) rLegSet.add(bi);
    }

    const vis = new Uint8Array(vertexCount);
    const comps: number[][] = [];
    for (let i = 0; i < vertexCount; i++) {
      if (vis[i]) continue;
      const comp: number[] = [];
      const stack = [i];
      vis[i] = 1;
      while (stack.length > 0) {
        const u = stack.pop()!;
        comp.push(u);
        const nb = adj[u];
        for (let k = 0; k < nb.length; k++) {
          const v = nb[k];
          if (!vis[v]) {
            vis[v] = 1;
            stack.push(v);
          }
        }
      }
      comps.push(comp);
    }

    // Only classify limb sub-shells when OrganicBodyMesh actually has multiple substantial shells
    const substantialComps = comps.filter((c) => c.length >= 25);
    if (substantialComps.length > 1) {
      for (const comp of substantialComps) {
        let wLA = 0, wRA = 0, wLL = 0, wRL = 0;
        for (let k = 0; k < comp.length; k++) {
          const b4 = comp[k] * 4;
          for (let j = 0; j < 4; j++) {
            const bi = skinIndices[b4 + j];
            const bw = skinWeights[b4 + j];
            if (lArmSet.has(bi)) wLA += bw;
            else if (rArmSet.has(bi)) wRA += bw;
            else if (lLegSet.has(bi)) wLL += bw;
            else if (rLegSet.has(bi)) wRL += bw;
          }
        }
        const inv = 1 / comp.length;
        let role = 0;
        if (wLL * inv > 0.55) role = 3;
        else if (wRL * inv > 0.55) role = 4;
        else if (wLA * inv > 0.55) role = 1;
        else if (wRA * inv > 0.55) role = 2;
        if (role !== 0) {
          for (let k = 0; k < comp.length; k++) vertexShellRole[comp[k]] = role;
        }
      }
    }
  }

  return {
    bodyMesh,
    skeleton,
    bindMatrix,
    bindMatrixInverse,
    positions,
    smoothNormals,
    skinIndices,
    skinWeights,
    vertexCount,
    triIndices,
    triCount: Math.floor(triIndices.length / 3),
    boneIndexByName,
    boneBindPos,
    charHeight,
    charScale,
    gridCellSize,
    spatialGrid,
    vertexShellRole,
  };
}

function getBoneWeightForVertex(
  body: BodySurfaceData,
  vIdx: number,
  boneSet: Set<number>
): number {
  const b4 = vIdx * 4;
  let w = 0;
  if (boneSet.has(body.skinIndices[b4])) w += body.skinWeights[b4];
  if (boneSet.has(body.skinIndices[b4 + 1])) w += body.skinWeights[b4 + 1];
  if (boneSet.has(body.skinIndices[b4 + 2])) w += body.skinWeights[b4 + 2];
  if (boneSet.has(body.skinIndices[b4 + 3])) w += body.skinWeights[b4 + 3];
  return w;
}

function getBoneWeightForClipped(v: ClippedVertex, boneSet: Set<number>): number {
  let w = 0;
  if (boneSet.has(v.si0)) w += v.sw0;
  if (boneSet.has(v.si1)) w += v.sw1;
  if (boneSet.has(v.si2)) w += v.sw2;
  if (boneSet.has(v.si3)) w += v.sw3;
  return w;
}

function makeBoneSet(body: BodySurfaceData, names: string[]): Set<number> {
  const s = new Set<number>();
  for (const n of names) {
    const idx = body.boneIndexByName.get(n);
    if (idx !== undefined) s.add(idx);
  }
  return s;
}

/**
 * Interpolates two ClippedVertices at parameter t in [0, 1], cleanly merging skin weights
 * (top-4 normalized) so cut-edge vertices deform identically to the underlying body mesh.
 */
function lerpClippedVertex(
  a: ClippedVertex,
  b: ClippedVertex,
  t: number,
  constraintBit: number
): ClippedVertex {
  const u = 1 - t;
  const nx = a.nx * u + b.nx * t;
  const ny = a.ny * u + b.ny * t;
  const nz = a.nz * u + b.nz * t;
  const nLen = Math.hypot(nx, ny, nz);
  const nInv = nLen > 1e-8 ? 1 / nLen : 1;

  // Merge up to 8 bone influences down to top 4 normalized
  const pairs: [number, number][] = [];
  const addW = (bi: number, bw: number) => {
    if (bw <= 1e-6) return;
    for (let i = 0; i < pairs.length; i++) {
      if (pairs[i][0] === bi) {
        pairs[i][1] += bw;
        return;
      }
    }
    pairs.push([bi, bw]);
  };
  addW(a.si0, a.sw0 * u);
  addW(a.si1, a.sw1 * u);
  addW(a.si2, a.sw2 * u);
  addW(a.si3, a.sw3 * u);
  addW(b.si0, b.sw0 * t);
  addW(b.si1, b.sw1 * t);
  addW(b.si2, b.sw2 * t);
  addW(b.si3, b.sw3 * t);
  pairs.sort((p1, p2) => p2[1] - p1[1]);
  const top = pairs.slice(0, 4);
  let sumW = 0;
  for (let i = 0; i < top.length; i++) sumW += top[i][1];
  const invW = sumW > 1e-6 ? 1 / sumW : 1;

  return {
    px: a.px * u + b.px * t,
    py: a.py * u + b.py * t,
    pz: a.pz * u + b.pz * t,
    nx: nx * nInv,
    ny: ny * nInv,
    nz: nz * nInv,
    si0: top[0]?.[0] ?? a.si0,
    si1: top[1]?.[0] ?? 0,
    si2: top[2]?.[0] ?? 0,
    si3: top[3]?.[0] ?? 0,
    sw0: top[0] ? top[0][1] * invW : 1,
    sw1: top[1] ? top[1][1] * invW : 0,
    sw2: top[2] ? top[2][1] * invW : 0,
    sw3: top[3] ? top[3][1] * invW : 0,
    boundaryMask: (a.boundaryMask & b.boundaryMask) | constraintBit,
  };
}

/**
 * Exact marching-triangles clipper: slices OrganicBodyMesh triangles cleanly along
 * smooth scalar constraints (val >= 0 is kept) so hems, collars, cuffs, and waistlines
 * are smooth curves with zero stair-stepping!
 */
function clipBodyTrianglesByConstraints(
  body: BodySurfaceData,
  coarseVertexFilter: (vIdx: number) => boolean,
  constraints: ClipConstraintFn[]
): { triangles: [ClippedVertex, ClippedVertex, ClippedVertex][]; boundaryEdges: BoundaryEdge[] } {
  const { positions, smoothNormals, skinIndices, skinWeights, triIndices } = body;
  const makeVert = (i: number): ClippedVertex => ({
    px: positions[i * 3],
    py: positions[i * 3 + 1],
    pz: positions[i * 3 + 2],
    nx: smoothNormals[i * 3],
    ny: smoothNormals[i * 3 + 1],
    nz: smoothNormals[i * 3 + 2],
    si0: skinIndices[i * 4],
    si1: skinIndices[i * 4 + 1],
    si2: skinIndices[i * 4 + 2],
    si3: skinIndices[i * 4 + 3],
    sw0: skinWeights[i * 4],
    sw1: skinWeights[i * 4 + 1],
    sw2: skinWeights[i * 4 + 2],
    sw3: skinWeights[i * 4 + 3],
    boundaryMask: 0,
  });

  const keepVertFlag = new Uint8Array(body.vertexCount);
  for (let i = 0; i < body.vertexCount; i++) {
    if (coarseVertexFilter(i)) keepVertFlag[i] = 1;
  }

  let tris: [ClippedVertex, ClippedVertex, ClippedVertex][] = [];
  for (let t = 0; t < triIndices.length; t += 3) {
    const i0 = triIndices[t];
    const i1 = triIndices[t + 1];
    const i2 = triIndices[t + 2];
    if (!keepVertFlag[i0] && !keepVertFlag[i1] && !keepVertFlag[i2]) continue;
    tris.push([makeVert(i0), makeVert(i1), makeVert(i2)]);
  }

  const boundaryEdges: BoundaryEdge[] = [];

  for (let cIdx = 0; cIdx < constraints.length; cIdx++) {
    const fn = constraints[cIdx];
    const cBit = 1 << cIdx;
    const nextTris: [ClippedVertex, ClippedVertex, ClippedVertex][] = [];

    for (let i = 0; i < tris.length; i++) {
      const [v0, v1, v2] = tris[i];
      const d0 = fn(v0);
      const d1 = fn(v1);
      const d2 = fn(v2);
      const in0 = d0 >= 0;
      const in1 = d1 >= 0;
      const in2 = d2 >= 0;
      const count = (in0 ? 1 : 0) + (in1 ? 1 : 0) + (in2 ? 1 : 0);

      if (count === 0) continue;
      if (count === 3) {
        nextTris.push([v0, v1, v2]);
        continue;
      }

      if (count === 1) {
        // Rotate so `a` is inside, `b` & `c` are outside (preserving winding!)
        let a: ClippedVertex, b: ClippedVertex, c: ClippedVertex;
        let da: number, db: number, dc: number;
        if (in0) {
          a = v0; b = v1; c = v2; da = d0; db = d1; dc = d2;
        } else if (in1) {
          a = v1; b = v2; c = v0; da = d1; db = d2; dc = d0;
        } else {
          a = v2; b = v0; c = v1; da = d2; db = d0; dc = d1;
        }
        const tAB = THREE.MathUtils.clamp(da / Math.max(1e-7, da - db), 0.001, 0.999);
        const tAC = THREE.MathUtils.clamp(da / Math.max(1e-7, da - dc), 0.001, 0.999);
        const pAB = lerpClippedVertex(a, b, tAB, cBit);
        const pAC = lerpClippedVertex(a, c, tAC, cBit);
        nextTris.push([a, pAB, pAC]);
        boundaryEdges.push({ a: pAB, b: pAC, constraintIdx: cIdx });
      } else {
        // count === 2: rotate so `a` is outside, `b` & `c` are inside (preserving winding!)
        let a: ClippedVertex, b: ClippedVertex, c: ClippedVertex;
        let da: number, db: number, dc: number;
        if (!in0) {
          a = v0; b = v1; c = v2; da = d0; db = d1; dc = d2;
        } else if (!in1) {
          a = v1; b = v2; c = v0; da = d1; db = d2; dc = d0;
        } else {
          a = v2; b = v0; c = v1; da = d2; db = d0; dc = d1;
        }
        const tAB = THREE.MathUtils.clamp(db / Math.max(1e-7, db - da), 0.001, 0.999);
        const tAC = THREE.MathUtils.clamp(dc / Math.max(1e-7, dc - da), 0.001, 0.999);
        const pB = lerpClippedVertex(b, a, tAB, cBit);
        const pC = lerpClippedVertex(c, a, tAC, cBit);
        nextTris.push([pB, b, c]);
        nextTris.push([pB, c, pC]);
        boundaryEdges.push({ a: pC, b: pB, constraintIdx: cIdx });
      }
    }

    tris = nextTris;
  }

  return { triangles: tris, boundaryEdges };
}

/**
 * Converts clipped & offset triangles into a clean Skinned BufferGeometry,
 * optionally adding a thickened hem/collar cuff wall along selected boundary edges.
 */
function buildSkinnedGeometryFromTriangles(
  triangles: [ClippedVertex, ClippedVertex, ClippedVertex][],
  offsetFn: (v: ClippedVertex) => THREE.Vector3,
  hemEdges?: {
    edges: BoundaryEdge[];
    constraintIndices: Set<number>;
    innerInset: number;
    outerBoost?: number;
  }
): THREE.BufferGeometry {
  const edgePosA = new THREE.Vector3();
  const edgePosB = new THREE.Vector3();
  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outSkinIdx: number[] = [];
  const outSkinWt: number[] = [];

  const pushVert = (pos: THREE.Vector3, nrm: THREE.Vector3, v: ClippedVertex) => {
    outPositions.push(pos.x, pos.y, pos.z);
    outNormals.push(nrm.x, nrm.y, nrm.z);
    outSkinIdx.push(v.si0, v.si1, v.si2, v.si3);
    outSkinWt.push(v.sw0, v.sw1, v.sw2, v.sw3);
  };

  for (let i = 0; i < triangles.length; i++) {
    const [v0, v1, v2] = triangles[i];
    const p0 = offsetFn(v0);
    const p1 = offsetFn(v1);
    const p2 = offsetFn(v2);
    const n0 = new THREE.Vector3(v0.nx, v0.ny, v0.nz);
    const n1 = new THREE.Vector3(v1.nx, v1.ny, v1.nz);
    const n2 = new THREE.Vector3(v2.nx, v2.ny, v2.nz);
    pushVert(p0, n0, v0);
    pushVert(p1, n1, v1);
    pushVert(p2, n2, v2);
  }

  // Add subtle folded-inward hem lip along clean cut boundaries so garments have crisp edge thickness
  if (hemEdges) {
    const inset = Math.max(0.002, hemEdges.innerInset);
    const boost = hemEdges.outerBoost ?? 0;
    for (let i = 0; i < hemEdges.edges.length; i++) {
      const e = hemEdges.edges[i];
      if (!hemEdges.constraintIndices.has(e.constraintIdx)) continue;
      edgePosA.copy(offsetFn(e.a));
      edgePosB.copy(offsetFn(e.b));
      const na = new THREE.Vector3(e.a.nx, e.a.ny, e.a.nz);
      const nb = new THREE.Vector3(e.b.nx, e.b.ny, e.b.nz);
      const inA = edgePosA.clone().addScaledVector(na, -inset);
      const inB = edgePosB.clone().addScaledVector(nb, -inset);
      const outA = boost > 0 ? edgePosA.clone().addScaledVector(na, boost) : edgePosA.clone();
      const outB = boost > 0 ? edgePosB.clone().addScaledVector(nb, boost) : edgePosB.clone();

      // Outward-facing bevel edge quad
      const edgeDir = outB.clone().sub(outA);
      const bevelNorm = edgeDir.clone().cross(na).normalize();
      if (bevelNorm.lengthSq() < 1e-6) bevelNorm.copy(na);

      pushVert(outA, bevelNorm, e.a);
      pushVert(inA, bevelNorm, e.a);
      pushVert(inB, bevelNorm, e.b);

      pushVert(outA, bevelNorm, e.a);
      pushVert(inB, bevelNorm, e.b);
      pushVert(outB, bevelNorm, e.b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPositions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outNormals, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinWt, 4));
  applyWeldedSmoothNormals(geo);
  return geo;
}

/**
 * Builds a thickened ribbed cuff/collar/waistband trim strip directly from exact clipped boundary edges!
 */
function buildTrimBandFromBoundaryEdges(
  edges: BoundaryEdge[],
  constraintIndices: Set<number>,
  offsetFn: (v: ClippedVertex) => THREE.Vector3,
  bandThickness: number,
  bandWidth: number,
  widthDirFn: (v: ClippedVertex) => THREE.Vector3
): THREE.BufferGeometry | null {
  const outPos: number[] = [];
  const outIdx: number[] = [];
  const outWt: number[] = [];

  const pushTri = (
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    v0: ClippedVertex,
    v1: ClippedVertex,
    v2: ClippedVertex
  ) => {
    outPos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    outIdx.push(
      v0.si0, v0.si1, v0.si2, v0.si3,
      v1.si0, v1.si1, v1.si2, v1.si3,
      v2.si0, v2.si1, v2.si2, v2.si3
    );
    outWt.push(
      v0.sw0, v0.sw1, v0.sw2, v0.sw3,
      v1.sw0, v1.sw1, v1.sw2, v1.sw3,
      v2.sw0, v2.sw1, v2.sw2, v2.sw3
    );
  };

  let segCount = 0;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (!constraintIndices.has(e.constraintIdx)) continue;
    segCount++;
    const pA0 = offsetFn(e.a);
    const pB0 = offsetFn(e.b);
    const nA = new THREE.Vector3(e.a.nx, e.a.ny, e.a.nz).normalize();
    const nB = new THREE.Vector3(e.b.nx, e.b.ny, e.b.nz).normalize();
    const dA = widthDirFn(e.a);
    const dB = widthDirFn(e.b);

    const aOuter0 = pA0.clone().addScaledVector(nA, bandThickness);
    const bOuter0 = pB0.clone().addScaledVector(nB, bandThickness);
    const aOuter1 = aOuter0.clone().addScaledVector(dA, bandWidth);
    const bOuter1 = bOuter0.clone().addScaledVector(dB, bandWidth);

    const aInner0 = pA0.clone().addScaledVector(nA, -bandThickness * 0.45);
    const bInner0 = pB0.clone().addScaledVector(nB, -bandThickness * 0.45);
    const aInner1 = aInner0.clone().addScaledVector(dA, bandWidth);
    const bInner1 = bInner0.clone().addScaledVector(dB, bandWidth);

    // Outer face
    pushTri(aOuter0, bOuter0, bOuter1, e.a, e.b, e.b);
    pushTri(aOuter0, bOuter1, aOuter1, e.a, e.b, e.a);
    // Top rim
    pushTri(aOuter1, bOuter1, bInner1, e.a, e.b, e.b);
    pushTri(aOuter1, bInner1, aInner1, e.a, e.b, e.a);
    // Bottom rim
    pushTri(aInner0, bInner0, bOuter0, e.a, e.b, e.b);
    pushTri(aInner0, bOuter0, aOuter0, e.a, e.b, e.a);
  }

  if (segCount === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outWt, 4));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Queries the nearest body surface vertex in O(1) via the spatial hash grid.
 */
function findNearestBodyVertex(
  body: BodySurfaceData,
  px: number,
  py: number,
  pz: number,
  searchCells = 2
): { index: number; distSq: number; signedClearance: number } {
  const invCell = 1 / body.gridCellSize;
  const cx = Math.floor(px * invCell);
  const cy = Math.floor(py * invCell);
  const cz = Math.floor(pz * invCell);

  let bestIdx = -1;
  let bestDistSq = Infinity;
  const pos = body.positions;

  for (let dx = -searchCells; dx <= searchCells; dx++) {
    for (let dy = -searchCells; dy <= searchCells; dy++) {
      for (let dz = -searchCells; dz <= searchCells; dz++) {
        const bucket = body.spatialGrid.get(cellKey(cx + dx, cy + dy, cz + dz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k++) {
          const vi = bucket[k];
          const vx = px - pos[vi * 3];
          const vy = py - pos[vi * 3 + 1];
          const vz = pz - pos[vi * 3 + 2];
          const d2 = vx * vx + vy * vy + vz * vz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            bestIdx = vi;
          }
        }
      }
    }
  }

  if (bestIdx < 0) {
    return { index: -1, distSq: Infinity, signedClearance: 1 };
  }

  const nrm = body.smoothNormals;
  const dx = px - pos[bestIdx * 3];
  const dy = py - pos[bestIdx * 3 + 1];
  const dz = pz - pos[bestIdx * 3 + 2];
  const signedClearance = dx * nrm[bestIdx * 3] + dy * nrm[bestIdx * 3 + 1] + dz * nrm[bestIdx * 3 + 2];
  return { index: bestIdx, distSq: bestDistSq, signedClearance };
}

/**
 * Strict surface-contact verification & outward push-out pass:
 * guarantees ZERO vertices of any garment penetrate below `minClearance` outside `OrganicBodyMesh`.
 */
function enforceSurfaceClearance(
  geo: THREE.BufferGeometry,
  body: BodySurfaceData,
  minClearance: number | ((px: number, py: number, pz: number) => number),
  skipPredicate?: (px: number, py: number, pz: number) => boolean
): { minSignedClearance: number; pushedVertices: number } {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const fallbackClear = typeof minClearance === 'number' ? minClearance : 0.008 * body.charScale;
  if (!posAttr) return { minSignedClearance: fallbackClear, pushedVertices: 0 };

  let minSigned = Infinity;
  let pushed = 0;
  const nrm = body.smoothNormals;
  const checkRadiusSq = Math.pow(Math.max(0.075, fallbackClear * 5.0), 2);

  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const pz = posAttr.getZ(i);
    if (skipPredicate && skipPredicate(px, py, pz)) continue;

    const reqClear = typeof minClearance === 'function' ? minClearance(px, py, pz) : minClearance;
    const hit = findNearestBodyVertex(body, px, py, pz, 2);
    if (hit.index < 0 || hit.distSq > Math.max(checkRadiusSq, Math.pow(reqClear * 5.0, 2))) continue;

    let sc = hit.signedClearance;
    if (sc < reqClear) {
      const push = reqClear - sc + 0.0005;
      const vi3 = hit.index * 3;
      const nx = nrm[vi3];
      const ny = nrm[vi3 + 1];
      const nz = nrm[vi3 + 2];
      // Project outward along the body's smooth surface normal
      posAttr.setXYZ(i, px + nx * push, py + ny * push, pz + nz * push);
      sc = reqClear + 0.0005;
      pushed++;
    }
    if (sc < minSigned) minSigned = sc;
  }

  if (pushed > 0) {
    posAttr.needsUpdate = true;
    applyWeldedSmoothNormals(geo);
  }
  if (!Number.isFinite(minSigned)) minSigned = fallbackClear;
  return { minSignedClearance: minSigned, pushedVertices: pushed };
}

/**
 * Computes area-weighted smooth vertex normals across spatially-welded vertices even on
 * non-indexed clipped cloth BufferGeometries (eliminating flat-faceted triangle shading!).
 */
function applyWeldedSmoothNormals(geo: THREE.BufferGeometry, quant = 2200): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count < 3) return;

  const idxAttr = geo.getIndex();
  if (idxAttr) {
    geo.computeVertexNormals();
    return;
  }

  const count = posAttr.count;
  const keyToGroup = new Map<string, number>();
  const vertGroup = new Int32Array(count);
  let gCount = 0;

  for (let i = 0; i < count; i++) {
    const k = `${Math.round(posAttr.getX(i) * quant)},${Math.round(posAttr.getY(i) * quant)},${Math.round(posAttr.getZ(i) * quant)}`;
    let g = keyToGroup.get(k);
    if (g === undefined) {
      g = gCount++;
      keyToGroup.set(k, g);
    }
    vertGroup[i] = g;
  }

  const accX = new Float32Array(gCount);
  const accY = new Float32Array(gCount);
  const accZ = new Float32Array(gCount);

  const triCount = Math.floor(count / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const i1 = i0 + 1;
    const i2 = i0 + 2;
    const ax = posAttr.getX(i0), ay = posAttr.getY(i0), az = posAttr.getZ(i0);
    const bx = posAttr.getX(i1), by = posAttr.getY(i1), bz = posAttr.getZ(i1);
    const cx = posAttr.getX(i2), cy = posAttr.getY(i2), cz = posAttr.getZ(i2);
    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    // Cross product magnitude is 2x triangle area -> natural area weighting
    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;

    const g0 = vertGroup[i0];
    const g1 = vertGroup[i1];
    const g2 = vertGroup[i2];
    accX[g0] += fnx; accY[g0] += fny; accZ[g0] += fnz;
    accX[g1] += fnx; accY[g1] += fny; accZ[g1] += fnz;
    accX[g2] += fnx; accY[g2] += fny; accZ[g2] += fnz;
  }

  const outNormals = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const g = vertGroup[i];
    const nx = accX[g], ny = accY[g], nz = accZ[g];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8) {
      outNormals[i * 3] = nx / len;
      outNormals[i * 3 + 1] = ny / len;
      outNormals[i * 3 + 2] = nz / len;
    } else {
      outNormals[i * 3] = 0;
      outNormals[i * 3 + 1] = 1;
      outNormals[i * 3 + 2] = 0;
    }
  }
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outNormals, 3));
}

/**
 * Volume-preserving Taubin (lambda / mu) smoothing for conforming cloth shells:
 * removes Marching Cubes voxel bumps without shrinking convex volume inward
 * (preventing armpit gaps or pants poke-through!).
 * Always call `enforceSurfaceClearance` immediately afterward to guarantee zero skin poke-through.
 */
function smoothClothShellGeometry(
  geo: THREE.BufferGeometry,
  iterations = 2,
  strength = 0.36
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count < 6) return;
  const count = posAttr.count;
  const quant = 1600;

  // Weld coincident vertices (non-indexed triangles share vertices at identical coordinates)
  const keyToGroup = new Map<string, number>();
  const vertGroup = new Int32Array(count);
  const groupVerts: number[][] = [];
  for (let i = 0; i < count; i++) {
    const k = `${Math.round(posAttr.getX(i) * quant)},${Math.round(posAttr.getY(i) * quant)},${Math.round(posAttr.getZ(i) * quant)}`;
    let g = keyToGroup.get(k);
    if (g === undefined) {
      g = groupVerts.length;
      keyToGroup.set(k, g);
      groupVerts.push([]);
    }
    vertGroup[i] = g;
    groupVerts[g].push(i);
  }

  const gCount = groupVerts.length;
  const neighbors: Set<number>[] = Array.from({ length: gCount }, () => new Set<number>());
  const edgeUseCount = new Map<string, number>();
  const triCount = Math.floor(count / 3);
  for (let t = 0; t < triCount; t++) {
    const g0 = vertGroup[t * 3];
    const g1 = vertGroup[t * 3 + 1];
    const g2 = vertGroup[t * 3 + 2];
    if (g0 === g1 || g1 === g2 || g2 === g0) continue;
    neighbors[g0].add(g1); neighbors[g0].add(g2);
    neighbors[g1].add(g0); neighbors[g1].add(g2);
    neighbors[g2].add(g0); neighbors[g2].add(g1);
    const addEdge = (a: number, b: number) => {
      const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
      edgeUseCount.set(ek, (edgeUseCount.get(ek) ?? 0) + 1);
    };
    addEdge(g0, g1);
    addEdge(g1, g2);
    addEdge(g2, g0);
  }

  // Keep boundary vertices anchored so cut openings never shrink or tear apart
  const isBoundary = new Uint8Array(gCount);
  for (const [ek, uses] of edgeUseCount.entries()) {
    if (uses === 1) {
      const sep = ek.indexOf('_');
      isBoundary[Number(ek.slice(0, sep))] = 1;
      isBoundary[Number(ek.slice(sep + 1))] = 1;
    }
  }

  const gx = new Float32Array(gCount);
  const gy = new Float32Array(gCount);
  const gz = new Float32Array(gCount);
  for (let g = 0; g < gCount; g++) {
    const rep = groupVerts[g][0];
    gx[g] = posAttr.getX(rep);
    gy[g] = posAttr.getY(rep);
    gz[g] = posAttr.getZ(rep);
  }

  const nx = new Float32Array(gCount);
  const ny = new Float32Array(gCount);
  const nz = new Float32Array(gCount);

  const runPass = (w: number) => {
    for (let g = 0; g < gCount; g++) {
      const nbrs = neighbors[g];
      if (isBoundary[g] || nbrs.size === 0) {
        nx[g] = gx[g]; ny[g] = gy[g]; nz[g] = gz[g];
        continue;
      }
      let ax = 0, ay = 0, az = 0;
      for (const n of nbrs) {
        ax += gx[n]; ay += gy[n]; az += gz[n];
      }
      const inv = 1 / nbrs.size;
      nx[g] = gx[g] + (ax * inv - gx[g]) * w;
      ny[g] = gy[g] + (ay * inv - gy[g]) * w;
      nz[g] = gz[g] + (az * inv - gz[g]) * w;
    }
    gx.set(nx);
    gy.set(ny);
    gz.set(nz);
  };

  // Taubin smoothing: positive smooth + negative volume-restoring inflate
  const mu = -strength * 1.03;
  for (let iter = 0; iter < iterations; iter++) {
    runPass(strength);
    runPass(mu);
  }

  for (let g = 0; g < gCount; g++) {
    const list = groupVerts[g];
    const px = gx[g], py = gy[g], pz = gz[g];
    for (let k = 0; k < list.length; k++) {
      posAttr.setXYZ(list[k], px, py, pz);
    }
  }
  posAttr.needsUpdate = true;
  applyWeldedSmoothNormals(geo);
}

/**
 * Builds a silky-smooth, closed 3D ribbed collar / sleeve-cuff / hem trim ring by
 * polar-resampling clipped boundary vertices around an opening axis, circularly smoothing
 * the 3D loop, and sweeping a clean oval cross-section tube.
 */
function buildClosedLoopTrimTube(
  edges: BoundaryEdge[],
  constraintIdx: number,
  offsetFn: (v: ClippedVertex) => THREE.Vector3,
  body: BodySurfaceData,
  opts: {
    center: THREE.Vector3;
    axis: THREE.Vector3;
    segments: number;
    radiusNormal: number;
    radiusAlong: number;
    alongShift?: number;
    outwardLift?: number;
    minClearance: number;
    fallbackBone: string;
    filterEdge?: (pA: THREE.Vector3, pB: THREE.Vector3) => boolean;
  }
): THREE.BufferGeometry | null {
  const axis = opts.axis.clone().normalize();
  const ref = Math.abs(axis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const uAxis = new THREE.Vector3().crossVectors(ref, axis).normalize();
  const vAxis = new THREE.Vector3().crossVectors(axis, uAxis).normalize();

  const segs = opts.segments;
  const sumPos = Array.from({ length: segs }, () => new THREE.Vector3());
  const sumNrm = Array.from({ length: segs }, () => new THREE.Vector3());
  const binCount = new Int32Array(segs);

  const addSample = (p: THREE.Vector3, n: THREE.Vector3) => {
    const rel = p.clone().sub(opts.center);
    const u = rel.dot(uAxis);
    const v = rel.dot(vAxis);
    if (u * u + v * v < 1e-8) return;
    let ang = Math.atan2(v, u);
    if (ang < 0) ang += Math.PI * 2;
    const b = Math.min(segs - 1, Math.floor((ang / (Math.PI * 2)) * segs));
    sumPos[b].add(p);
    sumNrm[b].add(n);
    binCount[b]++;
  };

  let rawHits = 0;
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    if (e.constraintIdx !== constraintIdx) continue;
    const pA = offsetFn(e.a);
    const pB = offsetFn(e.b);
    if (opts.filterEdge && !opts.filterEdge(pA, pB)) continue;
    const nA = new THREE.Vector3(e.a.nx, e.a.ny, e.a.nz).normalize();
    const nB = new THREE.Vector3(e.b.nx, e.b.ny, e.b.nz).normalize();
    addSample(pA, nA);
    addSample(pB, nB);
    addSample(pA.clone().lerp(pB, 0.5), nA.clone().add(nB).normalize());
    rawHits++;
  }
  if (rawHits < 6) return null;

  const loopPos: THREE.Vector3[] = new Array(segs);
  const loopNrm: THREE.Vector3[] = new Array(segs);
  const populated: number[] = [];
  for (let b = 0; b < segs; b++) {
    if (binCount[b] > 0) {
      loopPos[b] = sumPos[b].multiplyScalar(1 / binCount[b]);
      loopNrm[b] = sumNrm[b].normalize();
      populated.push(b);
    }
  }
  if (populated.length < Math.max(6, Math.floor(segs * 0.45))) return null;

  // Circularly interpolate any sparse bins
  for (let b = 0; b < segs; b++) {
    if (binCount[b] > 0) continue;
    let prev = b;
    let dPrev = 0;
    while (binCount[prev] === 0 && dPrev < segs) {
      prev = (prev - 1 + segs) % segs;
      dPrev++;
    }
    let next = b;
    let dNext = 0;
    while (binCount[next] === 0 && dNext < segs) {
      next = (next + 1) % segs;
      dNext++;
    }
    const t = dPrev / Math.max(1, dPrev + dNext);
    loopPos[b] = loopPos[prev].clone().lerp(loopPos[next], t);
    loopNrm[b] = loopNrm[prev].clone().lerp(loopNrm[next], t).normalize();
  }

  // Circular smoothing (3 passes) -> eliminates all polygon jaggedness around the hole!
  for (let pass = 0; pass < 3; pass++) {
    const nextP = loopPos.map((p, i) => {
      const a = loopPos[(i - 1 + segs) % segs];
      const c = loopPos[(i + 1) % segs];
      return p.clone().multiplyScalar(0.5).addScaledVector(a, 0.25).addScaledVector(c, 0.25);
    });
    const nextN = loopNrm.map((n, i) => {
      const a = loopNrm[(i - 1 + segs) % segs];
      const c = loopNrm[(i + 1) % segs];
      return n.clone().multiplyScalar(0.5).addScaledVector(a, 0.25).addScaledVector(c, 0.25).normalize();
    });
    for (let i = 0; i < segs; i++) {
      loopPos[i] = nextP[i];
      loopNrm[i] = nextN[i];
    }
  }

  // Keep centerline outside body surface clearance
  for (let i = 0; i < segs; i++) {
    const p = loopPos[i];
    const hit = findNearestBodyVertex(body, p.x, p.y, p.z, 2);
    if (hit.index >= 0 && hit.signedClearance < opts.minClearance) {
      const push = opts.minClearance - hit.signedClearance + 0.0006;
      const vi3 = hit.index * 3;
      p.x += body.smoothNormals[vi3] * push;
      p.y += body.smoothNormals[vi3 + 1] * push;
      p.z += body.smoothNormals[vi3 + 2] * push;
    }
  }

  // Sweep a sleek 8-sided ribbed oval cross-section around the closed loop
  const ringSides = 8;
  const positions: number[] = [];
  const indices: number[] = [];
  const shift = opts.alongShift ?? 0;

  for (let i = 0; i < segs; i++) {
    const prev = loopPos[(i - 1 + segs) % segs];
    const next = loopPos[(i + 1) % segs];
    const tangent = next.clone().sub(prev).normalize();
    const outN = loopNrm[i].clone();
    // Make outN orthogonal to tangent
    outN.addScaledVector(tangent, -outN.dot(tangent));
    if (outN.lengthSq() < 1e-6) outN.copy(uAxis);
    outN.normalize();
    const binorm = new THREE.Vector3().crossVectors(tangent, outN).normalize();
    // Orient binorm consistently along the garment axis
    if (binorm.dot(axis) < 0) binorm.negate();

    const centerPt = loopPos[i]
      .clone()
      .addScaledVector(binorm, shift)
      .addScaledVector(outN, opts.radiusNormal * (opts.outwardLift ?? 0.35));
    for (let s = 0; s < ringSides; s++) {
      const phi = (s / ringSides) * Math.PI * 2;
      const cn = Math.cos(phi) * opts.radiusNormal;
      const cb = Math.sin(phi) * opts.radiusAlong;
      const vx = centerPt.x + outN.x * cn + binorm.x * cb;
      const vy = centerPt.y + outN.y * cn + binorm.y * cb;
      const vz = centerPt.z + outN.z * cn + binorm.z * cb;
      positions.push(vx, vy, vz);
    }
  }

  for (let i = 0; i < segs; i++) {
    const ni = (i + 1) % segs;
    for (let s = 0; s < ringSides; s++) {
      const ns = (s + 1) % ringSides;
      const a = i * ringSides + s;
      const b = ni * ringSides + s;
      const c = ni * ringSides + ns;
      const d = i * ringSides + ns;
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  enforceSurfaceClearance(geo, body, Math.max(0.002 * body.charScale, opts.minClearance * 0.72));
  geo.computeVertexNormals();
  assignNearestBodySkinWeights(geo, body, opts.fallbackBone);
  return geo;
}

/**
 * Transfers exact DQS skin weights from the nearest OrganicBodyMesh vertices to a procedural
 * accessory geometry (such as Belt, Scarf, or Hat/Shoe trims).
 */
function assignNearestBodySkinWeights(
  geo: THREE.BufferGeometry,
  body: BodySurfaceData,
  fallbackBoneName: string
): void {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const skinIdx = new Uint16Array(count * 4);
  const skinWt = new Float32Array(count * 4);
  const fallbackBone = body.boneIndexByName.get(fallbackBoneName) ?? 0;

  for (let i = 0; i < count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const pz = posAttr.getZ(i);
    const hit = findNearestBodyVertex(body, px, py, pz, 3);
    if (hit.index >= 0) {
      const b4 = hit.index * 4;
      skinIdx[i * 4] = body.skinIndices[b4];
      skinIdx[i * 4 + 1] = body.skinIndices[b4 + 1];
      skinIdx[i * 4 + 2] = body.skinIndices[b4 + 2];
      skinIdx[i * 4 + 3] = body.skinIndices[b4 + 3];
      skinWt[i * 4] = body.skinWeights[b4];
      skinWt[i * 4 + 1] = body.skinWeights[b4 + 1];
      skinWt[i * 4 + 2] = body.skinWeights[b4 + 2];
      skinWt[i * 4 + 3] = body.skinWeights[b4 + 3];
    } else {
      skinIdx[i * 4] = fallbackBone;
      skinWt[i * 4] = 1;
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWt, 4));
}

function assignSingleBoneSkinWeights(
  geo: THREE.BufferGeometry,
  boneIndex: number
): void {
  const count = geo.attributes.position.count;
  const skinIdx = new Uint16Array(count * 4);
  const skinWt = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinIdx[i * 4] = boneIndex;
    skinWt[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWt, 4));
}

function createBoundSkinnedMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  skeleton: THREE.Skeleton,
  bindMatrix: THREE.Matrix4,
  name: string
): THREE.SkinnedMesh {
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.bind(skeleton, bindMatrix);
  return mesh;
}

/**
 * Samples the character's exact polar radial contour around a horizontal slice at `sliceY`.
 */
function samplePolarContourAtY(
  body: BodySurfaceData,
  sliceY: number,
  bandHalfHeight: number,
  bins: number,
  boneFilter?: Set<number>,
  centerX = 0,
  centerZ = 0,
  fallbackR = 0.12
): Float32Array {
  const radii = new Float32Array(bins);
  const pos = body.positions;
  for (let i = 0; i < body.vertexCount; i++) {
    const py = pos[i * 3 + 1];
    if (Math.abs(py - sliceY) > bandHalfHeight) continue;
    if (boneFilter && getBoneWeightForVertex(body, i, boneFilter) < 0.35) continue;
    const dx = pos[i * 3] - centerX;
    const dz = pos[i * 3 + 2] - centerZ;
    const r = Math.hypot(dx, dz);
    let angle = Math.atan2(dz, dx);
    if (angle < 0) angle += Math.PI * 2;
    const b = Math.min(bins - 1, Math.floor((angle / (Math.PI * 2)) * bins));
    if (r > radii[b]) radii[b] = r;
  }

  // Fill any empty bins by circular interpolation, then gently smooth (taking max with raw so we never shrink inside body!)
  let maxAny = 0;
  for (let i = 0; i < bins; i++) if (radii[i] > maxAny) maxAny = radii[i];
  const baseFill = maxAny > 1e-4 ? maxAny * 0.85 : fallbackR;
  for (let i = 0; i < bins; i++) {
    if (radii[i] < 1e-4) radii[i] = baseFill;
  }

  const smoothed = new Float32Array(bins);
  for (let i = 0; i < bins; i++) {
    const prev = radii[(i - 1 + bins) % bins];
    const curr = radii[i];
    const next = radii[(i + 1) % bins];
    smoothed[i] = Math.max(curr, prev * 0.25 + curr * 0.5 + next * 0.25);
  }
  return smoothed;
}

// ============================================================================
// 1. GLOVES (True 5-Finger Sculpted Hand-Shell Conforming to Left/RightHandPalm)
// ============================================================================
function buildConformingGloves(
  root: THREE.Object3D,
  spec: GarmentTailoringSpec,
  charScale: number
): { nodes: THREE.Object3D[]; diag: GarmentSlotDiagnostics } {
  const nodes: THREE.Object3D[] = [];
  const primMat = createConformingMaterial(spec.primaryColor, spec.materialKind);
  const trimMat = createConformingMaterial(spec.secondaryColor, spec.materialKind, { roughnessDelta: 0.04 });

  const fitNorm = THREE.MathUtils.clamp((spec.bodyFit + 0.25) / 1.25, 0, 1);
  const puff = THREE.MathUtils.clamp(spec.glovePuffiness ?? 0, 0, 1);
  // Subtle leather-glove snugness up to cozy winter glove, plus cartoon Mickey-style bulbous inflation
  const baseOffset = (THREE.MathUtils.lerp(0.0028, 0.0064, fitNorm) + puff * 0.0175) * charScale;
  const cuffFrac = THREE.MathUtils.clamp(spec.hemLength, 0.05, 1.0);

  let totalVerts = 0;
  let totalTris = 0;
  let minClear = baseOffset;

  (['Left', 'Right'] as const).forEach((side) => {
    const handMesh = root.getObjectByName(`${side}HandPalm`);
    if (!(handMesh instanceof THREE.SkinnedMesh) || !handMesh.skeleton || !handMesh.parent) return;

    const srcGeo = handMesh.geometry;
    const posAttr = srcGeo.getAttribute('position') as THREE.BufferAttribute | undefined;
    const siAttr = srcGeo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const swAttr = srcGeo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!posAttr || !siAttr || !swAttr) return;

    const triIndices = getTriangleIndices(srcGeo);
    const smoothNormals = computeWeldSmoothedNormals(posAttr, triIndices);

    let minX = Infinity;
    let maxX = -Infinity;
    let sumY = 0;
    let sumZ = 0;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      sumY += posAttr.getY(i);
      sumZ += posAttr.getZ(i);
    }
    const spanX = Math.max(0.04, maxX - minX);
    const palmCy = sumY / Math.max(1, posAttr.count);
    const palmCz = sumZ / Math.max(1, posAttr.count);
    const palmMidX = minX + spanX * 0.36;
    // Cuff cutoff near wrist: hemLength=1 covers all the way up the wrist cuff, hemLength=0.1 starts right at wrist crease
    const wristCutX = minX + spanX * THREE.MathUtils.lerp(0.24, 0.01, cuffFrac);

    const outPos: number[] = [];
    const outNrm: number[] = [];
    const outSI: number[] = [];
    const outSW: number[] = [];
    const srcRefPos: number[] = [];

    const offsetAt = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      const distalT = THREE.MathUtils.clamp((x - minX) / spanX, 0, 1);
      // Fitted gloves taper slightly along fingers; puffy cartoon gloves plump up fingers & rounded tips!
      const fittedTaper = distalT > 0.45 ? THREE.MathUtils.lerp(1.0, 0.78, (distalT - 0.45) / 0.55) : 1.0;
      const puffyTaper =
        distalT < 0.22
          ? THREE.MathUtils.lerp(0.68, 1.05, distalT / 0.22)
          : distalT < 0.55
            ? THREE.MathUtils.lerp(1.05, 1.18, (distalT - 0.22) / 0.33)
            : THREE.MathUtils.lerp(1.18, 1.04, (distalT - 0.55) / 0.45);
      const fingerTaper = THREE.MathUtils.lerp(fittedTaper, puffyTaper, puff);

      // Soft pillowy palm cushion bulge when puffy
      let palmPillow = 0;
      if (puff > 0.01) {
        const dxP = (x - palmMidX) / (spanX * 0.34);
        const dyP = (y - palmCy) / (spanX * 0.38);
        const dzP = (z - palmCz) / (spanX * 0.28);
        const radialFalloff = Math.exp(-(dxP * dxP * 0.9 + dyP * dyP * 0.65 + dzP * dzP * 0.4));
        palmPillow = puff * 0.0085 * charScale * radialFalloff;
      }

      // Cuff flare right near the wrist edge (bold rolled cartoon flare when puffy)
      const cuffDist = Math.abs(x - wristCutX) / (spanX * (0.14 + puff * 0.06));
      const cuffFlare = cuffDist < 1 ? (1 - cuffDist) * ((0.0022 + puff * 0.009) * charScale) : 0;
      const d = Math.max(0.0022 * charScale, baseOffset * fingerTaper + palmPillow + cuffFlare);
      if (d < minClear) minClear = d;
      return new THREE.Vector3(x + nx * d, y + ny * d, z + nz * d);
    };

    const makeHandVert = (i: number): ClippedVertex => ({
      px: posAttr.getX(i),
      py: posAttr.getY(i),
      pz: posAttr.getZ(i),
      nx: smoothNormals[i * 3],
      ny: smoothNormals[i * 3 + 1],
      nz: smoothNormals[i * 3 + 2],
      si0: siAttr.getX(i),
      si1: siAttr.getY(i),
      si2: siAttr.getZ(i),
      si3: siAttr.getW(i),
      sw0: swAttr.getX(i),
      sw1: swAttr.getY(i),
      sw2: swAttr.getZ(i),
      sw3: swAttr.getW(i),
      boundaryMask: 0,
    });

    const cuffEdges: BoundaryEdge[] = [];
    for (let t = 0; t < triIndices.length; t += 3) {
      const v0 = makeHandVert(triIndices[t]);
      const v1 = makeHandVert(triIndices[t + 1]);
      const v2 = makeHandVert(triIndices[t + 2]);
      const d0 = v0.px - wristCutX;
      const d1 = v1.px - wristCutX;
      const d2 = v2.px - wristCutX;
      const in0 = d0 >= 0;
      const in1 = d1 >= 0;
      const in2 = d2 >= 0;
      const cnt = (in0 ? 1 : 0) + (in1 ? 1 : 0) + (in2 ? 1 : 0);
      if (cnt === 0) continue;

      const emit = (a: ClippedVertex, b: ClippedVertex, c: ClippedVertex) => {
        const pa = offsetAt(a.px, a.py, a.pz, a.nx, a.ny, a.nz);
        const pb = offsetAt(b.px, b.py, b.pz, b.nx, b.ny, b.nz);
        const pc = offsetAt(c.px, c.py, c.pz, c.nx, c.ny, c.nz);
        outPos.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, pc.x, pc.y, pc.z);
        srcRefPos.push(a.px, a.py, a.pz, b.px, b.py, b.pz, c.px, c.py, c.pz);
        outNrm.push(a.nx, a.ny, a.nz, b.nx, b.ny, b.nz, c.nx, c.ny, c.nz);
        outSI.push(
          a.si0, a.si1, a.si2, a.si3,
          b.si0, b.si1, b.si2, b.si3,
          c.si0, c.si1, c.si2, c.si3
        );
        outSW.push(
          a.sw0, a.sw1, a.sw2, a.sw3,
          b.sw0, b.sw1, b.sw2, b.sw3,
          c.sw0, c.sw1, c.sw2, c.sw3
        );
      };

      if (cnt === 3) {
        emit(v0, v1, v2);
      } else if (cnt === 1) {
        let a: ClippedVertex, b: ClippedVertex, c: ClippedVertex;
        let da: number, db: number, dc: number;
        if (in0) { a = v0; b = v1; c = v2; da = d0; db = d1; dc = d2; }
        else if (in1) { a = v1; b = v2; c = v0; da = d1; db = d2; dc = d0; }
        else { a = v2; b = v0; c = v1; da = d2; db = d0; dc = d1; }
        const pAB = lerpClippedVertex(a, b, THREE.MathUtils.clamp(da / Math.max(1e-7, da - db), 0.001, 0.999), 1);
        const pAC = lerpClippedVertex(a, c, THREE.MathUtils.clamp(da / Math.max(1e-7, da - dc), 0.001, 0.999), 1);
        emit(a, pAB, pAC);
        cuffEdges.push({ a: pAB, b: pAC, constraintIdx: 0 });
      } else {
        let a: ClippedVertex, b: ClippedVertex, c: ClippedVertex;
        let da: number, db: number, dc: number;
        if (!in0) { a = v0; b = v1; c = v2; da = d0; db = d1; dc = d2; }
        else if (!in1) { a = v1; b = v2; c = v0; da = d1; db = d2; dc = d0; }
        else { a = v2; b = v0; c = v1; da = d2; db = d0; dc = d1; }
        const pB = lerpClippedVertex(b, a, THREE.MathUtils.clamp(db / Math.max(1e-7, db - da), 0.001, 0.999), 1);
        const pC = lerpClippedVertex(c, a, THREE.MathUtils.clamp(dc / Math.max(1e-7, dc - da), 0.001, 0.999), 1);
        emit(pB, b, c);
        emit(pB, c, pC);
        cuffEdges.push({ a: pC, b: pB, constraintIdx: 0 });
      }
    }

    if (outPos.length === 0) return;
    const gloveGeo = new THREE.BufferGeometry();
    gloveGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
    gloveGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNrm, 3));
    gloveGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSI, 4));
    gloveGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSW, 4));

    // For puffy cartoon gloves, apply gentle Taubin pillow smoothing while guaranteeing strict outward clearance!
    if (puff > 0.12) {
      smoothClothShellGeometry(gloveGeo, Math.round(2 + puff * 4), 0.28 + puff * 0.14);
      const gPos = gloveGeo.getAttribute('position') as THREE.BufferAttribute;
      const minPuffClear = (0.003 + puff * 0.0055) * charScale;
      for (let i = 0; i < gPos.count; i++) {
        const sx = srcRefPos[i * 3];
        const sy = srcRefPos[i * 3 + 1];
        const sz = srcRefPos[i * 3 + 2];
        const nx = outNrm[i * 3];
        const ny = outNrm[i * 3 + 1];
        const nz = outNrm[i * 3 + 2];
        const vx = gPos.getX(i);
        const vy = gPos.getY(i);
        const vz = gPos.getZ(i);
        const proj = (vx - sx) * nx + (vy - sy) * ny + (vz - sz) * nz;
        if (proj < minPuffClear) {
          const push = minPuffClear - proj;
          gPos.setXYZ(i, vx + nx * push, vy + ny * push, vz + nz * push);
        }
      }
      gPos.needsUpdate = true;
      applyWeldedSmoothNormals(gloveGeo);
    } else {
      applyWeldedSmoothNormals(gloveGeo);
    }

    const gloveMesh = createBoundSkinnedMesh(
      gloveGeo,
      primMat,
      handMesh.skeleton,
      handMesh.bindMatrix,
      `ConformingGlove_${side}`
    );
    tagAsWardrobe(gloveMesh, 'gloves', spec.kind);
    handMesh.parent.add(gloveMesh);
    nodes.push(gloveMesh);

    totalVerts += outPos.length / 3;
    totalTris += outPos.length / 9;

    // Thickened stitched wrist cuff band (plump rolled cartoon cuff when glovePuffiness > 0)
    if (cuffEdges.length > 0) {
      const cuffThick = (0.0022 + puff * 0.0085) * charScale;
      const cuffLen = (0.015 + puff * 0.018) * charScale;
      const cuffGeo = buildTrimBandFromBoundaryEdges(
        cuffEdges,
        new Set([0]),
        (v) => offsetAt(v.px, v.py, v.pz, v.nx, v.ny, v.nz),
        cuffThick,
        cuffLen,
        () => new THREE.Vector3(1, 0, 0)
      );
      if (cuffGeo) {
        applyWeldedSmoothNormals(cuffGeo);
        const cuffMesh = createBoundSkinnedMesh(
          cuffGeo,
          trimMat,
          handMesh.skeleton,
          handMesh.bindMatrix,
          `ConformingGloveCuff_${side}`
        );
        tagAsWardrobe(cuffMesh, 'gloves', spec.kind);
        handMesh.parent.add(cuffMesh);
        nodes.push(cuffMesh);
        totalVerts += cuffGeo.attributes.position.count;
        totalTris += cuffGeo.attributes.position.count / 3;
      }
    }
  });

  return {
    nodes,
    diag: {
      slot: 'gloves',
      kind: spec.kind,
      vertexCount: totalVerts,
      triangleCount: totalTris,
      minSignedClearance: minClear,
      pushedVertices: 0,
    },
  };
}

// ============================================================================
// 2. SOCKS (Foot + Lower-Shin Conforming Shell with Ribbed Top Cuff)
// ============================================================================
function buildConformingSocks(
  body: BodySurfaceData,
  spec: GarmentTailoringSpec
): { group: THREE.Group; sockTopY: number; sockOuterOffset: number; diag: GarmentSlotDiagnostics } {
  const group = new THREE.Group();
  group.name = 'ConformingGarment_Socks';
  const primMat = createConformingMaterial(spec.primaryColor, spec.materialKind, { doubleSide: true });
  const trimMat = createConformingMaterial(spec.secondaryColor, spec.materialKind, { doubleSide: true });

  const lKnee = body.boneBindPos.get('LeftLowerLeg') ?? new THREE.Vector3(0.1, 0.45 * body.charScale, 0);
  const lAnkle = body.boneBindPos.get('LeftFoot') ?? new THREE.Vector3(0.1, 0.1 * body.charScale, 0);
  const shinLen = Math.max(0.14 * body.charScale, lKnee.y - lAnkle.y);

  const hemT = THREE.MathUtils.clamp(spec.hemLength, 0.05, 1.0);
  const sockTopY = lAnkle.y + shinLen * THREE.MathUtils.lerp(0.14, 0.78, hemT);

  const fitNorm = THREE.MathUtils.clamp((spec.legFit + 0.25) / 1.25, 0, 1);
  const baseOffset = THREE.MathUtils.lerp(0.0042, 0.0092, fitNorm) * body.charScale;

  const legFootBones = makeBoneSet(body, ['LeftFoot', 'RightFoot', 'LeftLowerLeg', 'RightLowerLeg']);

  const { triangles, boundaryEdges } = clipBodyTrianglesByConstraints(
    body,
    (vi) =>
      body.positions[vi * 3 + 1] <= sockTopY + 0.06 * body.charScale &&
      getBoneWeightForVertex(body, vi, legFootBones) > 0.35,
    [
      (v) => sockTopY - v.py,
      (v) => getBoneWeightForClipped(v, legFootBones) - 0.35,
    ]
  );

  const offsetFn = (v: ClippedVertex) => {
    // Keep foot bottom clearance gentle so socks stay grounded cleanly on floor
    const soleFactor = v.ny < -0.5 ? 0.55 : 1.0;
    const d = baseOffset * soleFactor;
    return new THREE.Vector3(v.px + v.nx * d, v.py + v.ny * d, v.pz + v.nz * d);
  };

  const sockGeo = buildSkinnedGeometryFromTriangles(triangles, offsetFn, {
    edges: boundaryEdges,
    constraintIndices: new Set([0]),
    innerInset: Math.min(baseOffset * 0.55, 0.003 * body.charScale),
  });
  const verify = enforceSurfaceClearance(sockGeo, body, baseOffset * 0.48);

  const sockMesh = createBoundSkinnedMesh(
    sockGeo,
    primMat,
    body.skeleton,
    body.bindMatrix,
    'ConformingSocksMesh'
  );
  group.add(sockMesh);

  let totalVerts = sockGeo.attributes.position.count;
  let totalTris = totalVerts / 3;

  // Contrasting ribbed cuff band at top of each sock
  const cuffGeo = buildTrimBandFromBoundaryEdges(
    boundaryEdges,
    new Set([0]),
    offsetFn,
    0.0024 * body.charScale,
    0.022 * body.charScale,
    () => new THREE.Vector3(0, -1, 0)
  );
  if (cuffGeo) {
    const cuffMesh = createBoundSkinnedMesh(
      cuffGeo,
      trimMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingSocksCuff'
    );
    group.add(cuffMesh);
    totalVerts += cuffGeo.attributes.position.count;
    totalTris += cuffGeo.attributes.position.count / 3;
  }

  tagAsWardrobe(group, 'socks', spec.kind);
  return {
    group,
    sockTopY,
    sockOuterOffset: baseOffset,
    diag: {
      slot: 'socks',
      kind: spec.kind,
      vertexCount: totalVerts,
      triangleCount: totalTris,
      minSignedClearance: verify.minSignedClearance,
      pushedVertices: verify.pushedVertices,
    },
  };
}

// ============================================================================
// 3. PANTS (Waist-to-Ankle Conforming SkinnedMesh with Fit Ease & Waistband)
// ============================================================================
function buildConformingPants(
  body: BodySurfaceData,
  spec: GarmentTailoringSpec,
  layerCtx: { sockTopY: number; sockOuterOffset: number }
): { group: THREE.Group; waistY: number; pantsWaistOffset: number; diag: GarmentSlotDiagnostics } {
  const group = new THREE.Group();
  group.name = 'ConformingGarment_Pants';
  const primMat = createConformingMaterial(spec.primaryColor, spec.materialKind, { doubleSide: true });
  const trimMat = createConformingMaterial(spec.secondaryColor, spec.materialKind, {
    doubleSide: true,
    roughnessDelta: 0.04,
  });

  const hipsP = body.boneBindPos.get('Hips') ?? new THREE.Vector3(0, 0.92 * body.charScale, 0);
  const spineP = body.boneBindPos.get('Spine') ?? new THREE.Vector3(0, 1.06 * body.charScale, 0);
  const lKnee = body.boneBindPos.get('LeftLowerLeg') ?? new THREE.Vector3(0.1, 0.45 * body.charScale, 0);
  const lAnkle = body.boneBindPos.get('LeftFoot') ?? new THREE.Vector3(0.1, 0.1 * body.charScale, 0);
  const lHip = body.boneBindPos.get('LeftUpperLeg') ?? new THREE.Vector3(0.1, hipsP.y, 0);

  const waistY = THREE.MathUtils.lerp(hipsP.y, spineP.y, 0.56);
  const hemLenT = THREE.MathUtils.clamp(spec.hemLength, 0.12, 1.0);
  // hemLength = 0.25 -> shorts mid-thigh, 0.55 -> capris below knee, 1.0 -> full ankle pants
  const pantsHemY = THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(lHip.y, lKnee.y, 0.48),
    lAnkle.y + 0.022 * body.charScale,
    hemLenT
  );

  const fitNorm = THREE.MathUtils.clamp((spec.legFit + 0.25) / 1.25, 0, 1);
  const taperNorm = THREE.MathUtils.clamp(spec.legTaper, 0, 1);
  const waistOffset = THREE.MathUtils.lerp(0.0085, 0.0175, fitNorm) * body.charScale;
  const legEaseOffset = THREE.MathUtils.lerp(0.009, 0.029, fitNorm) * body.charScale;

  const armHeadBones = makeBoneSet(body, [
    'LeftUpperArm', 'LeftLowerArm', 'LeftHand',
    'RightUpperArm', 'RightLowerArm', 'RightHand',
    'Head', 'Neck', 'Chest',
  ]);

  const { triangles, boundaryEdges } = clipBodyTrianglesByConstraints(
    body,
    (vi) => {
      const py = body.positions[vi * 3 + 1];
      if (py > waistY + 0.06 * body.charScale || py < pantsHemY - 0.06 * body.charScale) return false;
      return getBoneWeightForVertex(body, vi, armHeadBones) < 0.35;
    },
    [
      (v) => waistY - v.py,         // constraint 0: waist top
      (v) => v.py - pantsHemY,      // constraint 1: leg cuff hem
      (v) => 0.35 - getBoneWeightForClipped(v, armHeadBones),
    ]
  );

  const legSpan = Math.max(0.15 * body.charScale, waistY - pantsHemY);
  const offsetFn = (v: ClippedVertex) => {
    const downT = THREE.MathUtils.clamp((waistY - v.py) / legSpan, 0, 1);
    // Gradually transition from tailored waist to desired leg ease, with optional ankle taper
    const taperMult = downT > 0.45 ? THREE.MathUtils.lerp(1.0, 1.0 - taperNorm * 0.32, (downT - 0.45) / 0.55) : 1.0;
    let d = THREE.MathUtils.lerp(waistOffset, legEaseOffset * taperMult, THREE.MathUtils.smoothstep(downT, 0.08, 0.42));

    // Gently prevent inner-thigh vertices from crossing the X=0 midline when loose
    if (Math.abs(v.px) < 0.06 * body.charScale && v.py < hipsP.y - 0.02 * body.charScale) {
      const inwardSign = Math.sign(v.px) * v.nx;
      if (inwardSign < -0.25) {
        d = Math.min(d, Math.max(0.0085 * body.charScale, Math.abs(v.px) * 0.65));
      }
    }

    // Layering guarantee: if wearing socks, stay strictly outside sock layer near ankles!
    if (layerCtx.sockOuterOffset > 0 && v.py < layerCtx.sockTopY + 0.025 * body.charScale) {
      d = Math.max(d, layerCtx.sockOuterOffset + 0.0055 * body.charScale);
    }

    return new THREE.Vector3(v.px + v.nx * d, v.py + v.ny * d, v.pz + v.nz * d);
  };

  const minClear = Math.max(0.0075 * body.charScale, waistOffset * 0.82);
  const pantsGeo = buildSkinnedGeometryFromTriangles(triangles, offsetFn, {
    edges: boundaryEdges,
    constraintIndices: new Set([0, 1]),
    innerInset: Math.min(minClear * 0.55, 0.004 * body.charScale),
  });
  smoothClothShellGeometry(pantsGeo, 2, 0.32);
  const verify = enforceSurfaceClearance(pantsGeo, body, minClear);

  const pantsMesh = createBoundSkinnedMesh(
    pantsGeo,
    primMat,
    body.skeleton,
    body.bindMatrix,
    'ConformingPantsMesh'
  );
  group.add(pantsMesh);

  let totalVerts = pantsGeo.attributes.position.count;
  let totalTris = totalVerts / 3;

  // Tailored Waistband strip at top edge (constraint 0)
  const bandGeo = buildTrimBandFromBoundaryEdges(
    boundaryEdges,
    new Set([0]),
    offsetFn,
    0.003 * body.charScale,
    0.032 * body.charScale,
    () => new THREE.Vector3(0, -1, 0)
  );
  if (bandGeo) {
    const bandMesh = createBoundSkinnedMesh(
      bandGeo,
      trimMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingPantsWaistband'
    );
    group.add(bandMesh);
    totalVerts += bandGeo.attributes.position.count;
    totalTris += bandGeo.attributes.position.count / 3;
  }

  // Crisp stitched hem cuff at bottom of each leg (constraint 1)
  const cuffGeo = buildTrimBandFromBoundaryEdges(
    boundaryEdges,
    new Set([1]),
    offsetFn,
    0.0022 * body.charScale,
    0.018 * body.charScale,
    () => new THREE.Vector3(0, 1, 0)
  );
  if (cuffGeo) {
    const cuffMesh = createBoundSkinnedMesh(
      cuffGeo,
      primMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingPantsCuff'
    );
    group.add(cuffMesh);
    totalVerts += cuffGeo.attributes.position.count;
    totalTris += cuffGeo.attributes.position.count / 3;
  }

  tagAsWardrobe(group, 'bottom', spec.kind);
  return {
    group,
    waistY,
    pantsWaistOffset: waistOffset + 0.003 * body.charScale,
    diag: {
      slot: 'bottom',
      kind: spec.kind,
      vertexCount: totalVerts,
      triangleCount: totalTris,
      minSignedClearance: verify.minSignedClearance,
      pushedVertices: verify.pushedVertices,
    },
  };
}

// ============================================================================
// 4. SHIRT (Conforming Torso + Seamless DQS Sleeves + Scooped Neckline + Collar)
// ============================================================================
function buildConformingShirt(
  body: BodySurfaceData,
  spec: GarmentTailoringSpec,
  layerCtx: { hasPants: boolean; pantsWaistY: number; pantsWaistOffset: number }
): {
  group: THREE.Group;
  shirtHemY: number;
  shirtWaistOffset: number;
  shirtChestOffset: number;
  diag: GarmentSlotDiagnostics;
} {
  const group = new THREE.Group();
  group.name = 'ConformingGarment_Shirt';
  const primMat = createConformingMaterial(spec.primaryColor, spec.materialKind, { doubleSide: true });
  const secMat = createConformingMaterial(spec.secondaryColor, spec.materialKind, {
    doubleSide: true,
    roughnessDelta: 0.03,
  });

  const hipsP = body.boneBindPos.get('Hips') ?? new THREE.Vector3(0, 0.92 * body.charScale, 0);
  const spineP = body.boneBindPos.get('Spine') ?? new THREE.Vector3(0, 1.06 * body.charScale, 0);
  const chestP = body.boneBindPos.get('Chest') ?? new THREE.Vector3(0, 1.24 * body.charScale, 0);
  const neckP = body.boneBindPos.get('Neck') ?? new THREE.Vector3(0, 1.44 * body.charScale, 0);
  const headP = body.boneBindPos.get('Head') ?? new THREE.Vector3(0, 1.58 * body.charScale, 0);
  const lSh = body.boneBindPos.get('LeftUpperArm') ?? new THREE.Vector3(0.18 * body.charScale, 1.36 * body.charScale, 0);
  const lEl = body.boneBindPos.get('LeftLowerArm') ?? new THREE.Vector3(0.36 * body.charScale, 1.18 * body.charScale, 0);
  const lWr = body.boneBindPos.get('LeftHand') ?? new THREE.Vector3(0.52 * body.charScale, 1.02 * body.charScale, 0);
  const rSh = body.boneBindPos.get('RightUpperArm') ?? new THREE.Vector3(-0.18 * body.charScale, 1.36 * body.charScale, 0);
  const rEl = body.boneBindPos.get('RightLowerArm') ?? new THREE.Vector3(-0.36 * body.charScale, 1.18 * body.charScale, 0);
  const rWr = body.boneBindPos.get('RightHand') ?? new THREE.Vector3(-0.52 * body.charScale, 1.02 * body.charScale, 0);

  const lUpperLen = Math.max(0.08, lSh.distanceTo(lEl));
  const lLowerLen = Math.max(0.08, lEl.distanceTo(lWr));
  const rUpperLen = Math.max(0.08, rSh.distanceTo(rEl));
  const rLowerLen = Math.max(0.08, rEl.distanceTo(rWr));
  const lUpperDir = lEl.clone().sub(lSh).normalize();
  const lLowerDir = lWr.clone().sub(lEl).normalize();
  const rUpperDir = rEl.clone().sub(rSh).normalize();
  const rLowerDir = rWr.clone().sub(rEl).normalize();

  // Compute smooth arm arc-length progress [0..1] along each arm (0 = shoulder, 0.5 = elbow, 1 = wrist)
  const evalArmProgress = (
    px: number,
    py: number,
    pz: number,
    sh: THREE.Vector3,
    el: THREE.Vector3,
    uDir: THREE.Vector3,
    lDir: THREE.Vector3,
    uLen: number,
    lLen: number
  ): number => {
    const dx = px - sh.x;
    const dy = py - sh.y;
    const dz = pz - sh.z;
    const projU = dx * uDir.x + dy * uDir.y + dz * uDir.z;
    if (projU <= uLen) {
      return projU / (uLen + lLen);
    }
    const ex = px - el.x;
    const ey = py - el.y;
    const ez = pz - el.z;
    const projL = Math.max(0, ex * lDir.x + ey * lDir.y + ez * lDir.z);
    return (uLen + projL) / (uLen + lLen);
  };

  const waistY = THREE.MathUtils.lerp(hipsP.y, spineP.y, 0.56);
  const hemT = THREE.MathUtils.clamp(spec.hemLength, 0.1, 1.0);
  // hemLength = 0.2 -> cropped near waist, 0.65 -> classic tee over upper hips, 1.0 -> tunic length
  const shirtHemY = THREE.MathUtils.lerp(
    waistY + 0.03 * body.charScale,
    hipsP.y - 0.08 * body.charScale,
    hemT
  );

  // Measure the character's actual slender neck column so the neck hole hugs the neck cleanly
  // and NEVER slices off the top of the shoulders or climbs onto the chin!
  const neckOnlyBones = makeBoneSet(body, ['Neck']);
  const neckColumnY = THREE.MathUtils.lerp(neckP.y, headP.y, 0.16);
  const rawNeckContour = samplePolarContourAtY(
    body,
    neckColumnY,
    0.024 * body.charScale,
    24,
    neckOnlyBones,
    0,
    neckP.z,
    0.052 * body.charScale
  );
  const maxSafeNeckR = Math.min(0.07 * body.charScale, Math.abs(lSh.x) * 0.42);
  let measuredNeckR = 0;
  for (let i = 0; i < rawNeckContour.length; i++) {
    measuredNeckR += Math.min(rawNeckContour[i], maxSafeNeckR);
  }
  measuredNeckR = THREE.MathUtils.clamp(
    measuredNeckR / rawNeckContour.length,
    0.042 * body.charScale,
    maxSafeNeckR
  );

  // Measure actual top-of-shoulder/trapezius height just outside the neck so the upward funnel
  // cleanly cuts the entire neck & chin away while keeping both shoulders 100% seamlessly covered!
  let trapSurfaceY = THREE.MathUtils.lerp(lSh.y, neckP.y, 0.72);
  let trapSamples = 0;
  let trapSumY = 0;
  for (let i = 0; i < body.vertexCount; i++) {
    const px = body.positions[i * 3];
    const py = body.positions[i * 3 + 1];
    const pz = body.positions[i * 3 + 2];
    const ny = body.smoothNormals[i * 3 + 1];
    if (
      ny > 0.55 &&
      Math.abs(px) > measuredNeckR * 1.1 &&
      Math.abs(px) < Math.abs(lSh.x) * 0.78 &&
      Math.abs(pz - neckP.z) < 0.045 * body.charScale &&
      py > lSh.y - 0.02 * body.charScale &&
      py < headP.y - 0.06 * body.charScale
    ) {
      trapSumY += py;
      trapSamples++;
    }
  }
  if (trapSamples >= 4) {
    trapSurfaceY = trapSumY / trapSamples;
  }

  // Upward-Flaring 3D Elliptical Neck Hole Cutout centered on the neck axis (0, neckP.z):
  // - Below punchAnchorY: smooth oval crew/scoop cutout
  // - Above punchAnchorY: funnels sharply outward so NO neck/jaw/chin vertex can ever survive!
  // - On shoulders (|x| > neckHoleRx, py <= punchAnchorY): ALWAYS >= 0 (100% seamless shoulder coverage!)
  const neckOpenT = THREE.MathUtils.clamp(spec.neckOpening, 0.0, 1.0);
  const neckHoleRx = Math.min(
    measuredNeckR + THREE.MathUtils.lerp(0.019, 0.074, neckOpenT) * body.charScale,
    Math.abs(lSh.x) * 0.76
  );
  const neckHoleRzFront = measuredNeckR + THREE.MathUtils.lerp(0.021, 0.084, neckOpenT) * body.charScale;
  const neckHoleRzBack = measuredNeckR + THREE.MathUtils.lerp(0.016, 0.044, neckOpenT) * body.charScale;
  const punchAnchorY = trapSurfaceY + 0.008 * body.charScale;
  const frontScoopDrop = THREE.MathUtils.lerp(0.028, 0.108, neckOpenT) * body.charScale;
  const backScoopDrop = THREE.MathUtils.lerp(0.016, 0.044, neckOpenT) * body.charScale;

  const evalNeckHoleConstraint = (v: ClippedVertex): number => {
    const dx = v.px;
    const dz = v.pz - neckP.z;
    const isFront = dz >= 0;
    const above = Math.max(0, v.py - punchAnchorY);
    const funnel = 1 + above / (0.016 * body.charScale);
    const rx = neckHoleRx * funnel;
    const rz = (isFront ? neckHoleRzFront : neckHoleRzBack) * funnel;
    const drop = isFront ? frontScoopDrop : backScoopDrop;
    const sDown = Math.max(0, (punchAnchorY - v.py) / Math.max(0.012, drop));
    return Math.hypot(dx / rx, dz / rz, sDown) - 1.0;
  };

  const sleeveLenT = THREE.MathUtils.clamp(spec.sleeveLength, 0, 0.96);
  // 0 = sleeveless shoulder strap, 0.32 = classic short-sleeve tee, 0.96 = full wrist-length sleeve
  const sleeveCutoff = sleeveLenT < 0.04 ? 0.04 : THREE.MathUtils.lerp(0.14, 0.92, sleeveLenT);

  const fitNorm = THREE.MathUtils.clamp((spec.bodyFit + 0.25) / 1.25, 0, 1);
  const sleeveFitNorm = THREE.MathUtils.clamp((spec.sleeveFit + 0.25) / 1.25, 0, 1);
  const sleeveHoleNorm = THREE.MathUtils.clamp(spec.sleeveOpening ?? 0.22, 0, 1);
  const hemHoleNorm = THREE.MathUtils.clamp((spec.hemFlare + 0.25) / 1.25, 0, 1);

  const chestOffset = THREE.MathUtils.lerp(0.0095, 0.026, fitNorm) * body.charScale;
  const lowerEaseOffset = THREE.MathUtils.lerp(0.0105, 0.032, fitNorm) * body.charScale;
  const sleeveOffset = THREE.MathUtils.lerp(0.0085, 0.024, sleeveFitNorm) * body.charScale;
  // Definite radial opening ease/flare for Neck Hole, Sleeve Holes, and Bottom Shirt Hole
  const neckHoleLipEase = THREE.MathUtils.lerp(0.0, 0.01, neckOpenT) * body.charScale;
  const sleeveHoleRadialFlare = THREE.MathUtils.lerp(0.0, 0.052, sleeveHoleNorm) * body.charScale;
  const hemHoleRadialFlare = THREE.MathUtils.lerp(0.0, 0.068, hemHoleNorm) * body.charScale;

  const headBones = makeBoneSet(body, ['Head']);
  const leftArmBones = makeBoneSet(body, ['LeftUpperArm', 'LeftLowerArm', 'LeftHand']);
  const rightArmBones = makeBoneSet(body, ['RightUpperArm', 'RightLowerArm', 'RightHand']);
  const lowerLegBones = makeBoneSet(body, ['LeftLowerLeg', 'RightLowerLeg', 'LeftFoot', 'RightFoot']);

  const evalVertexArmProg = (v: ClippedVertex): { side: -1 | 0 | 1; prog: number } => {
    const lw = getBoneWeightForClipped(v, leftArmBones);
    const rw = getBoneWeightForClipped(v, rightArmBones);
    if (lw > 0.28 && v.px > lSh.x * 0.58) {
      return {
        side: 1,
        prog: evalArmProgress(v.px, v.py, v.pz, lSh, lEl, lUpperDir, lLowerDir, lUpperLen, lLowerLen),
      };
    }
    if (rw > 0.28 && v.px < rSh.x * 0.58) {
      return {
        side: -1,
        prog: evalArmProgress(v.px, v.py, v.pz, rSh, rEl, rUpperDir, rLowerDir, rUpperLen, rLowerLen),
      };
    }
    return { side: 0, prog: 0 };
  };

  const evalArmConstraint = (v: ClippedVertex): number => {
    const a = evalVertexArmProg(v);
    if (a.side !== 0) {
      return sleeveCutoff - a.prog;
    }
    return 1;
  };

  // Keep shirt bottom hem on the clean torso/pelvis shell (excluding buried leg sub-shells!)
  const safeShirtHemY = Math.max(shirtHemY, hipsP.y - 0.055 * body.charScale);

  const { triangles, boundaryEdges } = clipBodyTrianglesByConstraints(
    body,
    (vi) => {
      // Never extrude buried LeftLeg / RightLeg sub-shell caps into the shirt bottom!
      const role = body.vertexShellRole[vi];
      if (role === 3 || role === 4) return false;
      const py = body.positions[vi * 3 + 1];
      if (py > punchAnchorY + 0.045 * body.charScale || py < safeShirtHemY - 0.08 * body.charScale) return false;
      if (getBoneWeightForVertex(body, vi, headBones) > 0.4) return false;
      if (getBoneWeightForVertex(body, vi, lowerLegBones) > 0.35) return false;
      return true;
    },
    [
      evalNeckHoleConstraint,                                // constraint 0: definite elliptical neck hole
      (v) => v.py - safeShirtHemY,                           // constraint 1: definite bottom shirt hole
      evalArmConstraint,                                     // constraint 2: definite left/right sleeve holes
      (v) => 0.4 - getBoneWeightForClipped(v, headBones),
    ]
  );

  const torsoSpan = Math.max(0.18 * body.charScale, punchAnchorY - safeShirtHemY);
  const minPantsOverlay = layerCtx.hasPants ? layerCtx.pantsWaistOffset + 0.0065 * body.charScale : 0;
  const torsoCenterZ = hipsP.z;

  const offsetFn = (v: ClippedVertex) => {
    const armW = getBoneWeightForClipped(v, leftArmBones) + getBoneWeightForClipped(v, rightArmBones);
    const downT = THREE.MathUtils.clamp((punchAnchorY - v.py) / torsoSpan, 0, 1);

    // Base torso offset
    let d = THREE.MathUtils.lerp(chestOffset, lowerEaseOffset, THREE.MathUtils.smoothstep(downT, 0.22, 0.85));

    // Neck Hole Opening subtle ease right near collar rim
    const neckField = evalNeckHoleConstraint(v);
    if (neckField >= 0 && neckField < 0.35) {
      const neckProx = 1 - neckField / 0.35;
      d += neckHoleLipEase * neckProx;
    }

    // Smooth shoulder transition + axis-perpendicular Sleeve Hole Opening flare near cuff only
    let extraX = 0;
    let extraY = 0;
    let extraZ = 0;
    if (armW > 0.28) {
      const armInfo = evalVertexArmProg(v);
      const armBlend = THREE.MathUtils.clamp((armW - 0.28) / 0.42, 0, 1);
      // Match chestOffset at shoulder junction (prog <= 0.14) so shoulder transitions smoothly into sleeve
      const sleeveEaseBlend = armInfo.side !== 0 ? THREE.MathUtils.smoothstep(armInfo.prog, 0.08, 0.24) : 0;
      const targetArmD = THREE.MathUtils.lerp(chestOffset, sleeveOffset, sleeveEaseBlend);
      d = THREE.MathUtils.lerp(d, targetArmD, armBlend);

      if (armInfo.side !== 0) {
        const cuffZoneStart = Math.max(0.14, sleeveCutoff - Math.min(0.26, sleeveCutoff * 0.62));
        const cuffProx = THREE.MathUtils.smoothstep(armInfo.prog, cuffZoneStart, sleeveCutoff);
        if (cuffProx > 0.001) {
          const sh = armInfo.side > 0 ? lSh : rSh;
          const el = armInfo.side > 0 ? lEl : rEl;
          const uDir = armInfo.side > 0 ? lUpperDir : rUpperDir;
          const lDir = armInfo.side > 0 ? lLowerDir : rLowerDir;
          const uLen = armInfo.side > 0 ? lUpperLen : rUpperLen;
          const relX = v.px - sh.x, relY = v.py - sh.y, relZ = v.pz - sh.z;
          const projU = relX * uDir.x + relY * uDir.y + relZ * uDir.z;
          let axPtX: number, axPtY: number, axPtZ: number;
          if (projU <= uLen) {
            axPtX = sh.x + uDir.x * projU;
            axPtY = sh.y + uDir.y * projU;
            axPtZ = sh.z + uDir.z * projU;
          } else {
            const projL = Math.max(0, (v.px - el.x) * lDir.x + (v.py - el.y) * lDir.y + (v.pz - el.z) * lDir.z);
            axPtX = el.x + lDir.x * projL;
            axPtY = el.y + lDir.y * projL;
            axPtZ = el.z + lDir.z * projL;
          }
          const rx = v.px - axPtX, ry = v.py - axPtY, rz = v.pz - axPtZ;
          const rLen = Math.hypot(rx, ry, rz);
          if (rLen > 1e-5) {
            const amt = sleeveHoleRadialFlare * cuffProx * armBlend;
            extraX += (rx / rLen) * amt;
            extraY += (ry / rLen) * amt;
            extraZ += (rz / rLen) * amt;
          }
        }
      }
    }

    // Bottom Shirt Hole horizontal radial flare/tightening around torso axis
    const hemProx = THREE.MathUtils.smoothstep(downT, 0.44, 1.0);
    if (hemProx > 0.001 && armW < 0.45) {
      const torsoW = 1 - THREE.MathUtils.clamp(armW / 0.45, 0, 1);
      const hdx = v.px;
      const hdz = v.pz - torsoCenterZ;
      const hLen = Math.hypot(hdx, hdz);
      if (hLen > 1e-5) {
        const amt = hemHoleRadialFlare * hemProx * torsoW;
        extraX += (hdx / hLen) * amt;
        extraZ += (hdz / hLen) * amt;
      }
    }

    // Layering guarantee: wherever shirt overlaps pants below pantsWaistY, stay cleanly outside pants!
    if (layerCtx.hasPants && v.py <= layerCtx.pantsWaistY + 0.03 * body.charScale) {
      const blend = THREE.MathUtils.smoothstep(
        layerCtx.pantsWaistY + 0.03 * body.charScale - v.py,
        0,
        0.045 * body.charScale
      );
      d = Math.max(d, THREE.MathUtils.lerp(d, Math.max(d, minPantsOverlay), blend));
    }

    d = Math.max(0.0075 * body.charScale, d);
    return new THREE.Vector3(
      v.px + v.nx * d + extraX,
      v.py + v.ny * d + extraY,
      v.pz + v.nz * d + extraZ
    );
  };

  const minClear = Math.max(0.0075 * body.charScale, Math.min(chestOffset, sleeveOffset) * 0.78);
  const shirtGeo = buildSkinnedGeometryFromTriangles(triangles, offsetFn);
  // Volume-preserving Taubin cloth smoothing removes voxel bumps without shrinking into skin or pants!
  smoothClothShellGeometry(shirtGeo, 2, 0.36);
  const verify = enforceSurfaceClearance(shirtGeo, body, (_px, py, _pz) => {
    if (layerCtx.hasPants && py <= layerCtx.pantsWaistY + 0.03 * body.charScale) {
      const blend = THREE.MathUtils.smoothstep(
        layerCtx.pantsWaistY + 0.03 * body.charScale - py,
        0,
        0.04 * body.charScale
      );
      return Math.max(minClear, THREE.MathUtils.lerp(minClear, minPantsOverlay + 0.002 * body.charScale, blend));
    }
    return minClear;
  });

  const shirtMesh = createBoundSkinnedMesh(
    shirtGeo,
    primMat,
    body.skeleton,
    body.bindMatrix,
    'ConformingShirtMesh'
  );
  group.add(shirtMesh);

  let totalVerts = shirtGeo.attributes.position.count;
  let totalTris = totalVerts / 3;

  // 1. Sleek Closed-Loop Ribbed Crew-Neck Collar around the definite neck hole (constraint 0)
  const collarGeo = buildClosedLoopTrimTube(
    boundaryEdges,
    0,
    offsetFn,
    body,
    {
      center: new THREE.Vector3(0, punchAnchorY, neckP.z),
      axis: new THREE.Vector3(0, 1, 0),
      segments: 48,
      radiusNormal: 0.0046 * body.charScale,
      radiusAlong: 0.0088 * body.charScale,
      alongShift: -0.0015 * body.charScale,
      outwardLift: 0.62,
      minClearance: minClear + 0.003 * body.charScale,
      fallbackBone: 'Chest',
    }
  );
  if (collarGeo) {
    const collarMesh = createBoundSkinnedMesh(
      collarGeo,
      secMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingShirtCollar'
    );
    group.add(collarMesh);
    totalVerts += collarGeo.attributes.position.count;
    totalTris += collarGeo.index ? collarGeo.index.count / 3 : collarGeo.attributes.position.count / 3;
  }

  // 2. Sleek Closed-Loop Stitched Bottom Hem around the bottom shirt hole (constraint 1)
  const hemBandGeo = buildClosedLoopTrimTube(
    boundaryEdges,
    1,
    offsetFn,
    body,
    {
      center: new THREE.Vector3(0, safeShirtHemY, torsoCenterZ),
      axis: new THREE.Vector3(0, 1, 0),
      segments: 48,
      radiusNormal: 0.0032 * body.charScale,
      radiusAlong: 0.0072 * body.charScale,
      alongShift: 0.0025 * body.charScale,
      minClearance: Math.max(minClear * 0.88, minPantsOverlay * 0.95),
      fallbackBone: 'Spine',
    }
  );
  if (hemBandGeo) {
    const hemBandMesh = createBoundSkinnedMesh(
      hemBandGeo,
      primMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingShirtHem'
    );
    group.add(hemBandMesh);
    totalVerts += hemBandGeo.attributes.position.count;
    totalTris += hemBandGeo.index ? hemBandGeo.index.count / 3 : hemBandGeo.attributes.position.count / 3;
  }

  // 3. Sleek Closed-Loop Ribbed Sleeve Cuffs around both left & right sleeve holes (constraint 2)
  const buildSleeveCuffSide = (side: 1 | -1) => {
    const sh = side > 0 ? lSh : rSh;
    const el = side > 0 ? lEl : rEl;
    const uDir = side > 0 ? lUpperDir : rUpperDir;
    const lDir = side > 0 ? lLowerDir : rLowerDir;
    const uLen = side > 0 ? lUpperLen : rUpperLen;
    const lLen = side > 0 ? lLowerLen : rLowerLen;
    const targetDist = sleeveCutoff * (uLen + lLen);
    const cuffCenter =
      targetDist <= uLen
        ? sh.clone().addScaledVector(uDir, targetDist)
        : el.clone().addScaledVector(lDir, targetDist - uLen);
    const cuffAxis = targetDist <= uLen ? uDir : lDir;

    const cuffGeo = buildClosedLoopTrimTube(
      boundaryEdges,
      2,
      offsetFn,
      body,
      {
        center: cuffCenter,
        axis: cuffAxis,
        segments: 32,
        radiusNormal: 0.0032 * body.charScale,
        radiusAlong: 0.0074 * body.charScale,
        alongShift: -0.0025 * body.charScale,
        minClearance: minClear * 0.88,
        fallbackBone: side > 0 ? 'LeftUpperArm' : 'RightUpperArm',
        filterEdge: (pA, pB) => (side > 0 ? pA.x > 0 && pB.x > 0 : pA.x < 0 && pB.x < 0),
      }
    );
    if (cuffGeo) {
      const cuffMesh = createBoundSkinnedMesh(
        cuffGeo,
        secMat,
        body.skeleton,
        body.bindMatrix,
        side > 0 ? 'ConformingShirtSleeveCuff_Left' : 'ConformingShirtSleeveCuff_Right'
      );
      group.add(cuffMesh);
      totalVerts += cuffGeo.attributes.position.count;
      totalTris += cuffGeo.index ? cuffGeo.index.count / 3 : cuffGeo.attributes.position.count / 3;
    }
  };
  buildSleeveCuffSide(1);
  buildSleeveCuffSide(-1);

  // Optional chest pocket conformed onto left front chest surface
  if (spec.hasPockets) {
    const pocketX = 0.072 * body.charScale;
    const pocketY = THREE.MathUtils.lerp(chestP.y, lSh.y, 0.35);
    const pocketW = 0.056 * body.charScale;
    const pocketH = 0.064 * body.charScale;
    const pocketGeo = new THREE.BoxGeometry(pocketW, pocketH, 0.006 * body.charScale, 4, 4, 1);
    const pPos = pocketGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      const lx = pPos.getX(i);
      const ly = pPos.getY(i);
      const lz = pPos.getZ(i);
      const wx = pocketX + lx;
      const wy = pocketY + ly;
      const hit = findNearestBodyVertex(body, wx, wy, 0.25 * body.charScale, 4);
      const surfZ = hit.index >= 0 ? body.positions[hit.index * 3 + 2] : 0.12 * body.charScale;
      pPos.setXYZ(i, wx, wy, surfZ + chestOffset + 0.005 * body.charScale + lz);
    }
    pocketGeo.computeVertexNormals();
    assignNearestBodySkinWeights(pocketGeo, body, 'Chest');
    const pocketMesh = createBoundSkinnedMesh(
      pocketGeo,
      secMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingShirtPocket'
    );
    group.add(pocketMesh);
    totalVerts += pPos.count;
    totalTris += pPos.count / 3;
  }

  tagAsWardrobe(group, 'top', spec.kind);
  return {
    group,
    shirtHemY,
    shirtWaistOffset: Math.max(lowerEaseOffset, minPantsOverlay) + 0.002 * body.charScale,
    shirtChestOffset: chestOffset,
    diag: {
      slot: 'top',
      kind: spec.kind,
      vertexCount: totalVerts,
      triangleCount: totalTris,
      minSignedClearance: verify.minSignedClearance,
      pushedVertices: verify.pushedVertices,
    },
  };
}

// ============================================================================
// 5. SHOES (Sculpted Sneaker Built Around Exact Measured 3D Foot Hull)
// ============================================================================
function buildConformingShoes(
  body: BodySurfaceData,
  spec: GarmentTailoringSpec,
  layerCtx: { sockOuterOffset: number }
): { group: THREE.Group; diag: GarmentSlotDiagnostics } {
  const group = new THREE.Group();
  group.name = 'ConformingGarment_Shoes';

  const primMat = createConformingMaterial(spec.primaryColor, spec.materialKind);
  const soleMat = createConformingMaterial(spec.secondaryColor, 'leather', { roughnessDelta: 0.14 });
  const trimMat = createConformingMaterial(spec.trimColor, 'cotton');

  const fitNorm = THREE.MathUtils.clamp((spec.bodyFit + 0.25) / 1.25, 0, 1);
  const sockPad = layerCtx.sockOuterOffset > 0 ? layerCtx.sockOuterOffset + 0.0025 * body.charScale : 0;
  const wallMargin = THREE.MathUtils.lerp(0.0072, 0.0155, fitNorm) * body.charScale + sockPad;

  let totalVerts = 0;
  let totalTris = 0;
  let globalMinClear = Infinity;
  let globalPushed = 0;

  (['Left', 'Right'] as const).forEach((side) => {
    const footBoneName = `${side}Foot`;
    const shinBoneName = `${side}LowerLeg`;
    const footBoneIdx = body.boneIndexByName.get(footBoneName) ?? 0;
    const shinBoneIdx = body.boneIndexByName.get(shinBoneName) ?? footBoneIdx;
    const anklePos = body.boneBindPos.get(footBoneName) ?? new THREE.Vector3(side === 'Left' ? 0.1 : -0.1, 0.08 * body.charScale, 0);

    const footSet = makeBoneSet(body, [footBoneName]);
    const footVerts: THREE.Vector3[] = [];
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;

    const pos = body.positions;
    for (let i = 0; i < body.vertexCount; i++) {
      const py = pos[i * 3 + 1];
      if (py > anklePos.y + 0.045 * body.charScale) continue;
      if (getBoneWeightForVertex(body, i, footSet) < 0.35) continue;
      const px = pos[i * 3];
      const pz = pos[i * 3 + 2];
      // Guard side polarity
      if (side === 'Left' && px < -0.02 * body.charScale) continue;
      if (side === 'Right' && px > 0.02 * body.charScale) continue;
      footVerts.push(new THREE.Vector3(px, py, pz));
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }

    if (footVerts.length < 6) {
      minX = anklePos.x - 0.036 * body.charScale;
      maxX = anklePos.x + 0.036 * body.charScale;
      minY = 0;
      maxY = anklePos.y + 0.015 * body.charScale;
      minZ = anklePos.z - 0.045 * body.charScale;
      maxZ = anklePos.z + 0.125 * body.charScale;
    }

    const centerX = (minX + maxX) * 0.5;
    const halfW = Math.max(0.032 * body.charScale, (maxX - minX) * 0.5) + wallMargin;
    const heelZ = minZ - wallMargin * 1.05;
    const toeZ = maxZ + wallMargin * 1.45 + 0.008 * body.charScale;
    const footLen = Math.max(0.145 * body.charScale, toeZ - heelZ);
    const soleThick = 0.015 * body.charScale;
    const soleBottomY = Math.max(0, minY - 0.003 * body.charScale);
    const soleTopY = soleBottomY + soleThick;
    const collarY = Math.max(anklePos.y + 0.012 * body.charScale, soleTopY + 0.052 * body.charScale);

    // Measure actual longitudinal foot height profile maxY(u) and width profile halfW(u) along Z
    const zSlices = 14;
    const profMaxY = new Float32Array(zSlices);
    const profHalfW = new Float32Array(zSlices);
    for (let s = 0; s < zSlices; s++) {
      const u = s / (zSlices - 1);
      // Natural sleek sneaker silhouette floor
      profMaxY[s] = soleTopY + THREE.MathUtils.lerp(0.052, 0.034, Math.pow(u, 1.3)) * body.charScale;
      profHalfW[s] = halfW * THREE.MathUtils.lerp(0.84, 0.96, Math.sin(u * Math.PI * 0.78));
    }
    for (let i = 0; i < footVerts.length; i++) {
      const fv = footVerts[i];
      const u = THREE.MathUtils.clamp((fv.z - heelZ) / footLen, 0, 1);
      const b = Math.min(zSlices - 1, Math.floor(u * (zSlices - 1)));
      const reqY = fv.y + wallMargin * 1.2;
      const reqW = Math.abs(fv.x - centerX) + wallMargin * 1.15;
      for (let db = -1; db <= 2; db++) {
        const idx = THREE.MathUtils.clamp(b + db, 0, zSlices - 1);
        if (reqY > profMaxY[idx]) profMaxY[idx] = reqY;
        if (reqW > profHalfW[idx]) profHalfW[idx] = reqW;
      }
    }

    // 1. Sculpted Sneaker Upper (parametric closed hull along Z slices x radial arch)
    const radialSegs = 22;
    const upperPos: number[] = [];
    const upperIdx: number[] = [];
    const ringCount = zSlices;
    for (let s = 0; s < ringCount; s++) {
      const u = s / (ringCount - 1);
      const z = heelZ + u * footLen;
      const wCap = Math.sin(Math.pow(u, 0.62) * Math.PI);
      const sliceHalfW = s === 0
        ? Math.max(profHalfW[s] * 0.72, halfW * 0.62)
        : s === ringCount - 1
          ? Math.max(profHalfW[s] * 0.68, halfW * 0.55)
          : Math.max(profHalfW[s], halfW * (0.62 + 0.38 * wCap));
      const domeH = Math.max(0.036 * body.charScale, profMaxY[s] - soleTopY);
      // Generous rounded toe box + elevated ankle collar around instep/heel
      const isCollarZone = u > 0.14 && u < 0.48;
      const topHeight = isCollarZone
        ? Math.max(domeH, collarY - soleTopY)
        : domeH;

      for (let r = 0; r <= radialSegs; r++) {
        const theta = (r / radialSegs) * Math.PI; // 0 = +X sole edge, PI/2 = top center, PI = -X sole edge
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const x = centerX + cosT * sliceHalfW;
        // Full rounded sneaker vamp cross-section (generous side wall + domed toe box)
        const archSin = Math.pow(Math.max(0, sinT), 0.58);
        const y = soleTopY - 0.004 * body.charScale + archSin * topHeight;
        upperPos.push(x, y, z);
      }
    }

    const rowStride = radialSegs + 1;
    // Outward-facing CCW winding: as r increases (+X -> top -> -X) and s increases (-Z -> +Z),
    // tangent_r x tangent_s points OUTWARD, so (a, b, c) and (b, d, c) face outward!
    for (let s = 0; s < ringCount - 1; s++) {
      for (let r = 0; r < radialSegs; r++) {
        const a = s * rowStride + r;
        const b = a + 1;
        const c = (s + 1) * rowStride + r;
        const d = c + 1;
        upperIdx.push(a, b, c, b, d, c);
      }
    }
    // Close heel (-Z, outward normal -Z) & toe (+Z, outward normal +Z) end-caps
    const heelCenterIdx = upperPos.length / 3;
    upperPos.push(centerX, soleTopY + 0.024 * body.charScale, heelZ - 0.008 * body.charScale);
    const toeCenterIdx = upperPos.length / 3;
    upperPos.push(centerX, soleTopY + 0.02 * body.charScale, toeZ + 0.012 * body.charScale);
    for (let r = 0; r < radialSegs; r++) {
      upperIdx.push(heelCenterIdx, r + 1, r);
      const lastStart = (ringCount - 1) * rowStride;
      upperIdx.push(toeCenterIdx, lastStart + r, lastStart + r + 1);
    }

    const upperGeo = new THREE.BufferGeometry();
    upperGeo.setAttribute('position', new THREE.Float32BufferAttribute(upperPos, 3));
    upperGeo.setIndex(upperIdx);
    upperGeo.computeVertexNormals();

    // Verify & push out any vertex that comes closer than wallMargin * 0.85 to actual foot skin (+ sock thickness)!
    const verifyUpper = enforceSurfaceClearance(
      upperGeo,
      body,
      Math.max(0.0085 * body.charScale + sockPad, wallMargin * 0.85),
      (_px, py) => py <= soleBottomY + 0.004 * body.charScale
    );
    if (verifyUpper.minSignedClearance < globalMinClear) {
      globalMinClear = verifyUpper.minSignedClearance;
    }
    globalPushed += verifyUpper.pushedVertices;

    // Skin upper to foot bone (blended softly with shin bone near top of ankle collar)
    const uPosAttr = upperGeo.attributes.position as THREE.BufferAttribute;
    const uSI = new Uint16Array(uPosAttr.count * 4);
    const uSW = new Float32Array(uPosAttr.count * 4);
    for (let i = 0; i < uPosAttr.count; i++) {
      const py = uPosAttr.getY(i);
      const shinBlend = THREE.MathUtils.clamp((py - anklePos.y) / (0.065 * body.charScale), 0, 0.35);
      uSI[i * 4] = footBoneIdx;
      uSI[i * 4 + 1] = shinBoneIdx;
      uSW[i * 4] = 1 - shinBlend;
      uSW[i * 4 + 1] = shinBlend;
    }
    upperGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(uSI, 4));
    upperGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(uSW, 4));

    const upperMesh = createBoundSkinnedMesh(
      upperGeo,
      primMat,
      body.skeleton,
      body.bindMatrix,
      `ConformingShoeUpper_${side}`
    );
    group.add(upperMesh);
    totalVerts += uPosAttr.count;
    totalTris += upperIdx.length / 3;

    // 2. Sculpted Rubber Outsole wrapping the full shoe footprint
    const soleShape = new THREE.Shape();
    const soleSegs = 28;
    const solePad = 0.0045 * body.charScale;
    for (let i = 0; i <= soleSegs; i++) {
      const ang = (i / soleSegs) * Math.PI * 2;
      const u = THREE.MathUtils.clamp((Math.sin(ang) + 1) * 0.5, 0, 1);
      const b = Math.min(zSlices - 1, Math.floor(u * (zSlices - 1)));
      const rx = profHalfW[b] + solePad;
      const px = Math.cos(ang) * rx;
      const pz = heelZ + u * (footLen + solePad * 1.4) - solePad * 0.5;
      if (i === 0) soleShape.moveTo(px, pz);
      else soleShape.lineTo(px, pz);
    }
    const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
      depth: soleThick,
      bevelEnabled: true,
      bevelThickness: 0.003 * body.charScale,
      bevelSize: 0.003 * body.charScale,
      bevelSegments: 2,
    });
    // ExtrudeGeometry builds in XY plane and extrudes along +Z -> rotate to XZ plane and extrude along +Y
    soleGeo.rotateX(Math.PI / 2);
    // After rotateX(+PI/2): (x, y_shape, z_extrude) -> (x, -z_extrude, y_shape)
    // Translate so bottom rests at soleBottomY and X centers on centerX
    soleGeo.computeBoundingBox();
    const sBox = soleGeo.boundingBox!;
    soleGeo.translate(centerX, soleBottomY - sBox.min.y, 0);
    assignSingleBoneSkinWeights(soleGeo, footBoneIdx);

    const soleMesh = createBoundSkinnedMesh(
      soleGeo,
      soleMat,
      body.skeleton,
      body.bindMatrix,
      `ConformingShoeSole_${side}`
    );
    group.add(soleMesh);
    totalVerts += soleGeo.attributes.position.count;
    totalTris += (soleGeo.index ? soleGeo.index.count : soleGeo.attributes.position.count) / 3;

    // 3. Padded Ankle Collar Ring + Lace Bars
    const collarRingGeo = new THREE.TorusGeometry(
      halfW * 0.78,
      0.011 * body.charScale,
      10,
      24
    );
    collarRingGeo.rotateX(Math.PI / 2);
    collarRingGeo.scale(1.0, 0.85, 1.18);
    collarRingGeo.translate(
      centerX,
      collarY - 0.005 * body.charScale,
      anklePos.z + 0.005 * body.charScale
    );
    assignSingleBoneSkinWeights(collarRingGeo, footBoneIdx);
    const collarRingMesh = createBoundSkinnedMesh(
      collarRingGeo,
      trimMat,
      body.skeleton,
      body.bindMatrix,
      `ConformingShoeCollar_${side}`
    );
    group.add(collarRingMesh);
    totalVerts += collarRingGeo.attributes.position.count;
    totalTris += (collarRingGeo.index ? collarRingGeo.index.count : collarRingGeo.attributes.position.count) / 3;

    // 3 Crisp Lace Crossbars along the vamp instep
    for (let l = 0; l < 3; l++) {
      const lu = 0.48 + l * 0.11;
      const lb = Math.min(zSlices - 1, Math.floor(lu * (zSlices - 1)));
      const lz = heelZ + lu * footLen;
      const ly = profMaxY[lb] + 0.003 * body.charScale;
      const lw = profHalfW[lb] * 0.85;
      const laceGeo = new THREE.CapsuleGeometry(0.0038 * body.charScale, lw, 4, 8);
      laceGeo.rotateZ(Math.PI / 2);
      laceGeo.translate(centerX, ly, lz);
      assignSingleBoneSkinWeights(laceGeo, footBoneIdx);
      const laceMesh = createBoundSkinnedMesh(
        laceGeo,
        trimMat,
        body.skeleton,
        body.bindMatrix,
        `ConformingShoeLace_${side}_${l}`
      );
      group.add(laceMesh);
      totalVerts += laceGeo.attributes.position.count;
      totalTris += (laceGeo.index ? laceGeo.index.count : laceGeo.attributes.position.count) / 3;
    }
  });

  if (!Number.isFinite(globalMinClear)) globalMinClear = wallMargin;
  tagAsWardrobe(group, 'footwear', spec.kind);
  return {
    group,
    diag: {
      slot: 'footwear',
      kind: spec.kind,
      vertexCount: totalVerts,
      triangleCount: totalTris,
      minSignedClearance: globalMinClear,
      pushedVertices: globalPushed,
    },
  };
}

// ============================================================================
// 6. BELT (Waist-Contour Conformed Leather Strap + Flush Brass Buckle)
// ============================================================================
function buildConformingBelt(
  body: BodySurfaceData,
  spec: GarmentTailoringSpec,
  layerCtx: {
    waistY: number;
    hasPants: boolean;
    pantsWaistOffset: number;
    hasShirtAtWaist: boolean;
    shirtWaistOffset: number;
  }
): { group: THREE.Group; diag: GarmentSlotDiagnostics } {
  const group = new THREE.Group();
  group.name = 'ConformingGarment_Belt';
  const leatherMat = createConformingMaterial(spec.primaryColor, spec.materialKind);
  const buckleMat = createConformingMaterial(spec.secondaryColor, 'gold');

  const fitNorm = THREE.MathUtils.clamp((spec.bodyFit + 0.25) / 1.25, 0, 1);
  const baseLayer = Math.max(
    0.008 * body.charScale,
    layerCtx.hasPants ? layerCtx.pantsWaistOffset + 0.004 * body.charScale : 0,
    layerCtx.hasShirtAtWaist ? layerCtx.shirtWaistOffset + 0.0045 * body.charScale : 0
  );
  const radialMargin = baseLayer + THREE.MathUtils.lerp(0.002, 0.014, fitNorm) * body.charScale;
  const strapH = THREE.MathUtils.lerp(0.026, 0.056, THREE.MathUtils.clamp(spec.beltThickness, 0, 1)) * body.charScale;
  const strapThick = 0.009 * body.charScale;

  const torsoBones = makeBoneSet(body, ['Hips', 'Spine', 'Chest']);
  const bins = 40;
  const contour = samplePolarContourAtY(
    body,
    layerCtx.waistY,
    Math.max(0.03 * body.charScale, strapH * 0.65),
    bins,
    torsoBones,
    0,
    0,
    0.13 * body.charScale
  );

  // Build closed beveled strap loop around the exact sampled waist contour
  const pos: number[] = [];
  const idx: number[] = [];
  const yBot = layerCtx.waistY - strapH * 0.5;
  const yTop = layerCtx.waistY + strapH * 0.5;

  for (let i = 0; i <= bins; i++) {
    const b = i % bins;
    const ang = (b / bins) * Math.PI * 2;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const rIn = contour[b] + radialMargin;
    const rOut = rIn + strapThick;
    // 4 vertices per ring station: inner-bottom, outer-bottom, outer-top, inner-top
    pos.push(c * rIn, yBot, s * rIn);
    pos.push(c * rOut, yBot, s * rOut);
    pos.push(c * rOut, yTop, s * rOut);
    pos.push(c * rIn, yTop, s * rIn);
  }
  for (let i = 0; i < bins; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Outer wall (1-2)
    idx.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2);
    // Top rim (2-3)
    idx.push(a + 2, b + 2, b + 3, a + 2, b + 3, a + 3);
    // Bottom rim (0-1)
    idx.push(a + 0, b + 0, b + 1, a + 0, b + 1, a + 1);
    // Inner wall (3-0)
    idx.push(a + 3, b + 3, b + 0, a + 3, b + 0, a + 0);
  }

  const beltGeo = new THREE.BufferGeometry();
  beltGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  beltGeo.setIndex(idx);
  beltGeo.computeVertexNormals();
  const verify = enforceSurfaceClearance(beltGeo, body, radialMargin * 0.85);
  assignNearestBodySkinWeights(beltGeo, body, 'Hips');

  const beltMesh = createBoundSkinnedMesh(
    beltGeo,
    leatherMat,
    body.skeleton,
    body.bindMatrix,
    'ConformingBeltStrap'
  );
  group.add(beltMesh);

  let totalVerts = beltGeo.attributes.position.count;
  let totalTris = idx.length / 3;

  // Front brass buckle frame seated flush on +Z contour (angle = PI/2 -> bin = bins / 4)
  const frontBin = Math.floor(bins * 0.25);
  const frontZ = contour[frontBin] + radialMargin + strapThick + 0.004 * body.charScale;
  const bW = strapH * 1.28;
  const bH = strapH * 1.24;
  const barT = Math.max(0.006 * body.charScale, strapH * 0.22);

  const addBuckleBar = (w: number, h: number, d: number, x: number, y: number, z: number, name: string) => {
    const barGeo = new THREE.BoxGeometry(w, h, d);
    barGeo.translate(x, y, z);
    assignNearestBodySkinWeights(barGeo, body, 'Hips');
    const barMesh = createBoundSkinnedMesh(barGeo, buckleMat, body.skeleton, body.bindMatrix, name);
    group.add(barMesh);
    totalVerts += barGeo.attributes.position.count;
    totalTris += (barGeo.index ? barGeo.index.count : barGeo.attributes.position.count) / 3;
  };

  addBuckleBar(bW, barT, barT, 0, layerCtx.waistY + bH * 0.5 - barT * 0.5, frontZ, 'BeltBuckleTop');
  addBuckleBar(bW, barT, barT, 0, layerCtx.waistY - bH * 0.5 + barT * 0.5, frontZ, 'BeltBuckleBot');
  addBuckleBar(barT, bH, barT, -bW * 0.5 + barT * 0.5, layerCtx.waistY, frontZ, 'BeltBuckleLeft');
  addBuckleBar(barT, bH, barT, bW * 0.5 - barT * 0.5, layerCtx.waistY, frontZ, 'BeltBuckleRight');
  addBuckleBar(bW * 0.52, barT * 0.65, barT * 0.7, -bW * 0.14, layerCtx.waistY, frontZ + barT * 0.3, 'BeltBuckleProng');

  tagAsWardrobe(group, 'belt', spec.kind);
  return {
    group,
    diag: {
      slot: 'belt',
      kind: spec.kind,
      vertexCount: totalVerts,
      triangleCount: totalTris,
      minSignedClearance: verify.minSignedClearance,
      pushedVertices: verify.pushedVertices,
    },
  };
}

// ============================================================================
// 7. SCARF (Wrapped Knit Neck Coil + Chest-Conformed Draped Tails & Fringe)
// ============================================================================
function buildConformingScarf(
  body: BodySurfaceData,
  spec: GarmentTailoringSpec,
  layerCtx: { hasShirt: boolean; shirtChestOffset: number }
): { group: THREE.Group; diag: GarmentSlotDiagnostics } {
  const group = new THREE.Group();
  group.name = 'ConformingGarment_Scarf';

  const primMat = createConformingMaterial(spec.primaryColor, spec.materialKind);
  const secMat = createConformingMaterial(spec.secondaryColor, spec.materialKind);
  const trimMat = createConformingMaterial(spec.trimColor, spec.materialKind);

  const neckP = body.boneBindPos.get('Neck') ?? new THREE.Vector3(0, 1.44 * body.charScale, 0);
  const chestP = body.boneBindPos.get('Chest') ?? new THREE.Vector3(0, 1.24 * body.charScale, 0);
  const headP = body.boneBindPos.get('Head') ?? new THREE.Vector3(0, 1.58 * body.charScale, 0);
  const lSh = body.boneBindPos.get('LeftUpperArm') ?? new THREE.Vector3(0.18 * body.charScale, 1.36 * body.charScale, 0);

  const fitNorm = THREE.MathUtils.clamp((spec.bodyFit + 0.25) / 1.25, 0, 1);
  const drapeLenT = THREE.MathUtils.clamp(spec.hemLength, 0.1, 1.0);
  const waveAmp = THREE.MathUtils.clamp(spec.drapeWave, 0, 1);

  // Sample strictly around the slender neck column (above shoulders!) so scarf hugs the neck snugly
  const neckSampleY = THREE.MathUtils.lerp(neckP.y, headP.y, 0.12);
  const neckY = THREE.MathUtils.lerp(lSh.y, neckP.y, 0.82);
  const neckOnlyBones = makeBoneSet(body, ['Neck']);
  const bins = 36;
  const rawNeckContour = samplePolarContourAtY(
    body,
    neckSampleY,
    0.024 * body.charScale,
    bins,
    neckOnlyBones,
    0,
    neckP.z,
    0.056 * body.charScale
  );
  // Clamp outliers so trapezius/shoulder vertices never blow out the neck coil radius
  const maxNeckR = Math.max(0.088 * body.charScale, Math.abs(lSh.x) * 0.56);
  const neckContour = new Float32Array(bins);
  for (let i = 0; i < bins; i++) {
    neckContour[i] = Math.min(rawNeckContour[i], maxNeckR);
  }

  const shirtPad = layerCtx.hasShirt ? layerCtx.shirtChestOffset + 0.004 * body.charScale : 0;
  const neckClearance = THREE.MathUtils.lerp(0.006, 0.018, fitNorm) * body.charScale + shirtPad * 0.35;
  const coilRadius = THREE.MathUtils.lerp(0.017, 0.028, fitNorm) * body.charScale;

  let totalVerts = 0;
  let totalTris = 0;
  let globalMinClear = Infinity;
  let globalPushed = 0;

  // Build two lush slightly-tilted knit coils hugging the exact measured oval neck contour
  const buildNeckCoil = (
    yOffset: number,
    radBoost: number,
    tubeR: number,
    tiltX: number,
    mat: THREE.Material,
    name: string
  ) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < bins; i++) {
      const ang = (i / bins) * Math.PI * 2;
      const ripple = Math.sin(ang * 5 + yOffset * 40) * 0.003 * waveAmp * body.charScale;
      const r = neckContour[i] + neckClearance + tubeR * 0.92 + radBoost + ripple;
      const x = Math.cos(ang) * r;
      const z = neckP.z + Math.sin(ang) * r;
      const y = neckY + yOffset + Math.sin(ang) * tiltX * body.charScale;
      // Keep well below jaw/chin
      const maxSafeY = THREE.MathUtils.lerp(neckY, headP.y, 0.52);
      pts.push(new THREE.Vector3(x, Math.min(y, maxSafeY), z));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const tubeGeo = new THREE.TubeGeometry(curve, 48, tubeR, 12, true);
    const verify = enforceSurfaceClearance(tubeGeo, body, Math.max(0.006 * body.charScale, shirtPad * 0.5));
    if (verify.minSignedClearance < globalMinClear) globalMinClear = verify.minSignedClearance;
    globalPushed += verify.pushedVertices;
    assignNearestBodySkinWeights(tubeGeo, body, 'Neck');
    const mesh = createBoundSkinnedMesh(tubeGeo, mat, body.skeleton, body.bindMatrix, name);
    group.add(mesh);
    totalVerts += tubeGeo.attributes.position.count;
    totalTris += (tubeGeo.index ? tubeGeo.index.count : tubeGeo.attributes.position.count) / 3;
  };

  buildNeckCoil(0.008 * body.charScale, 0, coilRadius, 0.008, primMat, 'ScarfCoilUpper');
  buildNeckCoil(-coilRadius * 0.92, 0.005 * body.charScale, coilRadius * 0.92, -0.01, secMat, 'ScarfCoilLower');

  // Helper to sample front-most chest surface Z at (x, y) so draped tails rest ON TOP of chest/shirt!
  const sampleFrontSurfaceZ = (x: number, y: number): number => {
    let bestZ = -Infinity;
    const pos = body.positions;
    const tolX = 0.045 * body.charScale;
    const tolY = 0.04 * body.charScale;
    for (let i = 0; i < body.vertexCount; i++) {
      const py = pos[i * 3 + 1];
      if (Math.abs(py - y) > tolY) continue;
      const px = pos[i * 3];
      if (Math.abs(px - x) > tolX) continue;
      const pz = pos[i * 3 + 2];
      if (pz > bestZ) bestZ = pz;
    }
    return Number.isFinite(bestZ) ? bestZ : neckP.z + 0.12 * body.charScale;
  };

  // Build two overlapping draped front scarf tails conforming cleanly to front chest contour
  const chestDrop = Math.max(0.16 * body.charScale, (neckY - chestP.y) * 1.45) * THREE.MathUtils.lerp(0.62, 1.55, drapeLenT);
  const tailWidth = THREE.MathUtils.lerp(0.048, 0.072, fitNorm) * body.charScale;
  const tailThick = 0.012 * body.charScale;
  const chestSurfacePad = Math.max(0.012 * body.charScale, shirtPad + 0.009 * body.charScale);

  const buildDrapedTail = (
    xOffset: number,
    lenMult: number,
    zLayerBoost: number,
    mat: THREE.Material,
    name: string
  ) => {
    const tLen = chestDrop * lenMult;
    const segY = 14;
    const segX = 4;
    const tailGeo = new THREE.BoxGeometry(tailWidth, tLen, tailThick, segX, segY, 1);
    const tPos = tailGeo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < tPos.count; i++) {
      const lx = tPos.getX(i);
      const ly = tPos.getY(i);
      const lz = tPos.getZ(i);
      const u = THREE.MathUtils.clamp((tLen * 0.5 - ly) / Math.max(0.04, tLen), 0, 1);
      const swayX = Math.sin(u * Math.PI * 1.6) * 0.012 * waveAmp * body.charScale;
      const wx = xOffset + lx * THREE.MathUtils.lerp(0.88, 1.12, u) + swayX;
      const wy = neckY - coilRadius * 0.55 - u * tLen;
      const frontZ = sampleFrontSurfaceZ(wx, wy);
      const waveZ = Math.sin(u * Math.PI * 2.2) * 0.005 * waveAmp * body.charScale;
      const wz = frontZ + chestSurfacePad + zLayerBoost + tailThick * 0.5 + lz + waveZ;
      tPos.setXYZ(i, wx, wy, wz);
    }
    tailGeo.computeVertexNormals();
    const verify = enforceSurfaceClearance(tailGeo, body, chestSurfacePad * 0.72);
    if (verify.minSignedClearance < globalMinClear) globalMinClear = verify.minSignedClearance;
    globalPushed += verify.pushedVertices;
    assignNearestBodySkinWeights(tailGeo, body, 'Chest');

    const tailMesh = createBoundSkinnedMesh(tailGeo, mat, body.skeleton, body.bindMatrix, name);
    group.add(tailMesh);
    totalVerts += tPos.count;
    totalTris += (tailGeo.index ? tailGeo.index.count : tPos.count) / 3;

    // Fringe tassels along bottom hem of scarf tail
    const tipY = neckY - coilRadius * 0.55 - tLen;
    const tipZ = sampleFrontSurfaceZ(xOffset, tipY) + chestSurfacePad + zLayerBoost + tailThick * 0.5;
    const tasselCount = 5;
    for (let k = 0; k < tasselCount; k++) {
      const fx = xOffset + ((k / (tasselCount - 1)) - 0.5) * tailWidth * 0.88;
      const fGeo = new THREE.CapsuleGeometry(0.0032 * body.charScale, 0.022 * body.charScale, 3, 6);
      fGeo.translate(fx, tipY - 0.014 * body.charScale, tipZ);
      assignNearestBodySkinWeights(fGeo, body, 'Chest');
      const fMesh = createBoundSkinnedMesh(fGeo, trimMat, body.skeleton, body.bindMatrix, `${name}_Fringe_${k}`);
      group.add(fMesh);
      totalVerts += fGeo.attributes.position.count;
      totalTris += (fGeo.index ? fGeo.index.count : fGeo.attributes.position.count) / 3;
    }
  };

  buildDrapedTail(0.044 * body.charScale, 1.0, 0.004 * body.charScale, primMat, 'ScarfTailLong');
  buildDrapedTail(-0.028 * body.charScale, 0.72, 0.0, secMat, 'ScarfTailShort');

  if (!Number.isFinite(globalMinClear)) globalMinClear = neckClearance;
  tagAsWardrobe(group, 'neck', spec.kind);
  return {
    group,
    diag: {
      slot: 'neck',
      kind: spec.kind,
      vertexCount: totalVerts,
      triangleCount: totalTris,
      minSignedClearance: globalMinClear,
      pushedVertices: globalPushed,
    },
  };
}

// ============================================================================
// 8. HAT (Hollow Classic / Wide-Brim Hat Conformed to Measured Skull + Hair)
// ============================================================================
function buildConformingHat(
  root: THREE.Object3D,
  body: BodySurfaceData,
  spec: GarmentTailoringSpec
): { group: THREE.Group; diag: GarmentSlotDiagnostics } {
  const group = new THREE.Group();
  group.name = 'ConformingGarment_Hat';

  const primMat = createConformingMaterial(spec.primaryColor, spec.materialKind, { doubleSide: true });
  const bandMat = createConformingMaterial(spec.secondaryColor, 'velvet', { doubleSide: true });
  const featherMat = createConformingMaterial(spec.trimColor, 'cotton');

  const headBoneIdx = body.boneIndexByName.get('Head') ?? 0;
  const headPos = body.boneBindPos.get('Head') ?? new THREE.Vector3(0, 1.58 * body.charScale, 0);
  const headSet = makeBoneSet(body, ['Head']);

  // Measure actual upper-skull bounds directly from OrganicBodyMesh!
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  const pos = body.positions;
  for (let i = 0; i < body.vertexCount; i++) {
    if (getBoneWeightForVertex(body, i, headSet) < 0.55) continue;
    const px = pos[i * 3];
    const py = pos[i * 3 + 1];
    const pz = pos[i * 3 + 2];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }

  if (!Number.isFinite(minX)) {
    minX = -0.11 * body.charScale;
    maxX = 0.11 * body.charScale;
    minY = headPos.y - 0.12 * body.charScale;
    maxY = headPos.y + 0.14 * body.charScale;
    minZ = headPos.z - 0.12 * body.charScale;
    maxZ = headPos.z + 0.12 * body.charScale;
  }

  const headCx = (minX + maxX) * 0.5;
  const headCz = (minZ + maxZ) * 0.5;
  const headRx = Math.max(0.085 * body.charScale, (maxX - minX) * 0.5);
  const headRz = Math.max(0.092 * body.charScale, (maxZ - minZ) * 0.5);
  const headH = Math.max(0.16 * body.charScale, maxY - minY);

  const fitNorm = THREE.MathUtils.clamp((spec.bodyFit + 0.25) / 1.25, 0, 1);
  const brimWidthT = THREE.MathUtils.clamp(spec.hatBrimWidth, 0.1, 1.2);
  const openingScale = THREE.MathUtils.clamp(spec.hatOpeningScale ?? 1.0, 0.55, 1.35);
  const crownWidthScale = THREE.MathUtils.clamp(spec.hatCrownWidth ?? 1.0, 0.55, 1.55);
  const crownHeightScale = THREE.MathUtils.clamp(spec.hatCrownHeight ?? 1.0, 0.45, 1.85);
  const sitHeightOffset = THREE.MathUtils.clamp(spec.hatSitHeight ?? 0, -0.07, 0.09) * body.charScale;
  const yawRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(spec.hatYawDeg ?? 0, -180, 180));
  const pitchRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(spec.hatPitchDeg ?? 0, -45, 45));
  const rollRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(spec.hatRollDeg ?? 0, -45, 45));

  const radialMargin = THREE.MathUtils.lerp(0.012, 0.028, fitNorm) * body.charScale;
  const isBaseballCap = spec.kind === 'baseballCap';

  // Seat hatband cleanly above forehead/eyebrows (~66% up skull; cap sits slightly lower ~63%)
  const baseSeatY = minY + headH * (isBaseballCap ? 0.63 : 0.66);
  const hatSeatY = baseSeatY + sitHeightOffset;

  // Sample exact skull polar contour at baseSeatY & mid-crown
  const bins = 40;
  const seatContour = samplePolarContourAtY(
    body,
    baseSeatY,
    headH * 0.22,
    bins,
    headSet,
    headCx,
    headCz,
    Math.max(headRx, headRz)
  );
  const upperContour = samplePolarContourAtY(
    body,
    THREE.MathUtils.lerp(baseSeatY, maxY, 0.52),
    headH * 0.2,
    bins,
    headSet,
    headCx,
    headCz,
    Math.max(headRx, headRz) * 0.92
  );

  // Also expand hat crown contour to cleanly clear upper hair volume (CharHairGroup) above baseSeatY!
  let hairTopY = maxY;
  const headBone = body.skeleton.bones[headBoneIdx];
  if (headBone) {
    const headBindMat = body.skeleton.boneInverses[headBoneIdx]
      ? body.skeleton.boneInverses[headBoneIdx].clone().invert().premultiply(body.bindMatrixInverse)
      : new THREE.Matrix4().makeTranslation(headPos.x, headPos.y, headPos.z);
    const invHeadWorld = headBone.matrixWorld.clone().invert();
    const hairToBind = new THREE.Matrix4();
    const hv = new THREE.Vector3();
    root.updateMatrixWorld(true);
    headBone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.userData?.isWardrobeGarment) return;
      if (!/hair/i.test(obj.name) && !/hair/i.test(obj.parent?.name ?? '')) return;
      const hPos = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!hPos) return;
      hairToBind.copy(headBindMat).multiply(invHeadWorld).multiply(obj.matrixWorld);
      const step = Math.max(1, Math.floor(hPos.count / 600));
      for (let i = 0; i < hPos.count; i += step) {
        hv.fromBufferAttribute(hPos, i).applyMatrix4(hairToBind);
        if (hv.y < baseSeatY - 0.01 * body.charScale) continue;
        if (hv.y > hairTopY) hairTopY = hv.y;
        const dx = hv.x - headCx;
        const dz = hv.z - headCz;
        const r = Math.hypot(dx, dz);
        let ang = Math.atan2(dz, dx);
        if (ang < 0) ang += Math.PI * 2;
        const b = Math.min(bins - 1, Math.floor((ang / (Math.PI * 2)) * bins));
        if (r > seatContour[b]) seatContour[b] = r;
        if (hv.y > baseSeatY + headH * 0.1 && r > upperContour[b]) upperContour[b] = r;
      }
    });
  }

  // Smooth contour slightly while taking max so hair tufts never poke through
  for (let pass = 0; pass < 2; pass++) {
    const sCopy = seatContour.slice();
    const uCopy = upperContour.slice();
    for (let i = 0; i < bins; i++) {
      const p = (i - 1 + bins) % bins;
      const n = (i + 1) % bins;
      seatContour[i] = Math.max(sCopy[i], sCopy[p] * 0.3 + sCopy[i] * 0.4 + sCopy[n] * 0.3);
      upperContour[i] = Math.max(uCopy[i], uCopy[p] * 0.3 + uCopy[i] * 0.4 + uCopy[n] * 0.3);
    }
  }

  const baseCrownTopY =
    Math.max(maxY, hairTopY) + Math.max(0.018 * body.charScale, headH * 0.08) + radialMargin * 0.25;
  const baseCrownH = Math.max(0.072 * body.charScale, baseCrownTopY - baseSeatY);
  const crownH = baseCrownH * crownHeightScale;
  const crownTopY = hatSeatY + crownH;

  // Shared 3-axis rotation around the head seat pivot (YXZ: spin around head first, then pitch/roll tilt)
  const hasUserRotation =
    Math.abs(yawRad) > 1e-4 || Math.abs(pitchRad) > 1e-4 || Math.abs(rollRad) > 1e-4;
  const pivotX = headCx;
  const pivotY = hatSeatY + crownH * 0.12;
  const pivotZ = headCz;
  const rotMat = new THREE.Matrix4();
  if (hasUserRotation) {
    const tToOrigin = new THREE.Matrix4().makeTranslation(-pivotX, -pivotY, -pivotZ);
    const rEuler = new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(pitchRad, yawRad, rollRad, 'YXZ')
    );
    const tBack = new THREE.Matrix4().makeTranslation(pivotX, pivotY, pivotZ);
    rotMat.copy(tBack).multiply(rEuler).multiply(tToOrigin);
  }
  const applyHatPoseToGeo = (geo: THREE.BufferGeometry) => {
    if (hasUserRotation) {
      geo.applyMatrix4(rotMat);
    }
    applyWeldedSmoothNormals(geo);
  };

  let totalVerts = 0;
  let totalTris = 0;
  let verify = { minSignedClearance: radialMargin, pushedVertices: 0 };

  const shouldEnforceSkullClearance =
    openingScale >= 0.96 &&
    crownWidthScale >= 0.94 &&
    crownHeightScale >= 0.92 &&
    sitHeightOffset >= -0.006 * body.charScale &&
    !hasUserRotation;

  const getSeatR = (b: number) =>
    (Math.max(seatContour[b], upperContour[b]) + radialMargin) * openingScale;

  if (isBaseballCap) {
    // ── BASEBALL CAP: Smooth 6-panel rounded dome + curved volumetric front bill + top button ──
    const ringStride = bins + 1;
    const capPos: number[] = [];
    const capIdx: number[] = [];
    const domeRings = 8;

    for (let s = 0; s <= domeRings; s++) {
      const u = s / domeRings; // 0 at sweatband .. 1 near apex
      const theta = u * (Math.PI * 0.47); // stop just short of pole for clean apex cap
      // Fuller rounded-bell cap curvature so thick sculpted hair never pokes through side panels!
      const cosT = Math.pow(Math.max(0.02, Math.cos(theta)), 0.66);
      const sinT = Math.pow(Math.sin(theta), 0.88);
      // Smoothly transition width from openingScale at rim -> crownWidthScale across upper dome
      const widthBlend = THREE.MathUtils.lerp(1.0, crownWidthScale, Math.sin(u * Math.PI * 0.85));
      for (let i = 0; i <= bins; i++) {
        const b = i % bins;
        const ang = (b / bins) * Math.PI * 2;
        const baseR = getSeatR(b) + 0.009 * body.charScale * openingScale;
        const r = Math.max(0.008 * body.charScale, baseR * cosT * widthBlend);
        const y = hatSeatY + sinT * crownH * 1.12;
        capPos.push(headCx + Math.cos(ang) * r, y, headCz + Math.sin(ang) * r);
      }
    }
    for (let s = 0; s < domeRings; s++) {
      for (let i = 0; i < bins; i++) {
        const a = s * ringStride + i;
        const b = a + 1;
        const c = (s + 1) * ringStride + i;
        const d = c + 1;
        capIdx.push(a, c, b, b, c, d);
      }
    }
    // Close dome apex
    const apexIdx = capPos.length / 3;
    const apexY = hatSeatY + crownH * 1.13;
    capPos.push(headCx, apexY, headCz);
    const topRingStart = domeRings * ringStride;
    for (let i = 0; i < bins; i++) {
      capIdx.push(apexIdx, topRingStart + i + 1, topRingStart + i);
    }

    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    capGeo.setIndex(capIdx);
    capGeo.computeVertexNormals();

    if (shouldEnforceSkullClearance) {
      verify = enforceSurfaceClearance(
        capGeo,
        body,
        Math.max(0.008 * body.charScale, radialMargin * 0.68),
        (_px, py) => py < hatSeatY - 0.012 * body.charScale
      );
    }
    applyHatPoseToGeo(capGeo);
    assignSingleBoneSkinWeights(capGeo, headBoneIdx);

    const capMesh = createBoundSkinnedMesh(
      capGeo,
      primMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingHatShell'
    );
    group.add(capMesh);
    totalVerts += capGeo.attributes.position.count;
    totalTris += capIdx.length / 3;

    // Curved volumetric forward baseball bill (+Z centered at ang = PI/2)
    const billLen = THREE.MathUtils.lerp(0.055, 0.145, brimWidthT) * body.charScale * Math.max(0.75, Math.min(1.25, openingScale));
    const billCols = 18;
    const billRows = 5;
    const billThick = 0.0075 * body.charScale;
    const billPos: number[] = [];
    const billIdx: number[] = [];
    const arcHalf = Math.PI * 0.34;
    const angCenter = Math.PI * 0.5; // +Z front

    // Top surface then bottom surface, stitched around front lip
    const emitBillLayer = (yOffsetSign: number) => {
      const startVert = billPos.length / 3;
      for (let r = 0; r <= billRows; r++) {
        const v = r / billRows; // 0 = forehead attach .. 1 = bill tip
        for (let c = 0; c <= billCols; c++) {
          const u = (c / billCols) * 2 - 1; // -1..+1 across width
          const ang = angCenter + u * arcHalf;
          const normAng = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const b = Math.min(bins - 1, Math.floor((normAng / (Math.PI * 2)) * bins));
          const attachR = getSeatR(b);
          const xBase = headCx + Math.cos(ang) * attachR;
          const zBase = headCz + Math.sin(ang) * attachR;
          // Forward rounded tongue extension tapering smoothly at edges
          const edgeShape = Math.sqrt(Math.max(0, 1 - u * u * 0.88));
          const extZ = billLen * v * edgeShape;
          const extX = Math.cos(ang) * (billLen * 0.12 * v * (1 - edgeShape * 0.35));
          // Classic curved baseball cap arch (higher at center, gently curved down at sides & tip)
          const curveArch = (1 - u * u) * 0.014 * body.charScale * v;
          const tipDrop = -v * v * 0.015 * body.charScale;
          const halfT = billThick * 0.5 * (1 - 0.35 * v);
          const y = hatSeatY + 0.004 * body.charScale + curveArch + tipDrop + yOffsetSign * halfT;
          billPos.push(xBase + extX, y, zBase + extZ);
        }
      }
      return startVert;
    };

    const topStart = emitBillLayer(1);
    const botStart = emitBillLayer(-1);
    const rowStride = billCols + 1;
    for (let r = 0; r < billRows; r++) {
      for (let c = 0; c < billCols; c++) {
        const ta = topStart + r * rowStride + c;
        const tb = ta + 1;
        const tc = ta + rowStride;
        const td = tc + 1;
        billIdx.push(ta, tb, tc, tb, td, tc);

        const ba = botStart + r * rowStride + c;
        const bb = ba + 1;
        const bc = ba + rowStride;
        const bd = bc + 1;
        billIdx.push(ba, bc, bb, bb, bc, bd);
      }
    }
    // Stitch front outer lip between top and bottom
    for (let c = 0; c < billCols; c++) {
      const t0 = topStart + billRows * rowStride + c;
      const t1 = t0 + 1;
      const b0 = botStart + billRows * rowStride + c;
      const b1 = b0 + 1;
      billIdx.push(t0, t1, b0, t1, b1, b0);
    }

    const billGeo = new THREE.BufferGeometry();
    billGeo.setAttribute('position', new THREE.Float32BufferAttribute(billPos, 3));
    billGeo.setIndex(billIdx);
    applyHatPoseToGeo(billGeo);
    assignSingleBoneSkinWeights(billGeo, headBoneIdx);

    const billMesh = createBoundSkinnedMesh(
      billGeo,
      bandMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingCapBill'
    );
    group.add(billMesh);
    totalVerts += billGeo.attributes.position.count;
    totalTris += billIdx.length / 3;

    // Top squatcho button
    const btnGeo = new THREE.SphereGeometry(0.011 * body.charScale, 12, 8);
    btnGeo.scale(1.0, 0.55, 1.0);
    btnGeo.translate(headCx, apexY + 0.002 * body.charScale, headCz);
    applyHatPoseToGeo(btnGeo);
    assignSingleBoneSkinWeights(btnGeo, headBoneIdx);
    const btnMesh = createBoundSkinnedMesh(
      btnGeo,
      featherMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingCapButton'
    );
    group.add(btnMesh);
    totalVerts += btnGeo.attributes.position.count;
    totalTris += (btnGeo.index ? btnGeo.index.count : btnGeo.attributes.position.count) / 3;
  } else {
    // ── WIDE-BRIM / FEDORA HAT: Shrinkable head opening, scalable crown width & height, 3-axis tilt/spin ──
    const brimExtent = THREE.MathUtils.lerp(0.045, 0.135, brimWidthT) * body.charScale;
    const hatPos: number[] = [];
    const hatIdx: number[] = [];

    const stations = [
      { yFrac: -0.05, radMode: 'brimOut' as const, rScale: 1.0, widthMix: 0.0 },
      { yFrac: -0.01, radMode: 'brimMid' as const, rScale: 1.0, widthMix: 0.0 },
      { yFrac: 0.0, radMode: 'seat' as const, rScale: 1.01, widthMix: 0.08 },
      { yFrac: 0.42, radMode: 'upper' as const, rScale: 0.98, widthMix: 0.65 },
      { yFrac: 0.78, radMode: 'upper' as const, rScale: 0.86, widthMix: 0.94 },
      { yFrac: 1.0, radMode: 'upper' as const, rScale: 0.64, widthMix: 1.0 },
    ];

    const ringStride = bins + 1;
    for (let s = 0; s < stations.length; s++) {
      const st = stations[s];
      const crownW = THREE.MathUtils.lerp(1.0, crownWidthScale, st.widthMix);
      for (let i = 0; i <= bins; i++) {
        const b = i % bins;
        const ang = (b / bins) * Math.PI * 2;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const baseR = getSeatR(b);
        let r: number;
        if (st.radMode === 'brimOut') {
          r = baseR + brimExtent;
        } else if (st.radMode === 'brimMid') {
          r = baseR + brimExtent * 0.48;
        } else if (st.radMode === 'seat') {
          r = baseR * st.rScale * crownW;
        } else {
          const upperBase = (upperContour[b] + radialMargin) * openingScale;
          const targetR = Math.max(upperBase * 0.62, baseR * st.rScale) * crownW;
          r = Math.max(0.018 * body.charScale, targetR);
        }

        // Classic brim curve (softly dipped front/back, curled up subtly at sides)
        let y = hatSeatY + st.yFrac * crownH;
        if (st.radMode === 'brimOut' || st.radMode === 'brimMid') {
          const brimWave =
            (-Math.cos(ang * 2) * 0.012 - Math.sin(ang) * 0.008) *
            body.charScale *
            (st.radMode === 'brimOut' ? 1.0 : 0.45);
          y += brimWave;
        }
        if (s === stations.length - 1) {
          y -= Math.exp(-Math.pow(cosA * 2.4, 2)) * 0.009 * body.charScale * Math.min(1.2, crownHeightScale);
        }
        hatPos.push(headCx + cosA * r, y, headCz + sinA * r);
      }
    }

    for (let s = 0; s < stations.length - 1; s++) {
      for (let i = 0; i < bins; i++) {
        const a = s * ringStride + i;
        const b = a + 1;
        const c = (s + 1) * ringStride + i;
        const d = c + 1;
        hatIdx.push(a, c, b, b, c, d);
      }
    }
    // Close crown top cap (outward normal +Y)
    const topCenterIdx = hatPos.length / 3;
    hatPos.push(headCx, crownTopY - 0.008 * body.charScale * Math.min(1.2, crownHeightScale), headCz);
    const topRingStart = (stations.length - 1) * ringStride;
    for (let i = 0; i < bins; i++) {
      hatIdx.push(topCenterIdx, topRingStart + i + 1, topRingStart + i);
    }

    const hatGeo = new THREE.BufferGeometry();
    hatGeo.setAttribute('position', new THREE.Float32BufferAttribute(hatPos, 3));
    hatGeo.setIndex(hatIdx);
    hatGeo.computeVertexNormals();

    if (shouldEnforceSkullClearance) {
      verify = enforceSurfaceClearance(
        hatGeo,
        body,
        Math.max(0.0085 * body.charScale, radialMargin * 0.72),
        (_px, py) => py < hatSeatY - 0.015 * body.charScale
      );
    }
    applyHatPoseToGeo(hatGeo);
    assignSingleBoneSkinWeights(hatGeo, headBoneIdx);

    const hatMesh = createBoundSkinnedMesh(
      hatGeo,
      primMat,
      body.skeleton,
      body.bindMatrix,
      'ConformingHatShell'
    );
    group.add(hatMesh);
    totalVerts += hatGeo.attributes.position.count;
    totalTris += hatIdx.length / 3;

    // Contrasting Hat Ribbon Band hugging the crown base (tracks openingScale & crownWidthScale)
    const bandPos: number[] = [];
    const bandIdx: number[] = [];
    const bandH = Math.min(crownH * 0.38, 0.028 * body.charScale);
    const bandW0 = THREE.MathUtils.lerp(1.0, crownWidthScale, 0.08);
    const bandW1 = THREE.MathUtils.lerp(1.0, crownWidthScale, 0.25);
    for (let i = 0; i <= bins; i++) {
      const b = i % bins;
      const ang = (b / bins) * Math.PI * 2;
      const r0 = getSeatR(b) * 1.015 * bandW0 + 0.004 * body.charScale;
      const r1 = getSeatR(b) * 1.005 * bandW1 + 0.004 * body.charScale;
      bandPos.push(headCx + Math.cos(ang) * r0, hatSeatY + 0.002 * body.charScale, headCz + Math.sin(ang) * r0);
      bandPos.push(headCx + Math.cos(ang) * r1, hatSeatY + bandH, headCz + Math.sin(ang) * r1);
    }
    for (let i = 0; i < bins; i++) {
      const a = i * 2;
      const b = (i + 1) * 2;
      bandIdx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const bandGeo = new THREE.BufferGeometry();
    bandGeo.setAttribute('position', new THREE.Float32BufferAttribute(bandPos, 3));
    bandGeo.setIndex(bandIdx);
    applyHatPoseToGeo(bandGeo);
    assignSingleBoneSkinWeights(bandGeo, headBoneIdx);
    const bandMesh = createBoundSkinnedMesh(bandGeo, bandMat, body.skeleton, body.bindMatrix, 'ConformingHatBand');
    group.add(bandMesh);
    totalVerts += bandGeo.attributes.position.count;
    totalTris += bandIdx.length / 3;

    // Optional tucked decorative feather plume on left side of ribbon band
    if (spec.hasFeather) {
      const sideR = getSeatR(0) * bandW1 + 0.009 * body.charScale;
      const featherGeo = new THREE.CapsuleGeometry(0.009 * body.charScale, 0.095 * body.charScale, 4, 8);
      featherGeo.scale(0.35, 1.0, 1.35);
      featherGeo.rotateZ(-0.42);
      featherGeo.rotateX(-0.22);
      featherGeo.translate(
        headCx + sideR,
        hatSeatY + bandH + 0.036 * body.charScale,
        headCz - 0.01 * body.charScale
      );
      applyHatPoseToGeo(featherGeo);
      assignSingleBoneSkinWeights(featherGeo, headBoneIdx);
      const featherMesh = createBoundSkinnedMesh(
        featherGeo,
        featherMat,
        body.skeleton,
        body.bindMatrix,
        'ConformingHatFeather'
      );
      group.add(featherMesh);
      totalVerts += featherGeo.attributes.position.count;
      totalTris += (featherGeo.index ? featherGeo.index.count : featherGeo.attributes.position.count) / 3;
    }
  }

  tagAsWardrobe(group, 'head', spec.kind);
  return {
    group,
    diag: {
      slot: 'head',
      kind: spec.kind,
      vertexCount: totalVerts,
      triangleCount: totalTris,
      minSignedClearance: verify.minSignedClearance,
      pushedVertices: verify.pushedVertices,
    },
  };
}

// ============================================================================
// MASTER CONFORMING WARDROBE MOUNTER & RECONFORM ENTRY POINT
// ============================================================================

function resolveEntrySpec(entry: WardrobeSlotEntry | null | undefined): GarmentTailoringSpec | null {
  if (!entry) return null;
  const kind = entry.tailoring?.kind ?? entry.garmentKind;
  if (!kind) return null;
  return resolveTailoringSpec(kind, entry.tailoring);
}

/**
 * Mounts a zero-breakage, body-conformed, DQS-skinned wardrobe directly onto a Character Maker
 * rig (`OrganicBodyMesh` + `LeftHandPalm` / `RightHandPalm`).
 *
 * Works cleanly both in Bind Pose and while animated (by computing bind-pose geometry & passing
 * `bodyMesh.bindMatrix` explicitly so skeleton inverses are never corrupted).
 */
export function mountCharacterMakerWardrobe(
  targetRoot: THREE.Object3D,
  wardrobe: CharacterWardrobe | undefined | null
): CharacterMakerWardrobeHandle {
  const group = new THREE.Group();
  group.name = 'CharacterMakerWardrobeGroup';
  group.userData.isWardrobeGarment = true;
  group.userData.noVertexPaint = true;

  let mountedNodes: THREE.Object3D[] = [];
  let diagnostics: GarmentSlotDiagnostics[] = [];

  const clearMounted = () => {
    for (const node of mountedNodes) {
      if (node.parent) node.parent.remove(node);
      disposeObject3D(node);
    }
    mountedNodes = [];
    while (group.children.length > 0) {
      const ch = group.children[0];
      group.remove(ch);
      disposeObject3D(ch);
    }
    if (group.parent) group.parent.remove(group);
  };

  const buildAll = (): GarmentSlotDiagnostics[] => {
    clearMounted();
    diagnostics = [];
    if (!wardrobe) return diagnostics;

    const body = extractBodySurfaceData(targetRoot);
    if (!body) return diagnostics;

    targetRoot.add(group);
    mountedNodes.push(group);

    // Resolve all active slots
    const glovesSpec = resolveEntrySpec(wardrobe.gloves);
    const socksSpec = resolveEntrySpec(wardrobe.socks);
    const pantsSpec = resolveEntrySpec(wardrobe.bottom);
    const shirtSpec = resolveEntrySpec(wardrobe.top);
    const shoesSpec = resolveEntrySpec(wardrobe.footwear);
    const beltSpec = resolveEntrySpec(wardrobe.belt);
    const scarfSpec = resolveEntrySpec(wardrobe.neck);
    const hatSpec = resolveEntrySpec(wardrobe.head);

    // Layer 1a: Gloves (5-finger sculpted hand shell mounted on handRoot siblings)
    if (glovesSpec) {
      const built = buildConformingGloves(targetRoot, glovesSpec, body.charScale);
      mountedNodes.push(...built.nodes);
      diagnostics.push(built.diag);
    }

    // Layer 1b: Socks
    let sockTopY = 0;
    let sockOuterOffset = 0;
    if (socksSpec) {
      const built = buildConformingSocks(body, socksSpec);
      group.add(built.group);
      sockTopY = built.sockTopY;
      sockOuterOffset = built.sockOuterOffset;
      diagnostics.push(built.diag);
    }

    // Layer 2: Pants
    const hipsP = body.boneBindPos.get('Hips') ?? new THREE.Vector3(0, 0.92 * body.charScale, 0);
    const spineP = body.boneBindPos.get('Spine') ?? new THREE.Vector3(0, 1.06 * body.charScale, 0);
    let waistY = THREE.MathUtils.lerp(hipsP.y, spineP.y, 0.56);
    let pantsWaistOffset = 0;
    if (pantsSpec) {
      const built = buildConformingPants(body, pantsSpec, { sockTopY, sockOuterOffset });
      group.add(built.group);
      waistY = built.waistY;
      pantsWaistOffset = built.pantsWaistOffset;
      diagnostics.push(built.diag);
    }

    // Layer 3: Shirt
    let shirtHemY = Infinity;
    let shirtWaistOffset = 0;
    let shirtChestOffset = 0;
    if (shirtSpec) {
      const built = buildConformingShirt(body, shirtSpec, {
        hasPants: Boolean(pantsSpec),
        pantsWaistY: waistY,
        pantsWaistOffset,
      });
      group.add(built.group);
      shirtHemY = built.shirtHemY;
      shirtWaistOffset = built.shirtWaistOffset;
      shirtChestOffset = built.shirtChestOffset;
      diagnostics.push(built.diag);
    }

    // Layer 4a: Shoes
    if (shoesSpec) {
      const built = buildConformingShoes(body, shoesSpec, { sockOuterOffset });
      group.add(built.group);
      diagnostics.push(built.diag);
    }

    // Layer 4b: Belt
    if (beltSpec) {
      const built = buildConformingBelt(body, beltSpec, {
        waistY,
        hasPants: Boolean(pantsSpec),
        pantsWaistOffset,
        hasShirtAtWaist: Boolean(shirtSpec) && shirtHemY <= waistY + 0.02 * body.charScale,
        shirtWaistOffset,
      });
      group.add(built.group);
      diagnostics.push(built.diag);
    }

    // Layer 4c: Scarf
    if (scarfSpec) {
      const built = buildConformingScarf(body, scarfSpec, {
        hasShirt: Boolean(shirtSpec),
        shirtChestOffset,
      });
      group.add(built.group);
      diagnostics.push(built.diag);
    }

    // Layer 5: Hat
    if (hatSpec) {
      const built = buildConformingHat(targetRoot, body, hatSpec);
      group.add(built.group);
      diagnostics.push(built.diag);
    }

    return diagnostics;
  };

  buildAll();

  return {
    group,
    mountedNodes,
    get diagnostics() {
      return diagnostics;
    },
    reconform: () => buildAll(),
    dispose: () => {
      clearMounted();
    },
  };
}
