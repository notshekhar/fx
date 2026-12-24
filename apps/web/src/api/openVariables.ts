import { showSection } from "./tabSections";
import type { WorkspaceActions } from "./workspaceStore";

/** Shows the variables a collection shares with all its requests, whichever environment is in use. */
export function openCollectionVariables(workspace: WorkspaceActions, root: string): void {
  showSection(workspace.open({ kind: "scope", root, path: root }, true), "scope", "vars");
}
