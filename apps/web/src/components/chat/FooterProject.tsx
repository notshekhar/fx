/**
 * The project, at the left end of Delta's footer: the folder the agent works
 * in. A thread keeps its project for life, so this names it rather than
 * offering to change it; a new thread picks its project before the first
 * message (the draft route's own prompt). With no project yet, it offers to
 * add one, the way Delta's footer does.
 */
import { FolderIcon } from "lucide-react";

import { openCommandPalette } from "../../commandPaletteBus";
import { ZedFolderAdd } from "../icons/zed";
import { ComposerControl, ComposerControlIcon } from "./ComposerControl";

export function FooterProject({
  title,
  cwd,
}: {
  readonly title: string | undefined;
  readonly cwd: string | null;
}) {
  if (!title) {
    return (
      <ComposerControl type="button" onClick={() => openCommandPalette({ open: "add-project" })}>
        <ComposerControlIcon icon={ZedFolderAdd} opticalSize="large" />
        Add Project
      </ComposerControl>
    );
  }
  return (
    <span
      className="flex h-6 min-w-0 shrink items-center gap-1.5 px-2 text-muted-foreground/80 text-xs"
      title={cwd ?? undefined}
    >
      <FolderIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{title}</span>
    </span>
  );
}
