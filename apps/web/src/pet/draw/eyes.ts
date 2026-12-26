import { type Coat, bodyOf } from "../engine/animals";
import type { Body } from "../engine/bodies";
import type { Pet } from "../engine/pet";
import { STEP } from "../engine/skeleton";
import { clamp, mix } from "../engine/vectors";
import { type Place, type Spot2, round, trace } from "./trace";

/** The part of the eye the lids leave free: round below, and cut off above by a lid that comes down in a curve. */
function eyeOpening(wide: number, tall: number, open: number): Spot2[] {
  return round(wide, tall).map(([x, y]) => {
    const curve = Math.max(0, 1 - (x / wide) ** 2);
    const lid = tall * (open * 2.1 - 1) + 0.35 * tall * curve;
    return [x, Math.min(y, Math.max(lid, -tall * Math.sqrt(curve) + 0.05))];
  });
}

export function drawEye(ink: CanvasRenderingContext2D, pet: Pet, coat: Coat, place: Place): void {
  const open = clamp(pet.eyes.at, 0, 1.2);
  const { eye } = bodyOf(pet);
  if (pet.spell || pet.limp > 0.5) return drawDizzyEye(ink, pet, coat, place);
  if (open < 0.22) return drawClosedEye(ink, pet, coat, place, eye);
  const [wide, tall] = [eye.wide, eye.tall * Math.max(1, open)];
  const opening = eyeOpening(wide, tall, Math.min(1, open));
  ink.save();
  trace(ink, place, opening);
  ink.fillStyle = coat.eye;
  ink.fill();
  ink.clip();
  drawPupil(ink, pet, coat, place, { ...eye, wide, tall });
  ink.restore();
  // A dark rim holds the eye together on light fur. Black fur is its own rim.
  if (!coat.rim) return;
  trace(ink, place, opening);
  ink.closePath();
  ink.strokeStyle = coat.rim;
  ink.lineWidth = 0.38;
  ink.stroke();
}

/** Pupils of cats are slits when all is calm, and huge when it is not. They move with the gaze, the light in them does not. */
function drawPupil(ink: CanvasRenderingContext2D, { pupil, gaze }: Pet, coat: Coat, place: Place, { wide, tall, slit }: Body["eye"]): void {
  const big = pupil.at;
  const [dx, dy] = [gaze.x.at * wide * 0.3, gaze.y.at * tall * 0.24];
  const spot = (color: string, follows: number, [x, y]: Spot2, [w, h]: Spot2): void => {
    ink.fillStyle = color;
    trace(ink, (px, py) => place(px + x * wide + dx * follows, py + y * tall + dy * follows), round(w * wide, h * tall));
    ink.fill();
  };
  // The iris is lighter at the bottom, where light falls through.
  spot(coat.glow, 0.5, [0, -0.62], [0.85, 0.55]);
  spot("#08080a", 1, [0, 0], slit ? [mix(0.16, 0.8, big), mix(0.74, 0.84, big)] : [0.74, 0.76]);
  spot("#fff", 0.4, [-0.3, 0.38], [0.25, 0.25]);
  spot("rgb(255 255 255 / 0.75)", 0.4, [0.32, -0.36], [0.12, 0.12]);
}

/** Happy eyes curve up, sleeping eyes curve down. */
function drawClosedEye(ink: CanvasRenderingContext2D, pet: Pet, coat: Coat, place: Place, { wide, tall }: Body["eye"]): void {
  ink.strokeStyle = coat.lid;
  ink.lineWidth = 0.55;
  trace(ink, place, pet.isHappy ? round(wide * 0.85, tall * 0.55, 0.04, 0.46) : round(wide * 0.85, tall * 0.4, 0.54, 0.96));
  ink.stroke();
}

function drawDizzyEye(ink: CanvasRenderingContext2D, pet: Pet, coat: Coat, place: Place): void {
  const turns = pet.step * STEP * 9;
  ink.lineWidth = 0.42;
  ink.strokeStyle = coat.lid;
  trace(ink, place, Array.from({ length: 30 }, (_, i): Spot2 => [Math.cos(turns + i * 0.42) * i * 0.055, Math.sin(turns + i * 0.42) * i * 0.055]));
  ink.stroke();
}
