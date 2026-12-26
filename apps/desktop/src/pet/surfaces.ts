/** What there is on the desktop for a pet to stand on: the bottom of the screen, the Dock, and the tops of windows. */

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SeenWindow extends Box {
  readonly id: number;
}

/** In pixels from the top left of the pet's own window. */
export interface PetSurface {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  readonly top: number;
}

export interface Desk {
  /** The part of the screen the pet's window covers. The boxes below are on the same screen. */
  readonly area: Box;
  readonly dock: Box | null;
  /** Front to back. */
  readonly windows: readonly SeenWindow[];
}

/** A pet has to fit between a surface and the top of the screen, and to have room to turn round on it. */
const HEAD_ROOM = 110;
const LEAST_WIDTH = 130;

type Span = readonly [from: number, to: number];

/** What is left of a line across the screen when windows in front of it hide parts of it. */
function uncovered([from, to]: Span, y: number, inFront: readonly Box[]): Span[] {
  let open: Span[] = [[from, to]];
  for (const box of inFront) {
    if (y < box.y || y >= box.y + box.height) continue;
    open = open.flatMap(([a, b]): Span[] => [[a, Math.min(b, box.x)], [Math.max(a, box.x + box.width), b]]);
  }
  return open.filter(([a, b]) => b - a >= LEAST_WIDTH);
}

/** Everything a pet can stand on, as it is seen: what another window hides is not there. */
export function surfacesOf({ area, dock, windows }: Desk): PetSurface[] {
  const [right, bottom] = [area.x + area.width, area.y + area.height];
  const topOf = (id: string, box: Box, inFront: readonly Box[]): PetSurface[] => {
    if (box.y < area.y + HEAD_ROOM || box.y > bottom) return [];
    const edge: Span = [Math.max(box.x, area.x), Math.min(box.x + box.width, right)];
    return uncovered(edge, box.y, inFront).map(([from, to], i) => ({ id: i ? `${id}:${i}` : id, from: from - area.x, to: to - area.x, top: box.y - area.y }));
  };
  return [
    { id: "screen", from: 0, to: area.width, top: area.height },
    // At the side of the screen it is a wall, not a floor.
    ...(dock && dock.width > dock.height ? topOf("dock", dock, []) : []),
    ...windows.flatMap((window, i) => topOf(`window:${window.id}`, window, windows.slice(0, i))),
  ];
}
