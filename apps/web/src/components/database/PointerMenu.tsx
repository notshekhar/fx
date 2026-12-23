/** A right-click menu, opened where the pointer was. */
import type { ReactNode, RefObject } from "react";

import { Menu, MenuPopup } from "../ui/menu";

export interface PointerAt {
  readonly x: number;
  readonly y: number;
}

export function PointerMenu({
  at,
  onClose,
  returnFocus,
  children,
}: {
  /** Null while it is closed. */
  at: PointerAt | null;
  onClose: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <Menu open={at !== null} onOpenChange={(open) => !open && onClose()}>
      <MenuPopup
        align="start"
        anchor={at ? { getBoundingClientRect: () => new DOMRect(at.x, at.y, 0, 0) } : null}
        className="min-w-48"
        {...(returnFocus ? { finalFocus: returnFocus } : {})}
      >
        {children}
      </MenuPopup>
    </Menu>
  );
}
