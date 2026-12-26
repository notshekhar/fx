import { bodyOf } from "./animals";
import type { Pet } from "./pet";
import { EAR_A, EAR_B, HEAD } from "./skeleton";
import { type Vec, add, between, cross, dot, minus, unit } from "./vectors";

/** Which way the head points, read from its joints, so that a limp head looks limp. */
export function headFrame(pet: Pet): { up: Vec; side: Vec; ahead: Vec } {
  const { joints } = pet;
  const { base } = bodyOf(pet).ear;
  const up = unit(minus(between(joints[EAR_A]!, joints[EAR_B]!, 0.5), joints[HEAD]!));
  const across = minus(joints[EAR_B]!, joints[EAR_A]!);
  const side = unit(add(across, up, -dot(across, up)));
  // The ears do not grow right above the middle of the skull; tip the frame by as much.
  const ahead = unit(add(cross(up, side), up, -base[0] / base[1]));
  return { up: cross(side, ahead), side, ahead };
}
