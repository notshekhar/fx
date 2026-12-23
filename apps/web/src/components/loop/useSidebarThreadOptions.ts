/** What sorting threads into the sidebar's sections goes by, besides the threads. */
import { useMemo } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { useUiStateStore } from "../../uiStateStore";
import type { SidebarThreadOptions } from "./sidebarThreads.logic";
import { useAskingThreads } from "./useAskingThreads";

/** `threads` only sets when the clock is read again: with every new list. */
export function useSidebarThreadOptions(threads: unknown): SidebarThreadOptions {
  const autoSettleAfterDays = useClientSettings((settings) => settings.sidebarAutoSettleAfterDays);
  const lastVisitedAtByKey = useUiStateStore((state) => state.threadLastVisitedAtById);
  const asking = useAskingThreads();
  return useMemo(
    () => ({ now: new Date().toISOString(), autoSettleAfterDays, lastVisitedAtByKey, asking }),
    [asking, autoSettleAfterDays, lastVisitedAtByKey, threads], // eslint-disable-line react-hooks/exhaustive-deps
  );
}
