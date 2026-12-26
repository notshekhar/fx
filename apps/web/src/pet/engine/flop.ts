/** Lying on its back: the body rolls over along its spine, belly towards you, and all four legs are in the air. */
import { bodyOf } from "./animals";
import { LOOSE } from "./bodies";
import { forwardOf, sideOf } from "./frame";
import type { Pet } from "./pet";
import { CHEST, HEAD, HIP, LEG, type LegPlace, STEP, TIP_B } from "./skeleton";
import { type Vec, add, between, clamp, cross, during, minus, scaled, unit } from "./vectors";

/** How far round it goes, in radians. Not all the way: you would only see paws. */
const ROLLS = 2.1;
/** How far each bone of a leg paddles. */
const PADDLES = [0.22, 0.34, 0.25];

/** Its own directions once it has rolled: where the belly points, and where its right side does. */
function rolledWays(pet: Pet, part: number): { belly: Vec; across: Vec } {
  const forward = forwardOf(pet);
  const rocks = Math.sin(pet.step * STEP * 2.4) * 0.22;
  const angle = (Math.cos(pet.yaw) >= 0 ? -1 : 1) * (pet.flop.at * ROLLS + part * rocks);
  const roll = (way: Vec): Vec => add(scaled(way, Math.cos(angle)), cross(forward, way), Math.sin(angle));
  return { belly: roll([0, -1, 0]), across: roll(sideOf(pet)) };
}

function legInAir(pet: Pet, { front, side }: LegPlace, index: number, spine: Vec, { belly, across }: ReturnType<typeof rolledWays>): Vec[] {
  const { bones, girth } = bodyOf(pet);
  const forward = forwardOf(pet);
  const top = add(add(add(spine, belly, 0.7), across, side * 2.2 * girth), forward, front ? 0.5 : -0.6);
  const angles = LOOSE.fall[front ? "front" : "hind"];
  return bones.reduce<Vec[]>((joints, length, k) => {
    const angle = angles[k]! + Math.sin(pet.step * STEP * 4.2 + index * 1.7 - k) * PADDLES[k]!;
    const way = unit(add(add(scaled(forward, Math.sin(angle)), belly, Math.cos(angle)), across, side * 0.22));
    return [...joints, add(joints.at(-1)!, way, length)];
  }, [top]);
}

/** `joints` lie on the belly; how much of it is rolled over is `pet.flop`. */
export function floppedJoints(pet: Pet, joints: readonly Vec[]): Vec[] {
  const part = clamp(pet.flop.at, 0, 1);
  const ways = rolledWays(pet, part);
  // The neck does not roll along: its head lies on the floor, and still looks at you.
  const lies = add(joints[CHEST]!, forwardOf(pet), 7.5);
  lies[1] = pet.floor + bodyOf(pet).skull;
  const sinks = scaled(minus(lies, joints[HEAD]!), part);
  const legs = LEG.flatMap((leg, i) => legInAir(pet, leg, i, joints[leg.front ? CHEST : HIP]!, ways));
  return joints.map((joint, i) => {
    if (i >= HEAD && i <= TIP_B) return add(joint, sinks);
    if (i < LEG[0]!.first) return joint;
    return between(joint, legs[i - LEG[0]!.first]!, during(part, 0, 0.6));
  });
}
