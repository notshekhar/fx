/** Small things a pet does with its face, and which way it turns to be seen. */
import { bodyOf } from "./animals";
import { type Action, type Look, type Pet, type Puff, type Want, chance, pickBetween } from "./pet";
import { forwardOf, sideOf } from "./frame";
import { HEAD, LEG } from "./skeleton";
import { UP, type Vec, add } from "./vectors";

const FACE = 0.22;

export const facing = (way: number, turned = FACE): number => (way > 0 ? turned : Math.PI - turned);

export const wayOf = (pet: Pet): 1 | -1 => (Math.cos(pet.yawGoal) >= 0 ? 1 : -1);

/** The paw nearest to you, so that what it does can be seen. */
export const nearPaw = (pet: Pet): 0 | 1 => (Math.cos(pet.yaw) >= 0 ? 1 : 0);

/** Where a front paw is that waves, beside its face. In front of it nobody would see it: it has the same colour. */
export function wavingPaw(pet: Pet, leg: number, t: number): Vec {
  const waves = Math.sin(t * 10);
  const beside = add(add(pet.joints[HEAD]!, sideOf(pet), LEG[leg]!.side * (10 + waves * 2.4)), forwardOf(pet), 2.5);
  return add(beside, UP, -3.4 - Math.abs(waves) * 0.8);
}

export const YOU: Look = { x: 0, y: 14, z: 80, isBeside: true };

/** Looks around: at you, along the floor, up at the thread. */
export function glance(pet: Pet, action: Action): Look {
  if (action.t >= (action.glanceAt ?? 0)) {
    action.glancedAt = action.t;
    action.glanceAt = action.t + pickBetween(pet, 1.1, 2.8);
    action.tilt = (chance(pet) < 0.5 ? -1 : 1) * pickBetween(pet, 0.15, 0.42);
    const way = wayOf(pet);
    const places: Look[] = [YOU, { x: pet.x + way * 60, y: pet.floor + 12, z: pet.z + 25 }, { x: pet.x + way * 25, y: pet.floor + 60, z: pet.z + 25 }, { x: pet.x - way * 10, y: pet.floor + 14, z: pet.z + 50 }];
    action.glance = places[Math.floor(chance(pet) * places.length)]!;
  }
  return action.glance ?? YOU;
}

/** Looking at you: head to one side, then a slow blink, which is how pets say that they like you. */
export function adore({ t, glancedAt = 0, tilt = 0.3 }: Action, want: Want): void {
  want.tilt = tilt;
  const looked = t - glancedAt;
  if (looked > 0.8 && looked < 1.4) want.eyes = 0.1;
}

export function dream(pet: Pet, action: Action): void {
  if (action.t < (action.next ?? 1.6)) return;
  action.next = action.t + 1.5;
  puff(pet, "z");
}

/** A word that is still there when the next one comes goes on from this second of its life, in which it is nearly gone. */
const MAKES_ROOM = 1.5;

const isWord = ({ says }: Puff): boolean => says.length > 1 && says !== "hit" && says !== "dust";

/** Over the tips of its ears, however long they are. */
function wordsHeight(pet: Pet): number {
  const { base, tip } = bodyOf(pet).ear;
  return Math.max(11, base[1] + tip[1] + 1);
}

export function puff(pet: Pet, says: string): void {
  const head = pet.joints[HEAD]!;
  if (says.length > 1) for (const said of pet.puffs.filter(isWord)) said.t = Math.max(said.t, MAKES_ROOM);
  pet.puffs.push({ says, x: head[0] + pickBetween(pet, -4, 4), y: head[1] + wordsHeight(pet), z: head[2], t: 0, way: pickBetween(pet, -1, 1) });
}
