import React, { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Check, Clipboard, Copy, Layers, Sparkles, Upload, X } from 'lucide-react';

export type SeamlessBumpPresetId =
  | 'smooth'
  | 'skinPores'
  | 'furGrain'
  | 'woolFleece'
  | 'reptileScales'
  | 'dragonHide'
  | 'feathers'
  | 'crackedRock'
  | 'treeBark'
  | 'wovenCloth';

export interface CreatureTextureSettings {
  color: string;
  customColorDataUrl?: string | null;
  roughness: number; // 0.05 (gloss) .. 1.0 (matte)
  metalness: number; // 0 .. 1
  emissiveGlow: number; // 0 .. 1
  bumpPreset: SeamlessBumpPresetId;
  bumpDepth: number; // 0 .. 0.08
  customBumpDataUrl?: string | null;
}

export const SEAMLESS_BUMP_LIBRARY: Array<{
  id: SeamlessBumpPresetId;
  label: string;
  emoji: string;
  blurb: string;
}> = [
  { id: 'smooth', label: 'Smooth Clay', emoji: '⚪', blurb: 'Soft matte organic clay' },
  { id: 'skinPores', label: 'Skin Pores', emoji: '🧑', blurb: 'Subtle human & creature skin grain' },
  { id: 'furGrain', label: 'Fur Grain', emoji: '🐾', blurb: 'Directional fine brushed fur' },
  { id: 'woolFleece', label: 'Fluffy Wool', emoji: '🐑', blurb: 'Curled plush fleece tufts' },
  { id: 'reptileScales', label: 'Reptile Scales', emoji: '🦎', blurb: 'Overlapping lizard/fish scales' },
  { id: 'dragonHide', label: 'Dragon Hide', emoji: '🐉', blurb: 'Heavy diamond armored plates' },
  { id: 'feathers', label: 'Plumage', emoji: '🪶', blurb: 'Layered soft bird feathers' },
  { id: 'crackedRock', label: 'Stone / Rock', emoji: '🪨', blurb: 'Gnarly mossy golem stone' },
  { id: 'treeBark', label: 'Wood Bark', emoji: '🌳', blurb: 'Organic gnarled forest bark' },
  { id: 'wovenCloth', label: 'Woven Cloth', emoji: '🧶', blurb: 'Crisp tunic & fabric weave' },
];

const cachedBumpDataUrls = new Map<SeamlessBumpPresetId, string>();
const cachedBumpTextures = new Map<SeamlessBumpPresetId, THREE.CanvasTexture>();
const cachedNormalTextures = new Map<SeamlessBumpPresetId, THREE.CanvasTexture>();

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function renderSeamlessBumpCanvas(preset: SeamlessBumpPresetId, size = 256): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const s = size / 128; // scale factor relative to legacy 128 layout
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (preset === 'smooth') {
    for (let i = 0; i < 180; i++) {
      const x = hash2(i, 1) * size;
      const y = hash2(i, 2) * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(136,136,136,0.2)' : 'rgba(120,120,120,0.2)';
      ctx.fillRect(x, y, 4 * s, 4 * s);
    }
  } else if (preset === 'skinPores') {
    // Organic subtle skin dimples & soft pebbled micro-bumps
    ctx.fillStyle = '#9A9A9A';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 520; i++) {
      const x = hash2(i, 3) * size;
      const y = hash2(i, 7) * size;
      const r = (1.8 + hash2(i, 11) * 2.4) * s;
      const isPit = i % 2 === 0;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const cx = x + ox;
          const cy = y + oy;
          if (cx < -r || cx > size + r || cy < -r || cy > size + r) continue;
          const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
          if (isPit) {
            grad.addColorStop(0, 'rgba(28,28,28,0.85)');
            grad.addColorStop(0.65, 'rgba(90,90,90,0.45)');
            grad.addColorStop(1, 'rgba(154,154,154,0)');
          } else {
            grad.addColorStop(0, 'rgba(235,235,235,0.65)');
            grad.addColorStop(1, 'rgba(154,154,154,0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (preset === 'furGrain' || preset === 'treeBark') {
    ctx.fillStyle = preset === 'treeBark' ? '#363636' : '#4E4E4E';
    ctx.fillRect(0, 0, size, size);
    const strokes = preset === 'treeBark' ? 240 : 520;
    for (let i = 0; i < strokes; i++) {
      const x = hash2(i, 5) * size;
      const y = hash2(i, 9) * size;
      const len = (preset === 'treeBark' ? 30 + hash2(i, 13) * 38 : 14 + hash2(i, 13) * 18) * s;
      const w = (preset === 'treeBark' ? 4.4 : 2.2) * s;
      const dx = (hash2(i, 21) - 0.5) * (preset === 'treeBark' ? 8 : 5) * s;
      const shade = Math.round(preset === 'treeBark' ? 110 + hash2(i, 17) * 145 : 120 + hash2(i, 17) * 135);
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = x + ox;
          const py = y + oy;
          if (px < -len || px > size + len || py < -len || py > size + len) continue;
          // Dark groove shadow alongside raised ridge for crisp directional normal gradient
          ctx.strokeStyle = 'rgba(18,18,18,0.65)';
          ctx.lineWidth = w * 1.45;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px + w * 0.35, py);
          ctx.lineTo(px + dx + w * 0.35, py + len);
          ctx.stroke();

          ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + dx, py + len);
          ctx.stroke();
        }
      }
    }
  } else if (preset === 'woolFleece') {
    ctx.fillStyle = '#323232';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 240; i++) {
      const x = hash2(i, 4) * size;
      const y = hash2(i, 8) * size;
      const r = (5.2 + hash2(i, 12) * 6.8) * s;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const cx = x + ox;
          const cy = y + oy;
          if (cx < -r || cx > size + r || cy < -r || cy > size + r) continue;
          const grad = ctx.createRadialGradient(cx - r * 0.2, cy - r * 0.2, r * 0.1, cx, cy, r);
          grad.addColorStop(0, 'rgba(250,250,250,0.92)');
          grad.addColorStop(0.65, 'rgba(175,175,175,0.75)');
          grad.addColorStop(0.92, 'rgba(42,42,42,0.85)');
          grad.addColorStop(1, 'rgba(42,42,42,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (preset === 'reptileScales' || preset === 'dragonHide' || preset === 'feathers') {
    ctx.fillStyle = '#181818';
    ctx.fillRect(0, 0, size, size);
    const cols = preset === 'dragonHide' ? 5 : preset === 'feathers' ? 6 : 7;
    const rows = preset === 'dragonHide' ? 5 : preset === 'feathers' ? 6 : 7;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = -1; r <= rows + 1; r++) {
      const xOff = r % 2 === 0 ? 0 : cw * 0.5;
      for (let c = -1; c <= cols + 1; c++) {
        const cx = c * cw + xOff;
        const cy = r * ch;
        const rad = cw * 0.56;
        const grad = ctx.createRadialGradient(
          cx,
          cy - rad * 0.22,
          rad * 0.08,
          cx,
          cy + rad * 0.1,
          rad * 1.05
        );
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.55, '#BDBDBD');
        grad.addColorStop(0.9, '#3A3A3A');
        grad.addColorStop(1, '#121212');
        ctx.fillStyle = grad;
        ctx.strokeStyle = '#101010';
        ctx.lineWidth = 2.4 * s;
        ctx.beginPath();
        if (preset === 'dragonHide') {
          ctx.moveTo(cx, cy - rad * 1.0);
          ctx.lineTo(cx + rad * 0.9, cy);
          ctx.lineTo(cx, cy + rad * 1.08);
          ctx.lineTo(cx - rad * 0.9, cy);
          ctx.closePath();
        } else if (preset === 'feathers') {
          ctx.ellipse(cx, cy, rad * 0.62, rad * 1.05, 0, 0, Math.PI * 2);
        } else {
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();

        if (preset === 'dragonHide') {
          // Raised center armor keel ridge
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.0 * s;
          ctx.beginPath();
          ctx.moveTo(cx, cy - rad * 0.72);
          ctx.lineTo(cx, cy + rad * 0.72);
          ctx.stroke();
        } else if (preset === 'feathers') {
          // Feather central shaft + fine angled barb grooves
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6 * s;
          ctx.beginPath();
          ctx.moveTo(cx, cy - rad * 0.85);
          ctx.lineTo(cx, cy + rad * 0.85);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(40,40,40,0.45)';
          ctx.lineWidth = 1.0 * s;
          for (let b = -3; b <= 3; b++) {
            const by = cy + b * rad * 0.22;
            ctx.beginPath();
            ctx.moveTo(cx, by);
            ctx.lineTo(cx - rad * 0.48, by + rad * 0.16);
            ctx.moveTo(cx, by);
            ctx.lineTo(cx + rad * 0.48, by + rad * 0.16);
            ctx.stroke();
          }
        }
      }
    }
  } else if (preset === 'crackedRock') {
    ctx.fillStyle = '#1E1E1E';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 85; i++) {
      const x = hash2(i, 2) * size;
      const y = hash2(i, 6) * size;
      const w = (12 + hash2(i, 10) * 20) * s;
      const h = w * (0.65 + hash2(i, 18) * 0.45);
      const shade = Math.round(135 + hash2(i, 14) * 115);
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const px = x + ox;
          const py = y + oy;
          if (px < -w || px > size + w || py < -h || py > size + h) continue;
          const grad = ctx.createLinearGradient(px, py, px + w, py + h);
          grad.addColorStop(0, `rgb(${Math.min(255, shade + 28)},${Math.min(255, shade + 28)},${Math.min(255, shade + 28)})`);
          grad.addColorStop(0.75, `rgb(${shade},${shade},${shade})`);
          grad.addColorStop(1, `rgb(${Math.max(40, shade - 55)},${Math.max(40, shade - 55)},${Math.max(40, shade - 55)})`);
          ctx.fillStyle = grad;
          ctx.strokeStyle = '#141414';
          ctx.lineWidth = 2.4 * s;
          ctx.fillRect(px, py, w, h);
          ctx.strokeRect(px, py, w, h);
        }
      }
    }
  } else if (preset === 'wovenCloth') {
    ctx.fillStyle = '#202020';
    ctx.fillRect(0, 0, size, size);
    const step = Math.round(12 * s);
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const horiz = ((Math.round(x / step) + Math.round(y / step)) % 2) === 0;
        const grad = horiz
          ? ctx.createLinearGradient(x, y, x, y + step)
          : ctx.createLinearGradient(x, y, x + step, y);
        grad.addColorStop(0, '#383838');
        grad.addColorStop(0.5, '#F2F2F2');
        grad.addColorStop(1, '#383838');
        ctx.fillStyle = grad;
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
  }
  return canvas;
}

/**
 * Converts a tileable grayscale height canvas into a crisp wrap-around
 * Sobel tangent-space normal map canvas for WebGL & WebGPU PBR relief.
 */
function buildNormalCanvasFromHeightCanvas(
  srcCanvas: HTMLCanvasElement,
  strength = 4.2
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return null;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return null;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    const idx = (wy * w + wx) * 4;
    return (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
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

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export function getSeamlessBumpTexture(preset: SeamlessBumpPresetId): THREE.CanvasTexture | null {
  const hit = cachedBumpTextures.get(preset);
  if (hit) return hit;
  const canvas = renderSeamlessBumpCanvas(preset, 256);
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4.5, 4.5);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedBumpTextures.set(preset, tex);
  return tex;
}

export function getSeamlessNormalTexture(preset: SeamlessBumpPresetId): THREE.CanvasTexture | null {
  if (preset === 'smooth') return null;
  const hit = cachedNormalTextures.get(preset);
  if (hit) return hit;
  const heightCanvas = renderSeamlessBumpCanvas(preset, 256);
  if (!heightCanvas) return null;
  const normalCanvas = buildNormalCanvasFromHeightCanvas(heightCanvas, 4.5);
  if (!normalCanvas) return null;
  const tex = new THREE.CanvasTexture(normalCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4.5, 4.5);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedNormalTextures.set(preset, tex);
  return tex;
}

const cachedOverlayAlbedoTextures = new Map<SeamlessBumpPresetId, THREE.CanvasTexture>();

function getSeamlessPatternAlbedoTexture(preset: SeamlessBumpPresetId): THREE.CanvasTexture | null {
  if (preset === 'smooth') return null;
  const hit = cachedOverlayAlbedoTextures.get(preset);
  if (hit) return hit;
  const src = renderSeamlessBumpCanvas(preset, 256);
  if (!src) return null;
  // Subtle crevice AO shading (0.76..1.0) so vertex/base colors stay rich while recessed seams read crisply
  const canvas = document.createElement('canvas');
  canvas.width = src.width;
  canvas.height = src.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 0.28;
  ctx.drawImage(src, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4.5, 4.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedOverlayAlbedoTextures.set(preset, tex);
  return tex;
}

/**
 * Ensures any SDF / Marching Cubes geometry has valid non-zero box-projected UVs
 * so seamless bump maps, dragon scales, and custom uploaded textures wrap cleanly.
 */
function ensureBoxProjectedUvs(geo: THREE.BufferGeometry): void {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  if (!pos) return;
  const existingUv = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (existingUv && existingUv.count === pos.count) {
    let hasNonZero = false;
    const step = Math.max(1, Math.floor(pos.count / 32));
    for (let i = 0; i < pos.count; i += step) {
      if (Math.abs(existingUv.getX(i)) > 1e-4 || Math.abs(existingUv.getY(i)) > 1e-4) {
        hasNonZero = true;
        break;
      }
    }
    if (hasNonZero) return;
  }
  const existingArray =
    existingUv instanceof THREE.BufferAttribute &&
    existingUv.count === pos.count &&
    existingUv.itemSize === 2 &&
    existingUv.array instanceof Float32Array
      ? existingUv.array
      : null;
  const uvs = existingArray ?? new Float32Array(pos.count * 2);
  const scale = 0.72;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = norm ? Math.abs(norm.getX(i)) : 0;
    const ny = norm ? Math.abs(norm.getY(i)) : 1;
    const nz = norm ? Math.abs(norm.getZ(i)) : 0;
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else if (nx >= ny && nx >= nz) {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    } else {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }
  if (existingArray && existingUv) {
    existingUv.needsUpdate = true;
  } else {
    const uvAttr = new THREE.BufferAttribute(uvs, 2);
    uvAttr.needsUpdate = true;
    geo.setAttribute('uv', uvAttr);
  }
}

const uploadedTexCache = new Map<string, THREE.Texture>();
const uploadedTexPending = new Set<string>();
const uploadedNormalCache = new Map<string, THREE.CanvasTexture>();
const uploadedNormalPending = new Set<string>();

function getOrLoadUploadedTexture(
  dataUrl: string,
  isColor: boolean,
  onReady?: () => void
): THREE.Texture | null {
  const key = `${isColor ? 'c' : 'b'}:${dataUrl.slice(0, 64)}:${dataUrl.length}`;
  const hit = uploadedTexCache.get(key);
  if (hit) return hit;
  if (!uploadedTexPending.has(key)) {
    uploadedTexPending.add(key);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      uploadedTexPending.delete(key);
      const tex = new THREE.Texture(img);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3.5, 3.5);
      tex.anisotropy = 8;
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      uploadedTexCache.set(key, tex);
      onReady?.();
    };
    img.onerror = () => {
      uploadedTexPending.delete(key);
    };
    img.src = dataUrl;
  }
  return null;
}

/**
 * Loads a user-uploaded seamless bump or normal image and returns a tangent-space normal map.
 * Auto-detects if the image is already a blue/purple tangent-space normal map; otherwise converts
 * its grayscale height channel via a 3x3 wrap-around Sobel filter for crisp 3D relief.
 */
function getOrLoadUploadedNormalTexture(
  dataUrl: string,
  onReady?: () => void
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `n:${dataUrl.slice(0, 64)}:${dataUrl.length}`;
  const hit = uploadedNormalCache.get(key);
  if (hit) return hit;

  if (!uploadedNormalPending.has(key)) {
    uploadedNormalPending.add(key);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      uploadedNormalPending.delete(key);
      const dim = 256;
      const work = document.createElement('canvas');
      work.width = dim;
      work.height = dim;
      const wCtx = work.getContext('2d');
      if (!wCtx) return;
      wCtx.drawImage(img, 0, 0, dim, dim);
      const data = wCtx.getImageData(0, 0, dim, dim).data;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let samples = 0;
      for (let i = 0; i < data.length; i += 64) {
        sumR += data[i];
        sumG += data[i + 1];
        sumB += data[i + 2];
        samples++;
      }
      const meanR = sumR / Math.max(1, samples);
      const meanG = sumG / Math.max(1, samples);
      const meanB = sumB / Math.max(1, samples);
      const alreadyNormalMap = meanB > 180 && meanB - meanR > 45 && meanB - meanG > 45;
      const finalCanvas = alreadyNormalMap
        ? work
        : buildNormalCanvasFromHeightCanvas(work, 4.8) ?? work;
      const tex = new THREE.CanvasTexture(finalCanvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3.5, 3.5);
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      uploadedNormalCache.set(key, tex);
      onReady?.();
    };
    img.onerror = () => {
      uploadedNormalPending.delete(key);
    };
    img.src = dataUrl;
  }
  return null;
}

const SKIP_TEXTURE_MESH_RE =
  /fur|hair|whisker|eyeball|sclera|iris|pupil|spec|eyelash|mouth|fang|teeth|tongue|previewgripprop|chareye|nostril|brow/i;

function shouldSkipTextureMesh(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.isWardrobeGarment) return true;
    const n = cur.name || '';
    if (n && SKIP_TEXTURE_MESH_RE.test(n)) return true;
    cur = cur.parent;
  }
  return false;
}

type PbrLikeMaterial = THREE.MeshStandardMaterial & {
  isMeshStandardMaterial?: boolean;
  isMeshStandardNodeMaterial?: boolean;
  isMeshPhysicalMaterial?: boolean;
  isMeshPhysicalNodeMaterial?: boolean;
  diffuseRoughness?: number;
};

function isPbrStandardLikeMaterial(mat: THREE.Material | null | undefined): mat is PbrLikeMaterial {
  if (!mat) return false;
  if (mat instanceof THREE.MeshStandardMaterial) return true;
  const m = mat as PbrLikeMaterial;
  return Boolean(
    m.isMeshStandardMaterial ||
      m.isMeshStandardNodeMaterial ||
      m.isMeshPhysicalMaterial ||
      m.isMeshPhysicalNodeMaterial
  );
}

/**
 * Applies live PBR Texture Studio settings (Matte-Gloss, Metallic, Glow, Seamless Bump/Normal & Color Maps)
 * across a creature or character 3D mesh root (supporting both classic MeshStandardMaterial and WebGPU
 * MeshStandardNodeMaterial / MeshPhysicalNodeMaterial), preserving glossy eyes/teeth and auto-generating UVs when needed.
 */
export function applyPbrTextureToObject3D(
  root: THREE.Object3D | null | undefined,
  settings: CreatureTextureSettings
): void {
  if (!root) return;
  const depthNorm = THREE.MathUtils.clamp(settings.bumpDepth / 0.08, 0, 1);
  const hasBump = Boolean(settings.customBumpDataUrl) || settings.bumpPreset !== 'smooth';
  const reapply = () => applyPbrTextureToObject3D(root, settings);

  const normalTex =
    hasBump && depthNorm > 0.001
      ? settings.customBumpDataUrl
        ? getOrLoadUploadedNormalTexture(settings.customBumpDataUrl, reapply)
        : getSeamlessNormalTexture(settings.bumpPreset)
      : null;

  const colorTex = settings.customColorDataUrl
    ? getOrLoadUploadedTexture(settings.customColorDataUrl, true, reapply)
    : settings.bumpPreset !== 'smooth' && depthNorm > 0.001
      ? getSeamlessPatternAlbedoTexture(settings.bumpPreset)
      : null;

  const normalStrength = depthNorm * 3.0;
  const clampedRough = THREE.MathUtils.clamp(settings.roughness, 0.04, 1.0);
  const clampedMetal = THREE.MathUtils.clamp(settings.metalness, 0, 1);
  const glossyEnv = THREE.MathUtils.lerp(1.9, 0.52, clampedRough);
  const envIntensity =
    clampedMetal > 0.05 ? Math.max(glossyEnv, 1.2 + clampedMetal * 1.15) : glossyEnv;
  const safeGlowHex = /^#[0-9a-fA-F]{6}$/.test(settings.color) ? settings.color : '#FFFFFF';
  const clampedGlow = THREE.MathUtils.clamp(settings.emissiveGlow, 0, 1);

  root.traverse((obj: THREE.Object3D) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (shouldSkipTextureMesh(obj)) return;
    if (normalTex || colorTex) {
      ensureBoxProjectedUvs(obj.geometry);
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!isPbrStandardLikeMaterial(mat)) continue;

      mat.roughness = clampedRough;
      mat.roughnessMap = null;
      mat.metalness = clampedMetal;
      mat.metalnessMap = null;
      mat.envMapIntensity = envIntensity;
      if (typeof mat.diffuseRoughness === 'number') {
        mat.diffuseRoughness = THREE.MathUtils.lerp(0.0, 0.85, clampedRough);
      }

      if (mat.emissive && typeof mat.emissive.set === 'function') {
        if (clampedGlow > 0.001) {
          mat.emissive.set(safeGlowHex);
          mat.emissiveIntensity = clampedGlow * 1.55;
        } else {
          mat.emissive.set('#000000');
          mat.emissiveIntensity = 0;
        }
      }

      if (normalTex) {
        mat.normalMap = normalTex;
        mat.normalMapType = THREE.TangentSpaceNormalMap;
        if (mat.normalScale && typeof mat.normalScale.set === 'function') {
          mat.normalScale.set(normalStrength, normalStrength);
        }
        mat.bumpMap = null;
        mat.bumpScale = 0;
      } else {
        mat.normalMap = null;
        if (mat.normalScale && typeof mat.normalScale.set === 'function') {
          mat.normalScale.set(1, 1);
        }
        mat.bumpMap = null;
        mat.bumpScale = 0;
      }

      if (colorTex) {
        mat.map = colorTex;
      } else if (!settings.customColorDataUrl) {
        mat.map = null;
      }

      mat.needsUpdate = true;
    }
  });
}

function getSeamlessBumpPreviewUrl(preset: SeamlessBumpPresetId): string {
  const hit = cachedBumpDataUrls.get(preset);
  if (hit) return hit;
  const canvas = renderSeamlessBumpCanvas(preset, 64);
  const url = canvas ? canvas.toDataURL() : '';
  cachedBumpDataUrls.set(preset, url);
  return url;
}

// Shared in-app clipboard for instant 1-click Color Copy/Paste across body parts
let copiedColorHex = '#D4A36A';

export interface CreatureTextureModalProps {
  open: boolean;
  partLabel: string;
  settings: CreatureTextureSettings;
  onChange: (next: CreatureTextureSettings) => void;
  onApplyToAllParts: (settings: CreatureTextureSettings) => void;
  onClose: () => void;
}

export const CreatureTextureModal: React.FC<CreatureTextureModalProps> = ({
  open,
  partLabel,
  settings,
  onChange,
  onApplyToAllParts,
  onClose,
}) => {
  const colorFileRef = useRef<HTMLInputElement | null>(null);
  const bumpFileRef = useRef<HTMLInputElement | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const previews = useMemo(
    () =>
      SEAMLESS_BUMP_LIBRARY.map((item) => ({
        ...item,
        previewUrl: getSeamlessBumpPreviewUrl(item.id),
      })),
    []
  );

  if (!open) return null;

  const handleUploadImage = (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'customColorDataUrl' | 'customBumpDataUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({
          ...settings,
          [field]: reader.result,
          ...(field === 'customBumpDataUrl'
            ? { bumpDepth: Math.max(0.048, settings.bumpDepth) }
            : {}),
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="pointer-events-auto fixed top-14 right-3 bottom-3 z-[70] w-[360px] sm:w-[410px] max-w-[calc(100vw-24px)] rounded-3xl overflow-hidden border-[3px] border-[#F3C454] bg-[#13261B] text-white shadow-[0_24px_60px_rgba(0,0,0,0.75)] flex flex-col">
      {/* Bold Black-on-Yellow ALL-CAPS Header */}
        <div className="shrink-0 px-4 py-3 bg-[#F3C454] text-[#171C18] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers size={18} strokeWidth={2.8} />
            <span className="text-sm font-display font-black uppercase tracking-wider">
              TEXTURE · {partLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-black/15 hover:bg-black/25 text-[#171C18]"
            aria-label="Close Texture Studio"
          >
            <X size={16} strokeWidth={3} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* 1. MAIN COLOR + COPY/PASTE + SEAMLESS COLOR IMAGE UPLOAD */}
          <div className="p-3 rounded-2xl bg-black/25 border border-[#365B43] space-y-2.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-[#F3C454]">
              1. Main Color &amp; Seamless Color Map
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={settings.color}
                onChange={(e) => onChange({ ...settings, color: e.target.value })}
                className="w-12 h-10 rounded-xl border-2 border-white/40 cursor-pointer shrink-0 bg-transparent"
              />
              <input
                type="text"
                value={settings.color.toUpperCase()}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  if (/^#[0-9a-fA-F]{0,6}$/.test(v)) {
                    onChange({ ...settings, color: v });
                  }
                }}
                className="w-24 px-2.5 py-2 rounded-xl bg-[#0D1A12] border border-[#365B43] text-xs font-mono font-bold text-white"
              />
              <button
                type="button"
                onClick={() => {
                  copiedColorHex = settings.color;
                  if (navigator.clipboard) void navigator.clipboard.writeText(settings.color).catch(() => {});
                  setCopiedNotice(true);
                  window.setTimeout(() => setCopiedNotice(false), 1400);
                }}
                className="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-extrabold inline-flex items-center gap-1"
                title="Copy color hex"
              >
                {copiedNotice ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                <span>{copiedNotice ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  let hex = copiedColorHex;
                  try {
                    const clip = await navigator.clipboard?.readText();
                    if (clip && /^#[0-9a-fA-F]{6}$/.test(clip.trim())) hex = clip.trim();
                  } catch {
                    // Use in-app copiedColorHex fallback
                  }
                  onChange({ ...settings, color: hex });
                }}
                className="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-extrabold inline-flex items-center gap-1"
                title="Paste copied color"
              >
                <Clipboard size={13} />
                <span>Paste</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <input
                ref={colorFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleUploadImage(e, 'customColorDataUrl')}
              />
              <button
                type="button"
                onClick={() => colorFileRef.current?.click()}
                className="flex-1 py-1.5 px-3 rounded-xl bg-[#1D3B2A] hover:bg-[#254C36] border border-[#3F6E51] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <Upload size={13} />
                <span>
                  {settings.customColorDataUrl
                    ? 'Change Seamless Color Texture'
                    : 'Load Seamless Color Texture'}
                </span>
              </button>
              {settings.customColorDataUrl && (
                <button
                  type="button"
                  onClick={() => onChange({ ...settings, customColorDataUrl: null })}
                  className="px-2.5 py-1.5 rounded-xl bg-red-500/20 text-red-300 text-xs font-bold"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* 2. MATTE <-> GLOSS + EXTRA PBR CHANNELS (METALLIC & GLOW) */}
          <div className="p-3 rounded-2xl bg-black/25 border border-[#365B43] space-y-2.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-[#F3C454]">
              2. Surface Finish (PBR Channels)
            </div>
            <label className="block space-y-1">
              <div className="flex justify-between text-xs font-extrabold">
                <span>Matte ↔ Gloss</span>
                <span className="text-amber-300">
                  {settings.roughness > 0.75
                    ? 'Matte'
                    : settings.roughness < 0.3
                      ? 'Glossy'
                      : 'Satin'} ({Math.round((1 - settings.roughness) * 100)}%)
                </span>
              </div>
              <input
                type="range"
                min={0.05}
                max={1.0}
                step={0.02}
                value={1.05 - settings.roughness}
                onChange={(e) =>
                  onChange({ ...settings, roughness: Number((1.05 - Number(e.target.value)).toFixed(2)) })
                }
                className="w-full accent-[#F3C454]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-[#CBE0D2]">
                  <span>Metallic</span>
                  <span>{Math.round(settings.metalness * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.metalness}
                  onChange={(e) => onChange({ ...settings, metalness: Number(e.target.value) })}
                  className="w-full accent-[#F3C454]"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-[#CBE0D2]">
                  <span>Glow (Emissive)</span>
                  <span>{Math.round(settings.emissiveGlow * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.emissiveGlow}
                  onChange={(e) => onChange({ ...settings, emissiveGlow: Number(e.target.value) })}
                  className="w-full accent-[#F3C454]"
                />
              </label>
            </div>
          </div>

          {/* 3. SEAMLESS BUMP / NORMAL LIBRARY + CUSTOM BUMP UPLOAD */}
          <div className="p-3 rounded-2xl bg-black/25 border border-[#365B43] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#F3C454]">
                3. Seamless Bump / Surface Texture
              </span>
              <span className="text-[10px] font-bold text-[#CBE0D2]">
                Depth: {Math.round((settings.bumpDepth / 0.08) * 100)}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {previews.map((item) => {
                const active = !settings.customBumpDataUrl && settings.bumpPreset === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...settings,
                        bumpPreset: item.id,
                        customBumpDataUrl: null,
                        bumpDepth: item.id === 'smooth' ? 0 : Math.max(0.048, settings.bumpDepth),
                      })
                    }
                    className={`p-1.5 rounded-xl border-2 flex flex-col items-center gap-1 transition ${
                      active
                        ? 'border-[#F3C454] bg-[#F3C454]/20 scale-[1.03]'
                        : 'border-[#365B43]/60 bg-black/20 hover:border-[#F3C454]/70'
                    }`}
                    title={item.blurb}
                  >
                    {item.previewUrl ? (
                      <img
                        src={item.previewUrl}
                        alt={item.label}
                        className="w-10 h-10 rounded-lg object-cover border border-white/20"
                      />
                    ) : (
                      <span className="text-xl">{item.emoji}</span>
                    )}
                    <span className="text-[10px] font-extrabold text-center leading-tight">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <input
              type="range"
              min={0}
              max={0.08}
              step={0.004}
              value={settings.bumpDepth}
              onChange={(e) => onChange({ ...settings, bumpDepth: Number(e.target.value) })}
              className="w-full accent-[#F3C454]"
            />

            <div className="flex items-center justify-between gap-2">
              <input
                ref={bumpFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleUploadImage(e, 'customBumpDataUrl')}
              />
              <button
                type="button"
                onClick={() => bumpFileRef.current?.click()}
                className="flex-1 py-1.5 px-3 rounded-xl bg-[#1D3B2A] hover:bg-[#254C36] border border-[#3F6E51] text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
              >
                <Upload size={13} />
                <span>
                  {settings.customBumpDataUrl
                    ? 'Change Custom Seamless Bump Map'
                    : 'Load Own Seamless Bump Map'}
                </span>
              </button>
              {settings.customBumpDataUrl && (
                <button
                  type="button"
                  onClick={() => onChange({ ...settings, customBumpDataUrl: null })}
                  className="px-2.5 py-1.5 rounded-xl bg-red-500/20 text-red-300 text-xs font-bold"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer: Apply to All Parts + Done */}
        <div className="shrink-0 px-4 py-3 bg-[#0D1A12] border-t border-[#365B43] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onApplyToAllParts(settings);
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-[#2BB673] hover:bg-[#35C982] border-2 border-[#264733] text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 shadow"
          >
            <Sparkles size={14} />
            <span>Apply to All Parts</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#F3C454] hover:bg-[#FDE047] text-[#171C18] text-xs font-black uppercase tracking-wide shadow"
          >
            Done
          </button>
        </div>
    </div>
  );
};
