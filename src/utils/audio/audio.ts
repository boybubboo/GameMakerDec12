import type {
  AudioClipMeta,
  AudioFadeCurve,
  GibberishVoiceMood,
  LevelSfxSlot,
  MusicMood,
  SoundEffect,
} from '../../types/maker';
import { getAudioBlobRecord, getAudioMeta } from './audioVault';
import { getVoiceBlobRecord } from './voiceVault';
import {
  planGibberishUtterance,
  SpeechVisemeBus,
  startGibberishAudioSession,
  type GibberishUtterancePlan,
  type VoiceInferenceContext,
} from './gibberishSpeech';

export interface PlayVoiceOptions {
  ownerKey?: string;
  volume?: number;
  playbackRate?: number;
  interrupt?: boolean;
  mood?: GibberishVoiceMood;
  expressiveness?: number;
  onEnded?: () => void;
}

export interface PlayGibberishOptions {
  ownerKey: string;
  volume?: number;
  typewriterEnabled?: boolean;
  typewriterSpeedCps?: number;
  interrupt?: boolean;
  onEnded?: () => void;
}

export interface PlayClipOptions {
  channelKey?: string;
  loop?: boolean;
  trimStartSec?: number;
  trimEndSec?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  fadeCurve?: AudioFadeCurve;
  maxDurationSec?: number;
  volume?: number;
  playbackRate?: number;
  isMusic?: boolean;
  onEnded?: () => void;
  onProgress?: (sec: number) => void;
}

export interface PlayMusicTrackOptions {
  clipId?: string;
  mood?: MusicMood;
  volume?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  loop?: boolean;
  maxDurationSec?: number;
  sourceKey?: string;
}

interface ActiveVoicePlayback {
  ownerKey?: string;
  token: number;
  stop: () => void;
}

interface ActiveChannelPlayback {
  key: string;
  token: number;
  isMusic: boolean;
  stop: (fadeOutSec?: number) => void;
}

class MakerAudioEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: number | null = null;
  private currentMood: MusicMood = 'none';
  private muted = false;
  private step = 0;

  private decodedVoiceCache = new Map<string, AudioBuffer>();
  private rawVoiceCache = new Map<string, { buffer: ArrayBuffer; mimeType: string }>();
  private activeVoice: ActiveVoicePlayback | null = null;
  private voiceTokenCounter = 0;

  private decodedClipCache = new Map<string, AudioBuffer>();
  private clipMetaCache = new Map<string, AudioClipMeta>();
  private activeChannels = new Map<string, ActiveChannelPlayback>();
  private channelTokenCounter = 0;

  private activeMusicSignature: string | null = null;
  private activeMusicClipChannelKey = '__music_main__';
  private activeMusicMaxTimer: number | null = null;

  private customSfxMap: Partial<Record<LevelSfxSlot, string>> = {};
  private splashNoiseBuffer: AudioBuffer | null = null;
  private chopNoiseBuffer: AudioBuffer | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getContext(): AudioContext | null {
    return this.ensureContext();
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopMusic(0);
      this.stopVoice();
      this.stopAllChannels(0);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setCustomSfxMap(map?: Partial<Record<LevelSfxSlot, string>>) {
    this.customSfxMap = map ? { ...map } : {};
  }

  public clearVoiceCache(clipId?: string) {
    if (clipId) {
      this.decodedVoiceCache.delete(clipId);
      this.rawVoiceCache.delete(clipId);
    } else {
      this.decodedVoiceCache.clear();
      this.rawVoiceCache.clear();
    }
  }

  public clearAudioClipCache(clipId?: string) {
    if (clipId) {
      this.decodedClipCache.delete(clipId);
      this.clipMetaCache.delete(clipId);
    } else {
      this.decodedClipCache.clear();
      this.clipMetaCache.clear();
    }
  }

  public async getClipBuffer(clipId: string): Promise<{ buffer: AudioBuffer | null; meta: AudioClipMeta | null }> {
    if (!clipId) return { buffer: null, meta: null };
    let meta = this.clipMetaCache.get(clipId) ?? null;
    if (!meta) {
      meta = await getAudioMeta(clipId);
      if (meta) this.clipMetaCache.set(clipId, meta);
    }
    let buffer = this.decodedClipCache.get(clipId) ?? null;
    if (!buffer) {
      const rec = await getAudioBlobRecord(clipId);
      const ctx = this.ensureContext();
      if (rec && ctx) {
        try {
          buffer = await ctx.decodeAudioData(rec.buffer.slice(0));
          this.decodedClipCache.set(clipId, buffer);
        } catch {
          buffer = null;
        }
      }
    }
    return { buffer, meta };
  }

  public async preloadAudioClips(clipIds: Iterable<string>): Promise<void> {
    const ids = Array.from(new Set(clipIds)).filter(Boolean);
    if (ids.length === 0) return;
    await Promise.all(
      ids.map(async (id) => {
        if (this.decodedClipCache.has(id)) return;
        await this.getClipBuffer(id);
      })
    );
  }

  public async preloadVoiceClips(clipIds: Iterable<string>): Promise<void> {
    const ids = Array.from(new Set(clipIds)).filter(Boolean);
    if (ids.length === 0) return;
    await Promise.all(
      ids.map(async (id) => {
        if (this.decodedVoiceCache.has(id) || this.rawVoiceCache.has(id)) return;
        const rec = await getVoiceBlobRecord(id);
        if (!rec) return;
        this.rawVoiceCache.set(id, rec);
        const ctx = this.ensureContext();
        if (ctx) {
          try {
            const decoded = await ctx.decodeAudioData(rec.buffer.slice(0));
            this.decodedVoiceCache.set(id, decoded);
          } catch {
            // Keep raw blob fallback if browser decoder needs HTMLAudioElement
          }
        }
      })
    );
  }

  public isVoicePlaying(ownerKey?: string): boolean {
    if (!this.activeVoice) return false;
    if (!ownerKey) return true;
    return this.activeVoice.ownerKey === ownerKey;
  }

  public stopVoice(ownerKey?: string): void {
    if (ownerKey) {
      SpeechVisemeBus.stopUtterance(ownerKey);
    } else {
      SpeechVisemeBus.stopUtterance();
    }
    const active = this.activeVoice;
    if (!active) return;
    if (ownerKey && active.ownerKey !== ownerKey) return;
    this.activeVoice = null;
    active.stop();
  }

  /**
   * Speaks a line of dialogue using procedural formant gibberish synced to the SpeechVisemeBus.
   * Even when muted, still drives the silent viseme timeline so talking mouths remain animated.
   */
  public playGibberishSpeech(
    text: string,
    voiceCtx: VoiceInferenceContext,
    opts: PlayGibberishOptions
  ): GibberishUtterancePlan | null {
    const plan = planGibberishUtterance(text, voiceCtx, {
      typewriterEnabled: opts.typewriterEnabled,
      typewriterSpeedCps: opts.typewriterSpeedCps,
    });
    if (plan.syllables.length === 0) return null;

    const myToken = ++this.voiceTokenCounter;
    if (opts.interrupt !== false) {
      this.stopVoice();
    } else if (opts.ownerKey) {
      this.stopVoice(opts.ownerKey);
    }

    const ctx = this.muted ? null : this.ensureContext();
    if (!ctx) {
      // Silent viseme-only fallback (muted or headless)
      SpeechVisemeBus.startUtterance(opts.ownerKey, plan);
      const timer = window.setTimeout(() => {
        if (this.activeVoice?.token === myToken) {
          this.activeVoice = null;
        }
        SpeechVisemeBus.stopUtterance(opts.ownerKey);
        opts.onEnded?.();
      }, Math.max(120, Math.round((plan.totalDurationSec + 0.05) * 1000)));
      this.activeVoice = {
        ownerKey: opts.ownerKey,
        token: myToken,
        stop: () => {
          window.clearTimeout(timer);
          SpeechVisemeBus.stopUtterance(opts.ownerKey);
        },
      };
      return plan;
    }

    const session = startGibberishAudioSession(ctx, plan, {
      ownerKey: opts.ownerKey,
      volume: opts.volume ?? 0.92,
      onEnded: () => {
        if (this.activeVoice?.token === myToken) {
          this.activeVoice = null;
        }
        opts.onEnded?.();
      },
    });

    this.activeVoice = {
      ownerKey: opts.ownerKey,
      token: myToken,
      stop: () => session.stop(),
    };
    return plan;
  }

  public async playVoiceClip(clipId: string, opts: PlayVoiceOptions = {}): Promise<boolean> {
    if (!clipId || this.muted) return false;

    const myToken = ++this.voiceTokenCounter;
    if (opts.interrupt !== false) {
      this.stopVoice();
    }

    let decoded = this.decodedVoiceCache.get(clipId) ?? null;
    let raw = this.rawVoiceCache.get(clipId) ?? null;
    if (!decoded && !raw) {
      raw = await getVoiceBlobRecord(clipId);
      if (!raw) return false;
      this.rawVoiceCache.set(clipId, raw);
    }

    if (this.muted || myToken !== this.voiceTokenCounter) return false;

    const ctx = this.ensureContext();
    if (!decoded && raw && ctx) {
      try {
        decoded = await ctx.decodeAudioData(raw.buffer.slice(0));
        this.decodedVoiceCache.set(clipId, decoded);
      } catch {
        decoded = null;
      }
    }

    if (this.muted || myToken !== this.voiceTokenCounter) return false;

    const volume = Math.max(0.05, Math.min(1.5, opts.volume ?? 1.0));
    const playbackRate = Math.max(0.65, Math.min(1.5, opts.playbackRate ?? 1.0));

    if (decoded && ctx) {
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.playbackRate.value = playbackRate;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      let analyser: AnalyserNode | null = null;
      if (opts.ownerKey) {
        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.45;
        source.connect(gain);
        gain.connect(analyser);
        analyser.connect(ctx.destination);
        SpeechVisemeBus.startRecordedEnvelope(
          opts.ownerKey,
          analyser,
          opts.mood && opts.mood !== 'auto' ? opts.mood : 'friendly',
          opts.expressiveness ?? 1.0
        );
      } else {
        source.connect(gain);
        gain.connect(ctx.destination);
      }

      let stoppedManually = false;
      const playback: ActiveVoicePlayback = {
        ownerKey: opts.ownerKey,
        token: myToken,
        stop: () => {
          stoppedManually = true;
          if (opts.ownerKey) SpeechVisemeBus.stopUtterance(opts.ownerKey);
          try {
            source.onended = null;
            source.stop();
          } catch {
            // already stopped
          }
          source.disconnect();
          gain.disconnect();
          analyser?.disconnect();
        },
      };

      this.activeVoice = playback;
      source.onended = () => {
        if (this.activeVoice?.token === myToken) {
          this.activeVoice = null;
        }
        if (opts.ownerKey) SpeechVisemeBus.stopUtterance(opts.ownerKey);
        source.disconnect();
        gain.disconnect();
        analyser?.disconnect();
        if (!stoppedManually) {
          opts.onEnded?.();
        }
      };
      source.start(0);
      return true;
    }

    if (raw && typeof Audio !== 'undefined') {
      const blob = new Blob([raw.buffer], { type: raw.mimeType || 'audio/webm' });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = Math.min(1, volume);
      audio.playbackRate = playbackRate;

      let stoppedManually = false;
      const cleanup = () => {
        audio.onended = null;
        audio.onerror = null;
        URL.revokeObjectURL(url);
      };

      const playback: ActiveVoicePlayback = {
        ownerKey: opts.ownerKey,
        token: myToken,
        stop: () => {
          stoppedManually = true;
          audio.pause();
          cleanup();
        },
      };

      this.activeVoice = playback;
      audio.onended = () => {
        if (this.activeVoice?.token === myToken) {
          this.activeVoice = null;
        }
        cleanup();
        if (!stoppedManually) {
          opts.onEnded?.();
        }
      };
      audio.onerror = () => {
        if (this.activeVoice?.token === myToken) {
          this.activeVoice = null;
        }
        cleanup();
      };

      try {
        await audio.play();
        return true;
      } catch {
        if (this.activeVoice?.token === myToken) {
          this.activeVoice = null;
        }
        cleanup();
        return false;
      }
    }

    return false;
  }

  public stopChannel(channelKey: string, fadeOutSec = 0.08): void {
    const ch = this.activeChannels.get(channelKey);
    if (!ch) return;
    this.activeChannels.delete(channelKey);
    ch.stop(fadeOutSec);
  }

  public stopAllChannels(fadeOutSec = 0.08): void {
    const entries = Array.from(this.activeChannels.values());
    this.activeChannels.clear();
    for (const ch of entries) {
      ch.stop(fadeOutSec);
    }
  }

  /**
   * Plays a Sound FX or Music clip from the IndexedDB Audio Library with non-destructive
   * trim, fade-in, fade-out, loop, and max-duration enforcement.
   */
  public async playClip(clipId: string, opts: PlayClipOptions = {}): Promise<boolean> {
    if (!clipId || this.muted) return false;
    const channelKey = opts.channelKey ?? `sfx_${clipId}_${++this.channelTokenCounter}`;
    const myToken = ++this.channelTokenCounter;

    // Replace same channel cleanly (with smooth fade-out if crossfading music)
    if (opts.channelKey && this.activeChannels.has(opts.channelKey)) {
      this.stopChannel(opts.channelKey, opts.isMusic ? 0.28 : 0.04);
    }

    const { buffer, meta } = await this.getClipBuffer(clipId);
    if (!buffer || this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    // Abort if superseded on named channel while awaiting IndexedDB decode
    if (opts.channelKey && this.activeChannels.has(opts.channelKey)) return false;

    const totalDur = buffer.duration;
    const trimStart = Math.max(
      0,
      Math.min(totalDur - 0.02, opts.trimStartSec ?? meta?.trimStartSec ?? 0)
    );
    const trimEnd = Math.max(
      trimStart + 0.02,
      Math.min(totalDur, opts.trimEndSec ?? meta?.trimEndSec ?? totalDur)
    );
    const span = Math.max(0.02, trimEnd - trimStart);
    const shouldLoop = opts.loop ?? meta?.loop ?? false;
    const rate = Math.max(0.4, Math.min(2.0, opts.playbackRate ?? 1));
    const targetGain = Math.max(
      0.01,
      Math.min(1.5, (opts.volume ?? meta?.volume ?? 1.0) * (opts.isMusic ? 0.45 : 0.85))
    );
    const fadeIn = Math.max(0, Math.min(span * 0.48, opts.fadeInSec ?? meta?.fadeInSec ?? 0));
    const fadeOut = Math.max(0, Math.min(span * 0.48, opts.fadeOutSec ?? meta?.fadeOutSec ?? 0));
    const maxDur = opts.maxDurationSec && opts.maxDurationSec > 0 ? opts.maxDurationSec : 0;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;

    const envGain = ctx.createGain();
    const duckGain = ctx.createGain();
    duckGain.gain.setValueAtTime(1, ctx.currentTime);

    const now = ctx.currentTime;
    if (fadeIn > 0.005) {
      envGain.gain.setValueAtTime(0.0001, now);
      envGain.gain.linearRampToValueAtTime(targetGain, now + fadeIn);
    } else {
      envGain.gain.setValueAtTime(targetGain, now);
    }

    src.connect(envGain);
    envGain.connect(duckGain);
    duckGain.connect(ctx.destination);

    let rafId: number | null = null;
    let maxDurTimer: number | null = null;
    let duckTimer: number | null = null;
    let stopped = false;

    if (opts.isMusic) {
      duckTimer = window.setInterval(() => {
        if (!this.ctx || stopped) return;
        const t = this.ctx.currentTime;
        const targetDuck = this.activeVoice ? 0.32 : 1.0;
        duckGain.gain.setTargetAtTime(targetDuck, t, 0.08);
      }, 120);
    }

    if (opts.onProgress) {
      const startedPerf = performance.now();
      const tickProgress = () => {
        if (stopped) return;
        const elapsed = ((performance.now() - startedPerf) / 1000) * rate;
        const pos = shouldLoop ? trimStart + (elapsed % span) : Math.min(trimEnd, trimStart + elapsed);
        opts.onProgress?.(pos);
        if (shouldLoop || trimStart + elapsed < trimEnd) {
          rafId = window.requestAnimationFrame(tickProgress);
        }
      };
      rafId = window.requestAnimationFrame(tickProgress);
    }

    const cleanupNodes = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (maxDurTimer !== null) {
        window.clearTimeout(maxDurTimer);
        maxDurTimer = null;
      }
      if (duckTimer !== null) {
        window.clearInterval(duckTimer);
        duckTimer = null;
      }
      if (this.activeChannels.get(channelKey)?.token === myToken) {
        this.activeChannels.delete(channelKey);
      }
      try {
        src.disconnect();
        envGain.disconnect();
        duckGain.disconnect();
      } catch {
        // already disconnected
      }
    };

    const stopPlayback = (fadeSec = 0.05) => {
      if (stopped) return;
      stopped = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (maxDurTimer !== null) {
        window.clearTimeout(maxDurTimer);
        maxDurTimer = null;
      }
      if (duckTimer !== null) {
        window.clearInterval(duckTimer);
        duckTimer = null;
      }
      const f = Math.max(0.015, fadeSec);
      const tNow = ctx.currentTime;
      try {
        envGain.gain.cancelScheduledValues(tNow);
        envGain.gain.setValueAtTime(Math.max(0.0001, envGain.gain.value), tNow);
        envGain.gain.linearRampToValueAtTime(0.0001, tNow + f);
        src.stop(tNow + f + 0.02);
      } catch {
        cleanupNodes();
      }
    };

    const channelRecord: ActiveChannelPlayback = {
      key: channelKey,
      token: myToken,
      isMusic: Boolean(opts.isMusic),
      stop: stopPlayback,
    };
    this.activeChannels.set(channelKey, channelRecord);

    src.onended = () => {
      const wasStopped = stopped;
      stopped = true;
      cleanupNodes();
      if (!wasStopped) {
        opts.onEnded?.();
      }
    };

    if (shouldLoop) {
      src.loop = true;
      src.loopStart = trimStart;
      src.loopEnd = trimEnd;
      src.start(now, trimStart);
      if (maxDur > 0) {
        const stopAtMs = Math.max(40, maxDur * 1000);
        const fadeMs = Math.min(stopAtMs * 0.45, Math.max(40, fadeOut * 1000));
        maxDurTimer = window.setTimeout(() => {
          stopPlayback(fadeMs / 1000);
        }, Math.max(20, stopAtMs - fadeMs));
      }
    } else {
      const playSpan = maxDur > 0 ? Math.min(span / rate, maxDur) : span / rate;
      if (fadeOut > 0.005 && playSpan > fadeOut + 0.02) {
        const fadeStart = now + playSpan - fadeOut;
        envGain.gain.setValueAtTime(targetGain, fadeStart);
        envGain.gain.linearRampToValueAtTime(0.0001, now + playSpan);
      }
      src.start(now, trimStart, playSpan * rate);
    }

    return true;
  }

  /**
   * Plays a level gameplay event sound (coin, hit, door, portal, jump, step),
   * preferring custom mapped SFX clips from the Audio Library when assigned.
   */
  public playLevelEventSound(slot: LevelSfxSlot, fallback: SoundEffect) {
    if (this.muted) return;
    const customId = this.customSfxMap[slot];
    if (customId) {
      void this.playClip(customId, { channelKey: `slot_${slot}_${++this.channelTokenCounter}` }).then((ok) => {
        if (!ok) this.playSound(fallback);
      });
      return;
    }
    this.playSound(fallback);
  }

  public playSound(effect: SoundEffect) {
    if (this.muted || effect === 'none') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const tone = (
      freq: number,
      endFreq: number,
      dur: number,
      type: OscillatorType = 'sine',
      vol = 0.14,
      delay = 0
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + delay + dur);
      }
      gain.gain.setValueAtTime(0.001, now + delay);
      gain.gain.linearRampToValueAtTime(vol, now + delay + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    switch (effect) {
      case 'coin':
        tone(987.77, 987.77, 0.08, 'sine', 0.14, 0);
        tone(1318.51, 1318.51, 0.2, 'sine', 0.14, 0.07);
        break;
      case 'chime':
        tone(880, 880, 0.35, 'triangle', 0.14, 0);
        tone(1320, 1320, 0.4, 'sine', 0.09, 0.04);
        break;
      case 'hit':
        tone(170, 52, 0.14, 'sawtooth', 0.18, 0);
        break;
      case 'hurt':
        tone(310, 110, 0.2, 'square', 0.14, 0);
        break;
      case 'jump':
        tone(240, 540, 0.14, 'sine', 0.12, 0);
        break;
      case 'step':
        tone(130, 75, 0.05, 'triangle', 0.05, 0);
        break;
      case 'creak':
        tone(220, 290, 0.25, 'sawtooth', 0.08, 0);
        tone(280, 195, 0.22, 'triangle', 0.08, 0.15);
        break;
      case 'whoosh':
        tone(420, 160, 0.28, 'sine', 0.11, 0);
        tone(680, 260, 0.25, 'triangle', 0.07, 0.03);
        break;
      case 'sparkle':
        tone(1046, 1568, 0.12, 'sine', 0.1, 0);
        tone(1318, 1975, 0.14, 'sine', 0.1, 0.07);
        tone(1568, 2093, 0.18, 'sine', 0.09, 0.14);
        break;
      case 'fanfare':
        tone(523.25, 523.25, 0.12, 'triangle', 0.14, 0);
        tone(659.25, 659.25, 0.12, 'triangle', 0.14, 0.12);
        tone(783.99, 783.99, 0.14, 'triangle', 0.14, 0.24);
        tone(1046.5, 1046.5, 0.42, 'triangle', 0.16, 0.38);
        break;
      case 'splash': {
        let buf = this.splashNoiseBuffer;
        if (!buf || buf.sampleRate !== ctx.sampleRate) {
          const bufLen = Math.floor(ctx.sampleRate * 0.22);
          buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < bufLen; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.36));
          }
          this.splashNoiseBuffer = buf;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(920, now);
        filter.frequency.exponentialRampToValueAtTime(340, now + 0.2);
        filter.Q.value = 1.4;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(now);
        tone(320, 560, 0.09, 'sine', 0.06, 0.02);
        tone(440, 720, 0.08, 'sine', 0.045, 0.07);
        break;
      }
      case 'chop': {
        let buf = this.chopNoiseBuffer;
        if (!buf || buf.sampleRate !== ctx.sampleRate) {
          const bufLen = Math.floor(ctx.sampleRate * 0.11);
          buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < bufLen; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.22));
          }
          this.chopNoiseBuffer = buf;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(640, now);
        filter.frequency.exponentialRampToValueAtTime(220, now + 0.1);
        filter.Q.value = 1.8;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start(now);
        tone(195, 72, 0.09, 'triangle', 0.2, 0);
        tone(340, 140, 0.06, 'sawtooth', 0.08, 0.015);
        break;
      }
      case 'bite':
        tone(380, 210, 0.09, 'sine', 0.15, 0);
        tone(760, 1180, 0.11, 'triangle', 0.13, 0.05);
        tone(1040, 1420, 0.14, 'sine', 0.11, 0.12);
        break;
      case 'reel':
        for (let i = 0; i < 6; i++) {
          tone(520 + i * 75, 480 + i * 75, 0.035, 'triangle', 0.08, i * 0.045);
        }
        break;
      case 'bark': {
        // Playful two-syllable dog "arf! arf!" formant burst
        const barkSyllable = (delay: number, baseHz: number) => {
          tone(baseHz, baseHz * 0.56, 0.085, 'sawtooth', 0.14, delay);
          tone(baseHz * 1.48, baseHz * 0.85, 0.065, 'triangle', 0.1, delay + 0.008);
        };
        barkSyllable(0, 395);
        barkSyllable(0.145, 435);
        break;
      }
      case 'whinny': {
        // Cheerful multi-syllable horse nicker / whinny formant glide
        tone(420, 790, 0.16, 'sawtooth', 0.095, 0);
        tone(610, 940, 0.14, 'triangle', 0.11, 0.02);
        tone(820, 560, 0.18, 'sawtooth', 0.085, 0.15);
        tone(560, 410, 0.16, 'triangle', 0.09, 0.28);
        tone(450, 360, 0.12, 'sine', 0.075, 0.4);
        break;
      }
      case 'crunch': {
        // Crisp 2-bite juicy apple crunch
        for (let b = 0; b < 2; b++) {
          const delay = b * 0.17;
          const len = Math.floor(ctx.sampleRate * 0.08);
          const buf = ctx.createBuffer(1, len, ctx.sampleRate);
          const data = buf.getChannelData(0);
          for (let i = 0; i < len; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
          }
          const src = ctx.createBufferSource();
          src.buffer = buf;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1450 + b * 180, now + delay);
          filter.frequency.exponentialRampToValueAtTime(620, now + delay + 0.075);
          filter.Q.value = 1.6;
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.24, now + delay);
          gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.08);
          src.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          src.start(now + delay);
          tone(340 + b * 40, 190, 0.055, 'triangle', 0.12, delay);
        }
        break;
      }
      case 'hoof': {
        // Soft rhythmic turf/cobble hoofbeat thud
        tone(165, 62, 0.065, 'triangle', 0.16, 0);
        tone(290, 120, 0.04, 'sine', 0.07, 0.004);
        break;
      }
    }
  }

  public playMusicTrack(opts: PlayMusicTrackOptions) {
    if (this.muted) {
      this.stopMusic(0);
      return;
    }
    const sig = `${opts.clipId ?? ''}|${opts.mood ?? 'none'}|${opts.sourceKey ?? ''}|${opts.loop ?? true}|${opts.maxDurationSec ?? 0}`;
    if (this.activeMusicSignature === sig) return;

    if (this.activeMusicMaxTimer !== null) {
      window.clearTimeout(this.activeMusicMaxTimer);
      this.activeMusicMaxTimer = null;
    }

    if (opts.clipId) {
      this.stopSynthMusicTimer();
      this.activeMusicSignature = sig;
      void this.playClip(opts.clipId, {
        channelKey: this.activeMusicClipChannelKey,
        loop: opts.loop ?? true,
        volume: opts.volume ?? 0.9,
        fadeInSec: opts.fadeInSec ?? 0.65,
        fadeOutSec: opts.fadeOutSec ?? 0.65,
        maxDurationSec: opts.maxDurationSec,
        isMusic: true,
      }).then((ok) => {
        if (!ok && opts.mood && opts.mood !== 'none') {
          this.activeMusicSignature = null;
          this.startMusic(opts.mood);
        }
      });
      return;
    }

    const mood = opts.mood ?? 'none';
    if (mood === 'none') {
      this.stopMusic(opts.fadeOutSec ?? 0.35);
      return;
    }

    this.stopChannel(this.activeMusicClipChannelKey, opts.fadeOutSec ?? 0.35);
    this.activeMusicSignature = sig;
    this.startMusic(mood);
    if (opts.maxDurationSec && opts.maxDurationSec > 0) {
      this.activeMusicMaxTimer = window.setTimeout(() => {
        this.stopMusic(opts.fadeOutSec ?? 0.5);
      }, opts.maxDurationSec * 1000);
    }
  }

  private stopSynthMusicTimer() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.currentMood = 'none';
  }

  public startMusic(mood: MusicMood) {
    if (this.muted || mood === 'none') {
      this.stopMusic();
      return;
    }
    if (this.currentMood === mood && this.musicTimer !== null) return;
    this.stopChannel(this.activeMusicClipChannelKey, 0.35);
    this.stopSynthMusicTimer();
    this.currentMood = mood;
    this.step = 0;

    const scales: Record<Exclude<MusicMood, 'none'>, { notes: number[]; tempoMs: number; wave: OscillatorType; vol: number }> = {
      calm: { notes: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63], tempoMs: 620, wave: 'sine', vol: 0.045 },
      adventure: { notes: [293.66, 369.99, 440.0, 587.33, 440.0, 392.0, 329.63, 440.0], tempoMs: 360, wave: 'triangle', vol: 0.05 },
      tense: { notes: [196.0, 207.65, 196.0, 233.08, 185.0, 196.0], tempoMs: 420, wave: 'sawtooth', vol: 0.025 },
      battle: { notes: [220.0, 261.63, 329.63, 293.66, 220.0, 349.23, 329.63, 246.94], tempoMs: 240, wave: 'square', vol: 0.03 },
      mystery: { notes: [246.94, 293.66, 369.99, 466.16, 369.99, 293.66], tempoMs: 560, wave: 'sine', vol: 0.04 },
      triumph: { notes: [261.63, 329.63, 392.0, 523.25, 659.25, 523.25, 392.0, 523.25], tempoMs: 320, wave: 'triangle', vol: 0.055 },
    };

    const config = scales[mood];
    this.musicTimer = window.setInterval(() => {
      if (this.muted) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running') return;
      const freq = config.notes[this.step % config.notes.length];
      this.step++;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = config.wave;
      osc.frequency.setValueAtTime(freq, now);
      const dur = (config.tempoMs / 1000) * 0.85;
      const duckMult = this.activeVoice ? 0.32 : 1.0;
      const noteVol = Math.max(0.002, config.vol * duckMult);
      gain.gain.setValueAtTime(0.0005, now);
      gain.gain.linearRampToValueAtTime(noteVol, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }, config.tempoMs);
  }

  public playThunderclap(intensity = 0.85) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const clamped = Math.max(0.2, Math.min(1.25, intensity));
      const dur = 2.9 + Math.random() * 1.4;
      const sampleCount = Math.floor(ctx.sampleRate * dur);
      const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      // Brown/pink low-rumble noise with rolling thunder secondary peaks
      let last = 0;
      const p1 = 0.08 + Math.random() * 0.08;
      const p2 = 0.32 + Math.random() * 0.16;
      const p3 = 0.58 + Math.random() * 0.15;
      for (let i = 0; i < sampleCount; i++) {
        const t = i / sampleCount;
        const white = Math.random() * 2 - 1;
        last = (last + 0.035 * white) / 1.035;
        const crack = Math.exp(-Math.pow((t - 0.025) / 0.035, 2)) * 1.45;
        const roll1 = Math.exp(-Math.pow((t - p1) / 0.12, 2)) * 1.0;
        const roll2 = Math.exp(-Math.pow((t - p2) / 0.17, 2)) * 0.72;
        const roll3 = Math.exp(-Math.pow((t - p3) / 0.22, 2)) * 0.42;
        const fade = Math.pow(Math.max(0, 1 - t), 1.35);
        data[i] = (last * 3.4 + white * 0.14 * crack) * (crack + roll1 + roll2 + roll3) * fade;
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(520, now);
      lowpass.frequency.exponentialRampToValueAtTime(115, now + dur * 0.78);
      lowpass.Q.value = 1.2;

      const gain = ctx.createGain();
      const peak = 0.22 * clamped;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.055);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);

      src.connect(lowpass);
      lowpass.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + dur + 0.05);
    } catch {
      // Ignore Web Audio errors when autoplay is blocked
    }
  }

  public unlock() {
    this.ensureContext();
  }

  public stopMusic(fadeOutSec = 0.25) {
    this.stopSynthMusicTimer();
    this.stopChannel(this.activeMusicClipChannelKey, fadeOutSec);
    if (this.activeMusicMaxTimer !== null) {
      window.clearTimeout(this.activeMusicMaxTimer);
      this.activeMusicMaxTimer = null;
    }
    this.activeMusicSignature = null;
  }
}

export const AudioEngine = new MakerAudioEngine();
