import React from 'react';
import type { FxLibraryTemplate } from '../../data/fxEffectLibrary';

export interface WorldBuilderTooltipState {
  title: string;
  description: string;
  tip?: string;
  accentHex?: string;
  secondaryHex?: string;
  artId?: string;
  fxTemplate?: FxLibraryTemplate;
  anchorRect: {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
  };
  placement: 'right' | 'left' | 'bottom';
}

export interface ToolRichCopy {
  description: string;
  tip: string;
}

const TOOL_RICH_COPY: Record<string, ToolRichCopy> = {
  // Terrain Sculpt
  raiseGround: {
    description: 'Pull tall mountains, secret lookout hills, and rolling ridges straight up from the earth.',
    tip: 'Hold & drag Left-Click to grow higher · Try different Falloff shapes on the right!',
  },
  lowerGround: {
    description: 'Carve deep valleys, winding canyons, and sunken hollows for hidden lakes or camps.',
    tip: 'Hold Left-Click to dig deeper · Dip below sea level to discover water!',
  },
  smoothGround: {
    description: 'Gently melt away bumpy or jagged cliffs into silky, walkable hills and meadow slopes.',
    tip: 'Brush lightly over steep edges so your hero can climb with ease.',
  },
  flattenGround: {
    description: 'Level bumpy land into a crisp flat terrace—perfect for villages, castles, and bridges.',
    tip: 'Click at the height you want, then drag outward to expand your flat platform.',
  },
  plateauCliff: {
    description: 'Lift dramatic flat-topped mesas with bold, steep cliff walls overlooking the island.',
    tip: 'Drag across a broad circle to sculpt an epic sky-high fort tabletop.',
  },
  proceduralRidge: {
    description: 'Stamp a sweeping serrated alpine mountain crest with rugged natural peaks.',
    tip: 'Click or slowly drag to chain together a whole mountain range!',
  },
  proceduralMesa: {
    description: 'Raise a layered rock plateau with natural carved strata steps along its cliffs.',
    tip: 'Great for desert canyons, lookout ruins, and layered highland vistas.',
  },
  proceduralCrag: {
    description: 'Sculpt a sharp, jagged granite cliff spur bursting dramatically out of a slope.',
    tip: 'Combine with Granite Rock paint or Auto-Weather Cliffs for instant alpine drama.',
  },
  hydraulicErosion: {
    description: 'Wash realistic rainwater gullies and natural weathering channels down your mountain flanks.',
    tip: 'Brush down tall peaks to make them look ancient and hand-sculpted by nature.',
  },

  // Terrain Surface & Roads
  paintGrass: {
    description: 'Erase painted roads, dirt, cobble, sand, snow, or rock straight back to natural meadow grass.',
    tip: 'Hold Left-Click & sweep over painted paths or stone to cleanly restore the green hillside.',
  },
  paintRoad: {
    description: 'Lay down a smooth, graded adventure trail that winds naturally across meadows and hills.',
    tip: 'Connect cottages, bridges, and mountain passes into an explorable road network.',
  },
  paintDirt: {
    description: 'Brush warm packed woodland earth for footpaths, camp clearings, and garden beds.',
    tip: 'Blend lightly along road edges and under big trees for natural realism.',
  },
  paintClumpyDirt: {
    description: 'Paint rich, dark forest loam soil full of deep organic earth texture.',
    tip: 'Looks amazing around roots, farm plots, and damp shadowy valleys.',
  },
  paintCobble: {
    description: 'Pave worn village stonework for town squares, castle courtyards, and bridge approaches.',
    tip: 'Use a smaller brush radius for tidy pathways right up to cottage doors.',
  },
  paintSand: {
    description: 'Brush soft sunlit beach sand along lakeshores, riverbanks, and sunny coves.',
    tip: 'Paint around water edges and add Shore Pebbles for cozy hidden beaches.',
  },
  paintRock: {
    description: 'Expose rugged grey granite stone along cliffs, peaks, and rocky highland trails.',
    tip: 'Great for adding dramatic rock bands onto newly raised mountains.',
  },
  paintSnow: {
    description: 'Blanket high mountain summits and secret ridges in crisp, sparkling alpine powder.',
    tip: 'Feather lightly around mountain tops so snow blends into rocky ledges.',
  },
  paintMoss: {
    description: 'Spread velvety emerald moss across shady glades, ruins, and misty swamp banks.',
    tip: 'Pair with Woodland Ferns and Forest Mushrooms for an enchanted forest floor.',
  },
  paintLeaves: {
    description: 'Scatter warm golden and copper autumn leaf litter beneath woodland canopies.',
    tip: 'Brush gentle pools of leaves around birch and oak groves.',
  },
  weatherMud: {
    description: 'Glaze shorelines, trails, and swamp edges with slick dark river mud.',
    tip: 'Perfect around Murky Swamp Mires and rainy riverbank slopes.',
  },
  weatherCracks: {
    description: 'Etch weathered geological strata fractures into sheer rock cliffs and mesas.',
    tip: 'Sweep horizontally across cliff faces to give mountains deep natural texture.',
  },

  // Caves
  carveCave: {
    description: 'Bore a real walkable underground cavern tunnel straight into any mountain or hillside!',
    tip: 'Click & drag into a slope · Green = entrance · Amber = thin roof · Cyan = deep cavern.',
  },
  cavePaintMoss: {
    description: 'Coat damp cavern arches and rocky tunnel walls in lush emerald cave moss.',
    tip: 'Toggle Cave X-Ray on the right if you want to peek inside the mountain.',
  },
  cavePaintPuddles: {
    description: 'Brush shimmering underground spring pools across the cavern floor.',
    tip: 'Pair with Ceiling Drips and Cave Crystals for a glowing subterranean grotto.',
  },
  cavePaintGrass: {
    description: 'Grow sunlit cavern ferns and soft grotto greenery near cave mouths and springs.',
    tip: 'Looks magical where daylight spills into a tunnel opening.',
  },
  cavePaintStalactites: {
    description: 'Grow dramatic limestone spires hanging from cave ceilings and rising from the floor.',
    tip: 'Brush through deep tunnels to turn empty rock into a majestic limestone vault.',
  },
  cavePaintCrystals: {
    description: 'Grow glowing teal-and-cyan mineral crystal veins that light up dark caverns.',
    tip: 'Combine with Wall Torches for warm-and-cool adventure cave lighting!',
  },
  cavePlaceDrips: {
    description: 'Add sparkling animated water droplets falling from the cavern roof.',
    tip: 'Place above Spring Puddles to bring your hidden cave to life.',
  },
  cavePlaceBats: {
    description: 'Add a colony of roosting cavern bats tucked into high shadowy arches.',
    tip: 'Walk your hero inside the cave to explore your spooky new hideout!',
  },
  cavePlaceTorch: {
    description: 'Mount a warm flickering adventure torch along cave walls to guide explorers.',
    tip: 'Line your tunnel path with torches so every secret chamber glows invitingly.',
  },

  // Geological Elements
  largeBoulder: {
    description: 'Drop a colossal truck-sized granite landmark boulder right onto the landscape.',
    tip: 'Drag onto the world or click to stamp · Press Q / E to rotate before placing!',
  },
  boulder: {
    description: 'Place weathered mossy boulders to anchor cliffs, hillsides, and river rapids.',
    tip: 'Cluster two or three boulders at different scales for natural rock outcrops.',
  },
  rock: {
    description: 'Scatter rugged trailside field stones along roads, cottages, and tree bases.',
    tip: 'Switch to Brush Paint to sprinkle natural stone clusters effortlessly.',
  },
  pebble: {
    description: 'Sprinkle fine riverbed cobbles and smooth shore pebbles near beaches and trails.',
    tip: 'Paint gently along riverbanks and lakeshores for crisp shoreline detail.',
  },
  stalagmite: {
    description: 'Place towering limestone spire pillars inside caves or along jagged crags.',
    tip: 'Drag directly onto the 3D ground or use Single Stamp for hero placement.',
  },
  crystal: {
    description: 'Place a luminous glowing crystal cluster that shimmers like hidden treasure.',
    tip: 'Hide glowing crystals in caves, mountain peaks, or secret forest shrines!',
  },
  geo_erase: {
    description: 'Remove placed boulders, field stones, pebbles, and rock outcrops with a brush sweep or single click.',
    tip: 'Switch between Erase Brush (area sweep) and Erase Stamp (single rock) on the right.',
  },

  // Water Archetypes
  alpineCrystal: {
    description: 'Sparkling clear mountain water where sunlit pebbles shine right through the shallows.',
    tip: 'Drag onto the terrain to carve a fresh lake, or click to restyle the selected water!',
  },
  woodlandRiver: {
    description: 'Lively teal forest river with brisk flowing currents and frothy white shoreline ripples.',
    tip: 'Use Carve River Bed on the right to snake your river across the whole island.',
  },
  swampMire: {
    description: 'Knee-deep mossy swamp water with rich dark peat murk—perfect for misty cypress groves.',
    tip: 'Add Marsh Cattails, Weathered Snags, and Mist FX to build a mysterious bog!',
  },
  glacialLagoon: {
    description: 'Luminous turquoise meltwater glowing like a high-altitude glacier tarn.',
    tip: 'Surround with Alpine Snow and Granite Rock for an unforgettable highland vista.',
  },
  emeraldSpring: {
    description: 'Shaded woodland spring glowing mossy jade inside quiet forest clearings.',
    tip: 'Float Lilypads on top and surround with Woodland Ferns and Fireflies!',
  },
  tidalCove: {
    description: 'Deep coastal indigo water with brisk sea swells and foamy surf along the banks.',
    tip: 'Ideal for dramatic sea coves, piers, and cliffside harbors.',
  },

  // Flora
  tree_oak: {
    description: 'Plant a lush, wide-canopy Meadow Oak filled with dappled sunlit leaves.',
    tip: 'Turn on Natural Base Dressing to auto-grow rocks, ferns & flowers around its roots!',
  },
  tree_pine: {
    description: 'Plant tall Alpine Conifers & low-sweeping spruces that frame mountain skylines.',
    tip: 'Brush across hillsides to grow dense evergreen forests of varied heights.',
  },
  tree_birch: {
    description: 'Plant graceful white-barked Silver Birch trees with airy, fluttering golden-green canopies.',
    tip: 'Group birches with Fallen Leaves and Meadow Blossoms for a bright fairy grove.',
  },
  tree_dead: {
    description: 'Plant gnarled weathered snags for eerie swamps, windswept cliffs, and ancient ruins.',
    tip: 'Looks awesome standing knee-deep in a Murky Swamp Mire!',
  },
  tree_moss_paint: {
    description: 'Brush lush, 3D velvety moss cushions onto tree roots, trunks, shaded bark, and upper boughs!',
    tip: 'Hold Left-Click & sweep over trees · Tune Placement, Thickness & Amount of Trees on the right!',
  },
  tree_moss_clear: {
    description: 'Gently brush moss cushions off tree trunks and roots to reveal clean woodland bark underneath.',
    tip: 'Sweep across mossy trees anytime to tidy up their bark.',
  },
  tree_erase: {
    description: 'Remove placed trees across an area with Erase Brush or pick off individual trunks with Erase Stamp.',
    tip: 'Use Erase Scope on the right to erase only this tab or clear All Flora at once.',
  },
  bush_oak: {
    description: 'Plant an Oak-style multi-leaf ground shrub built from layered leafy clusters.',
    tip: 'Use Brush Paint to line meadows or switch to Single Stamp for cozy cottage borders!',
  },
  bush_berry_oak: {
    description: 'Place a multi-clump leafy woodland thicket dotted with glossy wild berries.',
    tip: 'Try dragging straight onto trails, hilltops, or forest edges.',
  },
  bush_blossom: {
    description: 'Plant a lush flowering hedgerow bush speckled with tiny sunlit blossoms.',
    tip: 'Combine with custom bushes from Plant Maker right below!',
  },
  plant_fern: {
    description: 'Tuck soft emerald woodland ferns beneath trees, boulders, and mossy cliff edges.',
    tip: 'Brush gently under forests to make the woodland floor feel lush and alive.',
  },
  plant_stemmed_fern: {
    description: 'Plant upright arched fern stems lined with neat opposite pairs of little green leaves.',
    tip: 'Great along sunny clearings, stone steps, and shady cottage walls with tiny GPU cost.',
  },
  plant_bush: {
    description: 'Place rounded leafy hedgerow shrubs to frame trails, cottages, and secret paths.',
    tip: 'Mix with Meadow Blossoms and Field Stones for cozy village gardens.',
  },
  plant_berry: {
    description: 'Plant wild red berry thickets that your hero can discover along sunny clearings.',
    tip: 'Sprinkle along forest edges and sunny hillsides.',
  },
  plant_broadleaf: {
    description: 'Add lush wide-leaf understory clumps for rich tropical glades and shady banks.',
    tip: 'Great beside Emerald Springs and rocky waterfalls.',
  },
  plant_mushroom: {
    description: 'Scatter cozy woodland toadstools around tree roots, damp moss, and cave mouths.',
    tip: 'Plant little fairy rings around Silver Birch and Meadow Oak trunks!',
  },
  flower_meadow: {
    description: 'Paint warm golden-and-cream wildflower clusters across open sunlit meadows.',
    tip: 'Use Brush Paint to sweep bright flower ribbons through waving grass.',
  },
  flower_lavender: {
    description: 'Plant fragrant violet highland lavender spires along sunny hills and terraces.',
    tip: 'Looks magical against cobblestone paths and golden cottages.',
  },
  flower_poppy: {
    description: 'Splash vibrant scarlet poppies across rolling green pastures and roadsides.',
    tip: 'Combine with Meadow Blossoms for colorful storybook fields!',
  },
  plant_erase: {
    description: 'Erase bushes, ferns, custom plants, mushrooms, and wildflowers with Brush or single-click Stamp.',
    tip: 'Toggle Erase Scope on the right between This Tab and All Flora.',
  },
  water_reed: {
    description: 'Grow swaying lakeside reed clusters that snap right onto shallow water banks.',
    tip: 'Drag or brush along pond edges—they automatically root at water level!',
  },
  water_cattail: {
    description: 'Plant tall marsh cattails along winding riverbanks and mossy swamp mires.',
    tip: 'Snaps automatically onto shallow water and muddy shores.',
  },
  water_lilypad: {
    description: 'Float glossy green lilypads and delicate lotus blossoms right on the water surface.',
    tip: 'Drop straight onto any pond, lagoon, or quiet river cove!',
  },
  water_erase: {
    description: 'Erase shoreline reeds, marsh cattails, and floating lilypads with Brush or Stamp.',
    tip: 'Switch to Erase Stamp on the right to pluck out one lilypad or reed clump cleanly.',
  },
  grass_paint: {
    description: 'Brush lush, wind-swaying emerald meadow grass back onto bare hills and valleys.',
    tip: 'Tune Grass Coverage & Blade Height on the right for thick swaying fields.',
  },
  grass_tall: {
    description: 'Grow tall, sweeping prairie grass plumes that part around your hero as you walk!',
    tip: 'Paint hidden trails through tall grass for an exciting adventure feel.',
  },
  grass_erase: {
    description: 'Trim away swaying grass blades to cleanly reveal dirt trails, stone, or sand beneath.',
    tip: 'Great for clearing tidy yards around cottages and campfires.',
  },

  // Controls & Modes
  mode_paint: {
    description: 'Continuous Brush mode: hold Left-Click and sweep across the world to sculpt or scatter smoothly.',
    tip: 'Watch the warm orange glowing ring on the ground to see your exact brush size!',
  },
  mode_stamp: {
    description: 'Single Stamp mode: preview a live 3D ghost on the ground and click once to place with precision.',
    tip: 'Press Q / E to spin your piece and adjust Scale on the right before clicking.',
  },
  mode_eraseBrush: {
    description: 'Erase Brush mode: hold Left-Click and sweep across the world to clear painted flora, rocks, FX, water, or surface paint inside the crimson ring.',
    tip: 'Adjust Brush Radius on the right to widen or narrow your eraser sweep!',
  },
  mode_eraseStamp: {
    description: 'Erase Stamp mode: aim the crimson target reticle at any single placed tree, bush, rock, FX emitter, or water body and click once to remove it.',
    tip: 'Great for surgical cleanup without disturbing nearby scenery!',
  },
  falloff_smooth: {
    description: 'Soft bell-curve brush that blends hills and dips naturally with zero harsh seams.',
    tip: 'Best everyday profile for natural rolling landscapes.',
  },
  falloff_dome: {
    description: 'Full, rounded hill profile that lifts broad domes and spacious island mounds.',
    tip: 'Great for building wide grassy knolls and cozy hillside overlooks.',
  },
  falloff_peak: {
    description: 'Sharp, focused cone profile for dramatic pointed mountain spires and narrow ridges.',
    tip: 'Awesome for fantasy peaks and dramatic alpine skylines!',
  },
  falloff_plateau: {
    description: 'Flat-topped mesa profile with crisp steep sides and a wide level crown.',
    tip: 'Ideal for lifting instant cliffside forts and stepped canyon terraces.',
  },
  util_weather: {
    description: 'Automatically paints realistic granite rock onto steep cliffs and soft meadow grass onto flat ground.',
    tip: 'Click after sculpting big mountains to make your cliffs look natural in one tap!',
  },
  util_clay: {
    description: 'Temporarily hides trees and plants so you can clearly see and sculpt the bare terrain shape.',
    tip: 'Click again anytime to bring all your scenery right back.',
  },
  util_xray: {
    description: 'Makes the mountainside translucent so you can see every carved cave tunnel inside!',
    tip: 'Super helpful while decorating deep tunnels with crystals and torches.',
  },
  util_baseDressing: {
    description: 'Automatically tucks a tiny natural ring of stones, ferns, grass, and wildflowers around planted trees.',
    tip: 'Makes every new tree feel like it has grown there for a hundred years!',
  },
  water_carveLake: {
    description: 'Sweep across the terrain to scoop out a wide sunken basin that fills with shimmering water.',
    tip: 'Adjust Carve Brush Radius below for cozy ponds or vast island lakes.',
  },
  water_carveRiver: {
    description: 'Drag a winding channel across the island to carve a flowing riverbed between hills.',
    tip: 'Try dragging from a high mountain lake all the way down to the sea!',
  },
  cam_hero: {
    description: 'Keep the camera orbiting right beside your hero while you sculpt the world around you.',
    tip: 'Right-Drag to orbit around your character anytime.',
  },
  cam_birdEye: {
    description: 'Soar high above the island for a grand tabletop map view while painting mountains and rivers.',
    tip: 'Use WASD to glide across the map and scroll wheel to zoom in or out.',
  },
  cam_freeCam: {
    description: 'Fly freely anywhere through the sky, cliffs, and canyons with full 3D camera freedom.',
    tip: 'Right-Drag to look · WASD + Q/E to swoop up and down.',
  },
  cam_walk: {
    description: 'Pause sculpting for a moment so you can run, jump, and explore what you just built!',
    tip: 'Click again to jump straight back into sculpting right where your hero stands.',
  },
};

export function getWorldBuilderTooltipCopy(id: string, fallbackTitle?: string, fallbackBlurb?: string): ToolRichCopy {
  const found = TOOL_RICH_COPY[id];
  if (found) return found;
  return {
    description: fallbackBlurb || `Use ${fallbackTitle ?? 'this tool'} to shape and decorate your world.`,
    tip: 'Drag onto the world or click the terrain to place it!',
  };
}

interface ArtworkProps {
  id: string;
  swatch?: string;
  secondarySwatch?: string;
  fxTemplate?: FxLibraryTemplate;
  className?: string;
}

/**
 * Handcrafted storybook miniature SVG illustrations for every World Builder tool.
 * Designed with warm highlights, crisp silhouettes, and instant visual readability.
 */
export const WorldBuilderToolArtwork: React.FC<ArtworkProps> = ({
  id,
  swatch = '#E09F3E',
  secondarySwatch = '#1E3A5F',
  fxTemplate,
  className = 'w-full h-14',
}) => {
  if (fxTemplate) {
    return <FxMiniArtwork tpl={fxTemplate} className={className} />;
  }

  return (
    <svg
      viewBox="0 0 112 58"
      className={`${className} block select-none`}
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      {renderToolSvgContent(id, swatch, secondarySwatch)}
    </svg>
  );
};

function FxMiniArtwork({ tpl, className }: { tpl: FxLibraryTemplate; className: string }) {
  const c1 = tpl.accentHex || '#F59E0B';
  const c2 = tpl.secondaryHex || '#FDE68A';
  const icon = tpl.icon;
  const idLower = `${tpl.id} ${tpl.name}`.toLowerCase();
  const safeGradId = `fx-bg-${tpl.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  const isSteam = idLower.includes('steam');
  const isCoffee = idLower.includes('coffee');
  const isWhirlpool = idLower.includes('whirlpool') || idLower.includes('hydro');
  const isPoison = idLower.includes('poison') || idLower.includes('smell') || idLower.includes('haunted');
  const isDust = idLower.includes('dust') || idLower.includes('gallop');
  const isStars = idLower.includes('star') || idLower.includes('meteor') || idLower.includes('aurora');
  const isDandelion = idLower.includes('dandelion');
  const isHeal = idLower.includes('heal');
  const isPlasma = idLower.includes('plasma') || idLower.includes('beam');
  const isSwordTrail = idLower.includes('slash') || idLower.includes('sword');
  const isCombatSparks = idLower.includes('combat') || idLower.includes('clash');
  const isIceShard = idLower.includes('shard') || idLower.includes('crystal') || idLower.includes('frost');

  return (
    <svg
      viewBox="0 0 112 58"
      className={`${className} block select-none`}
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <radialGradient id={safeGradId} cx="50%" cy="62%" r="68%">
          <stop offset="0%" stopColor={c1} stopOpacity="0.46" />
          <stop offset="58%" stopColor={c2} stopOpacity="0.18" />
          <stop offset="100%" stopColor="#120d0a" stopOpacity="0.96" />
        </radialGradient>
      </defs>
      <rect width="112" height="58" fill="#120b08" />
      <rect width="112" height="58" fill={`url(#${safeGradId})`} />
      {/* Ground horizon */}
      <path d="M0 49 Q28 45 56 47 T112 46 L112 58 L0 58 Z" fill="#1e1712" />

      {isCoffee ? (
        <g>
          {/* Warm steaming mug */}
          <rect x="44" y="34" width="22" height="16" rx="3" fill="#e2e8f0" />
          <path d="M66 37 C72 37 72 46 66 46" fill="none" stroke="#cbd5e1" strokeWidth="2.5" />
          <ellipse cx="55" cy="34" rx="11" ry="2.6" fill="#6f4e37" />
          <path d="M49 30 Q45 23 50 17 Q54 12 49 7" fill="none" stroke="#f8fafc" strokeWidth="2" strokeLinecap="round" opacity="0.82" />
          <path d="M56 30 Q60 24 55 18 Q51 12 56 6" fill="none" stroke="#e2e8f0" strokeWidth="1.8" strokeLinecap="round" opacity="0.68" />
          <path d="M62 31 Q66 25 61 19" fill="none" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round" opacity="0.52" />
        </g>
      ) : isSteam || isPoison ? (
        <g>
          <path d="M36 44 Q28 32 39 24 Q48 16 39 9" fill="none" stroke={c1} strokeWidth="3.2" strokeLinecap="round" opacity="0.55" />
          <path d="M56 46 Q49 33 58 24 Q66 15 57 7" fill="none" stroke={c2} strokeWidth="3.6" strokeLinecap="round" opacity="0.72" />
          <path d="M75 43 Q69 32 77 24 Q84 17 77 11" fill="none" stroke={c1} strokeWidth="2.8" strokeLinecap="round" opacity="0.5" />
          <circle cx="48" cy="28" r="7" fill={c1} opacity="0.28" />
          <circle cx="64" cy="22" r="9" fill={c2} opacity="0.22" />
          {isPoison && (
            <>
              <circle cx="42" cy="18" r="2.1" fill="#bef264" />
              <circle cx="71" cy="28" r="1.8" fill="#86efac" />
              <circle cx="58" cy="12" r="1.6" fill="#4ade80" />
            </>
          )}
        </g>
      ) : icon === 'flame' ? (
        <g>
          <path d="M56 10 C67 23 73 34 65 46 C60 51 52 51 47 46 C39 34 45 23 56 10 Z" fill={c1} />
          <path d="M56 21 C62 29 65 38 60 45 C57 48 55 48 52 45 C47 38 50 29 56 21 Z" fill={c2} />
          <circle cx="38" cy="18" r="2.2" fill={c2} opacity="0.9" />
          <circle cx="73" cy="15" r="1.9" fill={c2} opacity="0.85" />
          <circle cx="64" cy="9" r="1.5" fill="#fff7ed" opacity="0.92" />
        </g>
      ) : isWhirlpool || icon === 'droplets' ? (
        <g>
          <ellipse cx="56" cy="40" rx="30" ry="7.5" fill="none" stroke={c1} strokeWidth="2.2" opacity="0.88" />
          <ellipse cx="56" cy="39" rx="19" ry="4.5" fill="none" stroke={c2} strokeWidth="2" opacity="0.9" />
          <ellipse cx="56" cy="38" rx="9" ry="2.2" fill="none" stroke="#ffffff" strokeWidth="1.6" opacity="0.9" />
          <circle cx="44" cy="23" r="2.2" fill={c2} opacity="0.88" />
          <circle cx="56" cy="16" r="2.6" fill="#e0f2fe" opacity="0.92" />
          <circle cx="68" cy="24" r="2.1" fill={c1} opacity="0.85" />
          <circle cx="36" cy="29" r="1.6" fill={c2} opacity="0.72" />
          <circle cx="75" cy="29" r="1.7" fill={c2} opacity="0.72" />
        </g>
      ) : icon === 'bird' ? (
        <g>
          <path d="M22 25 Q29 19 34 25 Q39 19 46 25" fill="none" stroke={c1} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M46 17 Q54 9 61 17 Q68 9 76 17" fill="none" stroke="#f8fafc" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M68 29 Q74 23 79 29 Q84 23 90 29" fill="none" stroke={c2} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M36 37 Q41 33 45 37 Q49 33 54 37" fill="none" stroke={c1} strokeWidth="1.8" strokeLinecap="round" opacity="0.75" />
        </g>
      ) : icon === 'bug' ? (
        <g>
          {/* Hive silhouette or striped bees */}
          <ellipse cx="56" cy="28" rx="11" ry="13" fill="#b45309" opacity="0.55" />
          <path d="M46 24 H66 M45 29 H67 M47 34 H65" stroke="#fbbf24" strokeWidth="1.5" opacity="0.55" />
          <g transform="translate(33 21)">
            <ellipse cx="0" cy="-3" rx="3.2" ry="2" fill="#ffffff" opacity="0.78" />
            <ellipse cx="0" cy="0" rx="4.2" ry="2.6" fill={c1} />
            <rect x="-1" y="-2.5" width="1.6" height="5" fill="#0f172a" />
          </g>
          <g transform="translate(76 18)">
            <ellipse cx="0" cy="-3" rx="3" ry="2" fill="#ffffff" opacity="0.78" />
            <ellipse cx="0" cy="0" rx="4" ry="2.5" fill={c2} />
            <rect x="-1" y="-2.3" width="1.5" height="4.6" fill="#0f172a" />
          </g>
          <g transform="translate(65 36)">
            <ellipse cx="0" cy="-2.5" rx="2.6" ry="1.8" fill="#ffffff" opacity="0.75" />
            <ellipse cx="0" cy="0" rx="3.5" ry="2.2" fill={c1} />
            <rect x="-1" y="-2" width="1.4" height="4" fill="#0f172a" />
          </g>
        </g>
      ) : isDust ? (
        <g>
          <circle cx="34" cy="39" r="9" fill={c2} opacity="0.55" />
          <circle cx="48" cy="34" r="11" fill={c1} opacity="0.65" />
          <circle cx="64" cy="37" r="9.5" fill={c2} opacity="0.5" />
          <circle cx="77" cy="40" r="7" fill={c1} opacity="0.45" />
          <circle cx="42" cy="21" r="1.6" fill="#fde68a" opacity="0.85" />
          <circle cx="68" cy="24" r="1.8" fill="#fef3c7" opacity="0.8" />
        </g>
      ) : isStars ? (
        <g>
          <path d="M22 14 L82 36" stroke={c1} strokeWidth="2.4" strokeLinecap="round" opacity="0.88" />
          <circle cx="83" cy="36" r="3" fill="#ffffff" />
          <path d="M36 22 L38 27 L43 29 L38 31 L36 36 L34 31 L29 29 L34 27 Z" fill={c2} />
          <path d="M68 12 L69.5 16 L73.5 17.5 L69.5 19 L68 23 L66.5 19 L62.5 17.5 L66.5 16 Z" fill="#ffffff" />
          <circle cx="48" cy="14" r="1.6" fill={c1} />
          <circle cx="88" cy="20" r="1.8" fill={c2} />
        </g>
      ) : isDandelion ? (
        <g>
          {[
            [36, 20],
            [58, 15],
            [77, 26],
            [49, 34],
          ].map(([dx, dy], idx) => (
            <g key={idx} transform={`translate(${dx} ${dy})`}>
              <line x1="0" y1="0" x2="0" y2="8" stroke={c2} strokeWidth="1.2" />
              <path d="M-5 -2 Q0 -7 5 -2" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="0" cy="-1" r="1.4" fill="#ffffff" />
            </g>
          ))}
        </g>
      ) : isIceShard || icon === 'snowflake' ? (
        <g>
          <polygon points="44,14 50,28 44,44 38,28" fill={c1} opacity="0.9" />
          <polygon points="62,9 69,27 62,46 55,27" fill={c2} opacity="0.92" />
          <polygon points="78,20 82,31 78,42 74,31" fill={c1} opacity="0.78" />
          <circle cx="30" cy="22" r="1.8" fill="#ffffff" opacity="0.85" />
          <circle cx="76" cy="12" r="1.6" fill="#e0f2fe" opacity="0.85" />
        </g>
      ) : isCombatSparks || isSwordTrail || isPlasma || icon === 'zap' ? (
        <g>
          {isSwordTrail ? (
            <path d="M22 40 Q56 8 90 30" fill="none" stroke={c1} strokeWidth="4.5" strokeLinecap="round" opacity="0.9" />
          ) : isPlasma ? (
            <>
              <line x1="20" y1="29" x2="92" y2="29" stroke={c2} strokeWidth="6" strokeLinecap="round" opacity="0.45" />
              <line x1="20" y1="29" x2="92" y2="29" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
            </>
          ) : (
            <polygon points="60,8 42,31 54,31 48,50 72,25 59,25" fill={c2} stroke={c1} strokeWidth="1.5" />
          )}
          <line x1="28" y1="18" x2="36" y2="24" stroke={c1} strokeWidth="1.8" strokeLinecap="round" />
          <line x1="76" y1="16" x2="86" y2="12" stroke={c2} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="80" cy="36" r="2" fill={c2} opacity="0.85" />
        </g>
      ) : icon === 'cloudFog' || icon === 'cloudRain' ? (
        <g>
          <path
            d="M26 35 C20 35 18 27 24 24 C25 17 35 15 41 20 C46 13 60 14 64 22 C72 20 82 25 81 33 C81 36 78 38 74 38 L29 38 Z"
            fill={c2}
            opacity="0.78"
          />
          {icon === 'cloudRain' ? (
            <>
              <line x1="36" y1="40" x2="33" y2="48" stroke={c1} strokeWidth="1.8" strokeLinecap="round" />
              <line x1="52" y1="40" x2="49" y2="48" stroke={c1} strokeWidth="1.8" strokeLinecap="round" />
              <line x1="68" y1="40" x2="65" y2="48" stroke={c1} strokeWidth="1.8" strokeLinecap="round" />
            </>
          ) : (
            <path d="M22 44 Q42 40 62 44 T96 42" stroke={c1} strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.85" />
          )}
        </g>
      ) : icon === 'leaf' ? (
        <g>
          <path d="M34 22 Q46 11 54 24 Q42 32 34 22 Z" fill={c1} />
          <path d="M64 15 Q78 9 82 22 Q70 28 64 15 Z" fill={c2} />
          <path d="M51 35 Q63 27 69 38 Q57 43 51 35 Z" fill={c1} opacity="0.88" />
          <path d="M22 39 Q46 31 78 33" stroke={c2} strokeWidth="1.3" strokeDasharray="3 3" fill="none" opacity="0.58" />
        </g>
      ) : (
        <g>
          <ellipse cx="56" cy="41" rx="25" ry="6" fill="none" stroke={c1} strokeWidth="2.2" opacity="0.85" />
          {isHeal && <ellipse cx="56" cy="30" rx="18" ry="4.5" fill="none" stroke={c2} strokeWidth="1.8" opacity="0.75" />}
          <path d="M56 10 L59 22 L71 25 L59 28 L56 40 L53 28 L41 25 L53 22 Z" fill={c2} />
          <circle cx="33" cy="18" r="2.2" fill={c1} />
          <circle cx="80" cy="20" r="2.5" fill={c2} opacity="0.9" />
          <circle cx="72" cy="11" r="1.5" fill="#ffffff" opacity="0.88" />
        </g>
      )}
    </svg>
  );
}

function renderToolSvgContent(id: string, swatch: string, secondarySwatch: string): React.ReactNode {
  switch (id) {
    // =========================================================================
    // TERRAIN SCULPT
    // =========================================================================
    case 'raiseGround':
      return (
        <>
          <defs>
            <linearGradient id="sky-raise" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#352014" />
              <stop offset="100%" stopColor="#6c3a19" />
            </linearGradient>
          </defs>
          <rect width="112" height="58" fill="url(#sky-raise)" />
          {/* Distant horizon */}
          <path d="M0 44 Q28 38 56 40 T112 42 L112 58 L0 58 Z" fill="#3a4f28" opacity="0.55" />
          {/* Rising golden-lit mountain */}
          <path d="M12 58 C30 56 42 26 56 22 C70 26 82 56 100 58 Z" fill="#63873b" />
          <path d="M56 22 C65 26 76 48 92 58 L56 58 Z" fill="#446228" opacity="0.65" />
          {/* Glowing warm orange lift aura & chevrons */}
          <ellipse cx="56" cy="52" rx="36" ry="4.5" fill="none" stroke="#ff9f38" strokeWidth="2" opacity="0.88" />
          <path d="M47 19 L56 11 L65 19" fill="none" stroke="#ffd08a" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M50 26 L56 20 L62 26" fill="none" stroke="#ff9f38" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'lowerGround':
      return (
        <>
          <rect width="112" height="58" fill="#2c1910" />
          {/* Original terrain lip */}
          <path d="M0 26 L26 26 C38 26 42 46 56 46 C70 46 74 26 86 26 L112 26 L112 58 L0 58 Z" fill="#6b5034" />
          <path d="M0 26 L26 26 C34 26 38 36 44 42 L0 42 Z" fill="#5b7f36" opacity="0.7" />
          <path d="M112 26 L86 26 C78 26 74 36 68 42 L112 42 Z" fill="#4c6b2d" opacity="0.7" />
          {/* Shaded carved basin */}
          <path d="M36 35 C44 47 68 47 76 35 C68 43 44 43 36 35 Z" fill="#322014" opacity="0.75" />
          {/* Downward orange arrows */}
          <path d="M48 16 L56 24 L64 16" fill="none" stroke="#ff9f38" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M46 27 L56 36 L66 27" fill="none" stroke="#ffd08a" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'smoothGround':
      return (
        <>
          <rect width="112" height="58" fill="#2d1d12" />
          {/* Old jagged dotted line */}
          <path d="M10 38 L24 22 L38 36 L56 16 L74 34 L88 21 L102 38" fill="none" stroke="#a88463" strokeWidth="1.5" strokeDasharray="3 3" opacity="0.65" />
          {/* Smooth rolling meadow */}
          <path d="M0 44 C24 36 36 26 56 26 C76 26 88 38 112 34 L112 58 L0 58 Z" fill="#5e873a" />
          <path d="M6 39 C28 33 40 24 56 24 C74 24 88 35 108 31" fill="none" stroke="#ffd08a" strokeWidth="2.8" strokeLinecap="round" />
        </>
      );

    case 'flattenGround':
      return (
        <>
          <rect width="112" height="58" fill="#2b1b11" />
          {/* Flat builder's terrace */}
          <path d="M0 42 L18 42 L28 28 L84 28 L94 42 L112 42 L112 58 L0 58 Z" fill="#6b8b3e" />
          <path d="M28 28 L84 28 L94 42 L18 42 Z" fill="#7fa24b" />
          <path d="M18 42 L94 42 L100 58 L12 58 Z" fill="#5a432a" opacity="0.6" />
          {/* Crisp golden level guide line */}
          <line x1="20" y1="26" x2="92" y2="26" stroke="#ffd08a" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="24" cy="26" r="2.5" fill="#ff9f38" />
          <circle cx="88" cy="26" r="2.5" fill="#ff9f38" />
        </>
      );

    case 'plateauCliff':
      return (
        <>
          <rect width="112" height="58" fill="#321e14" />
          <path d="M4 58 L18 22 L94 22 L108 58 Z" fill="#7a685b" />
          <path d="M18 22 L94 22 L90 28 L22 28 Z" fill="#6f9442" />
          <path d="M22 36 L90 36" stroke="#53463d" strokeWidth="2.4" opacity="0.7" />
          <path d="M15 46 L97 46" stroke="#473b33" strokeWidth="2.4" opacity="0.7" />
          <path d="M18 22 L94 22" stroke="#ffd08a" strokeWidth="2.2" />
        </>
      );

    case 'proceduralRidge':
      return (
        <>
          <rect width="112" height="58" fill="#232c3b" />
          <polygon points="4,58 28,22 44,40 62,11 82,36 96,24 112,58" fill="#5c6878" />
          <polygon points="62,11 71,24 64,23 59,26 53,22" fill="#e8f1f8" />
          <polygon points="28,22 34,30 28,29 22,31" fill="#dce8f2" />
          <polygon points="62,11 82,36 96,24 112,58 62,58" fill="#3d4756" opacity="0.55" />
        </>
      );

    case 'proceduralMesa':
      return (
        <>
          <rect width="112" height="58" fill="#3b2116" />
          <polygon points="8,58 20,30 34,30 40,18 76,18 82,30 94,30 106,58" fill="#a86d46" />
          <rect x="24" y="34" width="66" height="4" fill="#c78757" opacity="0.8" />
          <rect x="16" y="44" width="82" height="5" fill="#7d4a2b" opacity="0.85" />
          <rect x="40" y="18" width="36" height="4" fill="#d9a16c" />
        </>
      );

    case 'proceduralCrag':
      return (
        <>
          <rect width="112" height="58" fill="#262426" />
          <polygon points="10,58 34,36 48,14 68,26 84,18 98,58" fill="#635e5c" />
          <polygon points="48,14 62,58 30,58" fill="#7e7774" />
          <polygon points="68,26 84,18 98,58 62,58" fill="#464240" />
          <path d="M48 14 L54 38 L46 52" stroke="#9b938f" strokeWidth="1.5" fill="none" />
        </>
      );

    case 'hydraulicErosion':
      return (
        <>
          <rect width="112" height="58" fill="#1e2d3b" />
          <path d="M0 58 L28 18 L56 12 L86 22 L112 58 Z" fill="#6e655c" />
          {/* Shimmering rainwater channels */}
          <path d="M54 14 C50 24 46 30 38 42 C34 48 30 52 26 58" stroke="#38bdf8" strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d="M58 15 C64 26 68 34 76 46 C80 51 82 54 84 58" stroke="#7dd3fc" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d="M46 28 C54 34 56 44 55 58" stroke="#38bdf8" strokeWidth="1.8" fill="none" strokeLinecap="round" opacity="0.85" />
        </>
      );

    // =========================================================================
    // TERRAIN SURFACE & ROADS
    // =========================================================================
    case 'paintGrass':
      return (
        <>
          <rect width="112" height="58" fill="#6b4b2f" />
          <ellipse cx="56" cy="34" rx="38" ry="20" fill="#528b34" stroke="#86efac" strokeWidth="1.8" strokeDasharray="4 3" />
          {[32, 42, 52, 62, 72, 80].map((x, idx) => (
            <path
              key={idx}
              d={`M${x} 42 Q${x - 3} 28 ${x + (idx % 2 ? 4 : -4)} ${20 + (idx % 2) * 4}`}
              stroke="#a3e635"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
          ))}
        </>
      );

    case 'paintRoad':
      return (
        <>
          <rect width="112" height="58" fill="#4b7532" />
          <path d="M0 20 Q56 10 112 20 L112 58 L0 58 Z" fill="#58873a" />
          <path d="M44 58 C46 42 66 36 56 22 C52 16 58 12 64 8 L76 8 C68 14 66 19 72 26 C80 37 64 46 68 58 Z" fill="#c79e72" />
          <path d="M56 58 C56 44 70 36 62 24" stroke="#e4c49c" strokeWidth="1.4" strokeDasharray="4 4" fill="none" opacity="0.8" />
        </>
      );

    case 'paintDirt':
      return (
        <>
          <rect width="112" height="58" fill="#7c4f2b" />
          <path d="M0 30 Q34 22 64 32 T112 26 L112 58 L0 58 Z" fill="#8f5d36" />
          <circle cx="28" cy="36" r="5" fill="#694021" opacity="0.7" />
          <circle cx="72" cy="24" r="6" fill="#a26d42" opacity="0.65" />
          <circle cx="88" cy="42" r="4" fill="#5e391e" opacity="0.75" />
          <circle cx="48" cy="46" r="3" fill="#b38054" opacity="0.7" />
        </>
      );

    case 'paintClumpyDirt':
      return (
        <>
          <rect width="112" height="58" fill="#472c18" />
          <ellipse cx="26" cy="28" rx="16" ry="9" fill="#5c3a21" />
          <ellipse cx="70" cy="24" rx="20" ry="10" fill="#633e23" />
          <ellipse cx="52" cy="44" rx="24" ry="10" fill="#3a2313" />
          <circle cx="38" cy="34" r="4" fill="#754c2c" />
          <circle cx="86" cy="40" r="5" fill="#704728" />
        </>
      );

    case 'paintCobble':
      return (
        <>
          <rect width="112" height="58" fill="#565960" />
          {[
            [6, 6, 26, 14, '#92969e'],
            [36, 6, 30, 14, '#7f848d'],
            [70, 6, 36, 14, '#9a9ea6'],
            [14, 24, 32, 14, '#888c94'],
            [50, 24, 28, 14, '#a1a5ad'],
            [82, 24, 24, 14, '#7d818a'],
            [4, 42, 28, 13, '#838790'],
            [36, 42, 34, 13, '#979ba3'],
            [74, 42, 32, 13, '#80858e'],
          ].map(([x, y, w, h, fill], idx) => (
            <rect
              key={idx}
              x={Number(x)}
              y={Number(y)}
              width={Number(w)}
              height={Number(h)}
              rx="4"
              fill={String(fill)}
              stroke="#3b3e44"
              strokeWidth="1.5"
            />
          ))}
        </>
      );

    case 'paintSand':
      return (
        <>
          <rect width="112" height="58" fill="#2c8fb0" />
          <path d="M0 24 Q28 16 56 24 T112 22 L112 58 L0 58 Z" fill="#e7ce99" />
          <path d="M0 24 Q28 16 56 24 T112 22" stroke="#f8fafc" strokeWidth="2.5" fill="none" opacity="0.85" />
          <path d="M10 39 Q38 35 68 41 T108 38" stroke="#d1b174" strokeWidth="1.8" fill="none" />
          <circle cx="84" cy="46" r="2.5" fill="#c7a063" />
          <circle cx="30" cy="47" r="2" fill="#c7a063" />
        </>
      );

    case 'paintRock':
      return (
        <>
          <rect width="112" height="58" fill="#555b63" />
          <polygon points="0,58 26,18 60,26 88,12 112,58" fill="#757d87" />
          <polygon points="26,18 60,26 48,58 0,58" fill="#646c75" />
          <polygon points="88,12 112,58 60,58 60,26" fill="#4f565e" />
          <path d="M18 36 L98 30" stroke="#9aa2ac" strokeWidth="1.6" opacity="0.55" />
        </>
      );

    case 'paintSnow':
      return (
        <>
          <rect width="112" height="58" fill="#4b6b8c" />
          <path d="M0 36 Q28 18 58 30 T112 24 L112 58 L0 58 Z" fill="#eef6fc" />
          <path d="M0 44 Q36 34 72 44 T112 40 L112 58 L0 58 Z" fill="#cfe2f2" />
          <circle cx="24" cy="14" r="1.8" fill="#ffffff" />
          <circle cx="64" cy="12" r="2.2" fill="#ffffff" />
          <circle cx="92" cy="15" r="1.6" fill="#ffffff" />
        </>
      );

    case 'paintMoss':
      return (
        <>
          <rect width="112" height="58" fill="#324e1e" />
          <ellipse cx="28" cy="34" rx="26" ry="15" fill="#4f772d" />
          <ellipse cx="76" cy="30" rx="28" ry="16" fill="#5e8c35" />
          <ellipse cx="54" cy="46" rx="30" ry="12" fill="#6da33f" />
          <circle cx="44" cy="30" r="3" fill="#88bf4e" opacity="0.8" />
          <circle cx="82" cy="24" r="2.5" fill="#88bf4e" opacity="0.8" />
        </>
      );

    case 'paintLeaves':
      return (
        <>
          <rect width="112" height="58" fill="#4a2b17" />
          <path d="M18 22 Q28 12 36 22 Q26 30 18 22 Z" fill="#e07a2f" />
          <path d="M52 14 Q64 8 70 19 Q58 26 52 14 Z" fill="#f5b041" />
          <path d="M78 26 Q92 20 96 32 Q84 38 78 26 Z" fill="#c94f24" />
          <path d="M36 40 Q48 32 56 44 Q44 50 36 40 Z" fill="#d9822b" />
          <path d="M68 42 Q80 36 86 48 Q74 52 68 42 Z" fill="#f39c12" />
        </>
      );

    case 'weatherMud':
      return (
        <>
          <rect width="112" height="58" fill="#433224" />
          <path d="M0 32 Q32 22 64 34 T112 28 L112 58 L0 58 Z" fill="#5a4533" />
          <ellipse cx="38" cy="42" rx="18" ry="5" fill="#33251a" />
          <ellipse cx="78" cy="36" rx="14" ry="4" fill="#705844" opacity="0.7" />
          <path d="M30 41 Q38 39 46 41" stroke="#a88b73" strokeWidth="1.4" fill="none" opacity="0.7" />
        </>
      );

    case 'weatherCracks':
      return (
        <>
          <rect width="112" height="58" fill="#555c65" />
          <path d="M12 10 L38 26 L30 46 L48 56" stroke="#1e2228" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M38 26 L66 20 L84 36 L102 32" stroke="#1e2228" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M66 20 L74 8" stroke="#1e2228" strokeWidth="1.8" fill="none" />
          <path d="M62 34 L72 52" stroke="#292e36" strokeWidth="2" fill="none" />
        </>
      );

    // =========================================================================
    // CAVES
    // =========================================================================
    case 'carveCave':
      return (
        <>
          <rect width="112" height="58" fill="#212d3a" />
          {/* Mountain silhouette */}
          <path d="M0 58 L20 14 L56 6 L92 16 L112 58 Z" fill="#5d6269" />
          {/* Dark walkable tunnel arch */}
          <path d="M32 58 L32 34 C32 19 80 19 80 34 L80 58 Z" fill="#0d131a" />
          {/* Glowing depth arches inside tunnel */}
          <path d="M40 58 L40 36 C40 25 72 25 72 36 L72 58" fill="none" stroke="#38bdf8" strokeWidth="2" opacity="0.8" />
          <path d="M47 58 L47 39 C47 31 65 31 65 39 L65 58" fill="none" stroke="#ff9f38" strokeWidth="1.8" opacity="0.9" />
        </>
      );

    case 'cavePaintMoss':
      return (
        <>
          <rect width="112" height="58" fill="#182220" />
          <path d="M0 0 L112 0 L112 22 C88 12 24 12 0 22 Z" fill="#3a4540" />
          <path d="M16 14 Q24 28 32 14 Q44 30 56 13 Q68 29 82 14 Q92 26 102 15" fill="#4f944d" />
          <ellipse cx="56" cy="52" rx="44" ry="9" fill="#3d733b" />
        </>
      );

    case 'cavePaintPuddles':
      return (
        <>
          <rect width="112" height="58" fill="#17202a" />
          <ellipse cx="56" cy="40" rx="42" ry="12" fill="#0ea5e9" opacity="0.82" />
          <ellipse cx="56" cy="40" rx="28" ry="7" fill="#7dd3fc" opacity="0.5" />
          <ellipse cx="56" cy="40" rx="14" ry="3.5" fill="none" stroke="#e0f2fe" strokeWidth="1.4" />
          <path d="M56 12 C56 12 61 20 56 24 C51 20 56 12 56 12 Z" fill="#7dd3fc" />
        </>
      );

    case 'cavePaintGrass':
      return (
        <>
          <rect width="112" height="58" fill="#16211c" />
          <ellipse cx="56" cy="54" rx="46" ry="8" fill="#2c3e32" />
          <path d="M38 50 Q28 30 18 28 Q34 36 42 50 Z" fill="#22c55e" />
          <path d="M54 50 Q48 22 44 16 Q56 28 58 50 Z" fill="#4ade80" />
          <path d="M62 50 Q72 24 84 20 Q72 34 66 50 Z" fill="#22c55e" />
          <path d="M74 50 Q86 34 96 34 Q84 42 78 50 Z" fill="#16a34a" />
        </>
      );

    case 'cavePaintStalactites':
      return (
        <>
          <rect width="112" height="58" fill="#1b222c" />
          {/* Hanging ceiling spires */}
          <polygon points="12,0 24,0 18,28" fill="#94a3b8" />
          <polygon points="36,0 54,0 45,36" fill="#cbd5e1" />
          <polygon points="68,0 82,0 75,25" fill="#94a3b8" />
          <polygon points="90,0 104,0 97,32" fill="#64748b" />
          {/* Rising floor stalagmites */}
          <polygon points="24,58 38,58 31,38" fill="#64748b" />
          <polygon points="74,58 92,58 83,34" fill="#94a3b8" />
        </>
      );

    case 'cavePaintCrystals':
      return (
        <>
          <rect width="112" height="58" fill="#111d29" />
          <circle cx="56" cy="34" r="24" fill="#38bdf8" opacity="0.22" />
          <polygon points="48,54 56,10 64,54" fill="#67e8f9" />
          <polygon points="34,54 42,22 50,54" fill="#22d3ee" />
          <polygon points="62,54 74,20 80,54" fill="#38bdf8" />
          <polygon points="56,10 60,30 56,54 52,30" fill="#ecfeff" opacity="0.65" />
        </>
      );

    case 'cavePlaceDrips':
      return (
        <>
          <rect width="112" height="58" fill="#142230" />
          <path d="M0 0 L112 0 L112 10 Q56 18 0 10 Z" fill="#475569" />
          <path d="M36 16 C36 16 40 24 36 27 C32 24 36 16 36 16 Z" fill="#7dd3fc" />
          <path d="M62 24 C62 24 67 34 62 38 C57 34 62 24 62 24 Z" fill="#38bdf8" />
          <path d="M84 14 C84 14 88 21 84 24 C80 21 84 14 84 14 Z" fill="#bae6fd" />
          <ellipse cx="62" cy="50" rx="18" ry="4" fill="none" stroke="#7dd3fc" strokeWidth="1.6" />
        </>
      );

    case 'cavePlaceBats':
      return (
        <>
          <rect width="112" height="58" fill="#1d1429" />
          {/* Two charming silhouette bats */}
          <path d="M22 28 Q32 16 40 26 Q48 16 58 28 Q48 27 40 34 Q32 27 22 28 Z" fill="#c084fc" />
          <path d="M58 20 Q66 10 74 18 Q82 10 90 20 Q82 19 74 25 Q66 19 58 20 Z" fill="#e9d5ff" />
          <circle cx="38" cy="28" r="1" fill="#1d1429" />
          <circle cx="42" cy="28" r="1" fill="#1d1429" />
        </>
      );

    case 'cavePlaceTorch':
      return (
        <>
          <rect width="112" height="58" fill="#1c1512" />
          <circle cx="56" cy="24" r="24" fill="#f97316" opacity="0.32" />
          <rect x="52" y="30" width="8" height="22" rx="2" fill="#7c4a26" />
          <rect x="49" y="28" width="14" height="5" rx="1.5" fill="#4b5563" />
          <path d="M56 8 C64 16 66 24 60 29 C57 31 55 31 52 29 C46 24 48 16 56 8 Z" fill="#f97316" />
          <path d="M56 15 C60 20 60 25 56 28 C52 25 52 20 56 15 Z" fill="#fef08a" />
        </>
      );

    // =========================================================================
    // GEOLOGICAL ELEMENTS
    // =========================================================================
    case 'largeBoulder':
      return (
        <>
          <rect width="112" height="58" fill="#2a241d" />
          <path d="M0 46 Q56 42 112 46 L112 58 L0 58 Z" fill="#4d6f33" />
          {/* Epic massive boulder */}
          <polygon points="18,48 26,18 52,10 84,18 94,48" fill="#7d848b" />
          <polygon points="52,10 84,18 94,48 56,48" fill="#5b6269" />
          <polygon points="26,18 52,10 56,30 22,34" fill="#9ca3af" opacity="0.6" />
          <path d="M22 48 L26 42 L30 48 M82 48 L86 41 L90 48" stroke="#84cc16" strokeWidth="1.8" fill="none" />
        </>
      );

    case 'boulder':
      return (
        <>
          <rect width="112" height="58" fill="#28231b" />
          <path d="M0 46 L112 46 L112 58 L0 58 Z" fill="#4b6b30" />
          <polygon points="26,48 36,24 62,20 82,30 86,48" fill="#767d85" />
          <path d="M36 24 Q52 17 66 23 Q54 29 36 24 Z" fill="#65a30d" />
          <polygon points="62,20 82,30 86,48 58,48" fill="#535961" opacity="0.65" />
        </>
      );

    case 'rock':
      return (
        <>
          <rect width="112" height="58" fill="#29231b" />
          <path d="M0 45 L112 45 L112 58 L0 58 Z" fill="#587439" />
          <polygon points="22,47 30,31 48,33 52,47" fill="#949ca6" />
          <polygon points="54,48 64,28 84,32 88,48" fill="#7e8690" />
          <polygon points="44,49 52,38 64,40 66,49" fill="#aeb5be" />
        </>
      );

    case 'pebble':
      return (
        <>
          <rect width="112" height="58" fill="#2d261d" />
          <path d="M0 40 L112 40 L112 58 L0 58 Z" fill="#b79c73" />
          <ellipse cx="26" cy="42" rx="9" ry="5" fill="#cbd5e1" />
          <ellipse cx="48" cy="45" rx="11" ry="6" fill="#94a3b8" />
          <ellipse cx="72" cy="41" rx="8" ry="4.5" fill="#e2e8f0" />
          <ellipse cx="88" cy="46" rx="10" ry="5" fill="#9ca3af" />
          <ellipse cx="38" cy="36" rx="6" ry="3.5" fill="#cbd5e1" />
        </>
      );

    case 'stalagmite':
      return (
        <>
          <rect width="112" height="58" fill="#1e222b" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#3a404c" />
          <polygon points="42,50 56,10 70,50" fill="#94a3b8" />
          <polygon points="56,10 70,50 56,50" fill="#64748b" />
          <polygon points="26,50 35,24 44,50" fill="#7b8798" />
          <polygon points="68,50 78,26 88,50" fill="#748091" />
        </>
      );

    case 'crystal':
      return (
        <>
          <rect width="112" height="58" fill="#121e2b" />
          <circle cx="56" cy="32" r="22" fill="#22d3ee" opacity="0.26" />
          <polygon points="46,52 56,9 66,52" fill="#67e8f9" />
          <polygon points="32,52 40,22 49,52" fill="#06b6d4" />
          <polygon points="63,52 74,21 82,52" fill="#38bdf8" />
          <polygon points="56,9 61,28 56,52 51,28" fill="#ffffff" opacity="0.55" />
        </>
      );

    case 'geo_erase':
      return (
        <>
          <rect width="112" height="58" fill="#2a1516" />
          <path d="M0 46 L112 46 L112 58 L0 58 Z" fill="#47332b" />
          <polygon points="28,48 38,24 62,20 82,32 84,48" fill="#64748b" opacity="0.45" />
          <ellipse cx="56" cy="34" rx="22" ry="18" fill="none" stroke="#f43f5e" strokeWidth="2.4" strokeDasharray="4 3" />
          <path d="M44 22 L68 46 M68 22 L44 46" stroke="#fda4af" strokeWidth="3.2" strokeLinecap="round" />
        </>
      );

    // =========================================================================
    // WATER ARCHETYPES
    // =========================================================================
    case 'alpineCrystal':
    case 'woodlandRiver':
    case 'swampMire':
    case 'glacialLagoon':
    case 'emeraldSpring':
    case 'tidalCove':
      return (
        <>
          <defs>
            <linearGradient id={`wat-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={swatch} />
              <stop offset="100%" stopColor={secondarySwatch} />
            </linearGradient>
          </defs>
          <rect width="112" height="58" fill={`url(#wat-${id})`} />
          {/* Sunlit surface shimmer waves */}
          <path d="M6 18 Q24 12 42 18 T78 18 T108 16" stroke="#ffffff" strokeWidth="2" fill="none" opacity="0.55" strokeLinecap="round" />
          <path d="M14 32 Q34 26 54 32 T96 32" stroke="#ffffff" strokeWidth="1.8" fill="none" opacity="0.4" strokeLinecap="round" />
          <path d="M8 46 Q30 41 52 46 T104 45" stroke="#ffffff" strokeWidth="1.5" fill="none" opacity="0.28" strokeLinecap="round" />
          {id === 'swampMire' && (
            <g>
              <ellipse cx="32" cy="40" rx="11" ry="4" fill="#527a34" />
              <ellipse cx="78" cy="28" rx="9" ry="3.5" fill="#638c3e" />
              <line x1="88" y1="48" x2="92" y2="18" stroke="#6b8e3e" strokeWidth="2" />
              <rect x="90" y="16" width="3.5" height="9" rx="1.5" fill="#6d4728" />
            </g>
          )}
          {id === 'alpineCrystal' && (
            <g opacity="0.5">
              <ellipse cx="32" cy="44" rx="7" ry="3.5" fill="#cbd5e1" />
              <ellipse cx="64" cy="46" rx="9" ry="4" fill="#94a3b8" />
              <ellipse cx="86" cy="41" rx="6" ry="3" fill="#e2e8f0" />
            </g>
          )}
          {id === 'tidalCove' && (
            <path d="M0 24 Q20 14 40 24 T80 24 T112 22" stroke="#e0f2fe" strokeWidth="2.8" fill="none" opacity="0.72" />
          )}
        </>
      );

    // =========================================================================
    // FLORA
    // =========================================================================
    case 'tree_oak':
      return (
        <>
          <rect width="112" height="58" fill="#232c1d" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#466e31" />
          <rect x="52" y="30" width="8" height="20" rx="2" fill="#7c4f2b" />
          <circle cx="42" cy="28" r="14" fill="#3f7d3a" />
          <circle cx="68" cy="28" r="14" fill="#3b7536" />
          <circle cx="56" cy="19" r="16" fill="#5ca849" />
          <circle cx="50" cy="14" r="6" fill="#84cc5c" opacity="0.65" />
        </>
      );

    case 'tree_pine':
      return (
        <>
          <rect width="112" height="58" fill="#1d2824" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#385a35" />
          <rect x="53" y="40" width="6" height="11" fill="#6d4628" />
          <polygon points="56,6 38,26 74,26" fill="#367a56" />
          <polygon points="56,16 33,36 79,36" fill="#2b6848" />
          <polygon points="56,26 28,45 84,45" fill="#22553a" />
        </>
      );

    case 'tree_birch':
      return (
        <>
          <rect width="112" height="58" fill="#242c1d" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#537c36" />
          <rect x="53" y="24" width="6" height="26" rx="1.5" fill="#e5e7eb" />
          <line x1="53" y1="32" x2="57" y2="32" stroke="#374151" strokeWidth="1.5" />
          <line x1="55" y1="40" x2="59" y2="40" stroke="#374151" strokeWidth="1.5" />
          <circle cx="44" cy="23" r="11" fill="#84cc16" opacity="0.9" />
          <circle cx="66" cy="25" r="11" fill="#65a30d" opacity="0.9" />
          <circle cx="56" cy="15" r="12" fill="#a3e635" opacity="0.92" />
        </>
      );

    case 'tree_dead':
      return (
        <>
          <rect width="112" height="58" fill="#221e1b" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#46442f" />
          <path d="M56 50 L54 28 L40 16 M54 28 L66 14 M55 36 L72 28 M47 22 L46 12" stroke="#8b7059" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      );

    case 'tree_moss_paint':
      return (
        <>
          <rect width="112" height="58" fill="#1b2619" />
          <path d="M0 47 L112 47 L112 58 L0 58 Z" fill="#3a5928" />
          {/* Carved oak trunk with flared roots */}
          <path d="M36 52 C44 46 47 36 47 10 L65 10 C65 36 68 46 76 52 Z" fill="#784f30" />
          <path d="M52 10 L52 48 M60 12 L60 46" stroke="#5c3a21" strokeWidth="1.6" opacity="0.65" />
          {/* Lush 3D velvety moss cushions hugging roots & trunk */}
          <ellipse cx="44" cy="47" rx="11" ry="5.5" fill="#4d7c2b" />
          <ellipse cx="67" cy="48" rx="10" ry="5" fill="#3f6a23" />
          <ellipse cx="55" cy="44" rx="12" ry="6" fill="#659e38" />
          <ellipse cx="49" cy="34" rx="8.5" ry="6" fill="#5d9233" />
          <ellipse cx="61" cy="27" rx="7.5" ry="5.5" fill="#74ad42" />
          <ellipse cx="52" cy="20" rx="6.5" ry="4.5" fill="#88c44e" />
          {/* Warm orange brush ring highlight */}
          <ellipse cx="56" cy="49" rx="34" ry="4.2" fill="none" stroke="#ff9f38" strokeWidth="1.8" opacity="0.9" />
        </>
      );

    case 'tree_moss_clear':
      return (
        <>
          <rect width="112" height="58" fill="#241c15" />
          <path d="M0 47 L112 47 L112 58 L0 58 Z" fill="#4d3b27" />
          {/* Clean bark trunk */}
          <path d="M38 52 C45 46 48 36 48 10 L64 10 C64 36 67 46 74 52 Z" fill="#8b5d38" />
          <path d="M53 10 L53 48 M59 12 L59 46" stroke="#664123" strokeWidth="1.6" opacity="0.7" />
          {/* Sparkle sweep lines */}
          <path d="M30 28 Q56 18 82 28" fill="none" stroke="#ffd08a" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="4 3" />
          <circle cx="76" cy="22" r="2.5" fill="#ff9f38" />
          <circle cx="36" cy="22" r="2" fill="#ffd08a" />
        </>
      );

    case 'plant_fern':
      return (
        <>
          <rect width="112" height="58" fill="#1b2619" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#354f29" />
          <path d="M56 48 Q38 30 22 30 Q38 40 52 48 Z" fill="#2f855a" />
          <path d="M56 48 Q44 20 38 14 Q52 26 56 48 Z" fill="#48bb78" />
          <path d="M56 48 Q68 20 74 14 Q62 28 58 48 Z" fill="#38a169" />
          <path d="M56 48 Q74 30 90 30 Q74 40 60 48 Z" fill="#2f855a" />
        </>
      );

    case 'plant_stemmed_fern':
      return (
        <>
          <rect width="112" height="58" fill="#172419" />
          <path d="M0 49 L112 49 L112 58 L0 58 Z" fill="#315229" />
          {/* Left outer light-green frond */}
          <path d="M44 49 Q34 32 25 21" stroke="#76c443" strokeWidth="1.4" fill="none" />
          <ellipse cx="32" cy="40" rx="4" ry="1.6" transform="rotate(-28 32 40)" fill="#76c443" />
          <ellipse cx="40" cy="39" rx="3.8" ry="1.5" transform="rotate(24 40 39)" fill="#76c443" />
          <ellipse cx="28" cy="33" rx="3.6" ry="1.4" transform="rotate(-26 28 33)" fill="#76c443" />
          <ellipse cx="35" cy="32" rx="3.5" ry="1.4" transform="rotate(24 35 32)" fill="#76c443" />
          <ellipse cx="24" cy="26" rx="2.8" ry="1.2" transform="rotate(-22 24 26)" fill="#88d354" />
          <ellipse cx="30" cy="25" rx="2.7" ry="1.2" transform="rotate(22 30 25)" fill="#88d354" />
          {/* Right outer bright frond */}
          <path d="M68 49 Q78 32 87 22" stroke="#68b73e" strokeWidth="1.4" fill="none" />
          <ellipse cx="72" cy="39" rx="3.8" ry="1.5" transform="rotate(-24 72 39)" fill="#68b73e" />
          <ellipse cx="80" cy="40" rx="4" ry="1.6" transform="rotate(28 80 40)" fill="#68b73e" />
          <ellipse cx="76" cy="32" rx="3.5" ry="1.4" transform="rotate(-24 76 32)" fill="#68b73e" />
          <ellipse cx="84" cy="33" rx="3.6" ry="1.4" transform="rotate(26 84 33)" fill="#68b73e" />
          <ellipse cx="81" cy="26" rx="2.7" ry="1.2" transform="rotate(-22 81 26)" fill="#7ed04b" />
          <ellipse cx="87" cy="27" rx="2.8" ry="1.2" transform="rotate(22 87 27)" fill="#7ed04b" />
          {/* Tall center-left dark emerald frond */}
          <path d="M51 49 Q49 28 47 10" stroke="#1f7537" strokeWidth="1.6" fill="none" />
          <ellipse cx="44" cy="41" rx="4.4" ry="1.7" transform="rotate(-28 44 41)" fill="#1f7537" />
          <ellipse cx="55" cy="41" rx="4.4" ry="1.7" transform="rotate(28 55 41)" fill="#1f7537" />
          <ellipse cx="43" cy="33" rx="4.2" ry="1.6" transform="rotate(-28 43 33)" fill="#25843d" />
          <ellipse cx="54" cy="33" rx="4.2" ry="1.6" transform="rotate(28 54 33)" fill="#25843d" />
          <ellipse cx="43" cy="25" rx="3.7" ry="1.4" transform="rotate(-28 43 25)" fill="#2e9344" />
          <ellipse cx="53" cy="25" rx="3.7" ry="1.4" transform="rotate(28 53 25)" fill="#2e9344" />
          <ellipse cx="44" cy="18" rx="3.0" ry="1.2" transform="rotate(-28 44 18)" fill="#43a949" />
          <ellipse cx="51" cy="18" rx="3.0" ry="1.2" transform="rotate(28 51 18)" fill="#43a949" />
          <ellipse cx="47" cy="11" rx="1.6" ry="3.0" fill="#56b84c" />
          {/* Tall center-right deep emerald frond */}
          <path d="M61 49 Q63 29 65 13" stroke="#186530" strokeWidth="1.5" fill="none" />
          <ellipse cx="57" cy="41" rx="4.1" ry="1.6" transform="rotate(-28 57 41)" fill="#186530" />
          <ellipse cx="68" cy="41" rx="4.1" ry="1.6" transform="rotate(28 68 41)" fill="#186530" />
          <ellipse cx="58" cy="34" rx="3.9" ry="1.5" transform="rotate(-28 58 34)" fill="#1e7436" />
          <ellipse cx="68" cy="34" rx="3.9" ry="1.5" transform="rotate(28 68 34)" fill="#1e7436" />
          <ellipse cx="59" cy="27" rx="3.4" ry="1.3" transform="rotate(-28 59 27)" fill="#27873e" />
          <ellipse cx="68" cy="27" rx="3.4" ry="1.3" transform="rotate(28 68 27)" fill="#27873e" />
          <ellipse cx="61" cy="20" rx="2.7" ry="1.1" transform="rotate(-28 61 20)" fill="#3ea146" />
          <ellipse cx="67" cy="20" rx="2.7" ry="1.1" transform="rotate(28 67 20)" fill="#3ea146" />
          <ellipse cx="65" cy="14" rx="1.5" ry="2.7" fill="#52b34a" />
        </>
      );

    case 'bush_oak':
      return (
        <>
          <rect width="112" height="58" fill="#1b2817" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#3a5e27" />
          <ellipse cx="36" cy="40" rx="15" ry="12" fill="#2d6b38" />
          <ellipse cx="75" cy="41" rx="14" ry="11" fill="#286032" />
          <ellipse cx="56" cy="34" rx="19" ry="15" fill="#3e8f48" />
          <circle cx="46" cy="27" r="6" fill="#63b55a" opacity="0.72" />
          <circle cx="62" cy="28" r="5" fill="#77c967" opacity="0.6" />
          <circle cx="38" cy="35" r="4" fill="#5aa852" opacity="0.7" />
        </>
      );

    case 'bush_berry_oak':
      return (
        <>
          <rect width="112" height="58" fill="#182419" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#325029" />
          <ellipse cx="36" cy="40" rx="15" ry="12" fill="#245334" />
          <ellipse cx="75" cy="40" rx="15" ry="12" fill="#1f492d" />
          <ellipse cx="56" cy="33" rx="18" ry="15" fill="#2e6d42" />
          <circle cx="48" cy="26" r="5" fill="#49935a" opacity="0.55" />
          {[
            [40, 35],
            [52, 26],
            [64, 34],
            [56, 40],
            [72, 39],
            [33, 41],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r="2.6" fill="#dc2626" stroke="#fecaca" strokeWidth="0.6" />
          ))}
        </>
      );

    case 'bush_blossom':
      return (
        <>
          <rect width="112" height="58" fill="#1c2918" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#3d612a" />
          <ellipse cx="36" cy="41" rx="15" ry="11" fill="#36753f" />
          <ellipse cx="76" cy="41" rx="14" ry="11" fill="#2f6938" />
          <ellipse cx="56" cy="34" rx="19" ry="15" fill="#4f9a58" />
          {[
            [42, 32],
            [56, 25],
            [68, 34],
            [49, 40],
            [64, 41],
          ].map(([fx, fy], idx) => (
            <g key={idx}>
              <circle cx={fx} cy={fy} r="3.4" fill="#fbcfe8" />
              <circle cx={fx} cy={fy} r="1.3" fill="#facc15" />
            </g>
          ))}
        </>
      );

    case 'plant_bush':
      return (
        <>
          <rect width="112" height="58" fill="#1f2919" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#41632c" />
          <circle cx="38" cy="40" r="13" fill="#3e7a35" />
          <circle cx="72" cy="40" r="13" fill="#376e2f" />
          <circle cx="56" cy="34" r="16" fill="#529e44" />
          <circle cx="51" cy="28" r="5" fill="#82c968" opacity="0.65" />
        </>
      );

    case 'plant_berry':
      return (
        <>
          <rect width="112" height="58" fill="#1f2719" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#3f5d2a" />
          <circle cx="40" cy="40" r="13" fill="#2f6b32" />
          <circle cx="70" cy="40" r="13" fill="#2b612e" />
          <circle cx="56" cy="34" r="15" fill="#3f8541" />
          {[
            [44, 34],
            [56, 26],
            [66, 36],
            [50, 42],
            [62, 41],
            [38, 41],
          ].map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r="2.8" fill="#ef4444" stroke="#fecaca" strokeWidth="0.6" />
          ))}
        </>
      );

    case 'plant_broadleaf':
      return (
        <>
          <rect width="112" height="58" fill="#17261d" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#2d4c33" />
          <ellipse cx="38" cy="36" rx="16" ry="8" transform="rotate(-24 38 36)" fill="#2f855a" />
          <ellipse cx="74" cy="36" rx="16" ry="8" transform="rotate(24 74 36)" fill="#276749" />
          <ellipse cx="56" cy="28" rx="11" ry="16" fill="#38a169" />
          <line x1="56" y1="16" x2="56" y2="46" stroke="#9ae6b4" strokeWidth="1.4" opacity="0.6" />
        </>
      );

    case 'plant_mushroom':
      return (
        <>
          <rect width="112" height="58" fill="#231c15" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#425d2c" />
          {/* Big mushroom */}
          <rect x="44" y="32" width="10" height="17" rx="3" fill="#f3e5d0" />
          <path d="M28 34 C28 16 70 16 70 34 Z" fill="#d97706" />
          <circle cx="42" cy="24" r="2.5" fill="#fef3c7" />
          <circle cx="56" cy="22" r="3" fill="#fef3c7" />
          {/* Small mushroom */}
          <rect x="74" y="39" width="7" height="10" rx="2" fill="#f3e5d0" />
          <path d="M64 40 C64 29 90 29 90 40 Z" fill="#ea580c" />
          <circle cx="76" cy="34" r="2" fill="#fef3c7" />
        </>
      );

    case 'flower_meadow':
    case 'flower_lavender':
    case 'flower_poppy': {
      const petalColor =
        id === 'flower_lavender' ? '#a78bfa' : id === 'flower_poppy' ? '#ef4444' : '#fbbf24';
      const centerColor =
        id === 'flower_lavender' ? '#ede9fe' : id === 'flower_poppy' ? '#1f2937' : '#ffffff';
      return (
        <>
          <rect width="112" height="58" fill="#1e2b18" />
          <path d="M0 46 L112 46 L112 58 L0 58 Z" fill="#467330" />
          {[
            [32, 26],
            [56, 20],
            [80, 27],
          ].map(([fx, fy], idx) => (
            <g key={idx}>
              <line x1={fx} y1={fy + 4} x2={fx} y2={48} stroke="#4ade80" strokeWidth="2.4" />
              {id === 'flower_lavender' ? (
                <>
                  <ellipse cx={fx} cy={fy - 4} rx="4" ry="8" fill={petalColor} />
                  <ellipse cx={fx} cy={fy - 7} rx="2.5" ry="4" fill={centerColor} opacity="0.7" />
                </>
              ) : (
                <>
                  <circle cx={fx - 5} cy={fy} r="4.5" fill={petalColor} />
                  <circle cx={fx + 5} cy={fy} r="4.5" fill={petalColor} />
                  <circle cx={fx} cy={fy - 5} r="4.5" fill={petalColor} />
                  <circle cx={fx} cy={fy + 5} r="4.5" fill={petalColor} />
                  <circle cx={fx} cy={fy} r="3" fill={centerColor} />
                </>
              )}
            </g>
          ))}
        </>
      );
    }

    case 'water_reed':
      return (
        <>
          <rect width="112" height="58" fill="#143342" />
          <rect x="0" y="38" width="112" height="20" fill="#1d6a85" />
          <path d="M36 46 Q30 24 24 12 M48 46 Q46 22 44 10 M58 46 Q62 24 68 12 M72 46 Q78 26 86 16" stroke="#74a85a" strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M18 46 Q56 42 96 46" stroke="#bae6fd" strokeWidth="1.6" fill="none" opacity="0.7" />
        </>
      );

    case 'water_cattail':
      return (
        <>
          <rect width="112" height="58" fill="#1b2d26" />
          <rect x="0" y="38" width="112" height="20" fill="#2c4c3b" />
          {[36, 56, 76].map((x, idx) => (
            <g key={idx}>
              <line x1={x} y1={48} x2={x + (idx - 1) * 4} y2={12} stroke="#6ea04c" strokeWidth="2.4" />
              <rect x={x + (idx - 1) * 3 - 3} y={16 + idx * 2} width="6" height="12" rx="3" fill="#7c4f2b" />
            </g>
          ))}
        </>
      );

    case 'water_lilypad':
      return (
        <>
          <rect width="112" height="58" fill="#175264" />
          <path d="M10 18 Q36 14 62 18 T106 16" stroke="#7dd3fc" strokeWidth="1.4" fill="none" opacity="0.45" />
          {/* Glossy lilypads */}
          <path d="M40 36 m-16 0 a16 9 0 1 0 32 0 a16 9 0 1 0 -32 0" fill="#34a853" />
          <polygon points="40,36 56,33 56,39" fill="#175264" />
          <path d="M76 34 m-14 0 a14 8 0 1 0 28 0 a14 8 0 1 0 -28 0" fill="#2e9449" />
          {/* Lotus blossom */}
          <path d="M68 30 L74 18 L80 30 Z" fill="#f9a8d4" />
          <path d="M64 31 L71 21 L75 31 Z" fill="#f472b6" />
          <path d="M75 31 L81 21 L86 31 Z" fill="#f472b6" />
        </>
      );

    case 'grass_paint':
      return (
        <>
          <rect width="112" height="58" fill="#23381b" />
          <path d="M0 44 L112 44 L112 58 L0 58 Z" fill="#467a2e" />
          {[18, 28, 38, 48, 58, 68, 78, 88, 96].map((x, idx) => (
            <path
              key={idx}
              d={`M${x} 48 Q${x - 4 + (idx % 3) * 4} 28 ${x + (idx % 2 ? 5 : -5)} ${18 + (idx % 3) * 5}`}
              stroke={idx % 2 === 0 ? '#74c648' : '#95db5b'}
              strokeWidth="3.2"
              strokeLinecap="round"
              fill="none"
            />
          ))}
        </>
      );

    case 'grass_tall':
      return (
        <>
          <rect width="112" height="58" fill="#253618" />
          <path d="M0 46 L112 46 L112 58 L0 58 Z" fill="#4c6f24" />
          {[16, 26, 36, 46, 56, 66, 76, 86, 96].map((x, idx) => (
            <path
              key={idx}
              d={`M${x} 50 Q${x + 6} 26 ${x + 12} ${8 + (idx % 3) * 4}`}
              stroke={idx % 2 === 0 ? '#84cc16' : '#bef264'}
              strokeWidth="2.8"
              strokeLinecap="round"
              fill="none"
            />
          ))}
        </>
      );

    case 'tree_erase':
      return (
        <>
          <rect width="112" height="58" fill="#291416" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#3f4b2b" />
          <g opacity="0.42">
            <rect x="52" y="30" width="8" height="20" rx="2" fill="#7c4f2b" />
            <circle cx="44" cy="26" r="12" fill="#3f7d3a" />
            <circle cx="67" cy="26" r="12" fill="#3b7536" />
            <circle cx="56" cy="18" r="14" fill="#5ca849" />
          </g>
          <circle cx="56" cy="30" r="18" fill="none" stroke="#f43f5e" strokeWidth="2.4" strokeDasharray="4 3" />
          <path d="M45 19 L67 41 M67 19 L45 41" stroke="#fda4af" strokeWidth="3.2" strokeLinecap="round" />
        </>
      );

    case 'plant_erase':
      return (
        <>
          <rect width="112" height="58" fill="#291416" />
          <path d="M0 48 L112 48 L112 58 L0 58 Z" fill="#3b5629" />
          <g opacity="0.45">
            <ellipse cx="42" cy="39" rx="13" ry="10" fill="#3e8f48" />
            <ellipse cx="70" cy="40" rx="13" ry="10" fill="#2d6b38" />
            <ellipse cx="56" cy="34" rx="16" ry="12" fill="#4f9a58" />
          </g>
          <circle cx="56" cy="31" r="18" fill="none" stroke="#f43f5e" strokeWidth="2.4" strokeDasharray="4 3" />
          <path d="M45 20 L67 42 M67 20 L45 42" stroke="#fda4af" strokeWidth="3.2" strokeLinecap="round" />
        </>
      );

    case 'water_erase':
      return (
        <>
          <rect width="112" height="58" fill="#24151c" />
          <rect x="0" y="38" width="112" height="20" fill="#185167" />
          <g opacity="0.45">
            <path d="M40 38 m-14 0 a14 7 0 1 0 28 0 a14 7 0 1 0 -28 0" fill="#34a853" />
            <line x1="74" y1="46" x2="78" y2="16" stroke="#74a85a" strokeWidth="2.6" />
          </g>
          <circle cx="56" cy="30" r="18" fill="none" stroke="#f43f5e" strokeWidth="2.4" strokeDasharray="4 3" />
          <path d="M45 19 L67 41 M67 19 L45 41" stroke="#fda4af" strokeWidth="3.2" strokeLinecap="round" />
        </>
      );

    case 'grass_erase':
      return (
        <>
          <rect width="112" height="58" fill="#4c7331" />
          <ellipse cx="56" cy="34" rx="34" ry="17" fill="#8d5b34" stroke="#f43f5e" strokeWidth="2" strokeDasharray="4 3" />
          <circle cx="48" cy="34" r="2.5" fill="#6d4323" />
          <circle cx="66" cy="31" r="2" fill="#a67044" />
        </>
      );

    default:
      return (
        <>
          <rect width="112" height="58" fill="#24150c" />
          <circle cx="56" cy="29" r="16" fill={swatch} opacity="0.85" />
        </>
      );
  }
}

/**
 * Floating hover tooltip rendered at root z-[70] so it is never clipped by panel scrollbars.
 * Automatically positions neatly beside the Left Panel, Right Panel, or below the Top Strip.
 */
export const WorldBuilderHoverTooltip: React.FC<{
  tooltip: WorldBuilderTooltipState | null;
}> = ({ tooltip }) => {
  if (!tooltip) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const cardWidth = 264;
  const estHeight = tooltip.artId || tooltip.fxTemplate ? 196 : 124;

  let left = 0;
  let top = 0;

  if (tooltip.placement === 'right') {
    left = Math.min(vw - cardWidth - 16, tooltip.anchorRect.right + 14);
    top = tooltip.anchorRect.top + tooltip.anchorRect.height / 2 - estHeight / 2;
  } else if (tooltip.placement === 'left') {
    left = Math.max(16, tooltip.anchorRect.left - cardWidth - 14);
    top = tooltip.anchorRect.top + tooltip.anchorRect.height / 2 - estHeight / 2;
  } else {
    left = tooltip.anchorRect.left + tooltip.anchorRect.width / 2 - cardWidth / 2;
    left = Math.max(16, Math.min(vw - cardWidth - 16, left));
    top = tooltip.anchorRect.bottom + 12;
  }

  top = Math.max(72, Math.min(vh - estHeight - 20, top));

  const accent = tooltip.accentHex || '#FF9F38';

  return (
    <div
      role="tooltip"
      data-testid="world-builder-hover-tooltip"
      className="fixed z-[70] pointer-events-none w-[264px] rounded-2xl border-2 shadow-[0_18px_48px_rgba(0,0,0,0.88)] overflow-hidden transition-opacity duration-150"
      style={{
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        borderColor: accent,
        background:
          'linear-gradient(180deg, rgba(44, 26, 14, 0.98) 0%, rgba(22, 12, 6, 0.99) 100%)',
      }}
    >
      {(tooltip.artId || tooltip.fxTemplate) && (
        <div className="relative w-full h-[74px] overflow-hidden border-b border-[#82542a]/60">
          <WorldBuilderToolArtwork
            id={tooltip.artId ?? ''}
            swatch={accent}
            secondarySwatch={tooltip.secondaryHex}
            fxTemplate={tooltip.fxTemplate}
            className="w-full h-full"
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(20,10,5,0) 45%, rgba(24,13,6,0.82) 100%)',
            }}
          />
        </div>
      )}
      <div className="p-3 space-y-1.5">
        <div className="flex items-center gap-2">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{
              backgroundColor: accent,
              boxShadow: `0 0 10px ${accent}`,
            }}
          />
          <div className="text-xs font-extrabold tracking-wide text-[#fff3d6]">
            {tooltip.title}
          </div>
        </div>
        <p className="text-[11.5px] leading-snug text-[#f2dfbe]">{tooltip.description}</p>
        {tooltip.tip && (
          <div className="pt-1.5 border-t border-[#7a4b24]/55 text-[10.5px] leading-snug text-[#ffbe6b] font-semibold">
            {tooltip.tip}
          </div>
        )}
      </div>
    </div>
  );
};
