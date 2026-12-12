import * as THREE from 'three';
import type { TerrainData } from '../../types/maker';
import { getTerrainRadius, sampleTerrainHeight } from '../../utils/terrain';

export const CLIMATE_TEX_SIZE = 256;

export interface RegionalClimateSample {
  /** 0..1: vegetative lushness / saturation (low on alpine granite, high in meadows & glades) */
  lushness: number;
  /** 0..1: thermal warmth (0 = icy alpine peak, 0.5 = temperate valley, 1 = sunlit golden downs) */
  warmth: number;
  /** 0..1: ground moisture / bog humidity (0 = dry rocky ridge, 1 = Mirehollow Swamp / wet bank) */
  humidity: number;
  /** 0..1: macro canopy & hollow ambient shade (deepening conifer woods & misty hollows) */
  canopyShade: number;
}

interface CachedClimateEntry {
  key: string;
  texture: THREE.DataTexture;
  data: Uint8Array;
}

const climateCache = new Map<string, CachedClimateEntry>();

function smoothFalloff(dist: number, innerR: number, outerR: number): number {
  if (dist <= innerR) return 1;
  if (dist >= outerR) return 0;
  const t = (dist - innerR) / Math.max(0.0001, outerR - innerR);
  return 1 - t * t * (3 - 2 * t);
}

function climateHash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function climateNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = climateHash(ix, iz);
  const b = climateHash(ix + 1, iz);
  const c = climateHash(ix, iz + 1);
  const d = climateHash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/**
 * Evaluates seamless ecotone climate factors at any world (x, z) point.
 * Large 640m Floating Island worlds receive bespoke ecotone zones across Mirehollow Swamp,
 * Azure Pine Lake, Whispering Lilypond, Wildflower Downs, Riverhaven Valley, and Titanspine Peaks.
 */
export function evaluateRegionalClimateAt(
  wx: number,
  wz: number,
  worldRadius: number,
  elevY: number,
  isFloatingIslandLayout: boolean
): RegionalClimateSample {
  const macro =
    climateNoise(wx * 0.011 + 3.7, wz * 0.011 - 5.1) * 0.65 +
    climateNoise(wx * 0.029 - 8.2, wz * 0.029 + 2.4) * 0.35;

  let lushness = 0.72 + (macro - 0.5) * 0.22;
  let warmth = 0.56 + (macro - 0.5) * 0.16;
  let humidity = 0.28 + (macro - 0.5) * 0.18;
  let canopyShade = 0.18 + (1 - macro) * 0.12;

  // Universal elevation & shoreline moisture gradients
  if (elevY < 0.25) {
    const lowW = smoothFalloff(Math.max(-2.5, elevY), -1.8, 0.25);
    humidity += (1 - lowW) * 0.0 + lowW * 0.28;
  }
  if (elevY > 14.0) {
    const altW = Math.min(1, (elevY - 14.0) / 34.0);
    warmth -= altW * 0.44;
    lushness -= altW * 0.42;
    humidity -= altW * 0.14;
    canopyShade += altW * 0.1;
  }

  if (isFloatingIslandLayout) {
    const warp = (macro - 0.5) * 42.0;

    // 1. Mirehollow Swamp (-380, 225): tight olive-peat & misty bog palette
    const dSwamp = Math.hypot((wx - -380 + warp * 0.45) / 190, (wz - 225 - warp * 0.38) / 210);
    const wSwamp = smoothFalloff(dSwamp, 0.48, 0.98);
    if (wSwamp > 0) {
      lushness = THREE.MathUtils.lerp(lushness, 0.40, wSwamp);
      warmth = THREE.MathUtils.lerp(warmth, 0.24, wSwamp);
      humidity = THREE.MathUtils.lerp(humidity, 0.95, wSwamp);
      canopyShade = THREE.MathUtils.lerp(canopyShade, 0.74, wSwamp);
    }

    // 2. Wildflower Downs (-15, 265): tight sun-drenched golden-amber meadow palette
    const dDowns = Math.hypot((wx - -15 + warp * 0.35) / 210, (wz - 265 + warp * 0.3) / 170);
    const wDowns = smoothFalloff(dDowns, 0.46, 0.96);
    if (wDowns > 0) {
      lushness = THREE.MathUtils.lerp(lushness, 0.94, wDowns);
      warmth = THREE.MathUtils.lerp(warmth, 0.91, wDowns);
      humidity = THREE.MathUtils.lerp(humidity, 0.14, wDowns);
      canopyShade = THREE.MathUtils.lerp(canopyShade, 0.08, wDowns);
    }

    // 3. Azure Pine Lake (272, -195): tight cool spruce-emerald & slate conifer palette
    const dLake = Math.hypot((wx - 272 - warp * 0.3) / 175, (wz + 195 + warp * 0.25) / 155);
    const wLake = smoothFalloff(dLake, 0.48, 0.98);
    if (wLake > 0) {
      lushness = THREE.MathUtils.lerp(lushness, 0.78, wLake);
      warmth = THREE.MathUtils.lerp(warmth, 0.27, wLake);
      humidity = THREE.MathUtils.lerp(humidity, 0.60, wLake);
      canopyShade = THREE.MathUtils.lerp(canopyShade, 0.52, wLake);
    }

    // 4. Whispering Lilypond (235, 215): tight dewy jade & spring-moss palette
    const dPond = Math.hypot(wx - 235 + warp * 0.18, wz - 215 - warp * 0.18);
    const wPond = smoothFalloff(dPond, 38, 102);
    if (wPond > 0) {
      lushness = THREE.MathUtils.lerp(lushness, 0.95, wPond);
      warmth = THREE.MathUtils.lerp(warmth, 0.58, wPond);
      humidity = THREE.MathUtils.lerp(humidity, 0.70, wPond);
      canopyShade = THREE.MathUtils.lerp(canopyShade, 0.22, wPond);
    }

    // 5. Riverhaven Valley (-8, 48): tight verdant pastoral heartland palette
    const dHub = Math.hypot(wx + 8, wz - 48);
    const wHub = smoothFalloff(dHub, 52, 128);
    if (wHub > 0) {
      lushness = THREE.MathUtils.lerp(lushness, 0.88, wHub);
      warmth = THREE.MathUtils.lerp(warmth, 0.68, wHub);
      humidity = THREE.MathUtils.lerp(humidity, 0.34, wHub);
      canopyShade = THREE.MathUtils.lerp(canopyShade, 0.15, wHub);
    }

    // 6. Northern Alpine Peaks (z < -130): tight crisp blue-granite & alpine snow palette
    if (wz < -130) {
      const northBand = smoothFalloff(-wz, 460, 130);
      const alpineNorth = 1 - northBand;
      warmth = THREE.MathUtils.lerp(warmth, 0.10, alpineNorth * 0.68);
      lushness = THREE.MathUtils.lerp(lushness, 0.30, alpineNorth * 0.50);
    }
  } else {
    // Non-Floating-Island worlds: gentle coast-to-inland breeze gradient
    const rNorm = Math.hypot(wx, wz) / Math.max(1, worldRadius);
    warmth += (1 - rNorm) * 0.08;
    humidity += smoothFalloff(1 - rNorm, 0.18, 0.02) * 0.16;
  }

  return {
    lushness: THREE.MathUtils.clamp(lushness, 0.05, 1.0),
    warmth: THREE.MathUtils.clamp(warmth, 0.04, 1.0),
    humidity: THREE.MathUtils.clamp(humidity, 0.05, 1.0),
    canopyShade: THREE.MathUtils.clamp(canopyShade, 0.05, 0.92),
  };
}

/**
 * Generates or retrieves a cached 256x256 RGBA DataTexture encoding world-space climate ecotones
 * for O(1) 1-tap hardware bilinear sampling inside terrain and grass TSL shaders.
 */
export function getOrBuildRegionalClimateTexture(terrain: TerrainData): THREE.DataTexture {
  const worldRadius = getTerrainRadius(terrain);
  const isFloatingIslandLayout = worldRadius >= 580 && Boolean(terrain.freeformWorld);
  const cacheKey = `${worldRadius}_${isFloatingIslandLayout ? 'fi' : 'std'}_${terrain.size}`;
  const existing = climateCache.get(cacheKey);
  if (existing) {
    return existing.texture;
  }

  const size = CLIMATE_TEX_SIZE;
  const maxIdx = size - 1;
  const data = new Uint8Array(size * size * 4);
  const worldDiameter = worldRadius * 2;

  for (let row = 0; row < size; row++) {
    const wz = -worldRadius + (row / maxIdx) * worldDiameter;
    const rowOff = row * size;
    for (let col = 0; col < size; col++) {
      const wx = -worldRadius + (col / maxIdx) * worldDiameter;
      const h = sampleTerrainHeight(terrain, wx, wz);
      const c = evaluateRegionalClimateAt(wx, wz, worldRadius, h, isFloatingIslandLayout);
      const idx = (rowOff + col) * 4;
      data[idx] = Math.round(c.lushness * 255);
      data[idx + 1] = Math.round(c.warmth * 255);
      data[idx + 2] = Math.round(c.humidity * 255);
      data[idx + 3] = Math.round(c.canopyShade * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  if (climateCache.size > 4) {
    const firstKey = climateCache.keys().next().value;
    if (firstKey) {
      climateCache.get(firstKey)?.texture.dispose();
      climateCache.delete(firstKey);
    }
  }
  climateCache.set(cacheKey, { key: cacheKey, texture: tex, data });
  return tex;
}
