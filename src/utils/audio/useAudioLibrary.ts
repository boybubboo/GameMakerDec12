import { useCallback, useEffect, useState } from 'react';
import type { AudioClipMeta } from '../../types/maker';
import {
  AUDIO_VAULT_CHANGED_EVENT,
  ensureStarterAudioLibrary,
  listAudioMetas,
} from './audioVault';

let cachedClips: AudioClipMeta[] | null = null;

export function useAudioLibrary() {
  const [clips, setClips] = useState<AudioClipMeta[]>(() => cachedClips ?? []);
  const [loading, setLoading] = useState<boolean>(cachedClips === null);

  const refresh = useCallback(async (forceRestoreStarters = false) => {
    try {
      const list = forceRestoreStarters
        ? await ensureStarterAudioLibrary(true)
        : cachedClips === null
          ? await ensureStarterAudioLibrary(false)
          : await listAudioMetas();
      cachedClips = list;
      setClips(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh(false);
    const onChanged = () => {
      void listAudioMetas().then((list) => {
        cachedClips = list;
        setClips(list);
      });
    };
    window.addEventListener(AUDIO_VAULT_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(AUDIO_VAULT_CHANGED_EVENT, onChanged);
  }, [refresh]);

  return {
    clips,
    loading,
    refresh,
    restoreStarterLibrary: () => refresh(true),
  };
}
