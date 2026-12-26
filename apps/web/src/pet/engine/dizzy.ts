/** Shaken too hard: it spins, falls over and has to come round. */
import { sideOf } from "./frame";
import { goLoose, kickOff } from "./loose";
import type { Pet } from "./pet";
import { STEP } from "./skeleton";
import { add } from "./vectors";

const SPIN_FOR = 0.6;

const DOWN_FOR = 2;

export function getDizzy(pet: Pet): void {
  if (pet.spell || pet.limp > 0) return;
  pet.spell = { t: 0 };
  pet.carry = null;
  pet.hasWool = false;
  pet.taps = [];
  pet.purr = 0;
}

export function moveDizzy(pet: Pet): void {
  if (pet.spell) {
    pet.spell.t += STEP;
    pet.turn = 24;
    pet.vx *= 0.97;
    pet.vz *= 0.97;
    if (pet.spell.t < SPIN_FOR) return;
    pet.spell = null;
    pet.limp = DOWN_FOR;
    goLoose(pet, "fall");
    // The muscles let go in the middle of a turn: the higher joints fall over sideways.
    const side = sideOf(pet);
    pet.before = pet.before.map((joint, i) => add(joint, side, -(pet.joints[i]![1] - pet.floor) * 0.03));
    return;
  }
  pet.limp = Math.max(0, pet.limp - STEP);
  if (pet.limp) return;
  // It comes round with a start, and jumps back on its feet.
  if (pet.loose) pet.yawGoal = Math.atan2(pet.loose.turned[0][2], pet.loose.turned[0][0]);
  pet.point.turns = [];
  kickOff(pet);
}
