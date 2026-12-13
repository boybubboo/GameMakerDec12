import React from 'react';
import { Home } from 'lucide-react';
import type { CottagePieceId } from '../../types/maker';

/**
 * Handcrafted minimal architectural silhouette icons for cottage building pieces.
 */
export function PieceGlyph({ pieceId }: { pieceId: CottagePieceId }) {
  const stroke = 'currentColor';
  switch (pieceId) {
    case 'cottageFoundation':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 15l10-5 10 5-10 5-10-5z" />
          <path d="M4 15v5l10 5 10-5v-5" />
          <path d="M14 20v5" />
        </svg>
      );
    case 'cottageWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="20" height="16" rx="1" />
          <path d="M14 6v16M4 14h20M4 6l10 8M24 6l-10 8" strokeOpacity="0.65" />
        </svg>
      );
    case 'cottageHalfWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="13" width="20" height="9" rx="1" />
          <path d="M3 13h22M14 13v9" strokeOpacity="0.7" />
          <path d="M9 13l5 4.5L19 13" strokeOpacity="0.55" />
        </svg>
      );
    case 'archedWindowWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="20" height="16" rx="1" />
          <path d="M10 18v-5a4 4 0 0 1 8 0v5z" />
          <path d="M14 9v9M10 14h8" />
        </svg>
      );
    case 'cottageLoftWindow':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="13" width="20" height="9" rx="1" />
          <rect x="9" y="15" width="10" height="5" rx="0.5" />
          <path d="M14 15v5M9 17.5h10" strokeOpacity="0.75" />
        </svg>
      );
    case 'archedDoorway':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 23V12a6 6 0 0 1 12 0v11" />
          <path d="M5 23h18" />
          <circle cx="16.5" cy="16.5" r="0.9" fill={stroke} />
        </svg>
      );
    case 'hobbitDoor':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="14" cy="15" r="8" />
          <circle cx="14" cy="15" r="1.2" fill={stroke} />
          <path d="M10 8.5v13M18 8.5v13" strokeOpacity="0.55" />
        </svg>
      );
    case 'cottageTurret':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 7c0-1.5 12-1.5 12 0v15c0 1.5-12 1.5-12 0V7z" />
          <path d="M12.5 13h3v3h-3z" />
        </svg>
      );
    case 'timberBeamPost':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 4v20M9 9l5-3 5 3M10 24h8" />
        </svg>
      );
    case 'mossyThatchRoof':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 19c4-6 7-11 11-11s7 5 11 11c-2.5 1.5-19.5 1.5-22 0z" />
          <path d="M7 15c3 1 11 1 14 0" strokeOpacity="0.6" />
        </svg>
      );
    case 'scallopedSlateRoof':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 20Q14 4 25 20" />
          <path d="M6 19c1.5 1.5 3.5 1.5 5 0 1.5 1.5 3.5 1.5 5 0 1.5 1.5 3.5 1.5 5 0" />
        </svg>
      );
    case 'cottageGable':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 21L14 7l10 14H4z" />
          <rect x="12" y="14" width="4" height="4" />
        </svg>
      );
    case 'eyebrowDormer':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19c2-6 5-9 10-9s8 3 10 9" />
          <circle cx="14" cy="16" r="3" />
        </svg>
      );
    case 'roofGableWindow':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 14l9-7 9 7" />
          <path d="M8 12v9h12v-9" />
          <rect x="11" y="14" width="6" height="5" />
          <path d="M14 14v5" />
        </svg>
      );
    case 'conicalTurretRoof':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 4c-2 6-5 12-8 17h16c-3-5-6-11-8-17z" />
          <circle cx="14" cy="3.5" r="1" fill={stroke} />
        </svg>
      );
    case 'stoneChimney':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 23l1-12h6l1 12H10z" />
          <path d="M10 11h8M14 8c0-2 2-2 2-4" />
        </svg>
      );
    case 'timberPorchShelter':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 13l10-6 10 6" />
          <path d="M7 12v11M21 12v11M14 10v3" />
        </svg>
      );
    case 'stonePorchSteps':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21h18v-4H8v-4h15V9H11v4" />
        </svg>
      );
    case 'windowFlowerBox':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 15h16l-1.5 6h-13L6 15z" />
          <path d="M10 15c0-3 2-5 4-5s4 2 4 5M8 15c0-2 1-4 2-4M20 15c0-2-1-4-2-4" />
        </svg>
      );
    case 'climbingIvyDrape':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 6c4 4-2 8 2 13s4 4 4 4M18 6c-3 4 2 7-1 12" />
          <circle cx="9" cy="11" r="1.4" />
          <circle cx="17" cy="13" r="1.4" />
          <circle cx="12" cy="18" r="1.4" />
        </svg>
      );
    case 'cottageLantern':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8h10v3" />
          <path d="M12 11h8l-1 9h-6l-1-9z" />
          <path d="M16 14v3" />
        </svg>
      );
    case 'organicPicketFence':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 22V10l1.5-2.5L8 10v12M12.5 22V9l1.5-2.5L15.5 9v13M20 22V10.5l1.5-2.2L23 10.5V22" />
          <path d="M4 13.5h20M4 18.5h20" />
        </svg>
      );
    case 'picketGardenGate':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 7v16M23 7v16M8 21V11c3-2.5 9-2.5 12 0v10M8 15h12M14 10v11" />
        </svg>
      );
    case 'steppingStonePath':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="11" cy="20" rx="4.2" ry="2.4" />
          <ellipse cx="17" cy="14" rx="4" ry="2.2" />
          <ellipse cx="12" cy="8.5" rx="3.4" ry="2" />
        </svg>
      );
    case 'wildflowerBed':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21h18M9 21v-7M14 21V11M19 21v-6" />
          <circle cx="9" cy="12" r="2" />
          <circle cx="14" cy="9" r="2.2" />
          <circle cx="19" cy="13" r="2" />
        </svg>
      );
    case 'woodlandHedge':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 20c0-4 2-7 5-7 1-3 4-4 6-3 3-1 6 1 6 4 2 0 3 2 3 6H4z" />
        </svg>
      );
    case 'gardenBench':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h18M5 16h18M7 12v10M21 12v10" />
        </svg>
      );
    case 'stoneWell':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 12l8-6 8 6M9 11v6M19 11v6M8 17h12v5H8v-5z" />
        </svg>
      );
    case 'stoneHearth':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 22V9h16v13M10 22v-6a4 4 0 0 1 8 0v6" />
          <path d="M14 19c1-1.5 1-3 0-4-1 1-1 2.5 0 4z" />
        </svg>
      );
    case 'cottageTable':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 13h20M7 13v9M21 13v9M14 13V9" />
        </svg>
      );
    case 'quiltBed':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 21V11M23 21v-6M5 17h18M7 14h4v3H7z" />
        </svg>
      );
    case 'bookshelf':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="7" y="5" width="14" height="18" rx="1" />
          <path d="M7 11h14M7 17h14M11 7v4M14 13v4M17 19v4" />
        </svg>
      );
    case 'wovenRug':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="14" cy="14" rx="9" ry="5.5" />
          <ellipse cx="14" cy="14" rx="4.5" ry="2.6" />
        </svg>
      );
    case 'crossbeamTimberWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="20" height="16" rx="1" />
          <path d="M4 14h20M14 6v16M4 6l10 8M24 6l-10 8M4 22l10-8M24 22l-10-8" />
        </svg>
      );
    case 'jettedUpperWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 10h18v12H5z" />
          <path d="M3 10h22l-2-4H5l-2 4z" />
          <path d="M8 10v3M20 10v3" />
        </svg>
      );
    case 'ashlarBankWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="20" height="16" rx="1" />
          <path d="M4 11.3h20M4 16.6h20M11 6v5.3M17 11.3v5.3M11 16.6V22" />
        </svg>
      );
    case 'pictureBayWindowWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="20" height="16" rx="1" />
          <path d="M8 10l2-2h8l2 2v8H8z" />
          <path d="M12 10v8M16 10v8" />
        </svg>
      );
    case 'roundWindowWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="6" width="20" height="16" rx="1" />
          <circle cx="14" cy="14" r="4.5" />
          <path d="M14 9.5v9M9.5 14h9" />
        </svg>
      );
    case 'shutteredWindowWall':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="9" width="10" height="10" />
          <rect x="4" y="9" width="4" height="10" />
          <rect x="20" y="9" width="4" height="10" />
          <path d="M14 9v10M9 14h10" />
        </svg>
      );
    case 'streetLampPost':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 24V7h7v3M16 10h6l-1 6h-4l-1-6zM9 24h6" />
        </svg>
      );
    case 'rusticTimberFence':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 7v16M23 7v16M5 11h18M5 18h18M6 11l16 7M22 11L6 18" />
        </svg>
      );
    case 'rusticTimberGate':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6v17M24 6v17M7 11h14v9H7zM7 11l14 9M21 11L7 20" />
        </svg>
      );
    case 'cobbleRoadPatch':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="7" width="8" height="6" rx="2" />
          <rect x="15" y="7" width="8" height="5" rx="2" />
          <rect x="6" y="15" width="7" height="6" rx="2" />
          <rect x="15" y="14" width="8" height="7" rx="2" />
        </svg>
      );
    case 'villageEntranceArch':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 24V7M23 24V7M3 8h22M8 10h12v4H8z" />
        </svg>
      );
    case 'roofedNoticeBoard':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 10l10-5 10 5M7 11v12M21 11v12M8 12h12v6H8z" />
        </svg>
      );
    case 'townSquareFountain':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 19h18l-2 4H7l-2-4zM14 19V9M10 12h8M14 9c-2-3-4-2-4 0M14 9c2-3 4-2 4 0" />
        </svg>
      );
    case 'greatVillageOak':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 24v-8M16 24v-8M8 16c-3 0-4-4-2-7 1-3 5-5 8-5s7 2 8 5c2 3 1 7-2 7H8z" />
        </svg>
      );
    case 'coveredWoodBridge':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 12l11-5 11 5M5 12v8M23 12v8M3 20c4-2 18-2 22 0" />
        </svg>
      );
    case 'ropeSlatBridge':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 9v13M24 9v13M4 11c5 5 15 5 20 0M4 17c5 4 15 4 20 0M9 14v5M14 15v5M19 14v5" />
        </svg>
      );
    case 'stoneArchBridge':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 14c5-3 17-3 22 0M3 14v8h4a7 7 0 0 1 14 0h4v-8" />
        </svg>
      );
    case 'timberFootbridge':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 18c5-3 17-3 22 0M3 13c5-3 17-3 22 0M6 12v9M14 10v10M22 12v9" />
        </svg>
      );
    case 'logCrossingBridge':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 17h22M3 20h22M7 13v8M21 13v8M7 13l14 0" />
        </svg>
      );
    case 'riverDock':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 15h20M7 15v7M14 15v7M21 15v7M3 22c3-1 6 1 9 0s6-1 9 0 3-1 4 0" />
        </svg>
      );
    case 'woodenRowboat':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 16l4 5h12l4-5H4zM10 16l2-7M18 16l-2-7" />
        </svg>
      );
    case 'horseHitchingArea':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 11h18M7 11v11M21 11v11M10 18h8v4h-8z" />
        </svg>
      );
    case 'watermillWheel':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="14" cy="14" r="8" />
          <circle cx="14" cy="14" r="2" />
          <path d="M14 4v20M4 14h20M7 7l14 14M21 7L7 21" />
        </svg>
      );
    case 'grainSilo':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 11l6-6 6 6v12H8V11zM8 15h12M8 19h12" />
        </svg>
      );
    case 'lumberSawmillYard':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="8" cy="18" r="2.2" />
          <circle cx="13" cy="18" r="2.2" />
          <circle cx="10.5" cy="14" r="2.2" />
          <path d="M18 21h6l-1-6h-4l-1 6zM21 15l2-6" />
        </svg>
      );
    case 'blacksmithPlatform':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 10l10-5 10 5M6 10v9M22 10v9M3 19h22v4H3z" />
        </svg>
      );
    case 'coveredMarketCart':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 10h16l-1-4H7l-1 4zM7 10v7h14v-7" />
          <circle cx="9.5" cy="20" r="2.5" />
          <circle cx="18.5" cy="20" r="2.5" />
        </svg>
      );
    case 'signBlacksmith':
    case 'signBakery':
    case 'signMercantile':
    case 'signBank':
    case 'signButcher':
    case 'signGreengrocer':
    case 'signApothecary':
    case 'signTavern':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 7v15M5 9h16M9 9v3M17 9v3" />
          <rect x="7" y="12" width="13" height="8" rx="1" />
          <circle cx="13.5" cy="16" r="1.6" />
        </svg>
      );
    case 'blacksmithForge':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 23V11h9v12M16 17h7l-2 5h-4l-1-5z" />
          <path d="M9.5 19c1-1.5 1-3 0-4-1 1-1 2.5 0 4z" />
        </svg>
      );
    case 'weaponToolRack':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 22V8h16v14M10 8v12M14 8v12M18 8v12" />
        </svg>
      );
    case 'bakeryBrickOven':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 22v-7a9 9 0 0 1 18 0v7H5z" />
          <path d="M10 22v-4a4 4 0 0 1 8 0v4" />
        </svg>
      );
    case 'bakeryDisplayRack':
    case 'greengrocerProduceStall':
    case 'apothecaryPotionShelf':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="7" width="18" height="15" rx="1" />
          <path d="M5 12h18M5 17h18" />
          <circle cx="9.5" cy="9.5" r="1" />
          <circle cx="14.5" cy="14.5" r="1" />
          <circle cx="18.5" cy="19.5" r="1" />
        </svg>
      );
    case 'butcherCounterBlock':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="6" y="12" width="16" height="4" />
          <path d="M8 16v6M20 16v6M11 8l5 4" />
        </svg>
      );
    case 'hangingHerbBundles':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h20M8 8v4l-2 5h4l-2-5M14 8v4l-2 6h4l-2-6M20 8v4l-2 5h4l-2-5" />
        </svg>
      );
    case 'mercantileCounter':
    case 'bankTellerCounter':
    case 'tavernBarCounter':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 13h20v9H4zM8 13V8h12v5M11 10h6" />
        </svg>
      );
    case 'wallBeamHorizontal':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="11" width="22" height="6" rx="0.8" />
          <circle cx="6.5" cy="14" r="1" />
          <circle cx="21.5" cy="14" r="1" />
        </svg>
      );
    case 'wallBeamVertical':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="11" y="3" width="6" height="22" rx="0.8" />
          <circle cx="14" cy="6.5" r="1" />
          <circle cx="14" cy="21.5" r="1" />
        </svg>
      );
    case 'wallBeamDiagonal':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="20" height="20" rx="1" opacity="0.35" />
          <path d="M4 20L20 4h4v4L8 24H4v-4z" />
        </svg>
      );
    case 'wallBeamXBrace':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="20" height="20" rx="1" />
          <path d="M4 4l20 20M24 4L4 24" />
        </svg>
      );
    case 'curvedKneeBrace':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 5v18M6 7h16" />
          <path d="M6 19c4-6 8-9 14-12" />
        </svg>
      );
    case 'stoneCornerQuoin':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="7" y="4" width="14" height="5" rx="0.6" />
          <rect x="9" y="10" width="10" height="5" rx="0.6" />
          <rect x="7" y="16" width="14" height="5" rx="0.6" />
          <path d="M9 22h10v2H9z" />
        </svg>
      );
    case 'stoneWindowArch':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 21v-7a8 8 0 0 1 16 0v7" />
          <path d="M10 21v-7a4 4 0 0 1 8 0v7M14 6v4M8.5 9l2.5 2.5M19.5 9L17 11.5" />
        </svg>
      );
    case 'windowLedgeSill':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="10" width="20" height="5" rx="0.8" />
          <path d="M7 15v5M21 15v5" />
        </svg>
      );
    case 'shuttersPairElement':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="6" width="6" height="16" rx="0.6" />
          <rect x="17" y="6" width="6" height="16" rx="0.6" />
          <path d="M5 10h6M5 14h6M5 18h6M17 10h6M17 14h6M17 18h6" />
        </svg>
      );
    case 'scallopedEaveTrim':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 10h22v5c-2 2-3.5 2-5.5 0-2 2-3.5 2-5.5 0-2 2-3.5 2-5.5 0C6.5 17 5 17 3 15v-5z" />
        </svg>
      );
    case 'ironWallStrap':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 14h16M14 7v14" />
          <circle cx="20" cy="14" r="3" />
          <circle cx="8" cy="14" r="1" />
        </svg>
      );
    case 'logEndBracket':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="14" cy="14" r="7" />
          <circle cx="14" cy="14" r="3.2" />
          <path d="M10 14h1M17 14h1" />
        </svg>
      );
    case 'roofRidgeFinial':
      return (
        <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 4v18M8 22h12M10 11l4-4 4 4" />
          <circle cx="14" cy="5.5" r="1.4" />
        </svg>
      );
    default:
      return <Home className="w-5 h-5" />;
  }
}

