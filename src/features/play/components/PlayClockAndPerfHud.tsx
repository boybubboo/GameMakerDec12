import React from 'react';
import { createPortal } from 'react-dom';
import { Clock, Moon, Pause, Play, Snowflake, Sparkles, Sun, Trees, X } from 'lucide-react';
import type * as THREE from 'three';
import type { EnvironmentType, SeasonId, WeatherKind } from '../../../types/maker';
import type {
  PlayDiagToggles,
  PlayHitchProfiler,
  PlayPerfSnapshot,
} from '../../../utils/runtime/playHitchProfiler';
import { PlayHitchDebugPanel } from '../../../components/play/PlayHitchDebugPanel';

export interface SeasonHudSnapshot {
  hour: number;
  season: SeasonId;
  autoCycleTime: boolean;
  dayCycleSpeed: number;
  autoCycleSeasons: boolean;
  seasonDurationSec: number;
  seasonSecLeft: number;
  fallLeafAmount: number;
}

export interface LiveEnvControlState {
  hour: number;
  setHourRequested: number | null;
  season: SeasonId;
  autoCycleTime: boolean;
  dayCycleSpeed: number;
  autoCycleSeasons: boolean;
  seasonDurationSec: number;
  seasonElapsed: number;
  seasonOrder: SeasonId[];
  fallLeafAmount: number;
}

export interface PlayClockAndPerfHudProps {
  envType: EnvironmentType;
  levelWeather?: WeatherKind;
  seasonHud: SeasonHudSnapshot;
  setSeasonHud: React.Dispatch<React.SetStateAction<SeasonHudSnapshot>>;
  liveEnvControlRef: React.MutableRefObject<LiveEnvControlState>;
  seasonClockPopoverOpen: boolean;
  setSeasonClockPopoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  compactClockTextRef: React.RefObject<HTMLSpanElement | null>;
  compactSeasonSecRef: React.RefObject<HTMLSpanElement | null>;
  showPerfHud: boolean;
  onTogglePerfHud: () => void;
  perfStats: PlayPerfSnapshot;
  compactFpsDotRef: React.RefObject<HTMLSpanElement | null>;
  compactFpsTextRef: React.RefObject<HTMLSpanElement | null>;
  compactMsTextRef: React.RefObject<HTMLSpanElement | null>;
  compactHitchBadgeRef: React.RefObject<HTMLSpanElement | null>;
  hitchProfiler: PlayHitchProfiler | null;
  latestPerfSnapshotRef: React.MutableRefObject<PlayPerfSnapshot>;
  activeSceneRef: React.MutableRefObject<THREE.Scene | null>;
  diagTogglesRef: React.MutableRefObject<PlayDiagToggles>;
  playViewRenderCountRef: React.MutableRefObject<number>;
  onCaptureScreenshot: () => void;
  onPersistSeasonDuration: (durationSec: number) => void;
  onPersistFallLeafAmount: (amount: number) => void;
}

export const PlayClockAndPerfHud: React.FC<PlayClockAndPerfHudProps> = ({
  envType,
  levelWeather,
  seasonHud,
  setSeasonHud,
  liveEnvControlRef,
  seasonClockPopoverOpen,
  setSeasonClockPopoverOpen,
  compactClockTextRef,
  compactSeasonSecRef,
  showPerfHud,
  onTogglePerfHud,
  perfStats,
  compactFpsDotRef,
  compactFpsTextRef,
  compactMsTextRef,
  compactHitchBadgeRef,
  hitchProfiler,
  latestPerfSnapshotRef,
  activeSceneRef,
  diagTogglesRef,
  playViewRenderCountRef,
  onCaptureScreenshot,
  onPersistSeasonDuration,
  onPersistFallLeafAmount,
}) => {
  return createPortal(
    <div className="fixed top-4 right-4 z-[60] flex flex-col items-end gap-1.5 select-none">
      <div className="flex items-center gap-1.5">
        {envType !== 'dungeon' && (
          <button
            type="button"
            onClick={() => setSeasonClockPopoverOpen((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl bg-black/80 hover:bg-black/95 text-white text-[11px] font-bold border border-white/15 inline-flex items-center gap-1.5 tabular-nums shadow-lg"
            title="24-Hour Clock & Season Controls"
          >
            {seasonHud.season === 'winter' ? (
              <Snowflake size={13} className="text-sky-300" />
            ) : seasonHud.season === 'spring' ? (
              <Sparkles size={13} className="text-emerald-300" />
            ) : seasonHud.season === 'summer' ? (
              <Sun size={13} className="text-amber-300" />
            ) : (
              <Trees size={13} className="text-orange-300" />
            )}
            <span className="capitalize">{seasonHud.season}</span>
            <span className="text-white/30">·</span>
            {seasonHud.hour >= 6 && seasonHud.hour < 18.25 ? (
              <Sun size={12} className="text-amber-300" />
            ) : (
              <Moon size={12} className="text-indigo-200" />
            )}
            <span ref={compactClockTextRef} className="font-mono">
              {(() => {
                const m = Math.floor(((seasonHud.hour % 24) + 24) % 24 * 60);
                const hh = Math.floor(m / 60).toString().padStart(2, '0');
                const mm = (m % 60).toString().padStart(2, '0');
                return `${hh}:${mm}`;
              })()}
            </span>
            {seasonHud.autoCycleSeasons && (
              <span ref={compactSeasonSecRef} className="text-[10px] text-white/55 font-mono">
                {seasonHud.seasonSecLeft < 60
                  ? `${seasonHud.seasonSecLeft}s`
                  : `${Math.floor(seasonHud.seasonSecLeft / 60)}m${
                      seasonHud.seasonSecLeft % 60 > 0 ? `${seasonHud.seasonSecLeft % 60}s` : ''
                    }`}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={onTogglePerfHud}
          className="px-2.5 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 text-white text-[11px] font-mono font-bold border border-white/15 inline-flex items-center gap-1.5 tabular-nums shadow-lg"
          title="Open Play Stats & Hitch Test Profiler (subsystem timings, pause log, live isolation toggles)"
        >
          <span
            ref={compactFpsDotRef}
            className={`w-2 h-2 rounded-full ${
              perfStats.fps >= 50
                ? 'bg-emerald-400'
                : perfStats.fps >= 30
                ? 'bg-amber-300'
                : 'bg-rose-400'
            }`}
          />
          <span ref={compactFpsTextRef}>
            {perfStats.fps > 0 ? `${perfStats.fps} FPS` : '-- FPS'}
          </span>
          <span ref={compactMsTextRef} className="text-white/55 text-[10px] font-sans">
            {showPerfHud ? '▲' : `${perfStats.frameMs.toFixed(0)}ms`}
          </span>
          <span
            ref={compactHitchBadgeRef}
            style={{ display: 'none' }}
            className="px-1 rounded bg-rose-500/85 text-white text-[9px] font-mono leading-tight"
            title="Captured pauses >= threshold"
          />
        </button>
      </div>
      {seasonClockPopoverOpen && envType !== 'dungeon' && (
        <div className="w-72 rounded-2xl bg-[#11141D] border border-white/15 shadow-2xl p-3.5 text-white space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-extrabold inline-flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-200">
              <Clock size={12} className="text-amber-300" />
              24h Clock &amp; Seasons
            </span>
            <button
              type="button"
              onClick={() => setSeasonClockPopoverOpen(false)}
              className="text-white/55 hover:text-white"
              aria-label="Close clock and season popover"
            >
              <X size={13} />
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">Time of Day</span>
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-bold text-amber-300 tabular-nums">
                  {(() => {
                    const m = Math.floor(((seasonHud.hour % 24) + 24) % 24 * 60);
                    const hh = Math.floor(m / 60).toString().padStart(2, '0');
                    const mm = (m % 60).toString().padStart(2, '0');
                    return `${hh}:${mm}`;
                  })()}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !liveEnvControlRef.current.autoCycleTime;
                    liveEnvControlRef.current.autoCycleTime = next;
                    setSeasonHud((s) => ({ ...s, autoCycleTime: next }));
                  }}
                  className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-bold inline-flex items-center gap-1"
                >
                  {seasonHud.autoCycleTime ? <Pause size={10} /> : <Play size={10} />}
                  {seasonHud.autoCycleTime ? 'Pause' : 'Run'}
                </button>
              </div>
            </div>
            <input
              type="range"
              min={0}
              max={23.75}
              step={0.25}
              value={seasonHud.hour}
              onChange={(e) => {
                const h = Number(e.target.value);
                liveEnvControlRef.current.setHourRequested = h;
                liveEnvControlRef.current.hour = h;
                setSeasonHud((s) => ({ ...s, hour: h }));
              }}
              className="w-full accent-amber-400"
            />
            <div className="grid grid-cols-4 gap-1">
              {[
                { label: 'Dawn', h: 6.2 },
                { label: 'Noon', h: 12.0 },
                { label: 'Sunset', h: 17.85 },
                { label: 'Night', h: 23.0 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    liveEnvControlRef.current.setHourRequested = p.h;
                    liveEnvControlRef.current.hour = p.h;
                    setSeasonHud((s) => ({ ...s, hour: p.h }));
                  }}
                  className="py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.15] text-[10px] font-bold text-slate-200"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] text-slate-400">Clock Speed</span>
              <input
                type="range"
                min={0.02}
                max={1.2}
                step={0.02}
                value={seasonHud.dayCycleSpeed}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  liveEnvControlRef.current.dayCycleSpeed = v;
                  setSeasonHud((s) => ({ ...s, dayCycleSpeed: v }));
                }}
                className="w-32 accent-[#6D4AFF]"
              />
              <span className="font-mono text-[10px] text-slate-300 tabular-nums w-12 text-right">
                {seasonHud.dayCycleSpeed.toFixed(2)}h/s
              </span>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">Active Season</span>
              <label className="inline-flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seasonHud.autoCycleSeasons}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    liveEnvControlRef.current.autoCycleSeasons = checked;
                    liveEnvControlRef.current.seasonElapsed = 0;
                    setSeasonHud((s) => ({ ...s, autoCycleSeasons: checked }));
                  }}
                  className="accent-[#6D4AFF] w-3.5 h-3.5"
                />
                Auto Cycle
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(['winter', 'spring', 'summer', 'fall'] as SeasonId[]).map((sid) => {
                const active = seasonHud.season === sid;
                return (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => {
                      liveEnvControlRef.current.season = sid;
                      liveEnvControlRef.current.seasonElapsed = 0;
                      setSeasonHud((s) => ({
                        ...s,
                        season: sid,
                        seasonSecLeft: Math.round(s.seasonDurationSec),
                      }));
                    }}
                    className={`py-1.5 rounded-lg text-[10px] font-bold capitalize border transition-colors ${
                      active
                        ? 'bg-[#6D4AFF] text-white border-[#6D4AFF]'
                        : 'bg-white/[0.06] text-slate-300 border-white/10 hover:bg-white/[0.12]'
                    }`}
                  >
                    {sid}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[10px] text-slate-400">Length</span>
              <input
                type="range"
                min={15}
                max={1800}
                step={15}
                value={seasonHud.seasonDurationSec}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  liveEnvControlRef.current.seasonDurationSec = v;
                  setSeasonHud((s) => ({
                    ...s,
                    seasonDurationSec: v,
                    seasonSecLeft: Math.max(0, Math.ceil(v - liveEnvControlRef.current.seasonElapsed)),
                  }));
                  onPersistSeasonDuration(v);
                }}
                className="w-32 accent-[#6D4AFF]"
              />
              <span className="font-mono text-[10px] text-slate-300 tabular-nums w-14 text-right">
                {(() => {
                  const s = Math.round(seasonHud.seasonDurationSec);
                  if (s < 60) return `${s}s`;
                  const m = Math.floor(s / 60);
                  const rem = s % 60;
                  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
                })()}
              </span>
            </div>
            {(seasonHud.season === 'fall' || levelWeather === 'leaves') && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[10px] text-amber-300/90 font-semibold">Falling Leaves</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={seasonHud.fallLeafAmount}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    liveEnvControlRef.current.fallLeafAmount = v;
                    setSeasonHud((s) => ({ ...s, fallLeafAmount: v }));
                    onPersistFallLeafAmount(v);
                  }}
                  className="w-28 accent-amber-400"
                />
                <span className="font-mono text-[10px] text-amber-200 tabular-nums w-12 text-right">
                  {seasonHud.fallLeafAmount <= 0.01
                    ? 'None'
                    : seasonHud.fallLeafAmount >= 0.92
                    ? 'Lots'
                    : `${Math.round(seasonHud.fallLeafAmount * 100)}%`}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
      {showPerfHud && hitchProfiler && (
        <PlayHitchDebugPanel
          profiler={hitchProfiler}
          perfStatsRef={latestPerfSnapshotRef}
          sceneRef={activeSceneRef}
          diagTogglesRef={diagTogglesRef}
          reactRenderCountRef={playViewRenderCountRef}
          onCaptureScreenshot={onCaptureScreenshot}
        />
      )}
    </div>,
    document.body
  );
};
