/**
 * A thread's title you can type over, Ping's way: it reads as plain text
 * until you click into it. Enter or leaving the field saves; Escape puts the
 * old title back. An empty title is never saved.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { cn } from "../../lib/utils";
import { renameThread } from "../../loop/threadTitle";
import { stackedThreadToast, toastManager } from "../ui/toast";

export function ThreadTitleField({
  sessionId,
  title,
  className,
  autoFocus = false,
  onDone,
}: {
  /** oren core's id for the thread. */
  sessionId: string;
  title: string;
  className?: string;
  /** Focused with the title selected as soon as it shows (a rename from the menu). */
  autoFocus?: boolean;
  /** Editing ended, saved or not. */
  onDone?: () => void;
}) {
  const [draft, setDraft] = useState(title);
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  /** Escape blurs too; this keeps that blur from saving what was just undone. */
  const discard = useRef(false);

  // A rename elsewhere (the sidebar, the agent's own title) shows here unless you are typing.
  useEffect(() => {
    if (!editing) setDraft(title);
  }, [editing, title]);

  useEffect(() => {
    if (!autoFocus) return;
    input.current?.focus();
    input.current?.select();
  }, [autoFocus]);

  const save = async () => {
    const next = draft.trim();
    if (discard.current || !next || next === title) {
      setDraft(title);
      return;
    }
    try {
      await renameThread(sessionId, next);
    } catch (error) {
      setDraft(title);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Couldn't rename the thread",
          description: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") input.current?.blur();
    if (event.key === "Escape") {
      discard.current = true;
      setDraft(title);
      input.current?.blur();
    }
  };

  return (
    <input
      ref={input}
      aria-label="Thread title"
      className={cn(
        "min-w-0 truncate rounded-sm bg-transparent outline-none placeholder:text-muted-foreground/80",
        "focus:bg-accent/40 focus:ring-1 focus:ring-ring/50",
        className,
      )}
      placeholder="Untitled"
      spellCheck={false}
      value={draft}
      onBlur={() => {
        void save().finally(() => {
          discard.current = false;
          setEditing(false);
          onDone?.();
        });
      }}
      onChange={(event) => setDraft(event.target.value)}
      onClick={(event) => {
        // Inside a sidebar row, which is a link: typing must not open the thread.
        event.preventDefault();
        event.stopPropagation();
      }}
      onFocus={() => setEditing(true)}
      onKeyDown={onKeyDown}
    />
  );
}
