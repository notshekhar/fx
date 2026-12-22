import { useLastModelSelection } from "~/lib/lastModelSelection";
import { useCallback } from "react";
import { ProviderInstanceId, type ModelSelection } from "@loop/contracts";
import { scopeThreadRef } from "@loop/runtime/environment";
import { useComposerDraftStore } from "../../composerDraftStore";
import { getStartedThreadModelChangeBlockReason } from "../ChatView.logic";
import { resolveAppModelSelectionForInstance } from "../../modelSelection";
import { toastManager } from "../ui/toast";
import type { ComposerDraftActions } from "./threadActions";
import type { ChatPreferences } from "./useChatPreferences";
import type { ComposerHandles } from "./useComposerHandles";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadEnvironmentState } from "./useThreadEnvironment";
import type { ThreadProviderState } from "./useThreadProvider";

/** Picking the model, within what a started thread allows. */
export function useModelSelection({
  drafts,
  prefs,
  composer,
  thread,
  environment,
  provider,
}: {
  drafts: ComposerDraftActions;
  prefs: ChatPreferences;
  composer: ComposerHandles;
  thread: ActiveThreadState;
  environment: ThreadEnvironmentState;
  provider: ThreadProviderState;
}) {
  const { setComposerDraftModelSelection } = drafts;
  const { settings } = prefs;
  const { scheduleComposerFocus } = composer;
  const { activeThread } = thread;
  const { providerStatuses } = environment;
  const { lockedProvider } = provider;
  const setStickyComposerModelSelection = useComposerDraftStore(
    (store) => store.setStickyModelSelection,
  );
  // A new thread opens with the agent and settings last picked anywhere.
  const lastModelSelection = useLastModelSelection();

  const getModelDisabledReason = useCallback(
    (instanceId: ProviderInstanceId, model: string): string | null => {
      if (!activeThread) {
        return null;
      }
      const reason = getStartedThreadModelChangeBlockReason({
        providers: providerStatuses,
        hasStartedSession: activeThread.session !== null,
        currentModelSelection: activeThread.modelSelection,
        currentProviderInstanceId: activeThread.session?.providerInstanceId ?? null,
        nextModelSelection: { instanceId, model },
      });
      return reason ? `${reason.description} Start a new thread to use this model.` : null;
    },
    [activeThread, providerStatuses],
  );

  const onProviderModelSelect = useCallback(
    (instanceId: ProviderInstanceId, model: string) => {
      if (!activeThread) return;
      // Look up the configured instance so model normalization and custom
      // model lookup stay scoped to that exact instance. Unknown instance ids
      // are rejected by returning early; the server remains authoritative too.
      const entry = providerStatuses.find((snapshot) => snapshot.instanceId === instanceId);
      const resolvedDriverKind = entry?.driver ?? null;
      if (
        lockedProvider !== null &&
        resolvedDriverKind !== null &&
        resolvedDriverKind !== lockedProvider
      ) {
        scheduleComposerFocus();
        return;
      }
      if (lockedProvider !== null && activeThread.session?.providerInstanceId) {
        const currentEntry = providerStatuses.find(
          (snapshot) => snapshot.instanceId === activeThread.session?.providerInstanceId,
        );
        if (
          currentEntry?.continuation?.groupKey &&
          entry?.continuation?.groupKey &&
          currentEntry.continuation.groupKey !== entry.continuation.groupKey
        ) {
          scheduleComposerFocus();
          return;
        }
      }
      const resolvedModel = resolveAppModelSelectionForInstance(
        instanceId,
        settings,
        providerStatuses,
        model,
      );
      if (!resolvedModel) {
        scheduleComposerFocus();
        return;
      }
      const nextModelSelection: ModelSelection = {
        instanceId,
        model: resolvedModel,
      };
      const modelChangeBlockReason = getStartedThreadModelChangeBlockReason({
        providers: providerStatuses,
        hasStartedSession: activeThread.session !== null,
        currentModelSelection: activeThread.modelSelection,
        currentProviderInstanceId: activeThread.session?.providerInstanceId ?? null,
        nextModelSelection,
      });
      if (modelChangeBlockReason) {
        toastManager.add({
          type: "warning",
          title: modelChangeBlockReason.title,
          description: modelChangeBlockReason.description,
        });
        scheduleComposerFocus();
        return;
      }
      setComposerDraftModelSelection(
        scopeThreadRef(activeThread.environmentId, activeThread.id),
        nextModelSelection,
      );
      setStickyComposerModelSelection(nextModelSelection);
      scheduleComposerFocus();
    },
    [
      activeThread,
      lockedProvider,
      scheduleComposerFocus,
      setComposerDraftModelSelection,
      setStickyComposerModelSelection,
      providerStatuses,
      settings,
    ],
  );
  return { lastModelSelection, getModelDisabledReason, onProviderModelSelect };
}

export type ModelSelectionActions = ReturnType<typeof useModelSelection>;
