import { type Coat, animalOf, bodyOf } from "../engine/animals";
import { headFrame } from "../engine/headFrame";
import type { Pet } from "../engine/pet";
import { HEAD } from "../engine/skeleton";
import { add, dot, unit } from "../engine/vectors";
import { type Camera, facingUs, look } from "./camera";
import { drawEye } from "./eyes";
import { type Place, disc, round, trace } from "./trace";

/** Where on the face: `right` and `down` say which way from the middle of the skull, `out` how far apart a pair is. */
interface FaceSpot {
  readonly right: number;
  readonly down: number;
  readonly out?: number;
}

/** A flat spot on the skull, seen from where we are. Nothing is drawn on one that is turned away. */
function onFace(pet: Pet, camera: Camera, { right, down, out = 0 }: FaceSpot, draw: (place: Place) => void): void {
  const { up, side, ahead } = headFrame(pet);
  const way = unit(add(add(ahead, side, right), up, -down));
  const [across, high] = [unit(add(side, way, -dot(side, way))), unit(add(up, way, -dot(up, way)))];
  if (facingUs(camera, way) < 0.1) return;
  const middle = add(add(pet.joints[HEAD]!, side, Math.sign(right) * out), way, bodyOf(pet).skull + 0.1);
  draw((x, y) => look(camera, add(add(middle, across, x), high, y)));
}

export function drawFace(ink: CanvasRenderingContext2D, pet: Pet, camera: Camera): void {
  const { eye, snout, skull } = bodyOf(pet);
  const { coat } = animalOf(pet.kind);
  ink.lineCap = ink.lineJoin = "round";
  for (const way of [-1, 1]) onFace(pet, camera, { right: eye.apart * way, down: eye.down, out: 1.1 }, (place) => drawEye(ink, pet, coat, place));
  if (snout.to[0] + snout.narrow > skull + 0.8) return drawMuzzle(ink, pet, coat, camera);
  onFace(pet, camera, { right: 0, down: 0.42 }, (place) => drawNose(ink, coat, place));
  onFace(pet, camera, { right: 0, down: 0.66 }, (place) => drawMouth(ink, pet, place));
}

function drawNose(ink: CanvasRenderingContext2D, coat: Coat, place: Place): void {
  ink.fillStyle = coat.nose;
  trace(ink, place, [[-0.8, 0.35], [0, 0.45], [0.8, 0.35], [0.15, -0.5], [-0.15, -0.5]]);
  ink.fill();
}

function drawMouth(ink: CanvasRenderingContext2D, { mouth }: Pet, place: Place): void {
  if (mouth.at < 0.05) return;
  ink.fillStyle = "#c8374a";
  ink.strokeStyle = "#1a0d0f";
  ink.lineWidth = 0.25;
  trace(ink, place, round(1.25, 1.7 * mouth.at));
  ink.fill();
  ink.stroke();
}

/** A long snout carries its nose on the tip, and under it the tongue. */
function drawMuzzle(ink: CanvasRenderingContext2D, pet: Pet, coat: Coat, camera: Camera): void {
  const { up, ahead } = headFrame(pet);
  const { snout } = bodyOf(pet);
  if (facingUs(camera, ahead) < -0.25) return;
  const tip = add(add(pet.joints[HEAD]!, ahead, snout.to[0] + snout.narrow * 0.72), up, snout.to[1] + snout.narrow * 0.5);
  const open = pet.mouth.at;
  if (open > 0.05) {
    const [x, y] = look(camera, add(add(tip, up, -snout.narrow * 1.15), ahead, -0.9));
    ink.fillStyle = "#ef7d8e";
    disc(ink, x, y + open * 0.9, 0.85, 0.5 + open * 1.5);
  }
  const [x, y] = look(camera, tip);
  ink.fillStyle = coat.nose;
  disc(ink, x, y, 1.15, 0.9);
  ink.fillStyle = "rgb(255 255 255 / 0.55)";
  disc(ink, x - 0.3, y - 0.35, 0.3, 0.2);
}
