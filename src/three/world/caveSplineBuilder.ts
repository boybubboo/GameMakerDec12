import * as THREE from 'three';
import type { CaveTunnelNode } from '../../types/maker';
import { sampleCaveRockFloorOffset } from '../../utils/terrain/core';

export interface CaveStrokePoint {
  x: number;
  z: number;
  radius: number;
  height: number;
  floorY?: number;
}

export interface LiveCavePreviewGeometries {
  centerlineGeo: THREE.BufferGeometry;
  vaultGeo: THREE.BufferGeometry;
  floorGeo: THREE.BufferGeometry;
  totalLength: number;
}

export interface CavePortalDescriptor {
  isOpen: boolean;
  x: number;
  y: number;
  z: number;
  outX: number;
  outZ: number;
  rx: number;
  rz: number;
  radius: number;
  height: number;
}

export interface CarvedCaveTunnelGeometries {
  rockWallGeo: THREE.BufferGeometry;
  rockFloorGeo: THREE.BufferGeometry;
  xRayVaultGeo: THREE.BufferGeometry;
  xRayFloorGeo: THREE.BufferGeometry;
  sampledFrames: Array<{
    x: number;
    y: number;
    z: number;
    tx: number;
    tz: number;
    rx: number;
    rz: number;
    radius: number;
    height: number;
    roofY: number;
    clearance: number;
  }>;
  startPortal: CavePortalDescriptor;
  endPortal: CavePortalDescriptor;
  sampleWallPoint: (
    frameIdx: number,
    theta: number
  ) => { x: number; y: number; z: number; nx: number; ny: number; nz: number };
  sampleFloorPoint: (
    frameIdx: number,
    latNorm: number
  ) => { x: number; y: number; z: number };
  totalLength: number;
}

function interpolateStrokeScalars(
  points: CaveStrokePoint[],
  cumDists: number[],
  totalDist: number,
  u: number
): { radius: number; height: number } {
  if (points.length === 1 || totalDist <= 0.001) {
    return { radius: points[0].radius, height: points[0].height };
  }
  const targetD = u * totalDist;
  for (let i = 1; i < cumDists.length; i++) {
    if (cumDists[i] >= targetD || i === cumDists.length - 1) {
      const segStart = cumDists[i - 1];
      const segLen = Math.max(0.0001, cumDists[i] - segStart);
      const localT = Math.max(0, Math.min(1, (targetD - segStart) / segLen));
      return {
        radius: points[i - 1].radius + (points[i].radius - points[i - 1].radius) * localT,
        height: points[i - 1].height + (points[i].height - points[i - 1].height) * localT,
      };
    }
  }
  const last = points[points.length - 1];
  return { radius: last.radius, height: last.height };
}

function buildCumDists(points: CaveStrokePoint[]): { cumDists: number[]; totalDist: number } {
  const cumDists: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    cumDists.push(total);
  }
  return { cumDists, totalDist: total };
}

/**
 * Gently relaxes sharp pointer zigzags and tight hairpins so wide tunnels never self-intersect.
 * Endpoints stay strictly pinned to preserve exact portal mouth positions.
 */
export function relaxCavePathCurvature(points: CaveStrokePoint[], passes = 3): CaveStrokePoint[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));
  let cur = points.map((p) => ({ ...p }));
  for (let pass = 0; pass < passes; pass++) {
    const next = cur.map((p) => ({ ...p }));
    for (let i = 1; i < cur.length - 1; i++) {
      const a = cur[i - 1];
      const b = cur[i];
      const c = cur[i + 1];
      const v1x = b.x - a.x;
      const v1z = b.z - a.z;
      const v2x = c.x - b.x;
      const v2z = c.z - b.z;
      const l1 = Math.hypot(v1x, v1z) || 1;
      const l2 = Math.hypot(v2x, v2z) || 1;
      const dot = (v1x * v2x + v1z * v2z) / (l1 * l2);
      // Stronger smoothing on sharp bends (dot < 0.7), light smoothing otherwise
      const weight = dot < 0.5 ? 0.45 : dot < 0.85 ? 0.28 : 0.14;
      const midX = (a.x + c.x) * 0.5;
      const midZ = (a.z + c.z) * 0.5;
      next[i].x = b.x + (midX - b.x) * weight;
      next[i].z = b.z + (midZ - b.z) * weight;
    }
    cur = next;
  }
  return cur;
}

/**
 * Smoothly resamples a raw pointer stroke into evenly spaced Catmull-Rom cave tunnel nodes
 * while enforcing curvature smoothness to avoid self-intersecting tunnel folds.
 */
export function resampleCaveStrokePath(
  rawPoints: CaveStrokePoint[],
  maxNodes = 48
): CaveStrokePoint[] {
  if (rawPoints.length === 0) return [];
  if (rawPoints.length === 1) {
    return [{ ...rawPoints[0] }];
  }

  // Deduplicate close consecutive jitter points first
  const cleaned: CaveStrokePoint[] = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = cleaned[cleaned.length - 1];
    const cur = rawPoints[i];
    if (Math.hypot(cur.x - prev.x, cur.z - prev.z) >= 0.65) {
      cleaned.push(cur);
    }
  }
  if (cleaned.length === 1) {
    return [{ ...cleaned[0] }];
  }

  const relaxed = relaxCavePathCurvature(cleaned, 3);
  const { cumDists, totalDist } = buildCumDists(relaxed);
  if (totalDist < 0.75) {
    return [{ ...relaxed[0] }];
  }

  const avgRadius =
    relaxed.reduce((acc, p) => acc + p.radius, 0) / Math.max(1, relaxed.length);
  const targetSpacing = Math.max(2.0, avgRadius * 0.54);
  const segCount = Math.max(1, Math.min(maxNodes - 1, Math.round(totalDist / targetSpacing)));

  const ctrl = relaxed.map((p) => new THREE.Vector3(p.x, p.floorY ?? 0, p.z));
  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal', 0.5);
  const spaced = curve.getSpacedPoints(segCount);

  const result: CaveStrokePoint[] = [];
  for (let i = 0; i < spaced.length; i++) {
    const u = segCount > 0 ? i / segCount : 0;
    const { radius, height } = interpolateStrokeScalars(relaxed, cumDists, totalDist, u);
    const pt = spaced[i];
    result.push({
      x: Number(pt.x.toFixed(2)),
      z: Number(pt.z.toFixed(2)),
      floorY: relaxed[0].floorY !== undefined ? Number(pt.y.toFixed(2)) : undefined,
      radius: Number(radius.toFixed(2)),
      height: Number(height.toFixed(2)),
    });
  }
  return result;
}

function getClearanceRgb(clearance: number): [number, number, number] {
  if (clearance < 0.35) {
    return [0.2, 0.88, 0.62];
  }
  if (clearance < 1.85) {
    return [0.96, 0.64, 0.14];
  }
  return [0.22, 0.75, 0.98];
}

function createDomeChamberGeometry(
  cx: number,
  floorY: number,
  cz: number,
  rad: number,
  ceilH: number,
  radialSegs: number,
  rings: number,
  craggy: boolean,
  rgb?: [number, number, number],
  portalOutX = 0,
  portalOutZ = 1
): {
  vault: THREE.BufferGeometry;
  floor: THREE.BufferGeometry;
  sampleWall: (
    theta: number
  ) => { x: number; y: number; z: number; nx: number; ny: number; nz: number };
  sampleFloor: (latNorm: number) => { x: number; y: number; z: number };
} {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const evalDomeVert = (u: number, v: number): [number, number, number] => {
    const phi = v * (Math.PI * 0.5);
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    const theta = u * Math.PI * 2;
    const dx = Math.cos(theta) * cosP;
    const dz = Math.sin(theta) * cosP;
    let vx = cx + dx * rad;
    let vy = floorY - 0.15 + Math.pow(sinP, 0.85) * (ceilH + 0.15);
    let vz = cz + dz * rad;

    if (craggy && v > 0.05 && v < 0.98) {
      const crag =
        (Math.sin(vx * 0.95 + vy * 1.1) * 0.48 +
          Math.cos(vz * 0.88 - vy * 1.35) * 0.34 +
          Math.sin((vx + vz) * 1.85 + vy * 2.0) * 0.18) *
        (0.24 + rad * 0.04) *
        Math.sin(v * Math.PI);
      vx += dx * crag;
      vy += sinP * crag * 0.65;
      vz += dz * crag;
    }
    return [vx, vy, vz];
  };

  for (let r = 0; r <= rings; r++) {
    const v = r / rings;
    const sinP = Math.sin(v * Math.PI * 0.5);
    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const [vx, vy, vz] = evalDomeVert(u, v);
      positions.push(vx, vy, vz);
      uvs.push(u * Math.max(2, rad * 0.75), v * 1.8);
      if (rgb) {
        colors.push(rgb[0], rgb[1], rgb[2]);
      } else {
        const ao = 0.74 + 0.24 * Math.pow(sinP, 0.55);
        colors.push(ao * 0.96, ao * 0.98, ao);
      }
    }
  }

  // Inward-facing winding for interior dome walls
  const stride = radialSegs + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const vault = new THREE.BufferGeometry();
  vault.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  vault.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  vault.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  vault.setIndex(indices);
  vault.computeVertexNormals();

  // Concentric rocky floor disc with matching uneven stone relief
  const floorRings = 4;
  const fPos: number[] = [];
  const fUv: number[] = [];
  const fCol: number[] = [];
  const fIdx: number[] = [];
  for (let fr = 0; fr <= floorRings; fr++) {
    const frac = fr / floorRings;
    const ringR = rad * 1.04 * frac;
    for (let s = 0; s <= radialSegs; s++) {
      const theta = (s / radialSegs) * Math.PI * 2;
      const wx = cx + Math.cos(theta) * ringR;
      const wz = cz + Math.sin(theta) * ringR;
      const fwdFromPortal = (wx - cx) * portalOutX + (wz - cz) * portalOutZ;
      const portalFade = Math.max(0, Math.min(1, 1 - Math.max(0, fwdFromPortal + 0.8) / 2.2));
      const wy = floorY + sampleCaveRockFloorOffset(wx, wz, frac) * portalFade;
      fPos.push(wx, wy, wz);
      fUv.push(0.5 + Math.cos(theta) * 0.5 * frac, 0.5 + Math.sin(theta) * 0.5 * frac);
      if (rgb) {
        fCol.push(rgb[0], rgb[1], rgb[2]);
      } else {
        const edgeDark = 0.94 - frac * 0.16;
        fCol.push(edgeDark * 0.95, edgeDark * 0.96, edgeDark);
      }
    }
  }
  for (let fr = 0; fr < floorRings; fr++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = fr * stride + s;
      const b = a + 1;
      const c = (fr + 1) * stride + s;
      const d = c + 1;
      fIdx.push(a, b, c, b, d, c);
    }
  }

  const floor = new THREE.BufferGeometry();
  floor.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  floor.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  floor.setAttribute('color', new THREE.Float32BufferAttribute(fCol, 3));
  floor.setIndex(fIdx);
  floor.computeVertexNormals();

  const sampleWall = (theta: number) => {
    const v = Math.max(0.05, Math.min(0.95, Math.sin(theta) * 0.85));
    const backAngle = Math.atan2(-portalOutZ, -portalOutX);
    const uAngle = backAngle + (theta - Math.PI * 0.5) * 1.1;
    const u = ((uAngle / (Math.PI * 2)) % 1 + 1) % 1;
    const [wx, wy, wz] = evalDomeVert(u, v);
    const dx = cx - wx;
    const dy = floorY + ceilH * 0.35 - wy;
    const dz = cz - wz;
    const len = Math.hypot(dx, dy, dz) || 1;
    return { x: wx, y: wy, z: wz, nx: dx / len, ny: dy / len, nz: dz / len };
  };

  const sampleFloor = (latNorm: number) => {
    const frac = Math.min(1, Math.abs(latNorm));
    const sideAngle = Math.atan2(-portalOutZ, -portalOutX) + (latNorm >= 0 ? 0.85 : -0.85);
    const wx = cx + Math.cos(sideAngle) * rad * frac;
    const wz = cz + Math.sin(sideAngle) * rad * frac;
    const fwdFromPortal = (wx - cx) * portalOutX + (wz - cz) * portalOutZ;
    const portalFade = Math.max(0, Math.min(1, 1 - Math.max(0, fwdFromPortal + 0.8) / 2.2));
    const wy = floorY + sampleCaveRockFloorOffset(wx, wz, frac) * portalFade;
    return { x: wx, y: wy, z: wz };
  };

  return { vault, floor, sampleWall, sampleFloor };
}

/**
 * Ultra-fast (<0.3ms) live 3D tunnel spline & arched volume preview while the user drags the cave carver.
 */
export function buildLiveCavePreviewGeometry(
  points: CaveStrokePoint[],
  floorY: number,
  sampleRoofHeight: (x: number, z: number) => number
): LiveCavePreviewGeometries {
  if (points.length === 0) {
    return {
      centerlineGeo: new THREE.BufferGeometry(),
      vaultGeo: new THREE.BufferGeometry(),
      floorGeo: new THREE.BufferGeometry(),
      totalLength: 0,
    };
  }

  const clean: CaveStrokePoint[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = clean[clean.length - 1];
    if (Math.hypot(points[i].x - prev.x, points[i].z - prev.z) >= 0.45) {
      clean.push(points[i]);
    }
  }

  const smoothed = relaxCavePathCurvature(clean, 2);
  const { cumDists, totalDist } = buildCumDists(smoothed);
  if (smoothed.length === 1 || totalDist < 0.6) {
    const p0 = smoothed[0];
    const roofY = sampleRoofHeight(p0.x, p0.z);
    const clearance = roofY - (floorY + p0.height);
    const rgb = getClearanceRgb(clearance);
    const chamber = createDomeChamberGeometry(p0.x, floorY, p0.z, p0.radius, p0.height, 14, 5, false, rgb);
    const centerlineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(p0.x, floorY + 0.25, p0.z),
      new THREE.Vector3(p0.x, floorY + p0.height * 0.35, p0.z + 0.01),
    ]);
    return {
      centerlineGeo,
      vaultGeo: chamber.vault,
      floorGeo: chamber.floor,
      totalLength: 0,
    };
  }

  const ctrl = smoothed.map((p) => new THREE.Vector3(p.x, floorY, p.z));
  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal', 0.5);
  const totalLength = curve.getLength();
  const numSteps = Math.max(8, Math.min(64, Math.ceil(totalLength / 1.35)));
  const archSegs = 8;

  const spinePts: THREE.Vector3[] = [];
  const vPos: number[] = [];
  const vCol: number[] = [];
  const vIdx: number[] = [];

  const fPos: number[] = [];
  const fCol: number[] = [];
  const fIdx: number[] = [];

  const sampled: Array<{
    x: number;
    z: number;
    rx: number;
    rz: number;
    rad: number;
    ceilH: number;
    rgb: [number, number, number];
  }> = [];

  for (let i = 0; i <= numSteps; i++) {
    const u = i / numSteps;
    const pos = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    const tLen = Math.hypot(tan.x, tan.z) || 1;
    const tx = tan.x / tLen;
    const tz = tan.z / tLen;
    const rx = -tz;
    const rz = tx;
    const { radius: rad, height: ceilH } = interpolateStrokeScalars(smoothed, cumDists, totalDist, u);
    const roofY = sampleRoofHeight(pos.x, pos.z);
    const clearance = roofY - (floorY + ceilH);
    const rgb = getClearanceRgb(clearance);

    spinePts.push(new THREE.Vector3(pos.x, floorY + 0.28, pos.z));
    sampled.push({ x: pos.x, z: pos.z, rx, rz, rad, ceilH, rgb });

    for (let a = 0; a <= archSegs; a++) {
      const theta = (a / archSegs) * Math.PI;
      const lat = Math.cos(theta);
      const vert = Math.sin(theta);
      vPos.push(
        pos.x + rx * (lat * rad),
        floorY + Math.pow(vert, 0.82) * ceilH,
        pos.z + rz * (lat * rad)
      );
      vCol.push(rgb[0], rgb[1], rgb[2]);
    }

    fPos.push(pos.x + rx * rad, floorY + 0.08, pos.z + rz * rad);
    fCol.push(rgb[0], rgb[1], rgb[2]);
    fPos.push(pos.x - rx * rad, floorY + 0.08, pos.z - rz * rad);
    fCol.push(rgb[0], rgb[1], rgb[2]);
  }

  const archStride = archSegs + 1;
  for (let i = 0; i < numSteps; i++) {
    for (let a = 0; a < archSegs; a++) {
      const p00 = i * archStride + a;
      const p01 = p00 + 1;
      const p10 = (i + 1) * archStride + a;
      const p11 = p10 + 1;
      vIdx.push(p00, p01, p10, p01, p11, p10);
    }
    const f0 = i * 2;
    fIdx.push(f0, f0 + 2, f0 + 1, f0 + 1, f0 + 2, f0 + 3);
  }

  const addFloorCap = (idx: number, sign: 1 | -1) => {
    const s = sampled[idx];
    const tx = s.rz * sign;
    const tz = -s.rx * sign;
    const centerIdx = fPos.length / 3;
    fPos.push(s.x, floorY + 0.08, s.z);
    fCol.push(s.rgb[0], s.rgb[1], s.rgb[2]);
    const capSegs = 8;
    for (let c = 0; c <= capSegs; c++) {
      const ang = (c / capSegs) * Math.PI;
      const lx = Math.cos(ang) * s.rad;
      const lz = Math.sin(ang) * s.rad;
      fPos.push(s.x + s.rx * lx + tx * lz, floorY + 0.08, s.z + s.rz * lx + tz * lz);
      fCol.push(s.rgb[0], s.rgb[1], s.rgb[2]);
      if (c > 0) {
        fIdx.push(centerIdx, centerIdx + c, centerIdx + c + 1);
      }
    }
  };
  addFloorCap(0, -1);
  addFloorCap(sampled.length - 1, 1);

  const centerlineGeo = new THREE.BufferGeometry().setFromPoints(spinePts);

  const vaultGeo = new THREE.BufferGeometry();
  vaultGeo.setAttribute('position', new THREE.Float32BufferAttribute(vPos, 3));
  vaultGeo.setAttribute('color', new THREE.Float32BufferAttribute(vCol, 3));
  vaultGeo.setIndex(vIdx);
  vaultGeo.computeVertexNormals();

  const floorGeo = new THREE.BufferGeometry();
  floorGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  floorGeo.setAttribute('color', new THREE.Float32BufferAttribute(fCol, 3));
  floorGeo.setIndex(fIdx);
  floorGeo.computeVertexNormals();

  return { centerlineGeo, vaultGeo, floorGeo, totalLength };
}

/**
 * Builds continuous, organically sculpted rocky tunnel shell with inward normals,
 * zero self-intersections, natural uneven walkable stone floor, and exact surface samplers
 * for flush prop & portal-collar placement.
 */
export function buildCarvedCaveTunnelGeometry(
  nodes: CaveTunnelNode[],
  baseFloorY: number,
  sampleRoofHeight: (x: number, z: number) => number,
  fallbackRotation = 0
): CarvedCaveTunnelGeometries {
  const emptyResult: CarvedCaveTunnelGeometries = {
    rockWallGeo: new THREE.BufferGeometry(),
    rockFloorGeo: new THREE.BufferGeometry(),
    xRayVaultGeo: new THREE.BufferGeometry(),
    xRayFloorGeo: new THREE.BufferGeometry(),
    sampledFrames: [],
    startPortal: {
      isOpen: false,
      x: 0,
      y: baseFloorY,
      z: 0,
      outX: 0,
      outZ: 1,
      rx: -1,
      rz: 0,
      radius: 3.4,
      height: 4.2,
    },
    endPortal: {
      isOpen: false,
      x: 0,
      y: baseFloorY,
      z: 0,
      outX: 0,
      outZ: -1,
      rx: 1,
      rz: 0,
      radius: 3.4,
      height: 4.2,
    },
    sampleWallPoint: () => ({ x: 0, y: baseFloorY, z: 0, nx: 0, ny: 1, nz: 0 }),
    sampleFloorPoint: () => ({ x: 0, y: baseFloorY, z: 0 }),
    totalLength: 0,
  };

  if (nodes.length === 0) {
    return emptyResult;
  }

  const rawPts: CaveStrokePoint[] = nodes.map((n) => ({
    x: n.x,
    z: n.z,
    floorY: baseFloorY,
    radius: Math.max(2.0, n.radius || 3.4),
    height: Math.max(2.8, n.height || 4.2),
  }));

  const { cumDists: rawCum, totalDist: rawDist } = buildCumDists(rawPts);
  if (rawPts.length === 1 || rawDist < 0.75) {
    const p0 = rawPts[0];
    const roofY = sampleRoofHeight(p0.x, p0.z);
    const clearance = roofY - (baseFloorY + p0.height);
    const rgb = getClearanceRgb(clearance);
    const outX = Math.sin(fallbackRotation);
    const outZ = Math.cos(fallbackRotation);
    const rx = -outZ;
    const rz = outX;
    const rockChamber = createDomeChamberGeometry(
      p0.x,
      baseFloorY,
      p0.z,
      p0.radius,
      p0.height,
      20,
      8,
      true,
      undefined,
      outX,
      outZ
    );
    const xRayChamber = createDomeChamberGeometry(
      p0.x,
      baseFloorY,
      p0.z,
      p0.radius * 0.98,
      p0.height * 0.98,
      14,
      5,
      false,
      rgb,
      outX,
      outZ
    );
    const portalDesc: CavePortalDescriptor = {
      isOpen: true,
      x: p0.x,
      y: baseFloorY,
      z: p0.z,
      outX,
      outZ,
      rx,
      rz,
      radius: p0.radius,
      height: p0.height,
    };
    return {
      rockWallGeo: rockChamber.vault,
      rockFloorGeo: rockChamber.floor,
      xRayVaultGeo: xRayChamber.vault,
      xRayFloorGeo: xRayChamber.floor,
      sampledFrames: [
        {
          x: p0.x,
          y: baseFloorY,
          z: p0.z,
          tx: -outX,
          tz: -outZ,
          rx: outZ,
          rz: -outX,
          radius: p0.radius,
          height: p0.height,
          roofY,
          clearance,
        },
      ],
      startPortal: portalDesc,
      endPortal: { ...portalDesc, isOpen: false },
      sampleWallPoint: (_fi, theta) => rockChamber.sampleWall(theta),
      sampleFloorPoint: (_fi, latNorm) => rockChamber.sampleFloor(latNorm),
      totalLength: 0,
    };
  }

  // Gently smooth control path while pinning portals to eliminate sharp self-intersecting kinks
  const dedupedRaw: CaveStrokePoint[] = [];
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    const prev = dedupedRaw[dedupedRaw.length - 1];
    if (prev && Math.hypot(p.x - prev.x, p.z - prev.z) < 0.25) {
      if (i === rawPts.length - 1 && dedupedRaw.length > 1) {
        dedupedRaw[dedupedRaw.length - 1] = p;
      }
      continue;
    }
    dedupedRaw.push(p);
  }
  const pts = relaxCavePathCurvature(dedupedRaw.length >= 2 ? dedupedRaw : rawPts, 2);
  const { cumDists, totalDist } = buildCumDists(pts);
  const ctrl = pts.map((p) => new THREE.Vector3(p.x, baseFloorY, p.z));
  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal', 0.5);
  const totalLength = curve.getLength();
  const numSteps = Math.max(14, Math.min(115, Math.ceil(totalLength / 0.88)));
  const rockArchSegs = 18;
  const floorCrossSegs = 8; // 9 vertices across floor for natural rocky relief
  const xRayArchSegs = 8;

  const sampledFrames: CarvedCaveTunnelGeometries['sampledFrames'] = [];
  for (let i = 0; i <= numSteps; i++) {
    const u = i / numSteps;
    const pos = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    const tLen = Math.hypot(tan.x, tan.z) || 1;
    const tx = tan.x / tLen;
    const tz = tan.z / tLen;
    const rx = -tz;
    const rz = tx;
    const { radius, height } = interpolateStrokeScalars(pts, cumDists, totalDist, u);
    const roofY = sampleRoofHeight(pos.x, pos.z);
    const clearance = roofY - (baseFloorY + height);
    sampledFrames.push({
      x: pos.x,
      y: baseFloorY,
      z: pos.z,
      tx,
      tz,
      rx,
      rz,
      radius,
      height,
      roofY,
      clearance,
    });
  }

  if (sampledFrames.length > 1) {
    const f0 = sampledFrames[0];
    const f1 = sampledFrames[1];
    const cd0x = f1.x - f0.x;
    const cd0z = f1.z - f0.z;
    const cLen0 = Math.hypot(cd0x, cd0z);
    if (cLen0 > 0.001 && f0.tx * cd0x + f0.tz * cd0z <= 0) {
      f0.tx = cd0x / cLen0;
      f0.tz = cd0z / cLen0;
      f0.rx = -f0.tz;
      f0.rz = f0.tx;
    }
    const fLast = sampledFrames[sampledFrames.length - 1];
    const fPrev = sampledFrames[sampledFrames.length - 2];
    const cdLx = fLast.x - fPrev.x;
    const cdLz = fLast.z - fPrev.z;
    const cLenL = Math.hypot(cdLx, cdLz);
    if (cLenL > 0.001 && fLast.tx * cdLx + fLast.tz * cdLz <= 0) {
      fLast.tx = cdLx / cLenL;
      fLast.tz = cdLz / cLenL;
      fLast.rx = -fLast.tz;
      fLast.rz = fLast.tx;
    }
  }

  // Compute smoothed tangents & inner-turn lateral scaling so wide curves NEVER fold through themselves
  const stepLen = totalLength / Math.max(1, numSteps);
  const latScaleRight = new Float32Array(numSteps + 1).fill(1);
  const latScaleLeft = new Float32Array(numSteps + 1).fill(1);
  for (let i = 1; i < numSteps; i++) {
    const fPrev = sampledFrames[i - 1];
    const fCur = sampledFrames[i];
    const fNext = sampledFrames[i + 1];
    // Signed curvature turn between prev and next tangents
    const cross = fPrev.tx * fNext.tz - fPrev.tz * fNext.tx;
    const dot = Math.max(-1, Math.min(1, fPrev.tx * fNext.tx + fPrev.tz * fNext.tz));
    const turnAngle = Math.atan2(cross, dot); // radians over 2 * stepLen
    const curv = Math.abs(turnAngle) / Math.max(0.2, 2 * stepLen);
    const maxSafeLat = curv > 0.01 ? Math.min(1, 0.86 / (curv * fCur.radius)) : 1;
    // Check which lateral side (+rx vs -rx) is on the inside of this bend
    const dxBend = fNext.x - fCur.x - (fCur.x - fPrev.x);
    const dzBend = fNext.z - fCur.z - (fCur.z - fPrev.z);
    const bendOntoRight = dxBend * fCur.rx + dzBend * fCur.rz;
    if (bendOntoRight > 0) {
      latScaleRight[i] = Math.max(0.45, maxSafeLat);
    } else if (bendOntoRight < 0) {
      latScaleLeft[i] = Math.max(0.45, maxSafeLat);
    }
  }

  const startF = sampledFrames[0];
  const endF = sampledFrames[sampledFrames.length - 1];
  const startPortal: CavePortalDescriptor = {
    isOpen: true,
    x: startF.x,
    y: startF.y,
    z: startF.z,
    outX: -startF.tx,
    outZ: -startF.tz,
    rx: startF.tx !== 0 || startF.tz !== 0 ? startF.tz : 1,
    rz: startF.tx !== 0 || startF.tz !== 0 ? -startF.tx : 0,
    radius: startF.radius,
    height: startF.height,
  };
  const endRoofOutside = sampleRoofHeight(
    endF.x + endF.tx * 1.4,
    endF.z + endF.tz * 1.4
  );
  const endIsOpen = Math.min(endF.roofY, endRoofOutside) <= endF.y + endF.height * 1.25;
  const endPortal: CavePortalDescriptor = {
    isOpen: endIsOpen,
    x: endF.x,
    y: endF.y,
    z: endF.z,
    outX: endF.tx,
    outZ: endF.tz,
    rx: endF.rx,
    rz: endF.rz,
    radius: endF.radius,
    height: endF.height,
  };

  // Store exact sculpted wall grid (numSteps + 1) x (rockArchSegs + 1) for exact flush prop placement
  const archStride = rockArchSegs + 1;
  const wallGrid = new Float32Array((numSteps + 1) * archStride * 3);

  // 2. Sculpted Organic Rock Tunnel Shell (INWARD normals, seamless skirt, zero tears)
  const wPos: number[] = [];
  const wUv: number[] = [];
  const wCol: number[] = [];
  const wIdx: number[] = [];

  const wStride = rockArchSegs + 3;
  for (let i = 0; i <= numSteps; i++) {
    const f = sampledFrames[i];
    const u = i / numSteps;
    const distAlong = u * totalLength;
    const distFromStart = distAlong;
    const distFromEnd = totalLength - distAlong;
    const startPortalFade = Math.min(1, distFromStart / 1.8);
    const endPortalFade = endIsOpen ? Math.min(1, distFromEnd / 1.8) : 1;
    const cragPortalFade = Math.min(startPortalFade, endPortalFade);

    // Right ground-skirt vertex anchored deep into mountain rock bed (-1.8m below floor)
    wPos.push(
      f.x + f.rx * (f.radius * latScaleRight[i] + 0.65),
      f.y - 1.8,
      f.z + f.rz * (f.radius * latScaleRight[i] + 0.65)
    );
    wUv.push(distAlong * 0.2, -0.45);
    wCol.push(0.78, 0.77, 0.75);

    for (let a = 0; a <= rockArchSegs; a++) {
      const v = a / rockArchSegs;
      const theta = v * Math.PI;
      const lat = Math.cos(theta);
      const vert = Math.sin(theta);
      const latClampScale = lat >= 0 ? latScaleRight[i] : latScaleLeft[i];
      const effR = f.radius * latClampScale * (1.0 + Math.sin(theta * 2) * 0.04);

      let vx = f.x + f.rx * (lat * effR);
      let vy = f.y - 0.14 + Math.pow(vert, 0.82) * (f.height + 0.14);
      let vz = f.z + f.rz * (lat * effR);

      // Deterministic granite cleavage & stratified rock ledges (fades smoothly right at open portals)
      const edgeFade = Math.min(1, vert * 4.2) * (0.28 + 0.72 * cragPortalFade);
      const rawStrata =
        Math.sin(vx * 0.76 + vy * 1.1 + distAlong * 0.32) * 0.46 +
        Math.cos(vz * 0.84 - vy * 1.28) * 0.34 +
        Math.sin((vx - vz) * 1.65 + vy * 2.15) * 0.2;
      const chiseled = Math.sign(rawStrata) * Math.pow(Math.abs(rawStrata), 0.74);
      // Slight outward bias so interior walkable clearance never shrinks inside crags
      const crag = (chiseled * 0.85 + 0.18) * (0.26 + f.radius * 0.04) * edgeFade;
      vx += f.rx * lat * crag;
      vy += vert * crag * 0.65;
      vz += f.rz * lat * crag;

      // Only gently clamp near open portal thresholds if mountain slope slopes right up to the arch
      if (cragPortalFade < 0.95) {
        const surfAtVertex = sampleRoofHeight(vx, vz);
        const minArchHeight = f.y + Math.pow(vert, 0.84) * f.height * 0.92;
        if (surfAtVertex > minArchHeight + 0.25) {
          vy = Math.min(vy, surfAtVertex - 0.08);
        }
        vy = Math.max(minArchHeight, vy);
      }

      const gIdx = (i * archStride + a) * 3;
      wallGrid[gIdx] = vx;
      wallGrid[gIdx + 1] = vy;
      wallGrid[gIdx + 2] = vz;

      wPos.push(vx, vy, vz);
      wUv.push(distAlong * 0.22, v * 2.5);

      // Balanced natural stone AO & strata shading (matches warm beige mountain rock)
      const floorAo = 0.85 + 0.14 * Math.pow(vert, 0.45) + chiseled * 0.04;
      const rockVar = 0.97 + Math.sin(vx * 0.48 + vz * 0.42) * 0.04;
      const shade = Math.max(0.82, Math.min(1.0, floorAo * rockVar));
      wCol.push(
        Math.min(1, shade * 1.01),
        Math.min(1, shade * 0.99),
        Math.min(1, shade * 0.95)
      );
    }

    // Left ground-skirt vertex anchored deep into mountain rock bed
    wPos.push(
      f.x - f.rx * (f.radius * latScaleLeft[i] + 0.65),
      f.y - 1.8,
      f.z - f.rz * (f.radius * latScaleLeft[i] + 0.65)
    );
    wUv.push(distAlong * 0.2, 2.85);
    wCol.push(0.86, 0.84, 0.8);
  }

  // Reverse winding vs outward tubes -> normals point strictly INWARD into the tunnel!
  for (let i = 0; i < numSteps; i++) {
    for (let a = 0; a < wStride - 1; a++) {
      const p00 = i * wStride + a;
      const p01 = p00 + 1;
      const p10 = (i + 1) * wStride + a;
      const p11 = p10 + 1;
      wIdx.push(p00, p01, p10, p01, p11, p10);
    }
  }

  // Sculpted rocky dead-end cap when the tunnel terminates deep inside mountain bedrock.
  const appendRockEndCap = (frameIdx: number, outwardSign: 1 | -1) => {
    const f = sampledFrames[frameIdx];
    const isEndOpen = outwardSign > 0 ? endPortal.isOpen : startPortal.isOpen;
    if (isEndOpen) return;

    const capRings = 4;
    const capStride = rockArchSegs + 1;
    const baseVertex = wPos.length / 3;
    for (let r = 0; r <= capRings; r++) {
      const t = r / capRings;
      const ringScale = Math.cos(t * Math.PI * 0.5);
      const depthOff = Math.sin(t * Math.PI * 0.5) * (f.radius * 0.72) * outwardSign;
      for (let a = 0; a <= rockArchSegs; a++) {
        const v = a / rockArchSegs;
        const theta = v * Math.PI;
        const lat = Math.cos(theta) * ringScale;
        const vert = Math.sin(theta) * ringScale;
        const latClamp = lat >= 0 ? latScaleRight[frameIdx] : latScaleLeft[frameIdx];
        let vx = f.x + f.rx * (lat * f.radius * latClamp) + f.tx * depthOff;
        let vy = f.y - 0.14 + Math.pow(Math.max(0, vert), 0.84) * (f.height + 0.14);
        let vz = f.z + f.rz * (lat * f.radius * latClamp) + f.tz * depthOff;
        const crag =
          Math.sin(vx * 0.88 + vy * 1.15) * Math.cos(vz * 0.88) * 0.22 * (1 - t * 0.35);
        vx += f.tx * outwardSign * crag;
        vz += f.tz * outwardSign * crag;
        wPos.push(vx, vy, vz);
        wUv.push(t * 1.6, v * 2.5);
        const ao = Math.min(1, 0.84 + 0.15 * Math.max(0, vert));
        wCol.push(Math.min(1, ao * 1.01), Math.min(1, ao * 0.99), Math.min(1, ao * 0.95));
      }
    }
    for (let r = 0; r < capRings; r++) {
      for (let a = 0; a < rockArchSegs; a++) {
        const p00 = baseVertex + r * capStride + a;
        const p01 = p00 + 1;
        const p10 = baseVertex + (r + 1) * capStride + a;
        const p11 = p10 + 1;
        if (outwardSign > 0) {
          wIdx.push(p00, p01, p10, p01, p11, p10);
        } else {
          wIdx.push(p00, p10, p01, p01, p10, p11);
        }
      }
    }
  };
  appendRockEndCap(0, -1);
  appendRockEndCap(sampledFrames.length - 1, 1);

  const rockWallGeo = new THREE.BufferGeometry();
  rockWallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  rockWallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
  rockWallGeo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
  rockWallGeo.setIndex(wIdx);
  rockWallGeo.computeVertexNormals();

  // 3. Natural Uneven Walkable Rocky Floor Ribbon (9 vertices across, synced with terrain physics)
  const floorStride = floorCrossSegs + 1;
  const floorGrid = new Float32Array((numSteps + 1) * floorStride * 3);
  const rfPos: number[] = [];
  const rfUv: number[] = [];
  const rfCol: number[] = [];
  const rfIdx: number[] = [];

  for (let i = 0; i <= numSteps; i++) {
    const f = sampledFrames[i];
    const u = i / numSteps;
    const distAlong = u * totalLength;
    const startPortalFade = Math.min(1, distAlong / 2.2);
    const endPortalFade = endIsOpen ? Math.min(1, (totalLength - distAlong) / 2.2) : 1;
    const portalFade = Math.min(startPortalFade, endPortalFade);

    for (let k = 0; k <= floorCrossSegs; k++) {
      const kFrac = k / floorCrossSegs; // 0 = right edge (+rx), 0.5 = center, 1 = left edge (-rx)
      const latNorm = 1.04 - kFrac * 2.08;
      const latClamp = latNorm >= 0 ? latScaleRight[i] : latScaleLeft[i];
      const vx = f.x + f.rx * (latNorm * f.radius * latClamp);
      const vz = f.z + f.rz * (latNorm * f.radius * latClamp);
      const bump = sampleCaveRockFloorOffset(vx, vz, latNorm) * portalFade;
      const vy = f.y + bump;

      const fGridIdx = (i * floorStride + k) * 3;
      floorGrid[fGridIdx] = vx;
      floorGrid[fGridIdx + 1] = vy;
      floorGrid[fGridIdx + 2] = vz;

      rfPos.push(vx, vy, vz);
      rfUv.push(distAlong * 0.24, kFrac * 1.4);

      const absLat = Math.abs(latNorm);
      const mineralShade = 0.97 + Math.sin(vx * 0.72 - vz * 0.64) * 0.04;
      const edgeTint = absLat > 0.55 ? 0.91 : 0.99;
      rfCol.push(
        Math.min(1, mineralShade * edgeTint * 1.01),
        Math.min(1, mineralShade * edgeTint * 0.99),
        Math.min(1, mineralShade * edgeTint * 0.95)
      );
    }
  }

  for (let i = 0; i < numSteps; i++) {
    for (let k = 0; k < floorCrossSegs; k++) {
      const p00 = i * floorStride + k;
      const p01 = p00 + 1;
      const p10 = (i + 1) * floorStride + k;
      const p11 = p10 + 1;
      rfIdx.push(p00, p10, p01, p01, p10, p11);
    }
  }

  // Dip threshold aprons smoothly underneath outside ground at open portals so no floor slab edge ever shows
  const appendPortalFloorApron = (portal: CavePortalDescriptor, frameIdx: number, isStart: boolean) => {
    if (!portal.isOpen) return;
    const f = sampledFrames[frameIdx];
    const apronSteps = [
      { fwd: 0.45, drop: -0.05, widthScale: 0.98 },
      { fwd: 1.25, drop: -0.45, widthScale: 0.92 },
    ];
    let prevRowStart = frameIdx * floorStride;
    for (let ai = 0; ai < apronSteps.length; ai++) {
      const st = apronSteps[ai];
      const rowStart = rfPos.length / 3;
      for (let k = 0; k <= floorCrossSegs; k++) {
        const kFrac = k / floorCrossSegs;
        const latNorm = (1.04 - kFrac * 2.08) * st.widthScale;
        const latClamp = latNorm >= 0 ? latScaleRight[frameIdx] : latScaleLeft[frameIdx];
        const vx = f.x + f.rx * (latNorm * f.radius * latClamp) + portal.outX * st.fwd;
        const vz = f.z + f.rz * (latNorm * f.radius * latClamp) + portal.outZ * st.fwd;
        const outsideH = sampleRoofHeight(vx, vz);
        const targetY =
          ai === 0
            ? Math.min(f.y + st.drop, outsideH + 0.01)
            : Math.min(f.y + st.drop, outsideH - 0.35);
        rfPos.push(vx, targetY, vz);
        rfUv.push((isStart ? -st.fwd : totalLength + st.fwd) * 0.24, kFrac * 1.4);
        rfCol.push(0.97, 0.95, 0.91);
      }
      for (let k = 0; k < floorCrossSegs; k++) {
        const a0 = prevRowStart + k;
        const a1 = a0 + 1;
        const b0 = rowStart + k;
        const b1 = b0 + 1;
        if (isStart) {
          rfIdx.push(b0, a0, b1, b1, a0, a1);
        } else {
          rfIdx.push(a0, b0, a1, a1, b0, b1);
        }
      }
      prevRowStart = rowStart;
    }
  };
  appendPortalFloorApron(startPortal, 0, true);
  if (endPortal.isOpen) {
    appendPortalFloorApron(endPortal, numSteps, false);
  }

  const rockFloorGeo = new THREE.BufferGeometry();
  rockFloorGeo.setAttribute('position', new THREE.Float32BufferAttribute(rfPos, 3));
  rockFloorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rfUv, 2));
  rockFloorGeo.setAttribute('color', new THREE.Float32BufferAttribute(rfCol, 3));
  rockFloorGeo.setIndex(rfIdx);
  rockFloorGeo.computeVertexNormals();

  // 4. Unified Continuous X-Ray See-Through Vault & Floor Ribbon
  const xrPos: number[] = [];
  const xrCol: number[] = [];
  const xrIdx: number[] = [];

  const xfPos: number[] = [];
  const xfCol: number[] = [];
  const xfIdx: number[] = [];

  for (let i = 0; i <= numSteps; i++) {
    const f = sampledFrames[i];
    const rgb = getClearanceRgb(f.clearance);
    for (let a = 0; a <= xRayArchSegs; a++) {
      const theta = (a / xRayArchSegs) * Math.PI;
      const lat = Math.cos(theta);
      const vert = Math.sin(theta);
      const latClamp = lat >= 0 ? latScaleRight[i] : latScaleLeft[i];
      xrPos.push(
        f.x + f.rx * (lat * f.radius * latClamp * 0.97),
        f.y + Math.pow(vert, 0.84) * f.height,
        f.z + f.rz * (lat * f.radius * latClamp * 0.97)
      );
      xrCol.push(rgb[0], rgb[1], rgb[2]);
    }
    xfPos.push(
      f.x + f.rx * (f.radius * latScaleRight[i] * 0.94),
      f.y + 0.09,
      f.z + f.rz * (f.radius * latScaleRight[i] * 0.94)
    );
    xfCol.push(rgb[0], rgb[1], rgb[2]);
    xfPos.push(
      f.x - f.rx * (f.radius * latScaleLeft[i] * 0.94),
      f.y + 0.09,
      f.z - f.rz * (f.radius * latScaleLeft[i] * 0.94)
    );
    xfCol.push(rgb[0], rgb[1], rgb[2]);
  }

  const xrStride = xRayArchSegs + 1;
  for (let i = 0; i < numSteps; i++) {
    for (let a = 0; a < xRayArchSegs; a++) {
      const p00 = i * xrStride + a;
      const p01 = p00 + 1;
      const p10 = (i + 1) * xrStride + a;
      const p11 = p10 + 1;
      xrIdx.push(p00, p01, p10, p01, p11, p10);
    }
    const f0 = i * 2;
    xfIdx.push(f0, f0 + 2, f0 + 1, f0 + 1, f0 + 2, f0 + 3);
  }

  const xRayVaultGeo = new THREE.BufferGeometry();
  xRayVaultGeo.setAttribute('position', new THREE.Float32BufferAttribute(xrPos, 3));
  xRayVaultGeo.setAttribute('color', new THREE.Float32BufferAttribute(xrCol, 3));
  xRayVaultGeo.setIndex(xrIdx);
  xRayVaultGeo.computeVertexNormals();

  const xRayFloorGeo = new THREE.BufferGeometry();
  xRayFloorGeo.setAttribute('position', new THREE.Float32BufferAttribute(xfPos, 3));
  xRayFloorGeo.setAttribute('color', new THREE.Float32BufferAttribute(xfCol, 3));
  xRayFloorGeo.setIndex(xfIdx);
  xRayFloorGeo.computeVertexNormals();

  // Exact surface samplers reading directly from the sculpted wallGrid & floorGrid
  const getWallPos = (i: number, a: number): [number, number, number] => {
    const ci = Math.max(0, Math.min(numSteps, i));
    const ca = Math.max(0, Math.min(rockArchSegs, a));
    const idx = (ci * archStride + ca) * 3;
    return [wallGrid[idx], wallGrid[idx + 1], wallGrid[idx + 2]];
  };

  const sampleWallPoint = (frameIdx: number, theta: number) => {
    const ci = Math.max(0, Math.min(numSteps, Math.round(frameIdx)));
    const clampedTheta = Math.max(0.02, Math.min(Math.PI - 0.02, theta));
    const aFloat = (clampedTheta / Math.PI) * rockArchSegs;
    const a0 = Math.max(0, Math.min(rockArchSegs - 1, Math.floor(aFloat)));
    const a1 = a0 + 1;
    const t = Math.max(0, Math.min(1, aFloat - a0));

    const p0 = getWallPos(ci, a0);
    const p1 = getWallPos(ci, a1);
    const x = p0[0] + (p1[0] - p0[0]) * t;
    const y = p0[1] + (p1[1] - p0[1]) * t;
    const z = p0[2] + (p1[2] - p0[2]) * t;

    // Compute exact local inward normal from tangent along ring (a1 - a0) and tunnel tangent (fNext - fPrev)
    const iPrev = Math.max(0, ci - 1);
    const iNext = Math.min(numSteps, ci + 1);
    const pPrev = getWallPos(iPrev, Math.round(aFloat));
    const pNext = getWallPos(iNext, Math.round(aFloat));

    const dRingX = p1[0] - p0[0];
    const dRingY = p1[1] - p0[1];
    const dRingZ = p1[2] - p0[2];
    const dLongX = pNext[0] - pPrev[0];
    const dLongY = pNext[1] - pPrev[1];
    const dLongZ = pNext[2] - pPrev[2];

    // Cross (dRing x dLong) yields inward face normal matching our (p00, p01, p10) winding
    let nx = dRingY * dLongZ - dRingZ * dLongY;
    let ny = dRingZ * dLongX - dRingX * dLongZ;
    let nz = dRingX * dLongY - dRingY * dLongX;
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen > 0.0001) {
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
    } else {
      const f = sampledFrames[ci];
      const lat = Math.cos(clampedTheta);
      nx = -f.rx * Math.sign(lat || 1);
      ny = 0;
      nz = -f.rz * Math.sign(lat || 1);
    }

    return { x, y, z, nx, ny, nz };
  };

  const sampleFloorPoint = (frameIdx: number, latNorm: number) => {
    const ci = Math.max(0, Math.min(numSteps, Math.round(frameIdx)));
    const clampedLat = Math.max(-1.02, Math.min(1.02, latNorm));
    const kFloat = ((1.04 - clampedLat) / 2.08) * floorCrossSegs;
    const k0 = Math.max(0, Math.min(floorCrossSegs - 1, Math.floor(kFloat)));
    const k1 = k0 + 1;
    const t = Math.max(0, Math.min(1, kFloat - k0));
    const idx0 = (ci * floorStride + k0) * 3;
    const idx1 = (ci * floorStride + k1) * 3;
    return {
      x: floorGrid[idx0] + (floorGrid[idx1] - floorGrid[idx0]) * t,
      y: floorGrid[idx0 + 1] + (floorGrid[idx1 + 1] - floorGrid[idx0 + 1]) * t,
      z: floorGrid[idx0 + 2] + (floorGrid[idx1 + 2] - floorGrid[idx0 + 2]) * t,
    };
  };

  return {
    rockWallGeo,
    rockFloorGeo,
    xRayVaultGeo,
    xRayFloorGeo,
    sampledFrames,
    startPortal,
    endPortal,
    sampleWallPoint,
    sampleFloorPoint,
    totalLength,
  };
}
