/** Commands the person runs in a thread's terminal with `!cmd`. The window owns the terminal; core keeps the row. */
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function terminalRunHandlers({ store, live }: CoreDeps): HandlerTable {
  return {
    "session.noteTerminal": (params) => {
      const sessionId = requireString(params, "sessionId");
      const command = requireString(params, "command");
      live.emit(sessionId, { type: "terminal-run", data: { terminalId: requireString(params, "terminalId"), command } });
      // Names a thread that starts with a command, until a message does.
      store.sessions.noteFirstUserMessage(sessionId, `!${command}`);
      live.status(sessionId, "updated");
      return { ok: true };
    },
  };
}
