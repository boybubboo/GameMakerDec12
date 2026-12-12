import React from 'react';
import {
  Home,
  Mountain,
  Save,
  Sparkles,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import {
  WORLD_BUILDER_CATEGORIES,
  type WorldBuilderCategory,
} from '../../utils/world/inGameWorldBuilder';

interface WorldBuilderLauncherBarProps {
  activeCategory: WorldBuilderCategory | null;
  dirtyEditCount: number;
  onSelectCategory: (cat: WorldBuilderCategory) => void;
  onSaveToLevel: () => void;
  onClose: () => void;
}

function CategoryGlyph({ id }: { id: WorldBuilderCategory }) {
  switch (id) {
    case 'buildings':
      return <Home className="w-7 h-7" strokeWidth={1.85} />;
    case 'terrain':
      return <Mountain className="w-7 h-7" strokeWidth={1.85} />;
    case 'water':
      return <Waves className="w-7 h-7" strokeWidth={1.85} />;
    case 'flora':
      return <Trees className="w-7 h-7" strokeWidth={1.85} />;
    case 'fx':
      return <Sparkles className="w-7 h-7" strokeWidth={1.85} />;
  }
}

export const WorldBuilderLauncherBar: React.FC<WorldBuilderLauncherBarProps> = ({
  activeCategory,
  dirtyEditCount,
  onSelectCategory,
  onSaveToLevel,
  onClose,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 pointer-events-none flex flex-col items-center justify-center px-4"
      role="dialog"
      aria-label="In-Game World Builder Categories"
      data-testid="world-builder-launcher"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Separated Floating Row of 5 Sculpted Category Icons across the middle of the screen */}
      <div className="pointer-events-auto flex flex-wrap sm:flex-nowrap items-center justify-center gap-3.5 sm:gap-5">
        {WORLD_BUILDER_CATEGORIES.map((cat) => {
          const isCurrent = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.id)}
              aria-label={`Open ${cat.label} builder (${cat.subtitle})`}
              className="group relative flex flex-col items-center w-[112px] sm:w-[126px] px-3 py-4 rounded-2xl border-2 transition-all duration-150 ease-out hover:-translate-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f6c166] cursor-pointer"
              style={{
                background: isCurrent
                  ? 'linear-gradient(180deg, rgba(66, 39, 20, 0.98) 0%, rgba(30, 16, 8, 0.98) 100%)'
                  : 'linear-gradient(180deg, rgba(42, 24, 13, 0.96) 0%, rgba(22, 12, 6, 0.97) 100%)',
                borderColor: isCurrent ? cat.accentHex : '#82542a',
                boxShadow: isCurrent
                  ? `0 18px 40px rgba(0, 0, 0, 0.78), 0 0 0 1px ${cat.accentHex}88`
                  : '0 14px 34px rgba(0, 0, 0, 0.72)',
              }}
            >
              {/* Quiet Key Hint Corner */}
              <span
                className="absolute top-2 right-2.5 text-[10px] font-mono tabular-nums font-bold opacity-75 group-hover:opacity-100"
                style={{ color: '#e8cfa0' }}
              >
                {cat.keyHint}
              </span>

              {/* Sculpted Icon Medallion */}
              <div
                className="w-14 h-14 rounded-xl flex items-center justify-center border transition-transform duration-150 group-hover:scale-105 mb-2.5"
                style={{
                  backgroundColor: 'rgba(20, 10, 5, 0.92)',
                  borderColor: `${cat.accentHex}70`,
                  color: cat.accentHex,
                  boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.65)',
                }}
              >
                <CategoryGlyph id={cat.id} />
              </div>

              <span className="text-[13px] font-bold tracking-tight text-[#faedd4] whitespace-nowrap">
                {cat.label}
              </span>
              <span className="mt-0.5 text-[10px] leading-snug text-center text-[#cfb692] line-clamp-2">
                {cat.subtitle}
              </span>
            </button>
          );
        })}
      </div>

      {/* Minimal Action & Shortcut Strip Below Floating Icons */}
      <div
        className="pointer-events-auto mt-5 flex items-center gap-3 px-4 py-2 rounded-xl border border-[#82542a]/80 text-xs text-[#e8cfa0]"
        style={{
          backgroundColor: 'rgba(26, 14, 7, 0.95)',
          boxShadow: '0 10px 28px rgba(0,0,0,0.65)',
        }}
      >
        <span className="text-[11px] text-[#cfb692] whitespace-nowrap">
          Keys 1–5 to pick a category · B or Esc to return
        </span>

        {dirtyEditCount > 0 && (
          <>
            <span className="text-[#82542a]" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={onSaveToLevel}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#e09f3e] text-[#1a0f07] font-bold text-[11px] hover:bg-[#f6c166] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save to Level ({dirtyEditCount})</span>
            </button>
          </>
        )}

        <span className="text-[#82542a]" aria-hidden="true">·</span>
        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-[#faedd4] hover:bg-[#432614] text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Close world builder launcher"
        >
          <X className="w-3.5 h-3.5" />
          <span>Close</span>
        </button>
      </div>
    </div>
  );
};
