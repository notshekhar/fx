/** What your threads do to a pet: it works along, calls you when one needs you, and is glad or sorry when one ends. */
import { type Act, speak, tread } from "./actions";
import { bodyOf } from "./animals";
import { YOU, facing, nearPaw, puff, wavingPaw, wayOf } from "./expressions";
import type { Pet, Plan } from "./pet";
import { during } from "./vectors";

/** Types along on a keyboard only it can see. */
const work: Act = (pet, action, want) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 0.7);
  want.pose = "knead";
  want.isTreading = true;
  // Eyes on its paws, and now and then a look up at you.
  const looksUp = action.t % 3 > 2.4;
  want.look = looksUp ? YOU : null;
  want.nod = looksUp ? 0 : -0.32 + Math.sin(action.t * 7) * 0.03;
  if (action.t > 0.6 && !looksUp) tread(pet, want, action.t, 13, 2.6);
  return action.t > (action.for ?? 6) || pet.mood !== "working";
};

/** Asked too often is no better than not at all: it calls quickly at first, and then only now and then. */
const callsAgainIn = (t: number): number => (t < 12 ? 2.6 : 9);
/** One that follows your pointer calls only for this long: it has somewhere to be. */
const CALLS_WHILE_FOLLOWING = 5;

/** Sits down facing you, waves a paw and says something, until you have answered. */
const call: Act = (pet, action, want, world) => {
  if (action.t === 0) pet.yawGoal = facing(wayOf(pet), 1.05);
  pet.hasCalled = true;
  want.pose = "sit";
  want.look = YOU;
  want.eyes = 1.12;
  want.tilt = Math.sin(action.t * 1.8) * 0.2;
  action.next ??= 0.4;
  speak(pet, action, want, bodyOf(pet).voice);
  const since = action.t - action.next;
  if (since > 0 && since < 1.4) want.paws = [{ leg: nearPaw(pet), quick: 0.05, to: wavingPaw(pet, nearPaw(pet), action.t) }];
  if (since > callsAgainIn(action.t)) {
    action.next = action.t;
    action.isDone = false;
  }
  return pet.mood !== "needsYou" || (world.depth > 0 && action.t > CALLS_WHILE_FOLLOWING);
};

const cheer: Act = (pet, action, want) => {
  want.pose = "sit";
  want.look = YOU;
  want.isHappy = true;
  want.eyes = 0;
  want.nod = 0.15;
  want.tilt = Math.sin(action.t * 5) * 0.3;
  return action.t > 2.4;
};

/** Shakes its head and lies down for a moment. */
const mope: Act = (pet, action, want) => {
  want.pose = action.t < 0.9 ? "stand" : "loaf";
  want.nod = -0.35 * during(action.t, 0.7, 1.4);
  want.eyes = action.t < 0.9 ? 1 : 0.5;
  if (action.t < 0.8) want.shake = Math.sin(action.t * 22) * 0.35;
  if (!action.isDone) {
    action.isDone = true;
    puff(pet, "?!");
  }
  return action.t > 4.5;
};

export const MOODS = { work, call, cheer, mope };

const REACTIONS: Record<"done" | "failed", readonly Plan[]> = {
  done: [{ do: "jump", high: 20 }, { do: "cheer" }],
  failed: [{ do: "mope" }],
};

/** What your threads make it do right now, or null when they leave it to its own ideas. */
export function reactionOf(pet: Pet): readonly Plan[] | null {
  if (pet.news) {
    const plan = REACTIONS[pet.news];
    pet.news = null;
    return plan;
  }
  return pet.mood === "needsYou" && !pet.hasCalled ? [{ do: "call" }] : null;
}
