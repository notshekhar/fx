import { ProviderDriverKind, defaultInstanceIdForDriver } from "@loop/contracts";
import { useMemo, useState, useEffect } from "react";
import { useComposerDraftStore } from "../../composerDraftStore";
import { deriveLockedProvider } from "../ChatView.logic";
import { resolveSelectableProvider } from "../../providerModels";
import {
  getProviderStatusBannerKey,
  shouldShowProviderStatusBanner,
} from "../chat/ProviderStatusBanner";
import type { ThreadSource } from "./useThreadSource";
import type { ActiveThreadState } from "./useActiveThread";
import type { ThreadEnvironmentState } from "./useThreadEnvironment";

/** The agent answering this thread, its status banner, and the agent each reply came from. */
export function useThreadProvider({
  route,
  thread,
  environment,
}: {
  route: ThreadSource;
  thread: ActiveThreadState;
  environment: ThreadEnvironmentState;
}) {
  const { composerDraftTarget } = route;
  const { activeThread, activeProject } = thread;
  const { providerStatuses } = environment;
  const composerActiveProvider = useComposerDraftStore(
    (store) => store.getComposerDraft(composerDraftTarget)?.activeProvider ?? null,
  );

  const selectedProviderByThreadId = composerActiveProvider ?? null;
  const threadProvider =
    activeThread?.modelSelection.instanceId ??
    activeProject?.defaultModelSelection?.instanceId ??
    null;
  const lockedProvider = deriveLockedProvider({
    thread: activeThread,
    selectedProvider: selectedProviderByThreadId,
    threadProvider,
  });
  const unlockedSelectedProvider = resolveSelectableProvider(
    providerStatuses,
    selectedProviderByThreadId ?? threadProvider,
  );
  const selectedProvider: ProviderDriverKind = lockedProvider ?? unlockedSelectedProvider;
  // Prefer an instance-id match so a custom Codex instance (e.g.
  // `codex_personal`) surfaces its own status/message in the banner rather
  // than the default Codex's. Falls back to first-match-by-kind when no
  // saved instance id is available or the instance no longer exists.
  const selectedProviderInstanceId =
    providerStatuses.find((status) => status.instanceId === selectedProviderByThreadId)
      ?.instanceId ?? null;
  const activeProviderInstanceId =
    selectedProviderInstanceId ??
    activeThread?.session?.providerInstanceId ??
    activeThread?.modelSelection.instanceId ??
    activeProject?.defaultModelSelection?.instanceId ??
    null;
  const activeProviderStatus = useMemo(() => {
    if (activeProviderInstanceId) {
      return (
        providerStatuses.find((status) => status.instanceId === activeProviderInstanceId) ?? null
      );
    }
    const defaultInstanceId = defaultInstanceIdForDriver(selectedProvider);
    return providerStatuses.find((status) => status.instanceId === defaultInstanceId) ?? null;
  }, [activeProviderInstanceId, providerStatuses, selectedProvider]);
  const timelineAgent = useMemo(
    () => ({
      driverKind: selectedProvider,
      displayName: activeProviderStatus?.displayName ?? selectedProvider,
    }),
    [activeProviderStatus?.displayName, selectedProvider],
  );
  // Each reply keeps the agent that wrote it; the picker's agent is only the
  // fallback for replies saved before oren recorded one.
  const timelineAgentsByInstance = useMemo(
    () =>
      new Map(
        providerStatuses.map((status) => [
          status.instanceId as string,
          { driverKind: status.driver, displayName: status.displayName ?? status.driver },
        ]),
      ),
    [providerStatuses],
  );
  const providerStatusBannerKey = getProviderStatusBannerKey(activeProviderStatus);
  const [dismissedProviderStatusBannerKey, setDismissedProviderStatusBannerKey] = useState<
    string | null
  >(null);
  useEffect(() => {
    if (providerStatusBannerKey === null && dismissedProviderStatusBannerKey !== null) {
      setDismissedProviderStatusBannerKey(null);
    }
  }, [dismissedProviderStatusBannerKey, providerStatusBannerKey]);
  const visibleProviderStatus = shouldShowProviderStatusBanner(
    activeProviderStatus,
    dismissedProviderStatusBannerKey,
  )
    ? activeProviderStatus
    : null;
  const hasTimelineTopBanner = visibleProviderStatus !== null;

  return {
    lockedProvider,
    activeProviderStatus,
    timelineAgent,
    timelineAgentsByInstance,
    providerStatusBannerKey,
    setDismissedProviderStatusBannerKey,
    visibleProviderStatus,
    hasTimelineTopBanner,
  };
}

export type ThreadProviderState = ReturnType<typeof useThreadProvider>;
