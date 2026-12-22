import { memo, use, useState, type KeyboardEvent } from "react";
import {
  workEntryIndicatesToolFailure,
  workEntryIndicatesToolNeutralStatus,
  workEntryIndicatesToolSuccess,
  workLogEntryIsToolLike,
  type WorkLogEntry,
} from "../../../session-logic";
import { CheckIcon, ChevronDownIcon, MinusIcon, XIcon } from "lucide-react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { cn } from "~/lib/utils";
import { TimelineRowActivityCtx } from "./rowContext";
import { WorkEntryIconSvg, workEntryIconName, workToneIcon } from "./workEntryIcon";
import { buildToolCallExpandedBody, workEntryHeadline } from "./workEntryText";

const stopRowToggle = (e: { stopPropagation: () => void }) => e.stopPropagation();

type WorkEntryStatus = "failed" | "succeeded" | "empty" | null;

function workEntryStatus(workEntry: WorkLogEntry, turnSettled: boolean): WorkEntryStatus {
  if (workEntryIndicatesToolFailure(workEntry)) return "failed";
  if (workEntryIndicatesToolSuccess(workEntry)) return "succeeded";
  if (!workEntryIndicatesToolNeutralStatus(workEntry)) return null;
  return turnSettled ? "succeeded" : "empty";
}

/** The icon and colours of a row: a warning or a real failure stands out, the rest is quiet. */
function workEntryLook(workEntry: WorkLogEntry) {
  const iconConfig = workToneIcon(workEntry.tone);
  const showWarningIndicator = workEntry.sourceActivityKind === "runtime.warning";
  const entryIconName = showWarningIndicator ? "x" : workEntryIconName(workEntry);
  const showFailedIndicator = workEntryIndicatesToolFailure(workEntry);
  const showDestructiveRowStyle =
    showFailedIndicator &&
    (workEntry.sourceActivityKind === "runtime.error" || !workLogEntryIsToolLike(workEntry));
  const iconWrapperClass = cn(
    "flex size-5 shrink-0 items-center justify-center",
    showWarningIndicator
      ? "text-destructive"
      : showDestructiveRowStyle
        ? "text-destructive"
        : workEntry.tone === "tool" || showFailedIndicator
          ? "text-muted-foreground/80"
          : iconConfig.className,
  );
  const headingClass = showWarningIndicator
    ? "font-medium text-warning"
    : showDestructiveRowStyle
      ? "font-medium text-destructive"
      : "font-medium text-foreground/82";
  return { entryIconName, iconWrapperClass, headingClass };
}

export const SimpleWorkEntryRow = memo(function SimpleWorkEntryRow(props: {
  workEntry: WorkLogEntry;
  workspaceRoot: string | undefined;
}) {
  const { workEntry, workspaceRoot } = props;
  const activity = use(TimelineRowActivityCtx);
  const [expanded, setExpanded] = useState(false);
  const { entryIconName, iconWrapperClass, headingClass } = workEntryLook(workEntry);
  const { heading, preview } = workEntryHeadline(workEntry, workspaceRoot);
  const displayText = preview ? `${heading} - ${preview}` : heading;
  const expandedBody = buildToolCallExpandedBody(workEntry, workspaceRoot);
  const canExpand = expandedBody !== null;
  const status = workEntryStatus(workEntry, !activity.activeTurnInProgress);
  const rowToggleProps = canExpand
    ? {
        role: "button" as const,
        tabIndex: 0 as const,
        "aria-label": displayText,
        onClick: () => setExpanded((v) => !v),
        onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        },
      }
    : {};

  return (
    <div
      className={cn(
        "flex flex-col rounded-md px-0.5 py-0.5 transition-colors",
        canExpand &&
          "cursor-pointer hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70",
      )}
      {...rowToggleProps}
    >
      <div className="flex select-none items-center gap-1.5 transition-[opacity,translate] duration-200">
        <span className={iconWrapperClass}>
          <WorkEntryIconSvg
            name={entryIconName}
            className="block size-3.5 shrink-0 stroke-[1.8] opacity-80"
          />
        </span>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <div className="min-w-0 flex-1 overflow-hidden">
            <p className="flex min-w-0 w-full items-baseline gap-1.5 text-[12px] leading-5">
              <span className={cn("min-w-0 shrink truncate", headingClass)}>{heading}</span>
              {preview && (
                <span className="min-w-0 flex-1 truncate text-muted-foreground/80">{preview}</span>
              )}
            </p>
          </div>
          <WorkEntryRowMarks canExpand={canExpand} expanded={expanded} status={status} />
        </div>
      </div>
      {expanded && canExpand && expandedBody ? (
        <div
          className="mt-1 ms-7 cursor-default border-s border-border/45 ps-3 pt-0.5"
          onClick={stopRowToggle}
          onPointerDown={stopRowToggle}
        >
          <pre className="max-h-64 cursor-text overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-muted-foreground select-text">
            {expandedBody}
          </pre>
        </div>
      ) : null}
    </div>
  );
});

/** The end of the row: its chevron and how the call went, each in a fixed slot so rows line up. */
function WorkEntryRowMarks({
  canExpand,
  expanded,
  status,
}: {
  canExpand: boolean;
  expanded: boolean;
  status: WorkEntryStatus;
}) {
  return (
    <div className="flex shrink-0 items-center gap-px text-muted-foreground/80">
      <span
        className="flex size-4 shrink-0 items-center justify-center"
        aria-hidden={!canExpand}
      >
        {canExpand ? (
          <ChevronDownIcon
            className={cn(
              "size-3 shrink-0 opacity-70 transition-transform duration-200",
              expanded && "rotate-180",
            )}
            aria-hidden
          />
        ) : null}
      </span>
      <span className="flex size-4 shrink-0 items-center justify-center">
        <WorkEntryStatusMark status={status} />
      </span>
    </div>
  );
}

function WorkEntryStatusMark({ status }: { status: WorkEntryStatus }) {
  if (status === "failed") {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              className="flex size-4 items-center justify-center"
              aria-label="Tool call failed"
            />
          }
        >
          <XIcon className="block size-3 shrink-0 text-destructive" aria-hidden />
        </TooltipTrigger>
        <TooltipPopup>Failed</TooltipPopup>
      </Tooltip>
    );
  }
  if (status === "succeeded") {
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span className="flex size-4 items-center justify-center" />}
        >
          <span className="inline-flex size-4 items-center justify-center">
            <CheckIcon
              className="block size-3 shrink-0 stroke-current"
              stroke="currentColor"
              aria-hidden
            />
          </span>
        </TooltipTrigger>
        <TooltipPopup>Completed</TooltipPopup>
      </Tooltip>
    );
  }
  if (status === "empty") {
    return (
      <Tooltip>
        <TooltipTrigger
          render={<span className="flex size-4 items-center justify-center" />}
        >
          <MinusIcon className="block size-3 shrink-0 opacity-70" aria-hidden />
        </TooltipTrigger>
        <TooltipPopup>Empty</TooltipPopup>
      </Tooltip>
    );
  }
  return null;
}
