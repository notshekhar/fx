/** Lets a plain mouse wheel move a row that only scrolls sideways. */
import type { WheelEvent } from "react";

export function wheelSideways({ currentTarget, deltaX, deltaY }: WheelEvent<HTMLElement>): void {
  if (deltaX === 0) currentTarget.scrollLeft += deltaY;
}
