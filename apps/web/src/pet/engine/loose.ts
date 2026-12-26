/**
 * Loose: in your hand, thrown, or knocked over.
 *
 * Nothing is posed here. Every joint is a weight that flies by itself. What keeps them a pet: in each step its resting
 * shape is laid over the joints as well as it fits, turned and moved but never bent, and every joint is pulled towards
 * its place in it. That cannot stretch or fold up, and the pet keeps its speed and its spin.
 */
import { bodyOf } from "./animals";
import { type Chain, LOOSE, type LooseName, earJoints, limb } from "./bodies";
import { flyJoints, posedJoints } from "./joints";
import { type Hit, SAGS_OFF, harder, reachOf, stopAtWalls, strengthOf, stun } from "./crash";
import { type Loose, type Pet, chase, still } from "./pet";
import { CHEST, EAR_A, GRAVITY, HEAD, HIP, JOINTS, LEG, LEGS, NECK, STEP, TAIL, TIP_B, WEIGHT, middleOfWeight } from "./skeleton";
import { type World, lowestOf, surfaceAt, surfaceUnder } from "./surfaces";
import { flexTail } from "./tail";
import { type Axes, axesOf, eachAxis, turnAxes, turnBetween } from "./turning";
import { UP, type Vec, add, between, clamp, cross, dot, minus, mix, nearestTurn, scaled, size, unit } from "./vectors";
import { leaveFloor } from "./walking";

/** A pet that is loose right now. */
export type LoosePet = Pet & { loose: Loose };
export const isLoose = (pet: Pet): pet is LoosePet => pet.loose !== null;

/** The body is firm, the legs dangle, the tail only follows. */
const FIRM: readonly number[] = Array.from({ length: JOINTS }, (_, i) => (i <= TAIL ? 0.3 : i < LEGS ? 0.004 : [0.3, 0.09, 0.06, 0.05][(i - LEGS) % 4]!));

/** Kicks a second, and how far each bone of a leg swings. */
const KICKS = 1.25;

const KICK_SWINGS = [0.5, 0.65, 0.45];

/** One leg after the other, as if it still ran. */
const KICK_STARTS = [0, 0.5, 0.65, 0.15];

/** Most when it has just been lifted or is swung about. Then it gives in and hangs, with a lazy kick now and then. */
function wantsToKick(pet: LoosePet): number {
  const { t } = pet.loose;
  if (pet.limp || pet.loose.stun.left) return 0;
  if (!pet.hold) return timeToFloor(pet) > TURNS_WITHIN ? 0.7 : 0;
  const isSwung = Math.hypot(pet.hold.vx, pet.hold.vy) > 130;
  return t < 1.2 || isSwung ? 0.8 : Math.sin((t - 1.2) * 1.1) > 0.7 ? 0.5 : 0;
}

/** The resting shape of this moment: with legs that kick, and hips that swing the other way. */
function restNow(pet: LoosePet): readonly Vec[] {
  const body = bodyOf(pet);
  const { shape, kick, t } = pet.loose;
  const rest = body.shapes[shape];
  if (kick.at < 0.02) return rest;
  const joints = [...rest];
  LEG.forEach(({ front, side, first }, i) => {
    const beat = (t * KICKS + KICK_STARTS[i]!) * Math.PI * 2;
    const angles = LOOSE[shape][front ? "front" : "hind"].map((angle, k) => angle + Math.sin(beat - k * 0.9) * KICK_SWINGS[k]! * kick.at);
    const splay = (1 + Math.cos(beat)) * 0.35 * side * kick.at;
    limb(rest[first]!, body.bones, angles).forEach((joint, k) => { joints[first + k] = add(joint, [0, 0, splay * k]); });
  });
  return joints;
}

export function goLoose(pet: Pet, shape: LooseName): void {
  const across = minus(pet.joints[LEG[3]!.first]!, pet.joints[LEG[2]!.first]!);
  const along = unit(minus(pet.joints[CHEST]!, pet.joints[HIP]!));
  const side = unit(add(across, along, -dot(across, along)));
  // In the hanging shape the spine points up, in the falling one it points ahead.
  const turned: Axes = shape === "hang" ? [cross(along, side), along, side] : [along, cross(side, along), side];
  pet.loose = { shape, turned, spin: [0, 0, 0], touched: 0, t: 0, kick: still(0), level: pet.limp ? 0 : 0.7, stun: { left: 0, off: [0, 0, 0] } };
  Object.assign(pet, { ease: null, curl: still(0), flop: still(0), roll: { at: 0, v: 0, wheel: 0, quiet: 1, isOpening: false } });
  leaveFloor(pet);
}

/** Finds how the shape has to be turned to lie over the joints best, starting from how it lay a step ago. */
function fitShape(pet: LoosePet, weights: readonly number[]): Vec[] {
  const { loose, joints } = pet;
  const shape = restNow(pet);
  const middle = middleOfWeight(joints, weights);
  const shapeMiddle = middleOfWeight(shape, weights);
  let spread: Axes = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  joints.forEach((joint, i) => {
    const off = minus(joint, middle);
    const place = minus(shape[i]!, shapeMiddle);
    spread = eachAxis(spread, (sum, axis) => add(sum, off, weights[i]! * place[axis]));
  });
  const was = loose.turned;
  for (let pass = 0; pass < 4; pass++) {
    const by = loose.turned.reduce<Vec>((sum, axis, k) => add(sum, cross(axis, spread[k]!)), [0, 0, 0]);
    const fits = Math.abs(loose.turned.reduce((sum, axis, k) => sum + dot(axis, spread[k]!), 0)) + 1e-6;
    loose.turned = turnAxes(loose.turned, scaled(by, 1 / fits));
  }
  loose.spin = was.reduce<Vec>((sum, axis, k) => add(sum, cross(axis, loose.turned[k]!), 0.5 / STEP), [0, 0, 0]);
  return levelHead(pet, shape.map((place) => loose.turned.reduce<Vec>((sum, axis, k) => add(sum, axis, place[k]! - shapeMiddle[k]!), middle)));
}

/** However the body hangs or tumbles, the head tries to stay the right way up. Real cats turn the head round first too. */
function levelHead(pet: LoosePet, goals: Vec[]): Vec[] {
  if (pet.limp || pet.loose.stun.left) return goals;
  pet.loose.level = Math.min(0.7, pet.loose.level + 4 * STEP);
  const level = axesOf(mix(pet.yawGoal, Math.PI / 2, 0.35), 0);
  const [ahead, , across] = eachAxis(level, (axis, k) => unit(between(pet.loose.turned[k], axis, pet.loose.level)));
  const side = unit(add(across, ahead, -dot(across, ahead)));
  goals[HEAD] = add(add(goals[NECK]!, ahead, 3), cross(side, ahead), 4);
  goals.splice(EAR_A, 4, ...earJoints(bodyOf(pet).ear, goals[HEAD], ahead, side));
  return goals;
}

function pullToShape(pet: LoosePet): Vec[] {
  const isHeld = Boolean(pet.hold);
  const weights = isHeld ? WEIGHT.map((weight, i) => (i === NECK ? 16 : weight)) : WEIGHT;
  const goals = fitShape(pet, weights);
  // A kicking leg is not a dangling one: its muscles pull.
  const firm = (i: number): number => (i >= LEGS && (i - LEGS) % 4 ? mix(FIRM[i]!, 0.2, clamp(pet.loose.kick.at, 0, 1)) : FIRM[i]!);
  const strength = strengthOf(pet.loose);
  // However limp it is, a skull does not bend: its ears stay where they are on it.
  const onHead = minus(pet.joints[HEAD]!, goals[HEAD]!);
  const pulls = goals.map((goal, i) => (strength < 1 && i >= EAR_A && i <= TIP_B ? minus(add(goal, onHead), pet.joints[i]!) : scaled(minus(goal, pet.joints[i]!), firm(i) * strength)));
  // Muscles cannot push the pet through the air: together their pulls have to come to nothing.
  const push: Vec = isHeld ? [0, 0, 0] : middleOfWeight(pulls);
  pet.joints = pet.joints.map((joint, i) => minus(add(joint, pulls[i]!), push));
  for (let pass = 0; pass < 4; pass++) bodyOf(pet).chains.forEach((bone) => tie(pet.joints, bone));
  return goals;
}

function tie(joints: Vec[], [a, b, length]: Chain): void {
  const line = minus(joints[b]!, joints[a]!);
  const off = (size(line) - length) / (size(line) || 1);
  const share = WEIGHT[b]! / (WEIGHT[a]! + WEIGHT[b]!);
  joints[a] = add(joints[a]!, line, off * share);
  joints[b] = add(joints[b]!, line, -off * (1 - share));
}

export function follow(joints: Vec[], parent: number, child: number, length: number): void {
  joints[child] = add(joints[parent]!, unit(minus(joints[child]!, joints[parent]!)), length);
}

/** Whatever its shape springs back with, and its turn round pushes off with, the soft body takes up: once it has hit a wall it falls beside it. */
function sagOffWall(pet: LoosePet): void {
  const { off } = pet.loose.stun;
  // Off the ceiling it just falls. Without a wall `off` is nothing, and so is this.
  if (!off[1]) shove(pet, scaled(off, Math.min(0, SAGS_OFF - dot(speedOf(pet), off))));
}

/** Moves all of it back in, as it is and as fast as it is. */
function stayInside(pet: LoosePet, { left, right }: World): void {
  const { thick } = bodyOf(pet);
  const [past, before] = [Math.max(0, ...pet.joints.map(([x], i) => x + reachOf(thick, i) - right)), Math.max(0, ...pet.joints.map(([x], i) => left + reachOf(thick, i) - x))];
  const by: Vec = [before - past, 0, 0];
  if (!by[0]) return;
  pet.joints = pet.joints.map((joint) => add(joint, by));
  pet.before = pet.before.map((joint) => add(joint, by));
}

/** Floor and walls push the joints out, no faster than this in one step, and take speed away. */
const PUSH_OUT = 0.8;

function touchRoom(pet: LoosePet, world: World): void {
  let isTouching = false;
  let hardest: Hit | null = null;
  const { thick } = bodyOf(pet);
  pet.joints.forEach((joint, i) => {
    const speed = minus(joint, pet.before[i]!);
    const low = pet.floor + thick[i]! - joint[1];
    if (low > 0) {
      isTouching = true;
      joint[1] += Math.min(low, PUSH_OUT);
      speed[1] = speed[1] < -0.3 ? -speed[1] * 0.25 : Math.max(0, speed[1]);
      speed[0] *= 0.965;
      speed[2] *= 0.965;
    }
    hardest = harder(hardest, stopAtWalls(joint, speed, world, reachOf(thick, i)));
    pet.before[i] = minus(joint, speed);
  });
  pet.loose.touched = isTouching ? pet.loose.touched + STEP : 0;
  if (pet.hold) return;
  if (hardest) stun(pet.loose, hardest, timeToFloor(pet) - TURNS_WITHIN);
  sagOffWall(pet);
}

export const speedOf = (pet: Pet): Vec => scaled(middleOfWeight(pet.joints.map((joint, i) => minus(joint, pet.before[i]!))), 1 / STEP);

/** Gives every joint the same extra speed. */
export const shove = (pet: Pet, speed: Vec): void => { pet.before = pet.before.map((joint) => add(joint, speed, -STEP)); };

/** Changes how the whole pet spins, by `share` of the way to `spin`. */
function spinTo(pet: LoosePet, spin: Vec, share: number): void {
  const change = scaled(minus(spin, pet.loose.spin), share);
  const middle = pet.hold ? pet.joints[NECK]! : middleOfWeight(pet.joints);
  pet.before = pet.before.map((joint, i) => add(joint, cross(change, minus(pet.joints[i]!, middle)), -STEP));
}

/** Nose down by this much when it lands, so that the front paws are always the first to touch. */
const LANDS_DIPPED = 0.55;

/** A falling pet needs this long, in seconds, to turn round. Before that it just flies and tumbles. */
const TURNS_WITHIN = 0.42;

function timeToFloor(pet: Pet): number {
  const height = Math.max(0, middleOfWeight(pet.joints)[1] - pet.floor - bodyOf(pet).landsAt);
  const [, up] = speedOf(pet);
  return (up + Math.sqrt(up ** 2 + 2 * GRAVITY * height)) / GRAVITY;
}

/** Let go too low to turn round, it kicks itself up first, as high as the turn needs. */
export function kickOff(pet: Pet): void {
  const height = middleOfWeight(pet.joints)[1] - pet.floor - bodyOf(pet).landsAt;
  const up = (GRAVITY * TURNS_WITHIN) / 2 - height / TURNS_WITHIN;
  shove(pet, [0, Math.max(0, up - speedOf(pet)[1]), 0]);
  // A fright: the tail is a bottle brush for a while.
  pet.fluff.at = 1.9;
}

/** Nothing holds it any more: it falls onto what is under it, with the speed it has. */
export function fall(pet: Pet, world: World): void {
  pet.floor = surfaceUnder(world.surfaces, pet.x, middleOfWeight(pet.joints)[1])?.y ?? lowestOf(world.surfaces);
  kickOff(pet);
  pet.plan = [{ do: "land", t: 0 }];
}

/** The righting reflex: turns as fast as it must to have its front paws under it in time. */
function rightItself(pet: LoosePet): void {
  const left = timeToFloor(pet);
  if (left > TURNS_WITHIN) return;
  const off = turnBetween(pet.loose.turned, axesOf(pet.yawGoal, LANDS_DIPPED));
  const speed = Math.min(34, size(off) / Math.max(0.03, left * 0.5));
  spinTo(pet, scaled(unit(off), speed), 45 * STEP);
}

export function moveLoose(pet: LoosePet, world: World): void {
  const { loose, hold } = pet;
  loose.t += STEP;
  loose.stun.left = Math.max(0, loose.stun.left - STEP);
  chase(loose.kick, wantsToKick(pet), 5);
  flyJoints(pet, hold ? 0.996 : 0.9995);
  if (hold) pet.joints[NECK] = [hold.x, hold.y, pet.z];
  // On a line, whatever swings out of it comes back.
  else if (!world.depth) shove(pet, [0, 0, ((pet.lane - middleOfWeight(pet.joints)[2]) * 60 - speedOf(pet)[2] * 12) * STEP]);
  const goals = pullToShape(pet);
  touchRoom(pet, world);
  // However hard it is pulled about, no bone is ever seen to stretch.
  for (const [a, b, length] of bodyOf(pet).chains) follow(pet.joints, a, b, length);
  // Its own bones may have pushed its head through a wall.
  if (!hold) stayInside(pet, world);
  flexTail(pet, goals, () => 0.035);
  if (hold) {
    pet.joints[NECK] = [hold.x, hold.y, pet.z];
    // It keeps its face to you while it swings, and wriggles to get free.
    const wriggle = Math.sin(loose.t * KICKS * Math.PI) * 0.3 * loose.kick.at;
    spinTo(pet, scaled(turnBetween(loose.turned, axesOf(pet.yawGoal + wriggle, 0)), 6), 9 * STEP);
  } else if (!pet.limp && !loose.stun.left) rightItself(pet);
  followJoints(pet, world);
  if (hold || pet.limp || loose.stun.left) return;
  const isUpright = size(turnBetween(loose.turned, axesOf(pet.yawGoal, LANDS_DIPPED))) < 0.6;
  const front = lowestPaw(pet, true);
  if (isUpright && front < pet.floor + bodyOf(pet).paw + 0.1 && front <= lowestPaw(pet, false)) standUp(pet);
  // Something was in the way: up and round once more.
  else if (loose.touched > 0.15) kickOff(pet);
}

const lowestPaw = (pet: Pet, isFront: boolean): number =>
  Math.min(...LEG.filter(({ front }) => front === isFront).map(({ first }) => pet.joints[first + 3]![1]));

/** While it is loose the body goes where the joints go. */
function followJoints(pet: Pet, world: World): void {
  const [hips, chest] = [pet.joints[HIP]!, pet.joints[CHEST]!];
  pet.x = (hips[0]! + chest[0]!) / 2;
  if (!pet.hold) pet.z = (hips[2]! + chest[2]!) / 2;
  Object.assign(pet.hip, { y: hips[1]!, vy: 0 });
  Object.assign(pet.chest, { y: chest[1]!, vy: 0 });
  pet.vx = pet.vz = 0;
  LEG.forEach(({ first }, i) => { pet.legs[i]!.at = add(pet.joints[first + 3]!, UP, -bodyOf(pet).paw); });
  // In your hand it passes in front of everything there is to stand on.
  if (pet.hold) return void (pet.floor = lowestOf(world.surfaces));
  const here = surfaceAt(world.surfaces, pet.x, pet.floor, 0);
  // It lands on something higher only when it comes down on it with all of its body, not when half of it already hangs below.
  const lowest = Math.min(...pet.joints.filter((_, i) => i <= CHEST || i >= LEGS).map((joint) => joint[1]));
  const under = surfaceUnder(world.surfaces, pet.x, lowest + 5);
  if (under && (!here || (under.y > pet.floor && speedOf(pet)[1] < 0))) pet.floor = under.y;
}

/** The front paws are down: the legs take the weight, and the speed it came with is run off. */
function standUp(pet: LoosePet): void {
  const [ahead] = pet.loose.turned;
  const joints = pet.joints;
  const [vx, , vz] = speedOf(pet);
  const fallOf = (joint: number): number => clamp((joints[joint]![1] - pet.before[joint]![1]) / STEP, -420, 100);
  Object.assign(pet, { vx, vz, turn: 0, loose: null, yaw: nearestTurn(pet.yawGoal, Math.atan2(ahead[2], ahead[0])) });
  pet.hip.vy = fallOf(HIP);
  pet.chest.vy = fallOf(CHEST);
  pet.head.height = { at: pet.chest.y, v: pet.chest.vy };
  pet.legs.forEach((leg) => {
    leg.mode = leg.at[1] < pet.floor + 0.6 ? "down" : "air";
    if (leg.mode === "down") leg.at[1] = pet.floor;
  });
  const wanted = posedJoints(pet);
  pet.ease = { t: 0, off: joints.map((joint, i) => minus(joint, wanted[i]!)) };
}
