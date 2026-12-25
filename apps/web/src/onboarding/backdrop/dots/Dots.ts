/** Thousands of dots that lie on the planet, gather as the "o", and fly on to be oren. */
import { bufferOf, Program } from "../Program";
import { DOTS_FRAGMENT, DOTS_VERTEX } from "../shader/dots";
import { type Dot, onLetter, type Pixels, type Point, type Points, randomFrom } from "./points";

const COUNT = 36_000;
/** The "o" is looked at in this size, in pixels: its dots need no more. */
const LETTER_SIDE = 440;

/** The shader's attributes, and how many numbers a dot has for each. */
const PARTS = { birth: 2, birthColour: 3, from: 2, fromColour: 3, fromSize: 1, to: 2, toColour: 3, own: 1 } as const;
type Part = keyof typeof PARTS;

export class Dots {
  readonly program: Program;
  readonly #gl: WebGLRenderingContext;
  readonly #random = randomFrom(12);
  readonly #buffers = new Map<Part, WebGLBuffer>();
  #letter: readonly Dot[] = [];

  constructor(gl: WebGLRenderingContext) {
    this.#gl = gl;
    this.program = new Program(gl, DOTS_VERTEX, DOTS_FRAGMENT);
    for (const part of Object.keys(PARTS) as Part[]) this.#give(part, () => [0, 0, 0]);
    this.#give("own", () => [this.#random()]);
  }

  /** The dots of the "o". There are more of ours than that: each of its dots is several, until it bursts. */
  form(stroke: HTMLImageElement): void {
    this.#letter = onLetter(pixelsOf(stroke), randomFrom(23));
    const dotOf = (index: number): Dot => this.#letter[index % this.#letter.length]!;
    this.#give("from", (index) => [dotOf(index).x, dotOf(index).y]);
    this.#give("fromColour", (index) => dotOf(index).colour);
    this.#give("fromSize", (index) => [dotOf(index).size]);
  }

  comeFrom(planet: Points): void {
    this.#place("birth", "birthColour", () => planet.pick(this.#random));
  }

  /** Without a picture of oren to be, they are stars, and lost among the others. */
  goTo(home: Points | null): void {
    const star = (): Point => ({ x: (this.#random() - 0.5) * 2.4, y: (this.#random() - 0.5) * 1.4, colour: [0.72, 0.85, 1] });
    this.#place("to", "toColour", home?.count ? () => home.pick(this.#random) : star);
  }

  /** Over what is there already. The program has to be in use, and `density` is canvas pixels per CSS pixel. */
  draw(density: number): void {
    const gl = this.#gl;
    this.program.set("density", density);
    for (const [part, buffer] of this.#buffers) this.program.read(part, buffer, PARTS[part]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.POINTS, 0, COUNT);
    gl.disable(gl.BLEND);
  }

  #place(where: "birth" | "to", colour: "birthColour" | "toColour", pick: () => Point): void {
    const points = Array.from({ length: COUNT }, pick);
    this.#give(where, (index) => [points[index]!.x, points[index]!.y]);
    this.#give(colour, (index) => points[index]!.colour);
  }

  #give(part: Part, numbersOf: (index: number) => readonly number[]): void {
    const each = PARTS[part];
    const numbers = new Float32Array(COUNT * each);
    for (let index = 0; index < COUNT; index++) {
      const own = numbersOf(index);
      for (let i = 0; i < each; i++) numbers[index * each + i] = own[i]!;
    }
    this.#gl.deleteBuffer(this.#buffers.get(part) ?? null);
    this.#buffers.set(part, bufferOf(this.#gl, numbers));
  }
}

function pixelsOf(picture: HTMLImageElement): Pixels {
  const context = new OffscreenCanvas(LETTER_SIDE, LETTER_SIDE).getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("The intro needs a 2D canvas, and this window has none.");
  context.drawImage(picture, 0, 0, LETTER_SIDE, LETTER_SIDE);
  return context.getImageData(0, 0, LETTER_SIDE, LETTER_SIDE);
}
