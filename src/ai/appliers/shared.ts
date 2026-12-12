export function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function str(v: unknown, fallback: string): string {
  return typeof v === 'string' && v.trim() ? v.trim() : fallback;
}

export const NAMED_HEX_MAP: Record<string, string> = {
  brown: '#6D442B',
  'dark brown': '#3E2723',
  'light brown': '#8D6E63',
  tan: '#D2B48C',
  beige: '#F5F5DC',
  red: '#DC2626',
  'dark red': '#991B1B',
  crimson: '#B91C1C',
  orange: '#EA580C',
  yellow: '#FACC15',
  gold: '#F59E0B',
  golden: '#F59E0B',
  amber: '#D97706',
  green: '#16A34A',
  'dark green': '#15803D',
  'forest green': '#166534',
  lime: '#84CC16',
  emerald: '#10B981',
  teal: '#0D9488',
  cyan: '#06B6D4',
  blue: '#2563EB',
  navy: '#1E3A8A',
  'royal blue': '#1D4ED8',
  'sky blue': '#38BDF8',
  purple: '#9333EA',
  violet: '#7C3AED',
  magenta: '#C026D3',
  pink: '#EC4899',
  rose: '#F43F5E',
  white: '#F9FAFB',
  cream: '#FEF3C7',
  ivory: '#FDFBF7',
  gray: '#6B7280',
  grey: '#6B7280',
  'dark gray': '#374151',
  'dark grey': '#374151',
  'light gray': '#D1D5DB',
  'light grey': '#D1D5DB',
  black: '#111827',
  charcoal: '#1F2937',
  bronze: '#92400E',
  copper: '#B45309',
  silver: '#94A3B8',
  steel: '#64748B',
  iron: '#475569',
  pewter: '#6B7280',
  rust: '#9A3412',
  maroon: '#831843',
  lavender: '#C4B5FD',
  mint: '#6EE7B7',
  olive: '#65A30D',
  coral: '#FB7185',
  peach: '#FDBA74',
};

export function hexColor(v: unknown, fallback: string): string {
  if (typeof v === 'string') {
    const clean = v.trim().toLowerCase();
    if (NAMED_HEX_MAP[clean]) {
      return NAMED_HEX_MAP[clean];
    }
    for (const [name, hex] of Object.entries(NAMED_HEX_MAP)) {
      if (clean === name || clean.startsWith(name + ' ') || clean.endsWith(' ' + name)) {
        return hex;
      }
    }
    const hexCandidate = clean.startsWith('#') ? clean : `#${clean}`;
    if (/^#[0-9a-f]{6}$/i.test(hexCandidate) || /^#[0-9a-f]{3}$/i.test(hexCandidate)) {
      return hexCandidate;
    }
  }
  return fallback;
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === 'string' && allowed.includes(v as T) ? (v as T) : fallback;
}

export function vec3(
  v: unknown,
  fallback: [number, number, number],
  min = -5,
  max = 5
): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return fallback;
  return [
    num(v[0], fallback[0], min, max),
    num(v[1], fallback[1], min, max),
    num(v[2], fallback[2], min, max),
  ];
}

// ---------------------------------------------------------------------------
// 1. OBJECT MAKER SANITIZER
// ---------------------------------------------------------------------------
