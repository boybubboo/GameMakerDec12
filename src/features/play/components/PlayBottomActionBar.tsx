import React from 'react';
import { Anvil, Backpack, Fish } from 'lucide-react';
import { MisfitAbilityById } from '../../../data/registries';
import type { GrappleHudSnapshot } from '../../../three/gameplay/grapplingHookSystem';
import type {
  CameraMode,
  InventoryItemDef,
  MisfitAbilityId,
} from '../../../types/maker';
import { buildChromeElementStyles, type ResolvedHudChrome } from '../../../utils/hud/hudChromeStyle';
import { MakerIcon } from '../../../components/ui/IconMap';
import { InventoryItemIcon } from '../../../components/ui/InventoryItemIcon';

type BuiltChromeStyle = ReturnType<typeof buildChromeElementStyles>;

export interface PlayBottomActionBarProps {
  controlsActive: boolean;
  isRpgMode: boolean;
  isDrivingMode: boolean;
  isBuddiesMode: boolean;
  builderActive: boolean;
  worldBuilderActive: boolean;
  hasActiveBottomSpeech: boolean;
  fishingBanner: 'none' | 'waiting' | 'bite';
  nearCraftingBench: boolean;
  hasHarvestPrompt: boolean;
  grappleHud: GrappleHudSnapshot;
  unlockedPowers: MisfitAbilityId[];
  activePower: MisfitAbilityId | null;
  coolingPowerId: MisfitAbilityId | null;
  vultureLookoutActive: boolean;
  quickHotbarTools: Array<{ def: InventoryItemDef }>;
  heldItemId: string | null;
  inventoryPanelTitle: string;
  inventoryToggleKeyLabel: string;
  resolvedCamMode: CameraMode;
  resolvedChrome: ResolvedHudChrome;
  promptBuilt: BuiltChromeStyle;
  hintStripBuilt: BuiltChromeStyle;
  onSelectOrTriggerPower: (abId: MisfitAbilityId) => void;
  onCyclePower: () => void;
  onHoldItem: (itemId: string) => void;
  onOpenInventory: () => void;
}

export const PlayBottomActionBar: React.FC<PlayBottomActionBarProps> = ({
  controlsActive,
  isRpgMode,
  isDrivingMode,
  isBuddiesMode,
  builderActive,
  worldBuilderActive,
  hasActiveBottomSpeech,
  fishingBanner,
  nearCraftingBench,
  hasHarvestPrompt,
  grappleHud,
  unlockedPowers,
  activePower,
  coolingPowerId,
  vultureLookoutActive,
  quickHotbarTools,
  heldItemId,
  inventoryPanelTitle,
  inventoryToggleKeyLabel,
  resolvedCamMode,
  resolvedChrome,
  promptBuilt,
  hintStripBuilt,
  onSelectOrTriggerPower,
  onCyclePower,
  onHoldItem,
  onOpenInventory,
}) => {
  return (
    <>
      {controlsActive && fishingBanner !== 'none' && (
        <div
          className={`fixed ${
            isRpgMode ? 'bottom-28' : unlockedPowers.length > 0 ? 'bottom-32' : 'bottom-24'
          } left-1/2 -translate-x-1/2 px-4 py-2 rounded-xl border text-xs font-extrabold shadow-xl z-30 flex items-center gap-2 ${
            fishingBanner === 'bite'
              ? 'bg-[#0EA5E9] border-white/40 text-white animate-bounce'
              : 'bg-black/75 border-white/15 text-white/90'
          }`}
        >
          <Fish size={15} />
          <span>
            {fishingBanner === 'bite'
              ? 'Fish on the line! Press F or Hit to pull it in!'
              : 'Line cast — waiting for a bite… (Move to cancel)'}
          </span>
        </div>
      )}

      {controlsActive && nearCraftingBench && !hasHarvestPrompt && (
        <div
          className={`fixed ${
            isRpgMode ? 'bottom-28' : unlockedPowers.length > 0 ? 'bottom-32' : 'bottom-24'
          } left-1/2 -translate-x-1/2 px-4 py-2 text-xs font-extrabold z-30 flex items-center gap-2 whitespace-nowrap overflow-hidden`}
          style={promptBuilt.style}
        >
          {promptBuilt.burnOverlayStyle && (
            <span
              className="pointer-events-none absolute inset-0"
              style={promptBuilt.burnOverlayStyle}
            />
          )}
          <Anvil size={14} className="relative z-10" style={{ color: promptBuilt.accentHex }} />
          <span className="relative z-10">
            Press{' '}
            {resolvedChrome.showKeycapBadges ? (
              <span
                className="px-1.5 py-0.5 mx-0.5 rounded font-mono text-[11px] font-black"
                style={promptBuilt.keycapStyle}
              >
                E
              </span>
            ) : (
              <span className="font-black mx-0.5">E</span>
            )}{' '}
            to use{' '}
            <span style={{ color: promptBuilt.accentHex }}>Crafting Bench</span>
          </span>
        </div>
      )}

      {controlsActive && grappleHud.active && !builderActive && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div className="relative flex flex-col items-center">
            <svg
              width={grappleHud.locked ? 68 : 78}
              height={grappleHud.locked ? 68 : 78}
              viewBox="0 0 80 80"
              className="transition-all duration-150 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
            >
              <circle
                cx="40"
                cy="40"
                r={grappleHud.locked ? 22 : 26}
                fill="none"
                stroke={grappleHud.colorHex}
                strokeWidth={grappleHud.locked ? 2.2 : 1.5}
                strokeDasharray={grappleHud.locked ? 'none' : '8 6'}
                opacity={grappleHud.locked ? 0.95 : 0.72}
              />
              <path
                d="M15 26 L15 15 L26 15 M54 15 L65 15 L65 26 M65 54 L65 65 L54 65 M26 65 L15 65 L15 54"
                fill="none"
                stroke={grappleHud.colorHex}
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polygon
                points="40,35 45,40 40,45 35,40"
                fill={grappleHud.locked ? grappleHud.colorHex : '#FFFFFF'}
                stroke="#0F172A"
                strokeWidth="1.2"
              />
              <path
                d="M40 8 L40 16 M40 64 L40 72 M8 40 L16 40 M64 40 L72 40"
                stroke={grappleHud.colorHex}
                strokeWidth="1.8"
                strokeLinecap="round"
                opacity="0.88"
              />
            </svg>

            <div className="mt-2 flex flex-col items-center gap-0.5">
              <div
                className="px-2.5 py-1 rounded-lg bg-[#0B101B]/88 border text-[11px] font-extrabold tracking-wide shadow-md whitespace-nowrap"
                style={{
                  borderColor: `${grappleHud.colorHex}80`,
                  color: grappleHud.locked ? grappleHud.colorHex : '#E2E8F0',
                }}
              >
                {grappleHud.locked
                  ? `${grappleHud.label} · ${grappleHud.distanceMeters}m`
                  : grappleHud.label}
              </div>
              <div className="text-[10px] font-bold text-white/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                Move screen to aim · Release Use to fire
              </div>
            </div>
          </div>
        </div>
      )}

      {controlsActive &&
        !hasActiveBottomSpeech &&
        !isDrivingMode &&
        !isRpgMode &&
        !builderActive &&
        !worldBuilderActive && (
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 z-20">
            {unlockedPowers.length > 0 && (
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#11141D]/88 border border-white/15 shadow-lg">
                {unlockedPowers.map((abId) => {
                  const meta = MisfitAbilityById[abId];
                  const isSelected = activePower === abId;
                  const isCooling = coolingPowerId === abId;
                  return (
                    <button
                      key={abId}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSelectOrTriggerPower(abId);
                      }}
                      title={`${meta.title} (${meta.flawLabel} -> ${meta.strengthLabel}) · Press Q to use, X to cycle`}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        isSelected
                          ? 'text-[#0F1117]'
                          : 'bg-white/6 text-white/80 hover:bg-white/14'
                      } ${isCooling ? 'opacity-55' : ''}`}
                      style={isSelected ? { backgroundColor: meta.colorHex } : undefined}
                    >
                      <MakerIcon
                        symbol={meta.symbol}
                        size={13}
                        color={isSelected ? '#0F1117' : meta.colorHex}
                      />
                      <span>{meta.title}</span>
                      {isSelected && (
                        <span className="px-1 py-0.2 rounded bg-black/20 text-[9px] font-black">
                          {vultureLookoutActive ? 'Land' : 'Q'}
                        </span>
                      )}
                    </button>
                  );
                })}
                {unlockedPowers.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCyclePower();
                    }}
                    className="px-2 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-[10px] font-bold text-white/75 whitespace-nowrap"
                    title="Switch Misfit Power (X)"
                  >
                    X
                  </button>
                )}
              </div>
            )}

            {quickHotbarTools.length > 0 && (
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#11141D]/85 border border-white/15">
                {quickHotbarTools.map(({ def }, idx) => {
                  const isHeld = heldItemId === def.id;
                  return (
                    <button
                      key={def.id}
                      type="button"
                      onClick={() => onHoldItem(def.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors ${
                        isHeld
                          ? 'bg-[#7C5CFF] text-white'
                          : 'bg-white/6 text-white/80 hover:bg-white/14'
                      }`}
                      title={`${def.name} (Press ${idx + 3})`}
                    >
                      <InventoryItemIcon
                        icon={def.icon}
                        size={13}
                        color={isHeld ? '#FFFFFF' : def.colorHex}
                      />
                      <span className="max-w-[96px] truncate">{def.name}</span>
                      <span className="text-[9px] opacity-65">{idx + 3}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={onOpenInventory}
                  className="px-2.5 py-1.5 rounded-lg bg-[#20B46A]/20 hover:bg-[#20B46A]/35 text-[#4ADE80] text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap"
                  title={`Open ${inventoryPanelTitle} (${inventoryToggleKeyLabel})`}
                >
                  <Backpack size={13} />
                  <span>{inventoryToggleKeyLabel}</span>
                </button>
              </div>
            )}

            {resolvedChrome.showControlHints && (
              <div
                className="pointer-events-none relative overflow-hidden text-[10px] font-semibold px-3 py-1 whitespace-nowrap"
                style={hintStripBuilt.style}
              >
                {hintStripBuilt.burnOverlayStyle && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={hintStripBuilt.burnOverlayStyle}
                  />
                )}
                <span className="relative z-10">
                  {vultureLookoutActive
                    ? 'High Sight Aerial Lookout · Press Q or Space to return to trail'
                    : resolvedCamMode === 'sideScroll'
                    ? `A/D or Stick move · W/Space/Shift jump · F/Ctrl hit · E/Alt use · M map · ${inventoryToggleKeyLabel} bag`
                    : isBuddiesMode
                    ? `WASD move · Q use power · X switch power · E/Alt gather/talk · M map · ${inventoryToggleKeyLabel} bag · V view`
                    : resolvedCamMode === 'firstPerson'
                    ? `W/S move · A/D turn · Space/Shift jump · F/Ctrl hit · E/Alt use · M map · ${inventoryToggleKeyLabel} bag · V view`
                    : resolvedCamMode === 'front'
                    ? `W/S move · A/D turn world · Space/Shift jump · F/Ctrl hit · E/Alt use · M map · ${inventoryToggleKeyLabel} bag · V view`
                    : resolvedCamMode === 'heroFront'
                    ? `WASD or Stick move · Space/Shift jump · F/Ctrl hit · E/Alt use · M map · ${inventoryToggleKeyLabel} bag · V view`
                    : `WASD move · Space/Shift jump · F/Ctrl hit · E/Alt use · M map · ${inventoryToggleKeyLabel} bag · V view`}
                </span>
              </div>
            )}
          </div>
        )}
    </>
  );
};
