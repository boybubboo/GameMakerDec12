import type {
  CraftingRecipe,
  GameInventoryConfig,
  GameProject,
  InventoryCategoryConfig,
  InventoryItemDef,
  InventoryStack,
  ItemRarity,
  LevelEntity,
  WorldCollectibleRule,
} from '../../types/maker';
import {
  fromMountainCaveLocal,
  IslandTerrain,
  RiverCrossing,
} from '../../utils/terrain';
import { createEntity } from './catalogs';

export const DefaultInventoryItems: InventoryItemDef[] = [
  {
    id: 'iron_sword',
    name: 'Iron Sword',
    category: 'weapon',
    colorHex: '#94A3B8',
    icon: 'sword',
    description: 'Balanced steel blade for fast sweeping combat strikes.',
    lore: 'Forged in river-cooled iron with a brass crossguard.',
    magicEffect: 'Crisp melee arc; dependable against woodland foes.',
    meshKind: 'sword',
    toolKind: 'sword',
    handedness: 'oneHand',
    attackBonus: 1,
    weaponRange: 2.8,
    metadata: {
      power: 12,
      durability: 100,
      maxDurability: 100,
      magic_effect: 'Crisp melee arc; pairs cleanly with a shield in your off-hand.',
      rarity: 'common',
      weight: 2.4,
      repairable: true,
      properties: { damageType: 'Slashing', handedness: '1-Handed', alloy: 'River Iron' },
    },
  },
  {
    id: 'wood_axe',
    name: "Woodcutter's Axe",
    category: 'tool',
    colorHex: '#D97706',
    icon: 'axe',
    description: 'Hold and swing near any forest tree to chop it down into Wood Logs.',
    lore: 'Hickory-handled forester hatchet balanced for felling timber.',
    meshKind: 'axe',
    toolKind: 'axe',
    handedness: 'twoHand',
    attackBonus: 1,
    weaponRange: 2.8,
    metadata: {
      power: 10,
      durability: 90,
      maxDurability: 90,
      magic_effect: 'Fells woodland timber and splits kindling in 3 clean chops.',
      rarity: 'common',
      weight: 2.9,
      repairable: true,
      properties: { harvestTarget: 'Forest Trees', handedness: '2-Handed', handle: 'Seasoned Hickory' },
    },
  },
  {
    id: 'fishing_pole',
    name: 'Bamboo Fishing Pole',
    category: 'tool',
    colorHex: '#38BDF8',
    icon: 'fish',
    description: 'Face the river or sea and press Hit (F) to whip out your line and catch fish.',
    lore: 'Supple cured bamboo fitted with a brass reel and red cork float.',
    meshKind: 'fishingPole',
    toolKind: 'fishingPole',
    handedness: 'twoHand',
    metadata: {
      power: 6,
      durability: 80,
      maxDurability: 80,
      magic_effect: 'Bobs in shallow & deep water to lure fresh river trout.',
      rarity: 'common',
      weight: 1.1,
      repairable: true,
      properties: { lineLength: '4.5m', handedness: '2-Handed', baitType: 'Red Cork Float' },
    },
  },
  {
    id: 'campfire_torch',
    name: 'Pine Torch',
    category: 'tool',
    colorHex: '#F97316',
    icon: 'flame',
    description: 'Warm glowing torch that lights up dark mountain caves.',
    lore: 'Resin-soaked pine bough wrapped in oiled linen.',
    magicEffect: 'Casts warm dynamic light around your hero in dark caverns.',
    meshKind: 'torch',
    toolKind: 'torch',
    handedness: 'oneHand',
    metadata: {
      power: 7,
      durability: 60,
      maxDurability: 60,
      magic_effect: 'Casts warm dynamic light around your hero in dark caverns.',
      rarity: 'common',
      weight: 0.9,
      craftable: true,
      repairable: true,
      properties: { lightRadius: '11m', handedness: '1-Handed', fuel: 'Pine Resin' },
    },
  },
  {
    id: 'hunting_bow',
    name: "Ranger's Hunting Bow",
    category: 'weapon',
    colorHex: '#A16207',
    icon: 'target',
    description: 'Hold Attack (F) to draw the bowstring smoothly back, then release to loose a feathered arrow.',
    lore: 'Laminated ash longbow braced with waxed linen string.',
    magicEffect: 'Draw longer for higher arrow velocity and crisp long-range precision.',
    meshKind: 'bow',
    toolKind: 'bow',
    handedness: 'twoHand',
    attackBonus: 2,
    weaponRange: 18,
    metadata: {
      power: 16,
      durability: 110,
      maxDurability: 110,
      magic_effect: 'Hold to draw string cleanly; release to loose a high-velocity arrow.',
      rarity: 'uncommon',
      weight: 1.5,
      craftable: true,
      repairable: true,
      properties: { damageType: 'Piercing', handedness: '2-Handed', range: '18m' },
    },
  },
  {
    id: 'iron_shovel',
    name: 'Iron Trail Shovel',
    category: 'tool',
    colorHex: '#64748B',
    icon: 'shovel',
    description: 'Dig up Earth Mounds around the island to unearth hidden coins, stones, and treasures.',
    lore: 'Forged iron spade riveted onto an ashwood T-grip.',
    meshKind: 'shovel',
    toolKind: 'shovel',
    handedness: 'twoHand',
    attackBonus: 1,
    weaponRange: 2.6,
    metadata: {
      power: 9,
      durability: 100,
      maxDurability: 100,
      magic_effect: 'Excavates Earth Mounds and buries camp embers cleanly.',
      rarity: 'common',
      weight: 2.3,
      craftable: true,
      repairable: true,
      properties: { harvestTarget: 'Earth Mounds', handedness: '2-Handed' },
    },
  },
  {
    id: 'garden_rake',
    name: 'Woodland Leaf Rake',
    category: 'tool',
    colorHex: '#D97706',
    icon: 'sparkles',
    description: 'Rake Leaf Piles and tidy garden beds to scatter leaves and uncover hidden foraging drops.',
    lore: 'Flexible hickory tines fan-bound with copper wire.',
    meshKind: 'rake',
    toolKind: 'rake',
    handedness: 'twoHand',
    weaponRange: 2.6,
    metadata: {
      power: 6,
      durability: 90,
      maxDurability: 90,
      magic_effect: 'Clears autumn Leaf Piles and smooths garden soil.',
      rarity: 'common',
      weight: 1.4,
      craftable: true,
      repairable: true,
      properties: { harvestTarget: 'Leaf Piles & Gardens', handedness: '2-Handed' },
    },
  },
  {
    id: 'garden_hoe',
    name: 'Forged Garden Hoe',
    category: 'tool',
    colorHex: '#78716C',
    icon: 'hammer',
    description: 'Till Garden Patches so seeds take root and produce fresh herbs and berries.',
    lore: 'Beveled steel cultivator hoe worn bright from village planting.',
    meshKind: 'hoe',
    toolKind: 'hoe',
    handedness: 'twoHand',
    attackBonus: 1,
    weaponRange: 2.6,
    metadata: {
      power: 8,
      durability: 95,
      maxDurability: 95,
      magic_effect: 'Tills Garden Patches to boost crop blooms.',
      rarity: 'common',
      weight: 1.9,
      craftable: true,
      repairable: true,
      properties: { harvestTarget: 'Garden Patches', handedness: '2-Handed' },
    },
  },
  {
    id: 'birch_broom',
    name: 'Birch Hearth Broom',
    category: 'tool',
    colorHex: '#EAB308',
    icon: 'wind',
    description: 'Sweep porches, stone paths, and scattered Leaf Piles cleanly aside.',
    lore: 'Bundled golden straw tied neatly with leather cord onto a peeled birch pole.',
    meshKind: 'broom',
    toolKind: 'broom',
    handedness: 'twoHand',
    weaponRange: 2.5,
    metadata: {
      power: 5,
      durability: 85,
      maxDurability: 85,
      magic_effect: 'Sweeps Leaf Piles cleanly and reveals stray trinkets.',
      rarity: 'common',
      weight: 1.1,
      craftable: true,
      repairable: true,
      properties: { harvestTarget: 'Leaf Piles & Courtyards', handedness: '2-Handed' },
    },
  },
  {
    id: 'copper_watering_can',
    name: 'Copper Watering Can',
    category: 'tool',
    colorHex: '#14B8A6',
    icon: 'droplets',
    description: 'Shower Garden Patches with fresh water to bloom flowers and harvest ripe herbs & berries.',
    lore: 'Patina-teal copper kettle fitted with a fine brass rose nozzle.',
    meshKind: 'wateringCan',
    toolKind: 'wateringCan',
    handedness: 'oneHand',
    weaponRange: 2.6,
    metadata: {
      power: 5,
      durability: 100,
      maxDurability: 100,
      magic_effect: 'Waters Garden Patches into instant full bloom.',
      rarity: 'common',
      weight: 1.6,
      craftable: true,
      repairable: true,
      properties: { harvestTarget: 'Garden Patches', handedness: '1-Handed' },
    },
  },
  {
    id: 'parachute_blanket',
    name: 'Parachute Blanket',
    category: 'tool',
    colorHex: '#E06D44',
    icon: 'blanket',
    description:
      'A lightweight wind-sail blanket packed in your backpack. Jump off a cliff or mountain and hold Use (E / Alt) to grip two corners overhead and glide gently down.',
    lore: 'Tightly woven traveler blanket stitched with reinforced corner loops that catch mountain updrafts.',
    magicEffect: 'Automatically deploys overhead when airborne above high drops; release Use or land to fold back into your bag.',
    meshKind: 'blanket',
    metadata: {
      power: 14,
      durability: 100,
      maxDurability: 100,
      magic_effect: 'Catches mountain wind in a cupped sail curve for gentle gliding flight.',
      rarity: 'uncommon',
      weight: 0.6,
      repairable: false,
      properties: { activation: 'Jump & Hold Use', stow: 'Release or Touch Ground' },
    },
  },
  {
    id: 'grappling_hook',
    name: 'Grappling Hook',
    category: 'tool',
    colorHex: '#38BDF8',
    icon: 'anchor',
    description:
      'Hold Use (E / Alt) to reveal the crosshair and aim by moving the screen. Release Use to launch the claw — zip up trees, cliffs & rooftops, yank loose treasures & enemy weapons, or pull distant switches!',
    lore: 'Forged three-prong climbing claw spooled onto a spring-loaded brass wrist winch.',
    magicEffect: 'Zips to grounded surfaces & trees, pulls treasures/weapons to hand, and triggers levers remotely.',
    meshKind: 'grapplingHook',
    toolKind: 'grapplingHook',
    handedness: 'oneHand',
    weaponRange: 38,
    metadata: {
      power: 16,
      durability: 120,
      maxDurability: 120,
      magic_effect: 'Hold Use to aim crosshair; release to zip to high places, yank treasures/weapons, or pull switches.',
      rarity: 'rare',
      weight: 1.8,
      repairable: true,
      properties: { reach: '38m', handedness: '1-Handed', action: 'Hold Use to Aim · Release to Fire' },
    },
  },
  {
    id: 'timber_club',
    name: 'Heavy Timber Club',
    category: 'weapon',
    colorHex: '#A16207',
    icon: 'hammer',
    description: 'Sturdy crafted bludgeon that deals heavy melee damage.',
    lore: 'Dense oak heartwood bound with river stone counterweights.',
    meshKind: 'woodLog',
    toolKind: 'sword',
    handedness: 'oneHand',
    attackBonus: 2,
    weaponRange: 2.6,
    metadata: {
      power: 18,
      durability: 120,
      maxDurability: 120,
      magic_effect: 'Heavy impact knocks woodland foes off balance.',
      rarity: 'uncommon',
      weight: 4.1,
      craftable: true,
      repairable: true,
      properties: { damageType: 'Crushing', handedness: '1-Handed', knockback: 'High', core: 'Oak & Basalt' },
    },
  },
  {
    id: 'wood_log',
    name: 'Fresh Wood Log',
    category: 'resource',
    colorHex: '#92400E',
    icon: 'trees',
    description: 'Chopped timber. Mix two logs for a Torch, or craft handles and campfires.',
    lore: 'Seasoned woodland timber harvested from felled island trees.',
    meshKind: 'woodLog',
    metadata: {
      power: 4,
      durability: 40,
      maxDurability: 40,
      magic_effect: 'Burns cleanly for hearth cooking and tool hafting.',
      rarity: 'common',
      weight: 1.8,
      properties: { resourceTier: 'Timber', origin: 'Chopped Trees' },
    },
  },
  {
    id: 'raw_fish',
    name: 'Fresh River Trout',
    category: 'consumable',
    colorHex: '#38BDF8',
    icon: 'fish',
    description: 'Fresh catch from the water. Eat raw (+1 HP) or mix with Wood Log for Grilled Trout.',
    meshKind: 'fish',
    healAmount: 1,
    staminaAmount: 20,
    metadata: {
      power: 5,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Light coastal nourishment (+1 HP, +20 Stamina).',
      rarity: 'common',
      weight: 0.7,
      properties: { harvestSource: 'Island River & Sea', cookable: true },
    },
  },
  {
    id: 'wild_berries',
    name: 'Wild Forest Berries',
    category: 'consumable',
    colorHex: '#E11D48',
    icon: 'cherry',
    description: 'Sweet woodland berries (+1 HP, +25 Stamina). Mix with Herbs or Mushrooms for potent brews.',
    lore: 'Plump ruby fruit gathered from sunlit forest shrubs.',
    magicEffect: 'Quick burst of natural trail stamina.',
    meshKind: 'berries',
    healAmount: 1,
    staminaAmount: 25,
    metadata: {
      power: 6,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Quick burst of natural trail stamina (+1 HP, +25% Stamina).',
      rarity: 'common',
      weight: 0.25,
      properties: { botanical: 'Rubus Sylvestris', reagent: 'Sweet Base' },
    },
  },
  {
    id: 'orchard_apple',
    name: 'Sunlit Orchard Fruit',
    category: 'consumable',
    colorHex: '#EF4444',
    icon: 'apple',
    description: 'Crisp fresh fruit picked right from a tree canopy (+2 HP, +35 Stamina).',
    lore: 'Sun-ripened woodland orchard fruit harvested high among the branches.',
    magicEffect: 'Restores 2 Hearts and 35% Stamina instantly.',
    meshKind: 'berries',
    healAmount: 2,
    staminaAmount: 35,
    metadata: {
      power: 10,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Crisp canopy fruit (+2 HP, +35% Stamina).',
      rarity: 'common',
      weight: 0.35,
      properties: { harvestSource: 'Climbed Fruit Trees', freshness: 'Tree-Picked' },
    },
  },
  {
    id: 'forest_herbs',
    name: 'Fragrant Forest Herbs',
    category: 'consumable',
    colorHex: '#22C55E',
    icon: 'leaf',
    description: 'Soothing green herbs (+1 HP, +35 Magic). Mix with Berries or Mushrooms for healing brews.',
    lore: 'Aromatic woodland ferns and silverleaf prized by island apothecaries.',
    magicEffect: 'Recharges arcane spirit (+35 Magic) and mixes into potions.',
    meshKind: 'herbs',
    healAmount: 1,
    magicAmount: 35,
    metadata: {
      power: 8,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Recharges arcane spirit (+35 Magic) and binds herbal tonics.',
      rarity: 'common',
      weight: 0.2,
      properties: { botanical: 'Silverleaf & Fern', reagent: 'Mana Catalyst' },
    },
  },
  {
    id: 'wild_mushroom',
    name: 'Woodland Cap Mushroom',
    category: 'consumable',
    colorHex: '#D97706',
    icon: 'sprout',
    description: 'Earthy forest mushroom (+1 HP, +20 Stamina, +15 Magic). Mix with Herbs for Savory Stew!',
    lore: 'Nutty amber-capped fungus found beneath mossy oaks and pines.',
    magicEffect: 'Mild forest mana infusion; amplifies herbal stews and elixirs.',
    meshKind: 'mushroom',
    healAmount: 1,
    staminaAmount: 20,
    magicAmount: 15,
    metadata: {
      power: 9,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Mild forest mana infusion; amplifies herbal stews and elixirs.',
      rarity: 'uncommon',
      weight: 0.3,
      properties: { mycology: 'Amber Woodland Cap', culinary: 'SavoryUmami' },
    },
  },
  {
    id: 'mushroom_stew',
    name: 'Hearty Mushroom Stew',
    category: 'consumable',
    colorHex: '#EA580C',
    icon: 'utensils',
    description: 'Warm woodland potage brewed from Wild Mushrooms & Herbs (+4 HP, +65 Stamina, +30 Magic).',
    lore: 'Simmered wild caps steeped with fragrant forest greens.',
    magicEffect: 'Sustained warmth and balanced body-spirit restoration.',
    meshKind: 'potion',
    healAmount: 4,
    staminaAmount: 65,
    magicAmount: 30,
    metadata: {
      power: 22,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Sustained hearth warmth (+4 HP, +65 Stamina, +30 Magic).',
      rarity: 'rare',
      weight: 0.8,
      craftable: true,
      properties: { brewType: 'Hearth Potage', potency: 'High' },
    },
  },
  {
    id: 'healing_tonic',
    name: 'Woodland Healing Tonic',
    category: 'consumable',
    colorHex: '#F43F5E',
    icon: 'flask',
    description: 'Rich crimson brew that restores +4 Health and +35 Stamina.',
    lore: 'Distilled woodland berry nectar infused with sweet meadow herbs.',
    magicEffect: 'Instant restorative draft for active exploration.',
    meshKind: 'potion',
    healAmount: 4,
    staminaAmount: 35,
    metadata: {
      power: 20,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Instant restorative draft (+4 HP, +35% Stamina).',
      rarity: 'uncommon',
      weight: 0.45,
      craftable: true,
      properties: { brewType: 'Alchemical Elixir', vessel: 'Corked Vial' },
    },
  },
  {
    id: 'roasted_fish',
    name: 'Campfire Grilled Trout',
    category: 'consumable',
    colorHex: '#F59E0B',
    icon: 'utensils',
    description: 'Savory hearth-cooked trout (+5 Health, +75 Stamina).',
    meshKind: 'fish',
    healAmount: 5,
    staminaAmount: 75,
    metadata: {
      power: 24,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Deep trail vitality meal (+5 HP, +75% Stamina).',
      rarity: 'uncommon',
      weight: 0.65,
      craftable: true,
      properties: { preparation: 'Hearth Seared', servings: 1 },
    },
  },
  {
    id: 'bacon_plate',
    name: 'Plate of Bacon',
    category: 'consumable',
    colorHex: '#DC4C3E',
    icon: 'utensils',
    description: 'Crispy sizzling strips of smoked bacon served on a rustic ceramic plate (+3 Health, +55 Stamina).',
    lore: 'Golden-crisped farmhouse bacon fresh from the village pasture.',
    magicEffect: 'Restores +3 Health and +55% Stamina with savory warmth.',
    meshKind: 'baconPlate',
    healAmount: 3,
    staminaAmount: 55,
    metadata: {
      power: 18,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Savory breakfast vitality (+3 HP, +55% Stamina).',
      rarity: 'common',
      weight: 0.55,
      properties: { preparation: 'Crispy Smoked', dish: 'Farmhouse Plate' },
    },
  },
  {
    id: 'cheeseburger',
    name: 'Cheeseburger',
    category: 'consumable',
    colorHex: '#D97706',
    icon: 'utensils',
    description: 'Juicy seared beef patty stacked with melted cheddar, crisp lettuce, and tomato on a sesame bun (+5 Health, +85 Stamina).',
    lore: 'A legendary towering tavern cheeseburger that smells irresistible.',
    magicEffect: 'Restores +5 Health and +85% Stamina instantly.',
    meshKind: 'cheeseburger',
    healAmount: 5,
    staminaAmount: 85,
    metadata: {
      power: 26,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Hearty feast restoration (+5 HP, +85% Stamina).',
      rarity: 'uncommon',
      weight: 0.75,
      properties: { preparation: 'Flame Seared', cheese: 'Melted Cheddar' },
    },
  },
  {
    id: 'farm_eggs',
    name: 'Fresh Farm Egg',
    category: 'consumable',
    colorHex: '#FDE68A',
    icon: 'utensils',
    description: 'Plump farm-fresh speckled egg gathered straight from the pasture (+2 Health, +35 Stamina).',
    lore: 'Warm free-range hen egg with a creamy speckled shell.',
    magicEffect: 'Restores +2 Health and +35% Stamina.',
    meshKind: 'eggs',
    healAmount: 2,
    staminaAmount: 35,
    metadata: {
      power: 11,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Wholesome pasture snack (+2 HP, +35% Stamina).',
      rarity: 'common',
      weight: 0.2,
      properties: { harvestSource: 'Village Chickens', freshness: 'Farm-Fresh' },
    },
  },
  {
    id: 'moss_elixir',
    name: 'Glowing Moss Brew',
    category: 'consumable',
    colorHex: '#10B981',
    icon: 'sparkles',
    description: 'Luminous cavern tonic (+2 Health, full Stamina & +65 Magic).',
    lore: 'Bioluminescent cave spores steeped in berry essence.',
    magicEffect: 'Surges spell energy (+65 Magic) and refreshes full endurance.',
    meshKind: 'potion',
    healAmount: 2,
    staminaAmount: 100,
    magicAmount: 65,
    metadata: {
      power: 28,
      durability: 1,
      maxDurability: 1,
      magic_effect: 'Surges spell energy (+65 Magic) and restores full endurance.',
      rarity: 'rare',
      weight: 0.4,
      craftable: true,
      properties: { element: 'Bioluminescent Mana', glow: 'Emerald' },
    },
  },
  {
    id: 'river_stone',
    name: 'Smooth River Stone',
    category: 'resource',
    colorHex: '#64748B',
    icon: 'gem',
    description: 'Dense river cobble. Craft with Wood Log for a Timber Club, or whet blades.',
    lore: 'Water-polished basalt ideal for toolheads, cairns, and whetstones.',
    meshKind: 'stone',
    metadata: {
      power: 5,
      durability: 60,
      maxDurability: 60,
      magic_effect: 'Shapes durable toolheads and sharpens dulled metal edges.',
      rarity: 'common',
      weight: 2.2,
      properties: { mineral: 'River Basalt', grain: 'Fine Whetstone' },
    },
  },
  {
    id: 'cave_moss',
    name: 'Glowing Cave Moss',
    category: 'resource',
    colorHex: '#34D399',
    icon: 'sprout',
    description: 'Damp glowing moss from the Mountain Cave. Craft into Moss Brew or Amulets.',
    lore: 'Phosphorescent lichen humming with subterranean vitality.',
    magicEffect: 'Key catalyst for magical brews and enchanted talismans.',
    meshKind: 'moss',
    metadata: {
      power: 14,
      durability: 25,
      maxDurability: 25,
      magic_effect: 'Luminescent arcane reagent for elixirs and runic charms.',
      rarity: 'uncommon',
      weight: 0.35,
      properties: { biomeOrigin: 'Mountain Cave', luminescence: 'Active' },
    },
  },
  {
    id: 'ancient_bone',
    name: 'Beast Bone Trophy',
    category: 'resource',
    colorHex: '#E7E5E4',
    icon: 'bone',
    description: 'Weathered relic from the Mountain Cave. Craft with Cave Moss for a Beast Amulet.',
    meshKind: 'bone',
    metadata: {
      power: 16,
      durability: 85,
      maxDurability: 85,
      magic_effect: 'Holds carved runic grooves that channel battle strength.',
      rarity: 'rare',
      weight: 1.4,
      properties: { relicOrigin: 'Cavern Beast', carving: 'Runic Ready' },
    },
  },
  {
    id: 'ranger_hat',
    name: 'Forester Wide Hat',
    category: 'wearable',
    colorHex: '#B45309',
    icon: 'crown',
    description: 'Sturdy woodland explorer hat (+12% movement speed when worn).',
    lore: 'Waxed felt trail hat trimmed with a hawk feather.',
    meshKind: 'hat',
    wearSlot: 'head',
    wearColorHex: '#9A5B2F',
    speedBonus: 0.12,
    defenseBonus: 1,
    metadata: {
      power: 9,
      durability: 110,
      maxDurability: 110,
      magic_effect: 'Feather-light stride grants +12% travel agility and +1 DEF.',
      rarity: 'uncommon',
      weight: 0.6,
      repairable: true,
      properties: { slot: 'Headgear', weatherproof: true },
    },
  },
  {
    id: 'leaf_cloak',
    name: 'Woodland Cloak',
    category: 'wearable',
    colorHex: '#15803D',
    icon: 'shirt',
    description: 'Woven emerald ranger cape (+2 Max Health & +2 DEF when worn).',
    lore: 'Weatherproof moss-dyed mantle worn by forest wardens.',
    magicEffect: 'Bolsters vitality (+2 Max HP) against harsh weather and blows.',
    meshKind: 'cloak',
    wearSlot: 'body',
    wearColorHex: '#256F3E',
    maxHealthBonus: 2,
    defenseBonus: 2,
    metadata: {
      power: 15,
      durability: 130,
      maxDurability: 130,
      magic_effect: 'Bolsters vitality (+2 Max HP, +2 DEF) in dense forest.',
      rarity: 'rare',
      weight: 1.5,
      craftable: true,
      repairable: true,
      properties: { slot: 'Body Mantle', weave: 'Enchanted Leafcloth' },
    },
  },
  {
    id: 'bone_amulet',
    name: 'Cave Beast Amulet',
    category: 'wearable',
    colorHex: '#2DD4BF',
    icon: 'shield',
    description: 'Carved bone & glowing moss talisman (+1 Attack Power when worn).',
    lore: 'Inscribed with ancient cavern runes that sharpen every strike.',
    magicEffect: '+1 Attack Power & +1 Defense aura while worn.',
    meshKind: 'amulet',
    wearSlot: 'accessory',
    wearColorHex: '#2DD4BF',
    attackBonus: 1,
    defenseBonus: 1,
    metadata: {
      power: 19,
      durability: 150,
      maxDurability: 150,
      magic_effect: 'Channels cavern rune force (+1 Attack Power, +1 Defense).',
      rarity: 'epic',
      weight: 0.4,
      craftable: true,
      repairable: true,
      properties: { slot: 'Talisman', resonance: 'Subterranean Rune' },
    },
  },
  {
    id: 'golden_crown',
    name: 'Sunlit Crown',
    category: 'wearable',
    colorHex: '#FACC15',
    icon: 'crown',
    description: 'Gleaming faceted crown (+2 Max Health & +15% speed when worn).',
    lore: 'Ceremonial laurel awarded to heroes of the Lantern Tavern.',
    magicEffect: '+2 Max HP, +2 Defense, and +15% sunlit swiftness.',
    meshKind: 'hat',
    wearSlot: 'head',
    wearColorHex: '#FACC15',
    maxHealthBonus: 2,
    speedBonus: 0.15,
    defenseBonus: 2,
    metadata: {
      power: 26,
      durability: 200,
      maxDurability: 200,
      magic_effect: '+2 Max HP, +2 DEF, and +15% sunlit swiftness.',
      rarity: 'legendary',
      weight: 1.0,
      repairable: true,
      properties: { slot: 'Royal Crown', blessing: 'Lantern Festival' },
    },
  },
  {
    id: 'oak_shield',
    name: 'Woodland Oak Shield',
    category: 'wearable',
    colorHex: '#B47634',
    icon: 'shield',
    description:
      'Sturdy iron-rimmed oak shield carried in your off-hand alongside a 1-handed weapon. Press Use (E / Alt) when attacked to raise your shield and absorb incoming blows.',
    lore: 'Seasoned heartwood plank braced with riveted brass bands and a central iron boss.',
    magicEffect: 'Reduces blocked incoming damage by 65% and prevents knockdown stun while guarding.',
    meshKind: 'shield',
    wearSlot: 'offhand',
    wearColorHex: '#B47634',
    defenseBonus: 1,
    blockReduction: 0.65,
    metadata: {
      power: 14,
      durability: 120,
      maxDurability: 120,
      magic_effect: 'Raise with Use (E) to block 65% of incoming strike damage and brace against knockdowns.',
      rarity: 'common',
      weight: 2.8,
      craftable: true,
      repairable: true,
      properties: { slot: 'Off-Hand Shield', blockReduce: '65%', pairsWith: '1-Handed Weapons' },
    },
  },
  {
    id: 'iron_kite_shield',
    name: 'Iron Kite Shield',
    category: 'wearable',
    colorHex: '#94A3B8',
    icon: 'shield',
    description:
      'Reinforced steel kite shield for boss battles. Press Use (E / Alt) to raise it in front of you and blunt ferocious elemental and claw attacks.',
    lore: 'Tempered dragon-warding iron shield crested with an ember sigil.',
    magicEffect: 'Reduces blocked incoming damage by 80% and halves elemental burn/shock/freeze buildup.',
    meshKind: 'shield',
    wearSlot: 'offhand',
    wearColorHex: '#94A3B8',
    defenseBonus: 2,
    blockReduction: 0.8,
    metadata: {
      power: 22,
      durability: 180,
      maxDurability: 180,
      magic_effect: 'Raise with Use (E) to absorb 80% of strike damage and halve elemental status duration.',
      rarity: 'rare',
      weight: 4.0,
      craftable: true,
      repairable: true,
      properties: { slot: 'Off-Hand Shield', blockReduce: '80%', pairsWith: '1-Handed Weapons' },
    },
  },
];

export interface ResolvedItemMetadata {
  power: number;
  durability: number;
  maxDurability: number;
  magic_effect: string;
  rarity: ItemRarity;
  weight: number;
  craftable: boolean;
  repairable: boolean;
  properties: Record<string, string | number | boolean>;
}

export function resolveItemMetadata(
  item: InventoryItemDef,
  stack?: InventoryStack | null
): ResolvedItemMetadata {
  const m = item.metadata ?? {};
  const defaultPower =
    item.category === 'weapon' || item.category === 'tool'
      ? (1 + (item.attackBonus ?? 0)) * 6
      : item.category === 'wearable'
      ? (item.defenseBonus ?? 0) * 5 + (item.maxHealthBonus ?? 0) * 4 + (item.attackBonus ?? 0) * 6
      : item.category === 'consumable'
      ? (item.healAmount ?? 0) * 4 + Math.round((item.staminaAmount ?? 0) / 10) + Math.round((item.magicAmount ?? 0) / 5)
      : 5;

  const defaultMaxDurability =
    item.category === 'weapon' || item.category === 'tool'
      ? 100
      : item.category === 'wearable'
      ? 120
      : item.category === 'resource' || item.category === 'material'
      ? 50
      : 1;

  const maxDurability = Math.max(1, m.maxDurability ?? stack?.maxDurability ?? defaultMaxDurability);
  const rawDurability = stack?.durability ?? m.durability ?? maxDurability;
  const durability = Math.max(0, Math.min(maxDurability, rawDurability));

  const inferredRarity: ItemRarity =
    m.rarity ??
    ((item.attackBonus ?? 0) >= 2 || (item.healAmount ?? 0) >= 4 || (item.maxHealthBonus ?? 0) >= 2
      ? 'rare'
      : (item.magicAmount ?? 0) > 20 || (item.defenseBonus ?? 0) >= 1
      ? 'uncommon'
      : 'common');

  const magic_effect =
    (m.magic_effect ?? item.magicEffect ?? '').trim() ||
    (item.healAmount || item.magicAmount || item.staminaAmount
      ? [
          item.healAmount ? `+${item.healAmount} Health` : '',
          item.staminaAmount ? `+${item.staminaAmount}% Stamina` : '',
          item.magicAmount ? `+${item.magicAmount} Magic` : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : item.category === 'resource' || item.category === 'material'
      ? 'Refineable at a Crafting Bench into tools, brews, or gear.'
      : 'Standard field-ready equipment.');

  const dynamicProps: Record<string, string | number | boolean> = {
    category: item.category,
    ...(item.toolKind ? { toolAction: item.toolKind } : {}),
    ...(item.wearSlot ? { wearSlot: item.wearSlot } : {}),
    ...(item.weaponRange ? { reach: `${item.weaponRange.toFixed(1)}m` } : {}),
    ...(item.attackBonus ? { attackBonus: `+${item.attackBonus}` } : {}),
    ...(item.defenseBonus ? { defenseBonus: `+${item.defenseBonus}` } : {}),
    ...(item.healAmount ? { healAmount: `+${item.healAmount} HP` } : {}),
    ...(item.magicAmount ? { magicRestore: `+${item.magicAmount} MP` } : {}),
    ...(m.properties ?? {}),
  };

  return {
    power: m.power ?? Math.max(1, defaultPower),
    durability,
    maxDurability,
    magic_effect,
    rarity: inferredRarity,
    weight: m.weight ?? (item.category === 'weapon' ? 2.5 : item.category === 'wearable' ? 1.0 : 0.4),
    craftable: Boolean(m.craftable),
    repairable: m.repairable ?? (item.category === 'weapon' || item.category === 'tool' || item.category === 'wearable'),
    properties: dynamicProps,
  };
}

export const DefaultCraftingRecipes: CraftingRecipe[] = [
  {
    id: 'recipe_tonic',
    title: 'Woodland Healing Tonic',
    ingredientA: 'wild_berries',
    ingredientB: 'forest_herbs',
    resultItemId: 'healing_tonic',
    resultQty: 1,
    category: 'alchemy',
  },
  {
    id: 'recipe_mushroom_stew',
    title: 'Hearty Mushroom Stew',
    ingredientA: 'wild_mushroom',
    ingredientB: 'forest_herbs',
    resultItemId: 'mushroom_stew',
    resultQty: 1,
    category: 'consumable',
  },
  {
    id: 'recipe_mushroom_tonic',
    title: 'Wild Berry Mushroom Brew',
    ingredientA: 'wild_mushroom',
    ingredientB: 'wild_berries',
    resultItemId: 'healing_tonic',
    resultQty: 1,
    category: 'alchemy',
  },
  {
    id: 'recipe_grilled_fish',
    title: 'Campfire Grilled Trout',
    ingredientA: 'raw_fish',
    ingredientB: 'wood_log',
    resultItemId: 'roasted_fish',
    resultQty: 1,
    category: 'consumable',
  },
  {
    id: 'recipe_torch',
    title: 'Pine Torch',
    ingredientA: 'wood_log',
    ingredientB: 'wood_log',
    resultItemId: 'campfire_torch',
    resultQty: 1,
    category: 'tool',
  },
  {
    id: 'recipe_club',
    title: 'Heavy Timber Club',
    ingredientA: 'wood_log',
    ingredientB: 'river_stone',
    resultItemId: 'timber_club',
    resultQty: 1,
    category: 'weapon',
  },
  {
    id: 'recipe_moss_brew',
    title: 'Glowing Moss Brew',
    ingredientA: 'cave_moss',
    ingredientB: 'wild_berries',
    resultItemId: 'moss_elixir',
    resultQty: 1,
    category: 'alchemy',
  },
  {
    id: 'recipe_amulet',
    title: 'Cave Beast Amulet',
    ingredientA: 'ancient_bone',
    ingredientB: 'cave_moss',
    resultItemId: 'bone_amulet',
    resultQty: 1,
    category: 'wearable',
  },
  {
    id: 'recipe_cloak',
    title: 'Woodland Cloak',
    ingredientA: 'forest_herbs',
    ingredientB: 'cave_moss',
    resultItemId: 'leaf_cloak',
    resultQty: 1,
    category: 'wearable',
  },
  {
    id: 'recipe_oak_shield',
    title: 'Woodland Oak Shield',
    ingredientA: 'wood_log',
    ingredientB: 'ancient_bone',
    resultItemId: 'oak_shield',
    resultQty: 1,
    category: 'wearable',
  },
  {
    id: 'recipe_kite_shield',
    title: 'Iron Kite Shield',
    ingredientA: 'oak_shield',
    ingredientB: 'river_stone',
    resultItemId: 'iron_kite_shield',
    resultQty: 1,
    category: 'wearable',
  },
  {
    id: 'recipe_hunting_bow',
    title: "Ranger's Hunting Bow",
    ingredientA: 'wood_log',
    ingredientB: 'forest_herbs',
    resultItemId: 'hunting_bow',
    resultQty: 1,
    category: 'weapon',
  },
  {
    id: 'recipe_iron_shovel',
    title: 'Iron Trail Shovel',
    ingredientA: 'river_stone',
    ingredientB: 'wood_log',
    resultItemId: 'iron_shovel',
    resultQty: 1,
    category: 'tool',
  },
  {
    id: 'recipe_garden_rake',
    title: 'Woodland Leaf Rake',
    ingredientA: 'wood_log',
    ingredientB: 'wild_berries',
    resultItemId: 'garden_rake',
    resultQty: 1,
    category: 'tool',
  },
  {
    id: 'recipe_copper_watering_can',
    title: 'Copper Watering Can',
    ingredientA: 'river_stone',
    ingredientB: 'cave_moss',
    resultItemId: 'copper_watering_can',
    resultQty: 1,
    category: 'tool',
  },
];

export const DefaultInventoryCategories: InventoryCategoryConfig[] = [
  {
    id: 'all',
    label: 'All Items',
    matchCategories: ['tool', 'weapon', 'consumable', 'wearable', 'resource', 'material'],
    statProfile: 'auto',
  },
  {
    id: 'hold',
    label: 'Weapons & Tools',
    matchCategories: ['weapon', 'tool'],
    statProfile: 'weapon',
    statLabels: { primary: 'Damage', secondary: 'Reach', tertiary: 'Role' },
  },
  {
    id: 'wear',
    label: 'Apparel & Gear',
    matchCategories: ['wearable'],
    statProfile: 'apparel',
    statLabels: { primary: 'Defense', secondary: 'Vitality', tertiary: 'Agility' },
  },
  {
    id: 'consume',
    label: 'Plants & Potions',
    matchCategories: ['consumable'],
    statProfile: 'consumable',
    statLabels: { primary: 'Heal', secondary: 'Stamina', tertiary: 'Magic' },
  },
  {
    id: 'material',
    label: 'Resources & Relics',
    matchCategories: ['resource', 'material'],
    statProfile: 'material',
    statLabels: { primary: 'Craft Use', secondary: 'Magic', tertiary: 'Origin' },
  },
];

export const DefaultWorldCollectibles: WorldCollectibleRule[] = [
  {
    scatterKind: 'mushroom',
    label: 'Forest Mushrooms',
    enabled: true,
    itemId: 'wild_mushroom',
    qty: 1,
    collectMethod: 'interact',
  },
  {
    scatterKind: 'berryBush',
    label: 'Wild Berry Bushes',
    enabled: true,
    itemId: 'wild_berries',
    qty: 2,
    collectMethod: 'interact',
  },
  {
    scatterKind: 'fern',
    label: 'Woodland Ferns',
    enabled: true,
    itemId: 'forest_herbs',
    qty: 1,
    collectMethod: 'interact',
  },
  {
    scatterKind: 'broadleaf',
    label: 'Broadleaf Herbs',
    enabled: true,
    itemId: 'forest_herbs',
    qty: 1,
    collectMethod: 'interact',
  },
  {
    scatterKind: 'flower',
    label: 'Wildflowers',
    enabled: true,
    itemId: 'forest_herbs',
    qty: 1,
    collectMethod: 'interact',
  },
  {
    scatterKind: 'rock',
    label: 'River & Trail Stones',
    enabled: true,
    itemId: 'river_stone',
    qty: 1,
    collectMethod: 'interact',
  },
];

export function createDefaultInventoryConfig(): GameInventoryConfig {
  return {
    panelTitle: "{heroName}'s Pack & Workbench",
    panelSubtitle: 'Inspect gear, study plants & magic properties, or mix items together',
    toggleKey: 'Tab',
    allowMixWorkbench: true,
    mixTitle: 'Mixing Workbench',
    mixButtonLabel: 'Mix Items',
    categories: DefaultInventoryCategories.map((c) => ({
      ...c,
      matchCategories: [...c.matchCategories],
      statLabels: c.statLabels ? { ...c.statLabels } : undefined,
    })),
    worldCollectibles: DefaultWorldCollectibles.map((r) => ({ ...r })),
  };
}

export function resolveGameInventoryConfig(
  project: GameProject | null | undefined
): GameInventoryConfig {
  const def = createDefaultInventoryConfig();
  const raw = project?.inventoryConfig;
  if (!raw) return def;
  const worldMap = new Map<string, WorldCollectibleRule>();
  for (const r of def.worldCollectibles) worldMap.set(r.scatterKind, r);
  for (const r of raw.worldCollectibles ?? []) worldMap.set(r.scatterKind, r);
  return {
    panelTitle: raw.panelTitle?.trim() ? raw.panelTitle : def.panelTitle,
    panelSubtitle: raw.panelSubtitle?.trim() ? raw.panelSubtitle : def.panelSubtitle,
    toggleKey: raw.toggleKey || def.toggleKey,
    allowMixWorkbench: raw.allowMixWorkbench ?? def.allowMixWorkbench,
    mixTitle: raw.mixTitle?.trim() ? raw.mixTitle : def.mixTitle,
    mixButtonLabel: raw.mixButtonLabel?.trim() ? raw.mixButtonLabel : def.mixButtonLabel,
    categories:
      raw.categories && raw.categories.length > 0
        ? raw.categories
        : def.categories,
    worldCollectibles: Array.from(worldMap.values()),
  };
}

export function formatKeyCodeLabel(code: string): string {
  if (!code) return 'Tab';
  if (code === 'Tab') return 'Tab';
  if (code === 'Backquote') return '`';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export function getProjectInventoryItems(project: GameProject | null | undefined): InventoryItemDef[] {
  const custom = project?.inventoryItems ?? [];
  if (custom.length === 0) return DefaultInventoryItems;
  const map = new Map<string, InventoryItemDef>();
  for (const d of DefaultInventoryItems) map.set(d.id, d);
  for (const c of custom) map.set(c.id, c);
  return Array.from(map.values());
}

export function getProjectCraftingRecipes(project: GameProject | null | undefined): CraftingRecipe[] {
  const custom = project?.craftingRecipes ?? [];
  if (custom.length === 0) return DefaultCraftingRecipes;
  const map = new Map<string, CraftingRecipe>();
  for (const d of DefaultCraftingRecipes) map.set(d.id, d);
  for (const c of custom) map.set(c.id, c);
  return Array.from(map.values());
}

export function findCraftingRecipe(
  recipes: CraftingRecipe[],
  idA: string,
  idB: string
): CraftingRecipe | null {
  return (
    recipes.find(
      (r) =>
        (r.ingredientA === idA && r.ingredientB === idB) ||
        (r.ingredientA === idB && r.ingredientB === idA)
    ) ?? null
  );
}

export function createStarterOpenWorldPickups(): LevelEntity[] {
  const riverBankPt = IslandTerrain.worldToBoard(RiverCrossing.x - 7.5, RiverCrossing.z + 9.5);
  const [caveMossX, caveMossZ] = fromMountainCaveLocal(-1.8, -4.6);
  const caveMossPt = IslandTerrain.worldToBoard(caveMossX, caveMossZ);
  const [caveBoneX, caveBoneZ] = fromMountainCaveLocal(-19.5, -72.5);
  const caveBonePt = IslandTerrain.worldToBoard(caveBoneX, caveBoneZ);

  return [
    createEntity('prop', 'Crafting Bench', 0.172, 0.77, {
      propPreset: 'craftingBench',
      rotation: 20,
    }),
    createEntity('pickup', "Woodcutter's Axe", 0.16, 0.768, {
      pickupable: true,
      pickupItemId: 'wood_axe',
      pickupQty: 1,
      loot: "Woodcutter's Axe",
    }),
    createEntity('pickup', 'Bamboo Fishing Pole', 0.132, 0.762, {
      pickupable: true,
      pickupItemId: 'fishing_pole',
      pickupQty: 1,
      loot: 'Bamboo Fishing Pole',
    }),
    createEntity('pickup', 'Riverbank Fishing Pole', riverBankPt.x, riverBankPt.y, {
      pickupable: true,
      pickupItemId: 'fishing_pole',
      pickupQty: 1,
      loot: 'Bamboo Fishing Pole',
    }),
    createEntity('pickup', 'Wild Forest Berries', 0.178, 0.785, {
      pickupable: true,
      pickupItemId: 'wild_berries',
      pickupQty: 2,
      loot: 'Wild Forest Berries',
    }),
    createEntity('pickup', 'Fragrant Forest Herbs', 0.195, 0.755, {
      pickupable: true,
      pickupItemId: 'forest_herbs',
      pickupQty: 2,
      loot: 'Fragrant Forest Herbs',
    }),
    createEntity('pickup', 'Forester Wide Hat', 0.155, 0.728, {
      pickupable: true,
      pickupItemId: 'ranger_hat',
      pickupQty: 1,
      loot: 'Forester Wide Hat',
    }),
    createEntity('pickup', 'Glowing Cave Moss', caveMossPt.x, caveMossPt.y, {
      pickupable: true,
      pickupItemId: 'cave_moss',
      pickupQty: 2,
      loot: 'Glowing Cave Moss',
      spawnInCave: true,
    }),
    createEntity('pickup', 'Beast Bone Trophy', caveBonePt.x, caveBonePt.y, {
      pickupable: true,
      pickupItemId: 'ancient_bone',
      pickupQty: 1,
      loot: 'Beast Bone Trophy',
      spawnInCave: true,
    }),
    createEntity('pickup', "Ranger's Hunting Bow", 0.145, 0.748, {
      pickupable: true,
      pickupItemId: 'hunting_bow',
      pickupQty: 1,
      loot: "Ranger's Hunting Bow",
    }),
    createEntity('pickup', 'Iron Trail Shovel', 0.184, 0.764, {
      pickupable: true,
      pickupItemId: 'iron_shovel',
      pickupQty: 1,
      loot: 'Iron Trail Shovel',
    }),
    createEntity('pickup', 'Copper Watering Can', 0.165, 0.788, {
      pickupable: true,
      pickupItemId: 'copper_watering_can',
      pickupQty: 1,
      loot: 'Copper Watering Can',
    }),
  ];
}

