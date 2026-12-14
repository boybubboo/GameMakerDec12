import {
  type CharacterFurArchetypeId,
} from '../../../three/characterMakerBuilder';
import type {
  CharacterBodyGearStyle,
  CharacterBodyPartKey,
  CharacterEarStyle,
  CharacterEyebrowExpression,
  CharacterEyePupilStyle,
  CharacterEyewearStyle,
  CharacterFootStyle,
  CharacterHairStyle,
  CharacterHandStyle,
  CharacterHeadGearStyle,
  CharacterHornStyle,
  CharacterMouthStyle,
  CharacterNoseStyle,
  CharacterNostrilStyle,
  CharacterSpikesStyle,
  CharacterSpikesZone,
  CharacterSurfaceCoatMode,
  CharacterTailStyle,
  CharacterTeethStyle,
  CharacterWingStyle,
  CustomClipSlot,
} from '../../../types/maker';

export type InspectorTab = 'body' | 'limbs' | 'coat' | 'extras' | 'eyes' | 'paint';
export type PreviewAnimMode = 'rest' | CustomClipSlot;
export type CameraPreset = 'fullBody' | 'face' | 'side' | 'back';

export const BODY_PART_ITEMS: { key: CharacterBodyPartKey; label: string; group: string }[] = [
  { key: 'head', label: 'Head (Main Skull)', group: 'Core' },
  { key: 'headCrown', label: 'Head Crown / Brow', group: 'Core' },
  { key: 'headJaw', label: 'Head Jaw / Chin', group: 'Core' },
  { key: 'muzzle', label: 'Muzzle (5-Seg)', group: 'Core' },
  { key: 'neck', label: 'Neck', group: 'Core' },
  { key: 'torso', label: 'Chest / Torso', group: 'Core' },
  { key: 'belly', label: 'Belly / Waist', group: 'Core' },
  { key: 'hips', label: 'Hips / Pelvis', group: 'Core' },
  { key: 'upperArm', label: 'Upper Arm', group: 'Limbs' },
  { key: 'lowerArm', label: 'Forearm', group: 'Limbs' },
  { key: 'upperLeg', label: 'Upper Leg / Thigh', group: 'Limbs' },
  { key: 'lowerLeg', label: 'Lower Leg / Shin', group: 'Limbs' },
  { key: 'tail', label: 'Tail', group: 'Extra' },
  { key: 'extraArm', label: 'Extra Arms', group: 'Extra' },
  { key: 'extraLeg', label: 'Extra Legs', group: 'Extra' },
];

export const HAND_OPTIONS: { id: CharacterHandStyle; label: string }[] = [
  { id: 'fingers5', label: '5 Fingers + Thumb' },
  { id: 'fingers4', label: '4 Fingers + Thumb' },
  { id: 'fingers3', label: '3 Fingers + Thumb' },
  { id: 'fingers2', label: '2 Fingers + Thumb' },
  { id: 'birdWing', label: 'Feathered Bird Wing' },
  { id: 'paw', label: 'Rounded Paw' },
  { id: 'claw', label: 'Sharp Claws' },
  { id: 'hoof', label: 'Hoof' },
  { id: 'nub', label: 'Clay Nub' },
];

export const FOOT_OPTIONS: { id: CharacterFootStyle; label: string }[] = [
  { id: 'biped', label: 'Biped Foot' },
  { id: 'paw', label: 'Creature Paw' },
  { id: 'claw', label: 'Clawed Talons' },
  { id: 'hoof', label: 'Hoofs' },
];

export const EAR_OPTIONS: { id: CharacterEarStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'rabbitLong', label: 'Rabbit Long' },
  { id: 'rabbitFloppy', label: 'Rabbit Floppy' },
  { id: 'squirrelRound', label: 'Round (Bear / Squirrel)' },
  { id: 'catFoxTriangle', label: 'Fox / Cat Point' },
  { id: 'dogFloppy', label: 'Dog Floppy' },
  { id: 'horsePerked', label: 'Horse Perked' },
  { id: 'human', label: 'Human' },
  { id: 'elfPointed', label: 'Elf Pointed' },
  { id: 'animalPerk', label: 'Animal Perk' },
  { id: 'floppy', label: 'Floppy Hound' },
  { id: 'bat', label: 'Bat Scallop' },
  { id: 'fin', label: 'Aquatic Fin' },
  { id: 'antennae', label: 'Antennae' },
];

export const HORN_OPTIONS: { id: CharacterHornStyle; label: string }[] = [
  { id: 'straight', label: 'Straight' },
  { id: 'curvedBack', label: 'Swept Back' },
  { id: 'ramSpiral', label: 'Ram Spiral' },
  { id: 'devilSweep', label: 'Devil Curve' },
  { id: 'antler', label: 'Antler Branch' },
];

export const WING_OPTIONS: { id: CharacterWingStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'birdRound', label: 'Bird Round' },
  { id: 'birdSoaring', label: 'Bird Soaring' },
  { id: 'birdLong', label: 'Bird Long' },
  { id: 'dragon', label: 'Dragon' },
  { id: 'bat', label: 'Bat Wings' },
  { id: 'feather', label: 'Feathered' },
  { id: 'fairy', label: 'Fairy' },
  { id: 'fairyButterfly', label: 'Butterfly' },
  { id: 'angelFeather', label: 'Angel Feather' },
];

export const TAIL_OPTIONS: { id: CharacterTailStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'bunnyCotton', label: 'Bunny Cotton' },
  { id: 'squirrelPlume', label: 'Squirrel Plume' },
  { id: 'horseTail', label: 'Horse Tail' },
  { id: 'catTail', label: 'Cat Tail' },
  { id: 'dogTail', label: 'Dog Tail' },
  { id: 'foxBrush', label: 'Fox Brush' },
  { id: 'lionTail', label: 'Lion Tuft' },
  { id: 'geckoTail', label: 'Gecko Coiled' },
  { id: 'dragonTail', label: 'Dragon Tail' },
  { id: 'fishTail', label: 'Fish Tail' },
  { id: 'birdTail', label: 'Bird Tail' },
  { id: 'smooth', label: 'Smooth Taper' },
  { id: 'bulbTip', label: 'Bulb Tip' },
  { id: 'spiky', label: 'Spiky Ridge' },
  { id: 'fluffy', label: 'Fluffy Plume' },
  { id: 'fin', label: 'Fin Tail' },
];

export const HAIR_OPTIONS: {
  id: CharacterHairStyle;
  label: string;
  group: 'male' | 'female' | 'creature';
}[] = [
  // Male / Unisex
  { id: 'shortCrop', label: 'Short Crop', group: 'male' },
  { id: 'sidePart', label: 'Side Part', group: 'male' },
  { id: 'sweptSidePart', label: 'Swept Side Part', group: 'male' },
  { id: 'pompadour', label: 'Pompadour', group: 'male' },
  { id: 'messySpiky', label: 'Messy Spiky', group: 'male' },
  { id: 'undercut', label: 'Undercut', group: 'male' },
  { id: 'buzzFade', label: 'Buzz Fade', group: 'male' },
  { id: 'surferCurtains', label: 'Surfer Part', group: 'male' },
  // Female / Long
  { id: 'longStraight', label: 'Long Straight', group: 'female' },
  { id: 'longEndCurls', label: 'Long End Curls', group: 'female' },
  { id: 'bobCut', label: 'Classic Bob', group: 'female' },
  { id: 'bobFlip', label: 'Flipped Bob Curls', group: 'female' },
  { id: 'wavyShoulder', label: 'Wavy Shoulder', group: 'female' },
  { id: 'twinPigtails', label: 'Twin Pigtails', group: 'female' },
  { id: 'highBun', label: 'High Bun', group: 'female' },
  { id: 'braidedCrown', label: 'Braided Crown', group: 'female' },
  { id: 'ponytail', label: 'Ponytail', group: 'female' },
  { id: 'curlyAfro', label: 'Curly Afro', group: 'female' },
  // Creature & Stylized
  { id: 'spikyTufts', label: 'Spiky Tufts', group: 'creature' },
  { id: 'mohawk', label: 'Crest / Mohawk', group: 'creature' },
  { id: 'curlSwirl', label: 'Curl Swirl', group: 'creature' },
  { id: 'mushroomCap', label: 'Cap Dome', group: 'creature' },
  { id: 'horseMane', label: 'Horse Mane', group: 'creature' },
  { id: 'lionMane', label: 'Lion Mane', group: 'creature' },
  { id: 'featherTuft', label: 'Feather Tuft', group: 'creature' },
  { id: 'fluffyBangs', label: 'Fluffy Bangs', group: 'creature' },
];

export const SURFACE_COAT_OPTIONS: { id: CharacterSurfaceCoatMode; label: string; desc: string }[] = [
  { id: 'none', label: 'Smooth / None', desc: 'Clean base surface' },
  { id: 'feathersAvian', label: 'Avian Feathers', desc: 'Sleek layered bird plumage & wing coverts' },
  { id: 'feathersPlush', label: 'Downy Plumage', desc: 'Soft fluffy contour plumage' },
  { id: 'furFine', label: 'Fine Velvet Fur', desc: 'Dense bunny & squirrel micro-coat' },
  { id: 'furShort', label: 'Short Plush Fur', desc: 'Sleek contour-hugging pelage' },
  { id: 'furLong', label: 'Long Flowing Fur', desc: 'Layered fox & wolf pelage' },
  { id: 'furThickBear', label: 'Thick Bear Fur', desc: 'Broad shaggy guard hairs & volume' },
  { id: 'furClumped', label: 'Clumped Locks', desc: 'Chunky stylized mammoth tufts' },
  { id: 'scalesFish', label: 'Fish Scales', desc: 'Overlapping rounded shingles' },
  { id: 'scalesDragon', label: 'Dragon Scales', desc: 'Pointed armored scutes' },
  { id: 'scalesHex', label: 'Hex Reptile', desc: 'Crisp hex plate pattern' },
];

export const FUR_ARCHETYPE_OPTIONS: { id: CharacterFurArchetypeId; label: string; hint: string }[] = [
  { id: 'avianBluebird', label: 'Songbird Feathers', hint: 'Sleek body & wing contour plumage' },
  { id: 'plushDowny', label: 'Downy Chick / Owl', hint: 'Fluffy downy bird plumage' },
  { id: 'velvetBunny', label: 'Velvet Bunny', hint: 'Ultra-fine dense plush coat' },
  { id: 'fineSquirrel', label: 'Fine Squirrel', hint: 'Fine coat + extra-fluffy tail' },
  { id: 'fluffyFox', label: 'Fluffy Fox / Wolf', hint: 'Flowing guard hairs & chest ruff' },
  { id: 'shaggyBear', label: 'Thick Bear', hint: 'Broad thick clumped bear coat' },
  { id: 'sleekCat', label: 'Sleek Cat', hint: 'Soft contour-hugging short coat' },
  { id: 'woollyMammoth', label: 'Shaggy Beast', hint: 'Long heavy clumped locks' },
];

export const SPIKES_STYLE_OPTIONS: { id: CharacterSpikesStyle; label: string }[] = [
  { id: 'porcupineQuills', label: 'Porcupine Quills' },
  { id: 'boneSpikes', label: 'Monster Spikes' },
  { id: 'dorsalFins', label: 'Dorsal Fins' },
  { id: 'crystalSpines', label: 'Crystal Spines' },
];

export const SPIKES_ZONE_OPTIONS: { id: CharacterSpikesZone; label: string }[] = [
  { id: 'spine', label: 'Spine Ridge' },
  { id: 'headAndBack', label: 'Head & Back' },
  { id: 'shouldersAndBack', label: 'Shoulders & Back' },
  { id: 'fullBody', label: 'Full Body' },
];

export const EYEWEAR_OPTIONS: { id: CharacterEyewearStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'classicGlasses', label: 'Classic Glasses' },
  { id: 'roundGlasses', label: 'Round Glasses' },
  { id: 'goggles', label: 'Pilot Goggles' },
  { id: 'cyberVisor', label: 'Cyber Visor' },
  { id: 'monocle', label: 'Monocle' },
];

export const HEADGEAR_OPTIONS: { id: CharacterHeadGearStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'adventurerCap', label: 'Adventurer Cap' },
  { id: 'wizardHat', label: 'Wizard Hat' },
  { id: 'witchHat', label: 'Witch Hat' },
  { id: 'strawHat', label: 'Straw Sun Hat' },
  { id: 'beret', label: 'Artisan Beret' },
  { id: 'crown', label: 'Royal Crown' },
  { id: 'halo', label: 'Angel Halo' },
  { id: 'flowerCrown', label: 'Flower Crown' },
];

export const BODYGEAR_OPTIONS: { id: CharacterBodyGearStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'backpack', label: 'Backpack' },
  { id: 'quiver', label: 'Arrow Quiver' },
  { id: 'cape', label: 'Hero Cape' },
  { id: 'scarf', label: 'Cozy Scarf' },
  { id: 'pauldrons', label: 'Armor Pauldrons' },
];

export const PUPIL_OPTIONS: { id: CharacterEyePupilStyle; label: string }[] = [
  { id: 'round', label: 'Round' },
  { id: 'oval', label: 'Oval' },
  { id: 'catSlit', label: 'Cat Slit' },
  { id: 'starry', label: 'Starry Spark' },
  { id: 'glow', label: 'Glowing' },
];

export const BROW_EXPR_OPTIONS: { id: CharacterEyebrowExpression; label: string }[] = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'friendly', label: 'Friendly' },
  { id: 'determined', label: 'Fierce' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'sly', label: 'Sly' },
];

export const MOUTH_OPTIONS: { id: CharacterMouthStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'openSmile', label: 'Open D-Smile' },
  { id: 'openGrin', label: 'Open Wide Grin' },
  { id: 'openSurprised', label: 'Open Surprised' },
  { id: 'openWorried', label: 'Open Worried' },
  { id: 'smile', label: 'Smile Line' },
  { id: 'wideLine', label: 'Wide Line' },
  { id: 'smirk', label: 'Smirk' },
  { id: 'frown', label: 'Frown' },
  { id: 'catW', label: 'Cat / Bunny :3' },
  { id: 'fangs', label: 'Fangs' },
];

export const NOSE_OPTIONS: { id: CharacterNoseStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'buttonSphere', label: 'Button Sphere' },
  { id: 'oval', label: 'Oval' },
  { id: 'flatButton', label: 'Flat Button' },
  { id: 'longHuman', label: 'Long Nose' },
  { id: 'bulbous', label: 'Bulbous' },
  { id: 'triangleAnimal', label: 'Animal Nose' },
  { id: 'wideSnoutNose', label: 'Wide Snout Pad' },
];

export const NOSTRIL_STYLE_OPTIONS: { id: CharacterNostrilStyle; label: string }[] = [
  { id: 'teardrop', label: 'Teardrop' },
  { id: 'round', label: 'Round' },
  { id: 'slit', label: 'Slit' },
  { id: 'oval', label: 'Oval' },
];

export const TEETH_OPTIONS: { id: CharacterTeethStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'strips', label: 'Tooth Strips' },
  { id: 'canine', label: 'Canine Fangs' },
  { id: 'buck', label: 'Buck Teeth' },
  { id: 'stripsAndCanine', label: 'Strips + Fangs' },
];

export const MUZZLE_SEGMENT_LABELS = [
  '1 · Root Base',
  '2 · Upper Bridge',
  '3 · Mid Bridge',
  '4 · Pre-Tip Flare',
  '5 · Lip / Nose Tip',
] as const;

export const ANIM_OPTIONS: { id: PreviewAnimMode; label: string }[] = [
  { id: 'rest', label: 'Bind Pose' },
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'run', label: 'Run' },
  { id: 'hold', label: 'Hold' },
  { id: 'jump', label: 'Jump' },
  { id: 'interact', label: 'Wave' },
  { id: 'attack', label: 'Action' },
];

export const COLOR_SWATCHES = [
  '#F3C7A4', '#F6D6BA', '#C68642', '#7C4D33',
  '#3B82F6', '#10B981', '#F59E0B', '#EF4444',
  '#A855F7', '#EC4899', '#2DD4BF', '#334155',
  '#E5E7EB', '#1F2937',
];

