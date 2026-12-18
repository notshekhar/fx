/**
 * The model and effort a subthread runs on. A subthread stays on its
 * parent's agent — the agent is what the parent knows how to brief — but may
 * run any of that agent's models at any of its effort levels.
 *
 * What the agent offers is read from the options it last reported (kept in
 * settings by the turn runner); before it has reported any, a pick can't be
 * checked and goes through as asked.
 */
import type { SessionConfigOption } from "@agentclientprotocol/sdk";

import type { SessionRow, Store } from "../store/index.js";
import { agentChoices, DEFAULT_MODEL, modelId, settingsKey, splitModelId, type AgentChoice } from "./agentOptions.js";
import { threadChoices, type ThreadChoices } from "./choices.js";

/** The composer's option id for effort — what becomes a turn's `thinking`. */
export const EFFORT_OPTION = "reasoningEffort";

export interface SubthreadPick {
  readonly model?: string;
  readonly effort?: string;
}

export interface SubthreadChoice {
  /** `agent/model`. */
  readonly model: string;
  readonly effort?: string;
}

/** What a thread can start a subthread on: its own agent's models and efforts, and its own picks. */
export interface SubthreadOptions {
  readonly agent: string;
  readonly models: readonly AgentChoice[];
  readonly efforts: readonly AgentChoice[];
  readonly yours: SubthreadChoice;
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
  const offered = agentChoices(store.settings.get<SessionConfigOption[]>(settingsKey(agent)));
  const effort = effortOf(threadChoices(parent));
  return {
    agent,
    ...offered,
    yours: { model: modelId(agent, parent.lastModel ?? parent.model), ...(effort ? { effort } : {}) },
  };
}

const listed = (choices: readonly AgentChoice[]) => choices.map((choice) => choice.id).join(", ");

/** `opus`, `claude-code/opus` or `claude-code` → that agent's model; another agent's is refused. */
function modelFor(options: SubthreadOptions, asked: string | undefined): string {
  if (!asked) return options.yours.model;
  const named = asked.includes("/")
    ? splitModelId(asked)
    : { agentId: options.agent, model: asked === options.agent ? DEFAULT_MODEL : asked };
  if (named.agentId !== options.agent) {
    throw new Error(`a subthread runs on your own agent (${options.agent}); pick one of its models${options.models.length ? `: ${listed(options.models)}` : ""}`);
  }
  const known = options.models.length === 0 || named.model === DEFAULT_MODEL || options.models.some((model) => model.id === named.model);
  if (!known) throw new Error(`${options.agent} has no model "${named.model}"; it offers: ${listed(options.models)}`);
  return modelId(options.agent, named.model);
}

function effortFor(options: SubthreadOptions, asked: string | undefined): string | undefined {
  if (!asked) return options.yours.effort;
  if (options.efforts.length > 0 && !options.efforts.some((effort) => effort.id === asked)) {
    throw new Error(`${options.agent} has no effort "${asked}"; it offers: ${listed(options.efforts)}`);
  }
  return asked;
}

/** The model and effort a new subthread of `parent` runs on: what was asked, else the parent's own. */
export function subthreadChoice(store: Store, parent: SessionRow, pick: SubthreadPick): SubthreadChoice {
  const options = subthreadOptions(store, parent);
  const effort = effortFor(options, pick.effort);
  return { model: modelFor(options, pick.model), ...(effort ? { effort } : {}) };
}

/** The choices a subthread keeps, so its composer opens on the model and effort it runs. */
export function choicesOf(choice: SubthreadChoice): ThreadChoices {
  return { model: choice.model, options: choice.effort ? [{ id: EFFORT_OPTION, value: choice.effort }] : [] };
}
