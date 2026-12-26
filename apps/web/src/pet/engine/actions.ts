/** What a pet does when it is just being a pet. Each action says what it wants in this step, and returns whether it is done. */
import { bodyOf } from "./animals";
import { YOU, adore, dream, facing, glance, nearPaw, puff, wayOf } from "./expressions";
import { forwardOf, homeOf } from "./frame";
import { PACE } from "./gaits";
import { headFrame } from "./headFrame";
import { natureOf } from "./nature";
import type { Action, Pet, Want } from "./pet";
import { HEAD, LEG, TAIL } from "./skeleton";
import type { World } from "./surfaces";
import { UP, add, during, nearestTurn } from "./vectors";

export type Act = (pet: Pet, action: Action, want: Want, world: World) => boolean;

/** Whether the body already points where it wants to go. Before that it only turns. */
export const isTurned = (pet: Pet): boolean => Math.abs(pet.yawGoal - pet.yaw) < 0.9;

/** As fast as it may go and still stop in time, `far` cm from where it wants to be. */
export const paceFor = (far: number, pace: number): number => Math.min(pace, Math.sqrt(2 * 230 * far) * 0.75 + 4);

const go: Act = (pet, action, want) => {
  const far = (action.x ?? pet.x) - pet.x;
  if (Math.abs(far) < 2) return Math.abs(pet.vx) < 6;
  pet.yawGoal = facing(Math.sign(far));
  if (!isTurned(pet)) return false;
  want.speed = paceFor(Math.abs(far), PACE[action.pace ?? "walk"] * natureOf(pet).brisk);
  want.pose = Math.abs(pet.vx) > 70 ? "run" : "stand";
  return action.t > 14;
};

const rest: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.62);
  want.pose = action.pose ?? "stand";
  want.eyes = action.eyes ?? 1;
  if (want.eyes === 0) {
    want.nod = -0.2;
    dream(pet, action);
    if (natureOf(pet).runsInDreams) runInDream(pet, action, want);
  } else {
    want.look = glance(pet, action);
    if (want.look === YOU) adore(action, want);
  }
  return action.t > (action.for ?? 2);
};

/** After whatever it is after, and never fast enough. It comes and goes. */
function runInDream(pet: Pet, { t }: Action, want: Want): void {
  if (t % 3.4 < 1.8) return;
  want.paws = LEG.map((_, leg) => ({ leg, quick: 0.2, to: add(homeOf(pet, leg), forwardOf(pet), Math.sin(t * 19 + leg * 1.9) * 1.1) }));
  if (t % 3.4 > 3.3) want.mouth = 0.3;
}

const stretch: Act = (_pet, action, want) => {
  want.pose = "stretch";
  want.eyes = action.t > 0.4 ? 0.12 : 1;
  want.mouth = during(action.t, 0.5, 0.9) * (1 - during(action.t, 1.2, 1.5)) * 0.8;
  return action.t > 1.7;
};

const groom: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.75);
  want.pose = "wash";
  if (action.t < 0.7) return false;
  const { ahead, up } = headFrame(pet);
  const lick = Math.sin(action.t * 9);
  want.paws = [{ leg: nearPaw(pet), to: add(add(add(pet.joints[HEAD]!, ahead, 7), up, -2.6 + lick * 1.5), UP, -bodyOf(pet).paw) }];
  want.eyes = 0.1;
  want.nod = -0.42 + lick * 0.14;
  return action.t > (action.for ?? 3);
};

/** Making biscuits: one front paw, then the other, with its eyes closed. */
const knead: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.8);
  want.pose = "knead";
  want.isHappy = want.isTreading = true;
  want.eyes = 0;
  want.nod = -0.12;
  want.tilt = Math.sin(action.t * 2.2) * 0.12;
  if (action.t < 0.6) return false;
  tread(pet, want, action.t, 8.5, 3.4);
  return action.t > (action.for ?? 4);
};

/** One front paw goes up, and then the other. */
export function tread(pet: Pet, want: Want, t: number, quick: number, high: number): void {
  const beat = Math.sin(t * quick);
  const leg = beat > 0 ? 0 : 1;
  want.paws = [{ leg, quick: 0.06, to: add(homeOf(pet, leg), UP, Math.abs(beat) * high) }];
}

/** Sees its own tail, goes round after it, and has to sit down. */
const chaseTail: Act = (pet, action, want) => {
  if (action.t < 2) {
    pet.yawGoal = pet.yaw + 1.75;
    const [x, y, z] = pet.joints[TAIL + 8]!;
    want.look = { x, y, z };
    want.eyes = 1.15;
    return false;
  }
  if (!action.isDone) {
    action.isDone = true;
    pet.yaw = nearestTurn(0, pet.yaw);
    pet.yawGoal = facing(wayOf(pet), 0.8);
  }
  want.pose = "sit";
  want.look = YOU;
  want.tilt = Math.sin(action.t * 5) * 0.3 * Math.max(0, 1 - (action.t - 2) / 1.6);
  return action.t > 3.9;
};

const meow: Act = (pet, action, want) => {
  want.look = YOU;
  want.tilt = 0.22;
  speak(pet, action, want, bodyOf(pet).voice);
  return action.t > 1.2;
};

/** Head up, mouth open, and the word comes out. Once, unless `next` is set again. */
export function speak(pet: Pet, action: Action, want: Want, word: string): void {
  const begins = action.next ?? 0;
  const t = action.t - begins;
  want.nod = 0.22 * during(t, 0.1, 0.3) * (1 - during(t, 0.7, 1));
  want.mouth = during(t, 0.15, 0.25) * (1 - during(t, 0.65, 0.85));
  if (t < 0.15 || action.isDone) return;
  action.isDone = true;
  puff(pet, word);
}

/** Says one thing after the other, `every` so many seconds. True when it has said it all, and a moment has passed. */
export function sayAll(pet: Pet, action: Action, want: Want, words: readonly string[], every: number): boolean {
  action.next ??= 0.5;
  action.tries ??= 1;
  speak(pet, action, want, words[action.tries - 1]!);
  if (action.t < action.next + every) return false;
  if (action.tries === words.length) return true;
  Object.assign(action, { next: action.t, tries: action.tries + 1, isDone: false });
  return false;
}

/** After a fall: find the feet, then shake it off. */
const land: Act = (pet, action, want) => {
  want.pose = pet.inAir ? "stand" : Math.abs(pet.vx) > 70 ? "run" : "crouch";
  // That hurt.
  if (pet.loose?.stun.left) want.eyes = 0;
  if (pet.inAir || Math.abs(pet.vx) > 30) {
    action.t = 0;
    return false;
  }
  if (action.t > 0.35) want.pose = "stand";
  if (action.t > 0.55 && action.t < 1.15) want.shake = Math.sin(action.t * 46) * 0.4;
  return action.t > 1.4;
};

const purr: Act = (pet, action, want) => {
  want.pose = "sit";
  want.eyes = 0;
  want.isHappy = true;
  want.look = YOU;
  want.nod = 0.12;
  want.tilt = Math.sin(action.t * 2.4) * 0.28;
  if (action.t > (action.next ?? 0.3)) {
    action.next = action.t + 1.8;
    puff(pet, natureOf(pet).melts);
  }
  return pet.purr < 0.1;
};

export const CALM_ACTIONS = { go, rest, stretch, groom, knead, chaseTail, meow, land, purr };
