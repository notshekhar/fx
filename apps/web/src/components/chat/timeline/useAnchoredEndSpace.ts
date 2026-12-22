import { resolveChatListAnchoredEndSpace } from "@loop/shared/chatList";
import { useCallback, useMemo } from "react";
import type { MessagesTimelineRow } from "./rowTypes";
import type { MessagesTimelineProps } from "./timelineProps";

/** The room below a just-sent message that holds it at the top of the view. */
export function useAnchoredEndSpace(
  {
    anchorMessageId,
    onAnchorReady,
    onAnchorSizeChanged,
  }: Pick<MessagesTimelineProps, "anchorMessageId" | "onAnchorReady" | "onAnchorSizeChanged">,
  rows: MessagesTimelineRow[],
) {
  const handleAnchorReady = useCallback(
    (info: { anchorIndex: number | undefined }) => {
      if (anchorMessageId !== null && info.anchorIndex !== undefined) {
        onAnchorReady(anchorMessageId, info.anchorIndex);
      }
    },
    [anchorMessageId, onAnchorReady],
  );
  const handleAnchorSizeChanged = useCallback(
    (size: number) => {
      if (anchorMessageId !== null) {
        onAnchorSizeChanged(anchorMessageId, size);
      }
    },
    [anchorMessageId, onAnchorSizeChanged],
  );
  return useMemo(() => {
    const config = resolveChatListAnchoredEndSpace(rows, anchorMessageId, (row) =>
      row.kind === "message" ? row.message.id : null,
    );
    return config
      ? { ...config, onReady: handleAnchorReady, onSizeChanged: handleAnchorSizeChanged }
      : undefined;
  }, [anchorMessageId, handleAnchorReady, handleAnchorSizeChanged, rows]);
}
