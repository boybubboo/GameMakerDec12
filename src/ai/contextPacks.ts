import type { SkeletonInspection } from '../three/animation/proceduralRigAnimator';
import type { CharacterMakerDoc } from '../types/maker';
import { getSavedCharacterStyleEntry } from '../utils/vaults/defaultCharacterPresets';
import type {
  AiStudioContextId,
  CharacterPromptGuide,
  DrivingGuideMod,
  DrivingGuideVehicleStyle,
  DrivingPromptGuide,
  PlatformerPromptGuide,
  RoguelikeGuideTrap,
  RoguelikePromptGuide,
  RoguelikeScenarioPreset,
  RpgPromptGuide,
  RpgScenarioPreset,
} from './studioBridge';

export const PLATFORMER_WORLD_STARTER_PROMPTS: string[] = [
  'Donkey Kong style vertical steel girder tower going upward with ladders, rolling hazards, spring launcher and treasure at the summit',
  'Donkey Kong Country layered jungle floor with elevated wooden canopy branches, climbable vines, baddies patrolling limbs and a secret bonus room',
  'Classic flat 2D sunny cliff run with moving platforms, spinning saw trap, giant bounce spring and hidden cavern treasure vault',
  'Deep coral underwater platformer with low-gravity swim feel, rising bubble streams, glowing kelp ledges, coral arches and sunken pearl vault',
];

export const DRIVING_WORLD_STARTER_PROMPTS: string[] = [
  'Winding tropical island road across volcanic cliffs with giant chasm gaps, timber stunt ramps, Mario Kart-style flight bonus cubes and glowing boost pads',
  'Flintstones prehistoric stone-age roller car with twin granite cylinder wheels, rustic log chassis, bone roll cage and dinosaur rib arches along a winding canyon dirt trail',
  'Formula 1 red sleek missile racer with low ground effect aero wings, thick mag slicks, neon boost pads and high-speed banked apex turns across a coastline circuit',
  'Porsche-style sport coupe with tinted sunroof, thick mag wheels, chasm glider wings and stunt jumps over island ocean inlets',
];

export const ROGUELIKE_WORLD_STARTER_PROMPTS: string[] = [
  'High-tech Cyberpunk Lab with neon cyan panels, holographic grid floors, laser tripwires, acid puddles, patrolling mech enforcers and Rogue Overseer AI boss',
  'Overgrown Mayan Jungle Ruins with ancient mossy stone walls, jungle earth, poison dart pillars, saw blades, jungle serpents and Jungle Behemoth boss',
  'Glacial Frost Citadel with translucent crystalline ice walls, permafrost floors, frost spike traps, frost wraiths and Glacial Sovereign boss',
  'Volcanic Abyss Caverns with obsidian basalt walls, ember basalt floors, fire geysers, lava plates, magma brutes and Infernal Dreadlord boss',
  'Sunken Coral Temple with abyssal coral walls, sea sand floors, whirlpool vortex traps, coral relics, abyssal lurkers and Leviathan Sovereign boss',
  'Desert Sandstone Pyramid with ancient hieroglyphs, desert sand, gold sarcophagi, poison dart pillars, mummy guards and Pharaoh Guardian boss',
  'Astral Cosmic Void with starry nebula tiles, void conduits, gravity saw vortexes, astral phantoms and Void Dreadlord boss',
];

export const RPG_WORLD_STARTER_PROMPTS: string[] = [
  'Detailed medieval village with rustic timber tavern, blacksmith forge, distressed organic wood fences, wandering chickens, stone village well, weathered broken stone paths, and recruited knight & mage companions',
  'Overgrown jungle temple ruins with lush tropical banyan & palm trees with hanging liana vines, giant exotic monstera plants, humid mist, rope bridge with wooden slats & broken slat across a chasm, and fanned-out reward cards',
  'Deep dark wooded forest so lush the sky is hidden, hidden magic glowing inside an ancient hollow tree and forest cottage, weathered stepping stones, and an ogre brute guarding a rune shrine',
  'Isometric cutaway cottage & tavern interior with warm hearth fireplace, volumetric lantern light beams, alchemy shelves, wooden tables, secret cave cellar, and both traditional chest loot & fanned card choices',
];

import { BUILDING_MAKER_AI_SYSTEM_PROMPT } from './buildingMakerAi';
export interface AiContextMeta {
  id: AiStudioContextId;
  title: string;
  tagline: string;
  accentHex: string;
  saveAreaLabel: string;
  starterPrompts: string[];
}

export const AI_CONTEXT_META: Record<AiStudioContextId, AiContextMeta> = {
  world: {
    id: 'world',
    title: 'World Terraform AI',
    tagline: 'Sculpts Jolt physics terrain, hydraulic erosion landforms, enterable caves, river gorges, walk-in architecture, bridges & BotW canopy ecosystems.',
    accentHex: '#20B46A',
    saveAreaLabel: 'Apply to World',
    starterPrompts: [
      'Nottingham River Gorge with medieval walk-in tavern, blacksmith forge, watermill, stone arch bridge, cobblestone trails, and hillside sheep pasture',
      'Mystical Alpine Crags with winding mountain spiral path, enterable crystal grotto with glowing blue spring, peak rope bridge, and ancient hollow magic oak',
      'Terraced Desert Canyon with carved river oasis, hanging rope bridges, sandstone ruins, and weeping willow groves',
      'Bear mountain with a large blue crystal cave at the base, winding spiral path, launch spring pads, and a summit oak look-out',
    ],
  },
  building: {
    id: 'building',
    title: 'Building Maker AI',
    tagline: 'Builds handcrafted piece-by-piece structures: terrain-grounded foundations, walls & openings, overhanging roofs, beveled beams, iron hinges, spatially aware interiors & lived-in weathering.',
    accentHex: '#D97706',
    saveAreaLabel: 'Build Piece-by-Piece',
    starterPrompts: [
      'Weathered stone castle keep with stacked mossy fieldstone, corner turret, iron-hinged oak doorway, and warm hearth inside',
      'Cozy timber-framed woodland tavern with cantilevered beams, glowing lanterns, bar counter, and rain-streaked aged plaster',
      'Ancient mossy hobbit cottage with round wooden door, flower boxes, climbing ivy, quilt bed, and bookshelf',
      'Stone and iron blacksmith forge with dry-stack masonry, weapon rack, hanging guild sign, and soot-weathered hearth',
    ],
  },
  character: {
    id: 'character',
    title: 'Character Maker AI',
    tagline: 'Sculpts SDF clay proportions, coat, armor/addons, facial hair, expressions & rig traits.',
    accentHex: '#A855F7',
    saveAreaLabel: 'Save to Chars',
    starterPrompts: [
      'A valiant medieval knight in gleaming steel plate armor with shoulder pauldrons, crimson cape, closed visor helmet and iron boots',
      'Stocky anthropomorphic brown bear hero with round ears, broad shoulders, warm snout and determined brows',
      'Wise elder wizard with long pointed blue hat, flowing white beard, dark cloak and glowing amber eyes',
    ],
  },
  creature: {
    id: 'creature',
    title: 'Creature Maker AI',
    tagline: 'Designs quadruped, 6-leg or 8-leg beasts, windup telegraphs, attacks & boss/buddy abilities.',
    accentHex: '#EC4899',
    saveAreaLabel: 'Save Beast',
    starterPrompts: [
      'Sneaky mountain goat baddie with swept horns, hooves, charge ram attack and stomp telegraph',
      'Boss Queen Bee guardian with insect wings, stinger tail, striped coat and dance-then-sting attack',
      'Six-legged crystal cavern drake with icy scales, glowing eyes and breath attack',
    ],
  },
  cast: {
    id: 'cast',
    title: 'Cast & Hero AI',
    tagline: 'Creates monsters, bosses, buddies or NPCs directly into your cast roster and level.',
    accentHex: '#0EA5E9',
    saveAreaLabel: 'Add to Cast',
    starterPrompts: [
      'Create a boss bee guardian with wing flap, dance windup and venomous sting',
      'Create a grumpy mountain goat sentry ready to ram intruders down the slope',
      'Create a friendly honeybee scout buddy who warns the hero near the mountain trail',
    ],
  },
  motion: {
    id: 'motion',
    title: 'Motion Studio AI',
    tagline: 'Generates keyframe animations for your selected hero, beast or uploaded GLB rig straight onto the timeline.',
    accentHex: '#7C5CFF',
    saveAreaLabel: 'Save to Motion Library',
    starterPrompts: [
      'Heavy bear ground-pound slam: wind up arms high, crouch fast and slam both fists down',
      'Boss bee telegraph dance before stinging: rhythmic figure-8 hover sway then sharp forward lunge',
      'Alert goat headbutt ram: lower horns low, paw the ground then burst forward',
    ],
  },
  logic: {
    id: 'logic',
    title: 'Logic & Multi-Level Planner AI',
    tagline: 'Plans connected levels, portals, save plinths, NPCs, bosses, objectives & When-If-Then game rules.',
    accentHex: '#A855F7',
    saveAreaLabel: 'Build Game System',
    starterPrompts: [
      'Bear honey quest: Bear starts sad in Crystal Cave with empty honey jar, climbs Spiral Mountain dodging 8 sneaky goats using ground pound, defeats dancing Boss Bee under summit oak to win Magic Spoon & Honey',
      '3-level woodland adventure: Forest Village hub with Save Plinth & Elder NPC -> Misty Cavern -> Sky Citadel Boss',
      'Mountain trial with portal gates, key treasure chest, checkpoint plinth and boss arena',
    ],
  },
  object: {
    id: 'object',
    title: 'Object Creator AI',
    tagline: 'Builds curved splines (bows, horns, cables), tapered/bent primitives, turned lathes, organic SDF sculptures & boolean cutouts.',
    accentHex: '#7C5CFF',
    saveAreaLabel: 'Save to Objects',
    starterPrompts: [
      'Recurved wooden hunter bow with tapered flat limbs, leather hand grip, taut thin bowstring and nocked arrow',
      'Warm glowing iron & amber-glass hanging trail lantern with curved handle ring and cap',
      'Vintage flintlock pistol with carved wooden stock, tapered metal barrel, trigger guard cutout and hammer',
    ],
  },
  plant: {
    id: 'plant',
    title: 'Plant Creator AI',
    tagline: 'Builds botanical leaf clumps, flowers & bioluminescent cave flora using Maker leaf/petal builders.',
    accentHex: '#20B46A',
    saveAreaLabel: 'Save to Plants',
    starterPrompts: [
      'Glowing blue cave crystal fern cluster with bioluminescent tips and arched fronds',
      'Lush golden wildflower & clover clump with warm petal fan and central bloom',
      'Giant tropical monstera & banana leaf cluster with deep veins',
    ],
  },
  tree: {
    id: 'tree',
    title: 'Tree Creator AI',
    tagline: 'Configures bark, gnarl, roots, owl hollows, canopies, seasonal leaves & fruit for Tree Studio.',
    accentHex: '#16A34A',
    saveAreaLabel: 'Save to Trees',
    starterPrompts: [
      'Gnarly ancient summit oak with wide twisted roots, owl hollow, golden amber beehive fruit and rich green canopy',
      'Tall alpine snow-heavy conifer pine with frosted lower boughs and dark bark',
      'Mystic glowing blossom fantasy tree with swirling branches and lantern fruit',
    ],
  },
  interface: {
    id: 'interface',
    title: 'Interface & Controls Stylist AI',
    tagline: 'Crafts complete custom HUDs, 3D arcade/gamepad/wooden controls, textured & worn panels, arbitrary shapes, typography, ghost opacity, and matching speech bubbles.',
    accentHex: '#F59E0B',
    saveAreaLabel: 'Apply Interface Style',
    starterPrompts: [
      'Medieval fantasy interface with distressed sepia parchment panels, burned edges, paper tears, carved oak buttons, wooden lever joystick, Cinzel lettering, and burned scroll speech bubbles',
      'Futuristic sci-fi HUD with dark metallic circuit panels, chamfered glowing cyan holokeys, holographic reticle joystick, Orbitron font, ghosted transparency, and sci-fi hologram bubbles',
      'Classic 3D arcade cabinet controls with glossy dome plunger buttons, candy red ball-top joystick, segmented neon health bar, and 3D gloss speech bubbles',
      'Modern graphic novel UI with halftone slanted panels, comic pop action buttons, bold ink outlines, Bangers lettering, and graphic novel speech bubbles',
      'Ultra-minimal ghosted glass HUD at 35% opacity with subtle rounded 3D thumbstick and sleek translucent dialogue',
    ],
  },
  audio: {
    id: 'audio',
    title: 'Audio & Score Director AI',
    tagline: 'Scores your level soundtrack, spatial map audio zones, event SFX slots, entity triggers & custom synth SFX.',
    accentHex: '#EC4899',
    saveAreaLabel: 'Apply Score to Level',
    starterPrompts: [
      'Score this entire level using fitting music, gameplay SFX slots, spatial map audio zones for caves/water, and boss triggers',
      'Give this level a tense battle vibe near enemies and an uplifting victory anthem when all baddies are defeated',
      'Synthesize a custom retro crystal chime and stone gate rumble and wire them into key game sections',
    ],
  },
};

export interface GlbAiSummary {
  fileName: string;
  inspection: SkeletonInspection;
  animationClips: string[];
}

function summarizeSavedHumanoidBlueprint(
  styleLabel: 'STYLIZED' | 'REALISTIC',
  presetId: 'stylizedHumanoid' | 'standardHumanoid',
  doc: CharacterMakerDoc,
  savedName?: string
): string {
  const summaryPayload = {
    savedName: savedName || styleLabel,
    presetId,
    humanoidStyle: styleLabel === 'STYLIZED' ? 'stylized' : 'realistic',
    materialFinish: doc.materialFinish,
    blendSmoothness: doc.blendSmoothness,
    shoulderWidth: doc.shoulderWidth,
    shoulderHeightOffset: doc.shoulderHeightOffset ?? 0,
    shoulderDrape: doc.shoulderDrape ?? (styleLabel === 'STYLIZED' ? 0.96 : 0),
    bellyForwardCurve: doc.bellyForwardCurve ?? (styleLabel === 'STYLIZED' ? 0.68 : 0),
    hipWidth: doc.hipWidth,
    legStanceWidth: doc.legStanceWidth,
    armSpreadDeg: doc.armSpreadDeg,
    headHeightOffset: doc.headHeightOffset ?? 0,
    headForwardTilt: doc.headForwardTilt ?? 0.01,
    faceLowerWidth: doc.faceLowerWidth ?? 0,
    faceLowerSquareness: doc.faceLowerSquareness ?? 0,
    faceChinFlatten: doc.faceChinFlatten ?? 0,
    faceEyeSocketDepth: doc.faceEyeSocketDepth ?? 0.44,
    faceCheekRecessDepth: doc.faceCheekRecessDepth ?? 0.4,
    faceCheekFullness: doc.faceCheekFullness ?? 0.44,
    faceMouthDimension: doc.faceMouthDimension ?? 0.48,
    faceBrowSoftness: doc.faceBrowSoftness ?? 0.36,
    headScaleBase: {
      midRadius: doc.head.midRadius,
      length: doc.head.length,
      squashX: doc.head.squashX ?? 1,
      squashZ: doc.head.squashZ ?? 1,
    },
    torsoScaleBase: {
      startRadius: doc.torso.startRadius,
      midRadius: doc.torso.midRadius,
      endRadius: doc.torso.endRadius,
      length: doc.torso.length,
    },
    bellyScaleBase: {
      midRadius: doc.belly.midRadius,
      length: doc.belly.length,
    },
    handStyle: doc.handStyle,
    handScale: doc.handScale,
    footStyle: doc.footStyle,
    footScale: doc.footScale,
    earStyle: doc.earStyle,
    earSize: doc.earSize,
    noseStyle: doc.noseStyle,
    mouthStyle: doc.mouthStyle,
    hairStyle: doc.hairStyle,
    hairColor: doc.hairColor,
    headColor: doc.head.color,
    coatColor: doc.torso.color,
    limbsColor: doc.upperLeg.color,
    bellyColor: doc.bellyColor,
    extremityTipColor: doc.extremityTipColor,
    irisColor: doc.irisColor,
  };
  return `- USER SAVED ${styleLabel} DEFAULT ★ (${savedName || presetId}): ${JSON.stringify(summaryPayload)}`;
}

export function formatSavedCharacterStyleBlueprints(): string {
  const stylizedEntry = getSavedCharacterStyleEntry('stylized');
  const realisticEntry = getSavedCharacterStyleEntry('realistic');
  const lines: string[] = [];

  if (stylizedEntry?.doc) {
    lines.push(
      summarizeSavedHumanoidBlueprint(
        'STYLIZED',
        'stylizedHumanoid',
        stylizedEntry.doc,
        stylizedEntry.name
      )
    );
  } else {
    lines.push(
      '- BUILTIN STYLIZED BASELINE ("stylizedHumanoid"): shoulderWidth=0.094, hipWidth=0.076, legStanceWidth=0.076, armSpreadDeg=58, shoulderDrape=0.96, bellyForwardCurve=0.68, faceLowerWidth=0.14, faceLowerSquareness=0.62, faceChinFlatten=0.92, faceEyeSocketDepth=0.72, faceCheekRecessDepth=0.66, faceCheekFullness=0.74, faceMouthDimension=0.68.'
    );
  }

  if (realisticEntry?.doc) {
    lines.push(
      summarizeSavedHumanoidBlueprint(
        'REALISTIC',
        'standardHumanoid',
        realisticEntry.doc,
        realisticEntry.name
      )
    );
  } else {
    lines.push(
      '- BUILTIN REALISTIC BASELINE ("standardHumanoid"): shoulderWidth=0.215, hipWidth=0.125, legStanceWidth=0.115, armSpreadDeg=34, shoulderDrape=0, bellyForwardCurve=0.'
    );
  }

  if (stylizedEntry?.doc || realisticEntry?.doc) {
    lines.push(
      'BLUEPRINT RULE (CRITICAL): When creating a Stylized character ("stylizedHumanoid" / "humanoidStyle": "stylized"), draw directly upon the USER SAVED STYLIZED DEFAULT ★ above—preserve its body proportions, shoulderDrape, bellyForwardCurve, head/lower-face shape, facial socket/cheek sculpting, ear/nose proportions, and baseline skin/eye traits unless the user prompt explicitly asks to alter them, and customize identity via outfit/coatColor/limbsColor/hair/facialHair/headGear/bodyGear! Apply the same rule with USER SAVED REALISTIC DEFAULT ★ for Realistic characters.'
    );
  }
  return `CHARACTER STYLE BLUEPRINTS (STYLIZED & REALISTIC DEFAULTS):\n${lines.join('\n')}`;
}

function formatCharacterGuideSection(
  guide?: CharacterPromptGuide | null
): string {
  if (!guide) return '';
  const lines: string[] = [];
  if (guide.humanoidStyle && guide.humanoidStyle !== 'auto') {
    const targetPreset =
      guide.humanoidStyle === 'stylized' ? 'stylizedHumanoid' : 'standardHumanoid';
    lines.push(
      `- Humanoid Body Style: ${guide.humanoidStyle} (MUST set "presetId": "${targetPreset}" and "humanoidStyle": "${guide.humanoidStyle}", and draw directly upon the ${guide.humanoidStyle.toUpperCase()} DEFAULT blueprint above!)`
    );
  }
  if (guide.archetype !== 'auto') {
    lines.push(`- Body Archetype: ${guide.archetype} (pick matching presetId & proportions)`);
  }
  if (guide.extremities !== 'auto') {
    lines.push(`- Hands & Feet Style: ${guide.extremities} (strictly set matching handStyle and footStyle)`);
  }
  if (guide.surface !== 'auto') {
    lines.push(`- Surface & Finish: ${guide.surface} (set matching surfaceCoatMode and materialFinish)`);
  }
  if (guide.extras.length > 0) {
    lines.push(
      `- Required Extras (MUST include all checked): ${guide.extras.join(', ')}`
    );
  }
  if (lines.length === 0) return '';
  return `USER PROMPT HELPER SELECTIONS (HIGHEST PRIORITY — MUST OBEY):\n${lines.join('\n')}`;
}

function formatPlatformerGuideSection(
  guide?: PlatformerPromptGuide | null
): string {
  if (!guide) return '';
  const lines: string[] = [];
  if (guide.layoutStyle !== 'auto') {
    lines.push(`- Platformer Layout Architecture: ${guide.layoutStyle}`);
  }
  if (guide.theme !== 'auto') {
    lines.push(`- Visual Theme & Layer Palette: ${guide.theme}`);
  }
  if (guide.mechanics.length > 0) {
    lines.push(
      `- Required Platformer Elements (MUST build all checked): ${guide.mechanics.join(', ')}`
    );
  }
  if (lines.length === 0) return '';
  return `USER PLATFORMER PROMPT HELPER SELECTIONS (HIGHEST PRIORITY — MUST OBEY):\n${lines.join('\n')}`;
}

export function formatDrivingGuideSection(guide?: DrivingPromptGuide | null): string {
  if (!guide) return '';
  const lines: string[] = [];
  if (guide.vehicleStyle && guide.vehicleStyle !== 'auto') {
    const styleDescriptions: Record<Exclude<DrivingGuideVehicleStyle, 'auto'>, string> = {
      flintstones: 'Flintstones stone-age vehicle: twin heavy granite log rollers, rustic lashed wood log chassis, bone roll cage, stone slab seating, prehistoric horn.',
      f1Racer: 'Formula 1 high-speed racecar: low aerodynamic monocoque chassis, prominent front/rear aero wing downforce, slick low-profile tires, halo cockpit guard.',
      sportCoupe: 'Sport Coupe / Porsche-style fastback: curved aerodynamic canopy, tinted sunroof, frog-eye headlamps, quad tail exhaust, thick alloy mag wheels.',
      motorbike: 'Two-wheeled scrambler motorbike: front suspension fork, exposed engine block, dual spoke wheels, high rise handlebars, agile lean physics.',
      trailBuggy: 'All-terrain tube chassis crawler buggy with long travel suspension and knobby off-road tires.',
      rallyCoupe: 'Lightweight rally sprint coupe tuned for dirt slides and apex drifts.',
      forestTruck: 'Heavy 4x4 pickup truck with high ground clearance, bullbar and roll bar lights.',
      vintageRoadster: 'Open-top classic roadster with rounded sweeping fenders and chrome wire rims.',
    };
    lines.push(`- Requested Vehicle Archetype: ${guide.vehicleStyle} (${styleDescriptions[guide.vehicleStyle] ?? ''})`);
  }
  if (guide.trackStyle && guide.trackStyle !== 'auto') {
    lines.push(`- Track Architecture Style: ${guide.trackStyle}`);
  }
  if (guide.mods && guide.mods.length > 0) {
    const modMap: Record<DrivingGuideMod, string> = {
      thickMagWheels: 'Equip "thickMag" wide alloy wheels with deep-dish rims.',
      stoneRollerWheels: 'Equip "stoneRoller" heavy prehistoric cylindrical granite wheels.',
      slickWheels: 'Equip "slick" smooth high-grip racing slicks.',
      tintedSunroof: 'Equip "sunroof" dark tinted glass canopy on the vehicle roof.',
      openRoadster: 'Equip "openTop" roadster canopy without roof pillars.',
      chasmGliderWings: 'Equip "gliderWings" aerodynamic wings (glides through the air across deep island gorges when holding Space).',
      turboJetWings: 'Equip "jetWing" turbo jet thrusters and aerodynamic wings.',
      neonBoostPads: 'Place glowing "boostPad" entities along straights and leading into launch ramps.',
      flightBonusCubes: 'Place floating Mario Kart-style "flightCube" bonus pickups granting 9.5s temporary flight over chasms.',
      stuntRamps: 'Place angled "ramp" timber stunt ramps right before gorges and chasm gaps.',
      carvedChasms: 'Carve deep chasm/canyon gaps in the terrain with steep cliffs down to the ocean.',
    };
    lines.push(`- Active Vehicle Mods & Course Mechanics (MUST INCLUDE):\n${guide.mods.map((m: DrivingGuideMod) => `  * ${modMap[m] ?? m}`).join('\n')}`);
  }
  if (lines.length === 0) return '';
  return `USER DRIVING COURSE & VEHICLE HELPER SELECTIONS (HIGHEST PRIORITY — MUST OBEY):\n${lines.join('\n')}`;
}

export function formatRoguelikeGuideSection(guide?: RoguelikePromptGuide | null): string {
  if (!guide) return '';
  const lines: string[] = [];
  if (guide.scenario && guide.scenario !== 'auto') {
    const scenarioMap: Record<RoguelikeScenarioPreset, string> = {
      auto: 'Adaptive roguelike scenario.',
      ancientCrypt: 'Ancient Torchlit Crypt: dark damp stone masonry, flagstone/slate floors, bone plinths, torches, iron spikes, skeletons & Crypt Warden boss.',
      cyberpunkLab: 'High-Tech Cyberpunk Lab: glowing neon cyber panels, holographic grid floors, server terminals, laser tripwires, acid puddles, cyber mechs & Rogue Overseer AI boss.',
      overgrownJungle: 'Overgrown Jungle / Mayan Ruins: mossy ancient stone, jungle earth, monolith steles, poison dart pillars, saw blades, serpents & Jungle Behemoth boss.',
      volcanicAbyss: 'Volcanic Abyss Caverns: obsidian basalt walls, ember basalt floors, arcane braziers, fire geysers, ember plates, magma brutes & Infernal Dreadlord boss.',
      frostCitadel: 'Glacial Ice Citadel: crystalline ice walls, frozen permafrost floors, glacial spires, frost spikes, chilling wights & Glacial Sovereign boss.',
      sunkenTemple: 'Sunken Coral Temple: abyssal coral walls, sea sand floors, coral relics, whirlpool vortex traps, deepsea lurkers & Leviathan Sovereign boss.',
      desertPyramid: 'Desert Sandstone Pyramid: warm hieroglyphic sandstone, desert sand floors, gold sarcophagi, poison dart pillars, cursed runes, mummy guards & Pharaoh Guardian boss.',
      astralVoid: 'Astral Cosmic Void: starry void walls, cosmic tiles, astral pylons, gravity saw vortexes, void phantoms & Void Dreadlord boss.',
    };
    lines.push(`- Scenario Theme: ${guide.scenario} (${scenarioMap[guide.scenario] ?? guide.scenario})`);
  }
  if (guide.traps && guide.traps.length > 0) {
    lines.push(`- Traps & Hazards (MUST INCLUDE): ${guide.traps.join(', ')}`);
  }
  if (guide.enemyDensity) {
    lines.push(`- Enemy Encounter Density: ${guide.enemyDensity}`);
  }
  if (guide.bossTheme && guide.bossTheme !== 'auto') {
    lines.push(`- Boss Encounter Theme: ${guide.bossTheme}`);
  }
  if (lines.length === 0) return '';
  return `USER ROGUELIKE SCENARIO & DUNGEON HELPER SELECTIONS (HIGHEST PRIORITY — MUST OBEY):\n${lines.join('\n')}`;
}

export function formatRpgGuideSection(guide?: RpgPromptGuide | null): string {
  if (!guide) return '';
  const lines: string[] = [];
  if (guide.scenario && guide.scenario !== 'auto') {
    const scenarioMap: Record<RpgScenarioPreset, string> = {
      auto: 'Detailed isometric RPG scene with full-sized walk-in enterable buildings, automatic Close interior/cave camera, stone arch & rope bridges, and living village cast.',
      medievalVillage: 'Medieval Storybook Village (Ghibli & hand-painted fantasy style): Multi-tiered 3-layer FULL-SIZED walk-in buildings (stone plinth base, warm peeled-plaster middle wall with friendly beveled 3D timber framing, overhanging jettied upper story on curved knee-braces, flared concave skirt roofs bowing wide at the eaves in plum/terracotta/mossy slate with 3D tiles, recessed diamond windows, flower boxes, climbing ivy, barrels, apple handcarts, carved hanging signs, bunting banners & chimney smoke) — include Tavern, Blacksmith, Bakery, Butcher, Apothecary, Greengrocer, Cottages, and a Storybook Village Watchtower strictly on dry elevated land well clear of rivers; plus riverbank Watermill, hilltop Windmill, Market Stalls, Crossroads signpost, tethered horses, fenced livestock, hanging lamp posts, villagers, stone arch river bridge at (0, -14), peak rope bridge, warm golden-hour sunlight (#fff0d4) with cool blue-violet shadows, and multi-room torchlit Mountain Cave.',
      jungleRuins: 'Overgrown Jungle Ruins: lush tropical banyan & palm trees with hanging vines (NO pine or oak trees!), exotic giant monstera & fern plants, mossy walk-in stone temple sanctum, humid mist & fog, and a wooden slat rope bridge spanning across a deep water river gorge between two elevated jungle banks.',
      deepWoodedForest: 'Deep Wooded Forest: dense towering canopy hiding the sky (with automatic camera zoom when foliage obscures view), hidden magic glowing inside hollow trees & full-sized walk-in forest cottages (auto Close view inside), weathered stone & river-spanning bridges.',
      stoneTemple: 'Ancient Stone Temple: full-sized walk-in vine-draped stone temple sanctum with hinged sanctuary doors, intact roof & automatic Close interior camera, wall lanterns, framed bas-relief murals, benches, rune puzzles, detailed stone altar & guardians.',
      coastalVillage: 'Coastal Fishing Village: wooden docks, stone sea walls, weathered slat walkways, river watermill, market stalls, full-sized walk-in tavern with bartender & patrons, tethered horses & seaside shrines.',
      interiorCottage: 'Isometric Forest Cottage Interior: spacious walk-in stone & timber hall viewed via Close interior camera beneath intact pitched timber rafters, glowing hearth fireplace, wall lanterns, framed wall pictures, windows, wooden plank floors, alchemy table, benches & bookshelves.',
      interiorTavern: 'Isometric Medieval Tavern Interior: full-sized walk-in great hall viewed via Close interior camera beneath intact ceiling beams, roaring hearth fire, oak bar with bartender, multiple tables & benches with seated patrons, stairs to upstairs inn loft, wall lanterns, windows, framed wall pictures & wooden floors.',
      interiorCave: 'Deep Multi-Room Mountain Cavern: jagged rock cavern rooms carved into the mountain with glowing wall torches, flickering lantern pools, ancient crystals, underground chambers & monsters viewed seamlessly via Close cave camera.',
    };
    lines.push(`- RPG World Scenario: ${guide.scenario} (${scenarioMap[guide.scenario] ?? guide.scenario})`);
  }
  if (guide.pathStyle) {
    lines.push(`- Terraformed Path & Bridge Style: ${guide.pathStyle} (weathered broken organic stones, and a walkable wooden slat rope bridge with the odd broken slat spanning across a real water-filled river gorge between two higher pieces of land).`);
  }
  if (guide.lootStyle) {
    lines.push(`- Loot & Treasure System: ${guide.lootStyle} (support traditional chests/ground items AND fanned-out colorful card choices upon defeating enemies, opening shrines, or solving puzzles).`);
  }
  if (guide.companionRecruits) {
    lines.push(`- Recruited Companions: ${guide.companionRecruits} (player + recruited allies fighting alongside with sword, bow & magic).`);
  }
  if (guide.worldAtmosphere) {
    lines.push(`- Atmosphere & Flora: ${guide.worldAtmosphere} (refined smaller-scale organic landscaping, atmospheric fog/mist, non-blocky shapes, volumetric lantern lighting).`);
  }
  if (lines.length === 0) return '';
  return `USER ISOMETRIC RPG SCENARIO & DETAILS HELPER SELECTIONS (HIGHEST PRIORITY — MUST OBEY):\n${lines.join('\n')}`;
}

export function buildContextualAiPrompts(params: {
  context: AiStudioContextId;
  userRequest: string;
  snapshot: Record<string, unknown>;
  glbSummary?: GlbAiSummary | null;
  modifyExisting?: boolean;
  characterGuide?: CharacterPromptGuide | null;
  platformerGuide?: PlatformerPromptGuide | null;
  drivingGuide?: DrivingPromptGuide | null;
  roguelikeGuide?: RoguelikePromptGuide | null;
  rpgGuide?: RpgPromptGuide | null;
  hasReferenceImage?: boolean;
}): { systemPrompt: string; userPrompt: string } {
  const {
    context,
    userRequest,
    snapshot,
    glbSummary,
    modifyExisting,
    characterGuide,
    platformerGuide,
    drivingGuide,
    roguelikeGuide,
    rpgGuide,
    hasReferenceImage,
  } = params;

  const glbSection = glbSummary
    ? `\nUPLOADED / ATTACHED GLB RIG DETECTED:
- fileName: ${glbSummary.fileName}
- hasSkeleton: ${glbSummary.inspection.hasSkeleton} (${glbSummary.inspection.boneNames.length} bones)
- boneNames: ${JSON.stringify(glbSummary.inspection.boneNames.slice(0, 64))}
- autoBoneMap: ${JSON.stringify(glbSummary.inspection.autoBoneMap)}
- animationClips: ${JSON.stringify(glbSummary.animationClips)}
Use exact bone names from boneNames / autoBoneMap whenever targeting bones!\n`
    : '';

  const guideSection =
    context === 'character'
      ? formatCharacterGuideSection(characterGuide)
      : context === 'world' && snapshot?.environmentType === 'sideScroller'
      ? formatPlatformerGuideSection(platformerGuide)
      : context === 'world' && snapshot?.gameplayMode === 'driving'
      ? formatDrivingGuideSection(drivingGuide)
      : context === 'world' && snapshot?.gameplayMode === 'roguelike'
      ? formatRoguelikeGuideSection(roguelikeGuide)
      : context === 'world' && snapshot?.gameplayMode === 'rpg'
      ? formatRpgGuideSection(rpgGuide)
      : '';

  const refImageSection = hasReferenceImage
    ? `ATTACHED VISUAL GUIDE IMAGE:
Study the attached reference image carefully. Match the subject's silhouette, species/humanoid build, clothing or armor colors, headgear/helmets, eyewear/visor, facial hair, ears/horns/wings/tail, and personality while staying strictly inside the exact Maker schema and anatomical meter bounds.`
    : '';

  const schemaSpec = getSchemaSpecForContext(context, snapshot);
  const modeRule = modifyExisting
    ? 'MODE: MODIFY EXISTING ONLY. Keep everything currently in CURRENT STUDIO SNAPSHOT intact! Only output the specific fields, additions, or edits the user asked to change (omit untouched properties and do NOT clear or regenerate unrelated existing terrain, weather, biome, parts, or entities).'
    : 'MODE: FRESH CREATE. Design a clean complete result from scratch matching the prompt—do NOT inherit leftover theme/snow/weather from the old snapshot unless requested.';

  const systemPrompt = [
    'You are the built-in contextual Game Maker Studio AI Architect.',
    'Always return ONLY a single valid JSON object (no markdown fences, no commentary outside JSON).',
    'Stay strictly within the exact enums, numeric bounds, and capabilities of the Maker engine.',
    modeRule,
    schemaSpec,
  ].join('\n\n');

  const savedCharacterStyleSection =
    context === 'character' ? formatSavedCharacterStyleBlueprints() : '';

  const userPrompt = [
    `ACTIVE STUDIO CONTEXT: ${context}`,
    `EDIT MODE: ${modifyExisting ? 'MODIFY EXISTING ONLY (preserve everything not mentioned)' : 'FRESH BUILD (clean reset)'}`,
    `CURRENT STUDIO SNAPSHOT:\n${JSON.stringify(snapshot).slice(0, 5000)}`,
    savedCharacterStyleSection,
    glbSection,
    refImageSection,
    guideSection,
    `USER REQUEST:\n${userRequest.trim()}`,
    'Return ONLY valid JSON matching the target schema.',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { systemPrompt, userPrompt };
}

function getSchemaSpecForContext(
  context: AiStudioContextId,
  snapshot?: Record<string, unknown>
): string {
  switch (context) {
    case 'building':
      return BUILDING_MAKER_AI_SYSTEM_PROMPT;
    case 'object':
      return `TARGET SCHEMA (Object Maker Multi-Part & Curved/Sculpted Prop):

CONSTRUCTION RULES & CAPABILITIES (READ CAREFULLY):
1. NEVER build curved shapes (bows, horns, tusks, handles, cables, arches, scythes, sickles, fishing rods) out of a straight stick/cylinder!
   - Use "shape": "splineTube" with 5 to 9 ordered 3D control points in "splineConfig.points" that trace the true silhouette curve, plus smooth end tapers ("taperStart": 0.25..0.5, "taperEnd": 0.25..0.5, "taperSmoothStart": 0.45..0.8, "taperSmoothEnd": 0.45..0.8).
   - Or add "bendAngle" (-160..160) & "taperStart"/"taperEnd" (0.05..2.0) to cylinders/planks/beams.
2. BOWS & RECURVE WEAPONS:
   - MUST use a symmetric 7-point curved "splineTube" ("profile": "flatStave", "ovalness": 0.45, "radius": 0.032..0.045, "mirrorSymmetry": "y") whose belly curves toward +Z at Y=0 (e.g. [0,0,0.18]) and tips recurve smoothly at top/bottom (e.g. [0,±0.68,-0.16]) with tapered nock tips ("taperStart": 0.35, "taperEnd": 0.35, "taperSmoothStart": 0.65, "taperSmoothEnd": 0.65).
   - Add a separate vertical leather grip wrap ("cylinder" or "splineTube") at the handle center, tip nock caps, and a taut straight bowstring ("cylinder", dimensions: [0.012, stringLength, 0.012]) spanning straight between the exact Z/Y coordinates of the two bowstring tip points! Optionally add a resting/nocked arrow if appropriate.
3. TURNED VESSELS / BARRELS / BOTTLES / CHALICES / COLUMNS:
   - Use "shape": "lathe" with "latheProfile": [[radius, y], ...] from bottom to top (up to 16 points, radius >= 0.005).
4. ORGANIC / CREATURE / ROCK / SKULL / CARVED FORMS:
   - Use "shape": "sdfBlob" with "sdfBlobConfig": { "blendK": 0.12, "resolution": 28, "primitives": [...] } combining smooth-blended ellipsoids, curved capsules, rounded boxes, and negative "op": "sub" eye sockets or hollows!
5. COMPLEX HARD-SURFACE CUTOUTS (GUNS, TRIGGER GUARDS, KEYHOLES, SLOTS, ARCHED WINDOWS):
   - Combine tapered/bent primitives & "lathe" barrels with optional cutter parts marked "isCutter": true and "cutTargets": ["PartName"] — the engine automatically boolean-subtracts "isCutter" volumes out of those target parts!
6. Thin strings, wires, sights, blades, triggers can go down to 0.01m ("dimensions": [0.01..3, 0.01..3, 0.01..3]).
7. STORYBOOK ARCHITECTURE STANDARD (MANDATORY whenever category === "building" or the user asks for any house, cottage, tavern, shop, tower, bakery, blacksmith, inn, mill, or fantasy building):
   - NEVER build a building as a single flat textured box! Build rich, multi-tiered, stylized storybook architecture inspired by Ghibli and hand-painted 3D fantasy environments using 14 to 26 modular high-relief parts:
   - LAYER 1 (Stone Plinth Base): Start with a slightly wider irregular stone plinth foundation ("materialId": "randomCobble" or "hewnStone", soft bevel 0.1..0.18, muted mossy stone "#8D8A7E") anchored with 1-2 mossy corner boulders ("sdfBlob").
   - LAYER 2 (Middle Timber-Framed Plaster Wall): Warm cream/ochre chalky plaster ("materialId": "wattlePlaster", "#EAE0CE" / "#EFE4CE") wrapped with REAL protruding 3D friendly beveled wooden beams, corner posts, and diagonal cross-bracing ("beamLarge" / "beamSmall" / "plank", "materialId": "timberPlank", warm caramel oak "#8D5B34", "bevel": 0.14..0.24 — NEVER flat planes or harsh black lines).
   - LAYER 3 (Overhanging Jettied Upper Story): Make the upper story jut outward wider than the ground wall (+0.2..0.4m per side) supported underneath by angled 3D wooden knee-braces ("beamSmall" tilted 35..45 deg).
   - FLARED "SKIRT" ROOFTOP: Give the roof a steep A-frame pitch whose lower eaves bow outward like a wide flared skirt (stack a steep upper "roofAFrame" above wider gentler-pitched flaring "roofSlope" skirt eaves with thick overhanging bargeboards and exposed under-eave rafters). Vary roof colors across muted plum ("#6A4B6E"), warm terracotta ("#B85A3F"), or mossy slate ("#4E626B") using "clayTile", "crackedSlate", or "woodShingle".
   - WINDOWS & PERIMETER STORYTELLING: Add recessed glowing leaded-style window panes ("emissive": "#FFB347"), wooden shutters, jutting flower boxes, a stone chimney with rim cap, plus perimeter life such as a leaning wooden ladder, a turned "lathe" barrel, a carved hanging wooden shop sign, or climbing ivy drape ("sdfBlob" / "splineTube", "#4E7A38").
   - MODULAR BUILDING PLAN ARCHETYPES & SOCKETS: When emitting procedural building directives, prefer the two-stage BuildingPlan archetypes ("timberCottage", "cantileverTavern", "stoneWatchtower"), asymmetric footprint shapes ("rect" | "L" | "T"), propDensity (0..1), and named attachment sockets ("wallBracket", "eaveHang", "porchDeck", "groundProp", "vineAnchor"). Always preserve character SDF doorway clearance (min width 1.35m, min height 2.35m) and extend foundation skirts below sloped terrain so buildings never float.

{
  "name": string (short asset title, e.g. "Recurved Hunter Bow" or "Storybook Timber Cottage"),
  "category": "prop" | "scenery" | "building",
  "summary": string,
  "attachBodyPart": null | "rightHand" | "leftHand" | "head" | "back" | "hips",
  "parts": [ (1 to 26 parts centered around X=0, Z=0, base near Y=0; use 14..26 parts for multi-tiered buildings!)
    {
      "name": string,
      "shape": "splineTube" | "lathe" | "sdfBlob" | "cube" | "halfCube" | "sphere" | "hemisphere" | "cylinder" | "cone" | "capsule" | "torus" | "wedge" | "arch" | "prism" | "plank" | "beamLarge" | "beamSmall" | "stairs" | "pillar" | "fence" | "roofAFrame" | "roofSlope",
      "position": [number (-3..3), number (-2..4), number (-3..3)],
      "rotation": [number (deg -180..180), number, number],
      "dimensions": [number (0.01..3.5), number (0.01..3.5), number (0.01..3.5)],
      "bevel": number (0..0.35),
      "segments": number (8..32),
      "taperStart": number (0.05..2.0, optional, default 1),
      "taperEnd": number (0.05..2.0, optional, default 1),
      "taperSmoothStart": number (0.05..1.0, optional, default 0.35),
      "taperSmoothEnd": number (0.05..1.0, optional, default 0.35),
      "bendAngle": number (-165..165 deg, optional, default 0),
      "bendAxis": "x" | "z" (optional, default "z"),
      "twistAngle": number (-360..360 deg, optional, default 0),
      "splineConfig": { (REQUIRED when shape === "splineTube")
        "points": [[x, y, z], ...] (3..12 local points relative to part position!),
        "pointRadii": [number (0.1..2.5), ...] (optional per-point multiplier matching points.length),
        "profile": "round" | "oval" | "flatStave" | "beveledBar",
        "radius": number (0.008..0.5),
        "ovalness": number (0.25..1.8, e.g. 0.45 for flat bow stave),
        "taperStart": number (0.05..2.0),
        "taperEnd": number (0.05..2.0),
        "taperSmoothStart": number (0.05..1.0),
        "taperSmoothEnd": number (0.05..1.0),
        "closed": boolean,
        "mirrorSymmetry": "none" | "y" | "x"
      },
      "latheProfile": [[radius 0.005..1.5, y -2..2], ...] (REQUIRED when shape === "lathe", ordered bottom->top),
      "sdfBlobConfig": { (REQUIRED when shape === "sdfBlob")
        "blendK": number (0.03..0.35),
        "resolution": number (20..36),
        "primitives": [
          {
            "kind": "ellipsoid" | "capsule" | "roundedBox",
            "op": "add" | "sub",
            "a": [x, y, z],
            "b": [x, y, z] (radii/half-extents for ellipsoid/box, or end point for capsule/cone),
            "startRadius": number (0.02..0.5, for capsule/cone),
            "midRadius": number (0.02..0.5, for capsule),
            "endRadius": number (0.01..0.5, for capsule/cone),
            "curvature": number (-0.6..0.6)
          }
        ]
      },
      "isCutter": boolean (optional; set true to boolean-subtract this volume from cutTargets or overlapping solid parts!),
      "cutTargets": [string] (optional list of part names to carve when isCutter is true),
      "materialId": null | "hewnStone" | "sandstone" | "randomCobble" | "crackedSlate" | "masonryBrick" | "wattlePlaster" | "timberPlank" | "roundLogs" | "weatheredSlats" | "rustedIron" | "clayTile" | "woodShingle" | "thatchedStraw",
      "color": "#RRGGBB",
      "roughness": number (0.08..0.95),
      "metalness": number (0..1),
      "emissive": "#RRGGBB" (optional),
      "emissiveIntensity": number (0..2.5)
    }
  ],
  "mechanisms": [ (optional interactive joints OR platformer contraptions like spinners, swings, bounce springs & transporters)
    {
      "name": string,
      "targetPartName": string (must match a non-cutter part.name above),
      "kind": "hinge" | "slider" | "spinner" | "pendulum" | "springBounce" | "transporter",
      "axis": "x" | "y" | "z",
      "openAngleDeg": number (-160..160),
      "openOffset": number (-1.5..1.5),
      "duration": number (0.25..2.5),
      "spinSpeedDegPerSec": number (-720..720, for spinner),
      "swingAmplitudeDeg": number (5..140, for pendulum),
      "swingFrequencyHz": number (0.15..3.0, for pendulum),
      "bounceVelocity": number (8..32, for springBounce),
      "isHazard": boolean (optional, true for deadly saws/blades/spiked pendulums),
      "transportLabel": string (optional, for transporter cannons/pads)
    }
  ]
}`;

    case 'plant':
      return `TARGET SCHEMA (Plant Maker Botanical Cluster):
{
  "name": string (e.g. "Blue Crystal Cave Fern"),
  "summary": string,
  "cluster": {
    "target": "leaf" | "petal" | "fantasy",
    "shape": "leafBanana" | "leafElephantEar" | "leafTeardrop" | "leafBlade" | "leafMonstera" | "leafFern" | "leafPinnateFern" | "leafLotus" | "leafHeartVine" | "petalRound" | "petalPointed" | "petalRuffled" | "petalOrchid" | "fantasyBell" | "fantasyMushroom" | "fantasySpiralRibbon" | "fantasyTrumpet",
    "count": number (3..20),
    "layout": "fan" | "randomCenter" | "spiral",
    "symmetrical": boolean,
    "randomness": number (0..0.9),
    "fanAngleDeg": number (15..80),
    "arcSpanDeg": number (90..360),
    "centerRadius": number (0.02..0.45),
    "hubHeight": number (0.02..0.6),
    "minScale": number (0.4..1.2),
    "maxScale": number (0.6..1.8),
    "tierLayers": number (1..3),
    "includeFlowerCore": boolean,
    "coreColor": "#RRGGBB",
    "baseDimensions": [width 0.15..1.4, thickness 0.06..0.5, length 0.3..1.9],
    "baseColor": "#RRGGBB",
    "pattern": "solid" | "veins" | "ribs" | "variegated" | "spotted" | "striped" | "gradientTip" | "bioluminescent",
    "accentColor": "#RRGGBB",
    "tipColor": "#RRGGBB",
    "emissiveColor": "#RRGGBB",
    "emissiveIntensity": number (0..1.8),
    "droop": number (-0.8..1.0),
    "cup": number (0..0.9),
    "ruffle": number (0..0.8),
    "veinDepth": number (0..0.9)
  },
  "extraParts": [ (optional stems/bulbs/mushrooms/glow orbs)
    {
      "name": string,
      "shape": "stemCurved" | "bulbCorm" | "flowerCenter" | "fantasySporeOrb" | "fantasyMushroom" | "vineTendril",
      "position": [number (-1..1), number (0..1.5), number (-1..1)],
      "dimensions": [number (0.1..1.2), number (0.1..1.5), number (0.1..1.2)],
      "color": "#RRGGBB",
      "emissive": "#RRGGBB",
      "emissiveIntensity": number (0..2.0)
    }
  ]
}`;

    case 'tree':
      return `TARGET SCHEMA (Tree Studio Canopy Config):
{
  "name": string (e.g. "Ancient Honey Oak"),
  "summary": string,
  "treeType": "oak" | "conifer" | "birch" | "fantasy" | "custom",
  "customTypeName": string,
  "treeGeneratorMode": "stylized" | "ezTree",
  "barkStyle": "oak" | "pine" | "birch" | "rough" | "painterly" | "knotty" | "fantasy",
  "barkColor": "#RRGGBB",
  "trunkHeight": number (2.2..9.5),
  "trunkThickness": number (0.35..2.2),
  "trunkLean": number (0..0.6),
  "majorBranchCount": number (0..7),
  "majorBranchLength": number (0.5..2.6),
  "majorBranchThickness": number (0.4..1.6),
  "majorBranchSpread": number (0.25..1.35),
  "majorBranchDroop": number (-0.8..0.8),
  "gnarlAmount": number (0..1.0),
  "hollowMode": "none" | "some" | "lots" | "all",
  "rootMode": "none" | "some" | "lots" | "all",
  "rootCount": number (2..9),
  "rootReach": number (0.7..3.0),
  "rootArchHeight": number (0..1.0),
  "silhouette": "dome" | "umbrella" | "cypress" | "tiered" | "windswept",
  "minPuffs": number (3..12),
  "maxPuffs": number (4..15),
  "canopyHeight": number (1.8..6.0),
  "basePuffSize": number (1.0..3.5),
  "foliageBaseColor": "#RRGGBB",
  "canopyLeavesEnabled": boolean,
  "canopyLeafShape": "basic" | "oak" | "maple" | "triple",
  "canopyLeafSeason": "custom" | "spring" | "summer" | "earlyFall" | "peakAutumn" | "winter" | "blossom" | "mystic",
  "canopyLeafColor": "#RRGGBB",
  "canopyLeafCount": number (40..520),
  "coniferTiers": number (3..10),
  "coniferShape": "classic" | "spire" | "snowDroop" | "flatBough" | "weeping",
  "fruitEnabled": boolean,
  "fruitCount": number (0..28),
  "fruitSize": number (0.1..0.48),
  "fruitColor": "#RRGGBB",
  "fruitDistribution": "outerCrown" | "underCanopy" | "hanging",
  "fruitGlow": number (0..1.5),
  "windSway": number (0..1.8)
}`;

    case 'character':
      return `TARGET SCHEMA (Character Maker SDF Clay Rig — READ UNITS & GUARDRAILS CAREFULLY):

ANATOMICAL UNITS & GUARDRAILS (WHAT NOT TO DO):
1. "shoulderWidth", "hipWidth", and "legStanceWidth" are HALF-WIDTHS IN METERS — NEVER MULTIPLIERS!
   - Realistic Humanoid ("standardHumanoid", "humanoidStyle": "realistic"): "shoulderWidth": 0.14..0.28 (default 0.215), "hipWidth": 0.09..0.17 (default 0.125), "legStanceWidth": 0.10..0.19 (default 0.115), "armSpreadDeg": 26..44 (default 34).
   - Stylized Humanoid ("stylizedHumanoid", "humanoidStyle": "stylized"): gentler sloping shoulders & languid cartoon silhouette — "shoulderWidth": 0.075..0.16 (default 0.094), "hipWidth": 0.065..0.14 (default 0.076), "legStanceWidth": 0.065..0.15 (default 0.076), "armSpreadDeg": 42..64 (default 58), "shoulderDrape": 0.7..1.0, "bellyForwardCurve": 0.4..0.9.
   - ALWAYS respect the USER SAVED STYLIZED DEFAULT ★ or USER SAVED REALISTIC DEFAULT ★ proportions when provided in the prompt!
   - Values > 0.35 stretch arms several meters wide and cause marching-cubes voxel slicing / detached forearms!
2. NEVER fuse the thighs or make the crotch drop down to the knees:
   - Keep "blendSmoothness" tight: 0.022..0.048 for humans/knights/stylized/armored heroes; 0.045..0.08 only for rounded plush animals.
   - For Realistic armored/broad legs keep "legStanceWidth" >= 0.115.
   - Keep "partScales" multipliers moderate (0.85..1.3). When drawing from a Stylized or Realistic Default blueprint, omit "partScales" unless explicitly changing body build (e.g. giant/stout/lanky).
3. NEVER output monochrome white ("#FFFFFF") clay unless the user explicitly asks for snow/ghost/marble. Paint distinct headColor (skin/helmet/fur), coatColor (torso armor/tunic/fur), limbsColor (pants/greaves/sleeves), bellyColor (chestplate/trim/belly), and extremityTipColor (boots/gauntlets/hooves).

ARCHETYPE PLAYBOOK:
- STYLIZED HUMANOIDS (whenever prompt asks for stylized/cartoon character, Stylized style is chosen, or user saved Stylized Default is active without asking for realistic):
  Use "presetId": "stylizedHumanoid", "humanoidStyle": "stylized", and copy the proportions, shoulderDrape, bellyForwardCurve, faceLowerWidth, faceLowerSquareness, facial recesses, and skin/eye baseline from USER SAVED STYLIZED DEFAULT ★ unless overridden by the prompt; dress/style them with matching hairStyle, hairColor, coatColor, limbsColor, bellyColor, extremityTipColor, facialHair, eyewear, headGear, and bodyGear.
- KNIGHTS / WARRIORS / PALADINS / GUARDS:
  Use "presetId": "stylizedHumanoid" (if Stylized) or "standardHumanoid" (if Realistic), "materialFinish": "toonSatin", metallic plate colors ("coatColor": "#94A3B8" steel or "#64748B" iron, "limbsColor": "#475569", "bellyPatchEnabled": true, "bellyColor": "#D97706" gold/tabard accent, "extremityTipColor": "#1E293B" boots/gauntlets). If helmeted/armored face: "headColor": "#94A3B8" + "addons.eyewear": "cyberVisor" + "addons.eyewearColor": "#334155" + "addons.eyewearLensColor": "#1E293B" + "hairStyle": "none"; if open-faced knight: natural skin "headColor", "hairStyle": "shortCrop", determined brows, optional beard. ALWAYS include "addons.bodyGear": "pauldrons" or "cape", and optionally "addons.headGear": "crown" for royal knights.
- WIZARDS / MAGES:
  Use "presetId": "stylizedHumanoid" or "standardHumanoid", robe colors, "addons.headGear": "wizardHat", "addons.bodyGear": "cape", "facialHair": { "beardStyle": "wizardLong", "mustacheStyle": "walrus" }.
- ADVENTURERS / RANGERS / WITCHES / VILLAGERS:
  Use "presetId": "stylizedHumanoid" or "standardHumanoid" (or "adventurer" / "forestElf"), tunic/robe colors, optional "addons.headGear": "adventurerCap" | "witchHat" | "strawHat" | "beret", "addons.bodyGear": "backpack" or "quiver".
- EYEWEAR RULE: NEVER give glasses ("classicGlasses", "roundGlasses", "monocle") or goggles to women, youth, or general NPCs—only older men (or visored helmets on armored knights) should wear glasses!
- ANIMALS / CRITTERS / BIRDS / MONSTERS:
  Match species preset ("storyBear", "storyFox", "storyRabbit", "storySquirrel", "storyHorse", "storyGecko", "storyOwl", "storyTweety", "hornedMonster", "pocketCritter"), set matching "muzzlePreset" (or "beakStyle" for birds; "none" for humans), "earStyle", "tailStyle", "handStyle", "footStyle", and "surfaceCoatMode".

{
  "name": string (e.g. "Sir Roland of Ironcrest" or "Barnaby the Honey Bear"),
  "summary": string,
  "presetId": "stylizedHumanoid" | "standardHumanoid" | "adventurer" | "forestElf" | "pocketCritter" | "alienExplorer" | "hornedMonster" | "storyHorse" | "storySquirrel" | "storyRabbit" | "storyFox" | "storyGecko" | "storyBear" | "storyOwl" | "storyTweety",
  "humanoidStyle": "stylized" | "realistic",
  "materialFinish": "clay" | "toonSatin" | "glossySlime" | "velvetCreature",
  "blendSmoothness": number (0.02..0.085),
  "shoulderWidth": number (HALF-WIDTH IN METERS: 0.075..0.16 stylized, 0.14..0.28 realistic),
  "shoulderDrape": number (0..1, stylized default ~0.96, realistic ~0),
  "bellyForwardCurve": number (0..1, stylized default ~0.68, realistic ~0),
  "hipWidth": number (HALF-WIDTH IN METERS: 0.065..0.14 stylized, 0.09..0.17 realistic),
  "legStanceWidth": number (HALF-WIDTH IN METERS: 0.065..0.15 stylized, 0.10..0.19 realistic),
  "armSpreadDeg": number (26..44 realistic, 42..64 stylized),
  "faceEyeSocketDepth": number (0..1),
  "faceCheekRecessDepth": number (0..1),
  "faceCheekFullness": number (0..1),
  "faceMouthDimension": number (0..1),
  "faceBrowSoftness": number (0..1),
  "faceLowerWidth": number (-0.45..1.0),
  "faceLowerSquareness": number (0..1.25),
  "faceChinFlatten": number (-0.4..1.3),
  "headColor": "#RRGGBB" (skin tone for open-faced humans, helmet metal if visored, or fur/scale color),
  "coatColor": "#RRGGBB" (torso armor / tunic / jacket / upper coat),
  "limbsColor": "#RRGGBB" (arm sleeves/vambraces & leg pants/greaves),
  "bellyPatchEnabled": boolean,
  "bellyColor": "#RRGGBB",
  "extremityTipColor": "#RRGGBB" (boots, gauntlets, gloves, claws or hooves),
  "muzzlePreset": "none" | "bunnySplit" | "squirrelPuff" | "catWhiskerPad" | "foxTaper" | "dogSnout" | "horseMuzzle" | "bearBroad" | "lizardSnout",
  "snoutLength": number (0..0.22),
  "snoutWidth": number (0.04..0.14),
  "snoutColor": "#RRGGBB",
  "beakStyle": "none" | "songbird" | "duck" | "owl" | "eagleHawk" | "storkCrane" | "pelican",
  "beakColor": "#RRGGBB",
  "noseStyle": "none" | "buttonSphere" | "oval" | "flatButton" | "longHuman" | "bulbous" | "triangleAnimal" | "wideSnoutNose",
  "handStyle": "fingers5" | "fingers4" | "fingers3" | "birdWing" | "paw" | "claw" | "hoof" | "nub",
  "handScale": number (0.8..1.35),
  "footStyle": "biped" | "paw" | "claw" | "hoof",
  "footScale": number (0.85..1.35),
  "earStyle": "none" | "human" | "elfPointed" | "rabbitLong" | "rabbitFloppy" | "squirrelRound" | "catFoxTriangle" | "dogFloppy" | "horsePerked" | "animalPerk" | "floppy" | "bat" | "fin" | "antennae",
  "earSize": number (0.5..1.6),
  "earColor": "#RRGGBB",
  "tailStyle": "none" | "bunnyCotton" | "squirrelPlume" | "horseTail" | "catTail" | "dogTail" | "foxBrush" | "lionTail" | "geckoTail" | "dragonTail" | "fishTail" | "birdTail" | "smooth" | "bulbTip" | "spiky" | "fluffy" | "fin",
  "hornCount": 0 | 1 | 2 | 4,
  "hornStyle": "straight" | "curvedBack" | "ramSpiral" | "devilSweep" | "antler",
  "hornColor": "#RRGGBB",
  "wingStyle": "none" | "birdRound" | "birdSoaring" | "birdLong" | "dragon" | "bat" | "feather" | "fairy" | "fairyButterfly" | "angelFeather",
  "wingSpan": number (0.5..1.6),
  "wingColor": "#RRGGBB",
  "hairStyle": "none" | "shortCrop" | "sidePart" | "sweptSidePart" | "pompadour" | "messySpiky" | "undercut" | "buzzFade" | "surferCurtains" | "longStraight" | "longEndCurls" | "bobCut" | "wavyShoulder" | "twinPigtails" | "highBun" | "braidedCrown" | "ponytail" | "curlyAfro" | "spikyTufts" | "mohawk" | "horseMane" | "lionMane" | "featherTuft" | "fluffyBangs",
  "hairColor": "#RRGGBB",
  "facialHair": {
    "mustacheStyle": "none" | "pencil" | "classicStraight" | "chevron" | "handlebar" | "imperial" | "walrus" | "bushyBrush",
    "beardStyle": "none" | "soulPatch" | "goatee" | "vanDyke" | "circleBeard" | "chinStrap" | "shortBoxed" | "fullTrimmed" | "bushyLumberjack" | "wizardLong" | "vikingBraided",
    "color": "#RRGGBB"
  },
  "irisColor": "#RRGGBB",
  "eyebrowExpression": "neutral" | "determined" | "friendly" | "surprised" | "sly",
  "browRidgeEnabled": boolean,
  "browRidgeSize": number (0.5..2.2, default 1.0),
  "browRidgeDepth": number (0.2..2.4, default 1.0),
  "browRidgeThickness": number (0.4..2.4, default 1.0),
  "mouthStyle": "none" | "smile" | "wideLine" | "smirk" | "frown" | "catW" | "fangs" | "openSmile" | "openSurprised" | "openWorried" | "openGrin" | "beak",
  "surfaceCoatMode": "none" | "furShort" | "furLong" | "furClumped" | "scalesFish" | "scalesDragon" | "scalesHex",
  "addons": {
    "eyewear": "none" | "classicGlasses" | "roundGlasses" | "goggles" | "cyberVisor" | "monocle",
    "eyewearColor": "#RRGGBB",
    "eyewearLensColor": "#RRGGBB",
    "headGear": "none" | "adventurerCap" | "wizardHat" | "witchHat" | "strawHat" | "beret" | "crown" | "halo" | "flowerCrown",
    "headGearColor": "#RRGGBB",
    "headGearAccentColor": "#RRGGBB",
    "bodyGear": "none" | "backpack" | "quiver" | "cape" | "scarf" | "pauldrons",
    "bodyGearColor": "#RRGGBB",
    "bodyGearAccentColor": "#RRGGBB"
  },
  "spikes": {
    "enabled": boolean,
    "style": "porcupineQuills" | "boneSpikes" | "dorsalFins" | "crystalSpines",
    "zone": "spine" | "headAndBack" | "shouldersAndBack" | "fullBody",
    "color": "#RRGGBB",
    "tipColor": "#RRGGBB"
  },
  "partScales": {
    "head": [x 0.8..1.35, y 0.8..1.35, z 0.8..1.35],
    "neck": [x 0.8..1.25, y 0.7..1.3, z 0.8..1.25],
    "torso": [x 0.8..1.4, y 0.8..1.3, z 0.8..1.35],
    "belly": [x 0.8..1.35, y 0.8..1.3, z 0.8..1.35],
    "hips": [x 0.85..1.25, y 0.85..1.2, z 0.85..1.25],
    "upperArm": [x 0.85..1.35, y 0.85..1.25, z 0.85..1.35],
    "lowerArm": [x 0.85..1.35, y 0.85..1.25, z 0.85..1.35],
    "upperLeg": [x 0.85..1.25, y 0.85..1.25, z 0.85..1.25],
    "lowerLeg": [x 0.85..1.25, y 0.85..1.25, z 0.85..1.25]
  }
}`;

    case 'creature':
    case 'cast':
      return `TARGET SCHEMA (Creature / Monster / Cast Entity — Open-Ended Anatomical Sculptor):
IMPORTANT — YOU ARE NOT LIMITED TO THE 9 BASE PRESETS!
Treat "presetId" ONLY as the closest starting skeleton rig, then actively reshape proportions ("neck", "torso", "muzzle", "pawScale"/"pawWidth"/"pawLength", "surfaceCoat") AND sculpt any missing real or fantasy anatomical features using "customAnatomicalLobes" (organic SDF clay shapes that blend seamlessly into the body and grow matching fur/coat!).
ANATOMICAL RIG & SCULPTING RULES:
- Tall/long-necked ungulates (camel, dromedary, bactrian camel, giraffe, horse, unicorn, pegasus, llama, alpaca, zebra, donkey):
  * Start from "presetId": "forest_stag", set "hornStyle": "none" (unless unicorn/horned), "wingStyle": "none" (unless pegasus), "spineSpikes": false.
  * For TWO-HUMP (BACTRIAN) CAMEL: set long S-curved neck ("neck": { "length": 0.74, "segments": 3, "pitchDeg": 46, "curvature": -0.26 }), elongated camel snout ("muzzle": { "enabled": true, "length": 0.26, "splitCleft": 0.3 }), AND emit 2 bold dorsal hump capsules in "customAnatomicalLobes" anchored to "torso" at offset [0, 0.14, 0.26] and [0, 0.14, -0.28] with endOffset [0, 0.34, 0.03] and radii [0.28, 0.25, 0.16]!
  * For ONE-HUMP (DROMEDARY) CAMEL: emit 1 tall central dorsal hump capsule on "torso" at offset [0, 0.14, 0], endOffset [0, 0.38, -0.02], radii [0.3, 0.26, 0.18].
  * For GIRAFFE: set "neck": { "length": 1.25, "segments": 3, "pitchDeg": 66 }, "legHeight": 1.42, plus twin ossicone capsules on "head" ("mirrorX": true).
- Heavy pachyderms (elephant, mammoth, rhino, hippo):
  * Start from "presetId": "grizzly_bear", set "hornStyle": "none" (or "rhinoHorn" for rhino), "bodyWidth": 1.35..1.55.
  * For ELEPHANT / MAMMOTH: emit curved trunk capsules on "muzzle" AND curved ivory tusks ("mirrorX": true, color "#F3EAD8") in "customAnatomicalLobes", "earStyle": "floppy", "pawStyle": "stump".
- Classic presets (moose/deer/stag → "forest_stag" + "stagAntlers"; bears → "grizzly_bear"; wolves/dogs → "timber_wolf"; foxes → "red_fox"; spiders/insects → "eight_leg_weaver" + "legPairs": 4).
- PHYSICAL TRAITS FROM PROMPT:
  * "fat" / "chubby" / "plump": raise "bodyWidth" (1.35..1.55) and "torso.midRadius" (0.42..0.52).
  * "extra large" / "giant" / "huge": set "scale": 1.55..2.0.
  * "extra furry" / "fluffy" / "shaggy": set "surfaceCoat": { "mode": "furThickBear", "intensity": 0.9, "density": 1.65, "scaleSize": 1.48, "clumpiness": 0.5 }.
  * "fat feet" / "padded feet" / "big paws": set "pawStyle": "paw", "pawScale": 1.7, "pawWidth": 1.65, "pawLength": 1.45, AND add wide padded foot lobes on "allPaws" in "customAnatomicalLobes"!
- ALL baddie/enemy monsters MUST stay grounded: set "canFly": false.
- Unless asked for a multi-headed monster (hydra/twin dragon), ALWAYS set "headCount": 1.
- All colors must be valid 6-hex strings (#RRGGBB).
{
  "name": string (e.g. "Extra-Fluffy Two-Hump Bactrian Camel"),
  "summary": string,
  "presetId": "timber_wolf" | "red_fox" | "forest_stag" | "grizzly_bear" | "twin_dragon" | "hydra_beast" | "winged_manticore" | "six_leg_hound" | "eight_leg_weaver",
  "role": "baddie" | "buddy" | "npc",
  "isBoss": boolean,
  "health": number (2..25),
  "speed": number (1.5..8.5),
  "dialogue": string (optional greeting/taunt),
  "legPairs": 2 | 3 | 4,
  "headCount": 1 | 2 | 3,
  "headStyle": "wolf" | "dragon" | "demon" | "dino" | "fluffy" | "spider",
  "hornStyle": "none" | "twinHorns" | "ramCurl" | "stagAntlers" | "crownSpikes" | "rhinoHorn" | "unicorn" | "devilSweep" | "crystalCrown",
  "earStyle": "none" | "wolfPerk" | "foxTall" | "bearRound" | "floppy" | "batFin" | "frill",
  "wingStyle": "none" | "dragonBat" | "feathered" | "fairyInsect" | "wyvern" | "elementalEnergy",
  "canFly": boolean,
  "tailStyle": "none" | "bushy" | "dragonSpiked" | "club" | "stinger" | "shortStub" | "whip" | "bladeFin" | "twinFork",
  "pawStyle": "paw" | "claw" | "talon" | "hoof" | "arachnid" | "stump",
  "pawScale": number (0.7..2.0, optional — use 1.55..1.9 for fat/big feet),
  "pawWidth": number (0.7..2.0, optional),
  "pawLength": number (0.7..2.0, optional),
  "spineSpikes": boolean,
  "bodyLength": number (0.75..1.65),
  "bodyWidth": number (0.75..1.55),
  "legHeight": number (0.65..1.55),
  "scale": number (0.65..2.2),
  "bodyColor": "#RRGGBB",
  "bellyColor": "#RRGGBB",
  "accentColor": "#RRGGBB",
  "eyeColor": "#RRGGBB",
  "wingColor": "#RRGGBB",
  "neck": {
    "length": number (0.2..1.45, e.g. 0.75 for camel, 1.25 for giraffe),
    "segments": 2 | 3,
    "pitchDeg": number (-15..78),
    "curvature": number (-0.4..0.4, negative = camel U-dip, positive = horse arch),
    "startRadius": number (0.1..0.42),
    "midRadius": number (0.08..0.36),
    "endRadius": number (0.08..0.32)
  },
  "torso": {
    "midRadius": number (0.18..0.55),
    "archY": number (-0.15..0.25),
    "squashX": number (0.75..1.55)
  },
  "muzzle": {
    "enabled": boolean,
    "length": number (0.08..0.45),
    "width": number (0.07..0.32),
    "height": number (0.07..0.28),
    "taper": number (0.45..1.1),
    "tiltDeg": number (-15..25),
    "splitCleft": number (0..0.6)
  },
  "surfaceCoatMode": "none" | "furShort" | "furLong" | "furThickBear" | "furClumped" | "scalesFish" | "scalesDragon" | "scalesHex",
  "surfaceCoat": {
    "mode": "none" | "furShort" | "furLong" | "furThickBear" | "furClumped" | "scalesFish" | "scalesDragon" | "scalesHex",
    "intensity": number (0.2..1.0),
    "density": number (0.6..2.0),
    "scaleSize": number (0.6..1.9),
    "clumpiness": number (0..0.9),
    "tipColor": "#RRGGBB"
  },
  "customAnatomicalLobes": [
    {
      "id": string (e.g. "camel_hump_front"),
      "label": string (e.g. "Front Camel Hump"),
      "anchor": "chest" | "torso" | "hips" | "neck" | "head" | "muzzle" | "tail" | "frontPaws" | "rearPaws" | "allPaws",
      "shape": "ellipsoid" | "capsule",
      "offset": [x, y, z] (meters relative to anchor, +Y up, +Z forward),
      "endOffset": [dx, dy, dz] (required for "capsule" shapes),
      "radii": [r1, r2, r3] (ellipsoid [rx,ry,rz] or capsule [startR,midR,endR]),
      "curvature": number (-0.5..0.5),
      "blendScale": number (0.2..0.85),
      "color": "#RRGGBB",
      "mirrorX": boolean (optional, mirrors across left/right)
    }
  ],
  "expressionMood": "closed" | "open" | "angry" | "happy" | "shy",
  "primaryAttack": "clawSlash" | "groundPound" | "tailSmash" | "chargeGore" | "sonicRoar" | "fireBreath" | "iceBreath" | "waterJet" | "electricShock" | "poisonSpit" | "shadowBeam" | "solarBeam",
  "secondaryAttack": "clawSlash" | "groundPound" | "tailSmash" | "chargeGore" | "sonicRoar" | "fireBreath" | "iceBreath" | "waterJet" | "electricShock" | "poisonSpit" | "shadowBeam" | "solarBeam",
  "specialAbility": "none" | "intimidate" | "thickFat" | "flameBody" | "staticShell" | "swiftStride" | "galeWings" | "berserk" | "regenerator",
  "windupClueStyle": "auto" | "headSway3" | "footMarch" | "wingFlare" | "crouchPounce"
}`;

    case 'motion':
      return `TARGET SCHEMA (Motion Studio Keyframe Animation Clip):
{
  "name": string (e.g. "Bear Ground Pound" or "Queen Bee Sting Dance"),
  "summary": string,
  "slot": "idle" | "walk" | "run" | "jump" | "swim" | "attack" | "interact" | "sit" | "swing" | "sleep" | "crouch" | "sneak" | "stab" | "dying" | "celebrate" | "windup_headSway3" | "windup_footMarch" | "windup_wingFlare" | "windup_crouchPounce" | "groundPound" | "clawSlash" | "chargeGore",
  "duration": number (0.35..3.5 seconds),
  "loop": boolean,
  "autoCloseLoop": boolean,
  "easing": "linear" | "smooth" | "easeIn" | "easeOut" | "elastic",
  "keyframes": [ (3 to 7 keyframes ordered by normalized time 0.0 -> 1.0)
    {
      "time": number (0.0..1.0),
      "hipsOffsetY": number (-0.55..0.75 meters),
      "bones": {
        "<ExactBoneNameFromSnapshot>": [rxDeg (-150..150), ryDeg (-150..150), rzDeg (-150..150)]
      }
    }
  ]
}
IMPORTANT: Use ONLY bone names present in CURRENT STUDIO SNAPSHOT.boneNames (or GLB boneNames)!`;

    case 'world':
      if (snapshot?.environmentType === 'sideScroller') {
        return `TARGET SCHEMA (2D / 2.5D Platformer Stage Director — Full Layer, Contraption & Secret Room Control):
COORDINATE SPACE:
- World X spans [-48, +48] meters horizontally (player runs left->right or climbs upward); Hero Z is 0.
- Y is elevation in meters: floor ground typically sits at Y=0..2; upper branches/girders/platforms stack upward at Y=4, Y=8, Y=12, Y=16, Y=20+; secret rooms sit tucked underground around Y=-16 or high sky around Y=24!
- Set "layoutStyle" intentionally:
  * "flat2D": Classic left-to-right sunny/castle/cavern run with gaps, cliffs, bridges, moving lifts & secret cavern.
  * "verticalClimber": Donkey-Kong-style stacked steel girders / tiers climbing upward (Y=0 -> Y=5 -> Y=10 -> Y=15 -> Y=20) connected by "ladder" climbs!
  * "layeredJungle": Donkey-Kong-Country-style solid jungle ground floor PLUS elevated "branch" canopy platforms (with baddies patrolling branches!) connected by climbable "vine" ropes and bounce pads!
  * "underwater": Low-gravity underwater coral reef platformer ("swimPhysics": true, "gravityScale": 0.48, "liquidType": "water") with rising "bubbleStream" lifts!
  * "skyTemple" / "cavern": Cloud ruins or glowing subterranean crystal chasms.
{
  "summary": string,
  "layoutStyle": "flat2D" | "verticalClimber" | "layeredJungle" | "underwater" | "skyTemple" | "cavern",
  "theme": "sunnyCliffs" | "jungleCanopy" | "underwaterCoral" | "volcanicForge" | "crystalCavern" | "skyTemple",
  "biome": "meadow" | "island" | "forest" | "snow" | "desert" | "cave" | "swamp" | "night",
  "sky": "sunny" | "golden" | "night" | "mist" | "storm" | "cave",
  "weather": "none" | "fireflies" | "leaves" | "rain" | "snow",
  "gravityScale": number (0.35..1.4, default 1.0; use 0.45..0.6 for underwater),
  "swimPhysics": boolean (true ONLY for underwater levels),
  "layers": {
    "midgroundStyle": "cliffsAndPines" | "jungleTreesAndVines" | "coralReefAndKelp" | "volcanicSpires" | "crystalCaverns" | "floatingTemples",
    "heroLaneColor": "#RRGGBB",
    "heroTrimColor": "#RRGGBB",
    "foregroundColor": "#RRGGBB",
    "midgroundColor": "#RRGGBB",
    "farColor": "#RRGGBB",
    "liquidType": "water" | "lava" | "mist" | "none",
    "liquidColor": "#RRGGBB",
    "liquidLevelY": number (-12..2)
  },
  "segments": [ (4 to 14 walkable terrain slabs / upper branches / girders)
    {
      "minX": number (-48..42),
      "maxX": number (-42..48),
      "y": number (-2..24),
      "style": "cliff" | "bridge" | "stone" | "jungleFloor" | "branch" | "girder" | "coral" | "crystal" | "cloud",
      "oneWay": boolean (true for upper branches/girders player can jump up through & press Down to drop through),
      "color": "#RRGGBB" (optional custom tint)
    }
  ],
  "vines": [ (0 to 8 climbable vines, ladders, or underwater bubble streams connecting lower & upper segments)
    {
      "kind": "vine" | "ladder" | "bubbleStream",
      "x": number (-42..42),
      "bottomY": number (-4..18),
      "topY": number (2..26)
    }
  ],
  "secretRooms": [ (0 to 2 hidden bonus chambers with entrance warp portal & treasure chest inside!)
    {
      "name": string,
      "entranceX": number (-38..38),
      "entranceY": number (-2..22),
      "roomCenterX": number (-30..30),
      "roomCenterY": number (-20..-12 or 22..28),
      "width": number (10..18)
    }
  ],
  "platforms": [ (0 to 6 moving/spinning platforms, bounce pads, or saw wheels)
    {
      "name": string,
      "preset": "stoneLift" | "swingingBridge" | "spinningDisc" | "jungleVine" | "bouncePad" | "crumbleStone" | "sawWheel",
      "motion": "slide" | "vertical" | "spin" | "pendulum",
      "x": number (-42..42),
      "y": number (-2..24),
      "endX": number (-42..42),
      "endY": number (-2..24),
      "speed": number (1..7)
    }
  ],
  "contraptions": [ (0 to 5 interactive mechanical objects: giant springs, spinning blade wheels, swinging hazards, warp cannons!)
    {
      "name": string,
      "template": "bounceSpring" | "spinHazard" | "pendulumVine" | "warpCannon",
      "x": number (-42..42),
      "y": number (-2..24),
      "scale": number (0.7..2.0),
      "bounceVelocity": number (12..28, for bounceSpring),
      "targetX": number (-42..42, for warpCannon),
      "targetY": number (-20..26, for warpCannon)
    }
  ],
  "baddies": [ (1 to 8 patrolling enemies placed ON ground or ON elevated branches/girders)
    {
      "name": string,
      "x": number (-42..42),
      "y": number (-2..24),
      "isBoss": boolean,
      "health": number (1..12),
      "speed": number (1.5..6),
      "tint": "#RRGGBB"
    }
  ],
  "traps": [ (0 to 6 floor spike/hazard traps)
    {
      "name": string,
      "x": number (-42..42),
      "y": number (-2..24)
    }
  ],
  "treasures": [ (1 to 5 treasure chests/bonuses — place one inside secretRoom center if secretRooms present!)
    {
      "name": string,
      "x": number (-42..42),
      "y": number (-22..28)
    }
  ],
  "startPoint": { "x": number (-44..44), "y": number (-2..24) },
  "portalPoint": { "x": number (-44..44), "y": number (-2..24) }
}`;
      }
      if (snapshot?.gameplayMode === 'driving') {
        return `TARGET SCHEMA (High-Speed Driving Course, Island Circuit & Custom Vehicle Director):
Coordinate space: x and z range within [-120, 120] meters on the island (0,0 is island center).
The AI can build custom vehicles, create winding roads across island cliffs with carved chasms/gorges, and place Mario Kart-style flight bonus cubes, neon boost pads, timber stunt ramps, road barriers, and rally arches!

{
  "summary": string,
  "biome": "meadow" | "island" | "forest" | "snow" | "desert" | "cave" | "swamp" | "night",
  "sky": "sunny" | "golden" | "night" | "mist" | "storm" | "cave",
  "weather": "none" | "fireflies" | "leaves" | "rain" | "snow",
  "vehicle": {
    "carId": "flintstones" | "f1Racer" | "sportCoupe" | "motorbike" | "trailBuggy" | "rallyCoupe" | "forestTruck" | "vintageRoadster",
    "physicsId": "arcadeDrift" | "grippyRally" | "offroadCrawler",
    "driverId": "stunt" | "ranger" | "skunk" | "bot",
    "cameraView": "closeChase" | "driverPov" | "farChase",
    "custom": {
      "bodyColor": "#RRGGBB",
      "accentColor": "#RRGGBB",
      "rimColor": "#RRGGBB",
      "wheelStyle": "standard" | "thickMag" | "offroadKnobby" | "stoneRoller" | "slick",
      "roofStyle": "standard" | "sunroof" | "openTop" | "rollCage",
      "wingStyle": "none" | "gliderWings" | "aeroFins" | "jetWing",
      "hasSpoiler": boolean,
      "hasBullbar": boolean,
      "hasTwinExhaust": boolean
    }
  },
  "track": {
    "waypoints": [ [x, z], ... (5 to 16 waypoints forming a continuous winding island road or circuit) ],
    "trackHalfWidth": number (4.0..8.0, default 5.2),
    "surfaceLayer": "sand" | "rock" | "cliff" | "snow",
    "chasmGaps": [
      {
        "centerWaypointIndex": number (index along waypoints list where a deep gorge / chasm is carved into the terrain),
        "gapRadius": number (12..28 meters wide chasm that vehicles leap over with ramps/boost/flight wings)
      }
    ]
  },
  "stuntRamps": [ (1 to 6 stunt launch ramps placed right before chasms or jumps)
    { "x": number (-110..110), "z": number (-110..110), "yaw": number (radians) }
  ],
  "flightCubes": [ (1 to 6 glowing winged bonus cubes that grant Mario Kart-style temporary flight over chasms)
    { "x": number (-110..110), "z": number (-110..110) }
  ],
  "boostPads": [ (2 to 8 neon chevron boost pads on straights and before ramps)
    { "x": number (-110..110), "z": number (-110..110), "yaw": number (radians) }
  ],
  "roadBarriers": [ (0 to 8 hazard barriers creating slalom chicanes or marking cliff edges)
    { "x": number (-110..110), "z": number (-110..110), "yaw": number (radians) }
  ],
  "checkpointArches": [ (2 to 8 rally checkpoint arches along the course)
    { "x": number (-110..110), "z": number (-110..110), "yaw": number (radians) }
  ],
  "playerSpawn": [x (-110..110), z (-110..110)]
}`;
      }
      if (snapshot?.gameplayMode === 'roguelike') {
        return `TARGET SCHEMA (Multi-Scenario Roguelike Director — Any Theme, Traps, Themed Enemies & Bosses):
The engine supports ANY roguelike scenario (not just classic stone crypts!):
- "cyberpunkLab": High-tech lab, cyberPanels walls, cyberGrid floors, cyberTerminals, laserTripwires, acidPuddles, Laser Drones, Mech Enforcers, Rogue Overseer AI boss.
- "overgrownJungle": Mayan ruins, overgrownStone walls, jungleEarth floors, jungleMonoliths, poisonDartPillars, sawBlades, Jungle Vipers, Mayan Guardians, Jungle Behemoth boss.
- "volcanicAbyss": Magma cavern, obsidianBasalt walls, emberBasalt floors, arcaneBraziers, fireGeysers, emberPlates, Magma Imps, Flame Golems, Infernal Dreadlord boss.
- "frostCitadel": Crystalline citadel, glacialIce walls, frozenPermafrost floors, glacialCrystals, frostSpikes, Frost Wraiths, Ice Wights, Glacial Sovereign boss.
- "sunkenTemple": Coral ruins, sunkenCoral walls, abyssalSand floors, coralRelics, whirlpoolVortex, Abyssal Skimmers, Coral Lurkers, Leviathan Sovereign boss.
- "desertPyramid": Sandstone pyramid, sandstoneHieroglyphs walls, desertSandstone floors, desertSarcophagi, poisonDartPillars, cursedRunes, Mummy Guards, Pharaoh Guardian boss.
- "astralVoid": Cosmic void, astralVoid walls, cosmicTiles floors, astralPylons, cursedRunes, sawBlades, Star Phantoms, Cosmic Horrors, Void Dreadlord boss.
- "ancientCrypt": Damp masonry, dampMasonry walls, flagstone floors, cryptBarrels, ironSpikes, cursedRunes, Skeletons, Bats, Crypt Warden boss.

{
  "summary": string,
  "scenarioKind": "ancientCrypt" | "cyberpunkLab" | "overgrownJungle" | "volcanicAbyss" | "frostCitadel" | "sunkenTemple" | "desertPyramid" | "astralVoid",
  "dungeonStyle": {
    "wallStyle": "dampMasonry" | "obsidianBasalt" | "mossyRuins" | "gildedCrypt" | "crimsonCatacombs" | "cyberPanels" | "overgrownStone" | "glacialIce" | "sunkenCoral" | "sandstoneHieroglyphs" | "astralVoid",
    "floorStyle": "flagstone" | "checkerMarble" | "crackedSlate" | "emberBasalt" | "mossyCobble" | "cyberGrid" | "jungleEarth" | "frozenPermafrost" | "abyssalSand" | "desertSandstone" | "cosmicTiles",
    "propStyle": "cryptBarrels" | "arcaneBraziers" | "boneRelics" | "gildedUrns" | "cyberTerminals" | "jungleMonoliths" | "glacialCrystals" | "coralRelics" | "desertSarcophagi" | "astralPylons",
    "trapStyle": "laserTripwires" | "poisonDartPillars" | "fireGeysers" | "frostSpikes" | "acidPuddles" | "whirlpoolVortex" | "ironSpikes" | "emberPlates" | "cursedRunes" | "sawBlades",
    "wallTint": "#RRGGBB" (optional),
    "floorTint": "#RRGGBB" (optional),
    "propTint": "#RRGGBB" (optional),
    "trapTint": "#RRGGBB" (optional)
  },
  "roguelikeConfig": {
    "bossInterval": number (2..5, default 3),
    "difficultyScale": number (0.15..0.6, default 0.28),
    "trapDensity": number (0.5..2.5, default 1.2),
    "startingMaxHealth": number (4..12, default 6)
  },
  "atmosphere": {
    "sky": "night" | "cave" | "storm" | "mist" | "golden" | "sunny",
    "weather": "none" | "fireflies" | "leaves" | "rain" | "snow"
  },
  "traps": [ (2 to 8 placed hazards across dungeon rooms)
    {
      "name": string,
      "trapStyle": "laserTripwires" | "poisonDartPillars" | "fireGeysers" | "frostSpikes" | "acidPuddles" | "whirlpoolVortex" | "ironSpikes" | "emberPlates" | "cursedRunes" | "sawBlades",
      "x": number (-34..34),
      "z": number (-34..34),
      "tint": "#RRGGBB"
    }
  ],
  "enemies": [ (3 to 10 scenario-specific enemies)
    {
      "name": string,
      "brain": "Chaser" | "Charger" | "Patroller", (grounded monsters only; never flying)
      "health": number (2..12),
      "speed": number (2.2..4.8),
      "damage": number (1..2),
      "scale": number (0.8..1.5),
      "x": number (-34..34),
      "z": number (-34..34),
      "tint": "#RRGGBB"
    }
  ],
  "boss": {
    "name": string,
    "health": number (12..45),
    "speed": number (2.8..4.4),
    "scale": number (1.4..2.2),
    "x": number (-28..28),
    "z": number (-28..28),
    "dialogue": string,
    "tint": "#RRGGBB"
  },
  "treasures": [ (2 to 5 chests / relic urns)
    {
      "name": string,
      "x": number (-34..34),
      "z": number (-34..34),
      "loot": "Health" | "Coins"
    }
  ],
  "regenerateRooms": boolean
}`;
      }
      if (snapshot?.gameplayMode === 'rpg') {
        return `TARGET SCHEMA (Detailed Isometric RPG Director — Full-Sized Walk-In Buildings with Close Interior/Cave Camera, Chamfered Stone Arch & Peak Rope Bridges, Living Medieval Nottingham Villages, Multi-Room Mountain Caves, Jungle Ruins, Recruited Companions & Sword/Arrow/Magic Combat):
CRITICAL QUALITY-CONTROL RULES FOR ISOMETRIC RPG WORLDS:
1. MULTI-TIERED STYLIZED STORYBOOK ARCHITECTURE (GHIBLI & HAND-PAINTED 3D FANTASY STANDARD):
   - Every village building ("tavern", "blacksmith", "bakery", "butcher", "apothecary", "greengrocer", "cottage", "watchtower", "shrine", "temple", "scifiBuilding", "modernBuilding") is a full-sized walk-in structure (always set "scale" between 1.0 and 1.25, NEVER < 1.0!) where the player can open the front door with E and walk inside beneath intact roofs with automatic Close interior camera.
   - Our engine renders every village building in 3 rich structural layers: a wider mossy stone plinth base, a middle warm cream/ochre peeled-plaster wall with friendly beveled 3D timber beams & cross-bracing, and an overhanging jettied upper story on curved 3D wooden knee-braces — topped by a steep concave flared "skirt" roof bowing wider at the eaves with chunky 3D tiles (varied across muted plum, warm terracotta, and mossy slate), curved bargeboards, exposed rafters, recessed diamond windows with shutters & flower boxes, climbing 3D ivy, mossy boulders, leaning ladders, stacked barrels, apple handcarts, carved hanging signs (mug, boot, fish), street bunting banners, and rising chimney smoke puffs!
   - Mix diverse village building kinds ("tavern", "blacksmith", "bakery", "butcher", "apothecary", "greengrocer", "cottage", plus a "watchtower" overlooking the avenue!) so the town feels genuinely handcrafted and alive.
   - "tavern" includes a roaring stone fireplace, long bar counter with bartender, seated patrons holding mugs, and stairs to an upstairs inn loft.
   - "blacksmith" includes a red-hot coal forge, iron anvil with glowing hot metal, and an animated blacksmith hammering with flying sparks!
   - If the user asks for a modern or sci-fi building, use "modernBuilding" or "scifiBuilding" at full walk-in scale (>= 1.0).
2. STRICT DRY-LAND GROUNDING, REAL WATER RIVER GORGE & BRIDGES (NEVER PUT BUILDINGS IN WATER!):
   - STRICT WATER AVOIDANCE: Houses, cottages, taverns, shops, blacksmiths, bakeries, butchers, apothecaries, greengrocers, shrines, and watchtowers MUST NEVER be placed in or overlapping rivers, lakes, ponds, or ocean! Keep every building centered strictly on dry, elevated land at least 14m clear of the river gorge channel (z MUST be >= -4 or <= -24; NEVER place buildings in z between -23 and -5!).
   - ONLY bridges ("stoneArchBridge", "ropeBridge") span water, and "watermill" sits on the dry riverbank edge with its wheel dipping into the current.
   - For medieval/coastal villages, place a "stoneArchBridge" across the river at (x: 0, z: -14) with "rotationDeg": 0, and place a "ropeBridge" between the twin crags at (x: -32, z: -33) with "rotationDeg": 0. For "jungleRuins", place "ropeBridge" at (x: 0, z: -14).
3. LIVING STORYBOOK VILLAGE & ENVIRONMENTAL STORYTELLING:
   - For any village scene, include a lively mix of:
     * "watchtower" on dry ground overlooking the main village street / town square
     * "crossroadsSignpost" near the village forest approach (e.g. x: -3.2, z: 31)
     * "tetheredHorses" right outside the tavern (e.g. x: -8.2, z: 18.8)
     * "marketStall" awnings flanking the village square (e.g. x: -6.8, z: 22 and x: 6.8, z: 22)
     * "watermill" on the dry riverbank (e.g. x: 23, z: -5.5) and "windmill" on a dry hillside rise (e.g. x: 28, z: 28)
     * Enclosed distressed split-rail "fence" pens surrounding wandering "chicken" props and "pastureCow" / "pasturePig" livestock
     * "hangingLampPost" props lining the village approach road & river bridge
     * "rakingVillager" raking leaves, "roadVillager" strolling villagers, "villageDog" trotting dogs, and "freePastureHorse" wandering in the pasture
4. GOLDEN-HOUR STORYBOOK LIGHTING & BIOME-ACCURATE FLORA:
   - For villages & sunlit fantasy scenes (unless night/storm/cave is requested), set "sky": "golden" so warm golden-hour sunlight (#fff0d4) pairs with cool sky-blue hemisphere fill (#8ecae6 sky / #4a5d3f ground bounce) and keeps shadows rich blue-violet rather than muddy black.
   - If the user asks for "jungleRuins" (or tropical/jungle): use "biome": "swamp", "sky": "mist" (or "golden"), "weather": "fireflies" (or "rain"), "fogDensity": 0.045, and populate ONLY "tropicalTree" (with hanging vines), "exoticPlant", "fern", "stonePillar", "ropeBridge", and "weatheredStonePath" — NEVER pine or oak trees on a sunny blue-sky island!
   - If the user asks for "deepWoodedForest": use "biome": "forest", "sky": "mist" or "night", "fogDensity": 0.055, and include "hollowMagicTree", "cottage", "hangingLampPost", "fern", and "weatheredStonePath".

{
  "summary": string,
  "scenarioKind": "medievalVillage" | "jungleRuins" | "deepWoodedForest" | "stoneTemple" | "coastalVillage" | "interiorCottage" | "interiorTavern" | "interiorCave",
  "pathStyle": "weatheredStone" | "ropeBridgeSlats" | "mossyCobble" | "woodPlankWalkway",
  "lootMode": "both" | "traditional" | "fannedCards",
  "isInterior": boolean,
  "atmosphere": {
    "biome": "forest" | "island" | "meadow" | "cave" | "swamp" | "night",
    "sky": "golden" | "sunny" | "night" | "mist" | "storm" | "cave",
    "weather": "none" | "fireflies" | "leaves" | "rain" | "snow",
    "fogDensity": number (0.015..0.08),
    "volumetricLanterns": boolean
  },
  "party": {
    "heroClass": "warrior" | "ranger" | "mage" | "paladin",
    "companions": [ (1 to 3 recruited allies fighting alongside hero: knight, mage, ranger, cleric)
      {
        "name": string,
        "class": "warrior" | "mage" | "ranger" | "cleric",
        "health": number (18..45),
        "weapon": "sword" | "staff" | "bow"
      }
    ]
  },
  "buildings": [ (1 to 8 FULL-SIZED walk-in storybook buildings strictly on dry land: tavern, blacksmith, bakery, butcher, apothecary, greengrocer, cottage, watchtower, shrine/temple, sci-fi command outpost, or modern lodge)
    {
      "name": string,
      "kind": "tavern" | "blacksmith" | "bakery" | "butcher" | "apothecary" | "greengrocer" | "cottage" | "watchtower" | "shrine" | "temple" | "scifiBuilding" | "modernBuilding" | "interiorCottage" | "interiorTavern" | "interiorCave",
      "x": number (-45..45),
      "z": number (-45..35, NEVER in river gorge -23..-5!),
      "rotationDeg": number (-180..180),
      "scale": number (1.0..1.25)
    }
  ],
  "propsAndFlora": [ (12 to 32 detailed organic props: stone arch river bridge, peak rope bridge with broken slats, storybook watchtower, watermill, windmill, market stalls, crossroads signpost, distressed wood rail fences enclosing chickens & pasture cows/pigs, tethered tavern horses, hanging lamp posts, villager raking yard, strolling road villagers, village stone well, weathered stone paths, tropical trees with vines, exotic plants, hollow magic trees, volumetric lanterns, rune puzzles)
    {
      "name": string,
      "kind": "stoneArchBridge" | "ropeBridge" | "watchtower" | "watermill" | "windmill" | "marketStall" | "crossroadsSignpost" | "fence" | "well" | "chicken" | "pastureCow" | "pasturePig" | "freePastureHorse" | "tetheredHorses" | "villageDog" | "hangingLampPost" | "rakingVillager" | "roadVillager" | "tropicalTree" | "exoticPlant" | "fern" | "hollowMagicTree" | "lantern" | "stonePillar" | "weatheredStonePath" | "runePuzzle",
      "x": number (-55..55),
      "z": number (-55..55),
      "rotationDeg": number (-180..180),
      "scale": number (0.9..1.35)
    }
  ],
  "enemies": [ (2 to 10 RPG monsters or bandits with overhead evaporating health points & combat AI; include at least one "ogre" brute for brute-force throw attacks!)
    {
      "name": string,
      "archetype": "bandit" | "ogre" | "skeleton" | "goblin" | "darkMage",
      "health": number (14..55),
      "attackPower": number (2..8),
      "x": number (-55..55),
      "z": number (-55..55)
    }
  ],
  "lootsAndCards": [ (2 to 6 traditional treasure chests OR fanned-out reward card shrines for acquiring weapons, potions, herbs & skills)
    {
      "name": string,
      "kind": "chest" | "cardChoice",
      "rewardItem": "health_potion" | "healing_herb" | "mana_elixir" | "steel_sword" | "elven_bow" | "magic_scroll" | "gold_pouch",
      "x": number (-48..48),
      "z": number (-48..48)
    }
  ],
  "playerSpawn": [x (-50..50), z (-50..50)]
}`;
      }
      return `TARGET SCHEMA (World Maker Master Terraformer — Jolt Physics WASM Terrain, Hydraulic Erosion, Real Water Gorges, Walk-In Architecture, Bridges & BotW Canopy Ecosystems):
COORDINATE SYSTEM:
- Island horizontal coordinates: X and Z span [-130, 130] meters (0,0 is island center).
- Heights: Floor ground sits around Y=0..2; hills Y=6..14; peaks Y=16..26; water surface Y=0.
- JOLT PHYSICS WASM ARCHITECTURE:
  * The engine uses Jolt Physics WASM with native HeightField collision, carved 3D cave tunnel meshes, kinematic push capsules, and slope handling.
  * Do NOT generate flat, empty terrain! Sculpt bold, imaginative verticality with crags, mountain spiral trails, deep river gorges spanned by bridges, and enterable caverns.

CRITICAL QUALITY CONSTITUTION:
1. PROCEDURAL LANDFORM PRESETS WITH HYDRAULIC EROSION:
   - "proceduralPreset": Choose one of 5 geological presets:
     * "nottinghamHighlands": Lush rolling green highlands with rocky river canyons, hedgerow valleys, and winding trails.
     * "alpineCrags": Dramatic jagged alpine peaks with talus slope erosion, scree, and mountain crystal grottos.
     * "terracedCanyon": Layered sandstone mesa shelves, river oasis channels, and ancient ruins.
     * "riverGorge": Dramatic deep river canyon carving cleanly through the plateau with cascading water bodies.
     * "volcanicCaldera": Towering jagged crater rim surrounding a sunken volcanic caldera with obsidian spires.
   - Configure "proceduralConfig":
     * "cliffSlopeThreshold" (0.25..0.8, default 0.45): Steep slopes automatically render with triplanar rock cliff textures.
     * "curvatureMoss" (0.5..1.2, default 0.75): Gathers lush green moss into rock crevices and valley concavities.
     * "erosionStrength" (0.4..0.9, default 0.6): Simulates real hydraulic rainfall run-off and sediment deposition.

2. REAL WATER BODIES, RIVERS & CHASM BRIDGES:
   - Carve real rivers and lakes with "waterBodies" (e.g. an emerald river along z = -14 or winding through the valley).
   - "waterBodies" supports an optional "points": [[x, z], ...] polyline array for curving rivers and streams!
   - PERPENDICULAR RIVER BRIDGES: Bridges ("stoneArchBridge", "ropeBridge") MUST span across river gorges perpendicularly from dry bank to dry bank (never oriented sideways or ending in water).

3. STRICT WATER AVOIDANCE, MULTI-TIERED STORYBOOK ARCHITECTURE & VILLAGE ROAD UNIFORMITY:
   - STRICT DRY-GROUND RULE (NEVER IN RIVERS OR LAKES): Homes, taverns, blacksmiths, bakeries, butchers, apothecaries, greengrocers, cottages, watchtowers, shrines, campfires, and non-aquatic props MUST NEVER be placed in or overlapping any river, lake, pond, or shoreline! Keep every building centered safely on dry, elevated land at least 14m back from river/lake centers. Only bridges cross water and watermills sit on the dry bank edge with their wheel in the current.
   - GHIBLI / STORYBOOK ARCHITECTURE STYLE: Every village building automatically builds with our multi-tiered 3-layer storybook silhouette (mossy stone plinth base, warm hand-painted peeled-plaster middle walls with friendly beveled 3D timber beams, overhanging jettied upper story on curved wooden knee-braces, steep concave flared "skirt" roofs bowing wide at the eaves in plum/terracotta/mossy slate with 3D tiles & exposed rafters, recessed diamond windows with shutters & flower boxes, climbing 3D ivy, mossy boulders, leaning ladders, stacked barrels, apple handcarts, carved hanging signs, street bunting banners strung between eaves, and rising chimney smoke puffs!).
   - VILLAGE MAIN ROAD UNIFORMITY: When designing a village or settlement along a main road ("roads"), compose a cohesive storybook avenue:
     * Set buildings back 10 to 13 meters from the road centerline on dry flat ground.
     * Space buildings 16 to 22 meters apart so flared eaves & perimeter props never collide.
     * Orient each building so its front door faces directly toward the village street, and anchor the street vista with a "watchtower" on high dry ground!
   - RURAL & WILDERNESS CLEARINGS: In rural or mountain areas away from roads, intersperse cottages naturally across scenic dry hillside clearings and meadows, keeping well clear of water channels.
   - WATERMILL: Sits on the dry bank edge immediately beside the river with its wooden wheel in the current, never submerged out in the channel.
   - In "landmarks", mix rich enterable storybook buildings and living village props:
     * "tavern": Grand multi-tiered walk-in tavern with fireplace, bar, patrons, loft, carved mug sign & bunting.
     * "blacksmith": Walk-in forge with glowing coal bed, anvil, hammering blacksmith & flying sparks!
     * "bakery": Two-story storybook bakery with brick oven, warm loaves & terraced eaves.
     * "butcher": Storybook butcher shop with smoked links in the window & timber framing.
     * "apothecary": Two-story herbalist & potion shop with bubbling cauldron & climbing ivy.
     * "greengrocer": Storybook produce shop with apple crates, handcarts & harvest gourds.
     * "cottage": Multi-tiered storybook cottage with flared skirt roof (plum, terracotta, or mossy slate) & warm lantern windows.
     * "watchtower": Iconic tall stone-and-timber Storybook Village Watchtower with flared plum spire & fluttering crimson pennant!
     * "watermill": Riverbank timber mill with flared roof & spinning overshot waterwheel.
     * "windmill": Hilltop timber windmill with rotating wooden sail blades.
     * "shrine" / "temple": Sacred stone sanctum with glowing braziers.
     * Village life: "marketStall" awnings, "crossroadsSignpost", "fence" split-rail pens enclosing "chicken" props and "pastureCow"/"pasturePig", "tetheredHorses" outside the tavern, "well" stone well, "hangingLampPost" posts, "rakingVillager", and "roadVillager" strolling villagers!

4. BOTW CANOPY FOLIAGE & TREE ECOSYSTEM:
   - In "landmarks", populate rich tree and botanical species:
     * "oakTree": Breath of the Wild style painterly oak with normal-transferred leaf puffs.
     * "birchTree": Papery white bark with fluttering airy leaf clusters.
     * "willowTree": Weeping willow with drooping boughs and graceful leaning trunk.
     * "cherryBlossom": Vibrant pink fantasy blossom canopy with falling petal aura.
     * "pineTree" / "conifer": Tiered evergreen alpine conifer with wind sway.
     * "hollowMagicTree": Ancient hollow elder oak with glowing mystical core and honey beehives.
     * "tropicalTree": Giant banyan tree with hanging liana vines.
     * "exoticPlant" & "fern": Lush botanical undergrowth.

5. ENTERABLE 3D CRYSTAL CAVES & GROTTOS:
   - Carve 1 or 2 enterable hillside grottos with "caves":
     * Include glowing blue/amber crystal clusters ("crystalColor": "#38BDF8", "crystalDensity": 1.2).
     * Include subterranean spring pool ("hasSpring": true) and walkable Jolt physics tunnel floor.

6. INTERACTIVE & JOLT PHYSICS GAMEPLAY:
   - "physicsBoulder": Pushable rigid body boulders on slopes.
   - "bounceSpring": Interactive launch springs that propel the hero high into the air.
   - "savePlinth": Golden checkpoint save plinth.
   - "campfire": Cozy crackling campfire with warm lighting and smoke embers.
   - "treasure" & "portal": Treasure chests and level transition portals.

7. ATMOSPHERE & STORYBOOK GOLDEN-HOUR LIGHTING:
   - For villages, towns, and sunlit fantasy worlds (unless night/storm/cave is requested), prefer "sky": "golden" and "timeOfDay": "sunset" (or golden late afternoon) so warm golden-hour sunlight (#fff0d4) pairs with cool sky-blue hemisphere fill (#8ecae6 sky / #4a5d3f ground bounce) keeping shadows rich blue-violet rather than muddy black.
   - "fogDensity" (0.015..0.06): Soft atmospheric distance haze.
   - "timeOfDay": "sunrise" | "noon" | "sunset" | "dusk" | "night".
   - Non-snowy mountains: Set "mountainConfig.snowStartHeight": 28 so mountains remain lush green and rocky rather than white snow, unless the user explicitly asks for winter/ice!

If the user asks for an empty ocean / clear land / start over with water only, set "oceanOnly": true, "biome": "island", "sky": "sunny", "weather": "none", and leave arrays empty.

{
  "summary": string,
  "oceanOnly": boolean,
  "biome": "meadow" | "island" | "forest" | "snow" | "desert" | "cave" | "swamp" | "night",
  "sky": "sunny" | "golden" | "night" | "mist" | "storm" | "cave",
  "weather": "none" | "fireflies" | "leaves" | "rain" | "snow",
  "fogDensity": number (0.015..0.08),
  "timeOfDay": "sunrise" | "noon" | "sunset" | "dusk" | "night",
  "heroSpawn": [x (-110..110), z (-110..110)],
  "proceduralPreset": "nottinghamHighlands" | "alpineCrags" | "terracedCanyon" | "riverGorge" | "volcanicCaldera",
  "proceduralConfig": {
    "cliffSlopeThreshold": number (0.25..0.8, default 0.45),
    "autoSlopeBlend": number (0..1, default 0.65),
    "triplanarStrength": number (0..1.5, default 1.0),
    "microNormalStrength": number (0..1.3, default 0.85),
    "curvatureMoss": number (0..1.2, default 0.75),
    "erosionStrength": number (0..1, default 0.6)
  },
  "mountainConfig": {
    "rockStartHeight": number (3..10),
    "snowStartHeight": number (7..28 — strictly use 28 if not snowy!),
    "noiseType": "fbm" | "ridged" | "billow" | "terraced",
    "roughness": number (0.2..1.0)
  },
  "mountains": [ (0 to 5 sculpted peaks or plateaus)
    {
      "x": number (-100..100),
      "z": number (-100..100),
      "radiusX": number (14..65),
      "radiusZ": number (14..65),
      "height": number (4..24),
      "falloff": "smooth" | "dome" | "peak" | "plateau",
      "spiralPath": {
        "enabled": boolean,
        "turns": number (1.0..2.8),
        "width": number (2.2..4.5),
        "name": string
      }
    }
  ],
  "caves": [ (0 to 2 enterable hillside crystal caverns)
    {
      "name": string,
      "x": number (-95..95),
      "z": number (-95..95),
      "rotationDeg": number (-180..180),
      "scale": number (0.8..1.6),
      "crystalDensity": number (0..1.5),
      "crystalColor": "#RRGGBB",
      "hasSpring": boolean
    }
  ],
  "roads": [ (custom dirt/cobble trails with recessed depth and border wildflowers/boulders)
    {
      "name": string,
      "points": [[x, z], ... (at least 2 points)],
      "width": number (1.6..5.0),
      "borderScatter": "wildflowers" | "grass" | "boulders" | "mixed" | "none"
    }
  ],
  "waterBodies": [ (1 to 3 rivers, lakes, streams, or waterfall ponds)
    {
      "kind": "river" | "lake" | "pond" | "stream",
      "name": string,
      "center": [x, z],
      "points": [[x, z], ... (optional polyline points for curving rivers)],
      "radiusX": number (8..38),
      "radiusZ": number (8..38),
      "width": number (4..16),
      "waterColor": "#RRGGBB"
    }
  ],
  "landmarks": [ (6 to 26 walk-in storybook buildings, watchtowers, bridges, village props, diverse trees & physics contraptions — strictly keep buildings on dry land!)
    {
      "kind": "tavern" | "blacksmith" | "bakery" | "butcher" | "apothecary" | "greengrocer" | "cottage" | "watchtower" | "watermill" | "windmill" | "shrine" | "temple" | "stoneArchBridge" | "ropeBridge" | "marketStall" | "crossroadsSignpost" | "fence" | "well" | "tetheredHorses" | "freePastureHorse" | "chicken" | "pastureCow" | "pasturePig" | "villageDog" | "hangingLampPost" | "rakingVillager" | "roadVillager" | "weatheredStonePath" | "oakTree" | "birchTree" | "willowTree" | "cherryBlossom" | "pineTree" | "hollowMagicTree" | "tropicalTree" | "exoticPlant" | "fern" | "physicsBoulder" | "bounceSpring" | "savePlinth" | "campfire" | "treasure" | "portal",
      "name": string,
      "x": number (-110..110),
      "z": number (-110..110),
      "rotationDeg": number (-180..180),
      "scale": number (0.8..2.5),
      "tint": "#RRGGBB" (optional tint for stalls, fences, chickens),
      "dialogueOrNote": string
    }
  ]
}`;

    case 'logic':
      return `TARGET SCHEMA (Full Multi-Level Game Architecture, Portals, Save Plinths, NPCs & Behavior Rules):
Normalized board coordinates: x and y are between 0.08 and 0.92.
Valid BehaviorCard event keys: "levelStarts" | "playerTouches" | "playerNear" | "seesPlayer" | "takesDamage" | "healthLow" | "baddiesGone" | "playerTalks" | "playerUses" | "timer"
Valid BehaviorCard condition keys: "hasKey" | "playerClose" | "flagSet" | "isBoss" | "healthFull"
Valid BehaviorCard action keys: "chase" | "patrol" | "flee" | "attack" | "randomAttack" | "enrage" | "playAnimation" | "say" | "playSound" | "openDoor" | "giveTreasure" | "giveItem" | "heal" | "setFlag" | "endLevel" | "shakeCamera" | "showMessage" | "unlockPortal"
{
  "projectTitle": string,
  "heroName": string,
  "heroColors": { "tunic": "#RRGGBB", "cloak": "#RRGGBB", "hair": "#RRGGBB", "skin": "#RRGGBB" },
  "summary": string,
  "levels": [ (1 to 4 connected levels forming the full game)
    {
      "name": string,
      "biome": "meadow" | "island" | "forest" | "snow" | "desert" | "cave" | "swamp" | "night",
      "sky": "sunny" | "golden" | "night" | "mist" | "storm" | "cave",
      "weather": "none" | "fireflies" | "leaves" | "rain" | "snow",
      "completeCondition": "reachPortal" | "collectAll" | "defeatAll" | "talkToNPC" | "gatherBuddies",
      "heroIntroSpeech": string,
      "startPoint": [x 0.1..0.9, y 0.1..0.9],
      "portalPoint": [x 0.1..0.9, y 0.1..0.9],
      "terrainStyle": "mountainSpiral" | "crystalCave" | "valleyLake" | "standard",
      "objectives": [string],
      "savePlinths": [{ "name": string, "x": number, "y": number }],
      "entities": [
        {
          "kind": "npc" | "baddie" | "treasure" | "key" | "door" | "pickup" | "prop" | "scenery",
          "name": string,
          "x": number (0.1..0.9),
          "y": number (0.1..0.9),
          "isBoss": boolean,
          "isBuddy": boolean,
          "health": number (1..20),
          "speed": number (1..7),
          "damage": number (1..4),
          "dialogue": string,
          "notes": string,
          "loot": string,
          "monsterPreset": null | "wolf" | "dragon" | "bear" | "stag" | "beetle",
          "cards": [
            {
              "when": { "key": string, "detail": string },
              "conditions": [{ "key": string, "detail": string }],
              "actions": [{ "key": string, "detail": string }],
              "isOnce": boolean
            }
          ]
        }
      ]
    }
  ]
}`;

    case 'interface':
      return `CREATIVE ART DIRECTION FOR INTERFACE & CONTROLS:
You are an imaginative senior game UI/UX artist. NEVER just tweak a couple of colors and sizes!
Materialize the user's complete visual vision across EVERY element: panel surface textures, organic edge wear, scorched/burned edges, torn paper bites, arbitrary shapes, 3D button hardware (arcade dome plungers, 3D gamepad keys, carved wood buttons, wax seals, sci-fi holokeys, comic pop buttons), custom joystick hardware (3D thumbstick, machined metal, carved wooden lever, arcade ball-top, sci-fi holo reticle, carved stone rune dial), typography, ghost-back opacity (0.08..1.0), AND matching speech bubbles & bottom chat panel!
- For medieval/fantasy/pirate/parchment themes: use "parchment" texture with burnedEdges (0.5..0.85), paperTears (0.35..0.7), edgeWear (0.4..0.7), "tornOrganic" or "scroll" or "shield" panelShape, "woodCarved" or "waxSeal" buttonStyle, "woodenLever" joystickStyle, "cinzel" / "gothic" / "garamond" defaultFontFamily, and "parchmentTorn" or "woodenPlaque" chatBubbleStyle.
- For sci-fi/cyber/futuristic/mecha themes: use "circuitTech" or "holoGlass" or "brushedMetal" texture, "chamfer" or "hex" panelShape, "glowing" borderStyle, high glowIntensity (0.5..0.9), "sciFiHolokey" buttonStyle, "sciFiHolo" or "metalMachined" joystickStyle, "neon" barStyle, "orbitron" or "tactical" defaultFontFamily, and "sciFiHolo" chatBubbleStyle.
- For arcade/retro/console controller themes: use "arcadeDome" or "gamepad3d" buttonStyle, "arcadeBall" or "3dThumbstick" joystickStyle, "arcadePlastic" or "brushedMetal" texture, high shadowDepth (0.6..0.9), "segmented" or "beveled" barStyle, and "glass3d" speech bubbles.
- For comic/graphic novel themes: use "comicHalftone" texture, "slant" or "diamond" shapes, "comicPop" buttonStyle, organicWobble (0.3..0.6), "comic" defaultFontFamily, and "graphicNovel" or "comic" speech bubbles.
- For ghosted/minimal/stealth/immersive HUDs: lower defaultOpacity to 0.2..0.55 so the 3D world shines through.
- IMPORTANT TOKEN EFFICIENCY RULE: Define shared theme styling ONCE at the top level (defaultTexture, defaultFontFamily, defaultOpacity, bgHex, borderHex, textHex, glowHex, panelShape, buttonShape, joystickShape, borderStyle, borderWidth, cornerRadius, edgeWear, burnedEdges, paperTears, organicWobble, glowIntensity, shadowDepth, buttonStyle, joystickStyle, barStyle). All widgets automatically inherit those top-level theme properties! In the "widgets" array, include at most 6-9 widgets and ONLY specify widget-specific fields (kind, label, anchor, binding/actionId, offsetX, offsetY, width, height, fillHex) plus any per-widget overrides (e.g. "wood" surfaceTexture on actionButton when panels are "parchment").

TARGET SCHEMA (Unrestricted Game Interface, Controls & Speech Bubbles):
{
  "summary": string,
  "themeName": string,
  "presetId": null | "medievalParchment" | "sciFiHolo" | "arcadeCabinet" | "consoleGamepad" | "comicGraphic" | "ancientStone" | "steampunkBrass" | "ghostMinimal",
  "storybookEnabled": boolean,
  "storybookTheme": "woodland" | "goldenMeadow" | "moonlitFable",
  "accentColor": "#RRGGBB",
  "defaultFontFamily": "sans" | "display" | "serif" | "cartoon" | "comic" | "handwritten" | "pixel" | "mono" | "cinzel" | "gothic" | "garamond" | "orbitron" | "tactical" | "arcade",
  "defaultTexture": "smooth" | "parchment" | "wood" | "brushedMetal" | "forgedIron" | "stone" | "leather" | "holoGlass" | "circuitTech" | "arcadePlastic" | "comicHalftone" | "fabricCanvas",
  "defaultOpacity": number (0.08..1.0),
  "bgHex": "#RRGGBB",
  "borderHex": "#RRGGBB",
  "textHex": "#RRGGBB",
  "glowHex": "#RRGGBB",
  "panelShape": "circle" | "rounded" | "sharp" | "chamfer" | "hex" | "diamond" | "shield" | "scroll" | "arch" | "slant" | "cloud" | "tornOrganic",
  "buttonShape": "circle" | "rounded" | "sharp" | "chamfer" | "hex" | "diamond" | "shield" | "scroll" | "arch" | "slant" | "cloud" | "tornOrganic",
  "joystickShape": "circle" | "rounded" | "sharp" | "chamfer" | "hex" | "diamond" | "shield" | "scroll" | "arch" | "slant" | "cloud" | "tornOrganic",
  "borderStyle": "solid" | "double" | "dashed" | "etched" | "ornate" | "glowing" | "none",
  "borderWidth": number (0..6),
  "cornerRadius": number (0..48),
  "edgeWear": number (0..1),
  "burnedEdges": number (0..1),
  "paperTears": number (0..1),
  "organicWobble": number (0..1),
  "glowIntensity": number (0..1),
  "shadowDepth": number (0..1),
  "buttonStyle": "flat" | "arcadeDome" | "gamepad3d" | "woodCarved" | "sciFiHolokey" | "waxSeal" | "comicPop" | "bevel3d",
  "joystickStyle": "modern" | "3dThumbstick" | "metalMachined" | "woodenLever" | "arcadeBall" | "sciFiHolo" | "stoneRune",
  "barStyle": "smooth" | "segmented" | "beveled" | "neon" | "ornate",
  "chatBubbleStyle": {
    "shape": "rounded" | "pill" | "comic" | "graphicNovel" | "glass3d" | "parchmentTorn" | "sciFiHolo" | "woodenPlaque" | "sharp" | "thought" | "shout" | "scroll",
    "tailStyle": "pointer" | "curved" | "dots" | "none",
    "bgColor": "#RRGGBB",
    "textColor": "#RRGGBB",
    "borderColor": "#RRGGBB",
    "speakerColor": "#RRGGBB",
    "opacity": number (0.1..1.0),
    "borderWidth": number (0..6),
    "borderRadius": number (0..32),
    "shadowStyle": "none" | "soft" | "hard" | "glow",
    "fontFamily": "sans" | "display" | "serif" | "cartoon" | "comic" | "handwritten" | "pixel" | "mono" | "cinzel" | "gothic" | "garamond" | "orbitron" | "tactical" | "arcade",
    "surfaceTexture": "smooth" | "parchment" | "wood" | "brushedMetal" | "forgedIron" | "stone" | "leather" | "holoGlass" | "circuitTech" | "arcadePlastic" | "comicHalftone" | "fabricCanvas",
    "edgeWear": number (0..1),
    "burnedEdges": number (0..1),
    "paperTears": number (0..1),
    "depth3d": number (0..1),
    "glowColor": "#RRGGBB",
    "rotationDeg": number (-8..8)
  },
  "chatPanelSettings": {
    "displayMode": "bubbles" | "bottomPanel",
    "panelTheme": "classic" | "parchment" | "retro" | "light" | "sciFi" | "comic" | "wood",
    "panelBgColor": "#RRGGBB",
    "panelBorderColor": "#RRGGBB",
    "panelTextColor": "#RRGGBB",
    "panelOpacity": number (0.15..1.0),
    "panelTexture": "smooth" | "parchment" | "wood" | "brushedMetal" | "forgedIron" | "stone" | "leather" | "holoGlass" | "circuitTech" | "arcadePlastic" | "comicHalftone" | "fabricCanvas",
    "panelShape": "circle" | "rounded" | "sharp" | "chamfer" | "hex" | "diamond" | "shield" | "scroll" | "arch" | "slant" | "cloud" | "tornOrganic",
    "panelEdgeWear": number (0..1),
    "panelBurnedEdges": number (0..1),
    "panelPaperTears": number (0..1),
    "panelFontFamily": "sans" | "display" | "serif" | "cartoon" | "comic" | "handwritten" | "pixel" | "mono" | "cinzel" | "gothic" | "garamond" | "orbitron" | "tactical" | "arcade"
  },
  "widgets": [
    {
      "kind": "bar" | "counter" | "inventoryGrid" | "minimap" | "objectiveList" | "dialogue" | "pauseButton" | "timer" | "bossBar" | "tutorial" | "joystick" | "actionButton",
      "label": string,
      "binding": "health" | "stamina" | "energy" | "magic" | "coins" | "keys" | "objectives" | "minimap" | "boss" | "dialogue",
      "actionId": null | "jump" | "attack" | "interact" | "magicBolt" | "heal",
      "anchor": "topLeading" | "top" | "topTrailing" | "bottomLeading" | "bottom" | "bottomTrailing" | "center",
      "offsetX": number,
      "offsetY": number,
      "width": number (28..420),
      "height": number (16..240),
      "fillHex": "#RRGGBB",
      "shape"?: "circle" | "rounded" | "sharp" | "chamfer" | "hex" | "diamond" | "shield" | "scroll" | "arch" | "slant" | "cloud" | "tornOrganic",
      "surfaceTexture"?: "smooth" | "parchment" | "wood" | "brushedMetal" | "forgedIron" | "stone" | "leather" | "holoGlass" | "circuitTech" | "arcadePlastic" | "comicHalftone" | "fabricCanvas",
      "buttonStyle"?: "flat" | "arcadeDome" | "gamepad3d" | "woodCarved" | "sciFiHolokey" | "waxSeal" | "comicPop" | "bevel3d",
      "joystickStyle"?: "modern" | "3dThumbstick" | "metalMachined" | "woodenLever" | "arcadeBall" | "sciFiHolo" | "stoneRune",
      "barStyle"?: "smooth" | "segmented" | "beveled" | "neon" | "ornate",
      "opacity"?: number (0.08..1.0),
      "rotationDeg"?: number (-25..25)
    }
  ]
}`;

    case 'audio':
      return `LEVEL SOUNDTRACK & AUDIO DIRECTOR INSTRUCTIONS:
You are scoring a playable 3D game level in Maker! Look carefully at the level snapshot ("biome", "sky", "weather", "caves", "waterBodies", "entities" with positions x/y in 0..1, and "availableClips").
- ALWAYS reuse matching clip IDs/names from snapshot.availableClips when one fits!
- Only invent a "synthPatches" item (max 2 custom SFX/stinger patches) when the user explicitly asks for custom/new sounds OR a key boss/landmark event clearly needs a bespoke sound FX not present in availableClips.
- Place 1 to 4 spatial "zones" centered over real level features (e.g. caves, waterBodies, bosses, towns, portal) using normalized x, y in 0.08..0.92.
- Do NOT add TTS or vocal speech synthesis; keep everything instrumental/synth/SFX.

TARGET SCHEMA (Level Score, Zones, Gameplay SFX Slots & Trigger Rules):
{
  "summary": string,
  "levelMusic": {
    "clipId": string (optional ID from snapshot.availableClips),
    "clipName": string (optional clip name fallback),
    "mood": "none" | "calm" | "adventure" | "tense" | "battle" | "mystery" | "triumph",
    "musicLoop": boolean,
    "musicFadeInSec": number (0..4),
    "musicFadeOutSec": number (0..4),
    "musicVolume": number (0.3..1.2)
  },
  "customSfxSlots": {
    "jump"?: string (clipId or clipName from availableClips, or synth cue "jump" | "whoosh"),
    "coin"?: string (clipId/name or synth cue "coin" | "chime" | "sparkle"),
    "hit"?: string (clipId/name or synth cue "hit" | "hurt"),
    "door"?: string (clipId/name or synth cue "creak" | "chime"),
    "portal"?: string (clipId/name or synth cue "sparkle" | "whoosh"),
    "step"?: string (clipId/name or synth cue "step")
  },
  "zones": [
    {
      "name": string (e.g. "Crystal Cave Ambience" or "Boss Arena"),
      "kind": "music" | "sfx",
      "clipId": string (ID or name from availableClips or synthPatches),
      "fallbackMood": "none" | "calm" | "adventure" | "tense" | "battle" | "mystery" | "triumph",
      "position": { "x": number (0.08..0.92), "y": number (0.08..0.92) },
      "radiusMeters": number (8..42),
      "trigger": "whileInside" | "onEnter",
      "loop": boolean,
      "maxDurationSec": number (0 = full/until exit, or 2..60),
      "fadeInSec": number (0.05..3),
      "fadeOutSec": number (0.1..3),
      "volume": number (0.3..1.2),
      "once": boolean
    }
  ],
  "ruleTriggers": [
    {
      "entityId": string (ID from snapshot.entities if available),
      "entityName": string (entity name fallback),
      "when": "baddiesGone" | "playerNear" | "playerTouches" | "playerUses" | "playerTalks" | "levelStarts",
      "action": "playMusic" | "playSound",
      "clipId": string (ID or name from availableClips or synthPatches),
      "mode": "oneOff" | "loop",
      "durationSec": number (0 = natural length),
      "fadeInSec": number (0..3),
      "fadeOutSec": number (0..3),
      "isOnce": boolean
    }
  ],
  "synthPatches": [ (optional 0..2 bespoke Web Audio layered SFX patches)
    {
      "name": string,
      "kind": "sfx",
      "category": "jump" | "hit" | "pickup" | "magic" | "impact" | "ui" | "environment" | "custom",
      "loop": boolean,
      "durationSec": number (0.15..3.5),
      "retro": boolean,
      "bitCrush": number (4..16),
      "drive": number (0..0.8),
      "echoDelaySec": number (0..0.4),
      "echoFeedback": number (0..0.5),
      "layers": [
        {
          "type": "oscillator" | "fm" | "noise",
          "waveform": "sine" | "triangle" | "sawtooth" | "square",
          "noiseColor": "white" | "pink" | "brown",
          "startSec": number,
          "durationSec": number,
          "freqStart": number (30..8000),
          "freqEnd": number (30..8000),
          "freqCurve": "exponential" | "linear",
          "fmModFreq": number,
          "fmModDepth": number,
          "filterType": "none" | "lowpass" | "highpass" | "bandpass",
          "filterFreqStart": number (80..12000),
          "filterFreqEnd": number (80..12000),
          "filterQ": number (0.5..10),
          "attackSec": number,
          "decaySec": number,
          "sustainLevel": number (0.05..1),
          "releaseSec": number,
          "gain": number (0.1..0.9),
          "pan": number (-0.7..0.7)
        }
      ]
    }
  ]
}`;
  }
}
