/** What each animal is like: what it says about itself, how fast it lives, what it loves to do, and what only it does. */
import type { PetKind } from "./animals";
import type { Pet, Plan } from "./pet";

/** Everything a pet may think of doing when nobody tells it anything (ideas.ts). */
export type IdeaName =
  | "walk" | "trot" | "run" | "jump" | "hops" | "zoomies" | "sniff" | "tumble" | "peek"
  | "rollOver" | "hunt" | "bubbles" | "box" | "pushUps" | "hello" | "dance" | "lookOut" | "dig" | "scratch" | "sneeze" | "groom" | "knead" | "chaseTail" | "stretch" | "meow"
  | "look" | "sit" | "loaf" | "sleep"
  | "goHome" | "travel" | "fetch" | "stalk" | "play" | "juggle" | "visitWool" | "work";

/** Something that belongs to this animal, or to all of its family. */
export interface Habit {
  readonly name: string;
  readonly weight: number;
  /** It goes somewhere with this one, so a pet that follows you leaves it out. */
  readonly roams?: boolean;
  /** `x` is where it is, and `way` the way it looks: 1 is right. */
  readonly plan: (at: { readonly x: number; readonly way: 1 | -1 }) => readonly Plan[];
}

export interface Nature {
  /** For whoever picks an animal in the settings. */
  readonly about: string;
  /** How fast it goes about things: 1 is a plain cat. */
  readonly brisk: number;
  /** How much more, or less, it likes an idea than others do. */
  readonly likes: Partial<Record<IdeaName, number>>;
  readonly habits: readonly Habit[];
  /** What it says when you stroke it. */
  readonly melts: string;
  /** What it does when one of your threads is done. */
  readonly joy: readonly Plan[];
  /** Its legs run while it dreams. */
  readonly runsInDreams?: boolean;
}

const spook: Habit = { name: "spook", weight: 1.6, roams: true, plan: () => [{ do: "spook" }, { do: "groom", for: 2.6 }] };
const chatter: Habit = { name: "chatter", weight: 1.6, plan: () => [{ do: "chatter" }] };
const rub: Habit = { name: "rub", weight: 2, plan: () => [{ do: "rub" }] };
const yawn: Habit = { name: "yawn", weight: 1.2, plan: () => [{ do: "yawn" }] };
const playBow: Habit = { name: "playBow", weight: 3.5, plan: () => [{ do: "playBow" }] };
const wonder: Habit = { name: "wonder", weight: 2.4, plan: () => [{ do: "wonder" }] };
const washFace: Habit = { name: "washFace", weight: 4, plan: () => [{ do: "washFace" }] };

/** Said louder, or done more, by one of the family. */
const more = (habit: Habit, times: number): Habit => ({ ...habit, weight: habit.weight * times });

const JUMPS_FOR_JOY: readonly Plan[] = [{ do: "jump", high: 20 }, { do: "cheer" }];

const CAT: Pick<Nature, "brisk" | "melts" | "joy"> = { brisk: 1, melts: "prrr", joy: JUMPS_FOR_JOY };
/** Dogs do not stalk, juggle or fit into boxes. They fetch. */
const DOG_LIKES: Nature["likes"] = { fetch: 2.5, play: 1.4, sniff: 2.4, dig: 1.6, chaseTail: 1.8, stalk: 0, box: 0.3, juggle: 0.3, peek: 0.4, loaf: 0.3, hunt: 0.6 };
const DOG: Pick<Nature, "brisk" | "melts" | "joy" | "runsInDreams"> = { brisk: 1.15, melts: "hehe", joy: [{ do: "chaseTail" }, { do: "playBow" }], runsInDreams: true };

export const NATURES: Record<PetKind, Nature> = {
  black: {
    ...CAT, about: "A hunter of the night. Creeps up on things, and is spooked by nothing at all.",
    likes: { stalk: 3, hunt: 2.6, peek: 2, lookOut: 1.5, dance: 0.4, pushUps: 0.3 },
    habits: [more(spook, 2.2), more(chatter, 1.6), rub],
  },
  ginger: {
    ...CAT, brisk: 1.15, about: "One brain cell, all heart. Races about, falls over and wants a cuddle.",
    likes: { zoomies: 3, tumble: 2.6, chaseTail: 2.6, box: 2, rollOver: 1.8, groom: 0.5 },
    habits: [more(rub, 2.4), spook, chatter],
  },
  siamese: {
    ...CAT, about: "Talks all day long, and expects an answer.",
    likes: { meow: 5, hello: 2.5, lookOut: 1.5, sleep: 0.5, loaf: 0.4 },
    habits: [{ name: "gossip", weight: 8, plan: () => [{ do: "gossip" }] }, chatter, rub, more(spook, 0.6)],
  },
  tuxedo: {
    ...CAT, about: "A gentleman. Always clean, never in a hurry, and he bows.",
    likes: { groom: 3.4, hello: 2.4, dance: 2, dig: 0.2, tumble: 0.3, zoomies: 0.4 },
    habits: [{ name: "bow", weight: 6, plan: () => [{ do: "bow" }] }, more(rub, 0.6), chatter],
  },
  calico: {
    ...CAT, about: "A diva with a temper. Turns her back on you, and still checks that you look.",
    likes: { groom: 2, play: 1.4, hello: 0.4, sneeze: 1.4 },
    habits: [{ name: "sulk", weight: 6.5, plan: () => [{ do: "sulk" }] }, more(spook, 1.5), chatter],
  },
  british: {
    ...CAT, brisk: 0.75, about: "Calm, round and polite. Mostly sits there and thinks.",
    likes: { loaf: 6, sit: 3, look: 2, run: 0.2, zoomies: 0.15, tumble: 0.2, hops: 0.3, dance: 0.4 },
    habits: [more(yawn, 3), rub, more(spook, 0.3)],
  },
  persian: {
    ...CAT, brisk: 0.65, about: "Royalty. Naps, washes and does nothing twice.",
    likes: { groom: 4, loaf: 5, sleep: 3, sit: 2, run: 0.1, zoomies: 0.1, tumble: 0, pushUps: 0, dig: 0.1, hops: 0.2, jump: 0.5 },
    habits: [more(yawn, 5), { name: "sulk", weight: 2.5, plan: () => [{ do: "sulk" }] }],
  },
  munchkin: {
    ...CAT, brisk: 1.2, about: "Short legs, big plans. Stands up like a meerkat to see what it misses.",
    likes: { lookOut: 6, zoomies: 2.6, hops: 2.6, box: 2, peek: 1.6 },
    habits: [more(rub, 1.2), spook, chatter],
  },
  shiba: {
    ...DOG, brisk: 1, melts: "hmf", about: "Stubborn and dramatic. Says no, lies down, and screams if it has to.",
    likes: { ...DOG_LIKES, fetch: 1, groom: 1.5, loaf: 1 },
    habits: [{ name: "refuse", weight: 5, plan: () => [{ do: "refuse" }] }, { name: "scream", weight: 4, plan: () => [{ do: "scream" }] }, more(playBow, 0.5), wonder],
  },
  corgi: {
    ...DOG, brisk: 1.25, about: "Sunshine on short legs. Shakes its behind, then lies flat as a pancake.",
    likes: { ...DOG_LIKES, zoomies: 2.8, hello: 1.8, trot: 1.6 },
    habits: [{ name: "shimmy", weight: 5, plan: () => [{ do: "shimmy" }] }, { name: "sploot", weight: 5, plan: () => [{ do: "sploot" }] }, playBow, wonder],
  },
  dachshund: {
    ...DOG, about: "Small dog, huge opinion. Follows every trail, digs, and barks at things you cannot see.",
    likes: { ...DOG_LIKES, sniff: 4, dig: 4, lookOut: 0.5 },
    habits: [{ name: "guard", weight: 6, plan: () => [{ do: "guard" }] }, playBow, wonder, { name: "burrow", weight: 3, roams: true, plan: ({ x, way }) => [{ do: "sniff", x: x + way * 45 }, { do: "dig", for: 3.6 }, { do: "guard" }] }],
  },
  rabbit: {
    brisk: 1.1, melts: "tk tk", about: "Jumps with a twist when it is happy, thumps when it is not, and washes its ears.",
    likes: { hops: 4, lookOut: 2.2, rollOver: 1.6, dig: 1.8, hunt: 0.2, stalk: 0, play: 0.6, fetch: 0.3, pushUps: 0.3, box: 0.7, sniff: 1.6, scratch: 1.4 },
    habits: [{ name: "binky", weight: 7, roams: true, plan: ({ x, way }) => [{ do: "go", x: x + way * 40, pace: "run" }, { do: "binky" }, { do: "binky" }] }, { name: "thump", weight: 3.5, plan: () => [{ do: "thump" }] }, washFace],
    joy: [{ do: "binky" }, { do: "binky" }, { do: "cheer" }],
  },
  fox: {
    brisk: 1.1, melts: "hehehe", about: "Sly and quick. Listens for mice, dives after them and laughs about it.",
    likes: { stalk: 3, sniff: 2, dig: 1.6, hunt: 1.6, zoomies: 1.5, peek: 1.4, fetch: 1.6, pushUps: 0.4, meow: 1.5 },
    habits: [{ name: "mousing", weight: 8, roams: true, plan: ({ x, way }) => [{ do: "listen", x: x + way * MOUSE_IS }, { do: "jump", x: x + way * MOUSE_IS, high: 34 }, { do: "dig", for: 1.3 }] }, { name: "cackle", weight: 3.5, plan: () => [{ do: "cackle" }] }, more(playBow, 0.7)],
    joy: [{ do: "jump", high: 26 }, { do: "cackle" }],
    runsInDreams: true,
  },
  "red-panda": {
    brisk: 0.85, melts: "wheek", about: "Shy and soft. Puts both arms up to look terrible, and nobody is afraid.",
    likes: { travel: 1.6, rollOver: 2.4, sleep: 1.6, loaf: 2, lookOut: 1.6, hunt: 0.6, zoomies: 0.5, run: 0.5 },
    habits: [{ name: "armsUp", weight: 7, plan: () => [{ do: "armsUp" }] }, washFace, more(yawn, 2)],
    joy: [{ do: "armsUp" }, { do: "cheer" }],
  },
};

/** How far in front of a fox the mouse is that it hears, in cm. */
const MOUSE_IS = 34;

export const natureOf = ({ kind }: Pick<Pet, "kind">): Nature => NATURES[kind];
