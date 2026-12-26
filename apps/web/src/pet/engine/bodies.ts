/** What an animal is built like. One simulator for all of them: a body says how long the bones are and how thick. */
import { POSES, type Pose, type PoseName } from "./gaits";
import { CHEST, HEAD, HIP, JOINTS, LEG, LEGS, TAIL, TAIL_BONES, middleOfWeight } from "./skeleton";
import { type Vec, add, cross, minus, mix, smooth } from "./vectors";

export interface Ear {
  /** Both `[ahead, up, side]`: its root from the middle of the skull, and its tip from there. */
  readonly base: Vec;
  readonly tip: Vec;
  readonly wide: number;
  readonly narrow: number;
  readonly blend: number;
}

export interface Snout {
  /** `[ahead, up]` of its two ends. */
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly wide: number;
  readonly narrow: number;
}

export interface Eye {
  readonly wide: number;
  readonly tall: number;
  readonly apart: number;
  readonly down: number;
  /** Pupils that are slits when all is calm. */
  readonly slit: boolean;
}

export interface TailBuild {
  readonly bone: number;
  /** Thickness, from the root to the tip. */
  readonly size: readonly number[];
  /** The lift of its root, middle and tip, and `keeps` how much it holds that in every pose. */
  readonly shape: Vec;
  readonly keeps: number;
  /** How much thicker a fright makes it. */
  readonly fluffs: number;
  readonly wags: boolean;
  /** Lies in a ring on the back, so its edge has to be drawn. */
  readonly curls: boolean;
}
export interface Tail extends TailBuild {
  /** Thickness at every joint. */
  readonly sizes: readonly number[];
}

/** The sizes somebody chose. */
export interface Build {
  readonly spine: number;
  readonly thigh: number;
  readonly shin: number;
  readonly foot: number;
  readonly paw: number;
  readonly thickLegs: number;
  readonly girth: number;
  /** The fur round the neck. */
  readonly ruff: number;
  readonly skull: number;
  /** How wide the face is. */
  readonly cheeks: number;
  readonly ear: Ear;
  readonly snout: Snout;
  readonly eye: Eye;
  readonly tail: TailBuild;
  /** What it says. */
  readonly voice: string;
  readonly hops: boolean;
  /** Smiles with its mouth open. */
  readonly pants: boolean;
  /** Ideas it never has. */
  readonly never: readonly string[];
}
type Part = "ear" | "snout" | "eye" | "tail";
export type BuildChanges = Partial<Omit<Build, Part>> & { readonly [K in Part]?: Partial<Build[K]> };

/** Two joints and how far apart they always are. */
export type Chain = readonly [from: number, to: number, length: number];
export type LooseName = "hang" | "fall";

/** The sizes and everything that follows from them. */
export interface Body extends Build {
  readonly tail: Tail;
  readonly bones: readonly number[];
  /** Leg length, as a part of the plain cat's. */
  readonly legs: number;
  readonly lowest: number;
  /** A leg this long is straight: past it, a foot has to leave the floor. */
  readonly fullLeg: number;
  /** From the middle of the body to a front paw stretched out: how far behind the pointer it stays. */
  readonly reach: number;
  /** How high its middle is when, nose down, the front paws reach the floor. */
  readonly landsAt: number;
  /** How round the body is at each joint: the floor stops it there. */
  readonly thick: readonly number[];
  readonly poses: Readonly<Record<PoseName, Pose>>;
  readonly shapes: Readonly<Record<LooseName, readonly Vec[]>>;
  readonly chains: readonly Chain[];
}

/** Angles and places of a pet that nothing holds up. */
interface LooseShape {
  readonly spine: readonly (readonly [number, number])[];
  readonly neck: readonly [number, number];
  readonly head: readonly [number, number];
  readonly front: readonly number[];
  readonly hind: readonly number[];
  readonly tail: readonly [number, number];
}

export const CAT: Build = {
  spine: 11.4, thigh: 3.9, shin: 3.8, foot: 1.5, paw: 1.8, thickLegs: 1,
  girth: 1, ruff: 1, skull: 6, cheeks: 1,
  ear: { base: [-0.4, 3.4, 3.7], tip: [-0.6, 6.4, 1.1], wide: 3, narrow: 0.55, blend: 1.6 },
  snout: { from: [3.7, -1.7], to: [3.9, -1.9], wide: 2.5, narrow: 2.5 },
  eye: { wide: 1.95, tall: 2.2, apart: 0.5, down: 0.1, slit: true },
  tail: { bone: 1.5, size: [1.6, 1.5, 1.3, 0.95], shape: [0, 0, 0], keeps: 0, fluffs: 1, wags: false, curls: false },
  voice: "meow", hops: false, pants: false, never: [],
};

export const DOG: Build = {
  ...CAT, thigh: 4.2, shin: 4.1, skull: 5.7, voice: "woof", pants: true, never: ["knead", "groom", "meow"],
  eye: { wide: 1.45, tall: 1.6, apart: 0.5, down: -0.05, slit: false },
  snout: { from: [3.4, -1.7], to: [6.7, -2.2], wide: 2.9, narrow: 1.8 },
};

/** Smoothly from one thickness to the next, along the tail. */
const along = (sizes: readonly number[]): number[] => Array.from({ length: TAIL_BONES }, (_, i) => {
  const at = (i / (TAIL_BONES - 1)) * (sizes.length - 1);
  const from = Math.min(sizes.length - 2, Math.floor(at));
  return mix(sizes[from]!, sizes[from + 1]!, smooth(at - from));
});

/** Two joints for each ear: where it grows and its tip. `lies` is how far they are laid back. */
export function earJoints({ base, tip }: Pick<Ear, "base" | "tip">, head: Vec, ahead: Vec, side: Vec, lies = 0): Vec[] {
  const up = cross(side, ahead);
  const ear = (way: number): Vec[] => {
    const root = add(add(add(head, ahead, base[0]), up, base[1]), side, way * base[2]);
    return [root, add(add(add(root, ahead, tip[0] - lies), up, tip[1] - lies * 0.4 * Math.sign(tip[1])), side, way * tip[2])];
  };
  return [...ear(-1), ...ear(1)];
}

/** Bones one after another, each by its own angle: 0 hangs down, more points forward. */
export const limb = (top: Vec, lengths: readonly number[], angles: readonly number[]): Vec[] => lengths.reduce((joints, length, i) => [...joints, add(joints.at(-1)!, [Math.sin(angles[i]!), -Math.cos(angles[i]!), 0], length)], [top]);

/** The bends of a loose pet, by its own bones: hanging by the scruff, and coming down with the front legs reaching for the floor. */
export const LOOSE: Record<LooseName, LooseShape> = {
  hang: { spine: [[-0.4, -13.6], [-1.8, -8.6], [-1, -3.4]], neck: [1, 3.4], head: [2.6, 4.4], front: [0.55, 1.1, 0.5], hind: [1.15, 0.05, 0.9], tail: [-0.7, 0.9] },
  fall: { spine: [[-5.6, 0], [0, 0.8], [5.6, 0]], neck: [1.6, 2.9], head: [2.4, 3.7], front: [0.65, 0.35, 1.1], hind: [0.35, -0.75, 0.1], tail: [-1.9, -2.6] },
};

/** One of them for one body, looking along x, with the middle of its weight at 0. */
function restingShape(body: Pick<Body, "spine" | "girth" | "bones" | "ear" | "tail">, { spine, neck, head, front, hind, tail }: LooseShape): Vec[] {
  const flat = ([x, y]: readonly [number, number], from: Vec = [0, 0, 0]): Vec => add(from, [x, y, 0]);
  const longer = body.spine / 11.4;
  const back = spine.map(([x, y]) => flat([x * longer, y * longer]));
  const nape = flat(neck, back[CHEST]!);
  const skull = flat(head, nape);
  const legs = LEG.flatMap((leg) => limb(add(leg.front ? back[CHEST]! : back[HIP]!, [leg.front ? 0.5 : -0.5, -0.7, leg.side * 2.2 * body.girth]), body.bones, leg.front ? front : hind));
  const tailAngles = Array.from({ length: TAIL_BONES - 1 }, (_, i) => mix(...tail, i / (TAIL_BONES - 2)));
  const joints = [...back, nape, skull, ...earJoints(body.ear, skull, [1, 0, 0], [0, 0, 1]), ...limb(add(back[HIP]!, [-2.6, 0.6, 0]), tailAngles.map(() => body.tail.bone), tailAngles), ...legs];
  const middle = middleOfWeight(joints);
  return joints.map((joint) => minus(joint, middle));
}

/** Tail and legs are chains of bones, and bones do not stretch. */
const chainsOf = ({ tail, bones }: Pick<Body, "tail" | "bones">): Chain[] => [...Array.from({ length: TAIL_BONES - 1 }, (_, i): Chain => [TAIL + i, TAIL + i + 1, tail.bone]), ...LEG.flatMap(({ first }) => bones.map((length, i): Chain => [first + i, first + i + 1, length]))];

/** The legs the poses were made for, all bones together. */
const PLAIN_LEG = 9.2;
/** How high the middle of a plain cat's body is when it lies on its belly. */
const BELLY = 4.2;
/** How much of its length the back stands up when the pet is on its hind legs. All of it would be a pole. */
const UPRIGHT = 0.93;

/** Works out everything that follows from the sizes. */
export function bodyWith(kind: Build, changes: BuildChanges = {}): Body {
  const tail = { ...kind.tail, ...changes.tail };
  const build = { ...kind, ...changes, ear: { ...kind.ear, ...changes.ear }, snout: { ...kind.snout, ...changes.snout }, eye: { ...kind.eye, ...changes.eye }, tail: { ...tail, sizes: along(tail.size) } };
  const { thigh, shin, foot, girth, spine, paw } = build;
  const bones = [thigh, shin, foot];
  const legs = (thigh + shin + foot) / PLAIN_LEG;
  const lowest = BELLY * girth;
  const raised = (height: number): number => lowest + (height - BELLY) * legs;
  // On its hind legs it is the back that makes it tall, whatever the legs are like.
  const chestOf = (name: string, pose: Pose): number => (name === "rear" ? raised(pose.hip) + spine * UPRIGHT : raised(pose.chest));
  const poseOf = (name: string, pose: Pose): Pose => ({ ...pose, hip: raised(pose.hip), chest: chestOf(name, pose) });
  const built = { ...build, bones };
  return {
    ...built,
    legs,
    lowest,
    fullLeg: 10.9 * legs,
    reach: spine / 2 + 7.3,
    landsAt: lowest + 6.8 * legs,
    thick: Array.from({ length: JOINTS }, (_, i) => (i <= CHEST ? lowest : i <= HEAD ? 5 : i < TAIL ? 1 : i < LEGS ? build.tail.sizes[i - TAIL]! : paw)),
    poses: Object.fromEntries(Object.entries(POSES).map(([name, pose]) => [name, poseOf(name, pose)])) as Record<PoseName, Pose>,
    shapes: { hang: restingShape(built, LOOSE.hang), fall: restingShape(built, LOOSE.fall) },
    chains: chainsOf(built),
  };
}
