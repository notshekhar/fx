import { scopedThreadKey, scopeThreadRef } from "@loop/runtime/environment";
import { memo, useEffect, useMemo } from "react";
import { prStatusIndicator, resolveThreadPr } from "../ThreadStatusIndicators";
import { SidebarV2ThreadTooltip } from "./ThreadTooltip";
import { useThreadDetails } from "./useThreadDetails";
import type { ThreadRowProps } from "./threadRowProps";
import { threadRowClassName, useThreadRowStatus } from "./useThreadRowStatus";
import { useThreadRowActions, useThreadRowGestures } from "./useThreadRowHandlers";
import { ThreadRowTitle } from "./ThreadRowTitle";
import { ThreadPrBadge } from "./ThreadPrBadge";
import { SlimThreadRow } from "./SlimThreadRow";
import { CardThreadRow } from "./CardThreadRow";

export const SidebarV2Row = memo(function SidebarV2Row(props: ThreadRowProps) {
  "use no memo"; // The row's labels read the clock, so its parts must render whenever it does.
  const { onChangeRequestState, thread, variant } = props;
  const threadRef = useMemo(
    () => scopeThreadRef(thread.environmentId, thread.id),
    [thread.environmentId, thread.id],
  );
  const threadKey = scopedThreadKey(threadRef);
  const rowStatus = useThreadRowStatus({
    thread,
    threadKey,
    wokeAt: props.wokeAt,
    isActive: props.isActive,
  });
  const details = useThreadDetails(props);
  const pr = resolveThreadPr({ threadBranch: thread.branch, gitStatus: details.gitStatus });
  const prStatus = prStatusIndicator(pr, details.gitStatus?.sourceControlProvider);
  // Report the PR state up: the parent partitions rows with effectiveSettled,
  // and a merged/closed PR auto-settles a thread — data only rows have.
  const prState = pr?.state ?? null;
  useEffect(() => {
    onChangeRequestState(threadKey, prState);
  }, [onChangeRequestState, prState, threadKey]);
  const gestures = useThreadRowGestures(props, threadRef);
  const actions = useThreadRowActions(props, threadRef);

  const Row = variant === "slim" ? SlimThreadRow : CardThreadRow;
  return (
    <Row
      row={props}
      rowStatus={rowStatus}
      details={details}
      gestures={gestures}
      actions={actions}
      className={threadRowClassName(rowStatus, props.isActive)}
      title={<ThreadRowTitle row={props} rowStatus={rowStatus} threadRef={threadRef} />}
      prBadge={
        prStatus && pr ? (
          <ThreadPrBadge
            pr={pr}
            prStatus={prStatus}
            isSettledRow={variant === "slim" && props.variantAction === "unsettle"}
            isActive={props.isActive}
          />
        ) : null
      }
      tooltip={
        <SidebarV2ThreadTooltip
          thread={thread}
          projectTitle={props.projectTitle}
          projectCwd={props.projectCwd}
          environmentLabel={props.environmentLabel}
          driverKind={details.driverKind}
          modelInstanceId={details.modelInstanceId}
          modelLabel={details.modelLabel}
          branchMismatch={details.branchMismatch}
        />
      }
    />
  );
});
