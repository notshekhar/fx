/** What rabbits, foxes and red pandas do, and nobody else. */
import type { Act } from "./actions";
import { YOU, facing, nearPaw, puff, wayOf } from "./expressions";
import { forwardOf, homeOf } from "./frame";
import { jump } from "./leap";
import type { Pet, Want } from "./pet";
import { LEG } from "./skeleton";
import { UP, add, during } from "./vectors";
import { onHindLegs, pawAt } from "./upright";

/** So glad that it has to jump, and its head and its behind go different ways in the air. */
const binky: Act = (pet, action, want, world) => {
  const isOver = jump(pet, action, want, world);
  if (!pet.inAir) return isOver;
  const twist = Math.sin(pet.step * 0.11);
  want.wiggle = twist * 4;
  want.shake = twist * -0.7;
  want.isHappy = true;
  return isOver;
};

const THUMPS = [0.9, 1.7, 2.3];
const LIFTS_FOR = 0.24;

/** It has heard something. A hind foot tells everybody. */
const thump: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.5);
  want.eyes = 1.2;
  want.look = t < 2.8 ? { x: pet.x + wayOf(pet) * 90, y: pet.floor + 26, z: pet.z + 30 } : YOU;
  want.pose = "sit";
  const next = action.tries ?? 0;
  const at = THUMPS[next];
  if (at === undefined || t < at - LIFTS_FOR) return t > 4;
  const leg = nearPaw(pet) + 2;
  const isComingDown = t > at - 0.05;
  want.paws = [{ leg, quick: isComingDown ? 0.4 : 0.14, to: add(add(homeOf(pet, leg), forwardOf(pet), 1), UP, isComingDown ? 0 : 6.4) }];
  if (t < at) return false;
  action.tries = next + 1;
  const [x, , z] = homeOf(pet, leg);
  pet.puffs.push({ says: "hit", x, y: pet.floor, z, t: 1.2, way: 0 });
  pet.hip.vy += 26;
  puff(pet, "thump");
  return false;
};

/** From behind the ears down over the nose, with both paws at once. */
const WIPES = 5.2;

const washFace: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 1.05);
  want.look = YOU;
  return onHindLegs(pet, action, want, 4.4, (up) => {
    const part = (1 + Math.cos(up * WIPES)) / 2;
    want.eyes = up < 3.6 ? 0 : 1;
    if (up > 3.6) return;
    want.nod = -0.32 + part * 0.2;
    want.paws = [0, 1].map((leg) => ({ leg, quick: 0.16, to: pawAt(pet, leg, [6.6, 2.4 + part * 6.4, 2.2 + part * 1.4]) }));
  });
};

/** Head to one side, and to the other: that is how it hears exactly where the mouse is, under the snow or under your windows. */
const listen: Act = (pet, action, want) => {
  const { t } = action;
  const x = action.x ?? pet.x;
  if (t === 0) pet.yawGoal = facing(Math.sign(x - pet.x) || 1, 0.4);
  want.look = { x, y: pet.floor, z: pet.z + 6 };
  want.eyes = 1.15;
  want.tilt = [0.1, 0.5, -0.5, 0.4][Math.min(3, Math.floor(t / 0.65))]!;
  want.pose = t > 1.9 ? "crouch" : "stand";
  return t > 2.5;
};

/** It has thought of something, and it will not tell you what. */
const cackle: Act = (pet, action, want) => {
  const { t } = action;
  if (t === 0) pet.yawGoal = facing(wayOf(pet), 0.8);
  want.pose = "sit";
  want.look = YOU;
  if (t < 0.6 || t > 3) return t > 3.8;
  want.eyes = 0;
  want.isHappy = true;
  want.ears = 0.7;
  want.mouth = 0.45 + Math.sin(t * 26) * 0.35;
  want.nod = 0.12 + Math.sin(t * 26) * 0.09;
  if (t > (action.next ?? 0.7)) {
    action.next = t + 0.9;
    puff(pet, "hehehe");
  }
  return false;
};

/** Up on its hind legs with both arms in the air. It is as large as it can be, and it is not large. */
const armsUp: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 1.15);
  want.look = YOU;
  want.eyes = 1.15;
  return onHindLegs(pet, action, want, 3.8, (up) => {
    const raised = during(up, 0, 0.35) * (1 - during(up, 3.2, 3.6));
    want.paws = raisedPaws(pet, raised, up);
    want.lean = Math.sin(up * 3.2) * 1.1;
    want.mouth = during(up, 0.4, 0.5) * (1 - during(up, 1.2, 1.4)) * 0.8;
    if (up > 2) want.tilt = 0.26;
    if (action.isDone || up < 0.45) return;
    action.isDone = true;
    puff(pet, "rawr!");
  });
};

const raisedPaws = (pet: Pet, raised: number, t: number): NonNullable<Want["paws"]> =>
  [0, 1].map((leg) => ({ leg, quick: 0.09, to: pawAt(pet, leg, [2.6, -3 + raised * 8.4 + Math.sin(t * 9) * 0.6 * raised, 3 + raised * 5 + LEG[leg]!.side * 0.2]) }));

export const WILD_TRICKS = { binky, thump, washFace, listen, cackle, armsUp };
