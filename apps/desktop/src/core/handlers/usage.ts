/** What the agents cost: oren's own record of every turn, and each agent's plan usage. */
import { enabledAgents, kindOf, listAgents } from "../../agents/registry.js";
import { compactsAutomatically } from "../agentSettings.js";
import { currentPlanLimits } from "../planLimits.js";
import { buildSteakGrid } from "../steak.js";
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
      const opened = await pooled.agent.newSession(deps.homeCwd, { meta: deps.sessionMeta(agentId) });
      pooled.opened.add(opened.sessionId);
    } catch {
      // The quota read reports the failure its own way.
    }
  };

  const quotaOf = async (agentId: string) => {
    const known = deps.pool.lastQuota(agentId);
    if (known && !deps.pool.isRunning(agentId)) return known;
    await ensureSession(agentId);
    return deps.pool.quota(agentId);
  };

  return {
    /** The context popup: the thread's spend, and what its agent says of its plan and compaction. */
    "usage.session": (params) => {
      const sessionId = requireString(params, "sessionId");
      const agentId = deps.store.sessions.get(sessionId)?.acpAgent;
      const { settings, usage } = deps.store;
      return {
        ...usage.forSession(sessionId),
        limits: agentId ? currentPlanLimits(settings, agentId) : [],
        compactsAutomatically: (agentId && compactsAutomatically(kindOf(settings, agentId), settings)) || false,
      };
    },
    "usage.totals": (params) => deps.store.usage.totals(typeof params["since"] === "number" ? params["since"] : 0),
    /** Today / 7 days / month / lifetime spend, and each agent's share — loop's `/cost`. */
    "cost.stats": () => {
      const stats = deps.store.usage.costStats();
      const names = new Map(listAgents(deps.store.settings).map((spec) => [spec.id, spec.name]));
      return { ...stats, byAgent: stats.byAgent.map((row) => ({ ...row, name: names.get(row.agent) ?? row.agent })) };
    },
    /** The activity heatmap and streaks — loop's `/steak`; `year` draws a calendar year instead of the last 52 weeks. */
    "usage.steak": (params) => {
      const year = typeof params["year"] === "number" && Number.isInteger(params["year"]) ? params["year"] : undefined;
      return buildSteakGrid(deps.store.usage.dailyTokens(), year === undefined ? {} : { year });
    },
    /**
     * Plan usage for one agent (`agentId`, the composer's meter) or every
     * enabled one (Settings → Usage). A stopped adapter answers from its last
     * report instead of being started: the meter refreshes on a timer, and
     * waking an idle agent for it would undo stopping it. Only an agent never
     * asked before is started, so the first read has something to show.
     */
    "quota.status": async (params) => {
      const only = typeof params["agentId"] === "string" ? params["agentId"] : undefined;
      const specs = enabledAgents(deps.store.settings).filter((spec) => only === undefined || spec.id === only);
      return Promise.all(specs.map(async (spec) => ({ agentId: spec.id, name: spec.name, ...(await quotaOf(spec.id)) })));
    },
  };
}
