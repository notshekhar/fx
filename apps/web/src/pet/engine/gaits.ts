/** How a pet holds itself and how its feet take turns. */
import type { Body } from "./bodies";
import { LEG } from "./skeleton";
import { during, mix } from "./vectors";

export interface Gait {
  /** When each foot leaves the floor, as a part of the stride. */
  readonly starts: readonly number[];
  /** How much of the stride a foot is down. */
  readonly down: number;
  readonly lift: number;
  readonly bounce: number;
  readonly strides: number;
  /** 0 walking, 1 at a full run. */
  readonly running: number;
}

/**
 * Poses are only wishes: how high the legs should hold the hips and chest, where the feet belong, how the head and
 * tail are carried, and how far the middle of the body is in front of where it is. Springs chase them and the feet step to them; nothing is played back.
 */
export const POSES = {
  stand: { hip: 10, chest: 10.3, front: 1.6, hind: -0.7, headOut: 4.1, headUp: 6.9, tailRoot: 0.55, tailMid: 1.5, tailTip: 2, wrap: 0, arch: 0.3, shift: 0 },
  run: { hip: 9.6, chest: 9.6, front: 1.8, hind: -0.8, headOut: 5.4, headUp: 5.8, tailRoot: 0.4, tailMid: 0.1, tailTip: 0.6, wrap: 0, arch: 0.3, shift: 0 },
  sit: { hip: 4.8, chest: 10.3, front: 1, hind: 4.2, headOut: 1.7, headUp: 7.8, tailRoot: -0.5, tailMid: -0.05, tailTip: 0.2, wrap: 2.3, arch: 0.9, shift: 0 },
  loaf: { hip: 4.5, chest: 5, front: 2, hind: 2.6, headOut: 4, headUp: 6.2, tailRoot: -0.4, tailMid: 0, tailTip: 0.1, wrap: 2.5, arch: 0.7, shift: 0 },
  sleep: { hip: 4.4, chest: 4.4, front: 2.8, hind: 3, headOut: 5.8, headUp: 1.9, tailRoot: -0.4, tailMid: 0, tailTip: 0.05, wrap: 2.8, arch: 1.3, shift: 0 },
  wash: { hip: 4.8, chest: 9.6, front: 1, hind: 4.2, headOut: 3, headUp: 4.8, tailRoot: -0.5, tailMid: -0.05, tailTip: 0.3, wrap: 2, arch: 1.2, shift: 0 },
  /** Both front paws on something that is being pulled along: chest low, hips high. */
  carry: { hip: 9.5, chest: 6.8, front: 4.8, hind: -0.2, headOut: 4.2, headUp: 6.2, tailRoot: 1, tailMid: 1.7, tailTip: 1.1, wrap: 0, arch: -0.4, shift: 0 },
  stretch: { hip: 10.3, chest: 5, front: 6.4, hind: -0.6, headOut: 4.8, headUp: 4.9, tailRoot: 0.9, tailMid: 1.7, tailTip: 2.4, wrap: 0, arch: -1.4, shift: 0 },
  crouch: { hip: 6.2, chest: 5.7, front: 1.4, hind: 1.4, headOut: 5, headUp: 5.2, tailRoot: 0.1, tailMid: 0, tailTip: 0.5, wrap: 0, arch: 0.8, shift: 0 },
  /** Treading with the front paws, as kittens do. The tail is a question mark. */
  knead: { hip: 6, chest: 8.4, front: 2.4, hind: 2.2, headOut: 3.4, headUp: 6.5, tailRoot: 0.9, tailMid: 1.7, tailTip: 0.7, wrap: 0, arch: 0.9, shift: 0 },
  /** On stiff legs, close together, and as large as it can make itself. */
  arch: { hip: 11, chest: 10.8, front: -0.4, hind: 1.6, headOut: 5, headUp: 4.2, tailRoot: 1.5, tailMid: 1.7, tailTip: 1.4, wrap: 0, arch: 5, shift: 0 },
  /** Elbows on the floor and the rest of it as high as it goes. */
  bow: { hip: 11.8, chest: 4, front: 5.4, hind: -0.4, headOut: 4.6, headUp: 5.6, tailRoot: 1.2, tailMid: 1.8, tailTip: 2.2, wrap: 0, arch: -0.6, shift: 0 },
  /** Flat, with its hind legs behind it. */
  sploot: { hip: 4.2, chest: 5, front: 3.4, hind: -5.4, headOut: 4.4, headUp: 6, tailRoot: 0.3, tailMid: 0.1, tailTip: 0.3, wrap: 0, arch: -0.2, shift: 0 },
  /** Haunches down, chest up: a spring that is pressed together. */
  load: { hip: 5, chest: 7.6, front: 0.6, hind: 2.8, headOut: 4.2, headUp: 6, tailRoot: 0.1, tailMid: 0, tailTip: 0.5, wrap: 0, arch: 1.1, shift: 0 },
  /** In the air, as long as it gets. */
  leap: { hip: 10, chest: 10.3, front: 3, hind: -3, headOut: 5.6, headUp: 5.6, tailRoot: 0.3, tailMid: 0.1, tailTip: 0.5, wrap: 0, arch: -0.2, shift: 0 },
  /** Its front legs take the landing. */
  land: { hip: 8.6, chest: 6.6, front: 2.4, hind: 0.4, headOut: 4.8, headUp: 6.2, tailRoot: 0.8, tailMid: 1, tailTip: 1.2, wrap: 0, arch: 0.6, shift: 0 },
  /** Up on its hind legs, with its weight over its feet: back upright, forepaws off the floor, tail behind it to lean on. */
  rear: { hip: 8.6, chest: 19.2, front: 1, hind: 3.2, headOut: 1.3, headUp: 7.4, tailRoot: -0.5, tailMid: -0.1, tailTip: 0.2, wrap: 0, arch: 0.2, shift: -2.6 },
  /** Straight from its shoulders to its heels. */
  plank: { hip: 9, chest: 10, front: 0.8, hind: -4.6, headOut: 4.8, headUp: 5.6, tailRoot: 0.3, tailMid: 0.1, tailTip: 0.5, wrap: 0, arch: 0, shift: 0 },
  /** Its nose a finger over the floor. */
  sniff: { hip: 9.8, chest: 7.4, front: 1.8, hind: -0.6, headOut: 6.2, headUp: 1.2, tailRoot: 0.7, tailMid: 1.2, tailTip: 1.6, wrap: 0, arch: 0.4, shift: 0 },
  /** Folded up on one side, so that a hind foot gets to its ear. */
  scratch: { hip: 5.2, chest: 9.2, front: 2, hind: 3.8, headOut: 1.4, headUp: 5.6, tailRoot: -0.5, tailMid: -0.05, tailTip: 0.2, wrap: 2, arch: 1.3, shift: 0 },
  /** Nose to the ground, hips in the air. */
  dig: { hip: 9.6, chest: 6.4, front: 3.2, hind: -0.4, headOut: 5.2, headUp: 4, tailRoot: 0.8, tailMid: 1.4, tailTip: 1.6, wrap: 0, arch: 0.2, shift: 0 },
};

export type PoseName = keyof typeof POSES;
export type Pose = (typeof POSES)["stand"];

/** Strides a second, and how far the body can pass over a planted foot. */
const MOST_STRIDES = 6;

const LONGEST_STEP = 12;

/** A rabbit has one gait: both hind feet, then both front feet. */
const HOP = { starts: [0.42, 0.5, 0, 0.04], down: 0.5, lift: 3.6 };

/** Speeds in cm a second. */
export const PACE = { walk: 22, trot: 48, run: 115 };

/**
 * When each foot leaves the floor, as a part of the stride. Real cats: walking is four beats (hind, then front on
 * the same side), trotting moves diagonal pairs, running lands the hind pair and then the front pair.
 */
export const GAITS: Record<"walk" | "trot" | "run", Pick<Gait, "starts" | "down" | "lift" | "bounce">> = {
  walk: { starts: [0.25, 0.75, 0, 0.5], down: 0.66, lift: 3.2, bounce: 0.45 },
  trot: { starts: [0.5, 1, 0, 0.5], down: 0.52, lift: 3.6, bounce: 1.3 },
  run: { starts: [0.5, 0.59, 0, 0.09], down: 0.36, lift: 4.4, bounce: 0 },
};

/** The gait for a speed: walk, trot and run flow into each other. */
export function gaitAt(speed: number, { legs, hops }: Pick<Body, "legs" | "hops">): Gait {
  // Short legs take shorter steps, and more of them.
  const quick = 1 / Math.sqrt(legs);
  const longest = (strides: number): number => (LONGEST_STEP * legs * strides) / Math.max(speed, 1);
  if (hops) {
    const strides = Math.min(MOST_STRIDES, 2.1 + speed * 0.012) * quick;
    return { ...HOP, down: Math.min(HOP.down, longest(strides)), bounce: 0, strides, running: during(speed, 4, 14) };
  }
  const toTrot = during(speed, 30, 46);
  const toRun = during(speed, 64, 90);
  const blend = (read: (gait: Pick<Gait, "starts" | "down" | "lift" | "bounce">) => number): number => mix(mix(read(GAITS.walk), read(GAITS.trot), toTrot), read(GAITS.run), toRun);
  const strides = Math.min(MOST_STRIDES, mix(0.85 + speed * 0.028, 1.9 + speed * 0.0165, toTrot)) * quick;
  return {
    starts: LEG.map((_, i) => blend((gait) => gait.starts[i]!)),
    // Legs can only swing so fast. Past that a foot stays down for less time, so a very fast pet mostly flies.
    down: Math.min(blend((gait) => gait.down), longest(strides)),
    lift: blend((gait) => gait.lift) * legs,
    bounce: blend((gait) => gait.bounce) * during(speed, 4, 16),
    strides,
    running: toRun,
  };
}
