import type { ScopedThreadRef } from "@loop/contracts";

import { useRightPanelStore } from "~/rightPanelStore";

import { ensureSchema } from "./schemaStore";
import { useDatabaseWorkspace } from "./workspaceStore";

/** Shows a query an agent ran in the thread's Database panel, ready to change and run. */
export function openDatabaseQuery(threadRef: ScopedThreadRef, connectionId: string, sql: string): void {
  ensureSchema(connectionId);
  const { setExpanded, openQuery } = useDatabaseWorkspace.getState();
  setExpanded(connectionId, true);
  openQuery(connectionId, sql);
  useRightPanelStore.getState().open(threadRef, "database");
}
