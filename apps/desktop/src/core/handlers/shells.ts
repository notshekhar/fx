/** The footer's background shells: what each thread's agent left running. */
import { shellOutputTail } from "../shells.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function shellHandlers(deps: CoreDeps): HandlerTable {
  return {
    "session.shells": (params) => deps.turns.channel(requireString(params, "sessionId"))?.shells.list() ?? [],
    "session.shellOutput": async (params) => {
      const shell = deps.turns.channel(requireString(params, "sessionId"))?.shells.get(requireString(params, "shellId"));
      return { output: shell ? await shellOutputTail(shell) : "" };
    },
  };
}
