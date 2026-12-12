import type { PlayerTelemetry } from '../types/maker';

type LiveTelemetryListener = (telemetry: PlayerTelemetry | null) => void;

let currentLivePlayerTelemetry: PlayerTelemetry | null = null;
const liveTelemetryListeners = new Set<LiveTelemetryListener>();

export function getLivePlayerTelemetry(): PlayerTelemetry | null {
  return currentLivePlayerTelemetry;
}

export function publishLivePlayerTelemetry(telemetry: PlayerTelemetry | null): void {
  currentLivePlayerTelemetry = telemetry;
  liveTelemetryListeners.forEach((listener) => listener(telemetry));
}

export function subscribeLivePlayerTelemetry(listener: LiveTelemetryListener): () => void {
  liveTelemetryListeners.add(listener);
  return () => {
    liveTelemetryListeners.delete(listener);
  };
}
