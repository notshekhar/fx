/**
 * A thread and the threads that hang under it — subthreads and branches —
 * drawn as an indented list on a guide line that runs down from the parent's
 * fold chevron.
 *
 * The geometry is one rule: a child row starts where its parent's title
 * starts, so its own chevron or dot sits under the first letter of the
 * parent's title, and every level steps in by the same amount.
 */
import { memo, useCallback, useEffect, useMemo, useRef } from "react";

import { SidebarThreadRow } from "./SidebarThreadRows";
import { descendantsOf } from "./sidebarThreadFamily.logic";
import type { SidebarThreadRow as ThreadRowModel } from "./sidebarThreads.logic";
import type { ThreadFold } from "./SidebarThreadFold";
import {
  expandThreadFamily,
  threadFamilyKey,
  toggleThreadFamily,
  useThreadFamilyCollapsed,
} from "./collapsedThreadFamilies";

/**
 * Opens a folded family once when you move into one of its threads — the row
 * you are looking at must be findable — and never again for that visit, so
 * you can still fold it while you are inside it.
 */
function useRevealActiveChild(key: string, activeInside: boolean, activeThreadId: string | null): void {
  const revealedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!activeInside) {
      revealedFor.current = null;
      return;
    }
    if (revealedFor.current === activeThreadId) return;
    revealedFor.current = activeThreadId;
    expandThreadFamily(key);
  }, [activeInside, activeThreadId, key]);
}

export const SidebarThreadTree = memo(function SidebarThreadTree({
  row,
  activeThreadId,
  onContextMenu,
  onArchive,
}: {
  row: ThreadRowModel;
  activeThreadId: string | null;
  onContextMenu?: (row: ThreadRowModel, position: { x: number; y: number }) => void;
  onArchive?: (row: ThreadRowModel) => void;
}) {
  const key = threadFamilyKey(row);
  const open = !useThreadFamilyCollapsed(key);
  const hasChildren = row.children.length > 0;
  const activeInside =
    hasChildren && activeThreadId !== null && descendantsOf(row).some((child) => child.id === activeThreadId);
  useRevealActiveChild(key, activeInside, activeThreadId);
  const toggle = useCallback(() => toggleThreadFamily(key), [key]);
  const fold = useMemo<ThreadFold | undefined>(() => (hasChildren ? { open, toggle } : undefined), [hasChildren, open, toggle]);
  return (
    <>
      <SidebarThreadRow
        active={row.id === activeThreadId}
        fold={fold}
        row={row}
        {...(onContextMenu ? { onContextMenu } : {})}
        {...(onArchive ? { onArchive } : {})}
      />
      {hasChildren && open ? (
        // 15px puts the line through the middle of the parent's 14px leading
        // slot (8px row padding + 7px); 1px line + 6px gap brings each child
        // row's edge to 22px, so its slot starts at 30px — the parent's title.
        <div className="ml-[15px] flex flex-col gap-px border-sidebar-foreground/12 border-l pl-1.5">
          {row.children.map((child) => (
            <SidebarThreadTree
              activeThreadId={activeThreadId}
              key={child.id}
              row={child}
              {...(onContextMenu ? { onContextMenu } : {})}
              {...(onArchive ? { onArchive } : {})}
            />
          ))}
        </div>
      ) : null}
    </>
  );
});
