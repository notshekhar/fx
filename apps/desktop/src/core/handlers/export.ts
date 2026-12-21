/** Saving a thread to a file the person can keep or share. */
import { listAgents } from "../../agents/registry.js";
import { exportThread } from "../threadExport.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function exportHandlers(deps: CoreDeps): HandlerTable {
  return {
    /** The thread as Markdown in Downloads; answers with the file's path. */
    "session.export": async (params): Promise<{ path: string }> => {
      const sessionId = requireString(params, "sessionId");
      const row = deps.store.sessions.get(sessionId);
      if (!row) throw new Error(`Unknown sessionId: ${sessionId}`);
      const title = row.name?.trim() || row.firstUserMessage?.trim().split("\n")[0] || "Untitled thread";
      const names = new Map(listAgents(deps.store.settings).map((agent) => [agent.id, agent.name]));
      const path = await exportThread(deps.downloadsDir, {
        title,
        cwd: row.worktreePath ?? row.cwd,
        messages: deps.live.get(sessionId).transcript.messages,
        agentName: (agentId) => names.get(agentId),
      });
      return { path };
    },
  };
}
