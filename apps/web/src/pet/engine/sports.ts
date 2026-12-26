/** A pet that keeps fit. */
import type { Act } from "./actions";
import { YOU, facing, puff, wayOf } from "./expressions";
import { roomOf } from "./surfaces";

/** How fast it turns head over heels, in radians a second, and how far that takes it: a ball rolls, it does not slide. */
const ROLLS = 9.5;
const ROLL_RADIUS = 8;
/** `pet.roll.wheel` that turns it that fast: the same muscle as when you scroll. */
const WHEEL = ROLLS / 3.2;
const RUNS_UP = 0.55;
/** One of these takes about 50 cm. */
const TURN = (Math.PI * 2) / ROLLS;
const ROOM_FOR_ONE = 95;
const ROOM_FOR_TWO = 145;

/** A run-up, head over heels, and up again as if nothing had happened. */
const tumble: Act = (pet, action, want, world) => {
  if (action.t === 0) {
    const [from, to] = roomOf(pet, world);
    const way = pet.x > (from + to) / 2 ? -1 : 1;
    const room = way > 0 ? to - pet.x : pet.x - from;
    if (room < ROOM_FOR_ONE) return true;
    action.tries = room > ROOM_FOR_TWO ? 2 : 1;
    pet.yawGoal = facing(way);
  }
  const ends = RUNS_UP + TURN * ((action.tries ?? 1) - 0.35);
  if (action.t < ends) {
    want.speed = ROLLS * ROLL_RADIUS;
    want.pose = "run";
    if (action.t > RUNS_UP) Object.assign(pet.roll, { wheel: WHEEL, quiet: 0 });
    return false;
  }
  if (action.t < ends + 0.7) return false;
  want.pose = "sit";
  want.look = YOU;
  want.isHappy = true;
  // Its head goes on turning for a while.
  const dizzy = Math.max(0, 1 - (action.t - ends - 0.7) / 1.4);
  want.tilt = Math.sin(action.t * 7) * 0.34 * dizzy;
  if (!action.isDone) {
    action.isDone = true;
    puff(pet, "ta-da!");
  }
  return action.t > ends + 2.6;
};

const GETS_READY = 0.8;
const PUSH_UPS = 5;
/** Seconds for each one. They get harder. */
const pushUpEnds = Array.from({ length: PUSH_UPS }, (_, i) => 0.75 + i * 0.13).reduce<number[]>((ends, takes) => [...ends, (ends.at(-1) ?? GETS_READY) + takes], []);

/** One, two, three, four … five. And flat on its belly. */
const pushUps: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.4);
  const { t } = action;
  const done = pushUpEnds.findIndex((end) => t < end);
  if (done < 0) {
    want.pose = "sleep";
    want.mouth = 0.5;
    want.eyes = 0.45;
    const rests = t - pushUpEnds.at(-1)!;
    if (rests > 1.6) Object.assign(want, { pose: "loaf", look: YOU, eyes: 1, mouth: 0 });
    return rests > 3;
  }
  want.pose = "plank";
  want.look = { x: pet.x + wayOf(pet) * 30, y: pet.floor + 6, z: pet.z + 14 };
  if (t < GETS_READY) return false;
  const begins = pushUpEnds[done - 1] ?? GETS_READY;
  const part = (t - begins) / (pushUpEnds[done]! - begins);
  want.dip = (1 - Math.cos(part * Math.PI * 2)) * 2;
  // The last ones hurt.
  if (done > 2) Object.assign(want, { eyes: 0.35, lean: Math.sin(t * 38) * 0.35 });
  if (part > 0.8 && action.next !== done) {
    action.next = done;
    puff(pet, `${done + 1}!`);
  }
  return false;
};

export const SPORTS = { tumble, pushUps };
