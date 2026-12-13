import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BoxSelect,
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Link2,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScanSearch,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Unlink2,
  Upload,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import { RigPreviewStage, type StageCameraPreset } from './RigPreviewStage';
import type { CustomAssetMeta, CustomRigSettings, VoiceClipMeta } from '../../types/maker';
import type { VoiceRigInspectionReport } from '../../three/characterMaker/mouthAnimator';
import { stripAssetEmbeddedAnimations } from '../../three/rendering/gltfAssetManager';
import { deleteVoiceRecord, getVoiceBlobRecord, listVoiceMetas, saveVoiceRecord } from '../../utils/audio/voiceVault';
import { listStudioActors } from '../../three/animation/universalMotionAdapter';
import {
  DEFAULT_FACE,
  DEFAULT_HEAD,
  FACE_SLIDERS,
  HEAD_SLIDERS,
  MOOD_PRESETS,
  MOUTH_SHAPE_KEYS,
  NEUTRAL_MOUTH,
  PHONEME_LIBRARY,
  autoTimeWords,
  computeEnvelope,
  findVoicedSpans,
  chipsForWord,
  getPhoneme,
  loadCharacterMouthIntensity,
  loadSavedLibrary,
  makeId,
  makeWord,
  phonemeWeight,
  resolveMouthAt,
  saveCharacterMouthIntensity,
  saveLibraryAsDefault,
  sampleKeys,
  seedDirectMorphsFromAutoShape,
  type DialogueWord,
  type DirectorKey,
  type FaceParams,
  type HeadParams,
  type MouthShape,
  type Phoneme,
  type VoiceOverrideFrame,
} from '../../three/animation/voiceDirector';

const DEFAULT_RIG: CustomRigSettings = {
  mode: 'procedural',
  boneMap: {},
  limbSwingAxis: 'auto',
  armRelaxAngle: 0,
  armSpreadAngle: 0,
  idleArmSpreadAngle: 0,
  mirrorArmRelax: true,
  mirrorLimbSwing: false,
  motionStrength: 1,
  headMotion: 1,
  facingOffsetDeg: 0,
};

const WAVE_H = 70;
const WORD_H = 64;
const ENVELOPE_PEAK = 0.25;

const MouthIcon: React.FC<{ shape: MouthShape }> = ({ shape }) => {
  const pur = shape.pursed ?? 0;
  const sz = Math.max(0.35, 1 + (shape.mouthSize ?? 0));
  const w = Math.max(2, (10 + shape.wideEe * 12 - shape.roundOo * 5 + shape.smile * 2 - pur * 5) * sz);
  const h = Math.max(0.5, (1.5 + shape.openAh * 12 + shape.roundOo * 3 - shape.close * 1.2 + pur * 2) * sz);
  const curve = shape.smile * 5 * sz;
  const upperCurve = shape.upperMouthCurve ?? 0;
  const topArchY = -h * 0.7 + 1 * sz - upperCurve * 4.5 * sz;
  const teethCurve = shape.upperTeethCurve ?? 0;
  const lowerTeethCurve = shape.lowerTeethCurve ?? 0;
  return (
    <svg viewBox="-16 -12 32 24" className="h-9 w-12" aria-hidden="true">
      <path
        d={`M ${-w} ${-curve} Q 0 ${h * 1.1 + curve} ${w} ${-curve} Q 0 ${topArchY} ${-w} ${-curve} Z`}
        fill="#2b0f12"
        stroke="#f3ead3"
        strokeWidth="1.4"
      />
      {shape.teeth > 0.3 && (shape.upperTeeth ?? 0) > -0.5 && (
        <rect
          x={-w * 0.55}
          y={(-1.5 - teethCurve * 1.6) * sz}
          width={w * 1.1}
          height={Math.max(0.7, (2.2 + (shape.upperTeethThickness ?? 0) * 1.1) * sz)}
          fill="#f3ead3"
        />
      )}
      {h > 2 * sz && (shape.teeth > 0.3 || (shape.lowerTeeth ?? 0) > 0.1 || Math.abs(lowerTeethCurve) > 0.05) && (shape.lowerTeeth ?? 0) > -0.5 && (
        <rect
          x={-w * 0.5}
          y={(h * 0.45 - 1 - lowerTeethCurve * 1.6) * sz}
          width={w}
          height={Math.max(0.6, (1.8 + (shape.lowerTeethThickness ?? 0) * 0.9) * sz)}
          fill="#e7dec6"
        />
      )}
    </svg>
  );
};

const Slider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  lo?: string;
  hi?: string;
  hint?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, lo, hi, hint, onChange }) => (
  <label className="block" title={hint}>
    <div className="flex justify-between text-sm font-bold text-[#f3ead3]">
      <span>{label}</span>
      <span className="tabular-nums text-[#f2b84b]">{value.toFixed(2)}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={0.01}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#f2b84b]"
    />
    {(lo || hi) && (
      <div className="flex justify-between text-xs text-[#f3ead3]/60">
        <span>{lo}</span>
        <span>{hi}</span>
      </div>
    )}
  </label>
);

type MorphFilterTab = 'mouth' | 'lips' | 'jaw' | 'viseme' | 'tongueTeeth' | 'active' | 'all';

interface DirectMorphSliderItem {
  id: string;
  label: string;
  keys: string[];
  category: 'lips' | 'jaw' | 'viseme' | 'tongueTeeth' | 'other';
  isPaired: boolean;
}

function classifyMorphCategory(rawName: string): DirectMorphSliderItem['category'] {
  const low = rawName.toLowerCase();
  if (/^(?:v_|viseme_|vrc\.v_|phoneme_)/i.test(low)) return 'viseme';
  if (/(?:tongue|teeth|tooth)/i.test(low)) return 'tongueTeeth';
  if (/(?:^|_)jaw(?:_|$)|^jaw|chin/i.test(low)) return 'jaw';
  if (/(?:mouth|lip|smile|frown|pucker|funnel|purse|sneer|dimple|press|stretch|shrug|roll|suck|open|close)/i.test(low)) {
    return 'lips';
  }
  return 'other';
}

function humanizeMorphName(raw: string): string {
  return raw
    .replace(/^(?:A\d{2}_|CC_Base_|Std_|V_)/i, (m) => (m.toLowerCase() === 'v_' ? 'Viseme: ' : ''))
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSymmetryBaseKey(rawName: string): string | null {
  // Matches CC5 suffixes (_L/_R, _UL/_UR, _DL/_DR) and ARKit (Left/Right)
  if (/_UL$/i.test(rawName)) return rawName.replace(/_UL$/i, '_U__PAIR__');
  if (/_UR$/i.test(rawName)) return rawName.replace(/_UR$/i, '_U__PAIR__');
  if (/_DL$/i.test(rawName)) return rawName.replace(/_DL$/i, '_D__PAIR__');
  if (/_DR$/i.test(rawName)) return rawName.replace(/_DR$/i, '_D__PAIR__');
  if (/_L$/i.test(rawName)) return rawName.replace(/_L$/i, '__PAIR__');
  if (/_R$/i.test(rawName)) return rawName.replace(/_R$/i, '__PAIR__');
  if (/Left$/i.test(rawName)) return rawName.replace(/Left$/i, '__PAIR__');
  if (/Right$/i.test(rawName)) return rawName.replace(/Right$/i, '__PAIR__');
  return null;
}

function buildDirectMorphSliders(allMorphNames: string[], linkSymmetry: boolean): DirectMorphSliderItem[] {
  if (!linkSymmetry) {
    return allMorphNames.map((name) => ({
      id: name,
      label: humanizeMorphName(name),
      keys: [name],
      category: classifyMorphCategory(name),
      isPaired: false,
    }));
  }

  const out: DirectMorphSliderItem[] = [];
  const pairIndex = new Map<string, number>();

  for (const name of allMorphNames) {
    const base = getSymmetryBaseKey(name);
    if (base) {
      const existingIdx = pairIndex.get(base);
      if (existingIdx !== undefined) {
        const item = out[existingIdx];
        item.keys.push(name);
        item.isPaired = true;
        item.label = humanizeMorphName(
          base
            .replace('_U__PAIR__', ' Upper')
            .replace('_D__PAIR__', ' Lower')
            .replace('__PAIR__', '')
        );
        continue;
      }
      pairIndex.set(base, out.length);
    }
    out.push({
      id: name,
      label: humanizeMorphName(name),
      keys: [name],
      category: classifyMorphCategory(name),
      isPaired: false,
    });
  }
  return out;
}

export interface VoiceLipSyncStageProps {
  store: MakerStore;
  initialActorId?: string;
}

export const VoiceLipSyncStage: React.FC<VoiceLipSyncStageProps> = ({ store, initialActorId }) => {
  const actors = useMemo(
    () => listStudioActors(store.currentProject, store.currentLevel, store.customAssets),
    [store.currentProject, store.currentLevel, store.customAssets]
  );
  const [actorId, setActorId] = useState<string>(() => initialActorId || actors[0]?.id || '');
  useEffect(() => {
    if (initialActorId && actors.some((a) => a.id === initialActorId)) {
      setActorId(initialActorId);
    }
  }, [initialActorId, actors]);

  const actor = actors.find((a) => a.id === actorId) ?? actors[0];
  const asset: CustomAssetMeta | null = useMemo(() => {
    if (actor?.target.kind === 'customAsset') {
      const id = actor.target.assetId;
      return store.customAssets.find((a) => a.id === id) ?? null;
    }
    return null;
  }, [actor, store.customAssets]);

  const [runtime, setRuntime] = useState<{ boneNames: string[]; rigSettings: CustomRigSettings } | null>(null);
  const [rigReport, setRigReport] = useState<VoiceRigInspectionReport | null>(null);
  const [rigInspectorOpen, setRigInspectorOpen] = useState(false);
  const [forceDriveJawBone, setForceDriveJawBone] = useState<boolean | null>(null);
  const [flipJawAxis, setFlipJawAxis] = useState(false);
  const [autoBlink, setAutoBlink] = useState(true);
  const [holdBodyStill, setHoldBodyStill] = useState(true);
  const [strippingAnims, setStrippingAnims] = useState(false);
  const manualBlinkStartRef = useRef<number>(-1);
  const [copiedReport, setCopiedReport] = useState(false);
  const isExternalActor = Boolean(actor && actor.target.kind === 'customAsset');
  const [mouthIntensity, setMouthIntensity] = useState<number>(() =>
    loadCharacterMouthIntensity(actor?.id, actor?.label, isExternalActor)
  );
  const [sculptTab, setSculptTab] = useState<'character' | 'simple'>('character');
  const [morphFilter, setMorphFilter] = useState<MorphFilterTab>('mouth');
  const [morphSearch, setMorphSearch] = useState('');
  const [linkSymmetry, setLinkSymmetry] = useState(true);
  const visemeImportRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setRuntime(null);
    setRigReport(null);
    setForceDriveJawBone(null);
    setFlipJawAxis(false);
    setLibrary(loadSavedLibrary(actor?.id, actor?.label));
    setMouthIntensity(loadCharacterMouthIntensity(actor?.id, actor?.label, Boolean(actor && actor.target.kind === 'customAsset')));
  }, [actor?.id, actor?.label, actor?.target.kind]);

  const embeddedClipNames = asset?.animationClips ?? [];
  const voiceRigSettings = useMemo<CustomRigSettings>(() => {
    const base = runtime?.rigSettings ?? asset?.rigSettings ?? DEFAULT_RIG;
    return base.mode === 'procedural' ? base : { ...base, mode: 'procedural' };
  }, [runtime?.rigSettings, asset?.rigSettings]);

  const handleStripEmbeddedAnimations = useCallback(async () => {
    if (!asset || strippingAnims) return;
    setStrippingAnims(true);
    try {
      const { updatedMeta, removedCount } = await stripAssetEmbeddedAnimations(asset);
      await store.updateCustomAssetMeta(updatedMeta);
      setRuntime(null);
      setSaveMsg(
        removedCount > 0
          ? `Stripped ${removedCount} embedded animation${removedCount === 1 ? '' : 's'} (mesh, bones & shape keys kept).`
          : 'Cleared animation bindings and switched to clean rig.'
      );
    } catch {
      setSaveMsg('Could not strip embedded animations from this GLB.');
    } finally {
      setStrippingAnims(false);
    }
  }, [asset, store, strippingAnims]);

  // Camera framing controls (defaults to close-up head portrait for lip-sync)
  const [cameraPreset, setCameraPreset] = useState<StageCameraPreset>('head');
  const [cameraResetNonce, setCameraResetNonce] = useState(0);

  // Audio
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState('');
  const [duration, setDuration] = useState(0);
  const [env, setEnv] = useState<Float32Array | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [zoom, setZoom] = useState(120);

  // Dialogue
  const [script, setScript] = useState('');
  const [words, setWords] = useState<DialogueWord[]>([]);
  const [selWordId, setSelWordId] = useState<string | null>(null);
  const [selChipId, setSelChipId] = useState<string | null>(null);
  const [marqueeMode, setMarqueeMode] = useState(false);
  const [multiSel, setMultiSel] = useState<string[]>([]);
  const [clip, setClip] = useState<DialogueWord[]>([]);
  const [marquee, setMarquee] = useState<{ x0: number; x1: number } | null>(null);

  // Popup phoneme toolbox state (timeline popover for fast phoneme assignment)
  const [toolboxOpen, setToolboxOpen] = useState(false);

  // Inline dialogs (avoiding window.prompt / window.confirm in iframe environment)
  const [customNameOpen, setCustomNameOpen] = useState(false);
  const [customNameDraft, setCustomNameDraft] = useState('');
  const [confirmReRecord, setConfirmReRecord] = useState(false);

  // Performance
  const [face, setFace] = useState<FaceParams>({ ...DEFAULT_FACE });
  const [head, setHead] = useState<HeadParams>({ ...DEFAULT_HEAD });
  const [keys, setKeys] = useState<DirectorKey[]>([]);
  const [mood, setMood] = useState('neutral');

  const selWord = words.find((w) => w.id === selWordId) ?? null;
  const selChip = selWord?.chips.find((c) => c.id === selChipId) ?? selWord?.chips[0] ?? null;
  const [library, setLibrary] = useState<Phoneme[]>(() => loadSavedLibrary(actor?.id, actor?.label));
  const [activePhonemeId, setActivePhonemeId] = useState('rest');
  const [libMsg, setLibMsg] = useState('');
  const activePhoneme = library.find((p) => p.id === activePhonemeId) ?? library[0];
  const selShape: MouthShape = activePhoneme?.shape ?? NEUTRAL_MOUTH;

  const hasExternalMorphs = Boolean(
    rigReport && rigReport.mode !== 'characterMaker' && (rigReport.allMorphNames.length > 0 || rigReport.jawBoneName)
  );
  const directMorphSliders = useMemo(
    () => buildDirectMorphSliders(rigReport?.allMorphNames ?? [], linkSymmetry),
    [rigReport?.allMorphNames, linkSymmetry]
  );

  const frameRef = useRef<VoiceOverrideFrame | null>(null);
  const captureLivePoseRef = useRef<null>(null);
  const live = useRef({
    words,
    library,
    selChipShape: selShape as MouthShape | null,
    face,
    head,
    keys,
    env,
    playing,
    time,
    autoBlink,
    forceDriveJawBone,
    flipJawAxis,
    mouthIntensity,
  });
  live.current = {
    words,
    library,
    selChipShape: selShape,
    face,
    head,
    keys,
    env,
    playing,
    time,
    autoBlink,
    forceDriveJawBone,
    flipJawAxis,
    mouthIntensity,
  };

  const pcmRef = useRef<{ data: Float32Array; rate: number } | null>(null);
  const [cutRange, setCutRange] = useState<{ t0: number; t1: number } | null>(null);

  const loadAudio = useCallback(async (file: File) => {
    const url = URL.createObjectURL(file);
    setAudioUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return url;
    });
    setAudioName(file.name);
    setPlaying(false);
    setTime(0);
    try {
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      setDuration(buf.duration);
      pcmRef.current = { data: buf.getChannelData(0).slice(), rate: buf.sampleRate };
      setEnv(computeEnvelope(buf.getChannelData(0), buf.sampleRate));
      void ctx.close();
    } catch {
      setEnv(null);
    }
  }, []);

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Saved dialogue library: audio plus the whole phoneme timeline
  const [savedClips, setSavedClips] = useState<VoiceClipMeta[]>([]);
  const [savedId, setSavedId] = useState('');
  const [saveName, setSaveName] = useState('');
  const [saveMsg, setSaveMsg] = useState('');
  const refreshSaved = useCallback(() => {
    void listVoiceMetas().then((rows) => setSavedClips(rows.filter((r) => r.performance)));
  }, []);
  useEffect(() => refreshSaved(), [refreshSaved]);

  const saveToLibrary = async () => {
    if (!audioUrl) {
      setSaveMsg('Load or record audio first.');
      return;
    }
    try {
      const blob = await (await fetch(audioUrl)).blob();
      const name = saveName.trim() || audioName.replace(/\.[^.]+$/, '') || 'Dialogue';
      const existing = savedClips.find((c) => c.id === savedId);
      const meta: VoiceClipMeta = {
        id: existing && existing.name === name ? existing.id : makeId('vo'),
        name,
        mimeType: blob.type || 'audio/webm',
        byteSize: blob.size,
        durationSec: duration,
        createdAt: new Date().toISOString(),
        performance: { script, words, keys, face, head, mood },
      };
      await saveVoiceRecord(meta, await blob.arrayBuffer());
      setSavedId(meta.id);
      setSaveMsg(`Saved "${name}".`);
      refreshSaved();
    } catch {
      setSaveMsg('Could not save. Browser storage may be full.');
    }
  };

  const loadFromLibrary = async (id: string) => {
    const meta = savedClips.find((c) => c.id === id);
    const rec = await getVoiceBlobRecord(id);
    if (!meta || !rec) {
      setSaveMsg('That clip could not be found.');
      return;
    }
    await loadAudio(new File([rec.buffer], meta.name, { type: rec.mimeType }));
    const p = meta.performance as
      | { script?: string; words?: DialogueWord[]; keys?: DirectorKey[]; face?: FaceParams; head?: HeadParams; mood?: string }
      | undefined;
    setScript(p?.script ?? '');
    setWords(p?.words ?? []);
    setKeys(p?.keys ?? []);
    setFace({ ...DEFAULT_FACE, ...(p?.face ?? {}) });
    setHead({ ...DEFAULT_HEAD, ...(p?.head ?? {}) });
    setMood(p?.mood ?? 'neutral');
    setSelWordId(null);
    setSelChipId(null);
    setMultiSel([]);
    setSavedId(id);
    setSaveName(meta.name);
    setSaveMsg(`Loaded "${meta.name}".`);
  };

  const removeFromLibrary = async () => {
    if (!savedId) return;
    await deleteVoiceRecord(savedId);
    setSavedId('');
    setSaveMsg('Deleted from library.');
    refreshSaved();
  };

  const [recording, setRecording] = useState(false);
  const [recError, setRecError] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);

  const toggleRecord = useCallback(async () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
      return;
    }
    setRecError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        recorderRef.current = null;
        const type = rec.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        void loadAudio(new File(chunks, `Recording.${ext}`, { type }));
      };
      recorderRef.current = rec;
      setPlaying(false);
      rec.start();
      setRecording(true);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setRecError('No microphone detected. Connect a mic and try again.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setRecError('Microphone is busy in another app. Close it and try again.');
      } else {
        setRecError('Microphone blocked. Allow mic access in your browser site settings (address bar icon) and try again.');
      }
    }
  }, [loadAudio]);

  useEffect(
    () => () => {
      const r = recorderRef.current;
      if (r && r.state === 'recording') r.stop();
    },
    []
  );

  // Playback clock and per-frame direction
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const a = audioRef.current;
      const L = live.current;
      const t = a && L.playing ? a.currentTime : L.time;
      if (a && L.playing) {
        setTime(t);
        if (a.ended) setPlaying(false);
      }
      let f = L.face;
      let h = L.head;
      if (L.keys.length) {
        const s = sampleKeys(L.keys, t);
        f = s.face;
        h = s.head;
      }
      let mouth: MouthShape = NEUTRAL_MOUTH;
      let speaking = false;
      let energy = 0;
      const useTimeline =
        L.playing ||
        scrubbingRef.current ||
        (previewSourceRef.current === 'timeline' && (L.words.length > 0 || Boolean(L.env)));
      if (useTimeline) {
        const sampleTime = L.playing ? t + 0.04 : t;
        if (L.words.length > 0) {
          // Look slightly ahead during playback so the mouth arrives on the sound instead of trailing it;
          // during scrubbing or paused timeline inspection, sample the exact playhead position.
          const r = resolveMouthAt(L.words, sampleTime, L.library);
          mouth = r.shape;
          speaking = r.speaking;
          if (L.env && speaking) {
            const i = Math.min(L.env.length - 1, Math.max(0, Math.floor(t * 100)));
            energy = Math.min(1, (L.env[i] ?? 0) / ENVELOPE_PEAK);
          } else if (speaking) energy = 0.6;
        } else if (L.env) {
          const i = Math.min(L.env.length - 1, Math.max(0, Math.floor(t * 100)));
          energy = Math.min(1, (L.env[i] ?? 0) / ENVELOPE_PEAK);
          speaking = energy > 0.04;
          mouth = speaking
            ? {
                ...NEUTRAL_MOUTH,
                openAh: Math.min(1.1, energy * 0.9),
                roundOo: Math.min(0.4, energy * 0.15),
              }
            : NEUTRAL_MOUTH;
        }
      } else if (L.selChipShape) {
        mouth = L.selChipShape;
        speaking = true;
      }
      const pitch = -h.lookPitch * 0.35 + Math.sin(t * 7.3) * energy * h.nod * 0.07 + energy * h.nod * 0.04;
      const yaw = h.lookYaw * 0.5 + Math.sin(t * 1.9) * energy * h.turn * 0.12;
      const roll = h.lean * 0.25 + Math.sin(t * 2.7 + 1) * energy * h.tilt * 0.1;

      // Smooth 180ms manual blink pulse when the user clicks "Blink"
      let blinkPulse = 0;
      if (manualBlinkStartRef.current >= 0) {
        const elapsed = (performance.now() - manualBlinkStartRef.current) / 1000;
        const dur = 0.18;
        if (elapsed >= dur) {
          manualBlinkStartRef.current = -1;
        } else {
          const u = elapsed / dur;
          if (u < 0.38) {
            const k = u / 0.38;
            blinkPulse = k * k;
          } else if (u < 0.54) {
            blinkPulse = 1;
          } else {
            const k = 1 - (u - 0.54) / 0.46;
            blinkPulse = k * (2 - k);
          }
        }
      }

      frameRef.current = {
        speaking,
        mouth,
        face: f,
        headPitch: pitch,
        headYaw: yaw,
        headRoll: roll,
        lookYaw: h.lookYaw,
        lookPitch: h.lookPitch,
        autoBlink: L.autoBlink,
        blinkPulse,
        forceDriveJawBone: L.forceDriveJawBone,
        flipJawAxis: L.flipJawAxis,
        mouthIntensity: L.mouthIntensity,
      };
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      frameRef.current = null;
    };
  }, []);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) void a.play().catch(() => setPlaying(false));
    else a.pause();
  }, [playing]);

  const seek = (t: number) => {
    const c = Math.max(0, Math.min(duration || t, t));
    if (audioRef.current) audioRef.current.currentTime = c;
    live.current.time = c;
    setTime(c);
  };

  const scrubbingRef = useRef(false);
  const previewSourceRef = useRef<'timeline' | 'phoneme'>('phoneme');
  const scrubTimer = useRef<number | null>(null);
  // Jump to a time and let a short burst of audio play so the user hears where they are
  const scrubTo = (t: number) => {
    previewSourceRef.current = 'timeline';
    seek(t);
    const a = audioRef.current;
    if (!a || live.current.playing) return;
    void a.play().catch(() => undefined);
    if (scrubTimer.current !== null) window.clearTimeout(scrubTimer.current);
    scrubTimer.current = window.setTimeout(() => {
      if (!live.current.playing) a.pause();
    }, 110);
  };

  // Waveform drawing
  const waveRef = useRef<HTMLCanvasElement | null>(null);
  const lastWordEnd = words.reduce((m, w) => Math.max(m, w.end), 0);
  const totalW = Math.max(600, Math.ceil(Math.max(duration, lastWordEnd + 0.5) * zoom));
  useEffect(() => {
    const c = waveRef.current;
    if (!c) return;
    c.width = totalW;
    c.height = WAVE_H;
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, totalW, WAVE_H);
    if (!env) return;
    g.fillStyle = '#4fb59a';
    for (let x = 0; x < totalW; x++) {
      const i0 = Math.floor((x / zoom) * 100);
      const i1 = Math.max(i0 + 1, Math.floor(((x + 1) / zoom) * 100));
      let m = 0;
      for (let i = i0; i < i1 && i < env.length; i++) m = Math.max(m, env[i]);
      const h = Math.min(WAVE_H, (m / ENVELOPE_PEAK) * WAVE_H);
      g.fillRect(x, (WAVE_H - h) / 2, 1, Math.max(1, h));
    }
  }, [env, zoom, totalW]);

  const updateWord = (id: string, patch: Partial<DialogueWord>) =>
    setWords((ws) => ws.map((w) => (w.id === id ? { ...w, ...patch } : w)));

  const dragEdge = (e: React.PointerEvent, w: DialogueWord, edge: 'start' | 'end') => {
    e.stopPropagation();
    const startX = e.clientX;
    const orig = w[edge];
    const move = (ev: PointerEvent) => {
      const v = Math.max(0, orig + (ev.clientX - startX) / zoom);
      if (edge === 'start') updateWord(w.id, { start: Math.min(v, w.end - 0.03) });
      else updateWord(w.id, { end: Math.max(v, w.start + 0.03) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const dragWords = (e: React.PointerEvent, ids: string[]) => {
    const startX = e.clientX;
    const orig = new Map(live.current.words.filter((x) => ids.includes(x.id)).map((x) => [x.id, { s: x.start, e: x.end }]));
    const minStart = Math.min(...Array.from(orig.values()).map((o) => o.s));
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 3) return;
      moved = true;
      const dt = Math.max(-minStart, dx / zoom);
      setWords((ws) =>
        ws.map((x) => {
          const o = orig.get(x.id);
          return o ? { ...x, start: o.s + dt, end: o.e + dt } : x;
        })
      );
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (moved) setWords((ws) => [...ws].sort((a, b) => a.start - b.start));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const autoTime = () => {
    const spans = env ? findVoicedSpans(env) : [];
    const ws = script.trim()
      ? autoTimeWords(script, spans, duration, env)
      : spans.map(([a, b], i) => makeWord(`word ${i + 1}`, a, b));
    setWords(ws);
    setSelWordId(ws[0]?.id ?? null);
    setSelChipId(ws[0]?.chips[0]?.id ?? null);
  };

  const selectedIds = multiSel.length ? multiSel : selWordId ? [selWordId] : [];
  const cutAudio = (t0: number, t1: number) => {
    const pcm = pcmRef.current;
    if (!pcm) return;
    const a = Math.max(0, Math.floor(t0 * pcm.rate));
    const b = Math.min(pcm.data.length, Math.ceil(t1 * pcm.rate));
    if (b <= a) return;
    const out = new Float32Array(pcm.data.length - (b - a));
    out.set(pcm.data.subarray(0, a), 0);
    out.set(pcm.data.subarray(b), a);
    const s = a / pcm.rate;
    const gap = (b - a) / pcm.rate;
    setWords((ws) =>
      ws.flatMap((w) => {
        if (w.end <= s) return [w];
        if (w.start >= s + gap) return [{ ...w, start: w.start - gap, end: w.end - gap }];
        const ns = w.start < s ? w.start : s;
        const ne = w.end > s + gap ? w.end - gap : s;
        return ne - ns > 0.03 ? [{ ...w, start: ns, end: ne }] : [];
      })
    );
    // Encode as 16-bit mono WAV so the cut audio loads like any other file
    const view = new DataView(new ArrayBuffer(44 + out.length * 2));
    const str = (o: number, v: string) => [...v].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF');
    view.setUint32(4, 36 + out.length * 2, true);
    str(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, pcm.rate, true);
    view.setUint32(28, pcm.rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    str(36, 'data');
    view.setUint32(40, out.length * 2, true);
    for (let i = 0; i < out.length; i++) {
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i])) * 0x7fff, true);
    }
    void loadAudio(new File([view.buffer], audioName || 'Recording.wav', { type: 'audio/wav' }));
    setCutRange(null);
    setMarquee(null);
    setMultiSel([]);
    setSelWordId(null);
    setSelChipId(null);
  };

  const deleteSelected = () => {
    if (cutRange && cutRange.t1 - cutRange.t0 > 0.02) {
      cutAudio(cutRange.t0, cutRange.t1);
      return;
    }
    if (!selectedIds.length) return;
    const chipWord = selChipId && selectedIds.length === 1 ? words.find((w) => w.id === selectedIds[0]) : undefined;
    if (chipWord && chipWord.chips.length > 1 && chipWord.chips.some((c) => c.id === selChipId)) {
      updateWord(chipWord.id, { chips: chipWord.chips.filter((c) => c.id !== selChipId) });
      setSelChipId(null);
      return;
    }
    setWords((ws) => ws.filter((w) => !selectedIds.includes(w.id)));
    setMultiSel([]);
    setSelWordId(null);
    setSelChipId(null);
  };

  const copySelected = () => {
    const picked = words.filter((w) => selectedIds.includes(w.id));
    if (picked.length) setClip(picked.map((w) => ({ ...w, chips: w.chips.map((c) => ({ ...c })) })));
  };

  const pasteClip = () => {
    if (!clip.length) return;
    const base = Math.min(...clip.map((w) => w.start));
    const fresh = clip.map((w) => ({
      ...w,
      id: makeId('w'),
      start: w.start - base + time,
      end: w.end - base + time,
      chips: w.chips.map((c) => ({ ...c, id: makeId('c') })),
    }));
    setWords((ws) => [...ws, ...fresh].sort((a, b) => a.start - b.start));
    setMultiSel(fresh.map((w) => w.id));
    setSelWordId(fresh[0].id);
    setSelChipId(null);
  };

  const actionsRef = useRef({ deleteSelected, copySelected, pasteClip });
  actionsRef.current = { deleteSelected, copySelected, pasteClip };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolboxOpen(false);
        setCustomNameOpen(false);
        setConfirmReRecord(false);
        return;
      }
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const typing = tag === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type);
      if (typing || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      const mod = e.metaKey || e.ctrlKey;
      const a = actionsRef.current;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        a.deleteSelected();
      } else if (mod && e.key.toLowerCase() === 'c') {
        a.copySelected();
      } else if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        a.pasteClip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startMarquee = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const x0 = e.clientX - r.left;
    setMarquee({ x0, x1: x0 });
    let x1 = x0;
    const move = (ev: PointerEvent) => {
      x1 = Math.max(0, Math.min(r.width, ev.clientX - r.left));
      setMarquee({ x0, x1 });
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      if (!commit) return;
      const t0 = Math.min(x0, x1) / zoom;
      const t1 = Math.max(x0, x1) / zoom;
      const hit = live.current.words.filter((w) => w.end >= t0 && w.start <= t1).map((w) => w.id);
      setCutRange(t1 - t0 > 0.05 ? { t0, t1 } : null);
      setMultiSel(hit);
      setSelWordId(hit[0] ?? null);
      setSelChipId(null);
    };
    const up = () => finish(true);
    const cancel = () => finish(true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  const assignPhoneme = (phoneme: string) => {
    if (!selWord || !selChip) return;
    updateWord(selWord.id, {
      chips: selWord.chips.map((c) => (c.id === selChip.id ? { ...c, phoneme, custom: undefined } : c)),
    });
  };

  const lastAssignRef = useRef<{ wordId: string; chipId: string; prev: string } | null>(null);
  const pickPhoneme = (id: string) => {
    previewSourceRef.current = 'phoneme';
    setActivePhonemeId(id);
    if (selWord && selChip) {
      lastAssignRef.current = { wordId: selWord.id, chipId: selChip.id, prev: selChip.phoneme };
      assignPhoneme(id);
    }
  };

  const insertPhonemeAtPlayhead = (phoneme: string) => {
    previewSourceRef.current = 'phoneme';
    const undo = lastAssignRef.current;
    lastAssignRef.current = null;
    const chipId = makeId('c');
    const newWordId = makeId('w');
    const label = getPhoneme(phoneme, library).label;
    let targetWordId = newWordId;
    setWords((all) => {
      const ws = undo
        ? all.map((w) =>
            w.id === undo.wordId
              ? { ...w, chips: w.chips.map((c) => (c.id === undo.chipId ? { ...c, phoneme: undo.prev } : c)) }
              : w
          )
        : all;
      const host = ws.find((w) => time >= w.start && time <= w.end);
      const chip = { id: chipId, phoneme, weight: phonemeWeight(phoneme) };
      if (host) {
        targetWordId = host.id;
        const total = host.chips.reduce((s, c) => s + (c.weight ?? 1), 0);
        const frac = ((time - host.start) / Math.max(0.001, host.end - host.start)) * total;
        let cum = 0;
        let idx = host.chips.length;
        for (let i = 0; i < host.chips.length; i++) {
          const wt = host.chips[i].weight ?? 1;
          if (cum + wt > frac) {
            idx = frac - cum < wt / 2 ? i : i + 1;
            break;
          }
          cum += wt;
        }
        const chips = [...host.chips.slice(0, idx), chip, ...host.chips.slice(idx)];
        return ws.map((w) => (w.id === host.id ? { ...w, chips } : w));
      }
      const nextStart = ws.reduce((m, w) => (w.start > time ? Math.min(m, w.start) : m), Infinity);
      const end = Math.min(time + 0.12, nextStart);
      return [...ws, { id: newWordId, text: label, start: time, end: Math.max(end, time + 0.03), chips: [chip] }].sort(
        (a, b) => a.start - b.start
      );
    });
    setActivePhonemeId(phoneme);
    setSelWordId(targetWordId);
    setSelChipId(chipId);
    setMultiSel([]);
  };

  const setLibShape = (key: keyof MouthShape, v: number) => {
    previewSourceRef.current = 'phoneme';
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? { ...p, shape: { ...p.shape, [key]: v, useDirectMorphs: false } }
          : p
      )
    );
  };

  const setDirectMorphKeys = (keysToSet: string[], v: number) => {
    previewSourceRef.current = 'phoneme';
    const clean = Math.round(Math.max(0, Math.min(1.25, v)) * 100) / 100;
    setLibrary((lib) =>
      lib.map((p) => {
        if (p.id !== activePhonemeId) return p;
        const nextOverrides: Record<string, number> = { ...(p.shape.morphOverrides ?? {}) };
        for (const k of keysToSet) {
          if (clean <= 0.005) delete nextOverrides[k];
          else nextOverrides[k] = clean;
        }
        return {
          ...p,
          shape: {
            ...p.shape,
            useDirectMorphs: true,
            morphOverrides: nextOverrides,
          },
        };
      })
    );
  };

  const setDirectJawAmount = (v: number) => {
    previewSourceRef.current = 'phoneme';
    const clean = Math.round(Math.max(0, Math.min(1.25, v)) * 100) / 100;
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                useDirectMorphs: true,
                jawBoneAmount: clean,
                morphOverrides: p.shape.morphOverrides ?? {},
              },
            }
          : p
      )
    );
  };

  const setTeethBoneSlider = (
    key:
      | 'upperTeeth'
      | 'upperTeethDepth'
      | 'upperTeethThickness'
      | 'lowerTeeth'
      | 'lowerTeethDepth'
      | 'lowerTeethThickness',
    v: number
  ) => {
    previewSourceRef.current = 'phoneme';
    const clean = Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100;
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                [key]: clean,
              },
            }
          : p
      )
    );
  };

  const setMouthSizeSlider = (v: number) => {
    previewSourceRef.current = 'phoneme';
    const clean = Math.round(Math.max(-0.65, Math.min(0.55, v)) * 100) / 100;
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                mouthSize: clean,
              },
            }
          : p
      )
    );
  };

  const startSculptFromAuto = () => {
    if (!rigReport) return;
    previewSourceRef.current = 'phoneme';
    const seeded = seedDirectMorphsFromAutoShape(selShape, rigReport.matchedMouthChannels, mouthIntensity);
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                useDirectMorphs: true,
                morphOverrides: seeded.morphOverrides,
                jawBoneAmount: seeded.jawBoneAmount,
              },
            }
          : p
      )
    );
    setLibMsg(`Copied current "${activePhoneme?.label}" pose into direct sliders — refine freely!`);
    window.setTimeout(() => setLibMsg(''), 2800);
  };

  const zeroDirectSculpt = () => {
    previewSourceRef.current = 'phoneme';
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                useDirectMorphs: true,
                morphOverrides: {},
                jawBoneAmount: 0,
                upperMouthCurve: 0,
                upperTeethCurve: 0,
                lowerTeethCurve: 0,
                mouthSize: 0,
                upperTeeth: 0,
                upperTeethDepth: 0,
                upperTeethThickness: 0,
                lowerTeeth: 0,
                lowerTeethDepth: 0,
                lowerTeethThickness: 0,
              },
            }
          : p
      )
    );
  };

  const switchVisemeBackToAuto = () => {
    previewSourceRef.current = 'phoneme';
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                useDirectMorphs: false,
                morphOverrides: undefined,
                jawBoneAmount: undefined,
              },
            }
          : p
      )
    );
  };

  const resetPhoneme = () => {
    previewSourceRef.current = 'phoneme';
    const factory = PHONEME_LIBRARY.find((p) => p.id === activePhonemeId);
    setLibrary((lib) =>
      lib.map((p) => (p.id === activePhonemeId ? { ...p, shape: factory ? { ...factory.shape } : { ...NEUTRAL_MOUTH } } : p))
    );
  };

  const commitSaveAsCustom = () => {
    const name = customNameDraft.trim();
    if (!name) return;
    const id = makeId('cp');
    setLibrary((lib) => [
      ...lib,
      {
        id,
        label: name,
        sounds: 'custom',
        shape: {
          ...selShape,
          morphOverrides: selShape.morphOverrides ? { ...selShape.morphOverrides } : undefined,
        },
        custom: true,
      },
    ]);
    setActivePhonemeId(id);
    if (selWord && selChip) assignPhoneme(id);
    setCustomNameOpen(false);
    setCustomNameDraft('');
    setLibMsg(`Added custom shape "${name}"`);
    window.setTimeout(() => setLibMsg(''), 2500);
  };

  const deleteCustom = () => {
    if (!activePhoneme?.custom) return;
    setLibrary((lib) => lib.filter((p) => p.id !== activePhonemeId));
    setActivePhonemeId('rest');
  };

  const saveDefault = () => {
    saveLibraryAsDefault(library, actor?.id, actor?.label);
    saveCharacterMouthIntensity(mouthIntensity, actor?.id, actor?.label);
    setLibMsg(
      actor?.label
        ? `Saved default visemes for ${actor.label} (re-attaches automatically on re-import!)`
        : 'Saved as your default shapes'
    );
    window.setTimeout(() => setLibMsg(''), 3200);
  };

  const exportVisemeProfile = () => {
    const safeName = (actor?.label || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const payload = JSON.stringify({ character: actor?.label, mouthIntensity, library }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}-visemes.json`;
    a.click();
    URL.revokeObjectURL(url);
    setLibMsg(`Exported ${safeName}-visemes.json`);
    window.setTimeout(() => setLibMsg(''), 2500);
  };

  const importVisemeProfile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { mouthIntensity?: number; library?: Phoneme[] } | Phoneme[];
      const importedLib = Array.isArray(parsed) ? parsed : parsed.library;
      if (!Array.isArray(importedLib) || importedLib.length === 0) throw new Error('Invalid file');
      const merged: Phoneme[] = PHONEME_LIBRARY.map((p) => {
        const hit = importedLib.find((s) => s.id === p.id);
        return {
          ...p,
          shape: hit
            ? {
                ...NEUTRAL_MOUTH,
                ...hit.shape,
                morphOverrides: hit.shape?.morphOverrides ? { ...hit.shape.morphOverrides } : undefined,
              }
            : { ...p.shape },
        };
      });
      importedLib
        .filter((s) => s.custom)
        .forEach((s) =>
          merged.push({
            id: s.id,
            label: s.label,
            sounds: s.sounds,
            shape: {
              ...NEUTRAL_MOUTH,
              ...s.shape,
              morphOverrides: s.shape?.morphOverrides ? { ...s.shape.morphOverrides } : undefined,
            },
            custom: true,
          })
        );
      setLibrary(merged);
      if (!Array.isArray(parsed) && typeof parsed.mouthIntensity === 'number') {
        setMouthIntensity(parsed.mouthIntensity);
      }
      saveLibraryAsDefault(merged, actor?.id, actor?.label);
      setLibMsg(`Loaded visemes from ${file.name}`);
      window.setTimeout(() => setLibMsg(''), 3000);
    } catch {
      setLibMsg('Could not read viseme JSON file.');
      window.setTimeout(() => setLibMsg(''), 2800);
    }
  };

  const applyMood = (id: string) => {
    const m = MOOD_PRESETS.find((p) => p.id === id);
    if (!m) return;
    setMood(id);
    setFace({ ...m.face });
    setHead((h) => ({ ...h, ...m.head }));
  };

  const addKey = () =>
    setKeys((ks) =>
      [...ks.filter((k) => Math.abs(k.t - time) > 0.05), { id: makeId('k'), t: time, face: { ...face }, head: { ...head } }].sort(
        (a, b) => a.t - b.t
      )
    );

  const executeReRecord = () => {
    setConfirmReRecord(false);
    setPlaying(false);
    setWords([]);
    setSelWordId(null);
    setSelChipId(null);
    setMultiSel([]);
    void toggleRecord();
  };

  const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  const panel = 'flex w-64 shrink-0 flex-col gap-3 overflow-y-auto rounded-2xl bg-[#16302a] p-3 text-[#f3ead3] border border-[#2d584b]';
  const btn =
    'inline-flex items-center gap-1.5 rounded-xl bg-[#16302a] border border-[#2d584b] px-3 py-1.5 text-xs font-bold text-[#f3ead3] hover:ring-2 hover:ring-[#f2b84b] focus-visible:outline-2 focus-visible:outline-[#f2b84b] disabled:opacity-45 disabled:pointer-events-none';

  return (
    <div className="flex flex-1 min-h-0 flex-col gap-2 bg-[#0e1d18] p-3 text-[#f3ead3] overflow-hidden">
      {/* Top Voice Controls Strip */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <select
          aria-label="Character"
          value={actor?.id ?? ''}
          onChange={(e) => setActorId(e.target.value)}
          className="rounded-xl bg-[#16302a] border border-[#2d584b] px-3 py-1.5 text-xs font-bold text-[#f3ead3]"
        >
          {actors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <label className={`${btn} cursor-pointer`}>
          <Upload className="size-3.5" aria-hidden="true" />
          <span className="max-w-44 truncate">{audioName || 'Load voice-over'}</span>
          <input
            type="file"
            accept="audio/*"
            className="sr-only"
            onChange={(e) => e.target.files?.[0] && void loadAudio(e.target.files[0])}
          />
        </label>
        <input
          aria-label="Dialogue name"
          value={saveName}
          onChange={(e) => setSaveName(e.target.value)}
          placeholder="Dialogue name"
          className="w-40 rounded-xl bg-[#16302a] border border-[#2d584b] px-3 py-1.5 text-xs font-bold text-[#f3ead3] placeholder:text-[#f3ead3]/50"
        />
        <button type="button" className={btn} onClick={() => void saveToLibrary()}>
          Save to library
        </button>
        <select
          aria-label="Saved dialogue"
          value={savedId}
          onChange={(e) => e.target.value && void loadFromLibrary(e.target.value)}
          className="rounded-xl bg-[#16302a] border border-[#2d584b] px-3 py-1.5 text-xs font-bold text-[#f3ead3]"
        >
          <option value="">{savedClips.length ? 'Open saved dialogue' : 'No saved dialogue yet'}</option>
          {savedClips.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {savedId && (
          <button type="button" className={btn} onClick={() => void removeFromLibrary()}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete saved
          </button>
        )}
        {saveMsg && (
          <span role="status" className="text-xs font-bold text-[#f2b84b]">
            {saveMsg}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {asset && embeddedClipNames.length > 0 && (
            <button
              type="button"
              disabled={strippingAnims}
              onClick={() => void handleStripEmbeddedAnimations()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#3a2415] border border-[#f2b84b]/70 px-3 py-1.5 text-xs font-black text-[#ffd79a] hover:bg-[#4e301c] disabled:opacity-50"
              title={`Permanently remove ${embeddedClipNames.length} embedded iClone/FBX animation clip(s) from this GLB while keeping all meshes, textures, bones, and shape keys`}
            >
              <Scissors className="size-3.5" aria-hidden="true" />
              {strippingAnims
                ? 'Stripping...'
                : `Strip Animations (${embeddedClipNames.length})`}
            </button>
          )}
          <button
            type="button"
            className={`${btn} ${rigInspectorOpen ? '!bg-[#f2b84b] !text-[#0e1d18]' : ''}`}
            aria-pressed={rigInspectorOpen}
            onClick={() => setRigInspectorOpen((v) => !v)}
            title="Inspect this character's facial blendshapes, jaw/tongue bones, and lip-sync mode"
          >
            <ScanSearch className="size-3.5" aria-hidden="true" />
            Inspect Rig
          </button>
        </div>
        {audioUrl && (
          <audio
            ref={audioRef}
            src={audioUrl}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
            onEnded={() => setPlaying(false)}
          />
        )}
      </div>

      {/* Main 3-Column Stage: Left Phoneme Library | Center 3D Face Preview | Right Sliders & Mood */}
      <div className="flex min-h-0 flex-1 gap-2">
        <aside className={panel} aria-label="Phoneme library">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black tracking-tight">Mouth shapes</h3>
            <button
              type="button"
              onClick={() => setToolboxOpen((o) => !o)}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                toolboxOpen ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18] text-[#f3ead3]/85 hover:ring-1 hover:ring-[#f2b84b]'
              }`}
              title="Open floating phoneme toolbox over the timeline"
            >
              Popup
            </button>
          </div>
          <p className="text-xs text-[#f3ead3]/70">
            Click a shape to edit it on the right{selChip ? ' and assign it to the selected beat.' : '. Double-click to drop at the playhead.'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {library.map((p) => {
              const isCustomSculpted = Boolean(p.shape.useDirectMorphs);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickPhoneme(p.id)}
                  onDoubleClick={() => insertPhonemeAtPlayhead(p.id)}
                  title={`${p.sounds}${isCustomSculpted ? ' · Custom morph sculpt' : ''} (double-click to add at the playhead)`}
                  aria-pressed={activePhonemeId === p.id}
                  className={`relative flex flex-col items-center rounded-xl p-1.5 text-xs font-bold transition-shadow ${
                    activePhonemeId === p.id ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18] hover:ring-2 hover:ring-[#f2b84b]'
                  } ${selChip?.phoneme === p.id ? 'ring-2 ring-[#4fb59a]' : ''}`}
                >
                  {isCustomSculpted && (
                    <span
                      title="Custom character morph sculpt"
                      className={`absolute right-1.5 top-1.5 size-2 rounded-full ${
                        activePhonemeId === p.id ? 'bg-[#0e1d18]' : 'bg-[#4fb59a]'
                      }`}
                    />
                  )}
                  <MouthIcon shape={p.shape} />
                  <span>{p.label}</span>
                  <span className="text-[10px] font-normal opacity-70 truncate max-w-full">{p.sounds}</span>
                </button>
              );
            })}
          </div>
        </aside>

        <div className="relative min-w-0 flex-1 overflow-hidden rounded-2xl bg-[#0e1d18] border border-[#2d584b]">
          <RigPreviewStage
            asset={asset}
            actorTarget={actor?.target ?? null}
            project={store.currentProject}
            currentLevel={store.currentLevel}
            customAssets={store.customAssets}
            rigSettings={voiceRigSettings}
            boneNames={runtime?.boneNames ?? asset?.boneNames ?? []}
            previewSlot="idle"
            paused={false}
            showSkeleton={false}
            cameraPreset={cameraPreset}
            cameraResetNonce={cameraResetNonce}
            testOverride={null}
            highlightBoneName={null}
            poseMode={false}
            motionPlaying={false}
            workingBones={{}}
            ghostStartPose={null}
            actorArchetype={actor?.archetype}
            containerClassName="w-full h-full"
            onSelectPoseBone={() => {}}
            onGizmoRotateBone={() => {}}
            onPlayheadTick={() => {}}
            captureLivePoseRef={captureLivePoseRef}
            voiceFrameRef={frameRef}
            suppressEmbeddedClips
            holdBodyStill={holdBodyStill}
            onVoiceRigInspected={(report) => setRigReport(report)}
            onRuntimeReady={(info) => setRuntime({ boneNames: info.boneNames, rigSettings: info.rigSettings })}
          />
          {/* Rig & Blendshape Inspector Drawer */}
          {rigInspectorOpen && (
            <div
              role="dialog"
              aria-label="Voice Rig Inspector"
              className="absolute left-2.5 top-2.5 bottom-2.5 z-20 flex w-80 max-w-[calc(100%-1.25rem)] flex-col gap-2 overflow-hidden rounded-2xl border-2 border-[#f2b84b] bg-[#132924]/95 p-3 text-xs text-[#f3ead3] shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="truncate text-sm font-black text-[#f2b84b]">Rig Inspector: {actor?.label}</h4>
                  <p className="text-[11px] text-[#f3ead3]/75">
                    {!rigReport
                      ? 'Loading character rig...'
                      : rigReport.mode === 'characterMaker'
                      ? 'Character Maker Recessed Mouth'
                      : rigReport.mode === 'hybrid'
                      ? 'CC5 / ARKit Blendshapes + Jaw/Tongue Bones'
                      : rigReport.mode === 'blendshapes'
                      ? 'CC5 / ARKit / VRM Blendshapes'
                      : rigReport.mode === 'jawBone'
                      ? 'Jaw Bone Rig (no lip shape keys)'
                      : rigReport.mode === 'fallbackFlat'
                      ? 'Legacy Flat Mouth'
                      : 'No facial morphs or jaw bone detected'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRigInspectorOpen(false)}
                  aria-label="Close rig inspector"
                  className="rounded-lg bg-[#0e1d18] p-1 text-[#f3ead3] hover:ring-1 hover:ring-[#f2b84b]"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>

              {rigReport && (
                <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-xl bg-[#0e1d18] p-1.5">
                      <div className="text-sm font-black text-[#f2b84b] tabular-nums">{rigReport.totalMorphTargets}</div>
                      <div className="text-[10px] text-[#f3ead3]/70">Shape Keys</div>
                    </div>
                    <div className="rounded-xl bg-[#0e1d18] p-1.5">
                      <div className="text-sm font-black text-[#4fb59a] tabular-nums">
                        {Object.keys(rigReport.matchedMouthChannels).length}
                      </div>
                      <div className="text-[10px] text-[#f3ead3]/70">Mouth Links</div>
                    </div>
                    <div className="rounded-xl bg-[#0e1d18] p-1.5">
                      <div className="text-sm font-black text-[#f3ead3] tabular-nums">{rigReport.allBoneNames.length}</div>
                      <div className="text-[10px] text-[#f3ead3]/70">Bones</div>
                    </div>
                  </div>

                  {asset && embeddedClipNames.length > 0 && (
                    <div className="space-y-1.5 rounded-xl bg-[#3a2415] p-2 border border-[#f2b84b]/60">
                      <div className="text-[11px] font-black text-[#ffd79a]">
                        Embedded GLB Animations ({embeddedClipNames.length})
                      </div>
                      <div className="font-mono text-[10px] text-[#f3ead3]/80 break-words">
                        {embeddedClipNames.join(', ')}
                      </div>
                      <button
                        type="button"
                        disabled={strippingAnims}
                        onClick={() => void handleStripEmbeddedAnimations()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#f2b84b] px-2.5 py-1 text-[11px] font-black text-[#0e1d18] disabled:opacity-50"
                      >
                        <Scissors className="size-3" aria-hidden="true" />
                        {strippingAnims ? 'Stripping Animations...' : 'Strip Embedded Animations Permanently'}
                      </button>
                    </div>
                  )}

                  {rigReport.jawBoneName && rigReport.mode !== 'characterMaker' && (
                    <div className="space-y-1.5 rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                      <div className="text-[11px] font-black text-[#f2b84b]">
                        CC5 / External Jaw Controls
                        {rigReport.isCCBaseHybrid && (
                          <span className="ml-1.5 font-normal text-[#4fb59a]">(CC_Base Hybrid Auto-ON)</span>
                        )}
                      </div>
                      {rigReport.totalMorphTargets > 0 && (
                        <label className="flex items-center justify-between gap-2 text-[11px] font-semibold cursor-pointer">
                          <span>Drive jaw bone ({rigReport.jawBoneName})</span>
                          <input
                            type="checkbox"
                            checked={
                              forceDriveJawBone !== null
                                ? forceDriveJawBone
                                : rigReport.isCCBaseHybrid || !rigReport.matchedMouthChannels.open?.length
                            }
                            onChange={(e) => setForceDriveJawBone(e.target.checked)}
                            className="accent-[#f2b84b]"
                          />
                        </label>
                      )}
                      <label className="flex items-center justify-between gap-2 text-[11px] font-semibold cursor-pointer">
                        <span>Flip jaw open direction</span>
                        <input
                          type="checkbox"
                          checked={flipJawAxis}
                          onChange={(e) => setFlipJawAxis(e.target.checked)}
                          className="accent-[#f2b84b]"
                        />
                      </label>
                    </div>
                  )}

                  {rigReport.totalMorphTargets === 0 && rigReport.mode !== 'characterMaker' && (
                    <div className="rounded-xl bg-[#3a2415] p-2 text-[11px] text-[#ffd79a] border border-[#f2b84b]/40">
                      No Shape Keys found in this GLB. In Blender&apos;s glTF/GLB export, check <strong>Data &gt; Shape Keys</strong> (and avoid Apply Modifiers) to include CC5/ARKit lip blendshapes.
                    </div>
                  )}

                  <div className="rounded-xl bg-[#0e1d18] p-2 space-y-1">
                    <div className="text-[11px] font-black text-[#f2b84b]">Detected Facial Bones</div>
                    <div className="text-[11px] space-y-0.5 text-[#f3ead3]/85">
                      <div>Head: <span className="font-mono text-[#4fb59a]">{rigReport.headBoneName ?? '—'}</span></div>
                      <div>Jaw: <span className="font-mono text-[#4fb59a]">{rigReport.jawBoneName ?? '—'}</span></div>
                      <div>Eyes: <span className="font-mono text-[#4fb59a]">{rigReport.eyeBoneNames.join(', ') || '—'}</span></div>
                      <div>Tongue: <span className="font-mono text-[#4fb59a]">{rigReport.tongueBoneNames.join(', ') || '—'}</span></div>
                      <div>Teeth: <span className="font-mono text-[#4fb59a]">{rigReport.teethBoneNames.join(', ') || '—'}</span></div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0e1d18] p-2 space-y-1">
                    <div className="text-[11px] font-black text-[#f2b84b]">Matched Lip-Sync Channels</div>
                    {Object.keys(rigReport.matchedMouthChannels).length === 0 ? (
                      <div className="text-[11px] text-[#f3ead3]/60">None matched (using jaw bone if detected).</div>
                    ) : (
                      <div className="space-y-0.5 text-[11px]">
                        {Object.entries(rigReport.matchedMouthChannels).map(([ch, names]) => (
                          <div key={ch} className="leading-snug">
                            <span className="font-bold text-[#4fb59a]">{ch}:</span>{' '}
                            <span className="font-mono text-[10px] text-[#f3ead3]/85">{names.join(', ')}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {Object.keys(rigReport.matchedFaceChannels).length > 0 && (
                    <div className="rounded-xl bg-[#0e1d18] p-2 space-y-1">
                      <div className="text-[11px] font-black text-[#f2b84b]">Matched Eye &amp; Brow Mood Channels</div>
                      <div className="space-y-0.5 text-[11px]">
                        {Object.entries(rigReport.matchedFaceChannels).map(([ch, names]) => (
                          <div key={ch} className="leading-snug">
                            <span className="font-bold text-[#4fb59a]">{ch}:</span>{' '}
                            <span className="font-mono text-[10px] text-[#f3ead3]/85">{names.join(', ')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {rigReport.allMorphNames.length > 0 && (
                    <details className="rounded-xl bg-[#0e1d18] p-2">
                      <summary className="cursor-pointer text-[11px] font-black text-[#f2b84b]">
                        All Shape Keys ({rigReport.allMorphNames.length})
                      </summary>
                      <div className="mt-1.5 max-h-32 overflow-y-auto font-mono text-[10px] leading-relaxed text-[#f3ead3]/75 break-words">
                        {rigReport.allMorphNames.join(', ')}
                      </div>
                    </details>
                  )}

                  {rigReport.allBoneNames.length > 0 && (
                    <details className="rounded-xl bg-[#0e1d18] p-2">
                      <summary className="cursor-pointer text-[11px] font-black text-[#f2b84b]">
                        All Bones ({rigReport.allBoneNames.length})
                      </summary>
                      <div className="mt-1.5 max-h-32 overflow-y-auto font-mono text-[10px] leading-relaxed text-[#f3ead3]/75 break-words">
                        {rigReport.allBoneNames.join(', ')}
                      </div>
                    </details>
                  )}

                  {rigReport.materials.length > 0 && (
                    <details className="rounded-xl bg-[#0e1d18] p-2">
                      <summary className="cursor-pointer text-[11px] font-black text-[#f2b84b]">
                        Materials ({rigReport.materials.length})
                      </summary>
                      <div className="mt-1.5 max-h-36 space-y-1 overflow-y-auto font-mono text-[10px] leading-snug text-[#f3ead3]/80">
                        {rigReport.materials.map((m, idx) => (
                          <div key={`${m.meshName}-${m.name}-${idx}`} className="flex items-center justify-between gap-2 border-b border-[#2d584b]/40 pb-0.5 last:border-b-0">
                            <span className="truncate text-[#f3ead3]" title={`${m.meshName} / ${m.name}`}>
                              {m.name || m.meshName}
                            </span>
                            <span className="shrink-0 text-[#4fb59a]">
                              {m.transparent ? 'alpha' : 'solid'} · r{m.roughness.toFixed(2)} · m{m.metalness.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={!rigReport}
                onClick={() => {
                  if (!rigReport) return;
                  const summary = JSON.stringify(
                    {
                      actor: actor?.label,
                      mode: rigReport.mode,
                      isCCBaseHybrid: rigReport.isCCBaseHybrid,
                      headBone: rigReport.headBoneName,
                      jawBone: rigReport.jawBoneName,
                      eyeBones: rigReport.eyeBoneNames,
                      tongueBones: rigReport.tongueBoneNames,
                      teethBones: rigReport.teethBoneNames,
                      matchedMouthChannels: rigReport.matchedMouthChannels,
                      matchedFaceChannels: rigReport.matchedFaceChannels,
                      meshesWithMorphs: rigReport.meshesWithMorphs,
                      materials: rigReport.materials,
                      allMorphNames: rigReport.allMorphNames,
                      allBoneNames: rigReport.allBoneNames,
                    },
                    null,
                    2
                  );
                  void navigator.clipboard?.writeText(summary).then(() => {
                    setCopiedReport(true);
                    window.setTimeout(() => setCopiedReport(false), 2000);
                  });
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#f2b84b] px-3 py-1.5 text-xs font-black text-[#0e1d18] disabled:opacity-45"
              >
                {copiedReport ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                {copiedReport ? 'Copied Rig Report!' : 'Copy Rig Report'}
              </button>
            </div>
          )}
          {/* Compact camera view toggle overlay */}
          <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-xl bg-[#0e1d18]/85 p-1 border border-[#2d584b]">
            <button
              type="button"
              onClick={() => {
                setCameraPreset('head');
                setCameraResetNonce((n) => n + 1);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                cameraPreset === 'head' ? 'bg-[#f2b84b] text-[#0e1d18]' : 'text-[#f3ead3] hover:bg-[#16302a]'
              }`}
              title="Frame face and mouth close-up"
            >
              <Camera className="size-3" aria-hidden="true" />
              Face
            </button>
            <button
              type="button"
              onClick={() => {
                setCameraPreset('threeQuarter');
                setCameraResetNonce((n) => n + 1);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                cameraPreset === 'threeQuarter' ? 'bg-[#f2b84b] text-[#0e1d18]' : 'text-[#f3ead3] hover:bg-[#16302a]'
              }`}
              title="Frame full character"
            >
              Full
            </button>
            <button
              type="button"
              onClick={() => setHoldBodyStill((s) => !s)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
                holdBodyStill ? 'bg-[#4fb59a] text-[#0e1d18]' : 'text-[#f3ead3] hover:bg-[#16302a]'
              }`}
              title={
                holdBodyStill
                  ? 'Body is held still (only Voice mouth, blinks, eyebrows, and head move). Click to enable idle body movement.'
                  : 'Body is in calm idle motion. Click to freeze body completely still.'
              }
            >
              {holdBodyStill ? 'Still' : 'Idle'}
            </button>
            <button
              type="button"
              onClick={() => setCameraResetNonce((n) => n + 1)}
              className="inline-flex items-center justify-center rounded-lg p-1 text-[#f3ead3] hover:bg-[#16302a]"
              title="Recenter camera"
              aria-label="Recenter camera"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
            </button>
          </div>
          {!audioUrl && (
            <p className="pointer-events-none absolute inset-x-0 bottom-8 text-center text-xs font-bold text-[#f3ead3]/85">
              Load or record a voice-over below — or click any mouth shape to test live.
            </p>
          )}
        </div>

        <aside className={panel} aria-label="Face and head controls">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black tracking-tight truncate">Shape: {activePhoneme?.label}</h3>
            {selShape.useDirectMorphs && (
              <span className="shrink-0 rounded-md bg-[#4fb59a]/20 px-1.5 py-0.5 text-[10px] font-black text-[#4fb59a] border border-[#4fb59a]/40">
                Sculpted
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={btn} onClick={resetPhoneme}>
              Reset
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => {
                setCustomNameDraft(`${activePhoneme?.label ?? 'Shape'} custom`);
                setCustomNameOpen((v) => !v);
              }}
            >
              Save as custom
            </button>
            <button
              type="button"
              className={`${btn} !bg-[#f2b84b] !text-[#0e1d18] !border-[#f2b84b]`}
              onClick={saveDefault}
              title="Saves all viseme shapes as the default for this character"
            >
              {isExternalActor && actor?.label ? `Save for ${actor.label}` : 'Save as default'}
            </button>
            {activePhoneme?.custom && (
              <button type="button" className={btn} onClick={deleteCustom}>
                Remove
              </button>
            )}
          </div>
          {isExternalActor && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={exportVisemeProfile}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
                title="Download this character's sculpted viseme set as JSON"
              >
                <Download className="size-3" aria-hidden="true" />
                Export visemes
              </button>
              <button
                type="button"
                onClick={() => visemeImportRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
                title="Load a saved viseme JSON profile onto this character"
              >
                <Upload className="size-3" aria-hidden="true" />
                Import visemes
              </button>
              <input
                ref={visemeImportRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importVisemeProfile(f);
                  e.target.value = '';
                }}
              />
            </div>
          )}
          {customNameOpen && (
            <div className="flex flex-col gap-1.5 rounded-xl bg-[#0e1d18] p-2 border border-[#f2b84b]/60">
              <label className="text-[11px] font-bold text-[#f2b84b]">Name this mouth shape</label>
              <input
                value={customNameDraft}
                onChange={(e) => setCustomNameDraft(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && commitSaveAsCustom()}
                placeholder="My shape"
                autoFocus
                className="rounded-lg bg-[#16302a] px-2 py-1 text-xs font-bold text-[#f3ead3] border border-[#2d584b]"
              />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={commitSaveAsCustom}
                  className="flex-1 rounded-lg bg-[#f2b84b] px-2 py-1 text-xs font-black text-[#0e1d18]"
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={() => setCustomNameOpen(false)}
                  className="rounded-lg bg-[#16302a] px-2 py-1 text-xs font-bold text-[#f3ead3]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {libMsg && (
            <p role="status" className="text-xs font-bold text-[#f2b84b]">
              {libMsg}
            </p>
          )}

          {hasExternalMorphs && (
            <div className="flex flex-col gap-2 rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#16302a] p-0.5">
                <button
                  type="button"
                  onClick={() => setSculptTab('character')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-black transition-colors ${
                    sculptTab === 'character'
                      ? 'bg-[#f2b84b] text-[#0e1d18]'
                      : 'text-[#f3ead3]/80 hover:text-[#f3ead3]'
                  }`}
                >
                  <SlidersHorizontal className="size-3" aria-hidden="true" />
                  Character Morphs
                </button>
                <button
                  type="button"
                  onClick={() => setSculptTab('simple')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-black transition-colors ${
                    sculptTab === 'simple'
                      ? 'bg-[#f2b84b] text-[#0e1d18]'
                      : 'text-[#f3ead3]/80 hover:text-[#f3ead3]'
                  }`}
                >
                  Simple Sliders
                </button>
              </div>

              {!selShape.useDirectMorphs && (
                <label className="block">
                  <div className="flex justify-between text-[11px] font-bold text-[#f3ead3]/85">
                    <span>Auto-preset strength</span>
                    <span className="tabular-nums text-[#f2b84b]">{Math.round(mouthIntensity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1.4}
                    step={0.05}
                    value={mouthIntensity}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setMouthIntensity(next);
                      saveCharacterMouthIntensity(next, actor?.id, actor?.label);
                    }}
                    className="w-full accent-[#f2b84b]"
                  />
                </label>
              )}
            </div>
          )}

          {hasExternalMorphs && sculptTab === 'character' ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {!selShape.useDirectMorphs ? (
                  <button
                    type="button"
                    onClick={startSculptFromAuto}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#4fb59a] px-2 py-1 text-[11px] font-black text-[#0e1d18]"
                    title="Copy the current auto-mapped mouth into editable direct morph sliders"
                  >
                    <Wand2 className="size-3" aria-hidden="true" />
                    Copy current pose
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={switchVisemeBackToAuto}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
                    title="Return this viseme to auto-mapped preset mode"
                  >
                    Use auto
                  </button>
                )}
                <button
                  type="button"
                  onClick={zeroDirectSculpt}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
                  title="Zero every mouth morph and jaw angle to sculpt from neutral"
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  Zero all
                </button>
                <button
                  type="button"
                  onClick={() => setLinkSymmetry((v) => !v)}
                  aria-pressed={linkSymmetry}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold border ${
                    linkSymmetry
                      ? 'bg-[#22473e] border-[#4fb59a] text-[#4fb59a]'
                      : 'bg-[#0e1d18] border-[#2d584b] text-[#f3ead3]/75'
                  }`}
                  title={
                    linkSymmetry
                      ? 'Left & Right morph pairs move together. Click to sculpt asymmetric shapes.'
                      : 'Left & Right morphs are unlocked independently.'
                  }
                >
                  {linkSymmetry ? <Link2 className="size-3" aria-hidden="true" /> : <Unlink2 className="size-3" aria-hidden="true" />}
                  L/R
                </button>
              </div>

              <div className="rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                <label className="block" title="Shrinks or enlarges the whole mouth shape around its center while keeping its current pose">
                  <div className="flex justify-between text-xs font-black text-[#f2b84b]">
                    <span>Mouth size</span>
                    <span className="tabular-nums">{Math.round((1 + (selShape.mouthSize ?? 0)) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={-0.65}
                    max={0.55}
                    step={0.01}
                    value={selShape.mouthSize ?? 0}
                    onChange={(e) => setMouthSizeSlider(Number(e.target.value))}
                    className="w-full accent-[#f2b84b]"
                  />
                  <div className="flex justify-between text-[10px] text-[#f3ead3]/55">
                    <span>Smaller</span>
                    <span>Larger</span>
                  </div>
                </label>
              </div>

              {rigReport?.jawBoneName && (
                <div className="rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                  <label className="block">
                    <div className="flex justify-between text-xs font-black text-[#f2b84b]">
                      <span>Jaw bone ({rigReport.jawBoneName})</span>
                      <span className="tabular-nums">{(selShape.jawBoneAmount ?? 0).toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.25}
                      step={0.01}
                      value={selShape.jawBoneAmount ?? 0}
                      onChange={(e) => setDirectJawAmount(Number(e.target.value))}
                      className="w-full accent-[#f2b84b]"
                    />
                  </label>
                </div>
              )}

              {rigReport && rigReport.teethBoneNames.length > 0 && (
                <div className="flex flex-col gap-1.5 rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                  <div className="flex items-center justify-between text-xs font-black text-[#f2b84b]">
                    <span>Teeth bones</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTeethBoneSlider('upperTeeth', 0);
                        setTeethBoneSlider('upperTeethThickness', 0);
                        setTeethBoneSlider('upperTeethDepth', 0);
                        setTeethBoneSlider('lowerTeeth', 0);
                        setTeethBoneSlider('lowerTeethThickness', 0);
                        setTeethBoneSlider('lowerTeethDepth', 0);
                      }}
                      className="text-[10px] font-bold text-[#f3ead3]/70 hover:text-[#f2b84b]"
                    >
                      Reset teeth
                    </button>
                  </div>
                  <div className="space-y-1">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#4fb59a]">Top teeth</div>
                    <label className="block">
                      <div className="flex justify-between text-[11px] font-bold text-[#f3ead3]">
                        <span>Up / Down</span>
                        <span className="tabular-nums text-[#f2b84b]">{(selShape.upperTeeth ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={selShape.upperTeeth ?? 0}
                        onChange={(e) => setTeethBoneSlider('upperTeeth', Number(e.target.value))}
                        className="w-full accent-[#f2b84b]"
                      />
                      <div className="flex justify-between text-[10px] text-[#f3ead3]/55">
                        <span>Up</span>
                        <span>Down</span>
                      </div>
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[11px] font-bold text-[#f3ead3]">
                        <span>Height</span>
                        <span className="tabular-nums text-[#f2b84b]">{(selShape.upperTeethThickness ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={selShape.upperTeethThickness ?? 0}
                        onChange={(e) => setTeethBoneSlider('upperTeethThickness', Number(e.target.value))}
                        className="w-full accent-[#f2b84b]"
                      />
                      <div className="flex justify-between text-[10px] text-[#f3ead3]/55">
                        <span>Short</span>
                        <span>Tall</span>
                      </div>
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[11px] font-bold text-[#f3ead3]">
                        <span>Back / Forward</span>
                        <span className="tabular-nums text-[#f2b84b]">{(selShape.upperTeethDepth ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={selShape.upperTeethDepth ?? 0}
                        onChange={(e) => setTeethBoneSlider('upperTeethDepth', Number(e.target.value))}
                        className="w-full accent-[#f2b84b]"
                      />
                      <div className="flex justify-between text-[10px] text-[#f3ead3]/55">
                        <span>Back</span>
                        <span>Forward</span>
                      </div>
                    </label>
                  </div>
                  <div className="space-y-1 border-t border-[#2d584b]/60 pt-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#4fb59a]">Bottom teeth</div>
                    <label className="block">
                      <div className="flex justify-between text-[11px] font-bold text-[#f3ead3]">
                        <span>Down / Up</span>
                        <span className="tabular-nums text-[#f2b84b]">{(selShape.lowerTeeth ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={selShape.lowerTeeth ?? 0}
                        onChange={(e) => setTeethBoneSlider('lowerTeeth', Number(e.target.value))}
                        className="w-full accent-[#f2b84b]"
                      />
                      <div className="flex justify-between text-[10px] text-[#f3ead3]/55">
                        <span>Down</span>
                        <span>Up</span>
                      </div>
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[11px] font-bold text-[#f3ead3]">
                        <span>Height</span>
                        <span className="tabular-nums text-[#f2b84b]">{(selShape.lowerTeethThickness ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={selShape.lowerTeethThickness ?? 0}
                        onChange={(e) => setTeethBoneSlider('lowerTeethThickness', Number(e.target.value))}
                        className="w-full accent-[#f2b84b]"
                      />
                      <div className="flex justify-between text-[10px] text-[#f3ead3]/55">
                        <span>Short</span>
                        <span>Tall</span>
                      </div>
                    </label>
                    <label className="block">
                      <div className="flex justify-between text-[11px] font-bold text-[#f3ead3]">
                        <span>Back / Forward</span>
                        <span className="tabular-nums text-[#f2b84b]">{(selShape.lowerTeethDepth ?? 0).toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={-1}
                        max={1}
                        step={0.01}
                        value={selShape.lowerTeethDepth ?? 0}
                        onChange={(e) => setTeethBoneSlider('lowerTeethDepth', Number(e.target.value))}
                        className="w-full accent-[#f2b84b]"
                      />
                      <div className="flex justify-between text-[10px] text-[#f3ead3]/55">
                        <span>Back</span>
                        <span>Forward</span>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-[#f3ead3]/50" aria-hidden="true" />
                <input
                  value={morphSearch}
                  onChange={(e) => setMorphSearch(e.target.value)}
                  placeholder="Filter shape keys (lip, jaw, funnel, V_...)"
                  aria-label="Filter character shape keys"
                  className="w-full rounded-lg bg-[#0e1d18] border border-[#2d584b] pl-7 pr-6 py-1 text-xs font-semibold text-[#f3ead3] placeholder:text-[#f3ead3]/45"
                />
                {morphSearch && (
                  <button
                    type="button"
                    onClick={() => setMorphSearch('')}
                    aria-label="Clear filter"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#f3ead3]/60 hover:text-[#f3ead3]"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              {(() => {
                const overrides = selShape.morphOverrides ?? {};
                const activeCount = directMorphSliders.filter((item) =>
                  item.keys.some((k) => (overrides[k] ?? 0) > 0.005)
                ).length;
                const tabs: { id: MorphFilterTab; label: string }[] = [
                  { id: 'mouth', label: 'All Mouth' },
                  { id: 'lips', label: 'Lips' },
                  { id: 'jaw', label: 'Jaw' },
                  { id: 'viseme', label: 'Visemes' },
                  { id: 'tongueTeeth', label: 'Tongue/Teeth' },
                  { id: 'active', label: `Active (${activeCount})` },
                  { id: 'all', label: 'All Keys' },
                ];
                const q = morphSearch.trim().toLowerCase();
                const visible = directMorphSliders.filter((item) => {
                  const val = Math.max(...item.keys.map((k) => overrides[k] ?? 0));
                  if (q) {
                    const hitLabel = item.label.toLowerCase().includes(q);
                    const hitRaw = item.keys.some((k) => k.toLowerCase().includes(q));
                    if (!hitLabel && !hitRaw) return false;
                  }
                  if (morphFilter === 'all') return true;
                  if (morphFilter === 'active') return val > 0.005;
                  if (morphFilter === 'mouth') return item.category !== 'other';
                  return item.category === morphFilter;
                });

                return (
                  <>
                    <div className="flex flex-wrap gap-1">
                      {tabs.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setMorphFilter(t.id)}
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            morphFilter === t.id
                              ? 'bg-[#f2b84b] text-[#0e1d18]'
                              : 'bg-[#0e1d18] text-[#f3ead3]/80 hover:text-[#f3ead3]'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex max-h-80 flex-col gap-1.5 overflow-y-auto rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                      {visible.length === 0 ? (
                        <p className="py-3 text-center text-[11px] text-[#f3ead3]/60">
                          {morphFilter === 'active'
                            ? 'No active morphs yet — switch to All Mouth or click Copy current pose.'
                            : 'No matching shape keys.'}
                        </p>
                      ) : (
                        visible.map((item) => {
                          const val = Math.max(...item.keys.map((k) => overrides[k] ?? 0));
                          return (
                            <label key={item.id} className="block" title={item.keys.join(' + ')}>
                              <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-[#f3ead3]">
                                <span className="truncate">
                                  {item.label}
                                  {item.isPaired && (
                                    <span className="ml-1 text-[9px] font-normal text-[#4fb59a]">L+R</span>
                                  )}
                                </span>
                                <span className={`shrink-0 tabular-nums ${val > 0.005 ? 'text-[#f2b84b]' : 'text-[#f3ead3]/45'}`}>
                                  {val.toFixed(2)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={1.25}
                                step={0.01}
                                value={val}
                                onChange={(e) => setDirectMorphKeys(item.keys, Number(e.target.value))}
                                className="w-full accent-[#f2b84b]"
                              />
                            </label>
                          );
                        })
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          ) : (
            (['Lips and jaw', 'Teeth', 'Tongue'] as const).map((g) => (
              <div key={g} className="flex flex-col gap-2">
                <h4 className="mt-1 text-xs font-black uppercase tracking-wider text-[#f2b84b]">{g}</h4>
                {MOUTH_SHAPE_KEYS.filter((k) => k.group === g).map((k) => (
                  <Slider
                    key={k.key}
                    label={k.label}
                    hint={k.hint}
                    min={k.min}
                    max={k.max}
                    lo={k.lo}
                    hi={k.hi}
                    value={(selShape[k.key] as number | undefined) ?? 0}
                    onChange={(v) => setLibShape(k.key, v)}
                  />
                ))}
              </div>
            ))
          )}

          <h3 className="mt-2 text-sm font-black tracking-tight">Mood</h3>
          <div className="flex flex-wrap gap-1.5">
            {MOOD_PRESETS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mood === m.id}
                onClick={() => applyMood(m.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                  mood === m.id ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18] hover:ring-2 hover:ring-[#f2b84b]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0e1d18] px-2.5 py-1.5 border border-[#2d584b]">
            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={autoBlink}
                onChange={(e) => setAutoBlink(e.target.checked)}
                className="accent-[#f2b84b]"
              />
              <span>Auto-blink</span>
            </label>
            <button
              type="button"
              onClick={() => {
                manualBlinkStartRef.current = performance.now();
              }}
              className="rounded-lg bg-[#16302a] px-2 py-0.5 text-[11px] font-bold text-[#f3ead3] hover:ring-1 hover:ring-[#f2b84b]"
            >
              Blink now
            </button>
          </div>
          {FACE_SLIDERS.map((s) => (
            <Slider
              key={s.key}
              label={s.label}
              min={s.min}
              max={s.max}
              lo={s.lo}
              hi={s.hi}
              value={face[s.key]}
              onChange={(v) => setFace((f) => ({ ...f, [s.key]: v }))}
            />
          ))}

          <h3 className="mt-2 text-sm font-black tracking-tight">Head movement</h3>
          {HEAD_SLIDERS.map((s) => (
            <Slider
              key={s.key}
              label={s.label}
              min={s.min}
              max={s.max}
              lo={s.lo}
              hi={s.hi}
              value={head[s.key]}
              onChange={(v) => setHead((h) => ({ ...h, [s.key]: v }))}
            />
          ))}
          <button type="button" className={btn} onClick={addKey}>
            <Plus className="size-3.5" aria-hidden="true" />
            Set mood and head here
          </button>
        </aside>
      </div>

      {/* Bottom Dialogue & Lip-Sync Timeline with Floating Phoneme Toolbox Popup */}
      <section className="relative shrink-0 rounded-2xl bg-[#16302a] p-2.5 border border-[#2d584b]" aria-label="Dialogue timeline">
        {/* Floating Popup Phoneme Toolbox */}
        {toolboxOpen && (
          <div
            role="dialog"
            aria-label="Phoneme toolbox"
            className="absolute bottom-full left-3 z-30 mb-2 w-[26rem] max-w-[calc(100vw-2rem)] rounded-2xl border-2 border-[#f2b84b] bg-[#132924] p-3 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-black text-[#f2b84b]">
                  Phoneme Toolbox
                  {selWord && selChip ? ` — "${selWord.text}"` : ''}
                </h4>
                <p className="text-[11px] text-[#f3ead3]/75">
                  {selChip
                    ? 'Click a mouth shape to assign to the selected beat, or double-click to insert at playhead.'
                    : 'Click to preview or double-click any shape to insert at the playhead.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setToolboxOpen(false)}
                aria-label="Close phoneme toolbox"
                className="rounded-lg bg-[#0e1d18] p-1 text-[#f3ead3] hover:ring-1 hover:ring-[#f2b84b]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto pr-0.5">
              {library.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickPhoneme(p.id)}
                  onDoubleClick={() => insertPhonemeAtPlayhead(p.id)}
                  title={`${p.sounds} (double-click to insert at playhead)`}
                  className={`flex flex-col items-center rounded-xl p-1 text-[11px] font-bold ${
                    selChip?.phoneme === p.id
                      ? 'bg-[#f2b84b] text-[#0e1d18]'
                      : activePhonemeId === p.id
                      ? 'bg-[#22473e] ring-2 ring-[#4fb59a]'
                      : 'bg-[#0e1d18] hover:ring-2 hover:ring-[#f2b84b]'
                  }`}
                >
                  <MouthIcon shape={p.shape} />
                  <span className="truncate max-w-full">{p.label}</span>
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#2d584b] pt-2">
              {selWord && selChip ? (
                <label className="flex items-center gap-2 text-xs font-bold">
                  Beat length
                  <input
                    type="range"
                    min={0.3}
                    max={4}
                    step={0.1}
                    value={selChip.weight ?? 1}
                    onChange={(e) =>
                      updateWord(selWord.id, {
                        chips: selWord.chips.map((c) => (c.id === selChip.id ? { ...c, weight: Number(e.target.value) } : c)),
                      })
                    }
                    className="w-24 accent-[#f2b84b]"
                  />
                  <span className="tabular-nums text-[#f2b84b]">{(selChip.weight ?? 1).toFixed(1)}x</span>
                </label>
              ) : (
                <span className="text-[11px] text-[#f3ead3]/65">Select a beat on the timeline to adjust length</span>
              )}
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg bg-[#f2b84b] px-2.5 py-1 text-xs font-black text-[#0e1d18]"
                onClick={() => insertPhonemeAtPlayhead(activePhonemeId)}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Drop at playhead
              </button>
            </div>
          </div>
        )}

        {/* Row 1: Transport & Selection Toolbar */}
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`${btn} ${recording ? '!bg-[#b3261e] !border-[#ef5350] text-white' : ''}`}
            aria-pressed={recording}
            onClick={() => void toggleRecord()}
          >
            {recording ? <Square className="size-3.5" aria-hidden="true" /> : <Mic className="size-3.5" aria-hidden="true" />}
            {recording ? 'Stop' : 'Record'}
          </button>
          {audioUrl && !recording && !confirmReRecord && (
            <button
              type="button"
              className={btn}
              onClick={() => {
                if (words.length > 0) setConfirmReRecord(true);
                else executeReRecord();
              }}
            >
              <Mic className="size-3.5" aria-hidden="true" />
              Re-record
            </button>
          )}
          {confirmReRecord && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#0e1d18] px-2.5 py-1 text-xs border border-[#f2b84b]">
              <span className="font-bold text-[#f2b84b]">Clear words &amp; re-record?</span>
              <button
                type="button"
                onClick={executeReRecord}
                className="rounded-lg bg-[#b3261e] px-2 py-0.5 font-black text-white"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmReRecord(false)}
                className="rounded-lg bg-[#16302a] px-2 py-0.5 font-bold text-[#f3ead3]"
              >
                Cancel
              </button>
            </div>
          )}
          <button
            type="button"
            className={btn}
            disabled={!audioUrl || recording}
            onClick={() => {
              previewSourceRef.current = 'timeline';
              setPlaying((p) => !p);
            }}
          >
            {playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <span className="tabular-nums text-xs font-bold text-[#f2b84b]">
            {fmt(time)} / {fmt(duration)}
          </span>
          {recError && (
            <span role="alert" className="text-xs font-bold text-[#f2b84b]">
              {recError}
            </span>
          )}
          <span className="mx-1 h-5 w-px bg-[#f3ead3]/20" aria-hidden="true" />
          <button
            type="button"
            className={`${btn} ${marqueeMode ? '!bg-[#f2b84b] !text-[#0e1d18]' : ''}`}
            aria-pressed={marqueeMode}
            onClick={() => setMarqueeMode((m) => !m)}
          >
            <BoxSelect className="size-3.5" aria-hidden="true" />
            Select
          </button>
          <button type="button" className={btn} disabled={!selectedIds.length} onClick={copySelected}>
            <Copy className="size-3.5" aria-hidden="true" />
            Copy
          </button>
          <button type="button" className={btn} disabled={!clip.length} onClick={pasteClip}>
            <ClipboardPaste className="size-3.5" aria-hidden="true" />
            Paste
          </button>
          <button type="button" className={btn} disabled={!selectedIds.length && !cutRange} onClick={deleteSelected}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete
          </button>
          <button
            type="button"
            className={`${btn} ${toolboxOpen ? '!bg-[#f2b84b] !text-[#0e1d18]' : ''}`}
            aria-pressed={toolboxOpen}
            onClick={() => setToolboxOpen((o) => !o)}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            Phoneme Toolbox
          </button>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" className={btn} aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(30, z / 1.4))}>
              <ZoomOut className="size-3.5" aria-hidden="true" />
            </button>
            <button type="button" className={btn} aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(900, z * 1.4))}>
              <ZoomIn className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Row 2: Script Auto-Timing & Selected Word/Chip Editor */}
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Mic className="size-4 text-[#f2b84b]" aria-hidden="true" />
          <input
            value={script}
            onChange={(e) => setScript(e.target.value)}
            placeholder="Type or paste dialogue script to auto-align lip-sync words"
            aria-label="Dialogue script"
            className="min-w-60 flex-1 rounded-xl bg-[#0e1d18] border border-[#2d584b] px-3 py-1.5 text-xs font-semibold text-[#f3ead3] placeholder:text-[#f3ead3]/45"
          />
          <button type="button" className={btn} disabled={!script.trim() && !env} onClick={autoTime}>
            <Wand2 className="size-3.5" aria-hidden="true" />
            Break into words
          </button>
          {selWord && (
            <>
              <input
                value={selWord.text}
                aria-label="Selected word"
                onChange={(e) => updateWord(selWord.id, { text: e.target.value })}
                className="w-28 rounded-xl bg-[#0e1d18] border border-[#2d584b] px-2.5 py-1.5 text-xs font-bold text-[#f3ead3]"
              />
              <button
                type="button"
                className={btn}
                onClick={() => updateWord(selWord.id, { chips: chipsForWord(selWord.text) })}
              >
                Re-guess shapes
              </button>
              {selWord.chips.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === selChip?.id}
                  onClick={() => {
                    previewSourceRef.current = 'phoneme';
                    setSelChipId(c.id);
                    setActivePhonemeId(c.phoneme);
                  }}
                  onDoubleClick={() => {
                    previewSourceRef.current = 'phoneme';
                    setSelChipId(c.id);
                    setActivePhonemeId(c.phoneme);
                    setToolboxOpen(true);
                  }}
                  title="Click to select beat, double-click for Phoneme Toolbox"
                  className={`rounded-lg px-2 py-1 text-xs font-bold ${
                    c.id === selChip?.id ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18] hover:ring-1 hover:ring-[#f2b84b]'
                  }`}
                >
                  {i + 1}: {getPhoneme(c.phoneme, library).label}
                  {c.custom ? '*' : ''}
                </button>
              ))}
              {selChip && (
                <label className="flex items-center gap-1 text-xs font-bold">
                  Beat length
                  <input
                    type="range"
                    min={0.3}
                    max={4}
                    step={0.1}
                    value={selChip.weight ?? 1}
                    onChange={(e) =>
                      updateWord(selWord.id, {
                        chips: selWord.chips.map((c) => (c.id === selChip.id ? { ...c, weight: Number(e.target.value) } : c)),
                      })
                    }
                    className="w-20 accent-[#f2b84b]"
                  />
                </label>
              )}
              <button
                type="button"
                className={btn}
                aria-label="Add a mouth shape to this word"
                onClick={() => updateWord(selWord.id, { chips: [...selWord.chips, { id: makeId('c'), phoneme: 'rest' }] })}
              >
                <Plus className="size-3.5" aria-hidden="true" />
              </button>
              {selWord.chips.length > 1 && selChip && (
                <button
                  type="button"
                  className={btn}
                  aria-label="Remove this mouth shape"
                  onClick={() => updateWord(selWord.id, { chips: selWord.chips.filter((c) => c.id !== selChip.id) })}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className={btn}
                onClick={() => {
                  setWords((ws) => ws.filter((w) => w.id !== selWord.id));
                  setSelWordId(null);
                }}
              >
                Delete word
              </button>
            </>
          )}
        </div>

        {/* Waveform, Draggable Word Blocks, Phoneme Chips, and Mood/Head Keyframe Track */}
        <div className="overflow-x-auto rounded-xl bg-[#0e1d18]">
          <div
            className={`relative select-none touch-none ${marqueeMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
            style={{ width: totalW, height: WAVE_H + WORD_H + 22 }}
            onPointerDown={(e) => {
              if (marqueeMode) {
                startMarquee(e);
                return;
              }
              setMultiSel([]);
              setCutRange(null);
              setMarquee(null);
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubbingRef.current = true;
              const r = e.currentTarget.getBoundingClientRect();
              scrubTo((e.clientX - r.left) / zoom);
            }}
            onPointerMove={(e) => {
              if (!scrubbingRef.current) return;
              const r = e.currentTarget.getBoundingClientRect();
              scrubTo((e.clientX - r.left) / zoom);
            }}
            onPointerUp={() => {
              scrubbingRef.current = false;
            }}
            onPointerCancel={() => {
              scrubbingRef.current = false;
            }}
          >
            {marquee && (
              <div
                className="pointer-events-none absolute inset-y-0 z-10 border border-[#f2b84b] bg-[#f2b84b]/20"
                style={{ left: Math.min(marquee.x0, marquee.x1), width: Math.abs(marquee.x1 - marquee.x0) }}
              />
            )}
            <canvas ref={waveRef} className="absolute left-0 top-0" style={{ width: totalW, height: WAVE_H }} />
            {words.map((w) => (
              <div
                key={w.id}
                role="button"
                tabIndex={0}
                aria-label={`Word ${w.text}`}
                onPointerDown={(e) => {
                  if (marqueeMode) return;
                  e.stopPropagation();
                  setSelWordId(w.id);
                  setSelChipId(null);
                  const keepGroup = !e.shiftKey && multiSel.length > 1 && multiSel.includes(w.id);
                  setMultiSel((m) =>
                    e.shiftKey ? (m.includes(w.id) ? m.filter((x) => x !== w.id) : [...m, w.id]) : keepGroup ? m : [w.id]
                  );
                  previewSourceRef.current = 'timeline';
                  seek(w.start);
                  if (!e.shiftKey) dragWords(e, keepGroup ? multiSel : [w.id]);
                }}
                onKeyDown={(e) => e.key === 'Enter' && setSelWordId(w.id)}
                className={`absolute overflow-hidden rounded-lg border text-xs font-black ${
                  w.id === selWordId || multiSel.includes(w.id)
                    ? 'border-[#f2b84b] bg-[#f2b84b] text-[#0e1d18]'
                    : 'border-[#4fb59a] bg-[#16302a]'
                }`}
                style={{ left: w.start * zoom, width: Math.max(8, (w.end - w.start) * zoom), top: WAVE_H + 2, height: WORD_H }}
              >
                <span
                  className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-black/30"
                  onPointerDown={(e) => dragEdge(e, w, 'start')}
                />
                <span className="absolute inset-x-2 top-0.5 truncate text-center">{w.text}</span>
                <span className="absolute inset-x-2 bottom-1 flex h-7 gap-px">
                  {w.chips.map((c) => (
                    <span
                      key={c.id}
                      role="button"
                      tabIndex={-1}
                      aria-label={`Mouth shape ${getPhoneme(c.phoneme, library).label}`}
                      title="Click to select, double-click or right-click to open Phoneme Toolbox"
                      onPointerDown={(e) => {
                        if (marqueeMode) return;
                        e.stopPropagation();
                        previewSourceRef.current = 'phoneme';
                        setSelWordId(w.id);
                        setSelChipId(c.id);
                        setMultiSel([w.id]);
                        setActivePhonemeId(c.phoneme);
                        seek(w.start);
                        dragWords(e, [w.id]);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setSelWordId(w.id);
                        setSelChipId(c.id);
                        setActivePhonemeId(c.phoneme);
                        setToolboxOpen(true);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelWordId(w.id);
                        setSelChipId(c.id);
                        setActivePhonemeId(c.phoneme);
                        setToolboxOpen(true);
                      }}
                      className={`flex min-w-0 items-center justify-center overflow-hidden rounded text-[10px] font-black ${
                        w.id === selWordId && c.id === selChip?.id ? 'bg-[#0e1d18] text-[#f2b84b]' : 'bg-black/25'
                      }`}
                      style={{ flex: `${c.weight ?? 1} 1 0` }}
                    >
                      {getPhoneme(c.phoneme, library).label.split(' ')[0]}
                    </span>
                  ))}
                </span>
                <span
                  className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-black/30"
                  onPointerDown={(e) => dragEdge(e, w, 'end')}
                />
              </div>
            ))}
            {keys.map((k) => (
              <button
                key={k.id}
                type="button"
                aria-label={`Mood key at ${fmt(k.t)}, press to remove`}
                title="Mood and head key. Click to remove."
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setKeys((ks) => ks.filter((x) => x.id !== k.id))}
                className="absolute size-3.5 rotate-45 bg-[#e8704a]"
                style={{ left: k.t * zoom - 7, top: WAVE_H + WORD_H + 6 }}
              />
            ))}
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#f2b84b]" style={{ left: time * zoom }} />
          </div>
        </div>
      </section>
    </div>
  );
};
