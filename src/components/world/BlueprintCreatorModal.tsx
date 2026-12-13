import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Circle,
  DoorOpen,
  Eraser,
  Footprints,
  Minus,
  Pencil,
  RotateCcw,
  Square,
  Tag,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import {
  STARTER_BLUEPRINTS_2D,
  computeBlueprint2DStats,
  createEmptyBlueprint2D,
  type Blueprint2DDocument,
  type Blueprint2DStats,
  type BlueprintFloorId,
  type BlueprintToolId,
} from '../../types/blueprint2d';

export interface BlueprintCreatorModalProps {
  open: boolean;
  initialBlueprint?: Blueprint2DDocument | null;
  onClose: () => void;
  onApply: (payload: {
    blueprint: Blueprint2DDocument;
    stats: Blueprint2DStats;
    previewPngBase64: string;
  }) => void;
}

const FLOORS: { id: BlueprintFloorId; label: string }[] = [
  { id: 'basement', label: 'Dungeon / B1' },
  { id: 'floor1', label: 'Floor 1' },
  { id: 'floor2', label: 'Floor 2' },
  { id: 'floor3', label: 'Floor 3' },
];

const QUICK_LABELS = [
  'Throne Room',
  'Dungeon',
  'Treasure Vault',
  'Starship Hangar',
  'Command Deck',
  'Tavern Hall',
  'Armory',
  'Fireplace',
  'Secret Lab',
  'Landing Pad',
];

const GRID_HALF_CELLS = 11; // -11..+11 cells (44m x 44m drafting table)
const CANVAS_W = 880;
const CANVAS_H = 620;

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export const BlueprintCreatorModal: React.FC<BlueprintCreatorModalProps> = ({
  open,
  initialBlueprint,
  onClose,
  onApply,
}) => {
  const [doc, setDoc] = useState<Blueprint2DDocument>(() =>
    initialBlueprint ? structuredClone(initialBlueprint) : createEmptyBlueprint2D('My Blueprint')
  );
  const [history, setHistory] = useState<Blueprint2DDocument[]>([]);
  const [activeFloor, setActiveFloor] = useState<BlueprintFloorId>('floor1');
  const [tool, setTool] = useState<BlueprintToolId>('room');
  const [activeLabelText, setActiveLabelText] = useState('Throne Room');
  const [dragState, setDragState] = useState<{
    startGX: number;
    startGZ: number;
    curGX: number;
    curGZ: number;
    freePts?: [number, number][];
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (open && initialBlueprint) {
      setDoc(structuredClone(initialBlueprint));
    }
  }, [open, initialBlueprint]);

  const stats = useMemo(() => computeBlueprint2DStats(doc), [doc]);

  const cellPx = Math.min(CANVAS_W / (GRID_HALF_CELLS * 2 + 2), CANVAS_H / (GRID_HALF_CELLS * 2 + 2));
  const originPxX = CANVAS_W * 0.5;
  const originPxY = CANVAS_H * 0.5;

  const gridToPx = useCallback(
    (gx: number, gz: number): [number, number] => [
      originPxX + gx * cellPx,
      originPxY + gz * cellPx,
    ],
    [cellPx, originPxX, originPxY]
  );

  const clientToGrid = useCallback(
    (clientX: number, clientY: number, snapHalf = false): [number, number] => {
      const canvas = canvasRef.current;
      if (!canvas) return [0, 0];
      const rect = canvas.getBoundingClientRect();
      const px = ((clientX - rect.left) / rect.width) * CANVAS_W;
      const py = ((clientY - rect.top) / rect.height) * CANVAS_H;
      const rawGX = (px - originPxX) / cellPx;
      const rawGZ = (py - originPxY) / cellPx;
      const step = snapHalf ? 0.5 : 1.0;
      const gx = Math.max(-GRID_HALF_CELLS, Math.min(GRID_HALF_CELLS, Math.round(rawGX / step) * step));
      const gz = Math.max(-GRID_HALF_CELLS, Math.min(GRID_HALF_CELLS, Math.round(rawGZ / step) * step));
      return [gx, gz];
    },
    [cellPx, originPxX, originPxY]
  );

  const commitDoc = useCallback((updater: (prev: Blueprint2DDocument) => Blueprint2DDocument) => {
    setDoc((prev) => {
      setHistory((h) => [...h.slice(-24), structuredClone(prev)]);
      return updater(prev);
    });
  }, []);

  const handleUndo = () => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const last = h[h.length - 1];
      setDoc(last);
      return h.slice(0, -1);
    });
  };

  // Render the blueprint canvas
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1) Classic Blueprint Navy Background
    ctx.fillStyle = '#0A1E3D';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // 2) Crisp 2.0m Modular Gridlines
    for (let g = -GRID_HALF_CELLS; g <= GRID_HALF_CELLS; g++) {
      const [x] = gridToPx(g, 0);
      const [, y] = gridToPx(0, g);
      const isMajor = g % 5 === 0;
      ctx.strokeStyle = isMajor ? 'rgba(96, 165, 250, 0.30)' : 'rgba(96, 165, 250, 0.13)';
      ctx.lineWidth = isMajor ? 1.25 : 0.75;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CANVAS_H);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CANVAS_W, y);
      ctx.stroke();
    }

    // Subtle front-entrance & scale legend
    ctx.fillStyle = 'rgba(147, 197, 253, 0.55)';
    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('1 GRID SQUARE = 2m × 2m (43 sq ft)  •  HERO = 1.85m', 14, 22);
    ctx.fillText('▼ FRONT / MAIN ENTRANCE SIDE ▼', CANVAS_W * 0.5 - 108, CANVAS_H - 12);

    // 3) Water / Moat zones (visible across all floors)
    for (const wz of doc.waterZones) {
      const [x0, y0] = gridToPx(wz.gx, wz.gz);
      const wPx = wz.gw * cellPx;
      const hPx = wz.gd * cellPx;
      ctx.fillStyle = 'rgba(14, 165, 233, 0.28)';
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.fillRect(x0, y0, wPx, hPx);
      ctx.strokeRect(x0, y0, wPx, hPx);
      ctx.fillStyle = '#7DD3FC';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('WATER / MOAT', x0 + 6, y0 + 14);
    }

    // 4) Bridges (visible across all floors)
    for (const br of doc.bridges) {
      const [x1, y1] = gridToPx(br.x1, br.z1);
      const [x2, y2] = gridToPx(br.x2, br.z2);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const drawFloorEntities = (floorId: BlueprintFloorId, isGhost: boolean) => {
      ctx.save();
      ctx.globalAlpha = isGhost ? 0.24 : 1.0;

      // Rooms (thick luminous blueprint blue walls!)
      for (const r of doc.rooms.filter((x) => x.floor === floorId)) {
        const [x0, y0] = gridToPx(r.gx, r.gz);
        const wPx = r.gw * cellPx;
        const hPx = r.gd * cellPx;
        ctx.fillStyle = floorId === 'basement' ? 'rgba(168, 85, 247, 0.18)' : 'rgba(59, 130, 246, 0.16)';
        ctx.fillRect(x0, y0, wPx, hPx);
        ctx.strokeStyle = floorId === 'basement' ? '#C084FC' : '#60A5FA';
        ctx.lineWidth = isGhost ? 2 : 5;
        ctx.strokeRect(x0, y0, wPx, hPx);

        if (!isGhost) {
          const wM = Math.abs(r.gw * doc.cellMeters);
          const dM = Math.abs(r.gd * doc.cellMeters);
          const sqFt = Math.round(wM * dM * 10.7639);
          ctx.fillStyle = '#E0F2FE';
          ctx.font = 'bold 11px ui-monospace, monospace';
          ctx.fillText(`${wM}m × ${dM}m (${sqFt} ft²)`, x0 + 6, y0 + 16);
          if (r.label) {
            ctx.fillStyle = '#FDE047';
            ctx.font = 'bold 12px sans-serif';
            ctx.fillText(r.label, x0 + 6, y0 + 32);
          }
        }
      }

      // Wall Lines
      for (const wl of doc.walls.filter((x) => x.floor === floorId)) {
        const [x1, y1] = gridToPx(wl.x1, wl.z1);
        const [x2, y2] = gridToPx(wl.x2, wl.z2);
        ctx.strokeStyle = '#93C5FD';
        ctx.lineWidth = isGhost ? 2 : 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Freestyle Curves
      for (const fp of doc.freestylePaths.filter((x) => x.floor === floorId)) {
        if (fp.points.length < 2) continue;
        ctx.strokeStyle = '#67E8F9';
        ctx.lineWidth = isGhost ? 1.5 : 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const [sx, sy] = gridToPx(fp.points[0][0], fp.points[0][1]);
        ctx.moveTo(sx, sy);
        for (let i = 1; i < fp.points.length; i++) {
          const [px, py] = gridToPx(fp.points[i][0], fp.points[i][1]);
          ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Round Towers / Turrets / Landing Pads
      for (const t of doc.towers.filter((x) => x.floor === floorId)) {
        const [cx, cy] = gridToPx(t.gx, t.gz);
        const rPx = t.radiusCells * cellPx;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.strokeStyle = '#93C5FD';
        ctx.lineWidth = isGhost ? 2 : 4.5;
        ctx.beginPath();
        ctx.arc(cx, cy, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (!isGhost) {
          ctx.fillStyle = '#E0F2FE';
          ctx.font = 'bold 10px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(t.label || 'TOWER', cx, cy + 4);
          ctx.textAlign = 'left';
        }
      }

      // Doors & Windows
      for (const op of doc.openings.filter((x) => x.floor === floorId)) {
        const [ox, oy] = gridToPx(op.gx, op.gz);
        if (op.kind === 'door') {
          ctx.strokeStyle = '#FACC15';
          ctx.fillStyle = '#FACC15';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(ox, oy, cellPx * 0.42, 0, Math.PI * 0.5);
          ctx.stroke();
          ctx.fillRect(ox - 5, oy - 5, 10, 10);
        } else {
          ctx.strokeStyle = '#38BDF8';
          ctx.fillStyle = '#E0F2FE';
          ctx.lineWidth = 2.5;
          ctx.fillRect(ox - 7, oy - 4, 14, 8);
          ctx.strokeRect(ox - 7, oy - 4, 14, 8);
        }
      }

      // Stairs (Spiral or Straight)
      for (const st of doc.stairs.filter((x) => x.floor === floorId)) {
        const [sx, sy] = gridToPx(st.gx, st.gz);
        ctx.strokeStyle = '#F472B6';
        ctx.fillStyle = 'rgba(244, 114, 182, 0.25)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sx, sy, cellPx * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FCE7F3';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(st.style === 'spiral' ? 'SPIRAL' : 'STAIRS', sx, sy + 3);
        ctx.textAlign = 'left';
      }

      // Room / Prop Labels
      if (!isGhost) {
        for (const lb of doc.labels.filter((x) => x.floor === floorId)) {
          const [lx, ly] = gridToPx(lb.gx, lb.gz);
          ctx.font = 'bold 11px sans-serif';
          const tw = ctx.measureText(lb.text).width;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.fillRect(lx - 4, ly - 13, tw + 8, 18);
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 1;
          ctx.strokeRect(lx - 4, ly - 13, tw + 8, 18);
          ctx.fillStyle = '#FEF08A';
          ctx.fillText(lb.text, lx, ly);
        }
      }

      ctx.restore();
    };

    // Onion-skin ghost of Floor 1 when editing upper floors or dungeon
    if (activeFloor !== 'floor1') {
      drawFloorEntities('floor1', true);
    }
    drawFloorEntities(activeFloor, false);

    // 5) Live Drag Preview
    if (dragState) {
      const [sx, sy] = gridToPx(dragState.startGX, dragState.startGZ);
      const [cx, cy] = gridToPx(dragState.curGX, dragState.curGZ);
      ctx.save();
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      if (tool === 'room' || tool === 'water') {
        const x0 = Math.min(sx, cx);
        const y0 = Math.min(sy, cy);
        const w = Math.abs(cx - sx);
        const h = Math.abs(cy - sy);
        ctx.strokeRect(x0, y0, w, h);
        const wM = Math.abs(dragState.curGX - dragState.startGX) * doc.cellMeters;
        const dM = Math.abs(dragState.curGZ - dragState.startGZ) * doc.cellMeters;
        const sqFt = Math.round(wM * dM * 10.7639);
        ctx.setLineDash([]);
        ctx.fillStyle = '#FEF08A';
        ctx.font = 'bold 12px ui-monospace, monospace';
        ctx.fillText(`${wM}m × ${dM}m (${sqFt} ft²)`, x0 + 6, y0 - 6);
      } else if (tool === 'tower') {
        const rPx = Math.max(cellPx * 0.7, Math.hypot(cx - sx, cy - sy));
        ctx.beginPath();
        ctx.arc(sx, sy, rPx, 0, Math.PI * 2);
        ctx.stroke();
      } else if (tool === 'wall' || tool === 'bridge') {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(cx, cy);
        ctx.stroke();
      } else if (tool === 'freestyle' && dragState.freePts && dragState.freePts.length > 1) {
        ctx.setLineDash([]);
        ctx.beginPath();
        const [fx0, fy0] = gridToPx(dragState.freePts[0][0], dragState.freePts[0][1]);
        ctx.moveTo(fx0, fy0);
        for (let i = 1; i < dragState.freePts.length; i++) {
          const [fx, fy] = gridToPx(dragState.freePts[i][0], dragState.freePts[i][1]);
          ctx.lineTo(fx, fy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [open, doc, activeFloor, dragState, tool, gridToPx, cellPx]);

  if (!open) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const snapHalf = tool === 'door' || tool === 'window' || tool === 'stairsSpiral' || tool === 'stairsStraight' || tool === 'label' || tool === 'erase';
    const [gx, gz] = clientToGrid(e.clientX, e.clientY, snapHalf);

    if (tool === 'door' || tool === 'window') {
      commitDoc((prev) => ({
        ...prev,
        openings: [
          ...prev.openings,
          { id: makeId(tool), floor: activeFloor, kind: tool, gx, gz, orientation: 'horizontal' },
        ],
      }));
      return;
    }
    if (tool === 'stairsSpiral' || tool === 'stairsStraight') {
      commitDoc((prev) => ({
        ...prev,
        stairs: [
          ...prev.stairs,
          { id: makeId('stair'), floor: activeFloor, style: tool === 'stairsSpiral' ? 'spiral' : 'straight', gx, gz },
        ],
      }));
      return;
    }
    if (tool === 'label') {
      const text = activeLabelText.trim() || 'Room';
      commitDoc((prev) => {
        // If clicked inside an existing room on this floor, label that room directly
        const hitRoom = prev.rooms.find(
          (r) => r.floor === activeFloor && gx >= r.gx && gx <= r.gx + r.gw && gz >= r.gz && gz <= r.gz + r.gd
        );
        if (hitRoom) {
          return {
            ...prev,
            rooms: prev.rooms.map((r) => (r.id === hitRoom.id ? { ...r, label: text } : r)),
          };
        }
        return {
          ...prev,
          labels: [...prev.labels, { id: makeId('lbl'), floor: activeFloor, gx, gz, text }],
        };
      });
      return;
    }
    if (tool === 'erase') {
      commitDoc((prev) => ({
        ...prev,
        openings: prev.openings.filter((o) => !(o.floor === activeFloor && Math.hypot(o.gx - gx, o.gz - gz) < 0.85)),
        stairs: prev.stairs.filter((s) => !(s.floor === activeFloor && Math.hypot(s.gx - gx, s.gz - gz) < 0.9)),
        labels: prev.labels.filter((l) => !(l.floor === activeFloor && Math.hypot(l.gx - gx, l.gz - gz) < 1.1)),
        towers: prev.towers.filter((t) => !(t.floor === activeFloor && Math.hypot(t.gx - gx, t.gz - gz) <= t.radiusCells + 0.3)),
        rooms: prev.rooms.filter((r) => !(r.floor === activeFloor && gx >= r.gx && gx <= r.gx + r.gw && gz >= r.gz && gz <= r.gz + r.gd)),
        waterZones: prev.waterZones.filter((w) => !(gx >= w.gx && gx <= w.gx + w.gw && gz >= w.gz && gz <= w.gz + w.gd)),
        bridges: prev.bridges.filter((b) => Math.hypot((b.x1 + b.x2) * 0.5 - gx, (b.z1 + b.z2) * 0.5 - gz) > 1.2),
      }));
      return;
    }

    setDragState({
      startGX: gx,
      startGZ: gz,
      curGX: gx,
      curGZ: gz,
      freePts: tool === 'freestyle' ? [[gx, gz]] : undefined,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragState) return;
    const [gx, gz] = clientToGrid(e.clientX, e.clientY, tool === 'freestyle' || tool === 'tower');
    setDragState((prev) =>
      prev
        ? {
            ...prev,
            curGX: gx,
            curGZ: gz,
            freePts: prev.freePts ? [...prev.freePts, [gx, gz]] : undefined,
          }
        : null
    );
  };

  const handlePointerUp = () => {
    if (!dragState) return;
    const { startGX, startGZ, curGX, curGZ, freePts } = dragState;
    setDragState(null);

    if (tool === 'room') {
      const gx = Math.min(startGX, curGX);
      const gz = Math.min(startGZ, curGZ);
      const gw = Math.abs(curGX - startGX);
      const gd = Math.abs(curGZ - startGZ);
      if (gw >= 1 && gd >= 1) {
        commitDoc((prev) => ({
          ...prev,
          rooms: [...prev.rooms, { id: makeId('room'), floor: activeFloor, gx, gz, gw, gd }],
        }));
      }
    } else if (tool === 'water') {
      const gx = Math.min(startGX, curGX);
      const gz = Math.min(startGZ, curGZ);
      const gw = Math.abs(curGX - startGX);
      const gd = Math.abs(curGZ - startGZ);
      if (gw >= 1 && gd >= 1) {
        commitDoc((prev) => ({
          ...prev,
          waterZones: [...prev.waterZones, { id: makeId('water'), gx, gz, gw, gd }],
        }));
      }
    } else if (tool === 'tower') {
      const rad = Math.max(0.8, Math.min(2.5, Number(Math.hypot(curGX - startGX, curGZ - startGZ).toFixed(2)) || 1.2));
      commitDoc((prev) => ({
        ...prev,
        towers: [...prev.towers, { id: makeId('tower'), floor: activeFloor, gx: startGX, gz: startGZ, radiusCells: rad }],
      }));
    } else if (tool === 'wall') {
      if (Math.hypot(curGX - startGX, curGZ - startGZ) >= 1) {
        commitDoc((prev) => ({
          ...prev,
          walls: [...prev.walls, { id: makeId('wall'), floor: activeFloor, x1: startGX, z1: startGZ, x2: curGX, z2: curGZ }],
        }));
      }
    } else if (tool === 'bridge') {
      if (Math.hypot(curGX - startGX, curGZ - startGZ) >= 1) {
        commitDoc((prev) => ({
          ...prev,
          bridges: [...prev.bridges, { id: makeId('bridge'), x1: startGX, z1: startGZ, x2: curGX, z2: curGZ }],
        }));
      }
    } else if (tool === 'freestyle' && freePts && freePts.length >= 2) {
      commitDoc((prev) => ({
        ...prev,
        freestylePaths: [...prev.freestylePaths, { id: makeId('free'), floor: activeFloor, points: freePts }],
      }));
    }
  };

  const handleApplyBlueprint = () => {
    const canvas = canvasRef.current;
    const dataUrl = canvas ? canvas.toDataURL('image/png') : '';
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
    onApply({
      blueprint: structuredClone(doc),
      stats,
      previewPngBase64: base64,
    });
  };

  const TOOLS: { id: BlueprintToolId; label: string; icon: React.ReactNode }[] = [
    { id: 'room', label: 'Room Box', icon: <Square size={14} /> },
    { id: 'wall', label: 'Wall Line', icon: <Minus size={14} /> },
    { id: 'tower', label: 'Tower / Pad', icon: <Circle size={14} /> },
    { id: 'door', label: 'Door / Gate', icon: <DoorOpen size={14} /> },
    { id: 'window', label: 'Window', icon: <Square size={12} /> },
    { id: 'stairsSpiral', label: 'Spiral Stairs', icon: <Footprints size={14} /> },
    { id: 'stairsStraight', label: 'Straight Stairs', icon: <Footprints size={14} /> },
    { id: 'water', label: 'Moat / Water', icon: <Waves size={14} /> },
    { id: 'bridge', label: 'Bridge', icon: <Minus size={14} /> },
    { id: 'freestyle', label: 'Freestyle', icon: <Pencil size={14} /> },
    { id: 'label', label: 'Tag Room', icon: <Tag size={14} /> },
    { id: 'erase', label: 'Erase', icon: <Eraser size={14} /> },
  ];

  return (
    <div className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3">
      <div className="w-full max-w-5xl rounded-2xl border border-sky-400/35 bg-[#091930] text-sky-50 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header Bar */}
        <div className="px-4 py-2.5 border-b border-sky-400/25 bg-[#0D2344] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
              📐 2D Blueprint Designer
            </span>
            <input
              type="text"
              value={doc.title}
              onChange={(e) => setDoc((prev) => ({ ...prev, title: e.target.value }))}
              className="px-2 py-0.5 rounded bg-[#08172E] border border-sky-400/30 text-xs font-bold text-white focus:outline-none focus:border-sky-300"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-sky-300/80 font-bold uppercase mr-1">Starters:</span>
            {(
              [
                ['castle', '🏰 Castle'],
                ['dungeon', '⚔️ Dungeon'],
                ['spaceport', '🚀 Spaceport'],
                ['cottage', '🏡 Cottage'],
              ] as const
            ).map(([key, lbl]) => (
              <button
                key={key}
                type="button"
                onClick={() => commitDoc(() => structuredClone(STARTER_BLUEPRINTS_2D[key]))}
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/30 text-sky-100 transition"
              >
                {lbl}
              </button>
            ))}
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-40 text-sky-200"
              title="Undo"
            >
              <RotateCcw size={13} />
            </button>
            <button
              type="button"
              onClick={() => commitDoc(() => createEmptyBlueprint2D(doc.title))}
              className="p-1.5 rounded-lg bg-rose-900/60 hover:bg-rose-800 text-rose-200"
              title="Clear Blueprint"
            >
              <Trash2 size={13} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-sky-200"
              title="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Main Drafting Area */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left Tool Strip */}
          <div className="w-44 shrink-0 border-r border-sky-400/20 bg-[#0A1C36] p-2.5 flex flex-col gap-2 overflow-y-auto">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300/80">
              Blueprint Tools
            </div>
            <div className="grid grid-cols-1 gap-1">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition text-left ${
                    tool === t.id
                      ? 'bg-sky-500 text-slate-950 border-sky-300 shadow-sm'
                      : 'bg-[#0E274A] text-sky-100 border-sky-400/20 hover:border-sky-400/50'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {tool === 'label' && (
              <div className="pt-2 border-t border-sky-400/20 space-y-1.5">
                <div className="text-[10px] font-bold text-amber-300">Room / Prop Tag:</div>
                <input
                  type="text"
                  value={activeLabelText}
                  onChange={(e) => setActiveLabelText(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[#07152B] border border-amber-400/40 text-[11px] text-amber-100"
                />
                <div className="flex flex-wrap gap-1">
                  {QUICK_LABELS.map((ql) => (
                    <button
                      key={ql}
                      type="button"
                      onClick={() => setActiveLabelText(ql)}
                      className="px-1.5 py-0.5 rounded text-[9px] bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/30"
                    >
                      {ql}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Center Canvas & Floor Tabs */}
          <div className="flex-1 flex flex-col min-w-0 bg-[#08172E]">
            {/* Floor Tabs */}
            <div className="px-3 py-1.5 border-b border-sky-400/20 flex items-center justify-between gap-2 bg-[#0B203F]">
              <div className="flex gap-1">
                {FLOORS.map((fl) => (
                  <button
                    key={fl.id}
                    type="button"
                    onClick={() => setActiveFloor(fl.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                      activeFloor === fl.id
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : 'bg-[#0E274A] text-sky-200 border-sky-400/25 hover:border-sky-300'
                    }`}
                  >
                    {fl.label}
                  </button>
                ))}
              </div>
              <span className="text-[10px] text-sky-300/80">
                Placement only — tell the AI your style &amp; materials next!
              </span>
            </div>

            <div className="flex-1 flex items-center justify-center p-2 overflow-hidden">
              <canvas
                ref={canvasRef}
                width={CANVAS_W}
                height={CANVAS_H}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-full max-w-[880px] max-h-[620px] object-contain rounded-xl border border-sky-400/35 cursor-crosshair touch-none shadow-inner"
              />
            </div>
          </div>
        </div>

        {/* Footer Stats & Apply */}
        <div className="px-4 py-2.5 border-t border-sky-400/25 bg-[#0D2344] flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-sky-200">
            {stats.summaryText}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-sky-100"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyBlueprint}
              className="px-4 py-1.5 rounded-lg text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 flex items-center gap-1.5 shadow-md transition"
            >
              <Check size={14} />
              Apply Blueprint to AI →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
