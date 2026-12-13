import { useEffect, useState } from 'react';
import type { BuildingMaterialId, BuildingStylePackId } from '../types/maker';

export type LockedWindowStyle =
  | 'archedWindowWall'
  | 'shutteredWindowWall'
  | 'pictureBayWindowWall'
  | 'roundWindowWall';

export type WeatheringMoodId = 'fresh' | 'livedIn' | 'ancient';

export interface AiBuildingStyleLock {
  presetName?: string;
  stylePack: BuildingStylePackId;
  wallMaterial: BuildingMaterialId;
  roofMaterial: BuildingMaterialId;
  foundationMaterial: BuildingMaterialId;
  doorStyle: 'arched' | 'hobbit';
  windowStyle: LockedWindowStyle;
  weatheringMood: WeatheringMoodId;
  weathering: number;
  mossiness: number;
}

export const BUILDING_STYLE_LOCK_PRESETS: {
  id: string;
  label: string;
  lock: AiBuildingStyleLock;
}[] = [
  {
    id: 'ancientCastle',
    label: '🏰 Ancient Mossy Castle',
    lock: {
      presetName: 'Ancient Mossy Castle',
      stylePack: 'storybookStone',
      wallMaterial: 'mossyFieldstone',
      roofMaterial: 'blueScallopSlate',
      foundationMaterial: 'hewnStone',
      doorStyle: 'arched',
      windowStyle: 'archedWindowWall',
      weatheringMood: 'ancient',
      weathering: 0.82,
      mossiness: 0.72,
    },
  },
  {
    id: 'cozyCottage',
    label: '🏡 Cozy Thatch Cottage',
    lock: {
      presetName: 'Cozy Thatch Cottage',
      stylePack: 'woodlandCottage',
      wallMaterial: 'wattlePlaster',
      roofMaterial: 'mossyThatch',
      foundationMaterial: 'mossyFieldstone',
      doorStyle: 'hobbit',
      windowStyle: 'shutteredWindowWall',
      weatheringMood: 'livedIn',
      weathering: 0.52,
      mossiness: 0.48,
    },
  },
  {
    id: 'timberLodge',
    label: '🪵 Forest Timber Lodge',
    lock: {
      presetName: 'Forest Timber Lodge',
      stylePack: 'timberLodge',
      wallMaterial: 'roundLogs',
      roofMaterial: 'cedarShingle',
      foundationMaterial: 'randomCobble',
      doorStyle: 'arched',
      windowStyle: 'pictureBayWindowWall',
      weatheringMood: 'livedIn',
      weathering: 0.56,
      mossiness: 0.36,
    },
  },
  {
    id: 'ironFortress',
    label: '🚀 Dark Iron / Sci-Fi Outpost',
    lock: {
      presetName: 'Dark Iron / Sci-Fi Outpost',
      stylePack: 'storybookStone',
      wallMaterial: 'crackedSlate',
      roofMaterial: 'crackedSlate',
      foundationMaterial: 'dryStackStone',
      doorStyle: 'arched',
      windowStyle: 'roundWindowWall',
      weatheringMood: 'fresh',
      weathering: 0.25,
      mossiness: 0.08,
    },
  },
];

let currentStyleLock: AiBuildingStyleLock | null = null;
const listeners = new Set<() => void>();

export function getBuildingStyleLock(): AiBuildingStyleLock | null {
  return currentStyleLock;
}

export function setBuildingStyleLock(next: AiBuildingStyleLock | null): void {
  currentStyleLock = next ? { ...next } : null;
  listeners.forEach((fn) => fn());
}

export function useBuildingStyleLock(): AiBuildingStyleLock | null {
  const [val, setVal] = useState<AiBuildingStyleLock | null>(() => currentStyleLock);
  useEffect(() => {
    const sync = () => setVal(currentStyleLock);
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);
  return val;
}
