/** A small picture of an animal's face, for choosing one. */
import type { PetKind } from "../engine/animals";
import { newPet } from "../engine/newPet";
import { HEAD } from "../engine/skeleton";
import { UP, add } from "../engine/vectors";
import { SIDE_TILT, cameraAt, inWorld, look } from "./camera";
import { drawFace } from "./face";
import type { PetPainter } from "./painter";

/** This much of the animal is in the picture, in cm. */
const WIDE = 27;

/** Fills a square canvas that is `size` CSS pixels wide. */
export function drawPortrait(canvas: HTMLCanvasElement, kind: PetKind, painter: PetPainter, size: number): void {
  const pet = newPet({ kind, x: 0, floor: 0, seed: 1, yaw: 0.95, wool: { x: 0 } });
  const camera = cameraAt(0, 0, SIDE_TILT);
  const [x, y] = look(camera, add(pet.joints[HEAD]!, UP, 2));
  const pixels = Math.round(size * devicePixelRatio);
  canvas.width = canvas.height = pixels;
  painter.paint(pet, camera, { middle: [x, y], wide: WIDE, pixels });
  const ink = canvas.getContext("2d");
  if (!ink) return;
  ink.drawImage(painter.canvas, 0, 0);
  const scale = pixels / WIDE;
  inWorld(ink, { left: pixels / 2 - x * scale, floor: pixels / 2 - y * scale, scale, camera }, { x: 0, y: 0 }, () => drawFace(ink, pet, camera));
}
