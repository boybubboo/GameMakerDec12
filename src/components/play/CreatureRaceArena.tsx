import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Car,
  ChevronLeft,
  ChevronRight,
  Flag,
  RotateCcw,
  Sparkles,
  Trophy,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import {
  buildRacerCardFromCustomMonster,
  getStarterCreatureRacers,
  type CreatureRacerCard,
} from '../../data/creatureRacingStarters';
import {
  animateQuadrupedMonster,
  buildQuadrupedMonsterMesh,
  type QuadrupedAnimState,
  type QuadrupedMonsterRig,
} from '../../three/quadrupedMonsterBuilder';
import {
  CreatureSpecialVfxInstance,
  createDefaultCreatureSpecial,
  playCreatureSpecialSfx,
  resolveCreatureSpecialAnchorObject,
} from '../../three/quadruped/creatureSpecialVfx';

interface CreatureRaceArenaProps {
  store: MakerStore;
  onExitPlay: () => void;
  onSwitchToCarMode: () => void;
  onOpenCreatureMaker?: () => void;
}

// ---------------------------------------------------------------------------
// Master Scenic Track Definition (Closed-Loop Grand Meadow Circuit)
// ---------------------------------------------------------------------------
const TRACK_CONTROL_POINTS: Array<[number, number, number]> = [
  [0, 0, 0],
  [0, 0.2, 42],
  [26, 1.8, 78],
  [72, 3.2, 86],
  [112, 1.4, 58],
  [118, 0.0, 12],
  [92, 0.6, -26],
  [54, 2.4, -46],
  [18, 1.2, -74],
  [-28, 0.4, -68],
  [-46, 1.6, -26],
  [-22, 0.4, -18],
];

const TRACK_HALF_WIDTH = 6.5;
const TOTAL_LAPS = 3;

interface TrackSample {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  t: number;
}

interface TrackBoostPad {
  t: number;
  laneOffset: number;
  pos: THREE.Vector3;
  yaw: number;
}

interface TrackRamp {
  t: number;
  laneOffset: number;
  pos: THREE.Vector3;
  yaw: number;
}

interface TrackObstacle {
  t: number;
  laneOffset: number;
  pos: THREE.Vector3;
  radius: number;
}

function buildMasterTrackData() {
  const curve = new THREE.CatmullRomCurve3(
    TRACK_CONTROL_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true,
    'catmullrom',
    0.45
  );

  const sampleCount = 240;
  const samples: TrackSample[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const pos = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tangent).normalize();
    samples.push({ pos, tangent, right, t });
  }

  const boostFracs: Array<[number, number]> = [
    [0.08, 0],
    [0.24, -1.8],
    [0.42, 1.6],
    [0.58, 0],
    [0.74, -1.5],
    [0.9, 1.4],
  ];
  const boostPads: TrackBoostPad[] = boostFracs.map(([t, lane]) => {
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tan).normalize();
    const pos = pt.clone().addScaledVector(right, lane);
    return { t, laneOffset: lane, pos, yaw: Math.atan2(tan.x, tan.z) };
  });

  const rampFracs: Array<[number, number]> = [
    [0.16, 0.5],
    [0.51, -0.5],
    [0.82, 0.0],
  ];
  const ramps: TrackRamp[] = rampFracs.map(([t, lane]) => {
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tan).normalize();
    const pos = pt.clone().addScaledVector(right, lane);
    return { t, laneOffset: lane, pos, yaw: Math.atan2(tan.x, tan.z) };
  });

  const obsFracs: Array<[number, number]> = [
    [0.12, 2.8],
    [0.31, -2.6],
    [0.46, 2.4],
    [0.65, -2.5],
    [0.78, 2.7],
    [0.94, -2.4],
  ];
  const obstacles: TrackObstacle[] = obsFracs.map(([t, lane]) => {
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), tan).normalize();
    const pos = pt.clone().addScaledVector(right, lane);
    return { t, laneOffset: lane, pos, radius: 1.05 };
  });

  return { curve, samples, boostPads, ramps, obstacles };
}

function findClosestTrackSample(samples: TrackSample[], x: number, z: number): {
  sample: TrackSample;
  idx: number;
  distSq: number;
  lateral: number;
} {
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const dx = x - samples[i].pos.x;
    const dz = z - samples[i].pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  const s = samples[bestIdx];
  const lateral = (x - s.pos.x) * s.right.x + (z - s.pos.z) * s.right.z;
  return { sample: s, idx: bestIdx, distSq: bestDistSq, lateral };
}

/**
 * Builds a stylized seated Hero Rider mounted in `rideHorse` saddle posture
 * (knees straddling the creature's ribs, hands gripping reins, leaning into turns).
 */
function buildMountedRiderMesh(shirtColor: string, accentColor: string): THREE.Group {
  const rider = new THREE.Group();
  rider.name = 'MountedHeroRider';

  const skinMat = new THREE.MeshStandardMaterial({ color: '#F3C7A6', roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1E3A5F', roughness: 0.78 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#3B2314', roughness: 0.8 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.35, metalness: 0.15 });
  const saddleMat = new THREE.MeshStandardMaterial({ color: '#6D3B1E', roughness: 0.82 });

  // Compact leather riding saddle pad
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.5), saddleMat);
  saddle.position.set(0, 0.02, 0);
  saddle.castShadow = true;
  rider.add(saddle);

  // Seated hips & torso leaning slightly forward in jockey/rideHorse pose
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.24, 6, 12), shirtMat);
  torso.position.set(0, 0.32, -0.02);
  torso.rotation.x = 0.22;
  torso.castShadow = true;
  rider.add(torso);

  // Head + racing goggles/helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), skinMat);
  head.position.set(0, 0.62, 0.05);
  head.castShadow = true;
  rider.add(head);

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    helmetMat
  );
  cap.position.set(0, 0.64, 0.04);
  cap.rotation.x = -0.15;
  rider.add(cap);

  // Straddling legs (left & right thighs + boots gripping creature flanks)
  ([-1, 1] as const).forEach((s) => {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.2, 5, 10), pantsMat);
    thigh.position.set(s * 0.22, 0.12, 0.06);
    thigh.rotation.set(0.75, 0, -s * 0.45);
    rider.add(thigh);

    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.18, 5, 10), bootMat);
    boot.position.set(s * 0.26, -0.06, 0.16);
    boot.rotation.set(-0.25, 0, 0);
    rider.add(boot);

    // Arms reaching forward to hold reins
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.24, 5, 10), shirtMat);
    arm.position.set(s * 0.18, 0.36, 0.16);
    arm.rotation.set(1.05, -s * 0.18, s * 0.12);
    rider.add(arm);
  });

  // Flowing scarf tail fluttering behind rider!
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 0.42), helmetMat);
  scarf.position.set(0, 0.46, -0.22);
  scarf.rotation.x = 0.22;
  scarf.name = 'RiderScarf';
  rider.add(scarf);

  return rider;
}

function playRaceBeep(freq: number, dur = 0.16): void {
  if (typeof window === 'undefined') return;
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.14, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  } catch {
    // Ignore autoplay restrictions
  }
}

export const CreatureRaceArena: React.FC<CreatureRaceArenaProps> = ({
  store,
  onExitPlay,
  onSwitchToCarMode,
  onOpenCreatureMaker,
}) => {
  // Combine Starter Creatures + any Custom Creatures built by the user!
  const allRacers = useMemo<CreatureRacerCard[]>(() => {
    const starters = getStarterCreatureRacers();
    const custom = (store.currentProject?.customMonsters ?? []).map((m) =>
      buildRacerCardFromCustomMonster(m)
    );
    return [...custom, ...starters];
  }, [store.currentProject?.customMonsters]);

  const [phase, setPhase] = useState<'select' | 'racing'>('select');
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [rivalIdx, setRivalIdx] = useState<number>(() => (allRacers.length > 1 ? 1 : 0));

  const playerCard = allRacers[selectedIdx % allRacers.length] ?? allRacers[0];
  const rivalCard =
    allRacers[rivalIdx % allRacers.length] ??
    allRacers[allRacers.length > 1 ? 1 : 0] ??
    playerCard;

  // Race live HUD state
  const [countdown, setCountdown] = useState<number>(3);
  const [hudState, setHudState] = useState({
    place: 1 as 1 | 2,
    lap: 1,
    speedKmh: 0,
    boostPct: 100,
    elapsedSec: 0,
    playerNorm: 0,
    rivalNorm: 0,
    finished: false,
    winner: null as 'player' | 'rival' | null,
    finishTimeSec: 0,
  });
  const [raceNonce, setRaceNonce] = useState(0);

  // ---------------------------------------------------------------------------
  // PHASE 1: Live 3D Turntable Preview of Selected Ride + Mounted Hero
  // ---------------------------------------------------------------------------
  const showcaseRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (phase !== 'select') return;
    const container = showcaseRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E1B24');

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.05,
      60
    );
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight('#E0F2FE', '#1E3A2F', 1.25));
    const sun = new THREE.DirectionalLight('#FFF7E0', 1.75);
    sun.position.set(4, 7, 5);
    scene.add(sun);

    // Meadow pedestal
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.95, 0.22, 32),
      new THREE.MeshStandardMaterial({ color: '#3F8F4F', roughness: 0.85 })
    );
    ped.position.y = -0.11;
    scene.add(ped);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(1.82, 0.06, 10, 40),
      new THREE.MeshStandardMaterial({ color: playerCard.accentHex, roughness: 0.35 })
    );
    rim.rotation.x = Math.PI * 0.5;
    scene.add(rim);

    const mountGroup = new THREE.Group();
    const creatureMesh = buildQuadrupedMonsterMesh(playerCard.blueprint, { resolution: 24 });
    mountGroup.add(creatureMesh);
    const rig = creatureMesh.userData.quadrupedRig as QuadrupedMonsterRig | undefined;

    // Seat the Hero Rider cleanly on the creature's back!
    const rider = buildMountedRiderMesh('#2563EB', playerCard.accentHex);
    if (rig) {
      rider.position.set(0, 0.24, 0.0);
      rig.torsoBone.add(rider);
    }
    scene.add(mountGroup);

    // Auto-frame camera to creature + rider
    mountGroup.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(mountGroup);
    const c = new THREE.Vector3();
    const s = new THREE.Vector3();
    bb.getCenter(c);
    bb.getSize(s);
    const dist = THREE.MathUtils.clamp(Math.max(s.x, s.y, s.z, 1.4) * 2.1, 3.0, 7.8);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      camera.aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    });
    ro.observe(container);

    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;
    let walkPhase = 0;

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;
      walkPhase += dt * 5.2;

      mountGroup.rotation.y = elapsed * 0.55;
      if (rig) {
        const animSt: QuadrupedAnimState =
          playerCard.locomotionStyle === 'lowHover' ? 'fly' : 'walk';
        animateQuadrupedMonster(rig, dt, elapsed, walkPhase, 0.62, animSt, 0);
      }

      camera.position.set(0, c.y + dist * 0.28, dist);
      camera.lookAt(0, c.y, 0);
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.dispose();
    };
  }, [phase, playerCard]);

  // ---------------------------------------------------------------------------
  // PHASE 2: Live 3D Creature Race vs AI Rival on Grand Meadow Circuit
  // ---------------------------------------------------------------------------
  const raceCanvasRef = useRef<HTMLDivElement | null>(null);
  const trackData = useMemo(() => buildMasterTrackData(), []);

  useEffect(() => {
    if (phase !== 'racing') return;
    const container = raceCanvasRef.current;
    if (!container) return;

    setCountdown(3);
    setHudState({
      place: 1,
      lap: 1,
      speedKmh: 0,
      boostPct: 100,
      elapsedSec: 0,
      playerNorm: 0,
      rivalNorm: 0,
      finished: false,
      winner: null,
      finishTimeSec: 0,
    });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#7CC4FA');
    scene.fog = new THREE.Fog('#A8D8FC', 65, 220);

    const camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      360
    );
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Bright sunny lighting
    scene.add(new THREE.HemisphereLight('#E0F4FF', '#3F7D45', 1.15));
    const sun = new THREE.DirectionalLight('#FFF6D6', 1.75);
    sun.position.set(45, 75, 35);
    sun.castShadow = true;
    scene.add(sun);

    // Lush rolling meadow floor
    const groundGeo = new THREE.PlaneGeometry(380, 380, 24, 24);
    groundGeo.rotateX(-Math.PI * 0.5);
    const groundMat = new THREE.MeshStandardMaterial({ color: '#58A54C', roughness: 0.92 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(36, -0.35, 8);
    ground.receiveShadow = true;
    scene.add(ground);

    // Build closed-loop Track Ribbon + Red/White Racing Curbs
    const { samples, boostPads, ramps, obstacles } = trackData;
    const roadVerts: number[] = [];
    const roadUvs: number[] = [];
    const roadIndices: number[] = [];
    const curbVerts: number[] = [];
    const curbCols: number[] = [];
    const curbIndices: number[] = [];

    const N = samples.length;
    for (let i = 0; i <= N; i++) {
      const s = samples[i % N];
      const leftPt = s.pos.clone().addScaledVector(s.right, -TRACK_HALF_WIDTH);
      const rightPt = s.pos.clone().addScaledVector(s.right, TRACK_HALF_WIDTH);
      roadVerts.push(leftPt.x, leftPt.y + 0.04, leftPt.z, rightPt.x, rightPt.y + 0.04, rightPt.z);
      roadUvs.push(0, i * 0.25, 1, i * 0.25);

      if (i < N) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        roadIndices.push(a, c, b, b, c, d);
      }

      // Alternating red/white racing curbs on both edges
      const isRed = i % 2 === 0;
      const col = isRed ? [0.92, 0.24, 0.22] : [0.97, 0.97, 0.94];
      for (const side of [-1, 1] as const) {
        const inner = s.pos.clone().addScaledVector(s.right, side * TRACK_HALF_WIDTH);
        const outer = s.pos.clone().addScaledVector(s.right, side * (TRACK_HALF_WIDTH + 0.85));
        const baseIdx = curbVerts.length / 3;
        curbVerts.push(inner.x, inner.y + 0.08, inner.z, outer.x, outer.y + 0.02, outer.z);
        curbCols.push(...col, ...col);
        if (i < N) {
          const stride = 4;
          const nextBase = baseIdx + stride;
          if (side < 0) {
            curbIndices.push(baseIdx, nextBase, baseIdx + 1, baseIdx + 1, nextBase, nextBase + 1);
          } else {
            curbIndices.push(baseIdx, baseIdx + 1, nextBase, baseIdx + 1, nextBase + 1, nextBase);
          }
        }
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    roadGeo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(
      roadGeo,
      new THREE.MeshStandardMaterial({ color: '#D4B483', roughness: 0.9 })
    );
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    const curbGeo = new THREE.BufferGeometry();
    curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
    curbGeo.setAttribute('color', new THREE.Float32BufferAttribute(curbCols, 3));
    curbGeo.setIndex(curbIndices);
    curbGeo.computeVertexNormals();
    scene.add(new THREE.Mesh(curbGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));

    // Checkered Start / Finish Arch
    const startS = samples[0];
    const startYaw = Math.atan2(startS.tangent.x, startS.tangent.z);
    const archGroup = new THREE.Group();
    archGroup.position.copy(startS.pos);
    archGroup.rotation.y = startYaw;
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#EF4444', roughness: 0.5 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: '#FACC15', roughness: 0.4 });
    ([-1, 1] as const).forEach((s) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 7.2, 12), pillarMat);
      post.position.set(s * (TRACK_HALF_WIDTH + 0.8), 3.6, 0);
      archGroup.add(post);
    });
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry((TRACK_HALF_WIDTH + 1.2) * 2, 1.3, 0.7), bannerMat);
    crossbar.position.set(0, 6.8, 0);
    archGroup.add(crossbar);
    // Checkered road finish strip
    for (let c = -6; c < 6; c++) {
      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(1.05, 0.08, 1.6),
        new THREE.MeshStandardMaterial({ color: c % 2 === 0 ? '#111827' : '#F9FAFB', roughness: 0.6 })
      );
      tile.position.set(c * 1.05 + 0.5, 0.08, 0);
      archGroup.add(tile);
    }
    scene.add(archGroup);

    // Glowing Golden Boost Pads
    const padMat = new THREE.MeshBasicMaterial({ color: '#FACC15' });
    const padRingMat = new THREE.MeshBasicMaterial({ color: '#F97316' });
    for (const bp of boostPads) {
      const pg = new THREE.Group();
      pg.position.copy(bp.pos);
      pg.position.y += 0.1;
      pg.rotation.y = bp.yaw;
      pg.add(new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.06, 4.2), padMat));
      const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.4, 3), padRingMat);
      chevron.rotation.x = Math.PI * 0.5;
      chevron.position.y = 0.08;
      pg.add(chevron);
      scene.add(pg);
    }

    // Wooden Stunt Jump Ramps
    const rampMat = new THREE.MeshStandardMaterial({ color: '#9A5B2A', roughness: 0.8 });
    for (const rm of ramps) {
      const rg = new THREE.Group();
      rg.position.copy(rm.pos);
      rg.rotation.y = rm.yaw;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.35, 4.8), rampMat);
      plank.position.set(0, 0.55, 0);
      plank.rotation.x = -0.22;
      rg.add(plank);
      scene.add(rg);
    }

    // Avoidable Hay-Bale / Boulder Obstacles
    const hayMat = new THREE.MeshStandardMaterial({ color: '#EAB308', roughness: 0.9 });
    for (const ob of obstacles) {
      const bale = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.25, 12), hayMat);
      bale.rotation.z = Math.PI * 0.5;
      bale.position.set(ob.pos.x, ob.pos.y + 0.95, ob.pos.z);
      bale.castShadow = true;
      scene.add(bale);
    }

    // Scenic Roadside Trees & Colorful Hills
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6D442B', roughness: 0.9 });
    const leafMat1 = new THREE.MeshStandardMaterial({ color: '#2F855A', roughness: 0.82 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: '#48BB78', roughness: 0.82 });
    for (let i = 0; i < N; i += 6) {
      const s = samples[i];
      for (const side of [-1, 1] as const) {
        const distOut = TRACK_HALF_WIDTH + 5.5 + ((i * 7 + (side > 0 ? 3 : 0)) % 9);
        const tp = s.pos.clone().addScaledVector(s.right, side * distOut);
        const tree = new THREE.Group();
        tree.position.set(tp.x, Math.max(-0.2, tp.y - 0.1), tp.z);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.52, 2.8, 7), trunkMat);
        trunk.position.y = 1.4;
        tree.add(trunk);
        const crown = new THREE.Mesh(
          new THREE.ConeGeometry(2.1, 4.6, 8),
          i % 12 === 0 ? leafMat1 : leafMat2
        );
        crown.position.y = 4.2;
        tree.add(crown);
        scene.add(tree);
      }
    }

    // Spawn Player Mounted Creature + Rider
    const playerRoot = new THREE.Group();
    const playerMesh = buildQuadrupedMonsterMesh(playerCard.blueprint, { resolution: 22 });
    playerRoot.add(playerMesh);
    const playerRig = playerMesh.userData.quadrupedRig as QuadrupedMonsterRig | undefined;
    const playerRider = buildMountedRiderMesh('#2563EB', playerCard.accentHex);
    if (playerRig) {
      playerRider.position.set(0, 0.24, 0);
      playerRig.torsoBone.add(playerRider);
    }
    const playerSpecialDef =
      playerCard.blueprint.creatureSpecials?.[0] ?? createDefaultCreatureSpecial('happySparkles', 'Turbo Boost');
    const playerVfx = new CreatureSpecialVfxInstance(playerSpecialDef);
    if (playerRig) {
      resolveCreatureSpecialAnchorObject(playerRig, playerSpecialDef.anchor).add(playerVfx.group);
    }
    scene.add(playerRoot);

    // Spawn AI Rival Mounted Creature + Rival Rider
    const rivalRoot = new THREE.Group();
    const rivalMesh = buildQuadrupedMonsterMesh(rivalCard.blueprint, { resolution: 22 });
    rivalRoot.add(rivalMesh);
    const rivalRig = rivalMesh.userData.quadrupedRig as QuadrupedMonsterRig | undefined;
    const rivalRider = buildMountedRiderMesh('#DC2626', '#FACC15');
    if (rivalRig) {
      rivalRider.position.set(0, 0.24, 0);
      rivalRig.torsoBone.add(rivalRider);
    }
    // Floating golden-red diamond chevron above Rival so you can always spot them ahead!
    const rivalChevron = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshBasicMaterial({ color: '#F43F5E' })
    );
    rivalChevron.position.set(0, 2.8, 0);
    rivalRoot.add(rivalChevron);
    const rivalSpecialDef =
      rivalCard.blueprint.creatureSpecials?.[0] ?? createDefaultCreatureSpecial('lightningArc', 'Rival Zip');
    const rivalVfx = new CreatureSpecialVfxInstance(rivalSpecialDef);
    if (rivalRig) {
      resolveCreatureSpecialAnchorObject(rivalRig, rivalSpecialDef.anchor).add(rivalVfx.group);
    }
    scene.add(rivalRoot);

    // Starting grid positions (side-by-side at Start/Finish line)
    const pStart = startS.pos.clone().addScaledVector(startS.right, -2.2);
    const rStart = startS.pos.clone().addScaledVector(startS.right, 2.2);

    const playerPhys = {
      x: pStart.x,
      y: pStart.y,
      z: pStart.z,
      vy: 0,
      yaw: startYaw,
      speed: 0,
      walkPhase: 0,
      boostEnergy: 100,
      boostTimer: 0,
      lap: 1,
      lastTrackT: 0,
      totalProgress: 0,
      bankRoll: 0,
    };

    const rivalPhys = {
      trackT: 0.002,
      laneOffset: 2.2,
      targetLane: 1.8,
      x: rStart.x,
      y: rStart.y,
      z: rStart.z,
      vy: 0,
      yaw: startYaw,
      speed: 0,
      walkPhase: 0,
      boostTimer: 0,
      lap: 1,
      totalProgress: 0,
      laneTimer: 2.0,
    };

    const maxPlayerSpd = 18 + (playerCard.stats.speed / 100) * 11;
    const playerAccel = 14 + (playerCard.stats.accel / 100) * 12;
    const playerTurnRate = 1.65 + (playerCard.stats.handling / 100) * 1.15;
    const baseRivalSpd = 17.8 + (rivalCard.stats.speed / 100) * 10.2;

    // Keyboard controls
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      camera.aspect = Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    });
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let raceElapsed = 0;
    let countdownLeft = 3.2;
    let lastBeepInt = 4;
    let finished = false;
    let winner: 'player' | 'rival' | null = null;
    let finishTimeSec = 0;
    let hudAccum = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;

      // Countdown 3-2-1-GO!
      if (countdownLeft > 0) {
        countdownLeft = Math.max(0, countdownLeft - dt);
        const curInt = Math.ceil(countdownLeft);
        if (curInt < lastBeepInt && curInt > 0) {
          lastBeepInt = curInt;
          setCountdown(curInt);
          playRaceBeep(440, 0.14);
        } else if (countdownLeft === 0 && lastBeepInt !== 0) {
          lastBeepInt = 0;
          setCountdown(0);
          playRaceBeep(880, 0.28);
        }
      }

      const racingLive = countdownLeft <= 0 && !finished;
      if (racingLive) raceElapsed += dt;

      // -----------------------------------------------------------------------
      // PLAYER CONTROLS & PHYSICS
      // -----------------------------------------------------------------------
      const gas = racingLive && (keys.has('KeyW') || keys.has('ArrowUp'));
      const brake = racingLive && (keys.has('KeyS') || keys.has('ArrowDown'));
      const left = racingLive && (keys.has('KeyA') || keys.has('ArrowLeft'));
      const right = racingLive && (keys.has('KeyD') || keys.has('ArrowRight'));
      const wantBoost = racingLive && keys.has('Space');

      if (wantBoost && playerPhys.boostTimer <= 0 && playerPhys.boostEnergy >= 35) {
        playerPhys.boostEnergy = Math.max(0, playerPhys.boostEnergy - 38);
        playerPhys.boostTimer = 1.35;
        if (playerPhys.y <= 0.15) playerPhys.vy = Math.max(playerPhys.vy, 5.2); // Fun hop on boost!
        playCreatureSpecialSfx(playerSpecialDef.sfx);
      }

      if (playerPhys.boostTimer > 0) {
        playerPhys.boostTimer = Math.max(0, playerPhys.boostTimer - dt);
      } else {
        playerPhys.boostEnergy = Math.min(100, playerPhys.boostEnergy + dt * 14);
      }

      const nearestP = findClosestTrackSample(samples, playerPhys.x, playerPhys.z);
      const offRoad = Math.abs(nearestP.lateral) > TRACK_HALF_WIDTH + 0.9;
      const offRoadDrag =
        offRoad && playerCard.locomotionStyle !== 'lowHover' ? 0.68 : 1.0;
      const boostMult = playerPhys.boostTimer > 0 ? 1.42 : 1.0;
      const topSpd = maxPlayerSpd * offRoadDrag * boostMult;

      if (gas) {
        playerPhys.speed = Math.min(topSpd, playerPhys.speed + playerAccel * boostMult * dt);
      } else if (brake) {
        playerPhys.speed = Math.max(-8, playerPhys.speed - playerAccel * 1.45 * dt);
      } else {
        playerPhys.speed = THREE.MathUtils.damp(playerPhys.speed, 0, 3.2, dt);
      }

      const steerInput = (left ? 1 : 0) - (right ? 1 : 0);
      const steerFactor = Math.min(1, Math.abs(playerPhys.speed) / 4.5 + 0.35);
      const revSign = playerPhys.speed < -0.5 ? -1 : 1;
      playerPhys.yaw += steerInput * playerTurnRate * steerFactor * revSign * dt;
      playerPhys.bankRoll = THREE.MathUtils.damp(playerPhys.bankRoll, -steerInput * 0.22, 9, dt);

      playerPhys.x += Math.sin(playerPhys.yaw) * playerPhys.speed * dt;
      playerPhys.z += Math.cos(playerPhys.yaw) * playerPhys.speed * dt;

      // Ground height & jump physics
      const pTrackGround = nearestP.sample.pos.y;
      const hoverLift = playerCard.locomotionStyle === 'lowHover' ? 0.45 + Math.sin(elapsed * 5) * 0.1 : 0;
      playerPhys.vy -= 18 * dt;
      playerPhys.y += playerPhys.vy * dt;
      if (playerPhys.y < pTrackGround) {
        playerPhys.y = pTrackGround;
        playerPhys.vy = 0;
      }

      // Boost Pads check
      for (const bp of boostPads) {
        if (Math.hypot(playerPhys.x - bp.pos.x, playerPhys.z - bp.pos.z) < 2.5 && playerPhys.boostTimer < 0.8) {
          playerPhys.boostTimer = 1.45;
          playerPhys.speed = Math.max(playerPhys.speed, maxPlayerSpd * 1.38);
          playCreatureSpecialSfx(playerSpecialDef.sfx);
        }
      }
      // Jump Ramps check
      for (const rm of ramps) {
        if (Math.hypot(playerPhys.x - rm.pos.x, playerPhys.z - rm.pos.z) < 2.6 && playerPhys.speed > 8 && playerPhys.vy <= 0.5) {
          playerPhys.vy = playerCard.locomotionStyle === 'bound' ? 11.2 : 8.8;
        }
      }
      // Obstacle bumps check
      for (const ob of obstacles) {
        const dx = playerPhys.x - ob.pos.x;
        const dz = playerPhys.z - ob.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < ob.radius + 0.9 && d > 0.01) {
          const push = ob.radius + 0.9 - d;
          playerPhys.x += (dx / d) * push;
          playerPhys.z += (dz / d) * push;
          playerPhys.speed *= 0.62;
        }
      }

      // Lap progression check for Player
      const curT = nearestP.sample.t;
      if (playerPhys.lastTrackT > 0.82 && curT < 0.18) {
        playerPhys.lap += 1;
        playRaceBeep(740, 0.22);
        if (playerPhys.lap > TOTAL_LAPS && !finished) {
          finished = true;
          winner = 'player';
          finishTimeSec = raceElapsed;
          playRaceBeep(1046, 0.45);
        }
      }
      playerPhys.lastTrackT = curT;
      playerPhys.totalProgress = (playerPhys.lap - 1) + curT;

      // Update Player 3D Mesh + Gait + VFX
      playerRoot.position.set(playerPhys.x, playerPhys.y + hoverLift, playerPhys.z);
      playerRoot.rotation.set(0, playerPhys.yaw, playerPhys.bankRoll);
      const pSpdNorm = THREE.MathUtils.clamp(Math.abs(playerPhys.speed) / maxPlayerSpd, 0, 1);
      if (pSpdNorm > 0.04) playerPhys.walkPhase += dt * (4.5 + pSpdNorm * 10.5);
      if (playerRig) {
        const pAnim: QuadrupedAnimState =
          playerCard.locomotionStyle === 'lowHover'
            ? 'fly'
            : pSpdNorm > 0.65
              ? 'run'
              : pSpdNorm > 0.06
                ? 'walk'
                : 'idle';
        animateQuadrupedMonster(playerRig, dt, elapsed, playerPhys.walkPhase, pSpdNorm, pAnim, 0);
      }
      playerVfx.setActive(playerPhys.boostTimer > 0);
      playerVfx.update(dt);

      // -----------------------------------------------------------------------
      // AI RIVAL CREATURE RACING LOGIC
      // -----------------------------------------------------------------------
      if (racingLive) {
        rivalPhys.laneTimer -= dt;
        if (rivalPhys.laneTimer <= 0) {
          rivalPhys.laneTimer = 1.8 + Math.random() * 2.4;
          rivalPhys.targetLane = (Math.random() - 0.5) * (TRACK_HALF_WIDTH * 1.15);
        }
        // Avoid upcoming obstacles cleanly
        for (const ob of obstacles) {
          const dtObs = (ob.t - rivalPhys.trackT + 1) % 1;
          if (dtObs > 0 && dtObs < 0.05 && Math.abs(rivalPhys.laneOffset - ob.laneOffset) < 2.4) {
            rivalPhys.targetLane = ob.laneOffset > 0 ? -2.6 : 2.6;
          }
        }
        // Chase upcoming boost pads!
        for (const bp of boostPads) {
          const dtBp = (bp.t - rivalPhys.trackT + 1) % 1;
          if (dtBp > 0 && dtBp < 0.045) {
            rivalPhys.targetLane = bp.laneOffset;
          }
        }
        rivalPhys.laneOffset = THREE.MathUtils.damp(rivalPhys.laneOffset, rivalPhys.targetLane, 2.8, dt);

        // Gentle rubber-banding so the race stays thrilling and close!
        const gap = playerPhys.totalProgress - rivalPhys.totalProgress;
        const rubberBand = THREE.MathUtils.clamp(1.0 + gap * 1.4, 0.86, 1.2);
        const rBoostMult = rivalPhys.boostTimer > 0 ? 1.32 : 1.0;
        if (rivalPhys.boostTimer > 0) rivalPhys.boostTimer = Math.max(0, rivalPhys.boostTimer - dt);

        const targetRSpd = baseRivalSpd * rubberBand * rBoostMult;
        rivalPhys.speed = THREE.MathUtils.damp(rivalPhys.speed, targetRSpd, 3.5, dt);

        const trackLenApprox = 440;
        const prevRT = rivalPhys.trackT;
        rivalPhys.trackT = (rivalPhys.trackT + (rivalPhys.speed * dt) / trackLenApprox) % 1;
        if (prevRT > 0.85 && rivalPhys.trackT < 0.15) {
          rivalPhys.lap += 1;
          if (rivalPhys.lap > TOTAL_LAPS && !finished) {
            finished = true;
            winner = 'rival';
            finishTimeSec = raceElapsed;
          }
        }
        rivalPhys.totalProgress = (rivalPhys.lap - 1) + rivalPhys.trackT;

        const rPt = trackData.curve.getPointAt(rivalPhys.trackT);
        const rTan = trackData.curve.getTangentAt(rivalPhys.trackT).normalize();
        const rRight = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), rTan).normalize();
        const worldPos = rPt.clone().addScaledVector(rRight, rivalPhys.laneOffset);
        rivalPhys.x = worldPos.x;
        rivalPhys.z = worldPos.z;
        rivalPhys.yaw = Math.atan2(rTan.x, rTan.z);

        rivalPhys.vy -= 18 * dt;
        rivalPhys.y += rivalPhys.vy * dt;
        if (rivalPhys.y < worldPos.y) {
          rivalPhys.y = worldPos.y;
          rivalPhys.vy = 0;
        }

        for (const bp of boostPads) {
          if (Math.hypot(rivalPhys.x - bp.pos.x, rivalPhys.z - bp.pos.z) < 2.6) {
            rivalPhys.boostTimer = 1.25;
          }
        }
        for (const rm of ramps) {
          if (Math.hypot(rivalPhys.x - rm.pos.x, rivalPhys.z - rm.pos.z) < 2.6 && rivalPhys.vy <= 0.5) {
            rivalPhys.vy = 8.4;
          }
        }
      }

      const rHover = rivalCard.locomotionStyle === 'lowHover' ? 0.45 + Math.sin(elapsed * 5 + 1) * 0.1 : 0;
      rivalRoot.position.set(rivalPhys.x, rivalPhys.y + rHover, rivalPhys.z);
      rivalRoot.rotation.set(0, rivalPhys.yaw, 0);
      rivalChevron.rotation.y = elapsed * 3;
      rivalChevron.position.y = 2.75 + Math.sin(elapsed * 5) * 0.18;

      const rSpdNorm = THREE.MathUtils.clamp(rivalPhys.speed / baseRivalSpd, 0, 1);
      if (rSpdNorm > 0.04) rivalPhys.walkPhase += dt * (4.5 + rSpdNorm * 10.5);
      if (rivalRig) {
        const rAnim: QuadrupedAnimState =
          rivalCard.locomotionStyle === 'lowHover'
            ? 'fly'
            : rSpdNorm > 0.65
              ? 'run'
              : rSpdNorm > 0.06
                ? 'walk'
                : 'idle';
        animateQuadrupedMonster(rivalRig, dt, elapsed + 1.3, rivalPhys.walkPhase, rSpdNorm, rAnim, 0);
      }
      rivalVfx.setActive(rivalPhys.boostTimer > 0);
      rivalVfx.update(dt);

      // Smooth Dynamic Chase Camera behind Player Creature
      const camBack = 7.4 + (playerPhys.boostTimer > 0 ? 1.3 : 0);
      const camUp = 3.55;
      const desiredCam = new THREE.Vector3(
        playerPhys.x - Math.sin(playerPhys.yaw) * camBack,
        playerPhys.y + camUp,
        playerPhys.z - Math.cos(playerPhys.yaw) * camBack
      );
      camera.position.lerp(desiredCam, Math.min(1, dt * 6.5));
      camera.fov = THREE.MathUtils.damp(camera.fov, playerPhys.boostTimer > 0 ? 68 : 58, 6, dt);
      camera.updateProjectionMatrix();
      camera.lookAt(
        playerPhys.x + Math.sin(playerPhys.yaw) * 4.5,
        playerPhys.y + 1.45,
        playerPhys.z + Math.cos(playerPhys.yaw) * 4.5
      );

      renderer.render(scene, camera);

      // Throttled HUD sync (~15fps for crisp zero-jank UI)
      hudAccum += dt;
      if (hudAccum >= 0.065 || finished) {
        hudAccum = 0;
        setHudState({
          place: playerPhys.totalProgress >= rivalPhys.totalProgress ? 1 : 2,
          lap: Math.min(TOTAL_LAPS, playerPhys.lap),
          speedKmh: Math.round(Math.abs(playerPhys.speed) * 3.4),
          boostPct: Math.round(playerPhys.boostEnergy),
          elapsedSec: raceElapsed,
          playerNorm: playerPhys.lastTrackT,
          rivalNorm: rivalPhys.trackT,
          finished,
          winner,
          finishTimeSec,
        });
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      playerVfx.dispose();
      rivalVfx.dispose();
      renderer.dispose();
    };
  }, [phase, playerCard, rivalCard, trackData, raceNonce]);

  // Minimap SVG path precomputed from trackData
  const minimapPath = useMemo(() => {
    const pts = trackData.samples.map((s) => {
      const mx = 10 + ((s.pos.x + 60) / 195) * 120;
      const my = 10 + ((s.pos.z + 90) / 195) * 120;
      return `${mx.toFixed(1)},${my.toFixed(1)}`;
    });
    return `M ${pts.join(' L ')} Z`;
  }, [trackData]);

  const mapPointAt = (t: number) => {
    const p = trackData.curve.getPointAt(((t % 1) + 1) % 1);
    return {
      x: 10 + ((p.x + 60) / 195) * 120,
      y: 10 + ((p.z + 90) / 195) * 120,
    };
  };

  // ===========================================================================
  // RENDER: PHASE 1 — CHOOSE YOUR RIDE (Pokémon-Style Card Carousel)
  // ===========================================================================
  if (phase === 'select') {
    return (
      <div className="fixed inset-0 z-50 bg-gradient-to-br from-[#0B1722] via-[#102532] to-[#0B1D18] text-white flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="shrink-0 px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-black/30">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🐾</span>
            <div>
              <h1 className="text-lg font-black tracking-tight flex items-center gap-2">
                <span>Creature Racing</span>
                <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                  Choose Your Ride
                </span>
              </h1>
              <p className="text-xs text-slate-300">
                Pick a starter creature or your own Creature Maker creation, then race on the Grand Meadow Circuit!
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenCreatureMaker && (
              <button
                type="button"
                onClick={onOpenCreatureMaker}
                className="px-3 py-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 text-xs font-extrabold inline-flex items-center gap-1.5 shadow"
              >
                <Wrench size={13} />
                <span>Design Your Ride</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSwitchToCarMode}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5 border border-white/15"
            >
              <Car size={13} />
              <span>Car Mode</span>
            </button>
            <button
              type="button"
              onClick={onExitPlay}
              className="p-2 rounded-xl bg-white/10 hover:bg-red-500/80 text-white"
              title="Exit Play Mode"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Main Hero Showcase + Active Pokemon-Style Card */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4 p-4 overflow-hidden">
          {/* 3D Live Turntable */}
          <div className="flex-1 min-h-[260px] relative rounded-3xl overflow-hidden border-2 border-white/15 bg-[#0E1B24] shadow-2xl">
            <div ref={showcaseRef} className="w-full h-full" />
            <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-black/55 backdrop-blur text-xs font-extrabold flex items-center gap-1.5 border border-white/15">
              <span>{playerCard.locomotionEmoji}</span>
              <span>{playerCard.locomotionLabel}</span>
            </div>
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setRivalIdx((i) => (i + 1) % allRacers.length)}
                className="px-3 py-1.5 rounded-xl bg-black/65 hover:bg-black/80 border border-rose-400/50 text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Flag size={13} className="text-rose-400" />
                <span>AI Rival: {rivalCard.locomotionEmoji} {rivalCard.name}</span>
              </button>
              <button
                type="button"
                onClick={() => setPhase('racing')}
                className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-emerald-400 hover:brightness-110 text-slate-950 text-sm font-black shadow-xl inline-flex items-center gap-2 transition transform hover:scale-[1.02]"
              >
                <Flag size={16} />
                <span>RACE YOUR RIDE!</span>
              </button>
            </div>
          </div>

          {/* Featured Pokémon-Style Stat Card */}
          <div className={`w-full lg:w-96 shrink-0 p-1 rounded-3xl bg-gradient-to-br ${playerCard.cardGradient} shadow-2xl`}>
            <div className="h-full rounded-[22px] bg-[#111B24]/95 p-5 flex flex-col justify-between gap-3">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-black tracking-widest uppercase px-2 py-0.5 rounded-full bg-white/15 text-amber-200">
                      {playerCard.elementBadge}
                    </span>
                    <h2 className="text-2xl font-black mt-1 leading-tight">{playerCard.name}</h2>
                    <p className="text-xs font-bold text-slate-300">{playerCard.title}</p>
                  </div>
                  <div className="text-4xl">{playerCard.locomotionEmoji}</div>
                </div>

                {/* Cute Personality Trait Box */}
                <div className="p-3 rounded-2xl bg-white/8 border border-white/15 space-y-1">
                  <div className="text-[11px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Sparkles size={12} />
                    <span>Personality Trait: {playerCard.traitTitle}</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{playerCard.traitBlurb}</p>
                </div>

                {/* Bold Stat Bars */}
                <div className="space-y-2 pt-1">
                  {(
                    [
                      ['Speed', playerCard.stats.speed, 'bg-amber-400'],
                      ['Acceleration', playerCard.stats.accel, 'bg-emerald-400'],
                      ['Handling', playerCard.stats.handling, 'bg-cyan-400'],
                      ['Special Boost', playerCard.stats.boost, 'bg-fuchsia-400'],
                    ] as const
                  ).map(([label, val, barColor]) => (
                    <div key={label} className="space-y-1">
                      <div className="flex justify-between text-xs font-extrabold">
                        <span className="text-slate-300">{label}</span>
                        <span>{val}</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor} transition-all duration-300`}
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-between text-xs font-extrabold">
                <span className="inline-flex items-center gap-1.5 text-amber-300">
                  <Zap size={13} />
                  <span>Special: {playerCard.specialName}</span>
                </span>
                <span className="text-[10px] text-amber-200">SPACE in Race</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Pokémon-Style Card Carousel */}
        <div className="shrink-0 px-4 pb-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedIdx((i) => (i - 1 + allRacers.length) % allRacers.length)}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 shrink-0"
          >
            <ChevronLeft size={20} />
          </button>
          <div className="flex-1 flex gap-2.5 overflow-x-auto py-1">
            {allRacers.map((card, idx) => {
              const active = idx === selectedIdx % allRacers.length;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`w-48 shrink-0 p-[2px] rounded-2xl bg-gradient-to-br ${card.cardGradient} transition transform ${
                    active ? 'scale-[1.03] ring-2 ring-white shadow-xl' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <div className="rounded-[14px] bg-[#101A22] px-3 py-2.5 text-left space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xl">{card.locomotionEmoji}</span>
                      <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-white/10 text-amber-200">
                        {card.elementBadge}
                      </span>
                    </div>
                    <div className="text-xs font-black truncate">{card.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">{card.locomotionLabel}</div>
                    <div className="flex items-center justify-between text-[10px] font-bold text-emerald-300 pt-0.5">
                      <span>SPD {card.stats.speed}</span>
                      <span>HDL {card.stats.handling}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setSelectedIdx((i) => (i + 1) % allRacers.length)}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 shrink-0"
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // RENDER: PHASE 2 — LIVE 3D CREATURE RACE HUD
  // ===========================================================================
  const pDot = mapPointAt(hudState.playerNorm);
  const rDot = mapPointAt(hudState.rivalNorm);

  return (
    <div className="fixed inset-0 z-50 bg-black overflow-hidden select-none">
      <div ref={raceCanvasRef} className="w-full h-full" />

      {/* Top-Left: Rank + Lap + Timer */}
      <div className="absolute top-4 left-4 flex items-center gap-3">
        <div
          className={`px-4 py-2 rounded-2xl font-black text-3xl shadow-xl border-2 ${
            hudState.place === 1
              ? 'bg-amber-400 text-slate-950 border-white'
              : 'bg-slate-800/90 text-white border-rose-400'
          }`}
        >
          {hudState.place === 1 ? '1ST' : '2ND'}
        </div>
        <div className="px-4 py-2 rounded-2xl bg-black/65 backdrop-blur border border-white/15 text-white">
          <div className="text-xs font-black uppercase tracking-wider text-amber-300">
            Lap {hudState.lap} / {TOTAL_LAPS}
          </div>
          <div className="text-lg font-black tabular-nums">
            {hudState.elapsedSec.toFixed(1)}s
          </div>
        </div>
      </div>

      {/* Top-Right: Minimap + Quick Actions */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRaceNonce((n) => n + 1)}
            className="px-2.5 py-1.5 rounded-xl bg-black/65 hover:bg-black/80 text-white text-xs font-bold inline-flex items-center gap-1 border border-white/15"
          >
            <RotateCcw size={12} />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={() => setPhase('select')}
            className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black inline-flex items-center gap-1"
          >
            <span>🐾 Change Ride</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToCarMode}
            className="px-2.5 py-1.5 rounded-xl bg-black/65 hover:bg-black/80 text-white text-xs font-bold inline-flex items-center gap-1 border border-white/15"
          >
            <Car size={12} />
            <span>Cars</span>
          </button>
          <button
            type="button"
            onClick={onExitPlay}
            className="p-1.5 rounded-xl bg-black/65 hover:bg-red-600 text-white border border-white/15"
          >
            <X size={15} />
          </button>
        </div>

        {/* Live Track Minimap */}
        <div className="w-36 h-36 rounded-2xl bg-black/60 backdrop-blur border border-white/15 p-1">
          <svg viewBox="0 0 140 140" className="w-full h-full">
            <path d={minimapPath} fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="6" strokeLinecap="round" />
            <circle cx={rDot.x} cy={rDot.y} r="5.5" fill="#F43F5E" stroke="#FFF" strokeWidth="1.5" />
            <circle cx={pDot.x} cy={pDot.y} r="6.5" fill="#34D399" stroke="#FFF" strokeWidth="2" />
          </svg>
        </div>
      </div>

      {/* Center Countdown 3-2-1-GO! */}
      {countdown > 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-8xl font-black text-amber-300 drop-shadow-[0_6px_18px_rgba(0,0,0,0.8)] animate-pulse">
            {countdown}
          </div>
        </div>
      )}

      {/* Bottom Speedometer + Special Boost Bar + Controls */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2">
        <div className="px-5 py-2.5 rounded-2xl bg-black/70 backdrop-blur border border-white/15 text-white flex items-center gap-5 shadow-xl">
          <div className="text-center">
            <div className="text-2xl font-black tabular-nums leading-none">{hudState.speedKmh}</div>
            <div className="text-[10px] font-bold uppercase text-slate-300">KM/H</div>
          </div>
          <div className="w-44 space-y-1">
            <div className="flex justify-between text-[10px] font-black uppercase text-amber-300">
              <span>⚡ {playerCard.specialName}</span>
              <span>{hudState.boostPct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-100"
                style={{ width: `${hudState.boostPct}%` }}
              />
            </div>
          </div>
        </div>
        <div className="px-3 py-1 rounded-full bg-black/55 text-[11px] font-bold text-slate-200">
          W/↑ Forward · A/D Steer · S/↓ Brake · Space Hop &amp; Special Boost
        </div>
      </div>

      {/* Finish Podium Modal */}
      {hudState.finished && (
        <div className="absolute inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-3xl bg-[#101C26] border-2 border-amber-400 p-6 text-center text-white space-y-4 shadow-2xl">
            <Trophy size={48} className="mx-auto text-amber-400" />
            <h2 className="text-3xl font-black">
              {hudState.winner === 'player' ? '🏆 YOU WON!' : '🥈 2ND PLACE!'}
            </h2>
            <p className="text-sm text-slate-300">
              {hudState.winner === 'player'
                ? `${playerCard.name} beat ${rivalCard.name} across all ${TOTAL_LAPS} laps in ${hudState.finishTimeSec.toFixed(1)}s!`
                : `${rivalCard.name} edged ahead this time — hit those golden boost pads and try again!`}
            </p>
            <div className="flex gap-2 justify-center pt-2">
              <button
                type="button"
                onClick={() => setRaceNonce((n) => n + 1)}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-black"
              >
                Race Again
              </button>
              <button
                type="button"
                onClick={() => setPhase('select')}
                className="px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm font-black"
              >
                Choose Another Ride
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
