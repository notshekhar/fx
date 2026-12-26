/** What your pointer does to a pet that follows it: it runs along, taps where you click, and feels a shake. */
import type { Act } from "./actions";
import { bodyOf } from "./animals";
import { getDizzy } from "./dizzy";
import { YOU, adore, dream, glance } from "./expressions";
import { sideOf } from "./frame";
import type { PoseName } from "./gaits";
import { type Action, type Pet, type Spot, type Want, chase } from "./pet";
import { LEG, STEP } from "./skeleton";
import { woolSize } from "./thread";
import { add, clamp } from "./vectors";
import { knockWool } from "./wool";
/** How long the pointer rests, in seconds, before the pet that follows it turns to you, sits, lies down and sleeps. In between it amuses itself (ideas.ts). */
const SETTLE_AFTER = 0.3;

const SIT_AFTER = 1.8;

const LIE_AFTER = 170;

export const SLEEP_AFTER = 180;

/** The pointer's rest only counts once the pet has caught up with it: until then it keeps running. */
function waitUntilThere(pet: Pet): void {
  const { x, z, point } = pet;
  const { reach } = bodyOf(pet);
  const isSettling = point.still > SETTLE_AFTER;
  const near = isSettling ? reach * 2.5 : reach + 3;
  if (Math.hypot(point.x - x, point.z - z) > near) point.still = 0;
}

/** A click: the paw goes up, then down on the pointer. Both buttons' worth of paws for a middle click. */
const TAP_HITS = 0.13;

const TAP_LASTS = 0.3;

function tapFloor(pet: Pet, tap: Pet["taps"][number], want: Want): void {
  const { point } = pet;
  // The click itself is long done. The pet comes running, and pats the place when it is there.
  if (!tap.t && Math.hypot(point.x - pet.x, point.z - pet.z) > bodyOf(pet).reach + 4) {
    want.tow = point;
    want.look = { x: point.x, y: 0, z: point.z };
    want.pose = runningPose(pet);
    return;
  }
  tap.t += STEP;
  // It may have been asleep: it gets up, but stays where it is.
  point.still = SETTLE_AFTER + STEP;
  want.settle = point;
  want.look = { x: point.x, y: 0, z: point.z };
  want.pose = tap.t < TAP_HITS * 0.6 ? "stand" : "crouch";
  const height = tap.t < TAP_HITS * 0.6 ? 8 : 0;
  want.paws = tap.legs.map((leg) => ({ leg, quick: 0.16, to: add([point.x, pet.floor + height, point.z], sideOf(pet), tap.legs.length > 1 ? LEG[leg]!.side * 1.8 : 0) }));
  if (tap.t > TAP_HITS && !tap.isDown) {
    tap.isDown = true;
    pet.puffs.push({ says: "hit", x: point.x, y: pet.floor, z: point.z, t: 1.2, way: 0 });
    knockWool(pet);
  }
  if (tap.t > TAP_LASTS) pet.taps.shift();
}

/** What you drag is with your mouse at once. The pet runs after it and puts both front paws on it. */
function carryAlong(pet: Pet, carry: NonNullable<Pet["carry"]>, want: Want): void {
  const { point, wool } = pet;
  const height = woolSize(wool) * 1.25;
  point.still = 0;
  want.look = { x: wool.x, y: height, z: wool.z };
  want.tow = { x: wool.x, z: wool.z };
  carry.isCaught = Math.hypot(wool.x - pet.x, wool.z - pet.z) < bodyOf(pet).reach + (carry.isCaught ? 5 : 2);
  if (!carry.isCaught) {
    want.pose = runningPose(pet);
    return;
  }
  want.pose = "carry";
  want.paws = [0, 1].map((leg) => ({ leg, quick: 0.2, to: add([wool.x, pet.floor + height, wool.z], sideOf(pet), LEG[leg]!.side * 1.7) }));
}

/** Goes where the pointer goes, paw first. When the pointer rests, so does the pet. */
export const followPointer: Act = (pet, action, want, world) => {
  const { point, carry, taps: [tap] } = pet;
  if (!world.depth) return true;
  if (carry) carryAlong(pet, carry, want);
  else if (tap) tapFloor(pet, tap, want);
  else {
    waitUntilThere(pet);
    if (point.still < SIT_AFTER) runAfter(pet, want);
    else settleDown(pet, action, want);
  }
  return false;
};

function runAfter(pet: Pet, want: Want): void {
  const { point } = pet;
  if (point.still > SETTLE_AFTER) want.settle = point;
  else want.tow = point;
  want.look = { x: point.x, y: 3, z: point.z };
  want.pose = runningPose(pet);
}

function settleDown(pet: Pet, action: Action, want: Want): void {
  const { still } = pet.point;
  want.pose = still < LIE_AFTER ? "sit" : still < SLEEP_AFTER ? "loaf" : "sleep";
  if (still < SLEEP_AFTER) {
    want.look = glance(pet, action);
    if (want.look === YOU) adore(action, want);
    return;
  }
  want.eyes = 0;
  want.nod = -0.2;
  dream(pet, action);
}

const runningPose = (pet: Pet): PoseName => (Math.hypot(pet.vx, pet.vz) > 70 ? "run" : "stand");

/** Turning back this often, within this many seconds, is a shake. */
const SHAKE_TURNS = 5;

const SHAKE_WITHIN = 0.95;

/** Faster than this, in cm a second, a shake is no longer nice. */
const TOO_HARD = 620;

export function readPointer(pet: Pet): void {
  const { point } = pet;
  const moved = point.x - point.wasX;
  point.still = Math.abs(moved) > 0.02 || point.hasMoved ? 0 : point.still + STEP;
  point.hasMoved = false;
  point.wasX = point.x;
  if (Math.abs(moved) < 0.02) return;
  const way = Math.sign(moved);
  if (point.way && way !== point.way) {
    if (point.far > 6) point.turns.push({ step: pet.step, far: point.far });
    point.far = 0;
  }
  point.way = way;
  point.far += Math.abs(moved);
  point.turns = point.turns.filter(({ step }) => (pet.step - step) * STEP < SHAKE_WITHIN);
  if (point.turns.length >= SHAKE_TURNS && !pet.carry) feelShake(pet);
}

function feelShake(pet: Pet): void {
  const { turns } = pet.point;
  const seconds = (turns.at(-1)!.step - turns[0]!.step) * STEP;
  const speed = turns.slice(1).reduce((sum, { far }) => sum + far, 0) / seconds;
  if (speed > TOO_HARD) getDizzy(pet);
  else pet.purr = Math.max(pet.purr, 1);
  pet.point.turns = turns.slice(-2);
}

/** Scrolling rolls it up into a ball that turns with the wheel. It only opens the right way up. */
export function rollUp(pet: Pet): void {
  const { roll, curl } = pet;
  roll.quiet += STEP;
  const isRolling = roll.quiet < 0.25;
  roll.v += (clamp(roll.wheel * 3.2, -22, 22) - roll.v) * 9 * STEP;
  roll.wheel *= 1 - 7 * STEP;
  if (isRolling || curl.at > 0.5) {
    const turn = Math.PI * 2;
    const slow = isRolling ? roll.v : (Math.sign(roll.v) || 1) * Math.max(7, Math.abs(roll.v));
    const next = roll.at + slow * STEP;
    const isUpright = !isRolling && Math.floor(next / turn) !== Math.floor(roll.at / turn);
    roll.at = isUpright ? 0 : next;
    if (isUpright) roll.isOpening = true;
  }
  if (isRolling) roll.isOpening = false;
  chase(curl, isRolling || (curl.at > 0.5 && !roll.isOpening) ? 1 : 0, 24);
  if (curl.at < 0.02) roll.at = 0;
}

export function movePoint(pet: Pet, { x, z }: Spot): void {
  const { point } = pet;
  point.hasMoved = Math.hypot(x - point.x, z - point.z) > 0.02;
  Object.assign(point, { x, z });
}
