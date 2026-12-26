import { BOX, BOX_LEAVES, type Box, isInBox } from "../engine/box";
import type { Pet } from "../engine/pet";
import { type Vec, during } from "../engine/vectors";
import { type Camera, look } from "./camera";
import { OUTLINE_INK } from "./painter";
import { disc } from "./trace";

const FRONT_INK = "#d3a26a";
const INSIDE_INK = "#8f6437";
const FLAP_INK = "#e2b985";
const EDGE_INK = "#a87943";
const TAPE_INK = "#ecd3ac";
/** How far a flap hangs out, and how far down, in cm. */
const FLAP = { out: 5.5, down: 3.2 } as const;

type Corner = (across: number, up: number, near: number) => Vec;

/** A corner of the box: -1 to 1 from left to right, 0 to 1 from its floor to its rim, -1 to 1 from back to front. */
const cornerOf = ({ x, z, floor }: Box, camera: Camera): Corner => (across, up, near) => look(camera, [x + (across * BOX.wide) / 2, floor + up * BOX.high, z + (near * BOX.deep) / 2]);

function sheet(ink: CanvasRenderingContext2D, points: readonly Vec[], color: string): void {
  ink.beginPath();
  points.forEach(([x, y], i) => (i ? ink.lineTo(x, y) : ink.moveTo(x, y)));
  ink.closePath();
  ink.lineJoin = "round";
  ink.fillStyle = color;
  ink.strokeStyle = EDGE_INK;
  ink.lineWidth = 0.35;
  ink.fill();
  ink.stroke();
}

/** The light line round everything a pet has, so that it can be seen on any page. */
function outline(ink: CanvasRenderingContext2D, points: readonly Vec[]): void {
  ink.beginPath();
  points.forEach(([x, y], i) => (i ? ink.lineTo(x, y) : ink.moveTo(x, y)));
  ink.closePath();
  ink.lineJoin = "round";
  ink.strokeStyle = OUTLINE_INK;
  ink.lineWidth = 1.7;
  ink.stroke();
}

function flapOf(corner: Corner, side: 1 | -1): Vec[] {
  const [back, front] = [corner(side, 1, -1), corner(side, 1, 1)];
  const hangs = ([x, y, z]: Vec): Vec => [x + side * FLAP.out, y + FLAP.down, z];
  return [back, front, hangs(front), hangs(back)];
}

/** What is behind the pet: the inside, and the flaps. */
function drawBack(ink: CanvasRenderingContext2D, corner: Corner): void {
  const inside = [corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1)];
  const all = [corner(-1, 1, -1), corner(1, 1, -1), corner(1, 0, 1), corner(-1, 0, 1)];
  const flaps = ([-1, 1] as const).map((side) => flapOf(corner, side));
  for (const points of [all, ...flaps]) outline(ink, points);
  sheet(ink, inside, INSIDE_INK);
  for (const flap of flaps) sheet(ink, flap, FLAP_INK);
}

function drawFront(ink: CanvasRenderingContext2D, corner: Corner): void {
  sheet(ink, [corner(-1, 1, 1), corner(1, 1, 1), corner(1, 0, 1), corner(-1, 0, 1)], FRONT_INK);
  const [left, top] = corner(-0.09, 1, 1);
  const [right, end] = corner(0.09, 0.66, 1);
  ink.fillStyle = TAPE_INK;
  ink.fillRect(left, top, right - left, end - top);
  drawPawMark(ink, corner(0.55, 0.42, 1));
}

function drawPawMark(ink: CanvasRenderingContext2D, [x, y]: Vec): void {
  ink.fillStyle = EDGE_INK;
  disc(ink, x, y + 0.5, 1.25, 1);
  for (const [dx, dy] of [[-1.5, -0.9], [-0.55, -1.6], [0.55, -1.6], [1.5, -0.9]] as const) disc(ink, x + dx, y + dy, 0.45, 0.55);
}

/** Below the rim, a pet that is in the box is only seen between its walls. */
function clipToBox(ink: CanvasRenderingContext2D, corner: Corner): void {
  const [left, rim] = corner(-1, 1, 1);
  const [right, bottom] = corner(1, 0, 1);
  const high = 200;
  ink.beginPath();
  ink.rect(left - high, rim - high, right - left + high * 2, high);
  ink.rect(left, rim, right - left, bottom - rim);
  ink.clip();
}

/** Draws the pet, and the box round it. */
export function withBox(ink: CanvasRenderingContext2D, pet: Pet, camera: Camera, drawIt: () => void): void {
  const { box } = pet;
  if (!box) return drawIt();
  const corner = cornerOf(box, camera);
  const isIn = isInBox(pet);
  const inBox = (draw: () => void): void => {
    // It pops up out of the floor, a little too far at first.
    const grown = during(box.t, 0, 0.16) * (1 + Math.sin(during(box.t, 0.1, 0.42) * Math.PI) * 0.12);
    const [x, y] = corner(0, 0, 0);
    ink.save();
    ink.globalAlpha = 1 - during(box.leaving, BOX_LEAVES.from, BOX_LEAVES.to);
    ink.translate(x, y);
    ink.scale(2 - Math.max(1, grown), grown);
    ink.translate(-x, -y);
    draw();
    ink.restore();
  };
  inBox(() => drawBack(ink, corner));
  if (!isIn) inBox(() => drawFront(ink, corner));
  ink.save();
  if (isIn) clipToBox(ink, corner);
  drawIt();
  ink.restore();
  if (isIn) inBox(() => drawFront(ink, corner));
}
