/** The tail: one bendy rod with a mood of its own. */
import { bodyOf } from "./animals";
import type { Tail } from "./bodies";
import { forwardOf, sideOf } from "./frame";
import type { Pet } from "./pet";
import { LEGS, STEP, TAIL, TAIL_BONES } from "./skeleton";
import { UP, type Vec, add, between, minus, mix, scaled, size, unit } from "./vectors";

/** A smooth curve through three values: at the root, the middle and the tip. */
const through = ([root, middle, tip]: Vec, part: number): number => root * (1 - part) * (1 - 2 * part) + middle * 4 * part * (1 - part) + tip * part * (2 * part - 1);

/**
 * How the tail moves by itself: not at all, unless there is a reason (`wagOf` in head.ts). Then a dog wags all of it, and
 * the others twitch the tip. Whatever else moves a tail is the body it hangs on.
 */
function tailSwing({ step, wag }: Pet, { wags }: Tail, part: number): number {
  const time = step * STEP;
  if (wags) return Math.sin(time * 21 - part * 0.8) * 0.75 * wag.at * (0.55 + 0.45 * part);
  return Math.sin(time * 8 - part * 2) * 0.55 * wag.at * part ** 2;
}

export function tailJoints(pet: Pet, hips: Vec): Vec[] {
  const { tail, girth } = bodyOf(pet);
  const { tailRoot, tailMid, tailTip, wrap } = pet.pose;
  const forward = forwardOf(pet);
  const joints = [add(add(hips, forward, -3.6 * girth), UP, 1.7 * girth)];
  const lifts: Vec = [tailRoot.at, tailMid.at, tailTip.at].map((lift, i) => mix(lift, tail.shape[i]!, tail.keeps)) as Vec;
  for (let i = 1; i < TAIL_BONES; i++) {
    const part = i / (TAIL_BONES - 1);
    const lift = through(lifts, part);
    // Sitting, it lies round the paws, on the side that you see. Standing, it leans a little to that side.
    const across = pet.tailSide.at * (wrap.at * (1 - tail.keeps) + 0.3) * part;
    const back = add(scaled(forward, -Math.cos(across)), sideOf(pet), Math.sin(across));
    const still = add(scaled(back, Math.cos(lift)), UP, Math.sin(lift));
    // The swing goes from side to side. Turning `back` instead would send the tip of a raised tail round in circles.
    joints.push(add(joints[i - 1]!, unit(add(still, sideOf(pet), tailSwing(pet, tail, part))), tail.bone));
  }
  return joints;
}

/** How much the air bends a bone of the tail, for every cm/s that the body goes, and at most. */
const AIR = { drag: 0.0005, most: 0.3 } as const;

/**
 * The tail bends, and has no push of its own: every bone turns towards its wanted direction, and starts from how far the
 * bone before it is still bent. So a turn of the body runs down to the tip as a wave and dies out there. Bones that fly on
 * by themselves would each throw the next one, and the tip of a walking pet went round like a propeller.
 */
export function flexTail(pet: Pet, wanted: readonly Vec[], firm: (bone: number) => number): void {
  const { joints, before } = pet;
  const { bone } = bodyOf(pet).tail;
  const moved = minus(joints[TAIL]!, before[TAIL]!);
  const air = scaled(unit(moved), -Math.min(AIR.most, (size(moved) / STEP) * AIR.drag));
  let bent: Vec = [0, 0, 0];
  for (let i = TAIL + 1; i < LEGS; i++) {
    const rest = unit(minus(wanted[i]!, wanted[i - 1]!));
    const was = unit(minus(before[i]!, before[i - 1]!));
    const goal = unit(add(add(rest, bent, 0.94), air));
    const way = unit(between(was, goal, firm(i - TAIL)));
    joints[i] = add(joints[i - 1]!, way, bone);
    bent = minus(way, rest);
  }
}

export const tailFirmness = (bone: number): number => mix(0.3, 0.07, Math.sqrt(bone / (TAIL_BONES - 1)));
