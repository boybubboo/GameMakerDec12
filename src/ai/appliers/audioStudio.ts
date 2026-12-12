import type { MakerStore } from '../../store/useMakerStore';
import type {
  AudioClipMeta,
  BehaviorCard,
  LevelAudio,
  LevelAudioZone,
  LevelSfxSlot,
  MusicMood,
  SoundEffect,
} from '../../types/maker';
import { AudioEngine } from '../../utils/audio/audio';
import {
  renderSynthPatchToBuffer,
  sanitizeSynthPatchSpec,
} from '../../utils/audio/audioSynthPatch';
import { listAudioMetas, saveAudioRecord } from '../../utils/audio/audioVault';
import { levelWorldToBoard, uid } from '../../utils/terrain';
import type { AiApplyOptions } from '../studioBridge';
import { num, oneOf, str } from './shared';

const VALID_MOODS: readonly MusicMood[] = [
  'none',
  'calm',
  'adventure',
  'tense',
  'battle',
  'mystery',
  'triumph',
];

const VALID_SOUND_EFFECTS: readonly SoundEffect[] = [
  'none',
  'coin',
  'chime',
  'hit',
  'creak',
  'whoosh',
  'jump',
  'step',
  'fanfare',
  'sparkle',
  'hurt',
  'splash',
  'chop',
  'bite',
  'reel',
];

const VALID_SFX_SLOTS: readonly LevelSfxSlot[] = [
  'jump',
  'coin',
  'hit',
  'door',
  'portal',
  'step',
];

const VALID_WHEN_KEYS = [
  'baddiesGone',
  'playerNear',
  'playerTouches',
  'playerUses',
  'playerTalks',
  'levelStarts',
] as const;

const ZONE_PALETTE = ['#7C5CFF', '#0EA5E9', '#20B46A', '#F59E0B', '#EC4899', '#A855F7'];

export function buildAudioScoreSnapshot(
  store: MakerStore,
  clips: AudioClipMeta[]
): Record<string, unknown> {
  const lvl = store.currentLevel;
  const proj = store.currentProject;
  if (!lvl) {
    return {
      projectName: proj?.name ?? 'Maker Game',
      availableClips: clips.map((c) => ({
        id: c.id,
        name: c.name,
        kind: c.kind,
        category: c.category,
        durationSec: Number(c.durationSec.toFixed(2)),
        loop: c.loop,
        bpm: c.bpm,
      })),
    };
  }

  return {
    projectName: proj?.name ?? 'Maker Game',
    levelName: lvl.name,
    biome: lvl.biome,
    sky: lvl.sky,
    weather: lvl.weather,
    gameplayMode: lvl.gameplayMode,
    completeCondition: lvl.completeCondition,
    startPoint: lvl.startPoint,
    portalPoint: lvl.portalPoint,
    caves: (lvl.terrain?.caves ?? []).map((c, idx) => {
      const pt = levelWorldToBoard(lvl, c.x, c.z);
      return {
        name: c.name ?? `Cave ${idx + 1}`,
        position: { x: Number(pt.x.toFixed(3)), y: Number(pt.y.toFixed(3)) },
      };
    }),
    waterBodies: (lvl.terrain?.waterBodies ?? []).map((w, idx) => {
      const pt = levelWorldToBoard(lvl, w.center[0], w.center[1]);
      return {
        kind: w.kind,
        name: w.name ?? `Water ${idx + 1}`,
        position: { x: Number(pt.x.toFixed(3)), y: Number(pt.y.toFixed(3)) },
      };
    }),
    entities: lvl.entities.slice(0, 32).map((e) => ({
      id: e.id,
      name: e.name,
      kind: e.kind,
      isBoss: Boolean(e.isBoss),
      isBuddy: Boolean(e.isBuddy),
      position: {
        x: Number(e.position.x.toFixed(3)),
        y: Number(e.position.y.toFixed(3)),
      },
    })),
    currentAudio: {
      mood: lvl.audio.mood,
      musicTrackId: lvl.audio.musicTrackId ?? null,
      customSfx: lvl.audio.customSfx ?? {},
      zoneCount: (lvl.audio.zones ?? []).length,
    },
    availableClips: clips.map((c) => ({
      id: c.id,
      name: c.name,
      kind: c.kind,
      category: c.category,
      durationSec: Number(c.durationSec.toFixed(2)),
      loop: c.loop,
      bpm: c.bpm,
    })),
  };
}

export async function applyAudioScoreToStore(
  store: MakerStore,
  rawData: Record<string, unknown>,
  options?: AiApplyOptions
): Promise<string> {
  const lvl = store.currentLevel;
  if (!lvl) {
    throw new Error('Open or create a level before applying an AI level score.');
  }

  const existingClips = await listAudioMetas();
  const clipById = new Map<string, AudioClipMeta>();
  const clipByLowerName = new Map<string, AudioClipMeta>();
  const registerClip = (clip: AudioClipMeta, alias?: string) => {
    clipById.set(clip.id, clip);
    clipByLowerName.set(clip.name.trim().toLowerCase(), clip);
    if (alias && alias.trim()) {
      clipByLowerName.set(alias.trim().toLowerCase(), clip);
    }
  };
  existingClips.forEach((c) => registerClip(c));

  // Step 1: Render and persist any AI-proposed custom synth patches first
  const createdPatches: AudioClipMeta[] = [];
  if (Array.isArray(rawData.synthPatches)) {
    for (const rawPatch of rawData.synthPatches.slice(0, 4)) {
      if (!rawPatch || typeof rawPatch !== 'object') continue;
      const pObj = rawPatch as Record<string, unknown>;
      const spec = sanitizeSynthPatchSpec(
        pObj,
        str(pObj.name, 'AI Scored Patch'),
        Boolean(pObj.retro)
      );
      try {
        const rendered = await renderSynthPatchToBuffer(spec);
        await saveAudioRecord(rendered.meta, rendered.wavBuffer);
        AudioEngine.clearAudioClipCache(rendered.meta.id);
        const alias = typeof pObj.alias === 'string' ? pObj.alias : typeof pObj.id === 'string' ? pObj.id : undefined;
        registerClip(rendered.meta, alias);
        createdPatches.push(rendered.meta);
      } catch {
        // Ignore single synth failure so level scoring completes cleanly
      }
    }
  }

  const resolveClip = (
    idCandidate: unknown,
    nameCandidate: unknown,
    preferredKind?: 'music' | 'sfx'
  ): AudioClipMeta | undefined => {
    const candidates = [idCandidate, nameCandidate].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );
    for (const raw of candidates) {
      const trimmed = raw.trim();
      const direct = clipById.get(trimmed);
      if (direct) return direct;
      const byName = clipByLowerName.get(trimmed.toLowerCase());
      if (byName) return byName;
    }
    for (const raw of candidates) {
      const needle = raw.trim().toLowerCase();
      if (!needle) continue;
      const fuzzy = Array.from(clipById.values()).find(
        (c) =>
          (!preferredKind || c.kind === preferredKind) &&
          (c.name.toLowerCase().includes(needle) || needle.includes(c.name.toLowerCase()))
      );
      if (fuzzy) return fuzzy;
    }
    return undefined;
  };

  // Step 2: Parse Level Soundtrack & Custom SFX Slots
  const lm =
    rawData.levelMusic && typeof rawData.levelMusic === 'object'
      ? (rawData.levelMusic as Record<string, unknown>)
      : rawData;

  const resolvedMusicClip = resolveClip(
    lm.clipId ?? lm.musicTrackId,
    lm.clipName ?? lm.musicTrackName,
    'music'
  );
  const nextMood = oneOf(lm.mood ?? rawData.mood, VALID_MOODS, lvl.audio.mood);
  const nextMusicLoop =
    typeof lm.musicLoop === 'boolean'
      ? lm.musicLoop
      : typeof lm.loop === 'boolean'
      ? lm.loop
      : resolvedMusicClip?.loop ?? lvl.audio.musicLoop ?? true;

  const nextCustomSfx: Partial<Record<LevelSfxSlot, string>> = {
    ...(lvl.audio.customSfx ?? {}),
  };
  const nextSynthSfx: Partial<Record<LevelSfxSlot, SoundEffect>> = {};
  let sfxSlotsWired = 0;

  const rawSlots =
    rawData.customSfxSlots && typeof rawData.customSfxSlots === 'object'
      ? (rawData.customSfxSlots as Record<string, unknown>)
      : null;

  if (rawSlots) {
    for (const slot of VALID_SFX_SLOTS) {
      const slotVal = rawSlots[slot];
      if (!slotVal) continue;
      if (typeof slotVal === 'string') {
        const clip = resolveClip(slotVal, slotVal, 'sfx');
        if (clip) {
          nextCustomSfx[slot] = clip.id;
          sfxSlotsWired++;
        } else if (VALID_SOUND_EFFECTS.includes(slotVal as SoundEffect)) {
          nextSynthSfx[slot] = slotVal as SoundEffect;
          delete nextCustomSfx[slot];
          sfxSlotsWired++;
        }
      } else if (typeof slotVal === 'object') {
        const so = slotVal as Record<string, unknown>;
        const clip = resolveClip(so.clipId, so.clipName ?? so.name, 'sfx');
        if (clip) {
          nextCustomSfx[slot] = clip.id;
          sfxSlotsWired++;
        } else if (typeof so.synth === 'string' && VALID_SOUND_EFFECTS.includes(so.synth as SoundEffect)) {
          nextSynthSfx[slot] = so.synth as SoundEffect;
          delete nextCustomSfx[slot];
          sfxSlotsWired++;
        }
      }
    }
  }

  // Step 3: Map Audio Zones
  const existingZones = lvl.audio.zones ?? [];
  const nextZones: LevelAudioZone[] = options?.modifyExisting ? [...existingZones] : [];

  if (Array.isArray(rawData.zones)) {
    rawData.zones.slice(0, 6).forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const zo = entry as Record<string, unknown>;
      const zName = str(zo.name, `Audio Zone ${idx + 1}`).slice(0, 40);
      const kind = zo.kind === 'sfx' ? 'sfx' : 'music';
      const clip = resolveClip(zo.clipId, zo.clipName ?? zo.trackName, kind);
      const posObj =
        zo.position && typeof zo.position === 'object'
          ? (zo.position as Record<string, unknown>)
          : {};
      const px = num(posObj.x ?? zo.x, 0.5, 0.06, 0.94);
      const py = num(posObj.y ?? zo.y, 0.5, 0.06, 0.94);

      const zone: LevelAudioZone = {
        id: uid(),
        name: zName,
        kind,
        clipId: clip?.id,
        fallbackMood:
          kind === 'music'
            ? oneOf(zo.fallbackMood, VALID_MOODS, nextMood)
            : undefined,
        position: { x: Number(px.toFixed(3)), y: Number(py.toFixed(3)) },
        radiusMeters: Math.round(num(zo.radiusMeters, 18, 6, 48)),
        trigger: zo.trigger === 'onEnter' ? 'onEnter' : 'whileInside',
        loop: typeof zo.loop === 'boolean' ? zo.loop : kind === 'music',
        maxDurationSec: num(zo.maxDurationSec, 0, 0, 300),
        fadeInSec: Number(num(zo.fadeInSec, kind === 'music' ? 0.9 : 0.08, 0, 8).toFixed(2)),
        fadeOutSec: Number(num(zo.fadeOutSec, kind === 'music' ? 0.9 : 0.25, 0, 8).toFixed(2)),
        volume: Number(num(zo.volume, 0.9, 0.1, 1.4).toFixed(2)),
        once: Boolean(zo.once),
        colorHex: ZONE_PALETTE[(nextZones.length + idx) % ZONE_PALETTE.length],
      };

      const existingIdx = nextZones.findIndex(
        (z) => z.name.trim().toLowerCase() === zName.trim().toLowerCase()
      );
      if (existingIdx >= 0) {
        nextZones[existingIdx] = { ...zone, id: nextZones[existingIdx].id };
      } else {
        nextZones.push(zone);
      }
    });
  }

  // Step 4: Entity Logic Audio Triggers
  const addedRuleEntityMap = new Map<string, BehaviorCard[]>();
  let rulesAdded = 0;

  if (Array.isArray(rawData.ruleTriggers)) {
    for (const rawRule of rawData.ruleTriggers.slice(0, 8)) {
      if (!rawRule || typeof rawRule !== 'object') continue;
      const ro = rawRule as Record<string, unknown>;
      const targetId = typeof ro.entityId === 'string' ? ro.entityId : '';
      const targetName = typeof ro.entityName === 'string' ? ro.entityName.trim().toLowerCase() : '';
      const targetEnt =
        lvl.entities.find((e) => e.id === targetId) ??
        (targetName
          ? lvl.entities.find(
              (e) =>
                e.name.trim().toLowerCase() === targetName ||
                e.name.toLowerCase().includes(targetName)
            )
          : undefined);
      if (!targetEnt) continue;

      const clip = resolveClip(ro.clipId, ro.clipName ?? ro.soundName);
      if (!clip) continue;

      const whenKey = oneOf(ro.when, VALID_WHEN_KEYS, 'playerNear');
      const actionKey =
        ro.action === 'playMusic' || (ro.action !== 'playSound' && clip.kind === 'music')
          ? 'playMusic'
          : 'playSound';

      // Avoid adding duplicate identical audio trigger rules
      const alreadyExists = targetEnt.cards.some(
        (c) =>
          c.when.key === whenKey &&
          c.actions.some(
            (a) => a.key === actionKey && a.audioClipId === clip.id
          )
      );
      if (alreadyExists) continue;

      const card: BehaviorCard = {
        id: uid(),
        when: { id: uid(), key: whenKey, detail: '' },
        conditions: [],
        actions: [
          {
            id: uid(),
            key: actionKey,
            detail: clip.name,
            audioClipId: clip.id,
            audioMode: ro.mode === 'loop' || (ro.mode !== 'oneOff' && clip.loop) ? 'loop' : 'oneOff',
            audioDurationSec:
              typeof ro.durationSec === 'number' && ro.durationSec > 0
                ? Number(num(ro.durationSec, 0, 0.2, 300).toFixed(2))
                : undefined,
            audioFadeInSec: Number(num(ro.fadeInSec, clip.kind === 'music' ? 0.6 : 0, 0, 5).toFixed(2)),
            audioFadeOutSec: Number(num(ro.fadeOutSec, clip.kind === 'music' ? 0.8 : 0.15, 0, 5).toFixed(2)),
            audioVolume: Number(num(ro.volume, 1, 0.1, 1.4).toFixed(2)),
          },
        ],
        isOnce: whenKey === 'baddiesGone' || Boolean(ro.isOnce),
        isEnabled: true,
      };

      const prevList = addedRuleEntityMap.get(targetEnt.id) ?? [];
      prevList.push(card);
      addedRuleEntityMap.set(targetEnt.id, prevList);
      rulesAdded++;
    }
  }

  store.updateLevel('AI score level audio', (cur) => {
    const nextAudio: LevelAudio = {
      ...cur.audio,
      ...nextSynthSfx,
      mood: nextMood,
      musicTrackId: resolvedMusicClip ? resolvedMusicClip.id : cur.audio.musicTrackId,
      musicLoop: nextMusicLoop,
      musicFadeInSec: Number(num(lm.musicFadeInSec ?? lm.fadeInSec, cur.audio.musicFadeInSec ?? 0.8, 0, 8).toFixed(2)),
      musicFadeOutSec: Number(num(lm.musicFadeOutSec ?? lm.fadeOutSec, cur.audio.musicFadeOutSec ?? 0.8, 0, 8).toFixed(2)),
      musicVolume: Number(num(lm.musicVolume ?? lm.volume, cur.audio.musicVolume ?? 0.85, 0.15, 1.4).toFixed(2)),
      customSfx: nextCustomSfx,
      zones: nextZones,
    };

    const nextEntities =
      addedRuleEntityMap.size === 0
        ? cur.entities
        : cur.entities.map((ent) => {
            const extraCards = addedRuleEntityMap.get(ent.id);
            if (!extraCards?.length) return ent;
            return {
              ...ent,
              cards: [...ent.cards, ...extraCards],
            };
          });

    return {
      ...cur,
      audio: nextAudio,
      entities: nextEntities,
    };
  });

  const parts: string[] = [];
  if (resolvedMusicClip) parts.push(`track "${resolvedMusicClip.name}"`);
  else parts.push(`${nextMood} mood`);
  if (createdPatches.length > 0) parts.push(`${createdPatches.length} new AI synth clip${createdPatches.length === 1 ? '' : 's'}`);
  if (nextZones.length > 0) parts.push(`${nextZones.length} map zone${nextZones.length === 1 ? '' : 's'}`);
  if (sfxSlotsWired > 0) parts.push(`${sfxSlotsWired} SFX slot${sfxSlotsWired === 1 ? '' : 's'}`);
  if (rulesAdded > 0) parts.push(`${rulesAdded} entity trigger${rulesAdded === 1 ? '' : 's'}`);

  return `Scored "${lvl.name}" (${parts.join(', ')}).`;
}
