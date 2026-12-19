/**
 * The header's thread title, renamed Ping's way: the title is a pill, and
 * clicking it opens a small popover under it — "Rename thread", the title
 * selected in a field, Cancel and Rename. Enter renames, Escape cancels; an
 * empty or unchanged title closes without a call.
 */
import { useState, type FormEvent } from "react";

import { renameThread } from "../../loop/threadTitle";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { stackedThreadToast, toastManager } from "../ui/toast";

export function ThreadRenamePopover({ sessionId, title }: { sessionId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(title);
  const [saving, setSaving] = useState(false);

  const onOpenChange = (next: boolean) => {
    if (next) setDraft(title);
    setOpen(next);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = draft.trim();
    if (!next || next === title) {
      setOpen(false);
      return;
    }
    setSaving(true);
    try {
      await renameThread(sessionId, next);
      setOpen(false);
    } catch (error) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Couldn't rename the thread",
          description: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={`Rename ${title}`}
        className="min-w-0 max-w-full cursor-pointer truncate rounded-md px-2 py-0.5 -mx-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-accent"
        title={title}
      >
        {title}
      </PopoverTrigger>
      <PopoverPopup align="start" className="w-80" sideOffset={8}>
        <form className="space-y-3" onSubmit={(event) => void submit(event)}>
          <div className="text-[12.5px] font-medium text-muted-foreground">Rename thread</div>
          <Input
            aria-label="Thread title"
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            placeholder="Untitled"
            spellCheck={false}
            value={draft}
          />
          <div className="flex items-center justify-end gap-1">
            <PopoverClose render={<Button size="sm" type="button" variant="ghost" />}>Cancel</PopoverClose>
            <Button disabled={saving || !draft.trim()} size="sm" type="submit" variant="ghost" className="font-semibold">
              {saving ? <Spinner className="size-3.5" /> : null}
              Rename
            </Button>
          </div>
        </form>
      </PopoverPopup>
    </Popover>
  );
}
