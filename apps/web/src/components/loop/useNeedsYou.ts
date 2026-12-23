/** Every thread waiting on the person, on any computer and in any project: nothing may sit blocked out of sight. */
import { useMemo } from "react";

import { useThreadShells } from "../../state/entities";
import { threadsNeedingYou, type SidebarThreadOptions, type SidebarThreadRow } from "./sidebarThreads.logic";

export function useNeedsYou(options: SidebarThreadOptions): SidebarThreadRow[] {
  const everywhere = useThreadShells();
  return useMemo(() => threadsNeedingYou(everywhere, options), [everywhere, options]);
}
