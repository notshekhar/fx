import type { ScopedThreadRef } from "@loop/contracts";

import { useRightPanelStore } from "~/rightPanelStore";

import { workspaceActions } from "./workspaceStore";

/** Shows a request in the API panel beside a thread. */
export function openApiRequest(threadRef: ScopedThreadRef, project: string, root: string, path: string): void {
  workspaceActions(project).open({ kind: "request", root, path }, true);
  useRightPanelStore.getState().open(threadRef, "api");
}
