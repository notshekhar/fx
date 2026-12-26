/** Paints pets with WebGL, one at a time, on a square canvas of its own that others then draw from. */
import { type Coat, animalOf } from "../engine/animals";
import type { Pet } from "../engine/pet";
import type { Vec } from "../engine/vectors";
import { type Camera, look } from "./camera";
import { type PlacedMark, marksOf } from "./marks";
import { FUR_SHADER, SHEET_SHADER } from "./shader";
import { type Group, shapesOf } from "./shapes";

/** How wide the light line round every pet is, in cm. It keeps a black cat visible on a black desktop. */
const OUTLINE = 1;
export const OUTLINE_INK = "#f3f2ec";

const rgb = (hex: string): number[] => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

export interface Sheet {
  /** The point of the room, in cm on the glass, that is in its middle. */
  readonly middle: readonly [number, number];
  /** How wide it is, in cm and in pixels. */
  readonly wide: number;
  readonly pixels: number;
}

export class PetPainter {
  readonly canvas = document.createElement("canvas");
  readonly #gl: WebGL2RenderingContext;
  readonly #program: WebGLProgram;
  readonly #places = new Map<string, WebGLUniformLocation | null>();

  constructor() {
    const gl = this.canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error("WebGL is not available");
    this.#gl = gl;
    this.#program = gl.createProgram();
    this.#addShader(gl.VERTEX_SHADER, SHEET_SHADER);
    this.#addShader(gl.FRAGMENT_SHADER, FUR_SHADER);
    gl.linkProgram(this.#program);
    if (!gl.getProgramParameter(this.#program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.#program) ?? "The pet's shader does not link");
    gl.useProgram(this.#program);
  }

  #addShader(kind: number, source: string): void {
    const gl = this.#gl;
    const shader = gl.createShader(kind);
    if (!shader) throw new Error("WebGL has no room for a shader");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(this.#program, shader);
  }

  #place(name: string): WebGLUniformLocation | null {
    let place = this.#places.get(name);
    if (place === undefined) this.#places.set(name, (place = this.#gl.getUniformLocation(this.#program, name)));
    return place;
  }

  paint(pet: Pet, camera: Camera, { middle, wide, pixels }: Sheet): void {
    const gl = this.#gl;
    const { coat } = animalOf(pet.kind);
    if (this.canvas.width !== pixels) this.canvas.width = this.canvas.height = pixels;
    gl.viewport(0, 0, pixels, pixels);
    const groups = shapesOf(pet, coat, camera).sort((a, b) => look(camera, a.at)[2] - look(camera, b.at)[2]);
    this.#sendShapes(groups, camera);
    this.#sendMarks(marksOf(pet, coat, camera), groups, camera);
    this.#sendInks(coat);
    gl.uniform2fv(this.#place("middle"), middle);
    gl.uniform1f(this.#place("sheet"), wide);
    gl.uniform1f(this.#place("pixel"), wide / pixels);
    gl.uniform1f(this.#place("edge"), OUTLINE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #sendShapes(groups: readonly Group[], camera: Camera): void {
    const gl = this.#gl;
    const shapes = groups.flatMap((group, order) => group.shapes.map((shape) => ({ ...shape, order })));
    gl.uniform4fv(this.#place("from"), shapes.flatMap(({ from, wide, order }) => end(camera, from, wide, order)));
    gl.uniform4fv(this.#place("to"), shapes.flatMap(({ to, narrow, blend }) => end(camera, to, narrow, blend)));
    gl.uniform3fv(this.#place("look"), shapes.flatMap(({ tone, crease, shade }) => [tone, crease, shade]));
    gl.uniform1i(this.#place("shapes"), shapes.length);
  }

  #sendMarks(marks: readonly PlacedMark[], groups: readonly Group[], camera: Camera): void {
    const gl = this.#gl;
    gl.uniform1i(this.#place("marks"), marks.length);
    if (!marks.length) return;
    const orderOf = (name: string): number => groups.findIndex((group) => group.name === name);
    gl.uniform4fv(this.#place("markFrom"), marks.flatMap(({ from, wide, group }) => end(camera, from, wide, orderOf(group))));
    // An ink's fraction is how soft the mark's edge is.
    gl.uniform4fv(this.#place("markTo"), marks.flatMap(({ to, narrow, ink, soft }) => end(camera, to, narrow, ink + soft / 4)));
  }

  #sendInks({ base, dark, light = base, extra = base, crease }: Coat): void {
    const gl = this.#gl;
    gl.uniform3fv(this.#place("base"), rgb(base));
    gl.uniform3fv(this.#place("inks"), [dark, light, extra].flatMap(rgb));
    gl.uniform3fv(this.#place("creaseInk"), rgb(crease));
    gl.uniform3fv(this.#place("edgeInk"), rgb(OUTLINE_INK));
  }

  /** Browsers only keep a few of these alive at a time. */
  dispose(): void {
    this.#gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

/** One end of a cone as the shader wants it: where on the glass, how thick, and one more number. */
function end(camera: Camera, point: Vec, radius: number, last: number): number[] {
  const [x, y] = look(camera, point);
  return [x, y, radius, last];
}
