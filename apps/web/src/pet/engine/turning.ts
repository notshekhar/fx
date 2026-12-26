/** Turning things in space: three axes at right angles, and turns written as an axle with the angle for its length. */
import { type Vec, add, cross, dot, scaled, size, unit } from "./vectors";

/** Ahead, up and the pet's right. */
export type Axes = [ahead: Vec, up: Vec, side: Vec];

export const eachAxis = (axes: Axes, change: (axis: Vec, index: 0 | 1 | 2) => Vec): Axes => [change(axes[0], 0), change(axes[1], 1), change(axes[2], 2)];

/** Turns three axes together. The length of `by` is the angle. */
export function turnAxes(axes: Axes, by: Vec): Axes {
  const angle = size(by);
  if (angle < 1e-9) return axes;
  const axle = unit(by);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return eachAxis(axes, (axis) => add(add(scaled(axis, cos), cross(axle, axis), sin), axle, dot(axle, axis) * (1 - cos)));
}

/** The turn, as an axle with the angle for its length, that takes one set of axes to another. */
export function turnBetween(from: Axes, to: Axes): Vec {
  const axle = from.reduce<Vec>((sum, axis, k) => add(sum, cross(axis, to[k]!), 0.5), [0, 0, 0]);
  const cos = (from.reduce((sum, axis, k) => sum + dot(axis, to[k]!), 0) - 1) / 2;
  const angle = Math.atan2(size(axle), cos);
  // Exactly upside down every way round is as good: it rolls over its own back.
  return size(axle) < 1e-3 ? (cos > 0 ? [0, 0, 0] : scaled(from[0], Math.PI)) : scaled(unit(axle), angle);
}

/** Looking along `yaw` with the nose down by `dip`. */
export function axesOf(yaw: number, dip: number): Axes {
  const ahead: Vec = [Math.cos(yaw) * Math.cos(dip), -Math.sin(dip), Math.sin(yaw) * Math.cos(dip)];
  const side: Vec = [-Math.sin(yaw), 0, Math.cos(yaw)];
  return [ahead, cross(side, ahead), side];
}
