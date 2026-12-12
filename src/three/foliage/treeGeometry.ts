import * as THREE from 'three';
import { mergeAndOptimizeGeometries } from '../rendering/webglUtils';

function scaleUVs(geo: THREE.BufferGeometry, su: number, sv: number) {
  const uv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  uv.needsUpdate = true;
}

/**
 * Smoothly averages vertex normals across the unwelded UV wrap seam (j = 0 and j = radialSegs)
 * on cylindrical/spherical/grid BufferGeometries so lighting wraps 360° with zero vertical seam shadow.
 */
export function stitchGridSeamNormals(
  geo: THREE.BufferGeometry,
  radialSegs: number,
  heightSegs: number,
  startVertexIndex = 0
): void {
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  if (!norm || radialSegs < 2 || heightSegs < 1) return;
  const stride = radialSegs + 1;
  const maxRequired = startVertexIndex + (heightSegs + 1) * stride;
  if (norm.count < maxRequired) return;

  for (let i = 0; i <= heightSegs; i++) {
    const idx0 = startVertexIndex + i * stride;
    const idx1 = idx0 + radialSegs;
    const nx = norm.getX(idx0) + norm.getX(idx1);
    const ny = norm.getY(idx0) + norm.getY(idx1);
    const nz = norm.getZ(idx0) + norm.getZ(idx1);
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-6) {
      const inv = 1 / len;
      norm.setXYZ(idx0, nx * inv, ny * inv, nz * inv);
      norm.setXYZ(idx1, nx * inv, ny * inv, nz * inv);
    }
  }
  norm.needsUpdate = true;
}

/**
 * Spatial-hash normal stitcher for displaced Torus/Cylinder/Sphere geometries where UV seam
 * vertices share identical 3D positions. Only blends normals that already agree (dot >= minNormalDot)
 * so intentional sharp edges (like flat stump cut caps) stay crisp while UV seams become invisible.
 */
export function stitchCoincidentSeamNormals(
  geo: THREE.BufferGeometry,
  minNormalDot = 0.25
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  if (!pos || !norm) return;

  const buckets = new Map<string, number[]>();
  const scale = 10000;
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * scale)},${Math.round(pos.getY(i) * scale)},${Math.round(pos.getZ(i) * scale)}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(i);
  }

  let modified = false;
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    // Group coincident vertices with compatible normal orientation so cap vs side stays crisp
    const visited = new Uint8Array(list.length);
    for (let a = 0; a < list.length; a++) {
      if (visited[a]) continue;
      visited[a] = 1;
      const ia = list[a];
      const ax = norm.getX(ia);
      const ay = norm.getY(ia);
      const az = norm.getZ(ia);
      const cluster = [ia];
      let sx = ax;
      let sy = ay;
      let sz = az;

      for (let b = a + 1; b < list.length; b++) {
        if (visited[b]) continue;
        const ib = list[b];
        const bx = norm.getX(ib);
        const by = norm.getY(ib);
        const bz = norm.getZ(ib);
        if (ax * bx + ay * by + az * bz >= minNormalDot) {
          visited[b] = 1;
          cluster.push(ib);
          sx += bx;
          sy += by;
          sz += bz;
        }
      }

      if (cluster.length > 1) {
        const len = Math.hypot(sx, sy, sz);
        if (len > 1e-6) {
          const inv = 1 / len;
          const fx = sx * inv;
          const fy = sy * inv;
          const fz = sz * inv;
          for (const idx of cluster) {
            norm.setXYZ(idx, fx, fy, fz);
          }
          modified = true;
        }
      }
    }
  }

  if (modified) {
    norm.needsUpdate = true;
  }
}

export interface TrunkBranchSpec {
  startY: number;
  length: number;
  rBottom: number;
  rTop: number;
  tilt: number;
  yaw: number;
  bend?: number;
}

export interface OrganicTrunkOptions {
  rTop: number;
  rBottom: number;
  height: number;
  yOffset?: number;
  radialSegs?: number;
  heightSegs?: number;
  rootCount?: number;
  rootFlare?: number;
  curveX?: number;
  curveZ?: number;
  barkFlute?: number;
  uvScaleU?: number;
  uvScaleV?: number;
  branches?: TrunkBranchSpec[];
}

/**
 * Builds a higher-polygon organic trunk with buttress root flares, subtle natural
 * bend, bark ridge fluting, and optional merged upper boughs/branches.
 */
export function createOrganicTrunkGeometry(opts: OrganicTrunkOptions): THREE.BufferGeometry {
  const {
    rTop,
    rBottom,
    height,
    yOffset = 0,
    radialSegs = 14,
    heightSegs = 9,
    rootCount = 5,
    rootFlare = 0.34,
    curveX = 0.08,
    curveZ = 0.05,
    barkFlute = 0.055,
    uvScaleU = 2.0,
    uvScaleV = 2.4,
    branches = [],
  } = opts;

  const mainGeo = new THREE.CylinderGeometry(rTop, rBottom, height, radialSegs, heightSegs, false);
  const pos = mainGeo.attributes.position as THREE.BufferAttribute;
  const halfH = height * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((y + halfH) / height, 0, 1); // 0 = base, 1 = top
    const radial = Math.hypot(x, z);
    const bendX = Math.sin(t * Math.PI * 0.95) * curveX + t * t * curveX * 0.35;
    const bendZ = Math.sin(t * Math.PI * 1.15 + 0.6) * curveZ;

    if (radial < 0.001) {
      pos.setXYZ(i, x + bendX, y + halfH + yOffset, z + bendZ);
      continue;
    }

    const angle = Math.atan2(z, x);
    // Flared buttress roots spreading outward at the base
    const rootT = Math.pow(Math.max(0, 1 - t / 0.34), 2.1);
    const rootLobe = 0.5 + 0.5 * Math.cos(angle * rootCount + 0.4);
    const flareScale = 1 + rootT * rootFlare * (0.45 + 0.95 * rootLobe);

    // Subtle organic bark ridges & slight gnarled swelling along height
    const ridge =
      1 +
      Math.sin(angle * 7 + t * 2.2) * barkFlute +
      Math.cos(angle * 4 - t * 5.2) * (barkFlute * 0.55);

    const nx = x * flareScale * ridge + bendX;
    const nz = z * flareScale * ridge + bendZ;
    pos.setXYZ(i, nx, y + halfH + yOffset, nz);
  }
  mainGeo.computeVertexNormals();
  stitchGridSeamNormals(mainGeo, radialSegs, heightSegs);
  scaleUVs(mainGeo, uvScaleU, uvScaleV);

  if (branches.length === 0) {
    return mainGeo;
  }

  const parts: THREE.BufferGeometry[] = [mainGeo];

  for (const b of branches) {
    const bGeo = new THREE.CylinderGeometry(b.rTop, b.rBottom, b.length, 9, 5, false);
    const bPos = bGeo.attributes.position as THREE.BufferAttribute;
    const bHalf = b.length * 0.5;
    const bBend = b.bend ?? 0.08;
    for (let i = 0; i < bPos.count; i++) {
      const bx = bPos.getX(i);
      const by = bPos.getY(i);
      const bz = bPos.getZ(i);
      const bt = THREE.MathUtils.clamp((by + bHalf) / b.length, 0, 1);
      // Slight upward bow along the limb
      bPos.setXYZ(i, bx + Math.sin(bt * Math.PI) * bBend, by + bHalf, bz);
    }
    scaleUVs(bGeo, 1.35, 1.45);
    bGeo.rotateZ(-b.tilt);
    bGeo.rotateY(b.yaw);

    // Anchor at trunk centerline curve at startY
    const anchorT = THREE.MathUtils.clamp((b.startY - yOffset) / height, 0, 1);
    const ax = Math.sin(anchorT * Math.PI * 0.95) * curveX + anchorT * anchorT * curveX * 0.35;
    const az = Math.sin(anchorT * Math.PI * 1.15 + 0.6) * curveZ;
    bGeo.translate(ax, b.startY, az);
    bGeo.computeVertexNormals();
    stitchGridSeamNormals(bGeo, 9, 5);
    parts.push(bGeo);
  }

  const merged = mergeAndOptimizeGeometries(parts, {
    computeNormals: false,
    computeBounds: true,
  });
  if (!merged) {
    return createOrganicTrunkGeometry({ ...opts, branches: [] });
  }
  return merged;
}

/**
 * Builds a higher-polygon sculpted pine bough tier with arched drooping star-lobed
 * evergreen branches and scalloped needle ridges.
 */
export function createDetailedPineTierGeometry(
  radius: number,
  height: number,
  points = 11,
  seed = 1
): THREE.BufferGeometry {
  const segs = points * 2;
  const heightSegs = 4;
  const geo = new THREE.CylinderGeometry(radius * 0.055, radius, height, segs, heightSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const halfH = height * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const radial = Math.hypot(x, z);
    if (radial < 0.04) continue;

    // Normalized position from apex (0) to lower bough skirt (1)
    const downT = THREE.MathUtils.clamp((halfH - y) / height, 0, 1);
    const angle = Math.atan2(z, x);

    // Smoothly sculpted bough lobes using continuous trig so seam vertices match identically
    const lobeWave = Math.cos(angle * points + seed * 1.3);
    const subLobe = Math.sin(angle * (points * 2) - seed * 0.7) * 0.22;
    const asymmetry = 1 + 0.075 * Math.sin(angle * 3 + seed * 2.1) + 0.045 * Math.cos(angle * 2 - seed);

    // Slightly concave graceful conifer curve (bell-shaped skirt)
    const skirtBell = 1 + Math.pow(downT, 1.55) * 0.16;
    const lobeAmp = 0.06 + 0.23 * Math.pow(downT, 1.15);
    const rScale = skirtBell * asymmetry * (1 + lobeAmp * (lobeWave + subLobe));

    // Drooping bough tips on outer lobes, tucked up slightly in valleys
    const droop = Math.pow(downT, 1.45) * height * (0.14 * Math.max(0, lobeWave) - 0.05 * Math.max(0, -lobeWave));
    // Softly lift the very bottom inner cap edge so underside doesn't look flat
    const yNew = y - droop;

    pos.setXYZ(i, x * rScale, yNew, z * rScale);
  }

  geo.computeVertexNormals();
  stitchGridSeamNormals(geo, segs, heightSegs);
  scaleUVs(geo, 3.0, 1.65);
  return geo;
}

/**
 * Builds a higher-polygon sculpted organic broadleaf/birch foliage cluster using
 * direction-based multi-octave lobe displacement (100% watertight at UV seam).
 */
export function createSculptedCanopyLobeGeometry(
  radius: number,
  sx = 1.15,
  sy = 0.88,
  sz = 1.1,
  seed = 1,
  widthSegs = 20,
  heightSegs = 14,
  uvScaleU = 2.6,
  uvScaleV = 1.85,
  noiseStrength = 1.0
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, widthSegs, heightSegs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nScale = THREE.MathUtils.clamp(noiseStrength, 0, 1.8);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    // Multi-octave storybook oak billowing bough pillows keyed solely on unit direction (100% seamless!)
    const bump1 =
      Math.sin(nx * 3.6 + seed * 1.7) *
      Math.cos(nz * 3.4 - seed * 1.1) *
      Math.cos(ny * 2.7 + seed * 0.5);
    const bump2 =
      Math.sin(nx * 6.2 - nz * 5.6 + seed * 2.3) *
      Math.sin(ny * 5.9 + nx * 4.4 - seed);
    // Fine bushy leaf-tuft scallops along the outer crown silhouette
    const bump3 =
      Math.cos((nx * 9.5 + ny * 8.2 - nz * 8.8) + seed * 3.1) *
      Math.sin((nz * 7.8 - ny * 7.4) - seed * 1.9);
    // Subtle organic cloud pillow ridge (smooth abs curve softens facets into plush rounded tufts)
    const pillow = 1.0 - Math.abs(Math.sin(nx * 4.8 + nz * 4.2 + seed * 0.9)) * 0.65;

    const disp =
      1.0 +
      (bump1 * 0.165 + bump2 * 0.088 + bump3 * 0.048 + (pillow - 0.65) * 0.08) * nScale;

    // Softly flatten & tuck underside of foliage puffs so they cradle gracefully over branches
    const underFlatten = ny < -0.18 ? 1.0 + (ny + 0.18) * 0.26 : 1.0;
    // Gentle billowing breadth around the lower-mid crown skirt like classic fantasy oaks
    const skirtFullness = 1.0 + Math.exp(-Math.pow((ny + 0.08) * 2.4, 2)) * 0.075 * Math.min(1.2, nScale);

    pos.setXYZ(
      i,
      x * sx * disp * skirtFullness,
      y * sy * disp * underFlatten,
      z * sz * disp * skirtFullness
    );
  }

  geo.computeVertexNormals();
  stitchGridSeamNormals(geo, widthSegs, heightSegs);
  scaleUVs(geo, uvScaleU, uvScaleV);
  return geo;
}

/**
 * Builds a higher-polygon root-flared tree stump retaining CylinderGeometry's 3
 * material groups ([side bark, cut wood-rings top, bottom]).
 */
export function createFlutedStumpGeometry(
  rTop: number,
  rBottom: number,
  height: number
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, height, 14, 5, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const halfH = height * 0.5;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const radial = Math.hypot(x, z);
    if (radial < 0.001) continue;

    const t = THREE.MathUtils.clamp((y + halfH) / height, 0, 1);
    const angle = Math.atan2(z, x);
    const rootT = Math.pow(Math.max(0, 1 - t), 1.65);
    const lobe = 0.5 + 0.5 * Math.cos(angle * 5 + 0.35);
    const flare = 1 + rootT * 0.38 * (0.45 + 0.9 * lobe);
    const barkRipple = 1 + Math.sin(angle * 7) * 0.045;
    pos.setXYZ(i, x * flare * barkRipple, y, z * flare * barkRipple);
  }

  geo.computeVertexNormals();
  stitchGridSeamNormals(geo, 14, 5);
  return geo;
}

/**
 * Builds a gracefully arched, curved ribbon blade (3 vertical segments) for grass & fern fronds.
 */
function createArchedBladeGeometry(
  baseWidth: number,
  length: number,
  archOut: number,
  droopTip: number,
  taperPower = 0.72,
  segments = 4,
  cupDepth = 0.018
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= segments; s++) {
    const t = s / segments;
    const widthFactor = Math.pow(Math.max(0, 1 - t), taperPower);
    const halfW = baseWidth * 0.5 * widthFactor;
    const zCurve = archOut * Math.pow(t, 1.35);
    const yCurve = length * t - droopTip * Math.pow(t, 2.35);
    const cup = cupDepth * (1 - t * 0.65);

    // 3 vertices across blade width (left edge, center midrib, right edge) for subtle 3D V-cupping
    positions.push(-halfW, yCurve, zCurve);
    positions.push(0, yCurve + cup, zCurve - cup * 0.4);
    positions.push(halfW, yCurve, zCurve);

    uvs.push(0, t, 0.5, t, 1, t);
  }

  for (let s = 0; s < segments; s++) {
    const row0 = s * 3;
    const row1 = (s + 1) * 3;
    // Left half
    indices.push(row0, row0 + 1, row1, row0 + 1, row1 + 1, row1);
    // Right half
    indices.push(row0 + 1, row0 + 2, row1 + 1, row0 + 2, row1 + 2, row1 + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds two merged curved-blade grass tuft geometries (inner dense blades + taller outer sun-tipped blades)
 * so lush multi-blade grass renders in just 2 instanced draw calls across the entire island.
 */
export function createCurvedGrassTuftGeometries(): {
  innerGeo: THREE.BufferGeometry;
  outerGeo: THREE.BufferGeometry;
} {
  const innerParts: THREE.BufferGeometry[] = [];
  const outerParts: THREE.BufferGeometry[] = [];

  const innerSpecs: [number, number, number, number, number, number][] = [
    // [yaw, offsetR, width, height, archOut, droop]
    [0.0, 0.04, 0.12, 0.62, 0.24, 0.08],
    [1.25, 0.06, 0.11, 0.54, 0.22, 0.07],
    [2.5, 0.05, 0.12, 0.66, 0.26, 0.09],
    [3.8, 0.06, 0.11, 0.58, 0.23, 0.08],
    [5.05, 0.04, 0.11, 0.52, 0.2, 0.06],
  ];

  const outerSpecs: [number, number, number, number, number, number][] = [
    [0.55, 0.08, 0.11, 0.88, 0.36, 0.16],
    [1.82, 0.09, 0.1, 0.78, 0.33, 0.14],
    [3.12, 0.08, 0.11, 0.92, 0.38, 0.18],
    [4.42, 0.09, 0.1, 0.82, 0.34, 0.15],
    [5.68, 0.07, 0.1, 0.74, 0.3, 0.13],
  ];

  for (const [yaw, offR, w, h, arch, droop] of innerSpecs) {
    const b = createArchedBladeGeometry(w, h, arch, droop, 0.75, 7, 0.016);
    b.translate(0, -0.14, offR);
    b.rotateY(yaw);
    innerParts.push(b);
  }

  for (const [yaw, offR, w, h, arch, droop] of outerSpecs) {
    const b = createArchedBladeGeometry(w, h, arch, droop, 0.8, 7, 0.015);
    b.translate(0, -0.14, offR);
    b.rotateY(yaw);
    outerParts.push(b);
  }

  const innerGeo = mergeAndOptimizeGeometries(innerParts, {
    computeNormals: true,
    computeBounds: true,
  })!;
  const outerGeo = mergeAndOptimizeGeometries(outerParts, {
    computeNormals: true,
    computeBounds: true,
  })!;
  return { innerGeo, outerGeo };
}

/**
 * Builds a lush woodland fern rosette (7 gracefully arching scalloped fronds) in a single BufferGeometry.
 */
export function createFernRosetteGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const frondCount = 7;

  for (let f = 0; f < frondCount; f++) {
    const yaw = (f / frondCount) * Math.PI * 2 + (f % 2) * 0.18;
    const isOuter = f % 2 === 0;
    const len = isOuter ? 0.92 : 0.68;
    const wid = isOuter ? 0.34 : 0.27;
    const arch = isOuter ? 0.78 : 0.52;
    const droop = isOuter ? 0.42 : 0.22;

    // Scalloped serrated fern frond profile across 6 segments
    const segs = 6;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      // Widest around t = 0.32, tapering smoothly to a fine pointed tip
      const env = Math.sin(Math.pow(t, 0.78) * Math.PI);
      const serration = s > 0 && s < segs ? (s % 2 === 0 ? 1.08 : 0.84) : 1.0;
      const halfW = wid * 0.5 * env * serration;
      const zCurve = arch * Math.pow(t, 1.15);
      const yCurve = len * Math.sin(t * Math.PI * 0.62) - droop * Math.pow(t, 2.2) - 0.1;
      const ridge = 0.024 * env;

      positions.push(-halfW, yCurve, zCurve);
      positions.push(0, yCurve + ridge, zCurve - 0.01);
      positions.push(halfW, yCurve, zCurve);
      uvs.push(0, t, 0.5, t, 1, t);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = s * 3;
      const r1 = (s + 1) * 3;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.rotateY(yaw);
    geo.computeVertexNormals();
    parts.push(geo);
  }

  const merged = mergeAndOptimizeGeometries(parts, {
    computeNormals: true,
    computeBounds: true,
  })!;
  return merged;
}

export interface PinnateFernTextureOptions {
  leafColor?: string;
  stemColor?: string;
  tipColor?: string;
}

/**
 * Draws an upright pinnate fern frond (bold central rachis stem with 12 opposite pairs
 * of thick, outward-tapering lanceolate leaflets + apical leaflet) onto a transparent canvas.
 * Shared by world-scatter cutout fronds and Plant Maker `leafPinnateFern` textures.
 */
export function drawPinnateFernFrondCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: PinnateFernTextureOptions = {}
): void {
  const leafHex = opts.leafColor ?? '#F3FAEC';
  const tipHex = opts.tipColor ?? '#FAFFF5';
  const stemHex = opts.stemColor ?? '#CFE6C0';

  ctx.clearRect(0, 0, width, height);

  const cx = width * 0.5;
  const stemBottomY = height * 0.995;
  const stemTopY = height * 0.05;

  const baseCol = new THREE.Color(leafHex);
  const tipCol = new THREE.Color(tipHex);
  const stemCol = new THREE.Color(stemHex);
  const darkEdgeCol = baseCol.clone().multiplyScalar(0.82);
  const leafletCol = new THREE.Color();

  // Draw 12 opposite pairs with thick, crisp leaves and clean spacing between rows
  const pairs = 12;
  for (let i = 0; i < pairs; i++) {
    const frac = i / (pairs - 1); // 0 = bottom pair, 1 = top pair
    // Frond stem Y (bottom-to-top: 88% down to 10.5%)
    const yAttach = height * (0.88 - frac * 0.775);

    // Broad near the lower third and tapering smoothly outward toward the apex
    const env =
      frac < 0.14
        ? 0.86 + 0.14 * Math.sin((frac / 0.14) * (Math.PI * 0.5))
        : Math.max(0.22, Math.pow(1 - (frac - 0.14) / 0.88, 0.76));
    const leafletLen = width * 0.45 * env;
    const halfW = Math.max(height * 0.011, width * 0.052 * (0.42 + 0.58 * env));

    // Gentle upward-outward sweep (~20..28 deg)
    const riseY = leafletLen * (0.36 + frac * 0.14);
    const reachX = leafletLen * 0.93;

    const axisLen = Math.max(1, Math.hypot(reachX, riseY));
    const tx = reachX / axisLen;
    const ty = -riseY / axisLen;
    // Outward normal pointing strictly UP-left relative to right-pointing leaflet: (ty, -tx)
    const nx = ty;
    const ny = -tx;

    const midX = reachX * 0.42;
    const midY = -riseY * 0.42;
    const baseAttachX = width * 0.008;

    leafletCol.copy(baseCol).lerp(tipCol, Math.pow(frac, 1.1) * 0.7);
    const fillStyle = `#${leafletCol.getHexString()}`;
    const shadeCol = leafletCol.clone().lerp(darkEdgeCol, 0.26);
    const shadeStyle = `#${shadeCol.getHexString()}`;

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(cx, yAttach);
      ctx.scale(side, 1);

      // Full thick lanceolate leaflet body
      ctx.beginPath();
      ctx.moveTo(baseAttachX, -halfW * 0.28);
      ctx.quadraticCurveTo(
        midX + nx * halfW * 1.48,
        midY + ny * halfW * 1.48,
        reachX,
        -riseY
      );
      ctx.quadraticCurveTo(
        midX - nx * halfW * 1.38,
        midY - ny * halfW * 1.38,
        baseAttachX,
        halfW * 0.36
      );
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();

      // Subtle lower-half tonal edge for crisp leaflet definition
      ctx.beginPath();
      ctx.moveTo(baseAttachX, halfW * 0.04);
      ctx.lineTo(reachX, -riseY);
      ctx.quadraticCurveTo(
        midX - nx * halfW * 1.38,
        midY - ny * halfW * 1.38,
        baseAttachX,
        halfW * 0.36
      );
      ctx.closePath();
      ctx.fillStyle = shadeStyle;
      ctx.fill();

      ctx.restore();
    }
  }

  // Plump upright apical/terminal leaflet at the very top of the stem
  {
    const apexBaseY = height * 0.095;
    const apexTipY = height * 0.014;
    const apexHalfW = width * 0.052;
    ctx.beginPath();
    ctx.moveTo(cx, apexBaseY);
    ctx.quadraticCurveTo(cx - apexHalfW, (apexBaseY + apexTipY) * 0.56, cx, apexTipY);
    ctx.quadraticCurveTo(cx + apexHalfW, (apexBaseY + apexTipY) * 0.56, cx, apexBaseY);
    ctx.closePath();
    ctx.fillStyle = `#${tipCol.getHexString()}`;
    ctx.fill();
  }

  // Bold tapered central rachis & petiole stem (thick enough to read clearly at all distances)
  ctx.beginPath();
  const baseHalfW = Math.max(4.5, width * 0.022);
  const tipHalfW = Math.max(1.8, width * 0.008);
  ctx.moveTo(cx - baseHalfW, stemBottomY);
  ctx.lineTo(cx - tipHalfW, stemTopY);
  ctx.lineTo(cx + tipHalfW, stemTopY);
  ctx.lineTo(cx + baseHalfW, stemBottomY);
  ctx.closePath();
  ctx.fillStyle = `#${stemCol.getHexString()}`;
  ctx.fill();
}

let cachedPinnateFernTexture: THREE.CanvasTexture | null = null;

/**
 * Returns a single shared 256x512 alpha-cutout pinnate fern frond texture tinted in bright
 * neutral-sage white so per-frond vertex colors and instance tints render crisp multi-tone fronds.
 */
export function getPinnateFernFrondTexture(): THREE.CanvasTexture {
  if (cachedPinnateFernTexture) return cachedPinnateFernTexture;

  if (typeof document === 'undefined') {
    const tex = new THREE.CanvasTexture(new ImageData(2, 2) as unknown as HTMLCanvasElement);
    tex.colorSpace = THREE.SRGBColorSpace;
    cachedPinnateFernTexture = tex;
    return tex;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  drawPinnateFernFrondCanvas(ctx, canvas.width, canvas.height, {
    leafColor: '#EEF8E6',
    tipColor: '#FAFFF5',
    stemColor: '#D6ECC9',
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedPinnateFernTexture = tex;
  return tex;
}

/**
 * Ultra-low-GPU upright stemmed pinnate fern cluster (9 gracefully curved V-creased frond cards,
 * 16 tris/frond = 144 tris total) flaring outward with per-frond multi-green vertex colors
 * matching the layered botanical contrast of bright spring-green and deep emerald fronds.
 */
export function createStemmedPinnateFernGeometry(): THREE.BufferGeometry {
  const frondSpecs: {
    yawDeg: number;
    leanDeg: number;
    rollDeg: number;
    height: number;
    width: number;
    arch: number;
    offsetX: number;
    offsetZ: number;
    hex: string;
  }[] = [
    // 2 tall central hero fronds (rich emerald green, upright with gentle outward taper)
    { yawDeg: -18, leanDeg: 14, rollDeg: -14, height: 1.26, width: 0.68, arch: 0.24, offsetX: -0.025, offsetZ: 0.01, hex: '#237A37' },
    { yawDeg: 156, leanDeg: 16, rollDeg: 16, height: 1.20, width: 0.66, arch: 0.26, offsetX: 0.028, offsetZ: -0.01, hex: '#2A893D' },
    // 3 mid-ring outward-arching fronds (mixed bright spring-green & emerald)
    { yawDeg: 48, leanDeg: 28, rollDeg: -18, height: 1.06, width: 0.64, arch: 0.30, offsetX: 0.035, offsetZ: 0.03, hex: '#6EC042' },
    { yawDeg: -110, leanDeg: 32, rollDeg: 15, height: 1.02, width: 0.62, arch: 0.32, offsetX: -0.04, offsetZ: -0.02, hex: '#7CCF48' },
    { yawDeg: -50, leanDeg: 26, rollDeg: 12, height: 1.10, width: 0.64, arch: 0.28, offsetX: -0.02, offsetZ: 0.04, hex: '#439F40' },
    // 4 outer spreading fronds (wide radial fan so the cluster reads full from every angle)
    { yawDeg: 106, leanDeg: 42, rollDeg: -12, height: 0.90, width: 0.56, arch: 0.34, offsetX: 0.045, offsetZ: -0.03, hex: '#62B63F' },
    { yawDeg: -165, leanDeg: 46, rollDeg: 14, height: 0.86, width: 0.55, arch: 0.36, offsetX: -0.03, offsetZ: -0.045, hex: '#257E38' },
    { yawDeg: 16, leanDeg: 48, rollDeg: 18, height: 0.82, width: 0.52, arch: 0.36, offsetX: 0.025, offsetZ: 0.045, hex: '#4DA641' },
    { yawDeg: -82, leanDeg: 45, rollDeg: -16, height: 0.84, width: 0.54, arch: 0.35, offsetX: -0.05, offsetZ: 0.015, hex: '#77C746' },
  ];

  const parts: THREE.BufferGeometry[] = [];
  const uSegs = 2;
  const vSegs = 4;
  const cols = uSegs + 1;
  const rows = vSegs + 1;

  for (const spec of frondSpecs) {
    const positions = new Float32Array(cols * rows * 3);
    const uvs = new Float32Array(cols * rows * 2);
    const colors = new Float32Array(cols * rows * 3);
    const indices: number[] = [];

    const frondCol = new THREE.Color(spec.hex);
    const yaw = THREE.MathUtils.degToRad(spec.yawDeg);
    const lean = THREE.MathUtils.degToRad(spec.leanDeg);
    const roll = THREE.MathUtils.degToRad(spec.rollDeg);

    const rotMat = new THREE.Matrix4().makeRotationFromEuler(
      new THREE.Euler(lean, yaw, roll, 'YXZ')
    );
    const vTmp = new THREE.Vector3();

    for (let iy = 0; iy < rows; iy++) {
      const t = iy / vSegs; // 0 = ground stem base, 1 = frond tip
      const zArch = Math.pow(t, 1.65) * spec.arch;
      const yPos = t * spec.height;
      // Gentle tonal gradient: slightly deeper at base, slightly brighter toward upper tip
      const shade = 0.90 + 0.16 * t;

      for (let ix = 0; ix < cols; ix++) {
        const u = ix / uSegs; // 0..1
        const uCentered = u * 2 - 1; // -1..+1
        const px = uCentered * spec.width * 0.5;
        // Subtle midrib V-crease so left/right halves catch directional sunlight cleanly
        const zCrease = Math.abs(uCentered) * 0.032 * (1 - 0.35 * t);

        vTmp.set(px, yPos, zArch + zCrease).applyMatrix4(rotMat);
        vTmp.x += spec.offsetX;
        vTmp.z += spec.offsetZ;

        const idx = iy * cols + ix;
        positions[idx * 3] = vTmp.x;
        positions[idx * 3 + 1] = Math.max(0, vTmp.y);
        positions[idx * 3 + 2] = vTmp.z;

        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = t;

        colors[idx * 3] = Math.min(1, frondCol.r * shade);
        colors[idx * 3 + 1] = Math.min(1, frondCol.g * shade);
        colors[idx * 3 + 2] = Math.min(1, frondCol.b * shade);
      }
    }

    for (let iy = 0; iy < vSegs; iy++) {
      for (let ix = 0; ix < uSegs; ix++) {
        const a = iy * cols + ix;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    parts.push(geo);
  }

  return mergeAndOptimizeGeometries(parts, {
    computeNormals: false,
    computeBounds: true,
  })!;
}

/**
 * Builds a ground-hugging broadleaf woodland hosta / forest plant rosette (6 cupped wide leaves).
 */
export function createBroadleafPlantGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const leafCount = 6;

  for (let l = 0; l < leafCount; l++) {
    const yaw = (l / leafCount) * Math.PI * 2 + (l % 2) * 0.25;
    const isInner = l % 2 === 1;
    const len = isInner ? 0.52 : 0.68;
    const maxW = isInner ? 0.34 : 0.42;
    const arch = isInner ? 0.4 : 0.58;
    const lift = isInner ? 0.46 : 0.34;
    const segs = 5;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      // Broad heart/ovate silhouette peaking around t = 0.45
      const widthEnv = Math.sin(Math.pow(t, 0.85) * Math.PI);
      const halfW = maxW * 0.5 * widthEnv;
      const zCurve = 0.04 + arch * Math.pow(t, 1.05);
      const yCurve = -0.1 + lift * Math.sin(t * Math.PI * 0.72) - 0.16 * Math.pow(t, 2.3);
      const cup = -0.042 * widthEnv; // softly cupped downward center midrib

      positions.push(-halfW, yCurve - cup * 0.4, zCurve);
      positions.push(0, yCurve + cup, zCurve);
      positions.push(halfW, yCurve - cup * 0.4, zCurve);
      uvs.push(0, t, 0.5, t, 1, t);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = s * 3;
      const r1 = (s + 1) * 3;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.rotateY(yaw);
    geo.computeVertexNormals();
    parts.push(geo);
  }

  const merged = mergeAndOptimizeGeometries(parts, {
    computeNormals: true,
    computeBounds: true,
  })!;
  return merged;
}

/**
 * Builds a merged cluster of wild berries/blossoms perched across the outside of a berry shrub.
 */
export function createShrubBerryClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pts: [number, number, number, number][] = [
    [0.42, 0.62, 0.34, 0.072],
    [0.54, 0.48, 0.24, 0.062],
    [0.34, 0.54, 0.46, 0.064],
    [-0.44, 0.58, 0.32, 0.07],
    [-0.56, 0.45, 0.18, 0.06],
    [-0.36, 0.66, -0.34, 0.068],
    [0.24, 0.72, -0.38, 0.072],
    [0.46, 0.52, -0.28, 0.062],
    [-0.12, 0.78, 0.22, 0.066],
    [0.08, 0.82, -0.08, 0.07],
    [-0.48, 0.46, -0.22, 0.058],
    [0.16, 0.56, 0.52, 0.062],
  ];
  for (const [bx, by, bz, br] of pts) {
    const s = new THREE.SphereGeometry(br, 7, 5);
    s.translate(bx, by, bz);
    parts.push(s);
  }
  const merged = mergeAndOptimizeGeometries(parts, {
    computeNormals: true,
    computeBounds: true,
  })!;
  return merged;
}

/**
 * Builds a charming 3-mushroom woodland cluster (stems & domed caps separated for distinct coloring).
 */
export function createMushroomClusterGeometries(): {
  stemGeo: THREE.BufferGeometry;
  capGeo: THREE.BufferGeometry;
} {
  const stems: THREE.BufferGeometry[] = [];
  const caps: THREE.BufferGeometry[] = [];

  const specs: [number, number, number, number, number, number][] = [
    // [ox, oz, height, capR, tiltX, tiltZ]
    [0, 0, 0.34, 0.22, 0.06, -0.05],
    [0.2, 0.12, 0.24, 0.15, -0.14, 0.18],
    [-0.17, 0.14, 0.2, 0.13, 0.16, -0.2],
  ];

  for (const [ox, oz, h, capR, tx, tz] of specs) {
    const stem = new THREE.CylinderGeometry(capR * 0.22, capR * 0.32, h + 0.12, 8, 2);
    stem.translate(0, h * 0.5 - 0.06, 0);
    stem.rotateX(tx);
    stem.rotateZ(tz);
    stem.translate(ox, 0, oz);
    stems.push(stem);

    // Fluted dome mushroom cap
    const cap = new THREE.SphereGeometry(capR, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
    cap.scale(1.0, 0.72, 1.0);
    cap.translate(0, h * 0.92, 0);
    cap.rotateX(tx);
    cap.rotateZ(tz);
    cap.translate(ox, 0, oz);
    caps.push(cap);
  }

  const stemGeo = mergeAndOptimizeGeometries(stems, {
    computeNormals: true,
    computeBounds: true,
  })!;
  const capGeo = mergeAndOptimizeGeometries(caps, {
    computeNormals: true,
    computeBounds: true,
  })!;
  return { stemGeo, capGeo };
}

/**
 * Builds a cupped 3D botanical oak leaf with 3 rounded lateral lobe pairs,
 * crown apex, and midrib depression (matching the oak tree canopies).
 */
export function buildBotanicalOakLeafGeometry(
  length = 0.32,
  widthRatio = 0.52,
  curveSegments = 3
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  // Right half from stem up to crown apex
  s.bezierCurveTo(0.06, 0.08, 0.14, 0.12, 0.22, 0.19);
  s.bezierCurveTo(0.28, 0.24, 0.24, 0.31, 0.14, 0.34); // sinus 1
  s.bezierCurveTo(0.27, 0.38, 0.36, 0.45, 0.34, 0.54); // lobe 2
  s.bezierCurveTo(0.32, 0.61, 0.22, 0.63, 0.16, 0.66); // sinus 2
  s.bezierCurveTo(0.28, 0.72, 0.31, 0.80, 0.22, 0.86); // lobe 3
  s.bezierCurveTo(0.15, 0.90, 0.11, 0.96, 0, 1.0); // crown apex
  // Left half mirror back to stem
  s.bezierCurveTo(-0.11, 0.96, -0.15, 0.90, -0.22, 0.86);
  s.bezierCurveTo(-0.31, 0.80, -0.28, 0.72, -0.16, 0.66);
  s.bezierCurveTo(-0.22, 0.63, -0.32, 0.61, -0.34, 0.54);
  s.bezierCurveTo(-0.36, 0.45, -0.27, 0.38, -0.14, 0.34);
  s.bezierCurveTo(-0.24, 0.31, -0.28, 0.24, -0.22, 0.19);
  s.bezierCurveTo(-0.14, 0.12, -0.06, 0.08, 0, 0);

  const geo = new THREE.ShapeGeometry(s, curveSegments);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanX = Math.max(0.001, maxX - minX);
  const spanY = Math.max(0.001, maxY - minY);
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const nx = (pos.getX(i) / spanY) * widthRatio * 2.0;
    const ny = (pos.getY(i) - minY) / spanY;
    // 3D cupping along the midrib + slight longitudinal arch
    const cupZ = Math.abs(nx) * 0.18 + Math.sin(ny * Math.PI) * 0.05 - ny * ny * 0.12;
    pos.setXYZ(i, nx * length, ny * length, cupZ * length);
    uvs[i * 2] = (pos.getX(i) - minX) / spanX;
    uvs[i * 2 + 1] = ny;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a triple-leaf sprig: 3 cupped oak leaves fanning out from a shared stem node.
 */
export function buildBotanicalTripleLeafGeometry(length = 0.28): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const c = buildBotanicalOakLeafGeometry(length, 0.5, 2);
  c.translate(0, 0.02, 0.005);
  parts.push(c);

  const l = buildBotanicalOakLeafGeometry(length * 0.78, 0.48, 2);
  l.rotateZ(0.68);
  l.rotateY(-0.16);
  l.translate(-length * 0.05, length * 0.07, -0.005);
  parts.push(l);

  const r = buildBotanicalOakLeafGeometry(length * 0.78, 0.48, 2);
  r.rotateZ(-0.68);
  r.rotateY(0.16);
  r.translate(length * 0.05, length * 0.07, -0.005);
  parts.push(r);

  const merged = mergeAndOptimizeGeometries(parts, { computeNormals: true, computeBounds: true })!;
  return merged;
}

/**
 * Builds tiny 5-petal star blossoms with golden stamen centers for flowering bushes.
 */
export function buildBotanicalFlowerClusterGeometry(
  positions: Array<[number, number, number, number, number, number, number]>
): { petalsGeo: THREE.BufferGeometry; centersGeo: THREE.BufferGeometry } {
  // positions: [x, y, z, nx, ny, nz, scale]
  const petalParts: THREE.BufferGeometry[] = [];
  const centerParts: THREE.BufferGeometry[] = [];

  for (const [px, py, pz, nx, ny, nz, scale] of positions) {
    const norm = new THREE.Vector3(nx, ny, nz).normalize();
    const upRef = Math.abs(norm.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tanX = new THREE.Vector3().crossVectors(upRef, norm).normalize();
    const tanY = new THREE.Vector3().crossVectors(norm, tanX).normalize();
    const flowerBasis = new THREE.Matrix4().makeBasis(tanX, tanY, norm);

    const fQuat = new THREE.Quaternion().setFromRotationMatrix(flowerBasis);
    const flowerPos = new THREE.Vector3(px, py, pz);

    // 5 delicate radiating petals
    const petalShape = new THREE.Shape();
    petalShape.moveTo(0, 0);
    petalShape.bezierCurveTo(0.016, 0.015, 0.024, 0.045, 0, 0.068);
    petalShape.bezierCurveTo(-0.024, 0.045, -0.016, 0.015, 0, 0);
    const singlePetal = new THREE.ShapeGeometry(petalShape, 2);

    for (let p = 0; p < 5; p++) {
      const pRot = (p / 5) * Math.PI * 2;
      const pet = singlePetal.clone();
      pet.scale(scale, scale, scale);
      pet.rotateZ(pRot);
      pet.rotateX(0.24);
      pet.applyQuaternion(fQuat);
      pet.translate(flowerPos.x, flowerPos.y, flowerPos.z);
      petalParts.push(pet);
    }
    singlePetal.dispose();

    // Golden domed stamen center
    const center = new THREE.SphereGeometry(0.018 * scale, 6, 4);
    center.applyQuaternion(fQuat);
    center.translate(flowerPos.x + norm.x * 0.008, flowerPos.y + norm.y * 0.008, flowerPos.z + norm.z * 0.008);
    centerParts.push(center);
  }

  const petalsGeo = mergeAndOptimizeGeometries(petalParts, { computeNormals: true, computeBounds: true })!;
  const centersGeo = mergeAndOptimizeGeometries(centerParts, { computeNormals: true, computeBounds: true })!;
  return { petalsGeo, centersGeo };
}

/**
 * Builds wild berry clusters perched naturally on the outer lobes between the leaves.
 */
export function buildBotanicalBerryClusterGeometry(
  clusters: Array<[number, number, number, number, number, number, number]>
): THREE.BufferGeometry {
  // clusters: [x, y, z, nx, ny, nz, scale]
  const berryParts: THREE.BufferGeometry[] = [];

  for (let c = 0; c < clusters.length; c++) {
    const [cx, cy, cz, nx, ny, nz, sc] = clusters[c];
    const norm = new THREE.Vector3(nx, ny, nz).normalize();
    const upRef = Math.abs(norm.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const tanX = new THREE.Vector3().crossVectors(upRef, norm).normalize();
    const tanY = new THREE.Vector3().crossVectors(norm, tanX).normalize();

    // 3 to 5 berries clustered around the center point
    const berryCount = 3 + (c % 3);
    for (let b = 0; b < berryCount; b++) {
      const bAng = (b / berryCount) * Math.PI * 2 + c * 0.8;
      const bRad = 0.044 * sc * (0.85 + (b % 3) * 0.2);
      const bDist = 0.04 * sc;
      const bRadOff = tanX.clone().multiplyScalar(Math.cos(bAng) * bDist).add(
        tanY.clone().multiplyScalar(Math.sin(bAng) * bDist)
      );
      const bPos = new THREE.Vector3(cx, cy, cz).add(bRadOff).addScaledVector(norm, (b === 0 ? 0.024 : 0.01) * sc);

      const sphere = new THREE.SphereGeometry(bRad, 7, 5);
      sphere.translate(bPos.x, bPos.y, bPos.z);
      berryParts.push(sphere);
    }
  }

  const merged = mergeAndOptimizeGeometries(berryParts, { computeNormals: true, computeBounds: true })!;
  return merged;
}

export interface MiniatureOakBushGeometries {
  foliageGeo: THREE.BufferGeometry;
  shadowProxyGeo: THREE.BufferGeometry;
  flowerGeo?: THREE.BufferGeometry;
  berryGeo?: THREE.BufferGeometry;
}

export interface BotanicalBushGeometries {
  foliageGeo: THREE.BufferGeometry;
  shadowProxyGeo?: THREE.BufferGeometry;
  flowerPetalsGeo?: THREE.BufferGeometry;
  flowerCentersGeo?: THREE.BufferGeometry;
  berryGeo?: THREE.BufferGeometry;
}

/**
 * Builds a realistic ground-anchored miniature oak bush using Breath of the Wild / Ghibli
 * style fine-leaf quad cards with GPU flutter attributes, seated strictly at y = 0.
 * Supports lush foliage, prominent 5-petal star buttercups, and plump wild berry clusters.
 */
export function createMiniatureOakCanopyBush(
  seed = 1,
  options: {
    variant?: 'foliage' | 'flowering' | 'berries' | 'spreading';
    bushScale?: number;
    cardSize?: number;
    berryColorHex?: string;
  } = {}
): MiniatureOakBushGeometries {
  const {
    variant = 'foliage',
    bushScale = 1.0,
    cardSize = 0.20,
  } = options;

  interface LobeSpec {
    cx: number;
    cy: number;
    cz: number;
    rx: number;
    ry: number;
    rz: number;
    cardCount: number;
  }

  // 4 to 5 low, squished ground-hugging lobes
  let lobes: LobeSpec[] = [];
  if (variant === 'spreading') {
    lobes = [
      { cx: -0.24, cy: 0.16, cz: -0.04, rx: 0.36, ry: 0.18, rz: 0.32, cardCount: 28 },
      { cx: 0.24, cy: 0.15, cz: 0.05, rx: 0.34, ry: 0.17, rz: 0.30, cardCount: 26 },
      { cx: 0.02, cy: 0.12, cz: 0.24, rx: 0.28, ry: 0.15, rz: 0.24, cardCount: 22 },
      { cx: -0.04, cy: 0.13, cz: -0.22, rx: 0.26, ry: 0.15, rz: 0.23, cardCount: 20 },
      { cx: 0.00, cy: 0.16, cz: 0.00, rx: 0.28, ry: 0.18, rz: 0.26, cardCount: 18 },
    ];
  } else {
    // Compact rounded dome shrub
    lobes = [
      { cx: 0.00, cy: 0.18, cz: 0.00, rx: 0.40, ry: 0.22, rz: 0.38, cardCount: 32 },
      { cx: -0.25, cy: 0.14, cz: 0.08, rx: 0.28, ry: 0.17, rz: 0.26, cardCount: 24 },
      { cx: 0.24, cy: 0.13, cz: -0.06, rx: 0.27, ry: 0.16, rz: 0.25, cardCount: 22 },
      { cx: 0.04, cy: 0.12, cz: 0.22, rx: 0.26, ry: 0.15, rz: 0.24, cardCount: 20 },
      { cx: -0.05, cy: 0.13, cz: -0.20, rx: 0.25, ry: 0.15, rz: 0.23, cardCount: 18 },
    ];
  }

  // Cupped 4-triangle card template (5 control points, 4 triangles = 12 non-indexed vertices per card)
  const cupDepth = 0.024 * bushScale;
  const edgeBack = -0.008 * bushScale;
  const cSize = cardSize * bushScale;
  const halfS = cSize * 0.5;

  // [x, y, z, u, v, tipWeight]
  const tplVerts: [number, number, number, number, number, number][] = [
    [0, 0, cupDepth, 0.5, 0.5, 0.15],
    [-halfS,  halfS, edgeBack, 0.0, 1.0, 1.0],
    [ halfS,  halfS, edgeBack, 1.0, 1.0, 1.0],
    [ halfS, -halfS, edgeBack, 1.0, 0.0, 1.0],
    [-halfS, -halfS, edgeBack, 0.0, 0.0, 1.0],
  ];

  const tplTris = [
    [0, 2, 1],
    [0, 3, 2],
    [0, 4, 3],
    [0, 1, 4],
  ];

  const innerCardCount = 18;
  let totalCards = innerCardCount;
  for (const lb of lobes) totalCards += lb.cardCount;

  const vertsPerCard = 12;
  const totalVerts = totalCards * vertsPerCard;

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  const colArr = new Float32Array(totalVerts * 3);
  const hsvArr = new Float32Array(totalVerts * 3);
  const swayArr = new Float32Array(totalVerts * 2);

  interface TransformItem {
    px: number;
    py: number;
    pz: number;
    norm: THREE.Vector3;
    quat: THREE.Quaternion;
    scale: number;
  }
  const flowerItems: TransformItem[] = [];
  const berryItems: TransformItem[] = [];

  const wholeCenter = new THREE.Vector3(0, 0.15 * bushScale, 0);
  let vCursor = 0;
  let cardIndex = 0;

  for (let li = 0; li < lobes.length; li++) {
    const lb = lobes[li];
    const n = lb.cardCount;

    for (let k = 0; k < n; k++) {
      const isInner = k % 6 === 5;
      const radiusMult = isInner ? 0.74 : 1.0;

      const t = (k + 0.5) / n;
      const phi = Math.PI * 0.08 + t * Math.PI * 0.40;
      const theta = k * 2.399963 + seed * 1.618 + li * 2.13;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      const px = (lb.cx + lb.rx * radiusMult * sinP * cosT) * bushScale;
      const py = (lb.cy + lb.ry * radiusMult * cosP) * bushScale;
      const pz = (lb.cz + lb.rz * radiusMult * sinP * sinT) * bushScale;

      const nx = (sinP * cosT) / lb.rx;
      const ny = cosP / lb.ry;
      const nz = (sinP * sinT) / lb.rz;
      const norm = new THREE.Vector3(nx, ny, nz).normalize();

      // Blend lobe normal with whole-bush center and bias skyward for soft Ghibli shading
      const wholeNorm = new THREE.Vector3().subVectors(new THREE.Vector3(px, py, pz), wholeCenter).normalize();
      const blendedNorm = new THREE.Vector3()
        .copy(norm)
        .multiplyScalar(0.65)
        .addScaledVector(wholeNorm, 0.35);
      blendedNorm.y += 0.38;
      blendedNorm.normalize();

      // Tangent coordinate frame for card
      const upRef = Math.abs(norm.y) < 0.92 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const tanX = new THREE.Vector3().crossVectors(upRef, norm).normalize();
      const tanY = new THREE.Vector3().crossVectors(norm, tanX).normalize();
      const basisMat = new THREE.Matrix4().makeBasis(tanX, tanY, norm);
      const cardQuat = new THREE.Quaternion().setFromRotationMatrix(basisMat);

      // Pitch outward (18° to 30°) and random yaw twist (±20°)
      const pitchOut = 0.30 + ((k * 7) % 5) * 0.04;
      const yawJitter = (((k * 13 + li * 3) % 9) / 9 - 0.5) * 0.65;
      const cardEuler = new THREE.Euler(pitchOut, yawJitter, 0, 'YXZ');
      cardQuat.multiply(new THREE.Quaternion().setFromEuler(cardEuler));

      // Color gradient: deep lush forest at base, bright sunny lime at top
      const hFactor = THREE.MathUtils.clamp((py - 0.08 * bushScale) / (0.34 * bushScale), 0, 1);
      const baseR = THREE.MathUtils.lerp(0.24, 0.44, hFactor);
      const baseG = THREE.MathUtils.lerp(0.58, 0.82, hFactor);
      const baseB = THREE.MathUtils.lerp(0.16, 0.24, hFactor);
      const jitter = (((cardIndex * 11) % 7) / 7 - 0.5) * 0.05;

      const cR = THREE.MathUtils.clamp(baseR + jitter, 0.15, 0.65);
      const cG = THREE.MathUtils.clamp(baseG + jitter * 1.1, 0.4, 0.95);
      const cB = THREE.MathUtils.clamp(baseB + jitter * 0.8, 0.1, 0.4);

      const swayPhase = (cardIndex * 1.73 + seed) % (Math.PI * 2);

      // Emit 12 vertices (4 triangles) for this card
      for (const [ia, ib, ic] of tplTris) {
        for (const idx of [ia, ib, ic]) {
          const [lx, ly, lz, u, v, tipW] = tplVerts[idx];
          const localV = new THREE.Vector3(lx, ly, lz).applyQuaternion(cardQuat);

          posArr[vCursor * 3]     = px + localV.x;
          posArr[vCursor * 3 + 1] = py + localV.y;
          posArr[vCursor * 3 + 2] = pz + localV.z;

          // Corner vertex normal biased slightly outward for voluminous card shading
          const vNorm = new THREE.Vector3()
            .copy(blendedNorm)
            .addScaledVector(localV, 0.4)
            .normalize();
          normArr[vCursor * 3]     = vNorm.x;
          normArr[vCursor * 3 + 1] = vNorm.y;
          normArr[vCursor * 3 + 2] = vNorm.z;

          uvArr[vCursor * 2]     = u;
          uvArr[vCursor * 2 + 1] = v;

          colArr[vCursor * 3]     = cR;
          colArr[vCursor * 3 + 1] = cG;
          colArr[vCursor * 3 + 2] = cB;

          hsvArr[vCursor * 3]     = 0;
          hsvArr[vCursor * 3 + 1] = 0;
          hsvArr[vCursor * 3 + 2] = 0;

          swayArr[vCursor * 2]     = tipW;
          swayArr[vCursor * 2 + 1] = swayPhase;

          vCursor++;
        }
      }

      // Collect prominent flower positions on outer upper leaves
      if (variant === 'flowering' && !isInner && phi < Math.PI * 0.28 && k % 3 === 1) {
        flowerItems.push({
          px: px + norm.x * 0.02,
          py: py + norm.y * 0.02,
          pz: pz + norm.z * 0.02,
          norm: norm.clone(),
          quat: cardQuat.clone(),
          scale: 0.90 + (k % 3) * 0.12,
        });
      }

      // Collect plump berry cluster positions on sunny outer shoulders
      if (variant === 'berries' && !isInner && phi > Math.PI * 0.18 && phi < Math.PI * 0.42 && k % 3 === 2) {
        berryItems.push({
          px: px + norm.x * 0.018,
          py: py + norm.y * 0.018,
          pz: pz + norm.z * 0.018,
          norm: norm.clone(),
          quat: cardQuat.clone(),
          scale: 0.92 + (k % 3) * 0.14,
        });
      }

      cardIndex++;
    }
  }

  // GROUNDING: Compute lowest vertex Y and shift all positions so minY === 0.000 exactly!
  let minY = Infinity;
  for (let i = 1; i < vCursor * 3; i += 3) {
    if (posArr[i] < minY) minY = posArr[i];
  }
  if (!isFinite(minY)) minY = 0;

  for (let i = 1; i < vCursor * 3; i += 3) {
    posArr[i] -= minY;
  }
  for (const it of flowerItems) it.py -= minY;
  for (const it of berryItems) it.py -= minY;

  const foliageGeo = new THREE.BufferGeometry();
  foliageGeo.setAttribute('position', new THREE.BufferAttribute(posArr.subarray(0, vCursor * 3), 3));
  foliageGeo.setAttribute('normal', new THREE.BufferAttribute(normArr.subarray(0, vCursor * 3), 3));
  foliageGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr.subarray(0, vCursor * 2), 2));
  foliageGeo.setAttribute('color', new THREE.BufferAttribute(colArr.subarray(0, vCursor * 3), 3));
  foliageGeo.setAttribute('aHsvShift', new THREE.BufferAttribute(hsvArr.subarray(0, vCursor * 3), 3));
  foliageGeo.setAttribute('aBotwSway', new THREE.BufferAttribute(swayArr.subarray(0, vCursor * 2), 2));
  foliageGeo.computeBoundingSphere();
  foliageGeo.computeBoundingBox();

  // Shadow proxy: low-poly grounded squished cylinder
  const shadowProxyGeo = new THREE.CylinderGeometry(
    0.32 * bushScale,
    0.46 * bushScale,
    0.32 * bushScale,
    8,
    1,
    false
  );
  shadowProxyGeo.translate(0, 0.16 * bushScale, 0);
  shadowProxyGeo.computeBoundingSphere();
  shadowProxyGeo.computeBoundingBox();

  const result: MiniatureOakBushGeometries = {
    foliageGeo,
    shadowProxyGeo,
  };

  // Build prominent 5-petal buttercup star flowers with cream petals and golden stamen
  if (variant === 'flowering' && flowerItems.length > 0) {
    const fParts: THREE.BufferGeometry[] = [];
    const nPetals = 5;

    for (let fi = 0; fi < flowerItems.length; fi++) {
      const fl = flowerItems[fi];
      const sc = fl.scale * bushScale;

      // 5 radiating petals
      const petalVerts: number[] = [];
      const petalNorms: number[] = [];
      const petalUvs: number[] = [];
      const petalCols: number[] = [];

      const pLen = 0.038 * sc;
      const pHalfW = 0.014 * sc;

      for (let p = 0; p < nPetals; p++) {
        const pAng = (p / nPetals) * Math.PI * 2;
        const cosA = Math.cos(pAng);
        const sinA = Math.sin(pAng);
        const perpX = -sinA;
        const perpY = cosA;

        // Quad for petal (2 triangles)
        const v0 = new THREE.Vector3(0, 0, 0.003 * sc);
        const v1 = new THREE.Vector3(cosA * 0.015 * sc + perpX * pHalfW, sinA * 0.015 * sc + perpY * pHalfW, 0.005 * sc);
        const v2 = new THREE.Vector3(cosA * pLen, sinA * pLen, 0.008 * sc);
        const v3 = new THREE.Vector3(cosA * 0.015 * sc - perpX * pHalfW, sinA * 0.015 * sc - perpY * pHalfW, 0.005 * sc);

        for (const [pa, pb, pc] of [[v0, v1, v2], [v0, v2, v3]]) {
          for (const pv of [pa, pb, pc]) {
            const worldV = pv.clone().applyQuaternion(fl.quat).add(new THREE.Vector3(fl.px, fl.py, fl.pz));
            petalVerts.push(worldV.x, worldV.y, worldV.z);
            petalNorms.push(fl.norm.x, fl.norm.y, fl.norm.z);
            petalUvs.push(0.5, 0.5);
            // Cream-white petal with gentle warmth
            petalCols.push(1.0, 0.99, 0.94);
          }
        }
      }

      // Golden domed stamen center
      const stamenR = 0.012 * sc;
      const stamenSegs = 8;
      const centerPt = new THREE.Vector3(0, 0, 0.012 * sc);
      for (let s = 0; s < stamenSegs; s++) {
        const a0 = (s / stamenSegs) * Math.PI * 2;
        const a1 = ((s + 1) / stamenSegs) * Math.PI * 2;
        const r0 = new THREE.Vector3(Math.cos(a0) * stamenR, Math.sin(a0) * stamenR, 0.005 * sc);
        const r1 = new THREE.Vector3(Math.cos(a1) * stamenR, Math.sin(a1) * stamenR, 0.005 * sc);

        for (const pv of [centerPt, r0, r1]) {
          const worldV = pv.clone().applyQuaternion(fl.quat).add(new THREE.Vector3(fl.px, fl.py, fl.pz));
          petalVerts.push(worldV.x, worldV.y, worldV.z);
          petalNorms.push(fl.norm.x, fl.norm.y, fl.norm.z);
          petalUvs.push(0.5, 0.5);
          // Golden amber stamen
          petalCols.push(0.96, 0.62, 0.05);
        }
      }

      const flowerGeo = new THREE.BufferGeometry();
      flowerGeo.setAttribute('position', new THREE.Float32BufferAttribute(petalVerts, 3));
      flowerGeo.setAttribute('normal', new THREE.Float32BufferAttribute(petalNorms, 3));
      flowerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(petalUvs, 2));
      flowerGeo.setAttribute('color', new THREE.Float32BufferAttribute(petalCols, 3));
      fParts.push(flowerGeo);
    }

    const mergedFlowers = mergeAndOptimizeGeometries(fParts, { computeNormals: true, computeBounds: true });
    if (mergedFlowers) {
      result.flowerGeo = mergedFlowers;
    }
  }

  // Build plump glossy wild berry clusters nestled on sunny shoulders
  if (variant === 'berries' && berryItems.length > 0) {
    const berryParts: THREE.BufferGeometry[] = [];

    for (let bi = 0; bi < berryItems.length; bi++) {
      const bItem = berryItems[bi];
      const sc = bItem.scale * bushScale;
      const norm = bItem.norm;

      const upRef = Math.abs(norm.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const tanX = new THREE.Vector3().crossVectors(upRef, norm).normalize();
      const tanY = new THREE.Vector3().crossVectors(norm, tanX).normalize();

      // Cluster of 3 to 4 plump wild berries
      const berryCount = 3 + (bi % 2);
      const bRad = 0.038 * sc;
      const bSpread = 0.030 * sc;

      for (let b = 0; b < berryCount; b++) {
        const bAng = (b / berryCount) * Math.PI * 2 + bi * 0.75;
        const bOffset = new THREE.Vector3()
          .copy(tanX)
          .multiplyScalar(Math.cos(bAng) * bSpread)
          .addScaledVector(tanY, Math.sin(bAng) * bSpread)
          .addScaledVector(norm, (b === 0 ? 0.024 : 0.012) * sc);

        const bPos = new THREE.Vector3(bItem.px, bItem.py, bItem.pz).add(bOffset);
        const sphere = new THREE.SphereGeometry(bRad, 7, 5);
        sphere.translate(bPos.x, bPos.y, bPos.z);
        berryParts.push(sphere);
      }
    }

    const mergedBerries = mergeAndOptimizeGeometries(berryParts, { computeNormals: true, computeBounds: true });
    if (mergedBerries) {
      result.berryGeo = mergedBerries;
    }
  }

  return result;
}

/**
 * Backward compatibility alias for createBotanicalOakBushGeometry.
 */
export function createBotanicalOakBushGeometry(
  seed = 1,
  variant: 'foliage' | 'flowering' | 'berries' | 'spreading' = 'foliage'
): BotanicalBushGeometries {
  const mini = createMiniatureOakCanopyBush(seed, { variant });
  return {
    foliageGeo: mini.foliageGeo,
    shadowProxyGeo: mini.shadowProxyGeo,
    flowerPetalsGeo: mini.flowerGeo,
    berryGeo: mini.berryGeo,
  };
}



