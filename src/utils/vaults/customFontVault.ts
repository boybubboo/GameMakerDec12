import { useSyncExternalStore } from 'react';
import { uid } from '../terrain';

const DB_NAME = 'maker-fonts-db';
const DB_VERSION = 1;
const META_STORE = 'fontMeta';
const BLOB_STORE = 'fontBlobs';

export interface CustomFontMeta {
  id: string;
  label: string;
  cssFamilyName: string;
  cssFamily: string;
  fileName: string;
  sample: string;
  createdAt: string;
}

interface CustomFontBlobRecord {
  id: string;
  blob: ArrayBuffer;
}

const VALID_FONT_EXTENSIONS = ['.ttf', '.otf', '.woff', '.woff2'];

let cachedFonts: CustomFontMeta[] = [];
let loadedFontIds = new Set<string>();
let registryVersion = 0;
let hydratePromise: Promise<CustomFontMeta[]> | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  registryVersion += 1;
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getVersionSnapshot(): number {
  return registryVersion;
}

function getFontsSnapshot(): CustomFontMeta[] {
  return cachedFonts;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open custom font vault'));
  });
}

async function listFontMetasFromDb(): Promise<CustomFontMeta[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as CustomFontMeta[]) ?? [];
        rows.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function getFontBlobFromDb(id: string): Promise<ArrayBuffer | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(id);
      req.onsuccess = () => {
        const rec = req.result as CustomFontBlobRecord | undefined;
        resolve(rec?.blob ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function saveFontToDb(meta: CustomFontMeta, buffer: ArrayBuffer): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
    tx.objectStore(META_STORE).put(meta);
    tx.objectStore(BLOB_STORE).put({ id: meta.id, blob: buffer } as CustomFontBlobRecord);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save custom typeface'));
  });
}

async function deleteFontFromDb(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([META_STORE, BLOB_STORE], 'readwrite');
      tx.objectStore(META_STORE).delete(id);
      tx.objectStore(BLOB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore cleanup errors
  }
}

async function registerFontFaceInBrowser(
  cssFamilyName: string,
  buffer: ArrayBuffer,
  id: string
): Promise<void> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) {
    return;
  }
  if (loadedFontIds.has(id)) return;
  // Pass a copy of the buffer because FontFace can detach/consume transferable views in some engines
  const face = new FontFace(cssFamilyName, buffer.slice(0));
  const loaded = await face.load();
  document.fonts.add(loaded);
  loadedFontIds.add(id);
}

function cleanLabelFromFileName(fileName: string): string {
  const withoutExt = fileName.replace(/\.(ttf|otf|woff2?)$/i, '');
  const spaced = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return 'Custom Typeface';
  return spaced.slice(0, 42);
}

export function getCustomFontsSync(): CustomFontMeta[] {
  return cachedFonts;
}

export function getCustomFontByIdSync(id?: string): CustomFontMeta | undefined {
  if (!id) return undefined;
  return cachedFonts.find((f) => f.id === id);
}

export function useCustomFonts(): CustomFontMeta[] {
  return useSyncExternalStore(subscribe, getFontsSnapshot, getFontsSnapshot);
}

export function useCustomFontsVersion(): number {
  return useSyncExternalStore(subscribe, getVersionSnapshot, getVersionSnapshot);
}

/**
 * Hydrates all saved custom typefaces from IndexedDB into `document.fonts` on startup.
 */
export function hydrateCustomFonts(): Promise<CustomFontMeta[]> {
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    const metas = await listFontMetasFromDb();
    cachedFonts = metas;
    for (const meta of metas) {
      const blob = await getFontBlobFromDb(meta.id);
      if (blob) {
        try {
          await registerFontFaceInBrowser(meta.cssFamilyName, blob, meta.id);
        } catch {
          // Keep metadata even if an old font binary fails to decode
        }
      }
    }
    notifyListeners();
    return cachedFonts;
  })();
  return hydratePromise;
}

/**
 * Imports a user-selected font file (.ttf, .otf, .woff, .woff2), loads it into `document.fonts`,
 * and persists it in IndexedDB so it stays in the typeface list across reloads.
 */
export async function importCustomFontFile(file: File): Promise<CustomFontMeta> {
  const lower = file.name.toLowerCase();
  const hasValidExt = VALID_FONT_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasValidExt) {
    throw new Error('Please choose a .ttf, .otf, .woff, or .woff2 font file.');
  }

  const buffer = await file.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new Error('Selected font file is empty.');
  }

  const id = `custom_font_${uid()}`;
  const cssFamilyName = `MakerCustomFont_${id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
  const label = cleanLabelFromFileName(file.name);

  // Validate & load the font in the browser before saving so invalid files fail cleanly
  await registerFontFaceInBrowser(cssFamilyName, buffer, id);

  const meta: CustomFontMeta = {
    id,
    label,
    cssFamilyName,
    cssFamily: `'${cssFamilyName}', 'Plus Jakarta Sans', system-ui, sans-serif`,
    fileName: file.name,
    sample: 'Custom font',
    createdAt: new Date().toISOString(),
  };

  await saveFontToDb(meta, buffer);
  cachedFonts = [meta, ...cachedFonts.filter((f) => f.id !== meta.id)];
  notifyListeners();
  return meta;
}

/**
 * Deletes a previously imported custom typeface from IndexedDB and the active registry.
 */
export async function removeCustomFont(id: string): Promise<void> {
  const existing = cachedFonts.find((f) => f.id === id);
  await deleteFontFromDb(id);
  loadedFontIds.delete(id);

  if (existing && typeof document !== 'undefined' && document.fonts) {
    for (const face of Array.from(document.fonts)) {
      const normalized = face.family.replace(/^['"]|['"]$/g, '');
      if (normalized === existing.cssFamilyName) {
        document.fonts.delete(face);
      }
    }
  }

  cachedFonts = cachedFonts.filter((f) => f.id !== id);
  notifyListeners();
}
