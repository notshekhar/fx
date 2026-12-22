import { scopeProjectRef, scopeThreadRef, scopedThreadKey } from "@loop/runtime/environment";
import { useMemo } from "react";
import { useComposerDraftStore } from "../../composerDraftStore";
import { useProject } from "../../state/entities";
import { buildLocalDraftThread } from "../ChatView.logic";
import { NO_PROVIDER_MODEL_SELECTION } from "../../providerInstances";
import { DEFAULT_RUNTIME_MODE, DEFAULT_INTERACTION_MODE } from "../../types";
import { isLatestTurnSettled, derivePhase } from "../../session-logic";
import { isDraftThread, loopSessionIdFor } from "../../loop/handlers/dispatch";
import type { ThreadSource } from "./useThreadSource";
import type { ThreadErrors } from "./useThreadErrors";

/** The thread on screen, whether it is still a draft or already on the server. */
export function useActiveThread({ route, errors }: { route: ThreadSource; errors: ThreadErrors }) {
  // `loopSessionIdFor` reads a map outside React, so it is asked again on every render.
  "use no memo";
  const { composerDraftTarget, draftThread, threadId, activeServerThread } = route;
  const { localServerError, localDraftError } = errors;
  // Granular store selectors — avoid subscribing to prompt changes.
  const composerRuntimeMode = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.runtimeMode ?? null,
  );
  const composerInteractionMode = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.interactionMode ?? null,
  );

  const fallbackDraftProjectRef = draftThread
    ? scopeProjectRef(draftThread.environmentId, draftThread.projectId)
    : null;
  const fallbackDraftProject = useProject(fallbackDraftProjectRef);
  const localDraftThread = useMemo(
    () =>
      draftThread
        ? buildLocalDraftThread(
            threadId,
            draftThread,
            fallbackDraftProject?.defaultModelSelection ?? NO_PROVIDER_MODEL_SELECTION,
          )
        : undefined,
    [draftThread, fallbackDraftProject?.defaultModelSelection, threadId],
  );
  // Promotion is data-driven: the draft route keeps rendering while the
  // server thread (same pre-allocated ref) starts, so live state must not
  // depend on which route is mounted.
  const isServerThread = activeServerThread !== null;
  const activeThread = activeServerThread ?? localDraftThread;
  const threadError = isServerThread
    ? (localServerError ?? activeServerThread?.session?.lastError ?? null)
    : localDraftError;
  const runtimeMode = composerRuntimeMode ?? activeThread?.runtimeMode ?? DEFAULT_RUNTIME_MODE;
  const interactionMode =
    composerInteractionMode ?? activeThread?.interactionMode ?? DEFAULT_INTERACTION_MODE;
  const isLocalDraftThread = !isServerThread && localDraftThread !== undefined;
  const canCheckoutPullRequestIntoThread = isLocalDraftThread;
  const activeThreadId = activeThread?.id ?? null;
  const activeThreadRef = useMemo(
    () => (activeThread ? scopeThreadRef(activeThread.environmentId, activeThread.id) : null),
    [activeThread],
  );
  const activeThreadKey = activeThreadRef ? scopedThreadKey(activeThreadRef) : null;

  const activeLatestTurn = activeThread?.latestTurn ?? null;
  const latestTurnSettled = isLatestTurnSettled(activeLatestTurn, activeThread?.session ?? null);
  const activeProjectRef = activeThread
    ? scopeProjectRef(activeThread.environmentId, activeThread.projectId)
    : null;
  const activeProject = useProject(activeProjectRef);
  const phase = derivePhase(activeThread?.session ?? null);
  const activeLoopSessionId =
    activeThread && !isDraftThread(activeThread.id) ? loopSessionIdFor(activeThread.id) : null;

  const envLocked = Boolean(
    activeThread &&
    (activeThread.messages.length > 0 ||
      (activeThread.session !== null && activeThread.session.status !== "stopped")),
  );

  return {
    isServerThread,
    activeThread,
    threadError,
    runtimeMode,
    interactionMode,
    isLocalDraftThread,
    canCheckoutPullRequestIntoThread,
    activeThreadId,
    activeThreadRef,
    activeThreadKey,
    activeLatestTurn,
    latestTurnSettled,
    activeProjectRef,
    activeProject,
    phase,
    activeLoopSessionId,
    envLocked,
  };
}

export type ActiveThreadState = ReturnType<typeof useActiveThread>;
