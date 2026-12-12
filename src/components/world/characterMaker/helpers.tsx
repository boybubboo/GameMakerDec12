import React from 'react';
import {
  createDefaultHeadCrown,
  createDefaultHeadJaw,
  resolveCharacterExtras,
} from '../../../three/characterMakerBuilder';
import type {
  CharacterBodyPartKey,
  CharacterHeadSegmentProfile,
  CharacterLimbProfile,
  CharacterMakerDoc,
  CharacterMouthStyle,
  CharacterMuzzleConfig,
} from '../../../types/maker';
import { MUZZLE_SEGMENT_LABELS } from './constants';

export function isOpenMouthStyle(style: CharacterMouthStyle): boolean {
  return (
    style === 'openSmile' ||
    style === 'openGrin' ||
    style === 'openSurprised' ||
    style === 'openWorried'
  );
}

export function getLimbProfile(doc: CharacterMakerDoc, key: CharacterBodyPartKey): CharacterLimbProfile {
  switch (key) {
    case 'head': return doc.head;
    case 'headCrown': return doc.headCrown ?? createDefaultHeadCrown(doc.head);
    case 'headJaw': return doc.headJaw ?? createDefaultHeadJaw(doc.head);
    case 'neck': return doc.neck;
    case 'torso': return doc.torso;
    case 'belly': return doc.belly;
    case 'hips': return doc.hips;
    case 'muzzle': {
      const m = resolveCharacterExtras(doc).muzzle;
      return {
        startRadius: m.segments[0].rx,
        midRadius: m.segments[2].rx,
        endRadius: m.segments[4].rx,
        curvature: 0,
        length: Math.max(0.02, m.length),
        color: m.color,
      };
    }
    case 'upperArm': return doc.upperArm;
    case 'lowerArm': return doc.lowerArm;
    case 'upperLeg': return doc.upperLeg;
    case 'lowerLeg': return doc.lowerLeg;
    case 'tail': return doc.tailProfile;
    case 'extraArm': return doc.extraArmProfile;
    case 'extraLeg': return doc.extraLegProfile;
  }
}

export function setLimbProfile(
  doc: CharacterMakerDoc,
  key: CharacterBodyPartKey,
  updater: (prev: CharacterLimbProfile) => CharacterLimbProfile
): CharacterMakerDoc {
  switch (key) {
    case 'head': return { ...doc, head: updater(doc.head) };
    case 'headCrown': {
      const cur = doc.headCrown ?? createDefaultHeadCrown(doc.head);
      const next = updater(cur);
      return { ...doc, headCrown: { ...cur, ...next } };
    }
    case 'headJaw': {
      const cur = doc.headJaw ?? createDefaultHeadJaw(doc.head);
      const next = updater(cur);
      return { ...doc, headJaw: { ...cur, ...next } };
    }
    case 'neck': return { ...doc, neck: updater(doc.neck) };
    case 'torso': return { ...doc, torso: updater(doc.torso) };
    case 'belly': return { ...doc, belly: updater(doc.belly) };
    case 'hips': return { ...doc, hips: updater(doc.hips) };
    case 'muzzle': return doc;
    case 'upperArm': return { ...doc, upperArm: updater(doc.upperArm) };
    case 'lowerArm': return { ...doc, lowerArm: updater(doc.lowerArm) };
    case 'upperLeg': return { ...doc, upperLeg: updater(doc.upperLeg) };
    case 'lowerLeg': return { ...doc, lowerLeg: updater(doc.lowerLeg) };
    case 'tail': return { ...doc, tailProfile: updater(doc.tailProfile) };
    case 'extraArm': return { ...doc, extraArmProfile: updater(doc.extraArmProfile) };
    case 'extraLeg': return { ...doc, extraLegProfile: updater(doc.extraLegProfile) };
  }
}

export function applyMainBodyColor(doc: CharacterMakerDoc, hex: string): CharacterMakerDoc {
  const prevHeadColor = doc.head.color.toLowerCase();
  const nextHeadCrown = doc.headCrown ? { ...doc.headCrown, color: hex } : undefined;
  const nextHeadJaw = doc.headJaw ? { ...doc.headJaw, color: hex } : undefined;
  const syncBrowRidge =
    !doc.browRidgeColor || doc.browRidgeColor.toLowerCase() === prevHeadColor;
  const nextBrowRidgeSideConfig = doc.browRidgeSideConfig
    ? {
        ...doc.browRidgeSideConfig,
        left:
          !doc.browRidgeSideConfig.left?.color ||
          doc.browRidgeSideConfig.left.color.toLowerCase() === prevHeadColor
            ? { ...doc.browRidgeSideConfig.left, color: hex }
            : doc.browRidgeSideConfig.left,
        right:
          !doc.browRidgeSideConfig.right?.color ||
          doc.browRidgeSideConfig.right.color.toLowerCase() === prevHeadColor
            ? { ...doc.browRidgeSideConfig.right, color: hex }
            : doc.browRidgeSideConfig.right,
      }
    : undefined;

  const syncWingTip =
    doc.handStyle === 'birdWing' ||
    !doc.wingTipColor ||
    doc.wingTipColor.toLowerCase() === doc.lowerArm.color.toLowerCase() ||
    doc.wingTipColor.toLowerCase() === doc.extremityTipColor.toLowerCase();

  return {
    ...doc,
    head: { ...doc.head, color: hex },
    ...(nextHeadCrown ? { headCrown: nextHeadCrown } : {}),
    ...(nextHeadJaw ? { headJaw: nextHeadJaw } : {}),
    ...(syncBrowRidge ? { browRidgeColor: hex } : {}),
    ...(nextBrowRidgeSideConfig ? { browRidgeSideConfig: nextBrowRidgeSideConfig } : {}),
    neck: { ...doc.neck, color: hex },
    torso: { ...doc.torso, color: hex },
    belly: { ...doc.belly, color: hex },
    hips: { ...doc.hips, color: hex },
    upperArm: { ...doc.upperArm, color: hex },
    lowerArm: { ...doc.lowerArm, color: hex },
    upperLeg: { ...doc.upperLeg, color: hex },
    lowerLeg: { ...doc.lowerLeg, color: hex },
    tailProfile: { ...doc.tailProfile, color: hex },
    extraArmProfile: { ...doc.extraArmProfile, color: hex },
    extraLegProfile: { ...doc.extraLegProfile, color: hex },
    earColor: hex,
    wingColor: hex,
    ...(syncWingTip ? { wingTipColor: hex } : {}),
  };
}

export function updateHeadSegment(
  doc: CharacterMakerDoc,
  key: 'headCrown' | 'headJaw',
  patch: Partial<CharacterHeadSegmentProfile>
): CharacterMakerDoc {
  if (key === 'headCrown') {
    const cur = doc.headCrown ?? createDefaultHeadCrown(doc.head);
    return { ...doc, headCrown: { ...cur, ...patch } };
  }
  const cur = doc.headJaw ?? createDefaultHeadJaw(doc.head);
  return { ...doc, headJaw: { ...cur, ...patch } };
}

export function ProfileCurvePreview({ profile }: { profile: CharacterLimbProfile }) {
  const pts: string[] = [];
  const topPts: string[] = [];
  const botPts: string[] = [];
  const maxR = Math.max(0.05, profile.startRadius, profile.midRadius, profile.endRadius) * 1.3;
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const half = t <= 0.5;
    const u = half ? t * 2 : (t - 0.5) * 2;
    const ra = half ? profile.startRadius : profile.midRadius;
    const rb = half ? profile.midRadius : profile.endRadius;
    const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
    const bow = profile.curvature * Math.sin(u * Math.PI) * 0.22 * ((ra + rb) * 0.5);
    const rad = Math.max(0.004, ra + (rb - ra) * smooth + bow);
    const x = 6 + t * 148;
    const halfH = (rad / maxR) * 16;
    topPts.push(`${x.toFixed(1)},${(22 - halfH).toFixed(1)}`);
    botPts.unshift(`${x.toFixed(1)},${(22 + halfH).toFixed(1)}`);
  }
  pts.push(...topPts, ...botPts);
  return (
    <svg viewBox="0 0 160 44" className="w-full h-11 rounded-xl bg-[#0C1610] border-2 border-[#365B43]">
      <line x1="6" y1="22" x2="154" y2="22" stroke="rgba(255,255,255,0.14)" strokeDasharray="3 3" />
      <polygon points={pts.join(' ')} fill={profile.color} fillOpacity="0.32" stroke={profile.color} strokeWidth="1.8" />
    </svg>
  );
}

export function MuzzleProfilePreview({ muzzle }: { muzzle: CharacterMuzzleConfig }) {
  const maxR = Math.max(
    0.04,
    ...muzzle.segments.map((s) => Math.max(s.rx, s.ry))
  ) * 1.25;
  const sideTop: string[] = [];
  const sideBot: string[] = [];
  const widthPts: string[] = [];
  muzzle.segments.forEach((seg, idx) => {
    const x = 14 + (idx / 4) * 132;
    const hy = (seg.ry / maxR) * 16;
    const wx = (seg.rx / maxR) * 16;
    sideTop.push(`${x.toFixed(1)},${(24 - hy).toFixed(1)}`);
    sideBot.unshift(`${x.toFixed(1)},${(24 + hy).toFixed(1)}`);
    widthPts.push(`${x.toFixed(1)},${(24 - wx).toFixed(1)}`);
  });
  return (
    <svg viewBox="0 0 160 48" className="w-full h-12 rounded-xl bg-[#0C1610] border-2 border-[#365B43]">
      <line x1="10" y1="24" x2="150" y2="24" stroke="rgba(255,255,255,0.14)" strokeDasharray="3 3" />
      <polygon
        points={[...sideTop, ...sideBot].join(' ')}
        fill={muzzle.color}
        fillOpacity="0.32"
        stroke={muzzle.color}
        strokeWidth="1.8"
      />
      <polyline points={widthPts.join(' ')} fill="none" stroke="rgba(255,255,255,0.45)" strokeDasharray="2 2" strokeWidth="1.2" />
      {muzzle.segments.map((_, idx) => {
        const x = 14 + (idx / 4) * 132;
        return <circle key={idx} cx={x} cy={24} r={2} fill="#F3C454" />;
      })}
    </svg>
  );
}
