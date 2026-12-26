/** Where the parts of the body are from its two weights, hips and chest. */
import { bodyOf } from "./animals";
import type { Pet } from "./pet";
import { LEG } from "./skeleton";
import { type Vec, add, clamp } from "./vectors";

export const forwardOf = (pet: Pet): Vec => [Math.cos(pet.yaw), 0, Math.sin(pet.yaw)];

export const sideOf = (pet: Pet): Vec => [-Math.sin(pet.yaw), 0, Math.cos(pet.yaw)];

/** Hips and chest are always one spine apart, so a steep back is also a shorter one. */
export function girdleAt(pet: Pet, front: boolean): Vec {
  const { spine } = bodyOf(pet);
  const rise = clamp(pet.chest.y - pet.hip.y, -spine * 0.95, spine * 0.95);
  const half = Math.sqrt(spine ** 2 - rise ** 2) / 2;
  const at = add([pet.x, 0, pet.z], forwardOf(pet), pet.pose.shift.at + (front ? half : -half));
  at[1] = front ? pet.chest.y : pet.hip.y;
  return at;
}

/** The body leans over the feet that carry it, so a walking pet waddles. The feet themselves aim from the unswayed body. */
export const bodyAt = (pet: Pet, front: boolean): Vec => add(girdleAt(pet, front), sideOf(pet), (front ? pet.sway.front : pet.sway.hind).at);

/** Where a foot belongs when nothing moves. */
export function homeOf(pet: Pet, index: number): Vec {
  const { front, side } = LEG[index]!;
  const reach = (front ? pet.pose.front : pet.pose.hind).at;
  const at = add(add(girdleAt(pet, front), forwardOf(pet), reach), sideOf(pet), side * 2.5 * bodyOf(pet).girth);
  at[1] = pet.floor;
  return at;
}

export const farFromHome = (pet: Pet, index: number): number => {
  const home = homeOf(pet, index);
  return Math.hypot(pet.legs[index]!.at[0] - home[0], pet.legs[index]!.at[2] - home[2]);
};
