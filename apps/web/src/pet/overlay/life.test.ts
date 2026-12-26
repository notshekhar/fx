import { describe, expect, test } from "bun:test";

import type { PetRoom, PetSettings } from "../../loop/transport/desktopBridge";
import { HEAD } from "../engine/skeleton";
import { PetLife } from "./life";
import { placeOf, spotAt } from "./room";

const SETTINGS: PetSettings = { on: true, kind: "ginger", size: "medium", followsCursor: false, showsSkeleton: false };
const DOCK = { id: "dock", from: 450, to: 1060, top: 894 };
const SCREEN = { id: "screen", from: 0, to: 1512, top: 949 };
const room = (...surfaces: PetRoom["surfaces"]): PetRoom => ({ width: 1512, height: 949, surfaces: [SCREEN, ...surfaces] });

/** Where on the page the line is that it stands on. */
const standsAt = (life: PetLife): number => life.onPage([life.pet.x, life.pet.floor, 0])[1];
const live = (life: PetLife, seconds: number): void => { for (let t = 0; t < seconds; t += 1 / 60) life.advance(1 / 60); };

describe("the pet's room", () => {
  test("a point of the page is the same point again when it comes back from the room", () => {
    for (const followsCursor of [false, true]) {
      const { view, world } = placeOf(room(DOCK), { size: "large", followsCursor });
      const spot = spotAt(view, 700, 400);
      const life = new PetLife(room(DOCK), { ...SETTINGS, size: "large", followsCursor }, 1);
      const [x, y] = life.onPage(followsCursor ? [spot.x, 0, spot.z] : [spot.x, spot.y, 0]);
      expect([x, y].map(Math.round)).toEqual([700, 400]);
      expect(spot.x).toBeLessThan(world.right);
    }
  });
});

describe("the pet's life", () => {
  test("starts at home: on the Dock, or at the bottom of the screen when there is none", () => {
    expect(standsAt(new PetLife(room(DOCK), SETTINGS, 1))).toBeCloseTo(DOCK.top - 3);
    expect(standsAt(new PetLife(room(), SETTINGS, 1))).toBeCloseTo(SCREEN.top - 3);
  });

  test("goes home when the Dock comes into view, and is there most of the time", () => {
    const life = new PetLife(room(), SETTINGS, 1);
    live(life, 2);
    life.enter(room(DOCK));
    const isHome = (): boolean => !life.pet.inAir && Math.abs(standsAt(life) - (DOCK.top - 3)) < 1;
    for (let tenth = 0; tenth < 100 && !isHome(); tenth++) live(life, 0.1);
    expect(isHome()).toBe(true);
    let atHome = 0;
    for (let second = 0; second < 240; second++) {
      live(life, 1);
      if (isHome()) atHome++;
    }
    expect(atHome).toBeGreaterThan(150);
  });

  test("falls onto what is below when the Dock goes away", () => {
    const life = new PetLife(room(DOCK), SETTINGS, 1);
    live(life, 0.5);
    expect(life.enter(room())).toBe(life);
    life.pet.plan = [{ do: "rest", for: 9, t: 0 }];
    live(life, 2);
    expect(standsAt(life)).toBeCloseTo(SCREEN.top - 3);
  });

  test("another animal takes over where the last one was, and knows what the threads do", () => {
    const life = new PetLife(room(DOCK), SETTINGS, 1);
    life.tell({ kind: "mood", mood: "working" });
    live(life, 3);
    const next = life.become({ ...SETTINGS, kind: "shiba" });
    expect(next.pet).toMatchObject({ kind: "shiba", mood: "working" });
    expect(next.pet.x).toBeCloseTo(life.pet.x, 0);
  });

  test("one that follows the pointer runs to it", () => {
    const life = new PetLife(room(DOCK), SETTINGS, 1).become({ ...SETTINGS, followsCursor: true });
    const { x, z } = spotAt(life.view, 300, 250);
    life.tell({ kind: "point", x, z });
    live(life, 4);
    const [px, py] = life.onPage([life.pet.x, 0, life.pet.z]);
    expect(Math.hypot(px - 300, py - 250)).toBeLessThan(60);
  });

  test("begins to follow the pointer from where it is, and is no other pet", () => {
    const life = new PetLife(room(DOCK), SETTINGS, 1);
    live(life, 2);
    const { pet } = life;
    const before = life.onPage(pet.joints[HEAD]!);
    expect(life.become({ ...SETTINGS, followsCursor: true }).pet).toBe(pet);
    const after = life.onPage(pet.joints[HEAD]!);
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(6);
  });

  test("falls when it no longer follows the pointer, and lands on what is below", () => {
    const life = new PetLife(room(DOCK), { ...SETTINGS, followsCursor: true }, 1);
    const { x, z } = spotAt(life.view, 760, 300);
    life.tell({ kind: "point", x, z });
    live(life, 5);
    const heights = (): number => life.onPage(life.pet.joints[HEAD]!)[1];
    const before = heights();
    life.become(SETTINGS);
    expect(Math.abs(heights() - before)).toBeLessThan(6);
    live(life, 0.3);
    expect(life.pet.loose).not.toBeNull();
    expect(heights()).toBeGreaterThan(before + 20);
    expect(heights()).toBeLessThan(DOCK.top - 100);
    live(life, 2);
    expect(life.pet.loose).toBeNull();
    expect(standsAt(life)).toBeCloseTo(DOCK.top - 3);
  });

  test("falls onto the Dock that came while it followed the pointer", () => {
    const life = new PetLife(room(), { ...SETTINGS, followsCursor: true }, 1).enter(room(DOCK));
    const { x, z } = spotAt(life.view, 760, 300);
    life.tell({ kind: "point", x, z });
    live(life, 5);
    life.become(SETTINGS);
    live(life, 2.4);
    expect(standsAt(life)).toBeCloseTo(DOCK.top - 3);
  });

  test("is touched where it is seen, and nowhere else", () => {
    const life = new PetLife(room(DOCK), SETTINGS, 1);
    const [x, y] = life.onPage(life.pet.joints[HEAD]!);
    expect(life.touchedAt(x, y)).toBe("pet");
    expect(life.touchedAt(...life.onPage([life.pet.wool.x, life.pet.wool.y, life.pet.wool.z]))).toBe("wool");
    expect(life.touchedAt(x, y - 80)).toBeNull();
  });

  test("goes on from where it was after a long sleep of the computer", () => {
    const life = new PetLife(room(DOCK), SETTINGS, 1);
    life.advance(3600);
    expect(life.pet.step).toBeLessThan(30);
  });
});
