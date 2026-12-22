/** The model picker and agent settings: every agent oren runs, what each offers, and how it is set up. */
import type { AvailableCommand } from "@agentclientprotocol/sdk";

import { enabledAgents } from "../../agents/registry.js";
import { catalogModels } from "../agentOptions.js";
import { AGENT_SETTINGS, settingValue } from "../agentSettings.js";
import { knownOptions } from "../knownOptions.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

/**
 * How long `catalog.list` waits for an agent's first options before answering
 * with what it has. The renderer re-lists every minute, so a slow adapter
 * still shows its models on the next poll.
 */
const FIRST_READ_WAIT_MS = 8_000;

export function catalogHandlers(deps: CoreDeps): HandlerTable {
  const { settings } = deps.store;

  return {
    "catalog.list": async () => {
      const agents = enabledAgents(settings);
      const read = deps.optionsReader.readOutdated(agents.map((spec) => spec.id));
      await Promise.race([read, new Promise((resolve) => setTimeout(resolve, FIRST_READ_WAIT_MS))]);
      return agents.flatMap((spec) => catalogModels(spec, knownOptions(settings, spec.id)));
    },
    // Each agent signs in with its own CLI; oren lists them all as ready and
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
    /** The window's settings, with types and descriptions, for oren's settings tool. */
    "clientSettings.sync": (params) => {
      const reported = params["settings"];
      if (!Array.isArray(reported)) throw new Error("settings must be a list");
      deps.settingsCatalog.syncClient(reported);
      return { ok: true };
    },
  };
}
