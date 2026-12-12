import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SurfaceVineBrushConfig, SurfaceVineStroke } from '../../types/maker';
import { isIOSDevice } from '../rendering/webglUtils';

export const DEFAULT_SURFACE_VINE_BRUSH: SurfaceVineBrushConfig = {
  vineStyle: 'hangingIvy',
  rootStyle: 'gnarledRoot',
  thickness: 0.11,
  leafDensity: 1.0,
  hangLength: 1.45,
};

export function resolveSurfaceVineBrushConfig(
  cfg?: Partial<SurfaceVineBrushConfig>
): SurfaceVineBrushConfig {
  return {
    vineStyle: cfg?.vineStyle === 'leafyVine' ? 'leafyVine' : 'hangingIvy',
    rootStyle: cfg?.rootStyle === 'mossyRoot' ? 'mossyRoot' : 'gnarledRoot',
    thickness: THREE.MathUtils.clamp(cfg?.thickness ?? DEFAULT_SURFACE_VINE_BRUSH.thickness, 0.04, 0.32),
    leafDensity: THREE.MathUtils.clamp(cfg?.leafDensity ?? DEFAULT_SURFACE_VINE_BRUSH.leafDensity, 0.1, 1.5),
    hangLength: THREE.MathUtils.clamp(cfg?.hangLength ?? DEFAULT_SURFACE_VINE_BRUSH.hangLength, 0, 3.4),
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedBarkAlbedo: THREE.CanvasTexture | null = null;
let cachedBarkBump: THREE.CanvasTexture | null = null;

function getGnarledBarkTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  if (cachedBarkAlbedo && cachedBarkBump) {
    return { map: cachedBarkAlbedo, bumpMap: cachedBarkBump };
  }
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  // High-value neutral bark grain so multiplying with vertexColors preserves rich warm wood & moss tones
  ctx.fillStyle = '#E4DDD1';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#787878';
  bctx.fillRect(0, 0, size, size);

  const rand = mulberry32(84217);
  // Deep longitudinal sinuous bark furrows & woody ridges
  for (let i = 0; i < 68; i++) {
    const x0 = rand() * size;
    const width = 2 + rand() * 5.5;
    const isDark = rand() < 0.54;
    const drift = (rand() - 0.5) * 18;
    ctx.strokeStyle = isDark
      ? `rgba(88, 76, 62, ${(0.34 + rand() * 0.3).toFixed(2)})`
      : `rgba(255, 250, 238, ${(0.28 + rand() * 0.26).toFixed(2)})`;
    ctx.lineWidth = width;
    bctx.strokeStyle = isDark
      ? `rgba(24, 24, 24, ${(0.48 + rand() * 0.34).toFixed(2)})`
      : `rgba(232, 232, 232, ${(0.36 + rand() * 0.34).toFixed(2)})`;
    bctx.lineWidth = width;

    ctx.beginPath();
    bctx.beginPath();
    for (let s = 0; s <= 12; s++) {
      const y = (s / 12) * size;
      const x = x0 + Math.sin((s / 12) * Math.PI * 2 + i) * 5.5 + (s / 12) * drift;
      if (s === 0) {
        ctx.moveTo(x, y);
        bctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
        bctx.lineTo(x, y);
      }
    }
    ctx.stroke();
    bctx.stroke();
  }

  // Subtle organic knots & mossy lichen flecks
  for (let i = 0; i < 24; i++) {
    const kx = rand() * size;
    const ky = rand() * size;
    const kr = 3 + rand() * 7;
    ctx.fillStyle = rand() < 0.42 ? 'rgba(176, 208, 126, 0.32)' : 'rgba(96, 82, 66, 0.28)';
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 0.65, kr * 1.45, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.5, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.5, 4);
  bumpMap.needsUpdate = true;

  cachedBarkAlbedo = map;
  cachedBarkBump = bumpMap;
  return { map, bumpMap };
}

/**
 * Ensures a BufferGeometry is non-indexed and has position, normal, uv, and color attributes
 * so mergeGeometries() succeeds reliably on both WebGL2 and WebGPU/TSL.
 */
function normalizeForBatch(
  geo: THREE.BufferGeometry,
  colorHexOrFn: number | ((x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number) => THREE.Color)
): THREE.BufferGeometry {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!nonIdx.getAttribute('normal')) {
    nonIdx.computeVertexNormals();
  }
  const pos = nonIdx.getAttribute('position');
  const norm = nonIdx.getAttribute('normal');
  if (!nonIdx.getAttribute('uv')) {
    const uvs = new Float32Array(pos.count * 2);
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  const uv = nonIdx.getAttribute('uv');
  const colors = new Float32Array(pos.count * 3);
  const tmpColor = new THREE.Color();
  if (typeof colorHexOrFn === 'number') {
    tmpColor.setHex(colorHexOrFn);
    for (let i = 0; i < pos.count; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
  } else {
    for (let i = 0; i < pos.count; i++) {
      const c = colorHexOrFn(
        pos.getX(i),
        pos.getY(i),
        pos.getZ(i),
        norm.getX(i),
        norm.getY(i),
        norm.getZ(i),
        uv.getX(i),
        uv.getY(i)
      );
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Strip any extra unexpected attributes so all merged geometries share exact schemas
  for (const key of Object.keys(nonIdx.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
      nonIdx.deleteAttribute(key);
    }
  }
  return nonIdx;
}

/**
 * Builds an organic fluted, twisted, tapered tube along a 3D curve using parallel-transport
 * frames (zero Frenet flipping) with bark-to-moss vertex coloring on upward-facing facets.
 */
export function buildFlutedOrganicTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  radiusStart: number,
  radiusEnd: number,
  tubularSegs: number,
  radialSegs: number,
  opts?: {
    fluteAmp?: number;
    twistTurns?: number;
    mossAmount?: number;
    baseColorHex?: number;
    tipColorHex?: number;
    mossColorHex?: number;
    seed?: number;
    capEnds?: boolean;
  }
): THREE.BufferGeometry {
  const fluteAmp = opts?.fluteAmp ?? 0.16;
  const twistTurns = opts?.twistTurns ?? 1.6;
  const mossAmount = opts?.mossAmount ?? 0.25;
  const baseCol = new THREE.Color(opts?.baseColorHex ?? 0x6b4d35);
  const tipCol = new THREE.Color(opts?.tipColorHex ?? 0x4f3825);
  const mossCol = new THREE.Color(opts?.mossColorHex ?? 0x5c8c38);
  const seedPhase = (opts?.seed ?? 1) * 1.73;

  const segs = Math.max(4, tubularSegs);
  const rads = Math.max(5, radialSegs);

  const centers: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    centers.push(curve.getPointAt(t));
    tangents.push(curve.getTangentAt(t).normalize());
  }

  // Parallel-transport frame initialization
  const normals: THREE.Vector3[] = [];
  const binormals: THREE.Vector3[] = [];
  const initT = tangents[0];
  const refAxis = Math.abs(initT.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(initT, refAxis).normalize();
  const b0 = new THREE.Vector3().crossVectors(initT, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const rotAxis = new THREE.Vector3();
  const rotQuat = new THREE.Quaternion();
  for (let i = 1; i <= segs; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const prevN = normals[i - 1].clone();
    const dot = THREE.MathUtils.clamp(prevT.dot(currT), -1, 1);
    if (dot < 0.9999) {
      rotAxis.crossVectors(prevT, currT);
      const axisLen = rotAxis.length();
      if (axisLen > 1e-5) {
        rotAxis.divideScalar(axisLen);
        rotQuat.setFromAxisAngle(rotAxis, Math.acos(dot));
        prevN.applyQuaternion(rotQuat).normalize();
      }
    }
    // Re-orthogonalize
    prevN.addScaledVector(currT, -prevN.dot(currT)).normalize();
    normals.push(prevN);
    binormals.push(new THREE.Vector3().crossVectors(currT, prevN).normalize());
  }

  const positions: number[] = [];
  const vNormals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const ringStride = rads + 1;
  const tmpPos = new THREE.Vector3();
  const tmpNrm = new THREE.Vector3();
  const tmpCol = new THREE.Color();

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const baseR = THREE.MathUtils.lerp(radiusStart, radiusEnd, Math.pow(t, 0.85));
    // Slight organic knot swell along the length
    const knot = 1 + 0.1 * Math.sin(t * Math.PI * 5.0 + seedPhase);
    const center = centers[i];
    const N = normals[i];
    const B = binormals[i];

    for (let j = 0; j <= rads; j++) {
      const u = j / rads;
      const theta = u * Math.PI * 2;
      const twist = t * twistTurns * Math.PI * 2 + seedPhase;
      const flute =
        1 +
        fluteAmp * Math.sin(theta * 3 + twist) +
        fluteAmp * 0.45 * Math.cos(theta * 5 - twist * 1.25);
      const r = Math.max(0.004, baseR * knot * flute);

      const cosA = Math.cos(theta);
      const sinA = Math.sin(theta);
      tmpNrm
        .set(
          N.x * cosA + B.x * sinA,
          N.y * cosA + B.y * sinA,
          N.z * cosA + B.z * sinA
        )
        .normalize();

      tmpPos.copy(center).addScaledVector(tmpNrm, r);
      positions.push(tmpPos.x, tmpPos.y, tmpPos.z);
      vNormals.push(tmpNrm.x, tmpNrm.y, tmpNrm.z);
      uvs.push(u, t * Math.max(1.5, curve.getLength() * 1.25));

      // Bark color with subtle crevice darkening in fluted valleys & moss on upward surfaces
      tmpCol.copy(baseCol).lerp(tipCol, t);
      const creviceShade = 0.88 + 0.22 * THREE.MathUtils.clamp((flute - 0.8) / 0.4, 0, 1);
      tmpCol.multiplyScalar(creviceShade);
      if (mossAmount > 0 && tmpNrm.y > 0.25) {
        const upFactor = THREE.MathUtils.smoothstep(tmpNrm.y, 0.25, 0.85) * mossAmount;
        tmpCol.lerp(mossCol, THREE.MathUtils.clamp(upFactor, 0, 0.78));
      }
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < rads; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  // Tapered tip cap so ends never look hollow
  if (opts?.capEnds !== false) {
    const tipCenterIdx = positions.length / 3;
    const tipPt = centers[segs].clone().addScaledVector(tangents[segs], Math.max(0.01, radiusEnd * 1.4));
    positions.push(tipPt.x, tipPt.y, tipPt.z);
    vNormals.push(tangents[segs].x, tangents[segs].y, tangents[segs].z);
    uvs.push(0.5, 1.0);
    colors.push(tipCol.r, tipCol.g, tipCol.b);
    const lastRing = segs * ringStride;
    for (let j = 0; j < rads; j++) {
      indices.push(lastRing + j, lastRing + j + 1, tipCenterIdx);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(vNormals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

/**
 * Creates a sculpted 3D curved heart/spade-shaped ivy leaf with central midrib fold
 * and graceful downward tip arch (12 triangles, zero flat square cards!).
 * Origin is at the leaf petiole/stem base; leaf extends along +Z with slight -Y droop.
 */
function createSculptedIvyLeafUnit(): THREE.BufferGeometry {
  // Vertices:
  // 0: stem base
  // 1, 2: upper-left / upper-right heart lobes
  // 3: midrib center (creased slightly up)
  // 4, 5: mid-left / mid-right widest edges (curved down slightly)
  // 6: lower midrib (arched gently down)
  // 7, 8: tapering left / right shoulders
  // 9: pointed leaf tip (drooped)
  const verts = [
    0.0, 0.0, 0.0,           // 0 base
    -0.28, 0.04, 0.08,       // 1 left lobe
    0.28, 0.04, 0.08,        // 2 right lobe
    0.0, 0.06, 0.36,         // 3 midrib center
    -0.46, -0.02, 0.38,      // 4 left widest
    0.46, -0.02, 0.38,       // 5 right widest
    0.0, 0.02, 0.72,         // 6 lower midrib
    -0.27, -0.06, 0.72,      // 7 left taper
    0.27, -0.06, 0.72,       // 8 right taper
    0.0, -0.14, 1.04,        // 9 pointed tip
  ];
  const uvs = [
    0.5, 0.0,
    0.22, 0.12,
    0.78, 0.12,
    0.5, 0.36,
    0.04, 0.38,
    0.96, 0.38,
    0.5, 0.7,
    0.22, 0.72,
    0.78, 0.72,
    0.5, 1.0,
  ];
  const idx = [
    // Left half
    0, 3, 1,
    1, 3, 4,
    4, 3, 6,
    4, 6, 7,
    7, 6, 9,
    // Right half
    0, 2, 3,
    2, 5, 3,
    3, 5, 6,
    5, 8, 6,
    6, 8, 9,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

/**
 * Creates a sculpted arching fern frond (central tapered rachis + paired angled leaflets)
 * for lush cave-mouth & woodland edge greenery. Origin is at frond base.
 */
function createArchingFernFrondUnit(length = 1.15, maxWidth = 0.42, pinnaPairs = 7): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  const pushTri = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    colA: THREE.Color, colB: THREE.Color, colC: THREE.Color,
    ua = 0.5, va = 0, ub = 0, vb = 0.5, uc = 1, vc = 1
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    uvs.push(ua, va, ub, vb, uc, vc);
    colors.push(colA.r, colA.g, colA.b, colB.r, colB.g, colB.b, colC.r, colC.g, colC.b);
  };

  const stemBaseCol = new THREE.Color('#2E5924');
  const midLeafCol = new THREE.Color('#4B8C32');
  const tipLeafCol = new THREE.Color('#80BA44');

  const sampleSpine = (t: number) => {
    const z = t * length;
    // Graceful upward rise then outward arch droop
    const y = Math.sin(t * Math.PI * 0.78) * (length * 0.34) - t * t * (length * 0.14);
    return { y, z };
  };

  for (let i = 0; i < pinnaPairs; i++) {
    const t0 = 0.12 + (i / pinnaPairs) * 0.78;
    const t1 = Math.min(0.98, t0 + (0.78 / pinnaPairs) * 0.92);
    const tMid = (t0 + t1) * 0.5;
    const p0 = sampleSpine(t0);
    const p1 = sampleSpine(t1);
    const pMid = sampleSpine(tMid);

    // Envelope width peaks around 35% along the frond and tapers cleanly to tip
    const env = Math.sin(Math.pow(tMid, 0.72) * Math.PI);
    const halfW = maxWidth * (0.28 + 0.72 * env);
    const colBase = stemBaseCol.clone().lerp(midLeafCol, t0);
    const colTip = midLeafCol.clone().lerp(tipLeafCol, Math.min(1, tMid * 1.15));

    for (const side of [-1, 1]) {
      const tipX = side * halfW;
      const tipY = pMid.y + 0.03 * env - 0.04 * tMid;
      const tipZ = pMid.z + halfW * 0.32;
      if (side > 0) {
        pushTri(0, p0.y, p0.z, tipX, tipY, tipZ, 0, p1.y, p1.z, colBase, colTip, colBase, 0.5, t0, 1, tMid, 0.5, t1);
      } else {
        pushTri(0, p0.y, p0.z, 0, p1.y, p1.z, tipX, tipY, tipZ, colBase, colBase, colTip, 0.5, t0, 0.5, t1, 0, tMid);
      }
    }
  }

  // Pointed terminal tip leaflet
  const pEnd0 = sampleSpine(0.86);
  const pEnd1 = sampleSpine(1.04);
  const wEnd = maxWidth * 0.16;
  pushTri(-wEnd, pEnd0.y, pEnd0.z, wEnd, pEnd0.y, pEnd0.z, 0, pEnd1.y - 0.04, pEnd1.z, midLeafCol, midLeafCol, tipLeafCol);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper to append a transformed sculpted ivy leaf into a target array of non-indexed BufferGeometries.
 */
function appendLeafInstance(
  bucket: THREE.BufferGeometry[],
  unitLeaf: THREE.BufferGeometry,
  pos: THREE.Vector3,
  quat: THREE.Quaternion,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
  color: THREE.Color
): void {
  const g = unitLeaf.clone();
  const mat = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(scaleX, scaleY, scaleZ));
  g.applyMatrix4(mat);
  const count = g.getAttribute('position').count;
  const uv = g.getAttribute('uv');
  const cols = new Float32Array(count * 3);
  const tipTint = color.clone().offsetHSL(0.015, 0.06, 0.06);
  const baseTint = color.clone().multiplyScalar(0.84);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const v = uv.getY(i);
    c.copy(baseTint).lerp(tipTint, v);
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  bucket.push(g);
}

/**
 * Appends a hanging leafy vine curtain strand starting at `anchor` and draping straight down
 * with natural gentle S-sway, sculpted heart leaves, and occasional golden/pale-green berries.
 */
function appendHangingVineStrand(
  anchor: THREE.Vector3,
  surfaceNormal: THREE.Vector3,
  dropLen: number,
  stemRadius: number,
  leafDensity: number,
  rand: () => number,
  unitLeaf: THREE.BufferGeometry,
  unitBerry: THREE.BufferGeometry,
  stemBucket: THREE.BufferGeometry[],
  leafBucket: THREE.BufferGeometry[],
  berryBucket: THREE.BufferGeometry[],
  isIOS: boolean
): void {
  const swayX = (rand() - 0.5) * 0.28 + surfaceNormal.x * 0.14;
  const swayZ = (rand() - 0.5) * 0.28 + surfaceNormal.z * 0.14;
  const pts = [
    anchor.clone(),
    new THREE.Vector3(
      anchor.x + swayX * 0.45 + surfaceNormal.x * 0.08,
      anchor.y - dropLen * 0.33,
      anchor.z + swayZ * 0.45 + surfaceNormal.z * 0.08
    ),
    new THREE.Vector3(
      anchor.x + swayX * 0.92 + (rand() - 0.5) * 0.12,
      anchor.y - dropLen * 0.68,
      anchor.z + swayZ * 0.92 + (rand() - 0.5) * 0.12
    ),
    new THREE.Vector3(
      anchor.x + swayX * 0.78,
      anchor.y - dropLen,
      anchor.z + swayZ * 0.78
    ),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  stemBucket.push(
    buildFlutedOrganicTubeGeometry(
      curve,
      Math.max(0.018, stemRadius * 0.58),
      0.01,
      isIOS ? 6 : 9,
      isIOS ? 5 : 6,
      {
        fluteAmp: 0.09,
        twistTurns: 0.85,
        mossAmount: 0.16,
        baseColorHex: 0x628034,
        tipColorHex: 0x7da83c,
        seed: Math.floor(rand() * 10000),
      }
    )
  );

  const leafPalette = [
    new THREE.Color('#8EC444'),
    new THREE.Color('#70AD34'),
    new THREE.Color('#56912C'),
    new THREE.Color('#3F7424'),
    new THREE.Color('#A4D654'),
  ];
  const leafScaleMult = isIOS ? 0.66 : 1.08;
  const leafCount = Math.max(
    5,
    Math.round(dropLen * (isIOS ? 4.6 : 7.6) * leafDensity * leafScaleMult)
  );
  const dummyQ = new THREE.Quaternion();
  const euler = new THREE.Euler();

  for (let i = 0; i < leafCount; i++) {
    const t = (i + 0.25) / (leafCount + 0.35);
    const p = curve.getPointAt(Math.min(0.99, t));
    const yaw = i * 2.39996 + rand() * 0.7; // Golden-angle spiral around stem
    const pitch = 0.52 + rand() * 0.45;
    const roll = (rand() - 0.5) * 0.55;
    euler.set(pitch, yaw, roll, 'YXZ');
    dummyQ.setFromEuler(euler);

    // Fuller leaves near top crown, delicate smaller leaves near trailing tip
    const taper = 1.2 - t * 0.52;
    const s = (0.28 + rand() * 0.18) * taper * (0.85 + stemRadius * 2.2);
    const offset = new THREE.Vector3(Math.sin(yaw) * 0.05, 0, Math.cos(yaw) * 0.05);
    const col = leafPalette[Math.floor(rand() * leafPalette.length)].clone();
    // Sunlit crown at top, deeper shade lower down
    col.offsetHSL((rand() - 0.5) * 0.03, 0, (1 - t) * 0.05 - 0.015);

    appendLeafInstance(
      leafBucket,
      unitLeaf,
      p.clone().add(offset),
      dummyQ,
      s * (0.88 + rand() * 0.25),
      s,
      s * (0.95 + rand() * 0.25),
      col
    );

    // Glowing golden-yellow & pale-chartreuse buds/berries along hanging tendrils (reference image detail!)
    if (rand() < (isIOS ? 0.1 : 0.18) * leafDensity) {
      const bGeo = unitBerry.clone();
      const bScale = 0.044 + rand() * 0.026;
      const bPos = p.clone().add(new THREE.Vector3((rand() - 0.5) * 0.12, -0.05, (rand() - 0.5) * 0.12));
      bGeo.scale(bScale, bScale * 1.18, bScale);
      bGeo.translate(bPos.x, bPos.y, bPos.z);
      const bCol = rand() < 0.78 ? 0xf5d24e : 0xc6e65c;
      berryBucket.push(normalizeForBatch(bGeo, bCol));
    }
  }
}

/**
 * Generates batched 3D meshes (bark stems/roots, sculpted 3D ivy leaves, golden berries)
 * from an array of user-painted or preset `SurfaceVineStroke` records.
 */
export function buildSurfaceVinesGroup(
  strokes: SurfaceVineStroke[] | undefined
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'SurfaceVinesGroup';
  group.userData.isSurfaceVine = true;
  if (!strokes || strokes.length === 0) return group;

  const isIOS = isIOSDevice();
  const rootWoodGeos: THREE.BufferGeometry[] = [];
  const vineStemGeos: THREE.BufferGeometry[] = [];
  const leafGeos: THREE.BufferGeometry[] = [];
  const berryGeos: THREE.BufferGeometry[] = [];

  const unitLeaf = createSculptedIvyLeafUnit();
  const unitBerry = new THREE.IcosahedronGeometry(1, 0);

  const leafPalette = [
    new THREE.Color('#8CC042'),
    new THREE.Color('#6FA834'),
    new THREE.Color('#538C2C'),
    new THREE.Color('#3B6D24'),
    new THREE.Color('#9ED052'),
  ];

  const dummyQ = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const upVec = new THREE.Vector3(0, 1, 0);
  const altUp = new THREE.Vector3(1, 0, 0);

  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length < 2) continue;
    const rand = mulberry32(stroke.seed || 1337);
    const isRoot = stroke.kind === 'gnarledRoot' || stroke.kind === 'mossyRoot';
    const isHanging = stroke.kind === 'hangingIvy';
    const baseRadius = THREE.MathUtils.clamp(stroke.radius || 0.1, 0.03, 0.36);
    const leafDensity = THREE.MathUtils.clamp(stroke.leafDensity ?? 1.0, 0, 1.5);
    const hangLength = THREE.MathUtils.clamp(stroke.hangLength ?? 1.2, 0, 3.6);

    // Offset points slightly along their surface normal so stems/roots hug without burying or z-fighting
    const pts: THREE.Vector3[] = [];
    const nrms: THREE.Vector3[] = [];
    for (let i = 0; i < stroke.points.length; i++) {
      const [px, py, pz] = stroke.points[i];
      const rawN = stroke.normals?.[i] ?? [0, 1, 0];
      const n = new THREE.Vector3(rawN[0], rawN[1], rawN[2]);
      if (n.lengthSq() < 1e-4) n.set(0, 1, 0);
      else n.normalize();
      const lift = isRoot ? baseRadius * 0.42 : baseRadius * 0.48;
      pts.push(new THREE.Vector3(px + n.x * lift, py + n.y * lift, pz + n.z * lift));
      nrms.push(n);
    }

    const mainCurve = new THREE.CatmullRomCurve3(pts);
    const totalLen = Math.max(0.25, mainCurve.getLength());
    const tubularSegs = Math.min(isIOS ? 22 : 42, Math.max(8, Math.round(totalLen * (isIOS ? 3.2 : 5.5))));
    const radialSegs = isRoot ? (isIOS ? 6 : 8) : (isIOS ? 5 : 6);

    const sampleSurfaceNormal = (t: number): THREE.Vector3 => {
      const f = THREE.MathUtils.clamp(t, 0, 1) * (nrms.length - 1);
      const i0 = Math.floor(f);
      const i1 = Math.min(nrms.length - 1, i0 + 1);
      return nrms[i0].clone().lerp(nrms[i1], f - i0).normalize();
    };

    if (isRoot) {
      // 1. Primary gnarled tapered woody root hugging the rock/surface
      const mossAmt = stroke.kind === 'mossyRoot' ? 0.62 : 0.24;
      rootWoodGeos.push(
        buildFlutedOrganicTubeGeometry(
          mainCurve,
          baseRadius * 1.15,
          Math.max(0.018, baseRadius * 0.24),
          tubularSegs,
          radialSegs,
          {
            fluteAmp: 0.22,
            twistTurns: 1.8 + totalLen * 0.22,
            mossAmount: mossAmt,
            baseColorHex: 0x99724a,
            tipColorHex: 0x705033,
            mossColorHex: 0x76aa3e,
            seed: stroke.seed,
          }
        )
      );

      // 2. Intertwined braided secondary root strand twisting alongside the main root
      const braidPts: THREE.Vector3[] = [];
      const braidSamples = Math.max(6, Math.min(20, Math.round(totalLen * 2.6)));
      const braidPhase = rand() * Math.PI * 2;
      for (let i = 0; i <= braidSamples; i++) {
        const t = i / braidSamples;
        const p = mainCurve.getPointAt(t);
        const tang = mainCurve.getTangentAt(t).normalize();
        const surfN = sampleSurfaceNormal(t);
        const side = new THREE.Vector3().crossVectors(tang, surfN);
        if (side.lengthSq() < 1e-4) side.crossVectors(tang, Math.abs(tang.y) < 0.9 ? upVec : altUp);
        side.normalize();
        const ang = t * Math.PI * (2.5 + totalLen * 0.45) + braidPhase;
        const offsetR = THREE.MathUtils.lerp(baseRadius * 0.95, baseRadius * 0.28, t);
        braidPts.push(
          p
            .clone()
            .addScaledVector(side, Math.sin(ang) * offsetR * 1.25)
            .addScaledVector(surfN, (0.35 + 0.45 * Math.abs(Math.cos(ang))) * offsetR * 0.55)
        );
      }
      rootWoodGeos.push(
        buildFlutedOrganicTubeGeometry(
          new THREE.CatmullRomCurve3(braidPts),
          baseRadius * 0.54,
          Math.max(0.014, baseRadius * 0.16),
          Math.max(7, Math.round(tubularSegs * 0.7)),
          isIOS ? 5 : 6,
          {
            fluteAmp: 0.16,
            twistTurns: 2.2,
            mossAmount: mossAmt * 0.85,
            baseColorHex: 0x87623e,
            tipColorHex: 0x62462b,
            mossColorHex: 0x7cb242,
            seed: stroke.seed + 31,
          }
        )
      );

      // 3. Branching gripping side-rootlets fanning out into nearby rock crevices
      const branchCount = Math.min(isIOS ? 3 : 6, Math.max(2, Math.round(totalLen * 0.75)));
      for (let b = 0; b < branchCount; b++) {
        const tStart = 0.14 + (b / branchCount) * 0.72 + rand() * 0.08;
        const p0 = mainCurve.getPointAt(Math.min(0.95, tStart));
        const tang = mainCurve.getTangentAt(Math.min(0.95, tStart)).normalize();
        const surfN = sampleSurfaceNormal(tStart);
        const side = new THREE.Vector3().crossVectors(tang, surfN);
        if (side.lengthSq() < 1e-4) side.crossVectors(tang, upVec);
        side.normalize();
        const sideSign = b % 2 === 0 ? 1 : -1;
        const branchLen = Math.min(1.8, (0.45 + rand() * 0.85) * (0.7 + baseRadius * 2.5));
        const dir = tang.clone().multiplyScalar(0.55).addScaledVector(side, sideSign * (0.65 + rand() * 0.35)).normalize();
        const bPts = [
          p0.clone(),
          p0.clone().addScaledVector(dir, branchLen * 0.42).addScaledVector(surfN, baseRadius * 0.24),
          p0.clone().addScaledVector(dir, branchLen * 0.78).addScaledVector(side, sideSign * 0.12).addScaledVector(surfN, 0.04),
          p0.clone().addScaledVector(dir, branchLen).addScaledVector(surfN, -0.02),
        ];
        const rStart = THREE.MathUtils.lerp(baseRadius * 0.58, baseRadius * 0.22, tStart);
        rootWoodGeos.push(
          buildFlutedOrganicTubeGeometry(
            new THREE.CatmullRomCurve3(bPts),
            rStart,
            0.014,
            isIOS ? 6 : 9,
            5,
            {
              fluteAmp: 0.15,
              twistTurns: 1.1,
              mossAmount: mossAmt,
              baseColorHex: 0x8f6944,
              tipColorHex: 0x67492e,
              mossColorHex: 0x76aa3e,
              seed: stroke.seed + 71 + b * 17,
            }
          )
        );
      }

      // 4. If mossyRoot, tuck small clusters of mossy ivy leaves into root crevices
      if (stroke.kind === 'mossyRoot' && leafDensity > 0.05) {
        const tuftCount = Math.max(4, Math.round(totalLen * (isIOS ? 3 : 5.5) * leafDensity));
        for (let li = 0; li < tuftCount; li++) {
          const t = (li + rand() * 0.6) / tuftCount;
          const p = mainCurve.getPointAt(Math.min(0.98, t));
          const surfN = sampleSurfaceNormal(t);
          const pos = p.clone().addScaledVector(surfN, baseRadius * 0.52);
          euler.set(0.35 + rand() * 0.6, rand() * Math.PI * 2, (rand() - 0.5) * 0.6, 'YXZ');
          dummyQ.setFromEuler(euler);
          const s = (0.2 + rand() * 0.16) * (0.8 + baseRadius * 1.4);
          appendLeafInstance(
            leafGeos,
            unitLeaf,
            pos,
            dummyQ,
            s,
            s,
            s,
            leafPalette[Math.floor(rand() * leafPalette.length)]
          );
        }
      }
    } else {
      // LEAFY VINE or HANGING IVY
      const vineR = Math.min(0.088, baseRadius * 0.58);
      // 1. Primary woody-green clinging vine stem
      vineStemGeos.push(
        buildFlutedOrganicTubeGeometry(
          mainCurve,
          vineR,
          Math.max(0.014, vineR * 0.45),
          tubularSegs,
          radialSegs,
          {
            fluteAmp: 0.1,
            twistTurns: 1.4,
            mossAmount: 0.22,
            baseColorHex: 0x6d8437,
            tipColorHex: 0x82aa40,
            seed: stroke.seed,
          }
        )
      );

      // 2. Secondary looser looping tendril braiding & sagging slightly along the path
      if (totalLen > 0.7) {
        const loopPts: THREE.Vector3[] = [];
        const lSamples = Math.max(6, Math.min(18, Math.round(totalLen * 2.5)));
        const phase = rand() * Math.PI * 2;
        for (let i = 0; i <= lSamples; i++) {
          const t = i / lSamples;
          const p = mainCurve.getPointAt(t);
          const tang = mainCurve.getTangentAt(t).normalize();
          const surfN = sampleSurfaceNormal(t);
          const side = new THREE.Vector3().crossVectors(tang, surfN);
          if (side.lengthSq() < 1e-4) side.crossVectors(tang, upVec);
          side.normalize();
          const sag = Math.sin(t * Math.PI) * (isHanging ? 0.24 : 0.09);
          loopPts.push(
            p
              .clone()
              .addScaledVector(side, Math.sin(t * Math.PI * 3.2 + phase) * (0.12 + vineR * 1.8))
              .addScaledVector(surfN, 0.05 + 0.06 * Math.abs(Math.cos(t * Math.PI * 2.5 + phase)))
              .add(new THREE.Vector3(0, -sag, 0))
          );
        }
        vineStemGeos.push(
          buildFlutedOrganicTubeGeometry(
            new THREE.CatmullRomCurve3(loopPts),
            vineR * 0.64,
            0.012,
            Math.max(6, Math.round(tubularSegs * 0.65)),
            5,
            {
              fluteAmp: 0.08,
              twistTurns: 1.0,
              mossAmount: 0.16,
              baseColorHex: 0x7b923d,
              tipColorHex: 0x91ba48,
              seed: stroke.seed + 53,
            }
          )
        );
      }

      // 3. Sculpted 3D clinging ivy leaves clustered along the main stem
      const clingCount = Math.max(
        6,
        Math.round(totalLen * (isIOS ? 5.5 : 10.5) * leafDensity)
      );
      for (let i = 0; i < clingCount; i++) {
        const t = (i + rand() * 0.7) / clingCount;
        const p = mainCurve.getPointAt(Math.min(0.99, t));
        const tang = mainCurve.getTangentAt(Math.min(0.99, t)).normalize();
        const surfN = sampleSurfaceNormal(t);
        const side = new THREE.Vector3().crossVectors(tang, surfN);
        if (side.lengthSq() < 1e-4) side.crossVectors(tang, upVec);
        side.normalize();
        const sideSign = i % 2 === 0 ? 1 : -1;
        const spread = (0.06 + rand() * 0.16) * (0.8 + baseRadius * 2.4);
        const leafPos = p
          .clone()
          .addScaledVector(side, sideSign * spread)
          .addScaledVector(surfN, 0.02 + rand() * 0.06);

        // Orient leaf outward from surface normal & trailing gently downward
        const outDir = surfN
          .clone()
          .multiplyScalar(0.55)
          .addScaledVector(side, sideSign * 0.45)
          .add(new THREE.Vector3(0, -0.45 - rand() * 0.25, 0))
          .normalize();
        const yaw = Math.atan2(outDir.x, outDir.z) + (rand() - 0.5) * 0.55;
        const pitch = Math.asin(THREE.MathUtils.clamp(-outDir.y, -0.95, 0.95)) + (rand() - 0.5) * 0.35;
        euler.set(pitch, yaw, (rand() - 0.5) * 0.55, 'YXZ');
        dummyQ.setFromEuler(euler);

        const s = (0.24 + rand() * 0.2) * (0.78 + baseRadius * 2.1);
        const col = leafPalette[Math.floor(rand() * leafPalette.length)].clone();
        col.offsetHSL((rand() - 0.5) * 0.025, 0, (rand() - 0.5) * 0.06);
        appendLeafInstance(
          leafGeos,
          unitLeaf,
          leafPos,
          dummyQ,
          s * (0.88 + rand() * 0.24),
          s,
          s * (0.95 + rand() * 0.25),
          col
        );
      }

      // 4. Cascading hanging tendrils dropping downward (prominent on hangingIvy, subtle on leafyVine)
      const effectiveHang = isHanging ? Math.max(0.55, hangLength) : hangLength * 0.32;
      if (effectiveHang > 0.22) {
        const strandSpacing = isHanging ? (isIOS ? 0.52 : 0.34) : (isIOS ? 1.15 : 0.85);
        const strandCount = Math.min(isIOS ? 10 : 24, Math.max(2, Math.round(totalLen / strandSpacing)));
        for (let si = 0; si < strandCount; si++) {
          const t = (si + 0.25 + rand() * 0.5) / strandCount;
          const anchor = mainCurve.getPointAt(Math.min(0.98, t));
          const surfN = sampleSurfaceNormal(t);
          // Vary drop lengths naturally like a cascading waterfall curtain (longer in middle clusters)
          const bell = 0.58 + 0.55 * Math.sin(t * Math.PI);
          const drop = effectiveHang * bell * (0.55 + rand() * 0.65);
          if (drop < 0.24) continue;
          appendHangingVineStrand(
            anchor,
            surfN,
            drop,
            vineR,
            leafDensity,
            rand,
            unitLeaf,
            unitBerry,
            vineStemGeos,
            leafGeos,
            berryGeos,
            isIOS
          );
        }
      }
    }
  }

  unitLeaf.dispose();
  unitBerry.dispose();

  const { map: barkMap, bumpMap: barkBump } = getGnarledBarkTextures();

  if (rootWoodGeos.length > 0) {
    const mergedRoots = mergeGeometries(rootWoodGeos, false);
    for (const g of rootWoodGeos) g.dispose();
    if (mergedRoots) {
      const rootMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: barkMap,
        bumpMap: barkBump,
        bumpScale: 0.045,
        roughness: 0.91,
        metalness: 0.0,
        vertexColors: true,
      });
      const rootMesh = new THREE.Mesh(mergedRoots, rootMat);
      rootMesh.castShadow = !isIOS;
      rootMesh.receiveShadow = true;
      rootMesh.userData.isSurfaceVine = true;
      group.add(rootMesh);
    }
  }

  if (vineStemGeos.length > 0) {
    const mergedStems = mergeGeometries(vineStemGeos, false);
    for (const g of vineStemGeos) g.dispose();
    if (mergedStems) {
      const stemMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: barkMap,
        roughness: 0.86,
        metalness: 0.0,
        vertexColors: true,
      });
      const stemMesh = new THREE.Mesh(mergedStems, stemMat);
      stemMesh.castShadow = !isIOS;
      stemMesh.receiveShadow = true;
      stemMesh.userData.isSurfaceVine = true;
      group.add(stemMesh);
    }
  }

  if (leafGeos.length > 0) {
    const mergedLeaves = mergeGeometries(leafGeos, false);
    for (const g of leafGeos) g.dispose();
    if (mergedLeaves) {
      const leafMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.68,
        metalness: 0.0,
        side: THREE.DoubleSide,
        vertexColors: true,
      });
      const leafMesh = new THREE.Mesh(mergedLeaves, leafMat);
      leafMesh.castShadow = !isIOS;
      leafMesh.receiveShadow = true;
      leafMesh.userData.isSurfaceVine = true;
      group.add(leafMesh);
    }
  }

  if (berryGeos.length > 0) {
    const mergedBerries = mergeGeometries(berryGeos, false);
    for (const g of berryGeos) g.dispose();
    if (mergedBerries) {
      const berryMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.32,
        metalness: 0.05,
        emissive: new THREE.Color('#9e7c1c'),
        emissiveIntensity: 0.55,
        vertexColors: true,
      });
      const berryMesh = new THREE.Mesh(mergedBerries, berryMat);
      berryMesh.userData.isSurfaceVine = true;
      group.add(berryMesh);
    }
  }

  return group;
}

/**
 * Builds rich, reference-inspired cave-mouth organic dressing in cave-local coordinates:
 * - Raycasts directly against the real cave mouth boulder meshes (`rockMeshes`) so EVERY root,
 *   hanging ivy curtain, looped archway vine, sword fern, broadleaf hosta, and woodland mushroom
 *   sits 100% flush on the visible outer rock faces & ground — NEVER buried inside stone slabs!
 * - Keeps the entire central entrance walkway (|x| < 1.9m, y < 3.1m) completely clear to walk through.
 */
export function buildLushCaveMouthGreenery(
  parent: THREE.Group,
  rockMeshes: THREE.Object3D[] = []
): void {
  const isIOS = isIOSDevice();
  const rand = mulberry32(42077);

  // Prepare cave-local raycaster (works regardless of parent's world position/yaw!)
  parent.updateMatrixWorld(true);
  const parentWorldMat = parent.matrixWorld.clone();
  const invParentWorldMat = parentWorldMat.clone().invert();
  const normalMatToLocal = new THREE.Matrix3().getNormalMatrix(invParentWorldMat);
  const raycaster = new THREE.Raycaster();
  const hasRocks = rockMeshes.length > 0;

  const castLocalRay = (
    originLocal: THREE.Vector3,
    dirLocal: THREE.Vector3
  ): { point: THREE.Vector3; normal: THREE.Vector3 } | null => {
    if (!hasRocks) return null;
    const worldOrigin = originLocal.clone().applyMatrix4(parentWorldMat);
    const worldDir = dirLocal.clone().transformDirection(parentWorldMat).normalize();
    raycaster.set(worldOrigin, worldDir);
    const hits = raycaster.intersectObjects(rockMeshes, false);
    if (hits.length === 0) return null;
    const hit = hits[0];
    const localPt = hit.point.clone().applyMatrix4(invParentWorldMat);
    let localN = dirLocal.clone().negate();
    if (hit.face) {
      const objNormalMat = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
      const worldN = hit.face.normal.clone().applyMatrix3(objNormalMat).normalize();
      localN = worldN.applyMatrix3(normalMatToLocal).normalize();
    }
    if (localN.dot(dirLocal) > 0) localN.negate();
    return { point: localPt, normal: localN };
  };

  // Cast from front (+Z = +10) straight back (-Z) onto the outermost visible rock face
  const projectFront = (
    lx: number,
    ly: number,
    fallbackZ: number,
    pushOut = 0.08
  ): { point: [number, number, number]; normal: [number, number, number]; hit: boolean } => {
    const res = castLocalRay(new THREE.Vector3(lx, ly, 10.5), new THREE.Vector3(0, 0, -1));
    if (res && res.point.z > -1.2) {
      const p = res.point.clone().addScaledVector(res.normal, pushOut);
      // Slight +Z safety lift so faceted edges never clip curves
      p.z = Math.max(p.z, res.point.z + pushOut * 0.55);
      return {
        point: [p.x, p.y, p.z],
        normal: [res.normal.x, res.normal.y, res.normal.z],
        hit: true,
      };
    }
    return {
      point: [lx, ly, fallbackZ],
      normal: [0, 0.25, 0.96],
      hit: false,
    };
  };

  // Cast from top (+Y = +11) straight down (-Y) onto the uppermost visible boulder shelf
  const projectTop = (
    lx: number,
    lz: number,
    fallbackY: number,
    pushOut = 0.04
  ): { point: THREE.Vector3; normal: THREE.Vector3; hit: boolean } => {
    const res = castLocalRay(new THREE.Vector3(lx, 11.0, lz), new THREE.Vector3(0, -1, 0));
    if (res && res.point.y > 0.15) {
      const p = res.point.clone().addScaledVector(res.normal, pushOut);
      return { point: p, normal: res.normal, hit: true };
    }
    return {
      point: new THREE.Vector3(lx, fallbackY, lz),
      normal: new THREE.Vector3(0, 1, 0),
      hit: false,
    };
  };

  // Subdivide a 2D (x, y) silhouette path into tightly spaced points and project each one onto the real rock front
  const buildProjectedFrontStroke = (
    id: string,
    kind: SurfaceVineStroke['kind'],
    xyWaypoints: Array<[number, number, number?]>,
    radius: number,
    leafDensity: number,
    hangLength: number,
    seed: number,
    extraPush = 0.06,
    clearLowerLipDrop = 0
  ): SurfaceVineStroke => {
    // Subdivide waypoints so the curve closely follows convex boulder bulges (zero chord clipping!)
    const denseWaypoints: Array<[number, number, number]> = [];
    for (let i = 0; i < xyWaypoints.length; i++) {
      const [x0, y0, fz0 = 3.8] = xyWaypoints[i];
      denseWaypoints.push([x0, y0, fz0]);
      if (i < xyWaypoints.length - 1) {
        const [x1, y1, fz1 = 3.8] = xyWaypoints[i + 1];
        const segDist = Math.hypot(x1 - x0, y1 - y0);
        const subSteps = Math.max(1, Math.min(4, Math.round(segDist / 0.65)));
        for (let s = 1; s < subSteps; s++) {
          const t = s / subSteps;
          denseWaypoints.push([
            THREE.MathUtils.lerp(x0, x1, t),
            THREE.MathUtils.lerp(y0, y1, t),
            THREE.MathUtils.lerp(fz0, fz1, t),
          ]);
        }
      }
    }

    const points: [number, number, number][] = [];
    const normals: [number, number, number][] = [];
    for (const [wx, wy, fz] of denseWaypoints) {
      const proj = projectFront(wx, wy, fz, Math.max(0.05, radius * 0.52) + extraPush);
      // For hanging ivy curtains, probe below the lip too so cascading tendrils clear protruding overhang noses!
      if (clearLowerLipDrop > 0) {
        let maxLipZ = proj.point[2];
        for (const dy of [0.45, 0.95, 1.45]) {
          if (dy > clearLowerLipDrop) break;
          const lowerProbe = projectFront(wx, wy - dy, fz, 0.14);
          if (lowerProbe.hit && lowerProbe.point[2] > maxLipZ) {
            maxLipZ = lowerProbe.point[2];
          }
        }
        proj.point[2] = maxLipZ + 0.06;
      }
      points.push(proj.point);
      normals.push(proj.normal);
    }

    return {
      id,
      kind,
      points,
      normals,
      radius,
      leafDensity,
      hangLength,
      seed,
    };
  };

  // Find the actual frontmost Z of the cantilevered brow above the cave arch for catenary placement
  const leftBrowFront = projectFront(-2.2, 4.65, 3.6, 0.05);
  const centerBrowFront = projectFront(0.1, 4.85, 3.85, 0.05);
  const rightBrowFront = projectFront(2.2, 4.75, 3.7, 0.05);
  const browArchZ = Math.max(leftBrowFront.point[2], centerBrowFront.point[2], rightBrowFront.point[2]);

  // 1. Hand-crafted cave-mouth gnarled roots & thick cascading ivy curtains projected onto real rock faces!
  const caveStrokes: SurfaceVineStroke[] = [
    // HERO CROSS-BROW GNARLED MOSSY ROOT gripping across the entire front cantilevered lintel
    buildProjectedFrontStroke(
      'cave-root-brow-main',
      'mossyRoot',
      [
        [-5.2, 4.45, 3.2],
        [-3.6, 5.1, 3.55],
        [-1.8, 5.45, 3.75],
        [0.15, 5.65, 3.95],
        [2.05, 5.85, 3.9],
        [3.85, 5.15, 3.65],
        [5.1, 3.9, 3.4],
      ],
      0.24,
      0.75,
      0,
      101,
      0.08
    ),
    // SECONDARY LOWER BROW ROOT weaving right along the overhang arch lip
    buildProjectedFrontStroke(
      'cave-root-brow-lip',
      'gnarledRoot',
      [
        [-4.4, 4.25, 3.4],
        [-2.8, 4.62, 3.6],
        [-0.9, 4.88, 3.85],
        [1.15, 4.95, 3.95],
        [2.95, 4.72, 3.75],
        [4.35, 3.85, 3.5],
      ],
      0.16,
      0.35,
      0,
      107,
      0.08
    ),
    // LEFT COLOSSAL CASCADE ROOT gripping from upper-left brow down the entire front cheek to the floor
    buildProjectedFrontStroke(
      'cave-root-left-cheek',
      'gnarledRoot',
      [
        [-4.2, 4.85, 3.45],
        [-4.85, 3.65, 3.55],
        [-4.95, 2.45, 3.65],
        [-4.55, 1.35, 3.8],
        [-3.9, 0.58, 4.15],
        [-3.25, 0.14, 4.4],
      ],
      0.24,
      0.35,
      0,
      202,
      0.08
    ),
    // LEFT INNER ARCH ROOT twisting right beside the shadowed left cave jamb
    buildProjectedFrontStroke(
      'cave-root-left-inner',
      'mossyRoot',
      [
        [-3.55, 4.4, 3.45],
        [-3.38, 3.25, 3.45],
        [-3.18, 2.1, 3.5],
        [-3.02, 1.05, 3.75],
        [-2.82, 0.16, 4.25],
      ],
      0.17,
      0.45,
      0,
      209,
      0.08
    ),
    // RIGHT COLOSSAL INTERTWINED ROOT WEB cascading down the front right boulder mass (reference signature!)
    buildProjectedFrontStroke(
      'cave-root-right-cheek',
      'mossyRoot',
      [
        [3.15, 5.45, 3.8],
        [4.25, 4.25, 3.65],
        [4.85, 2.95, 3.75],
        [4.65, 1.65, 3.9],
        [4.05, 0.65, 4.2],
        [3.42, 0.16, 4.45],
      ],
      0.25,
      0.55,
      0,
      303,
      0.08
    ),
    // RIGHT OUTER SWEEPING ROOT branching diagonally across the far-right cliff boulders
    buildProjectedFrontStroke(
      'cave-root-right-outer',
      'gnarledRoot',
      [
        [3.85, 4.65, 3.65],
        [5.15, 3.45, 3.75],
        [5.75, 2.15, 3.95],
        [5.35, 0.95, 4.35],
      ],
      0.18,
      0.3,
      0,
      308,
      0.08
    ),
    // RIGHT INNER ARCH ROOT gripping the right portal cheek stone
    buildProjectedFrontStroke(
      'cave-root-right-inner',
      'gnarledRoot',
      [
        [3.35, 4.35, 3.55],
        [3.22, 3.1, 3.5],
        [3.08, 1.9, 3.58],
        [2.96, 0.85, 3.85],
        [2.85, 0.14, 4.35],
      ],
      0.16,
      0.3,
      0,
      311,
      0.08
    ),
    // LUSH LEFT HANGING IVY WATERFALL CURTAIN spilling thickly over the upper-left brow lip!
    buildProjectedFrontStroke(
      'cave-ivy-curtain-left',
      'hangingIvy',
      [
        [-3.85, 5.05, 3.65],
        [-3.05, 5.32, 3.75],
        [-2.25, 5.38, 3.85],
        [-1.38, 5.22, 3.95],
      ],
      0.15,
      1.5,
      2.95,
      404,
      0.12,
      1.45
    ),
    // LEFT UPPER BROW BUSHY IVY CROWN layer directly above the curtain for dense 3D foliage volume
    buildProjectedFrontStroke(
      'cave-ivy-crown-left',
      'hangingIvy',
      [
        [-3.55, 5.62, 3.45],
        [-2.62, 5.78, 3.6],
        [-1.68, 5.68, 3.72],
      ],
      0.13,
      1.4,
      1.65,
      414,
      0.14,
      1.0
    ),
    // LUSH RIGHT HANGING IVY WATERFALL CURTAIN spilling thickly over the upper-right brow lip!
    buildProjectedFrontStroke(
      'cave-ivy-curtain-right',
      'hangingIvy',
      [
        [1.15, 5.65, 3.98],
        [2.05, 5.78, 3.98],
        [2.95, 5.58, 3.85],
        [3.82, 5.05, 3.68],
      ],
      0.15,
      1.5,
      3.15,
      505,
      0.12,
      1.45
    ),
    // RIGHT UPPER BROW BUSHY IVY CROWN layer overflowing down into the right waterfall
    buildProjectedFrontStroke(
      'cave-ivy-crown-right',
      'hangingIvy',
      [
        [1.45, 6.22, 3.72],
        [2.45, 6.25, 3.72],
        [3.42, 5.82, 3.55],
      ],
      0.13,
      1.4,
      1.85,
      515,
      0.14,
      1.0
    ),
    // LEFT CHEEK CREEPING IVY clinging vibrantly down the sunlit front rock ledges
    buildProjectedFrontStroke(
      'cave-ivy-cling-left',
      'leafyVine',
      [
        [-4.55, 3.65, 3.65],
        [-4.1, 2.65, 3.7],
        [-3.68, 1.65, 3.85],
        [-3.38, 0.72, 4.2],
      ],
      0.1,
      1.35,
      0.85,
      606,
      0.1
    ),
    // RIGHT CHEEK CREEPING IVY climbing down the right boulder flank
    buildProjectedFrontStroke(
      'cave-ivy-cling-right',
      'leafyVine',
      [
        [4.55, 3.55, 3.68],
        [4.12, 2.55, 3.72],
        [3.7, 1.55, 3.88],
        [3.42, 0.72, 4.25],
      ],
      0.1,
      1.35,
      0.85,
      707,
      0.1
    ),
    // INNER CEILING HANGING VINES silhouetted just inside the glowing cave throat (high above head!)
    {
      id: 'cave-ivy-inner-arch',
      kind: 'hangingIvy',
      points: [
        [-1.85, 4.78, -1.2],
        [-0.75, 4.98, -1.5],
        [0.65, 4.95, -1.4],
        [1.75, 4.74, -1.15],
      ],
      normals: [
        [0.15, -0.92, 0.35],
        [0.05, -0.96, 0.25],
        [-0.05, -0.96, 0.25],
        [-0.15, -0.92, 0.35],
      ],
      radius: 0.085,
      leafDensity: 1.05,
      hangLength: 1.25,
      seed: 808,
    },
  ];

  const vineGroup = buildSurfaceVinesGroup(caveStrokes);
  parent.add(vineGroup);

  // 2. Sweeping Catenary-Looped Woody Vine Garlands draping gracefully across the front cave archway
  //    Positioned right in front of the shadowed arch lip (z ~ browArchZ - 0.15..0.75) with golden buds & leaves!
  //    All loops stay cleanly at y >= 3.2m so the player walks 100% unobstructed underneath.
  const loopWoodGeos: THREE.BufferGeometry[] = [];
  const loopLeafGeos: THREE.BufferGeometry[] = [];
  const loopBerryGeos: THREE.BufferGeometry[] = [];
  const unitLeaf = createSculptedIvyLeafUnit();
  const unitBerry = new THREE.IcosahedronGeometry(1, 0);

  const zFrontArch = browArchZ - 0.1;
  const zMidArch = browArchZ - 0.55;
  const catenarySpecs: Array<[THREE.Vector3, THREE.Vector3, number, number, number]> = [
    // [start, end, sag, radius, seed]
    [new THREE.Vector3(-2.65, 4.88, zFrontArch), new THREE.Vector3(2.55, 5.18, zFrontArch), 1.42, 0.072, 11],
    [new THREE.Vector3(-2.15, 4.95, zFrontArch - 0.22), new THREE.Vector3(2.25, 5.05, zFrontArch - 0.22), 1.05, 0.056, 23],
    [new THREE.Vector3(-3.15, 4.45, zMidArch), new THREE.Vector3(-0.25, 4.92, zFrontArch - 0.15), 0.72, 0.048, 37],
    [new THREE.Vector3(0.35, 5.08, zFrontArch - 0.15), new THREE.Vector3(3.15, 4.42, zMidArch), 0.76, 0.048, 49],
    [new THREE.Vector3(-2.35, 4.65, zMidArch - 0.55), new THREE.Vector3(2.35, 4.72, zMidArch - 0.55), 0.92, 0.046, 55],
    [new THREE.Vector3(-2.15, 4.72, -0.45), new THREE.Vector3(2.15, 4.78, -0.55), 0.85, 0.042, 61],
  ];
  const leafPalette = [
    new THREE.Color('#8EC444'),
    new THREE.Color('#70AD34'),
    new THREE.Color('#56912C'),
    new THREE.Color('#A4D654'),
  ];
  const dummyQ = new THREE.Quaternion();
  const euler = new THREE.Euler();

  for (const [a, b, sag, rad, seed] of catenarySpecs) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(t * Math.PI) * sag;
      p.z += Math.sin(t * Math.PI * 2 + seed) * 0.16;
      pts.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    loopWoodGeos.push(
      buildFlutedOrganicTubeGeometry(curve, rad, rad * 0.82, isIOS ? 10 : 18, 6, {
        fluteAmp: 0.14,
        twistTurns: 1.6,
        mossAmount: 0.25,
        baseColorHex: 0x8f6b43,
        tipColorHex: 0x7b983c,
        mossColorHex: 0x7eb342,
        seed,
      })
    );
    const leafCnt = isIOS ? 7 : 14;
    for (let li = 0; li < leafCnt; li++) {
      const t = 0.08 + (li / leafCnt) * 0.84;
      const p = curve.getPointAt(t);
      euler.set(0.6 + rand() * 0.45, rand() * Math.PI * 2, (rand() - 0.5) * 0.5, 'YXZ');
      dummyQ.setFromEuler(euler);
      const s = 0.24 + rand() * 0.16;
      appendLeafInstance(
        loopLeafGeos,
        unitLeaf,
        p,
        dummyQ,
        s,
        s,
        s,
        leafPalette[Math.floor(rand() * leafPalette.length)]
      );
      if (rand() < (isIOS ? 0.14 : 0.26)) {
        const bg = unitBerry.clone();
        const bs = 0.042 + rand() * 0.025;
        bg.scale(bs, bs * 1.15, bs);
        bg.translate(p.x + (rand() - 0.5) * 0.12, p.y - 0.08 - rand() * 0.12, p.z + (rand() - 0.5) * 0.1);
        loopBerryGeos.push(normalizeForBatch(bg, 0xf5d24e));
      }
    }
  }
  unitLeaf.dispose();
  unitBerry.dispose();

  const { map: barkMap } = getGnarledBarkTextures();
  if (loopWoodGeos.length > 0) {
    const merged = mergeGeometries(loopWoodGeos, false);
    for (const g of loopWoodGeos) g.dispose();
    if (merged) {
      const m = new THREE.Mesh(
        merged,
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          map: barkMap,
          roughness: 0.88,
          vertexColors: true,
        })
      );
      m.userData.isSurfaceVine = true;
      parent.add(m);
    }
  }
  if (loopLeafGeos.length > 0) {
    const merged = mergeGeometries(loopLeafGeos, false);
    for (const g of loopLeafGeos) g.dispose();
    if (merged) {
      const m = new THREE.Mesh(
        merged,
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.68,
          side: THREE.DoubleSide,
          vertexColors: true,
        })
      );
      m.userData.isSurfaceVine = true;
      parent.add(m);
    }
  }
  if (loopBerryGeos.length > 0) {
    const merged = mergeGeometries(loopBerryGeos, false);
    for (const g of loopBerryGeos) g.dispose();
    if (merged) {
      const m = new THREE.Mesh(
        merged,
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.32,
          emissive: new THREE.Color('#9e7c1c'),
          emissiveIntensity: 0.55,
          vertexColors: true,
        })
      );
      m.userData.isSurfaceVine = true;
      parent.add(m);
    }
  }

  // Helper: find a guaranteed-visible floor spot cleanly IN FRONT OF any cheek/base boulder at (x, minZ)
  const findClearFrontGroundZ = (lx: number, minZ: number, extraMargin = 0.25): number => {
    const probeToe = projectFront(lx, 0.22, minZ, 0.05);
    const probeLow = projectFront(lx, 0.55, minZ, 0.05);
    const probeMid = projectFront(lx, 1.05, minZ, 0.05);
    let frontZ = minZ;
    if (probeToe.hit) frontZ = Math.max(frontZ, probeToe.point[2] + extraMargin);
    if (probeLow.hit) frontZ = Math.max(frontZ, probeLow.point[2] + extraMargin);
    if (probeMid.hit) frontZ = Math.max(frontZ, probeMid.point[2] + extraMargin * 0.7);
    return frontZ;
  };

  // 3. Lush Multi-Frond Arching Sword Ferns & Broadleaf Ground Plants framing the entrance trail & rock ledges
  const frondUnit = createArchingFernFrondUnit(1.24, 0.48, isIOS ? 5 : 7);
  const greeneryGeos: THREE.BufferGeometry[] = [];

  const fernPlacements: Array<[number, number, number, number, number]> = [];

  // 3a. Dramatic FOREGROUND left & right arching sword ferns cleanly in front of the base boulders!
  const fgFernSpecs: Array<[number, number, number, number]> = [
    // [x, minZ, scale, fronds]
    [-3.35, 4.1, 1.48, isIOS ? 8 : 13],
    [-4.45, 4.25, 1.55, isIOS ? 8 : 13],
    [-2.45, 3.65, 1.12, isIOS ? 6 : 10],
    [3.45, 4.2, 1.45, isIOS ? 8 : 13],
    [4.55, 4.35, 1.52, isIOS ? 8 : 13],
    [2.52, 3.75, 1.12, isIOS ? 6 : 10],
    // Just inside the left & right shadowed entrance arch edges
    [-2.45, 0.25, 0.92, isIOS ? 5 : 8],
    [2.45, 0.15, 0.92, isIOS ? 5 : 8],
  ];
  for (const [fx, minZ, sc, cnt] of fgFernSpecs) {
    const fz = minZ > 1.5 ? findClearFrontGroundZ(fx, minZ, 0.22) : minZ;
    fernPlacements.push([fx, 0.06, fz, sc, cnt]);
  }

  // 3b. Perched ROCK-LEDGE ferns raycasted straight down onto visible upper-left & upper-right shelves!
  const ledgeFernCandidates: Array<[number, number, number, number]> = [
    // [x, z, scale, fronds]
    [-5.15, 2.75, 1.18, isIOS ? 6 : 10],
    [-3.65, 2.85, 1.15, isIOS ? 6 : 10],
    [-2.15, 2.55, 1.05, isIOS ? 5 : 9],
    [2.35, 2.65, 1.08, isIOS ? 5 : 9],
    [4.15, 2.75, 1.16, isIOS ? 6 : 10],
    [5.35, 2.85, 1.12, isIOS ? 6 : 10],
  ];
  for (const [lx, lz, sc, cnt] of ledgeFernCandidates) {
    const topHit = projectTop(lx, lz, 3.6, -0.04);
    if (topHit.hit && topHit.normal.y > 0.3) {
      fernPlacements.push([topHit.point.x, topHit.point.y, topHit.point.z + 0.18, sc, cnt]);
    }
  }

  const mat4 = new THREE.Matrix4();
  const posV = new THREE.Vector3();
  const scaleV = new THREE.Vector3();

  for (let fi = 0; fi < fernPlacements.length; fi++) {
    const [fx, fy, fz, sc, count] = fernPlacements[fi];
    for (let bi = 0; bi < count; bi++) {
      const ang = (bi / count) * Math.PI * 2 + fi * 0.73 + (rand() - 0.5) * 0.25;
      const tier = bi % 3;
      const pitch = -0.18 - tier * 0.16 + (rand() - 0.5) * 0.12;
      const fScale = sc * (0.74 + (2 - tier) * 0.18 + rand() * 0.14);
      euler.set(pitch, ang, (rand() - 0.5) * 0.18, 'YXZ');
      dummyQ.setFromEuler(euler);
      posV.set(fx + Math.sin(ang) * 0.08 * sc, fy, fz + Math.cos(ang) * 0.08 * sc);
      scaleV.set(fScale, fScale, fScale);
      mat4.compose(posV, dummyQ, scaleV);
      const fg = frondUnit.clone();
      fg.applyMatrix4(mat4);
      greeneryGeos.push(fg);
    }
  }
  frondUnit.dispose();

  // Broadleaf woodland floor plants / hosta rosettes hugging trail edges right in front of the base boulders
  const broadLeafUnit = createSculptedIvyLeafUnit();
  const hostaCandidates: Array<[number, number, number]> = [
    // [x, minZ, scale] — keeps |x| < 1.95 completely clear for the walkable dirt trail!
    [-2.25, 4.55, 1.32],
    [-2.95, 4.85, 1.28],
    [-2.15, 2.75, 1.05],
    [-3.95, 5.15, 1.38],
    [2.32, 4.65, 1.32],
    [3.05, 4.95, 1.28],
    [2.18, 2.85, 1.05],
    [4.05, 5.25, 1.36],
  ];
  const hostaPalette = [
    new THREE.Color('#4B8D32'),
    new THREE.Color('#63A83D'),
    new THREE.Color('#3B7327'),
    new THREE.Color('#7AB848'),
  ];
  for (let hi = 0; hi < hostaCandidates.length; hi++) {
    const [hx, minZ, sc] = hostaCandidates[hi];
    const hz = minZ > 1.5 ? findClearFrontGroundZ(hx, minZ, 0.26) : minZ;
    const hy = 0.05;
    const leafCount = isIOS ? 6 : 9;
    for (let li = 0; li < leafCount; li++) {
      const ang = (li / leafCount) * Math.PI * 2 + hi * 0.9 + (rand() - 0.5) * 0.3;
      euler.set(-0.22 - rand() * 0.28, ang, (rand() - 0.5) * 0.25, 'YXZ');
      dummyQ.setFromEuler(euler);
      const ls = (0.52 + rand() * 0.26) * sc;
      appendLeafInstance(
        greeneryGeos,
        broadLeafUnit,
        new THREE.Vector3(hx + Math.sin(ang) * 0.15 * sc, hy + 0.08, hz + Math.cos(ang) * 0.15 * sc),
        dummyQ,
        ls * 1.12,
        ls,
        ls * 1.18,
        hostaPalette[Math.floor(rand() * hostaPalette.length)]
      );
    }
  }
  broadLeafUnit.dispose();

  if (greeneryGeos.length > 0) {
    const mergedGreenery = mergeGeometries(greeneryGeos, false);
    for (const g of greeneryGeos) g.dispose();
    if (mergedGreenery) {
      const greenMesh = new THREE.Mesh(
        mergedGreenery,
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.7,
          side: THREE.DoubleSide,
          vertexColors: true,
        })
      );
      greenMesh.castShadow = !isIOS;
      greenMesh.receiveShadow = true;
      greenMesh.userData.isSurfaceVine = true;
      parent.add(greenMesh);
    }
  }

  // 4. Charming Woodland Mushroom Clusters nestled visibly beside the front stepping stones & base boulders!
  const mushGeos: THREE.BufferGeometry[] = [];
  const capLathePts = [
    new THREE.Vector2(0.0, 0.15),
    new THREE.Vector2(0.09, 0.145),
    new THREE.Vector2(0.18, 0.1),
    new THREE.Vector2(0.23, 0.022),
    new THREE.Vector2(0.2, 0.0),
    new THREE.Vector2(0.045, 0.016),
  ];
  const capUnit = new THREE.LatheGeometry(capLathePts, isIOS ? 8 : 12);
  const stemUnit = new THREE.CylinderGeometry(0.036, 0.056, 0.24, isIOS ? 6 : 8);
  stemUnit.translate(0, 0.12, 0);

  const mushroomSpecs: Array<[number, number, number]> = [
    // [x, minZ, scale]
    [-2.55, 4.45, 1.42],
    [-2.25, 4.22, 1.05],
    [-1.92, 3.35, 1.18],
    [-1.76, 3.18, 0.85],
    [2.05, 3.45, 1.24],
    [2.28, 3.28, 0.92],
    [2.68, 4.55, 1.38],
    [2.95, 4.35, 0.98],
  ];
  for (let mi = 0; mi < mushroomSpecs.length; mi++) {
    const [mx, minZ, sc] = mushroomSpecs[mi];
    const mz = minZ > 1.5 ? findClearFrontGroundZ(mx, minZ, 0.22) : minZ;
    const my = 0.02;
    const tiltX = (rand() - 0.5) * 0.22;
    const tiltZ = (rand() - 0.5) * 0.22;

    const st = stemUnit.clone();
    st.scale(sc, sc, sc);
    st.rotateX(tiltX);
    st.rotateZ(tiltZ);
    st.translate(mx, my, mz);
    mushGeos.push(normalizeForBatch(st, 0xf0e4ce));

    const cap = capUnit.clone();
    cap.scale(sc, sc, sc);
    cap.translate(0, 0.21 * sc, 0);
    cap.rotateX(tiltX);
    cap.rotateZ(tiltZ);
    cap.translate(mx, my, mz);
    const capColor = mi % 2 === 0 ? 0xc28a56 : 0xa56f42;
    mushGeos.push(normalizeForBatch(cap, capColor));
  }
  capUnit.dispose();
  stemUnit.dispose();

  if (mushGeos.length > 0) {
    const mergedMush = mergeGeometries(mushGeos, false);
    for (const g of mushGeos) g.dispose();
    if (mergedMush) {
      const mushMesh = new THREE.Mesh(
        mergedMush,
        new THREE.MeshStandardMaterial({
          color: '#ffffff',
          roughness: 0.74,
          vertexColors: true,
        })
      );
      mushMesh.receiveShadow = true;
      mushMesh.userData.isSurfaceVine = true;
      parent.add(mushMesh);
    }
  }
}
