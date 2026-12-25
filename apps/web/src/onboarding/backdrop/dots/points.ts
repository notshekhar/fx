/** The points dots come from and go to, found in pictures: the planet, the icon's "o", and oren itself. */
import type { OrenPicture } from "../../../loop/transport/desktopBridge";
import { RING_IN, RING_OUT, STROKE_REACH } from "../shader/ring";

export interface Pixels {
  readonly width: number;
  readonly height: number;
  /** Four bytes a pixel. */
  readonly data: Uint8Array | Uint8ClampedArray;
}

export type Random = () => number;
type Colour = readonly [red: number, green: number, blue: number];
export interface Point {
  readonly x: number;
  readonly y: number;
  readonly colour: Colour;
}
export interface Dot extends Point {
  /** In CSS pixels. */
  readonly size: number;
}

/** The same small list of random numbers every time: the "o" always has the same dots. */
export function randomFrom(seed: number): Random {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** Some pixels of a picture, and what place each of them is. Pixels, not points: there may be a million. */
export class Points {
  readonly #pixels: Pixels;
  readonly #chosen: Uint32Array;
  readonly #placeOf: (column: number, row: number) => readonly [x: number, y: number];
  readonly #redAt: 0 | 2;

  constructor(pixels: Pixels, chosen: Uint32Array, placeOf: (column: number, row: number) => readonly [number, number], order: "rgba" | "bgra" = "rgba") {
    this.#pixels = pixels;
    this.#chosen = chosen;
    this.#placeOf = placeOf;
    this.#redAt = order === "rgba" ? 0 : 2;
  }

  get count(): number {
    return this.#chosen.length;
  }

  pick(random: Random): Point {
    const { width, data } = this.#pixels;
    const pixel = this.#chosen[Math.floor(random() * this.#chosen.length)] ?? 0;
    const [x, y] = this.#placeOf(pixel % width, Math.floor(pixel / width));
    const part = (byte: number): number => (data[pixel * 4 + byte] ?? 0) / 255;
    return { x, y, colour: [part(this.#redAt), part(1), part(2 - this.#redAt)] };
  }
}

function choose({ data }: Pixels, isChosen: (pixel: number) => boolean): Uint32Array {
  const chosen = new Uint32Array(data.length / 4);
  let count = 0;
  for (let pixel = 0; pixel < chosen.length; pixel++) if (isChosen(pixel)) chosen[count++] = pixel;
  return chosen.slice(0, count);
}

/** Colours this close count as one, so that a button's shade is still the button. */
const shadeAt = (data: Pixels["data"], pixel: number): number =>
  ((data[pixel * 4]! >> 3) << 10) | ((data[pixel * 4 + 1]! >> 3) << 5) | (data[pixel * 4 + 2]! >> 3);
const SHADES = 1 << 15;
/** A colour that covers more of the window than this is what oren is written on, not what is written. */
const PAPER = 0.01;

/** Every word, icon, line and button of oren, in parts of the page window's height from its centre, y up. */
export function onHome(oren: OrenPicture, page: { readonly width: number; readonly height: number }): Points {
  const pixels: Pixels = { width: oren.width, height: oren.height, data: oren.pixels };
  const total = oren.width * oren.height;
  const covers = new Uint32Array(SHADES);
  for (let pixel = 0; pixel < total; pixel++) covers[shadeAt(oren.pixels, pixel)]! += 1;
  const ink = choose(pixels, (pixel) => covers[shadeAt(oren.pixels, pixel)]! < total * PAPER);
  const placeOf = (column: number, row: number) =>
    [(oren.x + column + 0.5 - page.width / 2) / page.height, (page.height / 2 - oren.y - row - 0.5) / page.height] as const;
  return new Points(pixels, ink, placeOf, "bgra");
}

/** The planet on the canvas, in its pixels from the bottom left corner. */
export interface Planet {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly squash: number;
  readonly roll: number;
}
export interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The part of the canvas that holds the planet and its ring. */
export function planetReach({ x, y, radius }: Planet, width: number, height: number): Area {
  const reach = radius * RING_OUT;
  const [left, bottom] = [Math.max(0, Math.floor(x - reach)), Math.max(0, Math.floor(y - reach))];
  const [right, top] = [Math.min(width, Math.ceil(x + reach)), Math.min(height, Math.ceil(y + reach))];
  return { x: left, y: bottom, width: Math.max(1, right - left), height: Math.max(1, top - bottom) };
}

/** Darker than this, all three colours together, it is the night between the ring's bands and not the ring. */
const NIGHT = 180;

/** Every bright pixel of the planet and its ring, in planet radii from its centre, y up. The rows start at the bottom, as WebGL reads them. */
export function onPlanet(area: Area & Pixels, planet: Planet): Points {
  const { width, data } = area;
  const [cos, sin] = [Math.cos(planet.roll), Math.sin(planet.roll)];
  const placeOf = (column: number, row: number) =>
    [(area.x + column + 0.5 - planet.x) / planet.radius, (area.y + row + 0.5 - planet.y) / planet.radius] as const;
  const isThere = (x: number, y: number): boolean => {
    if (Math.hypot(x, y) < 1) return true;
    const around = Math.hypot(x * cos + y * sin, (y * cos - x * sin) / planet.squash);
    return around > RING_IN && around < RING_OUT;
  };
  const chosen = choose(area, (pixel) => {
    const bright = data[pixel * 4]! + data[pixel * 4 + 1]! + data[pixel * 4 + 2]! > NIGHT;
    return bright && isThere(...placeOf(pixel % width, Math.floor(pixel / width)));
  });
  return new Points(area, chosen, placeOf);
}

/** No two dots of the "o" are nearer than this part of its picture's width: apart enough to be dots, not paint. */
export const APART = 0.0102;
const TRIES = 60_000;
/** Mostly the icon's blue, some of it catching the light. */
const BLUES: readonly Colour[] = [[0.31, 0.56, 0.97], [0.31, 0.56, 0.97], [0.31, 0.56, 0.97], [0.24, 0.47, 0.93], [0.44, 0.67, 1], [0.72, 0.85, 1]];
const PAINTED = 90;

/** The icon's "o" as dots, in planet radii from its centre, y up: scattered over all of its paint, none on another. */
export function onLetter(picture: Pixels, random: Random): Dot[] {
  const paint = choose(picture, (pixel) => picture.data[pixel * 4 + 3]! > PAINTED);
  const spots = new Points(picture, paint, (column, row) => [(column + 0.5) / picture.width, (row + 0.5) / picture.height]);
  return apart(spots, random).map(({ x, y }) => {
    const [across, up] = [(x - 0.5) * 2 * STROKE_REACH, (0.5 - y) * 2 * STROKE_REACH];
    return { x: across, y: up, colour: BLUES[Math.floor(random() * BLUES.length)]!, size: sizeAt(Math.hypot(across, up)) * (0.7 + 0.55 * random()) };
  });
}

/** Large in the middle of the band, fine at its edges. */
function sizeAt(around: number): number {
  const [middle, half] = [(RING_IN + RING_OUT) / 2, (RING_OUT - RING_IN) / 2];
  const inside = Math.max(0, 1 - Math.abs(around - middle) / half);
  return 1.3 + 2.4 * inside ** 0.8;
}

/** Points thrown at a picture, less those that fell too near an earlier one, which can only be in the same square or one next to it. */
function apart(spots: Points, random: Random): Point[] {
  const across = Math.ceil(1 / APART);
  const squares = new Map<number, Point>();
  const squareOf = (x: number, y: number): number => Math.floor(y / APART) * (across + 2) + Math.floor(x / APART);
  const isFree = ({ x, y }: Point): boolean => {
    for (const down of [-APART, 0, APART]) {
      for (const right of [-APART, 0, APART]) {
        const near = squares.get(squareOf(x + right, y + down));
        if (near && Math.hypot(near.x - x, near.y - y) < APART) return false;
      }
    }
    return true;
  };
  for (let i = 0; i < TRIES; i++) {
    const spot = spots.pick(random);
    if (isFree(spot)) squares.set(squareOf(spot.x, spot.y), spot);
  }
  return [...squares.values()];
}
