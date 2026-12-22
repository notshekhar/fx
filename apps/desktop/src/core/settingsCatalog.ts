/**
 * Every setting an agent may read or change through oren's MCP server, in one
 * list: oren's own (kept in its database) and the window's (kept by the
 * renderer).
 *
 * The renderer reports its settings — with their types, allowed values and
 * descriptions — on start and on every change (`clientSettings.sync`). To
 * change one, core asks the renderer (`clientSettings.apply`), which applies
 * it through its normal settings path and reports back.
 */
import { AGENT_SETTINGS, setSetting, settingValue } from "./agentSettings.js";
import type { Settings } from "../store/settings.js";

export type SettingType = "boolean" | "string" | "number" | "enum";

export interface SettingDescriptor {
  readonly key: string;
  /** `oren`: oren's own, applied at once; `window`: the renderer's. */
  readonly scope: "oren" | "window";
  readonly type: SettingType;
  readonly options?: readonly string[];
  /** Bounds of a number setting, inclusive. */
  readonly min?: number;
  readonly max?: number;
  readonly description: string;
  readonly value: unknown;
}

/** What the renderer reports for one of its settings. */
export type ClientSetting = Omit<SettingDescriptor, "scope">;

export interface SettingsCatalogDeps {
  readonly settings: Settings;
  /** A core setting changed: agent settings need their adapter restarted. */
  readonly agentSettingChanged: (agentId: string) => Promise<void>;
  /** Asks the renderer to change one of its settings. */
  readonly applyClientSetting: (key: string, value: unknown) => void;
}

function checkValue(setting: Omit<SettingDescriptor, "value" | "scope">, value: unknown): void {
  const ok =
    setting.type === "boolean"
      ? typeof value === "boolean"
      : setting.type === "number"
        ? typeof value === "number" && Number.isFinite(value) && value >= (setting.min ?? -Infinity) && value <= (setting.max ?? Infinity)
        : setting.type === "enum"
          ? typeof value === "string" && (setting.options ?? []).includes(value)
          : typeof value === "string";
  if (!ok) {
    const expected =
      setting.type === "enum"
        ? `one of ${(setting.options ?? []).join(", ")}`
        : setting.type === "number"
          ? `a number from ${setting.min ?? "-∞"} to ${setting.max ?? "∞"}`
          : `a ${setting.type}`;
    throw new Error(`${setting.key} must be ${expected}`);
  }
}

export class SettingsCatalog {
  readonly #deps: SettingsCatalogDeps;
  #client: readonly ClientSetting[] = [];

  constructor(deps: SettingsCatalogDeps) {
    this.#deps = deps;
  }

  /** The renderer's settings as it last reported them. */
  syncClient(settings: readonly ClientSetting[]): void {
    this.#client = settings;
  }

  list(): SettingDescriptor[] {
    const core = AGENT_SETTINGS.map(
      (setting): SettingDescriptor => ({
        key: setting.key,
        scope: "oren",
        type: "boolean",
        description: `${setting.label}. ${setting.description}`,
        value: settingValue(this.#deps.settings, setting.key),
      }),
    );
    return [...core, ...this.#client.map((setting) => ({ ...setting, scope: "window" as const }))];
  }

  /** Changes one setting; the descriptor as it will read once applied. */
  async set(key: string, value: unknown): Promise<SettingDescriptor> {
    const agentSetting = AGENT_SETTINGS.find((setting) => setting.key === key);
    if (agentSetting) {
      checkValue({ key, type: "boolean", description: "" }, value);
      setSetting(this.#deps.settings, key, value as boolean);
      await this.#deps.agentSettingChanged(agentSetting.agentId);
      return this.list().find((setting) => setting.key === key)!;
    }
    const client = this.#client.find((setting) => setting.key === key);
    if (!client) throw new Error(`Unknown setting: ${key} (settings_get lists them)`);
    checkValue(client, value);
    this.#deps.applyClientSetting(key, value);
    return { ...client, scope: "window", value };
  }
}
