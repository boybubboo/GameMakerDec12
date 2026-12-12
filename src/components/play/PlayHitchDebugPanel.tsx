import React, { useEffect, useRef, useState } from 'react';
import { Activity, Camera, Check, Copy, RotateCcw, Sliders } from 'lucide-react';
import {
  DEFAULT_PLAY_DIAG_TOGGLES,
  HITCH_SLOT_LABELS,
  scanSceneRenderBreakdown,
  type PlayDiagToggles,
  type PlayHitchProfiler,
  type PlayHitchSnapshot,
  type PlayPerfSnapshot,
} from '../../utils/runtime/playHitchProfiler';

interface PlayHitchDebugPanelProps {
  profiler: PlayHitchProfiler;
  perfStatsRef: React.MutableRefObject<PlayPerfSnapshot>;
  sceneRef: React.MutableRefObject<{
    traverseVisible?: (cb: (obj: unknown) => void) => void;
  } | null>;
  diagTogglesRef: React.MutableRefObject<PlayDiagToggles>;
  reactRenderCountRef: React.MutableRefObject<number>;
  onCaptureScreenshot?: () => void;
}

const TOGGLE_ITEMS: Array<{ key: keyof PlayDiagToggles; label: string }> = [
  { key: 'skyAndClouds', label: 'Sky & Clouds' },
  { key: 'clockAndAtmo', label: '24h Clock/Atmo' },
  { key: 'volumetricFog', label: 'Volumetric Fog' },
  { key: 'shadows', label: 'Shadows (CSM)' },
  { key: 'postProcessing', label: 'Post-Process' },
  { key: 'grassAndLod', label: 'Terrain/Grass' },
  { key: 'weatherAndSnow', label: 'Weather/Snow' },
  { key: 'villageAndEntities', label: 'Village/NPCs' },
];

export const PlayHitchDebugPanel: React.FC<PlayHitchDebugPanelProps> = ({
  profiler,
  perfStatsRef,
  sceneRef,
  diagTogglesRef,
  reactRenderCountRef,
  onCaptureScreenshot,
}) => {
  const [tab, setTab] = useState<'stats' | 'hitch'>('hitch');
  const [perfStats, setPerfStats] = useState<PlayPerfSnapshot>(() => ({ ...perfStatsRef.current }));
  const [snap, setSnap] = useState<PlayHitchSnapshot>(() =>
    profiler.getSnapshot(reactRenderCountRef.current)
  );
  const [toggles, setToggles] = useState<PlayDiagToggles>(() => ({ ...diagTogglesRef.current }));
  const [thresholdMs, setThresholdMs] = useState<number>(profiler.hitchThresholdMs);
  const [copied, setCopied] = useState(false);
  const [captured, setCaptured] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Refresh profiler & perf snapshot at 4Hz ONLY inside this lightweight drawer (zero PlayModeView re-renders)
  useEffect(() => {
    const refresh = () => {
      const next = profiler.getSnapshot(reactRenderCountRef.current);
      setSnap(next);
      setPerfStats({ ...perfStatsRef.current });

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Dark chart backing
      ctx.fillStyle = '#070A12';
      ctx.fillRect(0, 0, w, h);

      const maxMs = 100;
      // 33ms (30fps) and threshold reference lines
      const y33 = h - (33 / maxMs) * h;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, y33);
      ctx.lineTo(w, y33);
      ctx.stroke();

      const yThr = h - (Math.min(maxMs, profiler.hitchThresholdMs) / maxMs) * h;
      ctx.strokeStyle = 'rgba(244,63,94,0.45)';
      ctx.beginPath();
      ctx.moveTo(0, yThr);
      ctx.lineTo(w, yThr);
      ctx.stroke();

      const hist = next.historyFrameMs;
      const len = hist.length;
      const barW = w / len;
      for (let i = 0; i < len; i++) {
        const idx = (next.historyCursor + i) % len;
        const ms = hist[idx];
        if (ms <= 0) continue;
        const barH = Math.max(1, Math.min(h, (ms / maxMs) * h));
        ctx.fillStyle =
          ms >= profiler.hitchThresholdMs
            ? '#FB7185'
            : ms >= 33
            ? '#FBBF24'
            : '#34D399';
        ctx.fillRect(i * barW, h - barH, Math.max(1, barW - 0.5), barH);
      }
    };

    refresh();
    const id = window.setInterval(refresh, 250);
    return () => window.clearInterval(id);
  }, [profiler, perfStatsRef, reactRenderCountRef]);

  const handleToggle = (key: keyof PlayDiagToggles) => {
    const nextVal = !diagTogglesRef.current[key];
    diagTogglesRef.current[key] = nextVal;
    setToggles((prev) => ({ ...prev, [key]: nextVal }));
  };

  const handleResetAllToggles = () => {
    Object.assign(diagTogglesRef.current, DEFAULT_PLAY_DIAG_TOGGLES);
    setToggles({ ...DEFAULT_PLAY_DIAG_TOGGLES });
  };

  const handleThreshold = (ms: number) => {
    profiler.hitchThresholdMs = ms;
    setThresholdMs(ms);
  };

  const handleClear = () => {
    profiler.reset();
    setSnap(profiler.getSnapshot(reactRenderCountRef.current));
  };

  const handleCopy = () => {
    const livePerf = perfStatsRef.current;
    const sceneSummaryLines = scanSceneRenderBreakdown(sceneRef.current);
    const text = profiler.formatReportText({
      backend: livePerf.backend,
      fps: livePerf.fps,
      calls: livePerf.calls,
      triangles: livePerf.triangles,
      toggles: diagTogglesRef.current,
      reactRenderCount: reactRenderCountRef.current,
      sceneSummaryLines,
    });
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      });
    }
  };

  const handleScreengrab = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    onCaptureScreenshot?.();
    setCaptured(true);
    window.setTimeout(() => setCaptured(false), 1600);
  };

  const anyDisabled = Object.values(toggles).some((v) => !v);

  return (
    <div className="rounded-xl bg-[#0B0F19]/95 text-white text-[11px] font-mono border border-white/15 shadow-2xl tabular-nums w-[328px] max-h-[78vh] overflow-y-auto pointer-events-auto">
      {/* Header + Tabs */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('stats')}
            className={`px-2 py-0.5 rounded-md font-sans text-[10px] font-bold uppercase tracking-wider transition-colors ${
              tab === 'stats'
                ? 'bg-white/15 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Stats
          </button>
          <button
            type="button"
            onClick={() => setTab('hitch')}
            className={`px-2 py-0.5 rounded-md font-sans text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 transition-colors ${
              tab === 'hitch'
                ? 'bg-amber-500/25 text-amber-200 border border-amber-400/35'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Activity size={11} />
            Hitch Test
            {snap.hitchCount > 0 && (
              <span className="px-1 rounded bg-rose-500/80 text-white text-[9px] font-mono">
                {snap.hitchCount}
              </span>
            )}
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          {onCaptureScreenshot && (
            <button
              type="button"
              onClick={handleScreengrab}
              title="Save a clean PNG screengrab of the 3D view without pressing jump"
              className={`px-2 py-0.5 rounded-md font-sans text-[10px] font-bold inline-flex items-center gap-1 border transition-colors ${
                captured
                  ? 'bg-emerald-500/25 border-emerald-400/45 text-emerald-200'
                  : 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/35 text-sky-100'
              }`}
            >
              {captured ? <Check size={11} className="text-emerald-300" /> : <Camera size={11} />}
              {captured ? 'Saved!' : 'Screengrab'}
            </button>
          )}
          <span className="text-[10px] font-sans font-semibold text-emerald-400">
            {perfStats.backend}
          </span>
        </div>
      </div>

      {/* Live 120-frame Sparkline */}
      <div className="px-3 pt-2 pb-1.5 border-b border-white/10">
        <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
          <span>
            Avg <strong className="text-white">{snap.avgFrameMs}ms</strong> · P95{' '}
            <strong className="text-amber-300">{snap.p95FrameMs}ms</strong> · Max{' '}
            <strong className={snap.maxFrameMs >= thresholdMs ? 'text-rose-400' : 'text-white'}>
              {snap.maxFrameMs}ms
            </strong>
          </span>
          <span className="text-slate-500">{snap.runningSec.toFixed(0)}s</span>
        </div>
        <canvas
          ref={canvasRef}
          width={300}
          height={42}
          className="w-full h-[42px] rounded border border-white/10 block"
        />
      </div>

      {tab === 'stats' ? (
        <div className="px-3 py-2 space-y-1">
          <div className="flex justify-between gap-4">
            <span className="text-slate-400">Frame</span>
            <span>{perfStats.frameMs.toFixed(1)} ms ({perfStats.fps} FPS)</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-400">Draws</span>
            <span>{perfStats.calls.toLocaleString()}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-400">Triangles</span>
            <span>{perfStats.triangles.toLocaleString()}</span>
          </div>
          {perfStats.heapMB !== undefined && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-400">JS Heap</span>
              <span>
                {perfStats.heapMB.toFixed(1)} MB
                {perfStats.heapLimitMB ? ` / ${Math.round(perfStats.heapLimitMB)}` : ''}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-4 pt-1 border-t border-white/10">
            <span className="text-slate-400">Hitches (&ge;{thresholdMs}ms)</span>
            <span className={snap.hitchCount > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400'}>
              {snap.hitchCount}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-400">Long Tasks / React</span>
            <span>
              {snap.longTaskCount} / {snap.reactRenderCount}
            </span>
          </div>
        </div>
      ) : (
        <div className="px-3 py-2 space-y-2.5">
          {/* Per-subsystem live breakdown */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-sans font-bold uppercase tracking-wider text-slate-400">
              <span>Subsystem Timings</span>
              <span className="font-mono font-normal text-slate-500">avg / 5s peak</span>
            </div>
            {HITCH_SLOT_LABELS.map((label, idx) => {
              const avg = snap.slotAvgMs[idx] ?? 0;
              const peak = snap.slotPeakMs[idx] ?? 0;
              const pct = Math.min(100, (peak / 40) * 100);
              return (
                <div key={label} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-slate-300">{label}</span>
                    <span className={peak >= 20 ? 'text-rose-300 font-bold' : 'text-slate-300'}>
                      {avg.toFixed(1)} / {peak.toFixed(1)}ms
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full ${
                        peak >= 25
                          ? 'bg-rose-400'
                          : peak >= 12
                          ? 'bg-amber-400'
                          : 'bg-sky-400/80'
                      }`}
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {/* Outside-Tick Gap (GC, React, GPU pipeline stalls) */}
            <div className="space-y-0.5 pt-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-amber-200">Outside-Tick (GC/GPU)</span>
                <span
                  className={
                    snap.outsidePeakMs >= 30 ? 'text-rose-300 font-bold' : 'text-amber-200'
                  }
                >
                  {snap.outsideAvgMs.toFixed(1)} / {snap.outsidePeakMs.toFixed(1)}ms
                </span>
              </div>
              <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                <div
                  className={snap.outsidePeakMs >= 35 ? 'bg-rose-400' : 'bg-amber-400/85'}
                  style={{ width: `${Math.max(2, Math.min(100, (snap.outsidePeakMs / 60) * 100))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Live Subsystem Isolation Switches */}
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
                <Sliders size={10} />
                Live Isolation Switches
              </span>
              {anyDisabled && (
                <button
                  type="button"
                  onClick={handleResetAllToggles}
                  className="text-[10px] font-sans font-semibold text-sky-300 hover:text-sky-200"
                >
                  All ON
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {TOGGLE_ITEMS.map((item) => {
                const on = toggles[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleToggle(item.key)}
                    className={`px-2 py-1 rounded-md text-left text-[10px] font-sans font-semibold border transition-colors flex items-center justify-between ${
                      on
                        ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-100 hover:bg-emerald-500/20'
                        : 'bg-rose-500/18 border-rose-400/40 text-rose-200 hover:bg-rose-500/25'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    <span className="text-[9px] font-mono ml-1 shrink-0">{on ? 'ON' : 'OFF'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hitch & Pause Event Log */}
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="font-sans text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Pause Log ({snap.hitchCount})
              </span>
              <div className="flex items-center gap-1">
                {[35, 50, 80].map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    onClick={() => handleThreshold(ms)}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono ${
                      thresholdMs === ms
                        ? 'bg-amber-500/30 text-amber-200 border border-amber-400/40'
                        : 'bg-white/5 text-slate-400 hover:text-white'
                    }`}
                  >
                    &ge;{ms}
                  </button>
                ))}
              </div>
            </div>

            {snap.hitches.length === 0 ? (
              <div className="px-2 py-2 rounded-lg bg-white/5 text-slate-400 text-[10px] font-sans text-center">
                No pauses &ge;{thresholdMs}ms detected yet. Walk around for 30–60s to capture any periodic spikes.
              </div>
            ) : (
              <div className="space-y-1 max-h-[150px] overflow-y-auto pr-0.5">
                {snap.hitches.slice(0, 12).map((h) => {
                  const looksPeriodic =
                    h.intervalSec !== null && h.intervalSec >= 18 && h.intervalSec <= 48;
                  return (
                    <div
                      key={h.id}
                      className="px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/10 space-y-0.5 text-[10px]"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-rose-300 font-bold">
                          {h.frameGapMs}ms{' '}
                          <span className="text-slate-400 font-normal">@{h.elapsedSec}s</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          {h.intervalSec !== null && (
                            <span
                              className={`px-1 rounded text-[9px] ${
                                looksPeriodic
                                  ? 'bg-amber-500/30 text-amber-200 font-bold'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              Δ{h.intervalSec}s
                            </span>
                          )}
                          <span className="text-slate-400 text-[9px]">{h.gameClock}</span>
                        </div>
                      </div>
                      <div className="text-amber-200 font-sans font-semibold truncate">
                        {h.culprit}
                      </div>
                      <div className="text-slate-400 text-[9px] truncate">
                        {h.detail}
                        {h.heapMB !== undefined ? ` · ${h.heapMB}MB` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Report Actions */}
            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={handleCopy}
                className="flex-1 px-2 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-100 font-sans text-[10px] font-bold inline-flex items-center justify-center gap-1.5"
              >
                {copied ? <Check size={11} className="text-emerald-300" /> : <Copy size={11} />}
                {copied ? 'Copied Report!' : 'Copy Diagnostic Report'}
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="px-2 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/15 text-slate-200 font-sans text-[10px] font-semibold inline-flex items-center gap-1"
                title="Clear hitch log and peaks"
              >
                <RotateCcw size={11} />
                Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
