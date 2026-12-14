import type {
  CharacterWardrobe,
  GarmentKind,
  GarmentMaterialKind,
  GarmentSlot,
  GarmentTailoringSpec,
} from '../../types/clothing';
import type { ObjectAttachBodyPart } from '../../types/inventory';

export type ClothingBrowseCategory =
  | 'headwear'
  | 'neckwear'
  | 'tops'
  | 'armor'
  | 'bottoms'
  | 'footwear'
  | 'gloves'
  | 'backBelt';

export type DressCategoryId =
  | 'tops'
  | 'bottoms'
  | 'hands'
  | 'feet'
  | 'head'
  | 'neck'
  | 'waist';

export interface DressCategoryDef {
  id: DressCategoryId;
  label: string;
  slots: GarmentSlot[];
  /** Curated proof-of-concept primary items shown in the Character Maker DRESS panel */
  featuredKinds: GarmentKind[];
}

export const CHARACTER_MAKER_DRESS_CATEGORIES: DressCategoryDef[] = [
  { id: 'tops', label: 'Tops', slots: ['top'], featuredKinds: ['tshirt'] },
  { id: 'bottoms', label: 'Bottoms', slots: ['bottom'], featuredKinds: ['pants'] },
  { id: 'hands', label: 'Hands', slots: ['gloves'], featuredKinds: ['leatherGloves'] },
  { id: 'feet', label: 'Feet', slots: ['socks', 'footwear'], featuredKinds: ['socks', 'shoes'] },
  { id: 'head', label: 'Head', slots: ['head'], featuredKinds: ['baseballCap', 'wideBrimHat'] },
  { id: 'neck', label: 'Neck', slots: ['neck'], featuredKinds: ['scarf'] },
  { id: 'waist', label: 'Waist', slots: ['belt'], featuredKinds: ['belt'] },
];

export interface GarmentControlCapabilities {
  sleeves?: boolean;
  bodyFit?: boolean;
  hem?: boolean;
  neckline?: boolean;
  collar?: boolean;
  buttons?: boolean;
  pockets?: boolean;
  legs?: boolean;
  belt?: boolean;
  feather?: boolean;
  brim?: boolean;
  visor?: boolean;
  drapeWave?: boolean;
  strapWidth?: boolean;
}

export interface ClothingPresetMeta {
  kind: GarmentKind;
  label: string;
  subtitle: string;
  slot: GarmentSlot;
  browseCategory: ClothingBrowseCategory;
  attachBodyPart: ObjectAttachBodyPart;
  controls: GarmentControlCapabilities;
  defaults: GarmentTailoringSpec;
}

export const CLOTHING_BROWSE_CATEGORIES: { id: ClothingBrowseCategory; label: string }[] = [
  { id: 'headwear', label: 'Hats & Masks' },
  { id: 'neckwear', label: 'Scarves & Neck' },
  { id: 'tops', label: 'Shirts & Dresses' },
  { id: 'armor', label: 'Armor & Suits' },
  { id: 'bottoms', label: 'Pants & Skirts' },
  { id: 'footwear', label: 'Boots & Shoes' },
  { id: 'gloves', label: 'Gloves' },
  { id: 'backBelt', label: 'Capes, Belts & Packs' },
];

export const GARMENT_SLOT_LABELS: Record<GarmentSlot, string> = {
  head: 'Hat / Helmet',
  neck: 'Scarf / Neckwear',
  mask: 'Mask / Eye Wear',
  top: 'Top / Shirt',
  bottom: 'Pants / Bottoms',
  socks: 'Socks',
  footwear: 'Shoes / Footwear',
  gloves: 'Gloves',
  belt: 'Belt / Waist',
  back: 'Cape / Pack',
};

export const GARMENT_MATERIAL_FINISHES: Record<
  GarmentMaterialKind,
  { label: string; roughness: number; metalness: number }
> = {
  cotton: { label: 'Soft Cotton', roughness: 0.86, metalness: 0.02 },
  wool: { label: 'Cozy Wool', roughness: 0.92, metalness: 0.01 },
  velvet: { label: 'Royal Velvet', roughness: 0.78, metalness: 0.06 },
  leather: { label: 'Supple Leather', roughness: 0.56, metalness: 0.08 },
  steel: { label: 'Forged Steel', roughness: 0.26, metalness: 0.86 },
  gold: { label: 'Burnished Gold', roughness: 0.24, metalness: 0.88 },
  spaceSynth: { label: 'EVA Composite', roughness: 0.36, metalness: 0.24 },
};

const BASE_TAILORING: Omit<GarmentTailoringSpec, 'kind' | 'slot' | 'materialKind' | 'primaryColor' | 'secondaryColor' | 'trimColor'> = {
  sleeveLength: 0.32,
  sleeveFit: 0.15,
  sleeveOpening: 0.22,
  bodyFit: 0.18,
  hemLength: 0.65,
  hemFlare: 0.08,
  neckOpening: 0.26,
  hasCollar: false,
  collarHeight: 0.5,
  hasButtons: false,
  hasPockets: false,
  legFit: 0.2,
  legTaper: 0.25,
  beltThickness: 0.5,
  hasFeather: false,
  hatBrimWidth: 0.75,
  hatOpeningScale: 1.0,
  hatCrownWidth: 1.0,
  hatCrownHeight: 1.0,
  hatSitHeight: 0.0,
  hatYawDeg: 0,
  hatPitchDeg: 0,
  hatRollDeg: 0,
  glovePuffiness: 0,
  visorOpen: 0.15,
  drapeWave: 0.55,
  strapWidth: 0.5,
};

function spec(
  kind: GarmentKind,
  slot: GarmentSlot,
  materialKind: GarmentMaterialKind,
  primaryColor: string,
  secondaryColor: string,
  trimColor: string,
  overrides: Partial<GarmentTailoringSpec> = {}
): GarmentTailoringSpec {
  return {
    kind,
    slot,
    materialKind,
    primaryColor,
    secondaryColor,
    trimColor,
    ...BASE_TAILORING,
    ...overrides,
  };
}

export const CLOTHING_LIBRARY_CATALOG: ClothingPresetMeta[] = [
  // ── HEADWEAR & MASKS ──────────────────────────────────────────────────────
  {
    kind: 'baseballCap',
    label: 'Baseball Cap',
    subtitle: 'Curved stitched dome with hollow interior & visor bill',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { brim: true },
    defaults: spec('baseballCap', 'head', 'cotton', '#2563EB', '#F8FAFC', '#F59E0B', {
      hatBrimWidth: 0.8,
    }),
  },
  {
    kind: 'wideBrimHat',
    label: 'Wide-Brimmed Hat',
    subtitle: 'Soft contoured crown, hollowed base & undulating wide brim',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { brim: true, feather: true },
    defaults: spec('wideBrimHat', 'head', 'wool', '#8B5A2B', '#2F855A', '#F59E0B', {
      hatBrimWidth: 0.95,
      hasFeather: true,
    }),
  },
  {
    kind: 'fedora',
    label: 'Fedora',
    subtitle: 'Pinched wool crown, hollow fit & dipped snap brim',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { brim: true, feather: true },
    defaults: spec('fedora', 'head', 'wool', '#374151', '#111827', '#DC2626', {
      hatBrimWidth: 0.65,
      hasFeather: false,
    }),
  },
  {
    kind: 'chefsHat',
    label: "Chef's Hat",
    subtitle: 'Pleated poofy toque crown with tall hollow linen collar',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { drapeWave: true },
    defaults: spec('chefsHat', 'head', 'cotton', '#F8FAFC', '#E2E8F0', '#94A3B8', {
      drapeWave: 0.65,
    }),
  },
  {
    kind: 'knightHelmet',
    label: "Knight's Helmet",
    subtitle: 'Curved steel bowl, hinged visor & optional feather plume',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { feather: true, visor: true },
    defaults: spec('knightHelmet', 'head', 'steel', '#CBD5E1', '#64748B', '#DC2626', {
      hasFeather: true,
      visorOpen: 0.25,
    }),
  },
  {
    kind: 'hornedHelmet',
    label: 'Horned Helmet',
    subtitle: 'Hammered iron dome, nasal guard & sweeping ivory horns',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { strapWidth: true },
    defaults: spec('hornedHelmet', 'head', 'steel', '#94A3B8', '#F3EFE0', '#D97706'),
  },
  {
    kind: 'spaceHelmet',
    label: 'Space Helmet',
    subtitle: 'Pressurized shell, hollow collar seal & tinted bubble visor',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { visor: true },
    defaults: spec('spaceHelmet', 'head', 'spaceSynth', '#F8FAFC', '#38BDF8', '#F97316', {
      visorOpen: 0.12,
    }),
  },
  {
    kind: 'thinCrown',
    label: 'Thin Crown',
    subtitle: 'Delicate filigreed circlet hugging forehead & temples',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: {},
    defaults: spec('thinCrown', 'head', 'gold', '#F2C230', '#38BDF8', '#FDE68A'),
  },
  {
    kind: 'thickCrown',
    label: 'Thick Crown',
    subtitle: 'Velvet-cushioned royal gold crown with curved fleurons & gems',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: {},
    defaults: spec('thickCrown', 'head', 'gold', '#F2C230', '#991B1B', '#EF4444'),
  },
  {
    kind: 'wizardHat',
    label: 'Wizard Hat',
    subtitle: 'Curved organic felt spire, hollow fit & soft wavy brim',
    slot: 'head',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { brim: true, drapeWave: true },
    defaults: spec('wizardHat', 'head', 'wool', '#4C1D95', '#F59E0B', '#FDE68A', {
      hatBrimWidth: 1.0,
      drapeWave: 0.55,
    }),
  },
  {
    kind: 'blackMask',
    label: 'Black Eye Mask',
    subtitle: 'Contoured fabric domino mask curving cleanly over brow & nose',
    slot: 'mask',
    browseCategory: 'headwear',
    attachBodyPart: 'head',
    controls: { strapWidth: true },
    defaults: spec('blackMask', 'mask', 'cotton', '#111827', '#1F2937', '#4B5563', {
      strapWidth: 0.55,
    }),
  },

  // ── NECKWEAR ──────────────────────────────────────────────────────────────
  {
    kind: 'scarf',
    label: 'Knit Scarf',
    subtitle: 'Soft wrapped neck collar with draped front tails and fringed tips',
    slot: 'neck',
    browseCategory: 'neckwear',
    attachBodyPart: 'neck',
    controls: { bodyFit: true, hem: true, drapeWave: true },
    defaults: spec('scarf', 'neck', 'wool', '#B91C1C', '#F3C454', '#FEF3C7', {
      bodyFit: 0.25,
      hemLength: 0.62,
      drapeWave: 0.45,
    }),
  },

  // ── TOPS & DRESSES ────────────────────────────────────────────────────────
  {
    kind: 'tshirt',
    label: 'T-Shirt',
    subtitle: 'Soft contoured tee with neck, sleeve length, fit & pocket controls',
    slot: 'top',
    browseCategory: 'tops',
    attachBodyPart: 'chest',
    controls: {
      sleeves: true,
      bodyFit: true,
      hem: true,
      neckline: true,
      collar: true,
      buttons: true,
      pockets: true,
    },
    defaults: spec('tshirt', 'top', 'cotton', '#3B82F6', '#F8FAFC', '#1D4ED8', {
      sleeveLength: 0.30,
      sleeveFit: 0.22,
      bodyFit: 0.2,
      hemLength: 0.62,
      hemFlare: 0.05,
      neckOpening: 0.48,
      hasCollar: false,
      hasButtons: false,
      hasPockets: false,
    }),
  },
  {
    kind: 'longSleeveShirt',
    label: 'Long-Sleeved Shirt',
    subtitle: 'Curved torso with tapered full sleeves, cuffs, collar & placket buttons',
    slot: 'top',
    browseCategory: 'tops',
    attachBodyPart: 'chest',
    controls: {
      sleeves: true,
      bodyFit: true,
      hem: true,
      neckline: true,
      collar: true,
      buttons: true,
      pockets: true,
    },
    defaults: spec('longSleeveShirt', 'top', 'cotton', '#E2E8F0', '#334155', '#CBD5E1', {
      sleeveLength: 0.94,
      sleeveFit: 0.16,
      bodyFit: 0.18,
      hemLength: 0.66,
      hemFlare: 0.06,
      neckOpening: 0.34,
      hasCollar: true,
      collarHeight: 0.55,
      hasButtons: true,
      hasPockets: true,
    }),
  },
  {
    kind: 'tunic',
    label: 'Tunic',
    subtitle: 'Flared adventurer tunic with soft lower drape & laced collar',
    slot: 'top',
    browseCategory: 'tops',
    attachBodyPart: 'chest',
    controls: {
      sleeves: true,
      bodyFit: true,
      hem: true,
      neckline: true,
      collar: true,
      buttons: true,
      pockets: true,
      drapeWave: true,
    },
    defaults: spec('tunic', 'top', 'wool', '#2F855A', '#92400E', '#F3C454', {
      sleeveLength: 0.78,
      sleeveFit: 0.32,
      bodyFit: 0.28,
      hemLength: 0.96,
      hemFlare: 0.42,
      neckOpening: 0.52,
      hasCollar: true,
      collarHeight: 0.45,
      drapeWave: 0.5,
    }),
  },
  {
    kind: 'dress',
    label: 'Flowing Dress',
    subtitle: 'Contoured bodice into pleated curved bell skirt with sleeve & hem styling',
    slot: 'top',
    browseCategory: 'tops',
    attachBodyPart: 'chest',
    controls: {
      sleeves: true,
      bodyFit: true,
      hem: true,
      neckline: true,
      collar: true,
      buttons: true,
      pockets: true,
      drapeWave: true,
    },
    defaults: spec('dress', 'top', 'cotton', '#EC4899', '#FDE68A', '#F9A8D4', {
      sleeveLength: 0.28,
      sleeveFit: 0.35,
      bodyFit: 0.12,
      hemLength: 1.18,
      hemFlare: 0.85,
      neckOpening: 0.65,
      hasCollar: true,
      collarHeight: 0.35,
      hasButtons: false,
      hasPockets: false,
      drapeWave: 0.72,
    }),
  },
  {
    kind: 'vest',
    label: 'Tailored Vest',
    subtitle: 'V-neck fitted vest with lapel collar, buttons & welt pockets',
    slot: 'top',
    browseCategory: 'tops',
    attachBodyPart: 'chest',
    controls: {
      bodyFit: true,
      hem: true,
      neckline: true,
      collar: true,
      buttons: true,
      pockets: true,
    },
    defaults: spec('vest', 'top', 'wool', '#78350F', '#D97706', '#FDE68A', {
      sleeveLength: 0,
      bodyFit: 0.1,
      hemLength: 0.56,
      hemFlare: -0.05,
      neckOpening: 0.72,
      hasCollar: true,
      collarHeight: 0.4,
      hasButtons: true,
      hasPockets: true,
    }),
  },
  {
    kind: 'jacket',
    label: 'Explorer Jacket',
    subtitle: 'Layered collared coat with cuffs, pockets & adjustable hem flare',
    slot: 'top',
    browseCategory: 'tops',
    attachBodyPart: 'chest',
    controls: {
      sleeves: true,
      bodyFit: true,
      hem: true,
      collar: true,
      buttons: true,
      pockets: true,
    },
    defaults: spec('jacket', 'top', 'leather', '#7C2D12', '#F59E0B', '#1F2937', {
      sleeveLength: 0.94,
      sleeveFit: 0.32,
      bodyFit: 0.36,
      hemLength: 0.76,
      hemFlare: 0.22,
      neckOpening: 0.52,
      hasCollar: true,
      collarHeight: 0.75,
      hasButtons: true,
      hasPockets: true,
    }),
  },

  // ── ARMOR, APRONS & SUITS ─────────────────────────────────────────────────
  {
    kind: 'knightArmor',
    label: "Knight's Armor",
    subtitle: 'Sculpted steel cuirass, shoulder pauldrons & hinged tassets',
    slot: 'top',
    browseCategory: 'armor',
    attachBodyPart: 'chest',
    controls: { sleeves: true, bodyFit: true, hem: true },
    defaults: spec('knightArmor', 'top', 'steel', '#CBD5E1', '#64748B', '#F2C230', {
      sleeveLength: 0.42,
      sleeveFit: 0.34,
      bodyFit: 0.38,
      hemLength: 0.68,
      hemFlare: 0.25,
    }),
  },
  {
    kind: 'leatherArmor',
    label: 'Leather Chest Armor',
    subtitle: 'Layered boiled-leather torso plates with buckled straps & studs',
    slot: 'top',
    browseCategory: 'armor',
    attachBodyPart: 'chest',
    controls: { sleeves: true, bodyFit: true, hem: true, pockets: true },
    defaults: spec('leatherArmor', 'top', 'leather', '#78350F', '#451A03', '#D97706', {
      sleeveLength: 0.22,
      sleeveFit: 0.24,
      bodyFit: 0.26,
      hemLength: 0.66,
      hemFlare: 0.14,
      hasPockets: true,
    }),
  },
  {
    kind: 'blacksmithApron',
    label: 'Blacksmith Apron',
    subtitle: 'Heavy oiled-leather chest bib, halter strap & tool pocket',
    slot: 'top',
    browseCategory: 'armor',
    attachBodyPart: 'chest',
    controls: { hem: true, pockets: true, strapWidth: true },
    defaults: spec('blacksmithApron', 'top', 'leather', '#5C3A21', '#292524', '#B45309', {
      sleeveLength: 0,
      bodyFit: 0.28,
      hemLength: 1.05,
      hemFlare: 0.28,
      hasPockets: true,
      strapWidth: 0.72,
    }),
  },
  {
    kind: 'spaceSuit',
    label: 'Space Suit',
    subtitle: 'Ribbed EVA pressure torso, life-support pack & collar ring',
    slot: 'top',
    browseCategory: 'armor',
    attachBodyPart: 'chest',
    controls: { sleeves: true, bodyFit: true, pockets: true },
    defaults: spec('spaceSuit', 'top', 'spaceSynth', '#F8FAFC', '#F97316', '#38BDF8', {
      sleeveLength: 0.96,
      sleeveFit: 0.45,
      bodyFit: 0.42,
      hemLength: 0.66,
      hasPockets: true,
    }),
  },

  // ── BOTTOMS ───────────────────────────────────────────────────────────────
  {
    kind: 'pants',
    label: 'Pants',
    subtitle: 'Contoured waist & articulated legs with snug/baggy, taper & pockets',
    slot: 'bottom',
    browseCategory: 'bottoms',
    attachBodyPart: 'hips',
    controls: { legs: true, pockets: true, belt: true },
    defaults: spec('pants', 'bottom', 'cotton', '#1E3A8A', '#1E293B', '#B45309', {
      legFit: 0.22,
      legTaper: 0.3,
      hasPockets: true,
      beltThickness: 0.45,
    }),
  },
  {
    kind: 'shorts',
    label: 'Shorts',
    subtitle: 'Relaxed knee/mid-thigh shorts with pockets & cuffed hem',
    slot: 'bottom',
    browseCategory: 'bottoms',
    attachBodyPart: 'hips',
    controls: { legs: true, hem: true, pockets: true },
    defaults: spec('shorts', 'bottom', 'cotton', '#B45309', '#78350F', '#FDE68A', {
      legFit: 0.28,
      legTaper: 0.05,
      hemLength: 0.55,
      hasPockets: true,
    }),
  },
  {
    kind: 'skirt',
    label: 'Pleated Skirt',
    subtitle: 'High-waist contoured skirt flowing smoothly around hips & knees',
    slot: 'bottom',
    browseCategory: 'bottoms',
    attachBodyPart: 'hips',
    controls: { hem: true, drapeWave: true, pockets: true },
    defaults: spec('skirt', 'bottom', 'wool', '#BE185D', '#9D174D', '#FBCFE8', {
      hemLength: 0.72,
      hemFlare: 0.75,
      drapeWave: 0.7,
    }),
  },

  // ── FOOTWEAR & SOCKS ──────────────────────────────────────────────────────
  {
    kind: 'socks',
    label: 'Socks',
    subtitle: 'Soft knit ankle/crew socks with ribbed cuffs',
    slot: 'socks',
    browseCategory: 'footwear',
    attachBodyPart: 'leftFoot',
    controls: { hem: true },
    defaults: spec('socks', 'socks', 'wool', '#F8FAFC', '#EF4444', '#CBD5E1', {
      hemLength: 0.55,
    }),
  },
  {
    kind: 'shoes',
    label: 'Leather Shoes',
    subtitle: 'Contoured rounded vamp, padded collar & sculpted heel sole',
    slot: 'footwear',
    browseCategory: 'footwear',
    attachBodyPart: 'leftFoot',
    controls: {},
    defaults: spec('shoes', 'footwear', 'leather', '#5C3A21', '#1F2937', '#D97706'),
  },
  {
    kind: 'boots',
    label: 'Explorer Boots',
    subtitle: 'Soft-creased calf boots with folded top cuff & rugged tread',
    slot: 'footwear',
    browseCategory: 'footwear',
    attachBodyPart: 'leftFoot',
    controls: { hem: true },
    defaults: spec('boots', 'footwear', 'leather', '#6B4226', '#3B2314', '#D4AF37', {
      hemLength: 0.75,
    }),
  },
  {
    kind: 'knightBoots',
    label: "Knight's Boots",
    subtitle: 'Articulated steel shin greaves & riveted sabaton armor feet',
    slot: 'footwear',
    browseCategory: 'footwear',
    attachBodyPart: 'leftFoot',
    controls: { hem: true },
    defaults: spec('knightBoots', 'footwear', 'steel', '#CBD5E1', '#475569', '#F2C230', {
      hemLength: 0.85,
    }),
  },
  {
    kind: 'spaceBoots',
    label: 'Space Boots',
    subtitle: 'Insulated pressurized moon-boots with ribbed sole treads',
    slot: 'footwear',
    browseCategory: 'footwear',
    attachBodyPart: 'leftFoot',
    controls: { hem: true },
    defaults: spec('spaceBoots', 'footwear', 'spaceSynth', '#F1F5F9', '#F97316', '#475569', {
      hemLength: 0.7,
    }),
  },
  {
    kind: 'sandals',
    label: 'Sandals',
    subtitle: 'Contoured footbed soles with crisscrossing leather ankle straps',
    slot: 'footwear',
    browseCategory: 'footwear',
    attachBodyPart: 'leftFoot',
    controls: { strapWidth: true },
    defaults: spec('sandals', 'footwear', 'leather', '#92400E', '#D97706', '#451A03', {
      strapWidth: 0.55,
    }),
  },

  // ── GLOVES & GAUNTLETS ────────────────────────────────────────────────────
  {
    kind: 'leatherGloves',
    label: 'Leather Gloves',
    subtitle: 'Supple fitted gloves with turned wrist cuffs',
    slot: 'gloves',
    browseCategory: 'gloves',
    attachBodyPart: 'rightHand',
    controls: { hem: true },
    defaults: spec('leatherGloves', 'gloves', 'leather', '#5C3A21', '#3E2723', '#D97706', {
      hemLength: 0.45,
    }),
  },
  {
    kind: 'gardenGloves',
    label: 'Garden Gloves',
    subtitle: 'Breathable cotton & reinforced grip palms with wide cuff',
    slot: 'gloves',
    browseCategory: 'gloves',
    attachBodyPart: 'rightHand',
    controls: { hem: true },
    defaults: spec('gardenGloves', 'gloves', 'cotton', '#22C55E', '#FEF08A', '#15803D', {
      hemLength: 0.52,
    }),
  },
  {
    kind: 'knightGloves',
    label: "Knight's Gloves",
    subtitle: 'Padded leather gloves reinforced with steel knuckle plates',
    slot: 'gloves',
    browseCategory: 'gloves',
    attachBodyPart: 'rightHand',
    controls: { hem: true },
    defaults: spec('knightGloves', 'gloves', 'steel', '#94A3B8', '#451A03', '#CBD5E1', {
      hemLength: 0.55,
    }),
  },
  {
    kind: 'knightGauntlets',
    label: "Knight's Gauntlets",
    subtitle: 'Armored steel forearm vambraces & flared wrist bells',
    slot: 'gloves',
    browseCategory: 'gloves',
    attachBodyPart: 'rightHand',
    controls: { hem: true },
    defaults: spec('knightGauntlets', 'gloves', 'steel', '#CBD5E1', '#475569', '#F2C230', {
      hemLength: 0.95,
    }),
  },
  {
    kind: 'spaceGloves',
    label: 'Space Gloves',
    subtitle: 'Padded EVA astronaut gloves with locking metal wrist rings',
    slot: 'gloves',
    browseCategory: 'gloves',
    attachBodyPart: 'rightHand',
    controls: { hem: true },
    defaults: spec('spaceGloves', 'gloves', 'spaceSynth', '#F8FAFC', '#F97316', '#38BDF8', {
      hemLength: 0.65,
    }),
  },

  // ── BELTS, CAPES & PACKS ──────────────────────────────────────────────────
  {
    kind: 'belt',
    label: 'Belt',
    subtitle: 'Contoured waist belt with brass buckle & adjustable thickness',
    slot: 'belt',
    browseCategory: 'backBelt',
    attachBodyPart: 'hips',
    controls: { belt: true, pockets: true },
    defaults: spec('belt', 'belt', 'leather', '#5C3A21', '#D4AF37', '#78350F', {
      beltThickness: 0.55,
      hasPockets: true,
    }),
  },
  {
    kind: 'drapedCape',
    label: 'Draped Cloak / Cape',
    subtitle: 'Curved shoulder-hugging cloth mantle with flowing back waves & clasp',
    slot: 'back',
    browseCategory: 'backBelt',
    attachBodyPart: 'back',
    controls: { hem: true, drapeWave: true, collar: true },
    defaults: spec('drapedCape', 'back', 'velvet', '#1E7A46', '#F2C230', '#14532D', {
      hemLength: 0.95,
      hemFlare: 0.55,
      drapeWave: 0.7,
      hasCollar: true,
    }),
  },
  {
    kind: 'backpack',
    label: 'Backpack',
    subtitle: 'Ergonomic contoured pack with bedroll, stitched flap & shoulder straps',
    slot: 'back',
    browseCategory: 'backBelt',
    attachBodyPart: 'back',
    controls: { pockets: true, strapWidth: true },
    defaults: spec('backpack', 'back', 'leather', '#8B5A2B', '#C2410C', '#D4AF37', {
      hasPockets: true,
      strapWidth: 0.6,
    }),
  },
];

export const CLOTHING_PRESET_BY_KIND: Record<GarmentKind, ClothingPresetMeta> =
  CLOTHING_LIBRARY_CATALOG.reduce(
    (acc, meta) => {
      acc[meta.kind] = meta;
      return acc;
    },
    {} as Record<GarmentKind, ClothingPresetMeta>
  );

export function resolveTailoringSpec(
  kind: GarmentKind,
  overrides?: Partial<GarmentTailoringSpec> | null
): GarmentTailoringSpec {
  const base = CLOTHING_PRESET_BY_KIND[kind]?.defaults ?? CLOTHING_LIBRARY_CATALOG[0].defaults;
  return {
    ...base,
    ...(overrides ?? {}),
    kind,
    slot: base.slot,
  };
}

export interface FullOutfitBundle {
  id: string;
  label: string;
  subtitle: string;
  accent: string;
  wardrobe: CharacterWardrobe;
}

export const CURATED_OUTFIT_BUNDLES: FullOutfitBundle[] = [
  {
    id: 'knight_captain',
    label: 'Royal Knight',
    subtitle: 'Plumed helmet, steel chestplate, gauntlets, cape & greaves',
    accent: '#94A3B8',
    wardrobe: {
      head: { garmentKind: 'knightHelmet', tailoring: { hasFeather: true } },
      top: { garmentKind: 'knightArmor' },
      bottom: { garmentKind: 'pants', primaryColor: '#334155', tailoring: { legFit: 0.05 } },
      footwear: { garmentKind: 'knightBoots' },
      gloves: { garmentKind: 'knightGauntlets' },
      belt: { garmentKind: 'belt', tailoring: { beltThickness: 0.72 } },
      back: { garmentKind: 'drapedCape', primaryColor: '#B91C1C' },
    },
  },
  {
    id: 'astronaut',
    label: 'Space Explorer',
    subtitle: 'Bubble helmet, EVA suit, pressurized gloves & moon boots',
    accent: '#38BDF8',
    wardrobe: {
      head: { garmentKind: 'spaceHelmet' },
      top: { garmentKind: 'spaceSuit' },
      bottom: { garmentKind: 'pants', primaryColor: '#F1F5F9', tailoring: { legFit: 0.45, legTaper: 0.55 } },
      footwear: { garmentKind: 'spaceBoots' },
      gloves: { garmentKind: 'spaceGloves' },
      belt: { garmentKind: 'belt', primaryColor: '#334155', secondaryColor: '#38BDF8', tailoring: { beltThickness: 0.65 } },
      back: { garmentKind: 'backpack', primaryColor: '#E2E8F0', secondaryColor: '#F97316' },
    },
  },
  {
    id: 'forest_ranger',
    label: 'Forest Ranger',
    subtitle: 'Wide-brimmed feather hat, emerald tunic, cape, boots & backpack',
    accent: '#22C55E',
    wardrobe: {
      head: { garmentKind: 'wideBrimHat', tailoring: { hasFeather: true } },
      top: { garmentKind: 'tunic', primaryColor: '#1E7A46' },
      bottom: { garmentKind: 'pants', primaryColor: '#3F2E21', tailoring: { legFit: 0.15, legTaper: 0.45 } },
      footwear: { garmentKind: 'boots' },
      gloves: { garmentKind: 'leatherGloves' },
      belt: { garmentKind: 'belt' },
      back: { garmentKind: 'drapedCape', primaryColor: '#166534' },
    },
  },
  {
    id: 'summer_dress',
    label: 'Sunlit Dress',
    subtitle: 'Flowing flared dress, straw-toned wide hat & leather sandals',
    accent: '#EC4899',
    wardrobe: {
      head: { garmentKind: 'wideBrimHat', primaryColor: '#DFC27D', secondaryColor: '#EC4899', tailoring: { hasFeather: false } },
      top: { garmentKind: 'dress' },
      footwear: { garmentKind: 'sandals' },
      belt: { garmentKind: 'belt', primaryColor: '#78350F', tailoring: { beltThickness: 0.28, hasPockets: false } },
    },
  },
  {
    id: 'master_smith',
    label: 'Village Blacksmith',
    subtitle: 'Heavy oiled-leather apron over rolled shirt, boots & tough gloves',
    accent: '#D97706',
    wardrobe: {
      top: { garmentKind: 'blacksmithApron' },
      bottom: { garmentKind: 'pants', primaryColor: '#292524', tailoring: { legFit: 0.35 } },
      footwear: { garmentKind: 'boots', primaryColor: '#292524' },
      gloves: { garmentKind: 'leatherGloves', primaryColor: '#292524' },
      belt: { garmentKind: 'belt', tailoring: { beltThickness: 0.78 } },
    },
  },
  {
    id: 'master_chef',
    label: 'Village Chef',
    subtitle: 'Tall pleated toque hat, crisp buttoned shirt, vest & shoes',
    accent: '#F8FAFC',
    wardrobe: {
      head: { garmentKind: 'chefsHat' },
      top: { garmentKind: 'longSleeveShirt', primaryColor: '#F8FAFC', secondaryColor: '#1E293B', tailoring: { hasButtons: true, hasCollar: true } },
      bottom: { garmentKind: 'pants', primaryColor: '#1E293B', tailoring: { legFit: 0.18 } },
      footwear: { garmentKind: 'shoes', primaryColor: '#111827' },
    },
  },
  {
    id: 'bandit_rogue',
    label: 'Shadow Bandit',
    subtitle: 'Eye mask, fedora, dark leather armor, cloak & boots',
    accent: '#8B5CF6',
    wardrobe: {
      head: { garmentKind: 'fedora', primaryColor: '#1F2937', secondaryColor: '#DC2626' },
      mask: { garmentKind: 'blackMask' },
      top: { garmentKind: 'leatherArmor', primaryColor: '#292524', secondaryColor: '#1C1917' },
      bottom: { garmentKind: 'pants', primaryColor: '#18181B', tailoring: { legFit: 0.1, legTaper: 0.5 } },
      footwear: { garmentKind: 'boots', primaryColor: '#1C1917' },
      gloves: { garmentKind: 'leatherGloves', primaryColor: '#1C1917' },
      back: { garmentKind: 'drapedCape', primaryColor: '#1E1B4B' },
    },
  },
  {
    id: 'casual_hero',
    label: 'Casual Explorer',
    subtitle: 'Baseball cap, fitted t-shirt, cargo shorts, socks & sneakers',
    accent: '#3B82F6',
    wardrobe: {
      head: { garmentKind: 'baseballCap' },
      top: { garmentKind: 'tshirt' },
      bottom: { garmentKind: 'shorts' },
      socks: { garmentKind: 'socks' },
      footwear: { garmentKind: 'shoes', primaryColor: '#DC2626', secondaryColor: '#F8FAFC' },
    },
  },
];
