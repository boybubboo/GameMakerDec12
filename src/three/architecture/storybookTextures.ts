import * as THREE from 'three';
import { isIOSDevice } from '../rendering/webglUtils';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface StorybookTexturePack {
  plasterMap: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  timberMap: THREE.CanvasTexture;
  timberBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  roofMap: THREE.CanvasTexture;
}

let cachedPack: StorybookTexturePack | null = null;

function finalizeColorTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = isIOSDevice() ? 2 : 4;
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = isIOSDevice() ? 2 : 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates hand-painted storybook lime plaster with:
 * - Soft chalky painterly brushstroke variation (no harsh lines or noisy photorealism)
 * - Soft vertical weathering gradient (cooler/mossy olive-taupe at base -> sun-warmed cream near eaves)
 * - Peeled plaster patches revealing warm hand-painted brick & sandstone underneath
 */
function createStorybookPlasterTextures(size: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rand = mulberry32(314159);

  // Soft vertical atmospheric weathering gradient (sunlit warm cream top -> cool damp mossy-ochre bottom)
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, '#F7EFE0');
  grad.addColorStop(0.38, '#EFE3CC');
  grad.addColorStop(0.76, '#E2D2B6');
  grad.addColorStop(1.0, '#BFB79A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#9C9C9C';
  bCtx.fillRect(0, 0, size, size);

  // Low-frequency chalky painterly brushstroke washes
  const washCount = size >= 512 ? 190 : 110;
  for (let i = 0; i < washCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = (0.045 + rand() * 0.11) * size;
    const ry = (0.025 + rand() * 0.065) * size;
    const ang = (rand() - 0.5) * 0.7;
    const vNorm = y / size;

    let fill: string;
    if (vNorm > 0.74 && rand() < 0.55) {
      // Soft mossy dampness near stone plinth
      fill = `rgba(${124 + Math.round(rand() * 24)}, ${146 + Math.round(rand() * 24)}, ${98 + Math.round(rand() * 20)}, ${(0.09 + rand() * 0.1).toFixed(3)})`;
    } else if (rand() < 0.52) {
      // Warm ochre / honey chalk stroke
      fill = `rgba(${222 + Math.round(rand() * 24)}, ${196 + Math.round(rand() * 22)}, ${154 + Math.round(rand() * 22)}, ${(0.1 + rand() * 0.12).toFixed(3)})`;
    } else {
      // Sun-bleached cream highlight
      fill = `rgba(255, 250, 238, ${(0.08 + rand() * 0.12).toFixed(3)})`;
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    bCtx.save();
    bCtx.translate(x, y);
    bCtx.rotate(ang);
    bCtx.fillStyle = rand() < 0.5 ? 'rgba(195,195,195,0.14)' : 'rgba(115,115,115,0.14)';
    bCtx.beginPath();
    bCtx.ellipse(0, 0, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();
  }

  // Authentic peeled plaster patches revealing warm underlying brick / rough stone (reference image detail!)
  const patchCount = 5;
  for (let p = 0; p < patchCount; p++) {
    const cx = (0.14 + rand() * 0.72) * size;
    const cy = (0.2 + rand() * 0.65) * size;
    const prx = (0.055 + rand() * 0.055) * size;
    const pry = (0.045 + rand() * 0.05) * size;

    // Build organic multi-lobe peeled silhouette
    const lobes = 9;
    const pts: Array<[number, number]> = [];
    for (let k = 0; k < lobes; k++) {
      const a = (k / lobes) * Math.PI * 2;
      const jitter = 0.72 + rand() * 0.52;
      pts.push([cx + Math.cos(a) * prx * jitter, cy + Math.sin(a) * pry * jitter]);
    }

    const tracePatch = (c: CanvasRenderingContext2D, ox = 0, oy = 0) => {
      c.beginPath();
      for (let k = 0; k < pts.length; k++) {
        const [x0, y0] = pts[k];
        const [x1, y1] = pts[(k + 1) % pts.length];
        const mx = (x0 + x1) * 0.5 + ox;
        const my = (y0 + y1) * 0.5 + oy;
        if (k === 0) c.moveTo(mx, my);
        else c.quadraticCurveTo(x0 + ox, y0 + oy, mx, my);
      }
      c.closePath();
    };

    // Subtle sunlit plaster lip rim underneath the peel
    ctx.save();
    tracePatch(ctx, 1.5, 2.2);
    ctx.fillStyle = 'rgba(255, 248, 232, 0.45)';
    ctx.fill();

    // Inner recessed masonry cavity
    tracePatch(ctx, 0, 0);
    ctx.clip();

    // Mortar base
    ctx.fillStyle = '#B8A68C';
    ctx.fillRect(cx - prx * 1.6, cy - pry * 1.6, prx * 3.2, pry * 3.2);

    // Individual warm hand-painted bricks / ochre stones inside the peeled patch
    const brickH = Math.max(8, size * 0.032);
    const brickW = brickH * 2.05;
    const startY = cy - pry * 1.5;
    const endY = cy + pry * 1.5;
    let rowIdx = 0;
    for (let by = startY; by < endY; by += brickH + 2) {
      const stagger = (rowIdx % 2) * (brickW * 0.5);
      for (let bx = cx - prx * 1.6 - stagger; bx < cx + prx * 1.6; bx += brickW + 2) {
        const tone = rand();
        ctx.fillStyle =
          tone < 0.35
            ? '#BC7F56'
            : tone < 0.7
              ? '#A97855'
              : '#9C8A74';
        ctx.beginPath();
        ctx.roundRect(bx, by, brickW - 1, brickH - 1, 2.5);
        ctx.fill();
      }
      rowIdx++;
    }

    // Soft cast shadow along upper peeled plaster edge
    tracePatch(ctx, 0, 0);
    ctx.lineWidth = Math.max(2.5, size * 0.01);
    ctx.strokeStyle = 'rgba(104, 82, 60, 0.34)';
    ctx.stroke();
    ctx.restore();

    // Depress peeled patch in bump map so directional sunlight catches the plaster rim
    bCtx.save();
    tracePatch(bCtx, 0, 0);
    bCtx.fillStyle = '#484848';
    bCtx.fill();
    bCtx.lineWidth = Math.max(2, size * 0.009);
    bCtx.strokeStyle = '#DCDCDC';
    bCtx.stroke();
    bCtx.restore();
  }

  return {
    map: finalizeColorTex(canvas, 1, 1),
    bump: finalizeDataTex(bCanvas, 1, 1),
  };
}

/**
 * Generates warm, friendly, high-value painterly timber grain (light neutral-warm base
 * so multiplying with caramel/chestnut material color & vertex AO keeps beams sunlit and readable!).
 */
function createStorybookTimberTextures(size: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rand = mulberry32(271828);

  // High-value warm parchment-wood base (avoids double-darkening when multiplied by timberMat color)
  ctx.fillStyle = '#EDE2D2';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#868686';
  bCtx.fillRect(0, 0, size, size);

  // Soft painterly wood grain bands running lengthwise
  const bandCount = size >= 512 ? 78 : 48;
  for (let i = 0; i < bandCount; i++) {
    const x0 = rand() * size;
    const width = (0.008 + rand() * 0.022) * size;
    const isDark = rand() < 0.56;
    ctx.strokeStyle = isDark
      ? `rgba(116, 84, 58, ${(0.18 + rand() * 0.22).toFixed(2)})`
      : `rgba(255, 248, 234, ${(0.18 + rand() * 0.22).toFixed(2)})`;
    ctx.lineWidth = width;
    bCtx.strokeStyle = isDark
      ? `rgba(48, 48, 48, ${(0.28 + rand() * 0.28).toFixed(2)})`
      : `rgba(215, 215, 215, ${(0.22 + rand() * 0.24).toFixed(2)})`;
    bCtx.lineWidth = width;

    ctx.beginPath();
    bCtx.beginPath();
    const sway = (rand() - 0.5) * size * 0.04;
    for (let s = 0; s <= 10; s++) {
      const y = (s / 10) * size;
      const x = x0 + Math.sin((s / 10) * Math.PI * 2 + i) * sway;
      if (s === 0) {
        ctx.moveTo(x, y);
        bCtx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
        bCtx.lineTo(x, y);
      }
    }
    ctx.stroke();
    bCtx.stroke();
  }

  // Friendly stylized wood knots & subtle chisel bevel highlights
  for (let k = 0; k < 10; k++) {
    const kx = rand() * size;
    const ky = rand() * size;
    const kr = (0.015 + rand() * 0.024) * size;
    ctx.strokeStyle = 'rgba(112, 78, 52, 0.26)';
    ctx.lineWidth = Math.max(1.5, size * 0.006);
    ctx.beginPath();
    ctx.ellipse(kx, ky, kr * 0.55, kr * 1.65, (rand() - 0.5) * 0.25, 0, Math.PI * 2);
    ctx.stroke();
  }

  return {
    map: finalizeColorTex(canvas, 1, 1),
    bump: finalizeDataTex(bCanvas, 1, 1),
  };
}

/**
 * Generates chunky hand-painted storybook stone plinth / watchtower masonry (soft warm mortar,
 * rounded low-contrast sunlit & mossy stone blocks).
 */
function createStorybookStoneTextures(size: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rand = mulberry32(98765);

  ctx.fillStyle = '#9D968B';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#3A3A3A';
  bCtx.fillRect(0, 0, size, size);

  const rows = 6;
  const rowH = size / rows;
  const stoneTones = ['#CBC3B4', '#BEB7A8', '#D6CEBF', '#B1ADA2', '#C5BEA9', '#A8B19A'];

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    let x = -((r % 2) * rowH * 0.75);
    while (x < size + rowH) {
      const w = rowH * (1.15 + rand() * 0.95);
      const h = rowH - Math.max(3, size * 0.012);
      const col = stoneTones[Math.floor(rand() * stoneTones.length)];
      const pad = Math.max(2, size * 0.008);

      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(x + pad, y + pad, w - pad * 2, h - pad, Math.max(4, size * 0.02));
      ctx.fill();

      // Soft warm sunlit highlight on upper edge of each block
      ctx.fillStyle = 'rgba(255, 250, 238, 0.16)';
      ctx.beginPath();
      ctx.roundRect(x + pad + 2, y + pad + 1, w - pad * 2 - 4, h * 0.36, 3);
      ctx.fill();

      // Occasional soft moss smudge tucked in stone crevices
      if (rand() < 0.3) {
        ctx.fillStyle = 'rgba(104, 146, 68, 0.24)';
        ctx.beginPath();
        ctx.ellipse(x + w * 0.35, y + h, w * 0.32, pad * 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      bCtx.fillStyle = `rgb(${168 + Math.round(rand() * 48)}, ${168 + Math.round(rand() * 48)}, ${168 + Math.round(rand() * 48)})`;
      bCtx.beginPath();
      bCtx.roundRect(x + pad, y + pad, w - pad * 2, h - pad, Math.max(4, size * 0.02));
      bCtx.fill();

      x += w;
    }
  }

  return {
    map: finalizeColorTex(canvas, 2, 1),
    bump: finalizeDataTex(bCanvas, 2, 1),
  };
}

/**
 * Generates a soft painterly roof underlay texture (subtle overlapping shingle washes
 * + mossy-warm eave transition so any gaps between 3D instanced tiles look painted).
 */
function createStorybookRoofTexture(size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(55123);

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, '#EFE6E4');
  grad.addColorStop(0.68, '#DDD4D0');
  grad.addColorStop(1.0, '#C5CCB0'); // soft mossy warm tint near bottom flared eave skirt
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const cols = 10;
  const colW = size / cols;
  for (let c = 0; c < cols; c++) {
    const x = c * colW;
    ctx.fillStyle = c % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(65,50,60,0.09)';
    ctx.fillRect(x, 0, colW, size);
    const tileH = size / 8;
    for (let r = 0; r < 9; r++) {
      const y = (r + (c % 2) * 0.5) * tileH;
      ctx.strokeStyle = 'rgba(58, 40, 48, 0.16)';
      ctx.lineWidth = Math.max(1.5, size * 0.006);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + colW, y);
      ctx.stroke();
      if (rand() < 0.25 && c >= cols - 3) {
        ctx.fillStyle = 'rgba(116, 152, 74, 0.22)';
        ctx.beginPath();
        ctx.ellipse(x + colW * 0.5, y + tileH * 0.5, colW * 0.4, tileH * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return finalizeColorTex(canvas, 1, 1);
}

export function getStorybookTextures(): StorybookTexturePack {
  if (cachedPack) return cachedPack;
  const size = isIOSDevice() ? 256 : 512;
  const plaster = createStorybookPlasterTextures(size);
  const timber = createStorybookTimberTextures(size);
  const stone = createStorybookStoneTextures(size);
  const roofMap = createStorybookRoofTexture(isIOSDevice() ? 256 : 256);

  cachedPack = {
    plasterMap: plaster.map,
    plasterBump: plaster.bump,
    timberMap: timber.map,
    timberBump: timber.bump,
    stoneMap: stone.map,
    stoneBump: stone.bump,
    roofMap,
  };
  return cachedPack;
}

export type StorybookRoofScheme = 'plumRose' | 'terracotta' | 'mossySlate';

export interface StorybookRoofPalette {
  scheme: StorybookRoofScheme;
  baseHex: string;
  tileColors: THREE.Color[];
  eaveMossTile: THREE.Color;
}

/**
 * Returns a harmonious per-building storybook roof palette (muted plum/rose-violet,
 * sunlit terracotta/ochre, or mossy indigo-slate) inspired by Ghibli / fantasy villages.
 */
export function getStorybookRoofPalette(
  buildingType: string,
  entitySeed: number
): StorybookRoofPalette {
  let scheme: StorybookRoofScheme;
  if (buildingType === 'tavern' || buildingType === 'bakery') {
    scheme = 'plumRose';
  } else if (buildingType === 'apothecary' || buildingType === 'greengrocer') {
    scheme = 'mossySlate';
  } else if (buildingType === 'blacksmith' || buildingType === 'butcher') {
    scheme = 'terracotta';
  } else {
    const schemes: StorybookRoofScheme[] = ['plumRose', 'terracotta', 'mossySlate'];
    scheme = schemes[Math.abs(entitySeed) % schemes.length];
  }

  if (scheme === 'plumRose') {
    return {
      scheme,
      baseHex: '#7D415A',
      tileColors: [
        new THREE.Color('#9E506C'), // painterly rose-plum
        new THREE.Color('#863E5B'), // muted plum
        new THREE.Color('#B36372'), // sunlit dusty mauve
        new THREE.Color('#6F3B57'), // cool violet-plum shadow
        new THREE.Color('#A65A58'), // warm terracotta-rose accent
        new THREE.Color('#8A4A64'), // medium storybook plum
      ],
      eaveMossTile: new THREE.Color('#7C8F54'),
    };
  }
  if (scheme === 'mossySlate') {
    return {
      scheme,
      baseHex: '#4E5B74',
      tileColors: [
        new THREE.Color('#5A688A'), // cobalt-slate
        new THREE.Color('#4B5875'), // cool dusk slate
        new THREE.Color('#6E6488'), // lavender-slate highlight
        new THREE.Color('#557063'), // mossy teal-slate
        new THREE.Color('#63795A'), // lichen green-slate
        new THREE.Color('#52607D'), // weathered slate
      ],
      eaveMossTile: new THREE.Color('#6E9350'),
    };
  }
  return {
    scheme,
    baseHex: '#9C4D34',
    tileColors: [
      new THREE.Color('#BC5E3C'), // warm sunlit terracotta
      new THREE.Color('#A44B32'), // rich clay tile
      new THREE.Color('#CC7648'), // warm ochre-clay highlight
      new THREE.Color('#8C3F34'), // deep fired sienna
      new THREE.Color('#B26842'), // honey terracotta
      new THREE.Color('#944838'), // weathered clay
    ],
    eaveMossTile: new THREE.Color('#82944B'),
  };
}
