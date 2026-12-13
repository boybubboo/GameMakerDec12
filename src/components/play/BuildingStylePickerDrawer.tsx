import React, { useMemo, useState } from 'react';
import { Check, Lock, Sparkles, X } from 'lucide-react';
import { COTTAGE_MATERIAL_SWATCHES } from '../../data/cottageBuildingCatalog';
import { getMaterialTexturePair } from '../../three/architecture/buildingBlocks';
import {
  BUILDING_STYLE_LOCK_PRESETS,
  type AiBuildingStyleLock,
  type LockedWindowStyle,
  type WeatheringMoodId,
} from '../../ai/buildingStyleLock';
import type { BuildingMaterialId } from '../../types/maker';

const materialCubeDataUrlCache = new Map<string, string>();
const materialFlatDataUrlCache = new Map<BuildingMaterialId, string>();

function getMaterialFlatThumbnail(materialId: BuildingMaterialId): string {
  const cached = materialFlatDataUrlCache.get(materialId);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';
  try {
    const pair = getMaterialTexturePair(materialId);
    const c = pair?.colorCanvas;
    if (c && c.width > 0 && c.height > 0) {
      const url = c.toDataURL('image/png');
      materialFlatDataUrlCache.set(materialId, url);
      return url;
    }
  } catch {
    // ignore
  }
  return '';
}

/**
 * Renders a crisp 3D isometric lit cube textured with the actual procedural material colorCanvas
 * from buildingBlocks.ts (cached per materialId+size, zero extra WebGL contexts!).
 */
function getMaterialCubeThumbnail(materialId: BuildingMaterialId, fallbackHex: string, size = 128): string {
  const key = `${materialId}_${size}`;
  const cached = materialCubeDataUrlCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  let texImg: HTMLCanvasElement | null = null;
  try {
    const pair = getMaterialTexturePair(materialId);
    if (pair?.colorCanvas && pair.colorCanvas.width > 0 && pair.colorCanvas.height > 0) {
      texImg = pair.colorCanvas;
    }
  } catch {
    texImg = null;
  }

  const cx = size * 0.5;
  const cy = size * 0.51;
  const r = size * 0.41;
  const dx = r * 0.866; // cos(30°)
  const dy = r * 0.5;   // sin(30°)

  // Soft ground shadow under the 3D cube
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.96, dx * 0.88, dy * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Helper: draw an affine-transformed textured quad for one isometric cube face
  const drawIsoFace = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    p3: [number, number],
    shadeOverlay: string
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.closePath();
    ctx.clip();

    if (texImg && texImg.width > 0 && texImg.height > 0) {
      // Map unit square [0..1, 0..1] -> parallelogram (p0, p1, p3)
      const ux = p1[0] - p0[0];
      const uy = p1[1] - p0[1];
      const vx = p3[0] - p0[0];
      const vy = p3[1] - p0[1];
      ctx.transform(ux / texImg.width, uy / texImg.width, vx / texImg.height, vy / texImg.height, p0[0], p0[1]);
      ctx.drawImage(texImg, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    } else {
      ctx.fillStyle = fallbackHex;
      ctx.fill();
    }

    // Directional lighting / shading pass per cube face
    ctx.fillStyle = shadeOverlay;
    ctx.fill();
    ctx.restore();
  };

  // Isometric cube vertices
  const top: [number, number] = [cx, cy - r];
  const topR: [number, number] = [cx + dx, cy - dy];
  const mid: [number, number] = [cx, cy];
  const topL: [number, number] = [cx - dx, cy - dy];
  const botL: [number, number] = [cx - dx, cy + dy];
  const bot: [number, number] = [cx, cy + r];
  const botR: [number, number] = [cx + dx, cy + dy];

  // Top face (sunlit), Left face (mid-tone), Right face (shaded)
  drawIsoFace(top, topR, mid, topL, 'rgba(255, 250, 235, 0.14)');
  drawIsoFace(topL, mid, bot, botL, 'rgba(18, 12, 8, 0.14)');
  drawIsoFace(mid, topR, botR, bot, 'rgba(10, 8, 12, 0.36)');

  // Subtle hand-beveled rim edges
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(topL[0], topL[1]);
  ctx.lineTo(mid[0], mid[1]);
  ctx.lineTo(topR[0], topR[1]);
  ctx.moveTo(mid[0], mid[1]);
  ctx.lineTo(bot[0], bot[1]);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(top[0], top[1]);
  ctx.lineTo(topR[0], topR[1]);
  ctx.lineTo(botR[0], botR[1]);
  ctx.lineTo(bot[0], bot[1]);
  ctx.lineTo(botL[0], botL[1]);
  ctx.lineTo(topL[0], topL[1]);
  ctx.closePath();
  ctx.stroke();

  const url = canvas.toDataURL('image/png');
  materialCubeDataUrlCache.set(key, url);
  return url;
}

const MaterialCubeIcon: React.FC<{ materialId: BuildingMaterialId; fallbackHex: string; checked: boolean }> = ({
  materialId,
  fallbackHex,
  checked,
}) => {
  const src = useMemo(() => getMaterialCubeThumbnail(materialId, fallbackHex), [materialId, fallbackHex]);
  return (
    <div className="relative w-11 h-11 shrink-0 rounded-lg bg-[#120904] border border-white/10 flex items-center justify-center overflow-hidden">
      {src ? (
        <img src={src} alt={materialId} className="w-10 h-10 object-contain drop-shadow" draggable={false} />
      ) : (
        <div className="w-7 h-7 rounded" style={{ backgroundColor: fallbackHex }} />
      )}
      {checked && (
        <div className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-[#facc15] border border-[#1f1605] flex items-center justify-center shadow">
          <Check size={10} className="text-slate-950 stroke-[3]" />
        </div>
      )}
    </div>
  );
};

export interface BuildingStylePickerDrawerProps {
  open: boolean;
  initialLock: AiBuildingStyleLock | null;
  onClose: () => void;
  onLockAndSendToAi: (lock: AiBuildingStyleLock) => void;
}

const WALL_SWATCHES = COTTAGE_MATERIAL_SWATCHES.filter(
  (m) => m.family === 'stone' || m.family === 'plaster' || m.family === 'brick' || m.family === 'wood'
);
const ROOF_SWATCHES = COTTAGE_MATERIAL_SWATCHES.filter((m) => m.family === 'roof' || m.id === 'crackedSlate');
const FOUNDATION_SWATCHES = COTTAGE_MATERIAL_SWATCHES.filter((m) => m.family === 'stone' || m.family === 'brick');

const MOOD_VALUES: Record<WeatheringMoodId, { label: string; weathering: number; mossiness: number }> = {
  fresh: { label: 'Fresh & Clean', weathering: 0.22, mossiness: 0.08 },
  livedIn: { label: 'Lived-In Craft', weathering: 0.56, mossiness: 0.42 },
  ancient: { label: 'Ancient & Mossy', weathering: 0.85, mossiness: 0.78 },
};

export const BuildingStylePickerDrawer: React.FC<BuildingStylePickerDrawerProps> = ({
  open,
  initialLock,
  onClose,
  onLockAndSendToAi,
}) => {
  const [draft, setDraft] = useState<AiBuildingStyleLock>(
    () =>
      initialLock ?? {
        ...BUILDING_STYLE_LOCK_PRESETS[0].lock,
      }
  );
  const [hoveredMatId, setHoveredMatId] = useState<BuildingMaterialId | null>(null);

  if (!open) return null;

  const hoveredSwatch = hoveredMatId
    ? COTTAGE_MATERIAL_SWATCHES.find((s) => s.id === hoveredMatId) ?? null
    : null;
  const hoveredCubeSrc = hoveredSwatch
    ? getMaterialCubeThumbnail(hoveredSwatch.id, hoveredSwatch.swatch, 240)
    : '';
  const hoveredFlatSrc = hoveredSwatch ? getMaterialFlatThumbnail(hoveredSwatch.id) : '';

  const pickWall = (id: BuildingMaterialId) => {
    const isStone = COTTAGE_MATERIAL_SWATCHES.find((s) => s.id === id)?.family === 'stone';
    const isWood = COTTAGE_MATERIAL_SWATCHES.find((s) => s.id === id)?.family === 'wood';
    setDraft((prev) => ({
      ...prev,
      presetName: undefined,
      wallMaterial: id,
      stylePack: isStone ? 'storybookStone' : isWood ? 'timberLodge' : 'woodlandCottage',
    }));
  };

  const pickMood = (mood: WeatheringMoodId) => {
    const m = MOOD_VALUES[mood];
    setDraft((prev) => ({
      ...prev,
      weatheringMood: mood,
      weathering: m.weathering,
      mossiness: m.mossiness,
    }));
  };

  const labelFor = (id: BuildingMaterialId) =>
    COTTAGE_MATERIAL_SWATCHES.find((s) => s.id === id)?.label ?? id;

  return (
    <>
      {/* Large Hover Preview Card showing high-res 3D Textured Cube + Close-Up Material Texture */}
      {hoveredSwatch && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[110] pointer-events-none rounded-2xl border-2 border-[#facc15]/80 bg-[#140b05]/96 backdrop-blur-md p-3 shadow-[0_20px_60px_rgba(0,0,0,0.85)] flex items-center gap-3.5 max-w-md">
          <div className="w-36 h-36 rounded-xl bg-[#0c0603] border border-[#683f1d]/70 flex items-center justify-center shrink-0 overflow-hidden">
            {hoveredCubeSrc && (
              <img
                src={hoveredCubeSrc}
                alt={hoveredSwatch.label}
                className="w-36 h-36 object-contain"
              />
            )}
          </div>
          {hoveredFlatSrc && (
            <div className="w-28 h-28 rounded-xl bg-[#0c0603] border border-[#683f1d]/70 overflow-hidden shrink-0">
              <img
                src={hoveredFlatSrc}
                alt={`${hoveredSwatch.label} closeup`}
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <div className="min-w-[130px] space-y-1">
            <span className="inline-block px-1.5 py-0.5 rounded bg-[#facc15]/20 text-[#fde047] text-[9px] font-extrabold uppercase">
              {hoveredSwatch.family}
            </span>
            <div className="text-sm font-extrabold text-[#faedd4] leading-tight">
              {hoveredSwatch.label}
            </div>
            <div className="text-[11px] text-[#d8c3a5] leading-snug">
              {hoveredSwatch.blurb}
            </div>
          </div>
        </div>
      )}

      <div className="fixed inset-x-3 bottom-24 z-[95] mx-auto max-w-4xl rounded-2xl border border-[#e3a857]/60 bg-[#1c1008]/96 backdrop-blur-md text-[#faedd4] shadow-2xl overflow-hidden flex flex-col max-h-[72vh] pointer-events-auto">
      {/* Header + 1-Tap Presets */}
      <div className="px-4 py-2.5 border-b border-[#683f1d]/60 bg-[#2a170c] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles size={15} className="text-[#f6c166]" />
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#f6c166]">
            Visual Material &amp; Style Picker for AI
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {BUILDING_STYLE_LOCK_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setDraft({ ...p.lock })}
              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition ${
                draft.presetName === p.lock.presetName
                  ? 'bg-[#e09f3e] text-[#1a0d06] border-[#fde047]'
                  : 'bg-[#1c1008] text-[#e6cfa8] border-[#683f1d]/70 hover:border-[#e09f3e]'
              }`}
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg bg-[#1c1008] hover:bg-[#381e0f] text-[#d8c3a5]"
            title="Collapse Drawer"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Scrollable Swatch Grids */}
      <div className="p-3.5 overflow-y-auto space-y-4">
        {/* 1) Wall Material */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#f6c166]">
              1. Wall Material (Tick One)
            </span>
            <span className="text-[10px] text-[#d8c3a5]">{labelFor(draft.wallMaterial)}</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-1.5">
            {WALL_SWATCHES.map((sw) => {
              const checked = draft.wallMaterial === sw.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => pickWall(sw.id)}
                  onMouseEnter={() => setHoveredMatId(sw.id)}
                  onMouseLeave={() => setHoveredMatId((cur) => (cur === sw.id ? null : cur))}
                  className={`p-1.5 rounded-xl border text-left flex items-center gap-2 transition ${
                    checked
                      ? 'bg-[#4a2b14] border-[#facc15] ring-1 ring-[#facc15]/60'
                      : 'bg-[#26150a] border-[#5d341b]/60 hover:border-[#a26835]'
                  }`}
                >
                  <MaterialCubeIcon materialId={sw.id} fallbackHex={sw.swatch} checked={checked} />
                  <span className="text-[10px] font-bold leading-tight line-clamp-2 text-[#faedd4]">
                    {sw.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2) Roof Material */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#f6c166]">
              2. Roof Material
            </span>
            <span className="text-[10px] text-[#d8c3a5]">{labelFor(draft.roofMaterial)}</span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            {ROOF_SWATCHES.map((sw) => {
              const checked = draft.roofMaterial === sw.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, presetName: undefined, roofMaterial: sw.id }))}
                  onMouseEnter={() => setHoveredMatId(sw.id)}
                  onMouseLeave={() => setHoveredMatId((cur) => (cur === sw.id ? null : cur))}
                  className={`p-1.5 rounded-xl border text-left flex items-center gap-2 transition ${
                    checked
                      ? 'bg-[#4a2b14] border-[#facc15] ring-1 ring-[#facc15]/60'
                      : 'bg-[#26150a] border-[#5d341b]/60 hover:border-[#a26835]'
                  }`}
                >
                  <MaterialCubeIcon materialId={sw.id} fallbackHex={sw.swatch} checked={checked} />
                  <span className="text-[10px] font-bold leading-tight line-clamp-2 text-[#faedd4]">
                    {sw.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3) Foundation Stone */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#f6c166]">
            3. Foundation Stone
          </span>
          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-1.5">
            {FOUNDATION_SWATCHES.slice(0, 6).map((sw) => {
              const checked = draft.foundationMaterial === sw.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, presetName: undefined, foundationMaterial: sw.id }))
                  }
                  onMouseEnter={() => setHoveredMatId(sw.id)}
                  onMouseLeave={() => setHoveredMatId((cur) => (cur === sw.id ? null : cur))}
                  className={`p-1.5 rounded-xl border text-left flex items-center gap-2 transition ${
                    checked
                      ? 'bg-[#4a2b14] border-[#facc15] ring-1 ring-[#facc15]/60'
                      : 'bg-[#26150a] border-[#5d341b]/60 hover:border-[#a26835]'
                  }`}
                >
                  <MaterialCubeIcon materialId={sw.id} fallbackHex={sw.swatch} checked={checked} />
                  <span className="text-[10px] font-bold leading-tight line-clamp-2 text-[#faedd4]">
                    {sw.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4) Doors, Windows & Weathering Mood */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 border-t border-[#683f1d]/40">
          <div className="space-y-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f6c166]">
              4. Door Type
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['arched', 'Arched Wood'],
                  ['hobbit', 'Round Hobbit'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, doorStyle: id }))}
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border transition ${
                    draft.doorStyle === id
                      ? 'bg-[#facc15] text-[#1f1605] border-[#fef08a]'
                      : 'bg-[#26150a] text-[#e6cfa8] border-[#5d341b]/60'
                  }`}
                >
                  {draft.doorStyle === id ? '✓ ' : ''}
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f6c166]">
              5. Window Type
            </span>
            <div className="grid grid-cols-2 gap-1">
              {(
                [
                  ['archedWindowWall', 'Arched'],
                  ['shutteredWindowWall', 'Shuttered'],
                  ['pictureBayWindowWall', 'Bay Window'],
                  ['roundWindowWall', 'Round'],
                ] as [LockedWindowStyle, string][]
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, windowStyle: id }))}
                  className={`py-1 px-2 rounded-lg text-[10px] font-bold border transition ${
                    draft.windowStyle === id
                      ? 'bg-[#facc15] text-[#1f1605] border-[#fef08a]'
                      : 'bg-[#26150a] text-[#e6cfa8] border-[#5d341b]/60'
                  }`}
                >
                  {draft.windowStyle === id ? '✓ ' : ''}
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f6c166]">
              6. Weathering &amp; Age
            </span>
            <div className="grid grid-cols-3 gap-1">
              {(['fresh', 'livedIn', 'ancient'] as WeatheringMoodId[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => pickMood(m)}
                  className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold border transition ${
                    draft.weatheringMood === m
                      ? 'bg-[#facc15] text-[#1f1605] border-[#fef08a]'
                      : 'bg-[#26150a] text-[#e6cfa8] border-[#5d341b]/60'
                  }`}
                >
                  {MOOD_VALUES[m].label.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Send to AI Bar */}
      <div className="px-4 py-2.5 border-t border-[#683f1d]/60 bg-[#2a170c] flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] text-[#e6cfa8] font-semibold">
          Locked: <strong className="text-[#fde047]">{labelFor(draft.wallMaterial)}</strong> walls •{' '}
          <strong className="text-[#fde047]">{labelFor(draft.roofMaterial)}</strong> roof •{' '}
          <strong className="text-[#fde047]">{MOOD_VALUES[draft.weatheringMood].label}</strong>
        </div>
        <button
          type="button"
          onClick={() => onLockAndSendToAi(draft)}
          className="px-4 py-1.5 rounded-xl text-xs font-extrabold bg-[#facc15] hover:bg-[#fde047] text-[#1f1605] flex items-center gap-1.5 shadow-md transition"
        >
          <Lock size={13} />
          Lock &amp; Send to AI →
        </button>
      </div>
    </div>
    </>
  );
};
