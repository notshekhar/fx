/**
 * What a subthread runs on: any agent oren has enabled, any of that agent's
 * models, effort levels and permission modes, and its fast mode. Unpicked,
 * it runs on the parent's agent, model and effort.
 *
 * What an agent offers is read from the options it last reported (kept in
 * settings by the turn runner); before it has reported any, a pick can't be
 * checked and goes through as asked.
 */
import type { SessionConfigOption } from "@agentclientprotocol/sdk";

import { enabledAgents } from "../agents/registry.js";
import type { SessionRow, Store } from "../store/index.js";
import { agentChoices, DEFAULT_MODEL, modeOption, modelId, settingsKey, splitModelId, type AgentChoice, type AgentChoices } from "./agentOptions.js";
import { threadChoices, type ThreadChoiceOption, type ThreadChoices } from "./choices.js";

/** The composer's option ids, as a thread's saved choices keep them. */
export const EFFORT_OPTION = "reasoningEffort";
const MODE_OPTION = "agent";
const FAST_OPTION = "fastMode";

export interface SubthreadPick {
  readonly agent?: string;
  readonly model?: string;
  readonly effort?: string;
  readonly mode?: string;
  readonly fast?: boolean;
}

export interface SubthreadChoice {
  /** `agent/model`. */
  readonly model: string;
  readonly effort?: string;
  /** A mode id as the agent names it (`plan`, `bypassPermissions`, Codex's `collab:plan`). */
  readonly mode?: string;
  readonly fast?: boolean;
}

/** One agent a subthread can run on, and everything a subthread of it can pick. */
export interface AgentOffer extends AgentChoices {
  readonly id: string;
  readonly name: string;
  /** False until the agent has opened a session: its lists are empty and any pick goes through as asked. */
  readonly known: boolean;
}

/** What a thread can start a subthread on: every enabled agent, and what it runs on itself. */
export interface SubthreadOptions {
  readonly agents: readonly AgentOffer[];
  readonly yours: SubthreadChoice & { readonly agent: string };
}

function agentOf(row: SessionRow): string {
  return row.lastProvider ?? row.provider;
}

/** The effort a thread's saved choices run at, if one was picked. */
export function effortOf(choices: ThreadChoices | undefined): string | undefined {
  const value = choices?.options.find((option) => option.id === EFFORT_OPTION)?.value;
  return typeof value === "string" ? value : undefined;
}

export function subthreadOptions(store: Store, parent: SessionRow): SubthreadOptions {
  const agent = agentOf(parent);
  const effort = effortOf(threadChoices(parent));
  const agents = enabledAgents(store.settings).map((spec): AgentOffer => {
    const reported = store.settings.get<SessionConfigOption[]>(settingsKey(spec.id));
    return { id: spec.id, name: spec.name, known: reported !== undefined, ...agentChoices(reported) };
  });
  return { agents, yours: { agent, model: modelId(agent, parent.lastModel ?? parent.model), ...(effort ? { effort } : {}) } };
}

const listed = (choices: readonly AgentChoice[]) => choices.map((choice) => choice.id).join(", ");

/** `opus` (with `agent`, or the parent's), `codex/gpt-5` or a bare agent id → the agent and its model. */
function agentAndModel(options: SubthreadOptions, pick: SubthreadPick): { agent: string; model: string | undefined } {
  const asked = pick.model;
  if (asked?.includes("/")) {
    const named = splitModelId(asked);
    if (pick.agent && pick.agent !== named.agentId) throw new Error(`model "${asked}" belongs to ${named.agentId}, not ${pick.agent}`);
    return { agent: named.agentId, model: named.model };
  }
  if (asked && !pick.agent && options.agents.some((agent) => agent.id === asked)) return { agent: asked, model: undefined };
  return { agent: pick.agent ?? options.yours.agent, model: asked };
}

function offerFor(options: SubthreadOptions, agent: string): AgentOffer {
  const offer = options.agents.find((candidate) => candidate.id === agent);
  if (!offer) throw new Error(`no enabled agent "${agent}"; thread_agents lists them: ${options.agents.map((a) => a.id).join(", ")}`);
  return offer;
}

/** A value the agent offers, or any value when it hasn't said what it offers. */
function checked(offer: AgentOffer, what: string, asked: string, offered: readonly AgentChoice[]): string {
  if (offered.length > 0 && !offered.some((choice) => choice.id === asked)) {
    throw new Error(`${offer.id} has no ${what} "${asked}"; it offers: ${listed(offered)}`);
  }
  return asked;
}

/** The model asked for on `offer`'s agent; unasked, the parent's own on its agent, else the agent's default. */
function modelFor(options: SubthreadOptions, offer: AgentOffer, asked: string | undefined): string {
  if (asked === undefined && offer.id === options.yours.agent) return options.yours.model;
  if (asked === undefined || asked === DEFAULT_MODEL) return modelId(offer.id, DEFAULT_MODEL);
  return modelId(offer.id, checked(offer, "model", asked, offer.models));
}

/** The model, effort, mode and fast mode a new subthread of `parent` runs on: what was asked, else the parent's own. */
export function subthreadChoice(store: Store, parent: SessionRow, pick: SubthreadPick): SubthreadChoice {
  const options = subthreadOptions(store, parent);
  const { agent, model } = agentAndModel(options, pick);
  const offer = offerFor(options, agent);
  const sameAgent = agent === options.yours.agent;
  if (pick.fast === true && offer.known && !offer.fast) throw new Error(`${agent} has no fast mode`);
  const effort = pick.effort ? checked(offer, "effort", pick.effort, offer.efforts) : sameAgent ? options.yours.effort : undefined;
  return {
    model: modelFor(options, offer, model),
    ...(effort ? { effort } : {}),
    ...(pick.mode ? { mode: checked(offer, "mode", pick.mode, offer.modes) } : {}),
    ...(pick.fast === undefined ? {} : { fast: pick.fast }),
  };
}

/** The choices a subthread keeps, so its composer opens on what it runs. */
export function choicesOf(choice: SubthreadChoice): ThreadChoices {
  const options: ThreadChoiceOption[] = [
    ...(choice.effort ? [{ id: EFFORT_OPTION, value: choice.effort }] : []),
    ...(choice.mode ? [{ id: MODE_OPTION, value: modeOption(choice.mode) }] : []),
    ...(choice.fast === undefined ? [] : [{ id: FAST_OPTION, value: choice.fast }]),
  ];
  return { model: choice.model, options };
}
