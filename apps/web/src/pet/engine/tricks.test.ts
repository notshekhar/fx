import { describe, expect, test } from "bun:test";

import { ANIMALS, type PetKind, bodyOf } from "./animals";
import { BOX_LEAVES, isInBox } from "./box";
import { newPet } from "./newPet";
import type { ActionName, Pet } from "./pet";
import { CHEST, HEAD, HIP, LEG, STEP, middleOfWeight } from "./skeleton";
import { stepPet } from "./step";
import type { World } from "./surfaces";
import { minus, size } from "./vectors";

const WORLD: World = { left: 0, right: 890, top: 560, depth: 0, surfaces: [{ id: "screen", from: 0, to: 890, y: 0 }, { id: "window:3", from: 150, to: 880, y: 50 }] };
const petOf = (kind: PetKind, seed = 7): Pet => newPet({ kind, x: 500, floor: 50, seed, wool: { x: 560 } });

function run(pet: Pet, seconds: number, each: () => void): void {
  for (let i = 0; i < seconds / STEP; i++) {
    stepPet(pet, WORLD);
    each();
  }
}

const TRICKS: readonly ActionName[] = ["rollOver", "lookOut", "dance", "scratch", "sneeze", "dig", "peek", "stalk", "hunt", "bubbles", "box", "tumble", "pushUps", "hello", "sniff"];

describe("a trick", () => {
  test.each(TRICKS)("%s comes to an end, and moves no part of any body too fast to follow", (trick) => {
    for (const kind of ["black", "munchkin", "corgi", "rabbit"] as const) {
      const pet = petOf(kind);
      pet.plan = [{ do: trick, t: 0 }, { do: "rest", for: 99, t: 0 }];
      let [fastest, last, endsAt] = [0, pet.joints, Infinity];
      run(pet, 16, () => {
        fastest = Math.max(fastest, ...pet.joints.map((joint, i) => size(minus(joint, last[i]!))));
        last = pet.joints;
        if (pet.plan[0]?.do === "rest") endsAt = Math.min(endsAt, pet.step * STEP);
      });
      expect(endsAt).toBeLessThan(15);
      expect(fastest).toBeLessThan(5);
      expect(pet.flop.at).toBeLessThan(0.01);
    }
  });

  test.each(ANIMALS.map(({ id }) => id))("%s stands up straight on its hind legs, with its weight over its feet", (kind) => {
    const pet = petOf(kind);
    pet.plan = [{ do: "lookOut", t: 0 }];
    run(pet, 2, () => {});
    const [hip, chest] = [pet.joints[HIP]!, pet.joints[CHEST]!];
    expect(chest[1] - hip[1]).toBeGreaterThan(bodyOf(pet).spine * 0.85);
    const hindPaws = LEG.filter(({ front }) => !front).map(({ first }) => pet.joints[first + 3]![0]);
    expect(Math.abs(middleOfWeight(pet.joints)[0] - (hindPaws[0]! + hindPaws[1]!) / 2)).toBeLessThan(4);
  });

  test("bubbles burst where its paw is, or by themselves, and none is left", () => {
    const pet = petOf("ginger");
    pet.plan = [{ do: "bubbles", t: 0 }, { do: "rest", for: 99, t: 0 }];
    let popped = 0;
    run(pet, 16, () => { popped += pet.bubbles.filter((bubble) => bubble.popped === 0).length; });
    expect(popped).toBeGreaterThan(4);
    expect(pet.bubbles).toHaveLength(0);
  });

  test("a box: it is in it, then out of it again before the box is gone", () => {
    const pet = petOf("black");
    pet.plan = [{ do: "box", t: 0 }, { do: "rest", for: 99, t: 0 }];
    let [hides, isInWhenGone] = [0, false];
    run(pet, 14, () => {
      if (pet.plan[0]?.do === "hide" && isInBox(pet)) hides += STEP;
      if (pet.box && pet.box.leaving > BOX_LEAVES.from && isInBox(pet)) isInWhenGone = true;
    });
    expect(hides).toBeGreaterThan(5);
    expect(isInWhenGone).toBe(false);
    expect(pet.box).toBeNull();
  });

  test("juggling keeps the wool in the air, over its belly", () => {
    const pet = petOf("ginger");
    pet.plan = [{ do: "take", t: 0 }, { do: "juggle", for: 4, t: 0 }, { do: "rest", for: 99, t: 0 }];
    let [lowest, farthest] = [Infinity, 0];
    run(pet, 16, () => {
      const [action] = pet.plan;
      if (action?.do !== "juggle" || action.t < 1.6 || action.t > 5) return;
      lowest = Math.min(lowest, pet.wool.y - pet.floor);
      farthest = Math.max(farthest, Math.abs(pet.wool.x - pet.x));
    });
    expect(lowest).toBeGreaterThan(12);
    expect(farthest).toBeLessThan(8);
  });

  test("a butterfly that is hunted sits down on its nose, and is gone afterwards", () => {
    const pet = petOf("black");
    pet.plan = [{ do: "hunt", t: 0 }, { do: "rest", for: 99, t: 0 }];
    let nearest = Infinity;
    run(pet, 16, () => {
      if (pet.plan[0]?.do === "holdStill" && pet.butterfly) nearest = Math.min(nearest, size(minus(pet.butterfly.at, pet.joints[HEAD]!)));
    });
    expect(nearest).toBeLessThan(9);
    expect(pet.butterfly).toBeNull();
  });
});

describe("its wool", () => {
  test.each([1, 2, 3, 4])("is only ever hit by a paw that touches it, and taken by a mouth that is there (%d)", (seed) => {
    const pet = petOf((["black", "shiba", "rabbit", "munchkin"] as const)[seed - 1]!, seed);
    let farthest = 0;
    let [hadHit, hadWool] = [false, false];
    run(pet, 200, () => {
      const [action] = pet.plan;
      const hasHit = action?.do === "play" && action.isDone === true;
      if ((hasHit && !hadHit) || (pet.hasWool && !hadWool)) farthest = Math.max(farthest, Math.abs(pet.wool.x - pet.x) - bodyOf(pet).spine / 2);
      [hadHit, hadWool] = [hasHit, pet.hasWool];
    });
    expect(farthest).toBeLessThan(24);
  });

  test("that it cannot get at from where it stands, it leaves alone", () => {
    const pet = petOf("black");
    const plan: Pet["plan"] = [{ do: "play", t: 0 }, { do: "rest", for: 99, t: 0 }];
    const ledge: World = { ...WORLD, surfaces: [{ id: "screen", from: 0, to: 890, y: 50 }, { id: "ledge", from: 400, to: 560, y: 90 }] };
    Object.assign(pet.wool, { x: 640, y: 55.8 });
    Object.assign(pet, { floor: 90, plan });
    for (let i = 0; i < 2 / STEP; i++) stepPet(pet, ledge);
    expect(pet.wool.x).toBeCloseTo(640, 0);
  });
});

describe("a jump", () => {
  const SHELF = 110;
  const world: World = { ...WORLD, surfaces: [...WORLD.surfaces, { id: "shelf", from: 480, to: 700, y: SHELF }] };

  test.each(["black", "munchkin", "dachshund", "rabbit"] as const)("%s ends where it aimed, front paws first, with its back along its way", (kind) => {
    const pet = newPet({ kind, x: 440, floor: 50, seed: 7, wool: { x: 300 } });
    pet.plan = [{ do: "jump", to: "shelf", x: 540, t: 0 }, { do: "rest", for: 99, t: 0 }];
    let [noseUp, noseDown] = [0, 0];
    let firstDown: boolean | undefined;
    for (let i = 0; i < 3 / STEP; i++) {
      stepPet(pet, world);
      if (!pet.inAir) continue;
      const pitch = pet.chest.y - pet.hip.y;
      [noseUp, noseDown] = [Math.max(noseUp, pitch), Math.min(noseDown, pitch)];
      if (pet.floor === SHELF && pet.chest.vy < 0) firstDown ??= LEG[pet.legs.findIndex(({ mode }) => mode === "down")]?.front;
    }
    expect(pet.floor).toBe(SHELF);
    expect(Math.abs(pet.x - 540)).toBeLessThan(6);
    expect(noseUp).toBeGreaterThan(5);
    expect(noseDown).toBeLessThan(-1);
    expect(firstDown).toBe(true);
  });
});

describe("its days", () => {
  test.each([1, 2, 3])("are spent awake, with something else to do all the time (%d)", (seed) => {
    const pet = petOf("ginger", seed);
    const did = new Set<string>();
    let asleep = 0;
    run(pet, 200, () => {
      const [action] = pet.plan;
      if (action) did.add(action.do);
      if (action?.eyes === 0) asleep += STEP;
    });
    expect(asleep / 200).toBeLessThan(0.15);
    expect(did.size).toBeGreaterThan(13);
  });
});
