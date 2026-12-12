import * as THREE from 'three';
import type { NodeMaterial } from 'three/webgpu';
import {
  abs,
  attribute,
  clamp,
  cos,
  dot,
  float,
  fract,
  length,
  materialColor,
  materialOpacity,
  materialRoughness,
  max,
  modelWorldMatrix,
  normalLocal,
  normalize,
  positionGeometry,
  positionLocal,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  BotwLeafSpecies,
  CanopyLeafShape,
  ConiferShapeStyle,
  GameLevel,
  SceneryTextureSlot,
  ScatterItem,
  StylizedCanopyConfig,
  SurfaceTextureSettings,
  TreeSpeciesType,
  VisualStyleId,
} from '../../types/maker';
import {
  applySurfaceTextureToMaterial,
  getProcessedSurfaceTextures,
} from '../rendering/customTextureManager';
import { getCachedAssetSync } from '../rendering/gltfAssetManager';
import { getTerrainTextureAtlas } from '../rendering/proceduralTextures';
import { adaptMaterialForVisualStyle, attachBotwPainterlyShader } from '../rendering/botwStyleUtils';
import { applyWorldSnowRgbTsl } from '../world/snowWeatherSystem';
import {
  deriveNormalMapFromImageTexture,
  getProceduralCanopyBaseTextures,
  getProceduralFoliageTextures,
  getProceduralLeafBladeTextures,
  getProceduralPineFrondTextures,
} from './treeBarkTextures';
import {
  buildProceduralTreeBase,
  createTreePrng,
  hashTreeSeed,
  type BranchAnchor,
  type BuiltTreeBase,
} from './treeBaseBuilder';
import { createSculptedCanopyLobeGeometry, stitchGridSeamNormals } from './treeGeometry';
import { resolveTreeMossSettings, shouldTreeHaveMoss } from '../../data/canopyEnginePresets';
import {
  applyVertexPaintStrokesToObject,
  prepareObjectForVertexPainting,
} from '../rendering/vertexPainter';
import {
  applyDegradeLayersTsl,
  applyDegradeRoughnessTsl,
  applyHsvShiftLinearTsl,
  applyWearDingsScratchesTsl,
  safeMaterialReference,
  upgradeToNodeMaterial,
} from '../rendering/nodeMaterialUtils';
import { buildEzTreeGroup } from './ezTreeBuilder';
import type { BatchEntryRef } from './batchedScatterBuilder';

export interface CanopyPuffTransform {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  /** Per-puff HSV offset: [hueDelta (-0.5..0.5), satDelta (-1..1), valDelta (-1..1)] */
  hsvShift: [number, number, number];
}

export interface GeneratedTreeCanopyLayout {
  puffs: CanopyPuffTransform[];
  crownBaseY: number;
}

export interface NormalizedCanopyPrimitive {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  isFallback: boolean;
}

export interface BuiltSingleTreeResult {
  group: THREE.Group;
  colorHex: string;
}

const DEFAULT_WEATHER_WIND_UNIFORM = uniform(1.0);
const _defaultZeroVec3 = new THREE.Vector3(0, 0, 0);
const _floatUniformCache = new WeakMap<object, typeof DEFAULT_WEATHER_WIND_UNIFORM>();
const _uniformObjIds = new WeakMap<object, number>();
let _nextUniformObjId = 1;

function getUniformObjId(u: object): number {
  let id = _uniformObjIds.get(u);
  if (!id) {
    id = _nextUniformObjId++;
    _uniformObjIds.set(u, id);
  }
  return id;
}

const _canopyPosNodeCache = new Map<string, ReturnType<typeof vec3>>();
const _canopyColorNodeCache = new Map<string, ReturnType<typeof vec4>>();
const _leafFlutterPosNodeCache = new Map<string, ReturnType<typeof vec3>>();

function asFloatUniformNode(u: { value: number }): typeof DEFAULT_WEATHER_WIND_UNIFORM {
  if ((u as unknown as { isNode?: boolean })?.isNode) {
    return u as typeof DEFAULT_WEATHER_WIND_UNIFORM;
  }
  const existing = _floatUniformCache.get(u);
  if (existing) return existing;
  const created = uniform(u.value);
  _floatUniformCache.set(u, created);
  return created;
}

/**
 * Computes a live wind multiplier from scene weather pattern + wind strength slider
 * so canopy clouds and 3D contour leaves flutter and bend realistically when weather changes!
 */
export function computeWeatherWindFactor(
  weather?: GameLevel['weather'],
  wind = 0.5
): number {
  const w = THREE.MathUtils.clamp(wind ?? 0.5, 0, 2.5);
  const base = 0.32 + w * 1.15;
  if (weather === 'storm') return base * 2.85;
  if (weather === 'rain') return base * 2.15;
  if (weather === 'leaves') return base * 1.85;
  if (weather === 'snow') return base * 1.32;
  if (weather === 'fireflies') return base * 0.62;
  return base;
}

/**
 * Deterministically generates overlapping squished canopy puffs for Oak / Fantasy / Custom trees,
 * anchoring naturally over the trunk and major branch cradle.
 */
export function generateTreeCanopyLayout(
  config: StylizedCanopyConfig,
  treeKey: string,
  branchTips?: THREE.Vector3[],
  base?: BuiltTreeBase
): GeneratedTreeCanopyLayout {
  const rand = createTreePrng(hashTreeSeed(treeKey, config.seed));
  const minP = Math.max(1, Math.min(12, Math.round(Math.min(config.minPuffs, config.maxPuffs))));
  const maxP = Math.max(minP, Math.min(12, Math.round(Math.max(config.minPuffs, config.maxPuffs))));
  const rolledPuffCount = minP + Math.floor(rand() * (maxP - minP + 1));

  const heightJitter = (rand() - 0.5) * 2 * config.heightVariation;
  const minCrownBaseY = base ? Math.max(2.6, base.trunkTopY * 0.76) : 2.6;
  const crownBaseY = Math.max(minCrownBaseY, config.canopyHeight * 0.74 + heightJitter);

  const baseHueNorm = config.hueShift / 360;
  const treeHueOffset = (rand() - 0.5) * 2 * (config.hueVariation / 360);
  const treeValOffset = (rand() - 0.5) * 2 * config.valueVariation;

  const spacingMult = THREE.MathUtils.lerp(
    1.22,
    0.42,
    THREE.MathUtils.clamp(config.overlapTightness, 0, 1)
  );
  const startAngle = rand() * Math.PI * 2;
  const windDirAngle = rand() * Math.PI * 2;
  const tiltRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(config.tiltAmount, 0, 45));

  const branchAttach = THREE.MathUtils.clamp(config.canopyBranchAttach ?? 0.72, 0, 1);
  const branchCanopyScale = THREE.MathUtils.clamp(config.branchCanopyScale ?? 0.68, 0.35, 1.0);

  // Prominent main branches emanating from the trunk (sorted longest/thickest first)
  const anchors: BranchAnchor[] = base?.branchAnchors ?? [];
  const trunkApex = base ? base.trunkCurve.getPointAt(1) : new THREE.Vector3(0, crownBaseY, 0);
  const crownHeightOffset = base ? crownBaseY - (base.trunkTopY + 0.35) : 0;

  // Guarantee EVERY main branch emanating from the trunk receives its own canopy sphere (or cluster of spheres)!
  const useBranchCrowns = branchAttach > 0.04 && anchors.length > 0;
  const centralCrownCount = useBranchCrowns
    ? Math.max(1, Math.min(2, Math.round(rolledPuffCount * 0.34)))
    : rolledPuffCount;
  const puffCount = useBranchCrowns
    ? Math.min(18, Math.max(rolledPuffCount, centralCrownCount + anchors.length))
    : rolledPuffCount;

  // Fallback cradle offset when no branchAnchors provided
  let cradleX = trunkApex.x;
  let cradleZ = trunkApex.z;
  if (!base && branchTips && branchTips.length > 0) {
    cradleX = 0;
    cradleZ = 0;
    for (const tip of branchTips) {
      cradleX += tip.x;
      cradleZ += tip.z;
    }
    cradleX /= branchTips.length;
    cradleZ /= branchTips.length;
  }

  const maxProminence =
    anchors.length > 0 ? Math.max(0.01, anchors[0].length * anchors[0].thickness) : 1;

  const rawPuffs: {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rx: number;
    ry: number;
    rz: number;
    microHue: number;
    microVal: number;
  }[] = [];

  for (let i = 0; i < puffCount; i++) {
    const t = puffCount > 1 ? i / (puffCount - 1) : 0;
    const isHero = i === 0;
    const isBranchPuff = useBranchCrowns && i >= centralCrownCount;
    const angle = startAngle + i * 2.3999632 + (rand() - 0.5) * 0.55;

    let assignedBranch: BranchAnchor | null = null;
    let branchSubIdx = 0;
    if (isBranchPuff) {
      const bSlot = i - centralCrownCount;
      // Cover EVERY main branch 1-to-1 first, then add secondary spheres onto prominent branches
      assignedBranch = anchors[bSlot % anchors.length];
      branchSubIdx = Math.floor(bSlot / anchors.length);
    }

    const sizeContrast = isHero
      ? 1.0 + config.sizeVariation * (0.18 + rand() * 0.25)
      : 1.0 + (rand() * 2 - 1.1) * config.sizeVariation * 0.48;

    // Secondary main-branch canopies are naturally slightly smaller than the main central canopy!
    let branchScaleFactor = 1.0;
    if (assignedBranch) {
      const promNorm = THREE.MathUtils.clamp(
        (assignedBranch.length * assignedBranch.thickness) / maxProminence,
        0.35,
        1.0
      );
      const secondaryPenalty = branchSubIdx > 0 ? 0.84 : 1.0;
      const targetBranchScale =
        branchCanopyScale * (0.84 + promNorm * 0.24) * secondaryPenalty;
      branchScaleFactor = THREE.MathUtils.lerp(1.0, targetBranchScale, branchAttach);
    }

    const baseSize = Math.max(
      0.28,
      config.basePuffSize * Math.max(0.45, sizeContrast) * branchScaleFactor
    );

    const squishJitter = 1 + (rand() - 0.5) * 2 * config.squishVariation;
    let syFactor = THREE.MathUtils.clamp(config.squishY * squishJitter, 0.28, 2.2);
    if (config.silhouette === 'umbrella') syFactor *= 0.84;
    if (config.silhouette === 'cypress') syFactor *= 1.18;
    if (config.silhouette === 'tiered') syFactor *= 0.78;

    const ovalAxisFlip = rand() > 0.5 ? 1 : -1;
    const ovalStrength = config.ovalnessXZ * (0.4 + rand() * 0.6);
    const ovalX = ovalAxisFlip > 0 ? 1 + ovalStrength * 0.55 : 1 - ovalStrength * 0.38;
    const ovalZ = ovalAxisFlip > 0 ? 1 - ovalStrength * 0.38 : 1 + ovalStrength * 0.55;

    const sx = Math.max(
      0.24,
      baseSize * ovalX * (1 + (rand() - 0.5) * config.squishVariation * 0.45)
    );
    const sy = Math.max(0.24, baseSize * syFactor);
    const sz = Math.max(
      0.24,
      baseSize * ovalZ * (1 + (rand() - 0.5) * config.squishVariation * 0.45)
    );

    // 1. Compute classic central-mass silhouette position
    let px = cradleX * 0.8;
    let py = crownBaseY;
    let pz = cradleZ * 0.8;

    if (config.silhouette === 'dome') {
      if (isHero) {
        const r = config.clusterSpread * 0.12 * spacingMult;
        px += Math.cos(angle) * r;
        pz += Math.sin(angle) * r;
        py += config.verticalSpread * (0.28 + rand() * 0.2);
      } else {
        const ringR = config.clusterSpread * spacingMult * (0.62 + rand() * 0.48);
        px += Math.cos(angle) * ringR;
        pz += Math.sin(angle) * ringR;
        const yArc = i === puffCount - 1 && puffCount >= 4 ? 0.52 : -0.32 + rand() * 0.72;
        py += yArc * config.verticalSpread;
      }
    } else if (config.silhouette === 'umbrella') {
      const ringR = isHero
        ? config.clusterSpread * 0.2 * spacingMult
        : config.clusterSpread * 1.24 * spacingMult * (0.68 + rand() * 0.42);
      px += Math.cos(angle) * ringR;
      pz += Math.sin(angle) * ringR;
      py += (isHero ? 0.22 : (rand() - 0.5) * 0.52) * config.verticalSpread;
    } else if (config.silhouette === 'cypress') {
      const stackT = puffCount > 1 ? i / (puffCount - 1) : 0.5;
      const taper = 1 - stackT * 0.45;
      const ringR = config.clusterSpread * 0.46 * spacingMult * taper * (0.35 + rand() * 0.75);
      px += Math.cos(angle) * ringR;
      pz += Math.sin(angle) * ringR;
      py += (stackT - 0.35) * config.verticalSpread * 1.95;
    } else if (config.silhouette === 'tiered') {
      const tier = i % Math.min(3, Math.max(2, Math.ceil(puffCount / 2)));
      const ringR =
        tier === 0 && isHero
          ? config.clusterSpread * 0.22 * spacingMult
          : config.clusterSpread *
            1.12 *
            spacingMult *
            (0.55 + (1 - tier * 0.22) * (0.35 + rand() * 0.35));
      px += Math.cos(angle) * ringR;
      pz += Math.sin(angle) * ringR;
      py += (tier - 0.65) * config.verticalSpread * 0.72 + (rand() - 0.5) * 0.16;
    } else {
      const drift = (0.28 + t * 0.95) * config.clusterSpread * spacingMult;
      const sideJitter = (rand() - 0.5) * config.clusterSpread * spacingMult * 0.9;
      px += Math.cos(windDirAngle) * drift - Math.sin(windDirAngle) * sideJitter;
      pz += Math.sin(windDirAngle) * drift + Math.cos(windDirAngle) * sideJitter;
      py += (isHero ? 0.26 : (rand() - 0.42) * 0.95) * config.verticalSpread;
    }

    // 2. When branch attachment is active, seat branch puffs cleanly onto prominent main branches!
    if (assignedBranch) {
      // Cradle the puff around the outer 78% of the branch (between mid and tip) so wood flows directly into foliage
      const seat = assignedBranch.mid.clone().lerp(assignedBranch.tip, 0.72);
      const subOffsetR =
        branchSubIdx > 0 ? baseSize * (0.48 + (1 - config.overlapTightness) * 0.38) : baseSize * 0.14;
      const subAngle = assignedBranch.yaw + (branchSubIdx % 2 === 0 ? 0.75 : -0.75) + (rand() - 0.5) * 0.6;

      const bx = seat.x + Math.cos(subAngle) * subOffsetR;
      const bz = seat.z + Math.sin(subAngle) * subOffsetR;
      // Follow branch elevation while honoring user canopyHeight adjustment gently
      const by =
        seat.y +
        sy * 0.32 +
        crownHeightOffset * 0.42 +
        (branchSubIdx > 0 ? (rand() - 0.35) * 0.28 : 0.08);

      px = THREE.MathUtils.lerp(px, bx, branchAttach);
      py = THREE.MathUtils.lerp(py, by, branchAttach);
      pz = THREE.MathUtils.lerp(pz, bz, branchAttach);
    }

    const minPuffUndersideY = base ? Math.max(3.25, base.trunkTopY * 0.62) : 3.25;
    py = Math.max(py, minPuffUndersideY + sy * 0.85);

    rawPuffs.push({
      x: px,
      y: py,
      z: pz,
      sx,
      sy,
      sz,
      rx: (rand() - 0.5) * 2 * tiltRad,
      ry: rand() * Math.PI * 2,
      rz: (rand() - 0.5) * 2 * tiltRad,
      microHue: (rand() - 0.5) * 2 * (config.hueVariation / 360) * 0.45,
      microVal: (rand() - 0.5) * 2 * config.valueVariation * 0.45,
    });
  }

  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of rawPuffs) {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanY = Math.max(0.25, maxY - minY);

  const puffs: CanopyPuffTransform[] = rawPuffs.map((p) => {
    const heightNorm = ((p.y - minY) / spanY) * 2 - 1;
    const sunVal = heightNorm * config.sunCrownGradient * 0.34;
    const sunHue = heightNorm * config.sunCrownGradient * -0.025;

    return {
      x: p.x,
      y: p.y,
      z: p.z,
      scaleX: p.sx,
      scaleY: p.sy,
      scaleZ: p.sz,
      rotX: p.rx,
      rotY: p.ry,
      rotZ: p.rz,
      hsvShift: [
        baseHueNorm + treeHueOffset + p.microHue + sunHue,
        config.saturationShift,
        config.valueShift + treeValOffset + p.microVal + sunVal,
      ],
    };
  });

  return { puffs, crownBaseY };
}

/**
 * Patches any standard/toon/physical material with perceptual GPU RGB<->HSV color shifting
 * + living wind sway shader!
 */
export function patchCanopyMaterial(
  mat: THREE.Material,
  opts: {
    instanced: boolean;
    timeUniform: { value: number };
    windAmp: number;
    weatherWindUniform?: { value: number };
    uniformHsvShift?: THREE.Vector3;
    windTipFactor?: number;
    enableVertexPaintHsv?: boolean;
    usePerVertexHsvAttr?: boolean;
    isLeafCard?: boolean;
    isEvergreen?: boolean;
  }
): NodeMaterial {
  const {
    instanced,
    timeUniform,
    windAmp,
    weatherWindUniform = DEFAULT_WEATHER_WIND_UNIFORM,
    uniformHsvShift,
    windTipFactor = 0.065,
    enableVertexPaintHsv = false,
    usePerVertexHsvAttr = false,
    isLeafCard = false,
    isEvergreen = false,
  } = opts;

  const hadVertexColors = Boolean((mat as THREE.MeshStandardMaterial).vertexColors);
  const nodeMat = upgradeToNodeMaterial(mat);
  if (nodeMat !== mat) {
    mat.dispose();
  }

  if (enableVertexPaintHsv) {
    nodeMat.userData.hasVertexPaintHsv = true;
  }

  // Store per-material parameters on userData and read them via materialReference so every
  // puff and tree shares ONE compiled WGSL shader instead of compiling 200-400 unique pipelines.
  nodeMat.userData.uWindAmp = windAmp;
  nodeMat.userData.uWindTipFactor = windTipFactor;
  nodeMat.userData.uHsvShift = (uniformHsvShift ?? _defaultZeroVec3).clone();

  const uTime = asFloatUniformNode(timeUniform);
  const uWeatherWind = asFloatUniformNode(weatherWindUniform);
  const timeId = getUniformObjId(uTime);
  const windId = getUniformObjId(uWeatherWind);

  const posKey = `${instanced ? 'i' : 'u'}|${timeId}|${windId}`;
  let cachedPosNode = _canopyPosNodeCache.get(posKey);
  if (!cachedPosNode) {
    const uWindAmp = safeMaterialReference('userData.uWindAmp', 'float', 0) as unknown as ReturnType<
      typeof float
    >;
    const uWindScale = safeMaterialReference(
      'userData.uWindTipFactor',
      'float',
      0.065
    ) as unknown as ReturnType<typeof float>;
    const cEffWind = uWindAmp.mul(uWeatherWind);

    const cOrigin = instanced
      ? modelWorldMatrix.mul(vec4(positionLocal, 1.0)).xyz
      : modelWorldMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    const cPhase = instanced
      ? cOrigin.x.mul(0.42).add(cOrigin.z.mul(0.37)).add(cOrigin.y.mul(0.65))
      : cOrigin.x
          .mul(0.42)
          .add(cOrigin.z.mul(0.37))
          .add(cOrigin.y.mul(0.65))
          .add(positionGeometry.y.mul(0.7));
    const cRadial = clamp(length(vec2(positionGeometry.x, positionGeometry.z)).mul(0.65).add(0.35), 0.25, 1.6);
    // Coherent rolling wind wave train aligned with meadow grass wind (dir = (0.84, 0.54))
    const waveFront = sin(cOrigin.x.mul(0.092).add(cOrigin.z.mul(0.059)).sub(uTime.mul(2.35))).mul(0.5).add(0.5);
    const waveSurge = smoothstep(0.22, 0.82, waveFront).mul(0.85).add(0.55);
    const cGust = sin(uTime.mul(2.05).add(cPhase))
      .add(sin(uTime.mul(3.6).add(cPhase.mul(1.35))).mul(0.42))
      .add(waveFront.sub(0.35).mul(0.95));
    const dx = cGust.mul(cEffWind).mul(uWindScale.mul(1.24)).mul(cRadial).mul(waveSurge);
    const dz = cos(uTime.mul(1.65).add(cPhase.mul(0.9)))
      .add(waveFront.sub(0.35).mul(0.62))
      .mul(cEffWind)
      .mul(uWindScale.mul(0.88))
      .mul(cRadial)
      .mul(waveSurge);
    const dy = sin(uTime.mul(2.45).add(cPhase)).mul(cEffWind).mul(uWindScale.mul(0.28)).mul(cRadial);
    cachedPosNode = positionLocal.add(vec3(dx, dy, dz)) as unknown as ReturnType<typeof vec3>;
    _canopyPosNodeCache.set(posKey, cachedPosNode);
  }
  nodeMat.positionNode = cachedPosNode;

  if (hadVertexColors) {
    nodeMat.vertexColors = false;
    nodeMat.userData._vpBakedVertexColors = true;
  }

  const useAttrShift = instanced || usePerVertexHsvAttr;
  const colKey = `${hadVertexColors ? 'vc' : 'nvc'}|${useAttrShift ? 'a' : 'u'}|${enableVertexPaintHsv ? 'vp2' : 'nvp'}|${isLeafCard ? 'lf' : 'cn'}|${isEvergreen ? 'eg' : 'dec'}`;
  let cachedColorNode = _canopyColorNodeCache.get(colKey);
  if (!cachedColorNode) {
    const rgbNode = hadVertexColors
      ? materialColor.rgb.mul(vertexColor().rgb)
      : materialColor.rgb;
    const baseShift = useAttrShift
      ? attribute('aHsvShift', 'vec3')
      : (safeMaterialReference('userData.uHsvShift', 'vec3', _defaultZeroVec3) as unknown as ReturnType<
          typeof vec3
        >);
    const totalShift = enableVertexPaintHsv
      ? baseShift.add(attribute('aPaintHsv', 'vec3'))
      : baseShift;

    const shiftedRgb = applyHsvShiftLinearTsl(rgbNode, totalShift);
    const degradedRgb = enableVertexPaintHsv
      ? applyDegradeLayersTsl(
          shiftedRgb.rgb,
          attribute('aDegrade0', 'vec4').x,
          attribute('aDegrade0', 'vec4').y,
          attribute('aDegrade0', 'vec4').z,
          attribute('aDegrade0', 'vec4').w,
          attribute('aDegrade1', 'vec4').x,
          attribute('aDegrade1', 'vec4').y,
          attribute('aDegrade1', 'vec4').z,
          attribute('aDegrade1', 'vec4').w,
          attribute('aDegradeWet', 'float')
        )
      : shiftedRgb.rgb;
    const uWearFactor = safeMaterialReference('userData.uWearFactor', 'float', 0) as unknown as ReturnType<typeof float>;
    const finalRgb = applyWorldSnowRgbTsl(
      applyWearDingsScratchesTsl(degradedRgb, clamp(uWearFactor, 0.0, 1.0)),
      { isFoliage: true, isLeafCard, isEvergreen }
    );
    cachedColorNode = vec4(finalRgb, materialOpacity);
    _canopyColorNodeCache.set(colKey, cachedColorNode);
  }
  nodeMat.colorNode = cachedColorNode;

  if (enableVertexPaintHsv && 'roughnessNode' in nodeMat) {
    const deg0 = attribute('aDegrade0', 'vec4');
    const deg1 = attribute('aDegrade1', 'vec4');
    const degWet = attribute('aDegradeWet', 'float');
    (nodeMat as unknown as { roughnessNode: unknown }).roughnessNode = applyDegradeRoughnessTsl(
      materialRoughness,
      deg0.x,
      deg0.y,
      deg0.z,
      deg0.w,
      deg1.x,
      deg1.y,
      deg1.z,
      deg1.w,
      degWet
    );
  }

  nodeMat.userData.__canopyWeatherReady = true;
  if (typeof nodeMat.userData.uWearFactor !== 'number') {
    nodeMat.userData.uWearFactor = 0;
  }

  attachBotwPainterlyShader(nodeMat, {
    isFoliage: true,
    rimStrengthScale: 0.9,
    shadowLiftScale: 0.85,
    translucencyScale: 1.0,
    skipWorldSnow: true,
  });
  nodeMat.needsUpdate = true;
  return nodeMat;
}

function adaptMaterialForStyle(
  src: THREE.Material,
  style: VisualStyleId,
  bumpStrength = 0
): THREE.Material {
  const cloned = src.clone();
  const std = cloned as THREE.MeshStandardMaterial;

  // Derive a crisp Sobel tangent-space normal map from the diffuse texture when Bump Strength > 0
  if (bumpStrength > 0.01) {
    if (std.map && !std.normalMap) {
      const derivedNormal = deriveNormalMapFromImageTexture(std.map);
      if (derivedNormal) {
        std.normalMap = derivedNormal;
      } else {
        std.bumpMap = std.map;
        std.bumpScale = bumpStrength * 0.45;
      }
    }
    if (std.normalMap) {
      const nScale = bumpStrength * 2.4;
      std.normalScale = new THREE.Vector2(nScale, nScale);
    } else if (std.bumpMap) {
      std.bumpScale = bumpStrength * 0.45;
    }
  } else {
    if (std.normalMap) {
      std.normalScale = new THREE.Vector2(0, 0);
    }
    if (std.bumpMap) {
      std.bumpScale = 0;
    }
  }

  const adapted = adaptMaterialForVisualStyle(cloned, style, {
    isFoliage: true,
    rimStrengthScale: 0.9,
    shadowLiftScale: 0.85,
  });
  if (adapted !== cloned) {
    cloned.dispose();
  }
  return adapted;
}

/**
 * Extracts normalized unit-radius primitives from an imported GLB (canopy sphere or fruit),
 * or builds a rich textured Oak/Fantasy sculpted canopy puff with texture-guided bump!
 */
export function extractNormalizedCanopyPrimitives(
  assetId: string | undefined,
  style: VisualStyleId,
  config: StylizedCanopyConfig,
  fallbackBaseColor?: string,
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>,
  detail: 'studio' | 'forest' = 'studio'
): NormalizedCanopyPrimitive[] {
  const bumpStrength = config.foliageBumpStrength ?? 0.56;
  const customCanopyTex =
    config.canopyTexture?.enabled && config.canopyTexture.textureId
      ? config.canopyTexture
      : sceneryTextures?.treeCanopy?.enabled && sceneryTextures.treeCanopy.textureId
      ? sceneryTextures.treeCanopy
      : undefined;

  if (assetId) {
    const cached = getCachedAssetSync(assetId);
    if (cached) {
      cached.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cached.scene);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        const radius = Math.max(0.001, Math.max(size.x, size.y, size.z) * 0.5);
        const invScale = 1 / radius;

        const normMatrix = new THREE.Matrix4()
          .makeScale(invScale, invScale, invScale)
          .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));

        const primitives: NormalizedCanopyPrimitive[] = [];
        cached.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const geo = mesh.geometry.clone();
          const bake = normMatrix.clone().multiply(mesh.matrixWorld);
          geo.applyMatrix4(bake);
          if (!geo.attributes.normal) {
            geo.computeVertexNormals();
          }

          const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const mat = rawMat
            ? adaptMaterialForStyle(rawMat, style, bumpStrength)
            : new THREE.MeshStandardMaterial({
                color: fallbackBaseColor ?? config.foliageBaseColor ?? '#56A946',
                roughness: 0.78,
              });

          // Allow custom seamless canopy texture to skin uploaded GLB treetop spheres too!
          if (
            customCanopyTex &&
            (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshToonMaterial)
          ) {
            applySurfaceTextureToMaterial(mat, customCanopyTex, {
              baseTintHex: fallbackBaseColor ?? config.foliageBaseColor ?? '#4EA343',
              isToon: style === 'celToon',
            });
          }

          primitives.push({
            geometry: geo,
            material: mat,
            isFallback: false,
          });
        });

        if (primitives.length > 0) {
          return primitives;
        }
      }
    }
  }

  // Stylized sculpted foliage puff using custom seamless texture, clean leaf-free grain/noise base, OR procedural foliage!
  const texStyle = config.foliageTextureStyle ?? 'cleanBase';
  const baseColor = fallbackBaseColor ?? config.foliageBaseColor ?? '#4EA343';
  const canopyNoiseStrength = 0.38 + THREE.MathUtils.clamp(config.canopyNoise ?? 0.68, 0, 1) * 1.15;
  const geo =
    detail === 'forest'
      ? createSculptedCanopyLobeGeometry(1.0, 1.0, 1.0, 1.0, 2.4, 10, 7, 2.4, 1.8, canopyNoiseStrength)
      : createSculptedCanopyLobeGeometry(1.0, 1.0, 1.0, 1.0, 2.4, 22, 16, 2.4, 1.8, canopyNoiseStrength);
  const isFantasy = config.treeType === 'fantasy';

  if (customCanopyTex) {
    const customMat =
      style === 'celToon'
        ? new THREE.MeshToonMaterial({
            color: '#FFFFFF',
            gradientMap: getTerrainTextureAtlas().toonGradient,
          })
        : new THREE.MeshStandardMaterial({
            color: '#FFFFFF',
            roughness: customCanopyTex.roughness ?? (isFantasy ? 0.72 : 0.88),
            metalness: isFantasy ? 0.04 : 0.0,
            envMapIntensity: isFantasy ? 0.5 : 0.32,
            emissive: isFantasy ? new THREE.Color('#2E648F') : new THREE.Color('#000000'),
            emissiveIntensity: isFantasy ? 0.25 : 0,
          });
    if (
      applySurfaceTextureToMaterial(customMat, customCanopyTex, {
        baseTintHex: baseColor,
        isToon: style === 'celToon',
      })
    ) {
      return [{ geometry: geo, material: customMat, isFallback: true }];
    }
    customMat.dispose();
  }

  if (texStyle === 'cleanBase') {
    const pattern = config.canopyBasePattern ?? 'noise';
    const grainStr = config.canopyBaseGrainStrength ?? 0.5;
    const grainScale = config.canopyBaseGrainScale ?? 1.25;
    const { map, normalMap } = getProceduralCanopyBaseTextures(pattern, grainStr, grainScale);
    const nScale = bumpStrength * 1.25;
    const mat =
      style === 'celToon'
        ? new THREE.MeshToonMaterial({
            color: '#FFFFFF',
            vertexColors: true,
            map,
            normalMap: bumpStrength > 0.01 ? normalMap : null,
            normalScale: new THREE.Vector2(nScale * 0.8, nScale * 0.8),
            gradientMap: getTerrainTextureAtlas().toonGradient,
          })
        : new THREE.MeshStandardMaterial({
            color: '#FFFFFF',
            vertexColors: true,
            map,
            normalMap: bumpStrength > 0.01 ? normalMap : null,
            normalScale: new THREE.Vector2(nScale, nScale),
            roughness: isFantasy ? 0.72 : 0.88,
            metalness: isFantasy ? 0.04 : 0.0,
            envMapIntensity: isFantasy ? 0.5 : 0.32,
            emissive: isFantasy ? new THREE.Color('#26557B') : new THREE.Color('#000000'),
            emissiveIntensity: isFantasy ? 0.22 : 0,
          });
    mat.userData.isCleanCanopyBase = true;
    return [{ geometry: geo, material: mat, isFallback: true }];
  }

  const { map, normalMap } = getProceduralFoliageTextures(texStyle, baseColor);
  const nScale = bumpStrength * 1.0;
  const mat =
    style === 'celToon'
      ? new THREE.MeshToonMaterial({
          color: '#FFFFFF',
          map,
          normalMap: bumpStrength > 0.01 ? normalMap : null,
          normalScale: new THREE.Vector2(nScale * 0.8, nScale * 0.8),
          gradientMap: getTerrainTextureAtlas().toonGradient,
        })
      : new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          map,
          normalMap: bumpStrength > 0.01 ? normalMap : null,
          normalScale: new THREE.Vector2(nScale, nScale),
          roughness: isFantasy ? 0.72 : 0.86,
          metalness: isFantasy ? 0.04 : 0.0,
          envMapIntensity: isFantasy ? 0.5 : 0.32,
          emissive: isFantasy ? new THREE.Color('#2E648F') : new THREE.Color('#000000'),
          emissiveIntensity: isFantasy ? 0.25 : 0,
        });

  return [{ geometry: geo, material: mat, isFallback: true }];
}

/**
 * Builds a single closed, plump, pillowy 3D stylized pine leaf-lobe growing along +Z
 * with verified outward triangle winding, rounded tip dome, and vivid per-vertex gradient!
 */
function createSculptedPineLobeGeometry(opts: {
  length: number;
  width: number;
  thickness: number;
  droopDrop: number;
  archLift: number;
  lengthSegs?: number;
  radialSegs?: number;
  fullUnderside?: boolean;
  skipBaseCap?: boolean;
}): THREE.BufferGeometry {
  const {
    length,
    width,
    thickness,
    droopDrop,
    archLift,
    lengthSegs = 5,
    radialSegs = 6,
    fullUnderside = false,
    skipBaseCap = false,
  } = opts;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // Ring vertices along spine s in [0..1)
  for (let r = 0; r <= lengthSegs; r++) {
    const s = r / lengthSegs;
    const zPos = s * length;

    // Soft arched cushion spine: rises gently near shoulder, then sweeps up or drapes smoothly downward
    const spineY = archLift * Math.sin(s * Math.PI * 0.78) - droopDrop * Math.pow(s, 1.48);

    // Paddle-shaped plump silhouette with a soft rounded pill tip (never needle-sharp!)
    const baseSwell = 0.42 + 0.58 * Math.sin(Math.min(1, s * 1.45) * Math.PI * 0.5);
    const tipRound = r === lengthSegs ? 0.24 : Math.sin(Math.pow(1 - s * 0.94, 0.52) * Math.PI * 0.5);
    const rx = Math.max(0.018, width * 0.5 * baseSwell * tipRound);

    const thickProfile =
      r === lengthSegs
        ? 0.22
        : (0.58 + 0.48 * Math.sin(s * Math.PI * 0.86)) * Math.pow(1 - s * 0.76, 0.36);
    const ry = Math.max(0.016, thickness * 0.5 * thickProfile);

    for (let j = 0; j <= radialSegs; j++) {
      const uFrac = j / radialSegs;
      const theta = uFrac * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      // Plump domed upper ridge, fuller underside when leaves tilt upward so both sides read sculptural
      const domeMult = sinT >= 0 ? 1.14 + 0.08 * sinT * sinT : fullUnderside ? 0.92 : 0.76;
      const px = cosT * rx;
      const py = spineY + sinT * ry * domeMult;
      const pz = zPos;

      positions.push(px, py, pz);
      uvs.push(uFrac * 1.4, s * 1.6);
      colors.push(1, 1, 1);
    }
  }

  // Verified outward-facing tube quads: (a, b, d) & (b, c, d)
  const stride = radialSegs + 1;
  for (let r = 0; r < lengthSegs; r++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = r * stride + j;
      const b = r * stride + j + 1;
      const c = (r + 1) * stride + j + 1;
      const d = (r + 1) * stride + j;
      indices.push(a, b, d, b, c, d);
    }
  }

  // Rounded tip dome apex (+Z outward)
  const tipY = archLift * Math.sin(Math.PI * 0.78) - droopDrop - thickness * 0.02;
  const tipZ = length + Math.min(width, thickness) * 0.16;
  const tipIdx = positions.length / 3;
  positions.push(0, tipY, tipZ);
  uvs.push(0.5, 1.65);
  colors.push(1, 1, 1);

  const lastRing = lengthSegs * stride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(lastRing + j, lastRing + j + 1, tipIdx);
  }

  // Base cap (-Z outward, tucked cleanly inside trunk)
  if (!skipBaseCap) {
    const baseIdx = positions.length / 3;
    positions.push(0, 0, -thickness * 0.12);
    uvs.push(0.5, 0);
    colors.push(1, 1, 1);

    for (let j = 0; j < radialSegs; j++) {
      indices.push(baseIdx, j + 1, j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  stitchGridSeamNormals(geo, radialSegs, lengthSegs);
  return geo;
}

const _srgbA = { r: 0, g: 0, b: 0 };
const _srgbB = { r: 0, g: 0, b: 0 };

/**
 * Perceptual sRGB-space color interpolation converted back into Three.js linear RGB,
 * so top-to-bottom gradients look genuinely 50/50 balanced and vivid across any color pair.
 */
function lerpColorSRGB(a: THREE.Color, b: THREE.Color, t: number, out: THREE.Color): THREE.Color {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  a.getRGB(_srgbA, THREE.SRGBColorSpace);
  b.getRGB(_srgbB, THREE.SRGBColorSpace);
  out.setRGB(
    _srgbA.r + (_srgbB.r - _srgbA.r) * clamped,
    _srgbA.g + (_srgbB.g - _srgbA.g) * clamped,
    _srgbA.b + (_srgbB.b - _srgbA.b) * clamped,
    THREE.SRGBColorSpace
  );
  return out;
}

/**
 * Builds a single lush stylized 3D Pine Frond-Bough composed of 5 (or 3) overlapping plump
 * fanned leaf-lobes with crisp scalloped shadow valleys.
 */
function createSculptedPineFrondGeometry(opts: {
  length: number;
  width: number;
  thickness: number;
  droop: number;
  shape: ConiferShapeStyle;
  lobeCount: 3 | 5;
  rand: () => number;
  lengthSegs?: number;
  radialSegs?: number;
  skipBaseCap?: boolean;
}): THREE.BufferGeometry {
  const { length, width, thickness, droop, shape, lobeCount, rand } = opts;
  const lobeLengthSegs = opts.lengthSegs ?? 5;
  const lobeRadialSegs = opts.radialSegs ?? 6;
  const skipBaseCap = Boolean(opts.skipBaseCap);

  // Shape modifies droop subtly while preserving full -1 (nearly vertical up) .. +1 (heavy downward droop) authority
  const shapeDroopOffset =
    shape === 'weeping'
      ? 0.16
      : shape === 'snowDroop'
      ? 0.12
      : shape === 'spire'
      ? 0.06
      : 0;
  const effectiveDroop =
    droop < 0
      ? droop
      : shape === 'flatBough'
      ? droop * 0.45
      : THREE.MathUtils.clamp(droop + shapeDroopOffset * droop, -1, 1.15);

  // Upward spread (< 0) curves gently skyward; level (0) is flat; downward (> 0) drapes naturally
  const archLift =
    effectiveDroop < 0
      ? length * (0.04 + Math.abs(effectiveDroop) * 0.05)
      : shape === 'flatBough'
      ? length * 0.06
      : length * 0.11;

  const droopDrop =
    effectiveDroop < 0
      ? length * (effectiveDroop * 0.24)
      : length * (0.06 + effectiveDroop * 0.54);

  const fullUnderside = droop < -0.15;

  const lobeSpecs =
    lobeCount === 5
      ? [
          // Central plump hero lobe
          { yaw: 0.0, lenM: 1.0, widM: 0.44, thkM: 1.0, yOff: 0.024, zStart: 0.0, pitchOff: 0.0 },
          // Inner flanking scallops
          { yaw: 0.34, lenM: 0.87, widM: 0.37, thkM: 0.88, yOff: -0.008, zStart: 0.05, pitchOff: 0.04 },
          { yaw: -0.34, lenM: 0.87, widM: 0.37, thkM: 0.88, yOff: -0.008, zStart: 0.05, pitchOff: 0.04 },
          // Outer shoulder scallops
          { yaw: 0.66, lenM: 0.68, widM: 0.31, thkM: 0.74, yOff: -0.036, zStart: 0.09, pitchOff: 0.08 },
          { yaw: -0.66, lenM: 0.68, widM: 0.31, thkM: 0.74, yOff: -0.036, zStart: 0.09, pitchOff: 0.08 },
        ]
      : [
          // Compact 3-lobe upper/narrow scallop frond
          { yaw: 0.0, lenM: 1.0, widM: 0.52, thkM: 1.0, yOff: 0.018, zStart: 0.0, pitchOff: 0.0 },
          { yaw: 0.38, lenM: 0.82, widM: 0.42, thkM: 0.84, yOff: -0.014, zStart: 0.04, pitchOff: 0.05 },
          { yaw: -0.38, lenM: 0.82, widM: 0.42, thkM: 0.84, yOff: -0.014, zStart: 0.04, pitchOff: 0.05 },
        ];

  const pitchDirSign = droop < 0 ? -0.5 : 1.0;

  const parts: THREE.BufferGeometry[] = [];
  for (const spec of lobeSpecs) {
    const lenJitter = 0.94 + rand() * 0.12;
    const widJitter = 0.94 + rand() * 0.12;
    const lobeGeo = createSculptedPineLobeGeometry({
      length: length * spec.lenM * lenJitter,
      width: width * spec.widM * widJitter,
      thickness: thickness * spec.thkM,
      droopDrop: droopDrop * spec.lenM,
      archLift: archLift * spec.lenM,
      lengthSegs: lobeLengthSegs,
      radialSegs: lobeRadialSegs,
      fullUnderside,
      skipBaseCap,
    });

    if (Math.abs(spec.pitchOff) > 0.001) {
      lobeGeo.rotateX(spec.pitchOff * pitchDirSign);
    }
    lobeGeo.rotateY(spec.yaw + (rand() - 0.5) * 0.05);
    lobeGeo.translate(0, spec.yOff * length, spec.zStart * length);
    parts.push(lobeGeo);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return (
    merged ??
    createSculptedPineLobeGeometry({
      length,
      width: width * 0.5,
      thickness,
      droopDrop,
      archLift,
      fullUnderside,
    })
  );
}

/**
 * Builds the wind-animated sculpted Stylized Pine / Conifer canopy made of distinct shingled
 * whorls of plump sculpted fronds + a soft pointed apex bud crown.
 * Supports:
 * - True post-transform world-Y Per-Tier Top-to-Bottom Gradient on EVERY individual tier
 * - Whole-Tree Top-to-Bottom Gradient spanning across ALL tiers as a whole
 * - Full bidirectional Leaf Angle / Droop (-1 nearly vertical upward .. 0 horizontal .. +1 steep droop)
 * - Configurable Leaves per Tier (circumference count 3..16)
 * - Layer Scarcity, Evergreen Shapes, and crisp Normal-Mapped Needle Relief
 */
function buildConiferCanopyGroup(
  config: StylizedCanopyConfig,
  base: BuiltTreeBase,
  treeKey: string,
  style: VisualStyleId,
  timeUniform: { value: number },
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>,
  enableVertexPaint = false,
  weatherWindUniform: { value: number } = DEFAULT_WEATHER_WIND_UNIFORM,
  instancedMaterial = false,
  detail: 'studio' | 'forest' = 'studio'
): { group: THREE.Group; colorHex: string } {
  const rand = createTreePrng(hashTreeSeed(`${treeKey}_conifer`, config.seed));
  const group = new THREE.Group();
  const isForest = detail === 'forest';

  const rawTierCount = Math.max(3, Math.min(11, Math.round(config.coniferTiers ?? 8)));
  const rawLeavesPerTier = Math.max(3, Math.min(16, Math.round(config.coniferLeavesPerTier ?? 7)));
  const leavesPerTier = isForest
    ? Math.max(3, Math.min(5, Math.round(rawLeavesPerTier * 0.56)))
    : rawLeavesPerTier;
  const shape: ConiferShapeStyle = config.coniferShape ?? 'classic';
  const scarcity = THREE.MathUtils.clamp(config.coniferScarcity ?? 0.16, 0, 1);
  const droop = THREE.MathUtils.clamp(config.coniferDroop ?? 0.34, -1.0, 1.0);
  const widthScale = Math.max(0.5, config.coniferWidth ?? 1.52);

  const perTierStrength = THREE.MathUtils.clamp(config.coniferGradientStrength ?? 0.92, 0, 1);
  const wholeStrength = THREE.MathUtils.clamp(config.coniferWholeGradientStrength ?? 0, 0, 1);

  const tierTopCol = new THREE.Color(config.coniferTopColor ?? '#98D45A');
  const tierBottomCol = new THREE.Color(config.coniferBottomColor ?? '#254F24');
  const wholeTopCol = new THREE.Color(config.coniferWholeTopColor ?? '#B8EA5C');
  const wholeBottomCol = new THREE.Color(config.coniferWholeBottomColor ?? '#173A24');

  const atlas = getTerrainTextureAtlas();
  const baseHueNorm = config.hueShift / 360;
  const treeHueJitter = (rand() - 0.5) * 2 * (config.hueVariation / 360);
  const treeValJitter = (rand() - 0.5) * 2 * config.valueVariation;

  // Allow boughs to sweep low near the forest floor (~0.52m) for lush, dense conifer groves
  const minCrownStartY = Math.max(0.52, base.trunkTopY * 0.1);
  const rawCanopyStart = config.canopyHeight ?? 1.9;
  const desiredCrownStartY = rawCanopyStart * 0.68;
  const crownStartY = Math.min(
    base.trunkTopY * 0.65,
    Math.max(minCrownStartY, desiredCrownStartY)
  );
  const crownTopY = Math.min(
    base.trunkTopY + 0.08,
    Math.max(crownStartY + 2.0, base.trunkTopY - 0.05)
  );
  const spanY = Math.max(1.8, crownTopY - crownStartY);
  // Automatically add extra bough whorls when foliage sweeps low so skirts stay lush and dense
  const autoTierBonus = spanY > 5.0 ? Math.min(3, Math.round((spanY - 4.6) * 0.75)) : 0;
  const effectiveTierCount = isForest
    ? Math.max(3, Math.min(7, Math.round((rawTierCount + autoTierBonus) * 0.68)))
    : Math.max(3, Math.min(12, rawTierCount + autoTierBonus));

  // Bidirectional leaf pitch angle:
  // droop = -1.0 -> -1.34 rad (~77 deg upward, nearly vertical!)
  // droop =  0.0 ->  0.00 rad (level horizontal spread)
  // droop = +1.0 -> +1.08..+1.26 rad (steep downward droop)
  const maxDownPitch =
    shape === 'flatBough'
      ? 0.68
      : shape === 'weeping'
      ? 1.24
      : shape === 'snowDroop'
      ? 1.18
      : shape === 'spire'
      ? 1.12
      : 1.04;
  const basePitch =
    droop < 0
      ? THREE.MathUtils.lerp(0.0, -1.34, Math.abs(droop))
      : THREE.MathUtils.lerp(0.0, maxDownPitch, droop);

  // Keep leaves distinct and crisp whether user picks 3 or 16 around the circumference
  const widthDensityScale = THREE.MathUtils.clamp(Math.sqrt(7 / leavesPerTier), 0.58, 1.35);

  interface TierBucket {
    geos: THREE.BufferGeometry[];
    spineX: number;
    spineZ: number;
    innerExcludeR: number;
  }
  const tierBuckets: TierBucket[] = [];
  const baseAzimuth = rand() * Math.PI * 2;

  for (let i = 0; i < effectiveTierCount; i++) {
    const frac = effectiveTierCount > 1 ? i / (effectiveTierCount - 1) : 1; // 0 = widest bottom skirt, 1 = upper crown
    const yCenter = crownStartY + frac * spanY;

    // Shape-aware radial silhouette envelope from wide bottom boughs to tapered spire
    let radiusEnv = Math.pow(1 - frac * 0.84, 0.82);
    if (shape === 'spire') radiusEnv = Math.pow(1 - frac * 0.88, 1.12) * 0.74;
    if (shape === 'flatBough') radiusEnv = (0.34 + (1 - frac) * 0.76) * 1.14;
    if (shape === 'weeping') radiusEnv = Math.pow(1 - frac * 0.8, 0.76) * 1.04;
    if (shape === 'snowDroop') radiusEnv = Math.pow(1 - frac * 0.83, 0.86) * 0.98;

    const boughLen = Math.max(0.32, widthScale * radiusEnv * 1.08);
    const frondWidth = boughLen * THREE.MathUtils.lerp(0.86, 0.74, scarcity) * widthDensityScale;
    const frondThick = Math.max(
      0.11,
      boughLen *
        THREE.MathUtils.lerp(0.24, 0.17, scarcity) *
        (shape === 'flatBough' ? 0.8 : 1.0) *
        THREE.MathUtils.clamp(Math.pow(7 / leavesPerTier, 0.25), 0.76, 1.16)
    );

    const trunkFrac = THREE.MathUtils.clamp(yCenter / Math.max(0.5, base.trunkTopY), 0, 1);
    const spinePt = base.trunkCurve.getPointAt(trunkFrac);
    const trunkR = Math.max(0.05, 0.2 * (1 - trunkFrac * 0.75) * (config.trunkThickness ?? 0.86));

    // Honor user's Leaves per Tier across the circumference, gently scaling only near the very tip
    const tipTaper = frac > 0.74 ? THREE.MathUtils.lerp(1.0, 0.6, (frac - 0.74) / 0.26) : 1.0;
    const frondsInRing = Math.max(3, Math.round(leavesPerTier * tipTaper));

    const useFiveLobes: 3 | 5 =
      !isForest && frac < 0.74 && leavesPerTier <= 11
        ? 5
        : 3;
    const tierTwist = baseAzimuth + i * 0.58 + (i % 2) * (Math.PI / frondsInRing);

    const bucketGeos: THREE.BufferGeometry[] = [];

    for (let f = 0; f < frondsInRing; f++) {
      const azimuth =
        tierTwist +
        (f / frondsInRing) * Math.PI * 2 +
        (rand() - 0.5) * Math.min(0.16, (Math.PI * 0.35) / frondsInRing);
      const lenVar = 0.9 + rand() * 0.2;
      const widVar = 0.93 + rand() * 0.14;

      const frondGeo = createSculptedPineFrondGeometry({
        length: boughLen * lenVar,
        width: frondWidth * widVar * (isForest ? 1.26 : 1.0),
        thickness: frondThick,
        droop,
        shape,
        lobeCount: useFiveLobes,
        rand,
        lengthSegs: isForest ? 2 : 5,
        radialSegs: isForest ? 3 : 6,
        skipBaseCap: isForest,
      });

      // Slight organic pitch/roll variation (tighter when near-vertical so leaves stay cleanly upright)
      const pitchJitter = (rand() - 0.5) * (Math.abs(droop) > 0.75 ? 0.06 : 0.11);
      const roll = (rand() - 0.5) * 0.12;
      frondGeo.rotateZ(roll);
      frondGeo.rotateX(basePitch + pitchJitter);
      frondGeo.rotateY(azimuth);

      const attachR = trunkR * (droop < -0.35 ? 0.75 : 0.55);
      const yJitter = (rand() - 0.5) * (spanY / effectiveTierCount) * 0.14;
      frondGeo.translate(
        spinePt.x + Math.sin(azimuth) * attachR,
        yCenter + yJitter,
        spinePt.z + Math.cos(azimuth) * attachR
      );
      bucketGeos.push(frondGeo);
    }

    tierBuckets.push({
      geos: bucketGeos,
      spineX: spinePt.x,
      spineZ: spinePt.z,
      innerExcludeR: trunkR * 0.85,
    });
  }

  // Soft sculpted pointed Apex Bud Crown at the very top (treated as the top tier bucket!)
  const apexPt = base.trunkCurve.getPointAt(1);
  const apexY = crownTopY + 0.08;

  // Extend central wood leader spire from trunk top through the apex crown so needles never float
  let trunkMesh: THREE.Mesh | undefined;
  let trunkMat: THREE.Material | undefined;
  base.group.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.material) {
      if (!trunkMat) trunkMat = m.material as THREE.Material;
      if (!trunkMesh && m.userData?.paintPart === 'branches') {
        trunkMesh = m;
      }
    }
  });
  if (trunkMat) {
    const leaderH = Math.max(0.48, (apexY + 0.12) - (base.trunkTopY - 0.28));
    const leaderGeo = new THREE.CylinderGeometry(0.032, 0.075, leaderH, isForest ? 4 : 6);
    const leaderCenterY = base.trunkTopY - 0.24 + leaderH * 0.5;
    if (isForest && trunkMesh && trunkMesh.geometry) {
      leaderGeo.translate(apexPt.x, leaderCenterY, apexPt.z);
      const barkGeo = trunkMesh.geometry;
      const a0 = barkGeo.index ? barkGeo : barkGeo.toNonIndexed();
      const a1 = barkGeo.index ? (leaderGeo.index ? leaderGeo : leaderGeo.toNonIndexed()) : (leaderGeo.index ? leaderGeo.toNonIndexed() : leaderGeo);
      const combinedBark = mergeGeometries([a0, a1], false);
      if (combinedBark) {
        combinedBark.computeBoundingSphere();
        combinedBark.computeBoundingBox();
        if (a0 !== barkGeo) a0.dispose();
        if (a1 !== leaderGeo) a1.dispose();
        barkGeo.dispose();
        leaderGeo.dispose();
        trunkMesh.geometry = combinedBark;
      } else {
        if (a0 !== barkGeo) a0.dispose();
        if (a1 !== leaderGeo) a1.dispose();
        const leaderCyl = new THREE.Mesh(leaderGeo, trunkMat);
        base.group.add(leaderCyl);
      }
    } else {
      const leaderCyl = new THREE.Mesh(leaderGeo, trunkMat);
      leaderCyl.position.set(apexPt.x, leaderCenterY, apexPt.z);
      base.group.add(leaderCyl);
    }
  }

  const apexGeos: THREE.BufferGeometry[] = [];
  const budCount = isForest
    ? Math.max(3, Math.min(4, Math.round(leavesPerTier * 0.5)))
    : Math.max(3, Math.min(7, Math.round(leavesPerTier * 0.65)));
  for (let b = 0; b < budCount; b++) {
    const az = baseAzimuth + (b / budCount) * Math.PI * 2;
    const budGeo = createSculptedPineLobeGeometry({
      length: 0.36 + rand() * 0.08,
      width: 0.24,
      thickness: 0.15,
      droopDrop: 0.04,
      archLift: 0.06,
      lengthSegs: isForest ? 2 : 4,
      radialSegs: isForest ? 3 : 6,
      fullUnderside: true,
      skipBaseCap: isForest,
    });
    budGeo.rotateX(-0.78);
    budGeo.rotateY(az);
    budGeo.translate(
      apexPt.x + Math.sin(az) * 0.05,
      apexY - 0.06,
      apexPt.z + Math.cos(az) * 0.05
    );
    apexGeos.push(budGeo);
  }

  const finialGeo = createSculptedPineLobeGeometry({
    length: 0.46,
    width: 0.26,
    thickness: 0.24,
    droopDrop: 0,
    archLift: 0,
    lengthSegs: isForest ? 2 : 4,
    radialSegs: isForest ? 3 : 6,
    fullUnderside: true,
    skipBaseCap: isForest,
  });
  finialGeo.rotateX(-Math.PI / 2);
  finialGeo.translate(apexPt.x, apexY + 0.04, apexPt.z);
  apexGeos.push(finialGeo);

  tierBuckets.push({
    geos: apexGeos,
    spineX: apexPt.x,
    spineZ: apexPt.z,
    innerExcludeR: 0,
  });

  // --- PASS 1: Measure exact post-transform world-Y bounds per tier AND across the whole crown ---
  let crownMinY = Infinity;
  let crownMaxY = -Infinity;

  const bucketBounds = tierBuckets.map((bucket) => {
    let extMinY = Infinity;
    let extMaxY = -Infinity;
    let allMinY = Infinity;
    let allMaxY = -Infinity;
    const exR2 = bucket.innerExcludeR * bucket.innerExcludeR;

    for (const geo of bucket.geos) {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vy = pos.getY(v);
        const vz = pos.getZ(v);
        if (vy < allMinY) allMinY = vy;
        if (vy > allMaxY) allMaxY = vy;
        if (vy < crownMinY) crownMinY = vy;
        if (vy > crownMaxY) crownMaxY = vy;
        const dx = vx - bucket.spineX;
        const dz = vz - bucket.spineZ;
        if (dx * dx + dz * dz >= exR2) {
          if (vy < extMinY) extMinY = vy;
          if (vy > extMaxY) extMaxY = vy;
        }
      }
    }

    const useExt = extMaxY > extMinY + 0.02;
    return {
      minY: useExt ? extMinY : allMinY,
      maxY: useExt ? extMaxY : allMaxY,
    };
  });

  const crownSpanY = Math.max(0.05, crownMaxY - crownMinY);

  // --- PASS 2: Paint crisp, vivid Per-Tier AND Whole-Tree top-to-bottom vertex gradients ---
  const tierMidCol = lerpColorSRGB(tierTopCol, tierBottomCol, 0.5, new THREE.Color());
  const tierGradCol = new THREE.Color();
  const perTierResult = new THREE.Color();
  const wholeGradCol = new THREE.Color();
  const finalCol = new THREE.Color();

  const frondParts: THREE.BufferGeometry[] = [];

  tierBuckets.forEach((bucket, bIdx) => {
    const { minY, maxY } = bucketBounds[bIdx];
    const tierSpanY = Math.max(0.02, maxY - minY);

    for (const geo of bucket.geos) {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const colAttr = geo.attributes.color as THREE.BufferAttribute;

      for (let v = 0; v < pos.count; v++) {
        const vy = pos.getY(v);

        // 0 = exact top of THIS tier, 1 = exact bottom of THIS tier
        const rawTierT = 1 - THREE.MathUtils.clamp((vy - minY) / tierSpanY, 0, 1);
        const tierT = THREE.MathUtils.clamp((rawTierT - 0.06) / 0.88, 0, 1);

        // 0 = very top of WHOLE conifer tree, 1 = very bottom of lowest tier
        const rawWholeT = 1 - THREE.MathUtils.clamp((vy - crownMinY) / crownSpanY, 0, 1);
        const wholeT = THREE.MathUtils.clamp((rawWholeT - 0.03) / 0.94, 0, 1);

        // Compute Per-Tier top-to-bottom gradient
        lerpColorSRGB(tierTopCol, tierBottomCol, tierT, tierGradCol);
        lerpColorSRGB(tierMidCol, tierGradCol, perTierStrength, perTierResult);

        // Compute Whole-Tree top-to-bottom gradient across all tiers
        lerpColorSRGB(wholeTopCol, wholeBottomCol, wholeT, wholeGradCol);

        // Blend Per-Tier and Whole-Tree cleanly
        lerpColorSRGB(perTierResult, wholeGradCol, wholeStrength, finalCol);

        colAttr.setXYZ(v, finalCol.r, finalCol.g, finalCol.b);
      }
      colAttr.needsUpdate = true;
      frondParts.push(geo);
    }
  });

  const merged = mergeGeometries(frondParts, false);
  frondParts.forEach((g) => g.dispose());

  if (merged) {
    merged.computeVertexNormals();
    const customCanopyTex =
      config.canopyTexture?.enabled && config.canopyTexture.textureId
        ? config.canopyTexture
        : sceneryTextures?.treeCanopy?.enabled && sceneryTextures.treeCanopy.textureId
        ? sceneryTextures.treeCanopy
        : undefined;
    const customProc = getProcessedSurfaceTextures(customCanopyTex);
    const bumpStr = customProc
      ? customCanopyTex?.bumpStrength ?? 0.55
      : config.foliageBumpStrength ?? 0.55;
    const pineTex = getProceduralPineFrondTextures();
    const activeMap = customProc ? customProc.map : pineTex.map;
    const activeNormal = customProc ? customProc.normalMap : pineTex.normalMap;
    const nScale = bumpStr * 1.0;

    const mat =
      style === 'celToon'
        ? new THREE.MeshToonMaterial({
            color: '#FFFFFF',
            vertexColors: !customProc || (customCanopyTex?.tintStrength ?? 0.25) > 0.05,
            map: activeMap,
            normalMap: bumpStr > 0.01 ? activeNormal : null,
            normalScale: new THREE.Vector2(nScale * 0.8, nScale * 0.8),
            gradientMap: atlas.toonGradient,
          })
        : new THREE.MeshStandardMaterial({
            color: '#FFFFFF',
            vertexColors: !customProc || (customCanopyTex?.tintStrength ?? 0.25) > 0.05,
            map: activeMap,
            normalMap: bumpStr > 0.01 ? activeNormal : null,
            normalScale: new THREE.Vector2(nScale, nScale),
            roughness: THREE.MathUtils.clamp(customProc ? customCanopyTex?.roughness ?? 0.86 : 0.86, 0.72, 0.96),
            metalness: 0.0,
            envMapIntensity: 0.32,
          });

    const hsvShiftVec = new THREE.Vector3(
      baseHueNorm + treeHueJitter,
      config.saturationShift,
      config.valueShift + treeValJitter
    );
    if (instancedMaterial) {
      const vCount = merged.attributes.position.count;
      const hsvArr = new Float32Array(vCount * 3);
      for (let v = 0; v < vCount; v++) {
        hsvArr[v * 3] = hsvShiftVec.x;
        hsvArr[v * 3 + 1] = hsvShiftVec.y;
        hsvArr[v * 3 + 2] = hsvShiftVec.z;
      }
      merged.setAttribute('aHsvShift', new THREE.BufferAttribute(hsvArr, 3));
    }

    const patchedMat = patchCanopyMaterial(mat, {
      instanced: instancedMaterial,
      usePerVertexHsvAttr: instancedMaterial,
      timeUniform,
      windAmp: config.windSway,
      weatherWindUniform,
      uniformHsvShift: hsvShiftVec,
      windTipFactor: 0.075,
      enableVertexPaintHsv: enableVertexPaint,
      isEvergreen: true,
    });

    const mesh = new THREE.Mesh(merged, patchedMat);
    mesh.castShadow = !isForest && !instancedMaterial;
    mesh.receiveShadow = true;
    mesh.userData.paintPart = 'leaves';
    group.add(mesh);

    if (isForest || instancedMaterial) {
      // Lightweight stacked cone proxy (~30 tris vs ~2,500+ frond tris) for directional CSM shadow map
      const proxyParts: THREE.BufferGeometry[] = [];
      const coneFracs = [0.12, 0.45, 0.78];
      for (let ci = 0; ci < coneFracs.length; ci++) {
        const cf = coneFracs[ci];
        let env = Math.pow(1 - cf * 0.84, 0.82);
        if (shape === 'spire') env = Math.pow(1 - cf * 0.88, 1.12) * 0.74;
        if (shape === 'flatBough') env = (0.34 + (1 - cf) * 0.76) * 1.14;
        if (shape === 'weeping') env = Math.pow(1 - cf * 0.8, 0.76) * 1.04;
        if (shape === 'snowDroop') env = Math.pow(1 - cf * 0.83, 0.86) * 0.98;
        const coneR = Math.max(0.32, widthScale * env * 0.96);
        const coneH = Math.max(0.95, spanY * (ci === 2 ? 0.46 : 0.5));
        const rawCone = new THREE.ConeGeometry(coneR, coneH, 5, 1, false);
        const nonIdxCone = rawCone.index ? rawCone.toNonIndexed() : rawCone;
        if (nonIdxCone !== rawCone) rawCone.dispose();
        const cy = crownStartY + cf * spanY + coneH * 0.34;
        const tf = THREE.MathUtils.clamp((crownStartY + cf * spanY) / Math.max(0.5, base.trunkTopY), 0, 1);
        const cPt = base.trunkCurve.getPointAt(tf);
        nonIdxCone.rotateY(ci * 0.42);
        nonIdxCone.translate(cPt.x, cy, cPt.z);
        proxyParts.push(nonIdxCone);
      }
      const mergedProxy = mergeGeometries(proxyParts, false);
      proxyParts.forEach((p) => p.dispose());
      if (mergedProxy) {
        mergedProxy.computeBoundingSphere();
        const shadowOnlyMat = new THREE.MeshBasicMaterial({
          colorWrite: false,
          depthWrite: false,
          side: THREE.FrontSide,
        });
        const proxyMesh = new THREE.Mesh(mergedProxy, shadowOnlyMat);
        proxyMesh.name = 'ConiferShadowProxy';
        proxyMesh.castShadow = true;
        proxyMesh.receiveShadow = false;
        proxyMesh.raycast = () => {};
        proxyMesh.userData.noVertexPaint = true;
        proxyMesh.userData.isShadowProxy = true;
        group.add(proxyMesh);
      }
    }
  }

  const repTier = lerpColorSRGB(tierTopCol, tierBottomCol, 0.45, new THREE.Color());
  const repWhole = lerpColorSRGB(wholeTopCol, wholeBottomCol, 0.45, new THREE.Color());
  const rep = lerpColorSRGB(repTier, repWhole, wholeStrength, new THREE.Color());
  rep.offsetHSL(baseHueNorm + treeHueJitter, config.saturationShift * 0.4, config.valueShift * 0.3);
  return { group, colorHex: `#${rep.getHexString()}` };
}

/**
 * Builds a single stylized ovate leaf blade BufferGeometry (2-segment slightly cupped leaf)
 * for authentic airy Birch leaf sprigs rather than round spheres!
 */
function createLeafBladeGeometry(width: number, length: number, compact = false): THREE.BufferGeometry {
  const hw = width * 0.5;
  if (compact) {
    // 2-triangle cupped diamond leaf for instanced forest birches (2x fewer tris, same fluttering silhouette)
    const positions = new Float32Array([
      0, 0, 0,
      -hw, 0.018, length * 0.45,
      hw, 0.018, length * 0.45,
      0, -0.01, length,
    ]);
    const uvs = new Float32Array([0.5, 0, 0, 0.45, 1, 0.45, 0.5, 1]);
    const indices = [0, 1, 2, 1, 3, 2];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  const positions = new Float32Array([
    0, 0, 0, // base stem
    -hw, 0.015, length * 0.42, // left mid
    0, 0.028, length * 0.45, // center vein mid
    hw, 0.015, length * 0.42, // right mid
    0, -0.01, length, // pointed tip
  ]);
  const uvs = new Float32Array([0.5, 0, 0, 0.45, 0.5, 0.45, 1, 0.45, 0.5, 1]);
  const indices = [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds lush Birch foliage composed of fine clusters of real angled leaves attached directly
 * to the fine tapered twigs, with per-leaf AND per-cluster random hue variation (ideal for Autumn reds/oranges/browns/yellows!).
 */
function buildBirchLeafCanopyGroup(
  config: StylizedCanopyConfig,
  base: BuiltTreeBase,
  treeKey: string,
  style: VisualStyleId,
  timeUniform: { value: number },
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>,
  enableVertexPaint = false,
  weatherWindUniform: { value: number } = DEFAULT_WEATHER_WIND_UNIFORM,
  instancedMaterial = false,
  detail: 'studio' | 'forest' = 'studio'
): { group: THREE.Group; colorHex: string } {
  const rand = createTreePrng(hashTreeSeed(`${treeKey}_birch_leaves`, config.seed));
  const group = new THREE.Group();
  const isForest = detail === 'forest';

  const density = THREE.MathUtils.clamp(config.birchLeafDensity ?? 1.45, 0.3, 3.2);
  const rawLeafSize = THREE.MathUtils.clamp(config.birchLeafSize ?? 0.68, 0.25, 1.9);
  const leafSize = THREE.MathUtils.clamp(rawLeafSize * 0.6, 0.11, 0.95) * (isForest ? 1.5 : 1.0);
  const smallLeafDensityBoost = rawLeafSize < 0.65 ? 1 + (0.65 - rawLeafSize) * 1.45 : 1;
  const baseLeafColor = new THREE.Color(config.birchLeafColor ?? '#98D14A');

  const hueShiftNorm = config.hueShift / 360;
  const hueSpreadNorm = config.hueVariation / 360;
  const valSpread = config.valueVariation;
  const treeHueBase = (rand() - 0.5) * 2 * hueSpreadNorm * 0.55;
  const treeValBase = (rand() - 0.5) * 2 * valSpread * 0.45;

  const attachments = base.twigAttachments.length > 0
    ? base.twigAttachments
    : base.branchTips.map((pos) => ({ pos, dir: new THREE.Vector3(0, 1, 0), scale: 1 }));

  const leavesPerSprig = isForest
    ? Math.max(2, Math.min(8, Math.round(2.5 * density * smallLeafDensityBoost)))
    : Math.max(7, Math.min(44, Math.round(13 * density * smallLeafDensityBoost)));
  const leafParts: THREE.BufferGeometry[] = [];
  const tmpColor = new THREE.Color();
  const baseBlade = createLeafBladeGeometry(0.14 * leafSize, 0.24 * leafSize, isForest);
  const minLeafFloorY = Math.max(3.25, base.trunkTopY * 0.62);

  for (const att of attachments) {
    // Cluster-level hue & value shift so each leafy bough reads with vivid autumn/spring variety
    const clusterHue = (rand() - 0.5) * 2 * hueSpreadNorm * 0.85;
    const clusterVal = (rand() - 0.5) * 2 * valSpread * 0.8;
    const sprigRadius = 0.24 * att.scale * (0.85 + leafSize * 0.25);
    const attY = Math.max(minLeafFloorY, att.pos.y);

    for (let l = 0; l < leavesPerSprig; l++) {
      const leafGeo = baseBlade.clone();
      const s = (0.72 + rand() * 0.6) * att.scale;
      leafGeo.scale(s, s, s);
      leafGeo.rotateX((rand() - 0.42) * 1.45);
      leafGeo.rotateY(rand() * Math.PI * 2);
      leafGeo.rotateZ((rand() - 0.5) * 1.1);

      const theta = rand() * Math.PI * 2;
      const phi = (rand() - 0.45) * Math.PI;
      const dist = sprigRadius * Math.pow(rand(), 0.6);
      leafGeo.translate(
        att.pos.x + Math.cos(theta) * Math.cos(phi) * dist,
        Math.max(minLeafFloorY, attY + Math.sin(phi) * dist * 0.72),
        att.pos.z + Math.sin(theta) * Math.cos(phi) * dist
      );

      // Per-leaf random hue & lightness (creates natural warm red/orange/brown/yellow scatter in fall!)
      const leafHue = (rand() - 0.5) * 2 * hueSpreadNorm * 0.55;
      const leafLight = (rand() - 0.5) * 2 * valSpread * 0.55;
      const sunLift =
        THREE.MathUtils.clamp((att.pos.y - base.trunkTopY * 0.65) / 2.2, -0.5, 1) *
        config.sunCrownGradient *
        0.18;

      tmpColor
        .copy(baseLeafColor)
        .offsetHSL(
          hueShiftNorm + treeHueBase + clusterHue + leafHue,
          config.saturationShift * 0.75 + (rand() - 0.5) * 0.14,
          config.valueShift * 0.55 + treeValBase + clusterVal + leafLight + sunLift
        );

      const count = leafGeo.attributes.position.count;
      const cols = new Float32Array(count * 3);
      for (let v = 0; v < count; v++) {
        // Subtle sunlit tip highlight on each leaf blade
        const tipLift = v === 4 ? 1.12 : v === 0 ? 0.86 : 1.0;
        cols[v * 3] = Math.min(1, tmpColor.r * tipLift);
        cols[v * 3 + 1] = Math.min(1, tmpColor.g * tipLift);
        cols[v * 3 + 2] = Math.min(1, tmpColor.b * tipLift);
      }
      leafGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      leafParts.push(leafGeo);
    }
  }
  baseBlade.dispose();

  const merged = mergeGeometries(leafParts, false);
  leafParts.forEach((g) => g.dispose());

  if (merged) {
    merged.computeVertexNormals();
    const customCanopyTex =
      config.canopyTexture?.enabled && config.canopyTexture.textureId
        ? config.canopyTexture
        : sceneryTextures?.treeCanopy?.enabled && sceneryTextures.treeCanopy.textureId
        ? sceneryTextures.treeCanopy
        : undefined;
    const customProc = getProcessedSurfaceTextures(customCanopyTex);
    const leafTex = getProceduralLeafBladeTextures();
    const bumpStr = customProc
      ? customCanopyTex?.bumpStrength ?? 0.52
      : config.foliageBumpStrength ?? 0.52;
    const activeMap = customProc ? customProc.map : leafTex.map;
    const activeNormal = customProc ? customProc.normalMap : leafTex.normalMap;
    const nScale = bumpStr * 0.95;
    const mat =
      style === 'celToon'
        ? new THREE.MeshToonMaterial({
            color: '#FFFFFF',
            vertexColors: !customProc || (customCanopyTex?.tintStrength ?? 0.25) > 0.05,
            map: activeMap,
            normalMap: bumpStr > 0.01 ? activeNormal : null,
            normalScale: new THREE.Vector2(nScale * 0.8, nScale * 0.8),
            side: THREE.DoubleSide,
            gradientMap: getTerrainTextureAtlas().toonGradient,
          })
        : new THREE.MeshStandardMaterial({
            color: '#FFFFFF',
            vertexColors: !customProc || (customCanopyTex?.tintStrength ?? 0.25) > 0.05,
            map: activeMap,
            normalMap: bumpStr > 0.01 ? activeNormal : null,
            normalScale: new THREE.Vector2(nScale, nScale),
            roughness: THREE.MathUtils.clamp(customProc ? customCanopyTex?.roughness ?? 0.86 : 0.86, 0.72, 0.96),
            metalness: 0.0,
            envMapIntensity: 0.32,
            side: THREE.DoubleSide,
          });

    if (instancedMaterial) {
      const vCount = merged.attributes.position.count;
      merged.setAttribute('aHsvShift', new THREE.BufferAttribute(new Float32Array(vCount * 3), 3));
    }

    // Apply lively wind flutter shader without shifting HSV twice (vertex colors already hold exact per-leaf HSV!)
    const patchedMat = patchCanopyMaterial(mat, {
      instanced: instancedMaterial,
      usePerVertexHsvAttr: instancedMaterial,
      timeUniform,
      windAmp: config.windSway,
      weatherWindUniform,
      uniformHsvShift: new THREE.Vector3(0, 0, 0),
      windTipFactor: 0.095,
      enableVertexPaintHsv: enableVertexPaint,
      isLeafCard: true,
    });

    const mesh = new THREE.Mesh(merged, patchedMat);
    mesh.castShadow = !isForest && !instancedMaterial;
    mesh.receiveShadow = true;
    mesh.userData.paintPart = 'leaves';
    group.add(mesh);

    if ((isForest || instancedMaterial) && attachments.length > 0) {
      // Lightweight cluster shadow proxy (~140 tris vs thousands of double-sided birch leaf cards)
      const unitProxy = new THREE.IcosahedronGeometry(1, 0);
      const nonIdxProxy = unitProxy.index ? unitProxy.toNonIndexed() : unitProxy;
      if (nonIdxProxy !== unitProxy) unitProxy.dispose();
      const proxyParts: THREE.BufferGeometry[] = [];
      const stride = Math.max(1, Math.floor(attachments.length / 7));
      for (let ai = 0; ai < attachments.length && proxyParts.length < 8; ai += stride) {
        const att = attachments[ai];
        const part = nonIdxProxy.clone();
        const rad = Math.max(0.35, (0.44 + leafSize * 0.28) * att.scale);
        part.scale(rad, rad * 0.85, rad);
        part.translate(att.pos.x, Math.max(minLeafFloorY, att.pos.y), att.pos.z);
        proxyParts.push(part);
      }
      nonIdxProxy.dispose();
      const mergedProxy = mergeGeometries(proxyParts, false);
      proxyParts.forEach((p) => p.dispose());
      if (mergedProxy) {
        mergedProxy.computeBoundingSphere();
        const shadowOnlyMat = new THREE.MeshBasicMaterial({
          colorWrite: false,
          depthWrite: false,
          side: THREE.FrontSide,
        });
        const proxyMesh = new THREE.Mesh(mergedProxy, shadowOnlyMat);
        proxyMesh.name = 'BirchLeafShadowProxy';
        proxyMesh.castShadow = true;
        proxyMesh.receiveShadow = false;
        proxyMesh.raycast = () => {};
        proxyMesh.userData.noVertexPaint = true;
        proxyMesh.userData.isShadowProxy = true;
        group.add(proxyMesh);
      }
    }
  }

  const rep = baseLeafColor.clone().offsetHSL(hueShiftNorm + treeHueBase, 0, 0);
  return { group, colorHex: `#${rep.getHexString()}` };
}

/**
 * Distributes stylized 3D fruit (spheres or uploaded custom .GLB) across an Oak, Fantasy, or Custom canopy!
 */
function buildTreeFruitGroup(
  config: StylizedCanopyConfig,
  puffs: CanopyPuffTransform[],
  treeKey: string,
  style: VisualStyleId,
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>,
  detail: 'studio' | 'forest' = 'studio'
): THREE.Group | null {
  if (
    !config.fruitEnabled ||
    puffs.length === 0 ||
    config.treeType === 'conifer' ||
    config.treeType === 'birch'
  ) {
    return null;
  }
  const count = Math.max(0, Math.min(36, Math.round(config.fruitCount ?? 10)));
  if (count === 0) return null;

  const rand = createTreePrng(hashTreeSeed(`${treeKey}_fruit`, config.seed));
  const fruitGroup = new THREE.Group();
  fruitGroup.name = 'canopy-fruit-group';
  const fruitSize = Math.max(0.055, config.fruitSize ?? 0.132);
  const fruitColor = config.fruitColor ?? '#D93B3B';
  const fruitGlow = Math.max(0, config.fruitGlow ?? 0);
  const distMode = config.fruitDistribution ?? 'outerCrown';
  const customFruitTex =
    config.fruitTexture?.enabled && config.fruitTexture.textureId
      ? config.fruitTexture
      : sceneryTextures?.fruit?.enabled && sceneryTextures.fruit.textureId
      ? sceneryTextures.fruit
      : undefined;

  // Extract custom Fruit GLB primitives if uploaded, otherwise use glossy stylized fruit sphere + stem!
  let fruitPrims: NormalizedCanopyPrimitive[] = [];
  if (config.fruitAssetId) {
    const cached = getCachedAssetSync(config.fruitAssetId);
    if (cached) {
      cached.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(cached.scene);
      if (!box.isEmpty()) {
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        const radius = Math.max(0.001, Math.max(size.x, size.y, size.z) * 0.5);
        const inv = 1 / radius;
        const norm = new THREE.Matrix4()
          .makeScale(inv, inv, inv)
          .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));

        cached.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const geo = mesh.geometry.clone();
          geo.applyMatrix4(norm.clone().multiply(mesh.matrixWorld));
          if (!geo.attributes.normal) geo.computeVertexNormals();
          const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const mat = rawMat
            ? adaptMaterialForStyle(rawMat, style, 0)
            : new THREE.MeshStandardMaterial({ color: fruitColor, roughness: 0.35 });
          if (
            customFruitTex &&
            (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshToonMaterial)
          ) {
            applySurfaceTextureToMaterial(mat, customFruitTex, {
              baseTintHex: fruitColor,
              isToon: style === 'celToon',
            });
          }
          fruitPrims.push({ geometry: geo, material: mat, isFallback: false });
        });
      }
    }
  }

  if (fruitPrims.length === 0) {
    const sphereGeo = new THREE.SphereGeometry(1.0, 14, 12);
    // Subtle organic apple/fruit taper
    sphereGeo.scale(1.0, 0.94, 1.0);
    const mat =
      style === 'celToon'
        ? new THREE.MeshToonMaterial({
            color: fruitColor,
            gradientMap: getTerrainTextureAtlas().toonGradient,
          })
        : new THREE.MeshStandardMaterial({
            color: fruitColor,
            roughness: fruitGlow > 0.1 ? 0.25 : 0.32,
            metalness: 0.04,
            emissive: fruitGlow > 0.05 ? new THREE.Color(fruitColor) : new THREE.Color('#000000'),
            emissiveIntensity: fruitGlow,
          });
    if (customFruitTex) {
      applySurfaceTextureToMaterial(mat, customFruitTex, {
        baseTintHex: fruitColor,
        isToon: style === 'celToon',
      });
    }
    fruitPrims = [{ geometry: sphereGeo, material: mat, isFallback: true }];
  }

  // Use InstancedMesh per fruit primitive so 20+ fruits render in 1 draw call per tree
  const dummy = new THREE.Object3D();
  const instMeshes = fruitPrims.map((fp) => {
    const im = new THREE.InstancedMesh(fp.geometry, fp.material, count);
    im.castShadow = detail !== 'forest';
    im.userData.noVertexPaint = true;
    fruitGroup.add(im);
    return im;
  });

  // Add subtle slender hanging stems when distribution === 'hanging'
  const stemMat =
    distMode === 'hanging'
      ? new THREE.MeshStandardMaterial({
          color: fruitGlow > 0.2 ? '#B8D4E8' : '#594230',
          roughness: 0.85,
        })
      : null;
  const stemGeo = distMode === 'hanging' ? new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5) : null;
  const stemInst =
    stemGeo && stemMat ? new THREE.InstancedMesh(stemGeo, stemMat, count) : null;
  if (stemInst) {
    stemInst.userData.noVertexPaint = true;
    fruitGroup.add(stemInst);
  }

  for (let i = 0; i < count; i++) {
    const puff = puffs[Math.floor(rand() * puffs.length)];
    const theta = rand() * Math.PI * 2;
    let fx = puff.x;
    let fy = puff.y;
    let fz = puff.z;

    if (distMode === 'underCanopy') {
      const r = 0.45 + rand() * 0.42;
      fx += Math.cos(theta) * puff.scaleX * r;
      fz += Math.sin(theta) * puff.scaleZ * r;
      fy -= puff.scaleY * (0.68 + rand() * 0.24);
    } else if (distMode === 'hanging') {
      const r = 0.55 + rand() * 0.42;
      const hangLen = 0.22 + rand() * 0.26;
      fx += Math.cos(theta) * puff.scaleX * r;
      fz += Math.sin(theta) * puff.scaleZ * r;
      fy -= puff.scaleY * 0.72 + hangLen;
      if (stemInst) {
        dummy.position.set(fx, fy + hangLen * 0.55, fz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, hangLen / 0.36, 1);
        dummy.updateMatrix();
        stemInst.setMatrixAt(i, dummy.matrix);
      }
    } else {
      // outerCrown: nestled visibly across the sunlit surface of the canopy puffs
      const phi = (rand() - 0.2) * Math.PI * 0.78;
      const surfR = 0.86 + rand() * 0.14;
      fx += Math.cos(theta) * Math.cos(phi) * puff.scaleX * surfR;
      fy += Math.sin(phi) * puff.scaleY * surfR;
      fz += Math.sin(theta) * Math.cos(phi) * puff.scaleZ * surfR;
    }

    const s = fruitSize * (0.84 + rand() * 0.28);
    dummy.position.set(fx, fy, fz);
    dummy.rotation.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    for (const im of instMeshes) {
      im.setMatrixAt(i, dummy.matrix);
    }
  }

  for (const im of instMeshes) {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
  }
  if (stemInst) {
    stemInst.instanceMatrix.needsUpdate = true;
    stemInst.computeBoundingSphere();
  }

  fruitGroup.userData.fruitInstMeshes = instMeshes;
  fruitGroup.userData.fruitStemInst = stemInst;
  fruitGroup.userData.fruitCount = count;

  return fruitGroup;
}

// ---------------------------------------------------------------------------
// 3D CONTOUR-FOLLOWING CANOPY LEAVES (Basic, Oak, Maple, Triple Fanned Sprig)
// ---------------------------------------------------------------------------

const canopyLeafGeometryCache = new Map<CanopyLeafShape, THREE.BufferGeometry>();

/**
 * Builds a single cupped two-curve pointed leaf blade (stem at y=0, pointed tip at y=length)
 * with a central midrib spine so it cups naturally in 3D and catches sunlit highlights.
 */
function buildBasicPointedLeafGeo(width = 0.52, length = 1.0): THREE.BufferGeometry {
  const segs = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Tip & base single vertices + 3-across interior rows (left, center vein, right)
  positions.push(0, 0, 0);
  uvs.push(0.5, 0);

  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    // Two smooth curves meeting at pointed ends (sin^0.82 creates a classic graceful almond leaf!)
    const halfW = width * 0.5 * Math.pow(Math.sin(t * Math.PI), 0.82);
    const y = t * length;
    const archZ = Math.sin(t * Math.PI) * 0.08 - t * t * 0.14;
    const edgeLift = halfW * 0.28;

    positions.push(-halfW, y, archZ + edgeLift);
    uvs.push(0, t);

    positions.push(0, y, archZ);
    uvs.push(0.5, t);

    positions.push(halfW, y, archZ + edgeLift);
    uvs.push(1, t);
  }

  const tipIdx = 1 + (segs - 1) * 3;
  positions.push(0, length, -0.14);
  uvs.push(0.5, 1);

  // Base triangles
  indices.push(0, 2, 1, 0, 3, 2);

  // Interior quads split across the midrib
  for (let i = 0; i < segs - 2; i++) {
    const r0 = 1 + i * 3;
    const r1 = r0 + 3;
    indices.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
    indices.push(r0 + 1, r0 + 2, r1 + 2, r0 + 1, r1 + 2, r1 + 1);
  }

  // Tip triangles
  const lastRow = 1 + (segs - 2) * 3;
  indices.push(lastRow, lastRow + 1, tipIdx, lastRow + 1, lastRow + 2, tipIdx);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Helper: Converts a 2D botanical THREE.Shape (centered on X, y in 0..1) into a 3D cupped leaf mesh
 * with normalized UVs so veined normal/bump maps run straight up the central midrib!
 */
function cupAndNormalizeLeafShape(
  shape: THREE.Shape,
  curveSegments: number,
  cupStrength: number,
  archDrop: number
): THREE.BufferGeometry {
  const raw = new THREE.ShapeGeometry(shape, curveSegments);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (raw !== geo) raw.dispose();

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
    const nx = pos.getX(i) / spanY; // preserve natural aspect ratio while scaling height to 1.0
    const ny = (pos.getY(i) - minY) / spanY;
    const cupZ = Math.abs(nx) * cupStrength + Math.sin(ny * Math.PI) * 0.06 - ny * ny * archDrop;
    pos.setXYZ(i, nx, ny, cupZ);
    uvs[i * 2] = (pos.getX(i) * spanY - minX) / spanX;
    uvs[i * 2 + 1] = ny;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Classic sinuous multi-lobed Oak leaf silhouette (3 rounded lateral lobe pairs + crown lobe).
 */
function buildOakLeafGeo(): THREE.BufferGeometry {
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
  return cupAndNormalizeLeafShape(s, 5, 0.22, 0.14);
}

/**
 * Crisp 5-lobed palmate Maple leaf silhouette with pointed tips and serrated notches.
 */
function buildMapleLeafGeo(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  // Short stem base widening to lower-right lobe
  s.lineTo(0.03, 0.14);
  s.lineTo(0.28, 0.16);
  s.lineTo(0.36, 0.24); // lower right lobe tip
  s.lineTo(0.24, 0.32); // lower notch
  // Mid-right major lobe
  s.lineTo(0.47, 0.44);
  s.lineTo(0.41, 0.53);
  s.lineTo(0.49, 0.61); // mid right peak
  s.lineTo(0.32, 0.64);
  s.lineTo(0.22, 0.58); // deep upper notch
  // Central tall lobe
  s.lineTo(0.27, 0.76);
  s.lineTo(0.16, 0.82);
  s.lineTo(0, 1.0); // center apex
  // Left mirror
  s.lineTo(-0.16, 0.82);
  s.lineTo(-0.27, 0.76);
  s.lineTo(-0.22, 0.58);
  s.lineTo(-0.32, 0.64);
  s.lineTo(-0.49, 0.61);
  s.lineTo(-0.41, 0.53);
  s.lineTo(-0.47, 0.44);
  s.lineTo(-0.24, 0.32);
  s.lineTo(-0.36, 0.24);
  s.lineTo(-0.28, 0.16);
  s.lineTo(-0.03, 0.14);
  s.lineTo(0, 0);
  return cupAndNormalizeLeafShape(s, 2, 0.18, 0.12);
}

/**
 * Triple Leaf unit: 3 smaller two-curve basic pointed leaves fanning out from a shared connected stem!
 */
function buildTripleLeafGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Center lead blade (slightly larger, pointing forward)
  const center = buildBasicPointedLeafGeo(0.40, 0.84);
  center.translate(0, 0.06, 0.01);
  parts.push(center.index ? center.toNonIndexed() : center);

  // Left fanned blade (+46 deg)
  const left = buildBasicPointedLeafGeo(0.34, 0.68);
  left.rotateY(-0.14);
  left.rotateZ(0.8);
  left.translate(-0.02, 0.05, -0.01);
  parts.push(left.index ? left.toNonIndexed() : left);

  // Right fanned blade (-46 deg)
  const right = buildBasicPointedLeafGeo(0.34, 0.68);
  right.rotateY(0.14);
  right.rotateZ(-0.8);
  right.translate(0.02, 0.05, -0.01);
  parts.push(right.index ? right.toNonIndexed() : right);

  // Tiny shared stem tab joining all three leaf bases cleanly at (0,0,0)
  const stemShape = new THREE.Shape();
  stemShape.moveTo(-0.03, 0);
  stemShape.lineTo(0.03, 0);
  stemShape.lineTo(0.045, 0.1);
  stemShape.lineTo(-0.045, 0.1);
  stemShape.closePath();
  const rawStem = new THREE.ShapeGeometry(stemShape, 1);
  const stem = rawStem.index ? rawStem.toNonIndexed() : rawStem;
  if (rawStem !== stem) rawStem.dispose();
  const sPos = stem.attributes.position as THREE.BufferAttribute;
  const sUv = new Float32Array(sPos.count * 2);
  for (let i = 0; i < sPos.count; i++) {
    sUv[i * 2] = 0.5;
    sUv[i * 2 + 1] = 0.05;
  }
  stem.setAttribute('uv', new THREE.BufferAttribute(sUv, 2));
  stem.computeVertexNormals();
  parts.push(stem);

  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  if (!merged) return buildBasicPointedLeafGeo(0.5, 1.0);
  merged.computeVertexNormals();
  return merged;
}

function getCanopyLeafGeometry(shape: CanopyLeafShape): THREE.BufferGeometry {
  const cached = canopyLeafGeometryCache.get(shape);
  if (cached) return cached;
  const geo =
    shape === 'oak'
      ? buildOakLeafGeo()
      : shape === 'maple'
      ? buildMapleLeafGeo()
      : shape === 'triple'
      ? buildTripleLeafGeo()
      : buildBasicPointedLeafGeo(0.5, 1.0);
  canopyLeafGeometryCache.set(shape, geo);
  return geo;
}

/**
 * Patches an InstancedMesh leaf material with living weather-responsive wind flutter
 * anchored at the leaf stem (position.y = 0) and fluttering freely toward the tip!
 */
function patchLeafFlutterMaterial(
  mat: THREE.Material,
  timeUniform: { value: number },
  weatherWindUniform: { value: number },
  windAmp: number
): NodeMaterial {
  const nodeMat = upgradeToNodeMaterial(mat);
  if (nodeMat !== mat) {
    mat.dispose();
  }

  nodeMat.userData.uWindAmp = windAmp;
  const uTime = asFloatUniformNode(timeUniform);
  const uWeather = asFloatUniformNode(weatherWindUniform);
  const leafPosKey = `${getUniformObjId(uTime)}|${getUniformObjId(uWeather)}`;
  let cachedLeafPos = _leafFlutterPosNodeCache.get(leafPosKey);
  if (!cachedLeafPos) {
    const uWindAmp = safeMaterialReference('userData.uWindAmp', 'float', 0) as unknown as ReturnType<
      typeof float
    >;
    const lWind = uWindAmp.mul(uWeather);
    const lOrigin = modelWorldMatrix.mul(vec4(positionLocal.sub(positionGeometry), 1.0)).xyz;
    const tipMask = clamp(positionGeometry.y.mul(1.15), 0.0, 1.0);
    const lSeed = fract(
      sin(dot(vec2(lOrigin.x, lOrigin.z).add(lOrigin.y.mul(0.73)), vec2(12.9898, 78.233))).mul(43758.5453)
    );
    const lFreq = float(2.4).add(clamp(uWeather, 0.2, 3.2).mul(1.35));
    const lWave = sin(uTime.mul(1.7).add(lOrigin.x.mul(0.42)).add(lOrigin.z.mul(0.34))).add(
      sin(uTime.mul(3.2).add(lOrigin.x.mul(0.85)).sub(lOrigin.z.mul(0.65))).mul(0.45)
    );
    const lFlutter = sin(uTime.mul(lFreq.mul(1.85)).add(lSeed.mul(6.28318)).add(positionGeometry.y.mul(4.5)));
    const lGust = float(0.6).add(sin(uTime.mul(0.75).add(lOrigin.x.mul(0.14)).sub(lOrigin.z.mul(0.11))).mul(0.4));
    const lBend = lWave.mul(0.09).mul(lGust).add(lFlutter.mul(0.05)).mul(lWind).mul(tipMask);
    const lTwist = cos(uTime.mul(lFreq.mul(1.5)).add(lSeed.mul(6.28318))).mul(0.055).mul(lWind).mul(tipMask);

    const outN = normalize(normalLocal);
    const flutterOffset = outN
      .mul(lBend)
      .add(vec3(lTwist.add(lWave.mul(0.042).mul(lGust).mul(lWind).mul(tipMask)), abs(lBend).mul(-0.14), 0.0));
    cachedLeafPos = positionLocal.add(flutterOffset) as unknown as ReturnType<typeof vec3>;
    _leafFlutterPosNodeCache.set(leafPosKey, cachedLeafPos);
  }
  nodeMat.positionNode = cachedLeafPos;

  let cachedLeafCol = _canopyColorNodeCache.get('leaf_flutter_col');
  if (!cachedLeafCol) {
    const finalRgb = applyWorldSnowRgbTsl(materialColor.rgb, {
      isFoliage: true,
      isLeafCard: true,
    });
    cachedLeafCol = vec4(finalRgb, materialOpacity);
    _canopyColorNodeCache.set('leaf_flutter_col', cachedLeafCol);
  }
  nodeMat.colorNode = cachedLeafCol;
  attachBotwPainterlyShader(nodeMat, {
    isFoliage: true,
    rimStrengthScale: 0.9,
    shadowLiftScale: 0.85,
    translucencyScale: 1.0,
    skipWorldSnow: true,
  });
  nodeMat.needsUpdate = true;

  return nodeMat;
}

/**
 * Applies single base color + true post-transform top-to-bottom vertical gradient vertex colors
 * onto a leaf-free Canopy Base puff geometry!
 */
function applyCanopyBaseVertexColors(
  geo: THREE.BufferGeometry,
  puffMatrix: THREE.Matrix4,
  crownMinY: number,
  crownMaxY: number,
  config: StylizedCanopyConfig,
  fallbackBaseColor?: string
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const baseCol = new THREE.Color(config.foliageBaseColor ?? fallbackBaseColor ?? '#4EA343');
  const topCol = new THREE.Color(config.canopyBaseTopColor ?? '#8FD652');
  const botCol = new THREE.Color(config.canopyBaseBottomColor ?? '#245A29');
  const gradStr = THREE.MathUtils.clamp(config.canopyBaseGradientStrength ?? 0.58, 0, 1);
  const scope = config.canopyBaseGradientScope ?? 'both';

  // Compute exact world-Y bounds of this puff
  const tmpV = new THREE.Vector3();
  let puffMinY = Infinity;
  let puffMaxY = -Infinity;
  const worldYs = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    tmpV.fromBufferAttribute(pos, i).applyMatrix4(puffMatrix);
    worldYs[i] = tmpV.y;
    if (tmpV.y < puffMinY) puffMinY = tmpV.y;
    if (tmpV.y > puffMaxY) puffMaxY = tmpV.y;
  }

  const puffSpan = Math.max(0.05, puffMaxY - puffMinY);
  const crownSpan = Math.max(0.1, crownMaxY - crownMinY);
  const cols = new Float32Array(pos.count * 3);
  const gradCol = new THREE.Color();
  const finalCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const wy = worldYs[i];
    const tPuff = THREE.MathUtils.clamp((wy - puffMinY) / puffSpan, 0, 1);
    const tWhole = THREE.MathUtils.clamp((wy - crownMinY) / crownSpan, 0, 1);
    const tGrad =
      scope === 'whole' ? tWhole : scope === 'perPuff' ? tPuff : tWhole * 0.55 + tPuff * 0.45;

    lerpColorSRGB(botCol, topCol, tGrad, gradCol);
    lerpColorSRGB(baseCol, gradCol, gradStr, finalCol);
    cols[i * 3] = finalCol.r;
    cols[i * 3 + 1] = finalCol.g;
    cols[i * 3 + 2] = finalCol.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
}

/**
 * Distributes 3D contoured leaves (Basic, Oak, Maple, or Triple Leaf) directly across the outer
 * surface of the canopy base puffs, following their exact contour and offset slightly outside
 * for lush 3D dimensional depth — with seasonal hue spread, size uniformity/randomness, and
 * weather-driven living wind flutter!
 */
function buildCanopyContourLeavesGroup(
  config: StylizedCanopyConfig,
  puffs: CanopyPuffTransform[],
  puffGeometry: THREE.BufferGeometry,
  treeKey: string,
  style: VisualStyleId,
  timeUniform: { value: number },
  weatherWindUniform: { value: number },
  opts?: {
    detail?: 'studio' | 'forest';
    bakeForInstancing?: boolean;
  }
): THREE.Group | null {
  if (!config.canopyLeavesEnabled || puffs.length === 0) return null;
  const detail = opts?.detail ?? 'studio';
  const rawCount = Math.max(12, Math.min(650, Math.round(config.canopyLeafCount ?? 220)));
  const count =
    detail === 'forest'
      ? Math.max(14, Math.min(68, Math.round(rawCount * 0.34)))
      : rawCount;

  const posAttr = puffGeometry.attributes.position as THREE.BufferAttribute | undefined;
  if (!posAttr || posAttr.count < 3) return null;

  const rand = createTreePrng(hashTreeSeed(`${treeKey}_contour_leaves`, config.seed));
  const shape: CanopyLeafShape = config.canopyLeafShape ?? 'basic';
  const leafGeo = getCanopyLeafGeometry(shape);

  // Build area-weighted triangle CDF from the puff mesh so leaves hug exact sculpted/GLB contours!
  const indexAttr = puffGeometry.index;
  const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (triCount <= 0) return null;

  const triCdf = new Float32Array(triCount);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();
  let totalTriArea = 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    vA.fromBufferAttribute(posAttr, i0);
    vB.fromBufferAttribute(posAttr, i1);
    vC.fromBufferAttribute(posAttr, i2);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    cross.crossVectors(e1, e2);
    totalTriArea += cross.length() * 0.5;
    triCdf[t] = totalTriArea;
  }
  if (totalTriArea <= 0.0001) return null;

  // Precompute puff world matrices, inverses (for interior overlap rejection), and surface area weights
  const puffMats: THREE.Matrix4[] = [];
  const puffInvMats: THREE.Matrix4[] = [];
  const puffNormalMats: THREE.Matrix3[] = [];
  const puffCdf = new Float32Array(puffs.length);
  const qTmp = new THREE.Quaternion();
  const eTmp = new THREE.Euler();
  const pTmp = new THREE.Vector3();
  const sTmp = new THREE.Vector3();
  let totalPuffArea = 0;
  let crownMinY = Infinity;
  let crownMaxY = -Infinity;

  for (let i = 0; i < puffs.length; i++) {
    const pf = puffs[i];
    eTmp.set(pf.rotX, pf.rotY, pf.rotZ);
    qTmp.setFromEuler(eTmp);
    pTmp.set(pf.x, pf.y, pf.z);
    sTmp.set(pf.scaleX, pf.scaleY, pf.scaleZ);
    const m = new THREE.Matrix4().compose(pTmp, qTmp, sTmp);
    puffMats.push(m);
    puffInvMats.push(m.clone().invert());
    puffNormalMats.push(new THREE.Matrix3().getNormalMatrix(m));

    const areaWeight = pf.scaleX * pf.scaleY + pf.scaleY * pf.scaleZ + pf.scaleZ * pf.scaleX;
    totalPuffArea += Math.max(0.05, areaWeight);
    puffCdf[i] = totalPuffArea;

    if (pf.y - pf.scaleY < crownMinY) crownMinY = pf.y - pf.scaleY;
    if (pf.y + pf.scaleY > crownMaxY) crownMaxY = pf.y + pf.scaleY;
  }
  const crownSpanY = Math.max(0.25, crownMaxY - crownMinY);

  const pickByCdf = (cdf: Float32Array, total: number, r: number): number => {
    const target = r * total;
    let lo = 0;
    let hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cdf[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  // Veined leaf material with crisp bump/normal relief + double-sided shading + living wind flutter
  const leafTex = getProceduralLeafBladeTextures();
  const bumpStr = THREE.MathUtils.clamp(config.foliageBumpStrength ?? 0.42, 0, 1);
  const nScale = bumpStr * 0.95;
  const leafMat =
    style === 'celToon'
      ? new THREE.MeshToonMaterial({
          color: '#FFFFFF',
          map: leafTex.map,
          normalMap: bumpStr > 0.01 ? leafTex.normalMap : null,
          normalScale: new THREE.Vector2(nScale * 0.8, nScale * 0.8),
          side: THREE.DoubleSide,
          gradientMap: getTerrainTextureAtlas().toonGradient,
        })
      : new THREE.MeshStandardMaterial({
          color: '#FFFFFF',
          map: leafTex.map,
          normalMap: bumpStr > 0.01 ? leafTex.normalMap : null,
          normalScale: new THREE.Vector2(nScale, nScale),
          roughness: 0.86,
          metalness: 0.0,
          envMapIntensity: 0.32,
          side: THREE.DoubleSide,
        });

  const windAmp = Math.max(0, config.windSway * (config.canopyLeafWindFlutter ?? 1.0));
  const bakeForInstancing = Boolean(opts?.bakeForInstancing);

  const instMesh = bakeForInstancing
    ? null
    : new THREE.InstancedMesh(
        leafGeo,
        patchLeafFlutterMaterial(leafMat, timeUniform, weatherWindUniform, windAmp),
        count
      );
  if (instMesh) {
    // Solid puff canopy underneath already casts the tree shadow in forest mode
    instMesh.castShadow = detail !== 'forest';
    instMesh.receiveShadow = detail !== 'forest';
    instMesh.userData.noVertexPaint = true;
  }

  const bakedLeafParts: THREE.BufferGeometry[] = [];
  const baseLeafNonIdx = bakeForInstancing
    ? leafGeo.index
      ? leafGeo.toNonIndexed()
      : leafGeo
    : null;

  const baseLeafColor = new THREE.Color(config.canopyLeafColor ?? '#58B446');
  const baseSize = THREE.MathUtils.clamp((config.canopyLeafSize ?? 0.22) * 0.58, 0.075, 0.42);
  const sizeRandomness = THREE.MathUtils.clamp(config.canopyLeafSizeRandomness ?? 0.45, 0, 1);
  const hueSpreadNorm = THREE.MathUtils.clamp(config.canopyLeafHueSpread ?? 16, 0, 90) / 360;
  const valueSpread = THREE.MathUtils.clamp(config.canopyLeafValueSpread ?? 0.16, 0, 0.45);
  const surfaceOffset = THREE.MathUtils.clamp(config.canopyLeafSurfaceOffset ?? 0.06, 0, 0.36);
  const tiltRandomness = THREE.MathUtils.clamp(config.canopyLeafTiltRandomness ?? 0.48, 0, 1);
  const globalHueNorm = (config.hueShift ?? 0) / 360;
  const globalSatShift = (config.saturationShift ?? 0) * 0.7;
  const globalValShift = (config.valueShift ?? 0) * 0.55;
  const sunLiftAmt = config.sunCrownGradient ?? 0.22;

  const samplePos = new THREE.Vector3();
  const sampleNorm = new THREE.Vector3();
  const worldPos = new THREE.Vector3();
  const worldNorm = new THREE.Vector3();
  const testLocal = new THREE.Vector3();
  const tangentX = new THREE.Vector3();
  const tangentY = new THREE.Vector3();
  const upRef = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();
  const leafQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();
  const leafMatrix = new THREE.Matrix4();
  const scaleVec = new THREE.Vector3();
  const leafColor = new THREE.Color();

  for (let i = 0; i < count; i++) {
    let chosenPuff = 0;
    let foundOuter = false;

    // Sample outer visible contour (rejecting interior puff overlap & dark trunk core)
    for (let attempt = 0; attempt < 6; attempt++) {
      chosenPuff = pickByCdf(puffCdf, totalPuffArea, rand());
      const triIdx = pickByCdf(triCdf, totalTriArea, rand());
      const i0 = indexAttr ? indexAttr.getX(triIdx * 3) : triIdx * 3;
      const i1 = indexAttr ? indexAttr.getX(triIdx * 3 + 1) : triIdx * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(triIdx * 3 + 2) : triIdx * 3 + 2;

      vA.fromBufferAttribute(posAttr, i0);
      vB.fromBufferAttribute(posAttr, i1);
      vC.fromBufferAttribute(posAttr, i2);

      // Uniform barycentric point inside triangle
      let r1 = rand();
      let r2 = rand();
      if (r1 + r2 > 1) {
        r1 = 1 - r1;
        r2 = 1 - r2;
      }
      const r0 = 1 - r1 - r2;
      samplePos
        .set(
          vA.x * r0 + vB.x * r1 + vC.x * r2,
          vA.y * r0 + vB.y * r1 + vC.y * r2,
          vA.z * r0 + vB.z * r1 + vC.z * r2
        );

      // Outward triangle normal (fallback to radial normal)
      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      sampleNorm.crossVectors(e1, e2);
      if (sampleNorm.lengthSq() < 1e-6) {
        sampleNorm.copy(samplePos);
      }
      sampleNorm.normalize();
      if (sampleNorm.dot(samplePos) < 0) sampleNorm.negate();

      worldPos.copy(samplePos).applyMatrix4(puffMats[chosenPuff]);
      worldNorm.copy(sampleNorm).applyMatrix3(puffNormalMats[chosenPuff]).normalize();

      // Gently reduce underside clutter facing straight down into trunk
      if (worldNorm.y < -0.62 && attempt < 4) continue;

      // Exterior overlap rejection: skip points buried inside another puff
      let buried = false;
      for (let j = 0; j < puffs.length; j++) {
        if (j === chosenPuff) continue;
        testLocal.copy(worldPos).applyMatrix4(puffInvMats[j]);
        if (testLocal.lengthSq() < 0.72) {
          buried = true;
          break;
        }
      }
      if (!buried) {
        foundOuter = true;
        break;
      }
    }

    if (!foundOuter) {
      // Ensure outward normal even on fallback
      worldNorm.normalize();
    }

    // Offset slightly outside the canopy surface along the surface normal for crisp 3D depth!
    const lift = surfaceOffset * (0.65 + rand() * 0.7);
    worldPos.addScaledVector(worldNorm, lift);

    // Build contour-following tangent frame: leaf local +Z aligns with outward canopy normal!
    if (Math.abs(worldNorm.y) < 0.92) {
      upRef.set(0, 1, 0);
    } else {
      upRef.set(1, 0, 0);
    }
    tangentX.crossVectors(upRef, worldNorm).normalize();
    tangentY.crossVectors(worldNorm, tangentX).normalize();
    basisMat.makeBasis(tangentX, tangentY, worldNorm);
    leafQuat.setFromRotationMatrix(basisMat);

    // Random organic spin around surface normal so leaves flow gracefully around the contour
    spinQuat.setFromAxisAngle(worldNorm, rand() * Math.PI * 2);
    leafQuat.premultiply(spinQuat);

    // Subtle outward pitch + fluttery 3D tilt (0 = hugs contour smoothly, 1 = lively layered 3D angle)
    const pitchOut = THREE.MathUtils.lerp(0.12, 0.42, tiltRandomness) * (0.45 + rand() * 0.85);
    const rollJitter = (rand() - 0.5) * 0.65 * tiltRandomness;
    eTmp.set(pitchOut, 0, rollJitter);
    tiltQuat.setFromEuler(eTmp);
    leafQuat.multiply(tiltQuat);

    // Per-leaf size: 0% randomness = perfectly uniform, 100% = organic size variety
    const sizeFactor = THREE.MathUtils.lerp(1.0, 0.52 + rand() * 0.96, sizeRandomness);
    const leafScale = baseSize * sizeFactor;
    // Anchor leaf midpoint cleanly over the sampled contour point (stem trails slightly behind)
    pTmp.set(0, -leafScale * 0.36, 0).applyQuaternion(leafQuat);
    worldPos.add(pTmp);

    scaleVec.set(leafScale, leafScale, leafScale);
    leafMatrix.compose(worldPos, leafQuat, scaleVec);

    // Per-leaf seasonal hue spread + brightness variance + sunlit vertical crown lift
    const heightNorm = THREE.MathUtils.clamp((worldPos.y - crownMinY) / crownSpanY, 0, 1);
    const hueJitter = (rand() - 0.5) * 2 * hueSpreadNorm;
    const satJitter = (rand() - 0.5) * 0.14;
    const valJitter = (rand() - 0.5) * 2 * valueSpread;
    const crownSun = (heightNorm - 0.42) * sunLiftAmt * 0.34;

    leafColor
      .copy(baseLeafColor)
      .offsetHSL(
        globalHueNorm + hueJitter,
        globalSatShift + satJitter,
        globalValShift + valJitter + crownSun
      );

    if (instMesh) {
      instMesh.setMatrixAt(i, leafMatrix);
      instMesh.setColorAt(i, leafColor);
    } else if (baseLeafNonIdx) {
      const part = baseLeafNonIdx.clone();
      part.applyMatrix4(leafMatrix);
      const vCount = part.attributes.position.count;
      const cols = new Float32Array(vCount * 3);
      for (let v = 0; v < vCount; v++) {
        cols[v * 3] = leafColor.r;
        cols[v * 3 + 1] = leafColor.g;
        cols[v * 3 + 2] = leafColor.b;
      }
      part.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      part.setAttribute('aHsvShift', new THREE.BufferAttribute(new Float32Array(vCount * 3), 3));
      bakedLeafParts.push(part);
    }
  }

  if (baseLeafNonIdx && baseLeafNonIdx !== leafGeo) {
    baseLeafNonIdx.dispose();
  }

  const group = new THREE.Group();
  if (instMesh) {
    instMesh.instanceMatrix.needsUpdate = true;
    if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
    instMesh.computeBoundingSphere();
    group.add(instMesh);
    return group;
  }

  const mergedLeaves = mergeGeometries(bakedLeafParts, false);
  bakedLeafParts.forEach((p) => p.dispose());
  if (!mergedLeaves) {
    leafMat.dispose();
    return null;
  }
  mergedLeaves.computeBoundingSphere();
  (leafMat as THREE.MeshStandardMaterial).vertexColors = true;
  const patchedMat = patchCanopyMaterial(leafMat, {
    instanced: true,
    usePerVertexHsvAttr: true,
    timeUniform,
    windAmp,
    weatherWindUniform,
    windTipFactor: 0.085,
    isLeafCard: true,
  });
  const bakedMesh = new THREE.Mesh(mergedLeaves, patchedMat);
  bakedMesh.castShadow = false;
  bakedMesh.receiveShadow = false;
  bakedMesh.userData.noVertexPaint = true;
  bakedMesh.userData.paintPart = 'leaves';
  group.add(bakedMesh);
  return group;
}

// ---------------------------------------------------------------------------
// Breath of the Wild / Ghibli Normal-Transferred Leaf Cluster Shell
// ---------------------------------------------------------------------------

const _botwLeafClusterTexCache = new Map<string, THREE.CanvasTexture>();
const _botwPosNodeCache = new Map<string, ReturnType<typeof vec3>>();
const _botwColNodeCache = new Map<string, ReturnType<typeof vec4>>();
const _botwOpacityNodeCache = new Map<string, ReturnType<typeof float>>();

/**
 * Generates a crisp, hand-crafted multi-leaf cutout CanvasTexture (256x256 RGBA)
 * in luminous grayscale so per-vertex seasonal & sunlit crown colors multiply cleanly.
 * Supports `individualLeafScale` (0.35..1.5) while automatically scaling leaf counts
 * so smaller individual leaves (especially birch) stay lush & dense across every card.
 */
export function getBotwLeafClusterTexture(
  species: BotwLeafSpecies,
  individualLeafScale = 1.0
): THREE.CanvasTexture {
  const s = THREE.MathUtils.clamp(Math.round(individualLeafScale * 20) / 20, 0.35, 1.5);
  const cacheKey = `${species}|${s.toFixed(2)}`;
  const cached = _botwLeafClusterTexCache.get(cacheKey);
  if (cached) return cached;

  const countBoost = THREE.MathUtils.clamp(1 / (s * s * 0.65 + 0.35), 0.72, 4.2);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    const cy = size * 0.5;
    const rand = createTreePrng(hashTreeSeed(`botw_leaf_tex_${species}_${s.toFixed(2)}`, 731));

    const fillPainterlyLeaf = (
      drawPath: () => void,
      len: number,
      baseShade: number,
      tipShade: number,
      drawVein = true
    ) => {
      const grad = ctx.createLinearGradient(0, 0, 0, -len);
      const b = Math.round(THREE.MathUtils.clamp(baseShade, 140, 245));
      const m = Math.round(THREE.MathUtils.clamp((baseShade + tipShade) * 0.52, 165, 252));
      const t = Math.round(THREE.MathUtils.clamp(tipShade, 195, 255));
      grad.addColorStop(0, `rgb(${b},${b},${b})`);
      grad.addColorStop(0.55, `rgb(${m},${m},${m})`);
      grad.addColorStop(1, `rgb(${t},${t},${t})`);

      ctx.save();
      drawPath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(135,135,135,0.28)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      if (drawVein) {
        ctx.beginPath();
        ctx.moveTo(0, -len * 0.08);
        ctx.lineTo(0, -len * 0.82);
        ctx.strokeStyle = 'rgba(255,255,255,0.24)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawOakLeaf = (len: number, width: number, shadeShift: number) => {
      fillPainterlyLeaf(
        () => {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(width * 0.42, -len * 0.06, width * 0.62, -len * 0.16, width * 0.44, -len * 0.28);
          ctx.bezierCurveTo(width * 0.96, -len * 0.34, width * 0.92, -len * 0.52, width * 0.56, -len * 0.58);
          ctx.bezierCurveTo(width * 0.88, -len * 0.68, width * 0.72, -len * 0.86, width * 0.34, -len * 0.86);
          ctx.bezierCurveTo(width * 0.24, -len * 0.99, -width * 0.24, -len * 0.99, -width * 0.34, -len * 0.86);
          ctx.bezierCurveTo(-width * 0.72, -len * 0.86, -width * 0.88, -len * 0.68, -width * 0.56, -len * 0.58);
          ctx.bezierCurveTo(-width * 0.92, -len * 0.52, -width * 0.96, -len * 0.34, -width * 0.44, -len * 0.28);
          ctx.bezierCurveTo(-width * 0.62, -len * 0.16, -width * 0.42, -len * 0.06, 0, 0);
          ctx.closePath();
        },
        len,
        182 + shadeShift,
        248 + shadeShift * 0.4
      );
    };

    const drawBirchLeaf = (len: number, width: number, shadeShift: number) => {
      fillPainterlyLeaf(
        () => {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(width * 0.95, -len * 0.26, width * 0.66, -len * 0.54);
          ctx.quadraticCurveTo(width * 0.42, -len * 0.76, 0, -len);
          ctx.quadraticCurveTo(-width * 0.42, -len * 0.76, -width * 0.66, -len * 0.54);
          ctx.quadraticCurveTo(-width * 0.95, -len * 0.26, 0, 0);
          ctx.closePath();
        },
        len,
        190 + shadeShift,
        252 + shadeShift * 0.3
      );
    };

    const drawMapleLeaf = (len: number, width: number, shadeShift: number) => {
      fillPainterlyLeaf(
        () => {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(width * 0.32, -len * 0.14);
          ctx.lineTo(width * 0.74, -len * 0.2);
          ctx.lineTo(width * 0.48, -len * 0.34);
          ctx.lineTo(width * 0.98, -len * 0.54);
          ctx.lineTo(width * 0.46, -len * 0.58);
          ctx.lineTo(width * 0.64, -len * 0.82);
          ctx.lineTo(width * 0.24, -len * 0.74);
          ctx.lineTo(0, -len);
          ctx.lineTo(-width * 0.24, -len * 0.74);
          ctx.lineTo(-width * 0.64, -len * 0.82);
          ctx.lineTo(-width * 0.46, -len * 0.58);
          ctx.lineTo(-width * 0.98, -len * 0.54);
          ctx.lineTo(-width * 0.48, -len * 0.34);
          ctx.lineTo(-width * 0.74, -len * 0.2);
          ctx.lineTo(-width * 0.32, -len * 0.14);
          ctx.closePath();
        },
        len,
        180 + shadeShift,
        250 + shadeShift * 0.35
      );
    };

    const drawBlossomFlower = (radius: number, shadeShift: number) => {
      ctx.save();
      const petals = 5;
      for (let p = 0; p < petals; p++) {
        ctx.save();
        ctx.rotate((p / petals) * Math.PI * 2);
        const grad = ctx.createRadialGradient(0, -radius * 0.18, radius * 0.08, 0, -radius * 0.55, radius * 0.95);
        const inner = Math.round(THREE.MathUtils.clamp(205 + shadeShift, 175, 245));
        const outer = Math.round(THREE.MathUtils.clamp(250 + shadeShift * 0.3, 228, 255));
        grad.addColorStop(0, `rgb(${inner},${inner},${inner})`);
        grad.addColorStop(1, `rgb(${outer},${outer},${outer})`);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(radius * 0.48, -radius * 0.24, radius * 0.52, -radius * 0.86, radius * 0.12, -radius * 0.98);
        ctx.lineTo(0, -radius * 0.86);
        ctx.lineTo(-radius * 0.12, -radius * 0.98);
        ctx.bezierCurveTo(-radius * 0.52, -radius * 0.86, -radius * 0.48, -radius * 0.24, 0, 0);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(155,155,155,0.22)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.16, 0, Math.PI * 2);
      ctx.fillStyle = 'rgb(255,255,255)';
      ctx.fill();
      ctx.restore();
    };

    const drawWillowBlade = (len: number, width: number, curve: number, shadeShift: number) => {
      fillPainterlyLeaf(
        () => {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(
            width + curve * 0.35,
            -len * 0.28,
            width * 0.65 + curve,
            -len * 0.68,
            curve * 1.15,
            -len
          );
          ctx.bezierCurveTo(
            -width * 0.65 + curve,
            -len * 0.68,
            -width + curve * 0.35,
            -len * 0.28,
            0,
            0
          );
          ctx.closePath();
        },
        len,
        180 + shadeShift,
        248 + shadeShift * 0.35,
        false
      );
    };

    const drawPineTuft = (radius: number, shadeShift: number) => {
      const needles = 11;
      for (let n = 0; n < needles; n++) {
        const ang = (n / needles) * Math.PI * 2 + (rand() - 0.5) * 0.22;
        const nLen = radius * (0.72 + rand() * 0.34);
        const nW = radius * 0.16;
        ctx.save();
        ctx.rotate(ang);
        fillPainterlyLeaf(
          () => {
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(nW, -nLen * 0.35, 0, -nLen);
            ctx.quadraticCurveTo(-nW, -nLen * 0.35, 0, 0);
            ctx.closePath();
          },
          nLen,
          172 + shadeShift,
          244 + shadeShift * 0.35,
          false
        );
        ctx.restore();
      }
    };

    const goldenAngle = 2.399963229728653;

    if (species === 'oak') {
      // Rich outer rosette ring + density-preserving fill when individual leaves are scaled smaller
      const outerCount = Math.max(8, Math.round(10 * countBoost));
      const outerMaxR = Math.max(18, 110 - 82 * s);
      for (let i = 0; i < outerCount; i++) {
        const frac = (i + 0.5) / outerCount;
        const ang =
          s < 0.85
            ? i * goldenAngle + (rand() - 0.5) * 0.28
            : (i / outerCount) * Math.PI * 2 + (rand() - 0.5) * 0.24;
        const rOff =
          s < 0.85
            ? (18 + Math.sqrt(frac) * outerMaxR) * (0.86 + rand() * 0.24)
            : 18 + rand() * 14;
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * rOff, cy + Math.sin(ang) * rOff);
        ctx.rotate(ang + Math.PI * 0.5 + (rand() - 0.5) * 0.34);
        drawOakLeaf((94 + rand() * 22) * s, (42 + rand() * 10) * s, -24 + (s < 0.85 ? (rand() - 0.5) * 14 : 0));
        ctx.restore();
      }
      // Mid overlapping fill layer
      const midCount = Math.max(5, Math.round(6 * countBoost));
      for (let i = 0; i < midCount; i++) {
        const ang = (i / midCount) * Math.PI * 2 + 0.32 + (rand() - 0.5) * 0.3;
        const rOff = (8 + rand() * (10 + Math.max(0, 1 - s) * 44));
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * rOff, cy + Math.sin(ang) * rOff);
        ctx.rotate(ang + Math.PI * 0.5 + (rand() - 0.5) * 0.24);
        drawOakLeaf((78 + rand() * 16) * s, (36 + rand() * 8) * s, -4);
        ctx.restore();
      }
      // Front sunlit hero oak leaves covering center cleanly
      const innerCount = Math.max(4, Math.round(4 * Math.sqrt(countBoost)));
      for (let i = 0; i < innerCount; i++) {
        const ang = (i / innerCount) * Math.PI * 2 + 0.55 + (rand() - 0.5) * 0.3;
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * (4 + rand() * 10), cy + Math.sin(ang) * (4 + rand() * 10));
        ctx.rotate(ang + Math.PI * 0.5);
        drawOakLeaf((64 + rand() * 14) * s, (30 + rand() * 6) * s, 14);
        ctx.restore();
      }
    } else if (species === 'birch') {
      // Dense, fine-grained spray of twinkling diamond birch leaves filling the card evenly at any leaf size
      const count = Math.max(14, Math.min(88, Math.round(20 * countBoost)));
      const maxDist = THREE.MathUtils.clamp(112 - 44 * s, 44, 102);
      for (let i = 0; i < count; i++) {
        // Back-to-front ordering: outer shadowed leaves first, sunlit center-top leaves last
        const invFrac = 1 - (i + 0.4) / count;
        const radial = Math.sqrt(Math.max(0.02, invFrac));
        const ang = i * goldenAngle + (rand() - 0.5) * 0.38;
        const dist = (4 + radial * maxDist) * (0.85 + rand() * 0.24);
        const shadeShift = THREE.MathUtils.lerp(16, -20, radial) + (rand() - 0.5) * 12;
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist);
        ctx.rotate(ang + Math.PI * 0.5 + (rand() - 0.5) * 0.68);
        drawBirchLeaf(
          (58 + rand() * 20) * s,
          (28 + rand() * 8) * s,
          shadeShift
        );
        ctx.restore();
      }
    } else if (species === 'maple') {
      // Lush overlapping 5-point maple fan spray reaching the edges cleanly
      const outerCount = Math.max(7, Math.round(8 * countBoost));
      const outerMaxR = Math.max(18, 104 - 76 * s);
      for (let i = 0; i < outerCount; i++) {
        const frac = (i + 0.5) / outerCount;
        const ang =
          s < 0.85
            ? i * goldenAngle + (rand() - 0.5) * 0.24
            : (i / outerCount) * Math.PI * 2 + (rand() - 0.5) * 0.22;
        const dist = s < 0.85 ? 14 + Math.sqrt(frac) * outerMaxR : 18 + rand() * 16;
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist);
        ctx.rotate(ang + Math.PI * 0.5 + (rand() - 0.5) * 0.28);
        drawMapleLeaf((94 + rand() * 20) * s, (52 + rand() * 10) * s, -22);
        ctx.restore();
      }
      const innerCount = Math.max(4, Math.round(5 * Math.sqrt(countBoost)));
      for (let i = 0; i < innerCount; i++) {
        const ang = (i / innerCount) * Math.PI * 2 + 0.45;
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * (8 + rand() * 14), cy + Math.sin(ang) * (8 + rand() * 14));
        ctx.rotate(ang + Math.PI * 0.5);
        drawMapleLeaf((76 + rand() * 14) * s, (44 + rand() * 8) * s, 12);
        ctx.restore();
      }
    } else if (species === 'blossom') {
      // Tender spring leaves tucked behind full airy 5-petal blossom clusters
      const leafCount = Math.max(6, Math.round(8 * countBoost));
      for (let i = 0; i < leafCount; i++) {
        const ang = i * goldenAngle + 0.2;
        const dist = 16 + Math.sqrt((i + 0.5) / leafCount) * Math.max(20, 82 - 52 * s);
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist);
        ctx.rotate(ang + Math.PI * 0.5);
        drawBirchLeaf((78 + rand() * 18) * s, (30 + rand() * 8) * s, -28);
        ctx.restore();
      }
      const bloomCount = Math.max(7, Math.min(34, Math.round(9 * countBoost)));
      for (let i = 0; i < bloomCount; i++) {
        const radial = i === 0 ? 0 : Math.sqrt(i / bloomCount);
        const ang = i * goldenAngle;
        const dist = radial * THREE.MathUtils.clamp(94 - 22 * s, 58, 92);
        ctx.save();
        ctx.translate(
          cx + Math.cos(ang) * dist + (rand() - 0.5) * 8,
          cy + Math.sin(ang) * dist + (rand() - 0.5) * 8
        );
        ctx.rotate(rand() * Math.PI * 2);
        drawBlossomFlower((38 + (1 - radial) * 10 + (rand() - 0.5) * 6) * s, THREE.MathUtils.lerp(12, -8, radial));
        ctx.restore();
      }
    } else if (species === 'willow') {
      // Full cascading curtain of long slender willow blades
      const bladeCount = Math.max(12, Math.min(48, Math.round(15 * countBoost)));
      for (let i = 0; i < bladeCount; i++) {
        const t = i / Math.max(1, bladeCount - 1) - 0.5;
        const bx = cx + t * 164 + (rand() - 0.5) * 14;
        const by = cy - 84 + Math.abs(t) * 44 + (s < 0.85 ? (i % 3) * (36 * (1 - s)) : 0) + (rand() - 0.5) * 18;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.PI + t * 0.3 + (rand() - 0.5) * 0.14);
        drawWillowBlade(
          (142 + (1 - Math.abs(t)) * 48 + rand() * 20) * Math.max(0.55, s),
          (17 + rand() * 6) * s,
          t * 22 + (rand() - 0.5) * 14,
          i % 2 === 0 ? -18 : 10
        );
        ctx.restore();
      }
    } else {
      // Pine / evergreen lush radiating starburst needle fans
      const tuftCount = Math.max(6, Math.min(28, Math.round(7 * countBoost)));
      for (let i = 0; i < tuftCount; i++) {
        const radial = i === 0 ? 0 : Math.sqrt(i / tuftCount);
        const ang = i * goldenAngle;
        const dist = radial * THREE.MathUtils.clamp(90 - 24 * s, 54, 86);
        ctx.save();
        ctx.translate(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist);
        drawPineTuft((54 + (1 - radial) * 14) * s, THREE.MathUtils.lerp(12, -20, radial));
        ctx.restore();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  _botwLeafClusterTexCache.set(cacheKey, tex);
  return tex;
}

/**
 * Patches a BotW Leaf Shell cutout material with GPU whole-crown wind sway + individual
 * leaf-cluster tip flutter (`aBotwSway`), alpha cutout (`alphaTestNode`), world snow,
 * optional 3D vertex paint (`aPaintHsv`), and Breath of the Wild painterly rim/translucency!
 */
export function patchBotwLeafShellMaterial(
  mat: THREE.Material,
  opts: {
    mapTex: THREE.Texture;
    instanced: boolean;
    timeUniform: { value: number };
    weatherWindUniform: { value: number };
    windAmp: number;
    flutterAmp: number;
    enableVertexPaintHsv: boolean;
    isEvergreen: boolean;
    alphaTest?: number;
  }
): NodeMaterial {
  const {
    mapTex,
    instanced,
    timeUniform,
    weatherWindUniform,
    windAmp,
    flutterAmp,
    enableVertexPaintHsv,
    isEvergreen,
    alphaTest = 0.4,
  } = opts;

  const nodeMat = upgradeToNodeMaterial(mat);
  if (nodeMat !== mat) {
    mat.dispose();
  }

  if (enableVertexPaintHsv) {
    nodeMat.userData.hasVertexPaintHsv = true;
  }
  nodeMat.vertexColors = false;
  nodeMat.userData._vpBakedVertexColors = true;
  nodeMat.userData.uWindAmp = windAmp;
  nodeMat.userData.uBotwFlutterAmp = flutterAmp;
  nodeMat.userData.__canopyWeatherReady = true;

  const uTime = asFloatUniformNode(timeUniform);
  const uWeatherWind = asFloatUniformNode(weatherWindUniform);
  const timeId = getUniformObjId(uTime);
  const windId = getUniformObjId(uWeatherWind);

  const posKey = `botw_sh_${instanced ? 'i' : 'u'}|${timeId}|${windId}`;
  let cachedPosNode = _botwPosNodeCache.get(posKey);
  if (!cachedPosNode) {
    const uWindAmp = safeMaterialReference('userData.uWindAmp', 'float', 0) as unknown as ReturnType<
      typeof float
    >;
    const uFlutterAmp = safeMaterialReference(
      'userData.uBotwFlutterAmp',
      'float',
      0.8
    ) as unknown as ReturnType<typeof float>;
    const effWind = uWindAmp.mul(uWeatherWind);

    const worldPos = instanced
      ? modelWorldMatrix.mul(vec4(positionLocal, 1.0)).xyz
      : modelWorldMatrix.mul(vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    const crownPhase = instanced
      ? worldPos.x.mul(0.42).add(worldPos.z.mul(0.37)).add(worldPos.y.mul(0.65))
      : worldPos.x
          .mul(0.42)
          .add(worldPos.z.mul(0.37))
          .add(worldPos.y.mul(0.65))
          .add(positionGeometry.y.mul(0.7));
    const radial = clamp(length(vec2(positionGeometry.x, positionGeometry.z)).mul(0.65).add(0.35), 0.25, 1.6);
    const macroGust = sin(uTime.mul(1.85).add(crownPhase)).add(
      sin(uTime.mul(3.3).add(crownPhase.mul(1.35))).mul(0.38)
    );
    const macroX = macroGust.mul(effWind).mul(0.082).mul(radial);
    const macroZ = cos(uTime.mul(1.48).add(crownPhase.mul(0.9))).mul(effWind).mul(0.06).mul(radial);
    const macroY = sin(uTime.mul(2.25).add(crownPhase)).mul(effWind).mul(0.022).mul(radial);

    // Individual cluster tip flutter driven by `aBotwSway` (x = tipWeight 0.14..1.0, y = clusterPhase)
    const swayAttr = attribute('aBotwSway', 'vec2');
    const tipWeight = swayAttr.x;
    const clusterPhase = swayAttr.y;
    const flutterFreq = float(2.9).add(clamp(uWeatherWind, 0.3, 3.0).mul(1.25));
    const effFlutter = uFlutterAmp.mul(uWeatherWind).mul(tipWeight);
    const flutX = sin(uTime.mul(flutterFreq).add(clusterPhase).add(positionGeometry.y.mul(0.8)))
      .mul(0.065)
      .mul(effFlutter);
    const flutZ = cos(uTime.mul(flutterFreq.mul(0.84)).add(clusterPhase.mul(1.37)))
      .mul(0.055)
      .mul(effFlutter);
    const flutY = sin(uTime.mul(flutterFreq.mul(1.18)).add(clusterPhase.mul(0.72)))
      .mul(0.032)
      .mul(effFlutter);

    cachedPosNode = positionLocal.add(
      vec3(macroX.add(flutX), macroY.add(flutY), macroZ.add(flutZ))
    ) as unknown as ReturnType<typeof vec3>;
    _botwPosNodeCache.set(posKey, cachedPosNode);
  }
  nodeMat.positionNode = cachedPosNode;

  const colKey = `botw_col_${mapTex.uuid}|${enableVertexPaintHsv ? 'vp' : 'nvp'}|${isEvergreen ? 'eg' : 'dec'}`;
  let cachedCol = _botwColNodeCache.get(colKey);
  if (!cachedCol) {
    const texSample = texture(mapTex, uv());
    const baseRgb = materialColor.rgb.mul(vertexColor().rgb);
    const baseShift = attribute('aHsvShift', 'vec3');
    const totalShift = enableVertexPaintHsv
      ? baseShift.add(attribute('aPaintHsv', 'vec3'))
      : baseShift;
    const shiftedRgb = applyHsvShiftLinearTsl(baseRgb, totalShift);
    const snowedRgb = applyWorldSnowRgbTsl(shiftedRgb.rgb, {
      isFoliage: true,
      isLeafCard: true,
      isEvergreen,
    });
    _botwOpacityNodeCache.set(colKey, texSample.a as unknown as ReturnType<typeof float>);
    cachedCol = vec4(snowedRgb, texSample.a) as unknown as ReturnType<typeof vec4>;
    _botwColNodeCache.set(colKey, cachedCol);
  }
  nodeMat.colorNode = cachedCol;

  const cachedOp = _botwOpacityNodeCache.get(colKey);
  if (cachedOp) {
    nodeMat.opacityNode = cachedOp;
  }
  nodeMat.alphaTestNode = float(alphaTest);
  nodeMat.alphaTest = alphaTest;
  nodeMat.transparent = false;
  nodeMat.side = THREE.DoubleSide;

  attachBotwPainterlyShader(nodeMat, {
    isFoliage: true,
    rimStrengthScale: 1.05,
    shadowLiftScale: 0.92,
    translucencyScale: 1.25,
    skipWorldSnow: true,
  });
  nodeMat.needsUpdate = true;
  return nodeMat;
}

/**
 * Builds a Breath of the Wild / Ghibli style normal-transferred leaf shell directly around
 * the invisible sculpted oval layout (`puffs`), with NO solid exterior canopy spheres.
 * Produces ONE merged single-draw-call BufferGeometry for the entire leaf shell (plus an
 * optional recessed low-poly shaded interior core) and works natively with InstancedMesh forests!
 */
function buildBotwLeafShellGroup(opts: {
  config: StylizedCanopyConfig;
  puffs: CanopyPuffTransform[];
  crownMinY: number;
  crownMaxY: number;
  treeKey: string;
  style: VisualStyleId;
  timeUniform: { value: number };
  weatherWindUniform: { value: number };
  vpActive: boolean;
  instancedMaterial: boolean;
  detail: 'studio' | 'forest';
}): THREE.Group {
  const {
    config,
    puffs,
    crownMinY,
    crownMaxY,
    treeKey,
    style,
    timeUniform,
    weatherWindUniform,
    vpActive,
    instancedMaterial,
    detail,
  } = opts;

  const group = new THREE.Group();
  if (puffs.length === 0) return group;

  const species: BotwLeafSpecies = config.botwLeafSpecies ?? (config.treeType === 'birch' ? 'birch' : 'oak');
  const rawCount = Math.round(THREE.MathUtils.clamp(config.botwLeafCount ?? 540, 80, 1200));
  const cardCount =
    detail === 'forest'
      ? Math.max(95, Math.min(300, Math.round(rawCount * 0.38)))
      : rawCount;
  const rawSize = THREE.MathUtils.clamp(config.botwLeafSize ?? 1.28, 0.25, 2.25);
  const baseCardSize = detail === 'forest' ? rawSize * 1.36 : rawSize;
  const perpendicular = THREE.MathUtils.clamp(config.botwLeafPerpendicular ?? 0.34, 0, 1);
  const randomness = THREE.MathUtils.clamp(config.botwLeafRandomness ?? 0.5, 0, 1);
  const normalBlend = THREE.MathUtils.clamp(config.botwLeafNormalBlend ?? 0.9, 0, 1);
  const sizeRandomness = THREE.MathUtils.clamp(config.canopyLeafSizeRandomness ?? 0.42, 0, 1);
  const hueSpreadNorm = THREE.MathUtils.clamp(config.canopyLeafHueSpread ?? 15, 0, 90) / 360;
  const valueSpread = THREE.MathUtils.clamp(config.canopyLeafValueSpread ?? 0.14, 0, 0.45);
  const globalHueNorm = (config.hueShift ?? 0) / 360;
  const globalSatShift = (config.saturationShift ?? 0) * 0.65;
  const globalValShift = (config.valueShift ?? 0) * 0.65;
  const sunLiftAmt = THREE.MathUtils.clamp(config.sunCrownGradient ?? 0.44, 0, 0.6);
  const windAmp = THREE.MathUtils.clamp(config.windSway ?? 1.0, 0, 2.2);
  const flutterAmp = THREE.MathUtils.clamp(
    (config.canopyLeafWindFlutter ?? 1.15) * Math.max(0.25, windAmp),
    0,
    3.5
  );

  const rand = createTreePrng(hashTreeSeed(treeKey, (config.seed ?? 1) + 9143));

  // Precompute puff forward, inverse & normal matrices plus whole-crown center for smooth normal transfer
  const puffMats: THREE.Matrix4[] = [];
  const puffInvMats: THREE.Matrix4[] = [];
  const puffNormalMats: THREE.Matrix3[] = [];
  const puffWeights: number[] = [];
  let totalWeight = 0;

  const crownCenter = new THREE.Vector3();
  const qTmp = new THREE.Quaternion();
  const eTmp = new THREE.Euler();
  const sTmp = new THREE.Vector3();
  const pTmp = new THREE.Vector3();

  for (const puff of puffs) {
    eTmp.set(puff.rotX, puff.rotY, puff.rotZ);
    qTmp.setFromEuler(eTmp);
    sTmp.set(puff.scaleX, puff.scaleY, puff.scaleZ);
    pTmp.set(puff.x, puff.y, puff.z);
    const m = new THREE.Matrix4().compose(pTmp, qTmp, sTmp);
    puffMats.push(m);
    puffInvMats.push(m.clone().invert());
    puffNormalMats.push(new THREE.Matrix3().getNormalMatrix(m));

    const areaWeight =
      puff.scaleX * puff.scaleY + puff.scaleY * puff.scaleZ + puff.scaleX * puff.scaleZ;
    puffWeights.push(areaWeight);
    totalWeight += areaWeight;
    crownCenter.add(pTmp);
  }
  crownCenter.divideScalar(puffs.length);
  const crownSpanY = Math.max(0.5, crownMaxY - crownMinY);

  // Allocate exact cluster counts per puff proportionally to surface area so there are zero bald lobes
  const perPuffCounts: number[] = new Array(puffs.length).fill(0);
  let assignedTotal = 0;
  for (let p = 0; p < puffs.length; p++) {
    const share = Math.max(4, Math.round((puffWeights[p] / Math.max(0.001, totalWeight)) * cardCount));
    perPuffCounts[p] = share;
    assignedTotal += share;
  }
  while (assignedTotal > cardCount) {
    let maxIdx = 0;
    for (let p = 1; p < puffs.length; p++) {
      if (perPuffCounts[p] > perPuffCounts[maxIdx]) maxIdx = p;
    }
    if (perPuffCounts[maxIdx] <= 4) break;
    perPuffCounts[maxIdx]--;
    assignedTotal--;
  }
  while (assignedTotal < cardCount) {
    perPuffCounts[assignedTotal % puffs.length]++;
    assignedTotal++;
  }

  // Optional soft shaded recessed inner core (OFF by default so zero solid spheres appear!)
  const innerCoreEnabled = config.botwInnerCoreEnabled === true;
  if (innerCoreEnabled) {
    const coreScale = THREE.MathUtils.clamp(config.botwInnerCoreScale ?? 0.6, 0.4, 0.84);
    const unitSphere = new THREE.IcosahedronGeometry(1, detail === 'forest' ? 0 : 1);
    const nonIdxSphere = unitSphere.index ? unitSphere.toNonIndexed() : unitSphere;
    if (nonIdxSphere !== unitSphere) unitSphere.dispose();

    const baseLeafCol = new THREE.Color(config.canopyLeafColor ?? config.foliageBaseColor ?? '#66C247');
    const coreDark = baseLeafCol.clone().offsetHSL(0.03, 0.04, -0.2);
    const coreMid = baseLeafCol.clone().offsetHSL(0.01, 0.02, -0.1);
    const tmpCoreCol = new THREE.Color();
    const coreParts: THREE.BufferGeometry[] = [];
    const cMat = new THREE.Matrix4();

    for (let p = 0; p < puffs.length; p++) {
      const puff = puffs[p];
      const part = nonIdxSphere.clone();
      eTmp.set(puff.rotX, puff.rotY, puff.rotZ);
      qTmp.setFromEuler(eTmp);
      sTmp.set(puff.scaleX * coreScale, puff.scaleY * coreScale, puff.scaleZ * coreScale);
      pTmp.set(puff.x, puff.y, puff.z);
      cMat.compose(pTmp, qTmp, sTmp);
      part.applyMatrix4(cMat);

      const posAttr = part.attributes.position as THREE.BufferAttribute;
      const vCount = posAttr.count;
      const cols = new Float32Array(vCount * 3);
      const hsvs = new Float32Array(vCount * 3);
      for (let v = 0; v < vCount; v++) {
        const wy = posAttr.getY(v);
        const hT = THREE.MathUtils.clamp((wy - crownMinY) / crownSpanY, 0, 1);
        tmpCoreCol.copy(coreDark).lerp(coreMid, hT * 0.72);
        cols[v * 3] = tmpCoreCol.r;
        cols[v * 3 + 1] = tmpCoreCol.g;
        cols[v * 3 + 2] = tmpCoreCol.b;
        hsvs[v * 3] = globalHueNorm;
        hsvs[v * 3 + 1] = globalSatShift;
        hsvs[v * 3 + 2] = globalValShift;
      }
      part.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      part.setAttribute('aHsvShift', new THREE.BufferAttribute(hsvs, 3));
      coreParts.push(part);
    }
    nonIdxSphere.dispose();

    const mergedCore = mergeGeometries(coreParts, false);
    coreParts.forEach((pt) => pt.dispose());
    if (mergedCore) {
      mergedCore.computeBoundingSphere();
      const rawCoreMat = adaptMaterialForVisualStyle(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.96,
          metalness: 0.0,
          vertexColors: true,
        }),
        style
      );
      const patchedCoreMat = patchCanopyMaterial(rawCoreMat, {
        instanced: instancedMaterial,
        usePerVertexHsvAttr: true,
        timeUniform,
        windAmp,
        weatherWindUniform,
        windTipFactor: 0.082,
        enableVertexPaintHsv: vpActive,
        isEvergreen: species === 'pine',
      });
      const coreMesh = new THREE.Mesh(mergedCore, patchedCoreMat);
      coreMesh.name = 'BotwLeafShellInnerCore';
      coreMesh.castShadow = detail !== 'forest' && !instancedMaterial;
      coreMesh.receiveShadow = true;
      coreMesh.userData.paintPart = 'leaves';
      group.add(coreMesh);
    }
  }

  // Cupped 4-triangle cluster quad template (5 control points -> 4 tris = 12 non-indexed vertices per card)
  // Slightly cupped along +Z so edge-on cards still hold graceful volume instead of collapsing to a thin line!
  const cupDepth = 0.14;
  const edgeBack = -0.05;
  const tplVerts: [number, number, number, number, number, number][] = [
    // [x, y, z, u, v, tipWeight]
    [0, 0, cupDepth, 0.5, 0.5, 0.14], // 0: Center
    [-0.5, 0.5, edgeBack, 0, 1, 1.0], // 1: Top-Left
    [0.5, 0.5, edgeBack, 1, 1, 1.0], // 2: Top-Right
    [0.5, -0.5, edgeBack, 1, 0, 1.0], // 3: Bottom-Right
    [-0.5, -0.5, edgeBack, 0, 0, 1.0], // 4: Bottom-Left
  ];
  // 4 CCW triangles facing +Z
  const tplTris: [number, number, number][] = [
    [0, 2, 1], // Top
    [0, 3, 2], // Right
    [0, 4, 3], // Bottom
    [0, 1, 4], // Left
  ];
  // Precompute per-triangle geometric normal in card-local space
  const tplTriNormals: THREE.Vector3[] = tplTris.map(([ia, ib, ic]) => {
    const a = new THREE.Vector3(tplVerts[ia][0], tplVerts[ia][1], tplVerts[ia][2]);
    const b = new THREE.Vector3(tplVerts[ib][0], tplVerts[ib][1], tplVerts[ib][2]);
    const c = new THREE.Vector3(tplVerts[ic][0], tplVerts[ic][1], tplVerts[ic][2]);
    return new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  });

  const vertsPerCard = 12;
  const maxVerts = assignedTotal * vertsPerCard;
  const posArr = new Float32Array(maxVerts * 3);
  const normArr = new Float32Array(maxVerts * 3);
  const uvArr = new Float32Array(maxVerts * 2);
  const colArr = new Float32Array(maxVerts * 3);
  const hsvArr = new Float32Array(maxVerts * 3);
  const swayArr = new Float32Array(maxVerts * 2);

  const baseLeafColor = new THREE.Color(config.canopyLeafColor ?? config.foliageBaseColor ?? '#66C247');
  const cardColor = new THREE.Color();
  const vertColor = new THREE.Color();

  const localDir = new THREE.Vector3();
  const worldPos = new THREE.Vector3();
  const puffNorm = new THREE.Vector3();
  const crownNorm = new THREE.Vector3();
  const shellNorm = new THREE.Vector3();
  const testLocal = new THREE.Vector3();
  const upRef = new THREE.Vector3();
  const tangentX = new THREE.Vector3();
  const tangentY = new THREE.Vector3();
  const basisMat = new THREE.Matrix4();
  const cardQuat = new THREE.Quaternion();
  const spinQuat = new THREE.Quaternion();
  const tiltQuat = new THREE.Quaternion();
  const cardMatrix = new THREE.Matrix4();
  const cardScaleVec = new THREE.Vector3();
  const vPosTmp = new THREE.Vector3();
  const vNormTmp = new THREE.Vector3();

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  let vertCursor = 0;

  for (let pIdx = 0; pIdx < puffs.length; pIdx++) {
    const countForPuff = perPuffCounts[pIdx];
    const puffMat = puffMats[pIdx];
    const puffNormalMat = puffNormalMats[pIdx];
    const phaseOffset = rand() * Math.PI * 2;
    const puffOutBias = new THREE.Vector3(
      puffs[pIdx].x - crownCenter.x,
      puffs[pIdx].y - crownCenter.y + 0.35,
      puffs[pIdx].z - crownCenter.z
    );
    if (puffOutBias.lengthSq() < 0.001) {
      puffOutBias.set(0, 1, 0);
    } else {
      puffOutBias.normalize();
    }

    for (let k = 0; k < countForPuff; k++) {
      // 22% of clusters form a soft recessed inner-leaf depth layer (pure leaves, zero solid spheres!)
      const isInnerLayer = k % 5 === 4;
      let accepted = false;
      // Full-sphere Fibonacci shell sampling with exterior-overlap rejection so zero cards are wasted inside!
      for (let attempt = 0; attempt < 14; attempt++) {
        let uY: number;
        let theta: number;
        if (attempt === 0) {
          const frac = (k + 0.5) / countForPuff;
          uY = 1 - frac * 1.96; // complete top-to-bottom coverage of the invisible oval!
          uY = THREE.MathUtils.clamp(uY + (rand() - 0.5) * (0.22 + randomness * 0.22), -0.97, 0.98);
          theta = k * goldenAngle + phaseOffset + (rand() - 0.5) * (0.45 + randomness * 0.55);
        } else {
          uY = -0.94 + rand() * 1.92;
          theta = rand() * Math.PI * 2;
        }
        const rSin = Math.sqrt(Math.max(0, 1 - uY * uY));
        localDir.set(Math.cos(theta) * rSin, uY, Math.sin(theta) * rSin);

        // Outer shell sits at ~0.95..1.04; inner leaf layer sits tucked at ~0.72..0.82 for rich volume
        const radialShell = isInnerLayer
          ? 0.72 + rand() * 0.12
          : 0.96 + (rand() - 0.5) * (0.12 + randomness * 0.2);
        worldPos.copy(localDir).multiplyScalar(radialShell).applyMatrix4(puffMat);
        puffNorm.copy(localDir).applyMatrix3(puffNormalMat).normalize();

        // Only reject deeply buried overlaps on outer shell so the entire visible silhouette is packed lush
        let buried = false;
        const burySq = isInnerLayer ? 0.45 : 0.72;
        for (let j = 0; j < puffs.length; j++) {
          if (j === pIdx) continue;
          testLocal.copy(worldPos).applyMatrix4(puffInvMats[j]);
          if (testLocal.lengthSq() < burySq) {
            buried = true;
            break;
          }
        }
        if (!buried) {
          accepted = true;
          break;
        }
      }
      if (!accepted) {
        // Fallback: place on the puff's guaranteed outward-facing hemisphere so no card is wasted buried!
        localDir
          .copy(puffOutBias)
          .add(new THREE.Vector3((rand() - 0.5) * 1.2, (rand() - 0.5) * 1.2, (rand() - 0.5) * 1.2))
          .normalize();
        const radialShell = isInnerLayer ? 0.76 : 1.0;
        worldPos.copy(localDir).multiplyScalar(radialShell).applyMatrix4(puffMat);
        puffNorm.copy(localDir).applyMatrix3(puffNormalMat).normalize();
      }

      // Compute smooth BotW transferred shell normal: 68% puff lobe normal + 32% whole-crown dome normal
      crownNorm.subVectors(worldPos, crownCenter);
      crownNorm.y += crownSpanY * 0.16;
      if (crownNorm.lengthSq() < 0.0001) {
        crownNorm.set(0, 1, 0);
      } else {
        crownNorm.normalize();
      }
      shellNorm.copy(puffNorm).lerp(crownNorm, 0.32).normalize();

      // Subtle outward lift when cards bristle perpendicularly
      const outwardLift = (isInnerLayer ? 0 : 0.03 + perpendicular * 0.08) + (rand() - 0.5) * 0.16 * randomness;
      worldPos.addScaledVector(puffNorm, outwardLift);

      // Build surface-aligned tangent basis (local +Z = puffNorm -> 0% perpendicular lies flat on oval)
      if (Math.abs(puffNorm.y) < 0.92) {
        upRef.set(0, 1, 0);
      } else {
        upRef.set(1, 0, 0);
      }
      tangentX.crossVectors(upRef, puffNorm).normalize();
      tangentY.crossVectors(puffNorm, tangentX).normalize();
      basisMat.makeBasis(tangentX, tangentY, puffNorm);
      cardQuat.setFromRotationMatrix(basisMat);

      // Spin around shell normal (willow drapes gently downward; other species spin organically 360°)
      const spinAngle =
        species === 'willow'
          ? (rand() - 0.5) * (0.45 + randomness * 0.85)
          : rand() * Math.PI * 2;
      spinQuat.setFromAxisAngle(puffNorm, spinAngle);
      cardQuat.premultiply(spinQuat);

      // Flat (0) ↔ Perpendicular (1) pitch + angular chaos controlled by Randomness
      const basePitch = THREE.MathUtils.lerp(0.05, 1.46, perpendicular);
      const pitchJitter = (rand() - 0.5) * 1.05 * randomness;
      const rollJitter = (rand() - 0.5) * 1.12 * randomness;
      const pitchSign = species === 'willow' ? 1 : rand() > 0.5 ? 1 : -1;
      eTmp.set(
        THREE.MathUtils.clamp(basePitch * pitchSign + pitchJitter, -1.55, 1.55),
        (rand() - 0.5) * 0.52 * randomness,
        rollJitter
      );
      tiltQuat.setFromEuler(eTmp);
      cardQuat.multiply(tiltQuat);

      // Cluster scale with organic size variety (inner depth leaves slightly fuller to seal internal shade)
      const sizeFactor = THREE.MathUtils.lerp(1.0, 0.68 + rand() * 0.68, sizeRandomness);
      const layerScale = isInnerLayer ? 1.12 : 1.0;
      const sX = baseCardSize * sizeFactor * layerScale * (0.94 + rand() * 0.14);
      const sY =
        baseCardSize *
        sizeFactor *
        layerScale *
        (species === 'willow' ? 1.28 : 0.94 + rand() * 0.14);
      cardScaleVec.set(sX, sY, baseCardSize * sizeFactor * layerScale);
      cardMatrix.compose(worldPos, cardQuat, cardScaleVec);

      // Rich painterly BotW leaf color: vertical sunlit crown lift + seasonal hue/value variance + inner depth shade
      const heightNorm = THREE.MathUtils.clamp((worldPos.y - crownMinY) / crownSpanY, 0, 1);
      const hueJitter = (rand() - 0.5) * 2 * hueSpreadNorm;
      const satJitter = (rand() - 0.5) * 0.12;
      const valJitter = (rand() - 0.5) * 2 * valueSpread;
      const crownSun = (heightNorm - 0.42) * sunLiftAmt * 0.38;
      const undersideAo = THREE.MathUtils.clamp(shellNorm.y * 0.08, -0.09, 0.07);
      const innerDepthAo = isInnerLayer ? -0.11 : 0;
      const warmSunHue = (heightNorm - 0.45) * sunLiftAmt * -0.028 + (isInnerLayer ? 0.022 : 0);

      cardColor
        .copy(baseLeafColor)
        .offsetHSL(
          globalHueNorm + hueJitter + warmSunHue,
          globalSatShift + satJitter,
          globalValShift + valJitter + crownSun + undersideAo + innerDepthAo
        );

      const clusterPhase = rand() * Math.PI * 2;

      // Emit 4 cupped triangles directly into flat buffers
      for (let t = 0; t < 4; t++) {
        const tri = tplTris[t];
        // Geometric face normal transformed into tree space, then blended with smooth shell normal!
        vNormTmp.copy(tplTriNormals[t]).applyQuaternion(cardQuat).normalize();
        vNormTmp.lerp(shellNorm, normalBlend).normalize();

        for (let vi = 0; vi < 3; vi++) {
          const tv = tplVerts[tri[vi]];
          vPosTmp.set(tv[0], tv[1], tv[2]).applyMatrix4(cardMatrix);

          const p3 = vertCursor * 3;
          const p2 = vertCursor * 2;
          posArr[p3] = vPosTmp.x;
          posArr[p3 + 1] = vPosTmp.y;
          posArr[p3 + 2] = vPosTmp.z;

          normArr[p3] = vNormTmp.x;
          normArr[p3 + 1] = vNormTmp.y;
          normArr[p3 + 2] = vNormTmp.z;

          uvArr[p2] = tv[3];
          uvArr[p2 + 1] = tv[4];

          // Subtle center-to-tip tonal lift for lush Ghibli leaf depth
          const tipLift = tv[5] > 0.5 ? 1.03 : 0.93;
          vertColor.setRGB(
            Math.min(1, cardColor.r * tipLift),
            Math.min(1, cardColor.g * tipLift),
            Math.min(1, cardColor.b * tipLift)
          );
          colArr[p3] = vertColor.r;
          colArr[p3 + 1] = vertColor.g;
          colArr[p3 + 2] = vertColor.b;

          hsvArr[p3] = 0;
          hsvArr[p3 + 1] = 0;
          hsvArr[p3 + 2] = 0;

          swayArr[p2] = tv[5];
          swayArr[p2 + 1] = clusterPhase;

          vertCursor++;
        }
      }
    }
  }

  const shellGeo = new THREE.BufferGeometry();
  shellGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  shellGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  shellGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  shellGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  shellGeo.setAttribute('aHsvShift', new THREE.BufferAttribute(hsvArr, 3));
  shellGeo.setAttribute('aBotwSway', new THREE.BufferAttribute(swayArr, 2));
  shellGeo.computeBoundingSphere();
  shellGeo.computeBoundingBox();

  const clusterTex = getBotwLeafClusterTexture(species, config.botwIndividualLeafSize ?? 1.0);
  const rawLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clusterTex,
    roughness: 0.85,
    metalness: 0.0,
    side: THREE.DoubleSide,
    alphaTest: 0.4,
    vertexColors: true,
  });

  const patchedLeafMat = patchBotwLeafShellMaterial(rawLeafMat, {
    mapTex: clusterTex,
    instanced: instancedMaterial,
    timeUniform,
    weatherWindUniform,
    windAmp,
    flutterAmp,
    enableVertexPaintHsv: vpActive,
    isEvergreen: species === 'pine',
    alphaTest: 0.4,
  });

  const shellMesh = new THREE.Mesh(shellGeo, patchedLeafMat);
  shellMesh.name = 'BotwLeafShell';
  // Never shadow-cast thousands of double-sided alpha-tested leaf cards; use the lightweight solid shadow proxy below!
  shellMesh.castShadow = false;
  shellMesh.receiveShadow = true;
  shellMesh.userData.paintPart = 'leaves';
  group.add(shellMesh);

  // Ultra-lightweight invisible solid shadow proxy (~20 tris per oval puff, ~120 tris/tree vs ~2,000+ alpha-tested leaf tris).
  // Renders zero color/depth in the main pass while casting lush canopy shadows with ~95% less GPU shadow cost!
  if (!innerCoreEnabled || detail === 'forest' || instancedMaterial) {
    const unitProxy = new THREE.OctahedronGeometry(1, 0);
    const nonIdxProxy = unitProxy.index ? unitProxy.toNonIndexed() : unitProxy;
    if (nonIdxProxy !== unitProxy) unitProxy.dispose();

    const proxyParts: THREE.BufferGeometry[] = [];
    const pMat = new THREE.Matrix4();
    for (let p = 0; p < puffs.length; p++) {
      const puff = puffs[p];
      const part = nonIdxProxy.clone();
      eTmp.set(puff.rotX, puff.rotY, puff.rotZ);
      qTmp.setFromEuler(eTmp);
      sTmp.set(puff.scaleX * 0.88, puff.scaleY * 0.88, puff.scaleZ * 0.88);
      pTmp.set(puff.x, puff.y, puff.z);
      pMat.compose(pTmp, qTmp, sTmp);
      part.applyMatrix4(pMat);
      proxyParts.push(part);
    }
    nonIdxProxy.dispose();

    const mergedProxy = mergeGeometries(proxyParts, false);
    proxyParts.forEach((pt) => pt.dispose());
    if (mergedProxy) {
      mergedProxy.computeBoundingSphere();
      const shadowOnlyMat = new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      const proxyMesh = new THREE.Mesh(mergedProxy, shadowOnlyMat);
      proxyMesh.name = 'BotwLeafShellShadowProxy';
      proxyMesh.castShadow = true;
      proxyMesh.receiveShadow = false;
      proxyMesh.raycast = () => {};
      proxyMesh.userData.noVertexPaint = true;
      proxyMesh.userData.isShadowProxy = true;
      group.add(proxyMesh);
    }
  }

  return group;
}

/**
 * Merges all canopy puffs belonging to one tree into 1 BufferGeometry + 1 NodeMaterial per primitive slot,
 * cutting draw calls per tree from 12-18 down to 1 while preserving per-puff HSV shift and gradients.
 */
function buildMergedCanopyPuffMeshes(opts: {
  puffs: CanopyPuffTransform[];
  canopyPrims: NormalizedCanopyPrimitive[];
  crownMinY: number;
  crownMaxY: number;
  config: StylizedCanopyConfig;
  fallbackBaseColor?: string;
  timeUniform: { value: number };
  weatherWindUniform: { value: number };
  vpActive: boolean;
  instancedMaterial: boolean;
  detail?: 'studio' | 'forest';
  targetParent: THREE.Group;
  isEvergreen?: boolean;
}): void {
  const {
    puffs,
    canopyPrims,
    crownMinY,
    crownMaxY,
    config,
    fallbackBaseColor,
    timeUniform,
    weatherWindUniform,
    vpActive,
    instancedMaterial,
    detail = 'studio',
    targetParent,
    isEvergreen = false,
  } = opts;
  if (puffs.length === 0 || canopyPrims.length === 0) return;

  const puffEuler = new THREE.Euler();
  const puffQuat = new THREE.Quaternion();
  const puffPos = new THREE.Vector3();
  const puffScale = new THREE.Vector3();
  const puffMat4 = new THREE.Matrix4();

  for (const cp of canopyPrims) {
    const isCleanBase = Boolean(cp.material.userData?.isCleanCanopyBase);
    const baseNonIdx = cp.geometry.index ? cp.geometry.toNonIndexed() : cp.geometry;
    const includeColor = isCleanBase || Boolean(baseNonIdx.attributes.color);
    const parts: THREE.BufferGeometry[] = [];

    for (const puff of puffs) {
      puffEuler.set(puff.rotX, puff.rotY, puff.rotZ);
      puffQuat.setFromEuler(puffEuler);
      puffPos.set(puff.x, puff.y, puff.z);
      puffScale.set(puff.scaleX, puff.scaleY, puff.scaleZ);
      puffMat4.compose(puffPos, puffQuat, puffScale);

      const part = baseNonIdx.clone();
      if (isCleanBase) {
        applyCanopyBaseVertexColors(
          part,
          puffMat4,
          crownMinY,
          crownMaxY,
          config,
          fallbackBaseColor
        );
      }
      part.applyMatrix4(puffMat4);
      if (!part.attributes.normal) {
        part.computeVertexNormals();
      }
      const vCount = part.attributes.position.count;
      if (!part.attributes.uv) {
        part.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
      }
      if (includeColor && !part.attributes.color) {
        const cols = new Float32Array(vCount * 3);
        cols.fill(1.0);
        part.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      }
      for (const attrName of Object.keys(part.attributes)) {
        if (
          attrName !== 'position' &&
          attrName !== 'normal' &&
          attrName !== 'uv' &&
          !(includeColor && attrName === 'color')
        ) {
          part.deleteAttribute(attrName);
        }
      }

      const hsvArr = new Float32Array(vCount * 3);
      const hx = puff.hsvShift[0];
      const hy = puff.hsvShift[1];
      const hz = puff.hsvShift[2];
      for (let v = 0; v < vCount; v++) {
        hsvArr[v * 3] = hx;
        hsvArr[v * 3 + 1] = hy;
        hsvArr[v * 3 + 2] = hz;
      }
      part.setAttribute('aHsvShift', new THREE.BufferAttribute(hsvArr, 3));
      parts.push(part);
    }

    if (baseNonIdx !== cp.geometry) {
      baseNonIdx.dispose();
    }

    const merged = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    if (!merged) continue;

    merged.computeBoundingSphere();
    merged.computeBoundingBox();

    const mat = cp.material.clone();
    if (includeColor) {
      (mat as THREE.MeshStandardMaterial).vertexColors = true;
    }
    const patchedMat = patchCanopyMaterial(mat, {
      instanced: instancedMaterial,
      usePerVertexHsvAttr: true,
      timeUniform,
      windAmp: config.windSway,
      weatherWindUniform,
      enableVertexPaintHsv: vpActive,
      isEvergreen,
    });
    const useShadowProxy = detail === 'forest' || instancedMaterial;
    const mesh = new THREE.Mesh(merged, patchedMat);
    mesh.castShadow = !useShadowProxy;
    mesh.receiveShadow = true;
    mesh.userData.paintPart = 'leaves';
    targetParent.add(mesh);
  }

  if (detail === 'forest' || instancedMaterial) {
    const unitProxy = new THREE.OctahedronGeometry(1, 0);
    const nonIdxProxy = unitProxy.index ? unitProxy.toNonIndexed() : unitProxy;
    if (nonIdxProxy !== unitProxy) unitProxy.dispose();
    const proxyParts: THREE.BufferGeometry[] = [];
    for (const puff of puffs) {
      puffEuler.set(puff.rotX, puff.rotY, puff.rotZ);
      puffQuat.setFromEuler(puffEuler);
      puffPos.set(puff.x, puff.y, puff.z);
      puffScale.set(puff.scaleX * 0.9, puff.scaleY * 0.9, puff.scaleZ * 0.9);
      puffMat4.compose(puffPos, puffQuat, puffScale);
      const part = nonIdxProxy.clone();
      part.applyMatrix4(puffMat4);
      proxyParts.push(part);
    }
    nonIdxProxy.dispose();
    const mergedProxy = mergeGeometries(proxyParts, false);
    proxyParts.forEach((p) => p.dispose());
    if (mergedProxy) {
      mergedProxy.computeBoundingSphere();
      const shadowOnlyMat = new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      const proxyMesh = new THREE.Mesh(mergedProxy, shadowOnlyMat);
      proxyMesh.name = 'CanopyPuffShadowProxy';
      proxyMesh.castShadow = true;
      proxyMesh.receiveShadow = false;
      proxyMesh.raycast = () => {};
      proxyMesh.userData.noVertexPaint = true;
      proxyMesh.userData.isShadowProxy = true;
      targetParent.add(proxyMesh);
    }
  }
}

/**
 * Builds a complete single standalone stylized tree THREE.Group for ANY of the 5 species
 * (Oak, Conifer, Birch, Fantasy, Custom), supporting base-only preview mode!
 */
export function buildSingleCanopyTreeGroup(
  config: StylizedCanopyConfig,
  treeKey: string,
  style: VisualStyleId,
  timeUniform: { value: number },
  fallbackBaseColor?: string,
  opts?: {
    baseOnly?: boolean;
    previewIndex?: number;
    sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>;
    enableVertexPaint?: boolean;
    weatherWindUniform?: { value: number };
    detail?: 'studio' | 'forest';
    instancedMaterial?: boolean;
    bakeContourLeavesForInstancing?: boolean;
  }
): THREE.Group {
  const root = new THREE.Group();
  const species: TreeSpeciesType = config.treeType ?? 'oak';
  const sceneryTextures = opts?.sceneryTextures;
  const detail = opts?.detail ?? 'studio';
  const instancedMaterial = Boolean(opts?.instancedMaterial);
  const hasStrokes = (config.vertexPaintStrokes?.length ?? 0) > 0;
  const vpActive = Boolean(opts?.enableVertexPaint || hasStrokes);
  const weatherWindUniform = opts?.weatherWindUniform ?? DEFAULT_WEATHER_WIND_UNIFORM;

  // 0. EZ-Tree Recursive Multi-Level Branching Mode
  if (config.treeGeneratorMode === 'ezTree') {
    const ezRes = buildEzTreeGroup(config, treeKey, style, timeUniform, {
      baseOnly: opts?.baseOnly,
      sceneryTextures,
      weatherWindUniform,
      detail,
    });
    root.add(ezRes.group);

    if (!opts?.baseOnly) {
      const attachPuffs = ezRes.foliageMode === 'canopyPuffs' || ezRes.foliageMode === 'both';
      const fruitAnchors: CanopyPuffTransform[] = [];

      if (attachPuffs) {
        const fakeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, ezRes.trunkTopY, 0),
        ]);
        const syntheticBase: BuiltTreeBase = {
          group: root,
          trunkTopY: ezRes.trunkTopY,
          trunkCurve: fakeCurve,
          branchTips: ezRes.branchTips,
          branchAnchors: ezRes.branchAnchors,
          twigAttachments: [],
          hasHollow: false,
          hasRoots: false,
          rootSinkLocal: 0,
        };
        const layout = generateTreeCanopyLayout(config, treeKey, ezRes.branchTips, syntheticBase);
        const canopyPrims = extractNormalizedCanopyPrimitives(
          config.canopyAssetId,
          style,
          config,
          fallbackBaseColor,
          sceneryTextures,
          detail
        );

        let crownMinY = Infinity;
        let crownMaxY = -Infinity;
        for (const puff of layout.puffs) {
          fruitAnchors.push(puff);
          if (puff.y - puff.scaleY < crownMinY) crownMinY = puff.y - puff.scaleY;
          if (puff.y + puff.scaleY > crownMaxY) crownMaxY = puff.y + puff.scaleY;
        }

        buildMergedCanopyPuffMeshes({
          puffs: layout.puffs,
          canopyPrims,
          crownMinY,
          crownMaxY,
          config,
          fallbackBaseColor,
          timeUniform,
          weatherWindUniform,
          vpActive,
          instancedMaterial,
          detail,
          targetParent: root,
          isEvergreen: species === 'conifer' || ezRes.isEvergreen,
        });

        canopyPrims.forEach((cp) => {
          cp.material.dispose();
          cp.geometry.dispose();
        });
      } else if (ezRes.branchTips.length > 0) {
        const minTipY = ezRes.trunkTopY * 0.62;
        const highTips = ezRes.branchTips.filter((t) => t.y >= minTipY);
        const chosenTips = (highTips.length > 0 ? highTips : ezRes.branchTips).slice(0, 16);
        for (const tip of chosenTips) {
          fruitAnchors.push({
            x: tip.x,
            y: tip.y,
            z: tip.z,
            scaleX: 0.45,
            scaleY: 0.45,
            scaleZ: 0.45,
            rotX: 0,
            rotY: 0,
            rotZ: 0,
            hsvShift: [0, 0, 0],
          });
        }
      }

      if (fruitAnchors.length > 0) {
        root.userData.canopyPuffs = fruitAnchors;
        let cMinY = Infinity;
        let cMaxY = -Infinity;
        for (const a of fruitAnchors) {
          if (a.y - a.scaleY < cMinY) cMinY = a.y - a.scaleY;
          if (a.y + a.scaleY > cMaxY) cMaxY = a.y + a.scaleY;
        }
        if (Number.isFinite(cMinY) && Number.isFinite(cMaxY)) {
          root.userData.canopyBounds = { minY: cMinY, maxY: cMaxY };
        }
        if (config.fruitEnabled) {
          const fruitGrp = buildTreeFruitGroup(
            config,
            fruitAnchors,
            treeKey,
            style,
            sceneryTextures,
            detail
          );
          if (fruitGrp) {
            root.add(fruitGrp);
          }
        }
      }
    }

    if (vpActive) {
      prepareObjectForVertexPainting(root);
      if (hasStrokes) {
        applyVertexPaintStrokesToObject(root, config.vertexPaintStrokes);
      }
    }
    return root;
  }

  // 1. Build sculpted Tree Base (trunk, bark lines, major canopy branches, birch twigs, roots, owl hollow)
  const treeScale = THREE.MathUtils.clamp(config.treeScale ?? 1.0, 0.4, 6.0);
  const contentRoot = Math.abs(treeScale - 1.0) > 0.001 ? new THREE.Group() : root;
  if (contentRoot !== root) {
    contentRoot.scale.setScalar(treeScale);
    root.add(contentRoot);
  }

  const base = buildProceduralTreeBase(
    config,
    treeKey,
    style,
    opts?.previewIndex,
    sceneryTextures,
    detail
  );
  contentRoot.add(base.group);
  root.userData.hasRoots = base.hasRoots;
  root.userData.rootSinkLocal = base.rootSinkLocal * treeScale;
  root.userData.treeScale = treeScale;
  if (base.hollowChamberSpec) {
    root.userData.hasEnterableHollow = true;
    root.userData.hollowChamberSpec = {
      ...base.hollowChamberSpec,
      centerX: base.hollowChamberSpec.centerX * treeScale,
      centerY: base.hollowChamberSpec.centerY * treeScale,
      centerZ: base.hollowChamberSpec.centerZ * treeScale,
      floorY: base.hollowChamberSpec.floorY * treeScale,
      ceilingY: base.hollowChamberSpec.ceilingY * treeScale,
      chamberRadius: base.hollowChamberSpec.chamberRadius * treeScale,
      doorHalfW: base.hollowChamberSpec.doorHalfW * treeScale,
      doorHalfH: base.hollowChamberSpec.doorHalfH * treeScale,
      trunkRadius: base.hollowChamberSpec.trunkRadius * treeScale,
    };
  }

  if (!opts?.baseOnly) {
    // 2. Species-specific Canopy
    if (species === 'conifer') {
      const { group: conGroup } = buildConiferCanopyGroup(
        config,
        base,
        treeKey,
        style,
        timeUniform,
        sceneryTextures,
        vpActive,
        weatherWindUniform,
        instancedMaterial,
        detail
      );
      contentRoot.add(conGroup);
    } else if (config.botwLeafShellEnabled) {
      // 2b. Breath of the Wild / Ghibli Normal-Transferred Leaf Shell (invisible oval guide volumes, NO solid spheres!)
      const layout = generateTreeCanopyLayout(config, treeKey, base.branchTips, base);
      let crownMinY = Infinity;
      let crownMaxY = -Infinity;
      for (const puff of layout.puffs) {
        if (puff.y - puff.scaleY < crownMinY) crownMinY = puff.y - puff.scaleY;
        if (puff.y + puff.scaleY > crownMaxY) crownMaxY = puff.y + puff.scaleY;
      }

      const botwShellGrp = buildBotwLeafShellGroup({
        config,
        puffs: layout.puffs,
        crownMinY,
        crownMaxY,
        treeKey,
        style,
        timeUniform,
        weatherWindUniform,
        vpActive,
        instancedMaterial,
        detail,
      });
      contentRoot.add(botwShellGrp);

      if (layout.puffs.length > 0) {
        root.userData.canopyPuffs =
          Math.abs(treeScale - 1.0) > 0.001
            ? layout.puffs.map((p) => ({
                ...p,
                x: p.x * treeScale,
                y: p.y * treeScale,
                z: p.z * treeScale,
                scaleX: p.scaleX * treeScale,
                scaleY: p.scaleY * treeScale,
                scaleZ: p.scaleZ * treeScale,
              }))
            : layout.puffs;
        if (Number.isFinite(crownMinY) && Number.isFinite(crownMaxY)) {
          root.userData.canopyBounds = {
            minY: crownMinY * treeScale,
            maxY: crownMaxY * treeScale,
          };
        }
      }

      const fruitGrp = buildTreeFruitGroup(
        config,
        layout.puffs,
        treeKey,
        style,
        sceneryTextures,
        detail
      );
      if (fruitGrp) {
        contentRoot.add(fruitGrp);
      }
    } else if (species === 'birch') {
      const { group: birchGroup } = buildBirchLeafCanopyGroup(
        config,
        base,
        treeKey,
        style,
        timeUniform,
        sceneryTextures,
        vpActive,
        weatherWindUniform,
        instancedMaterial,
        detail
      );
      contentRoot.add(birchGroup);
    } else {
      // 3. Oak, Fantasy & Custom: overlapping squished GLB or leaf-free grain/gradient canopy puffs (merged per tree!)
      const layout = generateTreeCanopyLayout(config, treeKey, base.branchTips, base);
      const canopyPrims = extractNormalizedCanopyPrimitives(
        config.canopyAssetId,
        style,
        config,
        fallbackBaseColor,
        sceneryTextures,
        detail
      );

      // Compute whole-crown vertical bounds for cleanBase top-to-bottom gradient
      let crownMinY = Infinity;
      let crownMaxY = -Infinity;
      for (const puff of layout.puffs) {
        if (puff.y - puff.scaleY < crownMinY) crownMinY = puff.y - puff.scaleY;
        if (puff.y + puff.scaleY > crownMaxY) crownMaxY = puff.y + puff.scaleY;
      }

      buildMergedCanopyPuffMeshes({
        puffs: layout.puffs,
        canopyPrims,
        crownMinY,
        crownMaxY,
        config,
        fallbackBaseColor,
        timeUniform,
        weatherWindUniform,
        vpActive,
        instancedMaterial,
        detail,
        targetParent: contentRoot,
      });

      // 4. Optional 3D Contour-Following Canopy Leaves (Basic, Oak, Maple, Triple)
      if (config.canopyLeavesEnabled && canopyPrims.length > 0) {
        const contourLeavesGrp = buildCanopyContourLeavesGroup(
          config,
          layout.puffs,
          canopyPrims[0].geometry,
          treeKey,
          style,
          timeUniform,
          weatherWindUniform,
          {
            detail,
            bakeForInstancing: opts?.bakeContourLeavesForInstancing,
          }
        );
        if (contourLeavesGrp) {
          contentRoot.add(contourLeavesGrp);
        }
      }

      canopyPrims.forEach((cp) => {
        cp.material.dispose();
        cp.geometry.dispose();
      });

      // Expose exact raised canopy puff geometry & vertical bounds for orchard fruit & Play Mode climbing
      if (layout.puffs.length > 0) {
        root.userData.canopyPuffs =
          Math.abs(treeScale - 1.0) > 0.001
            ? layout.puffs.map((p) => ({
                ...p,
                x: p.x * treeScale,
                y: p.y * treeScale,
                z: p.z * treeScale,
                scaleX: p.scaleX * treeScale,
                scaleY: p.scaleY * treeScale,
                scaleZ: p.scaleZ * treeScale,
              }))
            : layout.puffs;
        if (Number.isFinite(crownMinY) && Number.isFinite(crownMaxY)) {
          root.userData.canopyBounds = {
            minY: crownMinY * treeScale,
            maxY: crownMaxY * treeScale,
          };
        }
      }

      // 5. Optional Fruit (Oak, Fantasy & Custom)
      const fruitGrp = buildTreeFruitGroup(
        config,
        layout.puffs,
        treeKey,
        style,
        sceneryTextures,
        detail
      );
      if (fruitGrp) {
        contentRoot.add(fruitGrp);
      }
    }
  }

  // 6. Prepare & replay any hand-painted 3D vertex color / hue-shift strokes across leaves & branches
  if (vpActive) {
    prepareObjectForVertexPainting(root);
    if (hasStrokes) {
      applyVertexPaintStrokesToObject(root, config.vertexPaintStrokes);
    }
  }

  return root;
}

export interface ProceduralForestTreeRecord {
  item: ScatterItem;
  y: number;
  treeGroup?: THREE.Group;
  batchedEntries?: BatchEntryRef[];
  baseScale?: number;
  canopyBounds?: { minY: number; maxY: number };
  canopyPuffs?: CanopyPuffTransform[];
  fruitGroup?: THREE.Group;
  fruitHolder?: THREE.Group;
  colorHex: string;
}

/**
 * Computes a structural signature key for grouping identical tree styles into shared multi-variant
 * InstancedMesh archetypes (excluding fruit fields so orchard vs. non-orchard oaks share geometry).
 */
export function getForestTreeArchetypeKey(config: StylizedCanopyConfig): string {
  const {
    fruitEnabled: _fe,
    fruitCount: _fc,
    fruitSize: _fs,
    fruitColor: _fcol,
    fruitGlow: _fg,
    fruitDistribution: _fd,
    fruitAssetId: _fa,
    fruitTexture: _ft,
    targetTrees: _tt,
    speciesProfiles: _sp,
    ...structural
  } = config;
  return JSON.stringify(structural);
}

interface ExtractedArchetypePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  isFoliage: boolean;
  isShadowProxy?: boolean;
  paintPart?: string;
}

function getRepresentativeTreeColorHex(
  config: StylizedCanopyConfig,
  fallbackBaseColor?: string
): string {
  return config.treeGeneratorMode === 'ezTree'
    ? config.ezTree?.leafTint ?? fallbackBaseColor ?? '#55AB42'
    : config.treeType === 'conifer'
    ? config.coniferTopColor ?? '#55A84E'
    : config.botwLeafShellEnabled
    ? config.canopyLeafColor ?? config.foliageBaseColor ?? fallbackBaseColor ?? '#66C247'
    : config.treeType === 'birch'
    ? config.birchLeafColor ?? '#88C846'
    : config.canopyLeavesEnabled
    ? config.canopyLeafColor ?? config.foliageBaseColor ?? fallbackBaseColor ?? '#4EA343'
    : config.foliageBaseColor ?? fallbackBaseColor ?? '#4EA343';
}

/**
 * Builds a lush forest of unique procedural-base + stylized-canopy trees for the island
 * (supporting roots, owl hollows, gnarl, conifer gradients, birch leaf sprigs, GLB puffs,
 * leaf-free grain/gradient canopy bases, 3D contour leaves & fruit), batching repeated styles
 * into multi-variant THREE.InstancedMesh archetypes while keeping every tree individually
 * choppable, wobblable, climbable, and harvestable in Play Mode!
 */
export function buildProceduralCanopyForest(
  trees: { item: ScatterItem; y: number; config: StylizedCanopyConfig }[],
  style: VisualStyleId,
  timeUniform: { value: number },
  fallbackBaseColor?: string,
  sceneryTextures?: Partial<Record<SceneryTextureSlot, SurfaceTextureSettings>>,
  weatherWindUniform: { value: number } = DEFAULT_WEATHER_WIND_UNIFORM
): { group: THREE.Group; records: ProceduralForestTreeRecord[] } {
  const forestGroup = new THREE.Group();
  const records: ProceduralForestTreeRecord[] = new Array(trees.length);

  // Bucket trees by structural archetype signature while preserving original indices
  const sigGroups = new Map<
    string,
    { entry: { item: ScatterItem; y: number; config: StylizedCanopyConfig }; origIdx: number }[]
  >();
  for (let i = 0; i < trees.length; i++) {
    const entry = trees[i];
    const sig = getForestTreeArchetypeKey(entry.config);
    let bucket = sigGroups.get(sig);
    if (!bucket) {
      bucket = [];
      sigGroups.set(sig, bucket);
    }
    bucket.push({ entry, origIdx: i });
  }

  const dummy = new THREE.Object3D();
  const instTint = new THREE.Color();
  const leafBoundsBox = new THREE.Box3();
  const childBox = new THREE.Box3();
  const identityMat = new THREE.Matrix4();

  for (const [sigKey, bucket] of sigGroups.entries()) {
    // Small singleton/pair groups keep individual lightweight merged groups
    if (bucket.length < 3) {
      for (const { entry, origIdx } of bucket) {
        const { item, y, config } = entry;
        const treeGroup = buildSingleCanopyTreeGroup(
          config,
          item.id,
          style,
          timeUniform,
          fallbackBaseColor,
          { sceneryTextures, weatherWindUniform, detail: 'forest' }
        );
        const s =
          config.treeType === 'conifer'
            ? Math.max(0.58, item.size * 1.14)
            : Math.max(1.04, item.size * 1.16);
        const rootSinkLocal = (treeGroup.userData.rootSinkLocal as number | undefined) ?? 0;
        const placedY = y - rootSinkLocal * s;
        treeGroup.position.set(item.x, placedY, item.z);
        treeGroup.rotation.set(0, item.rotation, 0);
        treeGroup.scale.setScalar(s);
        forestGroup.add(treeGroup);

        records[origIdx] = {
          item,
          y: placedY,
          treeGroup,
          baseScale: s,
          colorHex: getRepresentativeTreeColorHex(config, fallbackBaseColor),
        };
      }
      continue;
    }

    // Build seeded variants per shared forest style (6 varied organic silhouettes for Conifer, Oak & Birch!)
    const bucketSpecies = bucket[0].entry.config.treeType ?? 'oak';
    const isConiferBucket = bucketSpecies === 'conifer';
    const isBirchBucket = bucketSpecies === 'birch';
    const isOakBucket = bucketSpecies === 'oak';
    const maxVariants = 6;
    const sigHash = hashTreeSeed(sigKey, bucket[0].entry.config.seed);
    const repConfig: StylizedCanopyConfig = {
      ...bucket[0].entry.config,
      fruitEnabled: false,
    };
    const randAmt = THREE.MathUtils.clamp(repConfig.forestRandomness ?? 0.65, 0, 1);
    const desiredVariants =
      randAmt <= 0.12 ? 1 : Math.max(2, Math.min(maxVariants, Math.round(1 + randAmt * 5)));
    const variantCount = Math.min(desiredVariants, bucket.length);
    const repColorHex = getRepresentativeTreeColorHex(repConfig, fallbackBaseColor);
    const blendMul = (mul: number) => 1 + (mul - 1) * randAmt;
    const blendDelta = (d: number) => d * randAmt;
    const organicBendCycle = ['arc', 'scurve', 'twist'] as const;

    // Six organic conifer archetypes spanning low ground-sweeping spruces, compact saplings,
    // lush mid-skirt alpine firs, and tall cathedral pines with exposed carved-bark trunks
    const coniferArchetypeProfiles = [
      { heightMul: 1.0, skirtFrac: 0.14, tierDelta: 2, widthMul: 1.14, droopDelta: 0.12 },  // Low ground-sweeping spruce
      { heightMul: 1.08, skirtFrac: 0.24, tierDelta: 1, widthMul: 1.04, droopDelta: 0.04 }, // Lush alpine fir
      { heightMul: 0.76, skirtFrac: 0.12, tierDelta: 0, widthMul: 1.08, droopDelta: -0.04 },// Compact bushy young pine
      { heightMul: 1.02, skirtFrac: 0.36, tierDelta: 0, widthMul: 0.98, droopDelta: 0.0 },  // Classic woodland pine
      { heightMul: 1.24, skirtFrac: 0.28, tierDelta: 2, widthMul: 0.92, droopDelta: 0.08 }, // Tall mountain sentinel
      { heightMul: 1.32, skirtFrac: 0.48, tierDelta: -1, widthMul: 0.96, droopDelta: -0.06 },// Tall high-trunk cathedral pine
    ];

    // Six organic oak archetypes spanning stout ancient meadow oaks, tall woodland oaks,
    // airy asymmetric grove oaks, compact young saplings, wide umbrella elders, and sunlit leaning oaks
    const oakArchetypeProfiles = [
      { heightMul: 1.0, thickMul: 1.06, spreadMul: 1.14, puffScaleMul: 1.08, leanDelta: 0.04, canopyHDelta: -0.15 }, // Broad meadow oak
      { heightMul: 1.22, thickMul: 0.92, spreadMul: 0.92, puffScaleMul: 0.96, leanDelta: -0.05, canopyHDelta: 0.85 },// Tall woodland oak
      { heightMul: 0.78, thickMul: 0.78, spreadMul: 0.88, puffScaleMul: 0.88, leanDelta: 0.02, canopyHDelta: -0.95 },// Compact young oak sapling
      { heightMul: 1.06, thickMul: 1.18, spreadMul: 1.26, puffScaleMul: 1.14, leanDelta: 0.14, canopyHDelta: 0.12 }, // Wide umbrella elder oak
      { heightMul: 0.92, thickMul: 0.96, spreadMul: 1.08, puffScaleMul: 1.02, leanDelta: 0.22, canopyHDelta: -0.35 },// Sunlit leaning grove oak
      { heightMul: 1.14, thickMul: 1.02, spreadMul: 1.04, puffScaleMul: 1.04, leanDelta: -0.1, canopyHDelta: 0.45 }, // Classic storied oak
    ];

    // Six organic birch archetypes spanning slender silver saplings, tall graceful woodland birches,
    // airy weeping birches, leaning meadow birches, compact grove birches, and tall high-crown birches
    const birchArchetypeProfiles = [
      { heightMul: 1.0, thickMul: 0.95, leanDelta: 0.04, droopDelta: 0.0, leafDenMul: 1.0, spreadMul: 1.0 },         // Graceful woodland birch
      { heightMul: 1.26, thickMul: 0.86, leanDelta: -0.06, droopDelta: 0.08, leafDenMul: 0.92, spreadMul: 0.92 },    // Tall slender silver spire
      { heightMul: 0.76, thickMul: 0.78, leanDelta: 0.08, droopDelta: -0.06, leafDenMul: 1.12, spreadMul: 1.06 },    // Young leafy birch sapling
      { heightMul: 1.08, thickMul: 1.04, leanDelta: 0.24, droopDelta: 0.18, leafDenMul: 1.08, spreadMul: 1.16 },     // Leaning weeping meadow birch
      { heightMul: 0.9, thickMul: 1.08, leanDelta: -0.14, droopDelta: 0.05, leafDenMul: 1.15, spreadMul: 1.12 },     // Full bushy grove birch
      { heightMul: 1.18, thickMul: 0.92, leanDelta: 0.12, droopDelta: 0.12, leafDenMul: 0.96, spreadMul: 1.04 },     // High-crown sunlit birch
    ];

    const mossSettings = resolveTreeMossSettings(repConfig);
    const partialMossActive =
      mossSettings.enabled && mossSettings.treeChance > 0.001 && mossSettings.treeChance < 0.999;

    const variantBuckets: typeof bucket[] = Array.from({ length: variantCount }, () => []);
    for (let k = 0; k < bucket.length; k++) {
      if (partialMossActive && variantCount >= 2) {
        // Deterministically route mossy vs non-mossy trees into matching variant slots so mossTreeChance % is exact!
        const wantsMoss = shouldTreeHaveMoss(bucket[k].entry.item.id, repConfig);
        const mossyVariantCount = Math.max(
          1,
          Math.min(variantCount - 1, Math.round(variantCount * mossSettings.treeChance))
        );
        const targetV = wantsMoss
          ? k % mossyVariantCount
          : mossyVariantCount + (k % Math.max(1, variantCount - mossyVariantCount));
        variantBuckets[targetV].push(bucket[k]);
      } else {
        variantBuckets[k % variantCount].push(bucket[k]);
      }
    }

    for (let v = 0; v < variantCount; v++) {
      const placements = variantBuckets[v];
      if (placements.length === 0) continue;

      let variantConfig: StylizedCanopyConfig = {
        ...repConfig,
        seed: (repConfig.seed ?? 101) + v * 37,
      };
      if (partialMossActive && variantCount >= 2) {
        const mossyVariantCount = Math.max(
          1,
          Math.min(variantCount - 1, Math.round(variantCount * mossSettings.treeChance))
        );
        const isMossVariant = v < mossyVariantCount;
        variantConfig = {
          ...variantConfig,
          mossMode: isMossVariant ? 'all' : 'none',
          mossTreeChance: isMossVariant ? 1 : 0,
        };
      }

      const baseGnarl =
        repConfig.gnarlAmount ?? (isOakBucket ? 0.35 : isBirchBucket ? 0.22 : 0.1);
      const baseBendStyle = repConfig.trunkBendStyle ?? 'auto';
      const variantGnarl =
        baseBendStyle === 'straight' || baseGnarl <= 0.05
          ? baseGnarl
          : THREE.MathUtils.clamp(baseGnarl * (1 + (((v % 3) - 1) * 0.28 * randAmt)), 0.06, 1);
      const variantBendStyle: StylizedCanopyConfig['trunkBendStyle'] =
        baseBendStyle !== 'auto'
          ? baseBendStyle
          : baseGnarl <= 0.05
          ? 'straight'
          : randAmt <= 0.15
          ? 'scurve'
          : organicBendCycle[v % organicBendCycle.length];

      if (isConiferBucket) {
        const prof = coniferArchetypeProfiles[v % coniferArchetypeProfiles.length];
        const baseTrunkH = repConfig.trunkHeight ?? 6.4;
        const variedTrunkH = THREE.MathUtils.clamp(baseTrunkH * blendMul(prof.heightMul), 3.2, 8.6);
        const variedSkirtFrac = THREE.MathUtils.lerp(0.28, prof.skirtFrac, randAmt);
        const variedCanopyH = THREE.MathUtils.clamp(
          variedTrunkH * variedSkirtFrac * 0.85 + ((repConfig.canopyHeight ?? 1.9) - 1.9) * 0.4,
          0.55,
          variedTrunkH * 0.62
        );
        variantConfig = {
          ...variantConfig,
          trunkHeight: variedTrunkH,
          trunkLean:
            variantGnarl > 0.06
              ? THREE.MathUtils.clamp(
                  (repConfig.trunkLean ?? 0.12) + Math.max(0.08, variantGnarl * 0.35),
                  0,
                  0.85
                )
              : repConfig.trunkLean,
          gnarlAmount: variantGnarl,
          trunkBendStyle: variantBendStyle,
          canopyHeight: variedCanopyH,
          coniferTiers: THREE.MathUtils.clamp(
            Math.round((repConfig.coniferTiers ?? 9) + blendDelta(prof.tierDelta)),
            5,
            11
          ),
          coniferWidth: THREE.MathUtils.clamp(
            (repConfig.coniferWidth ?? 1.52) * blendMul(prof.widthMul),
            0.85,
            2.3
          ),
          coniferDroop: THREE.MathUtils.clamp(
            (repConfig.coniferDroop ?? 0.34) + blendDelta(prof.droopDelta),
            -0.6,
            0.9
          ),
        };
      } else if (isOakBucket) {
        const prof = oakArchetypeProfiles[v % oakArchetypeProfiles.length];
        const baseTrunkH = repConfig.trunkHeight ?? 5.6;
        const variedTrunkH = THREE.MathUtils.clamp(baseTrunkH * blendMul(prof.heightMul), 3.0, 7.2);
        const baseCanopyH = repConfig.canopyHeight ?? 5.8;
        variantConfig = {
          ...variantConfig,
          trunkHeight: variedTrunkH,
          trunkThickness: THREE.MathUtils.clamp(
            (repConfig.trunkThickness ?? 1.0) * blendMul(prof.thickMul),
            0.55,
            1.85
          ),
          trunkLean: THREE.MathUtils.clamp(
            (repConfig.trunkLean ?? 0.24) + blendDelta(prof.leanDelta),
            0,
            0.85
          ),
          gnarlAmount: variantGnarl,
          trunkBendStyle: variantBendStyle,
          canopyHeight: THREE.MathUtils.clamp(
            baseCanopyH + blendDelta(prof.canopyHDelta),
            2.4,
            7.0
          ),
          clusterSpread: THREE.MathUtils.clamp(
            (repConfig.clusterSpread ?? 1.02) * blendMul(prof.spreadMul),
            0.65,
            1.75
          ),
          basePuffSize: THREE.MathUtils.clamp(
            (repConfig.basePuffSize ?? 1.04) * blendMul(prof.puffScaleMul),
            0.72,
            1.6
          ),
          majorBranchSpread: THREE.MathUtils.clamp(
            (repConfig.majorBranchSpread ?? 0.88) * blendMul(prof.spreadMul),
            0.45,
            1.4
          ),
        };
      } else if (isBirchBucket) {
        const prof = birchArchetypeProfiles[v % birchArchetypeProfiles.length];
        const baseTrunkH = repConfig.trunkHeight ?? 5.2;
        const variedTrunkH = THREE.MathUtils.clamp(baseTrunkH * blendMul(prof.heightMul), 3.6, 7.8);
        const baseCanopyH = repConfig.canopyHeight ?? 5.0;
        variantConfig = {
          ...variantConfig,
          trunkHeight: variedTrunkH,
          canopyHeight: THREE.MathUtils.clamp(
            baseCanopyH * blendMul(prof.heightMul),
            3.4,
            7.6
          ),
          trunkThickness: THREE.MathUtils.clamp(
            (repConfig.trunkThickness ?? 0.64) * blendMul(prof.thickMul),
            0.42,
            1.15
          ),
          trunkLean: THREE.MathUtils.clamp(
            (repConfig.trunkLean ?? 0.34) + blendDelta(prof.leanDelta),
            0.02,
            0.82
          ),
          gnarlAmount: variantGnarl,
          trunkBendStyle: variantBendStyle,
          birchBranchDroop: THREE.MathUtils.clamp(
            (repConfig.birchBranchDroop ?? 0.28) + blendDelta(prof.droopDelta),
            0.05,
            0.85
          ),
          birchLeafDensity: THREE.MathUtils.clamp(
            (repConfig.birchLeafDensity ?? 1.45) * blendMul(prof.leafDenMul),
            0.7,
            2.0
          ),
          majorBranchSpread: THREE.MathUtils.clamp(
            (repConfig.majorBranchSpread ?? 0.72) * blendMul(prof.spreadMul),
            0.42,
            1.25
          ),
        };
      }

      const archTreeKey = `forest_arch_${sigHash}_v${v}`;
      const archetype = buildSingleCanopyTreeGroup(
        variantConfig,
        archTreeKey,
        style,
        timeUniform,
        fallbackBaseColor,
        {
          sceneryTextures,
          weatherWindUniform,
          detail: 'forest',
          instancedMaterial: true,
          bakeContourLeavesForInstancing: true,
        }
      );
      archetype.updateMatrixWorld(true);

      const rootSinkLocal = (archetype.userData.rootSinkLocal as number | undefined) ?? 0;
      const archPuffs = archetype.userData.canopyPuffs as CanopyPuffTransform[] | undefined;
      let archBounds = archetype.userData.canopyBounds as
        | { minY: number; maxY: number }
        | undefined;

      if (!archBounds) {
        leafBoundsBox.makeEmpty();
        archetype.traverse((ch) => {
          const m = ch as THREE.Mesh;
          if (!m.isMesh || !m.geometry) return;
          if (m.userData.paintPart === 'leaves') {
            childBox.setFromObject(m);
            if (!childBox.isEmpty()) leafBoundsBox.union(childBox);
          }
        });
        if (!leafBoundsBox.isEmpty()) {
          archBounds = {
            minY: Math.max(3.6, leafBoundsBox.min.y),
            maxY: Math.max(Math.max(3.6, leafBoundsBox.min.y) + 1.2, leafBoundsBox.max.y),
          };
        }
      }

      const parts: ExtractedArchetypePart[] = [];
      const replacedGeos = new Set<THREE.BufferGeometry>();
      archetype.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry || !mesh.material) return;
        let vis = true;
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (!cur.visible) {
            vis = false;
            break;
          }
          cur = cur.parent;
        }
        if (!vis) return;
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (!mat) return;

        let geo = mesh.geometry;
        if (!mesh.matrixWorld.equals(identityMat)) {
          const baked = geo.clone();
          baked.applyMatrix4(mesh.matrixWorld);
          replacedGeos.add(geo);
          geo = baked;
        }
        geo.computeBoundingSphere();
        geo.computeBoundingBox();

        parts.push({
          geometry: geo,
          material: mat,
          castShadow: Boolean(mesh.castShadow),
          receiveShadow: Boolean(mesh.receiveShadow),
          isFoliage: mesh.userData?.paintPart === 'leaves',
          isShadowProxy: Boolean(mesh.userData?.isShadowProxy),
          paintPart: mesh.userData?.paintPart as string | undefined,
        });
      });
      const usedGeos = new Set(parts.map((p) => p.geometry));
      for (const oldGeo of replacedGeos) {
        if (!usedGeos.has(oldGeo)) {
          oldGeo.dispose();
        }
      }

      const placementEntries: BatchEntryRef[][] = placements.map(() => []);
      const placedMeta = placements.map(({ entry }, idx) => {
        const s = isConiferBucket
          ? Math.max(0.58, entry.item.size * 1.14)
          : Math.max(0.84, entry.item.size * 1.16);
        // Deterministic height vs breadth variety scaled smoothly by Similar <-> Random
        const hHash = Math.abs(Math.sin(entry.item.x * 0.173 + entry.item.z * 0.291 + idx * 1.37));
        const wHash = Math.abs(Math.cos(entry.item.x * 0.241 - entry.item.z * 0.137 + v * 2.13));
        const ySpan = (isBirchBucket ? 0.38 : 0.34) * randAmt;
        const wSpan = (isBirchBucket ? 0.3 : isOakBucket ? 0.32 : 0.24) * randAmt;
        const scaleY = s * (1 - ySpan * 0.42 + hHash * ySpan);
        const scaleXZ = s * (1 - wSpan * 0.45 + wHash * wSpan);
        const placedY = entry.y - rootSinkLocal * scaleY;
        return { entry, s, scaleY, scaleXZ, placedY, hHash, wHash };
      });

      const hasShadowProxyPart = parts.some((p) => p.isShadowProxy);
      for (const part of parts) {
        const instMesh = new THREE.InstancedMesh(part.geometry, part.material, placements.length);
        instMesh.name = part.isShadowProxy
          ? 'CanopyForestShadowProxy'
          : part.isFoliage
          ? 'CanopyForestLeaves'
          : part.paintPart === 'moss'
          ? 'CanopyForestMoss'
          : 'CanopyForestTrunks';
        instMesh.castShadow = hasShadowProxyPart ? Boolean(part.isShadowProxy) : part.castShadow;
        instMesh.receiveShadow = part.receiveShadow;
        if (part.isShadowProxy) {
          instMesh.raycast = () => {};
          instMesh.userData.isShadowProxy = true;
        }
        if (part.paintPart) instMesh.userData.paintPart = part.paintPart;
        if (isOakBucket || isBirchBucket) {
          if (part.isFoliage) {
            instMesh.userData.isWinterDeciduousFoliage = true;
          } else if (part.isShadowProxy) {
            instMesh.userData.isWinterDeciduousShadowProxy = true;
          } else if (part.paintPart !== 'moss') {
            instMesh.userData.isWinterDeciduousTrunk = true;
          }
        }

        for (let i = 0; i < placedMeta.length; i++) {
          const { entry, scaleY, scaleXZ, placedY, hHash, wHash } = placedMeta[i];
          const { item } = entry;
          dummy.position.set(item.x, placedY, item.z);
          dummy.rotation.set(0, item.rotation, 0);
          dummy.scale.set(scaleXZ, scaleY, scaleXZ);
          dummy.updateMatrix();
          instMesh.setMatrixAt(i, dummy.matrix);

          if (part.isFoliage) {
            // Rich per-tree lightness & sunlit warmth variation scaled by forestRandomness
            const lightSpread = (isBirchBucket ? 0.28 : isOakBucket ? 0.26 : 0.16) * (0.1 + 0.9 * randAmt);
            const shade = 1.0 - lightSpread * 0.48 + ((hHash * 0.62 + wHash * 0.38 + ((i + v) % 5) * 0.12) % 1) * lightSpread;
            const warm = ((i * 3 + v * 2) % 5 - 2) * (isBirchBucket ? 0.032 : isOakBucket ? 0.028 : 0.018) * randAmt;
            instTint.setRGB(
              THREE.MathUtils.clamp(shade + warm, 0.78, 1.18),
              THREE.MathUtils.clamp(shade + warm * 0.25, 0.80, 1.16),
              THREE.MathUtils.clamp(shade - warm * 0.65, 0.76, 1.14)
            );
          } else if (part.paintPart === 'moss') {
            const mossShade = 1.0 + (((i * 5 + v * 3) % 5) - 2) * 0.045 * randAmt;
            instTint.setRGB(
              THREE.MathUtils.clamp(mossShade, 0.85, 1.12),
              THREE.MathUtils.clamp(mossShade * 1.02, 0.86, 1.14),
              THREE.MathUtils.clamp(mossShade * 0.96, 0.82, 1.08)
            );
          } else {
            const barkSpread = (isBirchBucket ? 0.16 : isOakBucket ? 0.18 : 0.12) * (0.1 + 0.9 * randAmt);
            const barkShade = 1.0 - barkSpread * 0.55 + ((wHash * 0.7 + ((i + v) % 4) * 0.25) % 1) * barkSpread;
            const barkWarm = (isBirchBucket ? ((i + v) % 3 - 1) * 0.014 : ((i + v) % 3 - 1) * 0.02) * randAmt;
            instTint.setRGB(
              THREE.MathUtils.clamp(barkShade + barkWarm, 0.82, 1.10),
              THREE.MathUtils.clamp(barkShade, 0.82, 1.08),
              THREE.MathUtils.clamp(barkShade - barkWarm * 0.7, 0.80, 1.08)
            );
          }
          instMesh.setColorAt(i, instTint);
          placementEntries[i].push({ mesh: instMesh, instanceId: i });
        }

        instMesh.instanceMatrix.needsUpdate = true;
        if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
        instMesh.computeBoundingSphere();
        instMesh.computeBoundingBox();
        forestGroup.add(instMesh);
      }

      for (let i = 0; i < placements.length; i++) {
        const { origIdx } = placements[i];
        const { entry, s, placedY } = placedMeta[i];
        const { item, config } = entry;

        let fruitGroup: THREE.Group | undefined;
        let fruitHolder: THREE.Group | undefined;
        if (!isOakBucket && config.fruitEnabled && archPuffs && archPuffs.length > 0) {
          const builtFruit = buildTreeFruitGroup(
            config,
            archPuffs,
            item.id,
            style,
            sceneryTextures,
            'forest'
          );
          if (builtFruit) {
            fruitHolder = new THREE.Group();
            fruitHolder.name = 'canopy-fruit-holder';
            fruitHolder.position.set(item.x, placedY, item.z);
            fruitHolder.rotation.set(0, item.rotation, 0);
            fruitHolder.scale.setScalar(s);
            fruitHolder.add(builtFruit);
            forestGroup.add(fruitHolder);
            fruitGroup = builtFruit;
          }
        }

        records[origIdx] = {
          item,
          y: placedY,
          batchedEntries: placementEntries[i],
          baseScale: s,
          canopyBounds: archBounds,
          canopyPuffs: archPuffs,
          fruitGroup,
          fruitHolder,
          colorHex: repColorHex,
        };
      }
    }
  }

  return { group: forestGroup, records };
}
