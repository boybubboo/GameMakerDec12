import React from 'react';
import { PackageOpen, Sparkles } from 'lucide-react';
import {
  buildChromeElementStyles,
  type ResolvedHudChromeElement,
} from '../../../utils/hud/hudChromeStyle';

export interface PlayInteractionPromptsProps {
  controlsActive: boolean;
  unlockedPowersCount: number;
  nearCraftingBench: boolean;
  isChestOpeningAnim: boolean;
  chestInteractPrompt: {
    label: string;
    isOpen: boolean;
    locked: boolean;
    lockedMessage?: string;
    itemCount: number;
  } | null;
  doorInteractPrompt: {
    label: string;
    isOpen: boolean;
    locked: boolean;
  } | null;
  harvestPrompt: {
    label: string;
    itemName: string;
    method: 'interact' | 'walkOver';
  } | null;
  sitPrompt: {
    label: string;
    isSitting: boolean;
  } | null;
  climbPrompt: {
    label: string;
    active: boolean;
  } | null;
  glidePrompt: 'ready' | 'readySecond' | 'gliding' | null;
  worldActionPrompt?: {
    kind:
      | 'rock'
      | 'boulder'
      | 'carryingRock'
      | 'carryingBoulder'
      | 'wallTorch'
      | 'treeFruit'
      | 'fallenApple'
      | 'choppingLog'
      | 'pullLever'
      | 'pullRope'
      | 'bed'
      | 'sleeping'
      | 'earthMound'
      | 'gardenPatch'
      | 'leafPile'
      | 'hugNpc'
      | 'bowDraw'
      | 'mountHorse'
      | 'ridingHorse'
      | 'holdDog'
      | 'holdingDog';
    label: string;
    detail?: string;
    hint?: string;
  } | null;
  isRpgMode?: boolean;
  promptChrome?: ResolvedHudChromeElement;
  showKeycaps?: boolean;
}

export const PlayInteractionPrompts: React.FC<PlayInteractionPromptsProps> = ({
  controlsActive,
  unlockedPowersCount,
  nearCraftingBench,
  isChestOpeningAnim,
  chestInteractPrompt,
  doorInteractPrompt,
  harvestPrompt,
  sitPrompt,
  climbPrompt,
  glidePrompt,
  worldActionPrompt = null,
  isRpgMode = false,
  promptChrome,
  showKeycaps = true,
}) => {
  if (!controlsActive) return null;

  const bottomClass = isRpgMode
    ? 'bottom-28'
    : unlockedPowersCount > 0
    ? 'bottom-32'
    : 'bottom-24';
  const effectiveGlidePrompt =
    isRpgMode && glidePrompt !== 'gliding' ? null : glidePrompt;
  const worldDetail = worldActionPrompt?.detail ?? worldActionPrompt?.hint;

  const chromeBuilt = promptChrome
    ? buildChromeElementStyles(promptChrome, { seed: 23, defaultFontSizePx: 12 })
    : null;

  const renderPromptBox = (
    fallbackBorderClass: string,
    children: React.ReactNode
  ) => (
    <div
      className={`fixed ${bottomClass} left-1/2 -translate-x-1/2 px-4 py-2 text-xs font-extrabold z-30 flex items-center gap-2 whitespace-nowrap relative-prompt overflow-hidden ${
        chromeBuilt
          ? ''
          : `rounded-xl bg-[#0B0E17]/95 border text-white shadow-2xl ${fallbackBorderClass}`
      }`}
      style={chromeBuilt?.style}
    >
      {chromeBuilt?.burnOverlayStyle && (
        <span
          className="pointer-events-none absolute inset-0"
          style={chromeBuilt.burnOverlayStyle}
        />
      )}
      <span className="relative z-10 flex items-center gap-2">{children}</span>
    </div>
  );

  const renderKey = (keyLabel: string, fallbackClass = 'bg-white/15') => {
    if (!showKeycaps) {
      return <span className="font-black mx-0.5">{keyLabel}</span>;
    }
    return (
      <span
        className={`px-1.5 py-0.5 mx-0.5 rounded font-mono text-[11px] font-black ${
          chromeBuilt ? '' : fallbackClass
        }`}
        style={chromeBuilt?.keycapStyle}
      >
        {keyLabel}
      </span>
    );
  };

  const accentStyle = chromeBuilt ? { color: chromeBuilt.accentHex } : undefined;
  const detailStyle = chromeBuilt ? { opacity: 0.78 } : undefined;

  return (
    <>
      {/* World Tactile Action Prompt */}
      {worldActionPrompt &&
        !isChestOpeningAnim &&
        !chestInteractPrompt &&
        !nearCraftingBench &&
        renderPromptBox(
          worldActionPrompt.kind === 'carryingRock' || worldActionPrompt.kind === 'carryingBoulder'
            ? 'border-orange-400/75'
            : worldActionPrompt.kind === 'wallTorch' ||
              worldActionPrompt.kind === 'choppingLog' ||
              worldActionPrompt.kind === 'leafPile'
            ? 'border-amber-400/70'
            : worldActionPrompt.kind === 'treeFruit' ||
              worldActionPrompt.kind === 'fallenApple' ||
              worldActionPrompt.kind === 'gardenPatch' ||
              worldActionPrompt.kind === 'bowDraw'
            ? 'border-emerald-400/70'
            : worldActionPrompt.kind === 'hugNpc' ||
              worldActionPrompt.kind === 'holdDog' ||
              worldActionPrompt.kind === 'holdingDog'
            ? 'border-pink-400/70'
            : worldActionPrompt.kind === 'bed' || worldActionPrompt.kind === 'sleeping'
            ? 'border-indigo-400/70'
            : worldActionPrompt.kind === 'pullLever' || worldActionPrompt.kind === 'pullRope'
            ? 'border-violet-400/70'
            : worldActionPrompt.kind === 'mountHorse' || worldActionPrompt.kind === 'ridingHorse'
            ? 'border-amber-400/75'
            : 'border-sky-400/60',
          <span>
            {worldActionPrompt.kind === 'carryingRock' ||
            worldActionPrompt.kind === 'carryingBoulder' ? (
              <>
                Aim orange target · Press {renderKey('E', 'bg-orange-500/30 text-orange-200')} to
                throw{' '}
                <span className={chromeBuilt ? '' : 'text-orange-300'} style={accentStyle}>
                  {worldActionPrompt.label}
                </span>
                {worldDetail && (
                  <span
                    className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                    style={detailStyle}
                  >
                    · {worldDetail}
                  </span>
                )}
              </>
            ) : worldActionPrompt.kind === 'sleeping' ? (
              <>
                <span className={chromeBuilt ? '' : 'text-indigo-300'} style={accentStyle}>
                  Sleeping in {worldActionPrompt.label}
                </span>{' '}
                · Recovering HP &amp; Stamina · Move or press {renderKey('E')} to wake
              </>
            ) : worldActionPrompt.kind === 'hugNpc' ? (
              <>
                Press {renderKey('G', 'bg-pink-500/30 text-pink-200')} to hug{' '}
                <span className={chromeBuilt ? '' : 'text-pink-300'} style={accentStyle}>
                  {worldActionPrompt.label}
                </span>
                {worldDetail && (
                  <span
                    className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                    style={detailStyle}
                  >
                    · {worldDetail}
                  </span>
                )}
              </>
            ) : worldActionPrompt.kind === 'bowDraw' ? (
              <>
                <span className={chromeBuilt ? '' : 'text-emerald-300'} style={accentStyle}>
                  {worldActionPrompt.label}
                </span>
                {worldDetail && (
                  <span
                    className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                    style={detailStyle}
                  >
                    · {worldDetail}
                  </span>
                )}
              </>
            ) : worldActionPrompt.kind === 'mountHorse' ? (
              <>
                Press {renderKey('E', 'bg-amber-500/25 text-amber-200')} to ride{' '}
                <span className={chromeBuilt ? '' : 'text-amber-300'} style={accentStyle}>
                  {worldActionPrompt.label}
                </span>
                {worldDetail && (
                  <span
                    className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                    style={detailStyle}
                  >
                    · {worldDetail}
                  </span>
                )}
              </>
            ) : worldActionPrompt.kind === 'ridingHorse' ? (
              <>
                Riding{' '}
                <span className={chromeBuilt ? '' : 'text-amber-300'} style={accentStyle}>
                  {worldActionPrompt.label}
                </span>
                <span
                  className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                  style={detailStyle}
                >
                  · {renderKey('A/D')} Steer · Double-tap {renderKey('W')} Gallop · {renderKey('E')} Dismount
                  {worldDetail ? ` · ${worldDetail}` : ''}
                </span>
              </>
            ) : worldActionPrompt.kind === 'holdDog' ? (
              <>
                Press {renderKey('E', 'bg-pink-500/30 text-pink-200')} to hold{' '}
                <span className={chromeBuilt ? '' : 'text-pink-300'} style={accentStyle}>
                  {worldActionPrompt.label}
                </span>
                {worldDetail && (
                  <span
                    className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                    style={detailStyle}
                  >
                    · {worldDetail}
                  </span>
                )}
              </>
            ) : worldActionPrompt.kind === 'holdingDog' ? (
              <>
                Holding{' '}
                <span className={chromeBuilt ? '' : 'text-pink-300'} style={accentStyle}>
                  {worldActionPrompt.label}
                </span>
                <span
                  className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                  style={detailStyle}
                >
                  · Press {renderKey('E', 'bg-pink-500/30 text-pink-200')} to put down
                </span>
              </>
            ) : worldActionPrompt.kind === 'treeFruit' || worldActionPrompt.kind === 'fallenApple' ? (
              <>
                Press {renderKey('E / Alt', 'bg-emerald-500/25 text-emerald-200')} to{' '}
                <span className={chromeBuilt ? '' : 'text-emerald-300'} style={accentStyle}>
                  {worldActionPrompt.label}
                </span>
                {worldDetail && (
                  <span
                    className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                    style={detailStyle}
                  >
                    · {worldDetail}
                  </span>
                )}
              </>
            ) : (
              <>
                Press {renderKey('E')} to{' '}
                <span
                  className={
                    chromeBuilt
                      ? ''
                      : worldActionPrompt.kind === 'wallTorch' ||
                        worldActionPrompt.kind === 'choppingLog' ||
                        worldActionPrompt.kind === 'leafPile'
                      ? 'text-amber-300'
                      : worldActionPrompt.kind === 'gardenPatch'
                      ? 'text-emerald-300'
                      : worldActionPrompt.kind === 'bed'
                      ? 'text-indigo-300'
                      : worldActionPrompt.kind === 'pullLever' ||
                        worldActionPrompt.kind === 'pullRope'
                      ? 'text-violet-300'
                      : 'text-orange-300'
                  }
                  style={accentStyle}
                >
                  {worldActionPrompt.label}
                </span>
                {worldDetail && (
                  <span
                    className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                    style={detailStyle}
                  >
                    · {worldDetail}
                  </span>
                )}
              </>
            )}
          </span>
        )}

      {/* Treasure Chest Interaction Prompt */}
      {!isChestOpeningAnim &&
        chestInteractPrompt &&
        !nearCraftingBench &&
        !harvestPrompt &&
        renderPromptBox(
          'border-amber-400/55',
          <>
            <PackageOpen
              size={15}
              className={chromeBuilt ? '' : 'text-[#FACC15]'}
              style={accentStyle}
            />
            <span>
              {chestInteractPrompt.locked ? (
                <>
                  {chestInteractPrompt.lockedMessage || (
                    <>
                      <span className={chromeBuilt ? '' : 'text-[#FACC15]'} style={accentStyle}>
                        {chestInteractPrompt.label}
                      </span>{' '}
                      is locked — find a key!
                    </>
                  )}
                </>
              ) : chestInteractPrompt.isOpen ? (
                <>
                  Press {renderKey('E')} to check{' '}
                  <span className={chromeBuilt ? '' : 'text-[#FACC15]'} style={accentStyle}>
                    {chestInteractPrompt.label}
                  </span>{' '}
                  <span
                    className={chromeBuilt ? 'font-bold' : 'text-amber-200/80 font-bold'}
                    style={detailStyle}
                  >
                    ({chestInteractPrompt.itemCount} left)
                  </span>
                </>
              ) : (
                <>
                  Press {renderKey('E')} (Use) to open{' '}
                  <span className={chromeBuilt ? '' : 'text-[#FACC15]'} style={accentStyle}>
                    {chestInteractPrompt.label}
                  </span>
                </>
              )}
            </span>
          </>
        )}

      {/* Door / Trapdoor Interaction Prompt */}
      {doorInteractPrompt &&
        !chestInteractPrompt &&
        !nearCraftingBench &&
        !harvestPrompt &&
        renderPromptBox(
          'border-[#7C5CFF]/55',
          <span>
            {doorInteractPrompt.locked ? (
              <>
                <span className={chromeBuilt ? '' : 'text-[#FACC15]'} style={accentStyle}>
                  {doorInteractPrompt.label}
                </span>{' '}
                is locked — find a key!
              </>
            ) : (
              <>
                Press {renderKey('E')} to {doorInteractPrompt.isOpen ? 'close' : 'open'}{' '}
                <span className={chromeBuilt ? '' : 'text-[#A78BFA]'} style={accentStyle}>
                  {doorInteractPrompt.label}
                </span>
              </>
            )}
          </span>
        )}

      {/* Harvest World Collectible Prompt */}
      {harvestPrompt &&
        renderPromptBox(
          'border-[#20B46A]/45',
          <>
            <Sparkles
              size={14}
              className={chromeBuilt ? '' : 'text-[#4ADE80]'}
              style={accentStyle}
            />
            {harvestPrompt.method === 'interact' ? (
              <span>
                Press {renderKey('E')} to gather{' '}
                <span className={chromeBuilt ? '' : 'text-[#4ADE80]'} style={accentStyle}>
                  {harvestPrompt.itemName}
                </span>
              </span>
            ) : (
              <span>
                Walk over {harvestPrompt.label} to collect{' '}
                <span className={chromeBuilt ? '' : 'text-[#4ADE80]'} style={accentStyle}>
                  {harvestPrompt.itemName}
                </span>
              </span>
            )}
          </>
        )}

      {/* Sit / Stand Prompt */}
      {sitPrompt &&
        !chestInteractPrompt &&
        !nearCraftingBench &&
        !doorInteractPrompt &&
        !harvestPrompt &&
        renderPromptBox(
          'border-[#FACC15]/50',
          <span>
            {sitPrompt.isSitting ? (
              <>Resting · Press {renderKey('E / Alt')} or move to stand up</>
            ) : (
              <>
                Press {renderKey('E / Alt')} to sit on{' '}
                <span className={chromeBuilt ? '' : 'text-[#FACC15]'} style={accentStyle}>
                  {sitPrompt.label}
                </span>
                {sitPrompt.label === 'Smooth River Stone' && (
                  <span
                    className={chromeBuilt ? 'font-normal ml-1.5' : 'text-slate-300 font-normal ml-1.5'}
                    style={detailStyle}
                  >
                    · Hit (Ctrl / F) to gather
                  </span>
                )}
              </>
            )}
          </span>
        )}

      {/* Climb Prompt */}
      {climbPrompt &&
        !worldActionPrompt &&
        !sitPrompt &&
        !chestInteractPrompt &&
        !nearCraftingBench &&
        !doorInteractPrompt &&
        !harvestPrompt &&
        renderPromptBox(
          'border-[#38BDF8]/50',
          <span>
            {climbPrompt.active ? (
              <>
                Climbing{' '}
                <span className={chromeBuilt ? '' : 'text-[#38BDF8]'} style={accentStyle}>
                  {climbPrompt.label}
                </span>{' '}
                · W/S Up &amp; Down · Shift/Space Jump off
              </>
            ) : (
              <>
                Walk forward into{' '}
                <span className={chromeBuilt ? '' : 'text-[#38BDF8]'} style={accentStyle}>
                  {climbPrompt.label}
                </span>{' '}
                to climb
              </>
            )}
          </span>
        )}

      {/* Parachute Blanket Glide Prompt */}
      {effectiveGlidePrompt &&
        !climbPrompt &&
        !sitPrompt &&
        !nearCraftingBench &&
        !doorInteractPrompt &&
        !harvestPrompt &&
        renderPromptBox(
          'border-[#E06D44]/60',
          <span>
            {effectiveGlidePrompt === 'gliding' ? (
              <>
                <span className={chromeBuilt ? '' : 'text-[#F4C95D]'} style={accentStyle}>
                  Parachute Blanket
                </span>{' '}
                · Hold {renderKey('Jump')} to fly · Release to stow
              </>
            ) : effectiveGlidePrompt === 'readySecond' ? (
              <>
                Press &amp; hold {renderKey('Jump')} again to open{' '}
                <span className={chromeBuilt ? '' : 'text-[#F4C95D]'} style={accentStyle}>
                  Parachute Blanket
                </span>
              </>
            ) : (
              <>
                Double-press &amp; hold {renderKey('Jump')} to open{' '}
                <span className={chromeBuilt ? '' : 'text-[#F4C95D]'} style={accentStyle}>
                  Parachute Blanket
                </span>
              </>
            )}
          </span>
        )}
    </>
  );
};
