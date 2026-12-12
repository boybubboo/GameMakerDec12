import React, { useEffect, useRef, useState } from 'react';
import { Gamepad2, RotateCcw, Sliders, Sparkles, Volume2, X } from 'lucide-react';
import {
  ALL_GAMEPAD_BUTTONS,
  GAMEPAD_ACTION_META,
  GamepadActionId,
  GamepadButtonIndex,
  GamepadInputPoller,
  GamepadLabelStyle,
  GamepadSettings,
  cloneDefaultGamepadSettings,
  getGamepadButtonLabel,
  pulseGamepadRumble,
} from '../../../utils/runtime/gamepadController';
import { AudioEngine } from '../../../utils/audio/audio';

export interface GamepadSettingsModalProps {
  isOpen: boolean;
  connectedName: string | null;
  settings: GamepadSettings;
  onUpdateSettings: (next: GamepadSettings) => void;
  onClose: () => void;
}

export const GamepadSettingsModal: React.FC<GamepadSettingsModalProps> = ({
  isOpen,
  connectedName,
  settings,
  onUpdateSettings,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'bindings' | 'sticks'>('bindings');
  const [listeningSlot, setListeningSlot] = useState<{
    action: GamepadActionId;
    slot: 'primary' | 'secondary';
  } | null>(null);
  const [livePreview, setLivePreview] = useState<{
    connected: boolean;
    name: string;
    lx: number;
    ly: number;
    rx: number;
    ry: number;
    pressedButtons: GamepadButtonIndex[];
  }>({
    connected: Boolean(connectedName),
    name: connectedName ?? '',
    lx: 0,
    ly: 0,
    rx: 0,
    ry: 0,
    pressedButtons: [],
  });

  const pollerRef = useRef<GamepadInputPoller | null>(null);
  if (!pollerRef.current) {
    pollerRef.current = new GamepadInputPoller();
  }
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const listeningRef = useRef(listeningSlot);
  listeningRef.current = listeningSlot;

  useEffect(() => {
    if (!isOpen) {
      setListeningSlot(null);
      return;
    }

    let rafId = 0;
    const loop = () => {
      const poller = pollerRef.current;
      if (poller) {
        const frame = poller.poll(settingsRef.current);
        const pressed: GamepadButtonIndex[] = [];
        for (const btn of ALL_GAMEPAD_BUTTONS) {
          if (frame.isDown(btn)) {
            pressed.push(btn);
          }
        }
        setLivePreview({
          connected: frame.connected,
          name: frame.name,
          lx: frame.lx,
          ly: frame.ly,
          rx: frame.rx,
          ry: frame.ry,
          pressedButtons: pressed,
        });

        // If waiting for the player to press a button to bind an action, capture it immediately
        const target = listeningRef.current;
        if (target) {
          const justBtn = frame.firstJustPressedButton();
          if (justBtn !== null) {
            const cur = settingsRef.current;
            const prevBinding = cur.bindings[target.action];
            const updated: GamepadSettings = {
              ...cur,
              bindings: {
                ...cur.bindings,
                [target.action]: {
                  ...prevBinding,
                  [target.slot]: justBtn,
                },
              },
            };
            onUpdateSettings(updated);
            setListeningSlot(null);
            AudioEngine.playSound('chime');
            pulseGamepadRumble(60, 0.3, 0.5);
          }
        }
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, onUpdateSettings]);

  if (!isOpen) return null;

  const displayControllerName =
    livePreview.name || connectedName || 'No controller detected (press any button)';

  const handleSelectButton = (
    action: GamepadActionId,
    slot: 'primary' | 'secondary',
    value: string
  ) => {
    const parsed = value === 'none' ? null : (Number(value) as GamepadButtonIndex);
    const next: GamepadSettings = {
      ...settings,
      bindings: {
        ...settings.bindings,
        [action]: {
          ...settings.bindings[action],
          [slot]: parsed,
        },
      },
    };
    onUpdateSettings(next);
    if (
      listeningSlot &&
      listeningSlot.action === action &&
      listeningSlot.slot === slot
    ) {
      setListeningSlot(null);
    }
  };

  const handleResetDefaults = () => {
    const defaults = cloneDefaultGamepadSettings();
    onUpdateSettings(defaults);
    setListeningSlot(null);
    AudioEngine.playSound('chime');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-[#151822] text-slate-900 dark:text-[#F3F5FA] border border-slate-200/80 dark:border-white/[0.12] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#1A1E2B]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Gamepad2 size={20} />
            </div>
            <div>
              <h2 className="text-base font-black tracking-tight">
                Game Controller Settings & Button Assignments
              </h2>
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    livePreview.connected || connectedName ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span className="font-semibold">{displayControllerName}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="px-3 py-1.5 rounded-xl bg-slate-200/70 dark:bg-white/[0.07] hover:bg-slate-300/70 dark:hover:bg-white/[0.13] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
              title="Reset all controller settings and button bindings to default"
            >
              <RotateCcw size={13} />
              <span>Reset Defaults</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl bg-slate-200/70 dark:bg-white/[0.07] hover:bg-slate-300/70 dark:hover:bg-white/[0.14] flex items-center justify-center transition-colors"
              title="Close (Esc)"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Live Stick & Button Tester Strip */}
        <div className="px-6 py-3 bg-slate-100/80 dark:bg-[#11141D] border-b border-slate-200/60 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* Left Stick Visualizer */}
            <div className="flex items-center gap-2">
              <div className="relative w-10 h-10 rounded-full bg-slate-200 dark:bg-[#1D2231] border border-slate-300 dark:border-white/15 flex items-center justify-center">
                <div
                  className="w-3.5 h-3.5 rounded-full bg-emerald-400 shadow"
                  style={{
                    transform: `translate(${(livePreview.lx * 11).toFixed(1)}px, ${(
                      livePreview.ly * 11
                    ).toFixed(1)}px)`,
                  }}
                />
              </div>
              <div className="text-[11px] leading-tight">
                <div className="font-extrabold text-slate-700 dark:text-slate-200">Left Stick</div>
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {livePreview.lx.toFixed(2)}, {livePreview.ly.toFixed(2)}
                </div>
              </div>
            </div>

            {/* Right Stick Visualizer */}
            <div className="flex items-center gap-2">
              <div className="relative w-10 h-10 rounded-full bg-slate-200 dark:bg-[#1D2231] border border-slate-300 dark:border-white/15 flex items-center justify-center">
                <div
                  className="w-3.5 h-3.5 rounded-full bg-sky-400 shadow"
                  style={{
                    transform: `translate(${(livePreview.rx * 11).toFixed(1)}px, ${(
                      livePreview.ry * 11
                    ).toFixed(1)}px)`,
                  }}
                />
              </div>
              <div className="text-[11px] leading-tight">
                <div className="font-extrabold text-slate-700 dark:text-slate-200">Right Stick</div>
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {livePreview.rx.toFixed(2)}, {livePreview.ry.toFixed(2)}
                </div>
              </div>
            </div>
          </div>

          {/* Live Pressed Buttons Readout & Label Style Picker */}
          <div className="flex items-center gap-3">
            <div className="text-xs flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-slate-400 font-semibold">Pressed:</span>
              {livePreview.pressedButtons.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {livePreview.pressedButtons.map((b) => (
                    <span
                      key={b}
                      className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-extrabold"
                    >
                      {getGamepadButtonLabel(b, settings.labelStyle, displayControllerName)}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-slate-400 dark:text-slate-500 italic text-[11px]">None</span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Labels:
              </span>
              <select
                value={settings.labelStyle}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    labelStyle: e.target.value as GamepadLabelStyle,
                  })
                }
                className="px-2 py-1 rounded-lg bg-white dark:bg-[#1E2332] border border-slate-300 dark:border-white/15 text-xs font-bold"
              >
                <option value="auto">Auto-Detect</option>
                <option value="xbox">Xbox (A / B / X / Y)</option>
                <option value="playstation">PlayStation (✕ / ◯ / ▢ / △)</option>
                <option value="switch">Switch (B / A / Y / X)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-2 px-6 pt-3 border-b border-slate-200/60 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => setActiveTab('bindings')}
            className={`px-4 py-2 text-xs font-extrabold rounded-t-xl border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'bindings'
                ? 'border-emerald-400 text-emerald-500 dark:text-emerald-400 bg-emerald-500/10'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
            }`}
          >
            <Gamepad2 size={14} />
            <span>Button Assignments</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sticks')}
            className={`px-4 py-2 text-xs font-extrabold rounded-t-xl border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'sticks'
                ? 'border-sky-400 text-sky-500 dark:text-sky-400 bg-sky-500/10'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-white'
            }`}
          >
            <Sliders size={14} />
            <span>Sticks, Camera & Rumble</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
          {activeTab === 'bindings' ? (
            <>
              <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-100/70 dark:bg-white/[0.04] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span>
                  Click <strong>Capture</strong> and press any button on your controller to assign
                  it, or choose any button directly from the dropdown menu.
                </span>
                {listeningSlot && (
                  <button
                    type="button"
                    onClick={() => setListeningSlot(null)}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-300 text-[11px] font-bold whitespace-nowrap"
                  >
                    Cancel Capture
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-200/60 dark:divide-white/[0.07] border border-slate-200/70 dark:border-white/[0.08] rounded-2xl overflow-hidden">
                {GAMEPAD_ACTION_META.map((action) => {
                  const binding = settings.bindings[action.id];
                  const isListeningPrimary =
                    listeningSlot?.action === action.id && listeningSlot.slot === 'primary';
                  const isListeningSecondary =
                    listeningSlot?.action === action.id && listeningSlot.slot === 'secondary';

                  return (
                    <div
                      key={action.id}
                      className="p-3.5 bg-white dark:bg-[#171B26] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {action.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {action.description}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {/* Primary Binding */}
                        <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#202636] p-1 rounded-xl border border-slate-200/80 dark:border-white/10">
                          <button
                            type="button"
                            onClick={() =>
                              setListeningSlot(
                                isListeningPrimary
                                  ? null
                                  : { action: action.id, slot: 'primary' }
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-colors ${
                              isListeningPrimary
                                ? 'bg-amber-500 text-slate-950 animate-pulse'
                                : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                            }`}
                            title="Click then press a button on your controller"
                          >
                            {isListeningPrimary ? 'Press Button…' : 'Capture'}
                          </button>
                          <select
                            value={binding.primary === null ? 'none' : String(binding.primary)}
                            onChange={(e) =>
                              handleSelectButton(action.id, 'primary', e.target.value)
                            }
                            className="bg-transparent text-xs font-bold px-1.5 py-1 focus:outline-none"
                            aria-label={`${action.label} Primary Button`}
                          >
                            <option value="none" className="bg-white dark:bg-[#1E2332]">
                              Unbound
                            </option>
                            {ALL_GAMEPAD_BUTTONS.map((btn) => (
                              <option
                                key={btn}
                                value={String(btn)}
                                className="bg-white dark:bg-[#1E2332]"
                              >
                                {getGamepadButtonLabel(
                                  btn,
                                  settings.labelStyle,
                                  displayControllerName
                                )}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Secondary Binding */}
                        <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#202636] p-1 rounded-xl border border-slate-200/80 dark:border-white/10">
                          <button
                            type="button"
                            onClick={() =>
                              setListeningSlot(
                                isListeningSecondary
                                  ? null
                                  : { action: action.id, slot: 'secondary' }
                              )
                            }
                            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                              isListeningSecondary
                                ? 'bg-amber-500 text-slate-950 animate-pulse'
                                : 'bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-slate-300'
                            }`}
                            title="Click then press a secondary button on your controller"
                          >
                            {isListeningSecondary ? 'Press Button…' : 'Alt'}
                          </button>
                          <select
                            value={binding.secondary === null ? 'none' : String(binding.secondary)}
                            onChange={(e) =>
                              handleSelectButton(action.id, 'secondary', e.target.value)
                            }
                            className="bg-transparent text-xs font-semibold px-1.5 py-1 focus:outline-none text-slate-600 dark:text-slate-300"
                            aria-label={`${action.label} Secondary Button`}
                          >
                            <option value="none" className="bg-white dark:bg-[#1E2332]">
                              None
                            </option>
                            {ALL_GAMEPAD_BUTTONS.map((btn) => (
                              <option
                                key={btn}
                                value={String(btn)}
                                className="bg-white dark:bg-[#1E2332]"
                              >
                                {getGamepadButtonLabel(
                                  btn,
                                  settings.labelStyle,
                                  displayControllerName
                                )}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Analog Stick Deadzones & Sensitivity */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1A1F2E] border border-slate-200/70 dark:border-white/[0.08] space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Analog Sticks & Camera Sensitivity
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Left Stick Deadzone</span>
                      <span className="text-emerald-400 font-mono">
                        {Math.round(settings.leftDeadzone * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.4}
                      step={0.01}
                      value={settings.leftDeadzone}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          leftDeadzone: Number(e.target.value),
                        })
                      }
                      className="w-full accent-emerald-400"
                    />
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Increase if your hero drifts when the stick is centered.
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Right Stick Deadzone</span>
                      <span className="text-sky-400 font-mono">
                        {Math.round(settings.rightDeadzone * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.4}
                      step={0.01}
                      value={settings.rightDeadzone}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          rightDeadzone: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Increase if the camera slowly rotates on its own.
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Camera Horizontal Speed (X)</span>
                      <span className="text-sky-400 font-mono">
                        {settings.lookSensitivityX.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={2.5}
                      step={0.05}
                      value={settings.lookSensitivityX}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          lookSensitivityX: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Camera Vertical Speed (Y)</span>
                      <span className="text-sky-400 font-mono">
                        {settings.lookSensitivityY.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.35}
                      max={2.5}
                      step={0.05}
                      value={settings.lookSensitivityY}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          lookSensitivityY: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                </div>

                {/* Stick & Camera Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#141824] border border-slate-200/70 dark:border-white/[0.07] cursor-pointer">
                    <div>
                      <div className="text-xs font-bold">Invert Camera Y-Axis</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Pull stick down to look up
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.invertLookY}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, invertLookY: e.target.checked })
                      }
                      className="w-4 h-4 accent-emerald-400"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#141824] border border-slate-200/70 dark:border-white/[0.07] cursor-pointer">
                    <div>
                      <div className="text-xs font-bold">Invert Camera X-Axis</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Reverse left/right camera orbit
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.invertLookX}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, invertLookX: e.target.checked })
                      }
                      className="w-4 h-4 accent-emerald-400"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#141824] border border-slate-200/70 dark:border-white/[0.07] cursor-pointer">
                    <div>
                      <div className="text-xs font-bold">D-Pad Hero Movement</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Allow D-Pad to move hero like Left Stick
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.dpadMovement}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, dpadMovement: e.target.checked })
                      }
                      className="w-4 h-4 accent-emerald-400"
                    />
                  </label>

                  <label className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#141824] border border-slate-200/70 dark:border-white/[0.07] cursor-pointer">
                    <div>
                      <div className="text-xs font-bold">Swap Left & Right Sticks</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Southpaw mode: Right stick moves, Left orbits
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.swapSticks}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, swapSticks: e.target.checked })
                      }
                      className="w-4 h-4 accent-emerald-400"
                    />
                  </label>
                </div>
              </div>

              {/* Triggers & Haptic Vibration */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#1A1F2E] border border-slate-200/70 dark:border-white/[0.08] space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Triggers & Haptic Rumble
                  </h3>
                  <button
                    type="button"
                    onClick={() => pulseGamepadRumble(160, 0.5, 0.85)}
                    className="px-3 py-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-xs font-extrabold inline-flex items-center gap-1.5"
                  >
                    <Sparkles size={13} />
                    <span>Test Rumble</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>LT / RT Trigger Press Threshold</span>
                      <span className="text-amber-400 font-mono">
                        {Math.round(settings.triggerThreshold * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.12}
                      max={0.85}
                      step={0.03}
                      value={settings.triggerThreshold}
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          triggerThreshold: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span>Vibration / Rumble Strength</span>
                      <span className="text-emerald-400 font-mono">
                        {settings.vibrationEnabled
                          ? `${Math.round(settings.vibrationIntensity * 100)}%`
                          : 'Off'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={settings.vibrationEnabled}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            vibrationEnabled: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-emerald-400"
                      />
                      <input
                        type="range"
                        min={0.2}
                        max={1.5}
                        step={0.05}
                        disabled={!settings.vibrationEnabled}
                        value={settings.vibrationIntensity}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            vibrationIntensity: Number(e.target.value),
                          })
                        }
                        className="w-full accent-emerald-400 disabled:opacity-40"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200/70 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#1A1E2B] flex items-center justify-between">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Settings save automatically to your browser and apply immediately in Play Mode.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#7C5CFF] hover:bg-[#6B4AE8] text-white text-xs font-extrabold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
