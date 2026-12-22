import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useEffect, useRef } from "react";

/** Where a collapsed selection's caret is drawn, in viewport coordinates. */
function caretRectOf(range: Range): { left: number; top: number; height: number } | null {
  const rects = range.getClientRects();
  const last = rects[rects.length - 1];
  if (last && last.height > 0) return { left: last.left, top: last.top, height: last.height };
  // An empty line has no text to measure: take the line's own box.
  const container = range.startContainer;
  const element =
    container instanceof Element
      ? (container.childNodes[range.startOffset] ?? container.childNodes[range.startOffset - 1] ?? container)
      : container.parentElement;
  if (!(element instanceof Element)) return null;
  const box = element.getBoundingClientRect();
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
  const height = Number.isFinite(lineHeight) && lineHeight > 0 ? Math.min(box.height || lineHeight, lineHeight) : box.height;
  return height > 0 ? { left: box.left, top: box.top, height } : null;
}

/**
 * A caret with some weight. Chromium draws the text caret 1px wide and CSS
 * has no width for it (caret-shape only picks bar/block/underscore), so the
 * native one is made transparent and this 2px bar follows the selection —
 * still blinking, restarting the blink on every move like the real one.
 */
export function ComposerCaretPlugin() {
  const [editor] = useLexicalComposerContext();
  const caretRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let frame = 0;
    let placed = "";
    const place = () => {
      frame = 0;
      const root = editor.getRootElement();
      const caret = caretRef.current;
      const host = caret?.parentElement;
      if (!root || !caret || !host) return;
      const selection = window.getSelection();
      const range =
        document.activeElement === root &&
        selection &&
        selection.rangeCount > 0 &&
        selection.isCollapsed &&
        root.contains(selection.anchorNode)
          ? selection.getRangeAt(0)
          : null;
      const rect = range ? caretRectOf(range) : null;
      if (!rect) {
        caret.style.display = "none";
        placed = "";
        return;
      }
      const origin = host.getBoundingClientRect();
      // Rects are on-screen pixels; inside the zoomed canvas the bar is laid
      // out in the canvas's own, so divide the zoom back out.
      const zoom = (host as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1;
      const x = (rect.left - origin.left) / zoom;
      const y = (rect.top - origin.top) / zoom;
      const height = rect.height / zoom;
      const key = `${Math.round(x)},${Math.round(y)},${Math.round(height)}`;
      caret.style.display = "block";
      if (key === placed) return;
      placed = key;
      caret.style.transform = `translate(${x}px, ${y}px)`;
      caret.style.height = `${height}px`;
      caret.classList.remove("composer-caret-blink");
      void caret.offsetWidth;
      caret.classList.add("composer-caret-blink");
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(place);
    };
    document.addEventListener("selectionchange", schedule);
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    window.addEventListener("resize", schedule);
    const stopUpdates = editor.registerUpdateListener(schedule);
    const resize = new ResizeObserver(schedule);
    const root = editor.getRootElement();
    if (root) resize.observe(root);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("selectionchange", schedule);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
      window.removeEventListener("resize", schedule);
      stopUpdates();
      resize.disconnect();
    };
  }, [editor]);
  return (
    <div
      ref={caretRef}
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 hidden w-[2px] rounded-[1px] bg-foreground"
    />
  );
}
