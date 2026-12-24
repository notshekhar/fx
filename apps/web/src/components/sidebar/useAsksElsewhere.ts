/** How many threads wait on the person on each machine but the one shown: nothing may sit blocked out of sight. */
import { useMemo } from "react";

import { useThreadShells } from "../../state/entities";
import { threadsNeedingYou } from "../loop/sidebarThreads.logic";
import { useSidebarThreadOptions } from "../loop/useSidebarThreadOptions";

export function useAsksElsewhere(shown: string): ReadonlyMap<string, number> {
  const threads = useThreadShells();
  const options = useSidebarThreadOptions(threads);
  return useMemo(() => {
    const asks = new Map<string, number>();
    const elsewhere = threads.filter(({ environmentId }) => environmentId !== shown);
    for (const { environmentId } of threadsNeedingYou(elsewhere, options)) asks.set(environmentId, (asks.get(environmentId) ?? 0) + 1);
    return asks;
  }, [options, shown, threads]);
}
