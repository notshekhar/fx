import { mix } from "../engine/vectors";

export type Spot2 = readonly [x: number, y: number];
/** From a flat spot on the face to the glass. */
export type Place = (x: number, y: number) => readonly [number, number, ...number[]];

export function trace(ink: CanvasRenderingContext2D, place: Place, points: readonly Spot2[]): void {
  ink.beginPath();
  points.forEach(([x, y], i) => {
    const [px, py] = place(x, y);
    if (i) ink.lineTo(px, py);
    else ink.moveTo(px, py);
  });
}

/** An ellipse, or the part of one between two turns. */
export const round = (wide: number, tall: number, from = 0, to = 1): Spot2[] =>
  Array.from({ length: 33 }, (_, i) => {
    const turn = mix(from, to, i / 32) * Math.PI * 2;
    return [Math.cos(turn) * wide, Math.sin(turn) * tall];
  });

export function disc(ink: CanvasRenderingContext2D, x: number, y: number, wide: number, tall = wide): void {
  ink.beginPath();
  ink.ellipse(x, y, wide, tall, 0, 0, Math.PI * 2);
  ink.fill();
}
