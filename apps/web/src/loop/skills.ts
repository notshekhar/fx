/**
 * Settings → Skills, as oren core reports it (`skills.*`,
 * apps/desktop/src/core/handlers/skills.ts): oren's own skills, which every
 * agent may get, and each agent's own, with a switch per agent.
 *
 * The same list feeds the composer's `$` menu: each agent offers the skills
 * that are on for it, by the name it answers to (Claude knows oren's own as
 * `oren:<name>`, Codex by the bare name).
 */
import { useCallback, useState } from "react";

import { useMachineRead } from "./machineReads";
import { loopCall } from "./transport";

export type SkillSource = "oren" | "user" | "project";

export interface SkillRow {
  /** `oren:<name>` for oren's own skills, the bare name for an agent's own. */
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly source: SkillSource;
  readonly dir: string;
  /** `oren`, or the one agent an agent's own skill belongs to. */
  readonly owner: string;
  /** Each agent that can have it: whether it does, and the name it answers to (`$name`). */
  readonly agents: readonly { readonly agentId: string; readonly enabled: boolean; readonly invokeAs: string }[];
}

export interface SkillsView {
  readonly folder: string;
  readonly agents: readonly { readonly id: string; readonly name: string }[];
  readonly skills: readonly SkillRow[];
}

/** A skill as the composer's `$` menu reads it (the contract's `ServerProviderSkill`). */
export interface ProviderSkill {
  readonly name: string;
  readonly description?: string;
  readonly path: string;
  readonly scope: SkillSource;
  readonly enabled: true;
  readonly displayName: string;
}

/** Each agent's skills that are on, keyed by agent id. */
export function providerSkillsOf(view: SkillsView | undefined): Record<string, readonly ProviderSkill[]> {
  const out: Record<string, ProviderSkill[]> = {};
  for (const row of view?.skills ?? []) {
    for (const agent of row.agents) {
      if (!agent.enabled) continue;
      (out[agent.agentId] ??= []).push({
        name: agent.invokeAs,
        ...(row.description ? { description: row.description } : {}),
        path: `${row.dir}/SKILL.md`,
        scope: row.source,
        enabled: true,
        displayName: row.name,
      });
    }
  }
  return out;
}

export function useSkills() {
  const [view, setView] = useState<SkillsView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setView(await loopCall<SkillsView>("skills.list"));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  /** Switches one skill for one agent; the answer is the whole list again. */
  const set = useCallback(async (agentId: string, id: string, enabled: boolean) => {
    setView(await loopCall<SkillsView>("skills.set", { agentId, id, enabled }));
  }, []);

  useMachineRead(reload);

  return { view, error, reload, set };
}
