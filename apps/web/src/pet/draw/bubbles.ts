import { BURSTS_FOR, type Bubble } from "../engine/bubbles";
import type { Pet } from "../engine/pet";
import { during, mix } from "../engine/vectors";
import { type Camera, look } from "./camera";
import { OUTLINE_INK } from "./painter";
import { disc } from "./trace";

const SKIN_INK = "#6db6e8";
const FILL_INK = "rgb(150 210 245 / 0.2)";
const TINT_INK = "rgb(236 140 200 / 0.75)";
const DROPS = 7;

/** Only a skin, with the light on it. It has to be seen on white and on black. */
function drawWhole(ink: CanvasRenderingContext2D, { t, radius, sways }: Bubble): void {
  const grown = radius * during(t, 0, 0.35);
  const wobbles = 1 + Math.sin(t * 7 + sways) * 0.05;
  ink.scale(wobbles, 1 / wobbles);
  ink.fillStyle = FILL_INK;
  disc(ink, 0, 0, grown);
  for (const [width, color] of [[0.85, OUTLINE_INK], [0.38, SKIN_INK]] as const) {
    ink.lineWidth = width;
    ink.strokeStyle = color;
    ink.stroke();
  }
  ink.lineCap = "round";
  ink.strokeStyle = TINT_INK;
  ink.beginPath();
  ink.arc(0, 0, grown * 0.74, 0.3, 1.5);
  ink.stroke();
  ink.fillStyle = OUTLINE_INK;
  disc(ink, -grown * 0.4, -grown * 0.42, grown * 0.24, grown * 0.17);
}

function drawBurst(ink: CanvasRenderingContext2D, radius: number, popped: number): void {
  const part = popped / BURSTS_FOR;
  ink.globalAlpha = 1 - part;
  ink.fillStyle = SKIN_INK;
  for (let i = 0; i < DROPS; i++) {
    const turn = (i / DROPS) * Math.PI * 2;
    const far = radius * mix(1, 1.9, part);
    disc(ink, Math.cos(turn) * far, Math.sin(turn) * far, 0.42 * (1 - part * 0.5));
  }
}

export function drawBubbles(ink: CanvasRenderingContext2D, { bubbles }: Pet, camera: Camera): void {
  for (const bubble of bubbles) {
    const [x, y] = look(camera, bubble.at);
    ink.save();
    ink.translate(x, y);
    if (bubble.popped === null) drawWhole(ink, bubble);
    else drawBurst(ink, bubble.radius, bubble.popped);
    ink.restore();
  }
}
