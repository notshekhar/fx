/** What makes a pet fun to watch: things it does on the spot, for no reason at all. */
import { type Act, isTurned, speak } from "./actions";
import { bodyOf } from "./animals";
import { YOU, facing, nearPaw, puff, wavingPaw, wayOf } from "./expressions";
import { forwardOf, homeOf, sideOf } from "./frame";
import type { Pet } from "./pet";
import { HIP, LEG } from "./skeleton";
import { roomOf } from "./surfaces";
import { UP, type Vec, add, during } from "./vectors";

/** Behind the ear, with a hind leg that is almost too fast to see. It sits towards you, or its own body would hide the leg. */
const scratch: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.95);
  want.pose = "scratch";
  if (action.t < 0.6) return false;
  const leg = nearPaw(pet) + 2;
  const { side } = LEG[leg]!;
  const rubs = Math.sin(action.t * 32) * 1.7;
  // From the hips, because it cannot reach further: the head comes down to the foot.
  const lifted = add(add(add(pet.joints[HIP]!, sideOf(pet), side * 8.5), forwardOf(pet), 5 + rubs), UP, 6.5 + rubs);
  want.paws = [{ leg, quick: 0.2, to: add(lifted, UP, -bodyOf(pet).paw) }];
  want.eyes = 0.08;
  want.tilt = side * -0.5;
  want.nod = -0.12 + Math.sin(action.t * 32) * 0.03;
  return action.t > (action.for ?? 2.8);
};

const SNEEZES_AT = 1;

/** It comes, and comes, and then it is out. Nobody is more surprised than the pet. */
const sneeze: Act = (pet, action, want) => {
  const { t } = action;
  if (t < SNEEZES_AT) {
    const comes = during(t, 0.1, 0.9);
    Object.assign(want, { nod: comes * 0.45, eyes: 1 - comes * 0.9, mouth: comes * 0.35 });
    return false;
  }
  if (!action.isDone) {
    action.isDone = true;
    puff(pet, "achoo!");
    pet.hip.vy += 70;
    pet.fluff.at = 1.3;
  }
  if (t < SNEEZES_AT + 0.25) Object.assign(want, { nod: -0.6, eyes: 0, mouth: 0.8 });
  else Object.assign(want, { look: YOU, eyes: 1.2, shake: t < SNEEZES_AT + 0.8 ? Math.sin(t * 44) * 0.3 : 0 });
  return t > SNEEZES_AT + 1.6;
};

/** There must be something down there. There never is. */
const dig: Act = (pet, action, want) => {
  const digs = action.for ?? 3;
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.5);
  if (action.t > digs) {
    want.look = action.t < digs + 0.9 ? { x: pet.x + wayOf(pet) * 12, y: pet.floor, z: pet.z + 24 } : YOU;
    want.tilt = 0.36;
    return action.t > digs + 2;
  }
  want.pose = "dig";
  want.nod = -0.42;
  if (action.t < 0.5) return false;
  const paws = [0, 1].map((leg) => {
    const beat = action.t * 17 + leg * Math.PI;
    return { leg, quick: 0.22, to: add(add(homeOf(pet, leg), forwardOf(pet), 1 + Math.cos(beat) * 2.6), UP, Math.max(0, Math.sin(beat)) * 2.8) };
  });
  want.paws = paws;
  if (action.t > (action.next ?? 0.6)) {
    action.next = action.t + 0.13;
    throwDust(pet, homeOf(pet, 0));
  }
  return false;
};

const throwDust = (pet: Pet, [x, y, z]: Vec): void => { pet.puffs.push({ says: "dust", x, y, z, t: 1.1, way: -wayOf(pet) }); };

/** Lets itself fall over, and shows you its belly. */
const rollOver: Act = (pet, action, want) => {
  const lies = action.for ?? 4.5;
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.45);
  want.pose = "loaf";
  want.look = YOU;
  if (action.t < 0.5 || action.t > lies) return action.t > lies + 0.9;
  want.flop = 1;
  want.tilt = wayOf(pet) * 1.05;
  want.isHappy = true;
  // Closed for the best parts of it.
  want.eyes = action.t % 2.4 > 1.1 ? 0 : 1;
  return false;
};

/** Lies down at the end of what it is on, and puts a paw out over the edge. */
const peek: Act = (pet, action, want, world) => {
  const [from, to] = roomOf(pet, world);
  const way = pet.x > (from + to) / 2 ? 1 : -1;
  if (action.t === 0) pet.yawGoal = facing(way, 0.35);
  want.pose = "crouch";
  const edge = pet.x + way * 14;
  want.look = action.t < 3.4 ? { x: edge + way * 10, y: pet.floor - 45, z: pet.z + 12 } : YOU;
  if (action.t > 0.9 && action.t < 3.2) {
    want.paws = [{ leg: nearPaw(pet), to: [edge + way * 2, pet.floor - 3 + Math.sin(action.t * 5) * 2.2, pet.z + 2] }];
  }
  return action.t > 4.2;
};

/** Sits down, and says it with a paw. */
const hello: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 1.05);
  want.pose = "sit";
  want.look = YOU;
  want.isHappy = true;
  if (action.t < 0.6) return false;
  want.tilt = 0.24;
  want.paws = [{ leg: nearPaw(pet), quick: 0.05, to: wavingPaw(pet, nearPaw(pet), action.t) }];
  speak(pet, action, want, "hi!");
  return action.t > 2.6;
};

/** In cm a second. */
const SNIFFS_ALONG = 17;

/** Somebody has been here. Nose to the floor, it goes after them. */
const sniff: Act = (pet, action, want) => {
  const far = (action.x ?? pet.x) - pet.x;
  if (action.t === 0) pet.yawGoal = facing(Math.sign(far) || 1);
  if (Math.abs(far) < 3 || action.t > 9) {
    // Lost it. Did you see where they went?
    action.hitAt ??= action.t;
    want.look = YOU;
    want.tilt = 0.34;
    return action.t > action.hitAt + 1.5;
  }
  want.pose = "sniff";
  want.eyes = 0.7;
  want.nod = -0.38 + Math.sin(action.t * 24) * 0.05;
  // Here it is strongest: it stops for a moment.
  if (action.t > 0.5 && action.t % 2.2 < 1.5 && isTurned(pet)) want.speed = SNIFFS_ALONG;
  return false;
};

export const TRICKS = { scratch, sneeze, dig, rollOver, peek, hello, sniff };
