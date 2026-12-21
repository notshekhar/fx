/** The footer's background shells: what each thread's agent left running. */
import { shellOutputTail } from "../shells.js";
import { stopBackgroundShell, type StopOutcome } from "../shellStop.js";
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
    /**
     * The popover's Stop: finds the shell's process under the agent's adapter
     * and ends its group. `not-found` when it already ended or the agent runs
     * its commands some other way; the agent can still be asked in chat.
     */
    "session.stopShell": async (params): Promise<{ outcome: StopOutcome }> => {
      const channel = deps.turns.channel(requireString(params, "sessionId"));
      const shell = channel?.shells.get(requireString(params, "shellId"));
      const adapterPid = channel?.pooled?.agent.pid;
      if (!channel || !shell?.running || adapterPid === undefined) return { outcome: "not-found" };
      const outcome = await stopBackgroundShell({
        adapterPid,
        command: shell.command,
        ...(shell.pid === undefined ? {} : { pid: shell.pid }),
      });
      if (outcome === "stopped") channel.shellStopped(shell.id);
      return { outcome };
    },
  };
}
