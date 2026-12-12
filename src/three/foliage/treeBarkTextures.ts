import * as THREE from 'three';
import type { CanopyBasePattern, FoliageTextureStyle, TreeBarkStyle } from '../../types/maker';

export interface ProceduralTexturePair {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

const MAX_CACHE = 48;
const barkCache = new Map<string, ProceduralTexturePair>();
const foliageCache = new Map<string, ProceduralTexturePair>();
const canopyBaseCache = new Map<string, ProceduralTexturePair>();
const externalNormalCache = new WeakMap<THREE.Texture, THREE.CanvasTexture>();

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function makeSeededRand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shiftHexLightness(hex: string, deltaL: number, deltaS = 0, deltaH = 0): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(
    (hsl.h + deltaH + 1) % 1,
    THREE.MathUtils.clamp(hsl.s + deltaS, 0, 1),
    THREE.MathUtils.clamp(hsl.l + deltaL, 0.03, 0.97)
  );
  return `#${c.getHexString()}`;
}

function drawWrapped(
  size: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fn: (wx: number, wy: number) => void
): void {
  const xShifts = cx - rx < 0 ? [0, size] : cx + rx > size ? [0, -size] : [0];
  const yShifts = cy - ry < 0 ? [0, size] : cy + ry > size ? [0, -size] : [0];
  for (const dx of xShifts) {
    for (const dy of yShifts) {
      fn(cx + dx, cy + dy);
    }
  }
}

function deriveBumpAndNormalFromCanvas(
  srcCanvas: HTMLCanvasElement,
  contrast = 1.25,
  normalStrength = 3.2
): { bumpMap: THREE.CanvasTexture; normalMap: THREE.CanvasTexture } {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const sCtx = srcCanvas.getContext('2d')!;
  const srcData = sCtx.getImageData(0, 0, w, h);
  const sd = srcData.data;

  // 1. Luminance height field (0..1) + grayscale bump canvas
  const heights = new Float32Array(w * h);
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bOut = bCtx.createImageData(w, h);
  const bd = bOut.data;

  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    const lum = sd[i] * 0.299 + sd[i + 1] * 0.587 + sd[i + 2] * 0.114;
    const v = THREE.MathUtils.clamp((lum - 128) * contrast + 128, 0, 255);
    heights[p] = v / 255;
    bd[i] = v;
    bd[i + 1] = v;
    bd[i + 2] = v;
    bd[i + 3] = 255;
  }
  bCtx.putImageData(bOut, 0, 0);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.needsUpdate = true;

  // 2. Pre-smoothed seamless 3x3 Sobel tangent-space Normal Map (tactile relief without 1px aliasing sparkles)
  const smoothH = new Float32Array(w * h);
  const sampleRawH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return heights[wy * w + wx];
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      smoothH[y * w + x] =
        (sampleRawH(x, y) * 4 +
          (sampleRawH(x - 1, y) + sampleRawH(x + 1, y) + sampleRawH(x, y - 1) + sampleRawH(x, y + 1)) * 2 +
          (sampleRawH(x - 1, y - 1) + sampleRawH(x + 1, y - 1) + sampleRawH(x - 1, y + 1) + sampleRawH(x + 1, y + 1))) /
        16;
    }
  }

  const normCanvas = document.createElement('canvas');
  normCanvas.width = w;
  normCanvas.height = h;
  const nCtx = normCanvas.getContext('2d')!;
  const nOut = nCtx.createImageData(w, h);
  const nd = nOut.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return smoothH[wy * w + wx];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * normalStrength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * normalStrength;
      const nx = -dX;
      const ny = dY;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * w + x) * 4;
      nd[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      nd[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;
    }
  }
  nCtx.putImageData(nOut, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.anisotropy = 4;
  normalMap.needsUpdate = true;

  return { bumpMap, normalMap };
}

/**
 * Generates (and caches) a crisp tangent-space normalMap directly from any uploaded GLB's
 * diffuse texture so the Leaf Texture Bump slider works vividly on custom GLB treetops too!
 */
export function deriveNormalMapFromImageTexture(
  tex: THREE.Texture
): THREE.CanvasTexture | null {
  const cached = externalNormalCache.get(tex);
  if (cached) return cached;

  const img = tex.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | undefined;
  if (!img) return null;

  try {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, size, size);
    const { bumpMap, normalMap } = deriveBumpAndNormalFromCanvas(c, 1.35, 2.0);
    bumpMap.dispose();
    normalMap.wrapS = tex.wrapS;
    normalMap.wrapT = tex.wrapT;
    normalMap.repeat.copy(tex.repeat);
    normalMap.offset.copy(tex.offset);
    normalMap.flipY = tex.flipY;
    externalNormalCache.set(tex, normalMap);
    return normalMap;
  } catch {
    return null;
  }
}

/**
 * Generates (and caches) a seamless stylized bark texture + matching luminance bump map
 * supporting 9 distinct bark styles AND uneven vertical lighter wood-bark lines!
 */
export function getProceduralBarkTextures(
  style: TreeBarkStyle,
  barkColor: string,
  lineIntensity = 0.58,
  lineDensity = 1.0
): ProceduralTexturePair {
  // Quantize floats so slider dragging hits cache cleanly without excessive allocations
  const qLine = Math.round(lineIntensity * 20) / 20;
  const qDens = Math.round(lineDensity * 10) / 10;
  const key = `${style}:${barkColor.toLowerCase()}:${qLine}:${qDens}`;

  const hit = barkCache.get(key);
  if (hit) return hit;

  if (barkCache.size >= MAX_CACHE) {
    const firstKey = barkCache.keys().next().value;
    if (firstKey) {
      const old = barkCache.get(firstKey);
      old?.map.dispose();
      old?.bumpMap.dispose();
      old?.normalMap.dispose();
      barkCache.delete(firstKey);
    }
  }

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRand(
    style.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17)
  );
  const TAU = Math.PI * 2;

  // Base coat
  ctx.fillStyle = barkColor;
  ctx.fillRect(0, 0, size, size);

  const lighter = shiftHexLightness(barkColor, 0.11, -0.03);
  const brightLine = shiftHexLightness(barkColor, 0.17, -0.04);
  const subtleLight = shiftHexLightness(barkColor, 0.08, -0.02);
  const darker = shiftHexLightness(barkColor, -0.14, 0.05);
  const deepCrevice = shiftHexLightness(barkColor, -0.26, 0.07);
  const abyssCrevice = shiftHexLightness(barkColor, -0.34, 0.08);
  const warmTerracotta = shiftHexLightness(barkColor, 0.07, 0.15, 0.022);
  const mossyUmber = shiftHexLightness(barkColor, -0.04, -0.18, -0.035);

  // Helper to draw an organic vertical bark plate polygon with tapered/chipped ends
  const traceBarkPlate = (
    cx: number,
    cy: number,
    pw: number,
    ph: number,
    phase: number,
    taperEnds = true
  ) => {
    const hw = pw * 0.5;
    const hh = ph * 0.5;
    const topShift = Math.sin(phase) * hw * 0.25;
    const botShift = Math.cos(phase * 1.4) * hw * 0.25;
    const midBulgeL = Math.sin(phase * 2.1) * hw * 0.16;
    const midBulgeR = Math.cos(phase * 1.8) * hw * 0.16;
    const endW = taperEnds ? hw * 0.58 : hw * 0.84;

    ctx.beginPath();
    ctx.moveTo(cx + topShift - endW * 0.5, cy - hh);
    ctx.lineTo(cx + topShift + endW * 0.65, cy - hh + ph * 0.04);
    ctx.lineTo(cx + hw + midBulgeR, cy - hh * 0.32);
    ctx.lineTo(cx + hw * 0.94 - midBulgeR * 0.6, cy + hh * 0.38);
    ctx.lineTo(cx + botShift + endW * 0.55, cy + hh - ph * 0.04);
    ctx.lineTo(cx + botShift - endW * 0.6, cy + hh);
    ctx.lineTo(cx - hw * 0.94 + midBulgeL * 0.6, cy + hh * 0.34);
    ctx.lineTo(cx - hw - midBulgeL, cy - hh * 0.36);
    ctx.closePath();
  };

  // Style-specific seamless base pattern (100% wrapped in both X and Y — zero horizontal bands!)
  if (style === 'pine') {
    // Seamless painterly conifer bark guided by the user's stylized vertical bark-slab reference:
    // Non-uniform alternating wide slabs & narrow strips, staggered heights (never aligned rows),
    // hand-carved gently wavy vertical edges, warm sunlit chisel bevels, deep carved crevices,
    // tapered V-split checks, subtle weathering shadows, and delicate vertical grain & pin-knots!
    ctx.fillStyle = abyssCrevice;
    ctx.fillRect(0, 0, size, size);

    const warmHoney = shiftHexLightness(barkColor, 0.15, 0.1, 0.014);
    const sunlitEdge = shiftHexLightness(barkColor, 0.24, 0.07, 0.018);
    const midWarm = shiftHexLightness(barkColor, 0.04, 0.07, 0.008);
    const shadedCedar = shiftHexLightness(barkColor, -0.09, 0.04, -0.008);

    // Variable-width organic vertical columns summing to 1.0 (wide hero slabs + slim splinters)
    const colWeights = [0.152, 0.092, 0.128, 0.172, 0.096, 0.132, 0.088, 0.140];
    const colStarts: number[] = [];
    const colWidths: number[] = [];
    let accumX = 0;
    for (const w of colWeights) {
      colStarts.push(accumX);
      colWidths.push(w * size);
      accumX += w * size;
    }

    // Periodic gentle meander (modulo column count so left seam col=0 and right seam col=N match identically!)
    const colCount = colWeights.length;
    const laneMeander = (colIdx: number, y: number): number => {
      const ci = ((colIdx % colCount) + colCount) % colCount;
      const t = (y / size) * TAU;
      return (
        Math.sin(t + ci * 1.47) * 4.8 +
        Math.cos(t * 2 - ci * 2.13) * 2.2
      );
    };

    const traceInterlockingSlab = (
      colIdx: number,
      xLeftBase: number,
      xRightBase: number,
      yTop: number,
      yBot: number,
      topSlope: number,
      botSlope: number,
      inset = 0
    ) => {
      const steps = 6;
      const w = Math.max(6, xRightBase - xLeftBase - inset * 2);
      const h = Math.max(14, yBot - yTop - inset * 2);
      const r = Math.min(5.5, w * 0.24, h * 0.12);
      const xL = (y: number) => xLeftBase + inset + laneMeander(colIdx, y);
      const xR = (y: number) => xRightBase - inset + laneMeander(colIdx + 1, y);

      const y0 = yTop + inset;
      const y1 = yBot - inset;
      ctx.beginPath();
      ctx.moveTo(xL(y0) + r, y0 + topSlope * 0.5);
      ctx.lineTo(xR(y0) - r, y0 - topSlope * 0.5);
      // Right organic meandering edge
      for (let s = 1; s <= steps; s++) {
        const f = s / steps;
        const yy = y0 + f * (y1 - y0);
        const bulge = Math.sin(f * Math.PI * 2 + colIdx) * 1.1;
        const endPull = s === steps ? -r * 0.25 : 0;
        ctx.lineTo(xR(yy) + bulge + endPull, yy + (s === steps ? botSlope * 0.5 : 0));
      }
      ctx.lineTo(xL(y1) + r, y1 - botSlope * 0.5);
      // Left organic meandering edge upward
      for (let s = steps - 1; s >= 0; s--) {
        const f = s / steps;
        const yy = y0 + f * (y1 - y0);
        const bulge = Math.sin(f * Math.PI * 2 + colIdx * 1.7) * 1.0;
        const endPull = s === 0 ? r * 0.25 : 0;
        ctx.lineTo(xL(yy) + bulge + endPull, yy + (s === 0 ? topSlope * 0.5 : 0));
      }
      ctx.closePath();
    };

    const drawSlabPiece = (
      colIdx: number,
      xLeft: number,
      xRight: number,
      yTop: number,
      yBot: number,
      slabBase: string,
      phase: number,
      allowFork: boolean
    ) => {
      const pw = xRight - xLeft;
      const ph = yBot - yTop;
      const cx = (xLeft + xRight) * 0.5;
      const rawCy = (yTop + yBot) * 0.5;
      const wrappedCy = ((rawCy % size) + size) % size;
      const yNormShift = wrappedCy - rawCy;
      const normYTop = yTop + yNormShift;
      const normYBot = yBot + yNormShift;
      const topSlope = (rand() - 0.5) * 7.5;
      const botSlope = (rand() - 0.5) * 7.5;
      const hasVCheck = allowFork && pw > 34 && rand() > 0.28;
      const vFromBottom = rand() > 0.45;
      const vOffX = (rand() - 0.5) * pw * 0.34;
      const vDepth = ph * (0.28 + rand() * 0.36);
      const hasSideNotch = rand() > 0.48;
      const notchLeft = rand() > 0.5;
      const notchY = (rand() - 0.5) * ph * 0.48;
      const hasPinKnot = rand() > 0.4;
      const knotX = (rand() - 0.5) * pw * 0.38;
      const knotY = (rand() - 0.5) * ph * 0.44;

      drawWrapped(size, cx, wrappedCy, pw * 0.65 + 16, ph * 0.6 + 16, (wx, wy) => {
        const dx = wx - cx;
        const dy = wy - wrappedCy;
        const xl = xLeft + dx;
        const xr = xRight + dx;
        const yt = normYTop + dy;
        const yb = normYBot + dy;

        // Subtle recessed drop shadow under slab
        ctx.globalAlpha = 0.92;
        traceInterlockingSlab(colIdx, xl + 1.8, xr + 1.8, yt + 2.4, yb + 2.4, topSlope, botSlope, 0);
        ctx.fillStyle = abyssCrevice;
        ctx.fill();

        // Main cylindrical painterly bark body
        ctx.globalAlpha = 1.0;
        traceInterlockingSlab(colIdx, xl, xr, yt, yb, topSlope, botSlope, 0);
        const grad = ctx.createLinearGradient(xl, wy, xr, wy);
        grad.addColorStop(0.0, warmHoney);
        grad.addColorStop(0.26, slabBase);
        grad.addColorStop(0.76, shadedCedar);
        grad.addColorStop(1.0, deepCrevice);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.save();
        ctx.clip();

        // Organic tonal weathering cloud across plate face so adjacent plates feel naturally varied
        const blotchX = wx + Math.sin(phase) * pw * 0.3;
        const blotchY = wy + Math.cos(phase) * ph * 0.28;
        const blotchR = Math.max(pw * 0.9, ph * 0.45);
        const blotch = ctx.createRadialGradient(blotchX, blotchY, 2, blotchX, blotchY, blotchR);
        blotch.addColorStop(0, deepCrevice);
        blotch.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.24;
        ctx.fillStyle = blotch;
        ctx.fillRect(xl - 16, yt - 16, pw + 32, ph + 32);

        // Crisp sunlit left & lower-edge chisel catch-light
        ctx.globalAlpha = 0.62;
        traceInterlockingSlab(colIdx, xl + 1.6, xr + 1.6, yt + 1.4, yb + 1.4, topSlope, botSlope, 1.2);
        ctx.strokeStyle = sunlitEdge;
        ctx.lineWidth = 2.8;
        ctx.stroke();

        // Warm recessed shadow bevel along right/top inner edge
        ctx.globalAlpha = 0.52;
        traceInterlockingSlab(colIdx, xl - 1.8, xr - 1.8, yt - 2.0, yb - 2.0, topSlope, botSlope, 1.0);
        ctx.strokeStyle = deepCrevice;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // Delicate painterly vertical wood-grain brush strokes following plate meander
        const grainLines = Math.max(2, Math.round(pw / 11));
        for (let g = 0; g < grainLines; g++) {
          const frac = grainLines === 1 ? 0.5 : 0.18 + (g / (grainLines - 1)) * 0.64;
          const wobble = Math.sin(phase + g * 1.9) * 3.2;
          ctx.globalAlpha = g % 2 === 0 ? 0.4 : 0.3;
          ctx.strokeStyle = g % 2 === 0 ? deepCrevice : sunlitEdge;
          ctx.lineWidth = g % 2 === 0 ? 1.45 : 1.15;
          ctx.beginPath();
          const gx0 = xl + pw * frac + laneMeander(colIdx, yt);
          const gx1 = xl + pw * frac + laneMeander(colIdx, yb);
          ctx.moveTo(gx0, yt + 4);
          ctx.bezierCurveTo(
            gx0 + wobble,
            yt + ph * 0.34,
            gx1 - wobble * 0.7,
            yt + ph * 0.67,
            gx1,
            yb - 4
          );
          ctx.stroke();
        }

        // Tapered V-cleft wood split cutting organically into wider slabs (signature look from reference)
        if (hasVCheck) {
          const sx = wx + vOffX + laneMeander(colIdx, wy);
          ctx.globalAlpha = 0.94;
          ctx.fillStyle = abyssCrevice;
          ctx.beginPath();
          if (vFromBottom) {
            ctx.moveTo(sx - 2.8, yb + 8);
            ctx.lineTo(sx + 0.6, yb - vDepth);
            ctx.lineTo(sx + 2.8, yb + 8);
          } else {
            ctx.moveTo(sx - 2.8, yt - 8);
            ctx.lineTo(sx - 0.6, yt + vDepth);
            ctx.lineTo(sx + 2.8, yt - 8);
          }
          ctx.closePath();
          ctx.fill();

          ctx.globalAlpha = 0.45;
          ctx.strokeStyle = sunlitEdge;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          if (vFromBottom) {
            ctx.moveTo(sx - 3.6, yb + 3);
            ctx.lineTo(sx - 0.3, yb - vDepth + 2);
          } else {
            ctx.moveTo(sx - 3.6, yt - 3);
            ctx.lineTo(sx - 1.4, yt + vDepth - 2);
          }
          ctx.stroke();
        }

        // Subtle side bark flake notch
        if (hasSideNotch) {
          const ny = wy + notchY;
          const sx = notchLeft ? xl + laneMeander(colIdx, ny) : xr + laneMeander(colIdx + 1, ny);
          const ex = sx + (notchLeft ? 1 : -1) * Math.min(pw * 0.36, 14);
          ctx.globalAlpha = 0.78;
          ctx.strokeStyle = abyssCrevice;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(sx, ny);
          ctx.lineTo(ex, ny + (notchLeft ? 4.5 : -4.5));
          ctx.stroke();
        }

        // Tiny vertical dark bark pin-knot dimple
        if (hasPinKnot) {
          ctx.globalAlpha = 0.76;
          ctx.fillStyle = abyssCrevice;
          ctx.beginPath();
          ctx.ellipse(wx + knotX + laneMeander(colIdx, wy + knotY), wy + knotY, 1.35, 3.8, 0.04, 0, TAU);
          ctx.fill();
        }

        ctx.restore();

        // Crisp narrow dark carved crevice outline
        ctx.globalAlpha = 0.94;
        traceInterlockingSlab(colIdx, xl, xr, yt, yb, topSlope, botSlope, 0);
        ctx.strokeStyle = abyssCrevice;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      });
    };

    for (let c = 0; c < colWeights.length; c++) {
      const cw = colWidths[c];
      const xStart = colStarts[c];
      const platesInCol = cw > 72 ? 2 + (c % 2) : 3 + ((c + 1) % 2);
      const colPhaseY = ((c * 0.382 + rand() * 0.19) % 1.0) * size;
      let curY = colPhaseY;

      for (let p = 0; p < platesInCol; p++) {
        const isLast = p === platesInCol - 1;
        const avgH = size / platesInCol;
        const spanH = isLast
          ? size - (curY - colPhaseY)
          : avgH * (0.7 + rand() * 0.56);
        const yTop = curY + 1.8;
        const yBot = curY + spanH - 1.8;
        curY += spanH;

        const toneRoll = (c * 5 + p * 3) % 4;
        const slabBase =
          toneRoll === 0
            ? midWarm
            : toneRoll === 1
            ? barkColor
            : toneRoll === 2
            ? warmHoney
            : shadedCedar;
        const phase = rand() * TAU;

        // Occasionally split a wide slab cleanly into two tightly-hugging staggered sub-strips (breaks up column lanes!)
        if (cw > 66 && rand() > 0.52) {
          const splitRatio = 0.44 + rand() * 0.14;
          const xMid = xStart + cw * splitRatio;
          const subY = yTop + (yBot - yTop) * (0.42 + rand() * 0.18);
          drawSlabPiece(c, xStart + 1.4, xMid - 1.2, yTop, yBot, slabBase, phase, false);
          drawSlabPiece(c, xMid + 1.2, xStart + cw - 1.4, yTop, subY - 1.6, toneRoll === 2 ? barkColor : midWarm, phase + 1.3, false);
          drawSlabPiece(c, xMid + 1.2, xStart + cw - 1.4, subY + 1.6, yBot, toneRoll === 3 ? warmHoney : shadedCedar, phase + 2.4, false);
        } else {
          drawSlabPiece(c, xStart + 1.4, xStart + cw - 1.4, yTop, yBot, slabBase, phase, true);
        }
      }
    }
  } else if (style === 'plated') {
    // Modeled directly on Reference Image 4 (stylized-bark-seamless-texture-45-04.jpg):
    // Interlocking organic vertical bark plates with warm terracotta-brown & mossy-grey-brown plates,
    // chipped edge cracks, beveled highlights, and deep dark crevices — completely seamless vertically!
    ctx.fillStyle = abyssCrevice;
    ctx.fillRect(0, 0, size, size);

    const colCount = style === 'plated' ? 8 : 9;
    const colW = size / colCount;

    for (let c = 0; c < colCount; c++) {
      // Stagger each column by an irrational/varied vertical phase so rows NEVER form horizontal bands
      const platesInCol = 3 + ((c * 2 + (style === 'plated' ? 1 : 0)) % 2);
      const colPhaseY = ((c * 0.37 + rand() * 0.22) % 1.0) * size;
      let curY = colPhaseY;

      for (let p = 0; p < platesInCol; p++) {
        const isLast = p === platesInCol - 1;
        const avgH = size / platesInCol;
        const spanH = isLast
          ? size - (curY - colPhaseY)
          : avgH * (0.78 + rand() * 0.44);
        const pyCenter = (curY + spanH * 0.5) % size;
        curY += spanH;

        const pxCenter =
          (c + 0.5) * colW + Math.sin((p / platesInCol) * TAU + c) * (colW * 0.12);
        const pw = colW * (0.86 + rand() * 0.16);
        const ph = spanH - (style === 'plated' ? 7 : 6);
        const phase = rand() * TAU;

        // Multi-tone plate palette (Image 4: warm terracotta, rich mid-bark, and mossy grey-brown)
        const toneRoll = (c * 3 + p * 5) % 5;
        const plateFill =
          style === 'plated'
            ? toneRoll === 0 || toneRoll === 3
              ? warmTerracotta
              : toneRoll === 1
              ? mossyUmber
              : toneRoll === 2
              ? lighter
              : barkColor
            : toneRoll === 0
            ? warmTerracotta
            : toneRoll === 2
            ? subtleLight
            : toneRoll === 4
            ? darker
            : barkColor;

        const hasSideNotch = rand() > 0.3;
        const notchYOff = (rand() - 0.5) * ph * 0.45;
        const notchLeft = rand() > 0.5;

        drawWrapped(size, pxCenter, pyCenter, pw * 0.65 + 8, ph * 0.6 + 8, (wx, wy) => {
          // Deep recessed shadow beneath plate
          ctx.globalAlpha = 0.92;
          traceBarkPlate(wx + 2.5, wy + 3.5, pw, ph, phase, true);
          ctx.fillStyle = abyssCrevice;
          ctx.fill();

          // Main sculpted plate body
          ctx.globalAlpha = 1.0;
          traceBarkPlate(wx, wy, pw, ph, phase, true);
          ctx.fillStyle = plateFill;
          ctx.fill();

          ctx.save();
          ctx.clip();

          // Upper-left sunlit inner bevel highlight
          ctx.globalAlpha = 0.58;
          traceBarkPlate(wx + 2.5, wy + 2.5, pw - 2, ph - 2, phase, true);
          ctx.strokeStyle = brightLine;
          ctx.lineWidth = 4.2;
          ctx.stroke();

          // Lower-right inner bevel shadow
          ctx.globalAlpha = 0.52;
          traceBarkPlate(wx - 2.5, wy - 3.0, pw - 1, ph - 1, phase, true);
          ctx.strokeStyle = deepCrevice;
          ctx.lineWidth = 4.5;
          ctx.stroke();

          // Subtle stepped internal terrace shading inside plate (Image 4)
          ctx.globalAlpha = 0.28;
          traceBarkPlate(wx - pw * 0.08, wy + ph * 0.1, pw * 0.68, ph * 0.62, phase + 1.1, true);
          ctx.fillStyle = toneRoll % 2 === 0 ? darker : brightLine;
          ctx.fill();

          // Sharp chipped horizontal/diagonal edge crack jutting inward (Image 4)
          if (hasSideNotch) {
            ctx.globalAlpha = 0.85;
            ctx.strokeStyle = abyssCrevice;
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            const sx = notchLeft ? wx - pw * 0.48 : wx + pw * 0.48;
            const ex = sx + (notchLeft ? 1 : -1) * (pw * (0.28 + rand() * 0.22));
            ctx.moveTo(sx, wy + notchYOff);
            ctx.lineTo(ex, wy + notchYOff + (rand() - 0.5) * 8);
            ctx.stroke();

            ctx.globalAlpha = 0.55;
            ctx.strokeStyle = brightLine;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(sx, wy + notchYOff + 2.0);
            ctx.lineTo(ex, wy + notchYOff + 2.0);
            ctx.stroke();
          }

          ctx.restore();

          // Crisp dark crevice outline around plate
          ctx.globalAlpha = 0.9;
          traceBarkPlate(wx, wy, pw, ph, phase, true);
          ctx.strokeStyle = abyssCrevice;
          ctx.lineWidth = 2.6;
          ctx.stroke();
        });
      }
    }
  } else if (style === 'craggyRidge') {
    // Modeled directly on Reference Image 8 (1f643f96213c48849c12dc6f3c43ad8a.webp):
    // Deeply fissured craggy vertical bark islands with fine fibrous vertical striation lines inside each plate
    ctx.fillStyle = abyssCrevice;
    ctx.fillRect(0, 0, size, size);

    const colCount = 9;
    const colW = size / colCount;
    for (let c = 0; c < colCount; c++) {
      const platesInCol = 2 + (c % 2);
      const colPhaseY = ((c * 0.41 + rand() * 0.18) % 1.0) * size;
      let curY = colPhaseY;

      for (let p = 0; p < platesInCol; p++) {
        const isLast = p === platesInCol - 1;
        const avgH = size / platesInCol;
        const spanH = isLast ? size - (curY - colPhaseY) : avgH * (0.76 + rand() * 0.48);
        const pyCenter = (curY + spanH * 0.5) % size;
        curY += spanH;

        const pxCenter = (c + 0.5) * colW + (rand() - 0.5) * (colW * 0.18);
        const pw = colW * (0.84 + rand() * 0.18);
        const ph = spanH - 8;
        const phase = rand() * TAU;
        const plateColor =
          (c + p) % 3 === 0 ? subtleLight : (c + p) % 3 === 1 ? barkColor : darker;

        drawWrapped(size, pxCenter, pyCenter, pw * 0.65 + 8, ph * 0.6 + 8, (wx, wy) => {
          // Deep crevice drop shadow
          ctx.globalAlpha = 0.95;
          traceBarkPlate(wx + 2.5, wy + 3.0, pw, ph, phase, true);
          ctx.fillStyle = abyssCrevice;
          ctx.fill();

          // Raised craggy bark island with left-to-right cylindrical bevel shading
          traceBarkPlate(wx, wy, pw, ph, phase, true);
          const grad = ctx.createLinearGradient(wx - pw * 0.5, wy, wx + pw * 0.5, wy);
          grad.addColorStop(0.0, brightLine);
          grad.addColorStop(0.28, plateColor);
          grad.addColorStop(0.76, darker);
          grad.addColorStop(1.0, deepCrevice);
          ctx.globalAlpha = 1.0;
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.save();
          ctx.clip();

          // Dense fine vertical fibrous striation grooves inside the bark island (Image 8)
          const striations = 9;
          for (let s = 0; s < striations; s++) {
            const sx = wx - pw * 0.4 + (s / (striations - 1)) * (pw * 0.8);
            const wiggle = Math.sin(phase + s * 1.3) * 3.2;
            ctx.globalAlpha = 0.52;
            ctx.strokeStyle = s % 2 === 0 ? deepCrevice : brightLine;
            ctx.lineWidth = 1.3 + (s % 2) * 0.5;
            ctx.beginPath();
            ctx.moveTo(sx, wy - ph * 0.48);
            ctx.quadraticCurveTo(sx + wiggle, wy, sx - wiggle * 0.6, wy + ph * 0.48);
            ctx.stroke();
          }

          // Occasional transverse hairline fracture across the island (Image 8)
          const crackY = wy + (Math.sin(phase) * 0.25) * ph;
          ctx.globalAlpha = 0.78;
          ctx.strokeStyle = abyssCrevice;
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.moveTo(wx - pw * 0.48, crackY);
          ctx.lineTo(wx + pw * 0.18, crackY + 3.5);
          ctx.stroke();

          ctx.restore();

          ctx.globalAlpha = 0.92;
          traceBarkPlate(wx, wy, pw, ph, phase, true);
          ctx.strokeStyle = abyssCrevice;
          ctx.lineWidth = 2.8;
          ctx.stroke();
        });
      }
    }
  } else if (style === 'timberSplits') {
    // Modeled directly on Reference Image 2 (images (2).jpg) & Image 1/3:
    // Vertical interlocking hand-hewn wood-bark strips with tapered V-splits,
    // warm sunlit chisel-beveled ends, deep dark crevices, and flowing curly vertical grain!
    ctx.fillStyle = abyssCrevice;
    ctx.fillRect(0, 0, size, size);

    const strips = 8;
    const sw = size / strips;
    for (let c = 0; c < strips; c++) {
      const segs = 2 + (c % 2);
      const colOffsetY = ((c * 0.39 + rand() * 0.15) % 1.0) * size;
      let curY = colOffsetY;

      for (let s = 0; s < segs; s++) {
        const isLast = s === segs - 1;
        const avgH = size / segs;
        const spanH = isLast ? size - (curY - colOffsetY) : avgH * (0.8 + rand() * 0.4);
        const cy = (curY + spanH * 0.5) % size;
        curY += spanH;

        const cx = (c + 0.5) * sw;
        const w = sw - 5.5;
        const h = spanH - 6.0;
        const phase = rand() * TAU;
        const stripTone = (c + s) % 3 === 0 ? lighter : (c + s) % 3 === 1 ? barkColor : subtleLight;

        drawWrapped(size, cx, cy, w * 0.6 + 8, h * 0.6 + 8, (wx, wy) => {
          const x0 = wx - w * 0.5;
          const y0 = wy - h * 0.5;

          // Hand-hewn vertical strip with slightly rounded/chipped corners
          ctx.globalAlpha = 1.0;
          ctx.beginPath();
          ctx.roundRect(x0, y0, w, h, 7);
          ctx.fillStyle = stripTone;
          ctx.fill();

          ctx.save();
          ctx.clip();

          // Left & bottom sunlit chisel bevel highlight (Image 2)
          ctx.globalAlpha = 0.62;
          ctx.strokeStyle = brightLine;
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.roundRect(x0 + 2, y0 + 2, w - 2, h - 2, 6);
          ctx.stroke();

          // Right & top recessed shadow bevel
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = deepCrevice;
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.roundRect(x0 - 2, y0 - 2, w - 1, h - 1, 6);
          ctx.stroke();

          // Tapered dark V-split check cutting inward from bottom or top end (Image 2)
          const splitX = wx + Math.sin(phase) * (w * 0.18);
          const fromBottom = (c + s) % 2 === 0;
          ctx.globalAlpha = 0.92;
          ctx.fillStyle = abyssCrevice;
          ctx.beginPath();
          if (fromBottom) {
            ctx.moveTo(splitX - 3.2, y0 + h + 1);
            ctx.lineTo(splitX + 0.8, y0 + h - h * 0.28);
            ctx.lineTo(splitX + 3.2, y0 + h + 1);
          } else {
            ctx.moveTo(splitX - 3.2, y0 - 1);
            ctx.lineTo(splitX - 0.8, y0 + h * 0.26);
            ctx.lineTo(splitX + 3.2, y0 - 1);
          }
          ctx.closePath();
          ctx.fill();

          // Flowing vertical ribbon grain lines inside strip (Image 1 & Image 3)
          for (let g = 0; g < 3; g++) {
            const gx = x0 + w * (0.24 + g * 0.26);
            const curve = Math.sin(phase + g * 1.7) * 5.5;
            ctx.globalAlpha = 0.55;
            ctx.strokeStyle = deepCrevice;
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(gx, y0 + 8);
            ctx.bezierCurveTo(
              gx + curve,
              y0 + h * 0.33,
              gx - curve,
              y0 + h * 0.67,
              gx + curve * 0.4,
              y0 + h - 8
            );
            ctx.stroke();

            ctx.globalAlpha = 0.48;
            ctx.strokeStyle = brightLine;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(gx + 2.0, y0 + 8);
            ctx.bezierCurveTo(
              gx + 2.0 + curve,
              y0 + h * 0.33,
              gx + 2.0 - curve,
              y0 + h * 0.67,
              gx + 2.0 + curve * 0.4,
              y0 + h - 8
            );
            ctx.stroke();
          }

          ctx.restore();

          ctx.globalAlpha = 0.92;
          ctx.beginPath();
          ctx.roundRect(x0, y0, w, h, 7);
          ctx.strokeStyle = abyssCrevice;
          ctx.lineWidth = 2.6;
          ctx.stroke();
        });
      }
    }
  } else if (style === 'birch') {
    // Organic papery birch patches + tapered lenticel dashes & diamond branch-scar knots
    // (All wrapped across X and Y — no full-width horizontal stripes!)
    for (let i = 0; i < 90; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const pw = 45 + rand() * 95;
      const ph = 8 + rand() * 18;
      const fill = rand() > 0.5 ? subtleLight : shiftHexLightness(barkColor, -0.05);
      const tilt = (rand() - 0.5) * 0.08;
      drawWrapped(size, px, py, pw * 0.6, ph * 0.6, (wx, wy) => {
        ctx.fillStyle = fill;
        ctx.globalAlpha = 0.34;
        ctx.beginPath();
        ctx.ellipse(wx, wy, pw * 0.5, ph * 0.5, tilt, 0, TAU);
        ctx.fill();
      });
    }
    ctx.globalAlpha = 1;
    // Tapered organic dark lenticels wrapped cleanly in X and Y
    for (let i = 0; i < 140; i++) {
      const lx = rand() * size;
      const ly = rand() * size;
      const lw = 16 + rand() * 58;
      const lh = 2.2 + rand() * 5.2;
      const col = rand() > 0.25 ? '#2B2724' : '#4C433B';
      const alpha = 0.55 + rand() * 0.35;
      const tilt = (rand() - 0.5) * 0.07;
      drawWrapped(size, lx, ly, lw * 0.6, lh * 0.6, (wx, wy) => {
        ctx.fillStyle = col;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.ellipse(wx, wy, lw * 0.5, lh * 0.5, tilt, 0, TAU);
        ctx.fill();
      });
    }
    // Occasional dark diamond branch-scar knots wrapped in X and Y
    for (let k = 0; k < 10; k++) {
      const kx = rand() * size;
      const ky = rand() * size;
      const kw = 22 + rand() * 26;
      const kh = 12 + rand() * 14;
      drawWrapped(size, kx, ky, kw * 0.6, kh * 0.6, (wx, wy) => {
        ctx.fillStyle = '#25211F';
        ctx.globalAlpha = 0.82;
        ctx.beginPath();
        ctx.moveTo(wx - kw * 0.5, wy);
        ctx.quadraticCurveTo(wx, wy - kh * 0.65, wx + kw * 0.5, wy);
        ctx.quadraticCurveTo(wx, wy + kh * 0.65, wx - kw * 0.5, wy);
        ctx.fill();
      });
    }
  } else if (style === 'rough') {
    // High-contrast craggy fissured vertical bark ridges (wrapped seamlessly in X & Y)
    for (let i = 0; i < 180; i++) {
      const rx = rand() * size;
      const ry = rand() * size;
      const rw = 8 + rand() * 24;
      const rh = 38 + rand() * 96;
      const phase = rand() * TAU;
      const isDark = rand() > 0.48;
      drawWrapped(size, rx, ry, rw * 0.6 + 4, rh * 0.6 + 4, (wx, wy) => {
        ctx.fillStyle = isDark ? deepCrevice : lighter;
        ctx.globalAlpha = 0.46;
        traceBarkPlate(wx, wy, rw, rh, phase, true);
        ctx.fill();
      });
    }
  } else if (style === 'painterly') {
    // Broad soft hand-painted vertical strokes with warm/cool shift (wrapped seamlessly in X & Y)
    const warmTone = shiftHexLightness(barkColor, 0.07, 0.09, 0.025);
    const coolShadow = shiftHexLightness(barkColor, -0.09, 0.04, -0.03);
    for (let i = 0; i < 140; i++) {
      const bx = rand() * size;
      const by = rand() * size;
      const bw = 18 + rand() * 38;
      const bh = 55 + rand() * 110;
      const fill = rand() > 0.48 ? warmTone : coolShadow;
      const tilt = (rand() - 0.5) * 0.14;
      drawWrapped(size, bx, by, bw * 0.6, bh * 0.6, (wx, wy) => {
        ctx.fillStyle = fill;
        ctx.globalAlpha = 0.38;
        ctx.beginPath();
        ctx.ellipse(wx, wy, bw * 0.5, bh * 0.5, tilt, 0, TAU);
        ctx.fill();
      });
    }
  } else if (style === 'textural') {
    // Flowing organic fibrous wood grain weave (periodic in X & Y — no hard grid blocks!)
    const strands = 36;
    for (let i = 0; i < strands; i++) {
      const baseX = ((i + rand() * 0.6) / strands) * size;
      const p1 = rand() * TAU;
      const p2 = rand() * TAU;
      const amp1 = 8 + rand() * 14;
      const amp2 = 4 + rand() * 8;
      const f1 = 1 + (i % 2);
      const f2 = 2 + (i % 3);
      const lw = 3.0 + rand() * 4.5;
      const col = i % 3 === 0 ? subtleLight : i % 3 === 1 ? darker : warmTerracotta;

      for (const ox of [-size, 0, size]) {
        if (ox < 0 && baseX + amp1 + amp2 + lw <= size) continue;
        if (ox > 0 && baseX - amp1 - amp2 - lw >= 0) continue;
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.44;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const t = (y / size) * TAU;
          const x =
            baseX +
            ox +
            Math.sin(t * f1 + p1) * amp1 +
            Math.cos(t * f2 + p2) * amp2;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  } else if (style === 'cartoony') {
    // Vintage Hanna-Barbera / mid-century hand-inked cartoon bark:
    // Wild looping S-squiggles, crooked gouache wood bands, quirky spiral knots & bold ink outlines!
    const inkColor = shiftHexLightness(barkColor, -0.34, 0.12);
    const warmPop = shiftHexLightness(barkColor, 0.13, 0.16, 0.025);
    const coolBand = shiftHexLightness(barkColor, -0.12, 0.06, -0.025);

    // Wavy, crooked vertical gouache color bands (seamless vertical & horizontal repeat)
    for (let i = 0; i < 14; i++) {
      const baseX = (i / 14) * size;
      const bandW = 18 + rand() * 26;
      const amp = 20 + rand() * 24;
      const ph = rand() * TAU;
      const freq = 1 + (i % 2);
      const fill = i % 3 === 0 ? warmPop : i % 3 === 1 ? coolBand : darker;
      for (const ox of [-size, 0, size]) {
        if (ox < 0 && baseX + bandW + amp * 1.5 <= size) continue;
        if (ox > 0 && baseX - amp * 1.5 >= 0) continue;
        ctx.fillStyle = fill;
        ctx.globalAlpha = 0.56;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const t = (y / size) * TAU;
          const wx =
            baseX +
            ox +
            Math.sin(t * freq + ph) * amp +
            Math.sin(t * (freq * 2) - ph * 1.4) * (amp * 0.42);
          if (y === 0) ctx.moveTo(wx, y);
          else ctx.lineTo(wx, y);
        }
        for (let y = size; y >= 0; y -= 8) {
          const t = (y / size) * TAU;
          const wx =
            baseX +
            ox +
            bandW +
            Math.sin(t * freq + ph + 0.35) * amp +
            Math.sin(t * (freq * 2) - ph * 1.4) * (amp * 0.42);
          ctx.lineTo(wx, y);
        }
        ctx.closePath();
        ctx.fill();
      }
    }

    // Playful vintage cartoon spiral wood knots & crooked bark islands (wrapped across edges!)
    for (let k = 0; k < 7; k++) {
      const kx = rand() * size;
      const ky = rand() * size;
      const krx = 22 + rand() * 24;
      const kry = 36 + rand() * 36;
      const tilt = (rand() - 0.5) * 0.35;

      drawWrapped(size, kx, ky, krx * 1.3, kry * 1.3, (wx, wy) => {
        ctx.fillStyle = warmPop;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.ellipse(wx, wy, krx * 1.15, kry * 1.1, tilt, 0, TAU);
        ctx.fill();

        ctx.strokeStyle = inkColor;
        ctx.lineWidth = 4.2;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        for (let s = 0; s <= 28; s++) {
          const a = (s / 28) * Math.PI * 3.8;
          const rFrac = s / 28;
          const sx = wx + Math.cos(a + tilt) * krx * rFrac;
          const sy = wy + Math.sin(a + tilt) * kry * rFrac;
          if (s === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      });
    }

    // Wild hand-inked Hanna-Barbera squiggly vertical cracks with jagged kinks & hooks
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 18; i++) {
      const baseX = ((i + rand() * 0.5) / 18) * size;
      const amp1 = 18 + rand() * 24;
      const amp2 = 9 + rand() * 14;
      const ph1 = rand() * TAU;
      const ph2 = rand() * TAU;
      const f1 = 1 + Math.floor(rand() * 2);
      const f2 = 3 + Math.floor(rand() * 3);
      const lw = 3.8 + rand() * 3.6;

      for (const ox of [-size, 0, size]) {
        if (ox < 0 && baseX + amp1 + amp2 + 16 <= size) continue;
        if (ox > 0 && baseX - amp1 - amp2 - 16 >= 0) continue;

        ctx.strokeStyle = inkColor;
        ctx.lineWidth = lw;
        ctx.globalAlpha = 0.88;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const t = (y / size) * TAU;
          const x =
            baseX +
            ox +
            Math.sin(t * f1 + ph1) * amp1 +
            Math.sin(t * f2 + ph2) * amp2 +
            Math.cos(t * 2 - ph1) * 7.5;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        ctx.strokeStyle = brightLine;
        ctx.lineWidth = lw * 0.72;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const t = (y / size) * TAU;
          const x =
            baseX +
            ox +
            5.5 +
            Math.sin(t * f1 + ph1) * amp1 +
            Math.sin(t * f2 + ph2) * amp2 +
            Math.cos(t * 2 - ph1) * 7.5;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  } else if (style === 'knotty') {
    // Deep swirling curly wood rings & raised teardrop/oval knots (100% wrapped in X & Y)
    const knots: { x: number; y: number; rx: number; ry: number; tilt: number }[] = [];
    for (let k = 0; k < 9; k++) {
      knots.push({
        x: rand() * size,
        y: rand() * size,
        rx: 20 + rand() * 24,
        ry: 34 + rand() * 44,
        tilt: (rand() - 0.5) * 0.25,
      });
    }

    // Curly vertical bark ribbons parting around each knot (Image 1 & Image 3)
    const ribbons = 20;
    for (let r = 0; r < ribbons; r++) {
      const baseX = ((r + 0.5) / ribbons) * size;
      const p1 = rand() * TAU;
      const amp = 10 + rand() * 14;
      const lw = 3.2 + rand() * 2.8;
      for (const ox of [-size, 0, size]) {
        if (ox < 0 && baseX + amp + 45 <= size) continue;
        if (ox > 0 && baseX - amp - 45 >= 0) continue;

        for (const [dxOff, colStr, alpha] of [
          [3.0, brightLine, 0.55],
          [0, deepCrevice, 0.72],
        ] as [number, string, number][]) {
          ctx.strokeStyle = colStr;
          ctx.lineWidth = lw;
          ctx.lineCap = 'round';
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          for (let y = 0; y <= size; y += 8) {
            const t = (y / size) * TAU;
            let x = baseX + Math.sin(t * 1 + p1) * amp + Math.cos(t * 2 - p1) * (amp * 0.45);
            for (const k of knots) {
              let dy = y - k.y;
              if (dy > size * 0.5) dy -= size;
              if (dy < -size * 0.5) dy += size;
              let dx = baseX - k.x;
              if (dx > size * 0.5) dx -= size;
              if (dx < -size * 0.5) dx += size;
              const ny = dy / (k.ry * 1.6);
              const nx = dx / (k.rx * 2.4);
              if (Math.abs(ny) < 1.0 && Math.abs(nx) < 1.0) {
                const push =
                  Math.pow(Math.cos(ny * Math.PI * 0.5), 1.6) *
                  (1 - Math.abs(nx) * 0.6) *
                  (k.rx + 8);
                x += dx < 0 ? -push : push;
              }
            }
            const px = x + ox + dxOff;
            if (y === 0) ctx.moveTo(px, y);
            else ctx.lineTo(px, y);
          }
          ctx.stroke();
        }
      }
    }

    for (const k of knots) {
      drawWrapped(size, k.x, k.y, k.rx * 1.2, k.ry * 1.2, (wx, wy) => {
        for (let ring = 4; ring >= 1; ring--) {
          const rf = ring / 4;
          ctx.strokeStyle = ring % 2 === 0 ? deepCrevice : brightLine;
          ctx.lineWidth = 3.6;
          ctx.globalAlpha = 0.62;
          ctx.beginPath();
          ctx.ellipse(wx, wy, k.rx * rf, k.ry * rf, k.tilt, 0, TAU);
          ctx.stroke();
        }
        ctx.fillStyle = deepCrevice;
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.ellipse(wx, wy, k.rx * 0.28, k.ry * 0.28, k.tilt, 0, TAU);
        ctx.fill();
      });
    }
  } else if (style === 'fantasy') {
    // Swirled ancient elderbark with subtle mystical teal/violet mossy veins (seamless in X & Y)
    const glowVein = shiftHexLightness(barkColor, 0.22, 0.32, 0.36);
    for (let i = 0; i < 24; i++) {
      const sx = (i / 24) * size;
      const isGlow = i % 5 === 0;
      for (const ox of [-size, 0, size]) {
        if (ox < 0 && sx + 32 <= size) continue;
        if (ox > 0 && sx - 32 >= 0) continue;
        ctx.strokeStyle = isGlow ? glowVein : darker;
        ctx.lineWidth = isGlow ? 3.6 : 5.2;
        ctx.globalAlpha = isGlow ? 0.58 : 0.48;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 12) {
          const wx = sx + ox + Math.sin((y / size) * TAU + i * 0.8) * 24;
          if (y === 0) ctx.moveTo(wx, y);
          else ctx.lineTo(wx, y);
        }
        ctx.stroke();
      }
    }
  } else {
    // Classic 'oak' deeply furrowed storybook bark ridges + curly grain around teardrop knots (100% wrapped!)
    for (let i = 0; i < 75; i++) {
      const ox = rand() * size;
      const oy = rand() * size;
      const ow = 12 + rand() * 24;
      const oh = 56 + rand() * 124;
      const phase = rand() * TAU;
      const isDark = rand() > 0.45;
      drawWrapped(size, ox, oy, ow * 0.6 + 6, oh * 0.6 + 6, (wx, wy) => {
        ctx.fillStyle = isDark ? darker : subtleLight;
        ctx.globalAlpha = 0.42;
        traceBarkPlate(wx, wy, ow, oh, phase, true);
        ctx.fill();
      });
    }

    // Subtle teardrop oak bark knots with curly parting grain (Image 1 & Image 3)
    for (let k = 0; k < 5; k++) {
      const kx = ((k + 0.35 + rand() * 0.3) / 5) * size;
      const ky = ((k * 0.41 + 0.18) % 1.0) * size;
      const krx = 14 + rand() * 12;
      const kry = 28 + rand() * 22;
      drawWrapped(size, kx, ky, krx * 1.4, kry * 1.4, (wx, wy) => {
        ctx.strokeStyle = brightLine;
        ctx.lineWidth = 2.8;
        ctx.globalAlpha = 0.52;
        ctx.beginPath();
        ctx.moveTo(wx, wy - kry * 1.15);
        ctx.quadraticCurveTo(wx + krx * 1.35, wy, wx, wy + kry * 1.15);
        ctx.quadraticCurveTo(wx - krx * 1.35, wy, wx, wy - kry * 1.15);
        ctx.stroke();

        ctx.fillStyle = deepCrevice;
        ctx.globalAlpha = 0.68;
        ctx.beginPath();
        ctx.moveTo(wx, wy - kry);
        ctx.quadraticCurveTo(wx + krx * 1.15, wy, wx, wy + kry);
        ctx.quadraticCurveTo(wx - krx * 1.15, wy, wx, wy - kry);
        ctx.fill();
      });
    }
  }

  // --- UNEVEN VERTICAL LIGHTER & DARKER WOOD BARK LINES RUNNING UP & DOWN THE TREE ---
  // (100% periodic in Y and wrapped across X boundaries; skipped on 'pine' so carved crevices stay razor-clean)
  const effectiveLineIntensity = style === 'pine' ? 0 : qLine;
  if (effectiveLineIntensity > 0.01) {
    const lineCount = Math.max(8, Math.round(28 * qDens));
    ctx.lineCap = 'round';
    for (let i = 0; i < lineCount; i++) {
      const baseX = ((i + rand() * 0.7) / lineCount) * size;
      const wobbleAmp = (style === 'cartoony' ? 20 : 11.5) * (0.5 + rand() * 0.85);
      const phase = rand() * TAU;
      const freq = 1 + Math.floor(rand() * 2); // integer vertical cycles = seamless wrap!
      const width = (style === 'cartoony' ? 4.4 : 2.4) + rand() * 3.8;
      const maxReach = wobbleAmp * 1.65 + width * 2 + 8;

      for (const ox of [-size, 0, size]) {
        if (ox < 0 && baseX + maxReach <= size) continue;
        if (ox > 0 && baseX - maxReach >= 0) continue;

        // Subtle paired shadow groove beside each lighter bark ridge for 3D depth
        ctx.strokeStyle = deepCrevice;
        ctx.lineWidth = width * 0.92;
        ctx.globalAlpha = effectiveLineIntensity * (style === 'cartoony' ? 0.62 : 0.46);
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const t = (y / size) * TAU;
          const wiggle =
            Math.sin(t * freq + phase) * wobbleAmp +
            (style === 'cartoony' ? Math.sin(t * 4 + phase * 2.1) * 7.5 : Math.cos(t * 3 - phase) * 3.2);
          const x = baseX + ox - width * 0.85 + wiggle;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Lighter uneven bark ridge line just lighter than the bark color itself
        ctx.strokeStyle = i % 3 === 0 ? brightLine : lighter;
        ctx.lineWidth = width;
        ctx.globalAlpha = THREE.MathUtils.clamp(effectiveLineIntensity * (0.55 + rand() * 0.35), 0.1, 0.92);
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const t = (y / size) * TAU;
          const jitter =
            Math.sin(t * (freq * 2) + phase * 1.7) *
            (wobbleAmp * (style === 'cartoony' ? 0.55 : 0.35));
          const x = baseX + ox + Math.sin(t * freq + phase) * wobbleAmp + jitter;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  }

  ctx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const isHighRelief =
    style === 'rough' ||
    style === 'knotty' ||
    style === 'plated' ||
    style === 'pine' ||
    style === 'craggyRidge' ||
    style === 'timberSplits';

  const { bumpMap, normalMap } = deriveBumpAndNormalFromCanvas(
    canvas,
    isHighRelief ? 1.48 : style === 'cartoony' ? 1.25 : 1.35,
    isHighRelief ? 2.85 : style === 'cartoony' ? 2.1 : 2.45
  );

  const pair: ProceduralTexturePair = { map, bumpMap, normalMap };
  barkCache.set(key, pair);
  return pair;
}

/**
 * Generates (and caches) a rich seamless stylized Oak / Broadleaf foliage texture
 * plus a matching luminance bump guide derived directly from the texture itself!
 */
export function getProceduralFoliageTextures(
  style: FoliageTextureStyle,
  baseColor: string
): ProceduralTexturePair {
  const key = `${style}:${baseColor.toLowerCase()}`;
  const hit = foliageCache.get(key);
  if (hit) return hit;

  if (foliageCache.size >= MAX_CACHE) {
    const firstKey = foliageCache.keys().next().value;
    if (firstKey) {
      const old = foliageCache.get(firstKey);
      old?.map.dispose();
      old?.bumpMap.dispose();
      old?.normalMap.dispose();
      foliageCache.delete(firstKey);
    }
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRand(
    style.split('').reduce((acc, ch) => acc * 37 + ch.charCodeAt(0), 29)
  );

  const darkUnder = shiftHexLightness(baseColor, -0.18, 0.08, -0.02);
  const midTone = baseColor;
  const sunlit = shiftHexLightness(baseColor, 0.14, 0.04, 0.03);
  const highlight = shiftHexLightness(baseColor, 0.24, -0.02, 0.045);

  ctx.fillStyle = darkUnder;
  ctx.fillRect(0, 0, size, size);

  const drawWrapped = (fn: (ox: number, oy: number) => void) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        fn(ox, oy);
      }
    }
  };

  if (style === 'clustered') {
    // Rich sculpted oak leaf rosettes
    for (let i = 0; i < 160; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = 9 + rand() * 14;
      const tone = i < 45 ? darkUnder : i < 115 ? midTone : i < 145 ? sunlit : highlight;
      const rot = rand() * Math.PI * 2;
      ctx.fillStyle = tone;
      ctx.globalAlpha = 0.88;
      drawWrapped((ox, oy) => {
        if (cx + ox < -30 || cx + ox > size + 30 || cy + oy < -30 || cy + oy > size + 30) return;
        ctx.save();
        ctx.translate(cx + ox, cy + oy);
        ctx.rotate(rot);
        for (let p = 0; p < 3; p++) {
          ctx.beginPath();
          ctx.ellipse(Math.cos(p * 2.1) * r * 0.45, Math.sin(p * 2.1) * r * 0.45, r * 0.65, r * 0.36, p * 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    }
  } else if (style === 'softBrush') {
    // Soft painterly Ghibli-inspired brush dabs
    for (let i = 0; i < 140; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rx = 14 + rand() * 20;
      const ry = 10 + rand() * 14;
      const rot = rand() * Math.PI;
      ctx.fillStyle = i < 40 ? darkUnder : i < 100 ? midTone : sunlit;
      ctx.globalAlpha = 0.62;
      drawWrapped((ox, oy) => {
        if (cx + ox < -35 || cx + ox > size + 35 || cy + oy < -35 || cy + oy > size + 35) return;
        ctx.beginPath();
        ctx.ellipse(cx + ox, cy + oy, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  } else if (style === 'crispStylized') {
    // Crisp high-contrast stylized geometric leaf blades
    for (let i = 0; i < 185; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const len = 12 + rand() * 14;
      const wid = 6 + rand() * 7;
      const rot = rand() * Math.PI * 2;
      ctx.fillStyle = i < 50 ? darkUnder : i < 125 ? midTone : i < 165 ? sunlit : highlight;
      ctx.globalAlpha = 0.95;
      drawWrapped((ox, oy) => {
        if (cx + ox < -25 || cx + ox > size + 25 || cy + oy < -25 || cy + oy > size + 25) return;
        ctx.save();
        ctx.translate(cx + ox, cy + oy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.moveTo(-len * 0.5, 0);
        ctx.quadraticCurveTo(0, -wid * 0.65, len * 0.5, 0);
        ctx.quadraticCurveTo(0, wid * 0.65, -len * 0.5, 0);
        ctx.fill();
        ctx.restore();
      });
    }
  } else {
    // Default 'painted': lush overlapping foliage strokes with bright rim dabs
    for (let i = 0; i < 190; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const rx = 10 + rand() * 14;
      const ry = 6 + rand() * 9;
      const rot = rand() * Math.PI * 2;
      ctx.fillStyle = i < 55 ? darkUnder : i < 130 ? midTone : i < 170 ? sunlit : highlight;
      ctx.globalAlpha = 0.84;
      drawWrapped((ox, oy) => {
        if (cx + ox < -28 || cx + ox > size + 28 || cy + oy < -28 || cy + oy > size + 28) return;
        ctx.beginPath();
        ctx.ellipse(cx + ox, cy + oy, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  ctx.globalAlpha = 1;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const { bumpMap, normalMap } = deriveBumpAndNormalFromCanvas(canvas, 1.45, 2.1);
  const pair: ProceduralTexturePair = { map, bumpMap, normalMap };
  foliageCache.set(key, pair);
  return pair;
}

/**
 * Generates (and caches) a seamless, LEAF-FREE neutral-albedo procedural Canopy Base texture
 * (Smooth, Fine Grain, Organic Multi-Octave Noise, or Dappled Mottling) + Sobel normal map.
 * Neutral bright albedo ensures single base colors and vertex-color vertical gradients remain
 * pure and vivid while gaining tactile vector-paint grain or organic noise!
 */
export function getProceduralCanopyBaseTextures(
  pattern: CanopyBasePattern,
  strength = 0.42,
  scale = 1.2
): ProceduralTexturePair {
  const qStr = Math.round(THREE.MathUtils.clamp(strength, 0, 1) * 20) / 20;
  const qScale = Math.round(THREE.MathUtils.clamp(scale, 0.4, 3.0) * 10) / 10;
  const key = `${pattern}:${qStr}:${qScale}`;
  const hit = canopyBaseCache.get(key);
  if (hit) return hit;

  if (canopyBaseCache.size >= MAX_CACHE) {
    const firstKey = canopyBaseCache.keys().next().value;
    if (firstKey) {
      const old = canopyBaseCache.get(firstKey);
      old?.map.dispose();
      old?.bumpMap.dispose();
      old?.normalMap.dispose();
      canopyBaseCache.delete(firstKey);
    }
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  // Periodic tileable value noise helper
  const periodicNoise = (x: number, y: number, period: number, seed: number): number => {
    const p = Math.max(2, Math.round(period));
    const fx = (x / size) * p;
    const fy = (y / size) * p;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const x0 = ((ix % p) + p) % p;
    const y0 = ((iy % p) + p) % p;
    const x1 = (x0 + 1) % p;
    const y1 = (y0 + 1) % p;
    const v00 = hash2D(x0, y0, seed);
    const v10 = hash2D(x1, y0, seed);
    const v01 = hash2D(x0, y1, seed);
    const v11 = hash2D(x1, y1, seed);
    const a = v00 + (v10 - v00) * sx;
    const b = v01 + (v11 - v01) * sx;
    return a + (b - a) * sy;
  };

  const baseFreq = Math.max(3, Math.round(6 * qScale));
  const amp = pattern === 'smooth' ? qStr * 0.08 : qStr;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let n = 0.5;
      if (pattern === 'smooth') {
        const broad = periodicNoise(x, y, Math.max(2, Math.round(3 * qScale)), 11);
        n = 0.5 + (broad - 0.5) * 0.5;
      } else if (pattern === 'grain') {
        // Tactile paper / vector-paint fine grain + gentle broad undulation
        const fine = hash2D(
          Math.floor((x * Math.max(1, qScale)) % size),
          Math.floor((y * Math.max(1, qScale)) % size),
          47
        );
        const mid = periodicNoise(x, y, baseFreq * 3, 73);
        const broad = periodicNoise(x, y, baseFreq, 19);
        n = fine * 0.52 + mid * 0.3 + broad * 0.18;
      } else if (pattern === 'noise') {
        // Lush 4-octave seamless organic bushy foliage FBM + rounded leaf-tuft domes
        const o1 = periodicNoise(x, y, baseFreq, 31);
        const o2 = periodicNoise(x, y, baseFreq * 2, 67);
        const o3 = periodicNoise(x, y, baseFreq * 4, 131);
        const tuft = periodicNoise(x, y, Math.max(8, baseFreq * 3), 211);
        // Sculpt soft pillowy foliage tuft highs & shaded pocket creases for rich normal-map depth
        const tuftBump = Math.pow(THREE.MathUtils.smoothstep(tuft, 0.22, 0.84), 0.85);
        n = o1 * 0.42 + o2 * 0.26 + o3 * 0.12 + tuftBump * 0.2;
      } else {
        // 'dappled': painterly cloud-like dappled sunlight mottling + bushy cluster pockets
        const c1 = periodicNoise(x, y, Math.max(3, Math.round(4 * qScale)), 89);
        const c2 = periodicNoise(x, y, Math.max(6, Math.round(9 * qScale)), 173);
        const c3 = periodicNoise(x, y, Math.max(10, Math.round(16 * qScale)), 251);
        const raw = c1 * 0.56 + c2 * 0.28 + c3 * 0.16;
        // Soft S-curve contrast for dappled light pools & leafy depth
        n = THREE.MathUtils.smoothstep(raw, 0.22, 0.8);
      }

      // Centered around neutral bright 228 so vertex color & base hex stay faithful and vivid
      const delta = (n - 0.5) * 136 * amp;
      const lum = THREE.MathUtils.clamp(Math.round(228 + delta), 102, 255);
      const idx = (y * size + x) * 4;
      d[idx] = lum;
      d[idx + 1] = lum;
      d[idx + 2] = lum;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const normalGain = pattern === 'smooth' ? 0.5 : pattern === 'grain' ? 1.35 : 2.25;
  const { bumpMap, normalMap } = deriveBumpAndNormalFromCanvas(canvas, 1.45, normalGain);
  const pair: ProceduralTexturePair = { map, bumpMap, normalMap };
  canopyBaseCache.set(key, pair);
  return pair;
}

let cachedLeafBladePair: ProceduralTexturePair | null = null;

/**
 * Generates (and caches) a crisp botanical veined leaf-blade texture + tangent-space normal map
 * so individual Birch leaves feel organically veined and textured under light!
 */
export function getProceduralLeafBladeTextures(): ProceduralTexturePair {
  if (cachedLeafBladePair) return cachedLeafBladePair;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRand(9031);

  // Neutral bright albedo (tinted cleanly by per-leaf vertex colors!) with organic mottle & veins
  ctx.fillStyle = '#EEEEEE';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 3 + rand() * 9;
    ctx.fillStyle = rand() > 0.5 ? '#FFFFFF' : '#C8C8C8';
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.65, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central midrib vein (bright raised ridge)
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.04);
  ctx.lineTo(size * 0.5, size * 0.94);
  ctx.stroke();

  ctx.strokeStyle = '#969696';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(size * 0.5 - 2.4, size * 0.08);
  ctx.lineTo(size * 0.5 - 2.4, size * 0.9);
  ctx.stroke();

  for (let v = 1; v <= 6; v++) {
    const y0 = size * (0.12 + v * 0.125);
    const y1 = Math.min(size * 0.96, y0 + size * 0.16);
    const span = size * (0.42 - Math.abs(v - 3.2) * 0.07);
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#9C9C9C';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, y0);
      ctx.quadraticCurveTo(size * 0.5 + side * span * 0.55, y0 + 5, size * 0.5 + side * span, y1);
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, y0 - 1.6);
      ctx.quadraticCurveTo(
        size * 0.5 + side * span * 0.55,
        y0 + 3.4,
        size * 0.5 + side * span,
        y1 - 1.6
      );
      ctx.stroke();
    }
  }

  ctx.globalAlpha = 1;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const { bumpMap, normalMap } = deriveBumpAndNormalFromCanvas(canvas, 1.55, 2.2);
  cachedLeafBladePair = { map, bumpMap, normalMap };
  return cachedLeafBladePair;
}

let cachedPineFrondPair: ProceduralTexturePair | null = null;

/**
 * Generates (and caches) a neutral-white painterly pine-frond detail map + crisp tangent-space
 * normalMap! Neutral bright albedo ensures vertex-color Top-to-Bottom gradients stay 100% pure
 * and luminous while radiating needle ridges give tactile 3D surface relief!
 */
export function getProceduralPineFrondTextures(): ProceduralTexturePair {
  if (cachedPineFrondPair) return cachedPineFrondPair;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRand(7331);

  // Clean high-value base so vertex-color gradient is never muddied!
  ctx.fillStyle = '#EFEFEF';
  ctx.fillRect(0, 0, size, size);

  // Soft painterly mottled brush variation
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 6 + rand() * 14;
    const ry = 14 + rand() * 26;
    ctx.fillStyle = rand() > 0.45 ? '#FFFFFF' : '#D2D2D2';
    ctx.globalAlpha = 0.34;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sculpted radiating pine needle grooves fanning lengthwise down each frond lobe (U = across, V = base->tip)
  ctx.lineCap = 'round';
  for (let i = 0; i < 140; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const sideLean = (x0 / size - 0.5) * 28;
    const len = 26 + rand() * 38;
    const x1 = x0 + sideLean * 0.45 + (rand() - 0.5) * 10;
    const y1 = y0 + len;

    // Shadow groove
    ctx.strokeStyle = '#9E9E9E';
    ctx.lineWidth = 2.6;
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.moveTo(x0 - 1.5, y0);
    ctx.lineTo(x1 - 1.5, y1);
    ctx.stroke();

    // Raised bright needle spine
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  // Subtle central frond stem ridge
  ctx.strokeStyle = '#DCDCDC';
  ctx.lineWidth = 4.5;
  ctx.globalAlpha = 0.55;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  ctx.globalAlpha = 1;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const { bumpMap, normalMap } = deriveBumpAndNormalFromCanvas(canvas, 1.45, 2.1);
  cachedPineFrondPair = { map, bumpMap, normalMap };
  return cachedPineFrondPair;
}

let cachedTreeMossPair: ProceduralTexturePair | null = null;

/**
 * Generates a seamless, velvety, painterly forest-moss texture + normalMap (no plastic shine).
 * High neutral brightness so vertex colors & mossColor tint cleanly without muddying.
 */
export function getProceduralTreeMossTextures(): ProceduralTexturePair {
  if (cachedTreeMossPair) return cachedTreeMossPair;

  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(
      new Uint8Array([201, 214, 182, 255]),
      1,
      1
    ) as unknown as THREE.CanvasTexture;
    tex.needsUpdate = true;
    const pair: ProceduralTexturePair = { map: tex, bumpMap: tex, normalMap: tex };
    cachedTreeMossPair = pair;
    return pair;
  }

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRand(9143);

  ctx.fillStyle = '#C9D6B6';
  ctx.fillRect(0, 0, size, size);

  const drawWrappedBlob = (x: number, y: number, rx: number, ry: number, rot: number, color: string, alpha: number) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        ctx.beginPath();
        ctx.ellipse(x + ox * size, y + oy * size, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // Soft pillowy moss cushion clumps
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 14;
    const palette = ['#DDE8C5', '#B9CC9C', '#93AE73', '#EEF4D7', '#7F9C62'];
    drawWrappedBlob(
      x,
      y,
      r * (0.8 + rand() * 0.5),
      r * (0.75 + rand() * 0.5),
      rand() * Math.PI,
      palette[Math.floor(rand() * palette.length)],
      0.28 + rand() * 0.24
    );
  }

  // Fine velvety fuzzy moss tufts & micro-sprigs
  for (let i = 0; i < 720; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.2 + rand() * 3.1;
    const bright = rand() > 0.42;
    drawWrappedBlob(
      x,
      y,
      r,
      r * (0.7 + rand() * 0.7),
      rand() * Math.PI,
      bright ? '#F3F8DF' : '#6A844F',
      bright ? 0.36 : 0.28
    );
  }

  ctx.globalAlpha = 1;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;

  const { bumpMap, normalMap } = deriveBumpAndNormalFromCanvas(canvas, 1.55, 2.35);
  cachedTreeMossPair = { map, bumpMap, normalMap };
  return cachedTreeMossPair;
}


