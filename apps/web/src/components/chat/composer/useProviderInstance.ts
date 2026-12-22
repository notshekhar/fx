import { useMemo } from "react";
import { type ModelSelection, ProviderDriverKind, type ProviderInstanceId } from "@loop/contracts";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  NO_PROVIDER_MODEL_SELECTION,
  type ProviderInstanceEntry,
  resolveProviderDriverKindForInstanceSelection,
  resolveSelectableProviderInstanceEntry,
  sortProviderInstanceEntries,
} from "../../../providerInstances";
import type { ChatComposerProps } from "./types";

type ProviderInstanceProps = Pick<
  ChatComposerProps,
  | "activeProjectDefaultModelSelection"
  | "activeThread"
  | "activeThreadModelSelection"
  | "lockedProvider"
  | "providerStatuses"
  | "settings"
>;

/** Which configured agent the next message goes to, out of all there are. */
export function useProviderInstance(
  props: ProviderInstanceProps,
  draftProvider: ModelSelection["instanceId"] | null | undefined,
) {
  const {
    activeProjectDefaultModelSelection,
    activeThread,
    activeThreadModelSelection,
    lockedProvider,
    providerStatuses,
    settings,
  } = props;
  // Instance-aware projection of the wire provider list. One entry per
  // configured instance (default built-in + any custom `providerInstances.*`),
  // sorted default-first per driver kind for a stable picker order.
  const providerInstanceEntries = useMemo<ReadonlyArray<ProviderInstanceEntry>>(
    () =>
      sortProviderInstanceEntries(
        applyProviderInstanceSettings(deriveProviderInstanceEntries(providerStatuses), settings),
      ),
    [providerStatuses, settings],
  );  const threadProvider =
    activeThread?.session?.providerInstanceId ??
    activeThreadModelSelection?.instanceId ??
    activeProjectDefaultModelSelection?.instanceId ??
    null;
  const explicitSelectedInstanceId = draftProvider ?? threadProvider;

  const unlockedSelectedProvider =
    resolveProviderDriverKindForInstanceSelection(
      providerInstanceEntries,
      providerStatuses,
      explicitSelectedInstanceId,
    ) ??
    providerInstanceEntries[0]?.driverKind ??
    ProviderDriverKind.make("unconfigured");
  const requestedDriverKind: ProviderDriverKind = lockedProvider ?? unlockedSelectedProvider;
  const lockedContinuationGroupKey = useMemo((): string | null => {
    if (!lockedProvider || !activeThread) return null;
    const lockedInstanceId =
      activeThread.session?.providerInstanceId ?? activeThreadModelSelection?.instanceId;
    if (!lockedInstanceId) return null;
    return (
      providerInstanceEntries.find((entry) => entry.instanceId === lockedInstanceId)
        ?.continuationGroupKey ?? null
    );
  }, [
    activeThread,
    activeThreadModelSelection?.instanceId,
    lockedProvider,
    providerInstanceEntries,
  ]);

  const selectedInstanceId = useMemo<ProviderInstanceId>(
    () =>
      resolveSelectedInstanceId({
        candidates: [
          draftProvider,
          activeThread?.session?.providerInstanceId,
          activeThreadModelSelection?.instanceId,
          activeProjectDefaultModelSelection?.instanceId,
        ],
        entries: providerInstanceEntries,
        lockedProvider,
        lockedContinuationGroupKey,
        requestedDriverKind,
      }),
    [
      activeProjectDefaultModelSelection?.instanceId,
      activeThread?.session?.providerInstanceId,
      activeThreadModelSelection?.instanceId,
      draftProvider,
      lockedContinuationGroupKey,
      lockedProvider,
      providerInstanceEntries,
      requestedDriverKind,
    ],
  );

  // Resolve the active instance's snapshot by `instanceId` so a custom
  // instance gets its own slash commands, skills, and model list — not
  // the first snapshot for the same driver kind.
  const selectedProviderEntry = useMemo(
    () => providerInstanceEntries.find((entry) => entry.instanceId === selectedInstanceId),
    [providerInstanceEntries, selectedInstanceId],
  );
  const noProviderAvailable = selectedProviderEntry === undefined;
  // The driver kind follows the instance that will actually run the turn,
  // which can differ from the persisted selection when that selection is
  // disabled.
  const selectedProvider: ProviderDriverKind =
    selectedProviderEntry?.driverKind ?? requestedDriverKind;

  return {
    providerInstanceEntries,
    lockedContinuationGroupKey,
    selectedInstanceId,
    selectedProviderEntry,
    noProviderAvailable,
    selectedProvider,
  };
}

/**
 * Resolve which configured instance the composer is currently targeting.
 * Priority:
 *   1. The composer draft's `activeProvider` — the user's unsaved pick
 *      from the model picker (must win, otherwise the UI appears to
 *      ignore picker selections).
 *   2. Thread's persisted instance id (server-side saved selection).
 *   3. Project default's instance id.
 *   4. First enabled entry matching the current driver kind.
 *   5. First enabled entry overall / default instance for the kind.
 */
function resolveSelectedInstanceId({
  candidates,
  entries,
  lockedProvider,
  lockedContinuationGroupKey,
  requestedDriverKind,
}: {
  candidates: ReadonlyArray<string | null | undefined>;
  entries: ReadonlyArray<ProviderInstanceEntry>;
  lockedProvider: ProviderDriverKind | null;
  lockedContinuationGroupKey: string | null;
  requestedDriverKind: ProviderDriverKind;
}): ProviderInstanceId {
  // When locked to a specific driver kind, ignore persisted instance ids from
  // a different kind or continuation group.
  const fitsLock = (entry: ProviderInstanceEntry) =>
    (!lockedProvider || entry.driverKind === lockedProvider) &&
    (!lockedContinuationGroupKey || entry.continuationGroupKey === lockedContinuationGroupKey);

  for (const candidate of candidates) {
    if (!candidate) continue;
    const match = entries.find(
      (entry) => entry.instanceId === candidate && entry.enabled && entry.isAvailable,
    );
    if (match && fitsLock(match)) return match.instanceId;
  }
  const compatibleEntries = entries.filter(fitsLock);
  const requestedDriverEntries = compatibleEntries.filter(
    (entry) => entry.driverKind === requestedDriverKind,
  );
  return (
    resolveSelectableProviderInstanceEntry(requestedDriverEntries, undefined)?.instanceId ??
    resolveSelectableProviderInstanceEntry(compatibleEntries, undefined)?.instanceId ??
    NO_PROVIDER_MODEL_SELECTION.instanceId
  );
}
