import { SquareTerminal, X } from "lucide-react";

import { cn } from "~/lib/utils";
import { type TerminalContext, terminalContextLabel, useTerminalContextStore, useTerminalContexts } from "~/terminal/terminalContext";
import {
  COMPOSER_INLINE_CHIP_CLASS_NAME,
  COMPOSER_INLINE_CHIP_DISMISS_BUTTON_CLASS_NAME,
  COMPOSER_INLINE_CHIP_ICON_CLASS_NAME,
  COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME,
} from "../composerInlineChip";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Terminal selections waiting to go out with the next prompt, as chips. */
export function ComposerPendingTerminalContexts({
  threadKey,
  className,
}: {
  readonly threadKey: string | null;
  readonly className?: string;
}) {
  const contexts = useTerminalContexts(threadKey);
  const remove = useTerminalContextStore((state) => state.remove);
  if (!threadKey || contexts.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {contexts.map((context) => (
        <TerminalContextChip key={context.id} context={context} onRemove={() => remove(threadKey, context.id)} />
      ))}
    </div>
  );
}

function TerminalContextChip({ context, onRemove }: { readonly context: TerminalContext; readonly onRemove: () => void }) {
  const label = terminalContextLabel(context);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className={cn(COMPOSER_INLINE_CHIP_CLASS_NAME, "pr-1")}>
            <SquareTerminal className={cn(COMPOSER_INLINE_CHIP_ICON_CLASS_NAME, "size-3.5")} />
            <span className={COMPOSER_INLINE_CHIP_LABEL_CLASS_NAME}>{label}</span>
            <button
              type="button"
              aria-label={`Remove ${label}`}
              className={COMPOSER_INLINE_CHIP_DISMISS_BUTTON_CLASS_NAME}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onRemove();
              }}
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        }
      />
      <TooltipPopup side="top" className="max-h-64 max-w-[32rem] overflow-hidden whitespace-pre font-mono text-[11px] leading-tight">
        {context.text}
      </TooltipPopup>
    </Tooltip>
  );
}
