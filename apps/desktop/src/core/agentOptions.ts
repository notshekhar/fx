/**
 * What an agent lets you choose — its models and thinking levels — as ACP
 * config options, turned into the picker's catalog and back into the
 * options a turn has to change.
 *
 * Options only arrive with a session, so the last set each agent reported is
 * kept in settings: the picker lists real models from the second launch on,
 * and a lone "Default" entry until the agent has opened one session.
 */
import type { SessionConfigOption, SessionConfigSelectOption } from "@agentclientprotocol/sdk";

import type { AgentSpec } from "../agents/registry.js";

/** A row of `catalog.list`, in the shape loop's renderer reads. */
export interface CatalogModel {
  readonly id: string;
  readonly provider: string;
  readonly name: string;
  readonly reasoning: boolean;
  readonly available: boolean;
  readonly modalities: readonly string[];
  /** The agent's modes (Claude's Manual/Plan/Auto…), as `mode:<id>` options. */
  readonly modes?: readonly { readonly id: string; readonly name: string }[];
  readonly currentMode?: string;
  /** The agent offers a fast mode (Claude's `speed` option). */
  readonly fastMode?: boolean;
  /** The agent's own thinking levels (its `thought_level` option), as it names them. */
  readonly thinkingLevels?: readonly { readonly id: string; readonly name: string }[];
  /** The level the agent is on when nothing was picked. */
  readonly currentThinking?: string;
  /** The agent's name and mark, for agents the renderer's catalog doesn't know (registry agents). */
  readonly providerName?: string;
  readonly providerIcon?: string;
  /** An account's agent (agents/accounts.ts), whose mark it draws. */
  readonly providerKind?: string;
}

export interface OptionChange {
  readonly configId: string;
  readonly value: string;
}

/** The model an agent runs when the person hasn't picked one. */
export const DEFAULT_MODEL = "default";

export function settingsKey(agentId: string): string {
  return `agent.${agentId}.configOptions`;
}

/** `claude-code/opus` → its agent and the agent's own model id. */
export function splitModelId(id: string): { agentId: string; model: string } {
  const slash = id.indexOf("/");
  return slash < 0 ? { agentId: id, model: DEFAULT_MODEL } : { agentId: id.slice(0, slash), model: id.slice(slash + 1) };
}

export function modelId(agentId: string, model: string): string {
  return `${agentId}/${model}`;
}

function byCategory(options: readonly SessionConfigOption[], category: string): SessionConfigOption | undefined {
  return options.find((option) => option.category === category && option.type === "select");
}

/** A select's values, with groups flattened. */
function choices(option: SessionConfigOption): SessionConfigSelectOption[] {
  if (option.type !== "select") return [];
  return option.options.flatMap((entry) => ("group" in entry ? entry.options : [entry]));
}

/**
 * How a mode travels as the composer's per-turn "agent" option. Prefixed
 * because Claude's Manual mode is literally `default`, which the composer
 * treats as "send nothing".
 */
const MODE_PREFIX = "mode:";

export function modeOption(id: string): string {
  return `${MODE_PREFIX}${id}`;
}

/** The mode id in a composer's "agent" option, or undefined for none. */
export function modeFromOption(option: string | undefined): string | undefined {
  return option?.startsWith(MODE_PREFIX) ? option.slice(MODE_PREFIX.length) : undefined;
}

/**
 * Codex keeps plan mode apart from its permission modes, as a
 * `collaboration_mode` option (default/plan). The picker shows one list, so
 * its non-default collaboration modes join the modes as `collab:<id>`.
 */
const COLLAB_PREFIX = "collab:";

function collaboration(options: readonly SessionConfigOption[]): SessionConfigOption | undefined {
  return options.find(
    (option) => option.type === "select" && (option.category === "collaboration_mode" || option.id === "collaboration_mode"),
  );
}

function collabDefault(option: SessionConfigOption): string | undefined {
  const values = choices(option).map((choice) => choice.value);
  return values.includes("default") ? "default" : values[0];
}

/** A model or thinking level an agent offers: its id and the name the picker shows. */
export interface AgentChoice {
  readonly id: string;
  readonly name: string;
}

/** Everything an agent lets a turn pick, read off its session's options; empty when they aren't known yet. */
export interface AgentChoices {
  readonly models: readonly AgentChoice[];
  readonly efforts: readonly AgentChoice[];
  /** Its permission modes, plus Codex's plan as `collab:plan`; the ids a turn's `mode` takes. */
  readonly modes: readonly AgentChoice[];
  /** It offers a fast mode. */
  readonly fast: boolean;
}

function named(option: SessionConfigOption | undefined): AgentChoice[] {
  return option ? choices(option).map((choice) => ({ id: choice.value, name: choice.name })) : [];
}

export function agentChoices(options: readonly SessionConfigOption[] | undefined): AgentChoices {
  const known = options ?? [];
  return {
    models: named(byCategory(known, "model")),
    efforts: named(byCategory(known, "thought_level")),
    modes: agentModes(known).modes,
    fast: byCategory(known, "speed") !== undefined,
  };
}

/** The agent's modes in one list — its permission modes, then Codex's non-default collaboration modes — and the one it is on. */
function agentModes(known: readonly SessionConfigOption[]): { modes: AgentChoice[]; current: string | undefined } {
  const mode = byCategory(known, "mode");
  const collab = collaboration(known);
  const collabModes = collab
    ? choices(collab)
        .filter((choice) => choice.value !== collabDefault(collab))
        .map((choice) => ({ id: `${COLLAB_PREFIX}${choice.value}`, name: choice.name }))
    : [];
  const modes = [...named(mode), ...collabModes];
  const current =
    collab?.type === "select" && collab.currentValue !== collabDefault(collab)
      ? `${COLLAB_PREFIX}${collab.currentValue}`
      : mode?.type === "select"
        ? mode.currentValue
        : modes[0]?.id;
  return { modes, current };
}

export function catalogModels(spec: AgentSpec, options: readonly SessionConfigOption[] | undefined): CatalogModel[] {
  const known = options ?? [];
  const thought = byCategory(known, "thought_level");
  const reasoning = thought !== undefined;
  const thinkingLevels = named(thought);
  const fastMode = byCategory(known, "speed") !== undefined;
  const model = byCategory(known, "model");
  const agentMode = agentModes(known);
  const modes = agentMode.modes.map((mode) => ({ id: modeOption(mode.id), name: mode.name }));
  const currentMode = agentMode.current === undefined ? undefined : modeOption(agentMode.current);
  const entries = model ? choices(model) : [{ value: DEFAULT_MODEL, name: "Default" }];
  return entries.map((entry) => ({
    id: modelId(spec.id, entry.value),
    provider: spec.id,
    name: `${spec.name} · ${entry.name}`,
    reasoning,
    available: true,
    modalities: ["text", "image"],
    ...(fastMode ? { fastMode } : {}),
    ...(thinkingLevels.length && thought?.type === "select"
      ? { thinkingLevels, currentThinking: thought.currentValue }
      : {}),
    ...(modes.length && currentMode ? { modes, currentMode } : {}),
    ...(spec.builtin && !spec.account ? {} : { providerName: spec.name, ...(spec.icon ? { providerIcon: spec.icon } : {}) }),
    // An account draws as the agent it is an account of, with its initials over the mark.
    ...(spec.baseId ? { providerKind: spec.baseId } : {}),
  }));
}

/**
 * The picked effort as the agent's thinking level. The picker offers the
 * agent's own levels, so the value usually goes through as-is; `minimal` and
 * `off` are what threads saved before that may still carry.
 */
function thoughtValue(thinking: string, values: readonly string[]): string | undefined {
  if (values.includes(thinking)) return thinking;
  if (thinking === "off") return undefined;
  const wanted = thinking === "minimal" ? "low" : thinking;
  return values.includes(wanted) ? wanted : undefined;
}

/**
 * Fast mode on or off, in the agent's own words: Claude's option is
 * `on`/`off`, Codex's `fast`/`off`. Off is the `off` choice (or the first);
 * on is whichever choice is not off.
 */
function speedValue(option: SessionConfigOption | undefined, fast: boolean | undefined): string | undefined {
  if (!option || fast === undefined) return undefined;
  const values = choices(option).map((choice) => choice.value);
  const off = values.includes("off") ? "off" : values[0];
  return fast ? values.find((value) => value !== off) : off;
}

/** Setting `option` to `value`, when it offers that value and isn't on it already. */
function selectChange(option: SessionConfigOption | undefined, value: string | undefined): OptionChange[] {
  if (!option || option.type !== "select" || value === undefined || value === option.currentValue) return [];
  return choices(option).some((choice) => choice.value === value) ? [{ configId: option.id, value }] : [];
}

/** The options to set before a turn so it runs on what the person picked. */
export function changesFor(
  options: readonly SessionConfigOption[],
  wanted: { model: string; thinking?: string | undefined; mode?: string | undefined; fast?: boolean | undefined },
): OptionChange[] {
  const thought = byCategory(options, "thought_level");
  const thoughtTarget =
    wanted.thinking === undefined ? undefined : thoughtValue(wanted.thinking, thought ? choices(thought).map((c) => c.value) : []);
  // Plan (Codex's collaboration mode) leaves the permission mode as it is;
  // any other mode turns plan back off.
  const collab = collaboration(options);
  const planning = wanted.mode?.startsWith(COLLAB_PREFIX) ? wanted.mode.slice(COLLAB_PREFIX.length) : undefined;
  const collabTarget = planning ?? (wanted.mode !== undefined && collab ? collabDefault(collab) : undefined);
  return [
    ...(planning ? [] : selectChange(byCategory(options, "mode"), wanted.mode)),
    ...selectChange(collab, collabTarget),
    ...selectChange(byCategory(options, "model"), wanted.model),
    ...selectChange(thought, thoughtTarget),
    ...selectChange(byCategory(options, "speed"), speedValue(byCategory(options, "speed"), wanted.fast)),
  ];
}
