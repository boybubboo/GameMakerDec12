/**
 * HTML5 Gamepad API Poller, Configurable Settings, Button Remapping & Haptics for Play Mode
 * Supports Xbox, PlayStation (DualShock / DualSense), Nintendo Switch Pro,
 * Steam Deck, and generic standard-mapped USB/Bluetooth game controllers.
 */

export enum GamepadButtonIndex {
  /** A (Xbox) / Cross (PS) / B (Switch) — Jump / Confirm / Handbrake */
  South = 0,
  /** B (Xbox) / Circle (PS) / A (Switch) — Use / Interact / Block / Cancel */
  East = 1,
  /** X (Xbox) / Square (PS) / Y (Switch) — Attack / Swing Tool / Bow Draw */
  West = 2,
  /** Y (Xbox) / Triangle (PS) / X (Switch) — Magic / Misfit Power / Boost */
  North = 3,
  /** LB / L1 — Previous Hotbar Tool */
  LeftBumper = 4,
  /** RB / R1 — Next Hotbar Tool */
  RightBumper = 5,
  /** LT / L2 — Block / Interact / Reverse (Driving) */
  LeftTrigger = 6,
  /** RT / R2 — Attack / Bow Draw / Gas (Driving) */
  RightTrigger = 7,
  /** Back / View / Select / Share — Toggle Inventory Bag */
  Select = 8,
  /** Start / Menu / Options — Toggle Pause / Close Modal */
  Start = 9,
  /** L3 (Left Stick Click) — Dash / Dodge */
  LeftStickClick = 10,
  /** R3 (Right Stick Click) — Cycle Camera POV */
  RightStickClick = 11,
  /** D-Pad Up */
  DpadUp = 12,
  /** D-Pad Down */
  DpadDown = 13,
  /** D-Pad Left */
  DpadLeft = 14,
  /** D-Pad Right */
  DpadRight = 15,
}

export type GamepadActionId =
  | 'jump'
  | 'attack'
  | 'interact'
  | 'magic'
  | 'prevTool'
  | 'nextTool'
  | 'dash'
  | 'cameraPov'
  | 'inventory'
  | 'worldMap'
  | 'pause';

export interface GamepadActionBinding {
  primary: GamepadButtonIndex | null;
  secondary: GamepadButtonIndex | null;
}

export type GamepadLabelStyle = 'auto' | 'xbox' | 'playstation' | 'switch';

export interface GamepadSettings {
  labelStyle: GamepadLabelStyle;
  leftDeadzone: number;
  rightDeadzone: number;
  lookSensitivityX: number;
  lookSensitivityY: number;
  invertLookX: boolean;
  invertLookY: boolean;
  swapSticks: boolean;
  dpadMovement: boolean;
  triggerThreshold: number;
  vibrationEnabled: boolean;
  vibrationIntensity: number;
  bindings: Record<GamepadActionId, GamepadActionBinding>;
}

export const GAMEPAD_ACTION_META: {
  id: GamepadActionId;
  label: string;
  description: string;
}[] = [
  {
    id: 'jump',
    label: 'Jump / Climb / Glider',
    description: 'Jump, climb ladders, deploy glider, confirm dialogue & loot, or driving handbrake',
  },
  {
    id: 'attack',
    label: 'Attack / Tool / Bow',
    description: 'Swing weapon or tool, hold to draw bow & release to fire, or throw carried rock',
  },
  {
    id: 'interact',
    label: 'Use / Interact / Block',
    description: 'Talk to villagers, open chests/doors, pick up items, or hold to block in combat',
  },
  {
    id: 'magic',
    label: 'Magic / Misfit Power',
    description: 'Cast magic bolt, trigger active power, or hold for driving boost',
  },
  {
    id: 'prevTool',
    label: 'Previous Tool / Weapon',
    description: 'Cycle backward through equipped hotbar tools, weapons, and unarmed',
  },
  {
    id: 'nextTool',
    label: 'Next Tool / Weapon',
    description: 'Cycle forward through equipped hotbar tools, weapons, and unarmed',
  },
  {
    id: 'dash',
    label: 'Dash / Dodge',
    description: 'Quick burst dash or evasive roll',
  },
  {
    id: 'cameraPov',
    label: 'Cycle Camera View',
    description: 'Switch between Isometric, Front, Close, Face, and First-Person POV',
  },
  {
    id: 'inventory',
    label: 'Inventory Bag',
    description: 'Open or close your backpack and equipment modal',
  },
  {
    id: 'worldMap',
    label: 'World Map',
    description: 'Open or close the full-screen World Map',
  },
  {
    id: 'pause',
    label: 'Pause / Close Menu',
    description: 'Close any open modal or toggle the Pause menu',
  },
];

export const ALL_GAMEPAD_BUTTONS: GamepadButtonIndex[] = [
  GamepadButtonIndex.South,
  GamepadButtonIndex.East,
  GamepadButtonIndex.West,
  GamepadButtonIndex.North,
  GamepadButtonIndex.LeftBumper,
  GamepadButtonIndex.RightBumper,
  GamepadButtonIndex.LeftTrigger,
  GamepadButtonIndex.RightTrigger,
  GamepadButtonIndex.LeftStickClick,
  GamepadButtonIndex.RightStickClick,
  GamepadButtonIndex.Select,
  GamepadButtonIndex.Start,
  GamepadButtonIndex.DpadUp,
  GamepadButtonIndex.DpadDown,
  GamepadButtonIndex.DpadLeft,
  GamepadButtonIndex.DpadRight,
];

export const DEFAULT_GAMEPAD_SETTINGS: GamepadSettings = {
  labelStyle: 'auto',
  leftDeadzone: 0.16,
  rightDeadzone: 0.16,
  lookSensitivityX: 1.0,
  lookSensitivityY: 1.0,
  invertLookX: false,
  invertLookY: false,
  swapSticks: false,
  dpadMovement: true,
  triggerThreshold: 0.35,
  vibrationEnabled: true,
  vibrationIntensity: 1.0,
  bindings: {
    jump: { primary: GamepadButtonIndex.South, secondary: null },
    attack: { primary: GamepadButtonIndex.West, secondary: GamepadButtonIndex.RightTrigger },
    interact: { primary: GamepadButtonIndex.East, secondary: GamepadButtonIndex.LeftTrigger },
    magic: { primary: GamepadButtonIndex.North, secondary: null },
    prevTool: { primary: GamepadButtonIndex.LeftBumper, secondary: null },
    nextTool: { primary: GamepadButtonIndex.RightBumper, secondary: null },
    dash: { primary: GamepadButtonIndex.LeftStickClick, secondary: null },
    cameraPov: { primary: GamepadButtonIndex.RightStickClick, secondary: null },
    inventory: { primary: GamepadButtonIndex.Select, secondary: null },
    worldMap: { primary: null, secondary: null },
    pause: { primary: GamepadButtonIndex.Start, secondary: null },
  },
};

const STORAGE_KEY = 'maker_gamepad_settings_v1';

let cachedSettings: GamepadSettings | null = null;

export function cloneDefaultGamepadSettings(): GamepadSettings {
  return {
    ...DEFAULT_GAMEPAD_SETTINGS,
    bindings: {
      jump: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.jump },
      attack: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.attack },
      interact: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.interact },
      magic: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.magic },
      prevTool: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.prevTool },
      nextTool: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.nextTool },
      dash: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.dash },
      cameraPov: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.cameraPov },
      inventory: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.inventory },
      worldMap: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.worldMap },
      pause: { ...DEFAULT_GAMEPAD_SETTINGS.bindings.pause },
    },
  };
}

export function loadGamepadSettings(): GamepadSettings {
  if (cachedSettings) return cachedSettings;
  const fallback = cloneDefaultGamepadSettings();
  if (typeof window === 'undefined' || !window.localStorage) {
    cachedSettings = fallback;
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedSettings = fallback;
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<GamepadSettings>;
    const mergedBindings = { ...fallback.bindings };
    if (parsed.bindings && typeof parsed.bindings === 'object') {
      for (const meta of GAMEPAD_ACTION_META) {
        const entry = parsed.bindings[meta.id];
        if (entry && typeof entry === 'object') {
          mergedBindings[meta.id] = {
            primary:
              typeof entry.primary === 'number' && entry.primary >= 0 && entry.primary <= 15
                ? (entry.primary as GamepadButtonIndex)
                : entry.primary === null
                ? null
                : fallback.bindings[meta.id].primary,
            secondary:
              typeof entry.secondary === 'number' && entry.secondary >= 0 && entry.secondary <= 15
                ? (entry.secondary as GamepadButtonIndex)
                : entry.secondary === null
                ? null
                : fallback.bindings[meta.id].secondary,
          };
        }
      }
    }
    cachedSettings = {
      labelStyle:
        parsed.labelStyle === 'xbox' ||
        parsed.labelStyle === 'playstation' ||
        parsed.labelStyle === 'switch'
          ? parsed.labelStyle
          : 'auto',
      leftDeadzone:
        typeof parsed.leftDeadzone === 'number'
          ? Math.max(0.04, Math.min(0.45, parsed.leftDeadzone))
          : fallback.leftDeadzone,
      rightDeadzone:
        typeof parsed.rightDeadzone === 'number'
          ? Math.max(0.04, Math.min(0.45, parsed.rightDeadzone))
          : fallback.rightDeadzone,
      lookSensitivityX:
        typeof parsed.lookSensitivityX === 'number'
          ? Math.max(0.25, Math.min(3.0, parsed.lookSensitivityX))
          : fallback.lookSensitivityX,
      lookSensitivityY:
        typeof parsed.lookSensitivityY === 'number'
          ? Math.max(0.25, Math.min(3.0, parsed.lookSensitivityY))
          : fallback.lookSensitivityY,
      invertLookX: Boolean(parsed.invertLookX),
      invertLookY: Boolean(parsed.invertLookY),
      swapSticks: Boolean(parsed.swapSticks),
      dpadMovement:
        typeof parsed.dpadMovement === 'boolean' ? parsed.dpadMovement : fallback.dpadMovement,
      triggerThreshold:
        typeof parsed.triggerThreshold === 'number'
          ? Math.max(0.1, Math.min(0.85, parsed.triggerThreshold))
          : fallback.triggerThreshold,
      vibrationEnabled:
        typeof parsed.vibrationEnabled === 'boolean'
          ? parsed.vibrationEnabled
          : fallback.vibrationEnabled,
      vibrationIntensity:
        typeof parsed.vibrationIntensity === 'number'
          ? Math.max(0.1, Math.min(1.5, parsed.vibrationIntensity))
          : fallback.vibrationIntensity,
      bindings: mergedBindings,
    };
    return cachedSettings;
  } catch {
    cachedSettings = fallback;
    return fallback;
  }
}

export function saveGamepadSettings(next: GamepadSettings): GamepadSettings {
  cachedSettings = next;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function resolveEffectiveLabelStyle(
  style: GamepadLabelStyle,
  detectedName?: string | null
): 'xbox' | 'playstation' | 'switch' {
  if (style !== 'auto') return style;
  const lower = (detectedName || '').toLowerCase();
  if (lower.includes('playstation') || lower.includes('dualsense') || lower.includes('dualshock')) {
    return 'playstation';
  }
  if (lower.includes('switch') || lower.includes('nintendo') || lower.includes('joy-con')) {
    return 'switch';
  }
  return 'xbox';
}

export function getGamepadButtonLabel(
  btn: GamepadButtonIndex | null | undefined,
  style: GamepadLabelStyle = 'auto',
  detectedName?: string | null
): string {
  if (btn === null || btn === undefined) return 'Unbound';
  const effective = resolveEffectiveLabelStyle(style, detectedName);
  switch (btn) {
    case GamepadButtonIndex.South:
      return effective === 'playstation' ? '✕ Cross' : effective === 'switch' ? 'B' : 'A';
    case GamepadButtonIndex.East:
      return effective === 'playstation' ? '◯ Circle' : effective === 'switch' ? 'A' : 'B';
    case GamepadButtonIndex.West:
      return effective === 'playstation' ? '▢ Square' : effective === 'switch' ? 'Y' : 'X';
    case GamepadButtonIndex.North:
      return effective === 'playstation' ? '△ Triangle' : effective === 'switch' ? 'X' : 'Y';
    case GamepadButtonIndex.LeftBumper:
      return effective === 'playstation' ? 'L1' : effective === 'switch' ? 'L' : 'LB';
    case GamepadButtonIndex.RightBumper:
      return effective === 'playstation' ? 'R1' : effective === 'switch' ? 'R' : 'RB';
    case GamepadButtonIndex.LeftTrigger:
      return effective === 'playstation' ? 'L2' : effective === 'switch' ? 'ZL' : 'LT';
    case GamepadButtonIndex.RightTrigger:
      return effective === 'playstation' ? 'R2' : effective === 'switch' ? 'ZR' : 'RT';
    case GamepadButtonIndex.Select:
      return effective === 'playstation' ? 'Share' : effective === 'switch' ? '− Minus' : 'View / Back';
    case GamepadButtonIndex.Start:
      return effective === 'playstation' ? 'Options' : effective === 'switch' ? '+ Plus' : 'Menu / Start';
    case GamepadButtonIndex.LeftStickClick:
      return 'L3 (Left Stick)';
    case GamepadButtonIndex.RightStickClick:
      return 'R3 (Right Stick)';
    case GamepadButtonIndex.DpadUp:
      return 'D-Pad Up';
    case GamepadButtonIndex.DpadDown:
      return 'D-Pad Down';
    case GamepadButtonIndex.DpadLeft:
      return 'D-Pad Left';
    case GamepadButtonIndex.DpadRight:
      return 'D-Pad Right';
    default:
      return `Button ${btn}`;
  }
}

export interface GamepadFrameState {
  connected: boolean;
  index: number;
  name: string;
  /** Left analog stick + D-Pad combined (-1..1, radial deadzone applied) */
  lx: number;
  ly: number;
  /** Right analog stick (-1..1, radial deadzone applied) */
  rx: number;
  ry: number;
  /** Analog trigger values (0..1) */
  ltValue: number;
  rtValue: number;
  /** Whether the gamepad had any stick/button activity this frame */
  hasInputThisFrame: boolean;
  /** True while physical button is held down */
  isDown: (btn: GamepadButtonIndex) => boolean;
  /** True only on the frame the physical button transitioned from up -> down */
  justPressed: (btn: GamepadButtonIndex) => boolean;
  /** True only on the frame the physical button transitioned from down -> up */
  justReleased: (btn: GamepadButtonIndex) => boolean;
  /** Returns the first button index that was just pressed this frame, or null */
  firstJustPressedButton: () => GamepadButtonIndex | null;
  /** Action-level query using configurable primary/secondary bindings */
  isActionDown: (action: GamepadActionId, settings?: GamepadSettings) => boolean;
  /** True if either primary or secondary button for action was just pressed */
  justPressedAction: (action: GamepadActionId, settings?: GamepadSettings) => boolean;
  /** True if primary/secondary button was just released and neither remains held */
  justReleasedAction: (action: GamepadActionId, settings?: GamepadSettings) => boolean;
}

const MAX_BUTTONS = 17;

export function formatGamepadName(rawId: string): string {
  const id = (rawId || '').trim();
  if (!id) return 'Game Controller';
  const lower = id.toLowerCase();
  if (lower.includes('dualsense')) return 'DualSense Controller';
  if (lower.includes('dualshock') || lower.includes('wireless controller')) return 'PlayStation Controller';
  if (lower.includes('xbox')) return 'Xbox Controller';
  if (lower.includes('pro controller') || lower.includes('nintendo')) return 'Switch Pro Controller';
  if (lower.includes('steam') || lower.includes('deck')) return 'Steam Controller';
  if (lower.includes('8bitdo')) return '8BitDo Controller';
  const cleaned = id.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  return cleaned.length > 0 && cleaned.length <= 32 ? cleaned : 'Game Controller';
}

function applyRadialDeadzone(rawX: number, rawY: number, deadzone: number): [number, number] {
  const mag = Math.hypot(rawX, rawY);
  if (mag <= deadzone) return [0, 0];
  const scaled = Math.min(1, (mag - deadzone) / Math.max(0.05, 1 - deadzone));
  const inv = scaled / mag;
  return [rawX * inv, rawY * inv];
}

export class GamepadInputPoller {
  private prevButtons = new Uint8Array(MAX_BUTTONS);
  private currButtons = new Uint8Array(MAX_BUTTONS);
  private activeIndex = -1;
  private activeName = '';

  private readonly stateObj: GamepadFrameState = {
    connected: false,
    index: -1,
    name: '',
    lx: 0,
    ly: 0,
    rx: 0,
    ry: 0,
    ltValue: 0,
    rtValue: 0,
    hasInputThisFrame: false,
    isDown: (btn: GamepadButtonIndex) => this.currButtons[btn] === 1,
    justPressed: (btn: GamepadButtonIndex) =>
      this.currButtons[btn] === 1 && this.prevButtons[btn] === 0,
    justReleased: (btn: GamepadButtonIndex) =>
      this.currButtons[btn] === 0 && this.prevButtons[btn] === 1,
    firstJustPressedButton: () => {
      for (let i = 0; i < 16; i++) {
        if (this.currButtons[i] === 1 && this.prevButtons[i] === 0) {
          return i as GamepadButtonIndex;
        }
      }
      return null;
    },
    isActionDown: (action: GamepadActionId, settings?: GamepadSettings) => {
      const cfg = settings ?? loadGamepadSettings();
      const b = cfg.bindings[action];
      if (!b) return false;
      return (
        (b.primary !== null && this.currButtons[b.primary] === 1) ||
        (b.secondary !== null && this.currButtons[b.secondary] === 1)
      );
    },
    justPressedAction: (action: GamepadActionId, settings?: GamepadSettings) => {
      const cfg = settings ?? loadGamepadSettings();
      const b = cfg.bindings[action];
      if (!b) return false;
      const pJust =
        b.primary !== null && this.currButtons[b.primary] === 1 && this.prevButtons[b.primary] === 0;
      const sJust =
        b.secondary !== null &&
        this.currButtons[b.secondary] === 1 &&
        this.prevButtons[b.secondary] === 0;
      return pJust || sJust;
    },
    justReleasedAction: (action: GamepadActionId, settings?: GamepadSettings) => {
      const cfg = settings ?? loadGamepadSettings();
      const b = cfg.bindings[action];
      if (!b) return false;
      const stillDown =
        (b.primary !== null && this.currButtons[b.primary] === 1) ||
        (b.secondary !== null && this.currButtons[b.secondary] === 1);
      if (stillDown) return false;
      const pRel =
        b.primary !== null && this.currButtons[b.primary] === 0 && this.prevButtons[b.primary] === 1;
      const sRel =
        b.secondary !== null &&
        this.currButtons[b.secondary] === 0 &&
        this.prevButtons[b.secondary] === 1;
      return pRel || sRel;
    },
  };

  public poll(customSettings?: GamepadSettings): GamepadFrameState {
    const cfg = customSettings ?? loadGamepadSettings();
    for (let i = 0; i < MAX_BUTTONS; i++) {
      this.prevButtons[i] = this.currButtons[i];
      this.currButtons[i] = 0;
    }

    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      this.stateObj.connected = false;
      this.stateObj.index = -1;
      this.stateObj.name = '';
      this.stateObj.lx = 0;
      this.stateObj.ly = 0;
      this.stateObj.rx = 0;
      this.stateObj.ry = 0;
      this.stateObj.ltValue = 0;
      this.stateObj.rtValue = 0;
      this.stateObj.hasInputThisFrame = false;
      return this.stateObj;
    }

    let pads: (Gamepad | null)[];
    try {
      pads = navigator.getGamepads();
    } catch {
      this.stateObj.connected = false;
      return this.stateObj;
    }

    const minDz = Math.min(cfg.leftDeadzone, cfg.rightDeadzone);
    let selectedPad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || !p.connected) continue;
      if (!selectedPad) selectedPad = p;
      const hasButton = p.buttons.some((b) => b && (b.pressed || b.value > cfg.triggerThreshold));
      const hasAxis = p.axes.some((a) => Math.abs(a) > minDz);
      if (hasButton || hasAxis) {
        selectedPad = p;
        this.activeIndex = p.index;
        break;
      }
      if (p.index === this.activeIndex) {
        selectedPad = p;
      }
    }

    if (!selectedPad) {
      this.activeIndex = -1;
      this.activeName = '';
      this.stateObj.connected = false;
      this.stateObj.index = -1;
      this.stateObj.name = '';
      this.stateObj.lx = 0;
      this.stateObj.ly = 0;
      this.stateObj.rx = 0;
      this.stateObj.ry = 0;
      this.stateObj.ltValue = 0;
      this.stateObj.rtValue = 0;
      this.stateObj.hasInputThisFrame = false;
      return this.stateObj;
    }

    if (this.activeIndex !== selectedPad.index || !this.activeName) {
      this.activeIndex = selectedPad.index;
      this.activeName = formatGamepadName(selectedPad.id);
    }

    const btns = selectedPad.buttons;
    let anyButtonDown = false;
    for (let i = 0; i < MAX_BUTTONS && i < btns.length; i++) {
      const b = btns[i];
      if (!b) continue;
      const threshold =
        i === GamepadButtonIndex.LeftTrigger || i === GamepadButtonIndex.RightTrigger
          ? cfg.triggerThreshold
          : 0.5;
      const down = b.pressed || b.value >= threshold;
      this.currButtons[i] = down ? 1 : 0;
      if (down) anyButtonDown = true;
    }

    const ltVal = btns[GamepadButtonIndex.LeftTrigger]?.value ?? 0;
    const rtVal = btns[GamepadButtonIndex.RightTrigger]?.value ?? 0;

    const rawAxis0 = selectedPad.axes[0] ?? 0;
    const rawAxis1 = selectedPad.axes[1] ?? 0;
    const rawAxis2 = selectedPad.axes[2] ?? 0;
    const rawAxis3 = selectedPad.axes[3] ?? 0;

    const rawLx = cfg.swapSticks ? rawAxis2 : rawAxis0;
    const rawLy = cfg.swapSticks ? rawAxis3 : rawAxis1;
    const rawRx = cfg.swapSticks ? rawAxis0 : rawAxis2;
    const rawRy = cfg.swapSticks ? rawAxis1 : rawAxis3;

    let [lx, ly] = applyRadialDeadzone(rawLx, rawLy, cfg.leftDeadzone);
    const [rx, ry] = applyRadialDeadzone(rawRx, rawRy, cfg.rightDeadzone);

    // Optional D-Pad movement
    if (cfg.dpadMovement) {
      let dpadX = 0;
      let dpadY = 0;
      if (this.currButtons[GamepadButtonIndex.DpadLeft] === 1) dpadX -= 1;
      if (this.currButtons[GamepadButtonIndex.DpadRight] === 1) dpadX += 1;
      if (this.currButtons[GamepadButtonIndex.DpadUp] === 1) dpadY -= 1;
      if (this.currButtons[GamepadButtonIndex.DpadDown] === 1) dpadY -= 1;

      if (dpadX !== 0 || dpadY !== 0) {
        const dMag = Math.hypot(dpadX, dpadY);
        const nx = dpadX / dMag;
        const ny = dpadY / dMag;
        if (Math.hypot(lx, ly) < 0.5) {
          lx = nx;
          ly = ny;
        }
      }
    }

    this.stateObj.connected = true;
    this.stateObj.index = selectedPad.index;
    this.stateObj.name = this.activeName;
    this.stateObj.lx = lx;
    this.stateObj.ly = ly;
    this.stateObj.rx = rx;
    this.stateObj.ry = ry;
    this.stateObj.ltValue = ltVal;
    this.stateObj.rtValue = rtVal;
    this.stateObj.hasInputThisFrame =
      anyButtonDown || Math.hypot(lx, ly) > 0.01 || Math.hypot(rx, ry) > 0.01;

    return this.stateObj;
  }
}

/**
 * Triggers a dual-rumble haptic pulse on the active gamepad if supported and enabled in settings.
 */
export function pulseGamepadRumble(
  durationMs = 90,
  weakMagnitude = 0.35,
  strongMagnitude = 0.6
): void {
  const cfg = loadGamepadSettings();
  if (!cfg.vibrationEnabled) return;
  const scale = cfg.vibrationIntensity;
  if (scale <= 0.01) return;
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
  try {
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i] as (Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: {
              startDelay?: number;
              duration: number;
              weakMagnitude: number;
              strongMagnitude: number;
            }
          ) => Promise<unknown>;
        };
      }) | null;
      if (!pad || !pad.connected) continue;
      const actuator = pad.vibrationActuator;
      if (actuator && typeof actuator.playEffect === 'function') {
        void actuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: Math.max(20, Math.min(600, Math.round(durationMs))),
            weakMagnitude: Math.max(0, Math.min(1, weakMagnitude * scale)),
            strongMagnitude: Math.max(0, Math.min(1, strongMagnitude * scale)),
          })
          .catch(() => {
            // Ignore if browser blocks vibration
          });
        break;
      }
    }
  } catch {
    // Ignore unsupported vibration errors
  }
}
