/**
 * Where the input lives: in the conversation, as its last row, Delta's way.
 *
 * The input is rendered once by ChatView into a detached element (a portal
 * target) and that element is moved — not re-rendered — into whichever slot
 * holds it: the list's footer, or the empty thread's top. Moving the node
 * keeps the editor, its text and its undo history; re-mounting it under a
 * new parent would not.
 */
import { cn } from "~/lib/utils";
import { useLayoutEffect, useRef } from "react";

export function ComposerDockSlot({
  node,
  className,
}: {
  node: HTMLElement | null | undefined;
  className?: string;
}) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot || !node) return;
    if (node.parentNode !== slot) slot.appendChild(node);
    return () => {
      if (node.parentNode === slot) slot.removeChild(node);
    };
  }, [node]);
  // The input is part of the canvas: it zooms with the conversation.
  return (
    <div ref={slotRef} className={cn("canvas-zoom", className)} data-composer-dock="true" />
  );
}
