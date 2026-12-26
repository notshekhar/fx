/** What a pet is at one moment: plain data, moved on by ./step.ts. */
import type { PetKind } from "./animals";
import type { LooseName } from "./bodies";
import type { Box } from "./box";
import type { Bubble } from "./bubbles";
import type { Butterfly } from "./butterfly";
import type { Pose, PoseName } from "./gaits";
import { STEP } from "./skeleton";
import type { Axes } from "./turning";
import { type Vec, mix } from "./vectors";

/** Something that chases a goal softly: where it is and how fast it goes. */
export interface Spring {
  at: number;
  v: number;
}

/** A place on the floor. */
export interface Spot {
  readonly x: number;
  readonly z: number;
}

/** Something to look at. `isBeside`: counted from the pet itself, not from the room. */
export interface Look {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly isBeside?: boolean;
}

export interface Leg {
  at: Vec;
  /** Where the foot left the floor for the step it is taking. */
  from: Vec;
  /** `free`: reaching for something. `back`: on its way home from that. */
  mode: "down" | "swing" | "air" | "free" | "back";
}

/** What it wants in this step. Springs and feet do the rest. */
export interface Want {
  speed: number;
  pose: PoseName;
  look: Look | null;
  /** How far the eyes are open: 0 closed, 1 open, more is wide open. */
  eyes: number;
  mouth: number;
  nod: number;
  tilt?: number;
  shake?: number;
  wiggle?: number;
  /** How far the chest is held to its right, and how far it sinks into its knees, in cm. */
  lean?: number;
  dip?: number;
  /** 1: ears flat on its head. */
  ears?: number;
  isHappy?: boolean;
  isTreading?: boolean;
  paws?: { readonly leg: number; readonly to: Vec; readonly quick?: number }[];
  /** Goes after this point, front paw first. */
  tow?: Spot;
  /** 1: on its back, belly towards you. A little more: belly up. */
  flop?: number;
  /** Stands with its paw on this point, facing you. */
  settle?: Spot;
}

export type ActionName =
  | "go" | "rest" | "stretch" | "groom" | "knead" | "chaseTail" | "meow" | "jump" | "land" | "purr" | "follow"
  | "play" | "take" | "putDown" | "travel" | "work" | "call" | "cheer" | "mope"
  | "lookOut" | "dance" | "scratch" | "sneeze" | "dig" | "rollOver" | "peek" | "stalk" | "hunt" | "holdStill"
  | "spook" | "chatter" | "rub" | "gossip" | "bow" | "sulk" | "yawn" | "playBow" | "wonder" | "sploot" | "shimmy" | "guard" | "refuse" | "scream"
  | "binky" | "thump" | "washFace" | "listen" | "cackle" | "armsUp"
  | "bubbles" | "box" | "hide" | "juggle" | "tumble" | "pushUps" | "hello" | "sniff";

/** One thing on its plan, with what it has to remember while it does it. */
export interface Action {
  readonly do: ActionName;
  /** Seconds since it began. */
  t: number;
  x?: number;
  readonly pace?: "walk" | "trot" | "run";
  readonly for?: number;
  readonly pose?: PoseName;
  readonly eyes?: number;
  /** The surface to go to. */
  readonly to?: string;
  /** How far over the highest point of the way it jumps, in cm. */
  readonly high?: number;
  hasLeft?: boolean;
  isDone?: boolean;
  /** When it does its little thing next: a heart, a word, a z. */
  next?: number;
  glance?: Look;
  glanceAt?: number;
  glancedAt?: number;
  tilt?: number;
  way?: number;
  hitAt?: number;
  landedAt?: number;
  /** How often it has done it: jumped for the butterfly, blown a bubble, rolled over. */
  tries?: number;
}
export type Plan = Omit<Action, "t">;

export interface Hold {
  readonly what: "pet" | "wool";
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  /** Where the pointer is, and where it was a moment ago. */
  to: { x: number; y: number };
  lag: { x: number; y: number };
}

export interface Loose {
  shape: LooseName;
  turned: Axes;
  spin: Vec;
  /** How long it has been lying on something. */
  touched: number;
  t: number;
  kick: Spring;
  level: number;
  /** After it hit a wall: the seconds until its muscles pull again, and the way off that wall. */
  stun: { left: number; off: Vec };
}

export interface Wool {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: [number, number];
  /** Where the thread leaves the ball. */
  out: Vec;
  turned: Axes;
  thread: Vec[];
  threadBefore: Vec[];
  /** Seconds since anything of it moved. */
  still: number;
}

export interface Puff {
  readonly says: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly way: number;
  t: number;
}

/** What your threads are doing, as far as a pet understands it. */
export type Mood = "idle" | "working" | "needsYou";
export type News = "done" | "failed";

export interface Pet {
  step: number;
  readonly kind: PetKind;
  /** The next random number comes from this, so a pet with the same seed does the same things. */
  seed: number;
  /** How near to you it walks. */
  lane: number;
  x: number;
  vx: number;
  z: number;
  vz: number;
  /** The height of what is under it. */
  floor: number;
  yaw: number;
  yawGoal: number;
  turn: number;
  readonly hip: { y: number; vy: number };
  readonly chest: { y: number; vy: number };
  readonly pose: Record<keyof Pose, Spring>;
  stride: number;
  readonly starts: number[];
  readonly legs: Leg[];
  readonly head: { yaw: Spring; pitch: Spring; tilt: Spring; height: Spring };
  readonly sway: { front: Spring; hind: Spring };
  readonly tailSide: Spring;
  readonly wag: Spring;
  readonly fluff: Spring;
  /** How far its ears are laid back. */
  readonly ears: Spring;
  flick: { ear: number; at: number };
  readonly eyes: Spring;
  readonly pupil: Spring;
  readonly gaze: { x: Spring; y: Spring };
  readonly mouth: Spring;
  blinkAt: number;
  purr: number;
  isHappy: boolean;
  inAir: boolean;
  joints: Vec[];
  before: Vec[];
  loose: Loose | null;
  /** What is left between how it landed and how it wants to stand. */
  ease: { t: number; off: Vec[] } | null;
  hold: Hold | null;
  /** Rolled up into a ball. */
  curl: Spring;
  /** Rolled over onto its back. */
  flop: Spring;
  roll: { at: number; v: number; wheel: number; quiet: number; isOpening: boolean };
  spell: { t: number } | null;
  /** Seconds until it comes round. */
  limp: number;
  taps: { readonly legs: readonly number[]; t: number; isDown: boolean }[];
  /** You pull the wool along the floor. */
  carry: { dx: number; dz: number; isCaught: boolean } | null;
  readonly point: { x: number; z: number; wasX: number; still: number; way: number; far: number; hasMoved: boolean; turns: { step: number; far: number }[] };
  readonly wool: Wool;
  /** The wool is in its mouth. */
  hasWool: boolean;
  plan: Action[];
  tired: number;
  /** The last ideas it had, the newest first: it does not do the same thing over and over. */
  recent: readonly string[];
  mood: Mood;
  /** Something happened that it has not reacted to yet. */
  news: News | null;
  hasCalled: boolean;
  puffs: Puff[];
  butterfly: Butterfly | null;
  bubbles: Bubble[];
  box: Box | null;
}

export const still = (at: number): Spring => ({ at, v: 0 });

/** The next random number. Its seed is part of the state, so a replay makes the same choices. */
export function chance(pet: Pet): number {
  pet.seed = (pet.seed * 1664525 + 1013904223) % 4294967296;
  return pet.seed / 4294967296;
}

export const pickBetween = (pet: Pet, least: number, most: number): number => mix(least, most, chance(pet));

export function chase(spring: Spring, goal: number, stiffness: number, looseness = 1): void {
  spring.v += ((goal - spring.at) * stiffness ** 2 - 2 * looseness * stiffness * spring.v) * STEP;
  spring.at += spring.v * STEP;
}
