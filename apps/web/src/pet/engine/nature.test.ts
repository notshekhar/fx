import { describe, expect, test } from "bun:test";

import { ANIMALS, type PetKind } from "./animals";
import { NATURES } from "./nature";
import { newPet } from "./newPet";
import type { ActionName, Pet, Plan } from "./pet";
import { STEP } from "./skeleton";
import { applyInput, stepPet } from "./step";
import type { World } from "./surfaces";
import { minus, size } from "./vectors";

const WORLD: World = { left: 0, right: 890, top: 560, depth: 0, surfaces: [{ id: "screen", from: 0, to: 890, y: 0 }] };
const FLOOR: World = { ...WORLD, depth: 500 };
const KINDS = ANIMALS.map(({ id }) => id);
const petOf = (kind: PetKind, seed = 7): Pet => newPet({ kind, x: 400, floor: 0, seed, wool: { x: 440 } });

function run(pet: Pet, world: World, seconds: number, each: () => void): void {
  for (let i = 0; i < seconds / STEP; i++) {
    stepPet(pet, world);
    each();
  }
}

const plansOf = (kind: PetKind): (readonly Plan[])[] => [...NATURES[kind].habits.map(({ plan }) => plan({ x: 400, way: 1 })), NATURES[kind].joy];

/** What it did in so many seconds, and for how long. */
function livedBy(pet: Pet, world: World, seconds: number): Map<ActionName, number> {
  const did = new Map<ActionName, number>();
  run(pet, world, seconds, () => {
    const [action] = pet.plan;
    if (action) did.set(action.do, (did.get(action.do) ?? 0) + STEP);
  });
  return did;
}

/** Actions that some animals have and others never do. */
const OWN: Partial<Record<PetKind, ActionName>> = { siamese: "gossip", tuxedo: "bow", calico: "sulk", shiba: "refuse", corgi: "sploot", dachshund: "guard", rabbit: "binky", fox: "listen", "red-panda": "armsUp" };

describe("what only it does", () => {
  test.each(KINDS)("%s: comes to an end, moves nothing too fast to follow, and never says two words over each other", (kind) => {
    for (const plan of plansOf(kind)) {
      const pet = petOf(kind);
      pet.plan = [...plan, { do: "rest" as const, for: 99 }].map((one) => ({ ...one, t: 0 }));
      let [fastest, last, endsAt, words] = [0, pet.joints, Infinity, 0];
      run(pet, WORLD, 20, () => {
        fastest = Math.max(fastest, ...pet.joints.map((joint, i) => size(minus(joint, last[i]!))));
        last = pet.joints;
        words = Math.max(words, pet.puffs.filter(({ says, t }) => says.length > 1 && says !== "hit" && says !== "dust" && t < 1.5).length);
        if (pet.plan[0]?.do === "rest") endsAt = Math.min(endsAt, pet.step * STEP);
      });
      const [{ do: first }] = plan as readonly [Plan];
      expect({ first, ends: endsAt < 19, isCalm: fastest < 5, words: words < 2 }).toEqual({ first, ends: true, isCalm: true, words: true });
    }
  });
});

describe("its days", () => {
  test.each(Object.entries(OWN) as [PetKind, ActionName][])("%s is the one who does %s, again and again", (kind, own) => {
    expect(livedBy(petOf(kind), WORLD, 240).get(own) ?? 0).toBeGreaterThan(2);
    const plain = livedBy(petOf("ginger"), WORLD, 240);
    expect(plain.has(own)).toBe(false);
  });

  test("a persian takes it easy, and a corgi does not", () => {
    const wayOf = (kind: PetKind): number => {
      const pet = petOf(kind);
      let far = 0;
      run(pet, WORLD, 200, () => { far += Math.abs(pet.vx) * STEP; });
      return far;
    };
    expect(wayOf("persian")).toBeLessThan(wayOf("corgi") * 0.7);
  });

  test("one that follows your pointer stays with it: it does only what it can do on the spot", () => {
    const roaming: ActionName[] = ["spook", "binky", "listen"];
    for (const kind of ["black", "rabbit", "fox"] as const) {
      const pet = petOf(kind);
      applyInput(pet, { kind: "point", x: 420, z: 200 }, FLOOR);
      const did = livedBy(pet, FLOOR, 120);
      expect(roaming.filter((name) => did.has(name))).toEqual([]);
      expect(did.size).toBeGreaterThan(5);
    }
  });
});

test("stroked, every one of them says it in its own way, and none with a heart", () => {
  for (const kind of KINDS) {
    const pet = petOf(kind);
    const said = new Set<string>();
    run(pet, WORLD, 4, () => {
      applyInput(pet, { kind: "stroke", far: 1 }, WORLD);
      for (const { says } of pet.puffs) said.add(says);
    });
    expect([...said]).toContain(NATURES[kind].melts);
    expect([...said].join("")).not.toMatch(/[♥❤💕]/u);
  }
});
