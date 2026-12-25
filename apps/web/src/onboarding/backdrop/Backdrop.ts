/** Draws the look of the moment on a canvas that fills the screen. */
import type { OrenPicture } from "../../loop/transport/desktopBridge";
import { Dots } from "./dots/Dots";
import { onHome, onPlanet, planetReach } from "./dots/points";
import { LOOK_KEYS, NOTHING, type Look } from "./looks";
import cloudsPicture from "./clouds.webp";
import galaxyPicture from "./galaxy.webp";
import landPicture from "./land.webp";
import strokePicture from "./stroke.webp";
import { bufferOf, Program } from "./Program";
import { FRAGMENT, VERTEX } from "./shader";
import { type Ease, Tween } from "./Tween";

/** Everything past this many pixels is upscaled: the planet is a heavy shader, and a 5K screen has 14 million. */
const MOST_PIXELS = 3_200_000;
/** The shaders' names for the pictures, and the texture unit of each. */
const PICTURES = { stroke: 0, galaxy: 1, land: 2, clouds: 3 } as const;
const CORNER = 12;
/** Time constant of the picture following the pointer: heavy, like something far away. */
const GAZE_SECONDS = 0.35;
/** How far the planet itself goes with it, from the shader (window.ts). */
const GAZE_REACH = 0.022;

export class Backdrop {
  readonly #canvas: HTMLCanvasElement;
  readonly #window: HTMLElement;
  readonly #gl: WebGLRenderingContext;
  readonly #picture: Program;
  readonly #dots: Dots;
  /** One triangle larger than the canvas: every pixel runs the fragment shader once. */
  readonly #cover: WebGLBuffer;
  readonly #tween = new Tween(NOTHING);
  readonly #gaze = { x: 0, y: 0 };
  /** Resolves once there is paint for the "o", a sky, and a planet. */
  readonly ready: Promise<unknown>;
  #pointer = { x: 0, y: 0 };
  #drawnAt = 0;
  /** How far we have come through the stars. Added up frame by frame: the pace changes, and the stars must not jump. */
  #travelled = 0;

  /** `window_` is the element the picture's window lines up with. */
  constructor(canvas: HTMLCanvasElement, window_: HTMLElement) {
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) throw new Error("The intro needs WebGL, and this window has none.");
    // The planet's maps are wrapped round a ball, where only we know which size of them a pixel needs.
    gl.getExtension("EXT_shader_texture_lod");
    this.#canvas = canvas;
    this.#window = window_;
    this.#gl = gl;
    this.#picture = new Program(gl, VERTEX, FRAGMENT);
    this.#dots = new Dots(gl);
    this.#cover = bufferOf(gl, new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.#picture.use();
    for (const [name, unit] of Object.entries(PICTURES)) this.#picture.setPicture(name, unit);
    this.ready = Promise.all([
      this.#loadPicture(strokePicture, PICTURES.stroke).then((stroke) => this.#dots.form(stroke)),
      this.#loadPicture(galaxyPicture, PICTURES.galaxy),
      this.#loadMap(landPicture, PICTURES.land),
      this.#loadMap(cloudsPicture, PICTURES.clouds),
    ]);
    requestAnimationFrame(this.#frame);
  }

  to(look: Partial<Look>, seconds: number, ease?: Ease): void {
    this.#tween.to(look, seconds, performance.now() / 1000, ease);
  }

  /** Where the pointer is, from -1 to 1 across the screen, y up: the picture turns towards it a little. */
  lookAt(x: number, y: number): void {
    this.#pointer = { x, y };
  }

  /** Takes the colours of the planet and its ring for the dots, which then lie exactly on them. Call it before they fade. */
  comeApart(): void {
    const now = performance.now() / 1000;
    this.#draw(now);
    const { width, height } = this.#canvas;
    const unit = this.#window.offsetHeight * this.#fit();
    const planet = {
      x: width / 2 + (this.#tween.at("x", now) + this.#gaze.x * GAZE_REACH) * unit,
      y: height / 2 + (this.#tween.at("y", now) + this.#gaze.y * GAZE_REACH) * unit,
      radius: this.#tween.at("radius", now) * unit,
      squash: this.#tween.at("squash", now),
      roll: this.#tween.at("roll", now),
    };
    const area = planetReach(planet, width, height);
    const data = new Uint8Array(area.width * area.height * 4);
    // In the same task as the drawing: after it the canvas is empty again.
    this.#gl.readPixels(area.x, area.y, area.width, area.height, this.#gl.RGBA, this.#gl.UNSIGNED_BYTE, data);
    this.#dots.comeFrom(onPlanet({ ...area, data }, planet));
  }

  /** Where the dots go when they leave the "o": to all that is written and drawn on oren. */
  settleOn(oren: OrenPicture | null): void {
    this.#dots.goTo(oren && onHome(oren, { width: this.#window.offsetWidth, height: this.#window.offsetHeight }));
  }

  readonly #frame = (milliseconds: number): void => {
    this.#draw(milliseconds / 1000);
    requestAnimationFrame(this.#frame);
  };

  #draw(now: number): void {
    const seconds = now - this.#drawnAt;
    this.#follow(seconds);
    this.#travelled += seconds * this.#tween.at("pace", now);
    this.#drawnAt = now;
    const scale = this.#fit();
    const { width, height } = this.#canvas;
    const gl = this.#gl;
    gl.viewport(0, 0, width, height);
    this.#tell(this.#picture, now, scale);
    this.#picture.read("at", this.#cover, 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (this.#tween.at("dots", now) === 0) return;
    this.#tell(this.#dots.program, now, scale);
    this.#dots.draw(scale);
  }

  /** Takes a program in use, and tells it the screen, the moment and the look. */
  #tell(program: Program, now: number, scale: number): void {
    const { offsetWidth, offsetHeight } = this.#window;
    program.use();
    program.set("size", this.#canvas.width, this.#canvas.height);
    program.set("room", offsetWidth / offsetHeight / 2, 0.5);
    program.set("unit", offsetHeight * scale);
    program.set("corner", CORNER / offsetHeight);
    program.set("time", now);
    program.set("travelled", this.#travelled);
    program.set("gaze", this.#gaze.x, this.#gaze.y);
    for (const key of LOOK_KEYS) program.set(key, this.#tween.at(key, now));
  }

  #follow(seconds: number): void {
    const part = 1 - Math.exp(-seconds / GAZE_SECONDS);
    this.#gaze.x += (this.#pointer.x - this.#gaze.x) * part;
    this.#gaze.y += (this.#pointer.y - this.#gaze.y) * part;
  }

  /** Canvas pixels per CSS pixel. */
  #fit(): number {
    const { clientWidth, clientHeight } = this.#canvas;
    const scale = Math.min(devicePixelRatio, Math.sqrt(MOST_PIXELS / (clientWidth * clientHeight)));
    const width = Math.round(clientWidth * scale);
    const height = Math.round(clientHeight * scale);
    if (this.#canvas.width !== width) this.#canvas.width = width;
    if (this.#canvas.height !== height) this.#canvas.height = height;
    return scale;
  }

  /** Puts a picture in a texture unit, which it keeps. */
  async #loadPicture(url: string, unit: number): Promise<HTMLImageElement> {
    const gl = this.#gl;
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    // These are all WebGL 1 allows for a picture whose sides are not powers of two.
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return picture;
  }

  /** A map of a whole world: it goes round without a seam, and is kept in smaller sizes too, for a far planet. */
  async #loadMap(url: string, unit: number): Promise<void> {
    await this.#loadPicture(url, unit);
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}
