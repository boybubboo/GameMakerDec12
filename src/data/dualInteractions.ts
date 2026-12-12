import type { CustomClipSlot } from '../types/motion';

export type DualInteractionKind =
  | 'hug'
  | 'handshake'
  | 'backSlap'
  | 'partnerDance'
  | 'tickle'
  | 'warmToast'
  | 'reassure'
  | 'ledgeBoost'
  | 'heavyPush'
  | 'carryRescue'
  | 'teamChore'
  | 'itemHandoff'
  | 'patchUp'
  | 'snowballCatch';

export interface DualInteractionMeta {
  id: DualInteractionKind;
  label: string;
  promptVerb: string;
  inviteSlot: CustomClipSlot;
  npcActiveSlot: CustomClipSlot;
  heroActiveSlot: CustomClipSlot;
  reachDist: number;
  durationSec: number;
  sparkColor: string;
  npcInviteLine: string;
  completeToast: string;
  heroOutstretchArms: boolean;
}

export const DUAL_INTERACTIONS: DualInteractionMeta[] = [
  {
    id: 'hug',
    label: 'Hug (Outstretched Arms)',
    promptVerb: 'Hug',
    inviteSlot: 'hug',
    npcActiveSlot: 'hug',
    heroActiveSlot: 'hug',
    reachDist: 1.45,
    durationSec: 1.6,
    sparkColor: '#F472B6',
    npcInviteLine: 'Come here for a big warm hug!',
    completeToast: 'Warm hug! (+14 Stamina, +8 Energy)',
    heroOutstretchArms: true,
  },
  {
    id: 'handshake',
    label: 'Handshake / High-Five',
    promptVerb: 'Handshake with',
    inviteSlot: 'interact',
    npcActiveSlot: 'interact',
    heroActiveSlot: 'interact',
    reachDist: 1.55,
    durationSec: 1.35,
    sparkColor: '#FACC15',
    npcInviteLine: 'Put it there, partner!',
    completeToast: 'Firm handshake! (+10 Stamina, +6 Energy)',
    heroOutstretchArms: true,
  },
  {
    id: 'backSlap',
    label: 'Slap on the Back',
    promptVerb: 'Slap back with',
    inviteSlot: 'wave',
    npcActiveSlot: 'celebrate',
    heroActiveSlot: 'hug',
    reachDist: 1.5,
    durationSec: 1.35,
    sparkColor: '#FB923C',
    npcInviteLine: 'Great job out there—bring it in!',
    completeToast: 'Hearty slap on the back! (+15 Stamina, +10 Energy)',
    heroOutstretchArms: true,
  },
  {
    id: 'partnerDance',
    label: 'Partner Dance',
    promptVerb: 'Dance with',
    inviteSlot: 'dance',
    npcActiveSlot: 'dance',
    heroActiveSlot: 'dance',
    reachDist: 1.85,
    durationSec: 2.2,
    sparkColor: '#A78BFA',
    npcInviteLine: 'Care to dance together?',
    completeToast: 'Partner dance! (+15 Energy & cheered nearby friends)',
    heroOutstretchArms: true,
  },
  {
    id: 'tickle',
    label: 'Playful Tickle',
    promptVerb: 'Tickle',
    inviteSlot: 'wave',
    npcActiveSlot: 'laugh',
    heroActiveSlot: 'interact',
    reachDist: 1.45,
    durationSec: 1.5,
    sparkColor: '#FDE047',
    npcInviteLine: 'Hey—don’t you dare tickle me!',
    completeToast: 'Tickle attack! (+12 Energy & big laughs)',
    heroOutstretchArms: true,
  },
  {
    id: 'warmToast',
    label: 'Warm Drink / Campfire Toast',
    promptVerb: 'Toast warm drink with',
    inviteSlot: 'drink',
    npcActiveSlot: 'drink',
    heroActiveSlot: 'drink',
    reachDist: 1.7,
    durationSec: 1.8,
    sparkColor: '#F97316',
    npcInviteLine: 'Raise a warm cup with me!',
    completeToast: 'Cheers! (+18 Stamina, +16 Energy)',
    heroOutstretchArms: false,
  },
  {
    id: 'reassure',
    label: 'Reassure Nervous Friend',
    promptVerb: 'Reassure',
    inviteSlot: 'shy',
    npcActiveSlot: 'cheer',
    heroActiveSlot: 'hug',
    reachDist: 1.75,
    durationSec: 1.6,
    sparkColor: '#34D399',
    npcInviteLine: 'I’m a little nervous… could you hold out a hand?',
    completeToast: 'Friend reassured and warmed up! (+8 Energy)',
    heroOutstretchArms: true,
  },
  {
    id: 'ledgeBoost',
    label: 'Ledge Boost-Up',
    promptVerb: 'Get boosted up by',
    inviteSlot: 'crouch',
    npcActiveSlot: 'lift',
    heroActiveSlot: 'jump',
    reachDist: 1.65,
    durationSec: 1.2,
    sparkColor: '#38BDF8',
    npcInviteLine: 'Step into my hands—I’ll boost you up!',
    completeToast: 'Boosted skyward!',
    heroOutstretchArms: false,
  },
  {
    id: 'heavyPush',
    label: 'Two-Person Heavy Push',
    promptVerb: 'Push together with',
    inviteSlot: 'push',
    npcActiveSlot: 'push',
    heroActiveSlot: 'push',
    reachDist: 1.85,
    durationSec: 1.65,
    sparkColor: '#F59E0B',
    npcInviteLine: 'Put your shoulder beside mine and push!',
    completeToast: 'Team push unlocked the way!',
    heroOutstretchArms: true,
  },
  {
    id: 'carryRescue',
    label: 'Carry / Piggyback Rescue',
    promptVerb: 'Carry / Rescue',
    inviteSlot: 'hug',
    npcActiveSlot: 'lift',
    heroActiveSlot: 'lift',
    reachDist: 1.45,
    durationSec: 1.8,
    sparkColor: '#FB7185',
    npcInviteLine: 'Give me a lift—arms out!',
    completeToast: 'Safe rescue carry! (+1 Health, +15 Stamina)',
    heroOutstretchArms: true,
  },
  {
    id: 'teamChore',
    label: 'Tag-Team Chore (Wood / Garden)',
    promptVerb: 'Do team chore with',
    inviteSlot: 'chopWood',
    npcActiveSlot: 'chopWood',
    heroActiveSlot: 'chopWood',
    reachDist: 1.9,
    durationSec: 1.8,
    sparkColor: '#4ADE80',
    npcInviteLine: 'Let’s tackle this chore side by side!',
    completeToast: 'Teamwork pays off! (+3 Coins, +10 Stamina)',
    heroOutstretchArms: false,
  },
  {
    id: 'itemHandoff',
    label: 'Face-to-Face Item Handoff',
    promptVerb: 'Accept handoff from',
    inviteSlot: 'hold',
    npcActiveSlot: 'greetBow',
    heroActiveSlot: 'interact',
    reachDist: 1.6,
    durationSec: 1.4,
    sparkColor: '#FBBF24',
    npcInviteLine: 'Reach out—I have something for you!',
    completeToast: 'Received gift face-to-face!',
    heroOutstretchArms: true,
  },
  {
    id: 'patchUp',
    label: 'Patch Up / Bandage Care',
    promptVerb: 'Patch up with',
    inviteSlot: 'wave',
    npcActiveSlot: 'hug',
    heroActiveSlot: 'hug',
    reachDist: 1.5,
    durationSec: 1.6,
    sparkColor: '#EF4444',
    npcInviteLine: 'Hold still, let me patch you up!',
    completeToast: 'Patched up! (+2 Health, +10 Stamina)',
    heroOutstretchArms: true,
  },
  {
    id: 'snowballCatch',
    label: 'Playful Catch / Snowball Toss',
    promptVerb: 'Play catch with',
    inviteSlot: 'throwSnowball',
    npcActiveSlot: 'throwSnowball',
    heroActiveSlot: 'throwSnowball',
    reachDist: 2.8,
    durationSec: 1.5,
    sparkColor: '#BAE6FD',
    npcInviteLine: 'Heads up—catch!',
    completeToast: 'Nice catch! (+10 Energy)',
    heroOutstretchArms: true,
  },
];

export const DUAL_INTERACTION_BY_ID: Record<DualInteractionKind, DualInteractionMeta> =
  DUAL_INTERACTIONS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<DualInteractionKind, DualInteractionMeta>
  );

export function resolveDualInteractionMeta(raw?: string): DualInteractionMeta {
  const trimmed = (raw ?? '').trim();
  const direct = DUAL_INTERACTION_BY_ID[trimmed as DualInteractionKind];
  if (direct) return direct;
  const lower = trimmed.toLowerCase();
  const byFuzzy = DUAL_INTERACTIONS.find(
    (d) =>
      d.id.toLowerCase() === lower ||
      d.label.toLowerCase().includes(lower) ||
      (lower.includes('dance') && d.id === 'partnerDance') ||
      (lower.includes('slap') && d.id === 'backSlap') ||
      (lower.includes('hand') && d.id === 'handshake') ||
      (lower.includes('tickle') && d.id === 'tickle') ||
      (lower.includes('carry') && d.id === 'carryRescue') ||
      (lower.includes('boost') && d.id === 'ledgeBoost') ||
      (lower.includes('push') && d.id === 'heavyPush') ||
      (lower.includes('toast') && d.id === 'warmToast') ||
      (lower.includes('reassure') && d.id === 'reassure') ||
      (lower.includes('chore') && d.id === 'teamChore') ||
      (lower.includes('handoff') && d.id === 'itemHandoff') ||
      (lower.includes('patch') && d.id === 'patchUp') ||
      (lower.includes('snowball') && d.id === 'snowballCatch')
  );
  return byFuzzy ?? DUAL_INTERACTION_BY_ID.hug;
}
