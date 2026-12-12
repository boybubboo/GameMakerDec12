import React from 'react';
import {
  Backpack,
  Crosshair,
  Eye,
  Gamepad2,
  Hammer,
  Map as MapIcon,
  MessageCircle,
  PanelBottom,
  Pause,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CameraMode, EnvironmentType } from '../../../types/maker';
import { buildChromeElementStyles, type ResolvedHudChrome } from '../../../utils/hud/hudChromeStyle';

type BuiltChromeStyle = ReturnType<typeof buildChromeElementStyles>;

export interface PlayTopBarChromeProps {
  levelName: string;
  resolvedChrome: ResolvedHudChrome;
  topBarIdle: BuiltChromeStyle;
  topBarMapActive: BuiltChromeStyle;
  topBarBagActive: BuiltChromeStyle;
  topBarCamStyle: BuiltChromeStyle;
  camActiveColor: string | null;
  gamepadSettingsOpen: boolean;
  gamepadConnectedName: string | null;
  worldMapOpen: boolean;
  fastTravelActive: boolean;
  inventoryOpen: boolean;
  inventoryPanelTitle: string;
  inventoryToggleKeyLabel: string;
  totalInventoryCount: number;
  playerBuildingEnabled: boolean;
  builderActive: boolean;
  builderNavigateMode: boolean;
  builderCanUndo: boolean;
  isDrivingMode: boolean;
  envType: EnvironmentType;
  resolvedCamMode: CameraMode;
  muted: boolean;
  confirmTopRestart: boolean;
  chatDisplayMode: 'bubbles' | 'bottomPanel';
  onToggleGamepadSettings: () => void;
  onToggleWorldMap: () => void;
  onToggleInventory: () => void;
  onToggleSelectMode: () => void;
  onToggleBuildMode: () => void;
  onCycleCamera: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onBuildUndo: () => void;
  onConfirmOrRestart: () => void;
  onToggleChatDisplayMode: () => void;
  onBackToEditor: () => void;
}

export const PlayTopBarChrome: React.FC<PlayTopBarChromeProps> = ({
  levelName,
  resolvedChrome,
  topBarIdle,
  topBarMapActive,
  topBarBagActive,
  topBarCamStyle,
  camActiveColor,
  gamepadSettingsOpen,
  gamepadConnectedName,
  worldMapOpen,
  fastTravelActive,
  inventoryOpen,
  inventoryPanelTitle,
  inventoryToggleKeyLabel,
  totalInventoryCount,
  playerBuildingEnabled,
  builderActive,
  builderNavigateMode,
  builderCanUndo,
  isDrivingMode,
  envType,
  resolvedCamMode,
  muted,
  confirmTopRestart,
  chatDisplayMode,
  onToggleGamepadSettings,
  onToggleWorldMap,
  onToggleInventory,
  onToggleSelectMode,
  onToggleBuildMode,
  onCycleCamera,
  onTogglePause,
  onToggleMute,
  onBuildUndo,
  onConfirmOrRestart,
  onToggleChatDisplayMode,
  onBackToEditor,
}) => {
  return (
    <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 max-w-[calc(100vw-16px)] overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden flex items-center gap-1.5 sm:gap-2 z-20 px-0.5">
      {resolvedChrome.showTopBar && (
        <>
          <div
            className="relative overflow-hidden px-4 py-1.5 text-xs font-extrabold whitespace-nowrap"
            style={topBarIdle.style}
          >
            {topBarIdle.burnOverlayStyle && (
              <span
                className="pointer-events-none absolute inset-0"
                style={topBarIdle.burnOverlayStyle}
              />
            )}
            <span className="relative z-10">{levelName}</span>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleGamepadSettings();
            }}
            className="relative overflow-hidden px-2.5 h-9 text-xs font-extrabold inline-flex items-center gap-1.5 transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
            style={gamepadSettingsOpen ? topBarBagActive.style : topBarIdle.style}
            title={
              gamepadConnectedName
                ? `${gamepadConnectedName} Active — Click to customize Controller Settings & Button Assignments`
                : 'Game Controller Settings & Button Assignments'
            }
          >
            {!gamepadSettingsOpen && topBarIdle.burnOverlayStyle && (
              <span
                className="pointer-events-none absolute inset-0"
                style={topBarIdle.burnOverlayStyle}
              />
            )}
            <Gamepad2
              size={14}
              className={`relative z-10 ${
                gamepadConnectedName ? 'text-emerald-400' : 'opacity-80'
              }`}
            />
            <span className="relative z-10 hidden sm:inline">
              {gamepadConnectedName ?? 'Controller'}
            </span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleWorldMap();
            }}
            className="relative overflow-hidden px-3 h-9 text-xs font-extrabold inline-flex items-center gap-1.5 transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
            style={worldMapOpen || fastTravelActive ? topBarMapActive.style : topBarIdle.style}
            title="Open World Map (M)"
          >
            {!(worldMapOpen || fastTravelActive) && topBarIdle.burnOverlayStyle && (
              <span
                className="pointer-events-none absolute inset-0"
                style={topBarIdle.burnOverlayStyle}
              />
            )}
            <MapIcon size={14} className="relative z-10" />
            <span className="relative z-10">Map</span>
            {resolvedChrome.showKeycapBadges && (
              <span
                className="relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold"
                style={topBarIdle.keycapStyle}
              >
                M
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleInventory();
            }}
            className="relative overflow-hidden px-3 h-9 text-xs font-extrabold inline-flex items-center gap-1.5 transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
            style={inventoryOpen ? topBarBagActive.style : topBarIdle.style}
            title={`Open ${inventoryPanelTitle} (${inventoryToggleKeyLabel})`}
          >
            {!inventoryOpen && topBarIdle.burnOverlayStyle && (
              <span
                className="pointer-events-none absolute inset-0"
                style={topBarIdle.burnOverlayStyle}
              />
            )}
            <Backpack size={14} className="relative z-10" />
            <span className="relative z-10">Bag</span>
            <span className="relative z-10 tabular-nums text-[11px] opacity-80">
              ({totalInventoryCount})
            </span>
            {resolvedChrome.showKeycapBadges && (
              <span
                className="relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold"
                style={topBarIdle.keycapStyle}
              >
                {inventoryToggleKeyLabel}
              </span>
            )}
          </button>
          {playerBuildingEnabled && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleSelectMode();
                }}
                className="relative overflow-hidden px-3 h-9 text-xs font-extrabold inline-flex items-center gap-1.5 transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
                style={
                  builderActive && builderNavigateMode
                    ? topBarMapActive.style
                    : topBarIdle.style
                }
                title="Select a visible wall, roof, or object by clicking it (N)"
              >
                {!(builderActive && builderNavigateMode) && topBarIdle.burnOverlayStyle && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={topBarIdle.burnOverlayStyle}
                  />
                )}
                <Crosshair size={14} className="relative z-10" />
                <span className="relative z-10">Select</span>
                {resolvedChrome.showKeycapBadges && (
                  <span
                    className="relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold"
                    style={topBarIdle.keycapStyle}
                  >
                    N
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleBuildMode();
                }}
                className="relative overflow-hidden px-3 h-9 text-xs font-extrabold inline-flex items-center gap-1.5 transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
                style={builderActive ? topBarMapActive.style : topBarIdle.style}
                title="Toggle In-Game Cottage & Village Builder (B)"
              >
                {!builderActive && topBarIdle.burnOverlayStyle && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={topBarIdle.burnOverlayStyle}
                  />
                )}
                <Hammer size={14} className="relative z-10" />
                <span className="relative z-10">Build</span>
                {resolvedChrome.showKeycapBadges && (
                  <span
                    className="relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold"
                    style={topBarIdle.keycapStyle}
                  >
                    B
                  </span>
                )}
              </button>
            </>
          )}
          {!isDrivingMode && envType !== 'sideScroller' && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleCamera();
              }}
              className="relative overflow-hidden px-3 h-9 text-xs font-extrabold inline-flex items-center gap-1.5 transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
              style={topBarCamStyle.style}
              title="Cycle Camera View: Isometric / Front / Close / Face / POV (V)"
            >
              {!camActiveColor && topBarIdle.burnOverlayStyle && (
                <span
                  className="pointer-events-none absolute inset-0"
                  style={topBarIdle.burnOverlayStyle}
                />
              )}
              <Eye size={14} className="relative z-10" />
              <span className="relative z-10">
                {resolvedCamMode === 'firstPerson'
                  ? 'POV'
                  : resolvedCamMode === 'front'
                  ? 'Front'
                  : resolvedCamMode === 'heroFront'
                  ? 'Face'
                  : resolvedCamMode === 'close'
                  ? 'Close'
                  : resolvedCamMode === 'isometric'
                  ? 'Isometric'
                  : 'Chase'}
              </span>
              {resolvedChrome.showKeycapBadges && (
                <span
                  className="relative z-10 px-1.5 py-0.5 rounded text-[10px] font-bold"
                  style={topBarIdle.keycapStyle}
                >
                  V
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePause}
            className="relative overflow-hidden w-9 h-9 flex items-center justify-center transition-transform hover:brightness-110 active:scale-95"
            style={topBarIdle.style}
            title="Pause"
          >
            {topBarIdle.burnOverlayStyle && (
              <span
                className="pointer-events-none absolute inset-0"
                style={topBarIdle.burnOverlayStyle}
              />
            )}
            <Pause size={15} className="relative z-10" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="relative overflow-hidden w-9 h-9 flex items-center justify-center transition-transform hover:brightness-110 active:scale-95"
            style={topBarIdle.style}
            title="Toggle sound"
          >
            {topBarIdle.burnOverlayStyle && (
              <span
                className="pointer-events-none absolute inset-0"
                style={topBarIdle.burnOverlayStyle}
              />
            )}
            <span className="relative z-10">
              {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </span>
          </button>
          {builderActive && (
            <button
              type="button"
              onClick={onBuildUndo}
              disabled={!builderCanUndo}
              className={`relative overflow-hidden px-2.5 h-9 text-xs font-bold inline-flex items-center gap-1.5 transition-transform active:scale-95 whitespace-nowrap ${
                builderCanUndo ? 'hover:brightness-110' : 'opacity-45 cursor-not-allowed'
              }`}
              style={topBarIdle.style}
              title="Undo last build, paint, or ivy/moss stroke (Ctrl+Z)"
            >
              {topBarIdle.burnOverlayStyle && (
                <span
                  className="pointer-events-none absolute inset-0"
                  style={topBarIdle.burnOverlayStyle}
                />
              )}
              <Undo2 size={14} className="relative z-10" />
              <span className="relative z-10">Undo</span>
            </button>
          )}
          <button
            type="button"
            onClick={onConfirmOrRestart}
            className={`relative overflow-hidden px-2.5 h-9 text-xs font-bold inline-flex items-center gap-1.5 transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap ${
              confirmTopRestart ? 'ring-2 ring-rose-400 text-rose-100' : ''
            }`}
            style={
              confirmTopRestart
                ? { ...topBarIdle.style, backgroundColor: 'rgba(190, 18, 60, 0.92)' }
                : topBarIdle.style
            }
            title={
              confirmTopRestart
                ? 'Click again to restart the entire level from the beginning'
                : 'Restart entire level from the beginning (does not undo single build strokes)'
            }
          >
            {topBarIdle.burnOverlayStyle && !confirmTopRestart && (
              <span
                className="pointer-events-none absolute inset-0"
                style={topBarIdle.burnOverlayStyle}
              />
            )}
            <RotateCcw size={14} className="relative z-10" />
            <span className="relative z-10">
              {confirmTopRestart ? 'Confirm Restart?' : 'Restart'}
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleChatDisplayMode}
            className="relative overflow-hidden px-2.5 h-9 text-xs font-bold inline-flex items-center gap-1.5 transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
            style={topBarIdle.style}
            title="Switch between 3D Chat Bubbles and Bottom Chat Panel"
          >
            {topBarIdle.burnOverlayStyle && (
              <span
                className="pointer-events-none absolute inset-0"
                style={topBarIdle.burnOverlayStyle}
              />
            )}
            {chatDisplayMode === 'bubbles' ? (
              <>
                <MessageCircle size={14} className="relative z-10" />
                <span className="relative z-10 hidden sm:inline">Bubbles</span>
              </>
            ) : (
              <>
                <PanelBottom size={14} className="relative z-10" />
                <span className="relative z-10 hidden sm:inline">Bottom Panel</span>
              </>
            )}
          </button>
        </>
      )}
      <button
        type="button"
        onClick={onBackToEditor}
        className="px-3.5 py-2 rounded-xl bg-[#171A23] text-white border border-white/15 text-xs font-extrabold hover:bg-[#1F2430] whitespace-nowrap"
      >
        Back to Editor
      </button>
    </div>
  );
};
