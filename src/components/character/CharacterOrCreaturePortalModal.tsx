import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ArrowRight, Sparkles, User, X } from 'lucide-react';
import {
  animateQuadrupedMonster,
  buildQuadrupedMonsterMesh,
  createDefaultMonsterBlueprint,
  type QuadrupedMonsterRig,
} from '../../three/quadrupedMonsterBuilder';

export interface CharacterOrCreaturePortalModalProps {
  open: boolean;
  onClose: () => void;
  onChooseCharacter: () => void;
  onChooseCreature: () => void;
  onSkipToPopulate: () => void;
}

/**
 * Stylized 3D waving Hero preview for the left half of the Dual Maker Portal.
 */
function buildWavingHeroPreview(): { group: THREE.Group; rightArm: THREE.Object3D } {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#F5C9A8', roughness: 0.7 });
  const tunic = new THREE.MeshStandardMaterial({ color: '#2563EB', roughness: 0.6 });
  const cape = new THREE.MeshStandardMaterial({ color: '#F59E0B', roughness: 0.65 });
  const pants = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.8 });
  const hair = new THREE.MeshStandardMaterial({ color: '#3B2314', roughness: 0.78 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#111827' });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.52, 8, 16), tunic);
  body.position.y = 1.02;
  body.castShadow = true;
  g.add(body);

  const capeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.08), cape);
  capeMesh.position.set(0, 0.98, -0.26);
  capeMesh.rotation.x = 0.14;
  g.add(capeMesh);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 16), skin);
  head.position.y = 1.72;
  head.castShadow = true;
  g.add(head);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.335, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hair
  );
  hairCap.position.set(0, 1.75, -0.02);
  g.add(hairCap);

  ([-1, 1] as const).forEach((s) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), eyeMat);
    eye.position.set(s * 0.11, 1.74, 0.29);
    g.add(eye);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.42, 6, 10), pants);
    leg.position.set(s * 0.15, 0.36, 0);
    g.add(leg);
  });

  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.42, 6, 10), tunic);
  leftArm.position.set(-0.38, 1.05, 0);
  leftArm.rotation.z = 0.25;
  g.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.34, 1.32, 0);
  const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.44, 6, 10), tunic);
  rightArm.position.set(0.16, 0.2, 0.04);
  rightArm.rotation.z = -0.65;
  rightArmPivot.add(rightArm);
  g.add(rightArmPivot);

  return { group: g, rightArm: rightArmPivot };
}

/**
 * 50/50 Dual Split-Screen Portal:
 * Left = MAKE A CHARACTER (3D waving Hero)
 * Right = MAKE A CREATURE (3D live Two-Headed Dragon!)
 */
export const CharacterOrCreaturePortalModal: React.FC<CharacterOrCreaturePortalModalProps> = ({
  open,
  onClose,
  onChooseCharacter,
  onChooseCreature,
  onSkipToPopulate,
}) => {
  const leftMountRef = useRef<HTMLDivElement | null>(null);
  const rightMountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const leftEl = leftMountRef.current;
    const rightEl = rightMountRef.current;
    if (!leftEl || !rightEl) return;

    // --- LEFT 3D SCENE: WAVING HERO ---
    const sceneL = new THREE.Scene();
    const camL = new THREE.PerspectiveCamera(
      36,
      Math.max(1, leftEl.clientWidth) / Math.max(1, leftEl.clientHeight),
      0.1,
      40
    );
    camL.position.set(0, 1.4, 4.1);
    camL.lookAt(0, 1.05, 0);
    const renL = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renL.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renL.setSize(leftEl.clientWidth, leftEl.clientHeight);
    leftEl.innerHTML = '';
    leftEl.appendChild(renL.domElement);
    sceneL.add(new THREE.HemisphereLight('#FFFBEB', '#1E3A8A', 1.35));
    const keyL = new THREE.DirectionalLight('#FFFFFF', 1.6);
    keyL.position.set(3, 6, 5);
    sceneL.add(keyL);
    const hero = buildWavingHeroPreview();
    sceneL.add(hero.group);

    // --- RIGHT 3D SCENE: TWO-HEADED DRAGON ---
    const sceneR = new THREE.Scene();
    const camR = new THREE.PerspectiveCamera(
      38,
      Math.max(1, rightEl.clientWidth) / Math.max(1, rightEl.clientHeight),
      0.1,
      50
    );
    const renR = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renR.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renR.setSize(rightEl.clientWidth, rightEl.clientHeight);
    rightEl.innerHTML = '';
    rightEl.appendChild(renR.domElement);
    sceneR.add(new THREE.HemisphereLight('#D1FAE5', '#064E3B', 1.35));
    const keyR = new THREE.DirectionalLight('#FFF5D6', 1.75);
    keyR.position.set(4, 7, 5);
    sceneR.add(keyR);
    const dragonBp = createDefaultMonsterBlueprint('twin_dragon');
    const dragonMesh = buildQuadrupedMonsterMesh(dragonBp, { resolution: 22 });
    sceneR.add(dragonMesh);
    const dragonRig = dragonMesh.userData.quadrupedRig as QuadrupedMonsterRig | undefined;
    dragonMesh.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(dragonMesh);
    const dCenter = new THREE.Vector3();
    const dSize = new THREE.Vector3();
    bb.getCenter(dCenter);
    bb.getSize(dSize);
    const dDist = THREE.MathUtils.clamp(Math.max(dSize.x, dSize.y, dSize.z, 1.5) * 1.9, 3.2, 7.2);
    camR.position.set(0, dCenter.y + dDist * 0.22, dDist);
    camR.lookAt(0, dCenter.y, 0);

    const ro = new ResizeObserver(() => {
      if (leftEl) {
        camL.aspect = Math.max(1, leftEl.clientWidth) / Math.max(1, leftEl.clientHeight);
        camL.updateProjectionMatrix();
        renL.setSize(leftEl.clientWidth, leftEl.clientHeight);
      }
      if (rightEl) {
        camR.aspect = Math.max(1, rightEl.clientWidth) / Math.max(1, rightEl.clientHeight);
        camR.updateProjectionMatrix();
        renR.setSize(rightEl.clientWidth, rightEl.clientHeight);
      }
    });
    ro.observe(leftEl);
    ro.observe(rightEl);

    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;

      hero.group.rotation.y = Math.sin(elapsed * 0.7) * 0.35;
      hero.group.position.y = Math.sin(elapsed * 2.5) * 0.04;
      hero.rightArm.rotation.z = Math.sin(elapsed * 6.5) * 0.32;
      renL.render(sceneL, camL);

      dragonMesh.rotation.y = Math.sin(elapsed * 0.55) * 0.45 + 0.25;
      if (dragonRig) {
        animateQuadrupedMonster(dragonRig, dt, elapsed, elapsed * 3.5, 0.2, 'idle', 0);
      }
      renR.render(sceneR, camR);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renL.dispose();
      renR.dispose();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-5xl h-[min(680px,92vh)] rounded-3xl overflow-hidden border-[3px] border-[#F3C454] bg-[#0F1F16] text-white shadow-[0_24px_64px_rgba(0,0,0,0.7)] flex flex-col">
        {/* Top Header */}
        <div className="shrink-0 px-5 py-3.5 bg-[#162D1F] border-b-2 border-[#365B43] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#F3C454] text-[#171C18] flex items-center justify-center font-black text-lg shadow">
              ✨
            </span>
            <div>
              <h2 className="text-lg sm:text-xl font-display font-black uppercase tracking-tight">
                Who Lives In Your World?
              </h2>
              <p className="text-xs text-[#B9D0C1] font-semibold">
                Pick one to start — you can switch between Character Maker and Creature Maker anytime!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white"
            aria-label="Close portal"
          >
            <X size={18} />
          </button>
        </div>

        {/* 50 / 50 Dual Split Showcase */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#365B43]">
          {/* LEFT: MAKE A CHARACTER */}
          <button
            type="button"
            onClick={onChooseCharacter}
            className="group relative flex flex-col items-center justify-between p-5 bg-gradient-to-b from-[#173257] via-[#122640] to-[#0D1A2B] hover:from-[#1D406E] transition-colors text-center overflow-hidden"
          >
            <div className="relative z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-400/20 border border-sky-300/40 text-sky-200 text-xs font-black uppercase tracking-wider">
              <User size={13} />
              <span>Two-Footed Hero &amp; Friends</span>
            </div>
            <div ref={leftMountRef} className="w-full flex-1 min-h-[220px]" />
            <div className="relative z-10 w-full space-y-2">
              <div className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-b from-[#FDE047] to-[#F59E0B] border-[3px] border-[#1F3A28] text-[#171C18] text-lg font-display font-black uppercase tracking-wide shadow-xl group-hover:scale-[1.02] transition-transform flex items-center justify-center gap-2">
                <span>Make a Character</span>
                <ArrowRight size={20} strokeWidth={3} />
              </div>
              <p className="text-xs text-sky-100/80 font-semibold">
                Design heroes, villagers, wizards, knights &amp; adorable buddies!
              </p>
            </div>
          </button>

          {/* RIGHT: MAKE A CREATURE */}
          <button
            type="button"
            onClick={onChooseCreature}
            className="group relative flex flex-col items-center justify-between p-5 bg-gradient-to-b from-[#183E2B] via-[#122E20] to-[#0B1E14] hover:from-[#1E4F37] transition-colors text-center overflow-hidden"
          >
            <div className="relative z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-200 text-xs font-black uppercase tracking-wider">
              <Sparkles size={13} />
              <span>Dragons, Camels, Spiders &amp; Beasts</span>
            </div>
            <div ref={rightMountRef} className="w-full flex-1 min-h-[220px]" />
            <div className="relative z-10 w-full space-y-2">
              <div className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-b from-[#34D399] to-[#059669] border-[3px] border-[#0F2C1E] text-white text-lg font-display font-black uppercase tracking-wide shadow-xl group-hover:scale-[1.02] transition-transform flex items-center justify-center gap-2">
                <span>Make a Creature</span>
                <ArrowRight size={20} strokeWidth={3} />
              </div>
              <p className="text-xs text-emerald-100/80 font-semibold">
                Sculpt two-headed dragons, fluffy camels, wolves, or wild fantasy bosses!
              </p>
            </div>
          </button>
        </div>

        {/* Bottom Skip Bar */}
        <div className="shrink-0 px-5 py-2.5 bg-[#0C1912] border-t border-[#365B43]/70 flex items-center justify-between gap-2 text-xs">
          <span className="text-[#9AB5A4] font-semibold">
            Already have characters ready?
          </span>
          <button
            type="button"
            onClick={onSkipToPopulate}
            className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-extrabold inline-flex items-center gap-1.5"
          >
            <span>🌍 Go Straight to Populate Your Lands</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  );
};
