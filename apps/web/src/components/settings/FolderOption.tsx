/** One folder to pick in a dialog: its name, its path, and what is known of it. */
import { CheckIcon, FolderIcon, FolderPlusIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { folderName, tildePath } from "./folderLabel";

export function FolderOption({
  cwd,
  note,
  fresh = false,
  picked,
  onPick,
}: {
  cwd: string;
  note?: string;
  /** Not a project yet: picking it makes it one. */
  fresh?: boolean;
  picked: boolean;
  onPick: () => void;
}) {
  const Icon = fresh ? FolderPlusIcon : FolderIcon;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={picked}
      onClick={onPick}
      className={cn(
        "flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-start transition-colors",
        picked ? "border-ring/60 bg-accent" : "border-transparent hover:bg-accent/50",
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-foreground">{folderName(cwd)}</span>
        <span className="block truncate font-mono text-[11.5px] text-muted-foreground/80" title={cwd}>
          {tildePath(cwd)}
        </span>
      </span>
      {note ? <span className="shrink-0 text-[11.5px] text-muted-foreground/70">{note}</span> : null}
      <CheckIcon className={cn("size-3.5 shrink-0 text-foreground", picked ? "opacity-100" : "opacity-0")} />
    </button>
  );
}
