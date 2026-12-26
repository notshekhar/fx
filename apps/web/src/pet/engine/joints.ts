/** From the body to every joint: where the muscles want each one, and how it gets there. */
import { bodyOf } from "./animals";
import { type Body, earJoints } from "./bodies";
import { floppedJoints } from "./flop";
import { bodyAt, forwardOf, sideOf } from "./frame";
import type { Pet } from "./pet";
import { GRAVITY, LEG, type LegPlace, LEGS, STEP, TAIL, TAIL_BONES, TIP_A, TIP_B } from "./skeleton";
import { flexTail, tailFirmness, tailJoints } from "./tail";
import { UP, type Vec, add, between, clamp, cross, during, minus, scaled, size, unit } from "./vectors";

/**
 * Bends a two-bone leg so that it reaches from `top` to `end`. The knee is always a quarter turn from the leg's line,
 * round `axle`: aiming it at a fixed direction instead makes it flip over when the leg points that way.
 */
function bend({ thigh, shin }: Pick<Body, "thigh" | "shin">, top: Vec, end: Vec, axle: Vec): { knee: Vec; heel: Vec } {
  const line = minus(end, top);
  const length = clamp(size(line), Math.abs(thigh - shin) + 0.1, thigh + shin - 0.05);
  // A folded leg has its two ends almost in one place, and no direction of its own: then it points down.
  const along = unit(add(line, UP, -Math.max(0, 3 - size(line))));
  const out = unit(cross(axle, along));
  const near = (thigh ** 2 - shin ** 2 + length ** 2) / (2 * length);
  const knee = add(add(top, along, near), out, Math.sqrt(Math.max(0, thigh ** 2 - near ** 2)));
  return { knee, heel: add(top, along, length) };
}

/** Shoulders and hips are not fixed: a pet's shoulder blade slides, and that is how far it can reach. */
const SLIDES = { front: 2.8, hind: 1.4 };

function legJoints(pet: Pet, index: number): Vec[] {
  const { front, side } = LEG[index]!;
  const forward = forwardOf(pet);
  const { at } = pet.legs[index]!;
  const body = bodyOf(pet);
  const hung = add(add(add(bodyAt(pet, front), sideOf(pet), side * 2.2 * body.girth), UP, -0.7), forward, front ? 0.5 : -0.7);
  const paw = add(at, UP, body.paw);
  // The foot is almost in line with the leg: only a leg that stands straight has its toes a little in front.
  const isUnder = 1 - during(Math.hypot(at[0] - hung[0], at[2] - hung[2]), 1, 5);
  const isDown = 1 - during(at[1] - pet.floor, 0, 2.4);
  const ankleWay = unit(add(unit(minus(hung, paw)), forward, -0.6 * isUnder * isDown));
  const ankle = add(paw, ankleWay, body.foot);
  const missing = clamp(size(minus(ankle, hung)) - (body.thigh + body.shin) * 0.97, 0, front ? SLIDES.front : SLIDES.hind);
  const top = add(hung, unit(minus(ankle, hung)), missing);
  const { knee, heel } = bend(body, top, ankle, front ? scaled(sideOf(pet), -1) : sideOf(pet));
  return [top, knee, heel, add(heel, ankleWay, -body.foot)];
}

function headJoints(pet: Pet, head: Vec): Vec[] {
  const yaw = pet.yaw + pet.head.yaw.at;
  const pitch = pet.head.pitch.at;
  const ahead: Vec = [Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch)];
  const level: Vec = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const tilt = pet.head.tilt.at;
  const side = add(scaled(level, Math.cos(tilt)), cross(level, ahead), Math.sin(tilt));
  // Ears lie back in the wind, and when it is cross or scared.
  const ears = earJoints(bodyOf(pet).ear, head, ahead, side, Math.max(pet.ears.at, during(Math.hypot(pet.vx, pet.vz), 60, 220)) * 3.4);
  return flickEar(pet, ears, side);
}

/** Now and then one ear twitches twice. */
export const FLICK_LASTS = 0.32;

function flickEar({ flick, step }: Pet, ears: Vec[], side: Vec): Vec[] {
  const part = (step * STEP - flick.at) / FLICK_LASTS;
  if (part < 0 || part > 1) return ears;
  const tip = flick.ear * 2 + 1;
  const bent = Math.abs(Math.sin(part * Math.PI * 2)) * 2.6;
  return ears.map((joint, i) => (i === tip ? add(add(joint, side, bent * (flick.ear ? 1 : -1)), UP, -bent * 0.5) : joint));
}

/** `[angle, how far from the middle]` of every joint of a leg that is rolled up. */
const CURLED_LEGS: Record<"front" | "hind", readonly (readonly [number, number])[]> = {
  front: [[0.1, 4], [-0.7, 1.5], [-1.4, 3], [-1.6, 4.8]],
  hind: [[3.3, 4], [3.9, 1.5], [4.4, 3], [4.6, 4.8]],
};

/** Rolled up into a ball: every joint on a ring round the middle, nose to tail, turned by how far it has rolled. */
function curledJoints(pet: Pet): Vec[] {
  const middle: Vec = [pet.x, pet.floor + 8.6, pet.z];
  const [forward, side] = [forwardOf(pet), sideOf(pet)];
  const way = (angle: number): Vec => add(scaled(forward, Math.cos(angle - pet.roll.at)), UP, Math.sin(angle - pet.roll.at));
  const ring = (angle: number, far: number, out = 0): Vec => add(add(middle, way(angle), far), side, out);
  const head = ring(-0.5, 3);
  const leg = ({ front, side: out }: LegPlace): Vec[] => CURLED_LEGS[front ? "front" : "hind"].map(([angle, far]) => ring(angle, far, out * 2.3));
  return [
    ring(3.3, 4), ring(1.7, 4.4), ring(0.3, 4), ring(-0.1, 3.6), head, ...earJoints(bodyOf(pet).ear, head, way(-0.5 - Math.PI / 2), side),
    ...Array.from({ length: TAIL_BONES }, (_, i) => ring(3.6 + i * 0.2, 7)), ...LEG.flatMap(leg),
  ];
}

/** Where the muscles want every joint. */
export function posedJoints(pet: Pet): Vec[] {
  const hips = bodyAt(pet, false);
  const chest = bodyAt(pet, true);
  const middle = add(between(hips, chest, 0.5), UP, pet.pose.arch.at);
  const head = add(add(chest, forwardOf(pet), pet.pose.headOut.at), UP, pet.pose.headUp.at + pet.head.height.at - pet.chest.y);
  const joints = [hips, middle, chest, between(chest, head, 0.42), head, ...headJoints(pet, head), ...tailJoints(pet, hips), ...LEG.flatMap((_, i) => legJoints(pet, i))];
  if (pet.flop.at > 0.01) return floppedJoints(pet, joints);
  if (pet.curl.at < 0.01) return joints;
  return curledJoints(pet).map((joint, i) => between(joints[i]!, joint, clamp(pet.curl.at, 0, 1)));
}

/** How hard muscles pull a joint to its place in one step. Ear tips are always a little loose, the tail bends by its own rule. */
function gripOf(joint: number): number {
  if (joint > TAIL && joint < LEGS) return 0;
  return joint === TIP_A || joint === TIP_B ? 0.16 : 1;
}

/** Every joint flies on as it was going, and falls. */
export function flyJoints(pet: Pet, kept: number): void {
  pet.joints = pet.joints.map((joint, i) => {
    const drift = minus(joint, pet.before[i]!);
    pet.before[i] = joint;
    return add(add(joint, drift, kept), UP, -GRAVITY * STEP ** 2);
  });
}

const KNEE_GRIP = 0.16;

export function moveJoints(pet: Pet): void {
  const wanted = easedJoints(pet);
  flyJoints(pet, 0.985);
  const wasTop = LEG.map(({ first }) => pet.before[first]);
  pet.joints = pet.joints.map((joint, i) => between(joint, wanted[i]!, gripOf(i)));
  // Knees swing round quickly but never jump, and they ride along with the leg they belong to.
  LEG.forEach(({ first }, i) => {
    const carried = add(pet.before[first + 1]!, minus(pet.joints[first]!, wasTop[i]!));
    pet.joints[first + 1] = between(carried, wanted[first + 1]!, KNEE_GRIP);
  });
  flexTail(pet, wanted, tailFirmness);
  const { thick } = bodyOf(pet);
  pet.joints.forEach((joint, i) => { joint[1] = Math.max(joint[1], pet.floor + thick[i]!); });
}

/** Back on its feet: what is left between how it landed and how it wants to stand fades out, so nothing jumps. */
const EASE_LASTS = 0.24;

function easedJoints(pet: Pet): Vec[] {
  const wanted = posedJoints(pet);
  if (!pet.ease) return wanted;
  const { off, t } = pet.ease;
  pet.ease.t += STEP;
  if (t >= EASE_LASTS) pet.ease = null;
  return wanted.map((joint, i) => add(joint, off[i]!, 1 - during(t, 0, EASE_LASTS)));
}
