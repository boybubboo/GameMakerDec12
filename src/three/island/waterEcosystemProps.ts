import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import {
  Fn,
  abs,
  clamp,
  cos,
  float,
  positionLocal,
  positionWorld,
  sin,
  vec3,
} from 'three/tsl';
import type {
  TerrainData,
  WaterEcosystemPropKind,
  WaterMakerConfig,
} from '../../types/maker';
import {
  IslandTerrain,
  createDefaultWaterMakerConfig,
  getTerrainRadius,
  resolveWaterEcosystemProps,
  sampleTerrainHeight,
} from '../../utils/terrain';
import { asIslandFloatUniformNode } from './waterAndMaterials';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

function createSmoothRiverStoneGeo(detail: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let v = 0; v < pos.count; v++) {
    const vx = pos.getX(v);
    const vy = pos.getY(v);
    const vz = pos.getZ(v);
    const n =
      1.0 +
      Math.sin(vx * 3.1 + vz * 2.4) * 0.11 +
      Math.cos(vy * 3.5 - vx * 2.2) * 0.08;
    const yFlat = vy < 0 ? vy * 0.65 : vy;
    pos.setXYZ(v, vx * n, yFlat * n, vz * n);
  }
  geo.computeVertexNormals();
  return geo;
}

function createLilypadGeometry(withFlower: boolean): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Notched organic lilypad disc
  const segs = 16;
  const startAng = 0.22;
  const spanAng = Math.PI * 2 - 0.44;
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const padCenterCol = new THREE.Color('#2E6E36');
  const padEdgeCol = new THREE.Color('#4E9A48');

  for (let i = 0; i < segs; i++) {
    const a0 = startAng + (i / segs) * spanAng;
    const a1 = startAng + ((i + 1) / segs) * spanAng;
    const r0 = 0.36 * (0.94 + Math.sin(a0 * 3) * 0.06);
    const r1 = 0.36 * (0.94 + Math.sin(a1 * 3) * 0.06);
    // Slightly upturned rim
    positions.push(
      0, 0.0, 0,
      Math.cos(a1) * r1, 0.018, Math.sin(a1) * r1,
      Math.cos(a0) * r0, 0.018, Math.sin(a0) * r0
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    colors.push(
      padCenterCol.r, padCenterCol.g, padCenterCol.b,
      padEdgeCol.r, padEdgeCol.g, padEdgeCol.b,
      padEdgeCol.r, padEdgeCol.g, padEdgeCol.b
    );
  }
  const padGeo = new THREE.BufferGeometry();
  padGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  padGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  padGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  parts.push(padGeo);

  if (withFlower) {
    // Delicate multi-petal water lily blossom + golden stamen center
    const petalCount = 7;
    for (let p = 0; p < petalCount; p++) {
      const a = (p / petalCount) * Math.PI * 2;
      const pet = new THREE.ConeGeometry(0.055, 0.14, 4);
      pet.scale(1.0, 1.0, 0.45);
      pet.rotateX(Math.PI * 0.34);
      pet.rotateY(a);
      pet.translate(Math.sin(a) * 0.06, 0.06, Math.cos(a) * 0.06);
      parts.push(prepGeoForColorMerge(pet, p % 2 === 0 ? '#F9A8D4' : '#FCE7F3'));
      pet.dispose();
    }
    const core = new THREE.SphereGeometry(0.042, 6, 5);
    core.translate(0, 0.06, 0);
    parts.push(prepGeoForColorMerge(core, '#FACC15'));
    core.dispose();
  }

  const merged = mergeGeometries(parts, false) ?? padGeo;
  parts.forEach((p) => {
    if (p !== merged) p.dispose();
  });
  return merged;
}

function createDuckweedClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const offsets: Array<[number, number, number]> = [
    [0, 0, 0.14],
    [0.16, 0.08, 0.1],
    [-0.14, 0.11, 0.11],
    [0.09, -0.15, 0.09],
    [-0.12, -0.1, 0.08],
    [0.24, -0.05, 0.07],
  ];
  for (let i = 0; i < offsets.length; i++) {
    const [ox, oz, r] = offsets[i];
    const disc = new THREE.CircleGeometry(r, 7);
    disc.rotateX(-Math.PI / 2);
    disc.translate(ox, 0.004 * (i % 2), oz);
    parts.push(
      prepGeoForColorMerge(disc, i % 2 === 0 ? '#74A83B' : '#96C44A')
    );
    disc.dispose();
  }
  const merged = mergeGeometries(parts, false) ?? parts[0];
  parts.forEach((p) => {
    if (p !== merged) p.dispose();
  });
  return merged;
}

function createCattailClumpGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // 3 tall bulrush stalks with velvety brown cattail heads
  const stalkSpecs: Array<[number, number, number, number]> = [
    [0, 0, 1.18, 0.08],
    [0.12, 0.09, 0.98, -0.1],
    [-0.11, 0.07, 1.06, 0.11],
  ];
  for (const [ox, oz, h, tilt] of stalkSpecs) {
    const stem = new THREE.CylinderGeometry(0.014, 0.022, h, 5);
    stem.translate(0, h * 0.5, 0);
    stem.rotateZ(tilt);
    stem.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(stem, '#447A38'));
    stem.dispose();

    const head = new THREE.CapsuleGeometry(0.036, 0.19, 4, 6);
    head.translate(0, h * 0.84, 0);
    head.rotateZ(tilt);
    head.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(head, '#4F2D18'));
    head.dispose();
  }

  // 6 long sword-like leaves around the base
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2 + 0.3;
    const leaf = new THREE.ConeGeometry(0.034, 0.92 + (b % 2) * 0.18, 3);
    leaf.scale(1.0, 1.0, 0.25);
    leaf.translate(0, 0.45, 0);
    leaf.rotateZ(0.22 + (b % 3) * 0.08);
    leaf.rotateY(a);
    parts.push(prepGeoForColorMerge(leaf, b % 2 === 0 ? '#558B3E' : '#3C6E34'));
    leaf.dispose();
  }

  const merged = mergeGeometries(parts, false) ?? parts[0];
  parts.forEach((p) => {
    if (p !== merged) p.dispose();
  });
  return merged;
}

function createRibbonTuftGeometry(
  bladeCount: number,
  height: number,
  width: number,
  lean: number,
  segs = 3
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;
  for (let b = 0; b < bladeCount; b++) {
    const ang = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.28;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const sideX = -sinA;
    const sideZ = cosA;
    const leanOut = lean * (0.75 + (b % 3) * 0.22);
    const bladeH = height * (0.82 + (b % 3) * 0.14);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const halfW = width * (1 - t * 0.85);
      const y = t * bladeH;
      const out = Math.pow(t, 1.45) * leanOut;
      const cx = cosA * out;
      const cz = sinA * out;
      positions.push(cx - sideX * halfW, y, cz - sideZ * halfW);
      positions.push(cx + sideX * halfW, y, cz + sideZ * halfW);
      normals.push(cosA, 0.38, sinA, cosA, 0.38, sinA);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = vertOffset + s * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    }
    vertOffset += (segs + 1) * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createShoreWildflowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stems: Array<[number, number, number]> = [
    [0, 0, 0.44],
    [0.09, 0.06, 0.36],
    [-0.08, 0.08, 0.4],
    [0.03, -0.09, 0.34],
  ];
  for (let i = 0; i < stems.length; i++) {
    const [ox, oz, h] = stems[i];
    const stem = new THREE.CylinderGeometry(0.01, 0.014, h, 4);
    stem.translate(ox, h * 0.5, oz);
    parts.push(prepGeoForColorMerge(stem, '#46873A'));
    stem.dispose();

    const bloom = new THREE.DodecahedronGeometry(0.062, 0);
    bloom.scale(1.15, 0.65, 1.15);
    bloom.translate(ox, h + 0.02, oz);
    // White petals so per-instance color tints the blossoms beautifully while stems stay slightly darker
    parts.push(prepGeoForColorMerge(bloom, '#FFFFFF'));
    bloom.dispose();
  }
  const merged = mergeGeometries(parts, false) ?? parts[0];
  parts.forEach((p) => {
    if (p !== merged) p.dispose();
  });
  return merged;
}

function createMossyLogGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.18, 0.24, 2.2, 8);
  trunk.rotateZ(Math.PI * 0.5);
  trunk.translate(0, 0.14, 0);
  parts.push(prepGeoForColorMerge(trunk, '#5A4331'));
  trunk.dispose();

  // Broken branch stub
  const stub = new THREE.CylinderGeometry(0.06, 0.1, 0.52, 6);
  stub.rotateZ(-0.68);
  stub.translate(0.32, 0.34, 0.08);
  parts.push(prepGeoForColorMerge(stub, '#4F3B2B'));
  stub.dispose();

  // Lush moss cushions along the top ridge of the log
  const mossOffsets: Array<[number, number, number]> = [
    [-0.45, 0.28, 0.24],
    [0.1, 0.29, 0.28],
    [0.62, 0.26, 0.2],
  ];
  for (const [mx, my, mr] of mossOffsets) {
    const pad = new THREE.IcosahedronGeometry(mr, 0);
    pad.scale(1.45, 0.42, 0.95);
    pad.translate(mx, my, 0);
    parts.push(prepGeoForColorMerge(pad, '#4B8E42'));
    pad.dispose();
  }

  const merged = mergeGeometries(parts, false) ?? parts[0];
  parts.forEach((p) => {
    if (p !== merged) p.dispose();
  });
  return merged;
}

function createCoralClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const branchSpecs: Array<[number, number, number, number, number]> = [
    [0, 0, 0.58, 0.12, 0.0],
    [0.14, 0.08, 0.48, 0.42, 0.6],
    [-0.14, 0.06, 0.46, -0.45, 2.2],
    [0.05, -0.14, 0.42, 0.38, 4.1],
    [-0.08, -0.1, 0.36, -0.35, 5.2],
  ];
  for (let i = 0; i < branchSpecs.length; i++) {
    const [ox, oz, h, tilt, rotY] = branchSpecs[i];
    const br = new THREE.CylinderGeometry(0.048, 0.072, h, 6);
    br.translate(0, h * 0.5, 0);
    br.rotateZ(tilt);
    br.rotateY(rotY);
    br.translate(ox, 0, oz);
    parts.push(prepGeoForColorMerge(br, i % 2 === 0 ? '#FFFFFF' : '#F3E8E2'));
    br.dispose();

    const tip = new THREE.SphereGeometry(0.058, 6, 5);
    const tipX = ox + Math.sin(-tilt) * h * Math.cos(rotY);
    const tipY = Math.cos(tilt) * h;
    const tipZ = oz + Math.sin(-tilt) * h * Math.sin(rotY);
    tip.translate(tipX, tipY, tipZ);
    parts.push(prepGeoForColorMerge(tip, '#FFFFFF'));
    tip.dispose();
  }
  const merged = mergeGeometries(parts, false) ?? parts[0];
  parts.forEach((p) => {
    if (p !== merged) p.dispose();
  });
  return merged;
}

function createSeashellGeometry(): THREE.BufferGeometry {
  // Sculpted ribbed fan / scallop shell
  const segs = 10;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  positions.push(0, 0.03, -0.12);
  normals.push(0, 1, 0);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const ang = -Math.PI * 0.44 + t * Math.PI * 0.88;
    const rib = Math.sin(i * Math.PI) * 0.025 + (i % 2 === 0 ? 0.022 : -0.008);
    const r = 0.22;
    positions.push(Math.sin(ang) * r, 0.045 + rib, -0.08 + Math.cos(ang) * r);
    normals.push(Math.sin(ang) * 0.25, 0.94, Math.cos(ang) * 0.25);
  }
  for (let i = 0; i < segs; i++) {
    indices.push(0, i + 1, i + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createDragonflyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Slender iridescent tail/abdomen along -Z
  const abdomen = new THREE.CylinderGeometry(0.011, 0.006, 0.26, 5);
  abdomen.rotateX(Math.PI * 0.5);
  abdomen.translate(0, 0, -0.11);
  parts.push(prepGeoForColorMerge(abdomen, '#FFFFFF'));
  abdomen.dispose();

  // Thorax & head
  const thorax = new THREE.SphereGeometry(0.026, 6, 5);
  thorax.scale(0.85, 0.85, 1.35);
  thorax.translate(0, 0.004, 0.04);
  parts.push(prepGeoForColorMerge(thorax, '#E0F2FE'));
  thorax.dispose();

  // 4 outstretched wings (positioned at |x| > 0.03 so TSL vertex shader flutters ONLY the wings!)
  const wingSpecs: Array<[number, number, number, number]> = [
    [-0.13, 0.012, 0.04, 0.14],
    [0.13, 0.012, 0.04, -0.14],
    [-0.11, 0.008, -0.015, -0.12],
    [0.11, 0.008, -0.015, 0.12],
  ];
  for (const [wx, wy, wz, yaw] of wingSpecs) {
    const wing = new THREE.PlaneGeometry(0.21, 0.046);
    wing.rotateX(-Math.PI * 0.5);
    wing.rotateY(yaw);
    wing.translate(wx, wy, wz);
    parts.push(prepGeoForColorMerge(wing, '#E2F8FF'));
    wing.dispose();
  }

  const merged = mergeGeometries(parts, false) ?? parts[0];
  parts.forEach((p) => {
    if (p !== merged) p.dispose();
  });
  return merged;
}

/**
 * Habitat-accurate, GPU-instanced Water & Ocean Ecosystem Builder.
 * Reads `terrain.waterMakerConfig.ecosystemProps` so every ticked prop renders in its exact
 * natural zone (surface lilypads/duckweed, hovering dragonflies, bank reeds/cattails/boulders/
 * weeds/wildflowers/ferns/mossy logs, submerged riverbed pebbles/underwater weeds, and ocean
 * coral reefs/kelp seaweed/seashells).
 */
export function buildWaterEcosystemPropsGroup(
  terrain: TerrainData,
  timeUniform: { value: number }
): THREE.Group | null {
  const cfg: WaterMakerConfig = {
    ...createDefaultWaterMakerConfig(),
    ...(terrain.waterMakerConfig ?? {}),
    ecosystemProps: resolveWaterEcosystemProps(terrain.waterMakerConfig),
  };

  // Legacy terrains without explicit waterMakerConfig keep original classic rocks/pebbles/weeds behavior
  const hasExplicitCfg = Boolean(terrain.waterMakerConfig);
  const propMap = new Map<WaterEcosystemPropKind, { enabled: boolean; density: number }>();
  for (const slot of cfg.ecosystemProps) {
    propMap.set(slot.kind, { enabled: slot.enabled, density: slot.density });
  }
  const getPropFromMap = (
    kind: WaterEcosystemPropKind,
    customMap?: Map<WaterEcosystemPropKind, { enabled: boolean; density: number }>
  ) => {
    if (!hasExplicitCfg && !customMap) {
      if (kind === 'largeRocks') return { enabled: true, density: 0.72 };
      if (kind === 'pebbles') return { enabled: true, density: 0.85 };
      if (kind === 'underwaterWeeds') return { enabled: true, density: 0.72 };
      return { enabled: false, density: 0 };
    }
    const found = (customMap ?? propMap).get(kind);
    return found && found.enabled && found.density > 0.02
      ? found
      : { enabled: false, density: 0 };
  };

  const waterBodies = terrain.waterBodies ?? [];
  const bodyMaps = new Map<
    string,
    Map<WaterEcosystemPropKind, { enabled: boolean; density: number }>
  >();
  for (const wb of waterBodies) {
    if (wb.ecosystemProps && wb.ecosystemProps.length > 0) {
      const m = new Map<WaterEcosystemPropKind, { enabled: boolean; density: number }>();
      for (const slot of wb.ecosystemProps) {
        m.set(slot.kind, { enabled: slot.enabled, density: slot.density });
      }
      bodyMaps.set(wb.id, m);
    }
  }

  const isPropActiveAnywhere = (kind: WaterEcosystemPropKind) => {
    if (getPropFromMap(kind).enabled) return true;
    for (const m of bodyMaps.values()) {
      if (getPropFromMap(kind, m).enabled) return true;
    }
    return false;
  };

  const anyFreshwaterEnabled =
    isPropActiveAnywhere('lilypads') ||
    isPropActiveAnywhere('duckweed') ||
    isPropActiveAnywhere('dragonflies') ||
    isPropActiveAnywhere('reeds') ||
    isPropActiveAnywhere('cattails') ||
    isPropActiveAnywhere('largeRocks') ||
    isPropActiveAnywhere('bankWeeds') ||
    isPropActiveAnywhere('wildflowers') ||
    isPropActiveAnywhere('ferns') ||
    isPropActiveAnywhere('mossyLogs') ||
    isPropActiveAnywhere('pebbles') ||
    isPropActiveAnywhere('underwaterWeeds');

  const anyOceanEnabled =
    isPropActiveAnywhere('coral') ||
    isPropActiveAnywhere('seaweed') ||
    isPropActiveAnywhere('shells');

  if (!anyFreshwaterEnabled && !anyOceanEnabled) return null;

  const sampleCenters: {
    x: number;
    z: number;
    waterY: number;
    bankDist: number;
    isOcean: boolean;
    bodyProps?: Map<WaterEcosystemPropKind, { enabled: boolean; density: number }>;
  }[] = [];

  // Deterministic lightweight hash PRNG so ecosystem props stay identical across reloads
  let seed = 0x51a7b3d1;
  const nextRand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const riverBodies = waterBodies.filter(
    (wb) => (wb.kind === 'river' || wb.kind === 'stream') && (wb.points?.length ?? 0) >= 2
  );
  const lakeBodies = waterBodies.filter((wb) => wb.kind === 'lake' || wb.kind === 'pond');

  const addRibbonSamples = (
    pts: [number, number][],
    width: number,
    waterY: number,
    isOcean = false,
    bodyProps?: Map<WaterEcosystemPropKind, { enabled: boolean; density: number }>
  ) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([px, pz]) => new THREE.Vector3(px, 0, pz)));
    const len = curve.getLength();
    const steps = Math.max(26, Math.min(115, Math.floor(len * 0.95)));
    const halfW = Math.max(1.5, width * 0.56);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const pt = curve.getPointAt(t);
      const tang = curve.getTangentAt(t);
      const nx = -tang.z;
      const nz = tang.x;
      for (let k = 0; k < 6; k++) {
        // Sample across channel AND out onto the bank verges (up to 1.48x halfW)
        const latNorm = (nextRand() * 2 - 1) * 1.48;
        const px = pt.x + nx * latNorm * halfW + (nextRand() - 0.5) * 0.85;
        const pz = pt.z + nz * latNorm * halfW + (nextRand() - 0.5) * 0.85;
        sampleCenters.push({ x: px, z: pz, waterY, bankDist: Math.abs(latNorm), isOcean, bodyProps });
      }
    }
  };

  const treatAsReef = cfg.presetId === 'oceanReef' || cfg.includeOceanLife;

  if (riverBodies.length > 0) {
    for (const wb of riverBodies) {
      addRibbonSamples(
        wb.points!,
        Math.max(2.6, wb.width || 4.2),
        IslandTerrain.waterLevel + Math.max(0, wb.waterLevelOffset ?? 0),
        treatAsReef,
        bodyMaps.get(wb.id)
      );
    }
  } else if (!terrain.freeformWorld && lakeBodies.length === 0) {
    addRibbonSamples(
      [
        [-58, -12],
        [-26, -15],
        [0, -14],
        [26, -11],
        [58, -14],
      ],
      5.2,
      IslandTerrain.waterLevel
    );
  }

  for (const wb of lakeBodies) {
    const waterY = IslandTerrain.waterLevel + Math.max(0, wb.waterLevelOffset ?? 0);
    const bProps = bodyMaps.get(wb.id);
    if (wb.points && wb.points.length >= 2) {
      addRibbonSamples(wb.points, Math.max(4.5, wb.width || 9), waterY, treatAsReef, bProps);
    } else {
      const rx = Math.max(2.8, wb.radiusX || 6);
      const rz = Math.max(2.8, wb.radiusZ || 6);
      const count = Math.min(180, Math.max(52, Math.round((rx + rz) * 5.2)));
      for (let i = 0; i < count; i++) {
        const ang = nextRand() * Math.PI * 2;
        const radNorm = Math.pow(nextRand(), 0.58) * 1.38;
        const px = wb.center[0] + Math.cos(ang) * rx * radNorm;
        const pz = wb.center[1] + Math.sin(ang) * rz * radNorm;
        sampleCenters.push({
          x: px,
          z: pz,
          waterY,
          bankDist: radNorm,
          isOcean: treatAsReef,
          bodyProps: bProps,
        });
      }
    }
  }

  // Coastal Ocean Shallows Scan: populates ocean coral, kelp seaweed & seashells around the land's coast!
  if (anyOceanEnabled && (cfg.includeOceanLife || cfg.presetId === 'oceanReef' || waterBodies.length === 0)) {
    const worldRadius = getTerrainRadius(terrain);
    const size = terrain.size;
    const width = size + 1;
    const step = (2 * worldRadius) / size;
    const oceanY = IslandTerrain.waterLevel;
    const stride = Math.max(1, Math.floor(size / 48));
    let oceanSamples = 0;
    for (let r = 2; r < size - 2 && oceanSamples < 360; r += stride) {
      for (let c = 2; c < size - 2 && oceanSamples < 360; c += stride) {
        const idx = r * width + c;
        const h = terrain.heights[idx];
        const depth = oceanY - h;
        // Shallow coastal shelf & shoreline edge (-0.25m beach .. 3.4m ocean floor)
        if (depth < -0.25 || depth > 3.4) continue;
        // Verify near land (at least one neighbor within 3 cells is higher than -1.6m) so open abyss stays clean
        const nIdx = Math.max(0, r - 3) * width + c;
        const sIdx = Math.min(size, r + 3) * width + c;
        const wIdx = r * width + Math.max(0, c - 3);
        const eIdx = r * width + Math.min(size, c + 3);
        const nearShore =
          terrain.heights[nIdx] > -1.3 ||
          terrain.heights[sIdx] > -1.3 ||
          terrain.heights[wIdx] > -1.3 ||
          terrain.heights[eIdx] > -1.3;
        if (!nearShore) continue;
        if (nextRand() > 0.42) continue;
        const px = -worldRadius + c * step + (nextRand() - 0.5) * step * 0.8;
        const pz = -worldRadius + r * step + (nextRand() - 0.5) * step * 0.8;
        sampleCenters.push({
          x: px,
          z: pz,
          waterY: oceanY,
          bankDist: depth < 0.35 ? 0.95 : 0.4,
          isOcean: true,
        });
        oceanSamples++;
      }
    }
  }

  if (sampleCenters.length === 0) return null;

  type BasicXform = {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    ry: number;
    rx?: number;
    rz?: number;
    col: string;
  };

  const lilyPadOnly: BasicXform[] = [];
  const lilyPadBloom: BasicXform[] = [];
  const duckweedList: BasicXform[] = [];
  const dragonflyList: BasicXform[] = [];
  const reedList: BasicXform[] = [];
  const cattailList: BasicXform[] = [];
  const rockList: BasicXform[] = [];
  const bankWeedList: BasicXform[] = [];
  const wildflowerList: BasicXform[] = [];
  const fernList: BasicXform[] = [];
  const logList: BasicXform[] = [];
  const pebbleList: BasicXform[] = [];
  const underWeedList: BasicXform[] = [];
  const coralList: BasicXform[] = [];
  const seaweedList: BasicXform[] = [];
  const shellList: BasicXform[] = [];

  const rockColors = ['#697173', '#7A796E', '#56645B', '#887B68', '#5E666B'];
  const baseBedCol = new THREE.Color(cfg.bedTintColor || '#8B877E');
  const pebbleColors = [
    `#${baseBedCol.clone().offsetHSL(0.0, 0.0, 0.08).getHexString()}`,
    `#${baseBedCol.clone().offsetHSL(-0.02, 0.04, -0.06).getHexString()}`,
    `#${baseBedCol.clone().offsetHSL(0.03, -0.04, 0.12).getHexString()}`,
    '#7D8280',
    '#A8A18D',
  ];
  const underWeedColors = ['#2E7D43', '#3E8E4B', '#256B45', '#4D9644', '#2D734C'];
  const reedColors = ['#5E8C3E', '#749B46', '#4C7A36', '#8DA34E'];
  const flowerColors = ['#FDE047', '#F472B6', '#C084FC', '#FFFFFF', '#60A5FA', '#FB923C'];
  const dragonflyColors = ['#38BDF8', '#2DD4BF', '#34D399', '#60A5FA', '#FBBF24'];
  const coralColors = ['#FB7185', '#F97316', '#E879F9', '#FACC15', '#F43F5E', '#A78BFA'];
  const seaweedColors = ['#1F6F4A', '#2B7D4B', '#3E8540', '#245E3E'];
  const shellColors = ['#FFFBEB', '#FDE8D8', '#FBCFE8', '#F5E1C8', '#E2E8F0'];

  for (let i = 0; i < sampleCenters.length; i++) {
    const s = sampleCenters[i];
    const pLily = getPropFromMap('lilypads', s.bodyProps);
    const pDuck = getPropFromMap('duckweed', s.bodyProps);
    const pDrag = getPropFromMap('dragonflies', s.bodyProps);
    const pReed = getPropFromMap('reeds', s.bodyProps);
    const pCat = getPropFromMap('cattails', s.bodyProps);
    const pRock = getPropFromMap('largeRocks', s.bodyProps);
    const pBWeed = getPropFromMap('bankWeeds', s.bodyProps);
    const pFlw = getPropFromMap('wildflowers', s.bodyProps);
    const pFern = getPropFromMap('ferns', s.bodyProps);
    const pLog = getPropFromMap('mossyLogs', s.bodyProps);
    const pPeb = getPropFromMap('pebbles', s.bodyProps);
    const pUWeed = getPropFromMap('underwaterWeeds', s.bodyProps);
    const pCoral = getPropFromMap('coral', s.bodyProps);
    const pSea = getPropFromMap('seaweed', s.bodyProps);
    const pShell = getPropFromMap('shells', s.bodyProps);
    const groundY = sampleTerrainHeight(terrain, s.x, s.z);
    const depth = s.waterY - groundY;

    // --- FLOATING ON WATER SURFACE (depth > 0.14m) ---
    if (pLily.enabled && depth > 0.15 && depth < 2.8 && lilyPadOnly.length + lilyPadBloom.length < 220) {
      if (nextRand() < 0.24 * pLily.density) {
        const sc = 0.72 + nextRand() * 0.65;
        const item: BasicXform = {
          x: s.x,
          y: s.waterY + 0.036,
          z: s.z,
          sx: sc,
          sy: sc,
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: '#FFFFFF',
        };
        if (nextRand() < 0.34) lilyPadBloom.push(item);
        else lilyPadOnly.push(item);
      }
    }

    if (pDuck.enabled && depth > 0.06 && depth < 2.2 && duckweedList.length < 260) {
      if (nextRand() < 0.32 * pDuck.density) {
        const sc = 0.8 + nextRand() * 1.1;
        duckweedList.push({
          x: s.x + (nextRand() - 0.5) * 0.7,
          y: s.waterY + 0.032,
          z: s.z + (nextRand() - 0.5) * 0.7,
          sx: sc,
          sy: 1,
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: '#FFFFFF',
        });
      }
    }

    // --- AIR ABOVE WATER & REEDS ---
    if (pDrag.enabled && depth > -0.25 && depth < 2.8 && dragonflyList.length < 75) {
      if (nextRand() < 0.075 * pDrag.density) {
        const sc = 0.88 + nextRand() * 0.52;
        dragonflyList.push({
          x: s.x,
          y: s.waterY + 0.42 + nextRand() * 0.92,
          z: s.z,
          sx: sc,
          sy: sc,
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: dragonflyColors[Math.floor(nextRand() * dragonflyColors.length)],
        });
      }
    }

    // --- SHORELINE BANKS & SHALLOW WATER VERGES (-0.65m above water .. +0.32m wading depth) ---
    if (pReed.enabled && depth > -0.45 && depth < 0.34 && reedList.length < 240) {
      if (nextRand() < 0.28 * pReed.density) {
        const sc = 0.75 + nextRand() * 0.62;
        reedList.push({
          x: s.x + (nextRand() - 0.5) * 0.5,
          y: groundY - 0.04,
          z: s.z + (nextRand() - 0.5) * 0.5,
          sx: sc,
          sy: sc * (0.9 + nextRand() * 0.38),
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: reedColors[Math.floor(nextRand() * reedColors.length)],
        });
      }
    }

    if (pCat.enabled && depth > -0.32 && depth < 0.38 && cattailList.length < 180) {
      if (nextRand() < 0.22 * pCat.density) {
        const sc = 0.8 + nextRand() * 0.48;
        cattailList.push({
          x: s.x + (nextRand() - 0.5) * 0.45,
          y: groundY - 0.04,
          z: s.z + (nextRand() - 0.5) * 0.45,
          sx: sc,
          sy: sc * (0.9 + nextRand() * 0.3),
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: '#FFFFFF',
        });
      }
    }

    if (pRock.enabled && depth > -0.45 && depth < 1.75 && rockList.length < 175) {
      if (nextRand() < 0.2 * pRock.density) {
        const isBankBoulder = depth < 0.45 && s.bankDist > 0.55;
        const baseR = isBankBoulder ? 0.38 + nextRand() * 0.58 : 0.24 + nextRand() * 0.36;
        rockList.push({
          x: s.x,
          y: groundY + baseR * 0.22,
          z: s.z,
          sx: baseR * (0.95 + nextRand() * 0.55),
          sy: baseR * (0.48 + nextRand() * 0.3),
          sz: baseR * (0.85 + nextRand() * 0.55),
          ry: nextRand() * Math.PI * 2,
          rx: (nextRand() - 0.5) * 0.28,
          rz: (nextRand() - 0.5) * 0.28,
          col: rockColors[Math.floor(nextRand() * rockColors.length)],
        });
      }
    }

    if (pBWeed.enabled && depth > -0.75 && depth < 0.14 && bankWeedList.length < 220) {
      if (nextRand() < 0.3 * pBWeed.density) {
        const sc = 0.65 + nextRand() * 0.55;
        bankWeedList.push({
          x: s.x + (nextRand() - 0.5) * 0.5,
          y: groundY - 0.02,
          z: s.z + (nextRand() - 0.5) * 0.5,
          sx: sc,
          sy: sc * (0.7 + nextRand() * 0.4),
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: reedColors[Math.floor(nextRand() * reedColors.length)],
        });
      }
    }

    if (pFlw.enabled && depth > -0.9 && depth < -0.04 && wildflowerList.length < 180) {
      if (nextRand() < 0.24 * pFlw.density) {
        const sc = 0.78 + nextRand() * 0.55;
        wildflowerList.push({
          x: s.x + (nextRand() - 0.5) * 0.55,
          y: groundY - 0.02,
          z: s.z + (nextRand() - 0.5) * 0.55,
          sx: sc,
          sy: sc,
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: flowerColors[Math.floor(nextRand() * flowerColors.length)],
        });
      }
    }

    if (pFern.enabled && depth > -0.95 && depth < 0.05 && fernList.length < 160) {
      if (nextRand() < 0.22 * pFern.density) {
        const sc = 0.72 + nextRand() * 0.55;
        fernList.push({
          x: s.x + (nextRand() - 0.5) * 0.5,
          y: groundY - 0.02,
          z: s.z + (nextRand() - 0.5) * 0.5,
          sx: sc,
          sy: sc * 0.85,
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: nextRand() < 0.5 ? '#357E3B' : '#4B9642',
        });
      }
    }

    if (pLog.enabled && depth > -0.25 && depth < 0.45 && logList.length < 48) {
      if (nextRand() < 0.055 * pLog.density) {
        const sc = 0.78 + nextRand() * 0.55;
        logList.push({
          x: s.x,
          y: groundY - 0.02,
          z: s.z,
          sx: sc,
          sy: sc,
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          rx: (nextRand() - 0.5) * 0.14,
          rz: (nextRand() - 0.5) * 0.14,
          col: '#FFFFFF',
        });
      }
    }

    // --- SUBMERGED WATER BED (pebbles & underwater weeds) ---
    if (pPeb.enabled && depth > 0.03 && depth < 2.8 && pebbleList.length < 420) {
      if (nextRand() < 0.52 * pPeb.density) {
        const pScale = 0.09 + nextRand() * 0.15;
        pebbleList.push({
          x: s.x + (nextRand() - 0.5) * 0.65,
          y: groundY + pScale * 0.22,
          z: s.z + (nextRand() - 0.5) * 0.65,
          sx: pScale * (0.95 + nextRand() * 0.55),
          sy: pScale * (0.38 + nextRand() * 0.24),
          sz: pScale * (0.85 + nextRand() * 0.55),
          ry: nextRand() * Math.PI * 2,
          col: pebbleColors[Math.floor(nextRand() * pebbleColors.length)],
        });
      }
    }

    if (pUWeed.enabled && depth > 0.1 && depth < 2.2 && underWeedList.length < 220) {
      if (nextRand() < 0.3 * pUWeed.density) {
        const maxH = depth < 0.35 ? 0.35 + nextRand() * 0.25 : Math.max(0.28, Math.min(0.95, depth * 0.8));
        underWeedList.push({
          x: s.x + (nextRand() - 0.5) * 0.5,
          y: groundY - 0.03,
          z: s.z + (nextRand() - 0.5) * 0.5,
          sx: 0.72 + nextRand() * 0.58,
          sy: maxH,
          sz: 0.72 + nextRand() * 0.58,
          ry: nextRand() * Math.PI * 2,
          col: underWeedColors[Math.floor(nextRand() * underWeedColors.length)],
        });
      }
    }

    // --- OCEAN & COASTAL REEF LIFE (coral, kelp seaweed, seashells) ---
    if (pCoral.enabled && depth > 0.22 && depth < 3.4 && coralList.length < 185) {
      if (nextRand() < (s.isOcean ? 0.32 : 0.24) * pCoral.density) {
        const sc = 0.68 + nextRand() * 0.82;
        coralList.push({
          x: s.x + (nextRand() - 0.5) * 0.5,
          y: groundY - 0.03,
          z: s.z + (nextRand() - 0.5) * 0.5,
          sx: sc,
          sy: sc * (0.8 + nextRand() * 0.45),
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: coralColors[Math.floor(nextRand() * coralColors.length)],
        });
      }
    }

    if (pSea.enabled && depth > 0.28 && depth < 3.6 && seaweedList.length < 220) {
      if (nextRand() < (s.isOcean ? 0.36 : 0.26) * pSea.density) {
        const maxH = Math.max(0.45, Math.min(1.85, depth * 0.88));
        seaweedList.push({
          x: s.x + (nextRand() - 0.5) * 0.55,
          y: groundY - 0.04,
          z: s.z + (nextRand() - 0.5) * 0.55,
          sx: 0.85 + nextRand() * 0.65,
          sy: maxH,
          sz: 0.85 + nextRand() * 0.65,
          ry: nextRand() * Math.PI * 2,
          col: seaweedColors[Math.floor(nextRand() * seaweedColors.length)],
        });
      }
    }

    if (pShell.enabled && depth > -0.35 && depth < 1.8 && shellList.length < 240) {
      if (nextRand() < (s.isOcean ? 0.38 : 0.28) * pShell.density) {
        const sc = 0.55 + nextRand() * 0.72;
        shellList.push({
          x: s.x + (nextRand() - 0.5) * 0.6,
          y: groundY + 0.015,
          z: s.z + (nextRand() - 0.5) * 0.6,
          sx: sc,
          sy: sc,
          sz: sc,
          ry: nextRand() * Math.PI * 2,
          col: shellColors[Math.floor(nextRand() * shellColors.length)],
        });
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'WaterEcosystemGroup';
  const dummy = new THREE.Object3D();
  const tmpCol = new THREE.Color();
  const uTime = asIslandFloatUniformNode(timeUniform, 0);

  const addInstanced = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    list: BasicXform[],
    frustumCulled = true
  ) => {
    if (list.length === 0) {
      geo.dispose();
      mat.dispose();
      return;
    }
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.frustumCulled = frustumCulled;
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx ?? 0, it.ry, it.rz ?? 0);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tmpCol.set(it.col));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (frustumCulled) mesh.computeBoundingSphere();
    group.add(mesh);
  };

  // Helper: swaying foliage material via GPU TSL
  const makeSwayMat = (
    vertexColors: boolean,
    swayAmp: number,
    swayFreq: number,
    roughness = 0.74
  ) => {
    const mat = new MeshStandardNodeMaterial({
      color: '#FFFFFF',
      vertexColors,
      roughness,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    mat.positionNode = Fn(() => {
      const pos = positionLocal;
      const wp = positionWorld;
      const bend = clamp(pos.y, 0.0, 1.5);
      const bendSq = bend.mul(bend);
      const phase = wp.x.mul(0.5).add(wp.z.mul(0.45)).add(uTime.mul(swayFreq));
      const sx = sin(phase).mul(swayAmp).mul(bendSq);
      const sz = cos(phase.mul(0.84)).mul(swayAmp * 0.72).mul(bendSq);
      return vec3(pos.x.add(sx), pos.y, pos.z.add(sz));
    })();
    return mat;
  };

  // Helper: gently bobbing floating surface material via GPU TSL
  const makeFloatMat = (vertexColors: boolean, bobAmp = 0.016) => {
    const mat = new MeshStandardNodeMaterial({
      color: '#FFFFFF',
      vertexColors,
      roughness: 0.58,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    mat.positionNode = Fn(() => {
      const pos = positionLocal;
      const wp = positionWorld;
      const wave = sin(wp.x.mul(0.6).add(wp.z.mul(0.5)).add(uTime.mul(1.8))).mul(bobAmp);
      return vec3(pos.x, pos.y.add(wave), pos.z);
    })();
    return mat;
  };

  // 1. Lilypads & Water Lily Blossoms
  if (lilyPadOnly.length > 0) {
    addInstanced('WaterLilypads', createLilypadGeometry(false), makeFloatMat(true, 0.016), lilyPadOnly);
  }
  if (lilyPadBloom.length > 0) {
    addInstanced('WaterLilyBlossoms', createLilypadGeometry(true), makeFloatMat(true, 0.016), lilyPadBloom);
  }

  // 2. Duckweed Mats
  if (duckweedList.length > 0) {
    addInstanced('WaterDuckweed', createDuckweedClusterGeometry(), makeFloatMat(true, 0.012), duckweedList);
  }

  // 3. Animated Hovering Dragonflies (GPU-driven figure-8 darting + rapid wing flutter!)
  if (dragonflyList.length > 0) {
    const dfMat = new MeshStandardNodeMaterial({
      color: '#FFFFFF',
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.42,
      side: THREE.DoubleSide,
    });
    dfMat.positionNode = Fn(() => {
      const pos = positionLocal;
      const wp = positionWorld;
      const seedP = wp.x.mul(0.73).add(wp.z.mul(1.17));
      // Rapid vertical wing flutter strictly on wing tips (|pos.x| > 0.03)
      const isWing = clamp(abs(pos.x).sub(0.03).mul(16.0), 0.0, 1.0);
      const wingFlap = sin(uTime.mul(36.0).add(seedP.mul(4.0))).mul(0.065).mul(isWing);
      // Graceful hovering figure-8 drift above water & reeds
      const dartT = uTime.mul(1.35).add(seedP);
      const driftX = sin(dartT).mul(0.65);
      const driftZ = sin(dartT.mul(2.0)).mul(0.38);
      const bobY = cos(dartT.mul(1.7)).mul(0.14);
      return vec3(pos.x.add(driftX), pos.y.add(wingFlap).add(bobY), pos.z.add(driftZ));
    })();
    addInstanced('WaterDragonflies', createDragonflyGeometry(), dfMat, dragonflyList, false);
  }

  // 4. Shore Reeds & Cattails
  if (reedList.length > 0) {
    addInstanced(
      'WaterReeds',
      createRibbonTuftGeometry(7, 1.15, 0.042, 0.24, 3),
      makeSwayMat(false, 0.11, 1.85),
      reedList
    );
  }
  if (cattailList.length > 0) {
    addInstanced(
      'WaterCattails',
      createCattailClumpGeometry(),
      makeSwayMat(true, 0.085, 1.65),
      cattailList
    );
  }

  // 5. Large Shoreline Rocks & Mossy Boulders
  if (rockList.length > 0) {
    addInstanced(
      'RiverbedRocks',
      createSmoothRiverStoneGeo(1),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.68, metalness: 0.04 }),
      rockList
    );
  }

  // 6. Bank Weeds, Wildflowers, Ferns & Mossy Logs
  if (bankWeedList.length > 0) {
    addInstanced(
      'WaterBankWeeds',
      createRibbonTuftGeometry(6, 0.48, 0.045, 0.18, 2),
      makeSwayMat(false, 0.09, 2.0),
      bankWeedList
    );
  }
  if (wildflowerList.length > 0) {
    addInstanced(
      'WaterShoreWildflowers',
      createShoreWildflowerGeometry(),
      makeSwayMat(true, 0.08, 1.9, 0.68),
      wildflowerList
    );
  }
  if (fernList.length > 0) {
    addInstanced(
      'WaterBankFerns',
      createRibbonTuftGeometry(8, 0.62, 0.085, 0.42, 3),
      makeSwayMat(false, 0.07, 1.5, 0.72),
      fernList
    );
  }
  if (logList.length > 0) {
    addInstanced(
      'WaterMossyLogs',
      createMossyLogGeometry(),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.86 }),
      logList
    );
  }

  // 7. Submerged Riverbed Pebbles & Underwater Ribbon Weeds
  if (pebbleList.length > 0) {
    addInstanced(
      'RiverbedPebbles',
      createSmoothRiverStoneGeo(0),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.62, metalness: 0.02 }),
      pebbleList
    );
  }
  if (underWeedList.length > 0) {
    addInstanced(
      'RiverbedGreenery',
      createRibbonTuftGeometry(5, 0.92, 0.062, 0.2, 3),
      makeSwayMat(false, 0.16, 2.2),
      underWeedList
    );
  }

  // 8. Ocean & Coastal Reef Life (Coral, Kelp Seaweed, Seashells)
  if (coralList.length > 0) {
    addInstanced(
      'OceanCoralReefs',
      createCoralClusterGeometry(),
      new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.72 }),
      coralList
    );
  }
  if (seaweedList.length > 0) {
    addInstanced(
      'OceanSeaweedKelp',
      createRibbonTuftGeometry(4, 1.0, 0.078, 0.22, 4),
      makeSwayMat(false, 0.22, 1.75, 0.65),
      seaweedList
    );
  }
  if (shellList.length > 0) {
    addInstanced(
      'OceanSeashells',
      createSeashellGeometry(),
      new THREE.MeshStandardMaterial({
        color: '#FFFFFF',
        roughness: 0.34,
        metalness: 0.06,
        side: THREE.DoubleSide,
      }),
      shellList
    );
  }

  return group.children.length > 0 ? group : null;
}
