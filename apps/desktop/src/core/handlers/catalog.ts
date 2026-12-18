/** The model picker and agent settings: every agent fx runs, what each offers, and how it is set up. */
import type { AvailableCommand, SessionConfigOption } from "@agentclientprotocol/sdk";

import { enabledAgents } from "../../agents/registry.js";
import { catalogModels, settingsKey } from "../agentOptions.js";
import { AGENT_SETTINGS, sessionMetaFor, settingValue } from "../agentSettings.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

/**
 * How long `catalog.list` waits for a first-launch probe before answering
 * with what it has. The renderer re-lists every minute, so a slow adapter
 * still shows its models on the next poll.
 */
const PROBE_WAIT_MS = 8_000;

export function catalogHandlers(deps: CoreDeps): HandlerTable {
  const { settings } = deps.store;
  const known = (agentId: string) => settings.get<SessionConfigOption[]>(settingsKey(agentId));

  /**
   * An agent's models only arrive with a session, so before its first turn
   * the picker would show a lone "Default". Open a throwaway session in the
   * home folder once to learn them. No prompt is sent, so it costs nothing;
   * a failure (agent not installed, not signed in) leaves the fallback.
   */
  const probes = new Map<string, Promise<void>>();
  const probe = (agentId: string): Promise<void> => {
    let running = probes.get(agentId);
    if (!running) {
      running = deps.pool
        .get(agentId)
        .then(({ agent }) => agent.newSession(deps.homeCwd, { meta: sessionMetaFor(agentId, settings) }))
        .then((opened) => {
          if (opened.configOptions.length && !known(agentId)) settings.set(settingsKey(agentId), opened.configOptions);
        })
        .catch(() => {
          probes.delete(agentId);
        });
      probes.set(agentId, running);
    }
    return running;
  };

  return {
    "catalog.list": async () => {
      const AGENTS = enabledAgents(settings);
      const missing = AGENTS.filter((spec) => !known(spec.id)).map((spec) => probe(spec.id));
      if (missing.length) {
        await Promise.race([Promise.all(missing), new Promise((resolve) => setTimeout(resolve, PROBE_WAIT_MS))]);
      }
      return AGENTS.flatMap((spec) => catalogModels(spec, known(spec.id)));
    },
    // Each agent signs in with its own CLI; fx lists them all as ready and
    // lets a turn report it when one isn't.
    "auth.status": () => {
      const ids = enabledAgents(settings).map((spec) => spec.id);
      return { providers: ids, authorized: [], active: ids[0] ?? null };
    },
    // Each agent's slash commands, as it last announced them.
    "agent.commands": () =>
      Object.fromEntries(enabledAgents(settings).map((spec) => [spec.id, settings.get<AvailableCommand[]>(`agent.${spec.id}.commands`) ?? []])),
    "settings.list": () =>
      AGENT_SETTINGS.map(({ key, label, description }) => ({ key, label, description, value: settingValue(settings, key) })),
    "settings.set": async (params) => {
      await deps.settingsCatalog.set(requireString(params, "key"), params["value"] === true);
      return { ok: true };
    },
    /** The window's settings, with types and descriptions, for fx's settings tool. */
    "clientSettings.sync": (params) => {
      const reported = params["settings"];
      if (!Array.isArray(reported)) throw new Error("settings must be a list");
      deps.settingsCatalog.syncClient(reported);
      return { ok: true };
    },
  };
}
