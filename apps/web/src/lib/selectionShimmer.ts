/**
 * A band of light that crosses the selected text when it is copied or cut, so
 * it is plain that it was, and what was.
 *
 * It is drawn over the page, in the shape the selection had at that moment:
 * a cut has already taken the text away by the time the light moves.
 */
import { asTallAs, boundsOf, clipPathOf, intersect, linesOf, type Box } from "./selectionShimmer.logic";

const SWEEP_MS = 560;

let showing: { stop(): void } | null = null;

/** Call once. Listens before the page does, so before a cut removes the text. */
export function installSelectionShimmer(): void {
  document.addEventListener("copy", shimmerSelection, true);
  document.addEventListener("cut", shimmerSelection, true);
}

function shimmerSelection(): void {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
  const range = selection.getRangeAt(0);
  const within = elementOf(range.commonAncestorContainer);
  const area = visibleArea(within);
  if (!area) return;
  const lines = linesOf(visibleTextBoxes(range, area));
  if (lines.length === 0) return;
  showing?.stop();
  showing = play(lines, area, within);
}

const elementOf = (node: Node): Element => (node instanceof Element ? node : (node.parentElement ?? document.body));

/** The part of the window `element`'s contents can show in: what it scrolls inside cuts the rest off. */
function visibleArea(element: Element): Box | null {
  let area: Box | null = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  for (let at: Element | null = element; at && area; at = at.parentElement) {
    if (getComputedStyle(at).overflow !== "visible") area = intersect(area, at.getBoundingClientRect());
  }
  return area;
}

/** Boxes of the selected text on screen. Elements out of view are skipped whole: ⌘A can select a very long thread. */
function visibleTextBoxes(range: Range, area: Box): Box[] {
  const walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (node) => {
    if (!range.intersectsNode(node)) return NodeFilter.FILTER_REJECT;
    return node instanceof Element && isOutOfView(node, area) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
  });
  const boxes: Box[] = [];
  for (let node: Node | null = walker.currentNode; node; node = walker.nextNode()) {
    if (!(node instanceof Text) || !isSelectable(node)) continue;
    const lineHeight = lineHeightOf(node);
    for (const rect of selectedPart(node, range).getClientRects()) {
      const box = intersect(area, asTallAs(rect, lineHeight));
      if (box) boxes.push(box);
    }
  }
  return boxes;
}

/** An element without a box of its own (`display: contents`) may still hold text that shows. */
function isOutOfView(element: Element, area: Box): boolean {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && intersect(area, rect) === null;
}

const isSelectable = (text: Text): boolean => text.parentElement !== null && getComputedStyle(text.parentElement).userSelect !== "none";

/** In window pixels: the conversation has a zoom of its own (lib/zoom.ts). 0 for `normal`, which is the glyphs' height. */
function lineHeightOf(text: Text): number {
  const element = elementOf(text);
  return (parseFloat(getComputedStyle(element).lineHeight) || 0) * (element.currentCSSZoom ?? 1);
}

function selectedPart(text: Text, range: Range): Range {
  const part = document.createRange();
  part.selectNodeContents(text);
  if (text === range.startContainer) part.setStart(text, range.startOffset);
  if (text === range.endContainer) part.setEnd(text, range.endOffset);
  return part;
}

/** A box of the page's own, `from` its parent's corner. */
function boxElement(className: string, box: Box, from: { readonly left: number; readonly top: number }): HTMLDivElement {
  const element = document.createElement("div");
  element.className = className;
  Object.assign(element.style, {
    left: `${box.left - from.left}px`,
    top: `${box.top - from.top}px`,
    width: `${box.right - box.left}px`,
    height: `${box.bottom - box.top}px`,
  });
  return element;
}

function play(lines: readonly Box[], area: Box, within: Element): { stop(): void } {
  const bounds = boundsOf(lines);
  // Cuts the light off where the text itself is, however it scrolls meanwhile.
  const frame = boxElement("selection-shimmer", area, { left: 0, top: 0 });
  frame.setAttribute("aria-hidden", "true");
  frame.style.setProperty("--shimmer-duration", `${SWEEP_MS}ms`);
  const light = boxElement("selection-shimmer-light", bounds, area);
  light.style.clipPath = clipPathOf(lines, bounds);
  light.append(document.createElement("div"));
  frame.append(light);
  document.body.append(frame);

  const startedAt = within.getBoundingClientRect().top;
  // The thread may scroll under it, as it does while a reply streams in.
  const follow = () => {
    light.style.translate = `0 ${within.getBoundingClientRect().top - startedAt}px`;
  };
  document.addEventListener("scroll", follow, { capture: true, passive: true });
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener("scroll", follow, { capture: true });
    frame.remove();
  };
  const timer = setTimeout(stop, SWEEP_MS);
  return { stop };
}
