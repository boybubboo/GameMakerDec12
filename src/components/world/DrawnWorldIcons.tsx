import React from 'react';

export interface DrawnIconProps {
  size?: number;
  className?: string;
  accent?: string;
  active?: boolean;
}

/** Studio pine-and-sparkle badge icon */
export const DrawnStudioBadgeIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M12 3L6.5 11H10L5.5 17H18.5L14 11H17.5L12 3Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M12 17V21" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M8.5 21H15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** Major Tab: World (mountain island + rising sun) */
export const DrawnWorldIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <circle cx="17.5" cy="6.5" r="2.5" stroke="currentColor" strokeWidth="1.9" />
    <path
      d="M3 18.5L8.5 9.5L13 15.5L15.8 12.2L21 18.5H3Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M2.5 21C6 19.8 9.5 19.8 12 20.6C14.8 21.4 18 21.2 21.5 20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** Major Tab: Cast (friendly characters) */
export const DrawnCastIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <circle cx="9.5" cy="8" r="3.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="2" />
    <path d="M3.5 19.5C3.5 16.2 6.2 14 9.5 14C12.8 14 15.5 16.2 15.5 19.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="17" cy="9.5" r="2.5" stroke="currentColor" strokeWidth="1.8" />
    <path d="M16 14.5C18.5 14.8 20.5 16.6 20.5 19.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** Major Tab: Motion (sparkling movement / star trail) */
export const DrawnMotionIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M14 4L15.6 8.4L20 10L15.6 11.6L14 16L12.4 11.6L8 10L12.4 8.4L14 4Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M4 13H8M3 17H10M6 20H12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** Major Tab: Logic (lightning / puzzle rule spark) */
export const DrawnLogicIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M13 3L5.5 13.5H12L11 21L18.5 10.5H12L13 3Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Major Tab: Audio (cheerful music note) */
export const DrawnAudioIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path d="M10 17V6L19 4.5V15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="7.5" cy="17.5" r="2.8" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="2" />
    <circle cx="16.5" cy="15.5" r="2.8" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="2" />
  </svg>
);

/** Major Tab: Interface (game HUD / heart + bar) */
export const DrawnInterfaceIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <rect x="3" y="4.5" width="18" height="15" rx="3.5" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="2" />
    <path d="M7.5 10.2C7.5 9.2 8.3 8.5 9.2 8.5C9.8 8.5 10.3 8.8 10.6 9.3C10.9 8.8 11.4 8.5 12 8.5C12.9 8.5 13.7 9.2 13.7 10.2C13.7 11.8 10.6 13.7 10.6 13.7C10.6 13.7 7.5 11.8 7.5 10.2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M7.5 16H16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** Play Rocket / Game CTA icon */
export const DrawnRocketPlayIcon: React.FC<DrawnIconProps> = ({
  size = 18,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M7 5.2L19 12L7 18.8V5.2Z"
      fill="currentColor"
      fillOpacity="0.25"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
  </svg>
);

/** World Map Tool: Paint Land (paintbrush + golden island) */
export const DrawnPaintLandIcon: React.FC<DrawnIconProps> = ({
  size = 26,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
    <path
      d="M4 21.5C6.5 16.2 11.5 15.2 15.8 16.5C19.5 17.6 22 18.4 24 21.5C19.5 23.2 9.5 23.2 4 21.5Z"
      fill="#F3C454"
      fillOpacity="0.85"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M19.8 4.6L23.4 8.2L14.5 17.1L10.3 17.7L10.9 13.5L19.8 4.6Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <path d="M17.2 7.2L20.8 10.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

/** World Map Tool: Ocean Eraser (waves + eraser) */
export const DrawnOceanEraseIcon: React.FC<DrawnIconProps> = ({
  size = 26,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
    <path
      d="M3.5 17.5C6 15.2 8.5 15.2 10.8 17.5C13 19.7 15.3 19.7 17.5 17.5C19.8 15.2 22.2 15.2 24.5 17.5"
      stroke="#38BDF8"
      strokeWidth="2.3"
      strokeLinecap="round"
    />
    <path
      d="M5 22C7.3 20 9.6 20 11.8 22C14 24 16.2 24 18.4 22C20.6 20 22.8 20 24.5 21.6"
      stroke="#38BDF8"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path
      d="M13 5.5L19.5 12L15.2 15.5L9.5 15.5L7.5 11.5L13 5.5Z"
      fill="#F87171"
      fillOpacity="0.35"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
  </svg>
);

/** World Map Tool: Pick / Select Land (friendly pointing hand) */
export const DrawnPickHandIcon: React.FC<DrawnIconProps> = ({
  size = 26,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
    <path
      d="M12.5 5.5C12.5 4.4 13.4 3.5 14.5 3.5C15.6 3.5 16.5 4.4 16.5 5.5V12.5H18C19.1 12.5 20 13.4 20 14.5V15.5C21.1 15.5 22 16.4 22 17.5V19C22 22.3 19.3 24.5 15.8 24.5H12.8C10.2 24.5 8 22.9 7 20.5L4.8 15.4C4.3 14.3 4.8 13.1 5.9 12.6C6.9 12.2 8.1 12.6 8.6 13.6L10.5 16.8V5.5Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** World Map Tool: Color Land (flag on island hill) */
export const DrawnFlagLandIcon: React.FC<DrawnIconProps> = ({
  size = 26,
  className = '',
  accent = '#2BB673',
}) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
    <path
      d="M4.5 22.5C7.2 18.2 10.8 17 14 17C17.2 17 20.8 18.2 23.5 22.5H4.5Z"
      fill="#F3C454"
      fillOpacity="0.65"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M13 17V5.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    <path
      d="M13 5.5L22.5 8.5L13 12.2V5.5Z"
      fill={accent}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
  </svg>
);

/** World Map Tool: Clear Land Tint (broom / sparkle clear) */
export const DrawnClearTintIcon: React.FC<DrawnIconProps> = ({
  size = 26,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
    <path d="M17.5 4.5L13.5 12" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    <path
      d="M9.5 12.5L17.5 14.5L15.5 22.5C12.5 22.8 9.2 21.8 6.5 19.5L9.5 12.5Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <path d="M21 7.5L21.7 9.3L23.5 10L21.7 10.7L21 12.5L20.3 10.7L18.5 10L20.3 9.3L21 7.5Z" fill="currentColor" />
  </svg>
);

/** World Map Tool: Add New Island */
export const DrawnAddIslandIcon: React.FC<DrawnIconProps> = ({
  size = 26,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
    <path
      d="M4 21.5C6.8 17.4 10.4 16.5 14 16.5C17.6 16.5 21.2 17.4 24 21.5H4Z"
      fill="#2BB673"
      fillOpacity="0.35"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <circle cx="14" cy="9.5" r="5" fill="#2BB673" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.9" />
    <path d="M14 7V12M11.5 9.5H16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

/** 2D Treasure Map Icon */
export const DrawnMap2DIcon: React.FC<DrawnIconProps> = ({
  size = 18,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M3.5 6L9 3.8L15 6.2L20.5 4V18L15 20.2L9 17.8L3.5 20V6Z"
      fill="currentColor"
      fillOpacity="0.14"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M9 4V17.8M15 6.2V20" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

/** 3D Cube View Icon */
export const DrawnCube3DIcon: React.FC<DrawnIconProps> = ({
  size = 18,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M12 3L20 7.5V16.5L12 21L4 16.5V7.5L12 3Z"
      fill="currentColor"
      fillOpacity="0.14"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M12 12L20 7.5M12 12L4 7.5M12 12V21" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);

/** Fog Cloud Icon */
export const DrawnFogCloudIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M6.5 15.5H17.5C19.4 15.5 21 14 21 12.1C21 10.3 19.6 8.8 17.8 8.7C17.1 6.3 14.9 4.5 12.2 4.5C9.1 4.5 6.6 6.8 6.3 9.8C4.4 10.1 3 11.7 3 13.6C3 14.7 4.6 15.5 6.5 15.5Z"
      fill="currentColor"
      fillOpacity="0.15"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <path d="M5 19H14M16.5 19H19.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

/** Save Stone / Plinth Icon */
export const DrawnSavePlinthIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M8.5 5.5L12 3L15.5 5.5L16.5 17H7.5L8.5 5.5Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
    />
    <rect x="5" y="17" width="14" height="3.5" rx="1.2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.9" />
    <circle cx="12" cy="10" r="1.7" fill="currentColor" />
  </svg>
);

/** Lightbulb Tip Icon */
export const DrawnLightbulbIcon: React.FC<DrawnIconProps> = ({
  size = 18,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M9 17.5H15M9.5 20.5H14.5M12 3.5C8.7 3.5 6 6.1 6 9.3C6 11.4 7.1 13.2 8.8 14.2C9.2 14.5 9.5 15 9.5 15.6V17.5H14.5V15.6C14.5 15 14.8 14.5 15.2 14.2C16.9 13.2 18 11.4 18 9.3C18 6.1 15.3 3.5 12 3.5Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/** Friendly Paint Brush Icon for Bottom Bar */
export const DrawnBrushModeIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M18.4 3.6C19.2 4.4 19.2 5.7 18.4 6.5L11.8 13.1L8.9 10.2L15.5 3.6C16.3 2.8 17.6 2.8 18.4 3.6Z"
      fill="#F3C454"
      fillOpacity="0.35"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path
      d="M8.9 10.2L11.8 13.1C10.9 15.2 9.4 16.5 6.8 16.8C5.4 17 4.2 16.4 3.5 15.5C4.5 14.8 5 13.8 5.3 12.6C5.7 10.8 7 9.8 8.9 10.2Z"
      fill="#2BB673"
      fillOpacity="0.45"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M5 19.5C7.5 19.8 10.5 19.8 13.5 19" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
  </svg>
);

/** Pan Hand / 4-Way Move Icon for Bottom Bar */
export const DrawnPanModeIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path d="M12 3V21M3 12H21" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M9.2 5.8L12 3L14.8 5.8" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M9.2 18.2L12 21L14.8 18.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M5.8 9.2L3 12L5.8 14.8" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M18.2 9.2L21 12L18.2 14.8" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** 3D Orbit Rotate Icon for Bottom Bar */
export const DrawnRotateModeIcon: React.FC<DrawnIconProps> = ({
  size = 20,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <path
      d="M4.5 11.5C4.5 7.4 7.9 4 12 4C15.1 4 17.8 5.8 19 8.5"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <path d="M19.5 4.8V8.8H15.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    <path
      d="M19.5 12.5C19.5 16.6 16.1 20 12 20C8.9 20 6.2 18.2 5 15.5"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <path d="M4.5 19.2V15.2H8.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Fat Graphic Sculpt Land Brush Icons (RAISE, LOWER, SMOOTH, FLATTEN, BUMPY, CRACKS, ERODE) */
export const DrawnSculptBrushIcon: React.FC<{
  kind: 'raise' | 'lower' | 'smooth' | 'flatten' | 'bumpy' | 'sculptCracks' | 'erode' | 'weatherAll';
  size?: number;
  className?: string;
}> = ({ kind, size = 40, className = '' }) => {
  switch (kind) {
    case 'raise':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="2" y="2" width="40" height="40" rx="10" fill="#172A1E" fillOpacity="0.4" />
          <path
            d="M5 35C10 35 13 21 22 21C31 21 34 35 39 35H5Z"
            fill="#A67B4B"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M22 17V7M17.5 11.2L22 6.8L26.5 11.2" stroke="#F3C454" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'lower':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="2" y="2" width="40" height="40" rx="10" fill="#172A1E" fillOpacity="0.4" />
          <path
            d="M5 22H12C15 22 16.5 33 22 33C27.5 33 29 22 32 22H39V36H5V22Z"
            fill="#8D653A"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M22 7V19M17.5 14.8L22 19.2L26.5 14.8" stroke="#38BDF8" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'smooth':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="2" y="2" width="40" height="40" rx="10" fill="#172A1E" fillOpacity="0.4" />
          <path
            d="M6 17L11 11L16 18L22 9L28 18L33 11L38 17"
            stroke="currentColor"
            strokeOpacity="0.42"
            strokeWidth="2"
            strokeDasharray="2.5 2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M5 34C10 34 14 23 22 23C30 23 34 34 39 34H5Z"
            fill="#2BB673"
            fillOpacity="0.55"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'flatten':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="2" y="2" width="40" height="40" rx="10" fill="#172A1E" fillOpacity="0.4" />
          <path
            d="M5 35L12 22H32L39 35H5Z"
            fill="#B78954"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M7 16H37" stroke="#F3C454" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M14 11L14 16M30 11L30 16" stroke="#F3C454" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'bumpy':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="2" y="2" width="40" height="40" rx="10" fill="#172A1E" fillOpacity="0.4" />
          <path
            d="M5 35L9 25L13 28L18 16L22 23L27 14L31 25L35 21L39 35H5Z"
            fill="#9E7344"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M18 16L20 26M27 14L25 27" stroke="#F3C454" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'sculptCracks':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="2" y="2" width="40" height="40" rx="10" fill="#172A1E" fillOpacity="0.4" />
          {/* 3D Terrain Slope with Carved Physical V-Crevice Cracks */}
          <path
            d="M5 35L11 19L19 16L22 28L25 15L33 18L39 35H5Z"
            fill="#A67B4B"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M22 14L19.5 23L22 33L24.5 23L22 14Z"
            fill="#1A120B"
            stroke="#F3C454"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M19.5 22L13 26M24.5 22L31 26" stroke="#1A120B" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'erode':
    case 'weatherAll':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="2" y="2" width="40" height="40" rx="10" fill="#172A1E" fillOpacity="0.4" />
          <path
            d="M5 35L16 15L23 22L29 14L39 35H5Z"
            fill="#7D6B57"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M16 16C17 22 15 28 12 34M29 15C28 21 30 28 33 34" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M12 8V11M22 6V10M32 8V11" stroke="#38BDF8" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
  }
};

/** 4 Brush Tip Shape Profile Icons (Smooth, Dome, Peak, Plateau) */
export const DrawnBrushTipShapeIcon: React.FC<{
  shape: 'smooth' | 'dome' | 'peak' | 'plateau';
  size?: number;
  className?: string;
}> = ({ shape, size = 30, className = '' }) => {
  switch (shape) {
    case 'smooth':
      return (
        <svg width={size} height={size} viewBox="0 0 36 26" fill="none" aria-hidden="true" className={className}>
          <path
            d="M3 22C9 22 11 6 18 6C25 6 27 22 33 22"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'dome':
      return (
        <svg width={size} height={size} viewBox="0 0 36 26" fill="none" aria-hidden="true" className={className}>
          <path
            d="M4 22C4 11 10 5 18 5C26 5 32 11 32 22"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'peak':
      return (
        <svg width={size} height={size} viewBox="0 0 36 26" fill="none" aria-hidden="true" className={className}>
          <path
            d="M4 22L18 4L32 22"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'plateau':
      return (
        <svg width={size} height={size} viewBox="0 0 36 26" fill="none" aria-hidden="true" className={className}>
          <path
            d="M4 22L11 7H25L32 22"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};

/** Fat Graphic Paint Texture Swatch Icons */
export const DrawnTextureBrushIcon: React.FC<{
  texture:
    | 'selectTexture'
    | 'grass'
    | 'dirt'
    | 'soil'
    | 'sand'
    | 'rocks'
    | 'snow'
    | 'cracks'
    | 'moss'
    | 'pebbles'
    | 'leaves'
    | 'mud';
  size?: number;
  className?: string;
}> = ({ texture, size = 40, className = '' }) => {
  switch (texture) {
    case 'selectTexture':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#2A1C11" stroke="#FF8C24" strokeWidth="2.4" />
          <ellipse
            cx="21"
            cy="27"
            rx="12"
            ry="7.5"
            fill="#FF8C24"
            fillOpacity="0.35"
            stroke="#FF9E3D"
            strokeWidth="2.2"
            strokeDasharray="3 2.5"
          />
          <path
            d="M28 9L34 15L22 27L16 27L16 21L28 9Z"
            fill="#F3C454"
            stroke="#FFF7E6"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path d="M12 11L13.2 13.8L16 15L13.2 16.2L12 19L10.8 16.2L8 15L10.8 13.8L12 11Z" fill="#FF9E3D" />
        </svg>
      );
    case 'grass':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#2A8F4E" stroke="currentColor" strokeWidth="2.2" />
          <path d="M3 29C12 26 28 26 41 29V33C41 37.4 37.4 41 33 41H11C6.6 41 3 37.4 3 33V29Z" fill="#7D5632" />
          <path d="M11 25L9 15M15 25L16 13M22 25L21 14M28 25L30 14M33 25L35 16" stroke="#8CF09F" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      );
    case 'dirt':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#9E6E3E" stroke="currentColor" strokeWidth="2.2" />
          <path d="M8 16C14 14 22 18 35 15M9 28C17 25 27 30 36 26" stroke="#6E4720" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="14" cy="21" r="1.8" fill="#D5A670" />
          <circle cx="29" cy="21" r="2" fill="#6E4720" />
          <circle cx="21" cy="33" r="1.8" fill="#D5A670" />
        </svg>
      );
    case 'soil':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#52341E" stroke="currentColor" strokeWidth="2.2" />
          <path d="M8 15H36M8 22H36M8 29H36" stroke="#331E0F" strokeWidth="3" strokeLinecap="round" />
          <circle cx="13" cy="18" r="2.2" fill="#7A5030" />
          <circle cx="27" cy="25" r="2.4" fill="#7A5030" />
          <circle cx="18" cy="33" r="2" fill="#7A5030" />
        </svg>
      );
    case 'sand':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#E6C27A" stroke="currentColor" strokeWidth="2.2" />
          <path d="M8 17C14 14 20 20 26 17C30 15 33 16 36 17" stroke="#B58B43" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M8 27C14 24 20 30 26 27C30 25 33 26 36 27" stroke="#B58B43" strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="15" cy="12" r="1.4" fill="#9E7432" />
          <circle cx="30" cy="33" r="1.5" fill="#9E7432" />
        </svg>
      );
    case 'rocks':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#6F7880" stroke="currentColor" strokeWidth="2.2" />
          <path d="M8 31L15 16L24 21L30 13L37 31H8Z" fill="#95A0A8" stroke="#394046" strokeWidth="2" strokeLinejoin="round" />
          <path d="M15 16L19 31M30 13L26 31" stroke="#394046" strokeWidth="1.8" />
        </svg>
      );
    case 'snow':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#E8F4FA" stroke="currentColor" strokeWidth="2.2" />
          <path d="M6 31C11 26 17 29 22 25C27 29 33 26 38 31V36H6V31Z" fill="#BAE0F5" />
          <path d="M22 10V22M16 16H28M17.8 11.8L26.2 20.2M26.2 11.8L17.8 20.2" stroke="#3B82F6" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'cracks':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#7D7365" stroke="currentColor" strokeWidth="2.2" />
          <path d="M22 7L18 17L25 23L19 37" stroke="#1E1B18" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M18 17L10 21M25 23L34 20M21 29L31 33" stroke="#1E1B18" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'moss':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#4A7C3B" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="15" cy="24" r="7" fill="#6BB34F" />
          <circle cx="26" cy="21" r="8" fill="#5CA143" />
          <circle cx="29" cy="28" r="6" fill="#7EC85E" />
        </svg>
      );
    case 'pebbles':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#786A58" stroke="currentColor" strokeWidth="2.2" />
          <ellipse cx="15" cy="16" rx="6" ry="4.5" fill="#A9B0B5" stroke="#3E4347" strokeWidth="1.8" />
          <ellipse cx="29" cy="17" rx="5.5" ry="4" fill="#8E969C" stroke="#3E4347" strokeWidth="1.8" />
          <ellipse cx="21" cy="26" rx="7" ry="4.8" fill="#C2B59B" stroke="#3E4347" strokeWidth="1.8" />
          <ellipse cx="12" cy="31" rx="4.5" ry="3.2" fill="#8E969C" stroke="#3E4347" strokeWidth="1.6" />
          <ellipse cx="32" cy="30" rx="5" ry="3.6" fill="#A9B0B5" stroke="#3E4347" strokeWidth="1.6" />
        </svg>
      );
    case 'leaves':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#6E4928" stroke="currentColor" strokeWidth="2.2" />
          <path d="M12 28C12 19 21 13 30 14C29 23 23 30 12 28Z" fill="#E07A2E" stroke="#3B2310" strokeWidth="1.8" />
          <path d="M13 27L26 17" stroke="#F6C453" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="31" cy="29" r="3.5" fill="#D9A438" />
        </svg>
      );
    case 'mud':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#3D2A1D" stroke="currentColor" strokeWidth="2.2" />
          <ellipse cx="22" cy="24" rx="13" ry="7" fill="#593E2B" />
          <path d="M14 23C18 21 25 21 29 23" stroke="#78B7D9" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
  }
};

/** Fat Graphic Water / River Brush Icons */
export const DrawnWaterBrushIcon: React.FC<{
  kind: 'carveRiver' | 'paintWaterLake' | 'autoLayerRiver';
  size?: number;
  className?: string;
}> = ({ kind, size = 40, className = '' }) => {
  switch (kind) {
    case 'carveRiver':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#2A6E3F" stroke="currentColor" strokeWidth="2.2" />
          <path
            d="M17 4C12 13 28 21 20 40H29C37 21 21 13 26 4H17Z"
            fill="#38BDF8"
            stroke="#9E6E3E"
            strokeWidth="2.5"
          />
        </svg>
      );
    case 'paintWaterLake':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#2A6E3F" stroke="currentColor" strokeWidth="2.2" />
          <ellipse cx="22" cy="23" rx="13" ry="9.5" fill="#2596D4" stroke="#D9B777" strokeWidth="2.4" />
          <path d="M15 22C18 20.5 21 20.5 24 22M18 26C21 24.8 24 24.8 27 26" stroke="#BAE6FD" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'autoLayerRiver':
      return (
        <svg width={size} height={size} viewBox="0 0 44 44" fill="none" aria-hidden="true" className={className}>
          <rect x="3" y="3" width="38" height="38" rx="10" fill="#172A1E" stroke="currentColor" strokeWidth="2.2" />
          {/* Top green grass overhang lips */}
          <path d="M4 14H15C16.5 14 17.5 16.5 15.5 17.5H4V14ZM40 14H29C27.5 14 26.5 16.5 28.5 17.5H40V14Z" fill="#2BB673" />
          {/* Dirt slopes going down */}
          <path d="M4 17.5H14L18 31H26L30 17.5H40V37H4V17.5Z" fill="#8C5D32" />
          {/* Blue water in channel */}
          <path d="M14.5 19H29.5L26.5 30H17.5L14.5 19Z" fill="#38BDF8" fillOpacity="0.78" />
          {/* Pebbles at bottom of riverbed */}
          <circle cx="19" cy="30.5" r="2" fill="#C2B59B" />
          <circle cx="22.5" cy="31" r="2.2" fill="#A9B0B5" />
          <circle cx="25.5" cy="30.5" r="1.9" fill="#C2B59B" />
        </svg>
      );
  }
};

/** Local View Close-Up Follow Camera Icon */
export const DrawnLocalViewIcon: React.FC<DrawnIconProps> = ({
  size = 18,
  className = '',
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
    <circle cx="10.5" cy="10.5" r="6.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="2.1" />
    <path d="M6.5 12.5L9.2 8.8L11.5 11.2L13.2 9.5L14.8 12.5H6.5Z" fill="currentColor" fillOpacity="0.45" />
    <path d="M15.5 15.5L20.5 20.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

export const EMBOSSED_TAB_BASE =
  'border-[3px] transition-all active:translate-y-[1px]';

export const EMBOSSED_TAB_YELLOW =
  'bg-[#F3C454] hover:bg-[#F7CF6A] border-[#2F503B] text-[#171C18] uppercase font-black tracking-wide shadow-[inset_0_2px_0_rgba(255,255,255,0.72),inset_0_-3px_0_rgba(168,112,12,0.45),0_4px_0_rgba(10,20,14,0.5)]';

export const EMBOSSED_TAB_DARK =
  'bg-[#F1F7EF] dark:bg-[#243C2E] hover:bg-[#F8FCF7] dark:hover:bg-[#2D4A39] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] font-extrabold shadow-[inset_0_2px_0_rgba(255,255,255,0.28),inset_0_-3px_0_rgba(0,0,0,0.34),0_4px_0_rgba(10,20,14,0.48)]';

export const EMBOSSED_TAB_DARKER =
  'bg-[#E4EFE2] dark:bg-[#17291E] hover:bg-[#EDF4EB] dark:hover:bg-[#1E3527] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] font-extrabold shadow-[inset_0_2px_0_rgba(255,255,255,0.2),inset_0_-3px_0_rgba(0,0,0,0.42),0_4px_0_rgba(10,20,14,0.5)]';

export const EMBOSSED_TAB_GREEN =
  'bg-[#2BB673] hover:bg-[#23A064] border-[#264733] text-white font-black shadow-[inset_0_2px_0_rgba(255,255,255,0.4),inset_0_-3px_0_rgba(15,82,48,0.45),0_4px_0_rgba(10,20,14,0.5)]';

export const EMBOSSED_PANEL_CLASS =
  'bg-[#E6F0E4] dark:bg-[#15251B] border-[3px] border-[#365B43] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_5px_0_rgba(10,20,14,0.45)]';

