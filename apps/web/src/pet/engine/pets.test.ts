import { describe, expect, test } from "bun:test";

import { ANIMALS, type PetKind, bodyOf } from "./animals";
import { speedOf } from "./loose";
import { newPet } from "./newPet";
import type { Mood, Pet } from "./pet";
import { CHEST, HIP, LEG, LEGS, STEP, TAIL } from "./skeleton";
import { applyInput, changeWorld, stepPet } from "./step";
import type { Surface, World } from "./surfaces";
import { size, minus } from "./vectors";

/** A laptop's screen: the Dock in the middle, bare floor beside it, and two windows. */
const SCREEN: Surface = { id: "screen", from: 0, to: 890, y: 0 };
const DOCK: Surface = { id: "dock", from: 263, to: 625, y: 32 };
const LEDGE: Surface = { id: "window:3", from: 150, to: 880, y: 50 };
const WINDOW: Surface = { id: "window:7", from: 300, to: 700, y: 260 };
const desk = (surfaces: readonly Surface[] = [SCREEN, DOCK, LEDGE, WINDOW]): World => ({ left: 0, right: 890, top: 560, depth: 0, surfaces });

const petOn = (surface: Surface, kind: PetKind = "black", seed = 7): Pet => {
  const x = (surface.from + surface.to) / 2;
  return newPet({ kind, x, floor: surface.y, seed, wool: { x: x + 40 } });
};

function run(pet: Pet, world: World, seconds: number, each: (t: number) => void = () => {}): void {
  for (let i = 0; i < seconds / STEP; i++) {
    stepPet(pet, world);
    each(i * STEP);
  }
}

const isWell = (pet: Pet): boolean => pet.joints.every((joint) => joint.every(Number.isFinite)) && pet.wool.thread.every((point) => point.every(Number.isFinite));
const paws = (pet: Pet, front: boolean): number => Math.min(...LEG.filter((leg) => leg.front === front).map(({ first }) => pet.joints[first + 3]![1])) - bodyOf(pet).paw - pet.floor;

describe("a pet left alone", () => {
  test.each(ANIMALS.map(({ id }) => id))("%s wanders for a minute without coming apart", (kind) => {
    const pet = petOn(LEDGE, kind);
    const farthest = { tail: 0, rest: 0 };
    let last = pet.joints;
    run(pet, desk(), 60, () => {
      pet.joints.forEach((joint, i) => {
        const part = i > TAIL && i < LEGS ? "tail" : "rest";
        farthest[part] = Math.max(farthest[part], size(minus(joint, last[i]!)));
      });
      last = pet.joints;
    });
    expect(isWell(pet)).toBe(true);
    // Nothing on it ever jumps: at 240 steps a second, this is a very fast paw, and the crack of a tail.
    expect(farthest.rest).toBeLessThan(8);
    expect(farthest.tail).toBeLessThan(8);
  });

  test.each(ANIMALS.map(({ id }) => id))("%s keeps its tail still when it sits, and calm when it walks", (kind) => {
    const pet = petOn(LEDGE, kind);
    /** How fast the tip goes round the root on average, in cm/s. */
    const tipSpeed = (plan: Pet["plan"][number]): number => {
      pet.plan = [plan];
      run(pet, desk([LEDGE]), 1);
      let [far, last] = [0, minus(pet.joints[LEGS - 1]!, pet.joints[TAIL]!)];
      run(pet, desk([LEDGE]), 1, () => {
        const now = minus(pet.joints[LEGS - 1]!, pet.joints[TAIL]!);
        far += size(minus(now, last));
        last = now;
      });
      return far;
    };
    expect(tipSpeed({ do: "rest", pose: "sit", for: 9, t: 0 })).toBeLessThan(3);
    expect(tipSpeed({ do: "go", x: LEDGE.to - 20, t: 0 })).toBeLessThan(25);
  });

  test("goes to other surfaces, plays with its wool, and carries it along", () => {
    const visited = new Set<number>();
    const did = new Set<string>();
    const woolOn = new Set<number>();
    for (const seed of [1, 2, 3, 4]) {
      const pet = petOn(LEDGE, "black", seed);
      run(pet, desk(), 120, () => {
        if (!pet.inAir) visited.add(pet.floor);
        if (pet.plan[0]) did.add(pet.plan[0].do);
        if (pet.hasWool && !pet.inAir) woolOn.add(pet.floor);
      });
    }
    expect([...did]).toEqual(expect.arrayContaining(["go", "play", "take", "putDown", "travel", "jump"]));
    expect(visited.size).toBeGreaterThan(2);
    expect(woolOn.size).toBeGreaterThan(1);
  });

  test.each([1, 2, 3, 4])("comes down again from every surface it went up to (%d)", (seed) => {
    const pet = petOn(WINDOW, "black", seed);
    pet.plan = [{ do: "travel", to: LEDGE.id, t: 0 }, { do: "rest", for: 99, t: 0 }];
    pet.x = WINDOW.from + 60 * seed;
    run(pet, desk(), 14);
    expect(pet.floor).toBe(LEDGE.y);
  });

  test("does the same things again from the same seed", () => {
    const [one, two] = [petOn(DOCK), petOn(DOCK)];
    for (const pet of [one, two]) run(pet, desk(), 20);
    expect(one).toEqual(two);
  });
});

describe("a throw", () => {
  /** Seeded, so that a throw that fails here fails again. */
  const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  test("lands on the front feet every time, and never gets stuck", () => {
    const next = random(42);
    for (let i = 0; i < 120; i++) {
      const pet = petOn(LEDGE, ANIMALS[i % ANIMALS.length]!.id, i + 1);
      const world = desk();
      let [x, y] = [pet.x, 60];
      applyInput(pet, { kind: "grab", what: "pet", x, y }, world);
      const [vx, vy] = [(next() - 0.5) * 2400, (next() - 0.4) * 1600];
      run(pet, world, 0.25 + next(), () => applyInput(pet, { kind: "move", x, y: y + 60 }, world));
      run(pet, world, 0.12, () => applyInput(pet, { kind: "move", x: (x += vx * STEP), y: (y += vy * STEP) }, world));
      applyInput(pet, { kind: "drop" }, world);
      const landing = { after: Infinity, isFrontFirst: false };
      run(pet, world, 4, (time) => {
        if (pet.loose || landing.after < Infinity) return;
        Object.assign(landing, { after: time, isFrontFirst: paws(pet, true) <= paws(pet, false) });
      });
      expect({ i, isWell: isWell(pet), isSoon: landing.after < 3, isFrontFirst: landing.isFrontFirst }).toEqual({ i, isWell: true, isSoon: true, isFrontFirst: true });
    }
  }, 20_000);

  test.each(ANIMALS.map(({ id }) => id))("against a wall is a body that hits it, and no ball: %s", (kind) => {
    const world = desk();
    const pet = petOn(LEDGE, kind);
    pet.x = world.right - 330;
    let [x, y] = [pet.x, 300];
    applyInput(pet, { kind: "grab", what: "pet", x, y }, world);
    run(pet, world, 0.5);
    run(pet, world, 0.06, () => applyInput(pet, { kind: "move", x: (x += 620 * STEP), y: (y += 100 * STEP) }, world));
    applyInput(pet, { kind: "drop" }, world);
    let [isHit, back, past] = [false, 0, 0];
    run(pet, world, 3, () => {
      if (!pet.loose) return;
      isHit ||= pet.loose.stun.left > 0;
      if (isHit) back = Math.max(back, -speedOf(pet)[0]);
      past = Math.max(past, ...pet.joints.map((joint) => joint[0] - world.right));
    });
    expect(isHit).toBe(true);
    expect(back).toBeLessThan(60);
    expect(past).toBeLessThanOrEqual(0);
    expect(isWell(pet)).toBe(true);
  });

  test.each([["the top", 0, 900], ["the left wall", -620, 100], ["the right wall", 620, 100], ["a corner", 620, 900]])("against %s does not leave it hanging there: it lands, and goes on with its life", (_, vx, vy) => {
    for (const [i, { id }] of ANIMALS.entries()) {
      const world = desk();
      const pet = petOn(LEDGE, id, i + 1);
      let [x, y] = [vx < 0 ? 250 : 640, 380];
      applyInput(pet, { kind: "grab", what: "pet", x: pet.x, y: 100 }, world);
      run(pet, world, 0.6, () => applyInput(pet, { kind: "move", x, y }, world));
      run(pet, world, 0.1, () => applyInput(pet, { kind: "move", x: (x += vx * STEP), y: (y += vy * STEP) }, world));
      applyInput(pet, { kind: "drop" }, world);
      let landed = Infinity;
      run(pet, world, 3, (time) => { if (!pet.loose) landed = Math.min(landed, time); });
      const did = new Set<string>();
      run(pet, world, 25, () => { if (pet.plan[0] && !pet.loose) did.add(pet.plan[0].do); });
      did.delete("land");
      expect({ id, isSoon: landed < 2.6, goesOn: did.size > 1 }).toEqual({ id, isSoon: true, goesOn: true });
    }
  }, 20_000);
});

describe("what it stands on", () => {
  test("moves a little: the pet moves along with it", () => {
    const pet = petOn(LEDGE);
    pet.plan = [{ do: "rest", for: 60, t: 0 }];
    run(pet, desk(), 1);
    const taller = desk([SCREEN, DOCK, { ...LEDGE, y: LEDGE.y + 12 }]);
    changeWorld(pet, desk(), taller);
    run(pet, taller, 1);
    expect(pet.floor).toBe(LEDGE.y + 12);
    expect(pet.loose).toBeNull();
  });

  test("is gone: it falls to what is below, and so does its wool", () => {
    const pet = petOn(LEDGE);
    const without = desk([SCREEN, DOCK]);
    changeWorld(pet, desk(), without);
    pet.plan = [{ do: "rest", for: 60, t: 0 }];
    run(pet, without, 2);
    expect(pet.floor).toBe(DOCK.y);
    expect(pet.inAir).toBe(false);
    expect(pet.joints[HIP]![1]).toBeLessThan(LEDGE.y);
    expect(pet.wool.y).toBeLessThan(LEDGE.y);
  });
});

describe("threads", () => {
  const moods = (pet: Pet, mood: Mood) => applyInput(pet, { kind: "mood", mood }, desk());

  test("one that needs you: it sits and calls until it does not", () => {
    const pet = petOn(LEDGE);
    moods(pet, "needsYou");
    run(pet, desk(), 6);
    expect(pet.plan[0]?.do).toBe("call");
    moods(pet, "idle");
    run(pet, desk(), 0.1);
    expect(pet.plan[0]?.do).not.toBe("call");
  });

  test("one that is done: it jumps for joy", () => {
    const pet = petOn(LEDGE);
    run(pet, desk(), 0.5);
    applyInput(pet, { kind: "news", news: "done" }, desk());
    let highest = 0;
    run(pet, desk(), 1.5, () => { highest = Math.max(highest, pet.chest.y - pet.floor); });
    expect(highest).toBeGreaterThan(20);
    expect(pet.plan[0]?.do).toBe("cheer");
  });
});

describe("following your pointer", () => {
  const floor: World = { left: 0, right: 890, top: 1e4, depth: 1500, surfaces: [{ id: "floor", from: -1e4, to: 1e4, y: 0 }] };

  test("it runs there, and puts its paw on what you click", () => {
    const pet = newPet({ kind: "black", x: 100, z: 200, floor: 0, seed: 7, wool: { x: 60, z: 260 } });
    applyInput(pet, { kind: "point", x: 700, z: 900 }, floor);
    applyInput(pet, { kind: "tap", legs: [0] }, floor);
    run(pet, floor, 4);
    expect(Math.hypot(pet.x - 700, pet.z - 900)).toBeLessThan(bodyOf(pet).reach + 6);
    expect(pet.taps).toHaveLength(0);
    expect(pet.joints[CHEST]!.every(Number.isFinite)).toBe(true);
  });

  test("it amuses itself while the pointer rests, and comes at once when it moves", () => {
    const pet = newPet({ kind: "black", x: 400, z: 500, floor: 0, seed: 7, wool: { x: 460, z: 500 } });
    applyInput(pet, { kind: "point", x: 440, z: 520 }, floor);
    const did = new Set<string>();
    run(pet, floor, 60, () => { if (pet.plan[0]) did.add(pet.plan[0].do); });
    expect(did.size).toBeGreaterThan(5);
    applyInput(pet, { kind: "point", x: 100, z: 200 }, floor);
    run(pet, floor, 3);
    expect(pet.plan.map((action) => action.do)).toEqual(["follow"]);
    expect(Math.hypot(pet.x - 100, pet.z - 200)).toBeLessThan(bodyOf(pet).reach + 10);
  });
});
