import { useMemo } from "react";
import { useThreadStateBannerItems } from "../chat/threadStateBanners";
import type { ComposerBannerStackItem } from "../chat/ComposerBannerStack";
import type { ActiveThreadState } from "./useActiveThread";
import type { BranchMismatch } from "./useBranchMismatch";
import type { ParkedThread } from "./useParkedThread";
import type { SystemBanners } from "./useSystemBanners";

/** Every banner stacked over the composer, most important first. */
export function useComposerBanners({
  thread,
  parked,
  mismatch,
  systemBanners,
}: {
  thread: ActiveThreadState;
  parked: ParkedThread;
  mismatch: BranchMismatch;
  systemBanners: SystemBanners;
}) {
  const { activeLoopSessionId } = thread;
  const { parkedThreadBannerItem } = parked;
  const { branchMismatchBannerItem } = mismatch;
  const { systemComposerBannerItems } = systemBanners;
  const threadStateBannerItems = useThreadStateBannerItems(activeLoopSessionId);
  // The stack renders items[0] front-most and tucks the rest behind hover, so
  // ordering is priority: system banners, then the branch-mismatch notice,
  // and the informational parked-thread banner last — it must never cover another.
  const composerBannerItems = useMemo<ComposerBannerStackItem[]>(
    () => [
      ...systemComposerBannerItems,
      ...threadStateBannerItems,
      ...(branchMismatchBannerItem === null ? [] : [branchMismatchBannerItem]),
      ...(parkedThreadBannerItem === null ? [] : [parkedThreadBannerItem]),
    ],
    [
      branchMismatchBannerItem,
      parkedThreadBannerItem,
      systemComposerBannerItems,
      threadStateBannerItems,
    ],
  );
  return { composerBannerItems };
}

export type ComposerBanners = ReturnType<typeof useComposerBanners>;
