/** Soap bubbles that rise in front of the pet. It has to pop them, every one it can get at. */
import type { Act } from "./actions";
import { bodyOf } from "./animals";
import { YOU, facing, nearPaw, wayOf } from "./expressions";
import { type Pet, pickBetween } from "./pet";
import { CHEST, LEG, STEP } from "./skeleton";
import { pawAt } from "./upright";
import { UP, type Vec, add, minus, size } from "./vectors";

export interface Bubble {
  at: Vec;
  t: number;
  readonly radius: number;
  /** Where in its swaying it began. */
  readonly sways: number;
  /** Seconds since it burst, or null while it is whole. */
  popped: number | null;
}

/** What is left of one is gone this long after it burst. */
export const BURSTS_FOR = 0.3;
/** Nobody popped it: it bursts by itself. */
const LASTS = 4.5;
/** In cm a second. */
const RISES = 10;
const BLOWS = 8;
/** From the chest, in cm: what a paw gets at while the pet sits. */
const WITHIN_REACH = 14;
/** One paw is up and waits: ahead of the chest, up, and out. */
const READY: Vec = [6.5, 1.5, 2.6];
/** It lets them rise this far first, in cm. Half the fun is waiting. */
const SWIPES_FROM = 10;

function newBubble(pet: Pet): Bubble {
  const at: Vec = [pet.x + wayOf(pet) * pickBetween(pet, 13, 19), pet.floor + 3, pet.z + pickBetween(pet, 2, 7)];
  return { at, t: 0, radius: pickBetween(pet, 1.7, 3), sways: pickBetween(pet, 0, 6), popped: null };
}

export function moveBubbles(pet: Pet): void {
  for (const bubble of pet.bubbles) {
    bubble.t += STEP;
    if (bubble.popped !== null) bubble.popped += STEP;
    else if (bubble.t > LASTS) bubble.popped = 0;
    else bubble.at = add(bubble.at, [Math.sin(bubble.t * 1.9 + bubble.sways) * 4, RISES, 0], STEP);
  }
  if (pet.bubbles.length) pet.bubbles = pet.bubbles.filter(({ popped }) => popped === null || popped < BURSTS_FOR);
}

const isInReach = (pet: Pet, { at, popped }: Bubble): boolean => popped === null && at[1] > pet.floor + SWIPES_FROM && size(minus(at, pet.joints[CHEST]!)) < WITHIN_REACH;

export const bubbles: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.5);
  want.pose = "sit";
  want.eyes = 1.15;
  const blown = action.tries ?? 0;
  if (blown < BLOWS && action.t > (action.next ?? 0.4)) {
    action.next = action.t + pickBetween(pet, 0.55, 1.1);
    action.tries = blown + 1;
    pet.bubbles.push(newBubble(pet));
  }
  const whole = pet.bubbles.filter(({ popped }) => popped === null);
  const near = whole.find((bubble) => isInReach(pet, bubble));
  const [x, y, z] = (near ?? whole[0])?.at ?? [];
  want.look = x === undefined ? YOU : { x, y: y!, z: z! };
  if (near) popIt(pet, near, want);
  else if (whole.length) want.paws = [{ leg: nearPaw(pet), quick: 0.04, to: pawAt(pet, nearPaw(pet), READY) }];
  return blown >= BLOWS && !whole.length;
};

function popIt(pet: Pet, bubble: Bubble, want: Parameters<Act>[2]): void {
  const leg = nearPaw(pet);
  const { paw } = bodyOf(pet);
  want.paws = [{ leg, quick: 0.055, to: add(bubble.at, UP, -paw) }];
  if (size(minus(pet.joints[LEG[leg]!.first + 3]!, bubble.at)) < bubble.radius + paw) bubble.popped = 0;
}
