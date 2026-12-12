import { readJsHeapUsageMB, resourceMonitor } from './resourceMonitor';

export interface PlayDiagToggles {
  skyAndClouds: boolean;
  clockAndAtmo: boolean;
  volumetricFog: boolean;
  shadows: boolean;
  postProcessing: boolean;
  grassAndLod: boolean;
  weatherAndSnow: boolean;
  villageAndEntities: boolean;
}

export const DEFAULT_PLAY_DIAG_TOGGLES: PlayDiagToggles = {
  skyAndClouds: true,
  clockAndAtmo: true,
  volumetricFog: true,
  shadows: true,
  postProcessing: true,
  grassAndLod: true,
  weatherAndSnow: true,
  villageAndEntities: true,
};

export const HITCH_SLOTS = {
  SKY_ATMO: 0,
  WEATHER: 1,
  HERO_PHYSICS: 2,
  VILLAGE: 3,
  ENTITIES: 4,
  TERRAIN_GRASS: 5,
  GPU_RENDER: 6,
} as const;

export const HITCH_SLOT_COUNT = 7;

export const HITCH_SLOT_LABELS: readonly string[] = [
  'Sky / Atmo',
  'Weather / Snow',
  'Hero & Physics',
  'Village / Build',
  'Entities / NPCs',
  'Terrain / Grass',
  'GPU Render',
];

export interface PlayHitchEvent {
  id: number;
  elapsedSec: number;
  intervalSec: number | null;
  frameGapMs: number;
  tickTotalMs: number;
  outsideTickMs: number;
  culprit: string;
  detail: string;
  gameClock: string;
  season: string;
  heapMB?: number;
  heapDeltaMB?: number;
  reactRendersDelta: number;
  longTaskMs?: number;
  spans: number[];
}

export interface PlayHitchSnapshot {
  runningSec: number;
  totalFrames: number;
  hitchCount: number;
  hitchThresholdMs: number;
  longTaskCount: number;
  reactRenderCount: number;
  avgFrameMs: number;
  p95FrameMs: number;
  maxFrameMs: number;
  outsideAvgMs: number;
  outsidePeakMs: number;
  slotAvgMs: number[];
  slotPeakMs: number[];
  historyFrameMs: Float32Array;
  historyCount: number;
  historyCursor: number;
  hitches: PlayHitchEvent[];
  heapMB?: number;
  heapLimitMB?: number;
}

const HISTORY_LEN = 120;
const MAX_HITCH_LOG = 24;
const STARTUP_WARMUP_MS = 2500;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function formatClockFromHour(hour: number): string {
  const norm = ((hour % 24) + 24) % 24;
  const mins = Math.floor(norm * 60);
  const hh = Math.floor(mins / 60).toString().padStart(2, '0');
  const mm = (mins % 60).toString().padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Zero-GC real-time frame hitch & freeze profiler for Play Mode.
 * Tracks per-subsystem CPU durations, outside-tick gaps (GC / GPU stall / browser main-thread),
 * JS heap drops (GC detection), React re-render spikes, and PerformanceObserver long tasks.
 */
export class PlayHitchProfiler {
  public hitchThresholdMs = 50;

  private sessionStartMs = 0;
  private lastFrameStartMs = 0;
  private currentFrameStartMs = 0;
  private lastTickTotalMs = 0;
  private lastReactRenderCount = 0;
  private currentFrameReactDelta = 0;
  private lastHeapMB: number | undefined = undefined;
  private currentFrameHeapMB: number | undefined = undefined;
  private currentFrameHeapDeltaMB = 0;
  private lastHitchElapsedSec: number | null = null;
  private nextHitchId = 1;
  private totalFrames = 0;
  private hitchCount = 0;
  private longTaskCount = 0;
  private recentLongTaskMs = 0;
  private recentLongTaskAtMs = 0;
  private maxFrameMs = 0;
  private hiddenResumeGraceUntil = 0;
  private prevFrameWasHitch = false;

  // Fixed typed-array scratch & rolling buffers (zero allocations in hot tick loop)
  private readonly currentSpans = new Float32Array(HITCH_SLOT_COUNT);
  private readonly slotAvg = new Float32Array(HITCH_SLOT_COUNT);
  private readonly slotPeak = new Float32Array(HITCH_SLOT_COUNT);
  private readonly slotPeakDecayAt = new Float64Array(HITCH_SLOT_COUNT);
  private outsideAvg = 0;
  private outsidePeak = 0;
  private outsidePeakAt = 0;

  private readonly historyFrameMs = new Float32Array(HISTORY_LEN);
  private historyCount = 0;
  private historyCursor = 0;

  private readonly hitches: PlayHitchEvent[] = [];
  private longTaskObserver: PerformanceObserver | null = null;
  private visibilityHandler: (() => void) | null = null;

  public start(): void {
    const now = performance.now();
    this.sessionStartMs = now;
    this.lastFrameStartMs = now;
    this.currentFrameStartMs = now;
    this.lastTickTotalMs = 0;
    this.lastHeapMB = readJsHeapUsageMB()?.usedMB;

    if (typeof document !== 'undefined' && !this.visibilityHandler) {
      this.visibilityHandler = () => {
        if (document.visibilityState === 'visible') {
          const ts = performance.now();
          this.lastFrameStartMs = ts;
          this.hiddenResumeGraceUntil = ts + 600;
        }
      };
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }

    if (
      !this.longTaskObserver &&
      typeof PerformanceObserver !== 'undefined' &&
      Array.isArray(PerformanceObserver.supportedEntryTypes) &&
      PerformanceObserver.supportedEntryTypes.includes('longtask')
    ) {
      try {
        this.longTaskObserver = new PerformanceObserver((list) => {
          const ts = performance.now();
          if (ts - this.sessionStartMs < STARTUP_WARMUP_MS || ts < this.hiddenResumeGraceUntil) {
            return;
          }
          for (const entry of list.getEntries()) {
            if (entry.duration >= 45) {
              this.longTaskCount++;
              if (ts - this.recentLongTaskAtMs > 250 || entry.duration > this.recentLongTaskMs) {
                this.recentLongTaskMs = entry.duration;
                this.recentLongTaskAtMs = ts;
              }
            }
          }
        });
        this.longTaskObserver.observe({ entryTypes: ['longtask'] });
      } catch {
        this.longTaskObserver = null;
      }
    }
  }

  public stop(): void {
    if (this.longTaskObserver) {
      try {
        this.longTaskObserver.disconnect();
      } catch {
        // ignore
      }
      this.longTaskObserver = null;
    }
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  public reset(): void {
    const now = performance.now();
    this.sessionStartMs = now;
    this.lastFrameStartMs = now;
    this.hitches.length = 0;
    this.hitchCount = 0;
    this.longTaskCount = 0;
    this.totalFrames = 0;
    this.maxFrameMs = 0;
    this.lastHitchElapsedSec = null;
    this.slotAvg.fill(0);
    this.slotPeak.fill(0);
    this.slotPeakDecayAt.fill(0);
    this.outsideAvg = 0;
    this.outsidePeak = 0;
    this.outsidePeakAt = 0;
    this.historyFrameMs.fill(0);
    this.historyCount = 0;
    this.historyCursor = 0;
    this.prevFrameWasHitch = false;
  }

  public beginFrame(nowMs: number, reactRenderCount: number): void {
    if (this.sessionStartMs === 0) {
      this.start();
    }
    this.currentFrameStartMs = nowMs;
    this.currentSpans.fill(0);
    this.currentFrameReactDelta = Math.max(0, reactRenderCount - this.lastReactRenderCount);
    this.lastReactRenderCount = reactRenderCount;

    // Sample JS heap delta (cheap getter in Chromium; detects sudden GC collection drops)
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    if (mem && Number.isFinite(mem.usedJSHeapSize)) {
      const usedMB = mem.usedJSHeapSize / (1024 * 1024);
      this.currentFrameHeapDeltaMB =
        this.lastHeapMB !== undefined ? usedMB - this.lastHeapMB : 0;
      this.currentFrameHeapMB = usedMB;
      this.lastHeapMB = usedMB;
    } else {
      this.currentFrameHeapMB = undefined;
      this.currentFrameHeapDeltaMB = 0;
    }
  }

  public addSpan(slot: number, durationMs: number): void {
    if (slot >= 0 && slot < HITCH_SLOT_COUNT && durationMs > 0) {
      this.currentSpans[slot] += durationMs;
    }
  }

  public endFrame(
    endMs: number,
    reactRenderCount: number,
    liveHour: number,
    liveSeason: string
  ): boolean {
    const frameGapMs =
      this.lastFrameStartMs > 0 ? Math.max(0, this.currentFrameStartMs - this.lastFrameStartMs) : 16.6;
    const tickTotalMs = Math.max(0, endMs - this.currentFrameStartMs);
    const outsideTickMs = Math.max(0, frameGapMs - this.lastTickTotalMs);

    const extraReactDelta = Math.max(0, reactRenderCount - this.lastReactRenderCount);
    const totalReactDelta = this.currentFrameReactDelta + extraReactDelta;
    this.lastReactRenderCount = reactRenderCount;

    this.lastFrameStartMs = this.currentFrameStartMs;
    this.lastTickTotalMs = tickTotalMs;
    this.totalFrames++;

    // Record rolling frame-time history for sparkline
    this.historyFrameMs[this.historyCursor] = Math.min(250, frameGapMs);
    this.historyCursor = (this.historyCursor + 1) % HISTORY_LEN;
    if (this.historyCount < HISTORY_LEN) this.historyCount++;

    const alpha = this.totalFrames < 10 ? 0.35 : 0.08;
    for (let i = 0; i < HITCH_SLOT_COUNT; i++) {
      const v = this.currentSpans[i];
      this.slotAvg[i] = this.slotAvg[i] * (1 - alpha) + v * alpha;
      if (v >= this.slotPeak[i] || endMs - this.slotPeakDecayAt[i] > 5000) {
        this.slotPeak[i] = v;
        this.slotPeakDecayAt[i] = endMs;
      }
    }
    this.outsideAvg = this.outsideAvg * (1 - alpha) + outsideTickMs * alpha;
    if (outsideTickMs >= this.outsidePeak || endMs - this.outsidePeakAt > 5000) {
      this.outsidePeak = outsideTickMs;
      this.outsidePeakAt = endMs;
    }

    const elapsedMs = endMs - this.sessionStartMs;
    const isVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
    if (!isVisible || elapsedMs < STARTUP_WARMUP_MS || endMs < this.hiddenResumeGraceUntil) {
      return false;
    }

    if (frameGapMs > this.maxFrameMs) {
      this.maxFrameMs = frameGapMs;
    }

    // Avoid double-logging a single slow tick on Frame N+1 (where frameGapMs simply echoes Frame N's tickTotalMs)
    const ownWorkMs = Math.max(tickTotalMs, outsideTickMs);
    const effectiveMs = this.prevFrameWasHitch ? ownWorkMs : Math.max(frameGapMs, tickTotalMs);
    if (effectiveMs < this.hitchThresholdMs) {
      this.prevFrameWasHitch = false;
      return false;
    }
    this.prevFrameWasHitch = true;

    // Hitch detected! Attribute to the dominant subsystem or external browser stall
    this.hitchCount++;
    const elapsedSec = elapsedMs / 1000;
    const intervalSec =
      this.lastHitchElapsedSec !== null ? elapsedSec - this.lastHitchElapsedSec : null;
    this.lastHitchElapsedSec = elapsedSec;

    let topSlot = 0;
    let topSlotMs = -1;
    for (let i = 0; i < HITCH_SLOT_COUNT; i++) {
      if (this.currentSpans[i] > topSlotMs) {
        topSlotMs = this.currentSpans[i];
        topSlot = i;
      }
    }

    const hasRecentLongTask =
      this.recentLongTaskAtMs > 0 && endMs - this.recentLongTaskAtMs <= 350;
    const longTaskMs = hasRecentLongTask ? round1(this.recentLongTaskMs) : undefined;
    const gcDropMB = this.currentFrameHeapDeltaMB <= -5.5 ? -this.currentFrameHeapDeltaMB : 0;

    let culprit: string;
    let detail: string;

    if (outsideTickMs >= topSlotMs && outsideTickMs >= 20) {
      if (gcDropMB >= 5.5) {
        culprit = `JS GC Pause (-${round1(gcDropMB)}MB)`;
        detail = `Outside-tick gap ${round1(outsideTickMs)}ms with heap drop`;
      } else if (totalReactDelta > 0) {
        culprit = `React Re-Render (+${totalReactDelta})`;
        detail = `Outside-tick gap ${round1(outsideTickMs)}ms during React update`;
      } else {
        const rmEvents = resourceMonitor.getEvents();
        const latestRm = rmEvents.length > 0 ? rmEvents[rmEvents.length - 1] : null;
        const rmHint = latestRm?.attributedTo ? ` (${latestRm.attributedTo})` : '';
        culprit = hasRecentLongTask ? 'Browser Long Task / GPU' : 'Outside-Tick / GPU Stall';
        detail = `Gap ${round1(outsideTickMs)}ms outside tick${
          longTaskMs ? `, longtask ${longTaskMs}ms` : ''
        }${rmHint}`;
      }
    } else {
      culprit = `${HITCH_SLOT_LABELS[topSlot]} (${round1(topSlotMs)}ms)`;
      detail = `Tick ${round1(tickTotalMs)}ms (outside ${round1(outsideTickMs)}ms)`;
    }

    const ev: PlayHitchEvent = {
      id: this.nextHitchId++,
      elapsedSec: round1(elapsedSec),
      intervalSec: intervalSec !== null ? round1(intervalSec) : null,
      frameGapMs: round1(frameGapMs),
      tickTotalMs: round1(tickTotalMs),
      outsideTickMs: round1(outsideTickMs),
      culprit,
      detail,
      gameClock: formatClockFromHour(liveHour),
      season: liveSeason,
      heapMB: this.currentFrameHeapMB !== undefined ? round1(this.currentFrameHeapMB) : undefined,
      heapDeltaMB:
        this.currentFrameHeapMB !== undefined ? round1(this.currentFrameHeapDeltaMB) : undefined,
      reactRendersDelta: totalReactDelta,
      longTaskMs,
      spans: Array.from(this.currentSpans, (x) => round1(x)),
    };

    this.hitches.unshift(ev);
    if (this.hitches.length > MAX_HITCH_LOG) {
      this.hitches.pop();
    }
    return true;
  }

  public getHitchCount(): number {
    return this.hitchCount;
  }

  public getSnapshot(reactRenderCount: number): PlayHitchSnapshot {
    const now = performance.now();
    const count = this.historyCount;
    let sum = 0;
    const sorted = new Array<number>(count);
    for (let i = 0; i < count; i++) {
      const idx = (this.historyCursor - count + i + HISTORY_LEN) % HISTORY_LEN;
      const v = this.historyFrameMs[idx];
      sum += v;
      sorted[i] = v;
    }
    sorted.sort((a, b) => a - b);
    const avgFrameMs = count > 0 ? round1(sum / count) : 0;
    const p95FrameMs = count > 0 ? round1(sorted[Math.min(count - 1, Math.floor(count * 0.95))]) : 0;

    const heap = readJsHeapUsageMB();
    return {
      runningSec: round1(Math.max(0, (now - this.sessionStartMs) / 1000)),
      totalFrames: this.totalFrames,
      hitchCount: this.hitchCount,
      hitchThresholdMs: this.hitchThresholdMs,
      longTaskCount: this.longTaskCount,
      reactRenderCount,
      avgFrameMs,
      p95FrameMs,
      maxFrameMs: round1(this.maxFrameMs),
      outsideAvgMs: round1(this.outsideAvg),
      outsidePeakMs: round1(this.outsidePeak),
      slotAvgMs: Array.from(this.slotAvg, (v) => round1(v)),
      slotPeakMs: Array.from(this.slotPeak, (v) => round1(v)),
      historyFrameMs: this.historyFrameMs,
      historyCount: this.historyCount,
      historyCursor: this.historyCursor,
      hitches: [...this.hitches],
      heapMB: heap?.usedMB,
      heapLimitMB: heap?.limitMB,
    };
  }

  public formatReportText(
    meta: {
      backend: string;
      fps: number;
      calls: number;
      triangles: number;
      toggles: PlayDiagToggles;
      reactRenderCount: number;
      sceneSummaryLines?: string[];
    }
  ): string {
    const snap = this.getSnapshot(meta.reactRenderCount);
    const disabled = (Object.entries(meta.toggles) as Array<[keyof PlayDiagToggles, boolean]>)
      .filter(([, on]) => !on)
      .map(([k]) => k);

    const lines: string[] = [
      `=== Play Mode Hitch Diagnostic Report (${snap.runningSec}s run) ===`,
      `Backend: ${meta.backend} | FPS: ${meta.fps} | Draws/frame: ${meta.calls} | Tris/frame: ${meta.triangles.toLocaleString()}`,
      `Frame Gap: avg ${snap.avgFrameMs}ms | p95 ${snap.p95FrameMs}ms | max ${snap.maxFrameMs}ms`,
      `Hitches (>=${snap.hitchThresholdMs}ms): ${snap.hitchCount} | LongTasks: ${snap.longTaskCount} | React Renders: ${snap.reactRenderCount}${
        snap.heapMB !== undefined ? ` | JS Heap: ${snap.heapMB}/${snap.heapLimitMB ?? '?'} MB` : ''
      }`,
      `Disabled Toggles: ${disabled.length > 0 ? disabled.join(', ') : 'none (all ON)'}`,
      ``,
      `-- Subsystems (avg / 5s peak ms) --`,
      ...HITCH_SLOT_LABELS.map(
        (label, i) => `  ${label.padEnd(16)} avg ${snap.slotAvgMs[i]}ms | peak ${snap.slotPeakMs[i]}ms`
      ),
      `  ${'Outside-Tick Gap'.padEnd(16)} avg ${snap.outsideAvgMs}ms | peak ${snap.outsidePeakMs}ms`,
    ];

    if (meta.sceneSummaryLines && meta.sceneSummaryLines.length > 0) {
      lines.push(``, `-- Scene Mesh & Shadow Breakdown --`, ...meta.sceneSummaryLines);
    }

    lines.push(``, `-- Captured Hitches (newest first, up to ${MAX_HITCH_LOG}) --`);

    if (snap.hitches.length === 0) {
      lines.push(`  (No hitches >= ${snap.hitchThresholdMs}ms captured yet)`);
    } else {
      for (const h of snap.hitches) {
        const deltaStr = h.intervalSec !== null ? ` Δ${h.intervalSec}s` : '';
        const heapStr =
          h.heapMB !== undefined
            ? ` heap=${h.heapMB}MB(${(h.heapDeltaMB ?? 0) >= 0 ? '+' : ''}${h.heapDeltaMB ?? 0})`
            : '';
        const spanPairs = HITCH_SLOT_LABELS.map((lbl, idx) =>
          h.spans[idx] >= 2 ? `${lbl.split(' ')[0]}:${h.spans[idx]}ms` : ''
        )
          .filter(Boolean)
          .join(' ');
        lines.push(
          `  [#${h.id} t=${h.elapsedSec}s${deltaStr} clk=${h.gameClock} ${h.season}] gap=${h.frameGapMs}ms tick=${h.tickTotalMs}ms out=${h.outsideTickMs}ms -> ${h.culprit}${heapStr}${
            spanPairs ? ` | ${spanPairs}` : ''
          }`
        );
      }
    }

    return lines.join('\n');
  }
}

export interface PlayPerfSnapshot {
  fps: number;
  frameMs: number;
  calls: number;
  triangles: number;
  backend: string;
  heapMB?: number;
  heapLimitMB?: number;
}

/**
 * On-demand (button-click only, zero per-frame cost) scene mesh & shadow-caster audit.
 * Identifies which scene groups contribute the most triangles and CSM shadow triangles.
 */
export function scanSceneRenderBreakdown(scene: {
  traverseVisible?: (cb: (obj: unknown) => void) => void;
} | null | undefined): string[] {
  if (!scene || typeof scene.traverseVisible !== 'function') return [];

  type Bucket = {
    label: string;
    meshes: number;
    shadowMeshes: number;
    tris: number;
    shadowTris: number;
  };
  const buckets = new Map<string, Bucket>();
  let totalMeshes = 0;
  let totalShadowMeshes = 0;
  let totalTris = 0;
  let totalShadowTris = 0;

  const classify = (obj: {
    name?: string;
    parent?: { name?: string; parent?: unknown } | null;
    userData?: Record<string, unknown>;
    isInstancedMesh?: boolean;
    isSkinnedMesh?: boolean;
  }): string => {
    const names: string[] = [];
    let cur: { name?: string; parent?: unknown } | null | undefined = obj;
    for (let depth = 0; depth < 8 && cur; depth++) {
      if (typeof cur.name === 'string' && cur.name.trim().length > 0) {
        names.push(cur.name.trim());
      }
      cur = cur.parent as { name?: string; parent?: unknown } | null | undefined;
    }
    const ud = obj.userData;
    if (ud?.paintPart === 'leaves') return names[0] ? `Foliage:${names[0].slice(0, 18)}` : 'CanopyLeaves';
    if (ud?.paintPart === 'bark') return names[0] ? `Bark:${names[0].slice(0, 20)}` : 'TreeBark';
    if (ud?.isGrassChunk) return 'GrassChunks';
    if (names.length > 0) {
      const n = names[0];
      if (/grass/i.test(n)) return 'GrassChunks';
      if (/terrain|chunk/i.test(n)) return 'TerrainChunks';
      if (/player|village|staticbatch|building|cottage|shop/i.test(n)) return `Build:${n.slice(0, 20)}`;
      if (/tree|canopy|leaf|leaves|oak|pine|birch|foliage|forest/i.test(n)) return `Foliage:${n.slice(0, 18)}`;
      return n.slice(0, 26);
    }
    if (obj.isSkinnedMesh) return 'SkinnedCharacters';
    if (obj.isInstancedMesh) return 'InstancedMeshes(unnamed)';
    return 'StaticMeshes(unnamed)';
  };

  scene.traverseVisible((raw) => {
    const obj = raw as {
      isMesh?: boolean;
      isInstancedMesh?: boolean;
      isSkinnedMesh?: boolean;
      count?: number;
      castShadow?: boolean;
      name?: string;
      parent?: { name?: string; parent?: unknown } | null;
      userData?: Record<string, unknown>;
      material?: { visible?: boolean } | Array<{ visible?: boolean }>;
      geometry?: {
        index?: { count: number } | null;
        drawRange?: { start: number; count: number };
        attributes?: { position?: { count: number } };
        instanceCount?: number;
      };
    };
    if (!obj.isMesh || !obj.geometry) return;
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        if (obj.material.every((m) => m?.visible === false)) return;
      } else if (obj.material.visible === false) {
        return;
      }
    }
    const geo = obj.geometry;
    const rawCount = geo.index ? geo.index.count : geo.attributes?.position?.count ?? 0;
    const drawCount =
      geo.drawRange && Number.isFinite(geo.drawRange.count) && geo.drawRange.count < rawCount
        ? Math.max(0, geo.drawRange.count)
        : rawCount;
    const baseTris = Math.floor(drawCount / 3);
    if (baseTris <= 0) return;

    const instCount = obj.isInstancedMesh
      ? Math.max(0, obj.count ?? 0)
      : typeof geo.instanceCount === 'number' && Number.isFinite(geo.instanceCount)
      ? Math.max(0, geo.instanceCount)
      : 1;
    const tris = baseTris * instCount;
    const shadows = Boolean(obj.castShadow);

    totalMeshes++;
    totalTris += tris;
    if (shadows) {
      totalShadowMeshes++;
      totalShadowTris += tris;
    }

    const label = classify(obj);
    let b = buckets.get(label);
    if (!b) {
      b = { label, meshes: 0, shadowMeshes: 0, tris: 0, shadowTris: 0 };
      buckets.set(label, b);
    }
    b.meshes++;
    b.tris += tris;
    if (shadows) {
      b.shadowMeshes++;
      b.shadowTris += tris;
    }
  });

  const top = Array.from(buckets.values())
    .sort((a, b) => b.tris - a.tris)
    .slice(0, 8);

  const out: string[] = [
    `  Visible Meshes: ${totalMeshes} (Shadow Casters: ${totalShadowMeshes})`,
    `  Scene Geometry: ${totalTris.toLocaleString()} tris (Shadow-Casting: ${totalShadowTris.toLocaleString()} tris)`,
  ];
  for (const b of top) {
    out.push(
      `  - ${b.label.padEnd(26)} ${b.tris.toLocaleString().padStart(10)} tris | shadow ${b.shadowTris
        .toLocaleString()
        .padStart(9)} tris (${b.meshes}m/${b.shadowMeshes}s)`
    );
  }
  return out;
}

