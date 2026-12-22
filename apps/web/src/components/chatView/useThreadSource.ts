import { useMemo } from "react";
import { scopeThreadRef, scopedThreadKey } from "@loop/runtime/environment";
import type { ScopedThreadRef, EnvironmentId, ThreadId } from "@loop/contracts";
import { type DraftId, useComposerDraftStore } from "../../composerDraftStore";
import { useThreadShell, useThread } from "../../state/entities";
import { buildLoadingThreadFromShell } from "../ChatView.logic";
import type { ThreadSyncPhase } from "../../threadSync";

export type ChatViewProps =
  | {
      environmentId: EnvironmentId;
      threadId: ThreadId;
      onDiffPanelOpen?: () => void;
      reserveTitleBarControlInset?: boolean;
      forceExpandedMobileComposer?: boolean;
      threadSyncPhase?: ThreadSyncPhase | null;
      routeKind: "server";
      draftId?: never;
    }
  | {
      environmentId: EnvironmentId;
      threadId: ThreadId;
      onDiffPanelOpen?: () => void;
      reserveTitleBarControlInset?: boolean;
      forceExpandedMobileComposer?: boolean;
      threadSyncPhase?: never;
      routeKind: "draft";
      draftId: DraftId;
    };

/** The thread the route points at: its draft, its server copy, and how far its detail has loaded. */
export function useThreadSource(props: ChatViewProps) {
  const { environmentId, threadId, routeKind } = props;
  const draftId = routeKind === "draft" ? props.draftId : null;
  const threadSyncPhase = routeKind === "server" ? (props.threadSyncPhase ?? null) : null;
  const threadDetailLoading = threadSyncPhase === "loading";
  const routeThreadRef = useMemo(
    () => scopeThreadRef(environmentId, threadId),
    [environmentId, threadId],
  );
  const routeThreadKey = useMemo(() => scopedThreadKey(routeThreadRef), [routeThreadRef]);
  const composerDraftTarget: ScopedThreadRef | DraftId =
    routeKind === "server" ? routeThreadRef : props.draftId;
  const draftThread = useComposerDraftStore((store) =>
    routeKind === "server"
      ? store.getDraftSessionByRef(routeThreadRef)
      : draftId
        ? store.getDraftSession(draftId)
        : null,
  );
  const routeServerThreadShell = useThreadShell(routeKind === "server" ? routeThreadRef : null);
  const serverThread = useThread(routeThreadRef, { waitForShell: draftThread !== null });
  const loadingServerThread = useMemo(
    () =>
      threadDetailLoading && routeServerThreadShell
        ? buildLoadingThreadFromShell(routeServerThreadShell)
        : null,
    [routeServerThreadShell, threadDetailLoading],
  );
  const activeServerThread = serverThread ?? loadingServerThread;

  return {
    draftId,
    threadSyncPhase,
    threadDetailLoading,
    routeThreadRef,
    routeThreadKey,
    composerDraftTarget,
    draftThread,
    serverThread,
    activeServerThread,
    environmentId,
    threadId,
    routeKind,
  };
}

export type ThreadSource = ReturnType<typeof useThreadSource>;
