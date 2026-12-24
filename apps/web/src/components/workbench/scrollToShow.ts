/** The scroll offset that brings `size` pixels at `start` into a view `view` pixels long. */
export function scrollToShow(current: number, view: number, start: number, size: number): number {
  if (start < current) return start;
  if (start + size > current + view) return start + size - view;
  return current;
}
