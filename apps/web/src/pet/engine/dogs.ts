/** What only dogs do. All of it is meant for you. */
import { type Act, sayAll } from "./actions";
import { YOU, facing, puff, wayOf } from "./expressions";
import type { Pet } from "./pet";
import { during } from "./vectors";

/** Pushes itself off the floor with all four legs, as fast as this in cm a second. */
function bounce(pet: Pet, up: number): void {
  pet.hip.vy += up;
  pet.chest.vy += up;
}

/** Elbows on the floor, behind in the air: play with me. Twice it cannot wait for the answer. */
const playBow: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.6);
  want.look = YOU;
  want.isHappy = true;
  want.eyes = 1.15;
  const isUp = t % 1.7 > 1.3;
  want.pose = isUp ? "stand" : "bow";
  want.wiggle = Math.sin(t * 15) * (isUp ? 0.5 : 1.7);
  if (isUp && action.next !== Math.floor(t / 1.7)) {
    action.next = Math.floor(t / 1.7);
    bounce(pet, 95);
    puff(pet, "woof!");
  }
  return t > 4.6;
};

/** You said something. It nearly understood it. */
const wonder: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 1.05);
  want.pose = "sit";
  want.look = YOU;
  want.eyes = 1.18;
  want.tilt = [0, 0.52, -0.52, 0.52, 0][Math.min(4, Math.floor(t / 0.95))]!;
  if (!action.isDone && t > 2) {
    action.isDone = true;
    puff(pet, "?");
  }
  return t > 4.4;
};

/** Flat on its belly with its hind legs out behind it, like a frog. */
const sploot: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.3);
  if (t > 6) return t > 6.6;
  want.pose = t < 0.5 ? "stretch" : "sploot";
  want.isHappy = true;
  want.look = YOU;
  want.eyes = t % 3 > 2 ? 0 : 0.8;
  want.tilt = Math.sin(t * 1.2) * 0.14;
  if (!action.isDone && t > 1) {
    action.isDone = true;
    puff(pet, "pfff");
  }
  return false;
};

/** Turns round, looks at you over its shoulder, and shakes what it has. */
const shimmy: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), -0.6);
  want.look = YOU;
  want.isHappy = true;
  if (t > 3.8) {
    pet.yawGoal = facing(wayOf(pet), 0.5);
    return t > 4.8;
  }
  if (t < 0.7) return false;
  want.pose = "carry";
  want.wiggle = Math.sin(t * 13) * 3.8;
  if (t > (action.next ?? 0.8)) {
    action.next = t + 1.1;
    puff(pet, "♪");
  }
  return false;
};

/** Whatever it is, it is not coming in here. Every bark lifts it off the floor. */
const guard: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.35);
  const barks = action.tries ?? 1;
  if (t > 4.6) {
    // Well done, that dog.
    Object.assign(want, { pose: "sit", look: YOU, isHappy: true });
    return t > 6.2;
  }
  want.look = { x: pet.x + wayOf(pet) * 70, y: pet.floor + 26, z: pet.z + 14 };
  want.eyes = 1.15;
  const isSaid = sayAll(pet, action, want, ["woof!", "WOOF!", "woof woof!", "WOOF!"], 0.95);
  if (!isSaid && action.isDone && action.landedAt !== barks) {
    action.landedAt = barks;
    bounce(pet, 74);
  }
  return false;
};

/** A walk? A bath? No. It lies down, and from now on it weighs a ton. */
const refuse: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.45);
  if (t < 0.7) {
    want.look = YOU;
    want.shake = Math.sin(t * 20) * 0.4;
    return false;
  }
  want.pose = "sleep";
  want.ears = 0.6;
  // Only its eyes go to you, and away again.
  want.look = t % 2.4 < 1.5 ? YOU : { x: pet.x + wayOf(pet) * 50, y: pet.floor + 4, z: pet.z + 8 };
  want.eyes = 0.5;
  if (!action.isDone && t > 1.3) {
    action.isDone = true;
    puff(pet, "no.");
  }
  return t > 6;
};

/** Nobody has touched it. That is not the point. */
const scream: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.8);
  const loud = during(t, 0.6, 0.75) * (1 - during(t, 2.3, 2.5));
  want.look = YOU;
  want.pose = t < 0.6 ? "crouch" : t < 2.5 ? "stand" : "sit";
  Object.assign(want, { mouth: loud, nod: loud * 0.4, eyes: loud > 0.1 ? 0 : 1.05, ears: loud, shake: loud * Math.sin(t * 50) * 0.12 });
  if (t > (action.next ?? 0.65) && t < 2.2) {
    puff(pet, action.next === undefined ? "aaaAAA" : "AAAAAA!");
    action.next = t + 0.8;
  }
  // As if nothing had happened.
  if (t > 3) want.tilt = 0.2;
  return t > 4.2;
};

export const DOG_TRICKS = { playBow, wonder, sploot, shimmy, guard, refuse, scream };
