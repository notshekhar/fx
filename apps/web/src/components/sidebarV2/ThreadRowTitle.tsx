import type { ScopedThreadRef } from "@loop/contracts";
import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useRef } from "react";
import { cn } from "~/lib/utils";
import type { ThreadRowProps } from "./threadRowProps";
import type { ThreadRowStatus } from "./useThreadRowStatus";

function ThreadRenameInput(props: { row: ThreadRowProps; threadRef: ScopedThreadRef }) {
  const { onCancelRename, onCommitRename, onRenameTitleChange, renamingTitle, thread } = props.row;
  const { threadRef } = props;
  // Enter and Escape already decided; the blur that follows must not commit again.
  const renameCommittedRef = useRef(false);
  const handleRenameKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      event.stopPropagation();
      if (event.key === "Enter") {
        event.preventDefault();
        renameCommittedRef.current = true;
        onCommitRename(threadRef, renamingTitle, thread.title);
      } else if (event.key === "Escape") {
        event.preventDefault();
        renameCommittedRef.current = true;
        onCancelRename();
      }
    },
    [onCancelRename, onCommitRename, renamingTitle, thread.title, threadRef],
  );
  const handleRenameBlur = useCallback(() => {
    if (!renameCommittedRef.current) {
      onCommitRename(threadRef, renamingTitle, thread.title);
    }
  }, [onCommitRename, renamingTitle, thread.title, threadRef]);
  return (
    <input
      autoFocus
      value={renamingTitle}
      aria-label="Thread title"
      onChange={(event) => onRenameTitleChange(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={handleRenameKeyDown}
      onBlur={handleRenameBlur}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      className="min-w-0 flex-1 rounded-sm border border-input bg-card px-1 text-sm font-medium text-card-foreground outline-none focus:border-foreground"
    />
  );
}

export function ThreadRowTitle(props: {
  row: ThreadRowProps;
  rowStatus: ThreadRowStatus;
  threadRef: ScopedThreadRef;
}) {
  const { isActive, isRenaming, thread, variant } = props.row;
  const { isUnread, isWoke, shouldRecede, status } = props.rowStatus;
  const isRegeneratingTitle = thread.titleRegeneration != null;
  return (
    <>
      {isRenaming ? (
        <ThreadRenameInput row={props.row} threadRef={props.threadRef} />
      ) : (
        <span
          className={cn(
            "min-w-0 flex-1 text-sm transition-opacity motion-reduce:transition-none",
            shouldRecede ? "font-normal" : "font-medium",
            variant === "card"
              ? cn(
                  "truncate",
                  isUnread || isWoke
                    ? "text-foreground"
                    : shouldRecede
                      ? "text-muted-foreground/80"
                      : status === "failed"
                        ? "text-foreground/95"
                        : "text-foreground/90",
                )
              : cn(
                  "truncate group-hover/v2-row:text-foreground",
                  isActive || isWoke
                    ? "text-foreground"
                    : isUnread
                      ? "text-muted-foreground"
                      : "text-muted-foreground/80",
                ),
            isRegeneratingTitle && "opacity-[0.55]",
          )}
        >
          {thread.title}
        </span>
      )}
      {isRegeneratingTitle ? (
        <span role="status" className="sr-only">
          Regenerating title
        </span>
      ) : null}
    </>
  );
}
