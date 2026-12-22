import type { ReactNode } from "react";
import { pageTitleBarClassName } from "../PageTitleBar";
import { ownsWindowChrome } from "../../env";
import { ChatHeader } from "../chat/ChatHeader";
import type { Thread } from "../../types";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { ThreadNavigation } from "./useThreadNavigation";
import type { RightPanelSurfaces } from "./useRightPanelSurfaces";

/** The chat column's top bar. */
export function ChatViewHeader({
  thread,
  panel,
  navigation,
  surfaces,
  reserveTitleBarControlInset,
  activeThread,
  controls,
}: {
  thread: ActiveThreadState;
  panel: RightPanelState;
  navigation: ThreadNavigation;
  surfaces: RightPanelSurfaces;
  reserveTitleBarControlInset: boolean;
  activeThread: Thread;
  controls: ReactNode;
}) {
  const { activeProject, activeLoopSessionId, phase } = thread;
  const { inlineRightPanelOwnsTitleBar, rightPanelOpen } = panel;
  const { sessionBranches, openLoopSession, handleNewThreadInActiveProject } = navigation;
  const { projectScriptsControl } = surfaces;
  return (
    <header
      data-chat-header
      className={pageTitleBarClassName(
        ownsWindowChrome
          ? reserveTitleBarControlInset &&
              !inlineRightPanelOwnsTitleBar &&
              "wco:pr-[var(--workspace-native-controls-inset)]"
          : "pl-[calc(env(safe-area-inset-left)+0.75rem)] pr-[calc(env(safe-area-inset-right)+0.75rem)] sm:pl-[calc(env(safe-area-inset-left)+1.25rem)] sm:pr-[calc(env(safe-area-inset-right)+1.25rem)]",
      )}
    >
      {!rightPanelOpen ? controls : null}
      <ChatHeader
        activeThreadEnvironmentId={activeThread.environmentId}
        activeThreadTitle={activeThread.title}
        activeProjectName={activeProject?.title}
        activeProjectCwd={activeProject?.workspaceRoot ?? null}
        rightPanelOpen={rightPanelOpen}
        // A thread the composer minted lives under a client uuid until the
        // first turn creates loop's session; `loopSessionIdFor` maps it,
        // and `isDraftThread` is what says loop has never heard of it.
        loopSessionId={activeLoopSessionId}
        sessionBranches={sessionBranches}
        isTurnRunning={phase === "running"}
        onOpenLoopSession={openLoopSession}
        onNewThreadInProject={handleNewThreadInActiveProject}
        actions={projectScriptsControl}
      />
    </header>
  );
}
