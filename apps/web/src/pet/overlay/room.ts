/** From the desktop in points, as the shell tells it, to the pet's room in cm, and back. */
import type { PetRoom, PetSettings } from "../../loop/transport/desktopBridge";
import { FLOOR_TILT, SIDE_TILT, type View, cameraAt } from "../draw/camera";
import type { World } from "../engine/surfaces";

/** Points to a cm. A pet of medium size is about 50 points tall. */
const SCALES: Record<PetSettings["size"], number> = { small: 1.3, medium: 1.7, large: 2.4 };
/** Its toes are a little in front of the line it walks on, so the line is drawn this many points under them. */
const TOES = 3;

export interface Place {
  readonly world: World;
  readonly view: View;
}

/** `follows`: it runs after the pointer, and the whole screen is its floor. Otherwise it walks on the edges of things. */
export function placeOf(room: PetRoom, { size, followsCursor }: Pick<PetSettings, "size" | "followsCursor">): Place {
  const scale = SCALES[size];
  const right = room.width / scale;
  if (followsCursor) {
    const camera = cameraAt(0, 0, FLOOR_TILT);
    const floor = { id: "floor", from: 0, to: right, y: 0 };
    return { world: { left: 0, right, top: Infinity, depth: room.height / scale / camera.sin, surfaces: [floor] }, view: { left: 0, floor: 0, scale, camera } };
  }
  const camera = cameraAt(0, 0, SIDE_TILT);
  const heightOf = (y: number): number => (room.height - y) / scale / camera.cos;
  const surfaces = room.surfaces.map(({ id, from, to, top }) => ({ id, from: from / scale, to: to / scale, y: heightOf(top) }));
  return { world: { left: 0, right, top: heightOf(0), depth: 0, surfaces }, view: { left: 0, floor: room.height - TOES, scale, camera } };
}

export interface Spot {
  readonly x: number;
  /** How high, if it is over the line the pet walks on. */
  readonly y: number;
  /** How near to us, if it is on the floor. */
  readonly z: number;
}

/** A point of the page, in cm. */
export function spotAt({ left, floor, scale, camera }: View, x: number, y: number): Spot {
  const down = (y - floor) / scale;
  return { x: (x - left) / scale + camera.x, y: -down / camera.cos, z: down / camera.sin };
}
