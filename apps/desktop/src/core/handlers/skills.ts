/** Settings → Skills: every skill oren can find, and switching each one per agent. */
import { enabledAgents, withAccounts } from "../../agents/registry.js";
import type { SkillRow } from "../../skills/index.js";
import { optionalString, requireString, type CoreDeps, type HandlerTable } from "./table.js";

export interface SkillsView {
  /** oren's own skills folder, where a skill for every agent goes. */
  readonly folder: string;
  /** The enabled agents that take skills from oren, in the order their switches show. */
  readonly agents: readonly { readonly id: string; readonly name: string }[];
  readonly skills: readonly SkillRow[];
}

export function skillHandlers(deps: CoreDeps): HandlerTable {
  const { skills } = deps;
  if (!skills) return {};

  const view = (cwd: string | undefined): SkillsView => {
    const agents = enabledAgents(deps.store.settings)
      .filter((spec) => skills.supports(spec.id))
      .map((spec) => ({ id: spec.id, name: spec.name }));
    const shown = new Set(agents.map((agent) => agent.id));
    return {
      folder: skills.folder(),
      agents,
      skills: skills
        .list(cwd)
        .map((row) => ({ ...row, agents: row.agents.filter((agent) => shown.has(agent.agentId)) }))
        .filter((row) => row.agents.length > 0),
    };
  };

  return {
    "skills.list": (params) => view(optionalString(params, "cwd")),
    /**
     * A switch applies to sessions opened after it, so the agent restarts
     * (when nothing of it is running) and every thread re-opens with it.
     */
    "skills.set": async (params) => {
      const agentId = requireString(params, "agentId");
      skills.set(agentId, requireString(params, "id"), params["enabled"] === true);
      await Promise.all(withAccounts(deps.store.settings, agentId).map((id) => deps.pool.retireUnlessBusy(id)));
      return view(optionalString(params, "cwd"));
    },
  };
}
