/**
 * Jumping, the way an animal does it: it loads its hind legs, throws up its chest first, lies along its way through the
 * air, and comes down with its front paws first. How high and how fast follows from gravity and the distance.
 */
import type { Act } from "./actions";
import { bodyOf } from "./animals";
import { facing, wayOf } from "./expressions";
import { skid } from "./feet";
import { type Arc, GRIPS, JUMPS_OVER, arcOf } from "./flight";
import { forwardOf, homeOf } from "./frame";
import { type Action, type Leg, type Pet, type Want, pickBetween } from "./pet";
import { LEG, STEP } from "./skeleton";
import { roomOf } from "./surfaces";
import { type Vec, add, between, clamp, mix } from "./vectors";

/** From this much time to load on, it wiggles first: that one is going to be high. */
const WIGGLES_FROM = 0.48;
/** Its legs take up the landing for this long, in seconds. */
const LANDS_FOR = 0.17;

/** A small hop comes quickly. For a high shelf it gathers itself. */
const loadsFor = (climbs: number): number => clamp(0.22 + climbs * 0.0055, 0.22, 0.85);

export const jump: Act = (pet, action, want, world) => {
  const height = action.to ? world.surfaces.find(({ id }) => id === action.to)?.y : pet.floor;
  // What it wanted to jump on is gone.
  if (height === undefined && !action.hasLeft) return true;
  const y = height ?? pet.floor;
  if (action.t === 0) {
    action.x ??= clamp(pet.x + wayOf(pet) * pickBetween(pet, 18, 40), ...roomOf(pet, world));
    pet.yawGoal = facing(Math.sign(action.x - pet.x) || 1);
  }
  const x = action.x ?? pet.x;
  want.look = { x: x + wayOf(pet) * 12, y: y + 8, z: pet.z + 8 };
  if (action.hasLeft) return landed(pet, action, want);
  const rise = y - pet.floor;
  const climbs = Math.max(0, rise) + (action.high ?? JUMPS_OVER);
  const loads = loadsFor(climbs);
  want.pose = "load";
  if (loads > WIGGLES_FROM) want.wiggle = Math.sin(action.t * 24) * 1.8;
  if (action.t < loads) return false;
  pushOff(pet, x - pet.x, arcOf(rise, action.high));
  action.hasLeft = true;
  return false;
};

/** The chest goes first, and the hips are pulled along. */
function pushOff(pet: Pet, far: number, { up, lasts }: Arc): void {
  pet.vx = far / lasts;
  const first = Math.min(75, up * 0.36);
  pet.chest.vy = up + first;
  pet.hip.vy = up - first;
  pet.inAir = true;
}

function landed(pet: Pet, action: Action, want: Want): boolean {
  if (pet.inAir) {
    want.pose = "leap";
    return false;
  }
  action.landedAt ??= action.t;
  pet.vx -= pet.vx * GRIPS * STEP;
  want.pose = "land";
  return action.t - action.landedAt > LANDS_FOR;
}

/** Straight up it does not stand on its tail: it counts as going forward at least this fast, in cm a second. */
const LEAST_FORWARD = 95;

/** In the air its back lies along its way: nose up when it rises, and nose down when it falls. */
export function pitchInAir(pet: Pet): void {
  const climbs = (pet.chest.vy + pet.hip.vy) / 2;
  const angle = Math.atan2(climbs, Math.max(LEAST_FORWARD, Math.hypot(pet.vx, pet.vz)));
  const wanted = bodyOf(pet).spine * Math.sin(clamp(angle * 0.85, -0.62, 0.95));
  const [rise, speed] = [pet.chest.y - pet.hip.y, pet.chest.vy - pet.hip.vy];
  const twist = (((wanted - rise) * 330 - speed * 32) * STEP) / 2;
  pet.chest.vy += twist;
  pet.hip.vy -= twist;
}

/** Faster than this, up or down, its legs are as far as they go, in cm a second. */
const FULLY = 130;
/** How far each pair is from under the body, `ahead` and `down`, in cm of a plain cat: rising, at the top, and falling. */
const FLIGHT: Record<"front" | "hind", Record<"rising" | "top" | "falling", { readonly ahead: number; readonly down: number }>> = {
  front: { rising: { ahead: 3.4, down: 4.6 }, top: { ahead: 3, down: 5 }, falling: { ahead: 3.6, down: 9 } },
  hind: { rising: { ahead: -6.4, down: 7.6 }, top: { ahead: -2.6, down: 5.2 }, falling: { ahead: 0.6, down: 5.4 } },
};
/** This near to the floor, in cm, the hind legs come down too. */
const REACHES_FROM = 13;

function flightOf(pet: Pet, front: boolean): { ahead: number; down: number } {
  const way = FLIGHT[front ? "front" : "hind"];
  const climbs = clamp((pet.chest.vy + pet.hip.vy) / 2 / FULLY, -1, 1);
  const end = climbs > 0 ? way.rising : way.falling;
  const reaches = !front && climbs < 0 ? clamp(1 - (pet.hip.y - pet.floor - REACHES_FROM) / 8, 0, 1) : 0;
  return { ahead: mix(way.top.ahead, end.ahead, Math.abs(climbs)), down: mix(mix(way.top.down, end.down, Math.abs(climbs)), 9, reaches) };
}

/** In the air: hind legs stretch behind it, all of them tuck in at the top, and the front paws reach for the floor. */
export function flyFeet(pet: Pet): void {
  const { legs: size, fullLeg } = bodyOf(pet);
  pet.legs.forEach((leg, i) => {
    const { front } = LEG[i]!;
    const body = front ? pet.chest : pet.hip;
    const isRising = body.vy > 0;
    if (leg.mode === "down") {
      // A foot stays where it pushes until its leg is straight.
      if (isRising && body.y - pet.floor > fullLeg) leg.mode = "air";
      skid(pet, leg, i, LANDING_REACHES);
      return;
    }
    leg.mode = "air";
    const { ahead, down } = flightOf(pet, front);
    const goal = add(underBody(pet, i), forwardOf(pet), ahead * size);
    goal[1] = Math.max(pet.floor, body.y - down * size);
    leg.at = between(add(leg.at, [pet.vx, body.vy, pet.vz], STEP), goal, 0.075);
    touchDown(pet, leg, isRising);
  });
  if (pet.legs.every((leg) => leg.mode === "down") && pet.hip.vy <= 0 && pet.chest.vy <= 0) pet.inAir = false;
}

const LANDING_REACHES = 4;

function underBody(pet: Pet, index: number): Vec {
  const reach = (LEG[index]!.front ? pet.pose.front : pet.pose.hind).at;
  return add(homeOf(pet, index), forwardOf(pet), -reach);
}

function touchDown(pet: Pet, leg: Leg, isRising: boolean): void {
  if (leg.at[1] > pet.floor + 0.12 || isRising) return;
  leg.at[1] = pet.floor;
  leg.mode = "down";
}
