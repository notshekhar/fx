/** A butterfly that comes by. The pet wants it, never gets it, and in the end it gets the pet. */
import type { Act } from "./actions";
import { bodyOf } from "./animals";
import { facing, wayOf } from "./expressions";
import { headFrame } from "./headFrame";
import { type Pet, type Plan, chance } from "./pet";
import { HEAD, STEP } from "./skeleton";
import { roomOf } from "./surfaces";
import { type Vec, add, clamp } from "./vectors";

export interface Butterfly {
  at: Vec;
  speed: Vec;
  t: number;
  /** Seconds since it lost interest. */
  leaving: number;
  /** Comes from here and goes there: 1 is the right. */
  readonly way: 1 | -1;
  /** 0 to 1: which colour it has. */
  readonly hue: number;
}

/** So long it takes to be gone. */
export const LEAVES_FOR = 1.6;
/** So often the pet jumps for it before it gives up. */
const TRIES = 2;

function newButterfly(pet: Pet): Butterfly {
  const way = chance(pet) < 0.5 ? 1 : -1;
  return { at: [pet.x + way * 44, pet.floor + 46, pet.z + 6], speed: [0, 0, 0], t: 0, leaving: 0, way, hue: chance(pet) };
}

export const isOnNose = (pet: Pet): boolean => pet.plan[0]?.do === "holdStill";

function noseOf(pet: Pet): Vec {
  const { skull, snout } = bodyOf(pet);
  const { ahead, up } = headFrame(pet);
  return add(add(pet.joints[HEAD]!, ahead, Math.max(skull, snout.to[0] + snout.narrow) + 0.3), up, snout.to[1] + snout.narrow + 0.8);
}

function goalOf(pet: Pet, { t, leaving, way }: Butterfly): Vec {
  if (leaving) return [pet.x + way * 48, pet.floor + 62, pet.z + 6];
  if (isOnNose(pet)) return noseOf(pet);
  // It is always just a little higher than the pet can jump.
  const dodges = pet.inAir ? 17 : 0;
  return [pet.x + Math.sin(t * 0.9) * 25, pet.floor + 29 + dodges + Math.sin(t * 2.3) * 6, pet.z + 6];
}

export function moveButterfly(pet: Pet): void {
  const { butterfly } = pet;
  if (!butterfly) return;
  butterfly.t += STEP;
  if (!pet.plan.some((action) => action.do === "hunt" || action.do === "holdStill")) butterfly.leaving += STEP;
  if (butterfly.leaving > LEAVES_FOR) {
    pet.butterfly = null;
    return;
  }
  const goal = goalOf(pet, butterfly);
  const quick = isOnNose(pet) ? 9 : 4;
  butterfly.speed = add(butterfly.speed, butterfly.speed.map((v, k) => (goal[k]! - butterfly.at[k]!) * quick ** 2 - v * 2 * quick) as Vec, STEP);
  butterfly.at = add(butterfly.at, butterfly.speed, STEP);
}

/** Watches it, crouches, wiggles, and jumps. When that did not help, it sits still, and see who comes. */
const hunt: Act = (pet, action, want, world) => {
  pet.butterfly ??= newButterfly(pet);
  const [x, y, z] = pet.butterfly.at;
  const tries = action.tries ?? 0;
  const watches = tries ? 0.6 : 2.4;
  want.look = { x, y, z };
  want.eyes = 1.15;
  if (action.t < watches) {
    if (Math.abs(x - pet.x) > 10) pet.yawGoal = facing(Math.sign(x - pet.x), 0.6);
    want.pose = tries ? "stand" : "sit";
    return false;
  }
  want.pose = "crouch";
  want.wiggle = Math.sin(action.t * 21) * 2.4;
  if (action.t < watches + 0.8) return false;
  const next: Plan[] = tries < TRIES
    ? [{ do: "jump", x: clamp(x, ...roomOf(pet, world)), high: 22 }, { do: "hunt", tries: tries + 1 }]
    : [{ do: "holdStill" }, { do: "sneeze" }];
  pet.plan.splice(1, 0, ...next.map((plan) => ({ ...plan, t: 0 })));
  return true;
};

/** It is on my nose. Do not move. */
const holdStill: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.9);
  want.pose = "sit";
  want.eyes = 1.22;
  want.nod = 0.05;
  if (pet.butterfly && action.t < 1) {
    const [x, y, z] = pet.butterfly.at;
    want.look = { x, y, z };
  }
  return action.t > 3.6;
};

export const HUNTS = { hunt, holdStill };
