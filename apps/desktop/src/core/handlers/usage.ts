/** What the agents cost: fx's own record of every turn, and each agent's plan usage. */
import { enabledAgents } from "../../agents/registry.js";
import { sessionMetaFor } from "../agentSettings.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function usageHandlers(deps: CoreDeps): HandlerTable {
  /**
   * Claude reads plan usage through a live session's query, and an adapter
   * with no session answers with no pools (measured: `[]` before
   * `session/new`, the full 5-hour/weekly/per-model windows after). So an
   * adapter that has opened nothing yet gets an empty session in the home
   * folder first; nothing is prompted, so it costs nothing.
   */
  const ensureSession = async (agentId: string): Promise<void> => {
    try {
      const pooled = await deps.pool.get(agentId);
      if (pooled.opened.size > 0) return;
      const opened = await pooled.agent.newSession(deps.homeCwd, { meta: sessionMetaFor(agentId, deps.store.settings) });
      pooled.opened.add(opened.sessionId);
    } catch {
      // The quota read reports the failure its own way.
    }
  };

  return {
    "usage.session": (params) => deps.store.usage.forSession(requireString(params, "sessionId")),
    "usage.totals": (params) => deps.store.usage.totals(typeof params["since"] === "number" ? params["since"] : 0),
    "quota.status": async () =>
      Promise.all(
        enabledAgents(deps.store.settings).map(async (spec) => {
          await ensureSession(spec.id);
          return { agentId: spec.id, name: spec.name, ...(await deps.pool.quota(spec.id)) };
        }),
      ),
  };
}
