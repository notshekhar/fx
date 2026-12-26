/** Getting about, and everything a pet does with its wool: hitting it, and carrying it from one surface to another. */
import { type Act, isTurned, paceFor } from "./actions";
import { bodyOf } from "./animals";
import { facing, nearPaw, wayOf } from "./expressions";
import { PACE } from "./gaits";
import { type Pet, type Want, pickBetween } from "./pet";
import { jump } from "./leap";
import { GRAVITY, LEG } from "./skeleton";
import { type World, jumpTo, roomOf } from "./surfaces";
import { woolSize } from "./thread";
import { hitWool } from "./wool";

/** Finds the way to another surface, and puts it on the plan: over to where the jump starts, and then the jump. */
const travel: Act = (pet, action, _want, world) => {
  const target = world.surfaces.find(({ id }) => id === action.to);
  const way = target && jumpTo(pet, world, target);
  if (!target || !way) return true;
  pet.plan.splice(1, 0, { do: "go", x: way.from, pace: Math.abs(way.from - pet.x) > 60 ? "trot" : "walk", t: 0 }, { do: "jump", to: target.id, x: way.x, t: 0 });
  return true;
};

const woolIsHere = (pet: Pet): boolean => Math.abs(pet.wool.y - woolSize(pet.wool) - pet.floor) < 4;

/** As far as it stretches for its wool, in cm, when it cannot get any nearer. */
const STRETCHES = 5;

/** It cannot get to the wool from here: it is over the edge, or behind it. */
const isOutOfReach = (pet: Pet, world: World, gap: number): boolean => gap > STRETCHES && isAtEnd(pet, world) && Math.abs(pet.vx) < 25;

/** Runs until the wool is `gap` cm in front of its paws. */
function runToWool(pet: Pet, want: Want, gap: number): void {
  const { wool } = pet;
  want.look = { x: wool.x, y: wool.y, z: 6 };
  pet.yawGoal = facing(Math.sign(wool.x - pet.x) || 1);
  if (isTurned(pet) && gap > 0) want.speed = paceFor(gap, gap > 45 ? PACE.run : PACE.trot);
  want.pose = Math.abs(pet.vx) > 70 ? "run" : gap < 22 ? "crouch" : "stand";
}

/** Creeps up on the wool, and freezes whenever it might look round. */
const stalk: Act = (pet, action, want) => {
  if (!woolIsHere(pet)) return true;
  const gap = Math.abs(pet.wool.x - pet.x) - bodyOf(pet).reach;
  runToWool(pet, want, gap);
  const freezes = action.t % 1.9 > 1.2;
  want.pose = "crouch";
  want.speed = freezes || !want.speed ? 0 : CREEPS;
  return gap < 12 || action.t > 7;
};

/** In cm a second. */
const CREEPS = 13;

/** It has come as near to the wool as the thing it walks on lets it. */
const isAtEnd = (pet: Pet, world: World): boolean => {
  const [from, to] = roomOf(pet, world);
  return pet.wool.x < pet.x ? pet.x <= from + 1 : pet.x >= to - 1;
};

/** Go to the wool, crouch, wiggle, and hit it. */
const play: Act = (pet, action, want, world) => {
  const { wool } = pet;
  if (action.hitAt === undefined) {
    if (!woolIsHere(pet)) return true;
    const gap = Math.abs(wool.x - pet.x) - bodyOf(pet).reach - 1;
    runToWool(pet, want, gap);
    if (isOutOfReach(pet, world, gap)) return true;
    if ((gap < 1.5 || isAtEnd(pet, world)) && gap < STRETCHES && Math.abs(pet.vx) < 25) {
      action.hitAt = action.t + pickBetween(pet, 0.35, 0.8);
      action.way = Math.sign(wool.x - pet.x) || 1;
    }
    return action.t > 9;
  }
  const way = action.way ?? 1;
  want.look = { x: wool.x, y: wool.y, z: 6 };
  want.pose = "crouch";
  if (action.t < action.hitAt) {
    want.wiggle = Math.sin(action.t * 21) * 2.6;
    return false;
  }
  const { paw } = bodyOf(pet);
  const leg = nearPaw(pet);
  if (!action.isDone) want.paws = [{ leg, to: [wool.x + way * 3, wool.y - paw + 1, wool.z] }];
  // Where the paw really is: a leg is only so long, however far it reaches.
  const [x, y] = pet.joints[LEG[leg]!.first + 3]!;
  if (!action.isDone && Math.hypot(x - wool.x, y - wool.y) < woolSize(wool) + paw) {
    action.isDone = true;
    hitWool(pet, way, world);
  }
  return action.t > action.hitAt + 0.55;
};

/** From the middle of the body to the wool, when its nose is over it. */
const NOSE_REACHES = 5;

/** Goes to the wool, puts its head down and takes it in its mouth. */
const take: Act = (pet, action, want, world) => {
  if (!woolIsHere(pet)) return true;
  const { wool } = pet;
  const gap = Math.abs(wool.x - pet.x) - bodyOf(pet).reach - NOSE_REACHES;
  if (action.hitAt === undefined) {
    runToWool(pet, want, gap);
    if (isOutOfReach(pet, world, gap)) return true;
    if (gap < 1.5 && Math.abs(pet.vx) < 25) action.hitAt = action.t;
    return action.t > 9;
  }
  want.pose = "crouch";
  want.look = { x: wool.x, y: wool.y, z: wool.z };
  if (action.t < action.hitAt + 0.45) return false;
  // It may have rolled away in the meantime.
  if (gap > STRETCHES && !pet.hasWool) return true;
  pet.hasWool = true;
  return action.t > action.hitAt + 0.7;
};

/** Puts the wool down where it is, and is pleased with itself. */
const putDown: Act = (pet, action, want) => {
  want.pose = action.t < 0.4 ? "crouch" : "stand";
  if (action.t < 0.4) return false;
  pet.hasWool = false;
  want.isHappy = true;
  want.eyes = 0;
  return action.t > 1.1;
};

/** How far it rolls over to juggle: until its paws point up. */
const BELLY_UP = 1.3;
const JUGGLES_FROM = 1.2;

/** On its back, with the wool in the air: its paws keep it there until one of them misses. */
const juggle: Act = (pet, action, want, world) => {
  const { wool } = pet;
  const { t } = action;
  const lasts = JUGGLES_FROM + (action.for ?? 4);
  if (t === 0) {
    if (!pet.hasWool) return true;
    pet.yawGoal = facing(wayOf(pet), 0.35);
  }
  want.pose = "loaf";
  if (t < 0.45) return false;
  if (t > lasts + 1) return t > lasts + 1.9;
  want.flop = BELLY_UP;
  want.look = { x: wool.x, y: wool.y, z: wool.z };
  want.tilt = wayOf(pet) * 0.7;
  if (t < JUGGLES_FROM) return false;
  if (pet.hasWool) {
    pet.hasWool = false;
    tossWool(pet, 0);
  } else if (t < lasts && wool.vy < 0 && wool.y - woolSize(wool) < pawsHeight(pet)) tossWool(pet, pickBetween(pet, -2, 2));
  if (t < lasts || action.isDone) return false;
  action.isDone = true;
  hitWool(pet, wayOf(pet), world);
  return false;
};

/** Where its four paws are, on average, when they point up. */
const pawsHeight = (pet: Pet): number => LEG.reduce((sum, { first }) => sum + pet.joints[first + 3]![1], 0) / LEG.length;

/** Up again, and so that it comes down over its belly, `off` cm from the middle. */
function tossWool({ wool, x, seed }: Pet, off: number): void {
  const up = 95 + (seed % 30);
  Object.assign(wool, { vy: up, vx: (x + off - wool.x) / ((2 * up) / GRAVITY), vz: 0, still: 0 });
}

export const GAMES = { jump, travel, stalk, play, take, putDown, juggle };
