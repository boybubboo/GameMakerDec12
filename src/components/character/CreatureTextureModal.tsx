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

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function renderSeamlessBumpCanvas(preset: SeamlessBumpPresetId, size = 128): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  if (preset === 'smooth') {
    for (let i = 0; i < 180; i++) {
      const x = hash2(i, 1) * size;
      const y = hash2(i, 2) * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(136,136,136,0.2)' : 'rgba(120,120,120,0.2)';
      ctx.fillRect(x, y, 4, 4);
    }
  } else if (preset === 'skinPores') {
    for (let i = 0; i < 650; i++) {
      const x = hash2(i, 3) * size;
      const y = hash2(i, 7) * size;
      const r = 0.8 + hash2(i, 11) * 1.4;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(92,92,92,0.55)' : 'rgba(162,162,162,0.35)';
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (preset === 'furGrain' || preset === 'treeBark') {
    const strokes = preset === 'treeBark' ? 220 : 480;
    for (let i = 0; i < strokes; i++) {
      const x = hash2(i, 5) * size;
      const y = hash2(i, 9) * size;
      const len = preset === 'treeBark' ? 28 + hash2(i, 13) * 34 : 12 + hash2(i, 13) * 16;
      const w = preset === 'treeBark' ? 3.2 : 1.5;
      const shade = Math.round(95 + hash2(i, 17) * 135);
      ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.beginPath();
          ctx.moveTo(x + ox, y + oy);
          ctx.lineTo(x + ox + (hash2(i, 21) - 0.5) * 4, y + oy + len);
          ctx.stroke();
        }
      }
    }
  } else if (preset === 'woolFleece') {
    for (let i = 0; i < 260; i++) {
      const x = hash2(i, 4) * size;
      const y = hash2(i, 8) * size;
      const r = 4 + hash2(i, 12) * 6;
      ctx.strokeStyle = 'rgba(225,225,225,0.65)';
      ctx.lineWidth = 2.4;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, r, 0, Math.PI * 1.6);
          ctx.stroke();
        }
      }
    }
  } else if (preset === 'reptileScales' || preset === 'dragonHide' || preset === 'feathers') {
    const cols = preset === 'dragonHide' ? 6 : 8;
    const rows = preset === 'dragonHide' ? 6 : 8;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = -1; r <= rows + 1; r++) {
      const xOff = r % 2 === 0 ? 0 : cw * 0.5;
      for (let c = -1; c <= cols + 1; c++) {
        const cx = c * cw + xOff;
        const cy = r * ch;
        const rad = cw * 0.54;
        ctx.fillStyle = '#D4D4D4';
        ctx.strokeStyle = '#2B2B2B';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        if (preset === 'dragonHide') {
          ctx.moveTo(cx, cy - rad * 0.95);
          ctx.lineTo(cx + rad * 0.85, cy);
          ctx.lineTo(cx, cy + rad * 1.05);
          ctx.lineTo(cx - rad * 0.85, cy);
          ctx.closePath();
        } else {
          ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
      }
    }
  } else if (preset === 'crackedRock') {
    for (let i = 0; i < 90; i++) {
      const x = hash2(i, 2) * size;
      const y = hash2(i, 6) * size;
      const s = 10 + hash2(i, 10) * 18;
      const shade = Math.round(80 + hash2(i, 14) * 120);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.strokeStyle = '#303030';
      ctx.lineWidth = 1.6;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.fillRect(x + ox, y + oy, s, s * 0.8);
          ctx.strokeRect(x + ox, y + oy, s, s * 0.8);
        }
      }
    }
  } else if (preset === 'wovenCloth') {
    const step = 8;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const alt = ((x / step) + (y / step)) % 2 === 0;
        ctx.fillStyle = alt ? '#CFCFCF' : '#646464';
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
  }
  return canvas;
}

export function getSeamlessBumpTexture(preset: SeamlessBumpPresetId): THREE.CanvasTexture | null {
  const hit = cachedBumpTextures.get(preset);
  if (hit) return hit;
  const canvas = renderSeamlessBumpCanvas(preset, 128);
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.needsUpdate = true;
  cachedBumpTextures.set(preset, tex);
  return tex;
}

const cachedOverlayAlbedoTextures = new Map<SeamlessBumpPresetId, THREE.CanvasTexture>();

function getSeamlessPatternAlbedoTexture(preset: SeamlessBumpPresetId): THREE.CanvasTexture | null {
  if (preset === 'smooth') return null;
  const hit = cachedOverlayAlbedoTextures.get(preset);
  if (hit) return hit;
  const src = renderSeamlessBumpCanvas(preset, 128);
  if (!src) return null;
  // Soften grayscale bump into a bright high-key shading pattern (0.72..1.0) so vertex/base colors stay rich while scales/bark/rock pop crisply!
  const canvas = document.createElement('canvas');
  canvas.width = src.width;
  canvas.height = src.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 0.36;
  ctx.drawImage(src, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  const uvs = new Float32Array(pos.count * 2);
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
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

const uploadedTexCache = new Map<string, THREE.Texture>();

function getOrLoadUploadedTexture(dataUrl: string, isColor: boolean): THREE.Texture {
  const key = `${isColor ? 'c' : 'b'}:${dataUrl.slice(0, 64)}:${dataUrl.length}`;
  const hit = uploadedTexCache.get(key);
  if (hit) return hit;
  const tex = new THREE.TextureLoader().load(dataUrl, (t) => {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3.2, 3.2);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.2, 3.2);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  uploadedTexCache.set(key, tex);
  return tex;
}

/**
 * Applies live PBR Texture Studio settings (Matte-Gloss, Metallic, Glow, Seamless Bump & Color Maps)
 * across an entire creature or character 3D mesh root, auto-generating box-projected UVs when needed.
 */
export function applyPbrTextureToObject3D(
  root: THREE.Object3D | null | undefined,
  settings: CreatureTextureSettings
): void {
  if (!root) return;
  const bumpTex = settings.customBumpDataUrl
    ? getOrLoadUploadedTexture(settings.customBumpDataUrl, false)
    : settings.bumpPreset !== 'smooth'
      ? getSeamlessBumpTexture(settings.bumpPreset)
      : null;
  const colorTex = settings.customColorDataUrl
    ? getOrLoadUploadedTexture(settings.customColorDataUrl, true)
    : settings.bumpPreset !== 'smooth'
      ? getSeamlessPatternAlbedoTexture(settings.bumpPreset)
      : null;

  root.traverse((obj: THREE.Object3D) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.name === 'MonsterFurSkinnedMesh' || obj.name.toLowerCase().includes('fur')) return;
    if (bumpTex || colorTex) {
      ensureBoxProjectedUvs(obj.geometry);
    }
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m instanceof THREE.MeshStandardMaterial) {
        m.roughness = settings.roughness;
        m.metalness = settings.metalness;
        m.emissive.set(settings.color);
        m.emissiveIntensity = settings.emissiveGlow * 0.65;
        if (bumpTex) {
          m.bumpMap = bumpTex;
          m.bumpScale = Math.max(0.025, settings.bumpDepth * 1.45);
        } else {
          m.bumpMap = null;
          m.bumpScale = 0;
        }
        if (colorTex) {
          m.map = colorTex;
        } else if (!settings.customColorDataUrl) {
          m.map = null;
        }
        m.needsUpdate = true;
      }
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
        onChange({ ...settings, [field]: reader.result });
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
                        bumpDepth: item.id === 'smooth' ? 0.005 : Math.max(0.025, settings.bumpDepth),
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
