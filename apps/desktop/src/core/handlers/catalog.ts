/** The model picker and agent settings: every agent fx runs, what each offers, and how it is set up. */
import type { AvailableCommand, SessionConfigOption } from "@agentclientprotocol/sdk";

import { AGENTS } from "../../agents/registry.js";
import { catalogModels, settingsKey } from "../agentOptions.js";
import { AGENT_SETTINGS, setSetting, settingValue } from "../agentSettings.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function catalogHandlers(deps: CoreDeps): HandlerTable {
  const { settings } = deps.store;
  return {
    "catalog.list": () =>
      AGENTS.flatMap((spec) => catalogModels(spec, settings.get<SessionConfigOption[]>(settingsKey(spec.id)))),
    // Each agent signs in with its own CLI; fx lists them all as ready and
    // lets a turn report it when one isn't.
    "auth.status": () => ({ providers: AGENTS.map((spec) => spec.id), authorized: [], active: AGENTS[0]?.id ?? null }),
    // Each agent's slash commands, as it last announced them.
    "agent.commands": () =>
      Object.fromEntries(AGENTS.map((spec) => [spec.id, settings.get<AvailableCommand[]>(`agent.${spec.id}.commands`) ?? []])),
    "settings.list": () =>
      AGENT_SETTINGS.map(({ key, label, description }) => ({ key, label, description, value: settingValue(settings, key) })),
    "settings.set": async (params) => {
      const setting = setSetting(settings, requireString(params, "key"), params["value"] === true);
      // Settings read at launch need a fresh adapter; one busy with a turn
      // picks the change up the next time it starts.
      if (!deps.turns.runningOn(setting.agentId)) await deps.pool.retire(setting.agentId);
      return { ok: true };
    },
  };
}
