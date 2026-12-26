/** Being picked up, swung about, let go and thrown. */
import { facing, wayOf } from "./expressions";
import { goLoose, kickOff } from "./loose";
import type { Hold, Pet } from "./pet";
import { NECK, STEP, middleOfWeight } from "./skeleton";
import { type World, surfaceUnder } from "./surfaces";
import { type Vec, add, between, clamp, during, minus, mix, scaled } from "./vectors";

/** The hand is a spring after the pointer, and stays in the room. How fast it throws is read from the pointer itself. */
const HAND_REMEMBERS = 0.045;

export function moveHand(pet: Pet, world: World): void {
  const { hold } = pet;
  if (!hold) return;
  hold.t += STEP;
  // It lifts softly, and then stays right under the pointer.
  const quick = mix(16, 75, during(hold.t, 0, 0.35));
  const [x, y] = [clamp(hold.to.x, world.left + 8, world.right - 8), clamp(hold.to.y, pet.floor + 6, world.top - 20)];
  hold.lag.x += ((hold.to.x - hold.lag.x) * STEP) / HAND_REMEMBERS;
  hold.lag.y += ((hold.to.y - hold.lag.y) * STEP) / HAND_REMEMBERS;
  hold.vx += ((x - hold.x) * quick ** 2 - hold.vx * 2 * quick) * STEP;
  hold.vy += ((y - hold.y) * quick ** 2 - hold.vy * 2 * quick) * STEP;
  hold.x += hold.vx * STEP;
  hold.y += hold.vy * STEP;
}

/** As fast as it can be thrown, in cm a second. */
const HARDEST_THROW = { x: 620, up: 560, down: 400 };

function throwSpeed({ to, lag }: Hold): { vx: number; vy: number } {
  const [x, y] = [(to.x - lag.x) / HAND_REMEMBERS, (to.y - lag.y) / HAND_REMEMBERS];
  return { vx: clamp(x, -HARDEST_THROW.x, HARDEST_THROW.x), vy: clamp(y, -HARDEST_THROW.down, HARDEST_THROW.up) };
}

export function pickUp(pet: Pet, what: Hold["what"], x: number, y: number): void {
  const [neckX, neckY] = pet.joints[NECK]!;
  const at = what === "pet" ? { x: neckX, y: neckY } : pet.wool;
  pet.hasWool = false;
  pet.hold = { what, x: at.x, y: at.y, vx: 0, vy: 0, t: 0, to: { x, y }, lag: { x, y } };
  if (what === "wool") return;
  Object.assign(pet, { plan: [], limp: 0, spell: null, yawGoal: facing(wayOf(pet), 0.95) });
  goLoose(pet, "hang");
  pet.fluff.at = 1.35;
}

export function letGo(pet: Pet, world: World): void {
  if (!pet.hold) return;
  const { what } = pet.hold;
  const speed = throwSpeed(pet.hold);
  pet.hold = null;
  if (what === "wool") Object.assign(pet.wool, speed);
  else throwPet(pet, speed, world);
}

function throwPet(pet: Pet, speed: { vx: number; vy: number }, world: World): void {
  if (!pet.loose) return;
  const hand: Vec = [speed.vx, speed.vy, 0];
  // The whole pet gets the speed of the hand, and keeps half of its own swing.
  pet.before = pet.joints.map((joint, i) => add(joint, between(minus(joint, pet.before[i]!), scaled(hand, STEP), 0.5), -1));
  pet.loose.shape = "fall";
  // The falling shape lies along the spine, which hung down.
  const [ahead, up, side] = pet.loose.turned;
  pet.loose.turned = [up, scaled(ahead, -1), side];
  pet.yawGoal = facing(Math.abs(speed.vx) > 60 ? speed.vx : ahead[0], 0.3);
  // Your hand went in front of everything. From here on it can land on what is under it.
  pet.floor = surfaceUnder(world.surfaces, pet.x, middleOfWeight(pet.joints)[1])?.y ?? pet.floor;
  kickOff(pet);
  pet.plan = [{ do: "land", t: 0 }];
}
