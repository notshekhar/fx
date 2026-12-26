/** Moving the body: over the floor, and up and down on its legs. */
import { bodyOf } from "./animals";
import { farFromHome } from "./frame";
import type { Gait } from "./gaits";
import { type Pet, type Spot, type Want, chase } from "./pet";
import { GRAVITY, LEG, STEP } from "./skeleton";
import { type Surface, type World, surfaceUnder } from "./surfaces";
import { clamp, fraction, nearestTurn } from "./vectors";

export function swayBody(pet: Pet, want: Want): void {
  const isStepping = Math.hypot(pet.vx, pet.vz) > 3 || want.isTreading;
  for (const front of [true, false]) {
    const down = LEG.filter((leg, i) => leg.front === front && pet.legs[i]!.mode === "down");
    const lean = isStepping && down.length === 1 ? down[0]!.side * 1.5 : 0;
    chase(front ? pet.sway.front : pet.sway.hind, lean + ((front ? want.lean : want.wiggle) ?? 0), 15, 0.6);
  }
}

/** The head rides on the neck like on a soft spring: it follows the chest a moment later, and nods when it stops. */
export function bobHead({ head: { height }, chest }: Pet): void {
  height.v += ((chest.y - height.at) * 17 ** 2 - 2 * 0.42 * 17 * (height.v - chest.vy)) * STEP;
  height.at = clamp(height.at + height.v * STEP, chest.y - 2.6, chest.y + 2.6);
}

const isOnFloor = (pet: Pet, surfaces: readonly Surface[]): boolean => surfaces.some((surface) => Math.abs(surface.y - pet.floor) < 0.6 && pet.x >= surface.from - 6 && pet.x <= surface.to + 6);

export function findFloor(pet: Pet, surfaces: readonly Surface[]): void {
  if (!pet.inAir && !isOnFloor(pet, surfaces)) leaveFloor(pet);
  if (!pet.inAir) return;
  const under = surfaceUnder(surfaces, pet.x, Math.min(pet.hip.y, pet.chest.y));
  // Its body may dip below the edge as it lands: what is right under it stays its floor.
  if (under && (under.y > pet.floor || !isOnFloor(pet, surfaces)) && under.y !== pet.floor) {
    pet.floor = under.y;
    // A paw that had already touched what it stood on a moment ago is in the air again.
    for (const leg of pet.legs) leg.mode = "air";
  }
}

export function leaveFloor(pet: Pet): void {
  pet.inAir = true;
  for (const leg of pet.legs) leg.mode = "air";
}

export function moveBody(pet: Pet, want: Want, world: World): void {
  if (!pet.inAir) {
    if (want.settle) settleAt(pet, want.settle);
    else if (want.tow) followPoint(pet, want.tow);
    else keepPace(pet, want.speed);
    const quick = want.tow ? 260 : 90;
    pet.turn += clamp((pet.yawGoal - pet.yaw) * quick - pet.turn * 2 * Math.sqrt(quick), -quick, quick) * STEP;
    pet.yaw += pet.turn * STEP;
  }
  pet.x += pet.vx * STEP;
  pet.z += pet.vz * STEP;
  if (pet.x < world.left + 8 || pet.x > world.right - 8) {
    pet.x = clamp(pet.x, world.left + 8, world.right - 8);
    pet.vx *= -0.35;
  }
  const { depth } = world;
  if (depth) pet.z = clamp(pet.z, 4, depth);
}

function keepPace(pet: Pet, speed: number): void {
  const goal = speed * Math.sign(Math.cos(pet.yawGoal));
  const change = Math.abs(goal) > Math.abs(pet.vx) ? 170 : 420;
  pet.vx += clamp(goal - pet.vx, -change * STEP, change * STEP);
  pet.vz -= clamp(pet.vz, -change * STEP, change * STEP);
}

/** As fast as it can run. A quick mouse gets away, and the pet gallops after it. */
const TOP_SPEED = 420;

const SPEEDS_UP = 1700;

const BRAKES = 1400;

/** Goes after a point on the floor, front paw first. It has weight: it speeds up and brakes, and turns as it goes. */
function followPoint(pet: Pet, point: Spot): void {
  const [dx, dz] = [point.x - pet.x, point.z - pet.z];
  const far = Math.hypot(dx, dz) || 1;
  const { reach } = bodyOf(pet);
  // Too near is also wrong: it backs off until the paw fits.
  const left = far - reach;
  const goal = left > 0 ? Math.min(TOP_SPEED, Math.sqrt(2 * BRAKES * left) * 0.8, left / 0.09) : Math.min(0, (far - reach * 0.6) * 5);
  const [cx, cz] = [(dx / far) * goal - pet.vx, (dz / far) * goal - pet.vz];
  const share = Math.min(1, ((goal < Math.hypot(pet.vx, pet.vz) ? BRAKES * 1.6 : SPEEDS_UP) * STEP) / (Math.hypot(cx, cz) || 1));
  pet.vx += cx * share;
  pet.vz += cz * share;
  if (far > reach * 0.5) pet.yawGoal = nearestTurn(pet.yaw, Math.atan2(dz, dx));
}

/** The pointer has stopped: walks round until it faces you, with the pointer still under its front paw. */
function settleAt(pet: Pet, point: Spot): void {
  pet.yawGoal = nearestTurn(pet.yaw, Math.PI / 2 + (Math.cos(pet.yaw) > 0 ? -0.65 : 0.65));
  const reach = bodyOf(pet).reach * 0.68;
  const [dx, dz] = [point.x - Math.cos(pet.yawGoal) * reach - pet.x, point.z - Math.sin(pet.yawGoal) * reach - pet.z];
  const speed = Math.min(1, 75 / (Math.hypot(dx, dz) * 7 || 1)) * 7;
  const share = 14 * STEP;
  pet.vx += (dx * speed - pet.vx) * share;
  pet.vz += (dz * speed - pet.vz) * share;
}

/**
 * Up and down. Legs can only push: a girdle with a foot down stands on a spring, one without a foot down falls.
 * A planted foot that is far behind or in front holds the body lower, which is the bob you see in a walk.
 */
export function holdUp(pet: Pet, front: boolean, gait: Gait, want: Want): void {
  const body = front ? pet.chest : pet.hip;
  const height = (front ? pet.pose.chest : pet.pose.hip).at - (want.dip ?? 0);
  const planted = LEG.flatMap((leg, i) => (leg.front === front && pet.legs[i]!.mode === "down" ? [i] : []));
  // With both front paws busy, the back holds the chest up from the hind legs.
  const isHeldByBack = front && (want.paws?.filter(({ leg }) => LEG[leg]!.front).length === 2 || want.isTreading);
  let push = -GRAVITY;
  if ((planted.length || isHeldByBack) && !(pet.inAir && body.vy > 0)) {
    const dips = planted.map((i) => {
      const lean = Math.min(6, farFromHome(pet, i));
      return height - Math.sqrt(Math.max(1, height ** 2 - lean ** 2));
    });
    const goal = pet.floor + height - dips.reduce((sum, dip) => sum + dip, 0) / Math.max(1, dips.length)
      // Two little push-offs in every stride.
      + Math.sin((pet.stride + (front ? 0.12 : 0)) * Math.PI * 4) * gait.bounce;
    push = Math.max(-GRAVITY, (goal - body.y) * 900 - body.vy * 42);
    // Running: the second half of each step throws the body into the next jump.
    const part = Math.max(...planted.map((i) => fraction(pet.stride + pet.starts[i]! + 1) / gait.down));
    const flight = (1 - gait.down) / gait.strides;
    if (gait.running > 0.1 && part > 0.4 && !pet.inAir) push += gait.running * (GRAVITY * flight * 0.42 - body.vy) * 38;
  }
  body.vy += push * STEP;
  body.y += body.vy * STEP;
  const lowest = pet.floor + bodyOf(pet).lowest;
  if (body.y < lowest) {
    body.y = lowest;
    body.vy = Math.max(0, body.vy);
  }
}
