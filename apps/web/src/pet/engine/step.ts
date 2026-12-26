/** One step of everything, and what can be done to a pet from outside. */
import { bodyOf } from "./animals";
import { moveBox } from "./box";
import { moveBubbles } from "./bubbles";
import { moveButterfly } from "./butterfly";
import { moveDizzy } from "./dizzy";
import { stepFeet } from "./feet";
import { type Gait, gaitAt } from "./gaits";
import { letGo, moveHand, pickUp } from "./hand";
import { aimHead } from "./head";
import { callHome, decide } from "./ideas";
import { moveJoints } from "./joints";
import { flyFeet, pitchInAir } from "./leap";
import { isLoose, moveLoose } from "./loose";
import { type Mood, type News, type Pet, type Want, chase } from "./pet";
import { movePoint, readPointer, rollUp } from "./pointer";
import { STEP } from "./skeleton";
import { type World, homeIn, rideAlong } from "./surfaces";
import { woolSize } from "./thread";
import { clamp } from "./vectors";
import { bobHead, findFloor, holdUp, moveBody, swayBody } from "./walking";
import { moveWool } from "./wool";

export type Input =
  | { readonly kind: "grab"; readonly what: "pet" | "wool"; readonly x: number; readonly y: number }
  | { readonly kind: "move"; readonly x: number; readonly y: number }
  | { readonly kind: "drop" }
  /** You stroke it: `far` is how far your pointer moved over it, in cm. */
  | { readonly kind: "stroke"; readonly far: number }
  | { readonly kind: "point"; readonly x: number; readonly z: number }
  | { readonly kind: "tap"; readonly legs: readonly number[] }
  | { readonly kind: "wheel"; readonly by: number }
  /** You begin or stop to pull the wool along the floor. */
  | { readonly kind: "pull"; readonly isOn: boolean }
  | { readonly kind: "mood"; readonly mood: Mood }
  | { readonly kind: "news"; readonly news: News };

/** More clicks than this wait for no paw. */
const MOST_TAPS = 3;

export function applyInput(pet: Pet, input: Input, world: World): void {
  switch (input.kind) {
    case "grab":
      return pickUp(pet, input.what, input.x, input.y);
    case "move":
      if (pet.hold) pet.hold.to = { x: input.x, y: input.y };
      return;
    case "drop":
      return letGo(pet, world);
    case "stroke":
      pet.purr = Math.min(1.4, pet.purr + input.far * 0.02);
      return;
    case "point":
      return movePoint(pet, input);
    case "tap":
      if (pet.spell || pet.limp || pet.taps.length >= MOST_TAPS) return;
      pet.taps.push({ legs: input.legs, t: 0, isDown: false });
      pet.purr = 0;
      return;
    case "wheel":
      pet.roll.wheel = clamp(pet.roll.wheel + input.by, -7, 7);
      pet.roll.quiet = 0;
      pet.point.still = 0;
      return;
    case "pull":
      pet.carry = input.isOn ? { dx: pet.wool.x - pet.point.x, dz: pet.wool.z - pet.point.z, isCaught: false } : null;
      return;
    case "mood":
      if (pet.mood !== input.mood) pet.hasCalled = false;
      pet.mood = input.mood;
      return;
    case "news":
      pet.news = input.news;
  }
}

/** The room changed: what is under the pet moved, or is gone. */
export function changeWorld(pet: Pet, before: World, after: World): void {
  rideAlong(pet, before.surfaces, after.surfaces, woolSize(pet.wool));
  if (!homeIn(before.surfaces)) callHome(pet, after);
}

/** Moves a pet and its wool on by STEP seconds. */
export function stepPet(pet: Pet, world: World): void {
  if (world.depth) readPointer(pet);
  const want = decide(pet, world);
  const gait = gaitAt(Math.hypot(pet.vx, pet.vz), bodyOf(pet));
  rollUp(pet);
  takePose(pet, want);
  if (pet.hold) moveHand(pet, world);
  if (pet.spell || pet.limp > 0) moveDizzy(pet);
  if (!pet.loose) moveFreely(pet, want, gait, world);
  bobHead(pet);
  aimHead(pet, want);
  if (isLoose(pet)) moveLoose(pet, world);
  else moveJoints(pet);
  moveWool(pet, world);
  moveButterfly(pet);
  moveBubbles(pet);
  moveBox(pet);
  for (const puff of pet.puffs) puff.t += STEP;
  pet.puffs = pet.puffs.filter((puff) => puff.t < 1.7);
  pet.purr = Math.max(0, pet.purr - 0.45 * STEP);
  pet.step++;
}

function takePose(pet: Pet, { pose, flop = 0 }: Want): void {
  chase(pet.flop, flop, 8);
  const goals = bodyOf(pet).poses[pose];
  for (const name of Object.keys(goals) as (keyof typeof goals)[]) chase(pet.pose[name], goals[name], pose === "crouch" ? 17 : 10);
}

function moveFreely(pet: Pet, want: Want, gait: Gait, world: World): void {
  // Spinning, it goes nowhere.
  const wanted: Want = pet.spell ? { speed: 0, pose: want.pose, look: want.look, eyes: want.eyes, mouth: want.mouth, nod: want.nod } : want;
  findFloor(pet, world.surfaces);
  moveBody(pet, wanted, world);
  if (pet.inAir) {
    pitchInAir(pet);
    flyFeet(pet);
  } else stepFeet(pet, gait, wanted);
  swayBody(pet, wanted);
  holdUp(pet, true, gait, wanted);
  holdUp(pet, false, gait, wanted);
}
