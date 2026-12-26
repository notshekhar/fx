/** The ball of wool: it rolls, is hit, held and thrown. Its thread: ./thread.ts. */
import { bodyOf } from "./animals";
import { headFrame } from "./headFrame";
import { type Hold, type Pet, type Wool, pickBetween } from "./pet";
import { GRAVITY, HEAD, STEP } from "./skeleton";
import { type World, lowestOf, surfaceUnder } from "./surfaces";
import { LOOSE_LINKS, THREAD_LIES, THREAD_LINK, moveThread, unwind, woolSize } from "./thread";
import { turnAxes } from "./turning";
import { type Vec, add, between, clamp } from "./vectors";

export function newWool(x: number, floor: number, z: number): Wool {
  // The loose end lies in curls, as wool does.
  const thread: Vec[] = [];
  let [px, pz] = [x + 5, z + 1];
  for (let i = 0; i < LOOSE_LINKS; i++) {
    const way = Math.sin(i * 0.62) * 1.5;
    px += Math.cos(way) * THREAD_LINK * 0.96;
    pz += Math.sin(way) * THREAD_LINK * 0.96;
    thread.push([px, floor + THREAD_LIES, pz]);
  }
  return { x, y: floor + 5.8, z, vx: 0, vy: 0, vz: 0, spin: [0, 0], out: [1, -0.5, 0], turned: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], thread, threadBefore: thread.map((point): Vec => [...point]), still: 0 };
}

/** Wool that has lain still this long, in seconds, needs no more working out until something touches it. */
const RESTS_AFTER = 0.5;

export function moveWool(pet: Pet, world: World): void {
  const { wool, hold, carry } = pet;
  if (pet.loose) pet.hasWool = false;
  const isHeld = hold?.what === "wool";
  const isTouched = isHeld || carry || pet.hasWool || wool.vx || wool.vy || Math.hypot(pet.vx, pet.vz) > 1;
  if (!isTouched && wool.still > RESTS_AFTER) return;
  const under = isHeld ? null : surfaceUnder(world.surfaces, clamp(wool.x, world.left, world.right), wool.y + 4);
  const floor = under?.y ?? lowestOf(world.surfaces);
  if (hold && isHeld) holdWool(wool, hold, floor);
  else if (pet.hasWool) biteWool(pet, floor);
  else if (carry) pullWool(pet, floor);
  else rollFreely(wool, world, floor);
  turnWool(wool, floor);
  unwind(wool, floor);
  moveThread(pet, floor, world.surfaces);
}

/** In its mouth: the ball hangs under its nose, and goes where the head goes. */
function biteWool(pet: Pet, floor: number): void {
  const { wool } = pet;
  const { snout } = bodyOf(pet);
  const { ahead, up } = headFrame(pet);
  const mouth = add(add(pet.joints[HEAD]!, ahead, snout.to[0] + woolSize(wool) * 0.75), up, snout.to[1] - 2.2);
  mouth[1] = Math.max(mouth[1], floor + woolSize(wool));
  const [x, y, z] = between([wool.x, wool.y, wool.z], mouth, 0.2);
  Object.assign(wool, { x, y, z, vx: (x - wool.x) / STEP, vy: (y - wool.y) / STEP, vz: (z - wool.z) / STEP });
}

/** Critically damped, and so quick that you see no delay. */
const PULL = 60;

/** Dragged along the floor it is at the pointer at once, and keeps that speed when you let go. */
function pullWool({ wool, point, carry }: Pet, floor: number): void {
  if (!carry) return;
  wool.vx += ((point.x + carry.dx - wool.x) * PULL ** 2 - wool.vx * 2 * PULL) * STEP;
  wool.vz += ((point.z + carry.dz - wool.z) * PULL ** 2 - wool.vz * 2 * PULL) * STEP;
  wool.x += wool.vx * STEP;
  wool.z += wool.vz * STEP;
  wool.y = floor + woolSize(wool);
  wool.vy = 0;
}

function holdWool(wool: Wool, hold: Hold, floor: number): void {
  const y = Math.max(hold.y, floor + woolSize(wool));
  Object.assign(wool, { x: hold.x, y, vx: hold.vx, vy: hold.vy, vz: 0 });
}

function rollFreely(wool: Wool, world: World, floor: number): void {
  const radius = woolSize(wool);
  wool.vy -= GRAVITY * STEP;
  wool.x += wool.vx * STEP;
  wool.y += wool.vy * STEP;
  wool.z += wool.vz * STEP;
  if (wool.y < floor + radius) {
    wool.y = floor + radius;
    wool.vy = wool.vy < -40 ? -wool.vy * 0.45 : 0;
    // Wool is soft: it slows down as it rolls, and stops.
    const speed = Math.hypot(wool.vx, wool.vz);
    const kept = Math.max(0, speed - (14 + speed * 0.8) * STEP) / (speed || 1);
    wool.vx *= kept;
    wool.vz *= kept;
  }
  if (wool.y > world.top - radius && wool.vy > 0) wool.vy *= -0.4;
  const [near, far] = world.depth ? [radius, world.depth] : [-3, 3];
  const [x, z] = [clamp(wool.x, world.left + radius, world.right - radius), clamp(wool.z, near, far)];
  if (x !== wool.x) wool.vx *= -0.6;
  if (z !== wool.z) wool.vz *= -0.6;
  Object.assign(wool, { x, z });
}

/** On the floor it turns as it rolls. In the air it goes on turning as it was. */
function turnWool(wool: Wool, floor: number): void {
  const isRolling = wool.y < floor + woolSize(wool) + 0.1;
  const slower = 1 - 0.8 * STEP;
  wool.spin = isRolling ? [wool.vx, wool.vz] : [wool.spin[0] * slower, wool.spin[1] * slower];
  const turn = STEP / woolSize(wool);
  wool.turned = turnAxes(wool.turned, [wool.spin[1] * turn, 0, -wool.spin[0] * turn]);
}

/** Near a wall the wool is pulled back out, or the game would end in the corner. */
export function hitWool(pet: Pet, way: number, world: World): void {
  const room = way > 0 ? world.right - pet.wool.x : pet.wool.x - world.left;
  pet.wool.vx = (room < 25 ? -way : way) * pickBetween(pet, 70, 170);
  pet.wool.vz = pickBetween(pet, -8, 8);
  pet.wool.vy = pickBetween(pet, 40, 150);
}

/** A tap beside the wool knocks it away from the paw. */
export function knockWool({ wool, point }: Pet): void {
  const [dx, dz] = [wool.x - point.x, wool.z - point.z];
  const far = Math.hypot(dx, dz) || 1;
  if (far < 13) Object.assign(wool, { vx: (dx / far) * 150, vz: (dz / far) * 150, vy: 70 });
}
