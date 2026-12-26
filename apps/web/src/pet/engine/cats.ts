/** What only cats do: scared by nothing, glad to see you, offended by you. */
import { type Act, sayAll } from "./actions";
import { YOU, facing, puff, wayOf } from "./expressions";
import { during } from "./vectors";

/** Sideways, on stiff legs, away from whatever it was: when each hop leaves the floor, in seconds. */
const SPOOK_HOPS = [0.35, 0.75, 1.15];
const HOPS_UP = 88;
const HOPS_BACK = 34;

/** Something was there. Its back goes up, its tail is a bottle brush, and it hops away without turning round. */
const spook: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.12);
  if (t > 2.4) {
    // And there was nothing. Did anybody see that?
    want.look = YOU;
    want.eyes = 1.2;
    return t > 3.6;
  }
  want.pose = "arch";
  want.ears = 1;
  want.eyes = 1.25;
  want.look = { x: pet.x + wayOf(pet) * 50, y: pet.floor + 4, z: pet.z + 12 };
  want.mouth = 0.6 * during(t, 0.2, 0.3) * (1 - during(t, 1.7, 2));
  pet.fluff.at = 1.9;
  if (t > SPOOK_HOPS[0]! && t < 1.6) want.speed = -HOPS_BACK;
  const hop = action.tries ?? 0;
  if (t < (SPOOK_HOPS[hop] ?? Infinity)) return false;
  action.tries = hop + 1;
  pet.hip.vy += HOPS_UP;
  pet.chest.vy += HOPS_UP;
  if (hop === 0) puff(pet, "hsss!");
  return false;
};

/** There is a bird up there, and glass in between. Its jaw trembles, and out comes a very small noise. */
const chatter: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.6);
  want.pose = t < 0.5 ? "stand" : "crouch";
  want.eyes = 1.2;
  want.look = { x: pet.x + wayOf(pet) * (45 + Math.sin(t * 1.3) * 22), y: pet.floor + 62, z: pet.z + 25 };
  if (t < 1) return false;
  if (t > 5) return t > 5.4;
  // In bursts, with a breath in between.
  if (t % 1.3 < 0.85) want.mouth = 0.3 + Math.sin(t * 60) * 0.22;
  if (t > (action.next ?? 1)) {
    action.next = t + 1.3;
    puff(pet, "ek-ek-ek");
  }
  return false;
};

/** Cheek against the glass between you, one side and then the other. You are its human now. */
const rub: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 1.3);
  want.look = YOU;
  if (t < 0.6) return false;
  if (t > 4.4) return t > 5;
  const side = Math.sin((t - 0.6) * 2.9);
  Object.assign(want, { eyes: 0, isHappy: true, tilt: side * 0.62, nod: -0.16 - Math.abs(side) * 0.16, lean: side * 1.9, wiggle: -side * 0.8 });
  if (t > (action.next ?? 1)) {
    action.next = t + 1.7;
    puff(pet, "prrr");
  }
  return false;
};

/** It has a lot to tell, and it gets louder. */
const gossip: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 1);
  want.pose = "sit";
  want.look = YOU;
  want.eyes = 1.1;
  want.tilt = Math.sin(action.t * 2.1) * 0.24;
  return sayAll(pet, action, want, ["mrow?", "meow meow", "mrrrow", "MEEEOW!"], 1.25);
};

/** Down on one knee, eyes closed, and up again with dignity. */
const bow: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.85);
  want.look = YOU;
  if (t < 0.6 || t > 2.6) {
    want.pose = "sit";
    if (t > 3) want.eyes = t < 3.5 ? 0.1 : 1;
    return t > 4.2;
  }
  want.pose = "stretch";
  want.eyes = 0;
  want.nod = -0.62 * during(t, 0.7, 1.2) * (1 - during(t, 2.1, 2.5));
  if (!action.isDone && t > 1.2) {
    action.isDone = true;
    puff(pet, "good day");
  }
  return false;
};

/** Sits down with its back to you. And looks over its shoulder, to see whether you are sorry yet. */
const sulk: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), -0.75);
  want.pose = "sit";
  want.ears = 0.35;
  if (t > 5.6) {
    pet.yawGoal = facing(wayOf(pet), 0.5);
    return t > 6.4;
  }
  const isChecking = (t > 1.4 && t < 2.7) || (t > 3.8 && t < 5.2);
  want.look = isChecking ? YOU : { x: pet.x + wayOf(pet) * 40, y: pet.floor + 34, z: pet.z - 60 };
  want.eyes = isChecking ? 0.55 : 0;
  want.nod = isChecking ? 0 : 0.2;
  if (action.isDone || t < 2.8) return false;
  action.isDone = true;
  puff(pet, "hmph");
  return false;
};

/** Wide open, eyes shut, and nearly tips over. */
const yawn: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.8);
  want.pose = "sit";
  const opens = during(t, 0.5, 1.1) * (1 - during(t, 1.9, 2.3));
  Object.assign(want, { mouth: opens, nod: opens * 0.42, eyes: 1 - opens, ears: opens * 0.5, tilt: opens * 0.12 });
  if (t > 2.5) want.eyes = t < 3 ? 0.3 : 0.75;
  return t > 3.4;
};

export const CAT_TRICKS = { spook, chatter, rub, gossip, bow, sulk, yawn };
