import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioLines,
  Copy,
  Disc3,
  FolderPlus,
  Layers,
  Loader2,
  MapPin,
  Mic,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import {
  applyAudioScoreToStore,
  buildAudioScoreSnapshot,
} from '../../ai/aiAppliers';
import {
  generateLevelScoreWithAi,
  generateSynthPatchWithAi,
  runSmartClipCleanupWithAi,
} from '../../ai/audioAi';
import {
  setContextualAiPanelOpen,
  useContextualAiPanelState,
  useRegisterStudioAiBridge,
} from '../../ai/studioBridge';
import { ContextualAiPanel } from '../ai/ContextualAiModal';
import {
  EntityKindMeta,
  MusicMoodOptions,
  SoundEffectOptions,
} from '../../data/registries';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  AudioAssetKind,
  AudioBeatSignature,
  AudioCategory,
  AudioClipMeta,
  AudioFadeCurve,
  AudioMusicCategory,
  AudioSfxCategory,
  LevelAudioZone,
  LevelSfxSlot,
  MusicMood,
} from '../../types/maker';
import { AudioEngine } from '../../utils/audio/audio';
import {
  audioBufferToWavArrayBuffer,
  detectBpmAndBeats,
  extractWaveformPeaks,
  findNearestZeroCrossing,
  generateBeatGrid,
  generateDownbeatGrid,
  quantizeLoopToMeasures,
  renderEditedAudioToWav,
} from '../../utils/audio/audioDsp';
import { SYNTH_SFX_STARTER_PROMPTS } from '../../utils/audio/audioSynthPatch';
import {
  analyzeUploadedAudio,
  deleteAudioRecord,
  formatAudioDuration,
  saveAudioMetaOnly,
  saveAudioRecord,
} from '../../utils/audio/audioVault';
import { getTerrainRadius, uid } from '../../utils/terrain';
import { useAudioLibrary } from '../../utils/audio/useAudioLibrary';
import { FieldLabel } from '../ui/MakerUI';
import {
  DrawnAudioIcon,
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

const SFX_CATEGORIES: { id: AudioSfxCategory; label: string }[] = [
  { id: 'jump', label: 'Jump' },
  { id: 'hit', label: 'Hit' },
  { id: 'pickup', label: 'Pickup' },
  { id: 'magic', label: 'Magic' },
  { id: 'impact', label: 'Impact' },
  { id: 'ui', label: 'UI' },
  { id: 'environment', label: 'Environment' },
  { id: 'custom', label: 'Custom' },
];

const MUSIC_CATEGORIES: { id: AudioMusicCategory; label: string }[] = [
  { id: 'adventure', label: 'Adventure' },
  { id: 'battle', label: 'Battle' },
  { id: 'victory', label: 'Victory' },
  { id: 'calm', label: 'Calm' },
  { id: 'mystery', label: 'Mystery' },
  { id: 'tense', label: 'Tense' },
  { id: 'custom', label: 'Custom' },
];

const LEVEL_SFX_SLOTS: { slot: LevelSfxSlot; label: string }[] = [
  { slot: 'jump', label: 'Jump' },
  { slot: 'coin', label: 'Coin / Pickup' },
  { slot: 'hit', label: 'Attack / Hit' },
  { slot: 'door', label: 'Door / Chest' },
  { slot: 'portal', label: 'Portal / Warp' },
  { slot: 'step', label: 'Footstep' },
];

const ZONE_COLORS = ['#F3C454', '#38BDF8', '#2BB673', '#F59E0B', '#FB7185', '#34D399'];

interface EditorDraft {
  name: string;
  kind: AudioAssetKind;
  category: AudioCategory;
  loop: boolean;
  trimStartSec: number;
  trimEndSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: AudioFadeCurve;
  loopCrossfadeSec: number;
  volume: number;
  normalize: boolean;
  bpm: number;
  beatOffsetSec: number;
  beatsPerBar: AudioBeatSignature;
  showBeatGrid: boolean;
}

const MiniWaveform: React.FC<{
  peaks?: number[];
  color: string;
  height?: number;
}> = ({ peaks, color, height = 26 }) => {
  const bars = useMemo(() => {
    const src = peaks && peaks.length > 0 ? peaks : [0.2, 0.5, 0.8, 0.4, 0.7, 0.3, 0.6, 0.25];
    const target = 28;
    const out: number[] = [];
    for (let i = 0; i < target; i++) {
      const idx = Math.min(src.length - 1, Math.floor((i * src.length) / target));
      out.push(Math.max(0.08, src[idx] ?? 0.2));
    }
    return out;
  }, [peaks]);

  return (
    <svg
      viewBox={`0 0 ${bars.length * 4} ${height}`}
      className="w-full shrink-0 overflow-hidden"
      style={{ height }}
      aria-hidden="true"
    >
      {bars.map((v, i) => {
        const barH = Math.max(2, v * (height - 2));
        const y = (height - barH) / 2;
        return (
          <rect
            key={i}
            x={i * 4 + 0.6}
            y={y}
            width={2.6}
            height={barH}
            rx={1}
            fill={color}
            opacity={0.85}
          />
        );
      })}
    </svg>
  );
};

export const AudioStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentLevel, currentEntity } = store;
  const aiPanelState = useContextualAiPanelState();
  const { clips, loading, restoreStarterLibrary } = useAudioLibrary();

  const [workspaceTab, setWorkspaceTab] = useState<'editor' | 'sections'>('editor');
  const [kindFilter, setKindFilter] = useState<'all' | AudioAssetKind>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [playingCardClipId, setPlayingCardClipId] = useState<string | null>(null);

  // Loaded AudioBuffer for waveform & beat analysis
  const [decodedBuffer, setDecodedBuffer] = useState<AudioBuffer | null>(null);
  const [bufferLoading, setBufferLoading] = useState(false);
  const [draft, setDraft] = useState<EditorDraft>({
    name: 'Untitled Clip',
    kind: 'sfx',
    category: 'custom',
    loop: false,
    trimStartSec: 0,
    trimEndSec: 1,
    fadeInSec: 0,
    fadeOutSec: 0,
    fadeCurve: 'smooth',
    loopCrossfadeSec: 0,
    volume: 1,
    normalize: false,
    bpm: 120,
    beatOffsetSec: 0,
    beatsPerBar: 4,
    showBeatGrid: true,
  });

  const [beatConfidence, setBeatConfidence] = useState<number | null>(null);
  const [quantizedBarsLabel, setQuantizedBarsLabel] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [scrollFrac, setScrollFrac] = useState<number>(0);
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [isAuditioning, setIsAuditioning] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Mic Recording & File Upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const tapTimesRef = useRef<number[]>([]);

  // Waveform interaction
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragHandleRef = useRef<'start' | 'end' | 'playhead' | null>(null);

  // Sections & Zones editor state
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [quickRuleEntityId, setQuickRuleEntityId] = useState<string>('');
  const [quickRuleWhen, setQuickRuleWhen] = useState<string>('playerTouches');
  const [quickRuleMode, setQuickRuleMode] = useState<'oneOff' | 'loop'>('oneOff');
  const [quickRuleDuration, setQuickRuleDuration] = useState<number>(0);
  const [quickRuleFadeIn, setQuickRuleFadeIn] = useState<number>(0);
  const [quickRuleFadeOut, setQuickRuleFadeOut] = useState<number>(0.25);

  // AI Audio Features State (Synth SFX Patcher, Smart Cleanup, Score This Level)
  const [showSynthDrawer, setShowSynthDrawer] = useState(false);
  const [synthPrompt, setSynthPrompt] = useState('');
  const [synthRetroMode, setSynthRetroMode] = useState(false);
  const [synthVariations, setSynthVariations] = useState<1 | 3>(1);
  const [synthBusy, setSynthBusy] = useState(false);
  const [autoCleanOnImport, setAutoCleanOnImport] = useState(true);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<string | null>(null);
  const [scorePrompt, setScorePrompt] = useState('');
  const [scoreBusy, setScoreBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  useRegisterStudioAiBridge({
    id: 'audio-studio-stage',
    context: 'audio',
    title: 'Sound & Music Studio',
    subtitle: 'Score levels, wire audio zones & synthesize layered SFX patches',
    saveLabel: 'Apply Score to Level',
    getSnapshot: () => buildAudioScoreSnapshot(store, clips),
    applyResult: (rawData, options) => applyAudioScoreToStore(store, rawData, options),
  });

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null,
    [clips, selectedClipId]
  );

  // Keep selectedClipId valid
  useEffect(() => {
    if (!selectedClipId && clips.length > 0) {
      setSelectedClipId(clips[0].id);
    }
  }, [clips, selectedClipId]);

  // Keep quick rule target entity defaulted
  useEffect(() => {
    if (currentEntity?.id) {
      setQuickRuleEntityId(currentEntity.id);
    } else if (currentLevel?.entities[0]?.id && !quickRuleEntityId) {
      setQuickRuleEntityId(currentLevel.entities[0].id);
    }
  }, [currentEntity?.id, currentLevel?.entities, quickRuleEntityId]);

  // Keep selected zone valid when level changes
  useEffect(() => {
    const zones = currentLevel?.audio?.zones ?? [];
    if (zones.length === 0) {
      setSelectedZoneId(null);
    } else if (!selectedZoneId || !zones.some((z) => z.id === selectedZoneId)) {
      setSelectedZoneId(zones[0].id);
    }
  }, [currentLevel?.id, currentLevel?.audio?.zones, selectedZoneId]);

  // Stop preview on unmount
  useEffect(() => {
    return () => {
      AudioEngine.stopChannel('audio_studio_editor', 0.03);
      AudioEngine.stopChannel('audio_studio_card', 0.03);
    };
  }, []);

  const showNotice = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  useEffect(() => {
    if (!statusMessage) return;
    const t = window.setTimeout(() => setStatusMessage(null), 3200);
    return () => window.clearTimeout(t);
  }, [statusMessage]);

  // Load buffer + draft when selected clip changes
  useEffect(() => {
    if (!selectedClip) {
      setDecodedBuffer(null);
      return;
    }
    let cancelled = false;
    setBufferLoading(true);
    setBeatConfidence(null);
    setQuantizedBarsLabel(null);
    setCleanupSummary(null);
    setZoom(1);
    setScrollFrac(0);
    AudioEngine.stopChannel('audio_studio_editor', 0.03);
    setIsAuditioning(false);

    const baseDur = Math.max(0.05, selectedClip.durationSec || 1);
    setDraft({
      name: selectedClip.name,
      kind: selectedClip.kind,
      category: selectedClip.category,
      loop: selectedClip.loop,
      trimStartSec: selectedClip.trimStartSec ?? 0,
      trimEndSec: selectedClip.trimEndSec ?? baseDur,
      fadeInSec: selectedClip.fadeInSec ?? 0,
      fadeOutSec: selectedClip.fadeOutSec ?? 0,
      fadeCurve: selectedClip.fadeCurve ?? 'smooth',
      loopCrossfadeSec: selectedClip.loopCrossfadeSec ?? 0,
      volume: selectedClip.volume ?? 1,
      normalize: false,
      bpm: selectedClip.bpm ?? (selectedClip.kind === 'music' ? 120 : 120),
      beatOffsetSec: selectedClip.beatOffsetSec ?? 0,
      beatsPerBar: selectedClip.beatsPerBar ?? 4,
      showBeatGrid: selectedClip.kind === 'music' || Boolean(selectedClip.bpm),
    });
    setPlayheadSec(selectedClip.trimStartSec ?? 0);

    void AudioEngine.getClipBuffer(selectedClip.id).then(({ buffer }) => {
      if (cancelled) return;
      setDecodedBuffer(buffer);
      setBufferLoading(false);
      if (buffer) {
        setDraft((prev) => ({
          ...prev,
          trimStartSec: Math.min(prev.trimStartSec, Math.max(0, buffer.duration - 0.05)),
          trimEndSec:
            prev.trimEndSec > 0.05 && prev.trimEndSec <= buffer.duration
              ? prev.trimEndSec
              : buffer.duration,
        }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [selectedClip?.id]);

  // Filtered library list
  const filteredClips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clips.filter((c) => {
      if (kindFilter !== 'all' && c.kind !== kindFilter) return false;
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [clips, kindFilter, categoryFilter, searchQuery]);

  const categoryChoices = useMemo(() => {
    if (kindFilter === 'sfx') return SFX_CATEGORIES;
    if (kindFilter === 'music') return MUSIC_CATEGORIES;
    return [
      ...MUSIC_CATEGORIES.filter((c) => c.id !== 'custom'),
      ...SFX_CATEGORIES.filter((c) => c.id !== 'custom'),
      { id: 'custom', label: 'Custom' },
    ];
  }, [kindFilter]);

  const bufferDuration = decodedBuffer?.duration ?? selectedClip?.durationSec ?? 1;
  const editedLengthSec = Math.max(0.02, draft.trimEndSec - draft.trimStartSec);

  // Compute beat & downbeat times for overlay
  const beatGrid = useMemo(() => {
    if (!draft.showBeatGrid || !draft.bpm || draft.bpm < 30) {
      return { beats: [] as number[], downbeats: [] as number[] };
    }
    return {
      beats: generateBeatGrid(bufferDuration, draft.bpm, draft.beatOffsetSec),
      downbeats: generateDownbeatGrid(
        bufferDuration,
        draft.bpm,
        draft.beatOffsetSec,
        draft.beatsPerBar
      ),
    };
  }, [draft.showBeatGrid, draft.bpm, draft.beatOffsetSec, draft.beatsPerBar, bufferDuration]);

  // Draw High-DPI Waveform + Fades + Trim + Beat/Bar Grid
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(140, Math.round(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const isDark = store.theme === 'dark';
    ctx.fillStyle = isDark ? '#0B1710' : '#EBF4E9';
    ctx.fillRect(0, 0, w, h);

    const totalDur = Math.max(0.05, bufferDuration);
    const visibleDur = totalDur / Math.max(1, zoom);
    const viewStart = Math.max(0, Math.min(totalDur - visibleDur, scrollFrac * (totalDur - visibleDur)));
    const viewEnd = Math.min(totalDur, viewStart + visibleDur);
    const timeToX = (t: number) => ((t - viewStart) / Math.max(0.001, viewEnd - viewStart)) * w;

    // Subtle center baseline
    const midY = h * 0.54;
    const waveHalfH = h * 0.37;
    ctx.strokeStyle = isDark ? 'rgba(156, 184, 165, 0.16)' : 'rgba(54, 91, 67, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    // Beat & Bar Gridlines
    if (draft.showBeatGrid && beatGrid.beats.length > 0) {
      const downbeatSet = new Set(beatGrid.downbeats.map((t) => t.toFixed(3)));
      for (const bt of beatGrid.beats) {
        if (bt < viewStart - 0.01 || bt > viewEnd + 0.01) continue;
        const x = timeToX(bt);
        const isBar = downbeatSet.has(bt.toFixed(3));
        ctx.strokeStyle = isBar
          ? isDark
            ? 'rgba(243, 196, 84, 0.38)'
            : 'rgba(184, 125, 20, 0.38)'
          : isDark
            ? 'rgba(156, 184, 165, 0.16)'
            : 'rgba(54, 91, 67, 0.15)';
        ctx.lineWidth = isBar ? 1.3 : 1;
        ctx.beginPath();
        ctx.moveTo(x, 18);
        ctx.lineTo(x, h);
        ctx.stroke();

        if (isBar) {
          const barIdx =
            beatGrid.downbeats.findIndex((d) => Math.abs(d - bt) < 0.015) + 1;
          if (barIdx > 0) {
            ctx.fillStyle = isDark ? '#F3C454' : '#B87D14';
            ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
            ctx.fillText(`B${barIdx}`, x + 3, 12);
          }
        }
      }
    }

    // Waveform bars (sample directly from decodedBuffer when zoomed or peaks fallback)
    const barStep = 3;
    const barCount = Math.floor(w / barStep);
    const accent = draft.kind === 'music' ? '#F3C454' : '#38BDF8';
    const mutedBar = isDark ? 'rgba(156, 184, 165, 0.28)' : 'rgba(54, 91, 67, 0.25)';

    if (decodedBuffer) {
      const data = decodedBuffer.getChannelData(0);
      const sr = decodedBuffer.sampleRate;
      for (let i = 0; i < barCount; i++) {
        const t0 = viewStart + (i / barCount) * visibleDur;
        const t1 = viewStart + ((i + 1) / barCount) * visibleDur;
        const s0 = Math.max(0, Math.floor(t0 * sr));
        const s1 = Math.min(data.length, Math.max(s0 + 1, Math.floor(t1 * sr)));
        let peak = 0;
        const stride = Math.max(1, Math.floor((s1 - s0) / 32));
        for (let s = s0; s < s1; s += stride) {
          const v = Math.abs(data[s]);
          if (v > peak) peak = v;
        }
        const tMid = (t0 + t1) * 0.5;
        const inSelection = tMid >= draft.trimStartSec && tMid <= draft.trimEndSec;

        // Envelope gain visualization for Fade In / Fade Out
        let envMult = 1;
        if (inSelection) {
          if (draft.fadeInSec > 0 && tMid - draft.trimStartSec < draft.fadeInSec) {
            const p = (tMid - draft.trimStartSec) / draft.fadeInSec;
            envMult *= draft.fadeCurve === 'linear' ? p : 0.5 - 0.5 * Math.cos(Math.PI * p);
          }
          if (draft.fadeOutSec > 0 && draft.trimEndSec - tMid < draft.fadeOutSec) {
            const p = (draft.trimEndSec - tMid) / draft.fadeOutSec;
            envMult *= draft.fadeCurve === 'linear' ? p : 0.5 - 0.5 * Math.cos(Math.PI * p);
          }
        }

        const amp = Math.max(1.5, Math.min(1, peak * draft.volume) * envMult * waveHalfH);
        ctx.fillStyle = inSelection ? accent : mutedBar;
        ctx.fillRect(i * barStep, midY - amp, 2, amp * 2);
      }
    } else if (selectedClip?.waveformPeaks?.length) {
      const peaks = selectedClip.waveformPeaks;
      for (let i = 0; i < barCount; i++) {
        const tMid = viewStart + ((i + 0.5) / barCount) * visibleDur;
        const idx = Math.min(peaks.length - 1, Math.floor((tMid / totalDur) * peaks.length));
        const inSelection = tMid >= draft.trimStartSec && tMid <= draft.trimEndSec;
        const amp = Math.max(2, peaks[idx] * waveHalfH);
        ctx.fillStyle = inSelection ? accent : mutedBar;
        ctx.fillRect(i * barStep, midY - amp, 2, amp * 2);
      }
    }

    // Dimmed regions outside Trim Start / Trim End
    const startX = timeToX(draft.trimStartSec);
    const endX = timeToX(draft.trimEndSec);
    ctx.fillStyle = isDark ? 'rgba(6, 14, 9, 0.62)' : 'rgba(209, 226, 206, 0.62)';
    if (startX > 0) ctx.fillRect(0, 0, Math.min(w, startX), h);
    if (endX < w) ctx.fillRect(Math.max(0, endX), 0, w - Math.max(0, endX), h);

    // Fade In & Fade Out envelope curves
    if (draft.fadeInSec > 0.01) {
      const fadeInEndX = timeToX(Math.min(draft.trimEndSec, draft.trimStartSec + draft.fadeInSec));
      ctx.strokeStyle = '#2BB673';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const steps = 16;
      for (let k = 0; k <= steps; k++) {
        const p = k / steps;
        const x = startX + (fadeInEndX - startX) * p;
        const env = draft.fadeCurve === 'linear' ? p : 0.5 - 0.5 * Math.cos(Math.PI * p);
        const y = midY + waveHalfH * (1 - env) - waveHalfH * env;
        // Draw upper envelope ramp from bottom-left of wave to top-right
        const topY = midY - waveHalfH * env;
        if (k === 0) ctx.moveTo(x, midY);
        else ctx.lineTo(x, topY);
        void y;
      }
      ctx.stroke();
    }

    if (draft.fadeOutSec > 0.01) {
      const fadeOutStartX = timeToX(Math.max(draft.trimStartSec, draft.trimEndSec - draft.fadeOutSec));
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const steps = 16;
      for (let k = 0; k <= steps; k++) {
        const p = k / steps;
        const x = fadeOutStartX + (endX - fadeOutStartX) * p;
        const env = draft.fadeCurve === 'linear' ? 1 - p : 0.5 + 0.5 * Math.cos(Math.PI * p);
        const topY = midY - waveHalfH * env;
        if (k === 0) ctx.moveTo(x, midY - waveHalfH);
        else ctx.lineTo(x, topY);
      }
      ctx.stroke();
    }

    // Trim Start & Trim End handles
    const drawTrimHandle = (x: number, color: string, label: string) => {
      if (x < -12 || x > w + 12) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(x - 10, 0, 20, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, 11);
      ctx.textAlign = 'left';
    };
    drawTrimHandle(startX, '#2BB673', 'IN');
    drawTrimHandle(endX, '#F59E0B', 'OUT');

    // Playhead
    const phX = timeToX(playheadSec);
    if (phX >= 0 && phX <= w) {
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(phX, 0);
      ctx.lineTo(phX, h);
      ctx.stroke();
    }

    ctx.restore();
  }, [
    decodedBuffer,
    selectedClip,
    bufferDuration,
    draft,
    beatGrid,
    zoom,
    scrollFrac,
    playheadSec,
    store.theme,
  ]);

  const xToTime = useCallback(
    (clientX: number): number => {
      const canvas = canvasRef.current;
      if (!canvas) return 0;
      const rect = canvas.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const totalDur = Math.max(0.05, bufferDuration);
      const visibleDur = totalDur / Math.max(1, zoom);
      const viewStart = Math.max(
        0,
        Math.min(totalDur - visibleDur, scrollFrac * (totalDur - visibleDur))
      );
      return Math.max(0, Math.min(totalDur, viewStart + frac * visibleDur));
    },
    [bufferDuration, zoom, scrollFrac]
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const t = xToTime(e.clientX);
    const totalDur = Math.max(0.05, bufferDuration);
    const tol = (totalDur / Math.max(1, zoom)) * 0.03;

    if (Math.abs(t - draft.trimStartSec) <= tol) {
      dragHandleRef.current = 'start';
    } else if (Math.abs(t - draft.trimEndSec) <= tol) {
      dragHandleRef.current = 'end';
    } else {
      dragHandleRef.current = 'playhead';
      setPlayheadSec(t);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragHandleRef.current) return;
    const t = xToTime(e.clientX);
    if (dragHandleRef.current === 'start') {
      setDraft((prev) => ({
        ...prev,
        trimStartSec: Number(Math.max(0, Math.min(prev.trimEndSec - 0.05, t)).toFixed(3)),
      }));
    } else if (dragHandleRef.current === 'end') {
      setDraft((prev) => ({
        ...prev,
        trimEndSec: Number(
          Math.min(bufferDuration, Math.max(prev.trimStartSec + 0.05, t)).toFixed(3)
        ),
      }));
    } else {
      setPlayheadSec(t);
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragHandleRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Playback controls
  const stopEditorAudition = () => {
    AudioEngine.stopChannel('audio_studio_editor', 0.04);
    setIsAuditioning(false);
  };

  const playEditorAudition = async (fromLoopSeamTest = false) => {
    if (!selectedClip) return;
    AudioEngine.unlock();
    const startAt = fromLoopSeamTest
      ? Math.max(draft.trimStartSec, draft.trimEndSec - Math.min(1.5, editedLengthSec * 0.6))
      : draft.trimStartSec;

    setIsAuditioning(true);
    if (fromLoopSeamTest && decodedBuffer) {
      // Audition the end into loop wrap seamlessly by playing the edited clip with loop=true starting near seam
      const ok = await AudioEngine.playClip(selectedClip.id, {
        channelKey: 'audio_studio_editor',
        loop: true,
        trimStartSec: draft.trimStartSec,
        trimEndSec: draft.trimEndSec,
        fadeInSec: draft.fadeInSec,
        fadeOutSec: draft.fadeOutSec,
        fadeCurve: draft.fadeCurve,
        volume: draft.volume,
        onProgress: (sec) => setPlayheadSec(sec),
        onEnded: () => setIsAuditioning(false),
      });
      if (!ok) setIsAuditioning(false);
      return;
    }

    const ok = await AudioEngine.playClip(selectedClip.id, {
      channelKey: 'audio_studio_editor',
      loop: draft.loop,
      trimStartSec: startAt,
      trimEndSec: draft.trimEndSec,
      fadeInSec: draft.fadeInSec,
      fadeOutSec: draft.fadeOutSec,
      fadeCurve: draft.fadeCurve,
      volume: draft.volume,
      onProgress: (sec) => setPlayheadSec(sec),
      onEnded: () => setIsAuditioning(false),
    });
    if (!ok) setIsAuditioning(false);
  };

  const handleCardPreview = async (clip: AudioClipMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    AudioEngine.unlock();
    if (playingCardClipId === clip.id) {
      AudioEngine.stopChannel('audio_studio_card', 0.04);
      setPlayingCardClipId(null);
      return;
    }
    setPlayingCardClipId(clip.id);
    const ok = await AudioEngine.playClip(clip.id, {
      channelKey: 'audio_studio_card',
      loop: false,
      onEnded: () => setPlayingCardClipId((cur) => (cur === clip.id ? null : cur)),
    });
    if (!ok) setPlayingCardClipId(null);
  };

  // Beat / BPM / Measure Detection & Quantizing
  const handleDetectBeats = () => {
    if (!decodedBuffer) return;
    const res = detectBpmAndBeats(decodedBuffer, draft.beatsPerBar);
    setBeatConfidence(res.confidence);
    setDraft((prev) => ({
      ...prev,
      bpm: res.bpm,
      beatOffsetSec: res.barOffsetSec > 0 && res.barOffsetSec < (60 / res.bpm) * prev.beatsPerBar
        ? res.beatOffsetSec
        : res.beatOffsetSec,
      showBeatGrid: true,
    }));
    showNotice(`Detected ${res.bpm} BPM (${Math.round(res.confidence * 100)}% confidence)`);
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2400);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let totalDiff = 0;
      for (let i = 1; i < recent.length; i++) {
        totalDiff += recent[i] - recent[i - 1];
      }
      const avgMs = totalDiff / (recent.length - 1);
      const bpm = Math.max(50, Math.min(220, Math.round(60000 / avgMs)));
      setDraft((prev) => ({ ...prev, bpm, showBeatGrid: true }));
    }
  };

  const handleQuantizeLoopToBars = () => {
    if (!decodedBuffer) return;
    const q = quantizeLoopToMeasures({
      trimStartSec: draft.trimStartSec,
      trimEndSec: draft.trimEndSec,
      bpm: draft.bpm,
      beatOffsetSec: draft.beatOffsetSec,
      beatsPerBar: draft.beatsPerBar,
      buffer: decodedBuffer,
      zeroCrossingSnap: true,
    });
    setDraft((prev) => ({
      ...prev,
      trimStartSec: q.trimStartSec,
      trimEndSec: q.trimEndSec,
      loop: true,
      loopCrossfadeSec: prev.loopCrossfadeSec > 0 ? prev.loopCrossfadeSec : 0.015,
    }));
    setQuantizedBarsLabel(`${q.barsCount} bar${q.barsCount === 1 ? '' : 's'} @ ${q.bpm} BPM`);
    showNotice(`Quantized loop to ${q.barsCount} bar${q.barsCount === 1 ? '' : 's'} (${q.beatsPerBar}/4)`);
  };

  const handleZeroCrossingSnap = () => {
    if (!decodedBuffer) return;
    const s = findNearestZeroCrossing(decodedBuffer, draft.trimStartSec, 15);
    const e = findNearestZeroCrossing(decodedBuffer, draft.trimEndSec, 15);
    if (e - s >= 0.04) {
      setDraft((prev) => ({
        ...prev,
        trimStartSec: Number(s.toFixed(4)),
        trimEndSec: Number(e.toFixed(4)),
      }));
      showNotice('Snapped Start & End to clean zero crossings');
    }
  };

  // Save New Edit (renders WAV) vs Save Changes
  const handleSaveNewEdit = async () => {
    if (!selectedClip || !decodedBuffer) return;
    const rendered = renderEditedAudioToWav(decodedBuffer, {
      trimStartSec: draft.trimStartSec,
      trimEndSec: draft.trimEndSec,
      fadeInSec: draft.fadeInSec,
      fadeOutSec: draft.fadeOutSec,
      fadeCurve: draft.fadeCurve,
      loopCrossfadeSec: draft.loopCrossfadeSec,
      volume: draft.volume,
      normalize: draft.normalize,
    });

    const newId = `audio_${uid()}`;
    const cleanName = draft.name.trim() || `${selectedClip.name} (Edit)`;
    const finalName =
      cleanName === selectedClip.name ? `${cleanName} (Edit)` : cleanName;

    const newMeta: AudioClipMeta = {
      id: newId,
      name: finalName,
      kind: draft.kind,
      category: draft.category,
      source: 'edited',
      mimeType: 'audio/wav',
      byteSize: rendered.wavBuffer.byteLength,
      durationSec: rendered.durationSec,
      loop: draft.loop,
      trimStartSec: 0,
      trimEndSec: rendered.durationSec,
      fadeInSec: 0,
      fadeOutSec: 0,
      fadeCurve: draft.fadeCurve,
      loopCrossfadeSec: 0,
      volume: 1,
      bpm: draft.kind === 'music' || draft.showBeatGrid ? draft.bpm : undefined,
      beatOffsetSec: 0,
      beatsPerBar: draft.beatsPerBar,
      waveformPeaks: rendered.peaks,
      parentClipId: selectedClip.id,
      createdAt: new Date().toISOString(),
    };

    await saveAudioRecord(newMeta, rendered.wavBuffer);
    AudioEngine.clearAudioClipCache(newId);
    setSelectedClipId(newId);
    showNotice(`Saved new edit "${finalName}" (${formatAudioDuration(rendered.durationSec)})`);
  };

  const handleSaveInPlace = async () => {
    if (!selectedClip) return;
    const hasDestructiveEdits =
      decodedBuffer &&
      (Math.abs(draft.trimStartSec) > 0.004 ||
        Math.abs(draft.trimEndSec - decodedBuffer.duration) > 0.004 ||
        draft.fadeInSec > 0.004 ||
        draft.fadeOutSec > 0.004 ||
        draft.loopCrossfadeSec > 0.004 ||
        Math.abs(draft.volume - 1) > 0.02 ||
        draft.normalize);

    if (selectedClip.source !== 'library' && decodedBuffer && hasDestructiveEdits) {
      const rendered = renderEditedAudioToWav(decodedBuffer, {
        trimStartSec: draft.trimStartSec,
        trimEndSec: draft.trimEndSec,
        fadeInSec: draft.fadeInSec,
        fadeOutSec: draft.fadeOutSec,
        fadeCurve: draft.fadeCurve,
        loopCrossfadeSec: draft.loopCrossfadeSec,
        volume: draft.volume,
        normalize: draft.normalize,
      });
      const updated: AudioClipMeta = {
        ...selectedClip,
        name: draft.name.trim() || selectedClip.name,
        kind: draft.kind,
        category: draft.category,
        loop: draft.loop,
        mimeType: 'audio/wav',
        byteSize: rendered.wavBuffer.byteLength,
        durationSec: rendered.durationSec,
        trimStartSec: 0,
        trimEndSec: rendered.durationSec,
        fadeInSec: 0,
        fadeOutSec: 0,
        loopCrossfadeSec: 0,
        volume: 1,
        bpm: draft.kind === 'music' || draft.showBeatGrid ? draft.bpm : undefined,
        beatOffsetSec: 0,
        beatsPerBar: draft.beatsPerBar,
        waveformPeaks: rendered.peaks,
      };
      await saveAudioRecord(updated, rendered.wavBuffer);
      AudioEngine.clearAudioClipCache(selectedClip.id);
      const { buffer } = await AudioEngine.getClipBuffer(selectedClip.id);
      setDecodedBuffer(buffer);
      showNotice(`Updated "${updated.name}"`);
      return;
    }

    // Non-destructive metadata + envelope update (ideal for built-in library items or quick tags)
    const updated: AudioClipMeta = {
      ...selectedClip,
      name: draft.name.trim() || selectedClip.name,
      kind: draft.kind,
      category: draft.category,
      loop: draft.loop,
      trimStartSec: draft.trimStartSec,
      trimEndSec: draft.trimEndSec,
      fadeInSec: draft.fadeInSec,
      fadeOutSec: draft.fadeOutSec,
      fadeCurve: draft.fadeCurve,
      loopCrossfadeSec: draft.loopCrossfadeSec,
      volume: draft.volume,
      bpm: draft.kind === 'music' || draft.showBeatGrid ? draft.bpm : undefined,
      beatOffsetSec: draft.beatOffsetSec,
      beatsPerBar: draft.beatsPerBar,
    };
    await saveAudioMetaOnly(updated);
    AudioEngine.clearAudioClipCache(selectedClip.id);
    showNotice(`Updated settings for "${updated.name}"`);
  };

  // Upload Audio File
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    let firstNewId: string | null = null;
    for (const file of Array.from(files)) {
      try {
        const buffer = await file.arrayBuffer();
        const mimeType = file.type || 'audio/mpeg';
        const analysis = await analyzeUploadedAudio(buffer, mimeType);
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded Audio';
        const isMusic = analysis.durationSec >= 4.0 || kindFilter === 'music';
        const beat = analysis.decoded && isMusic ? detectBpmAndBeats(analysis.decoded) : null;

        let storeBuf = buffer;
        let storeMime = mimeType;
        let peaks = analysis.peaks;
        if (analysis.decoded && storeMime.includes('wav')) {
          storeBuf = audioBufferToWavArrayBuffer(analysis.decoded);
          storeMime = 'audio/wav';
          peaks = extractWaveformPeaks(analysis.decoded, 96);
        }

        const id = `audio_${uid()}`;
        let meta: AudioClipMeta = {
          id,
          name: baseName,
          kind: isMusic ? 'music' : 'sfx',
          category: isMusic ? 'adventure' : 'custom',
          source: 'uploaded',
          mimeType: storeMime,
          byteSize: storeBuf.byteLength,
          durationSec: Math.max(0.1, analysis.durationSec),
          loop: isMusic,
          trimStartSec: 0,
          trimEndSec: Math.max(0.1, analysis.durationSec),
          fadeInSec: 0,
          fadeOutSec: 0,
          fadeCurve: 'smooth',
          loopCrossfadeSec: 0,
          volume: 1,
          bpm: beat?.bpm,
          beatOffsetSec: beat?.beatOffsetSec,
          beatsPerBar: 4,
          waveformPeaks: peaks,
          createdAt: new Date().toISOString(),
        };

        if (autoCleanOnImport && analysis.decoded) {
          const proposal = await runSmartClipCleanupWithAi(meta, analysis.decoded);
          meta = {
            ...meta,
            name: proposal.name,
            kind: proposal.kind,
            category: proposal.category,
            loop: proposal.loop,
            trimStartSec: proposal.trimStartSec,
            trimEndSec: proposal.trimEndSec,
            fadeInSec: proposal.fadeInSec,
            fadeOutSec: proposal.fadeOutSec,
            fadeCurve: proposal.fadeCurve,
            loopCrossfadeSec: proposal.loopCrossfadeSec,
            bpm: proposal.bpm ?? meta.bpm,
            beatOffsetSec: proposal.beatOffsetSec ?? meta.beatOffsetSec,
            beatsPerBar: proposal.beatsPerBar ?? meta.beatsPerBar,
          };
        }

        await saveAudioRecord(meta, storeBuf);
        if (!firstNewId) firstNewId = id;
      } catch {
        showNotice(`Could not decode "${file.name}"`);
      }
    }
    if (firstNewId) {
      setSelectedClipId(firstNewId);
      setWorkspaceTab('editor');
      showNotice(
        autoCleanOnImport
          ? 'Imported, auto-trimmed silence & categorized audio'
          : 'Imported audio into library'
      );
    }
  };

  // Live Mic Recorder
  const toggleMicRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const buf = await blob.arrayBuffer();
        const analysis = await analyzeUploadedAudio(buf, blob.type);
        const id = `audio_${uid()}`;
        let meta: AudioClipMeta = {
          id,
          name: `Recording ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          kind: analysis.durationSec > 4 ? 'music' : 'sfx',
          category: 'custom',
          source: 'recorded',
          mimeType: blob.type || 'audio/webm',
          byteSize: buf.byteLength,
          durationSec: Math.max(0.1, analysis.durationSec),
          loop: false,
          trimStartSec: 0,
          trimEndSec: Math.max(0.1, analysis.durationSec),
          fadeInSec: 0,
          fadeOutSec: 0,
          fadeCurve: 'smooth',
          loopCrossfadeSec: 0,
          volume: 1,
          waveformPeaks: analysis.peaks,
          createdAt: new Date().toISOString(),
        };
        if (autoCleanOnImport && analysis.decoded) {
          const proposal = await runSmartClipCleanupWithAi(meta, analysis.decoded);
          meta = {
            ...meta,
            kind: proposal.kind,
            category: proposal.category,
            loop: proposal.loop,
            trimStartSec: proposal.trimStartSec,
            trimEndSec: proposal.trimEndSec,
            fadeInSec: proposal.fadeInSec,
            fadeOutSec: proposal.fadeOutSec,
            loopCrossfadeSec: proposal.loopCrossfadeSec,
            bpm: proposal.bpm,
            beatOffsetSec: proposal.beatOffsetSec,
            beatsPerBar: proposal.beatsPerBar,
          };
        }
        await saveAudioRecord(meta, buf);
        setSelectedClipId(id);
        setWorkspaceTab('editor');
        showNotice(
          autoCleanOnImport
            ? 'Saved & trimmed microphone recording'
            : 'Saved microphone recording'
        );
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      showNotice('Microphone permission unavailable');
    }
  };

  // AI Handlers: Synth Patcher, Smart Clip Cleanup, Score This Level
  const handleGenerateSynthSfx = async () => {
    if (!synthPrompt.trim() || synthBusy) return;
    setSynthBusy(true);
    setAiError(null);
    try {
      const res = await generateSynthPatchWithAi({
        prompt: synthPrompt,
        retroMode: synthRetroMode,
        variations: synthVariations,
      });
      if (res.clips.length > 0) {
        setSelectedClipId(res.clips[0].id);
        setWorkspaceTab('editor');
        showNotice(
          res.clips.length > 1
            ? `Synthesized ${res.clips.length} SFX variants for "${res.spec.name}"`
            : `Synthesized "${res.spec.name}" (${formatAudioDuration(res.clips[0].durationSec)})`
        );
        AudioEngine.unlock();
        void AudioEngine.playClip(res.clips[0].id, { channelKey: 'audio_studio_editor' });
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Synth SFX generation failed.');
    } finally {
      setSynthBusy(false);
    }
  };

  const handleSmartCleanupSelected = async () => {
    if (!selectedClip || !decodedBuffer || cleanupBusy) return;
    setCleanupBusy(true);
    setAiError(null);
    try {
      const proposal = await runSmartClipCleanupWithAi(selectedClip, decodedBuffer);
      setDraft((prev) => ({
        ...prev,
        name: proposal.name,
        kind: proposal.kind,
        category: proposal.category,
        loop: proposal.loop,
        trimStartSec: proposal.trimStartSec,
        trimEndSec: proposal.trimEndSec,
        fadeInSec: proposal.fadeInSec,
        fadeOutSec: proposal.fadeOutSec,
        fadeCurve: proposal.fadeCurve,
        loopCrossfadeSec: proposal.loopCrossfadeSec,
        normalize: proposal.normalize,
        bpm: proposal.bpm ?? prev.bpm,
        beatOffsetSec: proposal.beatOffsetSec ?? prev.beatOffsetSec,
        beatsPerBar: proposal.beatsPerBar ?? prev.beatsPerBar,
        showBeatGrid: proposal.kind === 'music' || Boolean(proposal.bpm),
      }));
      setCleanupSummary(
        `${proposal.reason} (${proposal.kind.toUpperCase()} · ${proposal.category} · ${
          proposal.loop ? 'Loop' : 'One-off'
        }${proposal.normalize ? ' · Normalize Peak' : ''})`
      );
      showNotice(`Cleaned & tagged as ${proposal.kind.toUpperCase()} / ${proposal.category}`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Smart clip cleanup failed.');
    } finally {
      setCleanupBusy(false);
    }
  };

  const handleScoreThisLevelAi = async (customDirection?: string) => {
    if (!currentLevel || scoreBusy) return;
    setScoreBusy(true);
    setAiError(null);
    try {
      const res = await generateLevelScoreWithAi(
        store,
        clips,
        customDirection ?? scorePrompt,
        false
      );
      setWorkspaceTab('sections');
      showNotice(res.summary);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Level scoring failed.');
    } finally {
      setScoreBusy(false);
    }
  };

  // Level Sections & Zones Helpers
  const assignClipAsLevelMusic = (clip: AudioClipMeta) => {
    if (!currentLevel) return;
    store.updateLevel('set level music track', (lvl) => ({
      ...lvl,
      audio: {
        ...lvl.audio,
        musicTrackId: clip.id,
        musicLoop: clip.loop,
        musicFadeInSec: lvl.audio.musicFadeInSec ?? 0.8,
        musicFadeOutSec: lvl.audio.musicFadeOutSec ?? 0.8,
        musicVolume: lvl.audio.musicVolume ?? 0.85,
      },
    }));
    showNotice(`Assigned "${clip.name}" as ${currentLevel.name} soundtrack`);
  };

  const addAudioZone = (kind: AudioAssetKind = 'music') => {
    if (!currentLevel) return;
    const defaultPos = currentEntity?.position ?? currentLevel.startPoint ?? { x: 0.5, y: 0.5 };
    const zones = currentLevel.audio.zones ?? [];
    const newZone: LevelAudioZone = {
      id: uid(),
      name: kind === 'music' ? `Music Zone ${zones.length + 1}` : `Sound Zone ${zones.length + 1}`,
      kind,
      clipId: selectedClip?.id,
      fallbackMood: kind === 'music' ? 'adventure' : undefined,
      position: { x: defaultPos.x, y: defaultPos.y },
      radiusMeters: 20,
      trigger: kind === 'music' ? 'whileInside' : 'onEnter',
      loop: kind === 'music',
      maxDurationSec: 0,
      fadeInSec: kind === 'music' ? 0.9 : 0.05,
      fadeOutSec: kind === 'music' ? 0.9 : 0.2,
      volume: 0.9,
      once: false,
      colorHex: ZONE_COLORS[zones.length % ZONE_COLORS.length],
    };
    store.updateLevel('add audio zone', (lvl) => ({
      ...lvl,
      audio: {
        ...lvl.audio,
        zones: [...(lvl.audio.zones ?? []), newZone],
      },
    }));
    setSelectedZoneId(newZone.id);
    setWorkspaceTab('sections');
  };

  const updateZone = (zoneId: string, updater: (z: LevelAudioZone) => LevelAudioZone) => {
    if (!currentLevel) return;
    store.updateLevel('edit audio zone', (lvl) => ({
      ...lvl,
      audio: {
        ...lvl.audio,
        zones: (lvl.audio.zones ?? []).map((z) => (z.id === zoneId ? updater(z) : z)),
      },
    }));
  };

  const deleteZone = (zoneId: string) => {
    if (!currentLevel) return;
    store.updateLevel('delete audio zone', (lvl) => ({
      ...lvl,
      audio: {
        ...lvl.audio,
        zones: (lvl.audio.zones ?? []).filter((z) => z.id !== zoneId),
      },
    }));
  };

  const handleAddQuickAudioRule = () => {
    if (!currentLevel || !selectedClip) return;
    const targetEnt = currentLevel.entities.find((e) => e.id === quickRuleEntityId);
    if (!targetEnt) {
      showNotice('Pick an entity first');
      return;
    }
    const actionKey = selectedClip.kind === 'music' ? 'playMusic' : 'playSound';
    store.updateEntity(targetEnt.id, 'add audio rule', (ent) => ({
      ...ent,
      cards: [
        ...ent.cards,
        {
          id: uid(),
          when: { id: uid(), key: quickRuleWhen, detail: '' },
          conditions: [],
          actions: [
            {
              id: uid(),
              key: actionKey,
              detail: selectedClip.name,
              audioClipId: selectedClip.id,
              audioMode: quickRuleMode,
              audioDurationSec: quickRuleDuration > 0 ? quickRuleDuration : undefined,
              audioFadeInSec: quickRuleFadeIn,
              audioFadeOutSec: quickRuleFadeOut,
              audioVolume: 1,
            },
          ],
          isOnce: false,
          isEnabled: true,
        },
      ],
    }));
    showNotice(`Added audio rule to "${targetEnt.name}"`);
  };

  if (!currentLevel) return null;

  const zones = currentLevel.audio.zones ?? [];
  const activeZone = zones.find((z) => z.id === selectedZoneId) ?? zones[0] ?? null;
  const levelRulesWithAudio = currentLevel.entities.flatMap((ent) =>
    ent.cards
      .filter((c) =>
        c.actions.some(
          (a) => a.key === 'playSound' || a.key === 'playMusic' || a.key === 'stopAudio'
        )
      )
      .map((card) => ({ entity: ent, card }))
  );

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden">
      {/* Studio Sub-Header */}
      <div
        className={`shrink-0 mx-2.5 mt-2.5 sm:mx-3 flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 rounded-2xl ${EMBOSSED_PANEL_CLASS}`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 pr-2.5 border-r border-[#365B43]/50">
            <DrawnAudioIcon size={18} className="shrink-0" />
            <span className="text-sm font-black tracking-tight whitespace-nowrap text-slate-900 dark:text-white">
              Sound &amp; Music Studio
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Audio Studio Workspace"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'editor'}
              onClick={() => setWorkspaceTab('editor')}
              className={`px-3 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${
                workspaceTab === 'editor' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <Scissors size={13} />
              <span>Clip Editor &amp; Beat Quantizer</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={workspaceTab === 'sections'}
              onClick={() => setWorkspaceTab('sections')}
              className={`px-3 py-1 rounded-lg text-xs inline-flex items-center gap-1.5 whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${
                workspaceTab === 'sections' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              <Layers size={13} />
              <span>Game Sections &amp; Triggers ({zones.length + levelRulesWithAudio.length})</span>
            </button>
          </div>

          {statusMessage && (
            <span className="text-xs font-bold text-[#16A34A] dark:text-[#4ADE80] truncate">
              {statusMessage}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSynthDrawer((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${
              showSynthDrawer ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            <Wand2 size={13} />
            <span>AI Synth SFX</span>
          </button>

          <button
            type="button"
            disabled={scoreBusy}
            onClick={() => void handleScoreThisLevelAi()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl disabled:opacity-50 text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            title="Scan this level and auto-score music, SFX slots, spatial zones, and triggers"
          >
            {scoreBusy ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Sparkles size={13} />
            )}
            <span>{scoreBusy ? 'Scoring Level...' : 'Score Level (AI)'}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.webm"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleFileUpload(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Upload size={13} className="text-[#B87D14] dark:text-[#F3C454]" />
            <span>Import Audio</span>
          </button>
          <label
            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5] cursor-pointer whitespace-nowrap"
            title="Automatically trim head/tail silence at zero-crossings and tag category when importing or recording"
          >
            <input
              type="checkbox"
              checked={autoCleanOnImport}
              onChange={(e) => setAutoCleanOnImport(e.target.checked)}
              className="accent-[#F3C454]"
            />
            <span>Auto-clean</span>
          </label>
          <button
            type="button"
            onClick={() => void toggleMicRecording()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${
              recording
                ? 'border-[3px] border-[#991B1B] bg-[#F2545B] text-white'
                : `${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`
            }`}
          >
            <Mic size={13} className={recording ? 'text-white' : 'text-[#F2545B]'} />
            <span>{recording ? 'Stop Recording' : 'Record Mic'}</span>
          </button>
          <button
            type="button"
            onClick={() => void restoreStarterLibrary()}
            title="Restore any deleted starter SFX & Music presets"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
          >
            <RotateCcw size={12} />
            <span className="hidden xl:inline">Starters</span>
          </button>
        </div>
      </div>

      {/* Main Split: Left AI Panel OR SFX & Music Assets Library | Right Clip Editor or Game Sections */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden maker-scroll">
        {/* LEFT SIDEBAR: AI Panel OR Music & SFX Assets Library */}
        {aiPanelState.isOpen ? (
          <aside
            className={`w-full lg:w-[340px] shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl flex flex-col overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
          >
            <ContextualAiPanel
              store={store}
              initialContext={aiPanelState.preferredContext ?? 'audio'}
              embedded
              onClose={() => setContextualAiPanelOpen(false)}
            />
          </aside>
        ) : (
        <aside
          className={`w-full lg:w-[340px] shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl flex flex-col overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
        >
          <div className="p-3.5 border-b border-[#365B43]/50 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold">Sound &amp; Music Assets</h2>
              <span className="text-[11px] font-semibold text-[#41644D] dark:text-[#9CB8A5] tabular-nums">
                {filteredClips.length} / {clips.length}
              </span>
            </div>

            {/* Kind Toggle: All / Music / SFX */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'music', label: 'Music' },
                  { id: 'sfx', label: 'Sound FX' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setKindFilter(tab.id);
                    setCategoryFilter('all');
                  }}
                  className={`py-1 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap ${
                    kindFilter === tab.id
                      ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-xs'
                      : 'text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search + Category Filter */}
            <div className="flex gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#41644D] dark:text-[#9CB8A5]"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search clips..."
                  className="w-full pl-7 pr-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#F3C454]"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-slate-900 dark:text-white focus:outline-none max-w-[120px]"
              >
                <option value="all" className="bg-white dark:bg-[#15251B]">All tags</option>
                {categoryChoices.map((c) => (
                  <option key={c.id} value={c.id} className="bg-white dark:bg-[#15251B]">
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Asset Thumbnails / Cards */}
          <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-2.5 space-y-1.5">
            {loading && clips.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#41644D] dark:text-[#9CB8A5]">
                Preparing starter SFX &amp; songs...
              </div>
            ) : filteredClips.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#41644D] dark:text-[#9CB8A5] space-y-2">
                <p>No clips match your filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setKindFilter('all');
                    setCategoryFilter('all');
                    setSearchQuery('');
                  }}
                  className="text-xs font-bold text-[#B87D14] dark:text-[#F3C454] hover:underline"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              filteredClips.map((clip) => {
                const isSelected = selectedClip?.id === clip.id;
                const isPlaying = playingCardClipId === clip.id;
                const color = clip.kind === 'music' ? '#F3C454' : '#38BDF8';
                const effectiveDur =
                  clip.trimEndSec !== undefined && clip.trimStartSec !== undefined
                    ? Math.max(0.05, clip.trimEndSec - clip.trimStartSec)
                    : clip.durationSec;

                return (
                  <div
                    key={clip.id}
                    onClick={() => setSelectedClipId(clip.id)}
                    title={`${clip.name} · ${formatAudioDuration(effectiveDur)} · ${clip.loop ? 'Loop' : 'One-off'} · ${clip.category}${clip.bpm ? ` · ${clip.bpm} BPM` : ''}`}
                    className={`group relative rounded-xl p-2.5 border-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#F3C454]/18 border-[#F3C454]'
                        : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] hover:border-[#F3C454]/70'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={(e) => void handleCardPreview(clip, e)}
                        aria-label={isPlaying ? `Stop ${clip.name}` : `Play ${clip.name}`}
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border-2 border-[#2F503B] transition-transform active:scale-95"
                        style={{
                          backgroundColor: isPlaying ? '#F2545B' : color,
                          color: isPlaying ? '#FFFFFF' : '#171C18',
                        }}
                      >
                        {isPlaying ? (
                          <Square size={12} fill="currentColor" />
                        ) : (
                          <Play size={13} fill="currentColor" className="ml-0.5" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-extrabold truncate text-slate-900 dark:text-white">
                            {clip.name}
                          </span>
                          <span className="text-[10px] font-bold text-[#41644D] dark:text-[#9CB8A5] capitalize shrink-0">
                            {clip.category}
                          </span>
                        </div>

                        {/* Live mini-waveform thumbnail */}
                        <div className="my-1">
                          <MiniWaveform peaks={clip.waveformPeaks} color={color} height={20} />
                        </div>

                        {/* Clean inline metadata: Duration · Loop/One-off · BPM (no static pills) */}
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#41644D] dark:text-[#9CB8A5]">
                          <span className="tabular-nums truncate">
                            {formatAudioDuration(effectiveDur)} · {clip.loop ? 'Loop' : 'One-off'}
                            {clip.bpm ? ` · ${clip.bpm} BPM` : ''}
                          </span>
                          <span className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 shrink-0">
                            {clip.kind === 'music' && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  assignClipAsLevelMusic(clip);
                                }}
                                className="text-[10px] font-extrabold text-[#B87D14] dark:text-[#F3C454] hover:underline whitespace-nowrap"
                              >
                                Set Level
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedClipId(clip.id);
                                setWorkspaceTab('editor');
                              }}
                              className="text-[10px] font-extrabold text-[#2BB673] hover:underline whitespace-nowrap"
                            >
                              Edit
                            </button>
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
        )}

        {/* RIGHT WORKSPACE: Clip Editor OR Game Sections & Triggers */}
        <main className="flex-1 min-w-0 lg:h-full lg:min-h-0 overflow-y-auto maker-scroll p-3 sm:p-4 space-y-4">
          {aiError && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#F2545B]/15 border-2 border-[#F2545B]/50 text-xs font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
              <span>{aiError}</span>
              <button
                type="button"
                onClick={() => setAiError(null)}
                aria-label="Dismiss error"
                className="p-0.5 hover:opacity-75"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {showSynthDrawer && (
            <section className={`rounded-2xl p-4 space-y-3 ${EMBOSSED_PANEL_CLASS}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wand2 size={15} className="text-[#F3C454]" />
                  <h3 className="text-sm font-black">
                    AI Prompt-to-SFX &amp; Retro Synth Patcher
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[11px] font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={synthRetroMode}
                      onChange={(e) => setSynthRetroMode(e.target.checked)}
                      className="accent-[#F3C454]"
                    />
                    <span>Retro 8-Bit Crunch</span>
                  </label>
                  <select
                    value={synthVariations}
                    onChange={(e) => setSynthVariations(Number(e.target.value) === 3 ? 3 : 1)}
                    aria-label="Variations count"
                    className="px-2.5 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[11px] font-bold text-slate-900 dark:text-white"
                  >
                    <option value={1} className="bg-white dark:bg-[#15251B]">1x Clip</option>
                    <option value={3} className="bg-white dark:bg-[#15251B]">3x Variations</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowSynthDrawer(false)}
                    aria-label="Close Synth Patcher"
                    className="p-1 rounded-lg text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={synthPrompt}
                  onChange={(e) => setSynthPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleGenerateSynthSfx();
                  }}
                  placeholder="Describe any SFX or stinger (e.g. Heavy stone gate grinding open, 8-bit coin combo, arcane shield zap)..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#F3C454]"
                />
                <button
                  type="button"
                  disabled={!synthPrompt.trim() || synthBusy}
                  onClick={() => void handleGenerateSynthSfx()}
                  className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-45 text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  {synthBusy ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Sparkles size={13} />
                  )}
                  <span>{synthBusy ? 'Synthesizing...' : 'Synthesize WAV'}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SYNTH_SFX_STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    onClick={() => {
                      setSynthPrompt(starter.prompt);
                      if (starter.retro !== undefined) setSynthRetroMode(starter.retro);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {workspaceTab === 'editor' ? (
            selectedClip ? (
              <>
                {/* Top Summary + Quick Assign Strip */}
                <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5 ${EMBOSSED_PANEL_CLASS}`}>
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl border-2 border-[#2F503B] flex items-center justify-center shrink-0 ${
                        draft.kind === 'music' ? 'bg-[#F3C454] text-[#171C18]' : 'bg-[#38BDF8] text-[#171C18]'
                      }`}
                    >
                      {draft.kind === 'music' ? <Disc3 size={18} /> : <Volume2 size={18} />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-black truncate text-[#17281E] dark:text-[#F4F8F4]">
                        {draft.name || selectedClip.name}
                      </div>
                      <div className="text-xs font-semibold text-[#3C5C47] dark:text-[#A4BFA9] tabular-nums">
                        Original {formatAudioDuration(bufferDuration)} · Edited{' '}
                        <span className="text-[#17281E] dark:text-[#F4F8F4] font-bold">
                          {formatAudioDuration(editedLengthSec)}
                        </span>{' '}
                        · {draft.loop ? 'Loop' : 'One-off'}
                        {draft.bpm ? ` · ${draft.bpm} BPM` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!decodedBuffer || cleanupBusy}
                      onClick={() => void handleSmartCleanupSelected()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                      title="Trim head/tail silence at zero-crossings, balance loudness & auto-tag category"
                    >
                      {cleanupBusy ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Wand2 size={13} />
                      )}
                      <span>{cleanupBusy ? 'Cleaning...' : 'AI Cleanup & Tag'}</span>
                    </button>
                    {draft.kind === 'music' && (
                      <button
                        type="button"
                        onClick={() => assignClipAsLevelMusic(selectedClip)}
                        className={`px-3 py-1.5 rounded-xl text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                      >
                        Use as Level Music
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setWorkspaceTab('sections');
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                    >
                      Assign to Section / Rule →
                    </button>
                  </div>
                </div>

                {cleanupSummary && (
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#2BB673]/15 border-2 border-[#2BB673]/45 text-xs font-bold text-[#14532D] dark:text-[#86EFAC]">
                    <span>{cleanupSummary} — review waveform and click Save New Edit or Save Settings.</span>
                    <button
                      type="button"
                      onClick={() => setCleanupSummary(null)}
                      aria-label="Dismiss cleanup notice"
                      className="p-0.5 hover:opacity-75"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

                {/* Waveform Canvas & Transport */}
                <section className={`rounded-2xl p-3.5 space-y-3 ${EMBOSSED_PANEL_CLASS}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          isAuditioning ? stopEditorAudition() : void playEditorAudition(false)
                        }
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                          isAuditioning
                            ? 'bg-[#EF4444] border-[#7F1D1D] text-white font-extrabold hover:bg-[#DC2626]'
                            : EMBOSSED_TAB_GREEN
                        }`}
                      >
                        {isAuditioning ? (
                          <>
                            <Pause size={13} fill="currentColor" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Play size={13} fill="currentColor" />
                            <span>Play Selection</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void playEditorAudition(true)}
                        title="Hear the end of your loop wrap seamlessly back to the start"
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                      >
                        <AudioLines size={13} className="text-[#F3C454]" />
                        <span>Test Loop Seam</span>
                      </button>

                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={draft.loop}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, loop: e.target.checked }))
                          }
                          className="accent-[#F3C454]"
                        />
                        <span>Loop Playback</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
                      <span className="text-[#3C5C47] dark:text-[#A4BFA9]">
                        Zoom {zoom}x
                      </span>
                      <input
                        type="range"
                        min={1}
                        max={12}
                        step={1}
                        value={zoom}
                        onChange={(e) => setZoom(Number(e.target.value))}
                        className="w-24 accent-[#F3C454]"
                        aria-label="Waveform zoom"
                      />
                    </div>
                  </div>

                  {/* Interactive Waveform Canvas */}
                  <div className="relative rounded-xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] bg-[#EBF4E9] dark:bg-[#0B1710]">
                    <canvas
                      ref={canvasRef}
                      onPointerDown={handleCanvasPointerDown}
                      onPointerMove={handleCanvasPointerMove}
                      onPointerUp={handleCanvasPointerUp}
                      onPointerCancel={handleCanvasPointerUp}
                      className="w-full h-44 block cursor-crosshair touch-none"
                    />
                    {bufferLoading && (
                      <div className="absolute inset-0 bg-[#0A160E]/60 flex items-center justify-center text-xs font-bold text-white">
                        Decoding waveform...
                      </div>
                    )}
                  </div>

                  {zoom > 1 && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9] whitespace-nowrap">
                        Pan View
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={scrollFrac}
                        onChange={(e) => setScrollFrac(Number(e.target.value))}
                        className="flex-1 accent-[#F3C454]"
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#3C5C47] dark:text-[#A4BFA9] tabular-nums">
                    <span>Drag green IN / amber OUT handles to trim clip length</span>
                    <span>
                      Playhead: {playheadSec.toFixed(2)}s · Selection: {draft.trimStartSec.toFixed(2)}s →{' '}
                      {draft.trimEndSec.toFixed(2)}s ({editedLengthSec.toFixed(2)}s)
                    </span>
                  </div>
                </section>

                {/* Two-Column Controls: Trim & Fades | Beat, Measure & Loop Quantizer */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {/* Left Card: Trim, Fade In / Out, Volume, Tags */}
                  <section className={`rounded-2xl p-4 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}>
                    <div className="flex items-center gap-2">
                      <Sliders size={14} className="text-[#E0A82C] dark:text-[#F3C454]" />
                      <h3 className="text-xs font-black uppercase tracking-wider text-[#17281E] dark:text-[#F4F8F4]">
                        Trim, Fade &amp; Metadata
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-2 space-y-1">
                        <FieldLabel text="Clip Name" />
                        <input
                          type="text"
                          value={draft.name}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, name: e.target.value }))
                          }
                          className="w-full px-3 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] focus:outline-none focus:ring-2 focus:ring-[#F3C454]/60"
                        />
                      </div>
                      <div className="space-y-1">
                        <FieldLabel text="Type" />
                        <select
                          value={draft.kind}
                          onChange={(e) => {
                            const nextKind = e.target.value as AudioAssetKind;
                            setDraft((prev) => ({
                              ...prev,
                              kind: nextKind,
                              category: nextKind === 'music' ? 'adventure' : 'custom',
                              loop: nextKind === 'music' ? true : prev.loop,
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                        >
                          <option value="sfx" className="bg-white dark:bg-[#15251B]">Sound FX</option>
                          <option value="music" className="bg-white dark:bg-[#15251B]">Music</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <div className="space-y-1">
                        <FieldLabel text="Category" />
                        <select
                          value={draft.category}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              category: e.target.value as AudioCategory,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                        >
                          {(draft.kind === 'music' ? MUSIC_CATEGORIES : SFX_CATEGORIES).map(
                            (cat) => (
                              <option key={cat.id} value={cat.id} className="bg-white dark:bg-[#15251B]">
                                {cat.label}
                              </option>
                            )
                          )}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <FieldLabel text="Fade Curve" />
                        <select
                          value={draft.fadeCurve}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              fadeCurve: e.target.value as AudioFadeCurve,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                        >
                          <option value="smooth" className="bg-white dark:bg-[#15251B]">Smooth Cosine</option>
                          <option value="linear" className="bg-white dark:bg-[#15251B]">Linear Ramp</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <FieldLabel text={`Gain ${Math.round(draft.volume * 100)}%`} />
                        <input
                          type="range"
                          min={0.1}
                          max={1.5}
                          step={0.05}
                          value={draft.volume}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, volume: Number(e.target.value) }))
                          }
                          className="w-full accent-[#F3C454] mt-1.5"
                        />
                      </div>
                    </div>

                    {/* Numeric Start / End Trim */}
                    <div className="grid grid-cols-3 gap-2.5 pt-2 border-t-2 border-[#365B43]/60">
                      <div className="space-y-1">
                        <FieldLabel text="Trim Start (s)" />
                        <input
                          type="number"
                          step={0.05}
                          min={0}
                          max={Math.max(0, draft.trimEndSec - 0.05)}
                          value={Number(draft.trimStartSec.toFixed(3))}
                          onChange={(e) => {
                            const v = Math.max(
                              0,
                              Math.min(draft.trimEndSec - 0.05, Number(e.target.value) || 0)
                            );
                            setDraft((prev) => ({ ...prev, trimStartSec: v }));
                          }}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                        />
                      </div>
                      <div className="space-y-1">
                        <FieldLabel text="Trim End (s)" />
                        <input
                          type="number"
                          step={0.05}
                          min={draft.trimStartSec + 0.05}
                          max={bufferDuration}
                          value={Number(draft.trimEndSec.toFixed(3))}
                          onChange={(e) => {
                            const v = Math.min(
                              bufferDuration,
                              Math.max(draft.trimStartSec + 0.05, Number(e.target.value) || bufferDuration)
                            );
                            setDraft((prev) => ({ ...prev, trimEndSec: v }));
                          }}
                          className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                        />
                      </div>
                      <div className="space-y-1">
                        <FieldLabel text="Result Length" />
                        <div className="px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-extrabold tabular-nums text-[#17281E] dark:text-[#F4F8F4]">
                          {editedLengthSec.toFixed(2)}s
                        </div>
                      </div>
                    </div>

                    {/* Fade In / Fade Out / Loop Crossfade */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-bold">
                          <span className="text-[#16A34A] dark:text-[#4ADE80]">Fade In</span>
                          <span className="tabular-nums text-[#17281E] dark:text-[#F4F8F4]">{draft.fadeInSec.toFixed(2)}s</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.min(4, Number((editedLengthSec * 0.45).toFixed(2)))}
                          step={0.02}
                          value={draft.fadeInSec}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, fadeInSec: Number(e.target.value) }))
                          }
                          className="w-full accent-[#2BB673]"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-bold">
                          <span className="text-[#D97706] dark:text-[#F3C454]">Fade Out</span>
                          <span className="tabular-nums text-[#17281E] dark:text-[#F4F8F4]">{draft.fadeOutSec.toFixed(2)}s</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={Math.min(4, Number((editedLengthSec * 0.45).toFixed(2)))}
                          step={0.02}
                          value={draft.fadeOutSec}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, fadeOutSec: Number(e.target.value) }))
                          }
                          className="w-full accent-[#F3C454]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                        <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9] whitespace-nowrap">
                          Loop Seam Blend
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={0.12}
                          step={0.005}
                          value={draft.loopCrossfadeSec}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              loopCrossfadeSec: Number(e.target.value),
                            }))
                          }
                          className="flex-1 accent-[#2BB673]"
                        />
                        <span className="text-[11px] font-bold tabular-nums w-11 text-right text-[#17281E] dark:text-[#F4F8F4]">
                          {Math.round(draft.loopCrossfadeSec * 1000)}ms
                        </span>
                      </div>

                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={draft.normalize}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, normalize: e.target.checked }))
                          }
                          className="accent-[#F3C454]"
                        />
                        <span>Normalize Peak</span>
                      </label>
                    </div>
                  </section>

                  {/* Right Card: Beat, Measure & Loop Quantizer */}
                  <section className={`rounded-2xl p-4 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Activity size={14} className="text-[#E0A82C] dark:text-[#F3C454]" />
                        <h3 className="text-xs font-black uppercase tracking-wider text-[#17281E] dark:text-[#F4F8F4]">
                          Beat, Measure &amp; Loop Quantizer
                        </h3>
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#17281E] dark:text-[#F4F8F4] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.showBeatGrid}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, showBeatGrid: e.target.checked }))
                          }
                          className="accent-[#F3C454]"
                        />
                        <span>Show Grid</span>
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!decodedBuffer}
                        onClick={handleDetectBeats}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap normal-case disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                      >
                        <Wand2 size={13} />
                        <span>Detect Beat &amp; BPM</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleTapTempo}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                      >
                        Tap Tempo
                      </button>

                      {beatConfidence !== null && (
                        <span className="text-[11px] font-bold text-[#16A34A] dark:text-[#4ADE80] tabular-nums">
                          Confidence {Math.round(beatConfidence * 100)}%
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <div className="space-y-1">
                        <FieldLabel text="Tempo (BPM)" />
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={40}
                            max={240}
                            step={0.5}
                            value={draft.bpm}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                bpm: Math.max(40, Math.min(240, Number(e.target.value) || 120)),
                                showBeatGrid: true,
                              }))
                            }
                            className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-extrabold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                bpm: Math.max(40, Number((prev.bpm / 2).toFixed(1))),
                              }))
                            }
                            title="Half tempo"
                            className={`px-1.5 py-1.5 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          >
                            ÷2
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                bpm: Math.min(240, Number((prev.bpm * 2).toFixed(1))),
                              }))
                            }
                            title="Double tempo"
                            className={`px-1.5 py-1.5 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          >
                            ×2
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <FieldLabel text="Time Signature" />
                        <select
                          value={draft.beatsPerBar}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              beatsPerBar: Number(e.target.value) === 3 ? 3 : 4,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                        >
                          <option value={4} className="bg-white dark:bg-[#15251B]">4 / 4 (Standard)</option>
                          <option value={3} className="bg-white dark:bg-[#15251B]">3 / 4 (Waltz)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <FieldLabel text="Beat Offset (s)" />
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            step={0.01}
                            min={0}
                            max={4}
                            value={Number(draft.beatOffsetSec.toFixed(3))}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                beatOffsetSec: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-full px-2 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-[11px] font-bold text-[#2D4B38] dark:text-[#B9D0BD]">
                          Quantize trims to whole musical measures ({draft.beatsPerBar} beats/bar)
                        </div>
                        {quantizedBarsLabel && (
                          <span className="text-[11px] font-extrabold text-[#D97706] dark:text-[#F3C454] tabular-nums">
                            {quantizedBarsLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!decodedBuffer}
                          onClick={handleQuantizeLoopToBars}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                        >
                          <Sparkles size={13} />
                          <span>Snap Loop to Bars</span>
                        </button>
                        <button
                          type="button"
                          disabled={!decodedBuffer}
                          onClick={handleZeroCrossingSnap}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                        >
                          <span>Zero-Cross Snap</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              trimStartSec: 0,
                              trimEndSec: bufferDuration,
                              fadeInSec: 0,
                              fadeOutSec: 0,
                              loopCrossfadeSec: 0,
                            }))
                          }
                          className="text-xs font-bold text-[#3C5C47] dark:text-[#A4BFA9] hover:text-[#17281E] dark:hover:text-white ml-auto"
                        >
                          Reset Trim
                        </button>
                      </div>
                    </div>
                  </section>
                </div>

                {/* Save & Export Footer */}
                <section className={`rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 ${EMBOSSED_PANEL_CLASS}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!decodedBuffer}
                      onClick={() => void handleSaveNewEdit()}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs whitespace-nowrap normal-case disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                    >
                      <Copy size={13} />
                      <span>Save New Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSaveInPlace()}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    >
                      <Save size={13} />
                      <span>
                        {selectedClip.source === 'library' ? 'Save Settings' : 'Save Overwrite'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {confirmDeleteId === selectedClip.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteAudioRecord(selectedClip.id);
                            setConfirmDeleteId(null);
                            setSelectedClipId(null);
                            showNotice('Clip deleted');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[#F2545B] border-2 border-[#7F1D1D] text-white text-xs font-extrabold whitespace-nowrap"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedClip.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold text-[#4A6B55] dark:text-[#9CB8A5] hover:text-[#F2545B] hover:bg-[#F2545B]/10"
                      >
                        <Trash2 size={13} />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </section>
              </>
            ) : (
              <div className={`rounded-2xl p-10 text-center space-y-2 ${EMBOSSED_PANEL_CLASS}`}>
                <p className="text-sm font-extrabold text-[#17281E] dark:text-[#F4F8F4]">Pick a sound or song on the left</p>
                <p className="text-xs text-[#3C5C47] dark:text-[#A4BFA9]">
                  Trim clips, add fade in/out, detect beats to snap loops, or import your own audio.
                </p>
              </div>
            )
          ) : (
            /* GAME SECTIONS, LEVEL SOUNDTRACK & TRIGGER RULES TAB */
            <div className="space-y-4">
              {/* 0. Score This Level (AI Auto-Soundtrack & Zone Director) */}
              <section className={`rounded-2xl p-4 space-y-2.5 ${EMBOSSED_PANEL_CLASS}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-[#17281E] dark:text-[#F4F8F4] flex items-center gap-1.5">
                      <Sparkles size={14} className="text-[#E0A82C] dark:text-[#F3C454]" />
                      <span>Score This Level (AI Sound Director)</span>
                    </h3>
                    <p className="text-xs text-[#3C5C47] dark:text-[#A4BFA9]">
                      Reads biome, caves, water, entities &amp; bosses in &ldquo;{currentLevel.name}&rdquo; to wire music, SFX slots, map audio zones &amp; triggers.
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={scorePrompt}
                    onChange={(e) => setScorePrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleScoreThisLevelAi();
                    }}
                    placeholder="Optional direction (e.g. Cozy adventure trail, eerie cave zone, victory fanfare when bosses fall)..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] placeholder:text-[#4A6B55] dark:placeholder:text-[#7D9C87] focus:outline-none focus:ring-2 focus:ring-[#F3C454]/60"
                  />
                  <button
                    type="button"
                    disabled={scoreBusy}
                    onClick={() => void handleScoreThisLevelAi()}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs whitespace-nowrap normal-case disabled:opacity-50 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                  >
                    {scoreBusy ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Sparkles size={13} />
                    )}
                    <span>{scoreBusy ? 'Scoring Level...' : 'Auto-Score Level'}</span>
                  </button>
                </div>
              </section>

              {/* 1. Level Soundtrack & Action Defaults */}
              <section className={`rounded-2xl p-4 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-[#17281E] dark:text-[#F4F8F4]">
                      Level Soundtrack — {currentLevel.name}
                    </h3>
                    <p className="text-xs text-[#3C5C47] dark:text-[#A4BFA9]">
                      Choose background music, fade transitions, and how long it plays for the entire level.
                    </p>
                  </div>
                  {selectedClip && selectedClip.kind === 'music' && (
                    <button
                      type="button"
                      onClick={() => assignClipAsLevelMusic(selectedClip)}
                      className={`px-3 py-1.5 rounded-xl text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                    >
                      Use "{selectedClip.name}"
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="space-y-1 sm:col-span-2">
                    <FieldLabel text="Music Track (Library Asset)" />
                    <select
                      value={currentLevel.audio.musicTrackId ?? ''}
                      onChange={(e) => {
                        const trackId = e.target.value || undefined;
                        store.updateLevel('assign level music', (lvl) => ({
                          ...lvl,
                          audio: { ...lvl.audio, musicTrackId: trackId },
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                    >
                      <option value="" className="bg-white dark:bg-[#15251B]">Use Synth Mood Fallback ({currentLevel.audio.mood})</option>
                      {clips
                        .filter((c) => c.kind === 'music')
                        .map((c) => (
                          <option key={c.id} value={c.id} className="bg-white dark:bg-[#15251B]">
                            {c.name} ({formatAudioDuration(c.durationSec)} · {c.loop ? 'Loop' : 'One-off'})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <FieldLabel text="Synth Mood Fallback" />
                    <select
                      value={currentLevel.audio.mood}
                      onChange={(e) =>
                        store.updateLevel('change music mood', (lvl) => ({
                          ...lvl,
                          audio: {
                            ...lvl.audio,
                            mood: e.target.value as MusicMood,
                          },
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                    >
                      {MusicMoodOptions.map((m) => (
                        <option key={m.id} value={m.id} className="bg-white dark:bg-[#15251B]">
                          {m.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <FieldLabel text="Playback Mode" />
                    <select
                      value={currentLevel.audio.musicLoop === false ? 'oneOff' : 'loop'}
                      onChange={(e) =>
                        store.updateLevel('toggle level music loop', (lvl) => ({
                          ...lvl,
                          audio: {
                            ...lvl.audio,
                            musicLoop: e.target.value === 'loop',
                          },
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                    >
                      <option value="loop" className="bg-white dark:bg-[#15251B]">Loop Continuously</option>
                      <option value="oneOff" className="bg-white dark:bg-[#15251B]">Play Once (One-off)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="space-y-1">
                    <FieldLabel text="Play Duration (0 = full)" />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={600}
                        step={1}
                        value={currentLevel.audio.musicMaxDurationSec ?? 0}
                        onChange={(e) =>
                          store.updateLevel('set music duration', (lvl) => ({
                            ...lvl,
                            audio: {
                              ...lvl.audio,
                              musicMaxDurationSec: Math.max(0, Number(e.target.value) || 0),
                            },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                      />
                      <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">s</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <FieldLabel text="Fade In (s)" />
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.1}
                      value={currentLevel.audio.musicFadeInSec ?? 0.8}
                      onChange={(e) =>
                        store.updateLevel('set music fade in', (lvl) => ({
                          ...lvl,
                          audio: {
                            ...lvl.audio,
                            musicFadeInSec: Math.max(0, Number(e.target.value) || 0),
                          },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldLabel text="Fade Out (s)" />
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.1}
                      value={currentLevel.audio.musicFadeOutSec ?? 0.8}
                      onChange={(e) =>
                        store.updateLevel('set music fade out', (lvl) => ({
                          ...lvl,
                          audio: {
                            ...lvl.audio,
                            musicFadeOutSec: Math.max(0, Number(e.target.value) || 0),
                          },
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldLabel
                      text={`Volume ${Math.round((currentLevel.audio.musicVolume ?? 0.85) * 100)}%`}
                    />
                    <input
                      type="range"
                      min={0.1}
                      max={1.4}
                      step={0.05}
                      value={currentLevel.audio.musicVolume ?? 0.85}
                      onChange={(e) =>
                        store.updateLevel('set music volume', (lvl) => ({
                          ...lvl,
                          audio: {
                            ...lvl.audio,
                            musicVolume: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-[#F3C454] mt-1.5"
                    />
                  </div>
                </div>

                {/* Default Gameplay Event SFX */}
                <div className="pt-3 border-t-2 border-[#365B43]/60 space-y-2">
                  <FieldLabel text="Default Gameplay Sound FX Slots" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {LEVEL_SFX_SLOTS.map(({ slot, label }) => {
                      const customId = currentLevel.audio.customSfx?.[slot] ?? '';
                      return (
                        <div
                          key={slot}
                          className="flex items-center gap-1.5 p-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]"
                        >
                          <span className="text-[11px] font-extrabold w-20 shrink-0 truncate text-[#17281E] dark:text-[#F4F8F4]">
                            {label}
                          </span>
                          <select
                            value={customId ? `clip:${customId}` : `synth:${currentLevel.audio[slot]}`}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val.startsWith('clip:')) {
                                const cid = val.slice(5);
                                store.updateLevel(`assign ${slot} sound`, (lvl) => ({
                                  ...lvl,
                                  audio: {
                                    ...lvl.audio,
                                    customSfx: { ...(lvl.audio.customSfx ?? {}), [slot]: cid },
                                  },
                                }));
                              } else {
                                const fx = val.slice(6) as typeof currentLevel.audio.coin;
                                store.updateLevel(`assign ${slot} synth`, (lvl) => {
                                  const nextCustom = { ...(lvl.audio.customSfx ?? {}) };
                                  delete nextCustom[slot];
                                  return {
                                    ...lvl,
                                    audio: {
                                      ...lvl.audio,
                                      [slot]: fx,
                                      customSfx: nextCustom,
                                    },
                                  };
                                });
                              }
                            }}
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[11px] font-bold text-[#17281E] dark:text-[#F4F8F4]"
                          >
                            <optgroup label="Library Sound FX">
                              {clips
                                .filter((c) => c.kind === 'sfx')
                                .map((c) => (
                                  <option key={c.id} value={`clip:${c.id}`} className="bg-white dark:bg-[#15251B]">
                                    {c.name} ({formatAudioDuration(c.durationSec)})
                                  </option>
                                ))}
                            </optgroup>
                            <optgroup label="Quick Synth Cues">
                              {SoundEffectOptions.map((s) => (
                                <option key={s.id} value={`synth:${s.id}`} className="bg-white dark:bg-[#15251B]">
                                  Synth: {s.title}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              AudioEngine.unlock();
                              if (customId) {
                                void AudioEngine.playClip(customId);
                              } else {
                                AudioEngine.playSound(currentLevel.audio[slot]);
                              }
                            }}
                            aria-label={`Test ${label}`}
                            className="w-7 h-7 rounded-lg bg-[#38BDF8]/20 border border-[#38BDF8]/40 text-[#0284C7] dark:text-[#38BDF8] flex items-center justify-center shrink-0"
                          >
                            <Play size={11} fill="currentColor" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* 2. Section / Map Audio Zones */}
              <section className={`rounded-2xl p-4 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-[#17281E] dark:text-[#F4F8F4]">
                      Map Audio Zones (Sections of the Level)
                    </h3>
                    <p className="text-xs text-[#3C5C47] dark:text-[#A4BFA9]">
                      Play area-specific songs or ambience when the hero enters a section of the map.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => addAudioZone('music')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                    >
                      <Plus size={13} />
                      <span>Add Music Zone</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addAudioZone('sfx')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} bg-[#38BDF8] border-[#1D4E68] text-[#171C18] font-extrabold hover:bg-[#5CD0FF]`}
                    >
                      <Plus size={13} />
                      <span>Add Sound FX Zone</span>
                    </button>
                  </div>
                </div>

                {zones.length === 0 ? (
                  <div className="p-5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-dashed border-[#365B43] text-center text-xs text-[#3C5C47] dark:text-[#A4BFA9]">
                    No map audio zones yet. Add a Music Zone or Sound FX Zone to score specific towns, caves, or boss arenas.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    {/* Click-to-place 2D Zone Map + Zone List */}
                    <div className="xl:col-span-5 space-y-2.5">
                      <div
                        className="relative aspect-square w-full max-w-[260px] mx-auto rounded-xl bg-[#D1E2CE] dark:bg-[#0B1710] border-2 border-[#365B43] overflow-hidden cursor-crosshair"
                        onClick={(e) => {
                          if (!activeZone) return;
                          const rect = e.currentTarget.getBoundingClientRect();
                          const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
                          const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));
                          updateZone(activeZone.id, (z) => ({
                            ...z,
                            position: { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) },
                          }));
                        }}
                        title="Click anywhere on map to move the selected Audio Zone"
                      >
                        {/* Terrain Circle hint */}
                        <div className="absolute inset-4 rounded-full border border-dashed border-[#365B43]/70 pointer-events-none" />
                        {/* Entities */}
                        {currentLevel.entities.map((ent) => (
                          <div
                            key={ent.id}
                            title={ent.name}
                            className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full bg-[#4A6B55] dark:bg-[#9CB8A5]/70 pointer-events-none"
                            style={{
                              left: `${ent.position.x * 100}%`,
                              top: `${ent.position.y * 100}%`,
                            }}
                          />
                        ))}
                        {/* Hero Start */}
                        {currentLevel.startPoint && (
                          <div
                            title="Hero Start"
                            className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-[#2BB673] border-2 border-white pointer-events-none"
                            style={{
                              left: `${currentLevel.startPoint.x * 100}%`,
                              top: `${currentLevel.startPoint.y * 100}%`,
                            }}
                          />
                        )}
                        {/* Zones */}
                        {zones.map((z) => {
                          const radiusWorld = getTerrainRadius(currentLevel.terrain) * 2;
                          const pctDiameter = Math.max(
                            10,
                            Math.min(80, ((z.radiusMeters * 2) / Math.max(40, radiusWorld)) * 100)
                          );
                          const isSel = activeZone?.id === z.id;
                          return (
                            <button
                              key={z.id}
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setSelectedZoneId(z.id);
                              }}
                              title={`${z.name} (${z.radiusMeters}m)`}
                              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center transition-transform"
                              style={{
                                left: `${z.position.x * 100}%`,
                                top: `${z.position.y * 100}%`,
                                width: `${pctDiameter}%`,
                                height: `${pctDiameter}%`,
                                backgroundColor: `${z.colorHex ?? '#F3C454'}${isSel ? '38' : '20'}`,
                                border: `${isSel ? 2 : 1}px solid ${z.colorHex ?? '#F3C454'}`,
                              }}
                            >
                              <span className="text-[9px] font-black text-[#17281E] dark:text-white truncate px-1">
                                {z.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="space-y-1">
                        {zones.map((z) => (
                          <button
                            key={z.id}
                            type="button"
                            onClick={() => setSelectedZoneId(z.id)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border-2 text-left text-xs font-bold transition-colors ${
                              activeZone?.id === z.id
                                ? 'bg-[#F3C454]/20 border-[#E0A82C] text-[#17281E] dark:text-white'
                                : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-[#2D4B38] dark:text-[#DCE8DC]'
                            }`}
                          >
                            <span className="truncate">{z.name}</span>
                            <span className="text-[11px] font-semibold text-[#3C5C47] dark:text-[#A4BFA9] tabular-nums shrink-0">
                              {z.kind === 'music' ? 'Music' : 'SFX'} · {z.radiusMeters}m
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Selected Zone Controls */}
                    {activeZone && (
                      <div className="xl:col-span-7 p-3.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-[#17281E] dark:text-[#F4F8F4]">Zone Settings</span>
                          <div className="flex items-center gap-2">
                            {currentEntity && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateZone(activeZone.id, (z) => ({
                                    ...z,
                                    position: { ...currentEntity.position },
                                  }))
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[11px] font-bold text-[#17281E] dark:text-[#F4F8F4]"
                              >
                                <MapPin size={11} className="text-[#E0A82C] dark:text-[#F3C454]" />
                                <span>Snap to "{currentEntity.name}"</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => deleteZone(activeZone.id)}
                              className="p-1.5 rounded-lg text-[#4A6B55] dark:text-[#9CB8A5] hover:text-[#F2545B]"
                              title="Delete zone"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="space-y-1">
                            <FieldLabel text="Zone Name" />
                            <input
                              type="text"
                              value={activeZone.name}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({ ...z, name: e.target.value }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                            />
                          </div>
                          <div className="space-y-1">
                            <FieldLabel text="Audio Clip" />
                            <select
                              value={activeZone.clipId ?? ''}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({
                                  ...z,
                                  clipId: e.target.value || undefined,
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                            >
                              <option value="" className="bg-white dark:bg-[#15251B]">None / Synth Fallback</option>
                              {clips.map((c) => (
                                <option key={c.id} value={c.id} className="bg-white dark:bg-[#15251B]">
                                  [{c.kind === 'music' ? 'Song' : 'SFX'}] {c.name} (
                                  {formatAudioDuration(c.durationSec)})
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div className="space-y-1">
                            <FieldLabel text="When Triggered" />
                            <select
                              value={activeZone.trigger}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({
                                  ...z,
                                  trigger: e.target.value as 'whileInside' | 'onEnter',
                                }))
                              }
                              className="w-full px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                            >
                              <option value="whileInside" className="bg-white dark:bg-[#15251B]">While Inside Zone</option>
                              <option value="onEnter" className="bg-white dark:bg-[#15251B]">On Entering Zone</option>
                            </select>
                          </div>
                          <div className="space-y-1">
                            <FieldLabel text="Mode" />
                            <select
                              value={activeZone.loop ? 'loop' : 'oneOff'}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({
                                  ...z,
                                  loop: e.target.value === 'loop',
                                }))
                              }
                              className="w-full px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                            >
                              <option value="loop" className="bg-white dark:bg-[#15251B]">Loop</option>
                              <option value="oneOff" className="bg-white dark:bg-[#15251B]">One-off</option>
                            </select>
                          </div>
                          <div className="space-y-1">
                            <FieldLabel text="Play For (s, 0=auto)" />
                            <input
                              type="number"
                              min={0}
                              max={600}
                              step={0.5}
                              value={activeZone.maxDurationSec ?? 0}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({
                                  ...z,
                                  maxDurationSec: Math.max(0, Number(e.target.value) || 0),
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                            />
                          </div>
                          <div className="space-y-1">
                            <FieldLabel text="Radius (m)" />
                            <input
                              type="number"
                              min={3}
                              max={120}
                              step={1}
                              value={activeZone.radiusMeters}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({
                                  ...z,
                                  radiusMeters: Math.max(3, Math.min(120, Number(e.target.value) || 18)),
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2.5">
                          <div className="space-y-1">
                            <FieldLabel text="Fade In (s)" />
                            <input
                              type="number"
                              min={0}
                              max={8}
                              step={0.1}
                              value={activeZone.fadeInSec}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({
                                  ...z,
                                  fadeInSec: Math.max(0, Number(e.target.value) || 0),
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                            />
                          </div>
                          <div className="space-y-1">
                            <FieldLabel text="Fade Out (s)" />
                            <input
                              type="number"
                              min={0}
                              max={8}
                              step={0.1}
                              value={activeZone.fadeOutSec}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({
                                  ...z,
                                  fadeOutSec: Math.max(0, Number(e.target.value) || 0),
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                            />
                          </div>
                          <div className="space-y-1">
                            <FieldLabel text={`Vol ${Math.round(activeZone.volume * 100)}%`} />
                            <input
                              type="range"
                              min={0.1}
                              max={1.4}
                              step={0.05}
                              value={activeZone.volume}
                              onChange={(e) =>
                                updateZone(activeZone.id, (z) => ({
                                  ...z,
                                  volume: Number(e.target.value),
                                }))
                              }
                              className="w-full accent-[#F3C454] mt-1.5"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 3. Quick Logic Audio Trigger Builder */}
              <section className={`rounded-2xl p-4 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-[#17281E] dark:text-[#F4F8F4]">
                      Event &amp; Logic Audio Rules
                    </h3>
                    <p className="text-xs text-[#3C5C47] dark:text-[#A4BFA9]">
                      Trigger any song or sound FX when an event fires, and control how long it plays.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => store.setSelectedTab('logic')}
                    className={`px-3 py-1.5 rounded-xl text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                  >
                    Open Logic Studio →
                  </button>
                </div>

                {selectedClip && currentLevel.entities.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
                    <div className="space-y-1">
                      <FieldLabel text="Entity" />
                      <select
                        value={quickRuleEntityId}
                        onChange={(e) => setQuickRuleEntityId(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                      >
                        {currentLevel.entities.map((ent) => (
                          <option key={ent.id} value={ent.id} className="bg-white dark:bg-[#15251B]">
                            {ent.name} ({EntityKindMeta[ent.kind]?.title ?? ent.kind})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <FieldLabel text="When" />
                      <select
                        value={quickRuleWhen}
                        onChange={(e) => setQuickRuleWhen(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                      >
                        <option value="playerTouches" className="bg-white dark:bg-[#15251B]">Player touches</option>
                        <option value="playerNear" className="bg-white dark:bg-[#15251B]">Player comes near</option>
                        <option value="playerUses" className="bg-white dark:bg-[#15251B]">Player presses use</option>
                        <option value="playerTalks" className="bg-white dark:bg-[#15251B]">Player talks</option>
                        <option value="baddiesGone" className="bg-white dark:bg-[#15251B]">All baddies gone</option>
                        <option value="levelStarts" className="bg-white dark:bg-[#15251B]">Level starts</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <FieldLabel text="Mode" />
                      <select
                        value={quickRuleMode}
                        onChange={(e) => setQuickRuleMode(e.target.value as 'oneOff' | 'loop')}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                      >
                        <option value="oneOff" className="bg-white dark:bg-[#15251B]">One-off</option>
                        <option value="loop" className="bg-white dark:bg-[#15251B]">Loop</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <FieldLabel text="Play For (s, 0=full)" />
                      <input
                        type="number"
                        min={0}
                        max={300}
                        step={0.5}
                        value={quickRuleDuration}
                        onChange={(e) => setQuickRuleDuration(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="space-y-1">
                        <FieldLabel text="Fade In" />
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step={0.1}
                          value={quickRuleFadeIn}
                          onChange={(e) => setQuickRuleFadeIn(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                        />
                      </div>
                      <div className="space-y-1">
                        <FieldLabel text="Fade Out" />
                        <input
                          type="number"
                          min={0}
                          max={5}
                          step={0.1}
                          value={quickRuleFadeOut}
                          onChange={(e) => setQuickRuleFadeOut(Math.max(0, Number(e.target.value) || 0))}
                          className="w-full px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddQuickAudioRule}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    >
                      <FolderPlus size={13} />
                      <span>Add "{selectedClip.name}"</span>
                    </button>
                  </div>
                )}

                {levelRulesWithAudio.length > 0 && (
                  <div className="space-y-1.5">
                    {levelRulesWithAudio.map(({ entity, card }) => (
                      <div
                        key={card.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-extrabold text-[#17281E] dark:text-[#F4F8F4]">{entity.name}</span>
                          <span className="text-[#3C5C47] dark:text-[#A4BFA9]">
                            {' '}
                            · When {card.when.key} →{' '}
                            {card.actions
                              .filter(
                                (a) =>
                                  a.key === 'playSound' ||
                                  a.key === 'playMusic' ||
                                  a.key === 'stopAudio'
                              )
                              .map((a) => {
                                const clip = clips.find((c) => c.id === a.audioClipId);
                                const label = clip ? clip.name : a.detail || a.key;
                                const dur = a.audioDurationSec ? ` (${a.audioDurationSec}s)` : '';
                                return `${label}${dur}`;
                              })
                              .join(', ')}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            store.setSelectedEntityID(entity.id);
                            store.setSelectedTab('logic');
                          }}
                          className="text-[11px] font-extrabold text-[#D97706] dark:text-[#F3C454] hover:underline shrink-0"
                        >
                          Edit Rule
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
