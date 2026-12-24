import { type EnvironmentId } from "@loop/contracts";
import { memo, type ReactNode } from "react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SessionTreeDialog } from "../loop/SessionTreeDialog";
import { ForkCrumb } from "../loop/ForkCrumb";
import type { SessionBranches } from "../../loop/useSessionBranches";
import { ProjectFavicon } from "../ProjectFavicon";
import { cn } from "~/lib/utils";
import { useRunningShellCount } from "../../loop/backgroundShells";
import { MachineBadge } from "../machines/MachineBadge";
import { ShellBadge } from "../loop/BackgroundShells";
import { ThreadRenamePopover } from "./ThreadRenamePopover";

interface ChatHeaderProps {
  activeThreadEnvironmentId: EnvironmentId;
  activeThreadTitle: string;
  activeProjectName: string | undefined;
  activeProjectCwd: string | null;
  rightPanelOpen: boolean;
  /** loop's own session id for this thread, or null while it is still a draft
   * loop has never been told about. */
  loopSessionId: string | null;
  sessionBranches: SessionBranches | null;
  /** A turn is in flight: the session tree cannot fork it. */
  isTurnRunning: boolean;
  /** Open a session the tree forked off — a different loop session, so only
   * the app knows how to route to it. */
  onOpenLoopSession: (sessionId: string, prompt?: string) => void | Promise<void>;
  onNewThreadInProject: () => void;
  /** Controls that lead the right-hand actions (the project's Run menu). */
  actions?: ReactNode;
}

export const ChatHeader = memo(function ChatHeader({
  activeThreadEnvironmentId,
  activeThreadTitle,
  activeProjectName,
  activeProjectCwd,
  rightPanelOpen,
  loopSessionId,
  sessionBranches,
  isTurnRunning,
  onOpenLoopSession,
  onNewThreadInProject,
  actions,
}: ChatHeaderProps) {
  const runningShells = useRunningShellCount(loopSessionId);
  return (
    <div className="@container/header-actions flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden sm:gap-3">
        <MachineBadge />
        {/* The project always leads the header: knowing which project a
            thread lives in is priority zero, and the thread title alone
            doesn't answer it. */}
        {activeProjectName ? (
          <span className="inline-flex shrink-0 items-center gap-2">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={`New thread in ${activeProjectName}`}
                    onClick={onNewThreadInProject}
                    className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  />
                }
              >
                <ProjectFavicon
                  environmentId={activeThreadEnvironmentId}
                  cwd={activeProjectCwd ?? ""}
                  className="size-3.5"
                />
                <span className="max-w-40 truncate text-sm font-medium">{activeProjectName}</span>
              </TooltipTrigger>
              <TooltipPopup side="top">New thread in {activeProjectName}</TooltipPopup>
            </Tooltip>
            <span aria-hidden className="text-muted-foreground/80">
              /
            </span>
          </span>
        ) : null}
        <ForkCrumb
          environmentId={activeThreadEnvironmentId}
          loopSessionId={loopSessionId}
          branches={sessionBranches}
        />
        {loopSessionId ? (
          <span className="flex min-w-24 flex-1">
            <ThreadRenamePopover sessionId={loopSessionId} title={activeThreadTitle} />
          </span>
        ) : (
          // A draft oren core hasn't heard of yet has nothing to rename.
          <Tooltip>
            <TooltipTrigger
              render={
                <h2
                  aria-label={activeThreadTitle}
                  className="min-w-24 truncate text-sm font-medium text-foreground"
                >
                  {activeThreadTitle}
                </h2>
              }
            />
            <TooltipPopup side="top">{activeThreadTitle}</TooltipPopup>
          </Tooltip>
        )}
        <span className="flex-1" />
      </div>
      <div
        data-chat-header-actions
        className={cn(
          "flex shrink-0 items-center justify-end gap-2 @3xl/header-actions:gap-3",
          rightPanelOpen ? "pr-0" : "pr-16",
        )}
      >
        {actions}
        {runningShells > 0 ? (
          <ShellBadge
            running
            label={`${runningShells} background shell${runningShells === 1 ? "" : "s"} running`}
          />
        ) : null}
        <SessionTreeDialog
          branches={sessionBranches}
          cwd={activeProjectCwd}
          onOpenSession={onOpenLoopSession}
          running={isTurnRunning}
          sessionId={loopSessionId}
        />
      </div>
    </div>
  );
});
