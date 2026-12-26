/**
 * A body that hits a wall is no ball. What touches it first stops there, and the rest piles up behind it. For a moment the
 * muscles do not pull: it hangs on the wall, crumpled, and slides down. Then it finds itself again, in time to land.
 */
import type { Loose } from "./pet";
import { HEAD, STEP } from "./skeleton";
import type { World } from "./surfaces";
import { type Vec, clamp, mix } from "./vectors";

/** How much of its speed a part of the body has left when it comes off a wall. Flesh and fur take the rest. */
const SPRINGS_BACK = 0.05;
/** How much of its speed along the wall it loses to rubbing, in one step. */
const RUBS = 0.03;
/** A wall pushes a joint out no further than this in one step, in cm. */
const PUSH_OUT = 3.2;

/** So far, in cm, the face comes out in front of its skull, and the outline round everything else. */
const FACE = 4.5;
const RIM = 1.2;

/** How near to a wall the middle of a joint can come. */
export const reachOf = (thick: readonly number[], joint: number): number => thick[joint]! + (joint === HEAD ? FACE : RIM);

/** How fast, in cm a second, and the way off what was hit. */
export interface Hit {
  readonly speed: number;
  readonly off: Vec;
}

export const harder = (one: Hit | null, two: Hit | null): Hit | null => (one && two ? (two.speed > one.speed ? two : one) : one ?? two);

/** Stops a joint at the walls and the ceiling. `speed` is in cm a step. */
export function stopAtWalls(joint: Vec, speed: Vec, { left, right, top, depth }: World, thick: number): Hit | null {
  const ends = [[left + thick, right - thick], [-Infinity, top], depth ? [0, depth] : [-Infinity, Infinity]] as const;
  let hit: Hit | null = null;
  ends.forEach(([least, most], axis) => {
    const out = clamp(joint[axis]!, least, most) - joint[axis]!;
    if (!out) return;
    joint[axis]! += clamp(out, -PUSH_OUT, PUSH_OUT);
    const came = -Math.sign(out) * speed[axis]!;
    for (const other of [0, 1, 2] as const) if (other !== axis) speed[other] *= 1 - RUBS;
    if (came <= 0) return;
    speed[axis]! *= -SPRINGS_BACK;
    const off: Vec = [0, 0, 0];
    off[axis] = Math.sign(out);
    hit = harder(hit, { speed: came / STEP, off });
  });
  return hit;
}

/** Slower than this, in cm a second, a wall is only touched. This fast, it is hit as hard as can be. */
const STUNS_FROM = 130;
const STUNS_MOST = 600;
/** Seconds without muscles after the softest and the hardest hit. */
const STUNNED = { least: 0.16, most: 0.6 } as const;

/** `spare`: the seconds it can lie there and still turn round before it lands. */
export function stun(loose: Loose, { speed, off }: Hit, spare: number): void {
  if (loose.stun.left || speed < STUNS_FROM) return;
  const wanted = mix(STUNNED.least, STUNNED.most, clamp((speed - STUNS_FROM) / (STUNS_MOST - STUNS_FROM), 0, 1));
  loose.stun = { left: clamp(spare, STUNNED.least, wanted), off };
}

/** It comes off the wall no faster than this, in cm a second. */
export const SAGS_OFF = 22;

/** What is left of its muscles while it is stunned, and the seconds in which they come back. */
const LIMP = 0.1;
const COMES_ROUND = 0.14;

export const strengthOf = ({ stun: { left } }: Loose): number => mix(1, LIMP, clamp(left / COMES_ROUND, 0, 1));
