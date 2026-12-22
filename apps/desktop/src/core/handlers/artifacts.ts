/** Artifacts for the side panel; agents make them through oren's MCP server. */
import { optionalString, requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function artifactHandlers(deps: CoreDeps): HandlerTable {
  const { artifacts } = deps.store;
  return {
    // A folder's artifacts (the panel), or one thread's.
    "artifact.list": (params) => {
      const cwd = optionalString(params, "cwd");
      return cwd ? artifacts.inFolder(cwd) : artifacts.list(requireString(params, "sessionId"));
    },
    "artifact.get": (params) => {
      const id = requireString(params, "id");
      const artifact = artifacts.get(id);
      if (!artifact) throw new Error(`no artifact ${id}`);
      return artifact;
    },
  };
}
