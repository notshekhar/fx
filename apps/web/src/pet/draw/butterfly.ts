import { type Butterfly, LEAVES_FOR, isOnNose } from "../engine/butterfly";
import type { Pet } from "../engine/pet";
import { during } from "../engine/vectors";
import { type Camera, look } from "./camera";
import { OUTLINE_INK } from "./painter";
import { disc } from "./trace";

const COLORS = ["#f59a3c", "#5b9cf5", "#e877a8", "#f2c94c"] as const;
const BODY_INK = "#33343a";

/** One of the two wings you see, before it is folded. */
function drawWing(ink: CanvasRenderingContext2D, way: number, open: number, color: string): void {
  ink.save();
  ink.scale(way * open, 1);
  for (const [size, fill] of [[0.45, OUTLINE_INK], [0, color]] as const) {
    ink.fillStyle = fill;
    disc(ink, 1.6, -1.1, 1.6 + size, 1.75 + size);
    disc(ink, 1.25, 1.15, 1.15 + size, 1.25 + size);
  }
  ink.fillStyle = "rgb(255 255 255 / 0.55)";
  disc(ink, 2, -1.4, 0.5, 0.55);
  ink.restore();
}

export function drawButterfly(ink: CanvasRenderingContext2D, pet: Pet, camera: Camera): void {
  const { butterfly } = pet;
  if (!butterfly) return;
  const { at, t, hue, leaving }: Butterfly = butterfly;
  const rests = isOnNose(pet) && t > 1;
  const open = 0.25 + 0.75 * Math.abs(Math.sin(t * (rests ? 2.6 : 15)));
  const [x, y] = look(camera, at);
  ink.save();
  ink.globalAlpha = during(t, 0, 0.5) * (1 - during(leaving, LEAVES_FOR * 0.6, LEAVES_FOR));
  ink.translate(x, y + (rests ? 0 : Math.sin(t * 15) * 0.7));
  ink.rotate(Math.sin(t * 1.7) * 0.25);
  const color = COLORS[Math.floor(hue * COLORS.length)]!;
  for (const way of [-1, 1]) drawWing(ink, way, open, color);
  ink.fillStyle = BODY_INK;
  disc(ink, 0, 0, 0.42, 1.7);
  ink.restore();
}
