/** The shape of selected text, from the boxes its glyphs sit in. */

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export function intersect(a: Box, b: Box): Box | null {
  const box = {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
  return box.right > box.left && box.bottom > box.top ? box : null;
}

export function boundsOf(boxes: readonly Box[]): Box {
  return {
    left: Math.min(...boxes.map(({ left }) => left)),
    top: Math.min(...boxes.map(({ top }) => top)),
    right: Math.max(...boxes.map(({ right }) => right)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
  };
}

/** A glyph's box is shorter than the line it is on; the selection's highlight is as tall as the line. */
export function asTallAs(box: Box, lineHeight: number): Box {
  const missing = Math.max(0, lineHeight - (box.bottom - box.top)) / 2;
  // Named one by one: spreading a DOMRect, whose sides are getters, copies none of them.
  return { left: box.left, right: box.right, top: box.top - missing, bottom: box.bottom + missing };
}

/** One box per line of text, top to bottom: a line is many boxes (a link, some code). */
export function linesOf(boxes: readonly Box[]): Box[] {
  const lines: Box[] = [];
  for (const box of boxes.toSorted((a, b) => a.top - b.top)) {
    const line = lines.at(-1);
    const middle = (box.top + box.bottom) / 2;
    if (line && middle < line.bottom) lines[lines.length - 1] = boundsOf([line, box]);
    else lines.push(box);
  }
  return lines;
}

/** The boxes as one CSS `path()`, measured from `origin`. */
export function clipPathOf(boxes: readonly Box[], origin: Box): string {
  const px = (value: number) => Number(value.toFixed(2));
  const outline = ({ left, top, right, bottom }: Box) =>
    `M${px(left - origin.left)} ${px(top - origin.top)}H${px(right - origin.left)}V${px(bottom - origin.top)}H${px(left - origin.left)}Z`;
  return `path("${boxes.map(outline).join("")}")`;
}
