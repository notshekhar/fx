/** Numbers and points. A point is `[x, y, z]` in cm: x along the floor, y up, z towards you. */
export type Vec = [x: number, y: number, z: number];

export const smooth = (x: number): number => x * x * (3 - 2 * x);
export const mix = (from: number, to: number, part: number): number => from + (to - from) * part;
export const clamp = (x: number, least: number, most: number): number => Math.min(most, Math.max(least, x));
export const fraction = (x: number): number => x - Math.floor(x);
/** How far `t` is from `start` to `end`, from 0 to 1, eased. */
export const during = (t: number, start: number, end: number, ease = smooth): number => ease(clamp((t - start) / (end - start), 0, 1));

export const UP: Vec = [0, 1, 0];
export const add = (a: Vec, b: Vec, by = 1): Vec => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
export const minus = (a: Vec, b: Vec): Vec => add(a, b, -1);
export const scaled = (a: Vec, by: number): Vec => [a[0] * by, a[1] * by, a[2] * by];
export const between = (a: Vec, b: Vec, part: number): Vec => [mix(a[0], b[0], part), mix(a[1], b[1], part), mix(a[2], b[2], part)];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const size = (a: Vec): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec): Vec => scaled(a, 1 / (size(a) || 1));

/** The same direction, written so that turning to it goes the short way round. */
export const nearestTurn = (from: number, to: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));
