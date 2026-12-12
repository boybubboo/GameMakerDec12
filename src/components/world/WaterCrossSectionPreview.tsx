import React, { useRef, useState } from 'react';
import type { WaterMakerConfig } from '../../types/maker';
import {
  IslandTerrain,
  evaluateWaterCrossSectionProfile,
  resolveWaterEcosystemProps,
  waterSoilTypeToColor,
} from '../../utils/terrain';

interface WaterCrossSectionPreviewProps {
  config: WaterMakerConfig;
  onChange: (patch: Partial<WaterMakerConfig>, recordUndo?: boolean) => void;
}

type DragHandleKind = 'depth' | 'slope' | 'bench' | null;

export const WaterCrossSectionPreview: React.FC<WaterCrossSectionPreviewProps> = ({
  config,
  onChange,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState<DragHandleKind>(null);

  const W = 280;
  const H = 136;
  const rimGroundY = 1.05;
  // Map elevation [-5.0m .. +1.5m] -> SVG Y [122 .. 22]
  const elevTop = 1.55;
  const elevBottom = -5.1;
  const elevToY = (h: number) => {
    const t = (elevTop - h) / (elevTop - elevBottom);
    return Math.max(14, Math.min(H - 10, 18 + t * (H - 30)));
  };
  const yToElev = (sy: number) => {
    const t = (sy - 18) / (H - 30);
    return elevTop - t * (elevTop - elevBottom);
  };
  const uToX = (u: number) => W * 0.5 + u * (W * 0.44);

  const depth = Math.max(0.3, Math.min(4.8, config.depth ?? 2.1));
  const bankSlope = Math.max(0.1, Math.min(1.0, config.bankSlope ?? 0.48));
  const bankBench = Math.max(0, Math.min(1.0, config.bankBench ?? 0.34));
  const waterY = IslandTerrain.waterLevel + Math.max(0, config.waterLevelOffset ?? 0.04);
  const waterScreenY = elevToY(waterY);

  // Sample exact cross-section using the shared 3D terrain water carver profile
  const sampleCount = 84;
  const pts: {
    u: number;
    x: number;
    y: number;
    h: number;
    zone: 'rim' | 'bank' | 'bed';
  }[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const u = -1.06 + (2.12 * i) / sampleCount;
    const sample = evaluateWaterCrossSectionProfile(u, config, rimGroundY);
    pts.push({
      u,
      x: uToX(u),
      y: elevToY(sample.heightY),
      h: sample.heightY,
      zone: sample.zone,
    });
  }

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const soilFillPath = `${linePath} L ${W} ${H} L 0 ${H} Z`;

  // Water volume polygon: submerged points clipped against waterY
  const submergedPts = pts.filter((p) => p.h <= waterY + 0.02);
  let waterFillPath = '';
  let waterLeftX = uToX(-0.5);
  let waterRightX = uToX(0.5);
  if (submergedPts.length >= 2) {
    waterLeftX = submergedPts[0].x;
    waterRightX = submergedPts[submergedPts.length - 1].x;
    const waveAmp =
      config.surfaceStyle === 'rapids'
        ? 2.2
        : config.surfaceStyle === 'oceanSwell'
          ? 2.4
          : config.surfaceStyle === 'flowing'
            ? 1.4
            : config.surfaceStyle === 'rippling'
              ? 0.9
              : 0.35;
    const waveSteps = 22;
    const surfacePts: string[] = [];
    for (let i = 0; i <= waveSteps; i++) {
      const f = i / waveSteps;
      const sx = waterLeftX + (waterRightX - waterLeftX) * f;
      const sy = waterScreenY + Math.sin(f * Math.PI * 5) * waveAmp;
      surfacePts.push(`${i === 0 ? 'M' : 'L'} ${sx.toFixed(1)} ${sy.toFixed(1)}`);
    }
    const bottomBack = [...submergedPts]
      .reverse()
      .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    waterFillPath = `${surfacePts.join(' ')} ${bottomBack} Z`;
  }

  const buildStrokePath = (arr: { x: number; y: number }[]) =>
    arr.length > 1
      ? arr.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
      : '';

  const leftRimPts = pts.filter((p) => p.u < 0 && p.zone === 'rim');
  const rightRimPts = pts.filter((p) => p.u > 0 && p.zone === 'rim');
  const leftBankPts = pts.filter((p) => p.u < 0 && p.zone === 'bank');
  const rightBankPts = pts.filter((p) => p.u > 0 && p.zone === 'bank');
  const bedPts = pts.filter((p) => p.zone === 'bed');

  const rimColor = waterSoilTypeToColor(config.topRimSoil);
  const bankColor = waterSoilTypeToColor(config.bankSoil);
  const bedColor = waterSoilTypeToColor(config.bedSoil);

  // Interactive handle positions matching the exact profile math
  const channelCore = Math.max(0.28, 0.68 - bankSlope * 0.22 - bankBench * 0.14);
  const shelfOuter = Math.min(0.86, channelCore + 0.08 + bankBench * 0.22);

  const depthHandleX = uToX(0);
  const depthHandleY = elevToY(evaluateWaterCrossSectionProfile(0, config, rimGroundY).heightY);

  const benchU = (channelCore + shelfOuter) * 0.5;
  const benchHandleX = uToX(-benchU);
  const benchHandleY = elevToY(evaluateWaterCrossSectionProfile(-benchU, config, rimGroundY).heightY);

  const slopeU = (shelfOuter + 1.0) * 0.5;
  const slopeHandleX = uToX(slopeU);
  const slopeHandleY = elevToY(evaluateWaterCrossSectionProfile(slopeU, config, rimGroundY).heightY);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * H;

    if (dragging === 'depth') {
      const targetElev = yToElev(sy);
      const nextDepth = Math.max(0.4, Math.min(4.5, waterY - targetElev));
      onChange({ depth: Math.round(nextDepth * 20) / 20 });
    } else if (dragging === 'slope') {
      // Dragging outward toward rim makes steeper cutbank (low bankSlope); dragging inward makes gentle shore
      const uVal = Math.abs(sx - W * 0.5) / (W * 0.44);
      const nextSlope = Math.max(0.1, Math.min(1.0, (0.96 - uVal) / 0.34));
      onChange({ bankSlope: Math.round(nextSlope * 20) / 20 });
    } else if (dragging === 'bench') {
      // Dragging outward widens the shallow wading bench
      const uVal = Math.abs(sx - W * 0.5) / (W * 0.44);
      const nextBench = Math.max(0, Math.min(1.0, (uVal - 0.36) / 0.42));
      onChange({ bankBench: Math.round(nextBench * 20) / 20 });
    }
  };

  const stopDrag = () => {
    if (dragging) {
      setDragging(null);
      onChange({}, true);
    }
  };

  const propsMap = new Map(resolveWaterEcosystemProps(config).map((p) => [p.kind, p]));
  const isPropOn = (k: Parameters<typeof propsMap.get>[0]) => {
    const slot = propsMap.get(k);
    return Boolean(slot?.enabled && slot.density > 0.05);
  };

  const bankLeftU = Math.min(0.95, shelfOuter + 0.06);
  const bankRightU = Math.min(0.95, shelfOuter + 0.08);
  const bankLeftX = uToX(-bankLeftU);
  const bankLeftY = elevToY(evaluateWaterCrossSectionProfile(-bankLeftU, config, rimGroundY).heightY);
  const bankRightX = uToX(bankRightU);
  const bankRightY = elevToY(evaluateWaterCrossSectionProfile(bankRightU, config, rimGroundY).heightY);

  const surfaceMidY = waterScreenY;

  return (
    <div className="rounded-xl bg-[#0F1722] border border-white/10 p-2 space-y-1.5 select-none">
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-extrabold uppercase tracking-wider text-sky-300/95">
          Water &amp; Bank Cross-Section
        </span>
        <span className="tabular-nums font-bold text-slate-300">
          {depth.toFixed(1)}m deep · {config.lockDepth !== false ? 'Locked' : 'Free'}
        </span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[120px] rounded-lg bg-gradient-to-b from-[#132234] via-[#172C42] to-[#0D141E] touch-none"
        onPointerMove={handlePointerMove}
        onPointerUp={stopDrag}
        onPointerLeave={stopDrag}
      >
        <defs>
          <linearGradient id="waterCrossSoilGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={bankColor} stopOpacity="0.92" />
            <stop offset="55%" stopColor={config.bankTintColor || bankColor} stopOpacity="0.96" />
            <stop offset="100%" stopColor={config.bedTintColor || bedColor} stopOpacity="1" />
          </linearGradient>
          <linearGradient id="waterCrossFluidGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={config.waterColor || '#258DA8'} stopOpacity={Math.max(0.45, Math.min(0.95, config.opacity ?? 0.84))} />
            <stop offset="100%" stopColor={config.deepColor || '#0B354D'} stopOpacity={Math.max(0.65, Math.min(0.98, (config.opacity ?? 0.84) + (config.murkiness ?? 0.2) * 0.25))} />
          </linearGradient>
        </defs>

        {/* Swamp mist atmospheric wisps */}
        {config.swampMist && (
          <g opacity={0.34}>
            <ellipse cx={W * 0.34} cy={surfaceMidY - 9} rx={42} ry={6.5} fill="#C6E4D1" />
            <ellipse cx={W * 0.62} cy={surfaceMidY - 12} rx={48} ry={7.5} fill="#B8DAC8" />
          </g>
        )}

        {/* Waterline datum */}
        <line
          x1={8}
          y1={waterScreenY}
          x2={W - 8}
          y2={waterScreenY}
          stroke="#38BDF8"
          strokeWidth={0.9}
          strokeDasharray="4 3"
          opacity={0.42}
        />
        <text x={11} y={waterScreenY - 4} fill="#7DD3FC" fontSize="7.5" fontWeight="700">
          Waterline
        </text>

        {/* Water body volume */}
        {waterFillPath && <path d={waterFillPath} fill="url(#waterCrossFluidGrad)" />}

        {/* Swimming fish inside water column */}
        {isPropOn('fish') && depth > 0.65 && (
          <g opacity={0.9}>
            {[
              { x: W * 0.42, y: waterScreenY + (depthHandleY - waterScreenY) * 0.42, flip: 1 },
              { x: W * 0.57, y: waterScreenY + (depthHandleY - waterScreenY) * 0.56, flip: -1 },
            ].map((f, idx) => (
              <g
                key={idx}
                transform={`translate(${f.x.toFixed(1)}, ${f.y.toFixed(1)}) scale(${f.flip}, 1)`}
              >
                <ellipse
                  cx={0}
                  cy={0}
                  rx={4.5}
                  ry={2}
                  fill={config.presetId === 'oceanReef' ? '#FACC15' : '#FB923C'}
                />
                <polygon
                  points="-4,0 -7.5,-2.4 -7.5,2.4"
                  fill={config.presetId === 'oceanReef' ? '#38BDF8' : '#F97316'}
                />
              </g>
            ))}
          </g>
        )}

        {/* Filled earth / bank / bed body */}
        <path d={soilFillPath} fill="url(#waterCrossSoilGrad)" />

        {/* Submerged bed props: pebbles, underwater weeds, coral, ocean seaweed, shells */}
        {isPropOn('pebbles') && (
          <g fill={config.bedTintColor || '#A1A1AA'} opacity={0.92}>
            {[-0.36, -0.22, -0.09, 0.08, 0.21, 0.35].map((pu, idx) => {
              const py = elevToY(evaluateWaterCrossSectionProfile(pu, config, rimGroundY).heightY);
              return (
                <ellipse
                  key={idx}
                  cx={uToX(pu)}
                  cy={py - 1.4}
                  rx={idx % 2 === 0 ? 2.8 : 2.1}
                  ry={1.4}
                />
              );
            })}
          </g>
        )}

        {isPropOn('underwaterWeeds') && (
          <g stroke="#22C55E" strokeWidth={1.35} strokeLinecap="round" fill="none" opacity={0.85}>
            {[-0.28, 0.16, 0.32].map((wu, idx) => {
              const wx = uToX(wu);
              const wy = elevToY(evaluateWaterCrossSectionProfile(wu, config, rimGroundY).heightY);
              return (
                <g key={idx}>
                  <path d={`M ${wx} ${wy} Q ${wx - 2.5} ${wy - 6} ${wx - 1} ${wy - 12}`} />
                  <path d={`M ${wx + 2} ${wy} Q ${wx + 4} ${wy - 5} ${wx + 2.5} ${wy - 10}`} />
                </g>
              );
            })}
          </g>
        )}

        {isPropOn('coral') && (
          <g strokeWidth={1.8} strokeLinecap="round" fill="none">
            {[-0.32, 0.26].map((cu, idx) => {
              const cx = uToX(cu);
              const cy = elevToY(evaluateWaterCrossSectionProfile(cu, config, rimGroundY).heightY);
              const col = idx === 0 ? '#FB7185' : '#F472B6';
              return (
                <g key={idx} stroke={col}>
                  <path d={`M ${cx} ${cy} L ${cx - 4} ${cy - 8} M ${cx} ${cy} L ${cx + 3} ${cy - 9} M ${cx - 2} ${cy - 4} L ${cx + 1} ${cy - 11}`} />
                </g>
              );
            })}
          </g>
        )}

        {isPropOn('seaweed') && (
          <g stroke="#10B981" strokeWidth={1.6} strokeLinecap="round" fill="none" opacity={0.9}>
            {[-0.44, 0.4].map((su, idx) => {
              const sx = uToX(su);
              const sy = elevToY(evaluateWaterCrossSectionProfile(su, config, rimGroundY).heightY);
              return (
                <path
                  key={idx}
                  d={`M ${sx} ${sy} C ${sx - 4} ${sy - 7} ${sx + 4} ${sy - 13} ${sx - 1} ${sy - 20}`}
                />
              );
            })}
          </g>
        )}

        {isPropOn('shells') && (
          <g fill="#FDE68A" stroke="#F59E0B" strokeWidth={0.6}>
            {[-shelfOuter * 0.94, shelfOuter * 0.94].map((shu, idx) => {
              const shx = uToX(shu);
              const shy = elevToY(evaluateWaterCrossSectionProfile(shu, config, rimGroundY).heightY);
              return <circle key={idx} cx={shx} cy={shy - 1.8} r={2.2} />;
            })}
          </g>
        )}

        {/* Water surface props: lilypads, duckweed, foam hints */}
        {isPropOn('duckweed') && waterFillPath && (
          <g fill="#84CC16" opacity={0.82}>
            <ellipse cx={waterLeftX + (waterRightX - waterLeftX) * 0.24} cy={surfaceMidY} rx={9} ry={1.5} />
            <ellipse cx={waterLeftX + (waterRightX - waterLeftX) * 0.72} cy={surfaceMidY + 0.5} rx={11} ry={1.6} />
          </g>
        )}

        {isPropOn('lilypads') && waterFillPath && (
          <g>
            {[0.32, 0.64].map((frac, idx) => {
              const lx = waterLeftX + (waterRightX - waterLeftX) * frac;
              return (
                <g key={idx}>
                  <ellipse cx={lx} cy={surfaceMidY} rx={6.5} ry={1.8} fill="#4D9E3F" />
                  <circle cx={lx} cy={surfaceMidY - 2} r={2} fill={idx === 0 ? '#F9A8D4' : '#FEF08A'} />
                </g>
              );
            })}
          </g>
        )}

        {(config.foamAmount ?? 0.7) > 0.35 && waterFillPath && (
          <g fill="#E0F2FE" opacity={Math.min(0.85, (config.foamAmount ?? 0.7) * 0.65)}>
            <ellipse cx={waterLeftX + 5} cy={surfaceMidY} rx={4.5} ry={1.2} />
            <ellipse cx={waterRightX - 5} cy={surfaceMidY} rx={4.5} ry={1.2} />
          </g>
        )}

        {/* Hovering dragonflies above water */}
        {isPropOn('dragonflies') && (
          <g>
            {[
              { x: W * 0.37, y: surfaceMidY - 14 },
              { x: W * 0.61, y: surfaceMidY - 18 },
            ].map((df, idx) => (
              <g key={idx} transform={`translate(${df.x}, ${df.y})`}>
                <line x1={-4} y1={0} x2={4} y2={0} stroke="#38BDF8" strokeWidth={1.4} />
                <ellipse cx={0} cy={-2} rx={4.2} ry={1.1} fill="#BAE6FD" opacity={0.85} />
              </g>
            ))}
          </g>
        )}

        {/* Bank & shore props: reeds, cattails, large rocks, wildflowers, ferns, mossy logs */}
        {isPropOn('largeRocks') && (
          <g fill="#94A3B8" stroke="#475569" strokeWidth={0.7}>
            <ellipse cx={bankLeftX + 5} cy={bankLeftY - 2} rx={5.5} ry={3.6} />
            <ellipse cx={bankRightX - 6} cy={bankRightY - 2} rx={5} ry={3.3} />
          </g>
        )}

        {isPropOn('reeds') && (
          <g stroke="#4ADE80" strokeWidth={1.4} strokeLinecap="round" fill="none">
            <path d={`M ${bankLeftX - 2} ${bankLeftY} L ${bankLeftX - 5} ${bankLeftY - 15}`} />
            <path d={`M ${bankLeftX} ${bankLeftY} L ${bankLeftX + 1} ${bankLeftY - 17}`} />
            <path d={`M ${bankRightX + 1} ${bankRightY} L ${bankRightX + 4} ${bankRightY - 15}`} />
            <path d={`M ${bankRightX - 1} ${bankRightY} L ${bankRightX - 2} ${bankRightY - 17}`} />
          </g>
        )}

        {isPropOn('cattails') && (
          <g>
            <line x1={bankLeftX - 7} y1={bankLeftY} x2={bankLeftX - 8} y2={bankLeftY - 16} stroke="#3F8E47" strokeWidth={1.3} />
            <rect x={bankLeftX - 9.4} y={bankLeftY - 15} width={2.8} height={6} rx={1.2} fill="#6B3B1E" />
            <line x1={bankRightX + 7} y1={bankRightY} x2={bankRightX + 8} y2={bankRightY - 16} stroke="#3F8E47" strokeWidth={1.3} />
            <rect x={bankRightX + 6.6} y={bankRightY - 15} width={2.8} height={6} rx={1.2} fill="#6B3B1E" />
          </g>
        )}

        {isPropOn('wildflowers') && (
          <g>
            <line x1={uToX(-0.96)} y1={elevToY(rimGroundY)} x2={uToX(-0.96)} y2={elevToY(rimGroundY) - 9} stroke="#22C55E" strokeWidth={1.2} />
            <circle cx={uToX(-0.96)} cy={elevToY(rimGroundY) - 10} r={2.2} fill="#F472B6" />
            <line x1={uToX(0.95)} y1={elevToY(rimGroundY)} x2={uToX(0.95)} y2={elevToY(rimGroundY) - 9} stroke="#22C55E" strokeWidth={1.2} />
            <circle cx={uToX(0.95)} cy={elevToY(rimGroundY) - 10} r={2.2} fill="#FBBF24" />
          </g>
        )}

        {isPropOn('mossyLogs') && (
          <g>
            <rect x={bankLeftX - 1} y={bankLeftY - 3} width={11} height={3.5} rx={1.6} fill="#5C4033" stroke="#65A30D" strokeWidth={0.7} />
          </g>
        )}

        {/* Color-coded 3-tier soil lines: Top Rim -> Bank Slope -> Submerged Bed */}
        <path d={buildStrokePath(bedPts)} fill="none" stroke={bedColor} strokeWidth={2.6} strokeLinecap="round" />
        <path d={buildStrokePath(leftBankPts)} fill="none" stroke={bankColor} strokeWidth={2.6} strokeLinecap="round" />
        <path d={buildStrokePath(rightBankPts)} fill="none" stroke={bankColor} strokeWidth={2.6} strokeLinecap="round" />
        <path
          d={buildStrokePath(leftRimPts)}
          fill="none"
          stroke={rimColor}
          strokeWidth={config.grassOverhangEnabled ? 3.2 : 2.5}
          strokeLinecap="round"
        />
        <path
          d={buildStrokePath(rightRimPts)}
          fill="none"
          stroke={rimColor}
          strokeWidth={config.grassOverhangEnabled ? 3.2 : 2.5}
          strokeLinecap="round"
        />

        {/* Labels */}
        <text x={W - 10} y={13} textAnchor="end" fill="#94A3B8" fontSize="7.5" fontWeight="700">
          {bankSlope < 0.35 ? 'Steep Cutbank' : bankSlope > 0.7 ? 'Gentle Beach' : 'Natural Bank'}
        </text>
        <text x={W * 0.5} y={H - 5} textAnchor="middle" fill="#CBD5E1" fontSize="7.5" fontWeight="700">
          Rim ({config.topRimSoil}) → Bank ({config.bankSoil}) → Bed ({config.bedSoil})
        </text>

        {/* Interactive Drag Handle: Water Depth */}
        <g
          className="cursor-ns-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as SVGGElement).ownerSVGElement?.setPointerCapture?.(e.pointerId);
            setDragging('depth');
          }}
        >
          <circle
            cx={depthHandleX}
            cy={depthHandleY}
            r={dragging === 'depth' ? 6 : 4.8}
            fill="#0EA5E9"
            stroke="#FFFFFF"
            strokeWidth={1.6}
          />
        </g>

        {/* Interactive Drag Handle: Shallow Bench */}
        <g
          className="cursor-ew-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as SVGGElement).ownerSVGElement?.setPointerCapture?.(e.pointerId);
            setDragging('bench');
          }}
        >
          <circle
            cx={benchHandleX}
            cy={benchHandleY}
            r={dragging === 'bench' ? 6 : 4.6}
            fill="#10B981"
            stroke="#FFFFFF"
            strokeWidth={1.5}
          />
        </g>

        {/* Interactive Drag Handle: Bank Slope */}
        <g
          className="cursor-ew-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as SVGGElement).ownerSVGElement?.setPointerCapture?.(e.pointerId);
            setDragging('slope');
          }}
        >
          <rect
            x={slopeHandleX - 4.4}
            y={slopeHandleY - 4.4}
            width={8.8}
            height={8.8}
            rx={2}
            transform={`rotate(45 ${slopeHandleX} ${slopeHandleY})`}
            fill="#FBBF24"
            stroke="#FFFFFF"
            strokeWidth={1.5}
          />
        </g>
      </svg>

      <div className="flex items-center justify-between text-[9px] text-slate-400 px-0.5">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Shallow Shelf
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-sky-500 inline-block" /> Water Depth
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rotate-45 bg-amber-400 inline-block" /> Bank Slope
        </span>
      </div>
    </div>
  );
};
