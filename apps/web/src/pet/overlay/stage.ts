/**
 * Draws the pet and its wool, each on a small canvas that moves with it. One
 * canvas as large as the screen would be redrawn in full for every step.
 */
import type { Pet } from "../engine/pet";
import { PET_SHEET, drawPet, petCorner } from "../draw/pet";
import { type View, inWorld } from "../draw/camera";
import { PetPainter } from "../draw/painter";
import { drawWool, woolBox } from "../draw/wool";
import type { PetLife } from "./life";

/** The wool's canvas grows in steps of this many points, so that it is not made anew for every bit of thread. */
const SIZE_STEP = 64;
/** Seconds after which wool that lies still need not be drawn again. */
const STILL_AFTER = 0.3;

class Sheet {
  readonly #canvas = document.createElement("canvas");
  readonly ink: CanvasRenderingContext2D;

  constructor(name: string) {
    this.#canvas.id = name;
    const ink = this.#canvas.getContext("2d");
    if (!ink) throw new Error("There is no canvas to draw a pet on");
    this.ink = ink;
    document.body.append(this.#canvas);
  }

  /** Empty, at a place of the page, and as sharp as the screen. */
  prepare(x: number, y: number, width: number, height: number, density: number): void {
    const [across, down] = [Math.ceil(width * density), Math.ceil(height * density)];
    if (this.#canvas.width !== across || this.#canvas.height !== down) {
      Object.assign(this.#canvas, { width: across, height: down });
      Object.assign(this.#canvas.style, { width: `${across / density}px`, height: `${down / density}px` });
    }
    this.#canvas.style.transform = `translate(${x}px, ${y}px)`;
    this.ink.setTransform(density, 0, 0, density, 0, 0);
    this.ink.clearRect(0, 0, width, height);
  }

  putBehind(isBehind: boolean): void {
    this.#canvas.style.zIndex = isBehind ? "0" : "2";
  }
}

export class Stage {
  readonly #painter = new PetPainter();
  readonly #wool = new Sheet("wool");
  readonly #pet = new Sheet("pet");
  /** The wool that lies where it was last drawn. */
  #settled: Pet["wool"] | null = null;

  draw({ pet, view }: PetLife, density: number, showsSkeleton: boolean): void {
    this.#drawWool(pet, view, density);
    const corner = petCorner(pet, view);
    const size = PET_SHEET * view.scale;
    this.#pet.prepare(corner.x, corner.y, size, size, density);
    drawPet(this.#pet.ink, pet, view, this.#painter, showsSkeleton);
  }

  #drawWool(pet: Pet, view: View, density: number): void {
    this.#wool.putBehind(!pet.hasWool && pet.wool.z < pet.z - 2);
    if (this.#settled === pet.wool && pet.wool.still > STILL_AFTER) return;
    this.#settled = pet.wool.still > STILL_AFTER ? pet.wool : null;
    const { left, top, right, bottom } = woolBox(pet, view.camera);
    const corner = { x: view.left + (left - view.camera.x) * view.scale, y: view.floor + top * view.scale };
    const grown = (cm: number): number => Math.ceil((cm * view.scale) / SIZE_STEP) * SIZE_STEP;
    this.#wool.prepare(corner.x, corner.y, grown(right - left), grown(bottom - top), density);
    inWorld(this.#wool.ink, view, corner, () => drawWool(this.#wool.ink, pet, view.camera));
  }
}
