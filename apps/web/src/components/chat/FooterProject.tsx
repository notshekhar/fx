/**
 * The project, at the left end of Delta's footer: the folder the agent works
 * in. A thread keeps its project for life, so this names it rather than
 * offering to change it; a new thread picks its project before the first
 * message (the draft route's own prompt). With no project yet, it offers to
 * add one, the way Delta's footer does.
 */

import { openCommandPalette } from "../../commandPaletteBus";
import { ZedFolder, ZedFolderAdd } from "../icons/zed";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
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
      <Tooltip>
        <TooltipTrigger
          render={
            <ComposerControl
              type="button"
              aria-label="Add Project"
              className="group-data-[chat-composer-footer-compact=true]/footer:px-1.5"
              onClick={() => openCommandPalette({ open: "add-project" })}
            />
          }
        >
          <ComposerControlIcon icon={ZedFolderAdd} opticalSize="large" />
          <span className="group-data-[chat-composer-footer-compact=true]/footer:hidden">
            Add Project
          </span>
        </TooltipTrigger>
        <TooltipPopup side="top">Add Project</TooltipPopup>
      </Tooltip>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            aria-label={title}
            className="flex h-6 min-w-0 shrink items-center gap-1.5 px-2 text-muted-foreground/80 text-xs group-data-[chat-composer-footer-compact=true]/footer:shrink-0 group-data-[chat-composer-footer-compact=true]/footer:px-1.5"
            title={cwd ?? undefined}
          />
        }
      >
        <ZedFolder aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate group-data-[chat-composer-footer-compact=true]/footer:hidden">
          {title}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="top">{cwd ? `${title} · ${cwd}` : title}</TooltipPopup>
    </Tooltip>
  );
}
