import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn,
  clamp,
  cos,
  positionLocal,
  positionWorld,
  sin,
  vec3,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  GrassExtraPropKind,
  GrassFieldConfig,
  GrassPresetId,
  GrassVarietyKind,
  TerrainData,
} from '../../types/maker';
import {
  IslandTerrain,
  getTerrainRadius,
  isInsideCarvedCave,
  isInsideMountainCave,
  resolveGrassExtraProps,
  resolveGrassVarieties,
  resolveGrassZoneConfig,
  sampleTerrainHeight,
  terrainHasMainMountainCave,
} from '../../utils/terrain';
import { asIslandFloatUniformNode } from '../island/waterAndMaterials';

function prepGeoForColorMerge(
  src: THREE.BufferGeometry,
  colorHex: string
): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal') {
      g.deleteAttribute(attr);
    }
  }
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const c = new THREE.Color(colorHex);
  const count = g.attributes.position.count;
  const cols = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

function mergeColoredParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false) ?? parts[0];
  for (const p of parts) {
    if (p !== merged) p.dispose();
  }
  return merged;
}

/** Smooth ribbon blade with base-to-tip vertex color gradient */
function createCurvedBladePart(
  height: number,
  width: number,
  arch: number,
  yaw: number,
  ox: number,
  oz: number,
  baseHex: string,
  tipHex: string,
  segs = 3
): THREE.BufferGeometry {
  const baseCol = new THREE.Color(baseHex);
  const tipCol = new THREE.Color(tipHex);
  const tmpCol = new THREE.Color();
  const cosA = Math.cos(yaw);
  const sinA = Math.sin(yaw);
  const sideX = -sinA;
  const sideZ = cosA;

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const halfW = width * (1.0 - Math.pow(t, 1.35) * 0.9);
    const y = t * height;
    const out = Math.pow(t, 1.65) * arch;
    const cx = ox + cosA * out;
    const cz = oz + sinA * out;
    tmpCol.copy(baseCol).lerp(tipCol, t);

    positions.push(cx - sideX * halfW, y, cz - sideZ * halfW);
    positions.push(cx + sideX * halfW, y, cz + sideZ * halfW);
    normals.push(cosA * 0.45, 0.85, sinA * 0.45, cosA * 0.45, 0.85, sinA * 0.45);
    colors.push(tmpCol.r, tmpCol.g, tmpCol.b, tmpCol.r, tmpCol.g, tmpCol.b);
  }
  for (let s = 0; s < segs; s++) {
    const r0 = s * 2;
    const r1 = r0 + 2;
    indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const nonIndexed = geo.toNonIndexed();
  geo.dispose();
  return nonIndexed;
}

/** 1. Weedy Wheat Grass: distinctly uneven yellow-green clumps (thick & thin, tall & short mixed + wheat seed heads) */
function createWeedyWheatClumpGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blades: Array<[number, number, number, number, number, number]> = [
    // [height, width, arch, yaw, ox, oz]
    [0.54, 0.032, 0.24, 0.12, 0.0, 0.0],
    [0.24, 0.014, 0.12, 0.92, 0.06, 0.04],
    [0.64, 0.026, 0.30, 1.68, -0.07, 0.03],
    [0.22, 0.038, 0.11, 2.34, -0.03, -0.07],
    [0.48, 0.016, 0.22, 3.12, 0.08, -0.04],
    [0.70, 0.022, 0.34, 3.88, -0.08, -0.05],
    [0.28, 0.034, 0.16, 4.68, 0.04, 0.08],
    [0.44, 0.015, 0.24, 5.42, -0.04, 0.07],
    [0.36, 0.028, 0.18, 0.55, 0.1, 0.01],
    [0.58, 0.018, 0.28, 2.74, 0.02, -0.09],
  ];
  for (let i = 0; i < blades.length; i++) {
    const [h, w, arch, yaw, ox, oz] = blades[i];
    parts.push(
      createCurvedBladePart(
        h,
        w,
        arch,
        yaw,
        ox,
        oz,
        i % 2 === 0 ? '#6E9A28' : '#85B32B',
        i % 3 === 0 ? '#E8F452' : '#CBE642',
        3
      )
    );
  }
  // 2 subtle yellow-green wild wheat seed ears rising at tips
  for (let e = 0; e < 2; e++) {
    const h = e === 0 ? 0.66 : 0.56;
    const tilt = e === 0 ? 0.16 : -0.18;
    const ear = new THREE.CapsuleGeometry(0.018, 0.09, 3, 5);
    ear.translate(0, h, 0);
    ear.rotateZ(tilt);
    ear.translate(e === 0 ? 0.05 : -0.06, 0, e === 0 ? 0.02 : -0.03);
    parts.push(prepGeoForColorMerge(ear, '#DCE660'));
    ear.dispose();
  }
  return mergeColoredParts(parts);
}

/** 2. Indian Plume Grass: tall slender stalks crowned with soft feathery golden-bronze plumes */
function createIndianPlumeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Basal slender arching leaves
  for (let b = 0; b < 7; b++) {
    const yaw = (b / 7) * Math.PI * 2 + 0.22;
    parts.push(
      createCurvedBladePart(
        0.48 + (b % 3) * 0.09,
        0.018,
        0.26,
        yaw,
        Math.cos(yaw) * 0.04,
        Math.sin(yaw) * 0.04,
        '#558534',
        '#B6CF54',
        3
      )
    );
  }

  // 4 tall graceful culms topped with fuller golden-bronze plumes
  const stalks: Array<[number, number, number, number, number]> = [
    [0.0, 0.0, 1.04, 0.1, 0.08],
    [0.09, -0.06, 0.90, -0.14, 0.1],
    [-0.09, 0.05, 0.96, 0.11, -0.12],
    [0.03, 0.09, 0.82, -0.09, -0.1],
  ];
  for (let s = 0; s < stalks.length; s++) {
    const [ox, oz, h, tx, tz] = stalks[s];
    const stem = new THREE.CylinderGeometry(0.007, 0.012, h * 0.76, 5);
    stem.translate(0, h * 0.38, 0);
    stem.rotateX(tx);
    stem.rotateZ(tz);
    stem.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(stem, '#8DAA48'));
    stem.dispose();

    const plumeSegs: Array<[number, number, number, string]> = [
      [0.72, 0.048, 0.16, '#C89238'],
      [0.83, 0.058, 0.18, '#DFB452'],
      [0.94, 0.044, 0.15, '#F0CF78'],
      [1.03, 0.026, 0.11, '#FAF0AE'],
    ];
    for (let k = 0; k < plumeSegs.length; k++) {
      const [frac, rx, ry, col] = plumeSegs[k];
      const puff = new THREE.SphereGeometry(1.0, 7, 5);
      puff.scale(rx, ry, rx * 0.88);
      puff.translate(0, h * frac, 0);
      puff.rotateX(tx * 1.18);
      puff.rotateZ(tz * 1.18);
      puff.translate(ox, 0, oz);
      parts.push(prepGeoForColorMerge(puff, col));
      puff.dispose();
    }
  }
  return mergeColoredParts(parts);
}

/** 3. Carex Sedge: graceful fountain-arching olive-emerald tuft */
function createCarexSedgeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const count = 12;
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * 2 + (i % 2) * 0.15;
    const h = 0.38 + (i % 3) * 0.1;
    const arch = 0.34 + (i % 3) * 0.1;
    parts.push(
      createCurvedBladePart(
        h,
        0.018,
        arch,
        yaw,
        Math.cos(yaw) * 0.03,
        Math.sin(yaw) * 0.03,
        '#2E6632',
        i % 2 === 0 ? '#7EB54C' : '#5D9844',
        4
      )
    );
  }
  return mergeColoredParts(parts);
}

/** 4. Clover Carpet: wide lush ground mat of rounded 3-leaf shamrock rosettes + bright white clover blooms */
function createCloverCarpetGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rosettes: Array<[number, number, number, number, number]> = [
    // [ox, oz, y, scale, yaw] — dense 0.62m wide shamrock cushion
    [0.0, 0.0, 0.095, 1.15, 0.2],
    [0.16, 0.09, 0.085, 1.05, 1.2],
    [-0.15, 0.10, 0.092, 1.1, 2.3],
    [0.10, -0.15, 0.082, 1.0, 3.6],
    [-0.13, -0.12, 0.088, 1.05, 4.8],
    [0.25, -0.05, 0.072, 0.94, 0.8],
    [-0.24, -0.02, 0.076, 0.98, 2.9],
    [0.04, 0.24, 0.074, 0.95, 4.1],
    [-0.03, -0.24, 0.070, 0.92, 5.4],
    [0.21, 0.19, 0.068, 0.9, 1.8],
    [-0.20, 0.18, 0.070, 0.92, 3.3],
    [0.20, -0.18, 0.066, 0.88, 0.5],
    [-0.21, -0.17, 0.068, 0.9, 4.4],
  ];

  const leafGreens = ['#268B35', '#34A242', '#1F7A2E', '#42B44C'];

  for (let r = 0; r < rosettes.length; r++) {
    const [ox, oz, y, sc, baseYaw] = rosettes[r];
    for (let l = 0; l < 3; l++) {
      const ang = baseYaw + (l * Math.PI * 2) / 3;
      const leaflet = new THREE.CircleGeometry(0.056 * sc, 7);
      leaflet.scale(1.0, 0.88, 1.0);
      leaflet.rotateX(-Math.PI * 0.45);
      leaflet.translate(0, 0, 0.046 * sc);
      leaflet.rotateY(ang);
      leaflet.translate(ox, y, oz);
      parts.push(prepGeoForColorMerge(leaflet, leafGreens[(r + l) % leafGreens.length]));
      leaflet.dispose();
    }
  }

  // 4 bright white & blush-white clover pom-pom flower heads standing slightly proud so clover reads unmistakably!
  const blooms: Array<[number, number, number, string]> = [
    [0.05, 0.04, 0.17, '#FFFFFF'],
    [-0.12, -0.06, 0.155, '#FDF4F8'],
    [0.15, -0.10, 0.145, '#FFFFFF'],
    [-0.07, 0.15, 0.16, '#F7FDE8'],
  ];
  for (const [bx, bz, by, hex] of blooms) {
    const bStem = new THREE.CylinderGeometry(0.005, 0.006, by, 4);
    bStem.translate(bx, by * 0.5, bz);
    parts.push(prepGeoForColorMerge(bStem, '#328238'));
    bStem.dispose();

    const puff = new THREE.SphereGeometry(0.038, 8, 5);
    puff.scale(1.0, 0.84, 1.0);
    puff.translate(bx, by, bz);
    parts.push(prepGeoForColorMerge(puff, hex));
    puff.dispose();
  }

  return mergeColoredParts(parts);
}

/**
 * 5. Smooth Moss Clumps: plush, smooth, semi-squashed multi-lobe dome pillows in intermixed green hues.
 * Zero angular facets, velvety rounded silhouettes, lightweight via GPU instancing.
 */
function createSmoothMossClumpGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cushions: Array<{
    ox: number;
    oz: number;
    rx: number;
    ry: number;
    rz: number;
    hex: string;
    seed: number;
  }> = [
    { ox: 0.0, oz: 0.0, rx: 0.34, ry: 0.18, rz: 0.32, hex: '#4B8E32', seed: 1.1 },
    { ox: 0.25, oz: 0.10, rx: 0.25, ry: 0.135, rz: 0.23, hex: '#71B13B', seed: 2.3 },
    { ox: -0.23, oz: 0.12, rx: 0.24, ry: 0.145, rz: 0.26, hex: '#34702B', seed: 3.7 },
    { ox: -0.12, oz: -0.22, rx: 0.26, ry: 0.125, rz: 0.22, hex: '#5DA136', seed: 5.1 },
    { ox: 0.19, oz: -0.18, rx: 0.21, ry: 0.11, rz: 0.21, hex: '#88C241', seed: 6.4 },
    { ox: 0.03, oz: 0.24, rx: 0.19, ry: 0.105, rz: 0.18, hex: '#407D2E', seed: 7.9 },
  ];

  for (const c of cushions) {
    // 14 radial x 8 vertical smooth dome pillow — silky organic silhouette, never blocky
    const dome = new THREE.SphereGeometry(1.0, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const pos = dome.attributes.position as THREE.BufferAttribute;
    const baseCol = new THREE.Color(c.hex);
    const crownCol = baseCol.clone().offsetHSL(0.018, 0.08, 0.11);
    const skirtCol = baseCol.clone().multiplyScalar(0.68);
    const tmpCol = new THREE.Color();
    const cols = new Float32Array(pos.count * 3);

    for (let v = 0; v < pos.count; v++) {
      const vx = pos.getX(v);
      const vy = pos.getY(v);
      const vz = pos.getZ(v);
      const ripple =
        1.0 +
        Math.sin(vx * 3.1 + c.seed) * 0.07 +
        Math.cos(vz * 2.9 - c.seed * 0.7) * 0.065;
      const finalY = (vy - 0.13) * c.ry * ripple;
      pos.setXYZ(v, c.ox + vx * c.rx * ripple, finalY, c.oz + vz * c.rz * ripple);
      const hBlend = THREE.MathUtils.clamp((vy + 0.08) * 0.95, 0, 1);
      tmpCol.copy(skirtCol).lerp(crownCol, hBlend);
      cols[v * 3] = tmpCol.r;
      cols[v * 3 + 1] = tmpCol.g;
      cols[v * 3 + 2] = tmpCol.b;
    }

    dome.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    dome.computeVertexNormals();
    const nonIdx = dome.toNonIndexed();
    for (const attr of Object.keys(nonIdx.attributes)) {
      if (attr !== 'position' && attr !== 'normal' && attr !== 'color') {
        nonIdx.deleteAttribute(attr);
      }
    }
    parts.push(nonIdx);
    dome.dispose();
  }

  return mergeColoredParts(parts);
}

/** 6a. Dandelions: cheerful sunny golden-yellow multi-bloom clusters standing proudly above turf */
function createDandelionYellowGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 5; b++) {
    const yaw = (b / 5) * Math.PI * 2 + 0.3;
    parts.push(createCurvedBladePart(0.14, 0.028, 0.15, yaw, 0, 0, '#2C6C2B', '#549A3A', 2));
  }

  const flowers: Array<[number, number, number, number, number]> = [
    [0.0, 0.0, 0.36, 0.08, 0.06],
    [0.11, 0.07, 0.30, -0.14, 0.11],
    [-0.10, -0.06, 0.33, 0.11, -0.13],
    [0.06, -0.11, 0.27, -0.1, -0.09],
  ];
  for (const [ox, oz, h, tx, tz] of flowers) {
    const stem = new THREE.CylinderGeometry(0.007, 0.01, h, 5);
    stem.translate(0, h * 0.5, 0);
    stem.rotateX(tx);
    stem.rotateZ(tz);
    stem.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(stem, '#4B8E38'));
    stem.dispose();

    const outerDisc = new THREE.CylinderGeometry(0.076, 0.044, 0.028, 10);
    outerDisc.translate(0, h, 0);
    outerDisc.rotateX(tx);
    outerDisc.rotateZ(tz);
    outerDisc.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(outerDisc, '#FACC15'));
    outerDisc.dispose();

    const crown = new THREE.SphereGeometry(0.064, 9, 5);
    crown.scale(1.0, 0.52, 1.0);
    crown.translate(0, h + 0.016, 0);
    crown.rotateX(tx);
    crown.rotateZ(tz);
    crown.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(crown, '#FEF08A'));
    crown.dispose();
  }
  return mergeColoredParts(parts);
}

/** 6b. Dandelion Seed Puffballs (fluffy white blowballs) */
function createDandelionPuffGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const puffs: Array<[number, number, number, number, number]> = [
    [0.0, 0.0, 0.42, 0.07, -0.06],
    [-0.09, 0.07, 0.34, -0.11, 0.09],
    [0.08, -0.06, 0.37, 0.09, 0.08],
  ];
  for (const [ox, oz, h, tx, tz] of puffs) {
    const stem = new THREE.CylinderGeometry(0.006, 0.009, h, 5);
    stem.translate(0, h * 0.5, 0);
    stem.rotateX(tx);
    stem.rotateZ(tz);
    stem.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(stem, '#5D9842'));
    stem.dispose();

    const puff = new THREE.SphereGeometry(0.068, 10, 7);
    puff.translate(0, h + 0.018, 0);
    puff.rotateX(tx);
    puff.rotateZ(tz);
    puff.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(puff, '#FFFFFF'));
    puff.dispose();
  }
  return mergeColoredParts(parts);
}

/** Extra: Daisies & Wildflowers (prominent 5-stem cheerful daisy clusters) */
function createMeadowWildflowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blooms: Array<[number, number, number, number, number]> = [
    [0.0, 0.0, 0.36, 0.08, 0.05],
    [0.13, 0.08, 0.30, -0.15, 0.09],
    [-0.12, 0.07, 0.33, 0.13, -0.10],
    [0.07, -0.12, 0.28, -0.09, -0.12],
    [-0.08, -0.11, 0.31, 0.10, 0.11],
  ];
  for (const [ox, oz, h, tz, tx] of blooms) {
    const stem = new THREE.CylinderGeometry(0.007, 0.01, h, 4);
    stem.translate(0, h * 0.5, 0);
    stem.rotateX(tx);
    stem.rotateZ(tz);
    stem.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(stem, '#3E8A36'));
    stem.dispose();

    const hx = ox - Math.sin(tz) * h;
    const hz = oz + Math.sin(tx) * h;
    for (let p = 0; p < 7; p++) {
      const a = (p / 7) * Math.PI * 2;
      const pet = new THREE.CircleGeometry(0.042, 6);
      pet.scale(1.0, 1.45, 1.0);
      pet.rotateX(-Math.PI * 0.46);
      pet.translate(0, 0, 0.046);
      pet.rotateY(a);
      pet.translate(hx, h, hz);
      parts.push(prepGeoForColorMerge(pet, '#FFFFFF'));
      pet.dispose();
    }
    const center = new THREE.SphereGeometry(0.032, 7, 5);
    center.scale(1, 0.62, 1);
    center.translate(hx, h + 0.012, hz);
    parts.push(prepGeoForColorMerge(center, '#FACC15'));
    center.dispose();
  }
  return mergeColoredParts(parts);
}

/** Extra: Woodland Ferns (wide lush 10-frond arching forest fern rosette) */
function createWoodlandFernGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const frondCount = 10;
  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.16;
    const h = 0.44 + (i % 2) * 0.14;
    const arch = 0.52 + (i % 2) * 0.14;
    parts.push(
      createCurvedBladePart(
        h,
        0.105,
        arch,
        yaw,
        Math.cos(yaw) * 0.03,
        Math.sin(yaw) * 0.03,
        '#1F5724',
        i % 2 === 0 ? '#5AA840' : '#408A34',
        4
      )
    );
  }
  return mergeColoredParts(parts);
}

/** Extra: Woodland Mushroom Cluster (smooth curved stems + bright spotted caps) */
function createMushroomClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const shrooms: Array<[number, number, number, number, string, boolean]> = [
    [0.0, 0.0, 0.25, 0.145, '#E0352B', true],
    [0.17, 0.09, 0.17, 0.098, '#EA4838', true],
    [-0.14, -0.08, 0.14, 0.082, '#E09242', false],
  ];
  for (const [ox, oz, h, capR, capHex, spots] of shrooms) {
    const stem = new THREE.CylinderGeometry(capR * 0.24, capR * 0.34, h, 8);
    stem.translate(ox, h * 0.5, oz);
    parts.push(prepGeoForColorMerge(stem, '#F7EED8'));
    stem.dispose();

    const cap = new THREE.SphereGeometry(capR, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
    cap.scale(1.0, 0.68, 1.0);
    cap.translate(ox, h * 0.86, oz);
    parts.push(prepGeoForColorMerge(cap, capHex));
    cap.dispose();

    const gill = new THREE.CircleGeometry(capR * 0.96, 10);
    gill.rotateX(Math.PI / 2);
    gill.translate(ox, h * 0.87, oz);
    parts.push(prepGeoForColorMerge(gill, '#EFE0BE'));
    gill.dispose();

    if (spots) {
      for (let s = 0; s < 5; s++) {
        const a = (s / 5) * Math.PI * 2 + 0.5;
        const dot = new THREE.SphereGeometry(capR * 0.17, 6, 4);
        dot.scale(1, 0.45, 1);
        dot.translate(
          ox + Math.cos(a) * capR * 0.52,
          h * 0.86 + capR * 0.54,
          oz + Math.sin(a) * capR * 0.52
        );
        parts.push(prepGeoForColorMerge(dot, '#FFFFFF'));
        dot.dispose();
      }
    }
  }
  return mergeColoredParts(parts);
}

/** Extra: Tall Reeds */
function createTallReedsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const yaw = (i / 9) * Math.PI * 2 + 0.2;
    parts.push(
      createCurvedBladePart(
        0.92 + (i % 3) * 0.18,
        0.026,
        0.24,
        yaw,
        Math.cos(yaw) * 0.06,
        Math.sin(yaw) * 0.06,
        '#366430',
        '#86AE4A',
        4
      )
    );
  }
  return mergeColoredParts(parts);
}

/** Extra: Cattails */
function createGrassCattailsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stalks: Array<[number, number, number, number]> = [
    [0, 0, 1.05, 0.07],
    [0.11, 0.08, 0.88, -0.09],
    [-0.1, 0.06, 0.96, 0.1],
  ];
  for (const [ox, oz, h, tilt] of stalks) {
    const stem = new THREE.CylinderGeometry(0.011, 0.018, h, 5);
    stem.translate(0, h * 0.5, 0);
    stem.rotateZ(tilt);
    stem.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(stem, '#447A38'));
    stem.dispose();

    const head = new THREE.CapsuleGeometry(0.032, 0.17, 4, 6);
    head.translate(0, h * 0.84, 0);
    head.rotateZ(tilt);
    head.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(head, '#522F19'));
    head.dispose();
  }
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * Math.PI * 2 + 0.4;
    parts.push(
      createCurvedBladePart(0.76 + (i % 2) * 0.16, 0.024, 0.2, yaw, 0, 0, '#3B6D34', '#699B44', 3)
    );
  }
  return mergeColoredParts(parts);
}

/** Extra: Smooth Field Rocks & Pebbles */
function createSmoothFieldStoneGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stones: Array<[number, number, number, number, number, string]> = [
    [0.0, 0.0, 0.24, 0.14, 0.2, '#828680'],
    [0.2, 0.1, 0.12, 0.075, 0.11, '#757A71'],
    [-0.15, 0.12, 0.095, 0.06, 0.085, '#8F9187'],
  ];
  for (let s = 0; s < stones.length; s++) {
    const [ox, oz, rx, ry, rz, hex] = stones[s];
    const rock = new THREE.IcosahedronGeometry(1.0, 2);
    const pos = rock.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const vx = pos.getX(v);
      const vy = pos.getY(v);
      const vz = pos.getZ(v);
      const n = 1.0 + Math.sin(vx * 3.0 + s) * 0.1 + Math.cos(vz * 2.8 - s) * 0.08;
      pos.setXYZ(v, ox + vx * rx * n, (vy * 0.8 + 0.12) * ry * n, oz + vz * rz * n);
    }
    rock.computeVertexNormals();
    parts.push(prepGeoForColorMerge(rock, hex));
    rock.dispose();
  }
  return mergeColoredParts(parts);
}

/** Extra: Fallen Leaves & Woodland Twigs */
function createTwigsAndLeavesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const twig1 = new THREE.CylinderGeometry(0.012, 0.018, 0.46, 5);
  twig1.rotateZ(Math.PI / 2 - 0.06);
  twig1.rotateY(0.4);
  twig1.translate(0.0, 0.028, 0.0);
  parts.push(prepGeoForColorMerge(twig1, '#6E4C32'));
  twig1.dispose();

  const twig2 = new THREE.CylinderGeometry(0.009, 0.013, 0.30, 5);
  twig2.rotateZ(Math.PI / 2 + 0.08);
  twig2.rotateY(-0.85);
  twig2.translate(0.12, 0.022, 0.1);
  parts.push(prepGeoForColorMerge(twig2, '#5E3F29'));
  twig2.dispose();

  const leafCols = ['#C47028', '#D89232', '#A65222', '#E0AE40', '#966E32'];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const rad = 0.08 + (i % 3) * 0.11;
    const leaf = new THREE.CircleGeometry(0.068, 6);
    leaf.scale(1.3, 0.72, 1.0);
    leaf.rotateX(-Math.PI / 2 + 0.1);
    leaf.rotateY(a * 1.7);
    leaf.translate(Math.cos(a) * rad, 0.02 + (i % 2) * 0.008, Math.sin(a) * rad);
    parts.push(prepGeoForColorMerge(leaf, leafCols[i % leafCols.length]));
    leaf.dispose();
  }
  return mergeColoredParts(parts);
}

/** Extra: Woodland Berry Tufts */
function createBerryTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const yaw = (i / 7) * Math.PI * 2;
    parts.push(
      createCurvedBladePart(0.28 + (i % 2) * 0.06, 0.055, 0.24, yaw, 0, 0, '#285C2A', '#448B3B', 3)
    );
  }
  const berries: Array<[number, number, number]> = [
    [0.06, 0.04, 0.2],
    [-0.07, 0.06, 0.18],
    [0.02, -0.08, 0.22],
    [-0.05, -0.05, 0.17],
    [0.1, -0.02, 0.16],
  ];
  for (let b = 0; b < berries.length; b++) {
    const [bx, bz, by] = berries[b];
    const orb = new THREE.SphereGeometry(0.032, 7, 5);
    orb.translate(bx, by, bz);
    parts.push(prepGeoForColorMerge(orb, b % 2 === 0 ? '#DC2626' : '#E11D48'));
    orb.dispose();
  }
  return mergeColoredParts(parts);
}

/** Fast deterministic spatial hash in [0, 1) */
function hash2(x: number, z: number, salt: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth organic patch field in [0, 1] so moss, clover, weeds & flowers cluster naturally */
function organicPatch(x: number, z: number, freq: number, salt: number): number {
  const v =
    Math.sin(x * freq + salt * 1.7) * Math.cos(z * freq * 0.92 - salt * 1.1) * 0.55 +
    Math.sin((x + z) * freq * 1.73 + salt * 2.9) * 0.3 +
    Math.cos((x - z) * freq * 0.48 + salt * 0.6) * 0.15;
  return THREE.MathUtils.clamp(v * 0.5 + 0.5, 0, 1);
}

interface GrassSpot {
  x: number;
  y: number;
  z: number;
  code: number;
}

interface InstanceTransform {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
  col: string;
}

type FloraBucketKey =
  | 'weedy'
  | 'indianGrass'
  | 'carex'
  | 'clover'
  | 'moss'
  | 'dandelions'
  | 'dandelionPuffs'
  | 'wildflowers'
  | 'ferns'
  | 'mushrooms'
  | 'reeds'
  | 'cattails'
  | 'rocks'
  | 'twigsLeaves'
  | 'berryTufts';

/**
 * Builds all GPU-instanced specialty grass varieties & dropdown extra flora/props,
 * partitioned strictly per painted Grass Preset strip so painting Pristine Lawn, Wildflower Meadow,
 * Forest Floor, Golden Prairie, Clover Glade, and Marsh & Reeds side by side shows dramatic variety!
 */
export function buildGrassEcosystemPropsGroup(
  terrain: TerrainData,
  grassCfg: GrassFieldConfig,
  timeUniform: { value: number }
): THREE.Group | null {
  if (!grassCfg.enabled || grassCfg.quality === 'off') return null;

  const worldRadius = getTerrainRadius(terrain);
  const size = terrain.size;
  const width = size + 1;
  const step = (2 * worldRadius) / size;
  const cellArea = step * step;
  const waterLevel = IslandTerrain.waterLevel;
  const hasMainCave = terrainHasMainMountainCave(terrain);
  const caves = terrain.caves ?? [];
  const waterBodies = terrain.waterBodies ?? [];
  const presetGrid = terrain.grassPresetGrid;
  const hasPresetGrid = Boolean(presetGrid && presetGrid.length === width * width);

  // Quality tier multiplier
  const tierMul =
    grassCfg.quality === 'ultra'
      ? 1.35
      : grassCfg.quality === 'dense'
      ? 1.12
      : grassCfg.quality === 'lush'
      ? 0.88
      : 0.58;

  // Partition eligible grass cells by their painted preset code (0 = default/active preset, 1..7 = painted strip)
  const spotsByCode = new Map<number, GrassSpot[]>();

  for (let r = 2; r < size - 2; r++) {
    const rowOff = r * width;
    for (let c = 2; c < size - 2; c++) {
      const idx = rowOff + c;
      const layer = terrain.layers[idx] ?? 0;
      if (layer !== 0 && layer !== 4 && layer !== 9) continue;

      const code = hasPresetGrid ? (presetGrid![idx] ?? 0) : 0;
      // On very large grids, thin out unpainted default cells slightly while keeping painted strips at 100% full resolution
      if (code === 0 && size > 96 && ((r & 1) === 1 || (c & 1) === 1)) continue;

      const wx = -worldRadius + c * step;
      const wz = -worldRadius + r * step;
      const h = terrain.heights[idx];
      if (h < waterLevel + 0.34 || h > 27.5) continue;

      // Slope check
      const hL = terrain.heights[rowOff + c - 1];
      const hR = terrain.heights[rowOff + c + 1];
      const hD = terrain.heights[(r - 1) * width + c];
      const hU = terrain.heights[(r + 1) * width + c];
      const nx = hL - hR;
      const nyRaw = 2.0 * step;
      const nz = hD - hU;
      const ny = nyRaw / (Math.hypot(nx, nyRaw, nz) || 1);
      if (ny < 0.72) continue;

      // Avoid bleeding onto painted dirt roads
      const lN = terrain.layers[(r - 1) * width + c] ?? 0;
      const lS = terrain.layers[(r + 1) * width + c] ?? 0;
      const lW = terrain.layers[rowOff + c - 1] ?? 0;
      const lE = terrain.layers[rowOff + c + 1] ?? 0;
      if (
        lN === 6 || lN === 8 || lS === 6 || lS === 8 ||
        lW === 6 || lW === 8 || lE === 6 || lE === 8
      ) {
        continue;
      }

      // Skip caves
      if (hasMainCave && isInsideMountainCave(wx, wz)) continue;
      if (caves.length > 0 && isInsideCarvedCave(terrain, wx, wz, 0.35).inside) continue;

      // Skip submerged inside elevated water bodies
      let wet = false;
      for (let wi = 0; wi < waterBodies.length; wi++) {
        const wb = waterBodies[wi];
        const wy = waterLevel + Math.max(0, wb.waterLevelOffset ?? 0);
        if (h < wy + 0.25) {
          if (wb.points && wb.points.length >= 2) {
            const hw = Math.max(2.0, (wb.width || 4.2) * 0.55);
            for (let pi = 0; pi < wb.points.length; pi++) {
              const dx = wx - wb.points[pi][0];
              const dz = wz - wb.points[pi][1];
              if (dx * dx + dz * dz < hw * hw) {
                wet = true;
                break;
              }
            }
          } else {
            const rx = Math.max(2.0, wb.radiusX || 5);
            const rz = Math.max(2.0, wb.radiusZ || 5);
            const dx = (wx - wb.center[0]) / rx;
            const dz = (wz - wb.center[1]) / rz;
            if (dx * dx + dz * dz < 1.05) wet = true;
          }
        }
        if (wet) break;
      }
      if (wet) continue;

      let arr = spotsByCode.get(code);
      if (!arr) {
        arr = [];
        spotsByCode.set(code, arr);
      }
      arr.push({ x: wx, y: h, z: wz, code });
    }
  }

  if (spotsByCode.size === 0) return null;

  // Verify sub-scattered coordinates stay inside the exact same grass preset strip
  const pointMatchesCode = (px: number, pz: number, expectedCode: number): boolean => {
    const col = Math.round(((px + worldRadius) / (2 * worldRadius)) * size);
    const row = Math.round(((pz + worldRadius) / (2 * worldRadius)) * size);
    if (col < 1 || col >= size || row < 1 || row >= size) return false;
    const idx = row * width + col;
    const l = terrain.layers[idx] ?? 0;
    if (l !== 0 && l !== 4 && l !== 9) return false;
    if (hasPresetGrid) {
      const c = presetGrid![idx] ?? 0;
      if (c !== expectedCode) return false;
    }
    return true;
  };

  const buckets: Record<FloraBucketKey, InstanceTransform[]> = {
    weedy: [],
    indianGrass: [],
    carex: [],
    clover: [],
    moss: [],
    dandelions: [],
    dandelionPuffs: [],
    wildflowers: [],
    ferns: [],
    mushrooms: [],
    reeds: [],
    cattails: [],
    rocks: [],
    twigsLeaves: [],
    berryTufts: [],
  };

  /**
   * Area-aware sub-cell scatterer: guarantees small painted strips (e.g. 10m x 30m) get dense,
   * unmistakable coverage of clover, daisies, dandelions, moss pillows, weeds & plumes while
   * staying fast and capped on massive full-island fields!
   */
  const scatterInPreset = (
    targetArr: InstanceTransform[],
    spots: GrassSpot[],
    expectedCode: number,
    density: number,
    perSqM: number,
    maxForBucket: number,
    salt: number,
    patchFreq: number,
    patchStrength: number,
    palette: string[],
    scaleBuilder: (r1: number, r2: number) => [number, number, number],
    yOffset = -0.015
  ) => {
    if (spots.length === 0 || density <= 0.02) return;
    const totalArea = spots.length * cellArea;
    const desiredTotal = Math.min(
      maxForBucket,
      Math.max(18, Math.round(totalArea * perSqM * density * tierMul))
    );
    const avgPerSpot = desiredTotal / spots.length;

    let added = 0;
    if (avgPerSpot >= 1.0) {
      // High local density (e.g. painted strips): place multiple organically jittered instances inside each grid cell!
      const subCount = Math.min(18, Math.max(1, Math.ceil(avgPerSpot * 1.25)));
      const keepProb = Math.min(1.0, avgPerSpot / subCount);
      for (let i = 0; i < spots.length && added < desiredTotal; i++) {
        const sp = spots[i];
        const patchVal = organicPatch(sp.x, sp.z, patchFreq, salt);
        const localMult = THREE.MathUtils.lerp(1.0, 0.38 + patchVal * 1.15, patchStrength);
        for (let k = 0; k < subCount && added < desiredTotal; k++) {
          const kSalt = salt + k * 19.37;
          if (hash2(sp.x, sp.z, kSalt + 0.7) > keepProb * localMult) continue;
          const jx = (hash2(sp.x, sp.z, kSalt + 2.3) - 0.5) * step * 0.96;
          const jz = (hash2(sp.x, sp.z, kSalt + 4.1) - 0.5) * step * 0.96;
          const px = sp.x + jx;
          const pz = sp.z + jz;
          if (!pointMatchesCode(px, pz, expectedCode)) continue;
          const py = sampleTerrainHeight(terrain, px, pz) + yOffset;
          if (py < waterLevel + 0.25) continue;

          const r1 = hash2(px, pz, kSalt + 6.1);
          const r2 = hash2(px, pz, kSalt + 7.9);
          const ry = hash2(px, pz, kSalt + 9.7) * Math.PI * 2;
          const [sx, sy, sz] = scaleBuilder(r1, r2);
          const colIdx = Math.floor(hash2(px, pz, kSalt + 11.3) * palette.length) % palette.length;
          targetArr.push({ x: px, y: py, z: pz, sx, sy, sz, ry, col: palette[colIdx] });
          added++;
        }
      }
    } else {
      // Broad island coverage: evenly distribute across all spots up to cap
      const keepProb = Math.min(1.0, avgPerSpot * 1.35);
      for (let i = 0; i < spots.length && added < desiredTotal; i++) {
        const sp = spots[i];
        const patchVal = organicPatch(sp.x, sp.z, patchFreq, salt);
        const localMult = THREE.MathUtils.lerp(1.0, 0.35 + patchVal * 1.25, patchStrength);
        if (hash2(sp.x, sp.z, salt + 1.1) > keepProb * localMult) continue;
        const jx = (hash2(sp.x, sp.z, salt + 2.7) - 0.5) * step * 0.92;
        const jz = (hash2(sp.x, sp.z, salt + 4.3) - 0.5) * step * 0.92;
        const px = sp.x + jx;
        const pz = sp.z + jz;
        if (!pointMatchesCode(px, pz, expectedCode)) continue;
        const py = sampleTerrainHeight(terrain, px, pz) + yOffset;
        if (py < waterLevel + 0.25) continue;

        const r1 = hash2(px, pz, salt + 6.1);
        const r2 = hash2(px, pz, salt + 7.9);
        const ry = hash2(px, pz, salt + 9.7) * Math.PI * 2;
        const [sx, sy, sz] = scaleBuilder(r1, r2);
        const colIdx = Math.floor(hash2(px, pz, salt + 11.3) * palette.length) % palette.length;
        targetArr.push({ x: px, y: py, z: pz, sx, sy, sz, ry, col: palette[colIdx] });
        added++;
      }
    }
  };

  // Populate flora for EVERY active preset strip independently!
  const activePresetCount = Math.max(1, spotsByCode.size);
  const perPresetCapScale = activePresetCount > 1 ? Math.max(0.45, 1.35 / activePresetCount) : 1.0;

  for (const [code, spots] of spotsByCode.entries()) {
    const cfg = resolveGrassZoneConfig(code, grassCfg);
    if (!cfg.enabled || cfg.quality === 'off') continue;

    const varieties = resolveGrassVarieties(cfg);
    const extras = resolveGrassExtraProps(cfg);

    const activeVar = new Map<GrassVarietyKind, number>();
    for (const v of varieties) {
      if (v.kind === 'normal') continue;
      if (v.enabled && v.density > 0.02) {
        activeVar.set(v.kind, THREE.MathUtils.clamp(v.density, 0.05, 1.5));
      }
    }

    const activeEx = new Map<GrassExtraPropKind, number>();
    for (const ex of extras) {
      if (ex.enabled && ex.density > 0.02) {
        const prev = activeEx.get(ex.kind) ?? 0;
        activeEx.set(ex.kind, Math.min(1.5, prev + THREE.MathUtils.clamp(ex.density, 0.05, 1.5)));
      }
    }

    if (activeVar.size === 0 && activeEx.size === 0) continue;

    const heightRatio = THREE.MathUtils.clamp((cfg.bladeHeight ?? 0.26) / 0.28, 0.68, 1.65);

    // 1. Weedy Wheat Grass
    const weedyD = activeVar.get('weedy');
    if (weedyD) {
      scatterInPreset(
        buckets.weedy,
        spots,
        code,
        weedyD,
        0.95,
        Math.round(3200 * perPresetCapScale),
        11 + code * 3,
        0.12,
        0.45,
        ['#F5FFCA', '#E9FA9E', '#FFFFFF', '#DDF58C'],
        (r1, r2) => {
          const w = 0.85 + r1 * 0.65;
          const h = (0.78 + r2 * 0.68) * Math.pow(heightRatio, 0.42);
          return [w, h, w];
        }
      );
    }

    // 2. Indian Plume Grass
    const indianD = activeVar.get('indianGrass');
    if (indianD) {
      scatterInPreset(
        buckets.indianGrass,
        spots,
        code,
        indianD,
        0.58,
        Math.round(2100 * perPresetCapScale),
        23 + code * 3,
        0.1,
        0.52,
        ['#FFFDF0', '#FBF0D4', '#FFF5D6', '#F0E0B8'],
        (r1, r2) => {
          const w = 0.88 + r1 * 0.45;
          const h = (0.85 + r2 * 0.48) * Math.pow(heightRatio, 0.35);
          return [w, h, w];
        }
      );
    }

    // 3. Carex Sedge
    const carexD = activeVar.get('carex');
    if (carexD) {
      scatterInPreset(
        buckets.carex,
        spots,
        code,
        carexD,
        0.85,
        Math.round(2800 * perPresetCapScale),
        37 + code * 3,
        0.11,
        0.42,
        ['#EEFFE2', '#DCF5CA', '#F6FFEC', '#CEE8BC'],
        (r1, r2) => {
          const w = 0.88 + r1 * 0.55;
          const h = (0.82 + r2 * 0.48) * Math.pow(heightRatio, 0.42);
          return [w, h, w];
        }
      );
    }

    // 4. Clover Carpet (major ground-covering shamrock mat!)
    const cloverD = activeVar.get('clover');
    if (cloverD) {
      scatterInPreset(
        buckets.clover,
        spots,
        code,
        cloverD,
        1.85,
        Math.round(4800 * perPresetCapScale),
        51 + code * 3,
        0.12,
        0.35,
        ['#FFFFFF', '#F0FFE8', '#E4FAD8', '#F6FFED'],
        (r1, r2) => {
          const w = 0.95 + r1 * 0.72;
          const h = 0.9 + r2 * 0.45;
          return [w, h, w];
        },
        -0.006
      );
    }

    // 5. Smooth Moss Clumps (velvety semi-squashed multi-green cushions!)
    const mossD = activeVar.get('moss');
    if (mossD) {
      scatterInPreset(
        buckets.moss,
        spots,
        code,
        mossD,
        1.05,
        Math.round(3200 * perPresetCapScale),
        67 + code * 3,
        0.13,
        0.55,
        ['#EAFFD4', '#D4F6BC', '#F5FFC8', '#CBE8B0', '#E2F8C4'],
        (r1, r2) => {
          const w = 0.85 + r1 * 0.92;
          const h = 0.78 + r2 * 0.58;
          return [w, h, w * (0.86 + r2 * 0.28)];
        },
        -0.012
      );
    }

    // 6. Dandelions (sunny golden blooms + fluffy white seed puffs)
    const dandD = activeVar.get('dandelions');
    if (dandD) {
      scatterInPreset(
        buckets.dandelions,
        spots,
        code,
        dandD,
        0.95,
        Math.round(3000 * perPresetCapScale),
        83 + code * 3,
        0.12,
        0.4,
        ['#FFFFFF', '#FFFBE0', '#FFF6CC'],
        (r1, r2) => {
          const s = 0.88 + r1 * 0.48;
          return [s, s * (0.85 + r2 * 0.42), s];
        }
      );
      scatterInPreset(
        buckets.dandelionPuffs,
        spots,
        code,
        dandD * 0.38,
        0.36,
        Math.round(1200 * perPresetCapScale),
        89 + code * 3,
        0.12,
        0.45,
        ['#FFFFFF', '#F8FAFC'],
        (r1, r2) => {
          const s = 0.88 + r1 * 0.42;
          return [s, s * (0.88 + r2 * 0.38), s];
        }
      );
    }

    // --- Dropdown Extra Plants & Props ---

    const wfD = activeEx.get('wildflowers');
    if (wfD) {
      scatterInPreset(
        buckets.wildflowers,
        spots,
        code,
        wfD,
        1.1,
        Math.round(3200 * perPresetCapScale),
        103 + code * 3,
        0.12,
        0.38,
        // Pure daisy whites + cheerful meadow pastels
        ['#FFFFFF', '#FFFFFF', '#FEF08A', '#F9A8D4', '#C4B5FD', '#93C5FD'],
        (r1, r2) => {
          const s = 0.92 + r1 * 0.52;
          return [s, s * (0.88 + r2 * 0.4), s];
        }
      );
    }

    const fernD = activeEx.get('ferns');
    if (fernD) {
      scatterInPreset(
        buckets.ferns,
        spots,
        code,
        fernD,
        0.58,
        Math.round(1900 * perPresetCapScale),
        119 + code * 3,
        0.11,
        0.48,
        ['#E8FFE0', '#D7F5CD', '#F0FFE8', '#C6E8BC'],
        (r1, r2) => {
          const s = 0.88 + r1 * 0.68;
          return [s, s * (0.88 + r2 * 0.35), s];
        }
      );
    }

    const mushD = activeEx.get('mushrooms');
    if (mushD) {
      scatterInPreset(
        buckets.mushrooms,
        spots,
        code,
        mushD,
        0.42,
        Math.round(1450 * perPresetCapScale),
        131 + code * 3,
        0.13,
        0.58,
        ['#FFFFFF', '#FFF5EB', '#FCEAD6', '#FFEFE8'],
        (r1, r2) => {
          const s = 0.85 + r1 * 0.62;
          return [s, s * (0.85 + r2 * 0.4), s];
        },
        -0.01
      );
    }

    const reedD = activeEx.get('reeds');
    if (reedD) {
      scatterInPreset(
        buckets.reeds,
        spots,
        code,
        reedD,
        0.68,
        Math.round(2100 * perPresetCapScale),
        149 + code * 3,
        0.1,
        0.45,
        ['#F2FFDF', '#E1F0C8', '#FAF7D4'],
        (r1, r2) => {
          const w = 0.85 + r1 * 0.5;
          const h = 0.85 + r2 * 0.52;
          return [w, h, w];
        }
      );
    }

    const catD = activeEx.get('cattails');
    if (catD) {
      scatterInPreset(
        buckets.cattails,
        spots,
        code,
        catD,
        0.46,
        Math.round(1400 * perPresetCapScale),
        163 + code * 3,
        0.1,
        0.5,
        ['#FFFFFF', '#F5FBE8'],
        (r1, r2) => {
          const w = 0.85 + r1 * 0.42;
          const h = 0.86 + r2 * 0.45;
          return [w, h, w];
        }
      );
    }

    const rockD = activeEx.get('rocks');
    if (rockD) {
      scatterInPreset(
        buckets.rocks,
        spots,
        code,
        rockD,
        0.38,
        Math.round(1250 * perPresetCapScale),
        179 + code * 3,
        0.12,
        0.52,
        ['#D6DBD2', '#C5CBBF', '#E2E4DB', '#B8BFB3'],
        (r1, r2) => {
          const s = 0.68 + r1 * 0.92;
          return [s, s * (0.68 + r2 * 0.45), s * (0.82 + r2 * 0.32)];
        },
        -0.025
      );
    }

    const twigsD = activeEx.get('twigsLeaves');
    if (twigsD) {
      scatterInPreset(
        buckets.twigsLeaves,
        spots,
        code,
        twigsD,
        0.85,
        Math.round(2400 * perPresetCapScale),
        193 + code * 3,
        0.12,
        0.45,
        ['#FFFFFF', '#F7EAD8', '#F0DFC8'],
        (r1, r2) => {
          const s = 0.85 + r1 * 0.78;
          return [s, 0.88 + r2 * 0.3, s];
        },
        0.008
      );
    }

    const berryD = activeEx.get('berryTufts');
    if (berryD) {
      scatterInPreset(
        buckets.berryTufts,
        spots,
        code,
        berryD,
        0.52,
        Math.round(1600 * perPresetCapScale),
        211 + code * 3,
        0.12,
        0.5,
        ['#FFFFFF', '#F2FFE8', '#FFEAF0'],
        (r1, r2) => {
          const s = 0.85 + r1 * 0.55;
          return [s, s * (0.85 + r2 * 0.35), s];
        }
      );
    }
  }

  const group = new THREE.Group();
  group.name = 'GrassEcosystemProps';
  const uTime = asIslandFloatUniformNode(timeUniform);
  const windStr = THREE.MathUtils.clamp(grassCfg.windWaveStrength ?? 1.0, 0.15, 2.2);
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();

  const makeSwayMat = (swayAmp: number, swayFreq: number, roughness = 0.7) => {
    const mat = new MeshStandardNodeMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const amp = swayAmp * windStr;
    mat.positionNode = Fn(() => {
      const pos = positionLocal;
      const wp = positionWorld;
      const bend = clamp(pos.y, 0.0, 1.4);
      const bendSq = bend.mul(bend);
      const phase = wp.x.mul(0.42).add(wp.z.mul(0.38)).add(uTime.mul(swayFreq));
      const sx = sin(phase).mul(amp).mul(bendSq);
      const sz = cos(phase.mul(0.86)).mul(amp * 0.72).mul(bendSq);
      return vec3(pos.x.add(sx), pos.y, pos.z.add(sz));
    })();
    return mat;
  };

  const addInstanced = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: InstanceTransform[]
  ) => {
    if (items.length === 0) {
      geo.dispose();
      mat.dispose();
      return;
    }
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.ry, 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tmpCol.set(it.col));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };

  if (buckets.weedy.length > 0) {
    addInstanced('GrassVarietyWeedy', createWeedyWheatClumpGeometry(), makeSwayMat(0.11, 2.0), buckets.weedy);
  }
  if (buckets.indianGrass.length > 0) {
    addInstanced('GrassVarietyIndianPlume', createIndianPlumeGeometry(), makeSwayMat(0.12, 1.65), buckets.indianGrass);
  }
  if (buckets.carex.length > 0) {
    addInstanced('GrassVarietyCarex', createCarexSedgeGeometry(), makeSwayMat(0.095, 1.85), buckets.carex);
  }
  if (buckets.clover.length > 0) {
    addInstanced('GrassVarietyClover', createCloverCarpetGeometry(), makeSwayMat(0.025, 2.1, 0.66), buckets.clover);
  }
  if (buckets.moss.length > 0) {
    addInstanced(
      'GrassVarietyMoss',
      createSmoothMossClumpGeometry(),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.9, metalness: 0.0 }),
      buckets.moss
    );
  }
  if (buckets.dandelions.length > 0) {
    addInstanced('GrassVarietyDandelions', createDandelionYellowGeometry(), makeSwayMat(0.085, 2.05, 0.62), buckets.dandelions);
  }
  if (buckets.dandelionPuffs.length > 0) {
    addInstanced('GrassVarietyDandelionPuffs', createDandelionPuffGeometry(), makeSwayMat(0.095, 2.15, 0.8), buckets.dandelionPuffs);
  }
  if (buckets.wildflowers.length > 0) {
    addInstanced('GrassExtraWildflowers', createMeadowWildflowerGeometry(), makeSwayMat(0.085, 2.0, 0.62), buckets.wildflowers);
  }
  if (buckets.ferns.length > 0) {
    addInstanced('GrassExtraFerns', createWoodlandFernGeometry(), makeSwayMat(0.07, 1.55, 0.72), buckets.ferns);
  }
  if (buckets.mushrooms.length > 0) {
    addInstanced(
      'GrassExtraMushrooms',
      createMushroomClusterGeometry(),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.6 }),
      buckets.mushrooms
    );
  }
  if (buckets.reeds.length > 0) {
    addInstanced('GrassExtraReeds', createTallReedsGeometry(), makeSwayMat(0.12, 1.75), buckets.reeds);
  }
  if (buckets.cattails.length > 0) {
    addInstanced('GrassExtraCattails', createGrassCattailsGeometry(), makeSwayMat(0.085, 1.6), buckets.cattails);
  }
  if (buckets.rocks.length > 0) {
    addInstanced(
      'GrassExtraRocks',
      createSmoothFieldStoneGeometry(),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.78 }),
      buckets.rocks
    );
  }
  if (buckets.twigsLeaves.length > 0) {
    addInstanced(
      'GrassExtraTwigsLeaves',
      createTwigsAndLeavesGeometry(),
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        vertexColors: true,
        roughness: 0.88,
        side: THREE.DoubleSide,
      }),
      buckets.twigsLeaves
    );
  }
  if (buckets.berryTufts.length > 0) {
    addInstanced('GrassExtraBerryTufts', createBerryTuftGeometry(), makeSwayMat(0.06, 1.8, 0.72), buckets.berryTufts);
  }

  return group.children.length > 0 ? group : null;
}
