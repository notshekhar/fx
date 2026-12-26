/** A cardboard box. No cat can leave one alone: it hops in, ducks, jumps up again, and hops out. */
import type { Act } from "./actions";
import { YOU, facing, puff, wayOf } from "./expressions";
import type { Pet, Plan } from "./pet";
import { STEP } from "./skeleton";
import { type World, roomOf } from "./surfaces";

export interface Box {
  readonly x: number;
  readonly z: number;
  readonly floor: number;
  t: number;
  /** Seconds since the pet had enough of it. */
  leaving: number;
}

/** In cm. */
export const BOX = { wide: 29, deep: 17, high: 10.5 } as const;
/** So long until it is gone. The pet has to be out of it by then. */
export const BOX_LEAVES = { from: 0.9, to: 1.4 } as const;
/** From where the pet is to the middle of the box, and as far out again. */
const HOPS = 36;
/** Over the rim, with its paws tucked in. */
const HOPS_OVER = 21;

/** Whether there is room for a box over there, and for the pet behind it, and nothing lies there. */
function fits(pet: Pet, world: World, way: number): boolean {
  const [from, to] = roomOf(pet, world);
  const [middle, end] = [pet.x + way * HOPS, pet.x + way * HOPS * 2];
  return Math.min(middle, end) >= from && Math.max(middle, end) <= to && Math.abs(pet.wool.x - middle) > BOX.wide;
}

export function moveBox(pet: Pet): void {
  const { box } = pet;
  if (!box) return;
  box.t += STEP;
  if (!pet.plan.some((action) => action.do === "box" || action.do === "hide")) box.leaving += STEP;
  if (box.leaving > BOX_LEAVES.to || Math.abs(box.floor - pet.floor) > 1) pet.box = null;
}

/** Between the walls, or on its way over them. */
export const isInBox = ({ box, x, loose, hold }: Pet): boolean => box !== null && !loose && hold?.what !== "pet" && Math.abs(x - box.x) < BOX.wide / 2 + 5;

/** There it is, all at once. It has a good look at it, and in it goes. */
const box: Act = (pet, action, want, world) => {
  if (action.t === 0) {
    const way = [wayOf(pet), -wayOf(pet)].find((one) => fits(pet, world, one));
    if (!way) return true;
    pet.box = { x: pet.x + way * HOPS, z: pet.z, floor: pet.floor, t: 0, leaving: 0 };
    pet.yawGoal = facing(way);
  }
  const at = pet.box;
  if (!at) return true;
  want.look = { x: at.x, y: at.floor + BOX.high, z: at.z + 5 };
  want.eyes = 1.18;
  if (action.t > 0.7) want.tilt = 0.32;
  if (action.t < 1.6) return false;
  const way = Math.sign(at.x - pet.x) || 1;
  const next: Plan[] = [{ do: "jump", x: at.x, high: HOPS_OVER }, { do: "hide" }, { do: "jump", x: at.x + way * HOPS, high: HOPS_OVER }];
  pet.plan.splice(1, 0, ...next.map((plan) => ({ ...plan, t: 0 })));
  return true;
};

/** When it is down in the box, and when it is up: seconds until each change, beginning with up. */
const DUCKS = [0.9, 2.3, 3.5, 4.8, 6.2] as const;

const hide: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 1.15);
  const { t } = action;
  const turn = DUCKS.findIndex((until) => t < until);
  const isDown = turn % 2 === 1;
  want.look = YOU;
  want.pose = isDown ? "crouch" : "sit";
  // Only ears and eyes over the rim. It thinks nobody can see it.
  if (isDown) want.dip = 1.4;
  else if (turn > 0) Object.assign(want, { isHappy: true, eyes: 1.15, tilt: turn === 2 ? 0.25 : -0.25 });
  if (turn === 2 && !action.isDone) {
    action.isDone = true;
    puff(pet, "boo!");
  }
  return turn < 0;
};

export const BOX_GAMES = { box, hide };
