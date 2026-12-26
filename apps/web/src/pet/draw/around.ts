/** What goes with a pet: its shadow, the small things it says, a tap's splash, and the stars over a dizzy head. */
import { bodyOf } from "../engine/animals";
import type { Pet, Puff } from "../engine/pet";
import { CHEST, HEAD, HIP, LEG, STEP } from "../engine/skeleton";
import { type Vec, during, mix } from "../engine/vectors";
import { type Camera, type View, look } from "./camera";
import { OUTLINE_INK } from "./painter";
import { disc } from "./trace";

const WORD_INK = "#33343a";
const STAR_INK = "#f5c542";
const DUST_INK = "#a58a6d";
const FONT = '"DM Sans Variable", "DM Sans", system-ui, sans-serif';

export function drawPetShadow(ink: CanvasRenderingContext2D, pet: Pet, camera: Camera): void {
  const spot = (joint: Vec, width: number, strength: number): void => {
    const height = joint[1] - pet.floor;
    const [x, y] = look(camera, [joint[0], pet.floor, joint[2]]);
    const spread = width * (1 + height * 0.012);
    const shade = ink.createRadialGradient(0, 0, 0, 0, 0, spread);
    shade.addColorStop(0, `rgb(0 0 0 / ${strength * Math.max(0, 1 - height / 90)})`);
    shade.addColorStop(1, "rgb(0 0 0 / 0)");
    ink.save();
    ink.translate(x, y);
    ink.scale(1, 0.3);
    ink.fillStyle = shade;
    ink.fillRect(-spread, -spread, spread * 2, spread * 2);
    ink.restore();
  };
  spot(pet.joints[HIP]!, 11, 0.24);
  spot(pet.joints[CHEST]!, 11, 0.24);
  for (const { first } of LEG) {
    const paw = pet.joints[first + 3]!;
    spot(paw, 4.4, 0.3 * Math.max(0, 1 - (paw[1] - pet.floor - bodyOf(pet).paw) / 8));
  }
}

export function drawPuffs(ink: CanvasRenderingContext2D, pet: Pet, view: View): void {
  for (const puff of pet.puffs) {
    const [x, y] = look(view.camera, [puff.x, puff.y, puff.z]);
    if (puff.says === "hit") drawHit(ink, x, y, puff.t);
    else if (puff.says === "dust") drawDust(ink, x, y, puff);
    else drawWord(ink, x, y, puff, view.scale);
  }
  ink.globalAlpha = 1;
}

function drawWord(ink: CanvasRenderingContext2D, x: number, y: number, { says, t, way }: Puff, scale: number): void {
  const isWord = says.length > 1;
  ink.globalAlpha = during(t, 0, 0.15) * (1 - during(t, 1, 1.7));
  // Letters stay readable however small the pet is.
  ink.font = `600 ${Math.max(isWord ? 5 : 4.5, 11 / scale)}px ${FONT}`;
  drawOutlined(ink, says, x + (isWord ? 0 : Math.sin(t * 3 + way * 3) * 2 + way * t * 3), y - 1 - t * (isWord ? 2 : 9), WORD_INK);
}

/** There may be anything behind it: a light line round the letters keeps them readable. */
function drawOutlined(ink: CanvasRenderingContext2D, says: string, x: number, y: number, color: string): void {
  ink.textAlign = "center";
  ink.lineJoin = "round";
  ink.lineWidth = 1.6;
  ink.strokeStyle = OUTLINE_INK;
  ink.strokeText(says, x, y);
  ink.fillStyle = color;
  ink.fillText(says, x, y);
}

/** Where a paw came down: short lines that jump outwards. It starts at 1.2 s, so it is gone after half a second. */
function drawHit(ink: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const part = during(t, 1.2, 1.5, (z) => 1 - (1 - z) ** 3);
  ink.globalAlpha = 1 - during(t, 1.4, 1.65);
  ink.lineCap = "round";
  ink.beginPath();
  for (let i = 0; i < 7; i++) {
    const turn = (i / 7) * Math.PI * 2;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn) * 0.5];
    ink.moveTo(x + cos * mix(3, 6, part), y + sin * mix(3, 6, part));
    ink.lineTo(x + cos * mix(4, 8, part), y + sin * mix(4, 8, part));
  }
  for (const [width, color] of [[1.8, OUTLINE_INK], [0.7, WORD_INK]] as const) {
    ink.lineWidth = width;
    ink.strokeStyle = color;
    ink.stroke();
  }
}

/** A crumb of earth that flies off behind it. It starts at 1.1 s, like a hit, to be gone soon. */
function drawDust(ink: CanvasRenderingContext2D, x: number, y: number, { t, way }: Puff): void {
  const flies = t - 1.1;
  // Every crumb has its own way: how it began decides.
  const own = Math.sin(x * 12.9) * 0.5 + 0.5;
  ink.globalAlpha = 1 - during(flies, 0.25, 0.55);
  ink.fillStyle = DUST_INK;
  disc(ink, x + way * flies * mix(40, 75, own), y + Math.min(0, 200 * flies ** 2 - flies * mix(45, 80, own)), mix(0.6, 1.2, own), mix(0.6, 1.1, own));
}

/** Going round over a dizzy head. */
export function drawStars(ink: CanvasRenderingContext2D, pet: Pet, camera: Camera): void {
  if (pet.limp <= 0) return;
  const [x, y] = look(camera, pet.joints[HEAD]!);
  ink.font = `600 4.5px ${FONT}`;
  for (let i = 0; i < 4; i++) {
    const turn = pet.step * STEP * 5 + (i * Math.PI) / 2;
    drawOutlined(ink, "★", x + Math.cos(turn) * 9, y - 9 + Math.sin(turn) * 3, STAR_INK);
  }
}
