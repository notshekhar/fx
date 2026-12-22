import { type ReactNode, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { composerMenuPlacement, type ComposerMenuPlacement } from "../composerMenuPlacement";

/** Holds a menu against the input, on whichever side of it has room. */
export function ComposerCommandMenuLayer(props: { anchor: HTMLElement | null; children: ReactNode }) {
  const [placement, setPlacement] = useState<ComposerMenuPlacement | null>(null);

  useLayoutEffect(() => {
    const anchor = props.anchor;
    if (!anchor) {
      setPlacement(null);
      return;
    }

    const updatePosition = () => setPlacement(composerMenuPlacement(anchor.getBoundingClientRect(), window.innerHeight));

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updatePosition);
    observer?.observe(anchor);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [props.anchor]);

  if (!placement) return null;

  const { side, maxHeight, ...edges } = placement;
  return createPortal(
    <div
      className="pointer-events-auto fixed z-[70]"
      data-side={side}
      // The menus' lists cap their height at this, so a menu fits the space it opened in.
      style={{ ...edges, maxHeight, ["--composer-menu-max-height" as string]: `${maxHeight}px` }}
    >
      {props.children}
    </div>,
    document.body,
  );
}
