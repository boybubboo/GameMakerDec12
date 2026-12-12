import * as THREE from 'three';
import { addWallTorch } from './indoorScenes';
import { buildLushCaveMouthGreenery } from '../foliage/surfaceVinesBuilder';
import type { IslandSceneHandles, TorchLightHandle } from './types';
import type { CavePortalDescriptor } from '../world/caveSplineBuilder';

function hash3(x: number, y: number, z: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 53.17) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Breath of the Wild-inspired stylized chiseled planar boulder geometry.
 * Uses detail=3 subdivided sphere sculpted by deterministic cleavage half-space planes
 * with flatShading-ready planar faces, subtle beveled ridges, and baked crevice-to-crest AO vertex colors.
 */
export function createChiseledCavernRockGeometry(
  radius = 1.0,
  sx = 1.0,
  sy = 1.0,
  sz = 1.0,
  seed = 17,
  detail = 3
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  // Deterministic cleavage planes around rock to carve stylized flat chiseled stone faces
  const planeCount = 11;
  const planes: Array<{ nx: number; ny: number; nz: number; dist: number }> = [];
  for (let i = 0; i < planeCount; i++) {
    const u = hash3(i * 1.7, 0.3, 0.9, seed);
    const v = hash3(0.4, i * 2.3, 1.1, seed);
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const nx = Math.sin(phi) * Math.cos(theta);
    const ny = Math.cos(phi);
    const nz = Math.sin(phi) * Math.sin(theta);
    const dist = radius * (0.64 + hash3(i, seed, 3.7, seed) * 0.24);
    planes.push({ nx, ny, nz, dist });
  }

  const colors = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const dirLen = p.length() || 1;
    const dx = p.x / dirLen;
    const dy = p.y / dirLen;
    const dz = p.z / dirLen;

    // Superellipsoid (rounded-box) inflation so boulders have broad, flat-sided geological slabs
    // and full corners that interlock tightly instead of pinching like spheres.
    const boxExp = 0.74;
    const bx = Math.sign(dx) * Math.pow(Math.abs(dx), boxExp);
    const by = Math.sign(dy) * Math.pow(Math.abs(dy), boxExp);
    const bz = Math.sign(dz) * Math.pow(Math.abs(dz), boxExp);
    p.set(
      THREE.MathUtils.lerp(p.x, bx * radius * 1.08, 0.58),
      THREE.MathUtils.lerp(p.y, by * radius * 1.08, 0.58),
      THREE.MathUtils.lerp(p.z, bz * radius * 1.08, 0.58)
    );

    // Gentle low-frequency geological warp before planar cleavage
    const macroWarp =
      1.0 +
      Math.sin(dx * 2.6 + seed * 0.7) * 0.09 +
      Math.cos(dz * 2.4 - seed * 0.5) * 0.08 +
      Math.sin(dy * 2.2 + dx * 1.5) * 0.06;
    p.multiplyScalar(macroWarp);

    // Push vertices protruding past cleavage planes gently onto flat chiseled facets
    let creaseSum = 0;
    for (let k = 0; k < planeCount; k++) {
      const pl = planes[k];
      const dot = p.x * pl.nx + p.y * pl.ny + p.z * pl.nz;
      if (dot > pl.dist) {
        const excess = dot - pl.dist;
        // Soft-bevel cleavage flattening (0.76 flattens strongly while retaining crisp ridge edges)
        const pull = excess * 0.78;
        p.x -= pl.nx * pull;
        p.y -= pl.ny * pull;
        p.z -= pl.nz * pull;
        creaseSum += excess;
      }
    }

    // Apply requested non-uniform rock proportions & ground bottom slightly
    p.x *= sx;
    p.y *= sy;
    p.z *= sz;
    if (p.y < -radius * sy * 0.68) {
      p.y = -radius * sy * 0.68 + (p.y + radius * sy * 0.68) * 0.22;
    }

    pos.setXYZ(i, p.x, p.y, p.z);

    // Warm-neutral geological rock shading matching mountain slopes (high-legibility stone faces)
    const heightT = THREE.MathUtils.clamp(dy * 0.5 + 0.5, 0, 1);
    const bevelHighlight = creaseSum > 0.02 && creaseSum < 0.14 ? 0.06 : 0;
    const ao = THREE.MathUtils.clamp(0.84 + heightT * 0.16 + bevelHighlight, 0.80, 1.04);
    colors[i * 3 + 0] = THREE.MathUtils.clamp(ao * 1.02, 0, 1);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(ao * 0.99, 0, 1);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(ao * 0.94, 0, 1);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export interface CavernRoomBounds {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  floorStartY: number;
  floorEndY: number;
  ceilingStartY: number;
  ceilingEndY: number;
  rampAxis?: 'x' | 'z';
  openNorth?: boolean;
  openSouth?: boolean;
  openWest?: boolean;
  openEast?: boolean;
  northPortalHalfW?: number;
  northPortalHeight?: number;
  southPortalHalfW?: number;
  southPortalHeight?: number;
  sideOpenZMin?: number;
  sideOpenZMax?: number;
  sampleElev?: (lx: number, lz: number) => { floorY: number; ceilingY: number };
}

/**
 * Generates a continuous, high-detail sculpted rock vault + floor ribbon for an underground
 * cavern zone, leaving doorway arches cleanly open where adjacent chambers connect and
 * stitching continuous rock portal bulkheads whenever a wide room transitions to a narrower tunnel.
 */
export function buildSculptedCavernChamberGeometry(
  spec: CavernRoomBounds,
  options?: {
    zSteps?: number;
    archSegs?: number;
    seed?: number;
    archOverhang?: number;
    sculptAmp?: number;
    floorYOffset?: number;
  }
): { shellGeo: THREE.BufferGeometry; floorGeo: THREE.BufferGeometry } {
  const zSteps = options?.zSteps ?? Math.max(8, Math.round((spec.zMax - spec.zMin) / 2.2));
  const archSegs = options?.archSegs ?? 14;
  const seed = options?.seed ?? 19;
  const sculptAmp = options?.sculptAmp ?? 0.42;
  const floorYOffset = options?.floorYOffset ?? -0.02;

  const spanX = spec.xMax - spec.xMin;
  const spanZ = spec.zMax - spec.zMin;
  const halfW = spanX * 0.5;
  const cx = (spec.xMin + spec.xMax) * 0.5;
  const openZMin = spec.sideOpenZMin ?? spec.zMin + 1.8;
  const openZMax = spec.sideOpenZMax ?? spec.zMax - 1.8;

  // Overlap open ends by 0.85m so adjacent chamber sleeves interlock with zero gap
  const effZMax = spec.openSouth ? spec.zMax + 0.85 : spec.zMax;
  const effZMin = spec.openNorth ? spec.zMin - 0.85 : spec.zMin;

  const evalElev = (lx: number, lz: number) => {
    if (spec.sampleElev) {
      return spec.sampleElev(lx, lz);
    }
    let t = 0;
    if (spec.rampAxis === 'x') {
      t = THREE.MathUtils.clamp((lx - spec.xMin) / Math.max(0.01, spanX), 0, 1);
    } else if (spec.rampAxis === 'z') {
      // ramp goes from zMax (t=0, closer to entrance) toward zMin (t=1, deeper inside)
      t = THREE.MathUtils.clamp((spec.zMax - lz) / Math.max(0.01, spanZ), 0, 1);
    }
    return {
      floorY: THREE.MathUtils.lerp(spec.floorStartY, spec.floorEndY, t),
      ceilingY: THREE.MathUtils.lerp(spec.ceilingStartY, spec.ceilingEndY, t),
    };
  };

  const wPos: number[] = [];
  const wUv: number[] = [];
  const wCol: number[] = [];
  const wIdx: number[] = [];

  // Two extra skirt verts per ring anchor the wall deep below floor so floor-wall joints never gap
  const stride = archSegs + 3;
  for (let zi = 0; zi <= zSteps; zi++) {
    const vz = zi / zSteps;
    const lz = THREE.MathUtils.lerp(effZMax, effZMin, vz);
    const { floorY: rowFloor } = evalElev(cx, lz);

    // Skirt right (+halfW)
    wPos.push(cx + halfW + 1.4, rowFloor - 2.8, lz);
    wUv.push(vz * spanZ * 0.14, -0.2);
    wCol.push(0.32, 0.31, 0.37);

    for (let ai = 0; ai <= archSegs; ai++) {
      const u = ai / archSegs;
      const theta = u * Math.PI;
      const lat = Math.cos(theta); // +1 right -> 0 crown -> -1 left
      const vert = Math.sin(theta);

      // Slightly wide cavern shoulders curving smoothly to an organic vaulted dome
      const latShape = Math.sign(lat) * Math.pow(Math.abs(lat), 0.78);
      const vxBase = cx + latShape * (halfW + 0.55);
      const { floorY: edgeFloor, ceilingY: edgeCeil } = evalElev(vxBase, lz);
      const localH = Math.max(3.6, edgeCeil - edgeFloor);
      const vyBase = edgeFloor - 0.35 + Math.pow(vert, 0.78) * (localH + 0.45);

      // Chiseled cavern wall striations + planar crag relief (kept outside doorway clearances)
      const inSidePortal =
        (lat > 0.45 && spec.openEast && lz > openZMin && lz < openZMax) ||
        (lat < -0.45 && spec.openWest && lz > openZMin && lz < openZMax);
      const dispScale = inSidePortal ? 0.25 : 1.0;

      const strata =
        Math.sin(vxBase * 0.44 + lz * 0.31 + seed) * 0.48 +
        Math.cos(vyBase * 0.62 - lz * 0.38) * 0.36 +
        Math.sin((vxBase + lz) * 1.12 + vyBase * 0.85) * 0.22;
      // Only push outward or minimally inward so collision interior remains generous
      const relief = (strata * 0.5 + 0.35) * sculptAmp * dispScale;

      const vx = vxBase + lat * relief * 0.85;
      const vy = vyBase + vert * Math.sin(vxBase * 0.55 + lz * 0.42) * sculptAmp * 0.65;
      const vz = lz;

      wPos.push(vx, vy, vz);
      wUv.push(vz * 0.16, u * 3.0);

      // Rich cavern vertex shading: deeper walls darker slate-violet, upper vault slightly lighter mineral stone
      const ao = THREE.MathUtils.clamp(0.42 + 0.44 * Math.pow(vert, 0.55) + strata * 0.07, 0.28, 0.92);
      wCol.push(ao * 0.88, ao * 0.9, ao * 1.02);
    }

    // Skirt left (-halfW)
    wPos.push(cx - halfW - 1.2, rowFloor - 2.6, lz);
    wUv.push(vz * spanZ * 0.14, 3.2);
    wCol.push(0.32, 0.31, 0.37);
  }

  for (let zi = 0; zi < zSteps; zi++) {
    for (let ai = 0; ai < stride - 1; ai++) {
      const p00 = zi * stride + ai;
      const p01 = p00 + 1;
      const p10 = (zi + 1) * stride + ai;
      const p11 = p10 + 1;
      // Notice: if wall sits on an open side portal, we drop ONLY the lower wall quads (vert < ~0.68)
      // while leaving the vaulted ceiling intact!
      const isRightSideQuad = ai <= 3;
      const isLeftSideQuad = ai >= stride - 5;
      const lzMid = THREE.MathUtils.lerp(effZMax, effZMin, (zi + 0.5) / zSteps);
      const insideOpenSpanZ = lzMid <= openZMax && lzMid >= openZMin;
      if (insideOpenSpanZ && ((isRightSideQuad && spec.openEast) || (isLeftSideQuad && spec.openWest))) {
        continue;
      }
      wIdx.push(p00, p10, p01, p01, p10, p11);
    }
  }

  // Sculpted rock end walls (closed ends) OR continuous stitched portal bulkheads (when a wide room opens into a narrower tunnel)
  const appendEndWallOrBulkhead = (isNorthEnd: boolean, portalHalfW?: number, portalHeight?: number) => {
    const lzEnd = isNorthEnd ? spec.zMin : spec.zMax;
    const dirSign = isNorthEnd ? -1 : 1;
    const hasPortal = typeof portalHalfW === 'number' && portalHalfW > 0.1;
    const ringCount = hasPortal ? 4 : 5;
    const baseV = wPos.length / 3;
    const segs = archSegs;
    const { floorY: centerFloor, ceilingY: centerCeil } = evalElev(cx, lzEnd);
    const effPortalH = portalHeight ?? Math.max(3.6, (centerCeil - centerFloor) * 0.86);

    for (let ri = 0; ri <= ringCount; ri++) {
      const rt = ri / ringCount;
      for (let ai = 0; ai <= segs; ai++) {
        const theta = (ai / segs) * Math.PI;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        let vx: number;
        let vy: number;
        let vz: number;

        if (hasPortal && portalHalfW) {
          // Continuous annular rock bulkhead morphing from outer chamber arch (rt=0) into the exact portal arch (rt=0.75)
          // and returning 1.35m along the tunnel throat (rt=1.0) so room transitions are 100% sealed with zero gaps!
          const collarT = Math.min(1, rt / 0.75);
          const throatT = Math.max(0, (rt - 0.75) / 0.25);
          const outerX = cx + Math.sign(cosT) * Math.pow(Math.abs(cosT), 0.78) * (halfW + 0.65);
          const innerX = cx + cosT * portalHalfW;
          vx = THREE.MathUtils.lerp(outerX, innerX, collarT);

          const { floorY, ceilingY } = evalElev(vx, lzEnd);
          const localH = Math.max(3.6, ceilingY - floorY);
          const outerY = floorY - 0.85 + Math.pow(Math.max(0, sinT), 0.78) * (localH + 1.05);
          const innerY = centerFloor - 0.45 + Math.pow(Math.max(0, sinT), 0.82) * (effPortalH + 0.55);
          vy = THREE.MathUtils.lerp(outerY, innerY, collarT);

          const strata =
            Math.sin(vx * 0.52 + vy * 0.68 + seed) * 0.35 +
            Math.cos(vx * 0.95 - vy * 0.55) * 0.22;
          const bulge = Math.sin(collarT * Math.PI) * (0.45 + Math.max(0, strata) * 0.45);
          const throatReturn = throatT * 1.35;
          vz = lzEnd + dirSign * (bulge + throatReturn);
        } else {
          const shrink = 1 - rt * 0.92;
          const pushOut = Math.sin(rt * Math.PI * 0.5) * 1.65 * dirSign;
          const lat = cosT * shrink;
          const vert = sinT * shrink;
          vx = cx + Math.sign(lat) * Math.pow(Math.abs(lat), 0.78) * (halfW + 0.55);
          const { floorY, ceilingY } = evalElev(vx, lzEnd);
          const localH = Math.max(3.6, ceilingY - floorY);
          vy = floorY - 0.55 + Math.pow(Math.max(0, vert), 0.78) * (localH + 0.65);
          const strata = Math.sin(vx * 0.55 + vy * 0.7 + seed) * 0.34;
          vz = lzEnd + pushOut + dirSign * Math.max(0, strata) * 0.45;
        }

        wPos.push(vx, vy, vz);
        wUv.push(rt * 1.6, (ai / segs) * 2.8);
        const ao = 0.38 + 0.42 * Math.max(0, sinT) * (hasPortal ? 1 - rt * 0.18 : 1 - rt * 0.3);
        wCol.push(ao * 0.86, ao * 0.88, ao * 1.0);
      }
    }
    const endStride = segs + 1;
    for (let ri = 0; ri < ringCount; ri++) {
      for (let ai = 0; ai < segs; ai++) {
        const p00 = baseV + ri * endStride + ai;
        const p01 = p00 + 1;
        const p10 = baseV + (ri + 1) * endStride + ai;
        const p11 = p10 + 1;
        if (isNorthEnd) {
          wIdx.push(p00, p01, p10, p01, p11, p10);
        } else {
          wIdx.push(p00, p10, p01, p01, p10, p11);
        }
      }
    }
  };

  if (!spec.openNorth) {
    appendEndWallOrBulkhead(true);
  } else if (spec.northPortalHalfW && spec.northPortalHalfW < halfW - 0.4) {
    appendEndWallOrBulkhead(true, spec.northPortalHalfW, spec.northPortalHeight);
  }

  if (!spec.openSouth) {
    appendEndWallOrBulkhead(false);
  } else if (spec.southPortalHalfW && spec.southPortalHalfW < halfW - 0.4) {
    appendEndWallOrBulkhead(false, spec.southPortalHalfW, spec.southPortalHeight);
  }

  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  shellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
  shellGeo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
  shellGeo.setIndex(wIdx);
  shellGeo.computeVertexNormals();

  // Floor Grid (contoured rockbed floor, higher center smoothness & subtle edge rise)
  const xSteps = Math.max(4, Math.round(spanX / 2.2));
  const fPos: number[] = [];
  const fUv: number[] = [];
  const fCol: number[] = [];
  const fIdx: number[] = [];
  for (let zi = 0; zi <= zSteps; zi++) {
    const vz = zi / zSteps;
    const lz = THREE.MathUtils.lerp(spec.zMax + 0.6, spec.zMin - 0.6, vz);
    for (let xi = 0; xi <= xSteps; xi++) {
      const vxNorm = xi / xSteps;
      const lx = THREE.MathUtils.lerp(spec.xMin - 0.7, spec.xMax + 0.7, vxNorm);
      const { floorY } = evalElev(lx, lz);
      const edgeProx = Math.max(Math.abs(vxNorm * 2 - 1), 0);
      const micro =
        (Math.sin(lx * 0.9 + lz * 0.7) * 0.03 + Math.cos(lx * 0.45 - lz * 0.55) * 0.03) *
        (0.35 + edgeProx * 0.65);
      fPos.push(lx, floorY + floorYOffset + micro + Math.max(0, edgeProx - 0.78) * 0.32, lz);
      fUv.push(lx * 0.2, lz * 0.2);
      const floorAo = THREE.MathUtils.clamp(0.74 - edgeProx * 0.24 + micro * 1.4, 0.38, 0.86);
      fCol.push(floorAo * 0.9, floorAo * 0.92, floorAo * 1.0);
    }
  }
  const fStride = xSteps + 1;
  for (let zi = 0; zi < zSteps; zi++) {
    for (let xi = 0; xi < xSteps; xi++) {
      const a = zi * fStride + xi;
      const b = a + 1;
      const c = (zi + 1) * fStride + xi;
      const d = c + 1;
      fIdx.push(a, c, b, b, c, d);
    }
  }

  const floorGeo = new THREE.BufferGeometry();
  floorGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  floorGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  floorGeo.setAttribute('color', new THREE.Float32BufferAttribute(fCol, 3));
  floorGeo.setIndex(fIdx);
  floorGeo.computeVertexNormals();

  return { shellGeo, floorGeo };
}

/**
 * Helper to create a tapered twisted bark root / vine stem tube using CatmullRomCurve3.
 */
function createTaperedCurveMesh(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  tubularSegments: number,
  radialSegments: number,
  mat: THREE.Material
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.5);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1.0, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringVerts = radialSegments + 1;
  for (let tIdx = 0; tIdx <= tubularSegments; tIdx++) {
    const u = tIdx / tubularSegments;
    const center = curve.getPointAt(u);
    const rad = THREE.MathUtils.lerp(radiusStart, radiusEnd, Math.pow(u, 0.72));
    for (let rIdx = 0; rIdx < ringVerts; rIdx++) {
      const vIdx = tIdx * ringVerts + rIdx;
      if (vIdx >= pos.count) continue;
      const vx = pos.getX(vIdx) - center.x;
      const vy = pos.getY(vIdx) - center.y;
      const vz = pos.getZ(vIdx) - center.z;
      pos.setXYZ(vIdx, center.x + vx * rad, center.y + vy * rad, center.z + vz * rad);
    }
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Breath of the Wild Cave Mouth matching the visual language of stacked chiseled slate boulders,
 * cantilevered brow, upper-left windswept tree, snaking bark roots, hanging vine curtains, moss blankets,
 * base ferns, and a winding stepping-stone trail.
 */
export function buildBotwCaveMouth(
  g: THREE.Group,
  stoneMat: THREE.Material,
  mossMat: THREE.Material,
  mossBrightMat: THREE.Material,
  flameMeshes: IslandSceneHandles['flameMeshes'],
  torchLights: TorchLightHandle[]
): void {
  const boulderA = createChiseledCavernRockGeometry(1.0, 1.0, 1.0, 1.0, 101, 3);
  const boulderB = createChiseledCavernRockGeometry(1.0, 1.08, 0.92, 0.96, 211, 3);
  const boulderC = createChiseledCavernRockGeometry(1.0, 0.95, 1.12, 0.92, 307, 3);

  const botwStoneMat = (stoneMat as THREE.MeshStandardMaterial).clone();
  botwStoneMat.color.copy((stoneMat as THREE.MeshStandardMaterial).color);
  botwStoneMat.roughness = 0.94;
  botwStoneMat.envMapIntensity = 0.16;
  botwStoneMat.flatShading = true;
  botwStoneMat.vertexColors = true;

  const browMossMat = (mossBrightMat as THREE.MeshStandardMaterial).clone();
  browMossMat.color = new THREE.Color('#8AB740');
  browMossMat.roughness = 0.9;

  const barkMat = new THREE.MeshStandardMaterial({
    color: '#73533C',
    roughness: 0.92,
  });
  const vineLeafSunMat = new THREE.MeshStandardMaterial({
    color: '#A5CE4F',
    roughness: 0.72,
    side: THREE.DoubleSide,
  });
  const vineLeafMidMat = new THREE.MeshStandardMaterial({
    color: '#7BA936',
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const trailDirtMat = new THREE.MeshStandardMaterial({
    color: '#A8845E',
    roughness: 0.94,
  });

  // 0. Continuous Sculpted Dark-Bedrock Backing Collar & Throat Sleeve behind the arch boulders
  // Seals 100% of any gap between the entrance boulders and the mountain terrain cutout!
  const backingSleeveSpec: CavernRoomBounds = {
    xMin: -4.2,
    xMax: 4.2,
    zMin: -6.8,
    zMax: 1.35,
    floorStartY: 0.0,
    floorEndY: -1.1,
    ceilingStartY: 5.35,
    ceilingEndY: 4.75,
    rampAxis: 'z',
    openNorth: true,
    openSouth: true,
    southPortalHalfW: 3.15,
    southPortalHeight: 4.55,
  };
  const backingSleeve = buildSculptedCavernChamberGeometry(backingSleeveSpec, {
    zSteps: 6,
    archSegs: 12,
    seed: 109,
    sculptAmp: 0.38,
  });
  const backingMat = botwStoneMat.clone();
  backingMat.color.copy(botwStoneMat.color).multiplyScalar(0.86);
  backingMat.roughness = 0.95;
  backingMat.envMapIntensity = 0.14;
  backingMat.side = THREE.DoubleSide;
  const backingMesh = new THREE.Mesh(backingSleeve.shellGeo, backingMat);
  backingMesh.castShadow = true;
  backingMesh.receiveShadow = true;
  g.add(backingMesh);
  backingSleeve.floorGeo.dispose();

  // 1. Stacked Chiseled Planar Boulders forming the asymmetrical BotW stone archway & mountain collar
  const archBoulders: Array<[number, number, number, number, number, number, number, number, number, number]> = [
    // [x, y, z, sx, sy, sz, rx, ry, rz, geoIdx]
    // Left tiered cheek & colossal foundation rocks (inflated ~18% so adjacent slab faces deeply overlap)
    [-4.25, 1.35, 0.75, 2.75, 2.55, 2.85, 0.12, 0.34, -0.1, 0],
    [-3.7, 3.35, 0.15, 2.55, 2.68, 2.9, 0.08, 0.28, -0.24, 1],
    [-5.85, 2.35, -0.85, 3.65, 4.1, 3.75, 0.14, 0.55, -0.08, 2],
    [-6.55, 1.45, 2.1, 2.45, 1.95, 2.5, -0.05, 0.82, 0.05, 0],
    [-3.25, 0.35, 2.75, 1.62, 0.98, 1.5, 0.06, -0.4, 0.08, 1],
    // Right tiered cheek & jutting upper-right mass
    [4.15, 1.25, 0.95, 2.65, 2.45, 2.75, -0.1, -0.38, 0.12, 1],
    [3.8, 3.15, 0.25, 2.45, 2.8, 2.85, 0.12, -0.32, 0.26, 2],
    [6.05, 2.45, -0.75, 3.7, 4.2, 3.8, -0.08, -0.52, 0.1, 0],
    [6.25, 1.25, 2.2, 2.3, 1.75, 2.4, 0.04, -0.75, -0.06, 1],
    [3.45, 0.28, 2.95, 1.55, 0.92, 1.45, -0.08, 0.45, -0.05, 0],
    // Asymmetrical cantilevered keystone brow slab leaning right-upward + left crown ledge
    [1.4, 5.45, 0.25, 4.95, 1.98, 3.65, 0.18, -0.22, 0.24, 0],
    [-2.4, 4.85, 0.05, 3.85, 1.92, 3.45, 0.14, 0.26, -0.22, 1],
    [0.05, 6.15, -1.65, 5.95, 2.5, 3.9, 0.08, 0.12, 0.06, 2],
    // Deep recessed portal throat ribs sealing cleanly into Mount Shadowrock terrain aperture
    [-4.75, 1.65, -2.95, 2.85, 4.65, 3.6, 0.1, 0.22, -0.15, 2],
    [4.75, 1.65, -2.95, 2.85, 4.65, 3.6, -0.08, -0.22, 0.15, 0],
    [0.0, 6.25, -4.45, 6.35, 2.7, 3.8, 0.06, -0.1, 0.02, 1],
    [0.0, 6.65, -6.2, 6.75, 2.85, 3.7, 0.05, 0.08, -0.02, 2],
    [-5.75, 2.45, -5.85, 3.65, 5.05, 4.1, 0.12, 0.35, 0.05, 0],
    [5.75, 2.45, -5.85, 3.65, 5.05, 4.1, -0.1, -0.35, -0.05, 1],
    // Lower hillside anchor skirts burying bottom edges deeply below terrain surface
    [-8.4, 0.85, -2.4, 4.1, 3.85, 4.3, 0.1, 0.7, 0.08, 1],
    [8.4, 0.85, -2.4, 4.1, 3.85, 4.3, -0.1, -0.7, -0.08, 2],
  ];

  const rockGeos = [boulderA, boulderB, boulderC];
  const caveRockMeshes: THREE.Mesh[] = [];
  for (const [x, y, z, sx, sy, sz, rx, ry, rz, gi] of archBoulders) {
    const m = new THREE.Mesh(rockGeos[gi % 3], botwStoneMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    caveRockMeshes.push(m);
  }

  // 1b. Automatic Boulder-Joint Seam Sealer: detects every pair of neighboring boulders & floor crevices
  // and wedges chiseled rock slabs, plush moss cushions, and gnarled root fillets directly into the joints!
  const seamRockMeshes = sealBoulderClusterSeams(
    g,
    archBoulders.map(([x, y, z, sx, sy, sz]) => ({ x, y, z, sx, sy, sz })),
    boulderB,
    botwStoneMat,
    mossMat,
    browMossMat,
    barkMat
  );
  caveRockMeshes.push(...seamRockMeshes);

  // 2. Sculpted Lush Moss Blankets hugging rock shelves & brow crest
  const mossCushions: Array<[number, number, number, number, number, number, number, boolean]> = [
    [1.8, 6.62, 0.35, 2.85, 0.42, 1.55, 0.22, true],
    [-1.4, 5.65, 0.65, 2.15, 0.38, 1.35, -0.18, true],
    [4.05, 4.35, 0.55, 1.55, 0.36, 1.25, 0.24, false],
    [-4.1, 4.45, 0.45, 1.65, 0.36, 1.3, -0.2, false],
    [4.45, 2.25, 1.45, 1.45, 0.28, 1.15, 0.14, true],
    [-4.55, 2.3, 1.35, 1.5, 0.28, 1.2, -0.15, true],
    [-2.55, 0.05, 1.4, 1.15, 0.14, 1.15, 0.3, false],
    [2.55, 0.05, 1.5, 1.1, 0.14, 1.1, -0.3, true],
  ];
  for (let i = 0; i < mossCushions.length; i++) {
    const [x, y, z, sx, sy, sz, rz, bright] = mossCushions[i];
    const pad = new THREE.Mesh(boulderB, bright ? browMossMat : mossMat);
    pad.position.set(x, y, z);
    pad.scale.set(sx, sy, sz);
    pad.rotation.set(0.06, i * 0.7, rz);
    pad.receiveShadow = true;
    g.add(pad);
  }

  // 3. Upper-Left Windswept Tree perched atop the cliff brow & Gnarled Roots snaking down the arch
  const treeOrigin = new THREE.Vector3(-4.2, 4.85, 0.45);
  const trunkCurve = [
    treeOrigin.clone(),
    new THREE.Vector3(-4.55, 6.05, 0.55),
    new THREE.Vector3(-4.3, 7.25, 0.65),
    new THREE.Vector3(-3.65, 8.2, 0.75),
  ];
  g.add(createTaperedCurveMesh(trunkCurve, 0.48, 0.18, 14, 8, barkMat));

  const limbPaths: Array<[THREE.Vector3[], number, number]> = [
    [
      [
        new THREE.Vector3(-4.35, 6.75, 0.6),
        new THREE.Vector3(-5.35, 7.55, 0.8),
        new THREE.Vector3(-6.2, 8.05, 0.75),
      ],
      0.22,
      0.06,
    ],
    [
      [
        new THREE.Vector3(-4.1, 7.45, 0.65),
        new THREE.Vector3(-3.1, 8.15, 0.9),
        new THREE.Vector3(-2.15, 8.4, 0.85),
      ],
      0.2,
      0.05,
    ],
    [
      [
        new THREE.Vector3(-4.45, 7.1, 0.55),
        new THREE.Vector3(-4.85, 8.35, 0.25),
        new THREE.Vector3(-4.4, 9.0, 0.15),
      ],
      0.18,
      0.05,
    ],
  ];
  for (const [pts, r0, r1] of limbPaths) {
    g.add(createTaperedCurveMesh(pts, r0, r1, 10, 6, barkMat));
  }

  // Layered windswept leaf canopy clusters (matching BotW crisp sunlit/shaded foliage tiers)
  const leafGeo = createChiseledCavernRockGeometry(1.0, 1.35, 0.58, 1.25, 409, 2);
  const canopyBlobs: Array<[number, number, number, number, boolean]> = [
    [-6.1, 8.2, 0.8, 1.25, true],
    [-5.0, 8.75, 0.5, 1.38, true],
    [-3.7, 8.95, 0.6, 1.45, true],
    [-2.4, 8.5, 0.9, 1.22, true],
    [-4.35, 9.45, 0.45, 1.15, true],
    [-5.35, 7.75, 1.1, 1.05, false],
    [-3.15, 7.95, 1.05, 1.1, false],
  ];
  for (let i = 0; i < canopyBlobs.length; i++) {
    const [lx, ly, lz, sc, isSun] = canopyBlobs[i];
    const puff = new THREE.Mesh(leafGeo, isSun ? vineLeafSunMat : vineLeafMidMat);
    puff.position.set(lx, ly, lz);
    puff.scale.setScalar(sc);
    puff.rotation.set(0.1, i * 0.95, -0.08);
    puff.castShadow = true;
    puff.receiveShadow = true;
    g.add(puff);
  }

  // 4 & 5. Lush Reference-Inspired Cave-Mouth Gnarled Roots, Hanging Ivy Curtains,
  //        Catenary Archway Vines, Arching Sword Ferns, Broadleaf Floor Plants & Mushrooms
  //        Projected directly onto the real outer boulder faces via 3D raycasting!
  buildLushCaveMouthGreenery(g, caveRockMeshes);

  // 6. Winding Earthy Entrance Trail & Mossy Stepping-Stones receding into the shadowed cavern arch
  const trailPts = [
    new THREE.Vector3(0.05, 0.02, 5.8),
    new THREE.Vector3(-0.22, 0.02, 3.6),
    new THREE.Vector3(0.08, 0.02, 1.5),
    new THREE.Vector3(-0.04, 0.02, -0.8),
  ];
  const trailRibbon = createTaperedCurveMesh(trailPts, 1.95, 2.25, 12, 8, trailDirtMat);
  trailRibbon.scale.y = 0.04;
  trailRibbon.position.y = -0.02;
  g.add(trailRibbon);

  const steppingStones: Array<[number, number, number, number, number, number]> = [
    [-0.45, 0.02, 5.1, 0.72, 0.14, 0.56],
    [0.52, 0.02, 4.35, 0.66, 0.13, 0.5],
    [-0.18, 0.01, 3.2, 0.74, 0.14, 0.58],
    [0.44, 0.01, 2.15, 0.62, 0.13, 0.48],
    [-0.55, 0.0, 1.1, 0.68, 0.13, 0.52],
    [0.12, -0.01, 0.15, 0.7, 0.12, 0.54],
  ];
  for (let i = 0; i < steppingStones.length; i++) {
    const [sx, sy, sz, rx, ry, rz] = steppingStones[i];
    const st = new THREE.Mesh(boulderB, botwStoneMat);
    st.position.set(sx, sy, sz);
    st.scale.set(rx, ry, rz);
    st.rotation.y = i * 1.1;
    st.receiveShadow = true;
    g.add(st);
  }

  // 7. Inviting Exterior Entrance Torches flanking the shadowed stone archway
  addWallTorch(g, -2.95, 2.25, 1.15, 0.75, 0.65, flameMeshes, torchLights, true, 0.2);
  addWallTorch(g, 2.95, 2.25, 1.15, -0.75, 0.65, flameMeshes, torchLights, true, 1.4);
}

/**
 * Automatically detects joint seams between neighboring boulders in a cave arch or cluster
 * and wedges chiseled rock filler slabs, plush moss fillets, and creeping root tendrils
 * directly into the creases so boulder assemblies look organically grown and 100% gap-free.
 */
export function sealBoulderClusterSeams(
  parent: THREE.Group,
  boulders: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }>,
  rockGeo: THREE.BufferGeometry,
  stoneMat: THREE.Material,
  mossMat: THREE.Material,
  mossBrightMat?: THREE.Material,
  barkMat?: THREE.Material,
  clearance?: { halfW: number; height: number; zMin?: number; skipMoss?: boolean }
): THREE.Mesh[] {
  const clearHalfW = clearance?.halfW ?? 2.15;
  const clearH = clearance?.height ?? 3.55;
  const clearZMin = clearance?.zMin ?? -4.8;
  const skipMoss = clearance?.skipMoss ?? false;
  const rockWedges: THREE.Mesh[] = [];
  let seamCount = 0;
  for (let i = 0; i < boulders.length; i++) {
    const a = boulders[i];
    const radA = (a.sx + a.sy + a.sz) / 3;
    for (let j = i + 1; j < boulders.length; j++) {
      const b = boulders[j];
      const radB = (b.sx + b.sy + b.sz) / 3;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dy, dz);
      const reach = (radA + radB) * 1.12;
      if (dist <= 0.1 || dist > reach) continue;

      // Contact midpoint weighted by relative boulder radii
      const wA = radB / (radA + radB);
      const mx = a.x + dx * wA;
      const my = a.y + dy * wA;
      const mz = a.z + dz * wA;

      // Keep clear of the central walkable portal passage
      if (Math.abs(mx) < clearHalfW && my < clearH && mz > clearZMin) continue;

      const jointScale = Math.min(radA, radB);
      const yaw = Math.atan2(dx, dz);

      // 1. Wedged rock seam-plug slab bridging the pinch crease between boulder A and boulder B
      const wedge = new THREE.Mesh(rockGeo, stoneMat);
      wedge.position.set(mx, my, mz);
      wedge.scale.set(jointScale * 0.62, jointScale * 0.54, jointScale * 0.68);
      wedge.rotation.set((seamCount % 5) * 0.14, yaw + 0.4, (seamCount % 3) * 0.18);
      wedge.castShadow = false;
      wedge.receiveShadow = true;
      parent.add(wedge);
      rockWedges.push(wedge);

      // 2. Organic moss cushion fillet nestled along upper/outer joint crease
      if (!skipMoss && mz > -3.8 && my > 0.25) {
        const mossFillet = new THREE.Mesh(
          rockGeo,
          mossBrightMat && seamCount % 2 === 0 ? mossBrightMat : mossMat
        );
        mossFillet.position.set(
          mx + Math.sign(mx || 1) * 0.12,
          my + jointScale * 0.22,
          mz + 0.16
        );
        mossFillet.scale.set(jointScale * 0.56, jointScale * 0.24, jointScale * 0.48);
        mossFillet.rotation.set(0.12, yaw, -0.15 * Math.sign(mx || 1));
        mossFillet.castShadow = false;
        mossFillet.receiveShadow = true;
        parent.add(mossFillet);
      }

      // 3. Creeping root tendril hugging deep vertical/diagonal boulder joints near the entrance
      if (barkMat && seamCount % 3 === 0 && mz > -2.5 && my > 0.8 && my < 5.8) {
        const signX = Math.sign(mx || 1);
        const rootPts = [
          new THREE.Vector3(a.x + signX * 0.25, a.y + 0.35, a.z + 0.35),
          new THREE.Vector3(mx + signX * 0.32, my, mz + 0.42),
          new THREE.Vector3(b.x + signX * 0.22, Math.max(0.05, b.y - 0.35), b.z + 0.32),
        ];
        const rootMesh = createTaperedCurveMesh(
          rootPts,
          0.11 * Math.min(1.4, jointScale * 0.5),
          0.032,
          8,
          5,
          barkMat
        );
        rootMesh.castShadow = false;
        parent.add(rootMesh);
      }

      seamCount++;
    }
  }
  return rockWedges;
}

/**
 * Tailored rocky portal collar & flanking mountain frame for user-drawn cave entrances and open exits.
 * Combines:
 * 1) A flared contoured bedrock throat sleeve wrapping behind terrain-cut boundaries to seal 100% of sky leaks.
 * 2) Proportioned chiseled side pillars, mountain shoulder buttresses, and cantilevered keystone arch boulders
 *    hugging both sides of the tubular opening without obstructing the walkable floor.
 */
export function buildCarvedCavePortalFrame(
  parent: THREE.Group,
  portal: CavePortalDescriptor,
  stoneMat: THREE.Material,
  darkStoneMat: THREE.Material,
  mossMat: THREE.Material,
  mossBrightMat: THREE.Material,
  sampleTerrainHeightFn: (wx: number, wz: number) => number,
  seedOffset = 0
): void {
  if (!portal.isOpen) return;

  const portalGroup = new THREE.Group();
  portalGroup.position.set(portal.x, portal.y, portal.z);
  const yaw = Math.atan2(portal.outX, portal.outZ);
  portalGroup.rotation.y = yaw;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const localGroundOffset = (lx: number, lz: number): number => {
    const wx = portal.x + lx * cosY + lz * sinY;
    const wz = portal.z - lx * sinY + lz * cosY;
    const h = sampleTerrainHeightFn(wx, wz) - portal.y;
    return Number.isFinite(h) ? THREE.MathUtils.clamp(h, -2.5, portal.height * 1.45) : 0;
  };

  const R = Math.max(2.0, portal.radius);
  const H = Math.max(2.8, portal.height);

  // 1. Watertight Contoured Bedrock Throat Sleeve
  // Spans from lz = -2.2m (overlapping inside the tunnel wall) to lz = +0.58m (tucking into the stone portal arch),
  // flaring outward radially at the terrain seam (lz = -0.35) to cover grid-cut terrain edges completely.
  const zStations: Array<{ lz: number; radScale: number; hScale: number; yDrop: number }> = [
    { lz: -2.4, radScale: 1.02, hScale: 1.02, yDrop: -0.22 },
    { lz: -1.4, radScale: 1.12, hScale: 1.09, yDrop: -0.4 },
    { lz: -0.42, radScale: 1.34, hScale: 1.24, yDrop: -0.64 },
    { lz: 0.28, radScale: 1.38, hScale: 1.25, yDrop: -0.66 },
    { lz: 0.88, radScale: 1.22, hScale: 1.12, yDrop: -0.44 },
  ];
  const archSegs = 18;
  const stride = archSegs + 3; // +2 deep side skirts anchored below ground
  const sPos: number[] = [];
  const sUv: number[] = [];
  const sCol: number[] = [];
  const sIdx: number[] = [];

  for (let zi = 0; zi < zStations.length; zi++) {
    const st = zStations[zi];
    const vFrac = zi / (zStations.length - 1);
    const flareR = R * st.radScale;
    const flareH = H * st.hScale;

    // Right skirt buried below ground level
    sPos.push(flareR + 1.05, -2.6, st.lz);
    sUv.push(vFrac * 1.8, -0.2);
    sCol.push(0.86, 0.84, 0.8);

    for (let ai = 0; ai <= archSegs; ai++) {
      const u = ai / archSegs;
      const theta = u * Math.PI;
      const lat = Math.cos(theta);
      const vert = Math.sin(theta);

      const strata =
        Math.sin(theta * 4.0 + st.lz * 1.3 + seedOffset) * 0.14 +
        Math.cos(theta * 7.0 - st.lz * 0.9) * 0.08;
      const cragAmp = Math.sin(vFrac * Math.PI) * 0.24 * Math.min(1, vert * 3.5);
      // Never dip inward past the nominal flare arch so terrain culling stays strictly enclosed
      const strataPush = Math.max(0, strata + 0.14);
      const vx = lat * (flareR + strataPush * cragAmp);
      let vy = st.yDrop + Math.pow(vert, 0.82) * (flareH - st.yDrop) + vert * strataPush * cragAmp * 0.65;
      // On recessed inner collar rings (lz = -1.4, -0.42), hug steep mountain brows up to local terrain height
      if ((zi === 1 || zi === 2) && vert > 0.25) {
        const wx = portal.x + vx * cosY + st.lz * sinY;
        const wz = portal.z - vx * sinY + st.lz * cosY;
        const rawOffset = sampleTerrainHeightFn(wx, wz) - portal.y;
        if (Number.isFinite(rawOffset) && rawOffset > vy) {
          vy = Math.min(H * 1.48, rawOffset + 0.04);
        }
      }
      const vz = st.lz;

      sPos.push(vx, vy, vz);
      sUv.push(vFrac * 2.0, u * 2.6);

      const ao = THREE.MathUtils.clamp(0.84 + 0.14 * Math.pow(vert, 0.5) + strata * 0.16, 0.80, 1.0);
      sCol.push(
        THREE.MathUtils.clamp(ao * 1.02, 0, 1),
        THREE.MathUtils.clamp(ao * 0.99, 0, 1),
        THREE.MathUtils.clamp(ao * 0.95, 0, 1)
      );
    }

    // Left skirt buried below ground level
    sPos.push(-(flareR + 1.05), -2.6, st.lz);
    sUv.push(vFrac * 1.8, 2.8);
    sCol.push(0.86, 0.84, 0.8);
  }

  for (let zi = 0; zi < zStations.length - 1; zi++) {
    for (let ai = 0; ai < stride - 1; ai++) {
      const p00 = zi * stride + ai;
      const p01 = p00 + 1;
      const p10 = (zi + 1) * stride + ai;
      const p11 = p10 + 1;
      sIdx.push(p00, p01, p10, p01, p11, p10);
    }
  }

  const sleeveGeo = new THREE.BufferGeometry();
  sleeveGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  sleeveGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
  sleeveGeo.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));
  sleeveGeo.setIndex(sIdx);
  sleeveGeo.computeVertexNormals();

  const sleeveMat = (darkStoneMat as THREE.MeshStandardMaterial).clone();
  sleeveMat.vertexColors = true;
  sleeveMat.side = THREE.DoubleSide;
  sleeveMat.envMapIntensity = 0.14;
  const sleeveMesh = new THREE.Mesh(sleeveGeo, sleeveMat);
  sleeveMesh.castShadow = true;
  sleeveMesh.receiveShadow = true;
  portalGroup.add(sleeveMesh);

  // 2. Tailored Chiseled Framing Boulders hugging left side, right side, and overhead arch brow
  const rockA = createChiseledCavernRockGeometry(1.0, 1.02, 1.0, 1.04, 137 + seedOffset, 2);
  const rockB = createChiseledCavernRockGeometry(1.0, 1.08, 0.94, 0.98, 263 + seedOffset, 2);
  const rockC = createChiseledCavernRockGeometry(1.0, 0.96, 1.1, 0.95, 389 + seedOffset, 2);
  const rockGeos = [rockA, rockB, rockC];

  const frameStoneMat = (stoneMat as THREE.MeshStandardMaterial).clone();
  frameStoneMat.vertexColors = true;
  frameStoneMat.flatShading = true;
  frameStoneMat.envMapIntensity = 0.16;

  const browScale = Math.max(0.75, Math.min(1.65, R * 0.29));
  const vertScale = Math.max(0.75, Math.min(1.65, H * 0.25));

  // Define flanking pillar, shoulder buttress, and upper keystone boulders strictly outside the arch clearance.
  // Probe slightly forward on each side so diagonal hillsides never swallow or clip in front of framing rocks.
  const leftGround = localGroundOffset(-R * 1.25, 0.35);
  const rightGround = localGroundOffset(R * 1.25, 0.35);
  const leftFrontProbe = localGroundOffset(-R * 1.18, 0.92);
  const rightFrontProbe = localGroundOffset(R * 1.18, 0.92);
  const leftWingGround = localGroundOffset(-R * 1.72, 0.05);
  const rightWingGround = localGroundOffset(R * 1.72, 0.05);
  const leftZPush = leftFrontProbe > H * 0.28 ? Math.min(0.85, (leftFrontProbe - H * 0.28) * 0.45) : 0;
  const rightZPush = rightFrontProbe > H * 0.28 ? Math.min(0.85, (rightFrontProbe - H * 0.28) * 0.45) : 0;

  const portalBoulders: Array<[number, number, number, number, number, number, number, number, number, number]> = [
    // Left flanking cheek pillar (lower + upper tier + corner root) firmly rooted into ground
    [-(R * 1.16), Math.min(0.14, leftGround * 0.35) + vertScale * 0.78, 0.36 + leftZPush, browScale * 1.32, vertScale * 1.52, browScale * 1.54, 0.08, 0.32, -0.1, 0],
    [-(R * 1.03), H * 0.68, 0.14 + leftZPush * 0.75, browScale * 1.25, vertScale * 1.34, browScale * 1.48, 0.1, 0.24, -0.24, 1],
    [-(R * 1.14), Math.max(-0.18, leftFrontProbe * 0.18) + vertScale * 0.38, 0.92 + leftZPush, browScale * 1.05, vertScale * 0.92, browScale * 1.15, 0.04, 0.48, -0.06, 2],
    // Left mountain shoulder buttress blending portal into surrounding slope
    [-(R * 1.62), Math.min(0.28, leftWingGround * 0.45) + vertScale * 0.72, -0.12 + leftZPush * 0.9, browScale * 1.7, vertScale * 1.76, browScale * 1.85, 0.12, 0.58, -0.06, 2],
    [-(R * 1.48), Math.max(-0.22, leftGround * 0.3) + 0.24, 1.18 + leftZPush * 0.6, browScale * 1.12, vertScale * 0.82, browScale * 1.24, -0.05, 0.76, 0.08, 0],
    // Right flanking cheek pillar (lower + upper tier + corner root) firmly rooted into ground
    [R * 1.16, Math.min(0.14, rightGround * 0.35) + vertScale * 0.78, 0.36 + rightZPush, browScale * 1.32, vertScale * 1.52, browScale * 1.54, -0.08, -0.34, 0.12, 1],
    [R * 1.03, H * 0.68, 0.14 + rightZPush * 0.75, browScale * 1.25, vertScale * 1.34, browScale * 1.48, 0.1, -0.26, 0.24, 2],
    [R * 1.14, Math.max(-0.18, rightFrontProbe * 0.18) + vertScale * 0.38, 0.92 + rightZPush, browScale * 1.05, vertScale * 0.92, browScale * 1.15, -0.04, -0.48, 0.06, 0],
    // Right mountain shoulder buttress blending portal into surrounding slope
    [R * 1.62, Math.min(0.28, rightWingGround * 0.45) + vertScale * 0.72, -0.12 + rightZPush * 0.9, browScale * 1.7, vertScale * 1.76, browScale * 1.85, -0.1, -0.56, 0.08, 0],
    [R * 1.48, Math.max(-0.22, rightGround * 0.3) + 0.24, 1.18 + rightZPush * 0.6, browScale * 1.12, vertScale * 0.82, browScale * 1.24, 0.04, -0.74, -0.06, 1],
    // Overhead brow slabs hugging above the arch curve (bottom stays above 0.95 * H so tunnel stays clear)
    [-(R * 0.82), H * 0.92, 0.18 + leftZPush * 0.55, browScale * 1.36, vertScale * 1.05, browScale * 1.45, 0.12, 0.28, -0.2, 0],
    [R * 0.82, H * 0.92, 0.18 + rightZPush * 0.55, browScale * 1.36, vertScale * 1.05, browScale * 1.45, 0.12, -0.28, 0.2, 1],
    [-(R * 0.54), H * 1.08, 0.16 + leftZPush * 0.35, browScale * 1.45, vertScale * 0.82, browScale * 1.48, 0.14, 0.22, -0.26, 1],
    [R * 0.54, H * 1.1, 0.16 + rightZPush * 0.35, browScale * 1.45, vertScale * 0.82, browScale * 1.48, 0.14, -0.22, 0.26, 0],
    [0.0, H * 1.22, -0.16, browScale * 1.92, vertScale * 0.95, browScale * 1.65, 0.08, 0.08, 0.04, 2],
    // Recessed throat side ribs anchoring behind the front boulders into the cut mountain
    [-(R * 1.24), H * 0.45, -1.12, browScale * 1.24, vertScale * 1.72, browScale * 1.62, 0.06, 0.2, -0.12, 2],
    [R * 1.24, H * 0.45, -1.12, browScale * 1.24, vertScale * 1.72, browScale * 1.62, -0.06, -0.2, 0.12, 0],
  ];

  const placedBoulders: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
  for (const [bx, by, bz, sx, sy, sz, rx, ry, rz, gi] of portalBoulders) {
    const mesh = new THREE.Mesh(rockGeos[gi % 3], frameStoneMat);
    mesh.position.set(bx, by, bz);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    portalGroup.add(mesh);
    placedBoulders.push({ x: bx, y: by, z: bz, sx, sy, sz });
  }

  // Seal boulder crevices tightly with matching rock slabs (no floating moss pads)
  sealBoulderClusterSeams(
    portalGroup,
    placedBoulders,
    rockB,
    frameStoneMat,
    mossMat,
    mossBrightMat,
    undefined,
    { halfW: R * 0.95, height: H * 0.9, zMin: -2.4, skipMoss: true }
  );

  // 3. Low Flat Threshold Stepping Stones welcoming approach without tripping collision
  const stoneCount = 4;
  for (let i = 0; i < stoneCount; i++) {
    const lz = 0.45 + i * 0.62;
    const lx = ((i % 2 === 0 ? -1 : 1) * 0.24 + Math.sin(i * 1.9 + seedOffset) * 0.14) * Math.min(1.4, R * 0.35);
    const localY = Math.max(-0.08, Math.min(0.18, localGroundOffset(lx, lz)));
    const step = new THREE.Mesh(rockB, frameStoneMat);
    step.position.set(lx, localY - 0.03, lz);
    step.scale.set(0.55 + (i % 2) * 0.12, 0.09, 0.42);
    step.rotation.y = i * 1.15 + seedOffset;
    step.receiveShadow = true;
    portalGroup.add(step);
  }

  parent.add(portalGroup);
}
