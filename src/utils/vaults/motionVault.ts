import type {
  ContextualObjectMotionBinding,
  CustomClipSlot,
  CustomMotionPreset,
  GameProject,
  MotionSequencePreset,
} from '../../types/maker';

const DB_NAME = 'maker-motions-db';
const DB_VERSION = 1;
const STORE_NAME = 'motionVault';
const VAULT_RECORD_KEY = 'global';
const VAULT_LS_KEY = 'maker.motionVault.v1';
const MAX_LS_CHARS = 1_500_000;

export interface StoredMotionVault {
  presets: CustomMotionPreset[];
  sequences: MotionSequencePreset[];
  heroMotionSlots: Partial<Record<CustomClipSlot, string>>;
  npcMotionSlots: Partial<Record<CustomClipSlot, string>>;
  buddyMotionSlots: Partial<Record<CustomClipSlot, string>>;
  baddieMotionSlots: Partial<Record<CustomClipSlot, string>>;
  contextualObjectMotions: ContextualObjectMotionBinding[];
  updatedAt: string;
}

const EMPTY_VAULT: StoredMotionVault = {
  presets: [],
  sequences: [],
  heroMotionSlots: {},
  npcMotionSlots: {},
  buddyMotionSlots: {},
  baddieMotionSlots: {},
  contextualObjectMotions: [],
  updatedAt: '',
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openMotionVaultDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Failed to open motion vault DB'));
    };
  });
  return dbPromise;
}

function normalizeVault(raw: unknown): StoredMotionVault {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_VAULT };
  const obj = raw as Partial<StoredMotionVault>;
  const presets = Array.isArray(obj.presets)
    ? obj.presets.filter(
        (p): p is CustomMotionPreset =>
          Boolean(
            p &&
              typeof p.id === 'string' &&
              typeof p.name === 'string' &&
              Array.isArray(p.keyframes) &&
              p.keyframes.length > 0
          )
      )
    : [];
  const sequences = Array.isArray(obj.sequences)
    ? obj.sequences.filter(
        (s): s is MotionSequencePreset =>
          Boolean(s && typeof s.id === 'string' && typeof s.name === 'string' && Array.isArray(s.steps))
      )
    : [];
  return {
    presets,
    sequences,
    heroMotionSlots:
      obj.heroMotionSlots && typeof obj.heroMotionSlots === 'object'
        ? { ...obj.heroMotionSlots }
        : {},
    npcMotionSlots:
      obj.npcMotionSlots && typeof obj.npcMotionSlots === 'object'
        ? { ...obj.npcMotionSlots }
        : {},
    buddyMotionSlots:
      obj.buddyMotionSlots && typeof obj.buddyMotionSlots === 'object'
        ? { ...obj.buddyMotionSlots }
        : {},
    baddieMotionSlots:
      obj.baddieMotionSlots && typeof obj.baddieMotionSlots === 'object'
        ? { ...obj.baddieMotionSlots }
        : {},
    contextualObjectMotions: Array.isArray(obj.contextualObjectMotions)
      ? obj.contextualObjectMotions.filter(
          (c): c is ContextualObjectMotionBinding =>
            Boolean(
              c &&
                typeof c.id === 'string' &&
                typeof c.objectKey === 'string' &&
                typeof c.context === 'string' &&
                typeof c.slot === 'string'
            )
        )
      : [],
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
  };
}

let _cachedVault: StoredMotionVault | null = null;

export function loadMotionVaultSync(): StoredMotionVault {
  if (_cachedVault) return _cachedVault;
  try {
    if (typeof localStorage === 'undefined') return { ...EMPTY_VAULT };
    const raw = localStorage.getItem(VAULT_LS_KEY);
    if (!raw) return { ...EMPTY_VAULT };
    const norm = normalizeVault(JSON.parse(raw));
    _cachedVault = norm;
    return norm;
  } catch {
    return { ...EMPTY_VAULT };
  }
}

export async function loadMotionVault(): Promise<StoredMotionVault> {
  const lsFallback = loadMotionVaultSync();
  try {
    const db = await openMotionVaultDB();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(VAULT_RECORD_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (raw) {
      const idbVault = normalizeVault(typeof raw === 'string' ? JSON.parse(raw) : raw);
      if (idbVault.presets.length >= lsFallback.presets.length) {
        _cachedVault = idbVault;
        return idbVault;
      }
    }
  } catch {
    // Use localStorage fallback if IndexedDB unavailable
  }
  return lsFallback;
}

export function saveMotionVault(vault: StoredMotionVault): void {
  const normalized = normalizeVault(vault);
  normalized.updatedAt = new Date().toISOString();
  _cachedVault = normalized;
  const serialized = JSON.stringify(normalized);
  try {
    if (typeof localStorage !== 'undefined') {
      if (serialized.length <= MAX_LS_CHARS) {
        localStorage.setItem(VAULT_LS_KEY, serialized);
      } else {
        localStorage.removeItem(VAULT_LS_KEY);
      }
    }
  } catch {
    // ignore quota errors
  }
  void openMotionVaultDB()
    .then(
      (db) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(serialized, VAULT_RECORD_KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        })
    )
    .catch(() => {
      // ignore IDB errors
    });
}

function isCustomOrMixamoPreset(p: CustomMotionPreset): boolean {
  return (
    p.sourceType === 'mixamo' ||
    p.sourceType === 'custom' ||
    !p.id.startsWith('builtin_')
  );
}

function mergeProjectIntoVaultObj(base: StoredMotionVault, proj: GameProject): StoredMotionVault {
  const byId = new Map<string, CustomMotionPreset>(base.presets.map((p) => [p.id, p]));
  for (const p of proj.customMotionLibrary ?? []) {
    if (isCustomOrMixamoPreset(p)) {
      byId.set(p.id, p);
    }
  }
  const seqById = new Map<string, MotionSequencePreset>(base.sequences.map((s) => [s.id, s]));
  for (const s of proj.motionSequences ?? []) {
    seqById.set(s.id, s);
  }
  const ctxByKey = new Map<string, ContextualObjectMotionBinding>(
    (base.contextualObjectMotions ?? []).map((c) => [`${c.objectKey}:${c.context}`, c])
  );
  for (const c of proj.contextualObjectMotions ?? []) {
    ctxByKey.set(`${c.objectKey}:${c.context}`, c);
  }
  return {
    presets: Array.from(byId.values()),
    sequences: Array.from(seqById.values()),
    heroMotionSlots: { ...base.heroMotionSlots, ...(proj.heroMotionSlots ?? {}) },
    npcMotionSlots: { ...base.npcMotionSlots, ...(proj.npcMotionSlots ?? {}) },
    buddyMotionSlots: { ...base.buddyMotionSlots, ...(proj.buddyMotionSlots ?? {}) },
    baddieMotionSlots: { ...base.baddieMotionSlots, ...(proj.baddieMotionSlots ?? {}) },
    contextualObjectMotions: Array.from(ctxByKey.values()),
    updatedAt: new Date().toISOString(),
  };
}

export function syncMotionVaultFromProject(proj: GameProject): void {
  const immediateNext = mergeProjectIntoVaultObj(loadMotionVaultSync(), proj);
  saveMotionVault(immediateNext);
  void loadMotionVault().then((idbBase) => {
    if (idbBase.presets.length > immediateNext.presets.length) {
      saveMotionVault(mergeProjectIntoVaultObj(idbBase, proj));
    }
  });
}

export function removePresetFromMotionVault(presetId: string): void {
  void loadMotionVault().then((vault) => {
    const cleanSlots = (m: Partial<Record<CustomClipSlot, string>>) => {
      const copy = { ...m };
      (Object.keys(copy) as CustomClipSlot[]).forEach((k) => {
        if (copy[k] === presetId) delete copy[k];
      });
      return copy;
    };
    const cleanCtx = (vault.contextualObjectMotions ?? []).map((c) =>
      c.presetId === presetId ? { ...c, presetId: undefined } : c
    );
    saveMotionVault({
      ...vault,
      presets: vault.presets.filter((p) => p.id !== presetId),
      heroMotionSlots: cleanSlots(vault.heroMotionSlots),
      npcMotionSlots: cleanSlots(vault.npcMotionSlots),
      buddyMotionSlots: cleanSlots(vault.buddyMotionSlots),
      baddieMotionSlots: cleanSlots(vault.baddieMotionSlots),
      contextualObjectMotions: cleanCtx,
    });
  });
}

export function upsertContextualBindingInVault(binding: ContextualObjectMotionBinding): void {
  void loadMotionVault().then((vault) => {
    const existing = vault.contextualObjectMotions ?? [];
    const idx = existing.findIndex(
      (c) => c.id === binding.id || (c.objectKey === binding.objectKey && c.context === binding.context)
    );
    const next = [...existing];
    if (idx >= 0) {
      next[idx] = { ...binding, updatedAt: new Date().toISOString() };
    } else {
      next.push({ ...binding, updatedAt: new Date().toISOString() });
    }
    saveMotionVault({ ...vault, contextualObjectMotions: next });
  });
}

export function removeContextualBindingFromVault(bindingId: string): void {
  void loadMotionVault().then((vault) => {
    saveMotionVault({
      ...vault,
      contextualObjectMotions: (vault.contextualObjectMotions ?? []).filter((c) => c.id !== bindingId),
    });
  });
}

export function removeSequenceFromMotionVault(sequenceId: string): void {
  void loadMotionVault().then((vault) => {
    saveMotionVault({
      ...vault,
      sequences: vault.sequences.filter((s) => s.id !== sequenceId),
    });
  });
}

export function clearSlotInMotionVault(
  scope: 'heroDefault' | 'npcDefault' | 'buddyDefault' | 'baddieDefault' | 'allCharacters',
  slot: CustomClipSlot
): void {
  void loadMotionVault().then((vault) => {
    const drop = (m: Partial<Record<CustomClipSlot, string>>) => {
      const copy = { ...m };
      delete copy[slot];
      return copy;
    };
    saveMotionVault({
      ...vault,
      heroMotionSlots:
        scope === 'heroDefault' || scope === 'allCharacters'
          ? drop(vault.heroMotionSlots)
          : vault.heroMotionSlots,
      npcMotionSlots:
        scope === 'npcDefault' || scope === 'allCharacters'
          ? drop(vault.npcMotionSlots)
          : vault.npcMotionSlots,
      buddyMotionSlots:
        scope === 'buddyDefault' || scope === 'allCharacters'
          ? drop(vault.buddyMotionSlots)
          : vault.buddyMotionSlots,
      baddieMotionSlots:
        scope === 'baddieDefault' || scope === 'allCharacters'
          ? drop(vault.baddieMotionSlots)
          : vault.baddieMotionSlots,
    });
  });
}

export function mergeMotionVaultIntoProject(
  proj: GameProject,
  vault: StoredMotionVault
): GameProject {
  if (
    vault.presets.length === 0 &&
    vault.sequences.length === 0 &&
    (vault.contextualObjectMotions?.length ?? 0) === 0 &&
    Object.keys(vault.heroMotionSlots).length === 0 &&
    Object.keys(vault.npcMotionSlots).length === 0 &&
    Object.keys(vault.buddyMotionSlots).length === 0 &&
    Object.keys(vault.baddieMotionSlots).length === 0
  ) {
    return proj;
  }

  let changed = false;
  const existingLib = proj.customMotionLibrary ?? [];
  const existingIds = new Set(existingLib.map((p) => p.id));
  const missingPresets = vault.presets.filter((p) => !existingIds.has(p.id));
  const nextLib =
    missingPresets.length > 0 ? [...existingLib, ...missingPresets] : existingLib;
  if (missingPresets.length > 0) changed = true;

  const existingSeqs = proj.motionSequences ?? [];
  const existingSeqIds = new Set(existingSeqs.map((s) => s.id));
  const missingSeqs = vault.sequences.filter((s) => !existingSeqIds.has(s.id));
  const nextSeqs =
    missingSeqs.length > 0 ? [...existingSeqs, ...missingSeqs] : existingSeqs;
  if (missingSeqs.length > 0) changed = true;

  const validPresetIds = new Set(nextLib.map((p) => p.id));
  const mergeSlotMap = (
    projSlots: Partial<Record<CustomClipSlot, string>> | undefined,
    vaultSlots: Partial<Record<CustomClipSlot, string>>
  ): Partial<Record<CustomClipSlot, string>> | undefined => {
    const out = { ...(projSlots ?? {}) };
    let mapChanged = false;
    (Object.entries(vaultSlots) as [CustomClipSlot, string | undefined][]).forEach(
      ([slot, pid]) => {
        if (!pid || !validPresetIds.has(pid)) return;
        if (!out[slot]) {
          out[slot] = pid;
          mapChanged = true;
        }
      }
    );
    if (!mapChanged) return projSlots;
    changed = true;
    return out;
  };

  const nextHero = mergeSlotMap(proj.heroMotionSlots, vault.heroMotionSlots);
  const nextNpc = mergeSlotMap(proj.npcMotionSlots, vault.npcMotionSlots);
  const nextBuddy = mergeSlotMap(proj.buddyMotionSlots, vault.buddyMotionSlots);
  const nextBaddie = mergeSlotMap(proj.baddieMotionSlots, vault.baddieMotionSlots);

  // Merge contextual object motions
  const existingCtx = proj.contextualObjectMotions ?? [];
  const existingCtxKeys = new Set(existingCtx.map((c) => `${c.objectKey}:${c.context}`));
  const missingCtx = (vault.contextualObjectMotions ?? []).filter(
    (c) =>
      !existingCtxKeys.has(`${c.objectKey}:${c.context}`) &&
      (!c.presetId || validPresetIds.has(c.presetId))
  );
  const nextCtx = missingCtx.length > 0 ? [...existingCtx, ...missingCtx] : existingCtx;
  if (missingCtx.length > 0) changed = true;

  if (!changed) return proj;
  return {
    ...proj,
    customMotionLibrary: nextLib,
    ...(nextSeqs.length > 0 ? { motionSequences: nextSeqs } : {}),
    ...(nextCtx.length > 0 ? { contextualObjectMotions: nextCtx } : {}),
    ...(nextHero !== undefined ? { heroMotionSlots: nextHero } : {}),
    ...(nextNpc !== undefined ? { npcMotionSlots: nextNpc } : {}),
    ...(nextBuddy !== undefined ? { buddyMotionSlots: nextBuddy } : {}),
    ...(nextBaddie !== undefined ? { baddieMotionSlots: nextBaddie } : {}),
  };
}

