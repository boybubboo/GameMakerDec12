import React from 'react';
import type { GameTemplate } from '../../types/maker';

const GREEN_PANEL = '#22402E';
const GREEN_DEEP = '#162A1E';
const GOLD_TINT = 'rgba(243, 196, 84, 0.18)';
const GOLD_TINT_STRONG = 'rgba(243, 196, 84, 0.32)';

const GreenEmbossedPlate: React.FC<{
  filterId: string;
  children: (goldGrad: string) => React.ReactNode;
}> = ({ filterId, children }) => {
  const goldGradId = `${filterId}-gold`;
  const goldFillId = `${filterId}-gold-fill`;
  return (
    <div
      className="relative w-full h-full overflow-hidden select-none"
      style={{
        background:
          'linear-gradient(180deg, #2B503A 0%, #1F3B2A 56%, #162B1E 100%)',
        boxShadow:
          'inset 0 2px 0 rgba(255,255,255,0.18), inset 0 -4px 0 rgba(8,18,12,0.55)',
      }}
    >
      <svg viewBox="0 0 320 200" aria-hidden="true" className="w-full h-full">
        <defs>
          {/* 3D embossed drop-shadow lifting golden linework off the green plate */}
          <filter id={filterId} x="-10%" y="-10%" width="120%" height="124%">
            <feDropShadow
              dx="0"
              dy="3.2"
              stdDeviation="0"
              floodColor="#09140D"
              floodOpacity="0.92"
            />
          </filter>

          {/* Raised 3D metallic gold stroke gradient (bright highlight top -> warm gold -> deep bevel bottom) */}
          <linearGradient id={goldGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFF1AC" />
            <stop offset="48%" stopColor="#F3C454" />
            <stop offset="100%" stopColor="#C48614" />
          </linearGradient>

          <linearGradient id={goldFillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FBE082" />
            <stop offset="100%" stopColor="#D69922" />
          </linearGradient>

          <pattern
            id={`${filterId}-dots`}
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="8" cy="8" r="1.15" fill="#F3C454" fillOpacity="0.09" />
          </pattern>
        </defs>

        {/* Subtle dotted recess texture */}
        <rect width="320" height="200" fill={`url(#${filterId}-dots)`} />

        {/* Recessed golden hairline frame */}
        <rect
          x="10"
          y="10"
          width="300"
          height="180"
          rx="12"
          fill="none"
          stroke="#F3C454"
          strokeOpacity="0.22"
          strokeWidth="2"
        />

        {/* Corner embossed gold rivets */}
        <g fill={`url(#${goldFillId})`} stroke="#0A150E" strokeWidth="1.2">
          <circle cx="22" cy="22" r="2.8" />
          <circle cx="298" cy="22" r="2.8" />
          <circle cx="22" cy="178" r="2.8" />
          <circle cx="298" cy="178" r="2.8" />
        </g>

        {/* Bold 3D embossed golden-yellow thick linework */}
        <g
          filter={`url(#${filterId})`}
          stroke={`url(#${goldGradId})`}
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {children(`url(#${goldFillId})`)}
        </g>
      </svg>
    </div>
  );
};

const TEMPLATE_ARTWORK_URLS: Partial<Record<string, string>> = {
  floatingIsland:
    '/assets/aistudio/f75658fd-07da-4183-bb61-11d2de5f758a_1154d82b.webp',
  platformer: '/assets/aistudio/platformer_icon.webp',
  driving:
    '/assets/aistudio/832de85b-e3b0-4b2a-bdda-546d1954b93b_d2880db5.webp',
  roguelike: '/assets/aistudio/roguelike_icon.webp',
};

export const TemplateScenePreview: React.FC<{ template: GameTemplate }> = ({
  template,
}) => {
  const artworkUrl = TEMPLATE_ARTWORK_URLS[template.id];
  if (artworkUrl) {
    return (
      <div className="relative w-full h-full overflow-hidden bg-[#0D1810] select-none flex items-center justify-center">
        <img
          src={artworkUrl}
          alt={template.name}
          draggable={false}
          className="w-full h-full object-contain block select-none transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  const fId = `emboss-green-${template.id}`;

  switch (template.id) {
    case 'blank':
      // Blank sheet of paper + chunky pencil sketching in 3D embossed gold linework
      return (
        <GreenEmbossedPlate filterId={fId}>
          {(goldSolid) => (
            <>
              {/* Blank Paper sheet */}
              <path
                d="M84 30 H194 L224 60 V168 C224 172 221 175 217 175 H91 C87 175 84 172 84 168 V37 C84 33 87 30 91 30 Z"
                fill={GREEN_PANEL}
              />
              {/* Folded corner */}
              <path
                d="M194 30 V54 C194 57 197 60 200 60 H224 Z"
                fill={GOLD_TINT_STRONG}
              />
              {/* Faint paper lines */}
              <line x1="106" y1="78" x2="178" y2="78" strokeWidth="4" strokeOpacity="0.38" />
              <line x1="106" y1="104" x2="194" y2="104" strokeWidth="4" strokeOpacity="0.38" />
              <line x1="106" y1="130" x2="162" y2="130" strokeWidth="4" strokeOpacity="0.38" />
              {/* Sketching curve */}
              <path
                d="M108 152 Q128 138 148 150"
                fill="none"
                strokeDasharray="6 7"
                strokeWidth="4"
              />
              {/* Chunky pencil */}
              <g className="tpl-scene-pencil">
                <g transform="translate(174, 122) rotate(-38)">
                  <polygon points="-24,11 0,0 0,22" fill={GREEN_DEEP} />
                  <polygon points="-24,11 -13,6 -13,16" fill={goldSolid} stroke="none" />
                  <rect x="0" y="0" width="74" height="22" fill={GREEN_PANEL} />
                  <line x1="0" y1="11" x2="74" y2="11" strokeWidth="3.5" />
                  <rect x="74" y="0" width="12" height="22" fill={GOLD_TINT_STRONG} />
                  <rect x="86" y="0" width="14" height="22" rx="4" fill={GOLD_TINT} />
                </g>
              </g>
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'floatingIsland':
      // Open World: Rolling hills, sun, pine tree, river & stone arch bridge
      return (
        <GreenEmbossedPlate filterId={fId}>
          {() => (
            <>
              <g className="tpl-scene-float">
                <circle cx="242" cy="56" r="18" fill={GOLD_TINT} />
                <line x1="242" y1="28" x2="242" y2="23" strokeWidth="4.5" />
                <line x1="270" y1="56" x2="275" y2="56" strokeWidth="4.5" />
                <line x1="262" y1="36" x2="266" y2="32" strokeWidth="4.5" />
              </g>
              <path d="M26 154 Q94 96 164 132 T294 128 V170 H26 Z" fill={GREEN_PANEL} />
              <line x1="84" y1="138" x2="84" y2="114" strokeWidth="6" />
              <polygon points="84,48 56,96 112,96" fill={GREEN_PANEL} />
              <polygon points="84,74 52,120 116,120" fill={GREEN_PANEL} />
              <path d="M124 170 Q158 144 196 144 T266 170 Z" fill={GOLD_TINT} />
              <path d="M138 148 Q182 112 226 148" fill="none" strokeWidth="6.5" />
              <path d="M148 156 Q182 128 216 156" fill="none" strokeWidth="4.5" />
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'platformer':
      // Platformer: Stepped cliff ledges, rope bridge, hopping explorer & chest
      return (
        <GreenEmbossedPlate filterId={fId}>
          {(goldSolid) => (
            <>
              <path d="M28 118 H108 V172 H28 Z" fill={GREEN_PANEL} />
              <path d="M206 98 H292 V172 H206 Z" fill={GREEN_PANEL} />
              <path d="M108 118 Q157 142 206 102" fill="none" strokeWidth="5.5" />
              <line x1="128" y1="126" x2="128" y2="118" strokeWidth="4" />
              <line x1="157" y1="132" x2="157" y2="124" strokeWidth="4" />
              <line x1="186" y1="118" x2="186" y2="110" strokeWidth="4" />
              <g className="tpl-scene-float">
                <circle cx="152" cy="70" r="14" fill={GOLD_TINT} />
                <path d="M138 106 C138 88 166 88 166 106" fill={GREEN_PANEL} />
              </g>
              <rect x="234" y="64" width="38" height="32" rx="5" fill={GREEN_PANEL} />
              <line x1="234" y1="78" x2="272" y2="78" strokeWidth="4.5" />
              <circle cx="253" cy="78" r="4.5" fill={goldSolid} stroke="none" />
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'buddies':
      // Buddies: Woodland critter + pawprint badge
      return (
        <GreenEmbossedPlate filterId={fId}>
          {(goldSolid) => (
            <>
              <g className="tpl-scene-float">
                <polygon points="80,68 94,38 116,58" fill={GREEN_PANEL} />
                <polygon points="164,68 150,38 128,58" fill={GREEN_PANEL} />
                <ellipse cx="122" cy="96" rx="46" ry="38" fill={GREEN_PANEL} />
                <path d="M122 58 V82" strokeWidth="6" />
                <circle cx="104" cy="94" r="4.5" fill={goldSolid} stroke="none" />
                <circle cx="140" cy="94" r="4.5" fill={goldSolid} stroke="none" />
                <path d="M114 110 Q122 118 130 110" fill="none" strokeWidth="4.5" />
              </g>
              <g transform="translate(216, 108)">
                <ellipse cx="22" cy="30" rx="18" ry="14" fill={GOLD_TINT} />
                <circle cx="4" cy="10" r="7" fill={GREEN_PANEL} />
                <circle cx="22" cy="4" r="7.5" fill={GREEN_PANEL} />
                <circle cx="40" cy="10" r="7" fill={GREEN_PANEL} />
              </g>
              <line x1="48" y1="164" x2="272" y2="164" strokeWidth="5.5" />
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'driving':
      // Driving: Chunky rally car + track + checkered flag
      return (
        <GreenEmbossedPlate filterId={fId}>
          {(goldSolid) => (
            <>
              <g transform="translate(214, 34)">
                <line x1="0" y1="0" x2="0" y2="74" strokeWidth="5.5" />
                <g className="tpl-scene-banner">
                  <rect x="2" y="2" width="56" height="36" rx="4" fill={GREEN_PANEL} />
                  <rect x="2" y="2" width="18" height="18" fill={goldSolid} stroke="none" />
                  <rect x="38" y="2" width="20" height="18" fill={goldSolid} stroke="none" />
                  <rect x="20" y="20" width="18" height="18" fill={goldSolid} stroke="none" />
                </g>
              </g>
              <line x1="34" y1="160" x2="286" y2="160" strokeWidth="6" />
              <line x1="42" y1="120" x2="72" y2="120" strokeWidth="4.5" />
              <line x1="34" y1="136" x2="62" y2="136" strokeWidth="4.5" />
              <g className="tpl-scene-float">
                <path
                  d="M78 138 L92 100 H156 L176 118 H212 C220 118 224 124 224 132 V142 H78 Z"
                  fill={GREEN_PANEL}
                />
                <polygon points="104,106 148,106 162,120 100,120" fill={GOLD_TINT} strokeWidth="4" />
                <circle cx="106" cy="146" r="16" fill={GREEN_DEEP} />
                <circle cx="106" cy="146" r="5" fill={goldSolid} stroke="none" />
                <circle cx="192" cy="146" r="16" fill={GREEN_DEEP} />
                <circle cx="192" cy="146" r="5" fill={goldSolid} stroke="none" />
              </g>
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'roguelike':
      // Roguelike: Torch + sword & gem relic
      return (
        <GreenEmbossedPlate filterId={fId}>
          {() => (
            <>
              <g transform="translate(80, 48)">
                <rect x="0" y="54" width="14" height="58" rx="4" fill={GREEN_PANEL} />
                <rect x="-6" y="48" width="26" height="12" rx="3" fill={GOLD_TINT_STRONG} />
                <path
                  d="M7 46 C-12 36 -10 14 7 0 C24 14 26 36 7 46 Z"
                  fill={GOLD_TINT}
                  className="tpl-scene-flame"
                />
              </g>
              <g transform="translate(184, 52)">
                <line x1="-18" y1="92" x2="54" y2="20" strokeWidth="7" />
                <line x1="32" y1="8" x2="66" y2="42" strokeWidth="6" />
                <polygon
                  points="18,46 46,66 18,108 -10,66"
                  fill={GREEN_PANEL}
                  className="tpl-scene-float"
                />
              </g>
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'rpg':
      // Isometric RPG: Sword behind Heraldic Shield + Star
      return (
        <GreenEmbossedPlate filterId={fId}>
          {() => (
            <>
              <line x1="160" y1="24" x2="160" y2="176" strokeWidth="7" />
              <line x1="126" y1="148" x2="194" y2="148" strokeWidth="6.5" />
              <path
                d="M108 52 H212 V102 C212 138 160 162 160 162 C160 162 108 138 108 102 Z"
                fill={GREEN_PANEL}
              />
              <path
                d="M160 72 L170 92 L192 95 L176 110 L180 132 L160 121 L140 132 L144 110 L128 95 L150 92 Z"
                fill={GOLD_TINT_STRONG}
                strokeWidth="4.2"
              />
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'adventure':
      // Castle Adventure: Twin towers, gate, pennant & floating key
      return (
        <GreenEmbossedPlate filterId={fId}>
          {() => (
            <>
              <rect x="64" y="76" width="44" height="92" fill={GREEN_PANEL} />
              <rect x="212" y="76" width="44" height="92" fill={GREEN_PANEL} />
              <rect x="108" y="92" width="104" height="76" fill={GREEN_DEEP} />
              <polygon points="56,76 86,38 116,76" fill={GREEN_PANEL} />
              <polygon points="204,76 234,38 264,76" fill={GREEN_PANEL} />
              <polygon points="86,26 112,32 86,38" fill={GOLD_TINT_STRONG} className="tpl-scene-banner" />
              <path d="M138 168 V126 C138 110 182 110 182 126 V168 Z" fill={GOLD_TINT} />
              <g className="tpl-scene-float">
                <circle cx="144" cy="58" r="10" fill={GREEN_PANEL} />
                <line x1="154" y1="58" x2="182" y2="58" strokeWidth="5.5" />
                <line x1="172" y1="58" x2="172" y2="68" strokeWidth="5" />
                <line x1="180" y1="58" x2="180" y2="68" strokeWidth="5" />
              </g>
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'quest':
      // Village Quest: Cottage + smoke + "!" quest bubble
      return (
        <GreenEmbossedPlate filterId={fId}>
          {(goldSolid) => (
            <>
              <circle cx="108" cy="52" r="7" fill={GOLD_TINT} strokeWidth="4" className="tpl-scene-smoke" />
              <rect x="98" y="64" width="18" height="34" fill={GREEN_PANEL} />
              <rect x="82" y="108" width="94" height="60" rx="5" fill={GREEN_PANEL} />
              <polygon points="68,110 129,64 190,110" fill={GREEN_DEEP} />
              <rect x="118" y="132" width="22" height="36" rx="3" fill={GOLD_TINT} />
              <g className="tpl-scene-float">
                <circle cx="228" cy="76" r="28" fill={GREEN_PANEL} />
                <line x1="228" y1="62" x2="228" y2="78" strokeWidth="6" />
                <circle cx="228" cy="90" r="4" fill={goldSolid} stroke="none" />
              </g>
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'dungeon':
      // Dungeon: Arch doorway, twin torches & keyhole
      return (
        <GreenEmbossedPlate filterId={fId}>
          {(goldSolid) => (
            <>
              <g>
                <rect x="58" y="96" width="12" height="36" rx="3" fill={GREEN_PANEL} />
                <path d="M64 94 C50 84 52 66 64 56 C76 66 78 84 64 94 Z" fill={GOLD_TINT} className="tpl-scene-flame" />
              </g>
              <g>
                <rect x="250" y="96" width="12" height="36" rx="3" fill={GREEN_PANEL} />
                <path d="M256 94 C242 84 244 66 256 56 C268 66 270 84 256 94 Z" fill={GOLD_TINT} className="tpl-scene-flame" />
              </g>
              <path d="M108 170 V92 C108 50 212 50 212 92 V170 Z" fill={GREEN_PANEL} />
              <path d="M126 170 V98 C126 70 194 70 194 98 V170 Z" fill={GREEN_DEEP} />
              <circle cx="160" cy="116" r="10" fill={goldSolid} stroke="none" />
              <polygon points="154,122 166,122 169,144 151,144" fill={goldSolid} stroke="none" />
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'dungeonBuilder':
      // Dungeon Builder: Crisp isometric stacked blocks snapping together
      return (
        <GreenEmbossedPlate filterId={fId}>
          {() => (
            <>
              <g>
                <polygon points="94,116 128,98 162,116 128,134" fill={GOLD_TINT} />
                <polygon points="94,116 128,134 128,166 94,148" fill={GREEN_PANEL} />
                <polygon points="128,134 162,116 162,148 128,166" fill={GREEN_DEEP} />
              </g>
              <g>
                <polygon points="162,116 196,98 230,116 196,134" fill={GOLD_TINT} />
                <polygon points="162,116 196,134 196,166 162,148" fill={GREEN_PANEL} />
                <polygon points="196,134 230,116 230,148 196,166" fill={GREEN_DEEP} />
              </g>
              <g className="tpl-scene-block">
                <polygon points="128,60 162,42 196,60 162,78" fill={GOLD_TINT_STRONG} />
                <polygon points="128,60 162,78 162,110 128,92" fill={GREEN_PANEL} />
                <polygon points="162,78 196,60 196,92 162,110" fill={GREEN_DEEP} />
              </g>
            </>
          )}
        </GreenEmbossedPlate>
      );

    case 'scifi':
    default:
      // Sci-Fi Base: Hovering saucer/drone, ringed planet & crisp stars
      return (
        <GreenEmbossedPlate filterId={fId}>
          {(goldSolid) => (
            <>
              <circle cx="242" cy="56" r="18" fill={GREEN_PANEL} />
              <ellipse cx="242" cy="56" rx="34" ry="8" transform="rotate(-18 242 56)" fill="none" strokeWidth="4.5" />
              <line x1="68" y1="46" x2="68" y2="62" strokeWidth="4.5" />
              <line x1="60" y1="54" x2="76" y2="54" strokeWidth="4.5" />
              <path d="M28 158 Q104 128 160 144 T292 140 V170 H28 Z" fill={GREEN_PANEL} />
              <g className="tpl-scene-drone">
                <path d="M126 96 C126 68 194 68 194 96 Z" fill={GREEN_PANEL} />
                <ellipse cx="160" cy="102" rx="54" ry="16" fill={GREEN_DEEP} />
                <circle cx="134" cy="102" r="4.5" fill={goldSolid} stroke="none" />
                <circle cx="160" cy="104" r="4.5" fill={goldSolid} stroke="none" />
                <circle cx="186" cy="102" r="4.5" fill={goldSolid} stroke="none" />
              </g>
            </>
          )}
        </GreenEmbossedPlate>
      );
  }
};
