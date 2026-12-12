import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  polygonizeSdfToGeometry,
  SdfFieldEvaluator,
  type SdfPrimitive,
} from '../world/sdfMarchingCubes';
import { isIOSDevice } from '../rendering/webglUtils';

export interface OrganicCaveBatGeometryPack {
  body: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
  fangs: THREE.BufferGeometry;
  innerBonesL: THREE.BufferGeometry;
  innerBonesR: THREE.BufferGeometry;
  innerMembraneL: THREE.BufferGeometry;
  innerMembraneR: THREE.BufferGeometry;
  outerBonesL: THREE.BufferGeometry;
  outerBonesR: THREE.BufferGeometry;
  outerMembraneL: THREE.BufferGeometry;
  outerMembraneR: THREE.BufferGeometry;
  wristOffsetX: number;
  wristOffsetY: number;
  wristOffsetZ: number;
}

export interface OrganicCaveBatMaterialPack {
  furMat: THREE.MeshStandardMaterial;
  boneMat: THREE.MeshStandardMaterial;
  membraneMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  fangMat: THREE.MeshStandardMaterial;
}

export interface OrganicFlyerBatGeometryPack {
  body: THREE.BufferGeometry;
  wingL: THREE.BufferGeometry;
  wingR: THREE.BufferGeometry;
}

const CAVE_BAT_WRIST_X = 0.34;
const CAVE_BAT_WRIST_Y = 0.095;
const CAVE_BAT_WRIST_Z = 0.052;

let cachedBatFurBumpTex: THREE.CanvasTexture | null = null;
let cachedBatWingColorTex: THREE.CanvasTexture | null = null;
let cachedBatWingBumpTex: THREE.CanvasTexture | null = null;
let cachedCaveBatPack: OrganicCaveBatGeometryPack | null = null;
let cachedFlyerBatPack: OrganicFlyerBatGeometryPack | null = null;

function stripSkinAttributes(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (geo.getAttribute('skinIndex')) geo.deleteAttribute('skinIndex');
  if (geo.getAttribute('skinWeight')) geo.deleteAttribute('skinWeight');
  if (!geo.getAttribute('uv')) {
    const pos = geo.getAttribute('position');
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = pos.getX(i) * 1.5 + 0.5;
      uvs[i * 2 + 1] = pos.getY(i) * 1.5 + 0.5;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  return geo;
}

function getBatFurBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedBatFurBumpTex) return cachedBatFurBumpTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#7A7A7A';
  ctx.fillRect(0, 0, size, size);

  // Soft directional velvety fur strands
  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 5 + rand() * 10;
    const tilt = (rand() - 0.5) * 2.4;
    const v = Math.floor(86 + rand() * 94);
    ctx.strokeStyle = `rgba(${v},${v},${v},0.48)`;
    ctx.lineWidth = 0.8 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + tilt * 0.5, y + len * 0.5, x + tilt, y + len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  cachedBatFurBumpTex = tex;
  return tex;
}

function getBatWingTextures(): {
  colorTex: THREE.CanvasTexture | null;
  bumpTex: THREE.CanvasTexture | null;
} {
  if (typeof document === 'undefined') return { colorTex: null, bumpTex: null };
  if (cachedBatWingColorTex && cachedBatWingBumpTex) {
    return { colorTex: cachedBatWingColorTex, bumpTex: cachedBatWingBumpTex };
  }

  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  if (!cCtx || !bCtx) return { colorTex: null, bumpTex: null };

  // Base warm translucent-feeling dark leather gradient (darker near bones/edges, smoky umber-plum center)
  const grad = cCtx.createRadialGradient(
    size * 0.52,
    size * 0.48,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.68
  );
  grad.addColorStop(0, '#5B4049');
  grad.addColorStop(0.58, '#3B2A33');
  grad.addColorStop(1, '#231920');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  // Subtle organic micro-creases & elastic collagen fibers across the patagium
  let seed = 44219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let i = 0; i < 42; i++) {
    const y0 = (i / 42) * size + (rand() - 0.5) * 6;
    const bow = (rand() - 0.5) * 18;
    cCtx.strokeStyle = `rgba(24, 15, 22, ${0.14 + rand() * 0.14})`;
    cCtx.lineWidth = 0.8 + rand() * 1.1;
    cCtx.beginPath();
    cCtx.moveTo(0, y0);
    cCtx.quadraticCurveTo(size * 0.5, y0 + bow, size, y0 + (rand() - 0.5) * 10);
    cCtx.stroke();

    bCtx.strokeStyle = `rgba(182, 182, 182, ${0.22 + rand() * 0.2})`;
    bCtx.lineWidth = 1.0 + rand() * 0.9;
    bCtx.beginPath();
    bCtx.moveTo(0, y0);
    bCtx.quadraticCurveTo(size * 0.5, y0 + bow, size, y0 + (rand() - 0.5) * 10);
    bCtx.stroke();
  }

  // Branching organic wing capillaries radiating from top-left toward trailing edge
  const drawVein = (
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    depth: number
  ) => {
    if (depth <= 0 || length < 10) return;
    const midX = x + Math.cos(angle + (rand() - 0.5) * 0.28) * length * 0.52;
    const midY = y + Math.sin(angle + (rand() - 0.5) * 0.28) * length * 0.52;
    const endX = x + Math.cos(angle) * length;
    const endY = y + Math.sin(angle) * length;

    cCtx.strokeStyle = `rgba(20, 12, 18, ${0.22 + depth * 0.08})`;
    cCtx.lineWidth = width;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.quadraticCurveTo(midX, midY, endX, endY);
    cCtx.stroke();

    bCtx.strokeStyle = `rgba(218, 218, 218, ${0.26 + depth * 0.1})`;
    bCtx.lineWidth = width * 1.15;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.quadraticCurveTo(midX, midY, endX, endY);
    bCtx.stroke();

    drawVein(midX, midY, angle + 0.35 + (rand() - 0.5) * 0.22, length * 0.62, width * 0.68, depth - 1);
    drawVein(endX, endY, angle - 0.28 + (rand() - 0.5) * 0.24, length * 0.66, width * 0.65, depth - 1);
  };

  for (let v = 0; v < 7; v++) {
    const startX = (v / 6) * size * 0.85;
    const startY = (rand() * 0.25) * size;
    drawVein(startX, startY, Math.PI * 0.36 + (rand() - 0.5) * 0.45, 78 + rand() * 52, 1.9, 3);
  }

  // Subtle fine leather grain speckles
  for (let p = 0; p < 500; p++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = 0.6 + rand() * 1.4;
    const dark = rand() > 0.45;
    cCtx.fillStyle = dark ? 'rgba(18, 12, 16, 0.14)' : 'rgba(128, 92, 102, 0.1)';
    cCtx.beginPath();
    cCtx.arc(px, py, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.ClampToEdgeWrapping;
  colorTex.wrapT = THREE.ClampToEdgeWrapping;
  colorTex.needsUpdate = true;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.ClampToEdgeWrapping;
  bumpTex.wrapT = THREE.ClampToEdgeWrapping;
  bumpTex.needsUpdate = true;

  cachedBatWingColorTex = colorTex;
  cachedBatWingBumpTex = bumpTex;
  return { colorTex, bumpTex };
}

/**
 * Builds a smooth, cambered, concave-scalloped 3D bat wing membrane bay between two curved finger/edge rails.
 * Rail A runs from a0 -> aMid -> a1 (u = 0, v in [0..1]).
 * Rail B runs from b0 -> bMid -> b1 (u = 1, v in [0..1]).
 * Leading edge connects a0 -> leadMid -> b0 (v = 0).
 * Trailing edge connects a1 -> b1 (v = 1) with an inward concave catenary scallop toward the leading edge.
 */
function buildScallopedMembraneBay(opts: {
  a0: THREE.Vector3;
  aMid: THREE.Vector3;
  a1: THREE.Vector3;
  b0: THREE.Vector3;
  bMid: THREE.Vector3;
  b1: THREE.Vector3;
  leadMid?: THREE.Vector3;
  scallopInward: number;
  camberZ: number;
  camberY: number;
  segsU?: number;
  segsV?: number;
  flipWinding?: boolean;
}): THREE.BufferGeometry {
  const segsU = opts.segsU ?? 8;
  const segsV = opts.segsV ?? 7;

  const evalQuad = (
    p0: THREE.Vector3,
    pm: THREE.Vector3,
    p1: THREE.Vector3,
    t: number,
    out: THREE.Vector3
  ) => {
    const it = 1 - t;
    const w0 = it * it;
    const wm = 2 * it * t;
    const w1 = t * t;
    out.set(
      p0.x * w0 + pm.x * wm + p1.x * w1,
      p0.y * w0 + pm.y * wm + p1.y * w1,
      p0.z * w0 + pm.z * wm + p1.z * w1
    );
  };

  const leadMid =
    opts.leadMid ??
    new THREE.Vector3().addVectors(opts.a0, opts.b0).multiplyScalar(0.5);

  const vertCount = (segsU + 1) * (segsV + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pLead = new THREE.Vector3();
  const pLin = new THREE.Vector3();
  const pTmp = new THREE.Vector3();

  // Warm backlit center color vs shadowed bone-edge color (linear)
  const boneEdgeCol = new THREE.Color('#342630');
  const membraneMidCol = new THREE.Color('#7C5863');
  const trailEdgeCol = new THREE.Color('#2B1E28');
  const cOut = new THREE.Color();

  let vi = 0;
  for (let iu = 0; iu <= segsU; iu++) {
    const u = iu / segsU;
    const archU = Math.sin(u * Math.PI); // 0 at bones, 1 at bay center
    evalQuad(opts.a0, leadMid, opts.b0, u, pLead);

    for (let iv = 0; iv <= segsV; iv++) {
      const v = iv / segsV;
      evalQuad(opts.a0, opts.aMid, opts.a1, v, pA);
      evalQuad(opts.b0, opts.bMid, opts.b1, v, pB);

      // Coons-style bilinear interpolation honoring curved leading edge
      pLin.lerpVectors(pA, pB, u);
      const linearLeadX = opts.a0.x + (opts.b0.x - opts.a0.x) * u;
      const linearLeadY = opts.a0.y + (opts.b0.y - opts.a0.y) * u;
      const linearLeadZ = opts.a0.z + (opts.b0.z - opts.a0.z) * u;
      const leadWeight = (1 - v) * (1 - v);
      pTmp.set(
        pLin.x + (pLead.x - linearLeadX) * leadWeight,
        pLin.y + (pLead.y - linearLeadY) * leadWeight,
        pLin.z + (pLead.z - linearLeadZ) * leadWeight
      );

      // Pull trailing edge smoothly inward toward leading edge for classic scalloped bat-wing arch
      const scallopPull = archU * Math.pow(v, 1.55) * opts.scallopInward;
      pTmp.lerp(pLead, scallopPull);

      // Subtle aerodynamic dome/camber billowing between bones
      const dome = archU * Math.sin(v * Math.PI);
      // Gentle micro-pleat ripple along trailing edge
      const pleat = Math.sin(u * Math.PI * 3) * v * v * 0.005;
      pTmp.z += dome * opts.camberZ + pleat;
      pTmp.y += dome * opts.camberY;

      positions[vi * 3] = pTmp.x;
      positions[vi * 3 + 1] = pTmp.y;
      positions[vi * 3 + 2] = pTmp.z;

      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;

      // Ambient-occlusion darkening near wing spars & trailing rim; warmer translucent glow in panel belly
      const centerSoft = Math.pow(archU, 0.72) * Math.sin(Math.min(1, v * 1.05) * Math.PI);
      cOut.copy(boneEdgeCol).lerp(membraneMidCol, centerSoft);
      if (v > 0.78) {
        cOut.lerp(trailEdgeCol, ((v - 0.78) / 0.22) * 0.55);
      }
      colors[vi * 3] = cOut.r;
      colors[vi * 3 + 1] = cOut.g;
      colors[vi * 3 + 2] = cOut.b;
      vi++;
    }
  }

  const stride = segsV + 1;
  for (let iu = 0; iu < segsU; iu++) {
    for (let iv = 0; iv < segsV; iv++) {
      const a = iu * stride + iv;
      const b = (iu + 1) * stride + iv;
      const c = iu * stride + (iv + 1);
      const d = (iu + 1) * stride + (iv + 1);
      if (opts.flipWinding) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildCaveBatBodyGeometry(): THREE.BufferGeometry {
  const furDark: [number, number, number] = [0.16, 0.13, 0.17];
  const furMid: [number, number, number] = [0.24, 0.19, 0.22];
  const furChest: [number, number, number] = [0.39, 0.30, 0.31];
  const earInner: [number, number, number] = [0.49, 0.28, 0.33];
  const noseRose: [number, number, number] = [0.43, 0.25, 0.30];
  const clawDark: [number, number, number] = [0.10, 0.085, 0.11];

  const prims: SdfPrimitive[] = [
    // Muscular tapered torso (narrow hips -> broad aerodynamic ribcage)
    {
      kind: 'capsule',
      a: [0, -0.145, -0.02],
      b: [0, 0.088, 0.024],
      oval: [1.14, 0.9],
      startRadius: 0.056,
      midRadius: 0.106,
      endRadius: 0.098,
      curvature: 0.18,
      blendScale: 0.95,
      color: furDark,
      boneA: 0,
    },
    // Soft downy pectoral chest swell (flight muscles)
    {
      kind: 'ellipsoid',
      a: [0, 0.048, 0.068],
      b: [0.092, 0.084, 0.068],
      startRadius: 0.08,
      midRadius: 0.08,
      endRadius: 0.08,
      curvature: 0,
      blendScale: 0.85,
      color: furChest,
      boneA: 0,
    },
    // Warm downy belly fur highlight (colorOnly)
    {
      kind: 'ellipsoid',
      a: [0, -0.025, 0.064],
      b: [0.068, 0.095, 0.055],
      startRadius: 0.07,
      midRadius: 0.07,
      endRadius: 0.07,
      curvature: 0,
      blendScale: 0.7,
      color: furChest,
      boneA: 0,
      colorOnly: true,
    },
    // Hunched dorsal back & shoulder blades
    {
      kind: 'ellipsoid',
      a: [0, 0.088, -0.042],
      b: [0.096, 0.074, 0.066],
      startRadius: 0.075,
      midRadius: 0.075,
      endRadius: 0.075,
      curvature: 0,
      blendScale: 0.85,
      color: furDark,
      boneA: 0,
    },
    // Thick furry neck & collar ruff
    {
      kind: 'capsule',
      a: [0, 0.105, 0.02],
      b: [0, 0.172, 0.048],
      oval: [1.16, 1.02],
      startRadius: 0.078,
      midRadius: 0.072,
      endRadius: 0.068,
      curvature: 0.06,
      blendScale: 0.78,
      color: furMid,
      boneA: 0,
    },
    // Domed cranium
    {
      kind: 'ellipsoid',
      a: [0, 0.20, 0.052],
      b: [0.084, 0.074, 0.086],
      startRadius: 0.078,
      midRadius: 0.078,
      endRadius: 0.078,
      curvature: 0,
      blendScale: 0.65,
      color: furMid,
      boneA: 0,
    },
    // Tapered fox-bat snout & muzzle
    {
      kind: 'capsule',
      a: [0, 0.178, 0.084],
      b: [0, 0.16, 0.158],
      oval: [1.18, 0.92],
      startRadius: 0.048,
      midRadius: 0.036,
      endRadius: 0.022,
      curvature: 0.08,
      blendScale: 0.42,
      color: furMid,
      boneA: 0,
    },
    // Upturned horseshoe leaf-nose tip
    {
      kind: 'capsule',
      a: [0, 0.163, 0.156],
      b: [0, 0.184, 0.172],
      oval: [1.22, 0.72],
      startRadius: 0.017,
      midRadius: 0.014,
      endRadius: 0.008,
      curvature: 0.12,
      blendScale: 0.22,
      color: noseRose,
      boneA: 0,
    },
    // Expressive lower jaw / chin
    {
      kind: 'capsule',
      a: [0, 0.146, 0.098],
      b: [0, 0.142, 0.145],
      oval: [1.1, 0.78],
      startRadius: 0.032,
      midRadius: 0.025,
      endRadius: 0.016,
      curvature: -0.05,
      blendScale: 0.34,
      color: furDark,
      boneA: 0,
    },
    // Tapered tail spine curving slightly behind hips
    {
      kind: 'capsule',
      a: [0, -0.145, -0.035],
      b: [0, -0.275, -0.068],
      startRadius: 0.032,
      midRadius: 0.02,
      endRadius: 0.009,
      curvature: -0.1,
      blendScale: 0.45,
      color: furDark,
      boneA: 0,
    },
    // Uropatagium tail web smoothly spanning between hind calves & tail
    {
      kind: 'ellipsoid',
      a: [0, -0.21, -0.044],
      b: [0.056, 0.068, 0.015],
      startRadius: 0.04,
      midRadius: 0.04,
      endRadius: 0.04,
      curvature: 0,
      blendScale: 0.35,
      color: [0.19, 0.14, 0.18],
      boneA: 0,
    },
  ];

  // Symmetric bilateral anatomy (shoulders, cheeks, brows, sockets, cupped ears, hind legs & gripping claws)
  for (const side of [-1, 1] as const) {
    // Wing-socket shoulder deltoid muscles
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.078, 0.074, -0.008],
      b: [0.048, 0.046, 0.048],
      startRadius: 0.045,
      midRadius: 0.045,
      endRadius: 0.045,
      curvature: 0,
      blendScale: 0.55,
      color: furDark,
      boneA: 0,
    });

    // Fluffy zygomatic cheek tufts
    prims.push({
      kind: 'ellipsoid',
      a: [side * 0.062, 0.174, 0.072],
      b: [0.046, 0.04, 0.044],
      startRadius: 0.04,
      midRadius: 0.04,
      endRadius: 0.04,
      curvature: 0,
      blendScale: 0.5,
      color: furMid,
      boneA: 0,
    });

    // Sculpted brow ridge over each eye
    prims.push({
      kind: 'capsule',
      a: [side * 0.026, 0.218, 0.106],
      b: [side * 0.058, 0.212, 0.095],
      startRadius: 0.018,
      midRadius: 0.019,
      endRadius: 0.014,
      curvature: 0.1,
      blendScale: 0.28,
      color: furDark,
      boneA: 0,
    });

    // Carved orbital eye socket (SDF subtraction so eyes nestle naturally inside the face)
    prims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.044, 0.194, 0.118],
      b: [0.022, 0.02, 0.024],
      startRadius: 0.02,
      midRadius: 0.02,
      endRadius: 0.02,
      curvature: 0,
      blendScale: 0.2,
      color: furDark,
      boneA: 0,
    });

    // Large flared, tapered bat ear pinna
    prims.push({
      kind: 'capsule',
      a: [side * 0.052, 0.236, 0.032],
      b: [side * 0.132, 0.382, 0.044],
      oval: [0.92, 0.44],
      startRadius: 0.045,
      midRadius: 0.048,
      endRadius: 0.012,
      curvature: 0.22,
      blendScale: 0.4,
      color: furDark,
      boneA: 0,
    });

    // Concave ear hollow carved out along the front of the pinna
    prims.push({
      kind: 'capsule',
      op: 'sub',
      a: [side * 0.068, 0.272, 0.072],
      b: [side * 0.116, 0.356, 0.068],
      oval: [0.85, 0.65],
      startRadius: 0.026,
      midRadius: 0.028,
      endRadius: 0.009,
      curvature: 0.12,
      blendScale: 0.18,
      color: earInner,
      boneA: 0,
    });

    // Warm dusky-rose inner ear lining tint (colorOnly)
    prims.push({
      kind: 'capsule',
      a: [side * 0.066, 0.268, 0.056],
      b: [side * 0.114, 0.352, 0.055],
      oval: [0.85, 0.6],
      startRadius: 0.032,
      midRadius: 0.034,
      endRadius: 0.012,
      curvature: 0.1,
      blendScale: 0.28,
      color: earInner,
      boneA: 0,
      colorOnly: true,
    });

    // Small characteristic bat tragus ear-lobe bump
    prims.push({
      kind: 'capsule',
      a: [side * 0.062, 0.232, 0.058],
      b: [side * 0.074, 0.262, 0.066],
      startRadius: 0.012,
      midRadius: 0.01,
      endRadius: 0.006,
      curvature: 0.08,
      blendScale: 0.18,
      color: earInner,
      boneA: 0,
    });

    // Hind thigh & shin reaching cleanly to the ceiling roost point
    prims.push({
      kind: 'capsule',
      a: [side * 0.044, -0.132, -0.014],
      b: [side * 0.052, -0.244, -0.008],
      startRadius: 0.03,
      midRadius: 0.021,
      endRadius: 0.015,
      curvature: -0.08,
      blendScale: 0.35,
      color: furDark,
      boneA: 0,
    });

    // Curved roosting foot & gripping claws (when inverted, grips upward into the rock)
    prims.push({
      kind: 'capsule',
      a: [side * 0.052, -0.244, -0.006],
      b: [side * 0.052, -0.274, 0.026],
      oval: [1.35, 0.9],
      startRadius: 0.015,
      midRadius: 0.014,
      endRadius: 0.008,
      curvature: 0.22,
      blendScale: 0.22,
      color: clawDark,
      boneA: 0,
    });
  }

  const res = isIOSDevice() ? 30 : 40;
  const result = polygonizeSdfToGeometry(new SdfFieldEvaluator(prims, 0.034), 1, res, false);
  return stripSkinAttributes(result.geometry);
}

function buildCaveBatWingBoneGeos(side: -1 | 1): {
  innerBones: THREE.BufferGeometry;
  outerBones: THREE.BufferGeometry;
} {
  const furShoulder: [number, number, number] = [0.22, 0.17, 0.21];
  const armSkin: [number, number, number] = [0.25, 0.18, 0.22];
  const fingerBone: [number, number, number] = [0.30, 0.22, 0.26];
  const clawTint: [number, number, number] = [0.46, 0.38, 0.36];

  const wx = side * CAVE_BAT_WRIST_X;
  const wy = CAVE_BAT_WRIST_Y;
  const wz = CAVE_BAT_WRIST_Z;

  // Inner arm: muscular humerus -> elbow -> sleek forearm radius -> wrist -> hooked thumb claw + 5th finger spar
  const innerPrims: SdfPrimitive[] = [
    // Upper arm (humerus) sweeping out & slightly back to elbow
    {
      kind: 'capsule',
      a: [0, 0, 0],
      b: [side * 0.155, -0.048, -0.042],
      startRadius: 0.034,
      midRadius: 0.025,
      endRadius: 0.021,
      curvature: 0.08,
      blendScale: 0.35,
      color: furShoulder,
      boneA: 0,
    },
    // Sleek forearm (radius) sweeping forward-up to the wrist joint
    {
      kind: 'capsule',
      a: [side * 0.155, -0.048, -0.042],
      b: [wx, wy, wz],
      startRadius: 0.021,
      midRadius: 0.017,
      endRadius: 0.019,
      curvature: 0.12,
      blendScale: 0.32,
      color: armSkin,
      boneA: 0,
    },
    // Wrist knuckle swell
    {
      kind: 'ellipsoid',
      a: [wx, wy, wz],
      b: [0.022, 0.02, 0.02],
      startRadius: 0.02,
      midRadius: 0.02,
      endRadius: 0.02,
      curvature: 0,
      blendScale: 0.26,
      color: fingerBone,
      boneA: 0,
    },
    // Characteristic hooked bat thumb + sharp claw at the wrist
    {
      kind: 'capsule',
      a: [wx, wy + 0.008, wz + 0.004],
      b: [wx + side * 0.018, wy + 0.056, wz + 0.038],
      startRadius: 0.013,
      midRadius: 0.01,
      endRadius: 0.007,
      curvature: 0.16,
      blendScale: 0.2,
      color: armSkin,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [wx + side * 0.018, wy + 0.056, wz + 0.038],
      b: [wx + side * 0.004, wy + 0.072, wz + 0.068],
      startRadius: 0.007,
      midRadius: 0.005,
      endRadius: 0.003,
      curvature: 0.18,
      blendScale: 0.14,
      color: clawTint,
      boneA: 0,
    },
    // Fifth finger spar sweeping down-back along the inner/outer wing boundary
    {
      kind: 'capsule',
      a: [wx, wy, wz],
      b: [side * 0.325, -0.085, -0.025],
      startRadius: 0.014,
      midRadius: 0.011,
      endRadius: 0.01,
      curvature: 0.06,
      blendScale: 0.24,
      color: fingerBone,
      boneA: 0,
    },
    {
      kind: 'capsule',
      a: [side * 0.325, -0.085, -0.025],
      b: [side * 0.28, -0.25, -0.095],
      startRadius: 0.01,
      midRadius: 0.008,
      endRadius: 0.005,
      curvature: -0.08,
      blendScale: 0.2,
      color: fingerBone,
      boneA: 0,
    },
  ];

  // Outer wing fingers (origin = wrist joint [0, 0, 0]): 2nd/3rd leading wingtip finger + 4th middle finger
  const outerPrims: SdfPrimitive[] = [
    // Leading 3rd finger proximal segment
    {
      kind: 'capsule',
      a: [0, 0, 0],
      b: [side * 0.265, 0.042, -0.016],
      startRadius: 0.017,
      midRadius: 0.013,
      endRadius: 0.011,
      curvature: 0.1,
      blendScale: 0.24,
      color: fingerBone,
      boneA: 0,
    },
    // Leading 3rd finger distal sweep tapering to graceful pointed wingtip
    {
      kind: 'capsule',
      a: [side * 0.265, 0.042, -0.016],
      b: [side * 0.495, -0.042, -0.088],
      startRadius: 0.011,
      midRadius: 0.0085,
      endRadius: 0.0045,
      curvature: -0.1,
      blendScale: 0.2,
      color: fingerBone,
      boneA: 0,
    },
    // 4th finger proximal segment
    {
      kind: 'capsule',
      a: [0, 0, 0],
      b: [side * 0.195, -0.105, -0.042],
      startRadius: 0.013,
      midRadius: 0.01,
      endRadius: 0.009,
      curvature: 0.05,
      blendScale: 0.22,
      color: fingerBone,
      boneA: 0,
    },
    // 4th finger distal segment
    {
      kind: 'capsule',
      a: [side * 0.195, -0.105, -0.042],
      b: [side * 0.33, -0.275, -0.125],
      startRadius: 0.009,
      midRadius: 0.007,
      endRadius: 0.0045,
      curvature: -0.08,
      blendScale: 0.18,
      color: fingerBone,
      boneA: 0,
    },
  ];

  const innerRes = isIOSDevice() ? 22 : 30;
  const outerRes = isIOSDevice() ? 20 : 28;
  const innerBones = stripSkinAttributes(
    polygonizeSdfToGeometry(new SdfFieldEvaluator(innerPrims, 0.018), 1, innerRes, false).geometry
  );
  const outerBones = stripSkinAttributes(
    polygonizeSdfToGeometry(new SdfFieldEvaluator(outerPrims, 0.016), 1, outerRes, false).geometry
  );
  return { innerBones, outerBones };
}

function buildCaveBatWingMembraneGeos(side: -1 | 1): {
  innerMembrane: THREE.BufferGeometry;
  outerMembrane: THREE.BufferGeometry;
} {
  const wx = side * CAVE_BAT_WRIST_X;
  const wy = CAVE_BAT_WRIST_Y;
  const wz = CAVE_BAT_WRIST_Z;
  const flip = side < 0;

  // Inner plagiopatagium membrane: body flank/ankle (a0->a1) out to 5th finger (b0->b1)
  const innerMembrane = buildScallopedMembraneBay({
    a0: new THREE.Vector3(0, 0, 0),
    aMid: new THREE.Vector3(side * -0.025, -0.11, -0.025),
    a1: new THREE.Vector3(side * -0.032, -0.26, -0.018),
    b0: new THREE.Vector3(wx, wy, wz),
    bMid: new THREE.Vector3(side * 0.325, -0.085, -0.025),
    b1: new THREE.Vector3(side * 0.28, -0.25, -0.095),
    leadMid: new THREE.Vector3(side * 0.155, -0.02, -0.02),
    scallopInward: 0.3,
    camberZ: 0.036,
    camberY: 0.022,
    segsU: 9,
    segsV: 7,
    flipWinding: flip,
  });

  // Outer dactylopatagium: Bay 1 (5th finger reference -> 4th finger) + Bay 2 (4th finger -> 3rd leading finger)
  // Coordinates are in wrist-local space (origin = wrist [0, 0, 0])
  const fifthMid = new THREE.Vector3(side * 0.325 - wx, -0.085 - wy, -0.025 - wz);
  const fifthTip = new THREE.Vector3(side * 0.28 - wx, -0.25 - wy, -0.095 - wz);

  const fourthMid = new THREE.Vector3(side * 0.195, -0.105, -0.042);
  const fourthTip = new THREE.Vector3(side * 0.33, -0.275, -0.125);

  const thirdMid = new THREE.Vector3(side * 0.265, 0.042, -0.016);
  const thirdTip = new THREE.Vector3(side * 0.495, -0.042, -0.088);

  const bayInner = buildScallopedMembraneBay({
    a0: new THREE.Vector3(0, 0, 0),
    aMid: fifthMid,
    a1: fifthTip,
    b0: new THREE.Vector3(0, 0, 0),
    bMid: fourthMid,
    b1: fourthTip,
    scallopInward: 0.34,
    camberZ: 0.032,
    camberY: 0.018,
    segsU: 8,
    segsV: 7,
    flipWinding: flip,
  });

  const bayTip = buildScallopedMembraneBay({
    a0: new THREE.Vector3(0, 0, 0),
    aMid: fourthMid,
    a1: fourthTip,
    b0: new THREE.Vector3(0, 0, 0),
    bMid: thirdMid,
    b1: thirdTip,
    scallopInward: 0.32,
    camberZ: 0.034,
    camberY: 0.02,
    segsU: 8,
    segsV: 7,
    flipWinding: flip,
  });

  const mergedOuter = mergeGeometries([bayInner, bayTip], false);
  bayInner.dispose();
  bayTip.dispose();

  return {
    innerMembrane,
    outerMembrane: mergedOuter ?? buildScallopedMembraneBay({
      a0: new THREE.Vector3(0, 0, 0),
      aMid: fifthMid,
      a1: fifthTip,
      b0: new THREE.Vector3(0, 0, 0),
      bMid: thirdMid,
      b1: thirdTip,
      scallopInward: 0.3,
      camberZ: 0.03,
      camberY: 0.018,
      flipWinding: flip,
    }),
  };
}

function buildCaveBatDetailGeos(): {
  eyes: THREE.BufferGeometry;
  fangs: THREE.BufferGeometry;
} {
  // Glossy oval eyes recessed neatly into the carved SDF orbital sockets
  const eyeL = new THREE.SphereGeometry(0.0165, 10, 8);
  eyeL.scale(0.95, 1.05, 0.85);
  eyeL.translate(-0.042, 0.194, 0.111);

  const eyeR = new THREE.SphereGeometry(0.0165, 10, 8);
  eyeR.scale(0.95, 1.05, 0.85);
  eyeR.translate(0.042, 0.194, 0.111);

  const eyes = mergeGeometries([eyeL, eyeR], false) ?? eyeL;
  eyeR.dispose();
  if (eyes !== eyeL) eyeL.dispose();

  // Tiny subtle ivory canine fangs tucked cleanly under the upper muzzle
  const fangL = new THREE.ConeGeometry(0.0042, 0.017, 6);
  fangL.rotateX(Math.PI);
  fangL.translate(-0.014, 0.145, 0.143);

  const fangR = new THREE.ConeGeometry(0.0042, 0.017, 6);
  fangR.rotateX(Math.PI);
  fangR.translate(0.014, 0.145, 0.143);

  const fangs = mergeGeometries([fangL, fangR], false) ?? fangL;
  fangR.dispose();
  if (fangs !== fangL) fangL.dispose();

  return { eyes, fangs };
}

function getOrBuildBaseCaveBatPack(): OrganicCaveBatGeometryPack {
  if (cachedCaveBatPack) return cachedCaveBatPack;
  const body = buildCaveBatBodyGeometry();
  const { eyes, fangs } = buildCaveBatDetailGeos();
  const bonesL = buildCaveBatWingBoneGeos(-1);
  const bonesR = buildCaveBatWingBoneGeos(1);
  const memL = buildCaveBatWingMembraneGeos(-1);
  const memR = buildCaveBatWingMembraneGeos(1);

  cachedCaveBatPack = {
    body,
    eyes,
    fangs,
    innerBonesL: bonesL.innerBones,
    innerBonesR: bonesR.innerBones,
    innerMembraneL: memL.innerMembrane,
    innerMembraneR: memR.innerMembrane,
    outerBonesL: bonesL.outerBones,
    outerBonesR: bonesR.outerBones,
    outerMembraneL: memL.outerMembrane,
    outerMembraneR: memR.outerMembrane,
    wristOffsetX: CAVE_BAT_WRIST_X,
    wristOffsetY: CAVE_BAT_WRIST_Y,
    wristOffsetZ: CAVE_BAT_WRIST_Z,
  };
  return cachedCaveBatPack;
}

/**
 * Returns cloned geometries (safe for scene unmount disposal!) and fresh PBR materials
 * backed by cached procedural fur & veined-leather wing textures for all bats in a cave group.
 */
export function createOrganicCaveBatRenderPack(): {
  geos: OrganicCaveBatGeometryPack;
  mats: OrganicCaveBatMaterialPack;
} {
  const base = getOrBuildBaseCaveBatPack();
  const furBump = getBatFurBumpTexture();
  const { colorTex: wingColorTex, bumpTex: wingBumpTex } = getBatWingTextures();

  const geos: OrganicCaveBatGeometryPack = {
    body: base.body.clone(),
    eyes: base.eyes.clone(),
    fangs: base.fangs.clone(),
    innerBonesL: base.innerBonesL.clone(),
    innerBonesR: base.innerBonesR.clone(),
    innerMembraneL: base.innerMembraneL.clone(),
    innerMembraneR: base.innerMembraneR.clone(),
    outerBonesL: base.outerBonesL.clone(),
    outerBonesR: base.outerBonesR.clone(),
    outerMembraneL: base.outerMembraneL.clone(),
    outerMembraneR: base.outerMembraneR.clone(),
    wristOffsetX: base.wristOffsetX,
    wristOffsetY: base.wristOffsetY,
    wristOffsetZ: base.wristOffsetZ,
  };

  const furMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
    bumpMap: furBump,
    bumpScale: 0.012,
  });

  const boneMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.04,
  });

  const membraneMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    vertexColors: true,
    map: wingColorTex,
    bumpMap: wingBumpTex,
    bumpScale: 0.015,
    roughness: 0.62,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: '#D97706',
    emissive: '#B45309',
    emissiveIntensity: 0.52,
    roughness: 0.12,
    metalness: 0.1,
  });

  const fangMat = new THREE.MeshStandardMaterial({
    color: '#F5EFE6',
    roughness: 0.32,
    metalness: 0.05,
  });

  return {
    geos,
    mats: { furMat, boneMat, membraneMat, eyeMat, fangMat },
  };
}

/**
 * Builds an articulated 2-joint organic SDF cave bat instance ready for upside-down roosting and swooping flight.
 */
export function createOrganicCaveBatInstance(
  geos: OrganicCaveBatGeometryPack,
  mats: OrganicCaveBatMaterialPack
): {
  group: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftWingOuter: THREE.Group;
  rightWingOuter: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'OrganicSdfCaveBat';

  const bodyMesh = new THREE.Mesh(geos.body, mats.furMat);
  const eyeMesh = new THREE.Mesh(geos.eyes, mats.eyeMat);
  const fangMesh = new THREE.Mesh(geos.fangs, mats.fangMat);
  group.add(bodyMesh, eyeMesh, fangMesh);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.082, 0.072, -0.008);
  leftWing.add(
    new THREE.Mesh(geos.innerBonesL, mats.boneMat),
    new THREE.Mesh(geos.innerMembraneL, mats.membraneMat)
  );
  const leftWingOuter = new THREE.Group();
  leftWingOuter.position.set(-geos.wristOffsetX, geos.wristOffsetY, geos.wristOffsetZ);
  leftWingOuter.add(
    new THREE.Mesh(geos.outerBonesL, mats.boneMat),
    new THREE.Mesh(geos.outerMembraneL, mats.membraneMat)
  );
  leftWing.add(leftWingOuter);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.082, 0.072, -0.008);
  rightWing.add(
    new THREE.Mesh(geos.innerBonesR, mats.boneMat),
    new THREE.Mesh(geos.innerMembraneR, mats.membraneMat)
  );
  const rightWingOuter = new THREE.Group();
  rightWingOuter.position.set(geos.wristOffsetX, geos.wristOffsetY, geos.wristOffsetZ);
  rightWingOuter.add(
    new THREE.Mesh(geos.outerBonesR, mats.boneMat),
    new THREE.Mesh(geos.outerMembraneR, mats.membraneMat)
  );
  rightWing.add(rightWingOuter);

  group.add(leftWing, rightWing);
  return { group, leftWing, rightWing, leftWingOuter, rightWingOuter };
}

/**
 * Upgraded organic SDF geometry pack for flying bat / cavern gargoyle baddies (`creaturesAndHero.ts`).
 * Features a sculpted hunched bat-demon torso, cupped bat ears, swept horns, snouted jaw, carved sockets,
 * and full anatomical scalloped bat wings with SDF arm/finger spars + curved cambered webbing.
 */
export function getOrBuildOrganicFlyerBatGeos(): OrganicFlyerBatGeometryPack {
  if (cachedFlyerBatPack) {
    return {
      body: cachedFlyerBatPack.body.clone(),
      wingL: cachedFlyerBatPack.wingL.clone(),
      wingR: cachedFlyerBatPack.wingR.clone(),
    };
  }

  const bodyPrims: SdfPrimitive[] = [
    // Muscular arched bat-flyer torso
    {
      kind: 'capsule',
      a: [0, 0.28, -0.14],
      b: [0, 0.45, 0.14],
      oval: [1.1, 0.9],
      startRadius: 0.15,
      midRadius: 0.24,
      endRadius: 0.21,
      curvature: 0.15,
      blendScale: 0.65,
      color: [1, 1, 1],
      boneA: 0,
    },
    // Pectoral flight-muscle ridge
    {
      kind: 'ellipsoid',
      a: [0, 0.42, 0.18],
      b: [0.18, 0.15, 0.13],
      startRadius: 0.15,
      midRadius: 0.15,
      endRadius: 0.15,
      curvature: 0,
      blendScale: 0.55,
      color: [1, 1, 1],
      boneA: 0,
    },
    // Domed cranium
    {
      kind: 'ellipsoid',
      a: [0, 0.58, 0.21],
      b: [0.165, 0.148, 0.168],
      startRadius: 0.155,
      midRadius: 0.155,
      endRadius: 0.155,
      curvature: 0,
      blendScale: 0.48,
      color: [1, 1, 1],
      boneA: 0,
    },
    // Fierce tapered bat snout
    {
      kind: 'capsule',
      a: [0, 0.55, 0.26],
      b: [0, 0.51, 0.40],
      oval: [1.18, 0.9],
      startRadius: 0.095,
      midRadius: 0.072,
      endRadius: 0.044,
      curvature: 0.08,
      blendScale: 0.34,
      color: [1, 1, 1],
      boneA: 0,
    },
    // Upturned nose-leaf
    {
      kind: 'capsule',
      a: [0, 0.52, 0.39],
      b: [0, 0.565, 0.42],
      oval: [1.2, 0.72],
      startRadius: 0.032,
      midRadius: 0.025,
      endRadius: 0.012,
      curvature: 0.12,
      blendScale: 0.18,
      color: [1, 1, 1],
      boneA: 0,
    },
    // Tapered whip tail
    {
      kind: 'capsule',
      a: [0, 0.24, -0.2],
      b: [0, 0.06, -0.56],
      startRadius: 0.064,
      midRadius: 0.038,
      endRadius: 0.014,
      curvature: -0.12,
      blendScale: 0.32,
      color: [1, 1, 1],
      boneA: 0,
    },
  ];

  for (const side of [-1, 1] as const) {
    // Wing shoulder deltoid
    bodyPrims.push({
      kind: 'ellipsoid',
      a: [side * 0.18, 0.46, 0.04],
      b: [0.1, 0.095, 0.1],
      startRadius: 0.095,
      midRadius: 0.095,
      endRadius: 0.095,
      curvature: 0,
      blendScale: 0.42,
      color: [1, 1, 1],
      boneA: 0,
    });
    // Flared cupped bat ears
    bodyPrims.push({
      kind: 'capsule',
      a: [side * 0.105, 0.66, 0.18],
      b: [side * 0.255, 0.93, 0.11],
      oval: [0.9, 0.45],
      startRadius: 0.075,
      midRadius: 0.078,
      endRadius: 0.018,
      curvature: 0.2,
      blendScale: 0.3,
      color: [1, 1, 1],
      boneA: 0,
    });
    // Concave ear hollow subtraction
    bodyPrims.push({
      kind: 'capsule',
      op: 'sub',
      a: [side * 0.135, 0.72, 0.25],
      b: [side * 0.225, 0.88, 0.17],
      oval: [0.85, 0.65],
      startRadius: 0.042,
      midRadius: 0.045,
      endRadius: 0.014,
      curvature: 0.1,
      blendScale: 0.16,
      color: [1, 1, 1],
      boneA: 0,
    });
    // Brow ridge + carved eye socket
    bodyPrims.push({
      kind: 'capsule',
      a: [side * 0.055, 0.625, 0.32],
      b: [side * 0.115, 0.612, 0.29],
      startRadius: 0.032,
      midRadius: 0.032,
      endRadius: 0.022,
      curvature: 0.1,
      blendScale: 0.22,
      color: [1, 1, 1],
      boneA: 0,
    });
    bodyPrims.push({
      kind: 'ellipsoid',
      op: 'sub',
      a: [side * 0.085, 0.58, 0.34],
      b: [0.042, 0.038, 0.044],
      startRadius: 0.04,
      midRadius: 0.04,
      endRadius: 0.04,
      curvature: 0,
      blendScale: 0.18,
      color: [1, 1, 1],
      boneA: 0,
    });
    // Tucked clawed hind legs
    bodyPrims.push({
      kind: 'capsule',
      a: [side * 0.105, 0.24, -0.06],
      b: [side * 0.12, 0.06, -0.04],
      startRadius: 0.055,
      midRadius: 0.038,
      endRadius: 0.024,
      curvature: -0.08,
      blendScale: 0.28,
      color: [1, 1, 1],
      boneA: 0,
    });
  }

  const bodyRes = isIOSDevice() ? 24 : 32;
  const bodyGeo = stripSkinAttributes(
    polygonizeSdfToGeometry(new SdfFieldEvaluator(bodyPrims, 0.055), 1, bodyRes, false).geometry
  );
  bodyGeo.deleteAttribute('color');

  // Build full anatomical scalloped bat wing (merged SDF skeleton + 3-bay curved scalloped membrane)
  const buildFlyerWing = (side: -1 | 1): THREE.BufferGeometry => {
    const flip = side < 0;
    const elbow = new THREE.Vector3(side * 0.22, -0.06, -0.05);
    const wrist = new THREE.Vector3(side * 0.48, 0.16, 0.1);
    const f5Mid = new THREE.Vector3(side * 0.45, -0.1, -0.06);
    const f5Tip = new THREE.Vector3(side * 0.38, -0.34, -0.18);
    const f4Mid = new THREE.Vector3(side * 0.72, -0.02, -0.02);
    const f4Tip = new THREE.Vector3(side * 0.88, -0.26, -0.18);
    const f3Mid = new THREE.Vector3(side * 0.84, 0.2, 0.04);
    const f3Tip = new THREE.Vector3(side * 1.15, 0.06, -0.12);

    const bonePrims: SdfPrimitive[] = [
      {
        kind: 'capsule',
        a: [0, 0, 0],
        b: [elbow.x, elbow.y, elbow.z],
        startRadius: 0.048,
        midRadius: 0.036,
        endRadius: 0.03,
        curvature: 0.08,
        blendScale: 0.26,
        color: [1, 1, 1],
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [elbow.x, elbow.y, elbow.z],
        b: [wrist.x, wrist.y, wrist.z],
        startRadius: 0.03,
        midRadius: 0.025,
        endRadius: 0.028,
        curvature: 0.1,
        blendScale: 0.24,
        color: [1, 1, 1],
        boneA: 0,
      },
      // Hooked thumb claw
      {
        kind: 'capsule',
        a: [wrist.x, wrist.y + 0.01, wrist.z + 0.01],
        b: [wrist.x + side * 0.03, wrist.y + 0.11, wrist.z + 0.08],
        startRadius: 0.02,
        midRadius: 0.014,
        endRadius: 0.006,
        curvature: 0.18,
        blendScale: 0.16,
        color: [1, 1, 1],
        boneA: 0,
      },
      // 3rd leading finger
      {
        kind: 'capsule',
        a: [wrist.x, wrist.y, wrist.z],
        b: [f3Mid.x, f3Mid.y, f3Mid.z],
        startRadius: 0.026,
        midRadius: 0.02,
        endRadius: 0.017,
        curvature: 0.08,
        blendScale: 0.2,
        color: [1, 1, 1],
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [f3Mid.x, f3Mid.y, f3Mid.z],
        b: [f3Tip.x, f3Tip.y, f3Tip.z],
        startRadius: 0.017,
        midRadius: 0.013,
        endRadius: 0.007,
        curvature: -0.08,
        blendScale: 0.18,
        color: [1, 1, 1],
        boneA: 0,
      },
      // 4th finger
      {
        kind: 'capsule',
        a: [wrist.x, wrist.y, wrist.z],
        b: [f4Mid.x, f4Mid.y, f4Mid.z],
        startRadius: 0.02,
        midRadius: 0.015,
        endRadius: 0.013,
        curvature: 0.04,
        blendScale: 0.18,
        color: [1, 1, 1],
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [f4Mid.x, f4Mid.y, f4Mid.z],
        b: [f4Tip.x, f4Tip.y, f4Tip.z],
        startRadius: 0.013,
        midRadius: 0.01,
        endRadius: 0.006,
        curvature: -0.06,
        blendScale: 0.16,
        color: [1, 1, 1],
        boneA: 0,
      },
      // 5th finger
      {
        kind: 'capsule',
        a: [wrist.x, wrist.y, wrist.z],
        b: [f5Mid.x, f5Mid.y, f5Mid.z],
        startRadius: 0.02,
        midRadius: 0.015,
        endRadius: 0.013,
        curvature: 0.04,
        blendScale: 0.18,
        color: [1, 1, 1],
        boneA: 0,
      },
      {
        kind: 'capsule',
        a: [f5Mid.x, f5Mid.y, f5Mid.z],
        b: [f5Tip.x, f5Tip.y, f5Tip.z],
        startRadius: 0.013,
        midRadius: 0.01,
        endRadius: 0.006,
        curvature: -0.06,
        blendScale: 0.16,
        color: [1, 1, 1],
        boneA: 0,
      },
    ];

    const boneRes = isIOSDevice() ? 22 : 28;
    const boneGeo = stripSkinAttributes(
      polygonizeSdfToGeometry(new SdfFieldEvaluator(bonePrims, 0.026), 1, boneRes, false).geometry
    );
    boneGeo.deleteAttribute('color');

    const bay0 = buildScallopedMembraneBay({
      a0: new THREE.Vector3(0, 0, 0),
      aMid: new THREE.Vector3(side * -0.04, -0.15, -0.04),
      a1: new THREE.Vector3(side * -0.05, -0.34, -0.06),
      b0: wrist,
      bMid: f5Mid,
      b1: f5Tip,
      leadMid: elbow,
      scallopInward: 0.3,
      camberZ: 0.055,
      camberY: 0.03,
      segsU: 7,
      segsV: 6,
      flipWinding: flip,
    });
    bay0.deleteAttribute('color');

    const bay1 = buildScallopedMembraneBay({
      a0: wrist,
      aMid: f5Mid,
      a1: f5Tip,
      b0: wrist,
      bMid: f4Mid,
      b1: f4Tip,
      scallopInward: 0.34,
      camberZ: 0.048,
      camberY: 0.026,
      segsU: 7,
      segsV: 6,
      flipWinding: flip,
    });
    bay1.deleteAttribute('color');

    const bay2 = buildScallopedMembraneBay({
      a0: wrist,
      aMid: f4Mid,
      a1: f4Tip,
      b0: wrist,
      bMid: f3Mid,
      b1: f3Tip,
      scallopInward: 0.32,
      camberZ: 0.05,
      camberY: 0.028,
      segsU: 7,
      segsV: 6,
      flipWinding: flip,
    });
    bay2.deleteAttribute('color');

    // Normalize to non-indexed with identical attributes so mergeGeometries succeeds cleanly
    const parts = [boneGeo, bay0, bay1, bay2].map((g) => {
      const ni = g.index ? g.toNonIndexed() : g;
      if (ni !== g) g.dispose();
      if (!ni.getAttribute('normal')) ni.computeVertexNormals();
      return ni;
    });
    const merged = mergeGeometries(parts, false) ?? parts[0];
    for (const p of parts) {
      if (p !== merged) p.dispose();
    }
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    return merged;
  };

  cachedFlyerBatPack = {
    body: bodyGeo,
    wingL: buildFlyerWing(-1),
    wingR: buildFlyerWing(1),
  };

  return {
    body: cachedFlyerBatPack.body.clone(),
    wingL: cachedFlyerBatPack.wingL.clone(),
    wingR: cachedFlyerBatPack.wingR.clone(),
  };
}
