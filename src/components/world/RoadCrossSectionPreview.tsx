import React, { useRef, useState } from 'react';
import type { DirtAndRoadConfig } from '../../types/maker';
import {
  evaluateRoadCrossSectionOffset,
  resolveRoadEdgeBounds,
  resolveRoadsideScenery,
} from '../../utils/terrain';

interface RoadCrossSectionPreviewProps {
  config: DirtAndRoadConfig;
  onChange: (patch: Partial<DirtAndRoadConfig>, recordUndo?: boolean) => void;
}

type DragHandleKind = 'edge' | 'rut' | 'crown' | null;

export const RoadCrossSectionPreview: React.FC<RoadCrossSectionPreviewProps> = ({
  config,
  onChange,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState<DragHandleKind>(null);

  const W = 280;
  const H = 124;
  const groundY = 42;
  const pxPerMeter = 44; // 1.1m recess drops ~48px cleanly inside SVG

  const recess = Math.max(0, Math.min(1.2, config.defaultRoadRecess ?? 0.34));
  const bankAngle = Math.max(0, Math.min(1, config.defaultRoadBankAngle ?? 0.48));
  const rutDepth = Math.max(0, Math.min(1, config.roadRutDepth ?? 0.42));
  const centerCrown = Math.max(0, Math.min(1, config.roadCenterCrown ?? 0.45));
  const lockDepth = config.lockRoadDepth !== false;
  const { trackEdge, outerEdge } = resolveRoadEdgeBounds({ defaultRoadBankAngle: bankAngle });

  const uToX = (u: number) => W * 0.5 + u * (W * 0.44);
  const offsetToY = (offM: number) => Math.max(16, Math.min(H - 12, groundY - offM * pxPerMeter));

  // Sample exact road cross-section polyline using the shared terrain profile function
  const sampleCount = 72;
  const pts: { u: number; x: number; y: number }[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const u = -1 + (2 * i) / sampleCount;
    const off = evaluateRoadCrossSectionOffset(u, config);
    pts.push({ u, x: uToX(u), y: offsetToY(off) });
  }

  const linePath = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const soilFillPath = `${linePath} L ${W} ${H} L 0 ${H} Z`;

  // Grass cap segments on left & right shoulders (outside trackEdge)
  const leftGrassPts = pts.filter((p) => p.u <= -trackEdge * 0.96);
  const rightGrassPts = pts.filter((p) => p.u >= trackEdge * 0.96);
  const roadTrackPts = pts.filter((p) => Math.abs(p.u) <= trackEdge * 1.04);

  const buildStrokePath = (arr: { x: number; y: number }[]) =>
    arr.length > 1
      ? arr.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
      : '';

  // Handle positions
  const rutU = trackEdge * 0.56;
  const rutHandleX = uToX(rutU);
  const rutHandleY = offsetToY(evaluateRoadCrossSectionOffset(rutU, config));

  const crownHandleX = uToX(0);
  const crownHandleY = offsetToY(evaluateRoadCrossSectionOffset(0, config));

  const edgeMidU = (trackEdge + outerEdge) * 0.5;
  const edgeHandleX = uToX(edgeMidU);
  const edgeHandleY = offsetToY(evaluateRoadCrossSectionOffset(edgeMidU, config));

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const sy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * H;

    if (dragging === 'edge') {
      // Dragging handle closer to outer rim sharpens edge drop; dragging inward makes subtle taper
      const uVal = Math.abs(sx - W * 0.5) / (W * 0.44);
      const nextAngle = Math.max(0, Math.min(1, (uVal - 0.68) / 0.16));
      // Also allow gentle drag across wider zone (0.58..0.84) for intuitive feel
      const smoothAngle = Math.max(0, Math.min(1, (uVal - 0.58) / 0.24));
      onChange({
        defaultRoadBankAngle: Math.round((nextAngle * 0.35 + smoothAngle * 0.65) * 20) / 20,
      });
    } else if (dragging === 'rut') {
      const targetOffM = (groundY - sy) / pxPerMeter;
      const desiredRecess = Math.max(0, Math.min(1.1, -targetOffM * 0.78));
      onChange({
        defaultRoadRecess: Math.round(desiredRecess * 20) / 20,
      });
    } else if (dragging === 'crown') {
      // Drag center crown up/down relative to base recess
      const baseBedY = offsetToY(-recess);
      const liftPx = baseBedY - sy;
      const maxLiftPx = Math.max(8, recess * 0.62 * pxPerMeter);
      const nextCrown = Math.max(0, Math.min(1, liftPx / maxLiftPx));
      onChange({
        roadCenterCrown: Math.round(nextCrown * 20) / 20,
      });
    }
  };

  const stopDrag = () => {
    if (dragging) {
      setDragging(null);
      onChange({}, true);
    }
  };

  const activeScenery = resolveRoadsideScenery(config).filter((s) => s.enabled && s.density > 0.05);
  const hasPuddles =
    config.roadPuddleObjectsEnabled !== false &&
    ((config.puddleDensity ?? 0) > 0.05 || config.surfaceTextureStyle === 'puddles');
  const hasGrassClumps =
    config.roadGrassClumpsEnabled !== false && (config.roadGrassDensity ?? 0.52) > 0.05;
  const hasPebbles =
    config.roadPebblesEnabled !== false && (config.pebbleDensity ?? 0.68) > 0.05;

  const leftRutX = uToX(-rutU);
  const leftRutY = offsetToY(evaluateRoadCrossSectionOffset(-rutU, config));

  return (
    <div className="rounded-xl bg-[#11151E] border border-white/10 p-2 space-y-1.5 select-none">
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-extrabold uppercase tracking-wider text-amber-300/90">
          Road Cross-Section
        </span>
        <span className="tabular-nums font-bold text-slate-300">
          -{recess.toFixed(2)}m {lockDepth ? '· Locked' : '· Free'}
        </span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[112px] rounded-lg bg-gradient-to-b from-[#172132] via-[#1C283B] to-[#131822] touch-none"
        onPointerMove={handlePointerMove}
        onPointerUp={stopDrag}
        onPointerLeave={stopDrag}
      >
        <defs>
          <linearGradient id="roadCrossSoilGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={config.heroColor || '#765239'} stopOpacity="0.92" />
            <stop offset="55%" stopColor={config.secondaryColor || '#523724'} stopOpacity="0.96" />
            <stop offset="100%" stopColor={config.shoreEarthColor || '#3D2719'} stopOpacity="1" />
          </linearGradient>
        </defs>

        {/* Ground surface level reference datum */}
        <line
          x1={8}
          y1={groundY}
          x2={W - 8}
          y2={groundY}
          stroke={lockDepth ? '#F59E0B' : '#64748B'}
          strokeWidth={1}
          strokeDasharray="4 3"
          opacity={lockDepth ? 0.58 : 0.35}
        />
        <text
          x={12}
          y={groundY - 5}
          fill={lockDepth ? '#FCD34D' : '#94A3B8'}
          fontSize="8"
          fontWeight="700"
        >
          Surface
        </text>

        {/* Filled cross-section earth body */}
        <path d={soilFillPath} fill="url(#roadCrossSoilGrad)" />

        {/* Water puddle hints in the wheel ruts */}
        {hasPuddles && (
          <g opacity={0.85}>
            <ellipse
              cx={leftRutX}
              cy={leftRutY - 1.5}
              rx={14 * Math.min(1.4, config.puddleScale ?? 1)}
              ry={2.2}
              fill="#60A5FA"
            />
            <ellipse
              cx={rutHandleX}
              cy={rutHandleY - 1.5}
              rx={14 * Math.min(1.4, config.puddleScale ?? 1)}
              ry={2.2}
              fill="#60A5FA"
            />
          </g>
        )}

        {/* Small pebbles on the road preview */}
        {hasPebbles && (
          <g fill={config.pebbleColor || '#9CA3AF'}>
            {(config.pebblePlacement === 'middle'
              ? [-0.14, -0.05, 0.06, 0.15]
              : [-trackEdge * 0.8, -trackEdge * 0.32, -0.08, 0.1, trackEdge * 0.42, trackEdge * 0.78]
            ).map((pu, idx) => {
              const py = offsetToY(evaluateRoadCrossSectionOffset(pu, config));
              return <circle key={idx} cx={uToX(pu)} cy={py - 1.5} r={idx % 2 === 0 ? 1.8 : 1.3} />;
            })}
          </g>
        )}

        {/* Grass clumps on the road preview */}
        {hasGrassClumps && (
          <g stroke={config.roadGrassColor || '#65A30D'} strokeWidth="1.5" strokeLinecap="round" fill="none">
            {(config.roadGrassPlacement === 'random'
              ? [-trackEdge * 0.72, -0.14, 0, 0.14, trackEdge * 0.72]
              : [-0.1, 0, 0.1]
            ).map((gu, idx) => {
              const gx = uToX(gu);
              const gy = offsetToY(evaluateRoadCrossSectionOffset(gu, config));
              return (
                <g key={idx}>
                  <path d={`M ${gx} ${gy} L ${gx - 2.5} ${gy - 6}`} />
                  <path d={`M ${gx} ${gy} L ${gx} ${gy - 7.5}`} />
                  <path d={`M ${gx} ${gy} L ${gx + 2.5} ${gy - 5.5}`} />
                </g>
              );
            })}
          </g>
        )}

        {/* Roadside scenery silhouettes on left & right verges */}
        {activeScenery.map((slot, idx) => {
          const offsetU = Math.min(0.96, outerEdge + 0.05 + idx * 0.045);
          const lx = uToX(-offsetU);
          const rx = uToX(offsetU);
          const ly = offsetToY(evaluateRoadCrossSectionOffset(-offsetU, config));
          const ry = offsetToY(evaluateRoadCrossSectionOffset(offsetU, config));
          if (slot.kind === 'rocks') {
            return (
              <g key={slot.id} fill="#94A3B8" opacity={0.9}>
                <ellipse cx={lx} cy={ly - 2.5} rx={4.5} ry={3} />
                <ellipse cx={rx} cy={ry - 2.5} rx={4} ry={2.8} />
              </g>
            );
          }
          if (slot.kind === 'flowers') {
            return (
              <g key={slot.id}>
                <line x1={lx} y1={ly} x2={lx} y2={ly - 9} stroke="#4ADE80" strokeWidth={1.3} />
                <circle cx={lx} cy={ly - 10} r={2.4} fill="#F472B6" />
                <line x1={rx} y1={ry} x2={rx} y2={ry - 9} stroke="#4ADE80" strokeWidth={1.3} />
                <circle cx={rx} cy={ry - 10} r={2.4} fill="#FBBF24" />
              </g>
            );
          }
          const color = slot.kind === 'weeds' ? '#84CC16' : '#22C55E';
          const h = slot.kind === 'bushes' || slot.kind === 'berryBush' ? 12 : 10;
          return (
            <g key={slot.id} stroke={color} strokeWidth={1.6} strokeLinecap="round" fill="none">
              <path d={`M ${lx} ${ly} L ${lx - 3} ${ly - h}`} />
              <path d={`M ${lx} ${ly} L ${lx + 2} ${ly - h - 2}`} />
              <path d={`M ${rx} ${ry} L ${rx - 2} ${ry - h - 1}`} />
              <path d={`M ${rx} ${ry} L ${rx + 3} ${ry - h}`} />
            </g>
          );
        })}

        {/* Crisp road surface & grass verge top strokes */}
        <path
          d={buildStrokePath(roadTrackPts)}
          fill="none"
          stroke="#F59E0B"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <path
          d={buildStrokePath(leftGrassPts)}
          fill="none"
          stroke="#4ADE80"
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <path
          d={buildStrokePath(rightGrassPts)}
          fill="none"
          stroke="#4ADE80"
          strokeWidth={2.5}
          strokeLinecap="round"
        />

        {/* Labels for ruts, crown & edge slope */}
        <text x={W * 0.5} y={H - 7} textAnchor="middle" fill="#CBD5E1" fontSize="8" fontWeight="700">
          {rutDepth > 0.15 ? 'Wheel Ruts & Center Crown' : 'Flat Recessed Road Bed'}
        </text>
        <text x={W - 10} y={14} textAnchor="end" fill="#94A3B8" fontSize="8" fontWeight="700">
          {bankAngle < 0.35 ? 'Subtle Taper' : bankAngle > 0.7 ? 'Sharp Drop' : 'Medium Bank'}
        </text>

        {/* Interactive Drag Handle: Center Crown */}
        <g
          className="cursor-ns-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as SVGGElement).ownerSVGElement?.setPointerCapture?.(e.pointerId);
            setDragging('crown');
          }}
        >
          <circle
            cx={crownHandleX}
            cy={crownHandleY}
            r={dragging === 'crown' ? 6 : 4.8}
            fill="#10B981"
            stroke="#FFFFFF"
            strokeWidth={1.6}
          />
        </g>

        {/* Interactive Drag Handle: Wheel Rut / Road Depth */}
        <g
          className="cursor-ns-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as SVGGElement).ownerSVGElement?.setPointerCapture?.(e.pointerId);
            setDragging('rut');
          }}
        >
          <circle
            cx={rutHandleX}
            cy={rutHandleY}
            r={dragging === 'rut' ? 6 : 4.8}
            fill="#F97316"
            stroke="#FFFFFF"
            strokeWidth={1.6}
          />
        </g>

        {/* Interactive Drag Handle: Edge Slope Angle */}
        <g
          className="cursor-ew-resize"
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.currentTarget as SVGGElement).ownerSVGElement?.setPointerCapture?.(e.pointerId);
            setDragging('edge');
          }}
        >
          <rect
            x={edgeHandleX - 4.5}
            y={edgeHandleY - 4.5}
            width={9}
            height={9}
            rx={2}
            transform={`rotate(45 ${edgeHandleX} ${edgeHandleY})`}
            fill="#FBBF24"
            stroke="#FFFFFF"
            strokeWidth={1.5}
          />
        </g>
      </svg>

      <div className="flex items-center justify-between text-[9px] text-slate-400 px-0.5">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Crown
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-orange-500 inline-block" /> Depth/Ruts
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rotate-45 bg-amber-400 inline-block" /> Edge Angle
        </span>
      </div>
    </div>
  );
};
