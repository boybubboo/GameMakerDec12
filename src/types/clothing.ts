export type GarmentSlot =
  | 'head'
  | 'neck'
  | 'mask'
  | 'top'
  | 'bottom'
  | 'socks'
  | 'footwear'
  | 'gloves'
  | 'belt'
  | 'back';

export type GarmentMaterialKind =
  | 'cotton'
  | 'wool'
  | 'leather'
  | 'steel'
  | 'gold'
  | 'spaceSynth'
  | 'velvet';

export type GarmentKind =
  // Headwear & Masks
  | 'baseballCap'
  | 'wideBrimHat'
  | 'fedora'
  | 'chefsHat'
  | 'knightHelmet'
  | 'hornedHelmet'
  | 'spaceHelmet'
  | 'thinCrown'
  | 'thickCrown'
  | 'wizardHat'
  | 'blackMask'
  // Neckwear
  | 'scarf'
  // Tops, Outerwear & Torso Armor
  | 'tshirt'
  | 'longSleeveShirt'
  | 'tunic'
  | 'dress'
  | 'vest'
  | 'jacket'
  | 'knightArmor'
  | 'leatherArmor'
  | 'blacksmithApron'
  | 'spaceSuit'
  // Bottoms
  | 'pants'
  | 'shorts'
  | 'skirt'
  // Footwear & Socks
  | 'socks'
  | 'shoes'
  | 'boots'
  | 'knightBoots'
  | 'spaceBoots'
  | 'sandals'
  // Gloves & Gauntlets
  | 'leatherGloves'
  | 'gardenGloves'
  | 'knightGloves'
  | 'knightGauntlets'
  | 'spaceGloves'
  // Belts, Capes & Packs
  | 'belt'
  | 'drapedCape'
  | 'backpack';

export interface GarmentTailoringSpec {
  kind: GarmentKind;
  slot: GarmentSlot;
  materialKind: GarmentMaterialKind;
  primaryColor: string;
  secondaryColor: string;
  trimColor: string;
  /** 0 = sleeveless, ~0.28 = short tee sleeve, ~0.58 = 3/4, ~0.95 = wrist length */
  sleeveLength: number;
  /** -0.35 = snug fitted sleeve, 0.25 = relaxed, 1.0 = loose/billowy */
  sleeveFit: number;
  /** 0 = snug sleeve cuff hole, 0.25 = classic tee opening, 1.0 = wide open sleeve hole */
  sleeveOpening?: number;
  /** -0.25 = tailored tight fit, 0.2 = natural, 1.0 = loose/oversized */
  bodyFit: number;
  /** 0.25 = cropped, 0.65 = standard waist/hip, 1.35 = long tunic or full dress skirt */
  hemLength: number;
  /** -0.35 = inward snug taper at shirt base, 0 = straight, 1.0 = flared/A-line */
  hemFlare: number;
  /** 0.15 = high crew collar, 0.5 = relaxed crew, 1.0 = wide open scoop/V neck */
  neckOpening: number;
  hasCollar: boolean;
  /** 0.2..1.0 collar fold height */
  collarHeight: number;
  hasButtons: boolean;
  hasPockets: boolean;
  /** -0.25 = skinny/snug pants, 0.25 = straight relaxed, 1.0 = baggy trousers */
  legFit: number;
  /** -0.45 = flared/wide leg opening, 0 = straight, 1.0 = tapered ankle cuff */
  legTaper: number;
  /** 0.2 = thin strap belt, 0.55 = classic belt, 1.0 = wide heavy utility/knight belt */
  beltThickness: number;
  /**Feather plume toggle for knight helmet / fedora / wide-brimmed hat */
  hasFeather: boolean;
  /** 0..1 hat brim width multiplier scale */
  hatBrimWidth: number;
  /** 0.55..1.35 scale of hat opening hole where it meets the head (default 1.0) */
  hatOpeningScale?: number;
  /** 0.55..1.55 scale of upper hat crown width (default 1.0) */
  hatCrownWidth?: number;
  /** 0.45..1.85 scale of hat crown height (default 1.0) */
  hatCrownHeight?: number;
  /** -0.07..0.09 vertical offset in meters to sit hat lower or higher on head (default 0) */
  hatSitHeight?: number;
  /** -180..180 yaw spin in degrees around head (e.g. baseball cap bill to side or back) */
  hatYawDeg?: number;
  /** -45..45 pitch tilt forward/back in degrees */
  hatPitchDeg?: number;
  /** -45..45 side roll tilt in degrees */
  hatRollDeg?: number;
  /** 0..1 cartoon Mickey-style glove puffiness inflation (0 = fitted, 1 = plump cartoon hand) */
  glovePuffiness?: number;
  /** 0..1 hinged visor openness (knight helmet) or visor opacity/lift */
  visorOpen: number;
  /** 0..1 amplitude of organic cloth folds & waves */
  drapeWave: number;
  /** 0.2..1.0 strap thickness for aprons, sandals & packs */
  strapWidth: number;
}

export interface WardrobeSlotEntry {
  /** Entry source kind ('library' built-in preset or 'customAsset' tailored in Object Maker) */
  source?: 'library' | 'customAsset';
  /** Built-in library garment kind (present when using library preset or customized copy) */
  garmentKind?: GarmentKind;
  /** Custom asset ID when dressed with an outfit modified & saved in Object Maker */
  customAssetId?: string;
  /** Optional tailoring parameter overrides applied on top of preset/custom recipe */
  tailoring?: Partial<GarmentTailoringSpec>;
  /** Per-character body fit fine-tuning */
  fitScale?: number;
  /** Negative pulls closer/snugger to skin; positive adds breathing room */
  fitSnugness?: number;
  offsetY?: number;
  offsetZ?: number;
  primaryColor?: string;
  secondaryColor?: string;
  trimColor?: string;
}

export type CharacterWardrobe = Partial<Record<GarmentSlot, WardrobeSlotEntry | null>>;
