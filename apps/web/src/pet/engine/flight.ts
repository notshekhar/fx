/** The arc of a jump, from gravity alone. */
import { GRAVITY } from "./skeleton";

/** How far over the highest point of its way a jump goes, in cm. */
export const JUMPS_OVER = 13;
/** How hard paws hold on to what they land on: after 1 / GRIPS seconds of its speed it stands. Without it, it would slide on like on ice. */
export const GRIPS = 14;

export interface Arc {
  /** How fast it leaves the floor. */
  readonly up: number;
  /** Seconds until it is as high again as where it left. */
  readonly over: number;
  /** Its way divided by its speed: the flight, and the little that its legs need to stop it. */
  readonly lasts: number;
}

/** A jump to something `rise` cm higher, or lower, that goes `high` cm over the higher of the two. */
export function arcOf(rise: number, high = JUMPS_OVER): Arc {
  const up = Math.sqrt(2 * GRAVITY * (Math.max(0, rise) + high));
  return { up, over: (2 * up) / GRAVITY, lasts: (up + Math.sqrt(up ** 2 - 2 * GRAVITY * rise)) / GRAVITY + 1 / GRIPS };
}
