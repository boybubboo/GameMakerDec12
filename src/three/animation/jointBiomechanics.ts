import type { BonePoseAngles, MotionRigArchetype, RigBoneRole } from '../../types/maker';

export interface JointColorInfo {
  role: RigBoneRole | null;
  color: string;
  tierLabel: string;
  shortHint: string;
}

export interface JointBiomechanicalBounds {
  x: [number, number];
  y: [number, number];
  z: [number, number];
  referenceNote: string;
  shouldAvoidMoving?: boolean;
}

const COLOR_HIPS = '#A855F7'; // Purple: Hips anchor (avoid rotating heavily)
const COLOR_TORSO_JOINT = '#EF4444'; // Red: Neck, Upper Arms, Upper Thighs, Shoulders
const COLOR_SECONDARY_CHEST = '#F97316'; // Orange: Chest, Head, Forearms, Lower Legs
const COLOR_TERTIARY_SPINE = '#FACC15'; // Yellow: Spine, Hands, Feet
const COLOR_EXTRA = '#38BDF8'; // Sky Cyan: Wings, Tail, Jaw, Extra bones

export function resolveJointRole(
  boneName: string,
  boneMap?: Partial<Record<RigBoneRole, string>>
): RigBoneRole | null {
  if (boneMap) {
    for (const [role, mappedName] of Object.entries(boneMap)) {
      if (mappedName === boneName) {
        return role as RigBoneRole;
      }
    }
  }

  const lower = boneName.toLowerCase();
  if (/^(hips|pelvis|monsterhips|monsterbodypivot)$/i.test(boneName) || /hips|pelvis|bodypivot/i.test(lower)) {
    if (!/leg|thigh|_hip$/i.test(lower)) return 'hips';
  }
  if (/^spine\d*$/i.test(boneName) || /monstertorso/i.test(lower) || /spine|abdomen|waist/i.test(lower)) {
    if (!/upper|chest|rib/i.test(lower)) return 'spine';
  }
  if (/chest|rib|monsterchest|upperchest/i.test(lower)) return 'chest';
  if (/neck|monsterneck/i.test(lower)) return 'neck';
  if (/head|monsterhead/i.test(lower)) return 'head';

  const isLeft = /left|(^|_)l_/i.test(lower);
  const isRight = /right|(^|_)r_/i.test(lower);

  if (/shoulder|clavicle/i.test(lower)) {
    return isRight ? 'rightShoulder' : isLeft ? 'leftShoulder' : 'leftShoulder';
  }
  if (/upper.*arm|arm_?u|bicep|humerus/i.test(lower)) {
    return isRight ? 'rightUpperArm' : 'leftUpperArm';
  }
  if (/forearm|lower.*arm|arm_?l|elbow|ulna|radius/i.test(lower)) {
    return isRight ? 'rightLowerArm' : 'leftLowerArm';
  }
  if (/hand|wrist|palm/i.test(lower)) {
    return isRight ? 'rightHand' : 'leftHand';
  }
  if (/upper.*leg|thigh|upleg|femur|_hip$/i.test(lower)) {
    return isRight ? 'rightUpperLeg' : 'leftUpperLeg';
  }
  if (/lower.*leg|shin|calf|leg_?l|tibia|_knee$/i.test(lower)) {
    return isRight ? 'rightLowerLeg' : 'leftLowerLeg';
  }
  if (/foot|feet|ankle|_paw$/i.test(lower)) {
    return isRight ? 'rightFoot' : 'leftFoot';
  }

  return null;
}

export function getJointColorInfo(
  boneName: string,
  boneMap?: Partial<Record<RigBoneRole, string>>
): JointColorInfo {
  const role = resolveJointRole(boneName, boneMap);

  if (role === 'hips') {
    return {
      role,
      color: COLOR_HIPS,
      tierLabel: 'Hips Anchor',
      shortHint: 'Anchor root — keep rotations minimal',
    };
  }

  if (
    role === 'neck' ||
    role === 'leftShoulder' ||
    role === 'rightShoulder' ||
    role === 'leftUpperArm' ||
    role === 'rightUpperArm' ||
    role === 'leftUpperLeg' ||
    role === 'rightUpperLeg'
  ) {
    return {
      role,
      color: COLOR_TORSO_JOINT,
      tierLabel: 'Torso Joint',
      shortHint: 'Primary ball-and-socket / neck joint',
    };
  }

  if (
    role === 'chest' ||
    role === 'head' ||
    role === 'leftLowerArm' ||
    role === 'rightLowerArm' ||
    role === 'leftLowerLeg' ||
    role === 'rightLowerLeg'
  ) {
    return {
      role,
      color: COLOR_SECONDARY_CHEST,
      tierLabel: role === 'chest' ? 'Chest' : 'Secondary Joint',
      shortHint:
        role === 'leftLowerArm' || role === 'rightLowerArm' || role === 'leftLowerLeg' || role === 'rightLowerLeg'
          ? 'Hinge joint — bends naturally one way'
          : 'Upper torso / head',
    };
  }

  if (
    role === 'spine' ||
    role === 'leftHand' ||
    role === 'rightHand' ||
    role === 'leftFoot' ||
    role === 'rightFoot'
  ) {
    return {
      role,
      color: COLOR_TERTIARY_SPINE,
      tierLabel: role === 'spine' ? 'Spine' : 'Tertiary Joint',
      shortHint: role === 'spine' ? 'Mid torso flex & twist' : 'Hand / foot extremity',
    };
  }

  return {
    role: null,
    color: COLOR_EXTRA,
    tierLabel: 'Extra Joint',
    shortHint: 'Tail, wing, or secondary rig bone',
  };
}

/**
 * Returns human biomechanical Range-Of-Motion (ROM) safeguard bounds in character-space XYZ degrees
 * modeled on AAOS / clinical goniometry reference ranges.
 * Negative X raises limbs forward / bends elbows; Positive X bends knees backward / leans torso forward.
 */
export function getJointBiomechanicalBounds(
  boneName: string,
  boneMap?: Partial<Record<RigBoneRole, string>>,
  archetype: MotionRigArchetype = 'humanoid',
  armRelaxAngleDeg = 0
): JointBiomechanicalBounds {
  const role = resolveJointRole(boneName, boneMap);
  const relaxMargin = Math.max(0, Math.min(85, Math.abs(armRelaxAngleDeg)));

  if (archetype === 'quadruped') {
    if (/jaw/i.test(boneName)) {
      return {
        x: [-10, 54],
        y: [-12, 12],
        z: [-10, 10],
        referenceNote: 'Creature Jaw ROM: 54° open',
      };
    }
    if (role === 'hips') {
      return {
        x: [-28, 28],
        y: [-35, 35],
        z: [-22, 22],
        referenceNote: 'Pelvis Anchor ROM: ±35° turn, ±28° pitch',
        shouldAvoidMoving: true,
      };
    }
    return {
      x: [-110, 110],
      y: [-75, 75],
      z: [-75, 75],
      referenceNote: 'Creature Joint ROM',
    };
  }

  switch (role) {
    case 'hips':
      return {
        x: [-22, 28],
        y: [-32, 32],
        z: [-18, 18],
        referenceNote: 'Hips Anchor ROM: keep subtle (-22°..+28° tilt, ±32° turn)',
        shouldAvoidMoving: true,
      };
    case 'spine':
      return {
        x: [-28, 52],
        y: [-38, 38],
        z: [-28, 28],
        referenceNote: 'Lumbar Spine ROM (AAOS): 52° flex, 28° ext, ±38° twist',
      };
    case 'chest':
      return {
        x: [-24, 42],
        y: [-40, 40],
        z: [-26, 26],
        referenceNote: 'Thoracic Chest ROM (AAOS): 42° flex, 24° ext, ±40° twist',
      };
    case 'neck':
      return {
        x: [-38, 42],
        y: [-48, 48],
        z: [-32, 32],
        referenceNote: 'Cervical Neck ROM (AAOS): 42° flex, 38° ext, ±48° turn',
      };
    case 'head':
      return {
        x: [-42, 48],
        y: [-68, 68],
        z: [-36, 36],
        referenceNote: 'Head ROM (AAOS): ±68° look, 48° nod, ±36° tilt',
      };
    case 'leftShoulder':
      return {
        x: [-22, 24],
        y: [-22, 22],
        z: [-14, 34],
        referenceNote: 'Clavicle ROM: shrug & protraction',
      };
    case 'rightShoulder':
      return {
        x: [-22, 24],
        y: [-22, 22],
        z: [-34, 14],
        referenceNote: 'Clavicle ROM: shrug & protraction',
      };
    case 'leftUpperArm':
      return {
        x: [-168, 58],
        y: [-85, 85],
        z: [-Math.min(135, 42 + relaxMargin), 165],
        referenceNote: 'Shoulder ROM (AAOS): 168° raise, 58° back, ±85° twist',
      };
    case 'rightUpperArm':
      return {
        x: [-168, 58],
        y: [-85, 85],
        z: [-165, Math.min(135, 42 + relaxMargin)],
        referenceNote: 'Shoulder ROM (AAOS): 168° raise, 58° back, ±85° twist',
      };
    case 'leftLowerArm':
    case 'rightLowerArm':
      return {
        x: [-145, 8],
        y: [-85, 85],
        z: [-32, 32],
        referenceNote: 'Elbow ROM (AAOS): 145° curl, +8° hyperext stop, ±85° twist',
      };
    case 'leftHand':
    case 'rightHand':
      return {
        x: [-75, 75],
        y: [-45, 45],
        z: [-35, 35],
        referenceNote: 'Wrist ROM (AAOS): ±75° flex/ext, ±35° side tilt',
      };
    case 'leftUpperLeg':
      return {
        x: [-125, 42],
        y: [-45, 45],
        z: [-28, 55],
        referenceNote: 'Hip Joint ROM (AAOS): 125° kick fwd, 42° back, ±45° twist',
      };
    case 'rightUpperLeg':
      return {
        x: [-125, 42],
        y: [-45, 45],
        z: [-55, 28],
        referenceNote: 'Hip Joint ROM (AAOS): 125° kick fwd, 42° back, ±45° twist',
      };
    case 'leftLowerLeg':
    case 'rightLowerLeg':
      return {
        x: [-6, 142],
        y: [-18, 18],
        z: [-10, 10],
        referenceNote: 'Knee ROM (AAOS): 142° back bend, -6° hyperext stop',
      };
    case 'leftFoot':
    case 'rightFoot':
      return {
        x: [-35, 55],
        y: [-26, 26],
        z: [-24, 24],
        referenceNote: 'Ankle ROM (AAOS): 35° toe up, 55° toe point',
      };
    default:
      if (/wing/i.test(boneName)) {
        return {
          x: [-85, 85],
          y: [-45, 45],
          z: [-110, 110],
          referenceNote: 'Wing ROM',
        };
      }
      if (/tail/i.test(boneName)) {
        return {
          x: [-65, 65],
          y: [-85, 85],
          z: [-55, 55],
          referenceNote: 'Tail ROM',
        };
      }
      return {
        x: [-90, 90],
        y: [-65, 65],
        z: [-65, 65],
        referenceNote: 'Standard Joint ROM',
      };
  }
}

export function clampBoneAnglesToBiomechanics(
  boneName: string,
  angles: BonePoseAngles,
  boneMap?: Partial<Record<RigBoneRole, string>>,
  archetype: MotionRigArchetype = 'humanoid',
  armRelaxAngleDeg = 0
): BonePoseAngles {
  const b = getJointBiomechanicalBounds(boneName, boneMap, archetype, armRelaxAngleDeg);
  return [
    Math.max(b.x[0], Math.min(b.x[1], Math.round(angles[0] * 2) / 2)),
    Math.max(b.y[0], Math.min(b.y[1], Math.round(angles[1] * 2) / 2)),
    Math.max(b.z[0], Math.min(b.z[1], Math.round(angles[2] * 2) / 2)),
  ];
}
