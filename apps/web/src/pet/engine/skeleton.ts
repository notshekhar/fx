/** The joints of every pet, which bones join them, and how heavy each one is. */
import { type Vec, add } from "./vectors";

/** The simulation's step, in seconds. Fixed, so that it is as stable on a slow computer as on a fast one. */
export const STEP = 1 / 240;
/** In cm a second squared. Not Earth's: a small animal on a screen looks right a little lighter. */
export const GRAVITY = 900;
/** The tail has this many joints in every animal; a rabbit's are just very short. */
export const TAIL_BONES = 12;

export const HIP = 0;
export const MIDDLE = 1;
export const CHEST = 2;
export const NECK = 3;
export const HEAD = 4;
export const EAR_A = 5;
export const TIP_A = 6;
export const EAR_B = 7;
export const TIP_B = 8;
export const TAIL = 9;
export const LEGS = TAIL + TAIL_BONES;

export interface LegPlace {
  readonly front: boolean;
  /** 1 is the pet's right. */
  readonly side: 1 | -1;
  /** Its first joint. The others follow. */
  readonly first: number;
}

/** Front legs hang from the chest, hind legs from the hips. `side` 1 is the pet's right. Each has 4 joints: top, knee, heel, paw. */
export const LEG: readonly LegPlace[] = [
  { front: true, side: -1, first: LEGS },
  { front: true, side: 1, first: LEGS + 4 },
  { front: false, side: -1, first: LEGS + 8 },
  { front: false, side: 1, first: LEGS + 12 },
];

export const JOINTS = LEGS + 16;

/** The bones, for drawing them. */
export const BONES: readonly (readonly [number, number])[] = [
  [HIP, MIDDLE], [MIDDLE, CHEST], [CHEST, NECK], [NECK, HEAD], [HEAD, EAR_A], [HEAD, EAR_B], [EAR_A, TIP_A], [EAR_B, TIP_B], [HIP, TAIL],
  ...Array.from({ length: TAIL_BONES - 1 }, (_, i): [number, number] => [TAIL + i, TAIL + i + 1]),
  ...LEG.flatMap(({ front, first }): [number, number][] => [[front ? CHEST : HIP, first], [first, first + 1], [first + 1, first + 2], [first + 2, first + 3]]),
];

export const WEIGHT: readonly number[] = Array.from({ length: JOINTS }, (_, i) => (i <= CHEST ? 3 : i <= HEAD ? 2 : i < TAIL ? 0.3 : i < LEGS ? 0.06 : [0.8, 0.3, 0.2, 0.2][(i - LEGS) % 4]!));

export function middleOfWeight(joints: readonly Vec[], weights: readonly number[] = WEIGHT): Vec {
  const all = weights.reduce((sum, weight) => sum + weight, 0);
  return joints.reduce<Vec>((sum, joint, i) => add(sum, joint, weights[i]! / all), [0, 0, 0]);
}
