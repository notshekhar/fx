/** What a pet decides to do next when nobody tells it anything. */
import { CALM_ACTIONS, type Act } from "./actions";
import { bodyOf } from "./animals";
import { BOX_GAMES } from "./box";
import { bubbles } from "./bubbles";
import { HUNTS } from "./butterfly";
import { CAT_TRICKS } from "./cats";
import { DOG_TRICKS } from "./dogs";
import { YOU, wayOf } from "./expressions";
import { GAMES } from "./games";
import { MOODS, reactionOf } from "./moods";
import { type IdeaName, natureOf } from "./nature";
import { type Action, type ActionName, type Pet, type Plan, type Want, chance, pickBetween } from "./pet";
import { SLEEP_AFTER, followPointer } from "./pointer";
import { STEP } from "./skeleton";
import { SPORTS } from "./sports";
import { type Surface, type World, homeIn, jumpTo, lowestOf, roomOf, surfaceAt } from "./surfaces";
import { woolSize } from "./thread";
import { TRICKS } from "./tricks";
import { UPRIGHT_TRICKS } from "./upright";
import { clamp } from "./vectors";
import { WILD_TRICKS } from "./wild";

const ACTS: Record<ActionName, Act> = { ...CALM_ACTIONS, ...GAMES, ...MOODS, ...TRICKS, ...UPRIGHT_TRICKS, ...HUNTS, ...BOX_GAMES, ...SPORTS, ...CAT_TRICKS, ...DOG_TRICKS, ...WILD_TRICKS, bubbles, follow: followPointer };

/** `weight`: how likely it is, against the others. */
type Idea = readonly [name: string, weight: number, plan: () => readonly Plan[]];
/** One that every pet may have, and likes more or less (nature.ts). */
type CommonIdea = readonly [name: IdeaName, weight: number, plan: () => readonly Plan[]];

function pickIdea(pet: Pet, ideas: readonly Idea[]): Idea {
  let left = chance(pet) * ideas.reduce((sum, [, weight]) => sum + weight, 0);
  return ideas.find(([, weight]) => (left -= weight) <= 0) ?? ideas[0]!;
}

/** A place to walk to: at least `least` cm away if there is room, at most `most`. */
function somewhere(pet: Pet, world: World, least: number, most = Infinity): number {
  const [from, to] = roomOf(pet, world);
  const x = pickBetween(pet, Math.max(from, pet.x - most), Math.min(to, pet.x + most));
  if (Math.abs(x - pet.x) > least) return x;
  return pet.x < (from + to) / 2 ? Math.min(to, pet.x + least) : Math.max(from, pet.x - least);
}

/** Something came over it: from one end to the other and back, as fast as it can. */
function zoomies(pet: Pet, world: World): Plan[] {
  const [from, to] = roomOf(pet, world);
  const middle = clamp(pet.x, from + RACES, to - RACES);
  const ends = pet.x > (from + to) / 2 ? [middle - RACES, middle + RACES] : [middle + RACES, middle - RACES];
  return [...ends, ...ends].map((x) => ({ do: "go", x: clamp(x, from, to), pace: "run" }));
}

/** So far to each side, in cm. */
const RACES = 90;

const isUpHigh = (pet: Pet, { surfaces, depth }: World): boolean => !depth && pet.floor > lowestOf(surfaces) + 4;

function endOf(pet: Pet, world: World): number {
  const [from, to] = roomOf(pet, world);
  return pet.x > (from + to) / 2 ? to : from;
}

const wanderingIdeas = (pet: Pet, world: World): CommonIdea[] => [
  ["walk", 3, () => [{ do: "go", x: somewhere(pet, world, 30, 90) }]],
  ["trot", 1.4, () => [{ do: "go", x: somewhere(pet, world, 60), pace: "trot" }]],
  ["run", 0.8, () => [{ do: "go", x: somewhere(pet, world, 110), pace: "run" }, { do: "go", x: somewhere(pet, world, 90), pace: "run" }]],
  ["jump", 0.6, () => [{ do: "jump" }]],
  ["hops", 0.9, () => [{ do: "jump", high: 7 }, { do: "jump", high: 9 }, { do: "jump", high: 12 }]],
  ["zoomies", 0.9, () => [...zoomies(pet, world), { do: "rest", pose: "sit", for: 2 }]],
  ["sniff", 1.1, () => [{ do: "sniff", x: somewhere(pet, world, 35, 80) }]],
  ["tumble", 1, () => [{ do: "tumble" }]],
  ["peek", isUpHigh(pet, world) ? 1.2 : 0, () => [{ do: "go", x: endOf(pet, world), pace: "trot" }, { do: "peek" }]],
];

/** What it does where it is. A pet that follows you does these too, while your pointer rests. */
const tricks = (pet: Pet): CommonIdea[] => [
  ["rollOver", 1.3, () => [{ do: "rollOver", for: pickBetween(pet, 3.5, 6) }]],
  ["hunt", 1.3, () => [{ do: "hunt" }]],
  ["bubbles", 1.3, () => [{ do: "bubbles" }]],
  ["box", 1.3, () => [{ do: "box" }]],
  ["pushUps", 0.7, () => [{ do: "pushUps" }]],
  ["hello", 0.7, () => [{ do: "hello" }]],
  ["dance", 0.9, () => [{ do: "dance" }]],
  ["lookOut", 1, () => [{ do: "lookOut" }]],
  ["dig", 0.9, () => [{ do: "dig", for: pickBetween(pet, 2.2, 4) }]],
  ["scratch", 0.9, () => [{ do: "scratch", for: pickBetween(pet, 2, 3.4) }]],
  ["sneeze", 0.4, () => [{ do: "sneeze" }]],
  ["groom", 0.9, () => [{ do: "groom", for: pickBetween(pet, 2.8, 4.5) }]],
  ["knead", 0.8, () => [{ do: "knead", for: pickBetween(pet, 3.5, 5) }]],
  ["chaseTail", 0.7, () => [{ do: "chaseTail" }]],
  ["stretch", 0.4, () => [{ do: "stretch" }]],
  ["meow", 0.4, () => [{ do: "meow" }]],
];

/** Awake for this many ideas, a pet may take a nap. */
const NAPS_AFTER = 18;

const restingIdeas = (pet: Pet): CommonIdea[] => [
  ["look", 0.9, () => [{ do: "rest", for: pickBetween(pet, 1, 2) }]],
  ["sit", 1.1, () => [{ do: "rest", pose: "sit", for: pickBetween(pet, 2, 4) }]],
  ["loaf", 0.4, () => [{ do: "rest", pose: "loaf", for: pickBetween(pet, 3, 5) }]],
  ["sleep", pet.tired > NAPS_AFTER ? 3 : 0, () => [{ do: "yawn" }, { do: "rest", pose: "loaf", for: 1.4 }, { do: "rest", pose: "sleep", eyes: 0, for: pickBetween(pet, 7, 12) }, { do: "stretch" }]],
];

/** Surfaces it can jump to from here. */
function otherSurfaces(pet: Pet, world: World): Surface[] {
  const here = surfaceAt(world.surfaces, pet.x, pet.floor);
  return world.surfaces.filter((surface) => surface !== here && jumpTo(pet, world, surface));
}

const bringWool = (to: Surface): Plan[] => [{ do: "take" }, { do: "travel", to: to.id }, { do: "putDown" }];

/** What the wool lies on, if it lies on anything. */
const surfaceOfWool = ({ wool }: Pet, { surfaces }: World): Surface | undefined => surfaceAt(surfaces, wool.x, wool.y - woolSize(wool), 0);

const isWoolHere = (pet: Pet, world: World): boolean => {
  const under = surfaceOfWool(pet, world);
  return under !== undefined && under === surfaceAt(world.surfaces, pet.x, pet.floor);
};

/** Out on a visit it soon goes home again, with its wool if that is near. At home it goes out now and then. */
function visitingIdeas(pet: Pet, world: World): CommonIdea[] {
  const others = otherSurfaces(pet, world);
  const home = homeIn(world.surfaces);
  const isAtHome = home !== undefined && home === surfaceAt(world.surfaces, pet.x, pet.floor);
  const canGoHome = home !== undefined && others.includes(home);
  const to = canGoHome ? home : others[Math.floor(chance(pet) * others.length)];
  if (!to) return [];
  const likely = canGoHome ? 9 : isAtHome ? 1.6 : 3;
  return [
    // By another name, or having gone out would keep it from going home.
    [canGoHome ? "goHome" : "travel", likely, () => [{ do: "travel", to: to.id }]],
    ["fetch", isWoolHere(pet, world) ? likely * 1.5 : 0, () => [...bringWool(to), { do: "play" }]],
  ];
}

/** Going elsewhere, playing with the wool, taking it along, or going to where it was left. */
function playfulIdeas(pet: Pet, world: World): CommonIdea[] {
  const under = surfaceOfWool(pet, world);
  const isNear = under !== undefined && otherSurfaces(pet, world).includes(under);
  return [
    ...visitingIdeas(pet, world),
    ["stalk", isWoolHere(pet, world) ? 1.4 : 0, () => [{ do: "stalk" }, { do: "play" }]],
    ["play", isWoolHere(pet, world) ? 3.4 : 0, () => [{ do: "play" }, { do: "play" }]],
    ["juggle", isWoolHere(pet, world) ? 1.4 : 0, () => [{ do: "take" }, { do: "juggle", for: pickBetween(pet, 3, 5) }]],
    ["visitWool", isNear ? 4 : 0, () => [{ do: "travel", to: under!.id }, { do: "play" }]],
  ];
}

/** What it likes counts for more, and then there is what only it does. */
function asItself(pet: Pet, ideas: readonly CommonIdea[], isRoaming: boolean): Idea[] {
  const { likes, habits } = natureOf(pet);
  const at = { x: pet.x, way: wayOf(pet) };
  return [
    ...ideas.map(([name, weight, plan]): Idea => [name, weight * (likes[name] ?? 1), plan]),
    ...habits.filter(({ roams }) => isRoaming || !roams).map(({ name, weight, plan }): Idea => [name, weight * HABITS, () => plan(at)]),
  ];
}

/** How much habits count against everything that all pets do: about a third of its day is its own. */
const HABITS = 1.3;

/** So many ideas have to pass before it has the same one again. Work is work, and can go on. */
const FORGETS_AFTER = 5;

function choose(pet: Pet, ideas: readonly Idea[]): readonly Plan[] {
  const { never } = bodyOf(pet);
  const [name, , plan] = pickIdea(pet, ideas.filter(([idea, weight]) => weight > 0 && !pet.recent.includes(idea) && !never.includes(idea)));
  if (name !== "work") pet.recent = [name, ...pet.recent].slice(0, FORGETS_AFTER);
  pet.tired = name === "sleep" ? 0 : pet.tired + 1;
  return plan();
}

const nextIdea = (pet: Pet, world: World): readonly Plan[] => choose(pet, asItself(pet, [
  ...wanderingIdeas(pet, world), ...tricks(pet), ...restingIdeas(pet), ...playfulIdeas(pet, world),
  ["work", pet.mood === "working" ? 7 : 0, () => [{ do: "work", for: pickBetween(pet, 5, 9) }]],
], true));

/** Nothing holds it, and it is in its senses. */
const isItself = (pet: Pet): boolean => !pet.hold && !pet.loose && !pet.carry && !pet.spell && !pet.limp;
const isFree = (pet: Pet): boolean => !pet.inAir && isItself(pet);

const setPlan = (pet: Pet, plan: readonly Plan[]): void => { pet.plan = plan.map((one) => ({ ...one, t: 0 })); };

/** Seconds that your pointer rests before a pet that follows it finds something to do. */
const BORED_AFTER = 4;

/** A pet that follows you amuses itself on the spot while your pointer rests, and drops everything when it moves. */
function followOrPlay(pet: Pet): void {
  const { still } = pet.point;
  const [{ do: doing } = { do: "follow" }] = pet.plan;
  const isPlaying = pet.plan.length > 1 && doing !== "purr";
  if (isPlaying && (still === 0 || pet.taps.length || pet.carry)) setPlan(pet, [{ do: "follow" }]);
  else if (doing === "follow" && still > BORED_AFTER && still < SLEEP_AFTER) setPlan(pet, [...choose(pet, asItself(pet, [...tricks(pet), ...restingIdeas(pet)], false)), { do: "follow" }]);
}

/** Changes the plan when something matters more than what it is doing. */
function reconsider(pet: Pet, world: World): void {
  if (isFree(pet)) {
    const reaction = reactionOf(pet);
    if (reaction) setPlan(pet, reaction);
    if (pet.purr > 0.5 && pet.plan[0]?.do !== "purr") pet.plan.unshift({ do: "purr", t: 0 });
    if (world.depth) followOrPlay(pet);
  }
  if (!pet.plan.length && !pet.hold) setPlan(pet, world.depth ? [{ do: "follow" }] : nextIdea(pet, world));
}

/** The Dock is there again: whatever it was up to somewhere else, it goes home, with its wool if that is near. */
export function callHome(pet: Pet, world: World): void {
  const home = homeIn(world.surfaces);
  if (!home || !isItself(pet)) return;
  // In the middle of a jump it lands first.
  const lands = pet.inAir ? pet.plan.slice(0, 1) : [];
  setPlan(pet, isWoolHere(pet, world) ? bringWool(home) : [{ do: "travel", to: home.id }]);
  pet.plan.unshift(...lands);
}

/** What the pet wants in this step. */
export function decide(pet: Pet, world: World): Want {
  const want: Want = { speed: 0, pose: "stand", look: null, eyes: 1, mouth: 0, nod: 0 };
  reconsider(pet, world);
  const action: Action | undefined = pet.plan[0];
  if (!action) return { ...want, look: YOU, eyes: 1.15 };
  const isDone = ACTS[action.do](pet, action, want, world);
  action.t += STEP;
  if (isDone) pet.plan = pet.plan.filter((one) => one !== action);
  // Dogs smile with their mouth open.
  if (bodyOf(pet).pants && want.eyes > 0.5 && !want.mouth && (want.isHappy || want.look === YOU)) want.mouth = 0.55 + Math.sin(pet.step * STEP * 17) * 0.18;
  // Whatever it carries, it carries with its mouth.
  if (pet.hasWool) want.mouth = 0;
  return want;
}
