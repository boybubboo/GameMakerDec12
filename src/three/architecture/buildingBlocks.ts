import * as THREE from 'three';
import type {
  BeamOrientation,
  BuildingBlockConfig,
  BuildingMaterialId,
  BuildingShapeId,
  DoorConfig,
  FenceStyleId,
  GameLevel,
  LevelEntity,
  RoofStyleId,
} from '../../types/maker';
import type { PieceSurfaceTreatment, PlayerBuiltPiece } from '../../types/playerBuilding';
import { getTerrainTextureAtlas } from '../rendering/proceduralTextures';
import { buildStylizedFireAssembly } from '../rendering/stylizedVfxMaterials';

export interface BuildingMaterialMeta {
  id: BuildingMaterialId;
  label: string;
  swatch: string;
  roughness: number;
  metalness: number;
  category: 'stone' | 'earth' | 'wood' | 'roof' | 'metal';
}

export const BUILDING_MATERIALS: BuildingMaterialMeta[] = [
  { id: 'hewnStone', label: 'Hewn Stone', swatch: '#7D828F', roughness: 0.88, metalness: 0.04, category: 'stone' },
  { id: 'sandstone', label: 'Sandstone', swatch: '#D6B37C', roughness: 0.92, metalness: 0.0, category: 'stone' },
  { id: 'goldenSandstone', label: 'Golden Ashlar', swatch: '#CA9B5B', roughness: 0.9, metalness: 0.01, category: 'stone' },
  { id: 'randomCobble', label: 'Cobblestone', swatch: '#767D73', roughness: 0.9, metalness: 0.03, category: 'stone' },
  { id: 'dryStackStone', label: 'Dry-Stack Ledge', swatch: '#6F685E', roughness: 0.93, metalness: 0.02, category: 'stone' },
  { id: 'squareFlagstone', label: 'Flagstone', swatch: '#59606D', roughness: 0.86, metalness: 0.04, category: 'stone' },
  { id: 'crackedSlate', label: 'Cracked Slate', swatch: '#454B59', roughness: 0.84, metalness: 0.06, category: 'stone' },
  { id: 'masonryBrick', label: 'Masonry Brick', swatch: '#9A5140', roughness: 0.88, metalness: 0.02, category: 'stone' },
  { id: 'unevenTudorBrick', label: 'Tudor Kiln Brick', swatch: '#863F2E', roughness: 0.91, metalness: 0.02, category: 'stone' },
  { id: 'wattlePlaster', label: 'Troweled Stucco', swatch: '#DFD4BC', roughness: 0.93, metalness: 0.0, category: 'stone' },
  { id: 'roughTrowelStucco', label: 'Rough Lime Stucco', swatch: '#D5C5A7', roughness: 0.95, metalness: 0.0, category: 'stone' },
  { id: 'weatheredDaubPlaster', label: 'Weathered Daub', swatch: '#C4B190', roughness: 0.96, metalness: 0.0, category: 'stone' },
  { id: 'packedDirt', label: 'Packed Dirt', swatch: '#7D6147', roughness: 0.96, metalness: 0.0, category: 'earth' },
  { id: 'timberPlank', label: 'Timber Plank', swatch: '#8B5A34', roughness: 0.82, metalness: 0.02, category: 'wood' },
  { id: 'roundLogs', label: 'Cabin Logs', swatch: '#70482A', roughness: 0.9, metalness: 0.0, category: 'wood' },
  { id: 'weatheredSlats', label: 'Weathered Slats', swatch: '#7E7466', roughness: 0.92, metalness: 0.0, category: 'wood' },
  { id: 'thatchedStraw', label: 'Thatched Straw', swatch: '#BA9648', roughness: 0.95, metalness: 0.0, category: 'roof' },
  { id: 'heatherThatch', label: 'Heather & Reed', swatch: '#7B5F3E', roughness: 0.96, metalness: 0.0, category: 'roof' },
  { id: 'clayTile', label: 'Clay Tile', swatch: '#B8553B', roughness: 0.8, metalness: 0.04, category: 'roof' },
  { id: 'weatheredClayTile', label: 'Aged Barrel Tile', swatch: '#8E4732', roughness: 0.86, metalness: 0.03, category: 'roof' },
  { id: 'woodShingle', label: 'Wood Shingle', swatch: '#7A573B', roughness: 0.87, metalness: 0.02, category: 'roof' },
  { id: 'rustedIron', label: 'Forged Iron', swatch: '#464C54', roughness: 0.52, metalness: 0.72, category: 'metal' },
  { id: 'agedWhitewash', label: 'Aged Whitewash', swatch: '#EAE5D8', roughness: 0.91, metalness: 0.0, category: 'wood' },
  { id: 'blueScallopSlate', label: 'Blue Scallop Slate', swatch: '#527396', roughness: 0.78, metalness: 0.08, category: 'roof' },
  { id: 'mossyThatch', label: 'Mossy Thatch', swatch: '#7E8C44', roughness: 0.96, metalness: 0.0, category: 'roof' },
  { id: 'mossyFieldstone', label: 'Mossy Fieldstone', swatch: '#7A8374', roughness: 0.92, metalness: 0.02, category: 'stone' },
  { id: 'cedarShingle', label: 'Cedar Shingle', swatch: '#7D5C40', roughness: 0.86, metalness: 0.02, category: 'roof' },
];

export interface BuildingShapeMeta {
  id: BuildingShapeId;
  label: string;
  defaultName: string;
  defaultMaterial: BuildingMaterialId;
  stackHeight: number;
  baseSize: [number, number, number];
  blurb: string;
}

export const BUILDING_SHAPES: BuildingShapeMeta[] = [
  { id: 'wallCube', label: 'Wall Cube', defaultName: 'Stone Wall Cube', defaultMaterial: 'hewnStone', stackHeight: 2.0, baseSize: [2.0, 2.0, 2.0], blurb: '2×2×2m stackable masonry block' },
  { id: 'wallCubeHalf', label: 'Half Wall Cube', defaultName: 'Half Wall Cube', defaultMaterial: 'hewnStone', stackHeight: 1.0, baseSize: [1.0, 1.0, 1.0], blurb: '1×1×1m half-size block for quaint cottage walls' },
  { id: 'halfWall', label: 'Half Wall', defaultName: 'Low Wall', defaultMaterial: 'hewnStone', stackHeight: 1.0, baseSize: [2.0, 1.0, 0.72], blurb: '2×1m parapet & ledge wall' },
  { id: 'pillar', label: 'Pillar', defaultName: 'Stone Pillar', defaultMaterial: 'hewnStone', stackHeight: 2.0, baseSize: [0.88, 2.0, 0.88], blurb: '2m column with plinth & capital' },
  { id: 'floorTile', label: 'Floor Tile', defaultName: 'Floor Slab', defaultMaterial: 'squareFlagstone', stackHeight: 0.24, baseSize: [2.0, 0.24, 2.0], blurb: '2×2m walkable floor tile' },
  { id: 'stairsStraight', label: 'Stairs', defaultName: 'Stone Stairs', defaultMaterial: 'hewnStone', stackHeight: 2.0, baseSize: [1.96, 2.0, 2.0], blurb: 'Walkable 2m-tall staircase' },
  { id: 'stairsSpiral', label: 'Spiral Stairs', defaultName: 'Spiral Stairs', defaultMaterial: 'hewnStone', stackHeight: 2.0, baseSize: [2.2, 2.0, 2.2], blurb: 'Turning column & radial steps' },
  { id: 'archway', label: 'Archway', defaultName: 'Stone Archway', defaultMaterial: 'hewnStone', stackHeight: 2.4, baseSize: [2.0, 2.4, 0.74], blurb: 'Walk-through arched/rect gate' },
  { id: 'windowWall', label: 'Window Wall', defaultName: 'Window Wall', defaultMaterial: 'hewnStone', stackHeight: 2.0, baseSize: [2.0, 2.0, 0.56], blurb: 'Wall with open, barred, shuttered or paned window' },
  { id: 'roofAFrame', label: 'A-Frame Roof', defaultName: 'A-Frame Roof', defaultMaterial: 'thatchedStraw', stackHeight: 1.35, baseSize: [2.36, 1.35, 2.1], blurb: 'Pitched medieval A-frame roof with timber truss' },
  { id: 'roofSlope', label: 'Roof Slope', defaultName: 'Roof Slope', defaultMaterial: 'clayTile', stackHeight: 1.4, baseSize: [2.08, 1.4, 2.1], blurb: 'Single pitched roof bay for cabins & village shops' },
  { id: 'roofGable', label: 'Gable Wall', defaultName: 'Medieval Gable', defaultMaterial: 'wattlePlaster', stackHeight: 1.35, baseSize: [2.0, 1.35, 0.52], blurb: 'Triangular timber-framed gable end wall' },
  { id: 'fence', label: 'Fence', defaultName: 'Rustic Fence', defaultMaterial: 'timberPlank', stackHeight: 0.95, baseSize: [2.0, 0.95, 0.24], blurb: 'Modular picket, split-rail or medieval X-brace fence' },
  { id: 'porchSteps', label: 'Door Steps', defaultName: 'Front Door Steps', defaultMaterial: 'timberPlank', stackHeight: 0.56, baseSize: [2.0, 0.56, 1.12], blurb: 'Walkable wood or stone steps up to front doors' },
  { id: 'beamLarge', label: 'Large Beam', defaultName: 'Large Lumber Beam', defaultMaterial: 'timberPlank', stackHeight: 0.26, baseSize: [2.0, 0.26, 0.26], blurb: '2m structural timber beam (0°, 45°, 90° angles)' },
  { id: 'beamSmall', label: 'Small Beam', defaultName: 'Small Lumber Beam', defaultMaterial: 'timberPlank', stackHeight: 0.16, baseSize: [1.0, 0.16, 0.16], blurb: '1m window sill, brace & border trim beam' },
  { id: 'plankTrim', label: 'Wood Plank', defaultName: 'Rustic Plank', defaultMaterial: 'weatheredSlats', stackHeight: 0.12, baseSize: [2.0, 0.10, 0.38], blurb: '2m wide timber plank for siding, trim & shelves' },
  { id: 'trapdoor', label: 'Trapdoor', defaultName: 'Floor Trapdoor', defaultMaterial: 'timberPlank', stackHeight: 0.14, baseSize: [1.52, 0.14, 1.52], blurb: 'Interactive hinged floor hatch' },
  { id: 'wallTorch', label: 'Wall Torch', defaultName: 'Wall Sconce', defaultMaterial: 'rustedIron', stackHeight: 0.6, baseSize: [0.35, 0.6, 0.4], blurb: 'Mounted torch with flicker light' },
];

export function getBuildingShapeBaseSize(shape: BuildingShapeId): [number, number, number] {
  return BUILDING_SHAPES.find((s) => s.id === shape)?.baseSize ?? [2.0, 2.0, 2.0];
}

export function getBuildingBlockDimensions(
  bb: BuildingBlockConfig,
  entityScale = 1
): [number, number, number] {
  const [bw, bh, bd] = getBuildingShapeBaseSize(bb.shape);
  const s = Math.max(0.25, entityScale || 1);
  return [
    bw * s * (bb.scaleX ?? 1),
    bh * s * (bb.scaleY ?? 1),
    bd * s * (bb.scaleZ ?? 1),
  ];
}

export const DEFAULT_DOOR_CONFIG: DoorConfig = {
  frameShape: 'arched',
  leafStyle: 'woodPlank',
  openMode: 'hingedSide',
  slotStyle: 'none',
  frameMaterial: 'hewnStone',
  requiresKey: false,
};

export function roofStyleToMaterial(style: RoofStyleId): BuildingMaterialId {
  switch (style) {
    case 'thatched':
      return 'thatchedStraw';
    case 'tiled':
      return 'clayTile';
    case 'shingled':
      return 'woodShingle';
    case 'woodSlats':
      return 'weatheredSlats';
  }
}

export function inferRoofStyleFromMaterial(material: BuildingMaterialId): RoofStyleId {
  switch (material) {
    case 'clayTile':
    case 'weatheredClayTile':
      return 'tiled';
    case 'woodShingle':
    case 'cedarShingle':
    case 'blueScallopSlate':
      return 'shingled';
    case 'weatheredSlats':
    case 'timberPlank':
    case 'roundLogs':
      return 'woodSlats';
    case 'thatchedStraw':
    case 'mossyThatch':
    case 'heatherThatch':
    default:
      return 'thatched';
  }
}

interface CachedMaterialTexturePair {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  normal?: THREE.CanvasTexture;
  colorCanvas?: HTMLCanvasElement;
  bumpCanvas?: HTMLCanvasElement;
}

const extraMaterialTextures = new Map<string, CachedMaterialTexturePair>();

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toColorTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function toDataTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Derives a seamless 3-channel tangent-space normal map from a greyscale bump/height canvas
 * using wrapped Sobel 3x3 gradients so all handmade building materials show real dimensional relief.
 */
function deriveNormalMapFromBumpCanvas(
  bumpCanvas: HTMLCanvasElement,
  strength = 2.65
): THREE.CanvasTexture {
  const w = bumpCanvas.width;
  const h = bumpCanvas.height;
  const srcCtx = bumpCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const [nCanvas, nCtx] = makeCanvas(w);
  const dstImg = nCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const tc = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const ml = sampleH(x - 1, y);
      const mr = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const bc = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;

      let nx = -dX;
      let ny = dY;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      dst[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      dst[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      dst[idx + 3] = 255;
    }
  }
  nCtx.putImageData(dstImg, 0, 0);
  return toDataTex(nCanvas);
}

function makePair(
  c: HTMLCanvasElement,
  b: HTMLCanvasElement,
  normalStrength = 2.75
): CachedMaterialTexturePair {
  return {
    map: toColorTex(c),
    bump: toDataTex(b),
    normal: deriveNormalMapFromBumpCanvas(b, normalStrength),
    colorCanvas: c,
    bumpCanvas: b,
  };
}

/**
 * Helper to draw an organic hand-carved plank polygon with rounded/chipped corners
 * and wavy top/bottom edges so wood planks and shingles never look like rigid rectangles.
 */
function traceOrganicPlankPath(
  target: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seedPhase: number,
  cornerRadius = 7,
  edgeWaviness = 2.6
): void {
  const r = Math.min(cornerRadius, w * 0.22, h * 0.28);
  const topSteps = Math.max(4, Math.round(w / 24));
  const sideSteps = Math.max(2, Math.round(h / 22));

  target.beginPath();
  target.moveTo(x + r, y + Math.sin(seedPhase) * edgeWaviness * 0.5);

  // Top wavy edge with subtle hand-hewn dips
  for (let i = 1; i <= topSteps; i++) {
    const t = i / topSteps;
    const px = THREE.MathUtils.lerp(x + r, x + w - r, t);
    const wave =
      Math.sin(t * Math.PI * 2 + seedPhase) * edgeWaviness +
      Math.cos(t * Math.PI * 4 - seedPhase * 1.3) * (edgeWaviness * 0.45);
    target.lineTo(px, y + wave);
  }

  // Top-right rounded/chipped corner
  const trY = y + Math.sin(Math.PI * 2 + seedPhase) * edgeWaviness;
  target.quadraticCurveTo(x + w - r * 0.15, trY + r * 0.15, x + w, trY + r);

  // Right wavy end
  for (let i = 1; i <= sideSteps; i++) {
    const t = i / sideSteps;
    const py = THREE.MathUtils.lerp(y + r, y + h - r, t);
    const wave = Math.sin(t * Math.PI * 2 + seedPhase * 1.7) * (edgeWaviness * 0.65);
    target.lineTo(x + w + wave, py);
  }

  // Bottom-right rounded/chipped corner
  target.quadraticCurveTo(x + w - r * 0.15, y + h - r * 0.15, x + w - r, y + h);

  // Bottom wavy edge
  for (let i = 1; i <= topSteps; i++) {
    const t = i / topSteps;
    const px = THREE.MathUtils.lerp(x + w - r, x + r, t);
    const wave =
      Math.sin(t * Math.PI * 2 + seedPhase + 2.1) * edgeWaviness +
      Math.cos(t * Math.PI * 3 + seedPhase * 0.9) * (edgeWaviness * 0.45);
    target.lineTo(px, y + h + wave);
  }

  // Bottom-left rounded/chipped corner
  target.quadraticCurveTo(x + r * 0.15, y + h - r * 0.15, x, y + h - r);

  // Left wavy end
  for (let i = 1; i <= sideSteps; i++) {
    const t = i / sideSteps;
    const py = THREE.MathUtils.lerp(y + h - r, y + r, t);
    const wave = Math.sin(t * Math.PI * 2 + seedPhase * 2.3) * (edgeWaviness * 0.65);
    target.lineTo(x + wave, py);
  }

  // Top-left rounded/chipped corner
  target.quadraticCurveTo(
    x + r * 0.15,
    y + r * 0.15,
    x + r,
    y + Math.sin(seedPhase) * edgeWaviness * 0.5
  );
  target.closePath();
}

function getTimberPlankTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('timberPlank');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4101);
  const TAU = Math.PI * 2;

  // Deep recessed chink shadow base
  ctx.fillStyle = '#2B180C';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1E1E1E';
  bCtx.fillRect(0, 0, size, size);

  const planks = 5;
  const ph = size / planks;

  // Precompute wavy periodic seam profiles between planks (100% seamless in X and Y)
  const seamProfiles: { p1: number; p2: number; p3: number; amp1: number; amp2: number }[] = [];
  for (let p = 0; p < planks; p++) {
    seamProfiles.push({
      p1: rand() * TAU,
      p2: rand() * TAU,
      p3: rand() * TAU,
      amp1: 2.8 + rand() * 2.6,
      amp2: 1.4 + rand() * 1.8,
    });
  }
  const evalSeamY = (pIdx: number, baseY: number, x: number): number => {
    const prof = seamProfiles[((pIdx % planks) + planks) % planks];
    const u = (x / size) * TAU;
    return (
      baseY +
      Math.sin(u * 1 + prof.p1) * prof.amp1 +
      Math.sin(u * 2 + prof.p2) * prof.amp2 +
      Math.cos(u * 4 + prof.p3) * 1.1
    );
  };

  for (let p = 0; p < planks; p++) {
    const yTopBase = p * ph;
    const yBotBase = (p + 1) * ph;
    const baseR = 148 + Math.round((rand() - 0.5) * 22);
    const baseG = 94 + Math.round((rand() - 0.5) * 16);
    const baseB = 54 + Math.round((rand() - 0.5) * 12);

    const steps = 64;
    for (const oy of [-size, 0, size]) {
      if (oy < 0 && yBotBase <= size) continue;
      if (oy > 0 && yTopBase >= 0) continue;

      // Vertical tonal gradient across plank face for sculpted rounded volume (Image 7)
      const grad = ctx.createLinearGradient(0, yTopBase + oy, 0, yBotBase + oy);
      grad.addColorStop(0.0, `rgb(${Math.min(255, baseR + 22)}, ${Math.min(255, baseG + 16)}, ${Math.min(255, baseB + 10)})`);
      grad.addColorStop(0.22, `rgb(${baseR + 6}, ${baseG + 4}, ${baseB + 2})`);
      grad.addColorStop(0.76, `rgb(${baseR - 8}, ${baseG - 6}, ${baseB - 4})`);
      grad.addColorStop(1.0, `rgb(${Math.max(0, baseR - 28)}, ${Math.max(0, baseG - 20)}, ${Math.max(0, baseB - 14)})`);

      const bGrad = bCtx.createLinearGradient(0, yTopBase + oy, 0, yBotBase + oy);
      bGrad.addColorStop(0.0, '#D4D4D4');
      bGrad.addColorStop(0.18, '#EFEFEF');
      bGrad.addColorStop(0.82, '#C2C2C2');
      bGrad.addColorStop(1.0, '#6E6E6E');

      const traceBoard = (target: CanvasRenderingContext2D, insetTop: number, insetBot: number) => {
        target.beginPath();
        for (let s = 0; s <= steps; s++) {
          const x = (s / steps) * size;
          const sy = evalSeamY(p, yTopBase, x) + insetTop + oy;
          if (s === 0) target.moveTo(x, sy);
          else target.lineTo(x, sy);
        }
        for (let s = steps; s >= 0; s--) {
          const x = (s / steps) * size;
          const sy = evalSeamY(p + 1, yBotBase, x) - insetBot + oy;
          target.lineTo(x, sy);
        }
        target.closePath();
      };

      traceBoard(ctx, 2.4, 2.6);
      ctx.fillStyle = grad;
      ctx.fill();

      traceBoard(bCtx, 2.4, 2.6);
      bCtx.fillStyle = bGrad;
      bCtx.fill();

      // Sunlit upper bevel highlight & lower shadow lip along wavy hand-hewn seam
      ctx.strokeStyle = `rgba(${Math.min(255, baseR + 54)}, ${Math.min(255, baseG + 40)}, ${Math.min(255, baseB + 26)}, 0.62)`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const x = (s / steps) * size;
        const sy = evalSeamY(p, yTopBase, x) + 3.8 + oy;
        if (s === 0) ctx.moveTo(x, sy);
        else ctx.lineTo(x, sy);
      }
      ctx.stroke();
    }

    // Teardrop / eye-shaped knot inside plank (Image 1 & Image 7)
    const hasKnot = p % 2 === 0 || rand() > 0.35;
    const knotX = (0.18 + ((p * 0.37 + rand() * 0.14) % 0.64)) * size;
    const knotY = yTopBase + ph * (0.42 + (rand() - 0.5) * 0.22);
    const knotRx = 22 + rand() * 16;
    const knotRy = 7.5 + rand() * 4.5;

    // Flowing ribbon wood grain lines that part organically around the knot (periodic in X)
    const ribbons = 6;
    for (let r = 0; r < ribbons; r++) {
      const frac = (r + 0.6) / (ribbons + 0.2);
      const baseGy = yTopBase + 8 + frac * (ph - 16);
      const ph1 = rand() * TAU;
      const ph2 = rand() * TAU;
      const amp1 = 2.0 + rand() * 2.5;
      const amp2 = 1.0 + rand() * 1.6;
      const ribbonW = 2.0 + rand() * 2.2;

      const traceRibbon = (target: CanvasRenderingContext2D, yOffset: number) => {
        target.beginPath();
        for (let s = 0; s <= 64; s++) {
          const x = (s / 64) * size;
          const u = (x / size) * TAU;
          let gy =
            baseGy +
            Math.sin(u * 1 + ph1) * amp1 +
            Math.sin(u * 2 + ph2) * amp2 +
            Math.cos(u * 3 - ph1) * 0.9;

          if (hasKnot) {
            // Periodic wrap distance to knot center
            let dx = x - knotX;
            if (dx > size * 0.5) dx -= size;
            if (dx < -size * 0.5) dx += size;
            const normX = dx / (knotRx * 1.65);
            if (Math.abs(normX) < 1.0) {
              const push = Math.pow(Math.cos(normX * Math.PI * 0.5), 1.6) * (knotRy + 4.5);
              gy += baseGy < knotY ? -push : push;
            }
          }
          gy += yOffset;
          if (s === 0) target.moveTo(x, gy);
          else target.lineTo(x, gy);
        }
      };

      // Warm lighter rim highlight flanking the dark ribbon (Image 1 cartoon wood style)
      traceRibbon(ctx, 1.8);
      ctx.strokeStyle = `rgba(${Math.min(255, baseR + 52)}, ${Math.min(255, baseG + 38)}, ${Math.min(255, baseB + 24)}, 0.48)`;
      ctx.lineWidth = ribbonW * 0.85;
      ctx.lineCap = 'round';
      ctx.stroke();

      traceRibbon(bCtx, 1.8);
      bCtx.strokeStyle = 'rgba(235, 235, 235, 0.45)';
      bCtx.lineWidth = ribbonW * 0.85;
      bCtx.stroke();

      // Deep rich wood grain ribbon
      traceRibbon(ctx, 0);
      ctx.strokeStyle = `rgba(${Math.max(0, baseR - 54)}, ${Math.max(0, baseG - 38)}, ${Math.max(0, baseB - 24)}, 0.62)`;
      ctx.lineWidth = ribbonW;
      ctx.stroke();

      traceRibbon(bCtx, 0);
      bCtx.strokeStyle = 'rgba(72, 72, 72, 0.55)';
      bCtx.lineWidth = ribbonW;
      bCtx.stroke();
    }

    if (hasKnot) {
      for (const ox of [-size, 0, size]) {
        if (ox < 0 && knotX + knotRx * 1.5 <= size) continue;
        if (ox > 0 && knotX - knotRx * 1.5 >= 0) continue;
        const kx = knotX + ox;

        // Teardrop / eye-shaped stylized knot (Image 1)
        const drawEyeKnot = (target: CanvasRenderingContext2D, scale: number) => {
          const rx = knotRx * scale;
          const ry = knotRy * scale;
          target.beginPath();
          target.moveTo(kx - rx, knotY);
          target.quadraticCurveTo(kx, knotY - ry * 1.35, kx + rx, knotY);
          target.quadraticCurveTo(kx, knotY + ry * 1.35, kx - rx, knotY);
          target.closePath();
        };

        // Light rim around knot
        drawEyeKnot(ctx, 1.15);
        ctx.strokeStyle = `rgba(${Math.min(255, baseR + 54)}, ${Math.min(255, baseG + 40)}, ${Math.min(255, baseB + 26)}, 0.55)`;
        ctx.lineWidth = 2.0;
        ctx.stroke();

        // Dark outer knot ring
        drawEyeKnot(ctx, 1.0);
        ctx.fillStyle = `rgba(${Math.max(0, baseR - 48)}, ${Math.max(0, baseG - 34)}, ${Math.max(0, baseB - 20)}, 0.72)`;
        ctx.fill();

        // Warm inner eye core
        drawEyeKnot(ctx, 0.58);
        ctx.fillStyle = `rgb(${baseR + 10}, ${baseG + 6}, ${baseB + 4})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(${Math.min(255, baseR + 48)}, ${Math.min(255, baseG + 34)}, ${Math.min(255, baseB + 22)}, 0.5)`;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        drawEyeKnot(bCtx, 1.0);
        bCtx.fillStyle = 'rgba(78, 78, 78, 0.65)';
        bCtx.fill();
        drawEyeKnot(bCtx, 0.58);
        bCtx.fillStyle = 'rgba(210, 210, 210, 0.65)';
        bCtx.fill();
      }
    }

    // Subtle hand-carved vertical board end joint with rounded corners
    const jointX = ((p * 173 + 84) % (size - 64)) + 32;
    const topY = evalSeamY(p, yTopBase, jointX) + 2;
    const botY = evalSeamY(p + 1, yBotBase, jointX) - 2;
    ctx.strokeStyle = 'rgba(32, 18, 9, 0.82)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(jointX, topY);
    ctx.quadraticCurveTo(jointX + (rand() - 0.5) * 4, (topY + botY) * 0.5, jointX, botY);
    ctx.stroke();

    ctx.strokeStyle = `rgba(${Math.min(255, baseR + 48)}, ${Math.min(255, baseG + 34)}, ${Math.min(255, baseB + 22)}, 0.5)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(jointX + 2.4, topY + 2);
    ctx.quadraticCurveTo(jointX + 2.4 + (rand() - 0.5) * 4, (topY + botY) * 0.5, jointX + 2.4, botY - 2);
    ctx.stroke();

    bCtx.strokeStyle = '#202020';
    bCtx.lineWidth = 3.5;
    bCtx.beginPath();
    bCtx.moveTo(jointX, topY);
    bCtx.lineTo(jointX, botY);
    bCtx.stroke();
  }

  const pair = makePair(c, b, 2.8);
  extraMaterialTextures.set('timberPlank', pair);
  return pair;
}

/**
 * Continuous seamless stylized wood grain texture (modeled on Reference Images 1, 3 & 6)
 * used for poles, columns, posts, market stall frames, shop carts, and table legs
 * via createDarkWoodMaterial().
 */
function getStylizedBeamWoodTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('stylizedBeamWood');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4199);
  const TAU = Math.PI * 2;

  ctx.fillStyle = '#B87844';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  const d = img.data;
  const bd = bImg.data;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      const wave =
        Math.sin(v * 3 + Math.sin(u * 1) * 0.8) * 10 +
        Math.cos(v * 6 - Math.cos(u * 2) * 0.6) * 6;
      const idx = (y * size + x) * 4;
      d[idx] = THREE.MathUtils.clamp(Math.round(186 + wave), 0, 255);
      d[idx + 1] = THREE.MathUtils.clamp(Math.round(124 + wave * 0.72), 0, 255);
      d[idx + 2] = THREE.MathUtils.clamp(Math.round(74 + wave * 0.48), 0, 255);
      d[idx + 3] = 255;

      const bv = THREE.MathUtils.clamp(Math.round(142 + wave * 2.2), 0, 255);
      bd[idx] = bv;
      bd[idx + 1] = bv;
      bd[idx + 2] = bv;
      bd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const knots: { x: number; y: number; rx: number; ry: number }[] = [
    { x: size * 0.24, y: size * 0.22, rx: 38, ry: 13 },
    { x: size * 0.72, y: size * 0.48, rx: 44, ry: 15 },
    { x: size * 0.42, y: size * 0.78, rx: 36, ry: 12 },
    { x: size * 0.86, y: size * 0.16, rx: 30, ry: 11 },
  ];

  const ribbonCount = 22;
  for (let i = 0; i < ribbonCount; i++) {
    const baseY = ((i + 0.5) / ribbonCount) * size;
    const p1 = rand() * TAU;
    const p2 = rand() * TAU;
    const amp1 = 4.5 + rand() * 4.5;
    const amp2 = 2.0 + rand() * 2.8;
    const lw = 3.2 + rand() * 3.4;

    const traceRibbon = (target: CanvasRenderingContext2D, oy: number, dyOffset: number) => {
      target.beginPath();
      for (let s = 0; s <= 72; s++) {
        const x = (s / 72) * size;
        const u = (x / size) * TAU;
        let y =
          baseY +
          Math.sin(u * 1 + p1) * amp1 +
          Math.sin(u * 2 + p2) * amp2 +
          Math.cos(u * 3 - p1) * 1.4;

        for (const k of knots) {
          let dx = x - k.x;
          if (dx > size * 0.5) dx -= size;
          if (dx < -size * 0.5) dx += size;
          let dy = baseY - k.y;
          if (dy > size * 0.5) dy -= size;
          if (dy < -size * 0.5) dy += size;

          const nx = dx / (k.rx * 1.75);
          const ny = dy / (k.ry * 3.2);
          if (Math.abs(nx) < 1.0 && Math.abs(ny) < 1.0) {
            const push =
              Math.pow(Math.cos(nx * Math.PI * 0.5), 1.6) *
              (1 - Math.abs(ny) * 0.65) *
              (k.ry + 6.5);
            y += dy < 0 ? -push : push;
          }
        }
        const py = y + oy + dyOffset;
        if (s === 0) target.moveTo(x, py);
        else target.lineTo(x, py);
      }
    };

    for (const oy of [-size, 0, size]) {
      if (oy < 0 && baseY + 32 <= size) continue;
      if (oy > 0 && baseY - 32 >= 0) continue;

      traceRibbon(ctx, oy, lw * 0.62);
      ctx.strokeStyle = 'rgba(236, 178, 122, 0.62)';
      ctx.lineWidth = lw * 0.65;
      ctx.lineCap = 'round';
      ctx.stroke();

      traceRibbon(bCtx, oy, lw * 0.62);
      bCtx.strokeStyle = 'rgba(235, 235, 235, 0.55)';
      bCtx.lineWidth = lw * 0.65;
      bCtx.stroke();

      traceRibbon(ctx, oy, 0);
      ctx.strokeStyle = 'rgba(116, 62, 28, 0.76)';
      ctx.lineWidth = lw;
      ctx.stroke();

      traceRibbon(bCtx, oy, 0);
      bCtx.strokeStyle = 'rgba(58, 58, 58, 0.72)';
      bCtx.lineWidth = lw;
      bCtx.stroke();
    }
  }

  for (const k of knots) {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const kx = k.x + ox;
        const ky = k.y + oy;
        if (kx < -k.rx * 2 || kx > size + k.rx * 2 || ky < -k.ry * 2 || ky > size + k.ry * 2) {
          continue;
        }
        const drawEye = (target: CanvasRenderingContext2D, sc: number) => {
          const rx = k.rx * sc;
          const ry = k.ry * sc;
          target.beginPath();
          target.moveTo(kx - rx, ky);
          target.quadraticCurveTo(kx, ky - ry * 1.38, kx + rx, ky);
          target.quadraticCurveTo(kx, ky + ry * 1.38, kx - rx, ky);
          target.closePath();
        };

        drawEye(ctx, 1.16);
        ctx.strokeStyle = 'rgba(238, 182, 126, 0.65)';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        drawEye(ctx, 1.0);
        ctx.fillStyle = 'rgba(114, 60, 26, 0.82)';
        ctx.fill();

        drawEye(ctx, 0.56);
        ctx.fillStyle = '#C6844E';
        ctx.fill();
        ctx.strokeStyle = 'rgba(238, 182, 126, 0.6)';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        drawEye(bCtx, 1.0);
        bCtx.fillStyle = 'rgba(56, 56, 56, 0.75)';
        bCtx.fill();
        drawEye(bCtx, 0.56);
        bCtx.fillStyle = 'rgba(212, 212, 212, 0.75)';
        bCtx.fill();
      }
    }
  }

  const pair = makePair(c, b, 2.75);
  extraMaterialTextures.set('stylizedBeamWood', pair);
  return pair;
}

function getRoundLogsTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('roundLogs');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4202);
  const TAU = Math.PI * 2;

  ctx.fillStyle = '#2B180B';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1E1E1E';
  bCtx.fillRect(0, 0, size, size);

  const logs = 4;
  const lh = size / logs;
  for (let l = 0; l < logs; l++) {
    const y0 = l * lh;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + lh);
    const tone = Math.round((rand() - 0.5) * 16);
    grad.addColorStop(0.0, '#2C180B');
    grad.addColorStop(0.14, `rgb(${122 + tone}, ${78 + tone}, ${44})`);
    grad.addColorStop(0.42, `rgb(${156 + tone}, ${102 + tone}, ${60})`);
    grad.addColorStop(0.84, `rgb(${92 + tone}, ${56 + tone}, ${32})`);
    grad.addColorStop(1.0, '#241308');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, size, lh);

    const bGrad = bCtx.createLinearGradient(0, y0, 0, y0 + lh);
    bGrad.addColorStop(0.0, '#242424');
    bGrad.addColorStop(0.42, '#F2F2F2');
    bGrad.addColorStop(1.0, '#242424');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(0, y0, size, lh);

    const knotX = (0.22 + ((l * 0.41) % 0.58)) * size;
    const knotY = y0 + lh * 0.46;
    for (let g = 0; g < 8; g++) {
      const baseGy = y0 + 10 + (g / 7) * (lh - 20);
      const ph = rand() * TAU;
      const amp = 2.5 + rand() * 3.0;
      const traceLogGrain = (target: CanvasRenderingContext2D, dy: number) => {
        target.beginPath();
        for (let s = 0; s <= 64; s++) {
          const x = (s / 64) * size;
          const u = (x / size) * TAU;
          let gy = baseGy + Math.sin(u * 1 + ph) * amp + Math.cos(u * 2 - ph) * (amp * 0.5);
          let dx = x - knotX;
          if (dx > size * 0.5) dx -= size;
          if (dx < -size * 0.5) dx += size;
          const nx = dx / 42;
          if (Math.abs(nx) < 1.0) {
            const push = Math.pow(Math.cos(nx * Math.PI * 0.5), 1.5) * 9;
            gy += baseGy < knotY ? -push : push;
          }
          if (s === 0) target.moveTo(x, gy + dy);
          else target.lineTo(x, gy + dy);
        }
      };

      traceLogGrain(ctx, 1.6);
      ctx.strokeStyle = 'rgba(214, 156, 102, 0.38)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      traceLogGrain(ctx, 0);
      ctx.strokeStyle = 'rgba(46, 24, 10, 0.52)';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      traceLogGrain(bCtx, 0);
      bCtx.strokeStyle = 'rgba(64, 64, 64, 0.48)';
      bCtx.lineWidth = 2.4;
      bCtx.stroke();
    }
  }
  const pair = makePair(c, b, 2.9);
  extraMaterialTextures.set('roundLogs', pair);
  return pair;
}

function getMasonryBrickTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('masonryBrick');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4303);

  // Sandy lime mortar bed with fine grit
  ctx.fillStyle = '#7A7062';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#222222';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const mx = rand() * size;
    const my = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(156,144,124,0.28)' : 'rgba(64,56,48,0.28)';
    ctx.fillRect(mx, my, 2, 2);
  }

  const rows = 8;
  const bh = size / rows;
  const rowSplits = [
    [0.25, 0.25, 0.25, 0.25],
    [0.24, 0.26, 0.25, 0.25],
    [0.26, 0.24, 0.26, 0.24],
    [0.25, 0.25, 0.24, 0.26],
  ];

  for (let r = 0; r < rows; r++) {
    const yBase = r * bh;
    const splits = rowSplits[r % rowSplits.length];
    let curX = ((r % 2) * 0.125) * size;

    for (let col = 0; col < splits.length; col++) {
      const spanW = splits[col] * size;
      const gapX = 8;
      const gapY = 7.5;
      const w = spanW - gapX;
      const h = bh - gapY;
      const px0 = curX + gapX * 0.5;
      const py0 = yBase + gapY * 0.5 + (rand() - 0.5) * 1.4;
      curX += spanW;

      const phase = rand() * Math.PI * 2;
      const kilnFire = rand();
      const red = Math.round(134 + kilnFire * 42 + (rand() - 0.5) * 16);
      const grn = Math.round(64 + kilnFire * 24 + (rand() - 0.5) * 12);
      const blu = Math.round(48 + kilnFire * 16 + (rand() - 0.5) * 10);
      const bv = Math.round(172 + rand() * 54);
      const hasCrease = rand() > 0.35;
      const creaseY = 0.3 + rand() * 0.4;

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = (px0 % size) + ox;
          const y = py0 + oy;
          if (x + w < -8 || x > size + 8 || y + h < -8 || y > size + 8) continue;

          traceOrganicPlankPath(ctx, x + 1.5, y + 2.2, w, h, phase, 6.5, 1.9);
          ctx.fillStyle = 'rgba(28, 22, 18, 0.65)';
          ctx.fill();

          const grad = ctx.createLinearGradient(x, y, x, y + h);
          grad.addColorStop(0, `rgb(${Math.min(255, red + 18)}, ${Math.min(255, grn + 12)}, ${Math.min(255, blu + 10)})`);
          grad.addColorStop(0.5, `rgb(${red}, ${grn}, ${blu})`);
          grad.addColorStop(1, `rgb(${Math.max(0, red - 22)}, ${Math.max(0, grn - 14)}, ${Math.max(0, blu - 10)})`);

          traceOrganicPlankPath(ctx, x, y, w, h, phase, 6.5, 1.9);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.save();
          ctx.clip();
          ctx.strokeStyle = `rgba(${Math.min(255, red + 52)}, ${Math.min(255, grn + 38)}, ${Math.min(255, blu + 28)}, 0.55)`;
          ctx.lineWidth = 3.0;
          traceOrganicPlankPath(ctx, x + 1.6, y + 1.8, w - 1, h - 1, phase, 6, 1.8);
          ctx.stroke();

          if (hasCrease) {
            ctx.strokeStyle = 'rgba(54, 22, 14, 0.55)';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(x + w * 0.14, y + h * creaseY);
            ctx.quadraticCurveTo(x + w * 0.5, y + h * (creaseY + 0.08), x + w * 0.84, y + h * (creaseY - 0.04));
            ctx.stroke();
          }
          ctx.restore();

          traceOrganicPlankPath(bCtx, x, y, w, h, phase, 6.5, 1.9);
          bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
          bCtx.fill();
          bCtx.strokeStyle = '#181818';
          bCtx.lineWidth = 2.6;
          bCtx.stroke();
        }
      }
    }
  }
  const pair = makePair(c, b, 3.0);
  extraMaterialTextures.set('masonryBrick', pair);
  return pair;
}

function getCrackedSlateTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('crackedSlate');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4404);

  ctx.fillStyle = '#1E222B';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1A1A1A';
  bCtx.fillRect(0, 0, size, size);

  const rows = 5;
  const bh = size / rows;
  const rowSplits = [
    [0.34, 0.31, 0.35],
    [0.29, 0.38, 0.33],
    [0.36, 0.30, 0.34],
    [0.32, 0.35, 0.33],
    [0.35, 0.32, 0.33],
  ];

  for (let r = 0; r < rows; r++) {
    const yBase = r * bh;
    const splits = rowSplits[r % rowSplits.length];
    let curX = ((r * 0.21) % 1.0) * size;
    for (let col = 0; col < splits.length; col++) {
      const spanW = splits[col] * size;
      const w = spanW - 7;
      const h = bh - 7;
      const px0 = curX + 3.5;
      const py0 = yBase + 3.5;
      curX += spanW;

      const phase = rand() * Math.PI * 2;
      const lum = Math.round(58 + rand() * 34);
      const bv = Math.round(158 + rand() * 64);

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = (px0 % size) + ox;
          const y = py0 + oy;
          if (x + w < -8 || x > size + 8 || y + h < -8 || y > size + 8) continue;

          traceOrganicPlankPath(ctx, x, y, w, h, phase, 7.5, 2.5);
          const grad = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
          grad.addColorStop(0, `rgb(${lum + 14}, ${lum + 18}, ${lum + 28})`);
          grad.addColorStop(0.55, `rgb(${lum}, ${lum + 4}, ${lum + 13})`);
          grad.addColorStop(1, `rgb(${Math.max(18, lum - 16)}, ${Math.max(20, lum - 12)}, ${Math.max(26, lum - 4)})`);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.save();
          ctx.clip();
          ctx.strokeStyle = `rgba(${lum + 58}, ${lum + 66}, ${lum + 82}, 0.48)`;
          ctx.lineWidth = 3.2;
          traceOrganicPlankPath(ctx, x + 2, y + 2, w - 1, h - 1, phase, 7, 2.2);
          ctx.stroke();

          // Foliated slate cleavage shelves & diagonal fracture line
          for (let sh = 0; sh < 2; sh++) {
            const sy = y + h * (0.28 + sh * 0.36);
            ctx.strokeStyle = 'rgba(18, 22, 30, 0.58)';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(x + 6, sy);
            ctx.bezierCurveTo(x + w * 0.35, sy + 7, x + w * 0.68, sy - 6, x + w - 6, sy + 3);
            ctx.stroke();

            ctx.strokeStyle = `rgba(${lum + 54}, ${lum + 62}, ${lum + 76}, 0.35)`;
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(x + 6, sy + 2.2);
            ctx.bezierCurveTo(x + w * 0.35, sy + 9.2, x + w * 0.68, sy - 3.8, x + w - 6, sy + 5.2);
            ctx.stroke();
          }
          ctx.restore();

          traceOrganicPlankPath(bCtx, x, y, w, h, phase, 7.5, 2.5);
          bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
          bCtx.fill();
          bCtx.strokeStyle = '#141414';
          bCtx.lineWidth = 3.2;
          bCtx.stroke();
        }
      }
    }
  }
  const pair = makePair(c, b, 3.1);
  extraMaterialTextures.set('crackedSlate', pair);
  return pair;
}

function getRustedIronTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('rustedIron');
  if (cached) return cached;
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4505);

  ctx.fillStyle = '#4B525B';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#B8B8B8';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 140; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 6 + rand() * 18;
    const isRust = rand() > 0.58;
    ctx.fillStyle = isRust ? 'rgba(134, 68, 36, 0.28)' : 'rgba(98, 108, 120, 0.26)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    bCtx.fillStyle = isRust ? 'rgba(68, 68, 68, 0.38)' : 'rgba(205, 205, 205, 0.32)';
    bCtx.beginPath();
    bCtx.arc(x, y, rad * 0.8, 0, Math.PI * 2);
    bCtx.fill();
  }

  ctx.strokeStyle = 'rgba(22, 24, 28, 0.8)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 5;
  bCtx.strokeRect(2, 2, size - 4, size - 4);

  const rivetCoords = [18, size * 0.5, size - 18];
  for (const rx of rivetCoords) {
    for (const ry of rivetCoords) {
      if (rx === size * 0.5 && ry === size * 0.5) continue;
      ctx.fillStyle = '#6E7684';
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = '#FFFFFF';
      bCtx.beginPath();
      bCtx.arc(rx, ry, 5, 0, Math.PI * 2);
      bCtx.fill();
    }
  }
  const pair = makePair(c, b, 2.5);
  extraMaterialTextures.set('rustedIron', pair);
  return pair;
}

/**
 * Hand-troweled cottage lime stucco & plaster generator used by `wattlePlaster`,
 * `roughTrowelStucco`, and `weatheredDaubPlaster` so plaster walls (including the Tavern)
 * have authentic sweeping trowel ridges, sand-lime grit, hairline crazing, and strong normal relief.
 */
function buildHandmadeStuccoTexturePair(
  cacheKey: string,
  seed: number,
  baseRgb: [number, number, number],
  trowelContrast: number,
  aggregateStrength: number,
  crazingCount: number,
  strawFlecks: boolean
): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get(cacheKey);
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(seed);
  const TAU = Math.PI * 2;

  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const d = img.data;
  const bd = bImg.data;

  // Periodic multi-frequency plaster undulation + sandy lime aggregate grit
  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      const swell =
        Math.sin(u * 2 + Math.cos(v * 2) * 0.9) * 0.45 +
        Math.cos(v * 3 - Math.sin(u * 3) * 0.8) * 0.35 +
        Math.sin((u + v) * 4) * 0.2;
      const med =
        Math.sin(u * 7 + v * 5) * Math.cos(u * 5 - v * 6) * 0.55 +
        Math.cos(u * 11 - v * 9) * 0.45;
      const grit = (rand() - 0.5) * 2.0;

      const idx = (y * size + x) * 4;
      const dCol = swell * (14 * trowelContrast) + med * (9 * trowelContrast) + grit * (10 * aggregateStrength);
      d[idx] = THREE.MathUtils.clamp(Math.round(baseRgb[0] + dCol), 0, 255);
      d[idx + 1] = THREE.MathUtils.clamp(Math.round(baseRgb[1] + dCol * 0.92), 0, 255);
      d[idx + 2] = THREE.MathUtils.clamp(Math.round(baseRgb[2] + dCol * 0.82), 0, 255);
      d[idx + 3] = 255;

      const bumpH = THREE.MathUtils.clamp(
        Math.round(134 + swell * (44 * trowelContrast) + med * (32 * trowelContrast) + grit * (34 * aggregateStrength)),
        0,
        255
      );
      bd[idx] = bumpH;
      bd[idx + 1] = bumpH;
      bd[idx + 2] = bumpH;
      bd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Sweeping curved mason's trowel arcs (wrapped seamlessly across all 4 edges)
  const arcCount = Math.round(68 * trowelContrast);
  for (let i = 0; i < arcCount; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const radius = 26 + rand() * 52;
    const startAng = rand() * TAU;
    const spanAng = 0.75 + rand() * 1.15;
    const lw = 2.4 + rand() * 3.2;

    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const ax = cx + ox;
        const ay = cy + oy;
        if (ax + radius < -12 || ax - radius > size + 12 || ay + radius < -12 || ay - radius > size + 12) {
          continue;
        }
        // Raised sunlit trowel ridge
        ctx.strokeStyle = `rgba(${Math.min(255, baseRgb[0] + 32)}, ${Math.min(255, baseRgb[1] + 28)}, ${Math.min(255, baseRgb[2] + 22)}, ${0.38 * trowelContrast})`;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ax, ay, radius, startAng, startAng + spanAng);
        ctx.stroke();

        // Subtle recessed trowel shadow immediately inside the ridge
        ctx.strokeStyle = `rgba(${Math.max(0, baseRgb[0] - 46)}, ${Math.max(0, baseRgb[1] - 44)}, ${Math.max(0, baseRgb[2] - 42)}, ${0.32 * trowelContrast})`;
        ctx.lineWidth = lw * 0.75;
        ctx.beginPath();
        ctx.arc(ax, ay, Math.max(4, radius - lw * 0.75), startAng, startAng + spanAng);
        ctx.stroke();

        bCtx.strokeStyle = `rgba(235, 235, 235, ${0.52 * trowelContrast})`;
        bCtx.lineWidth = lw * 1.1;
        bCtx.lineCap = 'round';
        bCtx.beginPath();
        bCtx.arc(ax, ay, radius, startAng, startAng + spanAng);
        bCtx.stroke();

        bCtx.strokeStyle = `rgba(52, 52, 52, ${0.46 * trowelContrast})`;
        bCtx.lineWidth = lw * 0.85;
        bCtx.beginPath();
        bCtx.arc(ax, ay, Math.max(4, radius - lw * 0.85), startAng, startAng + spanAng);
        bCtx.stroke();
      }
    }
  }

  // Fine lime-coat pits & mineral aggregate nodules
  const pitCount = Math.round(320 * aggregateStrength);
  for (let i = 0; i < pitCount; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 1.0 + rand() * 2.8;
    const isPit = rand() > 0.42;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const x = px + ox;
        const y = py + oy;
        if (x < -6 || x > size + 6 || y < -6 || y > size + 6) continue;
        ctx.fillStyle = isPit
          ? `rgba(${Math.max(0, baseRgb[0] - 54)}, ${Math.max(0, baseRgb[1] - 50)}, ${Math.max(0, baseRgb[2] - 44)}, 0.28)`
          : `rgba(${Math.min(255, baseRgb[0] + 34)}, ${Math.min(255, baseRgb[1] + 30)}, ${Math.min(255, baseRgb[2] + 24)}, 0.26)`;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, TAU);
        ctx.fill();

        bCtx.fillStyle = isPit ? 'rgba(38, 38, 38, 0.52)' : 'rgba(232, 232, 232, 0.44)';
        bCtx.beginPath();
        bCtx.arc(x, y, rad, 0, TAU);
        bCtx.fill();
      }
    }
  }

  // Optional chopped golden straw binder flecks for wattle-and-daub plaster
  if (strawFlecks) {
    for (let i = 0; i < 160; i++) {
      const sx = rand() * size;
      const sy = rand() * size;
      const ang = rand() * TAU;
      const len = 6 + rand() * 12;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      ctx.strokeStyle = rand() > 0.4 ? 'rgba(164, 134, 76, 0.42)' : 'rgba(112, 88, 52, 0.36)';
      ctx.lineWidth = 1.4;
      bCtx.strokeStyle = 'rgba(215, 215, 215, 0.42)';
      bCtx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dx, sy + dy);
      ctx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(sx, sy);
      bCtx.lineTo(sx + dx, sy + dy);
      bCtx.stroke();
    }
  }

  // Delicate hairline plaster crazing lines
  for (let i = 0; i < crazingCount; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    const mx = sx + (rand() - 0.5) * 38;
    const my = sy + (rand() - 0.5) * 38;
    const ex = mx + (rand() - 0.5) * 34;
    const ey = my + (rand() - 0.5) * 34;
    ctx.strokeStyle = `rgba(${Math.max(0, baseRgb[0] - 66)}, ${Math.max(0, baseRgb[1] - 60)}, ${Math.max(0, baseRgb[2] - 52)}, 0.34)`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mx, my);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    bCtx.strokeStyle = 'rgba(32, 32, 32, 0.6)';
    bCtx.lineWidth = 1.5;
    bCtx.beginPath();
    bCtx.moveTo(sx, sy);
    bCtx.lineTo(mx, my);
    bCtx.lineTo(ex, ey);
    bCtx.stroke();
  }

  const pair = makePair(c, b, 3.15);
  extraMaterialTextures.set(cacheKey, pair);
  return pair;
}

function getWattlePlasterTextures(): CachedMaterialTexturePair {
  return buildHandmadeStuccoTexturePair('wattlePlaster', 4606, [218, 205, 179], 1.0, 1.0, 42, false);
}

function getRoughTrowelStuccoTextures(): CachedMaterialTexturePair {
  return buildHandmadeStuccoTexturePair('roughTrowelStucco', 4621, [210, 194, 164], 1.45, 1.35, 64, false);
}

function getWeatheredDaubPlasterTextures(): CachedMaterialTexturePair {
  return buildHandmadeStuccoTexturePair('weatheredDaubPlaster', 4639, [196, 177, 144], 1.3, 1.4, 88, true);
}

function getWeatheredSlatsTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('weatheredSlats');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4707);
  const TAU = Math.PI * 2;

  // Deep recessed seam base (modeled on Reference Images 6 & 7)
  ctx.fillStyle = '#241810';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1C1C1C';
  bCtx.fillRect(0, 0, size, size);

  const slats = 6;
  const sh = size / slats;
  const seamPhases = Array.from({ length: slats }, () => ({
    p1: rand() * TAU,
    p2: rand() * TAU,
    a1: 2.6 + rand() * 2.4,
    a2: 1.5 + rand() * 1.8,
  }));
  const seamAt = (idx: number, baseY: number, x: number): number => {
    const sp = seamPhases[((idx % slats) + slats) % slats];
    const u = (x / size) * TAU;
    return baseY + Math.sin(u * 1 + sp.p1) * sp.a1 + Math.cos(u * 3 + sp.p2) * sp.a2;
  };

  for (let s = 0; s < slats; s++) {
    const y0 = s * sh;
    const y1 = (s + 1) * sh;
    const base = 116 + Math.round((rand() - 0.5) * 24);
    const warm = 14 + Math.round((rand() - 0.5) * 14);
    const rCol = base + warm;
    const gCol = base - 4 + Math.round(warm * 0.45);
    const bCol = base - 22;

    for (const oy of [-size, 0, size]) {
      if (oy < 0 && y1 <= size) continue;
      if (oy > 0 && y0 >= 0) continue;

      const grad = ctx.createLinearGradient(0, y0 + oy, 0, y1 + oy);
      grad.addColorStop(0.0, `rgb(${Math.min(255, rCol + 18)}, ${Math.min(255, gCol + 14)}, ${Math.min(255, bCol + 10)})`);
      grad.addColorStop(0.5, `rgb(${rCol}, ${gCol}, ${bCol})`);
      grad.addColorStop(1.0, `rgb(${Math.max(0, rCol - 24)}, ${Math.max(0, gCol - 18)}, ${Math.max(0, bCol - 12)})`);

      ctx.beginPath();
      bCtx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const x = (i / 64) * size;
        const sy = seamAt(s, y0, x) + 2.4 + oy;
        if (i === 0) {
          ctx.moveTo(x, sy);
          bCtx.moveTo(x, sy);
        } else {
          ctx.lineTo(x, sy);
          bCtx.lineTo(x, sy);
        }
      }
      for (let i = 64; i >= 0; i--) {
        const x = (i / 64) * size;
        const sy = seamAt(s + 1, y1, x) - 2.6 + oy;
        ctx.lineTo(x, sy);
        bCtx.lineTo(x, sy);
      }
      ctx.closePath();
      bCtx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      const bv = 168 + Math.round(rand() * 38);
      bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bCtx.fill();
    }

    // Curly / looping heartwood grain figure inside each slat (Image 6 & Image 7)
    const loopCount = 2 + (s % 2);
    for (let l = 0; l < loopCount; l++) {
      const lx = ((l + 0.35 + rand() * 0.3) / loopCount) * size;
      const ly = y0 + sh * (0.48 + (rand() - 0.5) * 0.16);
      const lrx = 34 + rand() * 28;
      const lry = sh * (0.22 + rand() * 0.12);
      for (const ox of [-size, 0, size]) {
        if (ox < 0 && lx + lrx * 1.4 <= size) continue;
        if (ox > 0 && lx - lrx * 1.4 >= 0) continue;
        for (let ring = 1; ring <= 2; ring++) {
          const sc = ring * 0.55;
          ctx.strokeStyle =
            ring === 1
              ? `rgba(${Math.max(0, rCol - 44)}, ${Math.max(0, gCol - 34)}, ${Math.max(0, bCol - 24)}, 0.48)`
              : `rgba(${Math.min(255, rCol + 42)}, ${Math.min(255, gCol + 32)}, ${Math.min(255, bCol + 22)}, 0.38)`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(lx + ox, ly, lrx * sc, lry * sc, (rand() - 0.5) * 0.08, 0, TAU);
          ctx.stroke();
        }
      }
    }

    // Longitudinal wavy wood grain grooves with sunlit edge highlights
    for (let g = 0; g < 6; g++) {
      const baseGy = y0 + 7 + (g / 5) * (sh - 14);
      const p1 = rand() * TAU;
      const p2 = rand() * TAU;
      const amp = 1.8 + rand() * 2.2;
      const traceGrain = (target: CanvasRenderingContext2D, dy: number) => {
        target.beginPath();
        for (let i = 0; i <= 64; i++) {
          const x = (i / 64) * size;
          const u = (x / size) * TAU;
          const gy =
            baseGy +
            Math.sin(u * 1 + p1) * amp +
            Math.sin(u * 3 + p2) * (amp * 0.45) +
            dy;
          if (i === 0) target.moveTo(x, gy);
          else target.lineTo(x, gy);
        }
      };
      traceGrain(ctx, 1.4);
      ctx.strokeStyle = `rgba(${Math.min(255, rCol + 46)}, ${Math.min(255, gCol + 36)}, ${Math.min(255, bCol + 24)}, 0.42)`;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      traceGrain(ctx, 0);
      ctx.strokeStyle = `rgba(${Math.max(0, rCol - 48)}, ${Math.max(0, gCol - 36)}, ${Math.max(0, bCol - 24)}, 0.55)`;
      ctx.lineWidth = 1.9;
      ctx.stroke();

      traceGrain(bCtx, 0);
      bCtx.strokeStyle = 'rgba(68, 68, 68, 0.48)';
      bCtx.lineWidth = 1.9;
      bCtx.stroke();
    }
  }

  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('weatheredSlats', pair);
  return pair;
}

function getThatchTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('thatchedStraw');
  if (cached) return cached;
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4808);

  ctx.fillStyle = '#7C5D24';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#4A4A4A';
  bCtx.fillRect(0, 0, size, size);

  const courses = 6;
  const ch = size / courses;
  for (let row = 0; row < courses; row++) {
    const y0 = row * ch;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + ch);
    grad.addColorStop(0.0, '#6B5120');
    grad.addColorStop(0.25, '#BA9544');
    grad.addColorStop(0.78, '#CFA954');
    grad.addColorStop(1.0, '#4E3914');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, size, ch);

    const bGrad = bCtx.createLinearGradient(0, y0, 0, y0 + ch);
    bGrad.addColorStop(0.0, '#3C3C3C');
    bGrad.addColorStop(0.65, '#DEDEDE');
    bGrad.addColorStop(1.0, '#282828');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(0, y0, size, ch);

    // Dense combed reed fibers along each course
    for (let s = 0; s < 140; s++) {
      const sx = rand() * size;
      const len = ch * (0.55 + rand() * 0.45);
      const sy = y0 + rand() * (ch - len * 0.4);
      const bright = rand() > 0.44;
      ctx.strokeStyle = bright ? 'rgba(232, 202, 118, 0.42)' : 'rgba(92, 66, 22, 0.44)';
      ctx.lineWidth = 1.2 + rand() * 1.4;
      bCtx.strokeStyle = bright ? 'rgba(242,242,242,0.45)' : 'rgba(62,62,62,0.42)';
      bCtx.lineWidth = ctx.lineWidth;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * 4, Math.min(y0 + ch, sy + len));
      ctx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(sx, sy);
      bCtx.lineTo(sx + (rand() - 0.5) * 3, Math.min(y0 + ch, sy + len));
      bCtx.stroke();
    }
  }

  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('thatchedStraw', pair);
  return pair;
}

function getClayTileTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('clayTile');
  if (cached) return cached;
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4909);

  ctx.fillStyle = '#5C261A';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#323232';
  bCtx.fillRect(0, 0, size, size);

  const rows = 5;
  const cols = 6;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const shade = Math.round((rand() - 0.5) * 26);
      const grad = ctx.createLinearGradient(x, y, x + cw, y);
      grad.addColorStop(0.0, `rgb(${128 + shade}, ${54 + Math.round(shade * 0.4)}, ${36})`);
      grad.addColorStop(0.45, `rgb(${198 + shade}, ${92 + Math.round(shade * 0.5)}, ${62})`);
      grad.addColorStop(1.0, `rgb(${114 + shade}, ${46 + Math.round(shade * 0.4)}, ${32})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x + 1, y + 2, cw - 2, rh - 4);

      const bGrad = bCtx.createLinearGradient(x, y, x + cw, y);
      bGrad.addColorStop(0.0, '#4A4A4A');
      bGrad.addColorStop(0.48, '#F0F0F0');
      bGrad.addColorStop(1.0, '#3C3C3C');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x + 1, y + 2, cw - 2, rh - 4);

      // Overlap bottom course shadow
      ctx.fillStyle = 'rgba(34, 12, 8, 0.48)';
      ctx.fillRect(x, y + rh - 5, cw, 5);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(x, y + rh - 4, cw, 4);
    }
  }

  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('clayTile', pair);
  return pair;
}

/**
 * Hand-hewn organic staggered wood shingle / roof plank texture (Blacksmith & shingled roofs)
 * Modeled directly on Reference Image 5 (tm5v5iyxvd71.webp) & Image 2:
 * - Less squared, rounded/chipped plank corners & wavy hand-carved top/bottom edges
 * - Varied alternating staggered plank lengths with deep dark recessed joints
 * - Warm sunlit beveled edge highlights, curved wood grain grooves, swirl knots & carved nicks
 * - 100% seamless across all tile boundaries
 */
function getWoodShingleTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('woodShingle');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5010);

  // Deep recessed joint shadow base
  ctx.fillStyle = '#241308';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1A1A1A';
  bCtx.fillRect(0, 0, size, size);

  const rows = 7;
  const rh = size / rows;
  // Staggered organic plank width fractions per row (sums to 1.0 so horizontal wrap is exact)
  const rowSplits: number[][] = [
    [0.38, 0.62],
    [0.58, 0.42],
    [0.31, 0.69],
    [0.44, 0.56],
    [0.35, 0.65],
    [0.64, 0.36],
    [0.37, 0.63],
  ];

  for (let r = 0; r < rows; r++) {
    const yBase = r * rh;
    const splits = rowSplits[r % rowSplits.length];
    const rowShift = ((r * 0.19) % 1.0) * size;
    let curX = rowShift;

    for (let p = 0; p < splits.length; p++) {
      const spanW = splits[p] * size;
      const gapX = 5.5;
      const gapY = 5.0;
      const plankW = spanW - gapX;
      const plankH = rh - gapY;
      const px0 = curX + gapX * 0.5;
      const py0 = yBase + gapY * 0.5;
      curX += spanW;

      const phase = rand() * Math.PI * 2;
      const tone = Math.round((rand() - 0.5) * 18);
      const baseR = 132 + tone;
      const baseG = 78 + Math.round(tone * 0.68);
      const baseB = 40 + Math.round(tone * 0.45);
      const bumpBase = 172 + Math.round((rand() - 0.5) * 32);

      const hasSwirl = (r + p) % 2 === 0;
      const swirlFracX = 0.25 + rand() * 0.5;
      const swirlFracY = 0.38 + rand() * 0.28;
      const hasEdgeRing = (r + p) % 3 === 1;
      const ringAtTop = rand() > 0.5;
      const ringFracX = 0.3 + rand() * 0.45;
      const hasNick = rand() > 0.25;
      const nickFracX = 0.22 + rand() * 0.56;
      const nickFracY = 0.25 + rand() * 0.5;

      // Pre-roll 3 curved internal wood grain grooves per plank
      const grooves = Array.from({ length: 3 }, (_, gi) => ({
        yFrac: 0.22 + (gi / 2) * 0.56 + (rand() - 0.5) * 0.08,
        xStartFrac: 0.05 + rand() * 0.12,
        xEndFrac: 0.84 + rand() * 0.11,
        arch1: (rand() - 0.5) * 14,
        arch2: (rand() - 0.5) * 14,
        lw: 2.2 + rand() * 1.4,
      }));

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = (px0 % size) + ox;
          const y = py0 + oy;
          if (x + plankW < -8 || x > size + 8 || y + plankH < -8 || y > size + 8) continue;

          // 1. Soft dark drop-shadow in the recessed joint around the organic plank
          traceOrganicPlankPath(ctx, x + 2, y + 2.5, plankW, plankH, phase, 9, 2.6);
          ctx.fillStyle = 'rgba(20, 10, 4, 0.78)';
          ctx.fill();

          // 2. Sculpted warm brown plank body with subtle vertical bevel gradient
          const grad = ctx.createLinearGradient(x, y, x, y + plankH);
          grad.addColorStop(0.0, `rgb(${Math.min(255, baseR + 18)}, ${Math.min(255, baseG + 12)}, ${Math.min(255, baseB + 8)})`);
          grad.addColorStop(0.2, `rgb(${baseR + 4}, ${baseG + 2}, ${baseB + 1})`);
          grad.addColorStop(0.82, `rgb(${baseR - 6}, ${baseG - 4}, ${baseB - 2})`);
          grad.addColorStop(1.0, `rgb(${Math.max(0, baseR - 24)}, ${Math.max(0, baseG - 16)}, ${Math.max(0, baseB - 10)})`);

          traceOrganicPlankPath(ctx, x, y, plankW, plankH, phase, 8.5, 2.5);
          ctx.fillStyle = grad;
          ctx.fill();

          // Inner warm sunlit bevel highlight along top & left rounded edges (Image 5)
          ctx.save();
          ctx.clip();

          ctx.strokeStyle = `rgba(${Math.min(255, baseR + 58)}, ${Math.min(255, baseG + 42)}, ${Math.min(255, baseB + 26)}, 0.58)`;
          ctx.lineWidth = 4.2;
          traceOrganicPlankPath(ctx, x + 2.2, y + 2.4, plankW - 1.5, plankH - 1.5, phase, 8, 2.4);
          ctx.stroke();

          // Lower/right inner bevel shadow
          ctx.strokeStyle = 'rgba(38, 18, 7, 0.55)';
          ctx.lineWidth = 4.0;
          traceOrganicPlankPath(ctx, x - 2.0, y - 2.2, plankW - 0.5, plankH - 0.5, phase, 8, 2.4);
          ctx.stroke();

          // 3. Curved sculpted wood grain grooves inside the plank (dark groove + lower light bevel lip)
          for (const gr of grooves) {
            const gx0 = x + plankW * gr.xStartFrac;
            const gx1 = x + plankW * gr.xEndFrac;
            const gy = y + plankH * gr.yFrac;
            const cx1 = THREE.MathUtils.lerp(gx0, gx1, 0.33);
            const cx2 = THREE.MathUtils.lerp(gx0, gx1, 0.67);

            // Warm highlight lip just below the groove
            ctx.strokeStyle = `rgba(${Math.min(255, baseR + 54)}, ${Math.min(255, baseG + 38)}, ${Math.min(255, baseB + 24)}, 0.52)`;
            ctx.lineWidth = gr.lw * 0.85;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(gx0, gy + 2.0);
            ctx.bezierCurveTo(cx1, gy + gr.arch1 + 2.0, cx2, gy + gr.arch2 + 2.0, gx1, gy + 1.5);
            ctx.stroke();

            // Deep dark carved grain groove
            ctx.strokeStyle = 'rgba(54, 28, 12, 0.78)';
            ctx.lineWidth = gr.lw;
            ctx.beginPath();
            ctx.moveTo(gx0, gy);
            ctx.bezierCurveTo(cx1, gy + gr.arch1, cx2, gy + gr.arch2, gx1, gy - 0.5);
            ctx.stroke();
          }

          // 4. Stylized spiral wood curl / swirl knot (Image 5 rows 1, 3, 6)
          if (hasSwirl) {
            const sx = x + plankW * swirlFracX;
            const sy = y + plankH * swirlFracY;
            for (const [dy, colStr, lw] of [
              [1.6, `rgba(${Math.min(255, baseR + 54)}, ${Math.min(255, baseG + 38)}, ${Math.min(255, baseB + 24)}, 0.5)`, 1.8],
              [0, 'rgba(54, 28, 12, 0.78)', 2.3],
            ] as [number, string, number][]) {
              ctx.strokeStyle = colStr;
              ctx.lineWidth = lw;
              ctx.lineCap = 'round';
              ctx.beginPath();
              for (let s = 0; s <= 22; s++) {
                const t = s / 22;
                const ang = t * Math.PI * 2.8 + phase;
                const radX = t * 14;
                const radY = t * 8.5;
                const px = sx + Math.cos(ang) * radX;
                const py = sy + Math.sin(ang) * radY + dy;
                if (s === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.stroke();
            }
          }

          // 5. Partial concentric knot ring at plank edge (Image 5 rows 4 & 7)
          if (hasEdgeRing) {
            const rx = x + plankW * ringFracX;
            const ry = ringAtTop ? y + 1 : y + plankH - 1;
            for (const rad of [12, 22]) {
              ctx.strokeStyle = `rgba(${Math.min(255, baseR + 52)}, ${Math.min(255, baseG + 36)}, ${Math.min(255, baseB + 22)}, 0.45)`;
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.ellipse(rx, ry + 1.6, rad * 1.45, rad * 0.72, 0, 0, Math.PI * 2);
              ctx.stroke();

              ctx.strokeStyle = 'rgba(54, 28, 12, 0.75)';
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.ellipse(rx, ry, rad * 1.45, rad * 0.72, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // 6. Small diagonal carved chisel nick / diamond wood split (Image 5 rows 1, 3, 5)
          if (hasNick) {
            const nx = x + plankW * nickFracX;
            const ny = y + plankH * nickFracY;
            ctx.fillStyle = 'rgba(46, 22, 9, 0.82)';
            ctx.beginPath();
            ctx.moveTo(nx - 7, ny - 5);
            ctx.lineTo(nx + 2, ny - 1);
            ctx.lineTo(nx + 7, ny + 6);
            ctx.lineTo(nx - 2, ny + 2);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = `rgba(${Math.min(255, baseR + 56)}, ${Math.min(255, baseG + 40)}, ${Math.min(255, baseB + 24)}, 0.55)`;
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }

          ctx.restore();

          // Dark recessed outline around plank
          traceOrganicPlankPath(ctx, x, y, plankW, plankH, phase, 8.5, 2.5);
          ctx.strokeStyle = 'rgba(26, 13, 5, 0.88)';
          ctx.lineWidth = 2.2;
          ctx.stroke();

          // Matching high-relief bump map for the hand-hewn plank & its carved grooves
          traceOrganicPlankPath(bCtx, x, y, plankW, plankH, phase, 8.5, 2.5);
          bCtx.fillStyle = `rgb(${bumpBase}, ${bumpBase}, ${bumpBase})`;
          bCtx.fill();
          bCtx.strokeStyle = '#181818';
          bCtx.lineWidth = 3.2;
          bCtx.stroke();

          bCtx.save();
          bCtx.clip();
          for (const gr of grooves) {
            const gx0 = x + plankW * gr.xStartFrac;
            const gx1 = x + plankW * gr.xEndFrac;
            const gy = y + plankH * gr.yFrac;
            const cx1 = THREE.MathUtils.lerp(gx0, gx1, 0.33);
            const cx2 = THREE.MathUtils.lerp(gx0, gx1, 0.67);
            bCtx.strokeStyle = 'rgba(238, 238, 238, 0.65)';
            bCtx.lineWidth = gr.lw;
            bCtx.beginPath();
            bCtx.moveTo(gx0, gy + 2.0);
            bCtx.bezierCurveTo(cx1, gy + gr.arch1 + 2.0, cx2, gy + gr.arch2 + 2.0, gx1, gy + 1.5);
            bCtx.stroke();

            bCtx.strokeStyle = 'rgba(42, 42, 42, 0.82)';
            bCtx.lineWidth = gr.lw;
            bCtx.beginPath();
            bCtx.moveTo(gx0, gy);
            bCtx.bezierCurveTo(cx1, gy + gr.arch1, cx2, gy + gr.arch2, gx1, gy - 0.5);
            bCtx.stroke();
          }
          bCtx.restore();
        }
      }
    }
  }

  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('woodShingle', pair);
  return pair;
}

function getSandstoneTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('sandstone');
  if (cached) return cached;
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(4955);

  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const d = img.data;
  const bd = bImg.data;

  // Seamless periodic sedimentary sandstone grain (zero block/grid lines)
  const TAU = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * TAU;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      // Gentle sedimentary bedding waves + broad desert mineral mottling
      const strata =
        Math.sin(v * 3 + Math.sin(u * 2) * 0.65) * 0.55 +
        Math.sin(v * 7 - Math.cos(u * 3) * 0.45) * 0.3 +
        Math.cos(u * 2 + v * 1.0) * 0.15;
      const mottle =
        Math.sin(u * 4 + v * 2) * Math.cos(u * 3 - v * 5) * 0.6 +
        Math.sin(u * 9 + v * 8) * 0.4;
      const grit = (rand() - 0.5) * 2.0;

      const idx = (y * size + x) * 4;
      const tone = strata * 7.5 + mottle * 6.0 + grit * 7.0;
      d[idx] = Math.max(0, Math.min(255, Math.round(218 + tone)));
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(181 + tone * 0.85)));
      d[idx + 2] = Math.max(0, Math.min(255, Math.round(126 + tone * 0.65)));
      d[idx + 3] = 255;

      const bumpVal = Math.max(
        0,
        Math.min(255, Math.round(132 + strata * 16 + mottle * 14 + grit * 26))
      );
      bd[idx] = bumpVal;
      bd[idx + 1] = bumpVal;
      bd[idx + 2] = bumpVal;
      bd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle mineral flecks & micro wind-eroded sand pits (wrapped across tile edges)
  for (let i = 0; i < 420; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const rad = 0.6 + rand() * 1.4;
    const dark = rand() > 0.35;
    ctx.fillStyle = dark ? 'rgba(136, 98, 54, 0.18)' : 'rgba(248, 232, 198, 0.18)';
    bCtx.fillStyle = dark ? 'rgba(65, 65, 65, 0.24)' : 'rgba(208, 208, 208, 0.16)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const cx = px + ox;
        const cy = py + oy;
        if (cx < -4 || cx > size + 4 || cy < -4 || cy > size + 4) continue;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, TAU);
        ctx.fill();
        bCtx.beginPath();
        bCtx.arc(cx, cy, rad, 0, TAU);
        bCtx.fill();
      }
    }
  }

  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('sandstone', pair);
  return pair;
}

function getAgedWhitewashTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('agedWhitewash');
  if (cached) return cached;
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5111);

  ctx.fillStyle = '#E8E3D5';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#B8B8B8';
  bCtx.fillRect(0, 0, size, size);

  // Subtle vertical wood grain showing softly beneath hand-brushed whitewash
  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const w = 1.2 + rand() * 3.2;
    const worn = rand() > 0.74;
    ctx.fillStyle = worn ? 'rgba(176, 160, 134, 0.28)' : 'rgba(250, 248, 242, 0.34)';
    ctx.fillRect(x, 0, w, size);
    bCtx.fillStyle = worn ? 'rgba(140, 140, 140, 0.35)' : 'rgba(218, 218, 218, 0.3)';
    bCtx.fillRect(x, 0, w, size);
  }
  // Soft weathered smudges & faint moss/earth flecks near lower edge
  for (let i = 0; i < 110; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 5 + rand() * 16;
    const isLowerMoss = y > size * 0.72 && rand() > 0.55;
    ctx.fillStyle = isLowerMoss
      ? 'rgba(112, 126, 86, 0.16)'
      : rand() > 0.5
      ? 'rgba(204, 194, 174, 0.18)'
      : 'rgba(255, 253, 248, 0.2)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('agedWhitewash', pair);
  return pair;
}

function getBlueScallopSlateTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('blueScallopSlate');
  if (cached) return cached;
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5212);

  ctx.fillStyle = '#2B3D52';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#262626';
  bCtx.fillRect(0, 0, size, size);

  const rows = 7;
  const cols = 6;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r <= rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    const y = r * rh;
    for (let col = -1; col <= cols; col++) {
      const cx = col * cw + off + cw * 0.5;
      const tone = Math.round((rand() - 0.5) * 28);
      const rCol = THREE.MathUtils.clamp(76 + tone, 48, 120);
      const gCol = THREE.MathUtils.clamp(112 + tone, 76, 152);
      const bCol = THREE.MathUtils.clamp(152 + tone, 108, 192);

      // Scalloped fish-scale slate shingle with rounded tip & dark shadow underlap
      ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.48, y - rh * 0.15);
      ctx.lineTo(cx + cw * 0.48, y - rh * 0.15);
      ctx.lineTo(cx + cw * 0.48, y + rh * 0.52);
      ctx.arc(cx, y + rh * 0.52, cw * 0.48, 0, Math.PI, false);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(20, 30, 44, 0.62)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Subtle highlight along bottom scallop lip
      ctx.strokeStyle = 'rgba(176, 206, 236, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, y + rh * 0.48, cw * 0.41, 0.15 * Math.PI, 0.85 * Math.PI, false);
      ctx.stroke();

      const bv = 165 + Math.round(rand() * 55);
      bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bCtx.beginPath();
      bCtx.moveTo(cx - cw * 0.46, y - rh * 0.1);
      bCtx.lineTo(cx + cw * 0.46, y - rh * 0.1);
      bCtx.lineTo(cx + cw * 0.46, y + rh * 0.5);
      bCtx.arc(cx, y + rh * 0.5, cw * 0.46, 0, Math.PI, false);
      bCtx.closePath();
      bCtx.fill();
    }
  }
  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('blueScallopSlate', pair);
  return pair;
}

function getMossyThatchTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('mossyThatch');
  if (cached) return cached;
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5313);

  ctx.fillStyle = '#6B5529';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);

  const courses = 6;
  const ch = size / courses;
  for (let row = 0; row < courses; row++) {
    const y0 = row * ch;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + ch);
    grad.addColorStop(0.0, '#5A4A24');
    grad.addColorStop(0.35, '#9A8442');
    grad.addColorStop(0.8, '#B0984E');
    grad.addColorStop(1.0, '#443618');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, size, ch);

    for (let s = 0; s < 145; s++) {
      const sx = rand() * size;
      const len = ch * (0.55 + rand() * 0.5);
      const sy = y0 + rand() * (ch - len * 0.35);
      const isMossy = rand() > 0.54;
      ctx.strokeStyle = isMossy
        ? rand() > 0.45
          ? 'rgba(116, 144, 58, 0.56)'
          : 'rgba(72, 102, 42, 0.52)'
        : rand() > 0.5
        ? 'rgba(202, 178, 102, 0.44)'
        : 'rgba(76, 56, 22, 0.42)';
      ctx.lineWidth = 1.4 + rand() * 1.6;
      bCtx.strokeStyle = rand() > 0.45 ? 'rgba(232,232,232,0.48)' : 'rgba(58,58,58,0.42)';
      bCtx.lineWidth = ctx.lineWidth;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * 5, Math.min(y0 + ch, sy + len));
      ctx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(sx, sy);
      bCtx.lineTo(sx + (rand() - 0.5) * 4, Math.min(y0 + ch, sy + len));
      bCtx.stroke();
    }
  }
  // Velvety forest moss cushions blended organically across the thatch
  for (let m = 0; m < 44; m++) {
    const mx = rand() * size;
    const my = rand() * size;
    const mr = 8 + rand() * 20;
    const g = ctx.createRadialGradient(mx, my, 2, mx, my, mr);
    g.addColorStop(0, 'rgba(112, 142, 54, 0.62)');
    g.addColorStop(0.65, 'rgba(78, 106, 40, 0.38)');
    g.addColorStop(1, 'rgba(78, 106, 40, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }

  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('mossyThatch', pair);
  return pair;
}

function getMossyFieldstoneTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('mossyFieldstone');
  if (cached) return cached;
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5414);

  // Warm earthy mortar with hints of moss
  ctx.fillStyle = '#5D5A4E';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#2E2E2E';
  bCtx.fillRect(0, 0, size, size);

  const rows = 6;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -12 + (r % 2) * 18;
    const yCenter = r * rh + rh * 0.5;
    while (x < size + 24) {
      const sw = 28 + rand() * 32;
      const sh = rh * (0.72 + rand() * 0.24);
      const cx = x + sw * 0.5;
      const cy = yCenter + (rand() - 0.5) * 6;
      const warmShift = Math.round((rand() - 0.4) * 28);
      const base = 114 + Math.round((rand() - 0.5) * 44);
      const rCol = THREE.MathUtils.clamp(base + warmShift, 64, 178);
      const gCol = THREE.MathUtils.clamp(base + Math.round(warmShift * 0.5), 64, 170);
      const bCol = THREE.MathUtils.clamp(base - Math.round(warmShift * 0.4), 58, 162);

      // Irregular rounded polygon river/fieldstone
      const pts = 8;
      ctx.beginPath();
      bCtx.beginPath();
      for (let p = 0; p < pts; p++) {
        const ang = (p / pts) * Math.PI * 2;
        const radJitter = 0.84 + rand() * 0.24;
        const px = cx + Math.cos(ang) * (sw * 0.46) * radJitter;
        const py = cy + Math.sin(ang) * (sh * 0.46) * radJitter;
        if (p === 0) {
          ctx.moveTo(px, py);
          bCtx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
          bCtx.lineTo(px, py);
        }
      }
      ctx.closePath();
      bCtx.closePath();
      ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(42, 40, 32, 0.72)';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      const bv = 165 + Math.round(rand() * 65);
      bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bCtx.fill();

      x += sw + 3 + rand() * 4;
    }
  }
  // Creeping moss crevices between fieldstones
  for (let m = 0; m < 36; m++) {
    const mx = rand() * size;
    const my = rand() * size;
    const mr = 5 + rand() * 14;
    ctx.fillStyle = 'rgba(84, 118, 56, 0.34)';
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }

  const pair = { map: toColorTex(c), bump: toDataTex(b) };
  extraMaterialTextures.set('mossyFieldstone', pair);
  return pair;
}

function getCedarShingleTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('cedarShingle');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5515);

  ctx.fillStyle = '#26160C';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1C1C1C';
  bCtx.fillRect(0, 0, size, size);

  // Hand-split organic staggered shakes/shingles with rounded/tapered ends & carved splits (Image 2 & Image 5)
  const rows = 6;
  const rh = size / rows;
  const rowFracSets: number[][] = [
    [0.24, 0.29, 0.22, 0.25],
    [0.28, 0.21, 0.27, 0.24],
    [0.22, 0.26, 0.29, 0.23],
    [0.27, 0.24, 0.22, 0.27],
    [0.23, 0.28, 0.25, 0.24],
    [0.26, 0.22, 0.28, 0.24],
  ];

  for (let r = 0; r < rows; r++) {
    const yBase = r * rh;
    const fracs = rowFracSets[r % rowFracSets.length];
    let curX = ((r * 0.37) % 1.0) * size;

    for (let s = 0; s < fracs.length; s++) {
      const spanW = fracs[s] * size;
      const w = spanW - 5;
      const h = rh - 4 + (rand() - 0.5) * 4;
      const px0 = curX + 2.5;
      const py0 = yBase + 2;
      curX += spanW;

      const phase = rand() * Math.PI * 2;
      const tone = Math.round((rand() - 0.5) * 28);
      const silver = rand() > 0.72 ? 14 : 0;
      const baseR = 136 + tone + silver;
      const baseG = 90 + Math.round(tone * 0.72) + silver;
      const baseB = 56 + Math.round(tone * 0.5) + silver;
      const bv = 166 + Math.round(rand() * 48);
      const notchXFrac = 0.35 + rand() * 0.3;

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = (px0 % size) + ox;
          const y = py0 + oy;
          if (x + w < -8 || x > size + 8 || y + h < -8 || y > size + 8) continue;

          traceOrganicPlankPath(ctx, x, y, w, h, phase, 7.5, 2.4);
          const grad = ctx.createLinearGradient(x, y, x, y + h);
          grad.addColorStop(0.0, `rgb(${Math.max(0, baseR - 14)}, ${Math.max(0, baseG - 10)}, ${Math.max(0, baseB - 6)})`);
          grad.addColorStop(0.35, `rgb(${baseR}, ${baseG}, ${baseB})`);
          grad.addColorStop(0.88, `rgb(${Math.min(255, baseR + 14)}, ${Math.min(255, baseG + 10)}, ${Math.min(255, baseB + 6)})`);
          grad.addColorStop(1.0, `rgb(${Math.max(0, baseR - 26)}, ${Math.max(0, baseG - 18)}, ${Math.max(0, baseB - 12)})`);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.save();
          ctx.clip();
          // Bevel highlight along rounded edge
          ctx.strokeStyle = `rgba(${Math.min(255, baseR + 52)}, ${Math.min(255, baseG + 38)}, ${Math.min(255, baseB + 26)}, 0.52)`;
          ctx.lineWidth = 3.2;
          traceOrganicPlankPath(ctx, x + 1.8, y + 1.8, w - 1.5, h - 1.5, phase, 7, 2.2);
          ctx.stroke();

          // Carved wood grain lines & natural V-split check from bottom edge (Image 2)
          for (let g = 0; g < 3; g++) {
            const gx = x + w * (0.22 + g * 0.28);
            ctx.strokeStyle = 'rgba(46, 24, 11, 0.65)';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(gx, y + 5);
            ctx.quadraticCurveTo(gx + (g - 1) * 4, y + h * 0.5, gx + (1 - g) * 3, y + h - 4);
            ctx.stroke();

            ctx.strokeStyle = `rgba(${Math.min(255, baseR + 48)}, ${Math.min(255, baseG + 34)}, ${Math.min(255, baseB + 22)}, 0.44)`;
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.moveTo(gx + 1.8, y + 5);
            ctx.quadraticCurveTo(gx + 1.8 + (g - 1) * 4, y + h * 0.5, gx + 1.8 + (1 - g) * 3, y + h - 4);
            ctx.stroke();
          }

          // Hand-split V-check notch at lower edge (Image 2)
          const nx = x + w * notchXFrac;
          ctx.fillStyle = '#201107';
          ctx.beginPath();
          ctx.moveTo(nx - 2.8, y + h + 1);
          ctx.lineTo(nx, y + h - 14);
          ctx.lineTo(nx + 2.8, y + h + 1);
          ctx.closePath();
          ctx.fill();
          ctx.restore();

          traceOrganicPlankPath(ctx, x, y, w, h, phase, 7.5, 2.4);
          ctx.strokeStyle = 'rgba(26, 13, 6, 0.88)';
          ctx.lineWidth = 2.2;
          ctx.stroke();

          traceOrganicPlankPath(bCtx, x, y, w, h, phase, 7.5, 2.4);
          bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
          bCtx.fill();
          bCtx.strokeStyle = '#181818';
          bCtx.lineWidth = 3.0;
          bCtx.stroke();
        }
      }
    }
  }

  const pair = makePair(c, b, 2.85);
  extraMaterialTextures.set('cedarShingle', pair);
  return pair;
}

function getHewnStoneTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('hewnStone');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5601);

  ctx.fillStyle = '#42454E';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1C1C1C';
  bCtx.fillRect(0, 0, size, size);

  const rows = 6;
  const rh = size / rows;
  const splits = [[0.36, 0.64], [0.55, 0.45], [0.42, 0.58], [0.65, 0.35], [0.48, 0.52], [0.38, 0.62]];

  for (let r = 0; r < rows; r++) {
    const y0 = r * rh;
    const row = splits[r % splits.length];
    let curX = ((r * 0.23) % 1.0) * size;
    for (let s = 0; s < row.length; s++) {
      const sw = row[s] * size;
      const w = sw - 7;
      const h = rh - 6.5;
      const px0 = curX + 3.5;
      const py0 = y0 + 3.25;
      curX += sw;

      const phase = rand() * Math.PI * 2;
      const lum = 138 + Math.round((rand() - 0.5) * 28);
      const bv = 168 + Math.round(rand() * 48);

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = (px0 % size) + ox;
          const y = py0 + oy;
          if (x + w < -8 || x > size + 8 || y + h < -8 || y > size + 8) continue;

          traceOrganicPlankPath(ctx, x, y, w, h, phase, 8, 2.2);
          const grad = ctx.createLinearGradient(x, y, x, y + h);
          grad.addColorStop(0, `rgb(${lum + 12}, ${lum + 14}, ${lum + 20})`);
          grad.addColorStop(0.5, `rgb(${lum}, ${lum + 2}, ${lum + 8})`);
          grad.addColorStop(1, `rgb(${lum - 18}, ${lum - 16}, ${lum - 10})`);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.save();
          ctx.clip();
          ctx.strokeStyle = `rgba(${lum + 44}, ${lum + 48}, ${lum + 62}, 0.5)`;
          ctx.lineWidth = 3.0;
          traceOrganicPlankPath(ctx, x + 1.8, y + 1.8, w - 1, h - 1, phase, 7.5, 2.0);
          ctx.stroke();

          // Chiseled drafting border along perimeter
          ctx.strokeStyle = 'rgba(28, 30, 36, 0.45)';
          ctx.lineWidth = 1.6;
          traceOrganicPlankPath(ctx, x + 5, y + 5, w - 10, h - 10, phase, 5, 1.4);
          ctx.stroke();
          ctx.restore();

          traceOrganicPlankPath(bCtx, x, y, w, h, phase, 8, 2.2);
          bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
          bCtx.fill();
          bCtx.strokeStyle = '#181818';
          bCtx.lineWidth = 3.0;
          bCtx.stroke();
        }
      }
    }
  }

  const pair = makePair(c, b, 2.9);
  extraMaterialTextures.set('hewnStone', pair);
  return pair;
}

function getRandomCobbleTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('randomCobble');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5702);

  ctx.fillStyle = '#3E3B35';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1C1C1C';
  bCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -16 + (r % 2) * 22;
    const yCenter = r * rh + rh * 0.5;
    while (x < size + 32) {
      const sw = 36 + rand() * 38;
      const sh = rh * (0.76 + rand() * 0.28);
      const cx = x + sw * 0.5;
      const cy = yCenter + (rand() - 0.5) * 8;
      const lum = 132 + Math.round((rand() - 0.5) * 44);
      const warm = Math.round((rand() - 0.5) * 22);

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = cx + ox;
          const py = cy + oy;
          if (px < -sw || px > size + sw || py < -sh || py > size + sh) continue;

          ctx.beginPath();
          bCtx.beginPath();
          const pts = 8;
          for (let p = 0; p < pts; p++) {
            const ang = (p / pts) * Math.PI * 2;
            const rad = (sw * 0.44) * (0.84 + rand() * 0.26);
            const gx = px + Math.cos(ang) * rad;
            const gy = py + Math.sin(ang) * (sh * 0.44) * (0.84 + rand() * 0.26);
            if (p === 0) {
              ctx.moveTo(gx, gy);
              bCtx.moveTo(gx, gy);
            } else {
              ctx.lineTo(gx, gy);
              bCtx.lineTo(gx, gy);
            }
          }
          ctx.closePath();
          bCtx.closePath();

          ctx.fillStyle = `rgb(${lum + warm}, ${lum + Math.round(warm * 0.5)}, ${lum - Math.round(warm * 0.3)})`;
          ctx.fill();
          ctx.strokeStyle = 'rgba(28, 26, 22, 0.75)';
          ctx.lineWidth = 2.4;
          ctx.stroke();

          const bv = 168 + Math.round(rand() * 56);
          bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
          bCtx.fill();
          bCtx.strokeStyle = '#181818';
          bCtx.lineWidth = 2.8;
          bCtx.stroke();
        }
      }
      x += sw + 4 + rand() * 6;
    }
  }

  const pair = makePair(c, b, 3.1);
  extraMaterialTextures.set('randomCobble', pair);
  return pair;
}

function getSquareFlagstoneTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('squareFlagstone');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5803);

  ctx.fillStyle = '#343840';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1A1A1A';
  bCtx.fillRect(0, 0, size, size);

  const grid = 4;
  const step = size / grid;
  for (let r = 0; r < grid; r++) {
    for (let col = 0; col < grid; col++) {
      const x = col * step + 3.5;
      const y = r * step + 3.5;
      const w = step - 7;
      const h = step - 7;
      const phase = rand() * Math.PI * 2;
      const lum = 124 + Math.round((rand() - 0.5) * 32);
      const bv = 172 + Math.round(rand() * 48);

      traceOrganicPlankPath(ctx, x, y, w, h, phase, 7.5, 2.0);
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, `rgb(${lum + 14}, ${lum + 16}, ${lum + 22})`);
      grad.addColorStop(0.5, `rgb(${lum}, ${lum + 3}, ${lum + 9})`);
      grad.addColorStop(1, `rgb(${lum - 14}, ${lum - 11}, ${lum - 6})`);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.strokeStyle = `rgba(${lum + 48}, ${lum + 52}, ${lum + 68}, 0.5)`;
      ctx.lineWidth = 3.0;
      traceOrganicPlankPath(ctx, x + 1.8, y + 1.8, w - 1, h - 1, phase, 7, 1.8);
      ctx.stroke();
      ctx.restore();

      traceOrganicPlankPath(bCtx, x, y, w, h, phase, 7.5, 2.0);
      bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
      bCtx.fill();
      bCtx.strokeStyle = '#181818';
      bCtx.lineWidth = 3.0;
      bCtx.stroke();
    }
  }

  const pair = makePair(c, b, 2.85);
  extraMaterialTextures.set('squareFlagstone', pair);
  return pair;
}

function getDryStackStoneTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('dryStackStone');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(5904);

  ctx.fillStyle = '#22201D';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#141414';
  bCtx.fillRect(0, 0, size, size);

  const courses = 10;
  const ch = size / courses;
  for (let r = 0; r < courses; r++) {
    const y0 = r * ch;
    let curX = ((r * 0.31) % 1.0) * size;
    while (curX < size * 2.2) {
      const sw = 42 + rand() * 56;
      const gapX = 4.5;
      const gapY = 4.0;
      const w = sw - gapX;
      const h = ch - gapY;
      const px0 = curX + gapX * 0.5;
      const py0 = y0 + gapY * 0.5;
      curX += sw;

      const phase = rand() * Math.PI * 2;
      const tone = Math.round((rand() - 0.5) * 36);
      const lum = 120 + tone;
      const bv = 165 + Math.round(rand() * 52);

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = (px0 % size) + ox;
          const y = py0 + oy;
          if (x + w < -6 || x > size + 6 || y + h < -6 || y > size + 6) continue;

          traceOrganicPlankPath(ctx, x, y, w, h, phase, 5.5, 1.8);
          ctx.fillStyle = `rgb(${lum + 12}, ${lum + 6}, ${lum - 2})`;
          ctx.fill();

          ctx.save();
          ctx.clip();
          ctx.strokeStyle = `rgba(${lum + 52}, ${lum + 44}, ${lum + 34}, 0.5)`;
          ctx.lineWidth = 2.4;
          traceOrganicPlankPath(ctx, x + 1.4, y + 1.4, w - 1, h - 1, phase, 5, 1.6);
          ctx.stroke();
          ctx.restore();

          traceOrganicPlankPath(bCtx, x, y, w, h, phase, 5.5, 1.8);
          bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
          bCtx.fill();
          bCtx.strokeStyle = '#141414';
          bCtx.lineWidth = 2.6;
          bCtx.stroke();
        }
      }
    }
  }

  const pair = makePair(c, b, 3.2);
  extraMaterialTextures.set('dryStackStone', pair);
  return pair;
}

function getGoldenSandstoneTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('goldenSandstone');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(6005);

  ctx.fillStyle = '#685133';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#222222';
  bCtx.fillRect(0, 0, size, size);

  const rows = 5;
  const rh = size / rows;
  const splits = [[0.45, 0.55], [0.58, 0.42], [0.38, 0.62], [0.65, 0.35], [0.5, 0.5]];
  for (let r = 0; r < rows; r++) {
    const y0 = r * rh;
    const row = splits[r % splits.length];
    let curX = ((r * 0.28) % 1.0) * size;
    for (let s = 0; s < row.length; s++) {
      const sw = row[s] * size;
      const w = sw - 7;
      const h = rh - 6.5;
      const px0 = curX + 3.5;
      const py0 = y0 + 3.25;
      curX += sw;

      const phase = rand() * Math.PI * 2;
      const tone = Math.round((rand() - 0.5) * 24);
      const rCol = 208 + tone;
      const gCol = 162 + Math.round(tone * 0.85);
      const bCol = 98 + Math.round(tone * 0.65);
      const bv = 175 + Math.round(rand() * 45);

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = (px0 % size) + ox;
          const y = py0 + oy;
          if (x + w < -8 || x > size + 8 || y + h < -8 || y > size + 8) continue;

          traceOrganicPlankPath(ctx, x, y, w, h, phase, 7.5, 2.2);
          const grad = ctx.createLinearGradient(x, y, x, y + h);
          grad.addColorStop(0, `rgb(${Math.min(255, rCol + 18)}, ${Math.min(255, gCol + 14)}, ${Math.min(255, bCol + 10)})`);
          grad.addColorStop(0.5, `rgb(${rCol}, ${gCol}, ${bCol})`);
          grad.addColorStop(1, `rgb(${rCol - 22}, ${gCol - 18}, ${bCol - 14})`);
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.save();
          ctx.clip();
          ctx.strokeStyle = `rgba(${Math.min(255, rCol + 44)}, ${Math.min(255, gCol + 38)}, ${Math.min(255, bCol + 28)}, 0.55)`;
          ctx.lineWidth = 3.2;
          traceOrganicPlankPath(ctx, x + 1.8, y + 1.8, w - 1, h - 1, phase, 7, 2.0);
          ctx.stroke();
          ctx.restore();

          traceOrganicPlankPath(bCtx, x, y, w, h, phase, 7.5, 2.2);
          bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
          bCtx.fill();
          bCtx.strokeStyle = '#181818';
          bCtx.lineWidth = 3.0;
          bCtx.stroke();
        }
      }
    }
  }

  const pair = makePair(c, b, 2.9);
  extraMaterialTextures.set('goldenSandstone', pair);
  return pair;
}

function getUnevenTudorBrickTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('unevenTudorBrick');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(6106);

  ctx.fillStyle = '#62584C';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, size, size);

  const rows = 10;
  const bh = size / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = r * bh;
    let curX = ((r * 0.17) % 1.0) * size;
    while (curX < size * 2.2) {
      const bw = 52 + (rand() - 0.5) * 18;
      const w = bw - 7;
      const h = bh - 6;
      const px0 = curX + 3.5;
      const py0 = y0 + 3.0;
      curX += bw;

      const phase = rand() * Math.PI * 2;
      const burn = rand();
      const rCol = Math.round(142 + burn * 38 + (rand() - 0.5) * 22);
      const gCol = Math.round(58 + burn * 18 + (rand() - 0.5) * 14);
      const bCol = Math.round(42 + burn * 14 + (rand() - 0.5) * 12);
      const bv = 168 + Math.round(rand() * 52);

      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const x = (px0 % size) + ox;
          const y = py0 + oy;
          if (x + w < -8 || x > size + 8 || y + h < -8 || y > size + 8) continue;

          traceOrganicPlankPath(ctx, x, y, w, h, phase, 5.5, 2.2);
          ctx.fillStyle = `rgb(${rCol}, ${gCol}, ${bCol})`;
          ctx.fill();

          ctx.save();
          ctx.clip();
          ctx.strokeStyle = `rgba(${Math.min(255, rCol + 48)}, ${Math.min(255, gCol + 34)}, ${Math.min(255, bCol + 26)}, 0.52)`;
          ctx.lineWidth = 2.6;
          traceOrganicPlankPath(ctx, x + 1.5, y + 1.5, w - 1, h - 1, phase, 5, 2.0);
          ctx.stroke();
          ctx.restore();

          traceOrganicPlankPath(bCtx, x, y, w, h, phase, 5.5, 2.2);
          bCtx.fillStyle = `rgb(${bv}, ${bv}, ${bv})`;
          bCtx.fill();
          bCtx.strokeStyle = '#181818';
          bCtx.lineWidth = 2.8;
          bCtx.stroke();
        }
      }
    }
  }

  const pair = makePair(c, b, 3.1);
  extraMaterialTextures.set('unevenTudorBrick', pair);
  return pair;
}

function getHeatherThatchTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('heatherThatch');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(6207);

  ctx.fillStyle = '#4E3725';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#262626';
  bCtx.fillRect(0, 0, size, size);

  const courses = 6;
  const ch = size / courses;
  for (let r = 0; r < courses; r++) {
    const y0 = r * ch;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + ch);
    grad.addColorStop(0.0, '#422F1E');
    grad.addColorStop(0.35, '#7F5E3D');
    grad.addColorStop(0.8, '#9E744A');
    grad.addColorStop(1.0, '#382516');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, size, ch);

    const bGrad = bCtx.createLinearGradient(0, y0, 0, y0 + ch);
    bGrad.addColorStop(0.0, '#363636');
    bGrad.addColorStop(0.65, '#E4E4E4');
    bGrad.addColorStop(1.0, '#262626');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(0, y0, size, ch);

    for (let s = 0; s < 180; s++) {
      const sx = rand() * size;
      const len = ch * (0.55 + rand() * 0.48);
      const sy = y0 + rand() * (ch - len * 0.4);
      const isHeather = rand() > 0.65;
      ctx.strokeStyle = isHeather ? 'rgba(142, 92, 108, 0.45)' : 'rgba(186, 142, 88, 0.42)';
      ctx.lineWidth = 1.3 + rand() * 1.6;
      bCtx.strokeStyle = 'rgba(235,235,235,0.48)';
      bCtx.lineWidth = ctx.lineWidth;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * 5, Math.min(y0 + ch, sy + len));
      ctx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(sx, sy);
      bCtx.lineTo(sx + (rand() - 0.5) * 4, Math.min(y0 + ch, sy + len));
      bCtx.stroke();
    }
  }

  const pair = makePair(c, b, 3.1);
  extraMaterialTextures.set('heatherThatch', pair);
  return pair;
}

function getWeatheredClayTileTextures(): CachedMaterialTexturePair {
  const cached = extraMaterialTextures.get('weatheredClayTile');
  if (cached) return cached;
  const size = 512;
  const [c, ctx] = makeCanvas(size);
  const [b, bCtx] = makeCanvas(size);
  const rand = mulberry32(6308);

  ctx.fillStyle = '#3E1C14';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#202020';
  bCtx.fillRect(0, 0, size, size);

  const rows = 6;
  const cols = 7;
  const rh = size / rows;
  const cw = size / cols;
  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const shade = Math.round((rand() - 0.5) * 32);
      const grad = ctx.createLinearGradient(x, y, x + cw, y);
      grad.addColorStop(0.0, `rgb(${112 + shade}, ${46 + Math.round(shade * 0.4)}, ${30})`);
      grad.addColorStop(0.45, `rgb(${174 + shade}, ${76 + Math.round(shade * 0.5)}, ${50})`);
      grad.addColorStop(1.0, `rgb(${98 + shade}, ${38 + Math.round(shade * 0.4)}, ${26})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x + 1, y + 2, cw - 2, rh - 4);

      const bGrad = bCtx.createLinearGradient(x, y, x + cw, y);
      bGrad.addColorStop(0.0, '#424242');
      bGrad.addColorStop(0.48, '#F0F0F0');
      bGrad.addColorStop(1.0, '#363636');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(x + 1, y + 2, cw - 2, rh - 4);

      // Overlap shadow
      ctx.fillStyle = 'rgba(28, 10, 6, 0.55)';
      ctx.fillRect(x, y + rh - 6, cw, 6);
      bCtx.fillStyle = '#181818';
      bCtx.fillRect(x, y + rh - 5, cw, 5);
    }
  }

  // Scattered lichen spots on aged tiles
  for (let l = 0; l < 48; l++) {
    const lx = rand() * size;
    const ly = rand() * size;
    const lr = 3 + rand() * 8;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(128, 148, 88, 0.45)' : 'rgba(196, 172, 94, 0.38)';
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  const pair = makePair(c, b, 3.2);
  extraMaterialTextures.set('weatheredClayTile', pair);
  return pair;
}

export function getMaterialTexturePair(materialId: BuildingMaterialId): CachedMaterialTexturePair {
  switch (materialId) {
    case 'hewnStone':
      return getHewnStoneTextures();
    case 'sandstone':
      return getSandstoneTextures();
    case 'goldenSandstone':
      return getGoldenSandstoneTextures();
    case 'randomCobble':
      return getRandomCobbleTextures();
    case 'dryStackStone':
      return getDryStackStoneTextures();
    case 'squareFlagstone':
      return getSquareFlagstoneTextures();
    case 'crackedSlate':
      return getCrackedSlateTextures();
    case 'masonryBrick':
      return getMasonryBrickTextures();
    case 'unevenTudorBrick':
      return getUnevenTudorBrickTextures();
    case 'wattlePlaster':
      return getWattlePlasterTextures();
    case 'roughTrowelStucco':
      return getRoughTrowelStuccoTextures();
    case 'weatheredDaubPlaster':
      return getWeatheredDaubPlasterTextures();
    case 'timberPlank':
      return getTimberPlankTextures();
    case 'roundLogs':
      return getRoundLogsTextures();
    case 'weatheredSlats':
      return getWeatheredSlatsTextures();
    case 'thatchedStraw':
      return getThatchTextures();
    case 'heatherThatch':
      return getHeatherThatchTextures();
    case 'clayTile':
      return getClayTileTextures();
    case 'weatheredClayTile':
      return getWeatheredClayTileTextures();
    case 'woodShingle':
      return getWoodShingleTextures();
    case 'rustedIron':
      return getRustedIronTextures();
    case 'agedWhitewash':
      return getAgedWhitewashTextures();
    case 'blueScallopSlate':
      return getBlueScallopSlateTextures();
    case 'mossyThatch':
      return getMossyThatchTextures();
    case 'mossyFieldstone':
      return getMossyFieldstoneTextures();
    case 'cedarShingle':
      return getCedarShingleTextures();
    case 'packedDirt':
    default: {
      const atlas = getTerrainTextureAtlas();
      return {
        map: atlas.dirt as THREE.CanvasTexture,
        bump: atlas.dirt as THREE.CanvasTexture,
        normal: atlas.dirt as THREE.CanvasTexture,
      };
    }
  }
}

export function createBuildingSurfaceMaterial(materialId: BuildingMaterialId): THREE.MeshStandardMaterial {
  const meta = BUILDING_MATERIALS.find((m) => m.id === materialId) ?? BUILDING_MATERIALS[0];
  const pair = getMaterialTexturePair(materialId);

  const mat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: pair.map,
    bumpMap: pair.bump,
    bumpScale: 0.1,
    roughness: meta.roughness,
    metalness: meta.metalness,
  });
  if (pair.normal) {
    mat.normalMap = pair.normal;
    mat.normalScale = new THREE.Vector2(1.0, 1.0);
  }
  return mat;
}

export function createCustomBuildingSurfaceMaterial(
  materialId: BuildingMaterialId,
  seed = 0,
  treatment?: PieceSurfaceTreatment,
  tintRange = 0.05
): THREE.MeshStandardMaterial {
  const meta = BUILDING_MATERIALS.find((m) => m.id === materialId) ?? BUILDING_MATERIALS[0];
  const pair = getMaterialTexturePair(materialId);

  const bumpDepth = treatment?.bumpDepth ?? 1.0;
  const creviceMult = 1.0 + (treatment?.creviceEmboss ?? 0.0) * 0.85;
  const degradation = treatment?.degradation ?? 0.0;
  const moss = treatment?.mossAmount ?? 0.0;

  const mat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    map: pair.map,
    bumpMap: pair.bump,
    bumpScale: 0.1 * bumpDepth * creviceMult,
    roughness: Math.min(1.0, meta.roughness + degradation * 0.08),
    metalness: Math.max(0.0, meta.metalness - moss * 0.1),
    vertexColors: true,
  });

  if (pair.normal) {
    mat.normalMap = pair.normal;
    const nScale = bumpDepth * creviceMult;
    mat.normalScale = new THREE.Vector2(nScale, nScale);
  }

  // Subtle tonal shift across piece variant seed
  const bucket = Math.abs(seed | 0) % 3;
  const offset = (bucket - 1) * 0.5;
  const hsl = { h: 0, s: 0, l: 0 };
  mat.color.getHSL(hsl);
  mat.color.setHSL(
    (hsl.h + offset * 0.012 + 1) % 1,
    THREE.MathUtils.clamp(hsl.s + offset * 0.03, 0, 1),
    THREE.MathUtils.clamp(hsl.l + offset * Math.min(0.06, tintRange), 0.15, 0.98)
  );

  return mat;
}

/**
 * Computes non-repeating, moveable large-scale grunge, soot, damp, lichen, and wear
 * directly into the geometry's vertex color attribute in piece-local space so static merging
 * preserves authentic handmade weathering across building sections!
 */
export function applyMeshSurfaceGrungeAndWeathering(
  mesh: THREE.Mesh,
  treatment?: PieceSurfaceTreatment
): void {
  if (!mesh.isMesh || !mesh.geometry) return;
  if (mesh.userData.noVertexWeathering || mesh.userData.isTransparentGlass || mesh.userData.cottageGlowMesh) return;

  const grungeType = treatment?.grungeType ?? 'none';
  const grungeAmount = treatment?.grungeAmount ?? 0.0;
  const offX = treatment?.grungeOffsetX ?? 0.0;
  const offY = treatment?.grungeOffsetY ?? 0.0;
  const sc = treatment?.grungeScale ?? 1.0;
  const moss = treatment?.mossAmount ?? 0.0;
  const degradation = treatment?.degradation ?? 0.0;
  const noiseType = treatment?.noiseType ?? 'none';
  const noiseAmount = treatment?.noiseAmount ?? 0.0;

  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  if (!pos || pos.count === 0) return;

  const vCount = pos.count;
  let colAttr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!colAttr || colAttr.count !== vCount) {
    colAttr = new THREE.BufferAttribute(new Float32Array(vCount * 3), 3);
    for (let i = 0; i < vCount; i++) {
      colAttr.setXYZ(i, 1.0, 1.0, 1.0);
    }
    geo.setAttribute('color', colAttr);
  }

  const norm = geo.getAttribute('normal');

  for (let i = 0; i < vCount; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ny = norm ? norm.getY(i) : 0;

    // Scale & translate into piece coordinate space
    const u = px * 0.48 * sc + offX * 2.2;
    const v = py * 0.48 * sc + offY * 2.2;
    const w = pz * 0.48 * sc;

    let rMult = 1.0;
    let gMult = 1.0;
    let bMult = 1.0;

    // 1. Procedural Noise Overlay
    if (noiseType !== 'none' && noiseAmount > 0) {
      let nVal = 0;
      if (noiseType === 'fineStucco' || noiseType === 'coarseDaub') {
        nVal = Math.sin(u * 14 + v * 9) * Math.cos(v * 12 - w * 11) * 0.5 + Math.sin(u * 28) * 0.25;
      } else if (noiseType === 'pittedStone') {
        nVal = Math.sin(u * 8 + w * 7) * Math.cos(v * 9) * 0.6 + Math.sin((u + v + w) * 16) * 0.3;
      } else if (noiseType === 'weatheredGrain') {
        nVal = Math.sin(v * 18 + Math.cos(u * 4) * 2.5) * 0.7;
      } else if (noiseType === 'crackleCrazing') {
        nVal = Math.abs(Math.sin(u * 9 + v * 7)) < 0.15 ? -0.4 : 0.1;
      } else if (noiseType === 'pebbleAggregate') {
        nVal = Math.sin(u * 12) * Math.cos(v * 12) * Math.sin(w * 12) * 0.8;
      }
      const delta = nVal * noiseAmount * 0.24;
      rMult += delta;
      gMult += delta * 0.95;
      bMult += delta * 0.85;
    }

    // 2. Large-scale non-repeating moveable Grunge / Distress
    if (grungeType !== 'none' && grungeAmount > 0) {
      let gFactor = 0;
      let stainR = 0.5;
      let stainG = 0.45;
      let stainB = 0.38;

      if (grungeType === 'rainStreaks') {
        const streakNoise = Math.sin(u * 5.2 + Math.cos(w * 3.4) * 0.8) * 0.5 + Math.sin(u * 11.5) * 0.35;
        const drip = Math.max(0, streakNoise - 0.2) * (1.2 - Math.max(0, py) * 0.15);
        gFactor = THREE.MathUtils.clamp(drip * 1.4, 0, 1) * grungeAmount;
        stainR = 0.42;
        stainG = 0.44;
        stainB = 0.42;
      } else if (grungeType === 'risingDamp') {
        const tide = Math.sin(u * 4.5) * 0.35 + Math.cos(w * 4.2) * 0.25;
        const dampHeight = 0.85 + tide;
        if (py < dampHeight) {
          gFactor = Math.pow(1 - py / dampHeight, 1.4) * grungeAmount;
          stainR = 0.38;
          stainG = 0.46;
          stainB = 0.34;
        }
      } else if (grungeType === 'sootScorch') {
        const plume = Math.sin(u * 3.8) * 0.4 + Math.cos(v * 3.2) * 0.3 + 0.3;
        if (py > 0.4) {
          gFactor = THREE.MathUtils.clamp((py - 0.4) * plume * 0.8, 0, 1) * grungeAmount;
          stainR = 0.18;
          stainG = 0.18;
          stainB = 0.18;
        }
      } else if (grungeType === 'plasterPeel') {
        const peelMap = Math.sin(u * 3.2 + v * 2.8) * Math.cos(v * 4.2 - w * 3.0);
        if (peelMap > 0.25) {
          gFactor = THREE.MathUtils.clamp((peelMap - 0.25) * 2.4, 0, 1) * grungeAmount;
          stainR = 0.35;
          stainG = 0.28;
          stainB = 0.22;
        }
      } else if (grungeType === 'lichenBlotch') {
        const blotch = Math.sin(u * 5.5) * Math.sin(v * 5.5) * Math.cos(w * 4.8);
        if (blotch > 0.3) {
          gFactor = THREE.MathUtils.clamp((blotch - 0.3) * 2.8, 0, 1) * grungeAmount;
          stainR = 0.62;
          stainG = 0.72;
          stainB = 0.44;
        }
      }

      rMult = THREE.MathUtils.lerp(rMult, stainR, gFactor);
      gMult = THREE.MathUtils.lerp(gMult, stainG, gFactor);
      bMult = THREE.MathUtils.lerp(bMult, stainB, gFactor);
    }

    // 3. Crevice & Surface Moss
    if (moss > 0 && (ny > 0.2 || py < 0.4)) {
      const mossNoise = Math.sin(u * 6.2 + w * 5.8) * 0.5 + 0.5;
      const mossFactor = THREE.MathUtils.clamp(moss * (ny * 0.65 + (0.5 - py * 0.25)) * mossNoise, 0, 0.85);
      rMult = THREE.MathUtils.lerp(rMult, 0.48, mossFactor);
      gMult = THREE.MathUtils.lerp(gMult, 0.68, mossFactor);
      bMult = THREE.MathUtils.lerp(bMult, 0.28, mossFactor);
    }

    // 4. Material Degradation & Patina
    if (degradation > 0) {
      const wear = degradation * (0.12 + Math.abs(px * py) * 0.08);
      rMult *= 1.0 - wear * 0.65;
      gMult *= 1.0 - wear * 0.68;
      bMult *= 1.0 - wear * 0.72;
    }

    colAttr.setXYZ(
      i,
      THREE.MathUtils.clamp(colAttr.getX(i) * rMult, 0.05, 1.2),
      THREE.MathUtils.clamp(colAttr.getY(i) * gMult, 0.05, 1.2),
      THREE.MathUtils.clamp(colAttr.getZ(i) * bMult, 0.05, 1.2)
    );
  }
  colAttr.needsUpdate = true;
}

export function applyPieceSurfaceGrungeAndWeathering(
  group: THREE.Group,
  piece: PlayerBuiltPiece,
  _seed = 0
): void {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    applyMeshSurfaceGrungeAndWeathering(mesh, piece.surfaceTreatment);
  });
}

export function createIronHardwareMaterial(): THREE.MeshStandardMaterial {
  const pair = getRustedIronTextures();
  return new THREE.MeshStandardMaterial({
    color: '#9AA2B0',
    map: pair.map,
    bumpMap: pair.bump,
    bumpScale: 0.06,
    roughness: 0.42,
    metalness: 0.8,
  });
}

export function createDarkWoodMaterial(): THREE.MeshStandardMaterial {
  const pair = getStylizedBeamWoodTextures();
  return new THREE.MeshStandardMaterial({
    color: '#D8C2A8',
    map: pair.map,
    bumpMap: pair.bump,
    bumpScale: 0.085,
    roughness: 0.78,
    metalness: 0.03,
  });
}

export function enableShadows(mesh: THREE.Object3D): void {
  mesh.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = !o.userData?.noCastShadow;
      o.receiveShadow = true;
    }
  });
}

export const WORLD_TEX_TILE_METERS = 2.0;

function materialHasDiffuseMap(material: THREE.Material | THREE.Material[]): boolean {
  const mats = Array.isArray(material) ? material : [material];
  return mats.some((m) => Boolean((m as THREE.MeshStandardMaterial).map));
}

/**
 * Re-projects/scales UVs on textured sub-meshes so surface textures (bricks, stone,
 * planks, shingles, thatch, plaster) maintain constant real-world texel density
 * (~2.0m per repeat) regardless of Width/Height/Length or uniform Size scaling.
 */
export function normalizeWorldSpaceUVs(
  root: THREE.Group,
  totalSx: number,
  totalSy: number,
  totalSz: number
): void {
  const sx = Math.max(0.05, totalSx);
  const sy = Math.max(0.05, totalSy);
  const sz = Math.max(0.05, totalSz);

  root.updateMatrixWorld(true);
  const scaleMat = new THREE.Matrix4().makeScale(sx, sy, sz);
  const physMat = new THREE.Matrix4();
  const normMat = new THREE.Matrix3();

  const seenGeos = new Set<THREE.BufferGeometry>();
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const nTmp = new THREE.Vector3();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData?.noUvNormalize) return;
    if (!materialHasDiffuseMap(mesh.material)) return;

    let geo = mesh.geometry;
    if (!geo || geo.type === 'TorusGeometry') return;

    const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined;
    if (!posAttr || !uvAttr) return;

    if (seenGeos.has(geo)) {
      geo = geo.clone();
      mesh.geometry = geo;
    }
    seenGeos.add(geo);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;

    physMat.multiplyMatrices(scaleMat, mesh.matrixWorld);

    if (mesh.userData?.usePlanarMeterUV && norm) {
      normMat.getNormalMatrix(physMat);
      for (let i = 0; i < pos.count; i++) {
        p0.fromBufferAttribute(pos, i).applyMatrix4(physMat);
        nTmp.fromBufferAttribute(norm, i).applyMatrix3(normMat).normalize();
        const ax = Math.abs(nTmp.x);
        const ay = Math.abs(nTmp.y);
        const az = Math.abs(nTmp.z);
        if (az >= ax && az >= ay) {
          uv.setXY(i, p0.x / WORLD_TEX_TILE_METERS + 0.5, p0.y / WORLD_TEX_TILE_METERS);
        } else if (ax >= az && ax >= ay) {
          uv.setXY(i, p0.z / WORLD_TEX_TILE_METERS + 0.5, p0.y / WORLD_TEX_TILE_METERS);
        } else {
          uv.setXY(i, p0.x / WORLD_TEX_TILE_METERS + 0.5, p0.z / WORLD_TEX_TILE_METERS + 0.5);
        }
      }
      uv.needsUpdate = true;
      return;
    }

    const vCount = pos.count;
    const uSum = new Float64Array(vCount);
    const vSum = new Float64Array(vCount);
    const wSum = new Float64Array(vCount);

    const idx = geo.index;
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(vCount / 3);

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;

      p0.fromBufferAttribute(pos, i0).applyMatrix4(physMat);
      p1.fromBufferAttribute(pos, i1).applyMatrix4(physMat);
      p2.fromBufferAttribute(pos, i2).applyMatrix4(physMat);

      const u0 = uv.getX(i0);
      const v0 = uv.getY(i0);
      const u1 = uv.getX(i1);
      const v1 = uv.getY(i1);
      const u2 = uv.getX(i2);
      const v2 = uv.getY(i2);

      const du1 = u1 - u0;
      const dv1 = v1 - v0;
      const du2 = u2 - u0;
      const dv2 = v2 - v0;
      const det = du1 * dv2 - du2 * dv1;
      const absDet = Math.abs(det);
      if (absDet < 1e-8) continue;

      e1.subVectors(p1, p0);
      e2.subVectors(p2, p0);

      const invDet = 1 / det;
      const dpduX = (e1.x * dv2 - e2.x * dv1) * invDet;
      const dpduY = (e1.y * dv2 - e2.y * dv1) * invDet;
      const dpduZ = (e1.z * dv2 - e2.z * dv1) * invDet;
      const uMeters = Math.hypot(dpduX, dpduY, dpduZ);

      const dpdvX = (e2.x * du1 - e1.x * du2) * invDet;
      const dpdvY = (e2.y * du1 - e1.y * du2) * invDet;
      const dpdvZ = (e2.z * du1 - e1.z * du2) * invDet;
      const vMeters = Math.hypot(dpdvX, dpdvY, dpdvZ);

      const w = absDet;
      uSum[i0] += uMeters * w;
      uSum[i1] += uMeters * w;
      uSum[i2] += uMeters * w;
      vSum[i0] += vMeters * w;
      vSum[i1] += vMeters * w;
      vSum[i2] += vMeters * w;
      wSum[i0] += w;
      wSum[i1] += w;
      wSum[i2] += w;
    }

    const isCylinder = geo.type === 'CylinderGeometry';
    let barrelUSum = 0;
    let barrelW = 0;
    if (isCylinder && norm) {
      for (let i = 0; i < vCount; i++) {
        if (wSum[i] > 0 && Math.abs(norm.getY(i)) < 0.7) {
          barrelUSum += uSum[i] / wSum[i];
          barrelW += 1;
        }
      }
    }
    const barrelUScale =
      barrelW > 0 ? Math.max(1, Math.round(barrelUSum / barrelW / WORLD_TEX_TILE_METERS)) : 1;

    for (let i = 0; i < vCount; i++) {
      if (wSum[i] <= 0) continue;
      let uScale = uSum[i] / wSum[i] / WORLD_TEX_TILE_METERS;
      const vScale = vSum[i] / wSum[i] / WORLD_TEX_TILE_METERS;
      if (isCylinder && norm && Math.abs(norm.getY(i)) < 0.7) {
        uScale = barrelUScale;
      }
      uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
    }

    uv.needsUpdate = true;
  });
}

function smoothstepJs(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Builds a subdivided, watertight beveled & chamfered stone block where edges
 * naturally taper inward so stacked blocks create authentic recessed joints and
 * contact shadows without drawn grid lines.
 * `edgeWear` (0..1) considerably erodes bevels, chamfers, and corners.
 */
export function createOrganicStoneBoxGeometry(
  baseW: number,
  baseH: number,
  baseD: number,
  sx: number,
  sy: number,
  sz: number,
  edgeWear: number,
  seed = 0,
  minChamfer = 0.06
): THREE.BufferGeometry {
  const physW = Math.max(0.15, baseW * sx);
  const physH = Math.max(0.15, baseH * sy);
  const physD = Math.max(0.15, baseD * sz);

  const segX = Math.max(8, Math.min(18, Math.round(physW * 7)));
  const segY = Math.max(8, Math.min(18, Math.round(physH * 7)));
  const segZ = Math.max(8, Math.min(18, Math.round(physD * 7)));

  const geo = new THREE.BoxGeometry(baseW, baseH, baseD, segX, segY, segZ);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const origNorm = geo.attributes.normal as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  const hx = physW * 0.5;
  const hy = physH * 0.5;
  const hz = physD * 0.5;
  const minHalf = Math.min(hx, hy, hz);
  const w = THREE.MathUtils.clamp(edgeWear, 0, 1);

  const baseR = Math.min(minHalf * 0.32, minChamfer);
  const maxBevel = Math.min(minHalf * 0.45, baseR + w * 0.28);

  const pA = ((seed * 1.731) % 100) * 0.13 + 0.4;
  const pB = ((seed * 3.197) % 100) * 0.17 + 1.1;
  const pC = ((seed * 5.413) % 100) * 0.19 + 2.3;

  // Bake meter-locked face UVs before tapering so bevels wrap smoothly without stretching
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) * sx;
    const py = pos.getY(i) * sy;
    const pz = pos.getZ(i) * sz;
    const nx = origNorm.getX(i);
    const ny = origNorm.getY(i);
    const nz = origNorm.getZ(i);

    if (Math.abs(nz) >= Math.abs(nx) && Math.abs(nz) >= Math.abs(ny)) {
      uv.setXY(i, (px + hx) / WORLD_TEX_TILE_METERS, (py + hy) / WORLD_TEX_TILE_METERS);
    } else if (Math.abs(nx) >= Math.abs(nz) && Math.abs(nx) >= Math.abs(ny)) {
      uv.setXY(i, (pz + hz) / WORLD_TEX_TILE_METERS, (py + hy) / WORLD_TEX_TILE_METERS);
    } else {
      uv.setXY(i, (px + hx) / WORLD_TEX_TILE_METERS, (pz + hz) / WORLD_TEX_TILE_METERS);
    }

    // Spatial organic stone noise fields in physical meters
    const nMacro =
      Math.sin(px * 1.85 + pA) * Math.cos(py * 1.65 - pB) * 0.55 +
      Math.sin(pz * 1.95 + py * 1.4 - pC) * 0.45;
    const nMed =
      Math.sin(px * 4.3 + py * 3.9 + pB) * Math.cos(pz * 4.7 - px * 2.8 + pA) * 0.6 +
      Math.sin(py * 5.6 - pz * 4.1 + pC) * 0.4;
    const nChip =
      Math.sin(px * 8.9 - pz * 7.7 + pC) * Math.cos(py * 9.3 + px * 6.1 - pA) * 0.65 +
      Math.sin((px + py + pz) * 11.4 + pB) * 0.35;

    const fx = hx - Math.abs(px);
    const fy = hy - Math.abs(py);
    const fz = hz - Math.abs(pz);

    // Sort face distances ascending -> dMid = distance to nearest edge
    let dMin = fx;
    let dMid = fy;
    let dMax = fz;
    if (dMin > dMid) [dMin, dMid] = [dMid, dMin];
    if (dMid > dMax) [dMid, dMax] = [dMax, dMid];
    if (dMin > dMid) [dMin, dMid] = [dMid, dMin];

    const rRaw = maxBevel * (0.8 + 0.28 * nMacro + 0.38 * w * nMed);
    const rLocal = THREE.MathUtils.clamp(rRaw, Math.min(minHalf * 0.25, minChamfer * 0.6), minHalf * 0.48);

    const cx = Math.max(0, hx - rLocal);
    const cy = Math.max(0, hy - rLocal);
    const cz = Math.max(0, hz - rLocal);

    const qx = THREE.MathUtils.clamp(px, -cx, cx);
    const qy = THREE.MathUtils.clamp(py, -cy, cy);
    const qz = THREE.MathUtils.clamp(pz, -cz, cz);

    const dx = px - qx;
    const dy = py - qy;
    const dz = pz - qz;
    const dLen = Math.hypot(dx, dy, dz);

    let outX = px;
    let outY = py;
    let outZ = pz;

    if (dLen > 1e-6) {
      const dirX = dx / dLen;
      const dirY = dy / dLen;
      const dirZ = dz / dLen;

      // Rounded bevel vs flat 45-degree stone chamfer blend
      const roundX = qx + dirX * rLocal;
      const roundY = qy + dirY * rLocal;
      const roundZ = qz + dirZ * rLocal;

      const l1 = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
      const chamferScale = l1 > 1e-6 ? Math.min(1, rLocal / Math.max(rLocal, l1 * 0.72)) : 1;
      const chamX = qx + dx * chamferScale;
      const chamY = qy + dy * chamferScale;
      const chamZ = qz + dz * chamferScale;

      const chamferBlend = THREE.MathUtils.clamp(0.45 - w * 0.14 + nMacro * 0.3, 0, 1);
      outX = THREE.MathUtils.lerp(roundX, chamX, chamferBlend);
      outY = THREE.MathUtils.lerp(roundY, chamY, chamferBlend);
      outZ = THREE.MathUtils.lerp(roundZ, chamZ, chamferBlend);

      // Edge & corner spall chips that eat considerably into bevels/chamfers at high edgeWear
      const edgeProx = 1 - smoothstepJs(0, maxBevel * 1.45 + 0.04, dMid);
      const cornerProx = 1 - smoothstepJs(0, maxBevel * 1.9 + 0.06, dMid + dMax * 0.42);
      const spallFactor = Math.max(0, nChip * 0.65 + nMed * 0.35 + 0.22);
      const edgeChip =
        edgeProx * w * (0.032 + 0.145 * spallFactor) +
        cornerProx * w * (0.045 + 0.095 * Math.max(0, nMacro + 0.45));

      // Gentle inward organic stone undulation across faces (<= 0 so stacked blocks never protrude)
      const faceRelief =
        (1 - edgeProx) *
        (0.006 + 0.026 * w) *
        Math.max(0, nMed * 0.55 + nMacro * 0.25 + 0.35);

      const totalInset = Math.min(minHalf * 0.42, edgeChip + faceRelief);
      outX -= dirX * totalInset;
      outY -= dirY * totalInset;
      outZ -= dirZ * totalInset;
    }

    pos.setXYZ(i, outX / sx, outY / sy, outZ / sz);
  }

  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geo.computeVertexNormals();

  // Weld spatial normals across BoxGeometry seam edges so beveled joints shade smoothly
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const acc = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 400)},${Math.round(pos.getY(i) * 400)},${Math.round(pos.getZ(i) * 400)}`;
    const entry = acc.get(key);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    if (entry) {
      entry[0] += nx;
      entry[1] += ny;
      entry[2] += nz;
    } else {
      acc.set(key, [nx, ny, nz]);
    }
  }
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 400)},${Math.round(pos.getY(i) * 400)},${Math.round(pos.getZ(i) * 400)}`;
    const sum = acc.get(key)!;
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    norm.setXYZ(i, sum[0] / len, sum[1] / len, sum[2] / len);
  }
  norm.needsUpdate = true;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds a modular structural dungeon / cabin building block mesh with
 * subdivided geometries compatible with Wear Intensity denting & Vertex Paint.
 */
export function buildBuildingBlockMesh(
  config: BuildingBlockConfig,
  entityScale = 1,
  blockSeed = 0
): THREE.Group {
  const group = new THREE.Group();
  const mat = createBuildingSurfaceMaterial(config.material);
  const ironMat = createIronHardwareMaterial();
  const trimWoodMat = createDarkWoodMaterial();

  const sx = THREE.MathUtils.clamp(config.scaleX ?? 1, 0.1, 8);
  const sy = THREE.MathUtils.clamp(config.scaleY ?? 1, 0.1, 8);
  const sz = THREE.MathUtils.clamp(config.scaleZ ?? 1, 0.1, 8);
  const uniformScale = THREE.MathUtils.clamp(entityScale, 0.25, 8);

  const isSandstone = config.material === 'sandstone';
  // Sandstone is strictly a solid organic stone cube (2m or 1m half cube)
  const resolvedShape: BuildingShapeId = isSandstone
    ? config.shape === 'wallCubeHalf'
      ? 'wallCubeHalf'
      : 'wallCube'
    : config.shape;
  const effectiveEdgeWear =
    config.edgeWear !== undefined
      ? THREE.MathUtils.clamp(config.edgeWear, 0, 1)
      : isSandstone
      ? 0.35
      : 0;

  switch (resolvedShape) {
    case 'wallCube': {
      const useOrganicBevel = isSandstone || effectiveEdgeWear > 0.005;
      const cubeGeo = useOrganicBevel
        ? createOrganicStoneBoxGeometry(
            2.0,
            2.0,
            2.0,
            sx * uniformScale,
            sy * uniformScale,
            sz * uniformScale,
            effectiveEdgeWear,
            blockSeed,
            isSandstone ? 0.065 : 0.03
          )
        : new THREE.BoxGeometry(2.0, 2.0, 2.0, 6, 6, 6);
      const cube = new THREE.Mesh(cubeGeo, mat);
      if (useOrganicBevel) cube.userData.noUvNormalize = true;
      cube.position.y = 1.0;
      group.add(cube);
      break;
    }

    case 'wallCubeHalf': {
      const useOrganicBevel = isSandstone || effectiveEdgeWear > 0.005;
      const cubeGeo = useOrganicBevel
        ? createOrganicStoneBoxGeometry(
            1.0,
            1.0,
            1.0,
            sx * uniformScale,
            sy * uniformScale,
            sz * uniformScale,
            effectiveEdgeWear,
            blockSeed,
            isSandstone ? 0.055 : 0.025
          )
        : new THREE.BoxGeometry(1.0, 1.0, 1.0, 5, 5, 5);
      const cube = new THREE.Mesh(cubeGeo, mat);
      if (useOrganicBevel) cube.userData.noUvNormalize = true;
      cube.position.y = 0.5;
      group.add(cube);
      break;
    }

    case 'halfWall': {
      const useOrganicBevel = effectiveEdgeWear > 0.005;
      const bodyGeo = useOrganicBevel
        ? createOrganicStoneBoxGeometry(
            2.0,
            0.9,
            0.68,
            sx * uniformScale,
            sy * uniformScale,
            sz * uniformScale,
            effectiveEdgeWear,
            blockSeed,
            0.025
          )
        : new THREE.BoxGeometry(2.0, 0.9, 0.68, 6, 4, 3);
      const body = new THREE.Mesh(bodyGeo, mat);
      if (useOrganicBevel) body.userData.noUvNormalize = true;
      body.position.y = 0.45;
      const capGeo = useOrganicBevel
        ? createOrganicStoneBoxGeometry(
            2.04,
            0.12,
            0.76,
            sx * uniformScale,
            sy * uniformScale,
            sz * uniformScale,
            effectiveEdgeWear,
            blockSeed + 17,
            0.02
          )
        : new THREE.BoxGeometry(2.04, 0.12, 0.76, 6, 1, 2);
      const cap = new THREE.Mesh(capGeo, mat);
      if (useOrganicBevel) cap.userData.noUvNormalize = true;
      cap.position.y = 0.95;
      group.add(body, cap);
      break;
    }

    case 'pillar': {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.24, 0.88, 3, 2, 3), mat);
      plinth.position.y = 0.12;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.54, 10, 6), mat);
      shaft.position.y = 1.01;
      const capital = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 0.84, 3, 2, 3), mat);
      capital.position.y = 1.89;
      group.add(plinth, shaft, capital);
      break;
    }

    case 'floorTile': {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.24, 2.0, 6, 2, 6), mat);
      slab.position.y = 0.12;
      group.add(slab);
      break;
    }

    case 'stairsStraight': {
      const stepCount = 8;
      const totalRun = 2.0;
      const totalRise = 2.0;
      const stepDepth = totalRun / stepCount;
      const stepHeight = totalRise / stepCount;
      for (let i = 0; i < stepCount; i++) {
        const h = stepHeight * (i + 1);
        const zCenter = 1.0 - stepDepth * (i + 0.5);
        const tread = new THREE.Mesh(
          new THREE.BoxGeometry(1.96, h, stepDepth + 0.01, 5, Math.max(2, Math.ceil(h * 2)), 2),
          mat
        );
        tread.position.set(0, h * 0.5, zCenter);
        group.add(tread);
      }
      break;
    }

    case 'stairsSpiral': {
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.1, 10, 6), mat);
      column.position.y = 1.05;
      group.add(column);

      const stepCount = 10;
      const totalRise = 2.0;
      const totalTurn = Math.PI * 1.25;
      for (let i = 0; i < stepCount; i++) {
        const frac = (i + 1) / stepCount;
        const yaw = i * (totalTurn / stepCount);
        const h = 0.18;
        const yCenter = frac * totalRise - h * 0.5;
        const pivot = new THREE.Group();
        pivot.position.y = yCenter;
        pivot.rotation.y = yaw;
        const tread = new THREE.Mesh(new THREE.BoxGeometry(1.18, h, 0.44, 4, 2, 2), mat);
        tread.position.x = 0.72;
        pivot.add(tread);
        group.add(pivot);
      }
      break;
    }

    case 'archway': {
      const jambGeo = new THREE.BoxGeometry(0.42, 1.92, 0.7, 3, 6, 3);
      const jambL = new THREE.Mesh(jambGeo, mat);
      jambL.position.set(-0.79, 0.96, 0);
      const jambR = new THREE.Mesh(jambGeo, mat);
      jambR.position.set(0.79, 0.96, 0);
      group.add(jambL, jambR);

      if (config.archStyle === 'rectangular') {
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.46, 0.76, 6, 3, 3), mat);
        lintel.position.y = 2.15;
        group.add(lintel);
      } else {
        // 5-voussoir stone arch spanning x = -0.79 .. +0.79
        for (let i = 0; i < 5; i++) {
          const theta = Math.PI * 0.12 + (i / 4) * Math.PI * 0.76;
          const block = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.74, 3, 2, 3), mat);
          block.position.set(-Math.cos(theta) * 0.76, 1.72 + Math.sin(theta) * 0.62, 0);
          block.rotation.z = theta - Math.PI / 2;
          group.add(block);
        }
      }
      break;
    }

    case 'windowWall': {
      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.84, 0.56, 6, 3, 3), mat);
      sill.position.y = 0.42;
      const pierGeo = new THREE.BoxGeometry(0.52, 0.84, 0.56, 3, 4, 3);
      const pierL = new THREE.Mesh(pierGeo, mat);
      pierL.position.set(-0.74, 1.26, 0);
      const pierR = new THREE.Mesh(pierGeo, mat);
      pierR.position.set(0.74, 1.26, 0);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.34, 0.56, 6, 2, 3), mat);
      lintel.position.y = 1.85;
      const sillLedge = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.66, 4, 1, 2), mat);
      sillLedge.position.y = 0.86;
      group.add(sill, pierL, pierR, lintel, sillLedge);

      const wStyle = config.windowStyle ?? 'barred';
      if (wStyle === 'barred') {
        for (const bx of [-0.28, 0, 0.28]) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.84, 8), ironMat);
          bar.position.set(bx, 1.26, 0);
          group.add(bar);
        }
        const cross = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.05, 0.07), ironMat);
        cross.position.set(0, 1.26, 0);
        group.add(cross);
      } else if (wStyle === 'shuttered') {
        const shutterGeo = new THREE.BoxGeometry(0.46, 0.8, 0.06, 2, 3, 1);
        const sL = new THREE.Mesh(shutterGeo, trimWoodMat);
        sL.position.set(-0.46, 1.26, 0.32);
        sL.rotation.y = -0.95;
        const sR = new THREE.Mesh(shutterGeo, trimWoodMat);
        sR.position.set(0.46, 1.26, 0.32);
        sR.rotation.y = 0.95;
        group.add(sL, sR);
      } else if (wStyle === 'paned') {
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.055, 0.11, 4, 1, 1), trimWoodMat);
        topRail.position.set(0, 1.652, 0);
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.055, 0.11, 4, 1, 1), trimWoodMat);
        botRail.position.set(0, 0.908, 0);
        const stileL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.8, 0.11, 1, 3, 1), trimWoodMat);
        stileL.position.set(-0.452, 1.28, 0);
        const stileR = stileL.clone();
        stileR.position.x = 0.452;

        // 6-pane wooden muntin grid (2 vertical mullions + 1 horizontal transom)
        const mullionGeo = new THREE.BoxGeometry(0.036, 0.72, 0.075, 1, 3, 1);
        const mullionL = new THREE.Mesh(mullionGeo, trimWoodMat);
        mullionL.position.set(-0.155, 1.28, 0);
        const mullionR = new THREE.Mesh(mullionGeo, trimWoodMat);
        mullionR.position.set(0.155, 1.28, 0);
        const transom = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.036, 0.075, 4, 1, 1), trimWoodMat);
        transom.position.set(0, 1.28, 0);

        const glassMat = new THREE.MeshStandardMaterial({
          color: '#B7DDF2',
          transparent: true,
          opacity: 0.42,
          roughness: 0.12,
          metalness: 0.18,
          depthWrite: false,
        });
        const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.72, 0.024), glassMat);
        glassPane.position.set(0, 1.28, 0);
        glassPane.userData.noCastShadow = true;

        group.add(topRail, botRail, stileL, stileR, mullionL, mullionR, transom, glassPane);
      }
      break;
    }

    case 'trapdoor': {
      // Heavy frame rim around a recessed shadow pit + hinged leaf
      const rimMat = ironMat;
      const frameN = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.14, 0.18, 4, 1, 1), rimMat);
      frameN.position.set(0, 0.07, -0.74);
      const frameS = frameN.clone();
      frameS.position.z = 0.74;
      const frameW = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 1.32, 1, 1, 4), rimMat);
      frameW.position.set(-0.74, 0.07, 0);
      const frameE = frameW.clone();
      frameE.position.x = 0.74;

      const pit = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, 1.3),
        new THREE.MeshBasicMaterial({ color: '#090A0E' })
      );
      pit.rotation.x = -Math.PI / 2;
      pit.position.y = 0.02;

      const pivot = new THREE.Group();
      pivot.position.set(0, 0.12, -0.66);
      pivot.userData.trapdoorPivot = true;
      const hatch = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.08, 1.32, 4, 1, 4), mat);
      hatch.position.set(0, 0.0, 0.66);
      const strap1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 1.24), rimMat);
      strap1.position.set(-0.36, 0.01, 0.66);
      const strap2 = strap1.clone();
      strap2.position.x = 0.36;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.024, 6, 12), rimMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.07, 1.12);
      pivot.add(hatch, strap1, strap2, ring);

      group.add(frameN, frameS, frameW, frameE, pit, pivot);
      break;
    }

    case 'wallTorch': {
      const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 0.08, 2, 2, 1), ironMat);
      backplate.position.set(0, 1.25, -0.2);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.38), ironMat);
      arm.position.set(0, 1.22, -0.02);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.09, 0.12, 8), ironMat);
      collar.position.set(0, 1.28, 0.16);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.64, 8), trimWoodMat);
      stick.position.set(0, 1.36, 0.2);
      stick.rotation.x = 0.28;
      const flame = buildStylizedFireAssembly({
        variant: 'torch',
        width: 0.32,
        height: 0.46,
        glowRadius: 0.32,
        includeSideLicks: false,
      });
      flame.position.set(0, 1.62, 0.3);
      flame.userData.torchFlame = true;
      flame.userData.baseY = 1.62;
      group.add(backplate, arm, collar, stick, flame);
      group.userData.hasWallTorchLight = true;
      break;
    }

    case 'roofAFrame': {
      const rStyle = config.roofStyle ?? inferRoofStyleFromMaterial(config.material);
      const isRoofSkinMaterial =
        config.material === 'thatchedStraw' ||
        config.material === 'clayTile' ||
        config.material === 'woodShingle' ||
        config.material === 'weatheredSlats';
      const roofMat =
        !isRoofSkinMaterial && config.roofStyle
          ? createBuildingSurfaceMaterial(roofStyleToMaterial(config.roofStyle))
          : mat;
      const showTruss = config.roofMedievalTruss !== false;

      const peakY = 1.35;
      const eaveX = 1.18;
      const eaveY = -0.04;
      const pitchAngle = Math.atan2(peakY - eaveY, eaveX);
      const slopeLen = Math.hypot(eaveX, peakY - eaveY) + 0.1;
      const deckThick = rStyle === 'thatched' ? 0.2 : 0.14;

      const slopeGeo = new THREE.BoxGeometry(slopeLen, deckThick, 2.16, 6, 2, 6);
      const leftSlope = new THREE.Mesh(slopeGeo, roofMat);
      leftSlope.position.set(-eaveX * 0.5, (peakY + eaveY) * 0.5, 0);
      leftSlope.rotation.z = pitchAngle;
      const rightSlope = new THREE.Mesh(slopeGeo, roofMat);
      rightSlope.position.set(eaveX * 0.5, (peakY + eaveY) * 0.5, 0);
      rightSlope.rotation.z = -pitchAngle;
      group.add(leftSlope, rightSlope);

      if (rStyle === 'thatched') {
        const eaveRollGeo = new THREE.CylinderGeometry(0.11, 0.12, 2.18, 8, 6);
        eaveRollGeo.rotateX(Math.PI / 2);
        const rollL = new THREE.Mesh(eaveRollGeo, roofMat);
        rollL.position.set(-eaveX + 0.04, eaveY + 0.04, 0);
        const rollR = new THREE.Mesh(eaveRollGeo, roofMat);
        rollR.position.set(eaveX - 0.04, eaveY + 0.04, 0);
        const ridgeRollGeo = new THREE.CylinderGeometry(0.14, 0.14, 2.22, 8, 6);
        ridgeRollGeo.rotateX(Math.PI / 2);
        const ridgeRoll = new THREE.Mesh(ridgeRollGeo, roofMat);
        ridgeRoll.position.set(0, peakY + 0.06, 0);
        group.add(rollL, rollR, ridgeRoll);
      } else if (rStyle === 'tiled') {
        for (let i = 0; i < 6; i++) {
          const tz = -0.88 + i * 0.35;
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.36, 8, 2), roofMat);
          cap.rotation.x = Math.PI / 2;
          cap.position.set(0, peakY + 0.07, tz);
          group.add(cap);
        }
      } else if (rStyle === 'shingled') {
        for (let tier = 0; tier < 3; tier++) {
          const frac = 0.2 + tier * 0.3;
          const tierGeo = new THREE.BoxGeometry(0.46, 0.06, 2.16, 3, 1, 5);
          const tL = new THREE.Mesh(tierGeo, roofMat);
          tL.position.set(-eaveX * (1 - frac), eaveY + (peakY - eaveY) * frac + 0.07, 0);
          tL.rotation.z = pitchAngle;
          const tR = new THREE.Mesh(tierGeo, roofMat);
          tR.position.set(eaveX * (1 - frac), eaveY + (peakY - eaveY) * frac + 0.07, 0);
          tR.rotation.z = -pitchAngle;
          group.add(tL, tR);
        }
        const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 2.2, 2, 1, 6), trimWoodMat);
        ridgeCap.position.set(0, peakY + 0.07, 0);
        group.add(ridgeCap);
      } else {
        // weathered wood slats
        for (let sIdx = 0; sIdx < 4; sIdx++) {
          const frac = 0.16 + sIdx * 0.24;
          const slatGeo = new THREE.BoxGeometry(0.36, 0.055, 2.16, 3, 1, 5);
          const sL = new THREE.Mesh(slatGeo, roofMat);
          sL.position.set(-eaveX * (1 - frac), eaveY + (peakY - eaveY) * frac + 0.07, 0);
          sL.rotation.z = pitchAngle;
          const sR = new THREE.Mesh(slatGeo, roofMat);
          sR.position.set(eaveX * (1 - frac), eaveY + (peakY - eaveY) * frac + 0.07, 0);
          sR.rotation.z = -pitchAngle;
          group.add(sL, sR);
        }
        const ridgeBoard = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 2.24, 2, 1, 6), trimWoodMat);
        ridgeBoard.position.set(0, peakY + 0.06, 0);
        group.add(ridgeBoard);
      }

      if (showTruss) {
        // Medieval exposed timber framework: bargeboards, projecting ridge purlin, collar tie, king post & 45° knee braces
        const bargeGeo = new THREE.BoxGeometry(slopeLen + 0.04, 0.14, 0.11, 5, 2, 1);
        for (const bz of [-1.02, 1.02]) {
          const bargeL = new THREE.Mesh(bargeGeo, trimWoodMat);
          bargeL.position.set(-eaveX * 0.5, (peakY + eaveY) * 0.5 - 0.06, bz);
          bargeL.rotation.z = pitchAngle;
          const bargeR = new THREE.Mesh(bargeGeo, trimWoodMat);
          bargeR.position.set(eaveX * 0.5, (peakY + eaveY) * 0.5 - 0.06, bz);
          bargeR.rotation.z = -pitchAngle;
          const collar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.14, 0.12, 5, 2, 1), trimWoodMat);
          collar.position.set(0, 0.46, bz * 0.94);
          const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.8, 0.12, 2, 4, 1), trimWoodMat);
          kingPost.position.set(0, 0.88, bz * 0.94);
          const braceGeo = new THREE.BoxGeometry(0.58, 0.1, 0.1, 3, 1, 1);
          const braceL = new THREE.Mesh(braceGeo, trimWoodMat);
          braceL.position.set(-0.32, 0.72, bz * 0.94);
          braceL.rotation.z = Math.PI / 4;
          const braceR = new THREE.Mesh(braceGeo, trimWoodMat);
          braceR.position.set(0.32, 0.72, bz * 0.94);
          braceR.rotation.z = -Math.PI / 4;
          group.add(bargeL, bargeR, collar, kingPost, braceL, braceR);
        }
        const ridgePurlin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 2.48, 2, 2, 6), trimWoodMat);
        ridgePurlin.position.set(0, peakY - 0.1, 0);
        group.add(ridgePurlin);
      }
      break;
    }

    case 'roofSlope': {
      const rStyle = config.roofStyle ?? inferRoofStyleFromMaterial(config.material);
      const isRoofSkinMaterial =
        config.material === 'thatchedStraw' ||
        config.material === 'clayTile' ||
        config.material === 'woodShingle' ||
        config.material === 'weatheredSlats';
      const roofMat =
        !isRoofSkinMaterial && config.roofStyle
          ? createBuildingSurfaceMaterial(roofStyleToMaterial(config.roofStyle))
          : mat;

      const rise = 1.4;
      const run = 2.0;
      const pitchX = Math.atan2(rise, run);
      const slopeLen = Math.hypot(run, rise) + 0.24;
      const deckThick = rStyle === 'thatched' ? 0.2 : 0.14;

      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.04, deckThick, slopeLen, 6, 2, 6), roofMat);
      deck.position.set(0, rise * 0.5 - 0.02, 0.06);
      deck.rotation.x = pitchX;
      group.add(deck);

      if (rStyle === 'thatched') {
        const eaveRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.06, 8, 6), roofMat);
        eaveRoll.rotation.z = Math.PI / 2;
        eaveRoll.position.set(0, 0.02, 1.12);
        group.add(eaveRoll);
      } else if (rStyle === 'tiled') {
        for (let i = 0; i < 5; i++) {
          const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, slopeLen, 6, 4), roofMat);
          rib.rotation.x = Math.PI / 2 + pitchX;
          rib.position.set(-0.8 + i * 0.4, rise * 0.5 + 0.06, 0.06);
          group.add(rib);
        }
      } else if (rStyle === 'shingled' || rStyle === 'woodSlats') {
        const steps = rStyle === 'woodSlats' ? 5 : 4;
        for (let i = 0; i < steps; i++) {
          const frac = (i + 0.5) / steps;
          const zPos = 1.0 - frac * 2.0;
          const yPos = frac * rise + 0.07;
          const strip = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.055, 0.42, 6, 1, 2), roofMat);
          strip.position.set(0, yPos, zPos);
          strip.rotation.x = pitchX;
          group.add(strip);
        }
      }

      if (config.roofMedievalTruss !== false) {
        const rafterGeo = new THREE.BoxGeometry(0.13, 0.15, slopeLen, 2, 2, 6);
        for (const rx of [-0.84, 0, 0.84]) {
          const rafter = new THREE.Mesh(rafterGeo, trimWoodMat);
          rafter.position.set(rx, rise * 0.5 - 0.12, 0.06);
          rafter.rotation.x = pitchX;
          group.add(rafter);
        }
        const eaveFascia = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.14, 0.1, 6, 1, 1), trimWoodMat);
        eaveFascia.position.set(0, -0.02, 1.1);
        group.add(eaveFascia);
      }
      break;
    }

    case 'roofGable': {
      // Subdivided tapered box forming a watertight triangular gable wall compatible with wear & weathering
      const peakH = 1.35;
      const gableGeo = new THREE.BoxGeometry(2.0, peakH, 0.48, 8, 6, 3);
      const posAttr = gableGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const yNorm = THREE.MathUtils.clamp((vy + peakH * 0.5) / peakH, 0, 1);
        posAttr.setX(i, vx * (1 - yNorm * 0.985));
        posAttr.setY(i, vy + peakH * 0.5);
      }
      posAttr.needsUpdate = true;
      gableGeo.computeVertexNormals();
      const gableWall = new THREE.Mesh(gableGeo, mat);
      gableWall.userData.usePlanarMeterUV = true;
      group.add(gableWall);

      if (config.roofMedievalTruss !== false) {
        const rAngle = Math.atan2(peakH, 1.0);
        const rLen = Math.hypot(1.0, peakH) + 0.16;
        const rafterGeo = new THREE.BoxGeometry(rLen, 0.15, 0.56, 5, 2, 2);
        const rL = new THREE.Mesh(rafterGeo, trimWoodMat);
        rL.position.set(-0.5, peakH * 0.5, 0);
        rL.rotation.z = rAngle;
        const rR = new THREE.Mesh(rafterGeo, trimWoodMat);
        rR.position.set(0.5, peakH * 0.5, 0);
        rR.rotation.z = -rAngle;
        const tieBeam = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.16, 0.56, 6, 2, 2), trimWoodMat);
        tieBeam.position.set(0, 0.08, 0);
        const king = new THREE.Mesh(new THREE.BoxGeometry(0.14, peakH - 0.1, 0.54, 2, 4, 2), trimWoodMat);
        king.position.set(0, peakH * 0.5, 0);
        const strutGeo = new THREE.BoxGeometry(0.56, 0.11, 0.53, 3, 1, 2);
        const strutL = new THREE.Mesh(strutGeo, trimWoodMat);
        strutL.position.set(-0.28, 0.42, 0);
        strutL.rotation.z = Math.PI / 4;
        const strutR = new THREE.Mesh(strutGeo, trimWoodMat);
        strutR.position.set(0.28, 0.42, 0);
        strutR.rotation.z = -Math.PI / 4;
        group.add(rL, rR, tieBeam, king, strutL, strutR);
      }
      break;
    }

    case 'fence': {
      const fStyle: FenceStyleId = config.fenceStyle ?? 'rail';
      const postGeo = new THREE.BoxGeometry(0.18, 0.98, 0.18, 2, 5, 2);
      const postL = new THREE.Mesh(postGeo, mat);
      postL.position.set(-0.88, 0.49, 0);
      const postR = new THREE.Mesh(postGeo, mat);
      postR.position.set(0.88, 0.49, 0);
      const capGeo = new THREE.BoxGeometry(0.22, 0.07, 0.22, 2, 1, 2);
      const capL = new THREE.Mesh(capGeo, mat);
      capL.position.set(-0.88, 1.0, 0);
      const capR = new THREE.Mesh(capGeo, mat);
      capR.position.set(0.88, 1.0, 0);
      group.add(postL, postR, capL, capR);

      if (fStyle === 'picket') {
        for (const ry of [0.28, 0.72]) {
          const backRail = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.08, 0.06, 6, 1, 1), mat);
          backRail.position.set(0, ry, -0.02);
          group.add(backRail);
        }
        const picketOffsets = [-0.56, -0.28, 0, 0.28, 0.56];
        for (let i = 0; i < picketOffsets.length; i++) {
          const hVar = i % 2 === 0 ? 0.86 : 0.81;
          const picket = new THREE.Mesh(new THREE.BoxGeometry(0.19, hVar, 0.055, 2, 4, 1), mat);
          picket.position.set(picketOffsets[i], hVar * 0.5 + 0.05, 0.04);
          group.add(picket);
        }
      } else if (fStyle === 'medieval') {
        const botBeam = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.13, 0.14, 6, 2, 2), mat);
        botBeam.position.set(0, 0.14, 0);
        const topBeam = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.13, 0.14, 6, 2, 2), mat);
        topBeam.position.set(0, 0.86, 0);
        const xGeo = new THREE.BoxGeometry(1.76, 0.1, 0.09, 5, 1, 1);
        const braceA = new THREE.Mesh(xGeo, mat);
        braceA.position.set(0, 0.5, 0);
        braceA.rotation.z = 0.41;
        const braceB = new THREE.Mesh(xGeo, mat);
        braceB.position.set(0, 0.5, 0);
        braceB.rotation.z = -0.41;
        const midPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 0.14, 2, 4, 2), mat);
        midPost.position.set(0, 0.46, 0);
        group.add(botBeam, topBeam, braceA, braceB, midPost);
      } else {
        // split-rail fence
        for (const ry of [0.34, 0.72]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.11, 0.09, 6, 2, 1), mat);
          rail.position.set(0, ry, 0);
          group.add(rail);
        }
      }
      break;
    }

    case 'porchSteps': {
      // 3 wide welcoming front-door steps (2m wide × 1.12m deep × 0.56m rise)
      const stepCount = 3;
      const totalDepth = 1.12;
      const totalRise = 0.56;
      const stepD = totalDepth / stepCount;
      const stepH = totalRise / stepCount;
      for (let i = 0; i < stepCount; i++) {
        const h = stepH * (i + 1);
        const zCenter = totalDepth * 0.5 - stepD * (i + 0.5);
        const tread = new THREE.Mesh(
          new THREE.BoxGeometry(1.86, h, stepD + 0.02, 6, 2, 2),
          mat
        );
        tread.position.set(0, h * 0.5, zCenter);
        group.add(tread);
      }
      // Subtle side cheek stringers
      const stringerGeo = new THREE.BoxGeometry(0.12, 0.58, totalDepth + 0.04, 2, 3, 4);
      const strL = new THREE.Mesh(stringerGeo, mat);
      strL.position.set(-0.96, 0.29, 0);
      const strR = new THREE.Mesh(stringerGeo, mat);
      strR.position.set(0.96, 0.29, 0);
      group.add(strL, strR);
      break;
    }

    case 'beamLarge':
    case 'beamSmall':
    case 'plankTrim': {
      const orient: BeamOrientation = config.beamOrientation ?? 'horizontal';
      const isLarge = config.shape === 'beamLarge';
      const isPlank = config.shape === 'plankTrim';
      const length = config.shape === 'beamSmall' ? 1.0 : 2.0;
      const crossH = isLarge ? 0.26 : isPlank ? 0.1 : 0.16;
      const crossD = isLarge ? 0.26 : isPlank ? 0.38 : 0.16;
      const beamLen =
        orient === 'diag45' || orient === 'diagNeg45'
          ? isLarge
            ? 2.4
            : isPlank
            ? 2.2
            : 1.32
          : length;

      const beamMesh = new THREE.Mesh(
        new THREE.BoxGeometry(beamLen, crossH, crossD, 8, 3, 3),
        mat
      );
      if (orient === 'vertical') {
        beamMesh.rotation.z = Math.PI / 2;
        beamMesh.position.set(0, beamLen * 0.5, 0);
      } else if (orient === 'diag45') {
        beamMesh.rotation.z = Math.PI / 4;
        beamMesh.position.set(0, beamLen * 0.36, 0);
      } else if (orient === 'diagNeg45') {
        beamMesh.rotation.z = -Math.PI / 4;
        beamMesh.position.set(0, beamLen * 0.36, 0);
      } else {
        beamMesh.position.set(0, crossH * 0.5, 0);
      }
      group.add(beamMesh);
      break;
    }
  }

  normalizeWorldSpaceUVs(group, sx * uniformScale, sy * uniformScale, sz * uniformScale);

  if (sx !== 1 || sy !== 1 || sz !== 1) {
    group.scale.set(sx, sy, sz);
  }

  enableShadows(group);
  return group;
}

function buildDoorLeafContent(
  leafStyle: DoorConfig['leafStyle'],
  slotStyle: DoorConfig['slotStyle'],
  width: number,
  height: number,
  woodMat: THREE.MeshStandardMaterial,
  ironMat: THREE.MeshStandardMaterial
): THREE.Group {
  const leaf = new THREE.Group();
  const isOpenGrille = leafStyle === 'ironBars' || leafStyle === 'jailCage';

  if (isOpenGrille) {
    const railMat = ironMat;
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.09, 0.1, 3, 1, 1), railMat);
    topRail.position.y = height - 0.045;
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.09, 0.1, 3, 1, 1), railMat);
    botRail.position.y = 0.045;
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, 0.09, 3, 1, 1), railMat);
    midRail.position.y = height * 0.5;
    const stileL = new THREE.Mesh(new THREE.BoxGeometry(0.08, height, 0.1, 1, 4, 1), railMat);
    stileL.position.set(-width * 0.5 + 0.04, height * 0.5, 0);
    const stileR = stileL.clone();
    stileR.position.x = width * 0.5 - 0.04;
    leaf.add(topRail, botRail, midRail, stileL, stileR);

    const barCount = leafStyle === 'jailCage' ? Math.max(4, Math.round(width * 6.2)) : Math.max(3, Math.round(width * 4.2));
    for (let i = 1; i < barCount; i++) {
      const bx = -width * 0.5 + (i / barCount) * width;
      const bar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.026, 0.026, height - 0.08, 8),
        railMat
      );
      bar.position.set(bx, height * 0.5, 0);
      leaf.add(bar);
    }

    if (leafStyle === 'jailCage') {
      for (const hy of [height * 0.26, height * 0.74]) {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(width, 0.055, 0.075, 3, 1, 1), railMat);
        cross.position.y = hy;
        leaf.add(cross);
      }
      const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.14), railMat);
      lockPlate.position.set(width * 0.25, height * 0.48, 0);
      leaf.add(lockPlate);
    }
    return leaf;
  }

  const isRusticWood = leafStyle === 'rusticWood';
  const baseMat = leafStyle === 'solidMetal' ? ironMat : woodMat;
  const trimMat = isRusticWood ? createDarkWoodMaterial() : ironMat;
  const thickness = 0.14;

  if (slotStyle === 'none') {
    if (isRusticWood) {
      const planks = width < 0.8 ? 3 : 4;
      const pw = width / planks;
      for (let i = 0; i < planks; i++) {
        const px = -width * 0.5 + pw * (i + 0.5);
        const depthJitter = i % 2 === 0 ? 0.008 : -0.004;
        const plank = new THREE.Mesh(
          new THREE.BoxGeometry(pw - 0.012, height, thickness + depthJitter, 2, 6, 2),
          baseMat
        );
        plank.position.set(px, height * 0.5, 0);
        leaf.add(plank);
      }
    } else {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(width, height, thickness, 4, 6, 2), baseMat);
      slab.position.y = height * 0.5;
      leaf.add(slab);
    }
  } else {
    // Build solid door around an actual see-through cutout at eye height
    const slitH = slotStyle === 'peepSlot' ? 0.14 : 0.44;
    const slitW = Math.min(width * 0.58, slotStyle === 'peepSlot' ? 0.42 : 0.46);
    const slitY = slotStyle === 'peepSlot' ? 1.48 : 1.42;
    const botH = slitY - slitH * 0.5;
    const topH = Math.max(0.15, height - (slitY + slitH * 0.5));
    const sideW = Math.max(0.06, (width - slitW) * 0.5);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(width, botH, thickness, 4, 4, 2), baseMat);
    lower.position.y = botH * 0.5;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(width, topH, thickness, 4, 2, 2), baseMat);
    upper.position.y = height - topH * 0.5;
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(sideW, slitH, thickness, 2, 2, 1), baseMat);
    sideL.position.set(-width * 0.5 + sideW * 0.5, slitY, 0);
    const sideR = sideL.clone();
    sideR.position.x = width * 0.5 - sideW * 0.5;
    leaf.add(lower, upper, sideL, sideR);

    // Frame & iron grille inside the cutout
    const rimTop = new THREE.Mesh(new THREE.BoxGeometry(slitW + 0.06, 0.04, thickness + 0.03), trimMat);
    rimTop.position.set(0, slitY + slitH * 0.5, 0);
    const rimBot = rimTop.clone();
    rimBot.position.y = slitY - slitH * 0.5;
    leaf.add(rimTop, rimBot);

    const bars = slotStyle === 'peepSlot' ? 2 : 3;
    for (let i = 1; i <= bars; i++) {
      const bx = -slitW * 0.5 + (i / (bars + 1)) * slitW;
      const grilleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, slitH, 6), ironMat);
      grilleBar.position.set(bx, slitY, 0);
      leaf.add(grilleBar);
    }
  }

  if (isRusticWood) {
    // Rustic wooden Z-brace battens & wrought-iron hinge straps
    for (const by of [0.34, height - 0.3]) {
      const batten = new THREE.Mesh(new THREE.BoxGeometry(width - 0.04, 0.12, thickness + 0.045, 4, 1, 1), trimMat);
      batten.position.y = by;
      leaf.add(batten);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(width * 0.45, 0.055, thickness + 0.055, 3, 1, 1), ironMat);
      strap.position.set(-width * 0.24, by, 0);
      leaf.add(strap);
    }
    if (slotStyle === 'none') {
      const diagLen = Math.hypot(width * 0.72, height - 0.74);
      const diag = new THREE.Mesh(new THREE.BoxGeometry(0.11, diagLen, thickness + 0.035, 1, 4, 1), trimMat);
      diag.position.set(0, height * 0.5, 0);
      diag.rotation.z = -Math.atan2(width * 0.72, height - 0.74);
      leaf.add(diag);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 6, 12), ironMat);
    ring.position.set(width * 0.32, 0.94, thickness * 0.65);
    leaf.add(ring);
  } else {
    // Iron reinforcing bands & handle ring
    for (const by of [0.42, height - 0.34]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(width + 0.01, 0.09, thickness + 0.03, 4, 1, 1), trimMat);
      band.position.y = by;
      leaf.add(band);
    }
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.08, 0.02, 6, 12),
      new THREE.MeshStandardMaterial({ color: '#D4A838', roughness: 0.32, metalness: 0.85 })
    );
    ring.position.set(width * 0.32, 0.94, thickness * 0.6);
    leaf.add(ring);
  }

  return leaf;
}

export interface DoorAnimationControl {
  openMode: DoorConfig['openMode'];
  pivotLeft?: THREE.Group;
  pivotRight?: THREE.Group;
  slidingLeaf?: THREE.Group;
  openProgress: number;
  maxSwingRad?: number;
}

/**
 * Builds a modular doorway with rectangular/arched masonry frame, selectable leaf style
 * (wood plank, metal, iron bars, jail cage), window/peep slot, and animated hinge/split/slide pivots.
 */
export function buildModularDoorMesh(doorConfig: DoorConfig, entityScale = 1): THREE.Group {
  const group = new THREE.Group();
  const frameMat = createBuildingSurfaceMaterial(doorConfig.frameMaterial ?? 'hewnStone');
  const woodMat = createDarkWoodMaterial();
  const ironMat = createIronHardwareMaterial();

  // Frame jambs (outer width ~2.0m, inner clear doorway 1.28m wide × 2.02m tall)
  const jambGeo = new THREE.BoxGeometry(0.36, 2.06, 0.56, 3, 6, 3);
  const jambL = new THREE.Mesh(jambGeo, frameMat);
  jambL.position.set(-0.82, 1.03, 0);
  const jambR = new THREE.Mesh(jambGeo, frameMat);
  jambR.position.set(0.82, 1.03, 0);
  group.add(jambL, jambR);

  if (doorConfig.frameShape === 'arched') {
    for (let i = 0; i < 5; i++) {
      const theta = Math.PI * 0.14 + (i / 4) * Math.PI * 0.72;
      const block = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.6, 3, 2, 2), frameMat);
      block.position.set(-Math.cos(theta) * 0.78, 1.82 + Math.sin(theta) * 0.52, 0);
      block.rotation.z = theta - Math.PI / 2;
      group.add(block);
    }
  } else {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.38, 0.6, 6, 2, 2), frameMat);
    lintel.position.y = 2.22;
    group.add(lintel);
  }

  const clearW = 1.28;
  const clearH = 2.02;
  const control: DoorAnimationControl = {
    openMode: doorConfig.openMode,
    openProgress: 0,
  };

  if (doorConfig.openMode === 'doubleSplit') {
    const halfW = clearW * 0.5 - 0.01;
    const pivotL = new THREE.Group();
    pivotL.position.set(-clearW * 0.5, 0, 0);
    const leafL = buildDoorLeafContent(doorConfig.leafStyle, doorConfig.slotStyle, halfW, clearH, woodMat, ironMat);
    leafL.position.x = halfW * 0.5;
    pivotL.add(leafL);

    const pivotR = new THREE.Group();
    pivotR.position.set(clearW * 0.5, 0, 0);
    const leafR = buildDoorLeafContent(doorConfig.leafStyle, doorConfig.slotStyle, halfW, clearH, woodMat, ironMat);
    leafR.position.x = -halfW * 0.5;
    leafR.scale.x = -1;
    pivotR.add(leafR);

    group.add(pivotL, pivotR);
    control.pivotLeft = pivotL;
    control.pivotRight = pivotR;
  } else if (doorConfig.openMode === 'sliding') {
    const slideGroup = new THREE.Group();
    const leaf = buildDoorLeafContent(doorConfig.leafStyle, doorConfig.slotStyle, clearW, clearH, woodMat, ironMat);
    slideGroup.add(leaf);
    group.add(slideGroup);
    control.slidingLeaf = slideGroup;
  } else {
    const pivotL = new THREE.Group();
    pivotL.position.set(-clearW * 0.5, 0, 0);
    const leaf = buildDoorLeafContent(doorConfig.leafStyle, doorConfig.slotStyle, clearW, clearH, woodMat, ironMat);
    leaf.position.x = clearW * 0.5;
    pivotL.add(leaf);
    group.add(pivotL);
    control.pivotLeft = pivotL;
  }

  if (doorConfig.requiresKey) {
    const lock = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.22, 0.22),
      new THREE.MeshStandardMaterial({ color: '#F2C230', metalness: 0.85, roughness: 0.25 })
    );
    lock.position.set(doorConfig.openMode === 'doubleSplit' ? 0 : 0.42, 0.96, 0.04);
    (control.pivotLeft ?? control.slidingLeaf ?? group).add(lock);
  }

  const uniformScale = THREE.MathUtils.clamp(entityScale, 0.25, 8);
  normalizeWorldSpaceUVs(group, uniformScale, uniformScale, uniformScale);

  group.userData.doorControl = control;
  enableShadows(group);
  return group;
}

export function applyDoorOpenAnimation(root: THREE.Object3D, isOpen: boolean, dt: number): void {
  const control = root.userData?.doorControl as DoorAnimationControl | undefined;
  if (control) {
    const target = isOpen ? 1 : 0;
    const speed = Math.min(1, dt * 8.5);
    control.openProgress += (target - control.openProgress) * speed;
    const p = control.openProgress;
    const swingRad = control.maxSwingRad ?? Math.PI * 0.52;
    if (control.openMode === 'sliding' && control.slidingLeaf) {
      control.slidingLeaf.position.y = p * 2.02;
    } else if (control.openMode === 'doubleSplit') {
      if (control.pivotLeft) control.pivotLeft.rotation.y = -p * swingRad;
      if (control.pivotRight) control.pivotRight.rotation.y = p * swingRad;
    } else if (control.pivotLeft) {
      control.pivotLeft.rotation.y = -p * swingRad;
    }
    return;
  }

  // Fallback for legacy wooden castle doors + trapdoors
  root.traverse((child) => {
    if (child.userData?.doorLeaf) {
      child.visible = !isOpen;
    }
    if (child.userData?.trapdoorPivot) {
      const targetRot = isOpen ? -Math.PI * 0.48 : 0;
      child.rotation.x += (targetRot - child.rotation.x) * Math.min(1, dt * 9);
    }
  });
}

export function getBuildingShapeStackHeight(shape: BuildingShapeId): number {
  return BUILDING_SHAPES.find((s) => s.id === shape)?.stackHeight ?? 2.0;
}

/**
 * Computes exact walkable floor height across modular floor tiles, wall cube tops,
 * straight stairs, spiral stairs, and closed trapdoors using a step-up ceiling guard
 * so multi-story interiors allow walking underneath upper floors without snapping up!
 */
export function sampleBuildingSurfaceY(
  ent: LevelEntity,
  wx: number,
  wz: number,
  baseY: number,
  actorX: number,
  actorZ: number,
  actorY: number,
  isOpened = false
): number | null {
  const bb = ent.buildingBlock;
  if (!bb) return null;
  const s = Math.max(0.25, ent.scale ?? 1);
  const bx = s * THREE.MathUtils.clamp(bb.scaleX ?? 1, 0.1, 8);
  const by = s * THREE.MathUtils.clamp(bb.scaleY ?? 1, 0.1, 8);
  const bz = s * THREE.MathUtils.clamp(bb.scaleZ ?? 1, 0.1, 8);
  const yaw = ((ent.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const dx = actorX - wx;
  const dz = actorZ - wz;
  // Rotate world delta into entity local space (inverse Y rotation)
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const maxStepUp = 0.78;

  switch (bb.shape) {
    case 'floorTile': {
      const halfX = 1.04 * bx;
      const halfZ = 1.04 * bz;
      if (Math.abs(lx) <= halfX && Math.abs(lz) <= halfZ) {
        const topY = baseY + 0.24 * by;
        if (topY <= actorY + maxStepUp) return topY;
      }
      return null;
    }
    case 'wallCube': {
      const halfX = 1.0 * bx;
      const halfZ = 1.0 * bz;
      if (Math.abs(lx) <= halfX && Math.abs(lz) <= halfZ) {
        const topY = baseY + 2.0 * by;
        if (topY <= actorY + maxStepUp) return topY;
      }
      return null;
    }
    case 'wallCubeHalf': {
      const halfX = 0.5 * bx;
      const halfZ = 0.5 * bz;
      if (Math.abs(lx) <= halfX && Math.abs(lz) <= halfZ) {
        const topY = baseY + 1.0 * by;
        if (topY <= actorY + maxStepUp) return topY;
      }
      return null;
    }
    case 'halfWall': {
      if (Math.abs(lx) <= 1.02 * bx && Math.abs(lz) <= 0.38 * bz) {
        const topY = baseY + 1.01 * by;
        if (topY <= actorY + maxStepUp) return topY;
      }
      return null;
    }
    case 'trapdoor': {
      if (isOpened) return null;
      const halfX = 0.82 * bx;
      const halfZ = 0.82 * bz;
      if (Math.abs(lx) <= halfX && Math.abs(lz) <= halfZ) {
        const topY = baseY + 0.16 * by;
        if (topY <= actorY + maxStepUp) return topY;
      }
      return null;
    }
    case 'stairsStraight': {
      const halfW = 1.04 * bx;
      const halfD = 1.08 * bz;
      if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfD) {
        // Front bottom at lz = +1.0*bz, top step at lz = -1.0*bz
        const t = THREE.MathUtils.clamp((1.0 * bz - lz) / Math.max(0.01, 2.0 * bz), 0, 1);
        const stairY = baseY + (0.12 + t * 1.9) * by;
        if (stairY <= actorY + 0.95) return stairY;
      }
      return null;
    }
    case 'stairsSpiral': {
      const rScale = Math.max(bx, bz);
      const r = Math.hypot(lx, lz);
      if (r >= 0.22 * rScale && r <= 1.38 * rScale) {
        // Steps start at angle 0 (+X) and wind 225° counter-clockwise
        let ang = Math.atan2(-lz, lx);
        if (ang < -0.35) ang += Math.PI * 2;
        const maxTurn = Math.PI * 1.25;
        if (ang >= -0.35 && ang <= maxTurn + 0.35) {
          const t = THREE.MathUtils.clamp(ang / maxTurn, 0, 1);
          const stairY = baseY + (0.14 + t * 1.88) * by;
          if (stairY <= actorY + 0.95) return stairY;
        }
      }
      return null;
    }
    case 'porchSteps': {
      const halfW = 1.02 * bx;
      const halfD = 0.62 * bz;
      if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfD) {
        const t = THREE.MathUtils.clamp((0.56 * bz - lz) / Math.max(0.01, 1.12 * bz), 0, 1);
        const stepY = baseY + (0.14 + t * 0.42) * by;
        if (stepY <= actorY + maxStepUp) return stepY;
      }
      return null;
    }
    case 'roofAFrame': {
      if (Math.abs(lx) <= 1.18 * bx && Math.abs(lz) <= 1.08 * bz) {
        const t = 1 - THREE.MathUtils.clamp(Math.abs(lx) / Math.max(0.01, 1.18 * bx), 0, 1);
        const roofY = baseY + (0.04 + t * 1.38) * by;
        if (roofY <= actorY + maxStepUp) return roofY;
      }
      return null;
    }
    case 'roofSlope': {
      if (Math.abs(lx) <= 1.04 * bx && Math.abs(lz) <= 1.1 * bz) {
        const t = THREE.MathUtils.clamp((1.0 * bz - lz) / Math.max(0.01, 2.0 * bz), 0, 1);
        const roofY = baseY + (0.05 + t * 1.4) * by;
        if (roofY <= actorY + maxStepUp) return roofY;
      }
      return null;
    }
    case 'beamLarge':
    case 'plankTrim': {
      if ((bb.beamOrientation ?? 'horizontal') === 'horizontal') {
        const halfD = (bb.shape === 'plankTrim' ? 0.22 : 0.16) * bz;
        const hTop = (bb.shape === 'plankTrim' ? 0.1 : 0.26) * by;
        if (Math.abs(lx) <= 1.02 * bx && Math.abs(lz) <= halfD) {
          const topY = baseY + hTop;
          if (topY <= actorY + maxStepUp) return topY;
        }
      }
      return null;
    }
    default:
      return null;
  }
}

interface CachedMaterialPixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const materialPixelBufferCache = new Map<string, CachedMaterialPixelBuffer>();

/**
 * Samples normalized 0..1 surface height/luminance from a building material's procedural bump/diffuse map.
 * Caches pixel arrays once per materialId for O(1) crevice-detection queries during brush strokes.
 */
export function sampleMaterialBumpLuminance(
  materialId: BuildingMaterialId,
  u: number,
  v: number
): number {
  let buf = materialPixelBufferCache.get(materialId);
  if (!buf) {
    const pair = getMaterialTexturePair(materialId);
    const srcImg = (pair.bump?.image ?? pair.map?.image) as
      | HTMLCanvasElement
      | HTMLImageElement
      | undefined;
    if (!srcImg) return 0.5;
    const w = srcImg instanceof HTMLCanvasElement ? srcImg.width : srcImg.naturalWidth || 256;
    const h = srcImg instanceof HTMLCanvasElement ? srcImg.height : srcImg.naturalHeight || 256;
    if (w <= 0 || h <= 0) return 0.5;
    let ctx: CanvasRenderingContext2D | null = null;
    if (srcImg instanceof HTMLCanvasElement) {
      ctx = srcImg.getContext('2d');
    } else if (typeof document !== 'undefined') {
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      ctx = tmp.getContext('2d');
      ctx?.drawImage(srcImg, 0, 0, w, h);
    }
    if (!ctx) return 0.5;
    const imgData = ctx.getImageData(0, 0, w, h);
    buf = { width: w, height: h, data: imgData.data };
    materialPixelBufferCache.set(materialId, buf);
  }

  const fu = ((u % 1) + 1) % 1;
  const fv = ((v % 1) + 1) % 1;
  const px = Math.min(buf.width - 1, Math.floor(fu * buf.width));
  const py = Math.min(buf.height - 1, Math.floor(fv * buf.height));
  const idx = (py * buf.width + px) * 4;
  return (buf.data[idx] * 0.299 + buf.data[idx + 1] * 0.587 + buf.data[idx + 2] * 0.114) / 255;
}

/**
 * Evaluates how strongly a world (X, Z) point on village cobblestone roads sits inside a mortar
 * crack/crevice between cobbles (0 = center of cobblestone, 1 = deep mortar seam).
 * Matches both waterAndMaterials world cobble tiling (0.16 * 1.35) and procedural 6x6 staggered cobbles.
 */
export function sampleCobbleRoadCreviceFactor(worldX: number, worldZ: number): number {
  const uvScale = 0.16 * 1.35;
  const u = ((worldX * uvScale) % 1 + 1) % 1;
  const v = ((worldZ * uvScale) % 1 + 1) % 1;

  // 1. Sample procedural river-cobble bump map luminance
  const texLum = sampleMaterialBumpLuminance('randomCobble', u, v);
  const texCrevice = THREE.MathUtils.clamp((0.56 - texLum) / 0.28, 0, 1);

  // 2. Analytic staggered 6x6 cobble mortar field matching proceduralTextures createCobbleTexture
  const gridX = u * 6;
  const gridY = v * 6;
  const row = Math.floor(gridY);
  const stagger = (row % 2) * 0.5;
  const cellX = ((gridX + stagger) % 1 + 1) % 1;
  const cellY = gridY - row;
  const dx = (cellX - 0.5) * 2.0;
  const dy = (cellY - 0.5) * 2.18;
  const radial = Math.hypot(dx, dy);
  const geomCrevice = THREE.MathUtils.clamp((radial - 0.68) / 0.26, 0, 1);

  return Math.max(texCrevice, geomCrevice);
}

