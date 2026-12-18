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

export function catalogModels(spec: AgentSpec, options: readonly SessionConfigOption[] | undefined): CatalogModel[] {
  const known = options ?? [];
  const reasoning = byCategory(known, "thought_level") !== undefined;
  const model = byCategory(known, "model");
  const mode = byCategory(known, "mode");
  const modes = mode ? choices(mode).map((choice) => ({ id: modeOption(choice.value), name: choice.name })) : [];
  const entries = model ? choices(model) : [{ value: DEFAULT_MODEL, name: "Default" }];
  return entries.map((entry) => ({
    id: modelId(spec.id, entry.value),
    provider: spec.id,
    name: `${spec.name} · ${entry.name}`,
    reasoning,
    available: true,
    modalities: ["text", "image"],
    ...(modes.length && mode?.type === "select" ? { modes, currentMode: modeOption(mode.currentValue) } : {}),
  }));
}

/**
 * The renderer's effort scale as an agent's thinking level. It has no "off"
 * for these agents, and none has "minimal", so that reads as their lowest.
 */
function thoughtValue(thinking: string, values: readonly string[]): string | undefined {
  if (thinking === "off") return undefined;
  const wanted = thinking === "minimal" ? "low" : thinking;
  return values.includes(wanted) ? wanted : undefined;
}

/** Setting `option` to `value`, when it offers that value and isn't on it already. */
function selectChange(option: SessionConfigOption | undefined, value: string | undefined): OptionChange[] {
  if (!option || option.type !== "select" || value === undefined || value === option.currentValue) return [];
  return choices(option).some((choice) => choice.value === value) ? [{ configId: option.id, value }] : [];
}

/** The options to set before a turn so it runs on what the person picked. */
export function changesFor(
  options: readonly SessionConfigOption[],
  wanted: { model: string; thinking?: string | undefined; mode?: string | undefined },
): OptionChange[] {
  const thought = byCategory(options, "thought_level");
  const thoughtTarget =
    wanted.thinking === undefined ? undefined : thoughtValue(wanted.thinking, thought ? choices(thought).map((c) => c.value) : []);
  return [
    ...selectChange(byCategory(options, "mode"), wanted.mode),
    ...selectChange(byCategory(options, "model"), wanted.model),
    ...selectChange(thought, thoughtTarget),
  ];
}
