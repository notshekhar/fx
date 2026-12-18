/** What the agents cost: fx's own record of every turn, and each agent's plan usage. */
import { AGENTS } from "../../agents/registry.js";
import type { CoreDeps, HandlerTable } from "./table.js";

export function usageHandlers(deps: CoreDeps): HandlerTable {
  return {
    "usage.totals": (params) => deps.store.usage.totals(typeof params["since"] === "number" ? params["since"] : 0),
    "quota.status": async () =>
      Promise.all(
        AGENTS.map(async (spec) => ({ agentId: spec.id, name: spec.name, ...(await deps.pool.quota(spec.id)) })),
      ),
  };
}
