import { ListTodoIcon } from "lucide-react";
import { memo } from "react";
import { cn } from "~/lib/utils";
import { Separator } from "../../ui/separator";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { ComposerControl, ComposerControlIcon } from "../ComposerControl";

/**
 * The plan-sidebar toggle — all that is left of upstream's mode row.
 *
 * Two controls were removed rather than rewired, because neither reached
 * loop: the runtime-mode select (Supervised / Auto-accept edits / Auto / Full
 * access) and the Plan/Build toggle. `dispatch.ts` sends a turn's model,
 * thinking level and agent — `runtimeMode` and `interactionMode` were never
 * on the wire, so both controls were decoration.
 *
 * Their replacements are elsewhere and are loop's real concepts: access is the
 * `bashApprove` setting (one prompt-or-not switch, in Settings, the way the
 * terminal has it), and planning is an AGENT chosen in the picker beside this
 * row — with the plan itself arriving as a `plan` tool call that the
 * proposed-plan card renders.
 */
export const ComposerFooterModeControls = memo(function ComposerFooterModeControls(props: {
  showPlanToggle: boolean;
  planSidebarLabel: string;
  planSidebarOpen: boolean;
  onTogglePlanSidebar: () => void;
}) {
  const planSidebarTooltip = props.planSidebarOpen
    ? `Hide ${props.planSidebarLabel.toLowerCase()} sidebar`
    : `Show ${props.planSidebarLabel.toLowerCase()} sidebar`;

  if (!props.showPlanToggle) {
    return null;
  }

  return (
    <>
      <Separator orientation="vertical" className="mx-0.5 hidden h-4 sm:block" />
      <Tooltip>
        <TooltipTrigger
          render={
            <ComposerControl
              className={cn(
                "shrink-0 whitespace-nowrap",
                props.planSidebarOpen
                  ? "bg-blue-500/10 text-blue-400 hover:bg-blue-500/15 hover:text-blue-300"
                  : "text-muted-foreground/80 hover:text-foreground/80",
              )}
              type="button"
              onClick={props.onTogglePlanSidebar}
              aria-label={planSidebarTooltip}
            />
          }
        >
          <ComposerControlIcon
            icon={ListTodoIcon}
            className={props.planSidebarOpen ? "text-current opacity-100" : undefined}
          />
          <span className="sr-only sm:not-sr-only">{props.planSidebarLabel}</span>
        </TooltipTrigger>
        <TooltipPopup side="top">{planSidebarTooltip}</TooltipPopup>
      </Tooltip>
    </>
  );
});
