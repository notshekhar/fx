/** What a pet does on its hind legs. It sits, pushes itself up, and from then on its weight has to stay over its feet. */
import type { Act } from "./actions";
import { bodyOf } from "./animals";
import { YOU, facing, puff, wayOf } from "./expressions";
import { forwardOf, homeOf, sideOf } from "./frame";
import type { Action, Pet, Want } from "./pet";
import { CHEST, LEG } from "./skeleton";
import { UP, type Vec, add, during } from "./vectors";

/** It gathers its hind feet under it before it goes up. */
const GATHERS = 0.55;
const RISES = 0.5;
/** And it is down again on all four this long after it lets go. */
const COMES_DOWN = 0.75;

/** A front paw, counted from the chest: forward, up, and out to its own side. */
export function pawAt(pet: Pet, leg: number, [ahead, up, out]: Vec): Vec {
  const across = add(add(pet.joints[CHEST]!, forwardOf(pet), ahead), sideOf(pet), LEG[leg]!.side * out * bodyOf(pet).girth);
  return add(across, UP, up - bodyOf(pet).paw);
}

/** Forepaws that nobody needs hang down in front of the chest, bent at the wrist. */
const HANGING: Vec = [4.2, -4.4, 2];

/**
 * Up, upright until `until`, and down again on its front paws. While it is up `act` gets the seconds since then.
 * True when it is back on all four.
 */
export function onHindLegs(pet: Pet, action: Action, want: Want, until: number, act: (up: number) => void): boolean {
  const { t } = action;
  const top = GATHERS + RISES;
  want.pose = "sit";
  if (t < GATHERS) {
    // Down into the haunches first: that is where the push comes from.
    want.dip = during(t, 0.3, GATHERS) * 1.4;
    return false;
  }
  if (t > top + until) return t > top + until + COMES_DOWN;
  want.pose = "rear";
  want.paws = [0, 1].map((leg) => ({ leg, quick: 0.05, to: pawAt(pet, leg, HANGING) }));
  // Nobody stands still on two legs.
  want.lean = Math.sin(t * 2.1) * 0.5;
  if (t > top) act(t - top);
  return false;
}

/** To see further: one way, the other way, and then you. */
export const lookOut: Act = (pet, action, want) => {
  const way = wayOf(pet);
  if (action.t === 0) pet.yawGoal = facing(way, 0.6);
  want.eyes = 1.12;
  const far = (side: number) => ({ x: pet.x + side * 80, y: pet.floor + 22, z: pet.z + 35 });
  want.look = far(way);
  return onHindLegs(pet, action, want, 4, (up) => {
    if (up < 1.3) return;
    want.look = up < 2.8 ? far(-way) : YOU;
    // The body turns a little after the head.
    want.lean = (want.lean ?? 0) - during(up, 1.3, 1.9) * way * 0.7;
    if (up > 2.8) want.tilt = 0.26;
  });
};

/** Seconds from one step to the next. */
const BEAT = 0.46;
const STEPS = 12;
/** On these steps it throws both paws in the air. */
const isCheer = (step: number): boolean => step % 4 === 3;

/** Steps from one hind foot to the other. The hips go over the foot that stands before the other one leaves the floor. */
export const dance: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 1.15);
  want.look = YOU;
  want.isHappy = true;
  return onHindLegs(pet, action, want, STEPS * BEAT, (up) => {
    const step = Math.floor(up / BEAT);
    const part = up / BEAT - step;
    const side = step % 2 ? 1 : -1;
    want.eyes = isCheer(step) ? 0 : 1;
    want.wiggle = side * 2.1;
    want.lean = side * 0.7;
    want.tilt = side * -0.16;
    want.dip = Math.cos(part * Math.PI * 2) * 0.55;
    want.paws = [...swungPaws(pet, side, isCheer(step)), ...liftedFoot(pet, side, part)];
    if (step !== action.next) {
      action.next = step;
      if (!isCheer(step)) puff(pet, step % 2 ? "♪" : "♫");
    }
  });
};

/** Arms swing against the hips. */
const swungPaws = (pet: Pet, side: number, isUp: boolean): NonNullable<Want["paws"]> => [0, 1].map((leg) => {
  const isAcross = LEG[leg]!.side === side;
  const to: Vec = isUp ? [2, 3.4, 8.2] : isAcross ? [5, 1, 3.6] : [2.4, -3, 6];
  return { leg, quick: 0.05, to: pawAt(pet, leg, to) };
});

function liftedFoot(pet: Pet, side: number, part: number): NonNullable<Want["paws"]> {
  const height = Math.sin(during(part, 0.2, 0.95, (x) => x) * Math.PI) * 2.6;
  if (height < 0.05) return [];
  const leg = LEG[2]!.side === side ? 3 : 2;
  return [{ leg, quick: 0.14, to: add(homeOf(pet, leg), UP, height) }];
}

export const UPRIGHT_TRICKS = { lookOut, dance };
