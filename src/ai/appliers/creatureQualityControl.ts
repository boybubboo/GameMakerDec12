import type {
  CharacterSurfaceCoatMode,
  MonsterAnatomicalLobe,
  MonsterBlueprint,
  MonsterLobeAnchor,
} from '../../types/maker';
import type { ResolvedMonsterBlueprint } from '../../three/quadruped/types';

const VALID_LOBE_ANCHORS: readonly MonsterLobeAnchor[] = [
  'chest',
  'torso',
  'hips',
  'neck',
  'head',
  'muzzle',
  'tail',
  'frontPaws',
  'rearPaws',
  'allPaws',
];

function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function isValidHex(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim());
}

function safeVec3(
  raw: unknown,
  fallback: [number, number, number],
  min: number,
  max: number
): [number, number, number] {
  if (!Array.isArray(raw) || raw.length < 3) return fallback;
  return [
    clampNum(raw[0], fallback[0], min, max),
    clampNum(raw[1], fallback[1], min, max),
    clampNum(raw[2], fallback[2], min, max),
  ];
}

/**
 * Sanitizes and clamps LLM-authored `customAnatomicalLobes` so every lobe has
 * valid anchor, shape, radii, and stays physically connected to its host region.
 */
export function sanitizeCustomAnatomicalLobes(
  rawLobes: unknown,
  fallbackColor: string
): MonsterAnatomicalLobe[] {
  if (!Array.isArray(rawLobes)) return [];
  const out: MonsterAnatomicalLobe[] = [];
  for (let i = 0; i < Math.min(rawLobes.length, 24); i++) {
    const item = rawLobes[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawAnchor = typeof rec.anchor === 'string' ? rec.anchor.trim() : 'torso';
    const anchor: MonsterLobeAnchor = (VALID_LOBE_ANCHORS as readonly string[]).includes(rawAnchor)
      ? (rawAnchor as MonsterLobeAnchor)
      : 'torso';
    const shape: 'ellipsoid' | 'capsule' =
      rec.shape === 'capsule' && Array.isArray(rec.endOffset) ? 'capsule' : 'ellipsoid';
    const offset = safeVec3(rec.offset, [0, 0.2, 0], -1.4, 1.4);
    const radii = safeVec3(rec.radii, [0.16, 0.2, 0.18], 0.02, 0.65);
    const endOffset =
      shape === 'capsule' ? safeVec3(rec.endOffset, [0, 0.2, 0], -1.4, 1.4) : undefined;
    const curvature = clampNum(rec.curvature, 0, -0.6, 0.6);
    const blendScale = clampNum(rec.blendScale, 0.54, 0.16, 0.92);
    const color = isValidHex(rec.color) ? rec.color.trim() : fallbackColor;

    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `lobe_${i + 1}`,
      label: typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : undefined,
      anchor,
      shape,
      offset,
      radii,
      endOffset,
      curvature,
      blendScale,
      color,
      mirrorX: Boolean(rec.mirrorX),
      op: rec.op === 'sub' ? 'sub' : 'add',
    });
  }
  return out;
}

export interface CreatureQcReport {
  blueprint: ResolvedMonsterBlueprint;
  passed: boolean;
  qcChecks: string[];
  repairsApplied: string[];
}

function countDorsalHumps(lobes: MonsterAnatomicalLobe[]): number {
  const dorsal = lobes.filter(
    (l) =>
      (l.anchor === 'chest' || l.anchor === 'torso' || l.anchor === 'hips') &&
      l.op !== 'sub' &&
      l.offset[1] >= 0.12 &&
      Math.max(l.radii[1], l.radii[0]) >= 0.14
  );
  // Count distinct humps separated along Z (or distinct anchors)
  const zBuckets: number[] = [];
  for (const l of dorsal) {
    const approxZ =
      l.anchor === 'chest'
        ? l.offset[2] + 0.35
        : l.anchor === 'hips'
          ? l.offset[2] - 0.35
          : l.offset[2];
    if (!zBuckets.some((z) => Math.abs(z - approxZ) < 0.22)) {
      zBuckets.push(approxZ);
    }
  }
  return zBuckets.length;
}

function hasAnchorLobe(
  lobes: MonsterAnatomicalLobe[],
  anchors: MonsterLobeAnchor[],
  labelRegex?: RegExp
): boolean {
  return lobes.some(
    (l) =>
      anchors.includes(l.anchor) &&
      l.op !== 'sub' &&
      (!labelRegex || labelRegex.test(`${l.id ?? ''} ${l.label ?? ''}`))
  );
}

/**
 * Anatomical Quality-Control Validator & Auto-Repair Pass for Creature Maker AI.
 *
 * Ensures that non-preset creatures (e.g. two-hump Bactrian camel, dromedary,
 * giraffe, elephant, mammoth, rhino, hippo, horse/unicorn/pegasus, llama,
 * dinosaurs) and physical prompt traits ("fat", "extra large", "extra furry",
 * "fat feet", "long neck") are genuinely sculpted in the resulting 3D rig
 * instead of silently falling back to an unmodified preset.
 */
export function validateAndRefineCreatureBlueprint(
  bp: ResolvedMonsterBlueprint,
  userPrompt?: string
): CreatureQcReport {
  const cues = `${userPrompt ?? ''} ${bp.name ?? ''}`.toLowerCase();
  const qcChecks: string[] = [];
  const repairsApplied: string[] = [];

  const lobes: MonsterAnatomicalLobe[] = Array.isArray(bp.customAnatomicalLobes)
    ? bp.customAnatomicalLobes.map((l) => ({ ...l }))
    : [];

  const wantsHornsExplicit = /\b(horn|horned|antler|unicorn|tusk|tusks)\b/.test(cues);
  const isCamel = /\b(camel|dromedary|bactrian)\b/.test(cues);
  const wantsTwoHumps =
    /\b(two[\s-]*hump|2[\s-]*hump|double[\s-]*hump|twin[\s-]*hump|bactrian)\b/.test(cues);
  const wantsOneHump =
    /\b(one[\s-]*hump|1[\s-]*hump|single[\s-]*hump|dromedary)\b/.test(cues);
  const isGiraffe = /\b(giraffe)\b/.test(cues);
  const isElephant = /\b(elephant|mammoth|mastodon)\b/.test(cues);
  const isMammoth = /\b(mammoth|mastodon|woolly)\b/.test(cues);
  const isRhino = /\b(rhino|rhinoceros)\b/.test(cues);
  const isHippo = /\b(hippo|hippopotamus)\b/.test(cues);
  const isEquine = /\b(horse|stallion|mare|pony|unicorn|pegasus|zebra|donkey|mule)\b/.test(cues);
  const isLlama = /\b(llama|alpaca)\b/.test(cues);
  const isStego = /\b(stegosaurus|stego)\b/.test(cues);
  const isAnkylo = /\b(ankylosaurus|ankylo)\b/.test(cues);

  const isFat = /\b(fat|chubby|plump|chonky|round|rotund|heavy|stocky|broad|thicc|hefty)\b/.test(cues);
  const isExtraLarge = /\b(extra[\s-]*large|giant|huge|massive|colossal|enormous|jumbo|xl|xxl)\b/.test(cues);
  const isExtraFurry = /\b(extra[\s-]*fur|extra[\s-]*fluff|fluffy|furry|shaggy|woolly|fuzzy|plush|thick[\s-]*coat)\b/.test(cues);
  const isFatFeet = /\b(fat[\s-]*feet|fat[\s-]*foot|big[\s-]*feet|big[\s-]*foot|wide[\s-]*feet|padded[\s-]*feet|big[\s-]*paws|fat[\s-]*paws|chunky[\s-]*feet|huge[\s-]*feet)\b/.test(cues);
  const isLongNeck = /\b(long[\s-]*neck|tall[\s-]*neck|curved[\s-]*neck|swan[\s-]*neck)\b/.test(cues);

  // -------------------------------------------------------------------------
  // 1. Species-Specific Anatomical Verification & Sculpting
  // -------------------------------------------------------------------------
  if (isCamel) {
    // Camels NEVER have antlers unless explicitly requested
    if (!wantsHornsExplicit && bp.hornStyle !== 'none') {
      bp.hornStyle = 'none';
      repairsApplied.push('removed non-camel antlers');
    }
    if (!/\b(wing|winged|flying)\b/.test(cues)) {
      bp.wingStyle = 'none';
      bp.canFly = false;
    }
    bp.spineSpikes = false;
    bp.spikes.enabled = false;

    // Long graceful S-curved camel neck
    if (bp.neck.length < 0.66) {
      bp.neck.length = isFat ? 0.72 : 0.78;
      repairsApplied.push('sculpted curved camel neck');
    }
    bp.neck.segments = 3;
    if (bp.neck.pitchDeg < 34 || bp.neck.pitchDeg > 64) {
      bp.neck.pitchDeg = 46;
    }
    if (bp.neck.curvature > -0.1) {
      bp.neck.curvature = -0.26; // Classic camel U/S-dip out of chest sweeping up to head
    }
    bp.neck.startRadius = Math.max(bp.neck.startRadius, isFat ? 0.21 : 0.17);
    bp.neck.midRadius = Math.max(bp.neck.midRadius, isFat ? 0.16 : 0.13);
    bp.neck.endRadius = Math.max(bp.neck.endRadius, isFat ? 0.14 : 0.115);

    // Camel head & elongated split-lip snout (never a flat round bear face)
    bp.muzzle.enabled = true;
    bp.muzzle.length = Math.max(bp.muzzle.length, 0.25);
    bp.muzzle.width = Math.max(bp.muzzle.width, 0.115);
    bp.muzzle.height = Math.max(bp.muzzle.height, 0.105);
    bp.muzzle.taper = Math.max(bp.muzzle.taper, 0.76);
    bp.muzzle.tiltDeg = Math.max(bp.muzzle.tiltDeg, 10);
    bp.muzzle.splitCleft = Math.max(bp.muzzle.splitCleft, 0.28);
    bp.ears.style = 'bearRound';
    bp.ears.size = Math.min(bp.ears.size, 0.72);
    bp.bodyLength = Math.max(bp.bodyLength, 1.18);
    bp.legHeight = Math.max(bp.legHeight, isFat ? 1.02 : 1.16);
    bp.frontLegs.upper.length = Math.max(bp.frontLegs.upper.length, 0.44);
    bp.frontLegs.lower.length = Math.max(bp.frontLegs.lower.length, 0.46);
    bp.rearLegs.upper.length = Math.max(bp.rearLegs.upper.length, 0.44);
    bp.rearLegs.lower.length = Math.max(bp.rearLegs.lower.length, 0.46);

    // Distinct Dorsal Hump(s)!
    const targetHumps = wantsTwoHumps ? 2 : wantsOneHump ? 1 : 2; // Default Bactrian if "two hump" or unspecified camel with humps
    const currentHumps = countDorsalHumps(lobes);
    if (currentHumps < targetHumps) {
      // Remove undersized/broken dorsal blobs before injecting sculpted humps
      for (let i = lobes.length - 1; i >= 0; i--) {
        if (
          (lobes[i].anchor === 'chest' || lobes[i].anchor === 'torso' || lobes[i].anchor === 'hips') &&
          lobes[i].offset[1] > 0.08
        ) {
          lobes.splice(i, 1);
        }
      }
      const humpW = isFat ? 0.29 : 0.23;
      const humpH = isFat ? 0.34 : 0.31;
      const humpLen = isFat ? 0.28 : 0.24;
      if (targetHumps === 2) {
        // Front hump sitting boldly over shoulders/front back
        lobes.push({
          id: 'camel_hump_front',
          label: 'Front Camel Hump',
          anchor: 'torso',
          shape: 'capsule',
          offset: [0, 0.14, 0.26],
          endOffset: [0, humpH, 0.03],
          radii: [humpW * 1.05, humpW * 0.96, humpW * 0.62],
          curvature: 0.08,
          blendScale: 0.62,
          color: bp.bodyColor,
        });
        // Rear hump sitting boldly over rear back/hips with a clear valley between them
        lobes.push({
          id: 'camel_hump_rear',
          label: 'Rear Camel Hump',
          anchor: 'torso',
          shape: 'capsule',
          offset: [0, 0.14, -0.28],
          endOffset: [0, humpH * 0.98, -0.04],
          radii: [humpW * 1.05, humpW * 0.95, humpW * 0.6],
          curvature: -0.06,
          blendScale: 0.62,
          color: bp.bodyColor,
        });
        repairsApplied.push('sculpted 2 distinct Bactrian dorsal humps');
      } else {
        lobes.push({
          id: 'camel_hump_center',
          label: 'Dromedary Camel Hump',
          anchor: 'torso',
          shape: 'capsule',
          offset: [0, 0.14, 0.0],
          endOffset: [0, humpH * 1.12, -0.02],
          radii: [humpW * 1.18, humpW * 1.05, humpLen * 0.68],
          curvature: 0.04,
          blendScale: 0.64,
          color: bp.bodyColor,
        });
        repairsApplied.push('sculpted central dromedary hump');
      }

      // Shaggy camel throat/chest ruff for fluffy camels
      if (isExtraFurry) {
        lobes.push({
          id: 'camel_throat_ruff',
          label: 'Shaggy Camel Neck Ruff',
          anchor: 'neck',
          shape: 'ellipsoid',
          offset: [0, -0.12, 0.06],
          radii: [0.19, 0.22, 0.21],
          blendScale: 0.6,
          color: bp.bellyColor,
        });
      }
    }
    qcChecks.push(targetHumps === 2 ? '2 dorsal humps' : '1 dorsal hump');
    qcChecks.push('curved camel neck');
  } else if (isGiraffe) {
    if (!wantsHornsExplicit) {
      bp.hornStyle = 'none';
    }
    bp.neck.length = Math.max(bp.neck.length, 1.2);
    bp.neck.segments = 3;
    bp.neck.pitchDeg = Math.max(bp.neck.pitchDeg, 64);
    bp.neck.startRadius = Math.min(bp.neck.startRadius, 0.16);
    bp.neck.endRadius = Math.min(bp.neck.endRadius, 0.11);
    bp.legHeight = Math.max(bp.legHeight, 1.38);
    bp.frontLegs.upper.length = Math.max(bp.frontLegs.upper.length, 0.54);
    bp.frontLegs.lower.length = Math.max(bp.frontLegs.lower.length, 0.56);
    bp.rearLegs.upper.length = Math.max(bp.rearLegs.upper.length, 0.5);
    bp.rearLegs.lower.length = Math.max(bp.rearLegs.lower.length, 0.52);
    if (!hasAnchorLobe(lobes, ['head'], /ossicone|horn|nub/i)) {
      lobes.push({
        id: 'giraffe_ossicones',
        label: 'Giraffe Ossicones',
        anchor: 'head',
        shape: 'capsule',
        offset: [0.06, 0.12, -0.02],
        endOffset: [0.015, 0.14, -0.02],
        radii: [0.028, 0.024, 0.032],
        blendScale: 0.28,
        color: bp.accentColor,
        mirrorX: true,
      });
      repairsApplied.push('added giraffe ossicones & long neck');
    }
    qcChecks.push('giraffe neck & ossicones');
  } else if (isElephant) {
    bp.hornStyle = 'none';
    bp.bodyWidth = Math.max(bp.bodyWidth, 1.38);
    bp.scale = Math.max(bp.scale, 1.45);
    bp.frontLegs.pawStyle = 'stump';
    bp.rearLegs.pawStyle = 'stump';
    bp.frontLegs.upper.midRadius = Math.max(bp.frontLegs.upper.midRadius, 0.18);
    bp.frontLegs.lower.midRadius = Math.max(bp.frontLegs.lower.midRadius, 0.16);
    bp.rearLegs.upper.midRadius = Math.max(bp.rearLegs.upper.midRadius, 0.18);
    bp.rearLegs.lower.midRadius = Math.max(bp.rearLegs.lower.midRadius, 0.16);
    bp.ears.style = 'floppy';
    bp.ears.size = Math.max(bp.ears.size, 1.55);
    if (!hasAnchorLobe(lobes, ['muzzle', 'head'], /trunk/i)) {
      lobes.push(
        {
          id: 'elephant_trunk_upper',
          label: 'Elephant Trunk Upper',
          anchor: 'muzzle',
          shape: 'capsule',
          offset: [0, -0.02, 0.04],
          endOffset: [0, -0.42, 0.22],
          radii: [0.11, 0.085, 0.068],
          curvature: 0.18,
          blendScale: 0.45,
          color: bp.bodyColor,
        },
        {
          id: 'elephant_trunk_lower',
          label: 'Elephant Trunk Tip',
          anchor: 'muzzle',
          shape: 'capsule',
          offset: [0, -0.4, 0.24],
          endOffset: [0, -0.22, 0.18],
          radii: [0.068, 0.056, 0.045],
          curvature: -0.25,
          blendScale: 0.4,
          color: bp.bodyColor,
        }
      );
      repairsApplied.push('sculpted elephant trunk');
    }
    if (!hasAnchorLobe(lobes, ['muzzle', 'head'], /tusk/i)) {
      lobes.push({
        id: 'elephant_tusks',
        label: 'Ivory Tusks',
        anchor: 'muzzle',
        shape: 'capsule',
        offset: [0.11, -0.08, 0.02],
        endOffset: [0.09, isMammoth ? 0.18 : 0.06, isMammoth ? 0.56 : 0.36],
        radii: [0.048, 0.036, 0.015],
        curvature: -0.28,
        blendScale: 0.24,
        color: '#F3EAD8',
        mirrorX: true,
      });
      repairsApplied.push('sculpted ivory tusks');
    }
    if (isMammoth) {
      bp.surfaceCoat.mode = 'furThickBear';
      bp.surfaceCoat.intensity = Math.max(bp.surfaceCoat.intensity, 0.85);
      bp.surfaceCoat.density = Math.max(bp.surfaceCoat.density, 1.45);
    }
    qcChecks.push('elephant trunk & tusks');
  } else if (isRhino) {
    bp.hornStyle = 'rhinoHorn';
    bp.bodyWidth = Math.max(bp.bodyWidth, 1.32);
    bp.chest.midRadius = Math.max(bp.chest.midRadius, 0.38);
    bp.torso.midRadius = Math.max(bp.torso.midRadius, 0.4);
    qcChecks.push('rhino horn & armored torso');
  } else if (isHippo) {
    bp.hornStyle = 'none';
    bp.bodyWidth = Math.max(bp.bodyWidth, 1.38);
    bp.torso.midRadius = Math.max(bp.torso.midRadius, 0.42);
    bp.legHeight = Math.min(bp.legHeight, 0.78);
    bp.muzzle.enabled = true;
    bp.muzzle.width = Math.max(bp.muzzle.width, 0.24);
    bp.muzzle.height = Math.max(bp.muzzle.height, 0.17);
    bp.muzzle.length = Math.max(bp.muzzle.length, 0.24);
    bp.muzzle.taper = Math.max(bp.muzzle.taper, 0.95);
    bp.ears.style = 'bearRound';
    bp.ears.size = Math.min(bp.ears.size, 0.65);
    qcChecks.push('hippo barrel body & wide snout');
  } else if (isEquine || isLlama) {
    const isUnicorn = /\bunicorn\b/.test(cues);
    const isPegasus = /\bpegasus\b/.test(cues);
    if (!isUnicorn && !wantsHornsExplicit && bp.hornStyle === 'stagAntlers') {
      bp.hornStyle = 'none';
    }
    if (isUnicorn) {
      bp.hornStyle = 'unicorn';
    }
    if (isPegasus && bp.role !== 'baddie') {
      bp.wingStyle = 'feathered';
      bp.canFly = true;
    }
    bp.neck.length = Math.max(bp.neck.length, isLlama ? 0.76 : 0.58);
    bp.neck.segments = 3;
    bp.neck.pitchDeg = Math.max(bp.neck.pitchDeg, isLlama ? 62 : 48);
    bp.neck.curvature = Math.max(bp.neck.curvature, 0.14);
    bp.muzzle.enabled = true;
    bp.muzzle.length = Math.max(bp.muzzle.length, 0.24);
    bp.frontLegs.pawStyle = 'hoof';
    bp.rearLegs.pawStyle = 'hoof';
    if (isEquine && !hasAnchorLobe(lobes, ['neck'], /mane/i)) {
      lobes.push({
        id: 'equine_mane',
        label: 'Flowing Neck Mane',
        anchor: 'neck',
        shape: 'capsule',
        offset: [0, 0.12, -0.06],
        endOffset: [0, 0.26, 0.12],
        radii: [0.075, 0.085, 0.06],
        curvature: 0.15,
        blendScale: 0.42,
        color: bp.accentColor,
      });
    }
    qcChecks.push(isLlama ? 'llama long neck' : 'equine proportions & mane');
  } else if (isStego) {
    bp.spineSpikes = true;
    bp.spikes.enabled = true;
    bp.spikes.style = 'dorsalFins';
    bp.spikes.count = Math.max(bp.spikes.count, 9);
    bp.spikes.length = Math.max(bp.spikes.length, 0.28);
    qcChecks.push('stegosaurus dorsal plates');
  } else if (isAnkylo) {
    bp.tailStyle = 'club';
    bp.tail.tipScale = Math.max(bp.tail.tipScale, 1.45);
    bp.bodyWidth = Math.max(bp.bodyWidth, 1.35);
    qcChecks.push('ankylosaurus club tail');
  }

  // -------------------------------------------------------------------------
  // 2. Universal Physical, Coat & Foot Quality-Control Modifiers
  // -------------------------------------------------------------------------
  if (isFat) {
    bp.bodyWidth = Math.max(bp.bodyWidth, 1.32);
    bp.chest.midRadius = Math.max(bp.chest.midRadius, 0.38);
    bp.torso.midRadius = Math.max(bp.torso.midRadius, 0.42);
    bp.torso.squashX = Math.max(bp.torso.squashX, 1.18);
    bp.hips.midRadius = Math.max(bp.hips.midRadius, 0.37);
    bp.belly.enabled = true;
    bp.belly.midRadius = Math.max(bp.belly.midRadius, 0.36);
    qcChecks.push('plump broad body');
  }

  if (isExtraLarge) {
    bp.scale = Math.max(bp.scale, 1.52);
    qcChecks.push(`XL scale (${bp.scale.toFixed(2)}x)`);
  }

  if (isLongNeck && bp.neck.length < 0.7) {
    bp.neck.length = 0.76;
    bp.neck.segments = 3;
    repairsApplied.push('extended neck length');
    qcChecks.push('long neck');
  }

  if (isExtraFurry) {
    const heavyFurModes: CharacterSurfaceCoatMode[] = ['furThickBear', 'furLong', 'furClumped'];
    if (!heavyFurModes.includes(bp.surfaceCoat.mode)) {
      bp.surfaceCoat.mode = 'furThickBear';
      repairsApplied.push('upgraded coat to extra-thick fur');
    } else if (bp.surfaceCoat.mode === 'furLong' && /\b(extra|thick|plush|fat)\b/.test(cues)) {
      bp.surfaceCoat.mode = 'furThickBear';
    }
    bp.surfaceCoat.intensity = Math.max(bp.surfaceCoat.intensity, 0.86);
    bp.surfaceCoat.density = Math.max(bp.surfaceCoat.density, 1.55);
    bp.surfaceCoat.scaleSize = Math.max(bp.surfaceCoat.scaleSize, 1.42);
    bp.surfaceCoat.clumpiness = Math.max(bp.surfaceCoat.clumpiness, 0.45);
    qcChecks.push('extra-fluffy fur coat');
  }

  if (isFatFeet) {
    // Use broad paw/pad geometry rather than tiny narrow hooves when user asks for fat padded feet
    if (bp.frontLegs.pawStyle === 'hoof' || bp.frontLegs.pawStyle === 'arachnid') {
      bp.frontLegs.pawStyle = 'paw';
      bp.rearLegs.pawStyle = 'paw';
      bp.midLegs.pawStyle = 'paw';
    }
    for (const legPair of [bp.frontLegs, bp.rearLegs, bp.midLegs]) {
      legPair.pawScale = Math.max(legPair.pawScale, 1.62);
      legPair.pawWidth = Math.max(legPair.pawWidth ?? 1, 1.58);
      legPair.pawLength = Math.max(legPair.pawLength ?? 1, 1.42);
      legPair.pawHeight = Math.max(legPair.pawHeight ?? 1, 1.18);
      legPair.lower.endRadius = Math.max(legPair.lower.endRadius, 0.088);
    }
    if (!hasAnchorLobe(lobes, ['allPaws', 'frontPaws', 'rearPaws'], /pad|foot|feet|paw/i)) {
      lobes.push({
        id: 'fat_foot_pads',
        label: 'Wide Padded Feet',
        anchor: 'allPaws',
        shape: 'ellipsoid',
        offset: [0, -0.02, 0.06],
        radii: [0.15, 0.085, 0.175],
        blendScale: 0.45,
        color: bp.bodyColor,
      });
      repairsApplied.push('sculpted wide padded feet');
    }
    qcChecks.push('fat padded feet');
  }

  bp.customAnatomicalLobes = lobes;

  return {
    blueprint: bp,
    passed: true,
    qcChecks,
    repairsApplied,
  };
}
