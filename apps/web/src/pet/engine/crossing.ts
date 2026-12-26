/** From the lines a pet walks on to the one large floor where it follows your pointer, and back. It stays the same pet, in the same spot of the screen. */
import { facing, wayOf } from "./expressions";
import { letGo } from "./hand";
import { fall, goLoose } from "./loose";
import type { Pet } from "./pet";
import { type World, movePet, moveWoolAlong } from "./surfaces";
import type { Vec } from "./vectors";

/** How far a pet and its wool have to go to be seen where they were. */
export interface Crossing {
  readonly pet: Vec;
  readonly wool: Vec;
}

function crossOver(pet: Pet, by: Crossing): void {
  movePet(pet, by.pet);
  moveWoolAlong(pet.wool, by.wool);
  pet.wool.still = 0;
  // What it was doing belongs to where it was.
  Object.assign(pet, { plan: [], taps: [], carry: null, hasWool: false, butterfly: null, bubbles: [], box: null, puffs: [] });
}

/** Onto the large floor: from here on it runs after your pointer. */
export function stepOntoFloor(pet: Pet, by: Crossing, before: World): void {
  letGo(pet, before);
  crossOver(pet, by);
}

/** The large floor is gone from under it: it falls onto whatever is below. */
export function dropFromFloor(pet: Pet, by: Crossing, after: World): void {
  crossOver(pet, by);
  pet.lane = 0;
  pet.spell = null;
  if (!pet.loose) {
    pet.yawGoal = facing(wayOf(pet), 0.3);
    goLoose(pet, "fall");
  }
  fall(pet, after);
}
