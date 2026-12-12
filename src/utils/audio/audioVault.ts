import type { AudioClipMeta, GameLevel, LevelSfxSlot } from '../../types/maker';
import {
  BUILTIN_AUDIO_PRESETS,
  extractWaveformPeaks,
  renderBuiltinPresetToBuffer,
} from './audioDsp';

const DB_NAME = 'maker-audio-library-db';
const DB_VERSION = 1;
const STORE_META = 'audioMeta';
const STORE_BLOBS = 'audioBlobs';
const SEEDED_STORAGE_KEY = 'maker.audioLibrarySeeded.v1';
export const AUDIO_VAULT_CHANGED_EVENT = 'maker-audio-vault-changed';

export interface StoredAudioBlob {
  buffer: ArrayBuffer;
  mimeType: string;
}

function emitAudioVaultChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUDIO_VAULT_CHANGED_EVENT));
  }
}

function openAudioDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open audio storage.'));
  });
}

export async function listAudioMetas(): Promise<AudioClipMeta[]> {
  try {
    const db = await openAudioDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).getAll();
      req.onsuccess = () => {
        const rows = (req.result as AudioClipMeta[]) ?? [];
        rows.sort((a, b) => {
          // User custom/edited clips first, then starter library alphabetically
          const rank = (s: AudioClipMeta['source']) => (s === 'library' ? 1 : 0);
          const ra = rank(a.source);
          const rb = rank(b.source);
          if (ra !== rb) return ra - rb;
          if (ra === 0) return (b.createdAt || '').localeCompare(a.createdAt || '');
          return a.name.localeCompare(b.name);
        });
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getAudioMeta(id: string): Promise<AudioClipMeta | null> {
  if (!id) return null;
  try {
    const db = await openAudioDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(id);
      req.onsuccess = () => resolve((req.result as AudioClipMeta | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function getAudioBlobRecord(id: string): Promise<StoredAudioBlob | null> {
  if (!id) return null;
  try {
    const db = await openAudioDB();
    const existing = await new Promise<StoredAudioBlob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(id);
      req.onsuccess = () => {
        const res = req.result;
        if (!res) {
          resolve(null);
          return;
        }
        if (res instanceof ArrayBuffer) {
          resolve({ buffer: res, mimeType: 'audio/wav' });
          return;
        }
        if (res && res.buffer instanceof ArrayBuffer) {
          resolve({ buffer: res.buffer, mimeType: res.mimeType || 'audio/wav' });
          return;
        }
        if (res && ArrayBuffer.isView(res.buffer)) {
          const view = res.buffer as ArrayBufferView;
          const copy = new Uint8Array(view.byteLength);
          copy.set(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
          resolve({ buffer: copy.buffer, mimeType: res.mimeType || 'audio/wav' });
          return;
        }
        resolve(null);
      };
      req.onerror = () => reject(req.error);
    });
    if (existing) return existing;

    // Lazy synthesize if it's a starter built-in preset whose blob wasn't cached yet
    const meta = await getAudioMeta(id);
    if (meta?.builtinPresetId) {
      const rendered = await renderBuiltinPresetToBuffer(meta.builtinPresetId);
      const updatedMeta: AudioClipMeta = {
        ...meta,
        byteSize: rendered.wavBuffer.byteLength,
        waveformPeaks: rendered.peaks,
        durationSec: rendered.buffer.duration,
      };
      await saveAudioRecord(updatedMeta, rendered.wavBuffer, false);
      return { buffer: rendered.wavBuffer, mimeType: 'audio/wav' };
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveAudioMetaOnly(meta: AudioClipMeta): Promise<void> {
  const db = await openAudioDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(meta);
    tx.oncomplete = () => {
      emitAudioVaultChanged();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio metadata.'));
  });
}

export async function saveAudioRecord(
  meta: AudioClipMeta,
  buffer: ArrayBuffer,
  notify = true
): Promise<void> {
  const db = await openAudioDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).put(meta);
    tx.objectStore(STORE_BLOBS).put(
      { buffer, mimeType: meta.mimeType || 'audio/wav' } satisfies StoredAudioBlob,
      meta.id
    );
    tx.oncomplete = () => {
      if (notify) emitAudioVaultChanged();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio clip.'));
  });
}

export async function deleteAudioRecord(id: string): Promise<void> {
  try {
    const db = await openAudioDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
      tx.objectStore(STORE_META).delete(id);
      tx.objectStore(STORE_BLOBS).delete(id);
      tx.oncomplete = () => {
        emitAudioVaultChanged();
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete audio clip.'));
    });
  } catch {
    // ignore cleanup failures
  }
}

export async function decodeAudioBufferFromRaw(
  buffer: ArrayBuffer
): Promise<AudioBuffer | null> {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    await ctx.close().catch(() => {});
    return decoded;
  } catch {
    await ctx.close().catch(() => {});
    return null;
  }
}

export async function analyzeUploadedAudio(
  buffer: ArrayBuffer,
  mimeType: string
): Promise<{ durationSec: number; peaks: number[]; decoded: AudioBuffer | null }> {
  const decoded = await decodeAudioBufferFromRaw(buffer);
  if (decoded) {
    return {
      durationSec: decoded.duration,
      peaks: extractWaveformPeaks(decoded, 96),
      decoded,
    };
  }
  // HTMLAudioElement duration fallback
  const fallbackDur = await new Promise<number>((resolve) => {
    try {
      const blob = new Blob([buffer], { type: mimeType || 'audio/mpeg' });
      const url = URL.createObjectURL(blob);
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const done = (dur: number) => {
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
      };
      audio.onloadedmetadata = () => done(audio.duration);
      audio.onerror = () => done(0);
      audio.src = url;
    } catch {
      resolve(0);
    }
  });
  return {
    durationSec: fallbackDur,
    peaks: new Array(96).fill(0.25),
    decoded: null,
  };
}

let seedPromise: Promise<AudioClipMeta[]> | null = null;

export async function ensureStarterAudioLibrary(forceRestore = false): Promise<AudioClipMeta[]> {
  if (seedPromise && !forceRestore) return seedPromise;

  const run = async (): Promise<AudioClipMeta[]> => {
    const existing = await listAudioMetas();
    const alreadySeeded =
      !forceRestore &&
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(SEEDED_STORAGE_KEY) === '1' &&
      existing.length > 0;

    if (alreadySeeded) return existing;

    const existingIds = new Set(existing.map((m) => m.id));
    const existingPresets = new Set(existing.map((m) => m.builtinPresetId).filter(Boolean));
    let addedAny = false;

    for (const preset of BUILTIN_AUDIO_PRESETS) {
      const id = `builtin_${preset.presetId}`;
      if (existingIds.has(id) || existingPresets.has(preset.presetId)) continue;
      try {
        const rendered = await renderBuiltinPresetToBuffer(preset.presetId);
        const meta: AudioClipMeta = {
          id,
          name: preset.name,
          kind: preset.kind,
          category: preset.category,
          source: 'library',
          mimeType: 'audio/wav',
          byteSize: rendered.wavBuffer.byteLength,
          durationSec: rendered.buffer.duration,
          loop: preset.loop,
          trimStartSec: 0,
          trimEndSec: rendered.buffer.duration,
          fadeInSec: 0,
          fadeOutSec: 0,
          fadeCurve: 'smooth',
          loopCrossfadeSec: 0,
          volume: 1.0,
          bpm: preset.bpm,
          beatOffsetSec: preset.bpm ? 0 : undefined,
          beatsPerBar: preset.beatsPerBar ?? 4,
          waveformPeaks: rendered.peaks,
          builtinPresetId: preset.presetId,
          createdAt: '2025-01-01T00:00:00.000Z',
        };
        await saveAudioRecord(meta, rendered.wavBuffer, false);
        addedAny = true;
      } catch {
        // ignore OfflineAudioContext errors on restricted environments
      }
    }

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(SEEDED_STORAGE_KEY, '1');
      } catch {
        // ignore quota errors
      }
    }

    if (addedAny) emitAudioVaultChanged();
    return await listAudioMetas();
  };

  seedPromise = run();
  try {
    return await seedPromise;
  } finally {
    seedPromise = null;
  }
}

export function collectReferencedAudioIds(levels: GameLevel[]): Set<string> {
  const out = new Set<string>();
  const sfxSlots: LevelSfxSlot[] = ['coin', 'hit', 'door', 'portal', 'jump', 'step'];
  for (const lvl of levels) {
    if (lvl.audio?.musicTrackId) out.add(lvl.audio.musicTrackId);
    if (lvl.audio?.customSfx) {
      for (const slot of sfxSlots) {
        const id = lvl.audio.customSfx[slot];
        if (id) out.add(id);
      }
    }
    for (const z of lvl.audio?.zones ?? []) {
      if (z.clipId) out.add(z.clipId);
    }
    for (const ent of lvl.entities ?? []) {
      for (const card of ent.cards ?? []) {
        for (const act of card.actions ?? []) {
          if (act.audioClipId) out.add(act.audioClipId);
        }
      }
    }
  }
  return out;
}

export function formatAudioDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00.0';
  if (sec < 60) {
    const mins = 0;
    const rem = sec.toFixed(1);
    return `${mins}:${sec < 10 ? '0' : ''}${rem}`;
  }
  const totalTenths = Math.round(sec * 10);
  const mins = Math.floor(totalTenths / 600);
  const rem = (totalTenths - mins * 600) / 10;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}
