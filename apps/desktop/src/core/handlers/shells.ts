/** The footer's background shells: what each thread's agent left running. */
import { shellOutputTail } from "../shells.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function shellHandlers(deps: CoreDeps): HandlerTable {
  return {
    /** For the sidebar: every thread with a shell still running. */
    "session.shellsRunning": () => deps.turns.runningShells(),
    "session.shells": (params) => deps.turns.channel(requireString(params, "sessionId"))?.shells.list() ?? [],
    "session.shellOutput": async (params) => {
      const shell = deps.turns.channel(requireString(params, "sessionId"))?.shells.get(requireString(params, "shellId"));
      return { output: shell ? await shellOutputTail(shell) : "" };
    },
  };
}
