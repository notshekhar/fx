/** Settings → Import: an agent's own past conversations, and bringing one into oren as a thread. */
import { importSession, listImportable } from "../imports.js";
import { optionalString, requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function importHandlers(deps: CoreDeps): HandlerTable {
  return {
    "import.sessions": (params) => listImportable(deps, requireString(params, "agentId"), optionalString(params, "cursor")),
    "import.session": async (params) => ({
      sessionId: await importSession(deps, {
        agentId: requireString(params, "agentId"),
        sessionId: requireString(params, "sessionId"),
        cwd: requireString(params, "cwd"),
        title: optionalString(params, "title"),
        project: optionalString(params, "project"),
      }),
    }),
  };
}
