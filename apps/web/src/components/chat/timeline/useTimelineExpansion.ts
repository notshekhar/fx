import type { TurnId } from "@loop/contracts";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { flushSync } from "react-dom";
import type { TimelineLatestTurn } from "./rowTypes";
import type { MessagesTimelineProps } from "./timelineProps";

function withToggled<T>(existing: ReadonlySet<T>, value: T): ReadonlySet<T> {
  const next = new Set(existing);
  if (!next.delete(value)) next.add(value);
  return next;
}

// An in-session interrupt leaves its turn expanded so the user keeps their
// place; the next turn (or a reload, since this is local state) folds it.
function useKeepInterruptedTurnOpen(
  latestTurn: TimelineLatestTurn | null,
  setExpandedTurnIds: Dispatch<SetStateAction<ReadonlySet<TurnId>>>,
) {
  const previousLatestTurnRef = useRef(latestTurn);
  useEffect(() => {
    const previous = previousLatestTurnRef.current;
    previousLatestTurnRef.current = latestTurn;
    if (!latestTurn || previous?.turnId === undefined) {
      return;
    }
    if (latestTurn.turnId === previous.turnId) {
      if (previous.state === "running" && latestTurn.state === "interrupted") {
        setExpandedTurnIds((existing) => {
          const next = new Set(existing);
          next.add(latestTurn.turnId);
          return next;
        });
      }
      return;
    }
    setExpandedTurnIds((existing) => {
      if (!existing.has(previous.turnId)) {
        return existing;
      }
      const next = new Set(existing);
      next.delete(previous.turnId);
      return next;
    });
  }, [latestTurn, setExpandedTurnIds]);
}

/** Which folded turns and tool groups the reader has open. */
export function useTimelineExpansion({
  listRef,
  latestTurn,
}: Pick<MessagesTimelineProps, "listRef" | "latestTurn">) {
  const [expandedTurnIds, setExpandedTurnIds] = useState<ReadonlySet<TurnId>>(new Set());
  const [expandedWorkGroupIds, setExpandedWorkGroupIds] = useState<ReadonlySet<string>>(new Set());

  const onToggleTurnFold = useCallback((turnId: TurnId) => {
    setExpandedTurnIds((existing) => withToggled(existing, turnId));
  }, []);
  const onToggleWorkGroup = useCallback(
    (groupId: string, anchorElement?: HTMLElement) => {
      const anchorBottomBeforeToggle = anchorElement?.getBoundingClientRect().bottom ?? null;

      flushSync(() => {
        setExpandedWorkGroupIds((existing) => withToggled(existing, groupId));
      });

      if (anchorBottomBeforeToggle === null || !anchorElement) {
        return;
      }

      const delta = anchorElement.getBoundingClientRect().bottom - anchorBottomBeforeToggle;
      if (Math.abs(delta) < 0.5) {
        return;
      }

      const list = listRef.current;
      const currentScroll = list?.getState?.().scroll;
      if (list && typeof currentScroll === "number") {
        list.scrollToOffset({ offset: currentScroll + delta, animated: false });
      }
    },
    [listRef],
  );

  useKeepInterruptedTurnOpen(latestTurn, setExpandedTurnIds);
  return { expandedTurnIds, expandedWorkGroupIds, onToggleTurnFold, onToggleWorkGroup };
}

export type TimelineExpansion = ReturnType<typeof useTimelineExpansion>;
