import { describe, expect, it } from "vitest";

import { RING_IN, RING_OUT } from "../shader/ring";
import { APART, onHome, onLetter, onPlanet, type Pixels, type Point, type Points, planetReach, randomFrom } from "./points";

type Bytes = readonly [number, number, number, number];

function picture(width: number, height: number, colourAt: (column: number, row: number) => Bytes): Pixels {
  const data = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) data.set(colourAt(pixel % width, Math.floor(pixel / width)), pixel * 4);
  return { width, height, data };
}

function picks(points: Points): Point[] {
  const random = randomFrom(7);
  return Array.from({ length: 500 }, () => points.pick(random));
}

describe("onHome", () => {
  it("lands on what oren writes, not on what it is written on, and in its colours", () => {
    // A sidebar and a page, with a blue button (as BGRA) of 20 by 10 at 100, 50.
    const isButton = (x: number, y: number) => x >= 100 && x < 120 && y >= 50 && y < 60;
    const { data, ...size } = picture(300, 200, (x, y) => (isButton(x, y) ? [250, 130, 70, 255] : x < 60 ? [20, 20, 20, 255] : [30, 30, 30, 255]));
    // oren stands 10 to the right of the page's window and 5 below its top.
    const points = onHome({ x: 10, y: 5, ...size, pixels: data as Uint8Array }, { width: 400, height: 250 });

    expect(points.count).toBe(200);
    for (const { x, y, colour } of picks(points)) {
      expect(isButton(x * 250 + 200 - 10, 125 - y * 250 - 5)).toBe(true);
      expect(colour).toEqual([70 / 255, 130 / 255, 250 / 255]);
    }
  });
});

describe("onPlanet", () => {
  it("keeps the bright pixels of the planet and its ring, and none of the stars around them", () => {
    const planet = { x: 200, y: 150, radius: 60, squash: 0.3, roll: 0.4 };
    const area = planetReach(planet, 400, 300);
    const points = onPlanet({ ...area, ...picture(area.width, area.height, () => [200, 200, 200, 255]) }, planet);

    const found = picks(points).map(({ x, y }) => {
      const across = x * Math.cos(planet.roll) + y * Math.sin(planet.roll);
      const up = (y * Math.cos(planet.roll) - x * Math.sin(planet.roll)) / planet.squash;
      return { fromCentre: Math.hypot(x, y), around: Math.hypot(across, up) };
    });
    const onRing = found.filter(({ fromCentre }) => fromCentre >= 1);
    expect(onRing.length).toBeGreaterThan(0);
    expect(onRing.length).toBeLessThan(found.length);
    for (const { around } of onRing) {
      expect(around).toBeGreaterThan(RING_IN);
      expect(around).toBeLessThan(RING_OUT);
    }
  });

  it("finds nothing on a planet that is all night", () => {
    const planet = { x: 50, y: 50, radius: 20, squash: 0.3, roll: 0 };
    const area = planetReach(planet, 100, 100);
    expect(onPlanet({ ...area, ...picture(area.width, area.height, () => [20, 20, 40, 255]) }, planet).count).toBe(0);
  });
});

describe("onLetter", () => {
  it("scatters dots over the paint, apart from each other, the same way every time", () => {
    // Paint on the left half of the picture only.
    const paint = picture(200, 200, (column) => [0, 0, 0, column < 100 ? 255 : 0]);
    const dots = onLetter(paint, randomFrom(3));
    const reach = Math.max(...dots.map(({ x, y }) => Math.max(Math.abs(x), Math.abs(y))));

    expect(dots.length).toBeGreaterThan(1000);
    expect(dots.every(({ x }) => x < 0)).toBe(true);
    // The picture is two reaches wide.
    const nearest = Math.min(...dots.map((dot, i) => Math.min(...dots.slice(i + 1).map(({ x, y }) => Math.hypot(x - dot.x, y - dot.y)))));
    expect(nearest).toBeGreaterThan(APART * 2 * reach * 0.99);
    expect(onLetter(paint, randomFrom(3))).toEqual(dots);
  });
});
