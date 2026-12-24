/** The panel's small icon buttons, each with a tooltip saying what it does. */
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

export function IconButton({
  label,
  hint,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  /** A shortcut, or why it is off. */
  hint?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={label}
            aria-pressed={active}
            className={cn("shrink-0 text-muted-foreground hover:text-foreground", active && "bg-accent text-foreground", disabled && "opacity-40")}
            // Not `disabled`: a button that is off should still say why.
            aria-disabled={disabled}
            size="icon-xs"
            variant="ghost"
            onClick={() => !disabled && onClick()}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side="bottom">
        {label}
        {hint ? <span className="text-muted-foreground"> {hint}</span> : null}
      </TooltipPopup>
    </Tooltip>
  );
}
