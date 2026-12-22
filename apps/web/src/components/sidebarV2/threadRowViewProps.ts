import type { ReactNode } from "react";
import type { ThreadDetails } from "./useThreadDetails";
import type { ThreadRowProps } from "./threadRowProps";
import type { ThreadRowStatus } from "./useThreadRowStatus";
import { type ThreadRowActions, useThreadRowGestures } from "./useThreadRowHandlers";

/** What both shapes of a row (card and slim) are drawn from. */
export interface ThreadRowViewProps {
  row: ThreadRowProps;
  rowStatus: ThreadRowStatus;
  details: ThreadDetails;
  gestures: ReturnType<typeof useThreadRowGestures>;
  actions: ThreadRowActions;
  className: string;
  title: ReactNode;
  prBadge: ReactNode;
  tooltip: ReactNode;
}
