/** From cm in the room to cm on the glass. */
import type { Vec } from "../engine/vectors";

export interface Camera {
  readonly x: number;
  readonly yaw: number;
  readonly cos: number;
  readonly sin: number;
}

/** `tilt` is how far from above we look: a little for a pet on a line, more for one that has the whole screen as its floor. */
export const cameraAt = (x: number, yaw: number, tilt: number): Camera => ({ x, yaw, cos: Math.cos(tilt), sin: Math.sin(tilt) });
export const SIDE_TILT = 0.24;
export const FLOOR_TILT = 0.38;

/** What the camera sees of a point: right, down, and how near. */
export function look(camera: Camera, point: Vec): Vec {
  const x = point[0] - camera.x;
  const [cos, sin] = [Math.cos(camera.yaw), Math.sin(camera.yaw)];
  const [across, near] = [x * cos - point[2] * sin, x * sin + point[2] * cos];
  return [across + camera.x, -point[1] * camera.cos + near * camera.sin, near * camera.cos + point[1] * camera.sin];
}

/** How near a direction points towards us: 1 straight at us, -1 away. */
export const facingUs = (camera: Camera, way: Vec): number => look({ ...camera, x: 0 }, way)[2];

/** A camera and where on the page its middle and its floor are, in pixels. `scale`: pixels to a cm. */
export interface View {
  readonly left: number;
  readonly floor: number;
  readonly scale: number;
  readonly camera: Camera;
}

/** Until it is undone, the ink draws in cm. `x` and `y` are where its canvas sits on the page. */
export function inWorld(ink: CanvasRenderingContext2D, view: View, { x, y }: { readonly x: number; readonly y: number }, draw: () => void): void {
  ink.save();
  ink.translate(view.left - x, view.floor - y);
  ink.scale(view.scale, view.scale);
  ink.translate(-view.camera.x, 0);
  draw();
  ink.restore();
}
