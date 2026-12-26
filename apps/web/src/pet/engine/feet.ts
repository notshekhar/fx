/** The feet: they step where the body goes, slide when they must, and tuck in the air. */
import { bodyOf } from "./animals";
import { farFromHome, homeOf } from "./frame";
import type { Gait } from "./gaits";
import type { Leg, Pet, Want } from "./pet";
import { STEP } from "./skeleton";
import { type Vec, add, between, fraction, minus, mix, size, smooth } from "./vectors";

export function stepFeet(pet: Pet, gait: Gait, want: Want): void {
  const isMoving = Math.hypot(pet.vx, pet.vz) > 3;
  const isBusy = isMoving || pet.legs.some((leg, i) => leg.mode === "swing" || farFromHome(pet, i) > 1.3);
  const strides = isMoving ? gait.strides : 2.6;
  if (isBusy) pet.stride += strides * STEP;
  gait.starts.forEach((start, i) => { pet.starts[i]! += (start - pet.starts[i]!) * 5 * STEP; });
  pet.legs.forEach((leg, i) => {
    const paw = want.paws?.find((one) => one.leg === i);
    if (paw) return reachWith(leg, paw.to, paw.quick);
    if (leg.mode === "free" || leg.mode === "back") return putBack(pet, leg, i);
    // A foot is down for the first part of its stride and swings for the rest.
    const part = fraction(pet.stride + pet.starts[i]! + 1);
    if (leg.mode === "down" && part > gait.down && part < gait.down + 0.15 && (isMoving || farFromHome(pet, i) > 0.9)) {
      leg.mode = "swing";
      leg.from = [...leg.at];
    }
    if (leg.mode === "swing") swing(pet, leg, i, part, gait, strides);
    else skid(pet, leg, i, LEG_REACHES * bodyOf(pet).legs);
  });
}

/** In cm a step. */
const FASTEST_PAW = 4;

/** A swinging foot heads for where its girdle will be halfway through the next time it is down. */
function swing(pet: Pet, leg: Leg, index: number, part: number, gait: Gait, strides: number): void {
  if (part < gait.down) {
    leg.mode = "down";
    leg.at[1] = pet.floor;
    return;
  }
  const done = (part - gait.down) / (1 - gait.down);
  const ahead = (gait.down / 2 + (1 - part)) / strides;
  const goal = add(homeOf(pet, index), [pet.vx, 0, pet.vz], ahead);
  const next = between(leg.from, goal, smooth(done));
  next[1] = mix(leg.from[1], pet.floor, done) + Math.sin(Math.PI * done ** 0.8) * gait.lift;
  // When it bumps into a wall the goal is suddenly on its other side. The paw still has to travel there.
  const way = minus(next, leg.at);
  leg.at = add(leg.at, way, Math.min(1, FASTEST_PAW / (size(way) || 1)));
}

function reachWith(leg: Leg, to: Vec, quick = 0.085): void {
  leg.mode = "free";
  leg.at = between(leg.at, to, quick);
}

function putBack(pet: Pet, leg: Leg, index: number): void {
  leg.mode = "back";
  // It rides along with the body, however fast that goes.
  leg.at = between(add(leg.at, [pet.vx, 0, pet.vz], STEP), homeOf(pet, index), 0.06);
  if (leg.at[1] - pet.floor > 0.15) return;
  leg.at[1] = pet.floor;
  leg.mode = "down";
}

/** A paw slides along rather than stay behind further than the leg reaches. Landing with speed that is soon. */
const LEG_REACHES = 7.5;

export function skid(pet: Pet, leg: Leg, index: number, reach: number): void {
  const home = homeOf(pet, index);
  const off = minus(leg.at, home);
  const far = Math.hypot(off[0], off[2]);
  if (far < reach) return;
  const slid = add(leg.at, [pet.vx, 0, pet.vz], STEP);
  leg.at = between(slid, [home[0] + (off[0] / far) * reach, leg.at[1], home[2] + (off[2] / far) * reach], 0.12);
}
