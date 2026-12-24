/** What every open file has around it: loading it, ⌘S, and what to do when saving finds it changed elsewhere. */
import { type KeyboardEvent, type ReactNode, useCallback } from "react";

import type { Document, DocumentKind } from "~/api/documents";

import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Centered } from "../workbench/Centered";
import { hasMod, modLabel } from "../workbench/shortcutLabel";

function Banner({ tone, children }: { tone: "warning" | "error"; children: ReactNode }) {
  const colour = tone === "warning" ? "bg-warning/10 text-foreground" : "bg-destructive/8 text-destructive";
  return <div className={`flex shrink-0 flex-wrap items-center gap-2 border-border/60 border-b px-3 py-2 text-xs ${colour}`}>{children}</div>;
}

interface DocumentFrameProps<Kind extends DocumentKind> {
  readonly document: Document<Kind> | undefined;
  readonly save: (force?: boolean) => Promise<void>;
  readonly revert: () => Promise<void>;
  /** ⌘↵ */
  readonly onRun?: () => void;
  readonly children: (draft: NonNullable<Document<Kind>["draft"]>) => ReactNode;
}

export function DocumentFrame<Kind extends DocumentKind>({ document, save, revert, onRun, children }: DocumentFrameProps<Kind>) {
  // Taken on the way down, before an editor makes a new line of ⌘↵.
  const onKeyDownCapture = useCallback(
    (event: KeyboardEvent) => {
      if (!hasMod(event) || event.shiftKey || event.altKey) return;
      if (event.key === "s") void save();
      else if (event.key === "Enter" && onRun) onRun();
      else return;
      event.preventDefault();
      event.stopPropagation();
    },
    [save, onRun],
  );
  if (!document?.draft) {
    return <Centered>{document?.error ? <p className="max-w-72 select-text break-words">{document.error}</p> : <Spinner className="size-4" />}</Centered>;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDownCapture={onKeyDownCapture}>
      {document.conflict ? (
        <Banner tone="warning">
          <span className="min-w-40 flex-1">This file was changed outside this tab since you opened it.</span>
          <Button size="xs" variant="outline" onClick={() => void revert()}>
            Use the file's version
          </Button>
          <Button size="xs" variant="outline" onClick={() => void save(true)}>
            Keep mine
          </Button>
        </Banner>
      ) : null}
      {document.error ? <Banner tone="error">{document.error}</Banner> : null}
      {children(document.draft)}
    </div>
  );
}

export function SaveButton({ unsaved, saving, onSave }: { unsaved: boolean; saving: boolean; onSave: () => void }) {
  return (
    <Button disabled={!unsaved || saving} size="xs" title={modLabel("S")} variant={unsaved ? "outline" : "ghost"} onClick={onSave}>
      {saving ? "Saving…" : unsaved ? "Save" : "Saved"}
    </Button>
  );
}
