import { type MouseEvent as ReactMouseEvent, useCallback } from "react";
import { cn } from "~/lib/utils";
import { useOpenPrLink } from "../../lib/openPullRequestLink";
import {
  type PrStatusIndicator,
  settledPrHoverColorClass,
  type ThreadPr,
} from "../ThreadStatusIndicators";

/** The thread's pull request: its number, coloured by state, opening it on click. */
export function ThreadPrBadge(props: {
  pr: NonNullable<ThreadPr>;
  prStatus: PrStatusIndicator;
  isSettledRow: boolean;
  isActive: boolean;
}) {
  const { pr, prStatus } = props;
  const openPrLink = useOpenPrLink();
  const handlePrClick = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => {
      if (pr.url) openPrLink(event, pr.url);
    },
    [openPrLink, pr],
  );
  return (
    <button
      type="button"
      onClick={handlePrClick}
      className={cn(
        "shrink-0 font-mono text-xs hover:underline",
        props.isSettledRow
          ? props.isActive
            ? "text-muted-foreground/80"
            : cn("text-muted-foreground/80 transition-colors", settledPrHoverColorClass(pr.state))
          : prStatus.colorClass,
      )}
      aria-label={prStatus.tooltip}
    >
      #{pr.number}
    </button>
  );
}
