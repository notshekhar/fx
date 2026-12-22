/**
 * A thread's saved picks (oren core's `session.setChoices`): its model and the
 * composer options that go with it — effort, agent mode, fast mode. Core
 * keeps them per thread, so the composer reopens a thread the way it was
 * left, whether or not a message was sent since.
 */
import { toInstanceId } from "./ids.ts";
import type { LoopHost } from "../transport.ts";

export interface LoopThreadChoices {
  /** `agent/model`, e.g. `claude-code/opus`. */
  readonly model: string;
  readonly options: readonly { readonly id: string; readonly value: string | boolean }[];
}

/** The thread's `modelSelection` from its saved choices. */
export function selectionFromChoices(choices: LoopThreadChoices) {
  const slash = choices.model.indexOf("/");
  return {
    instanceId: toInstanceId(slash < 0 ? choices.model : choices.model.slice(0, slash)),
    model: choices.model,
    options: choices.options,
  };
}

export function saveThreadChoices(host: LoopHost, sessionId: string, choices: LoopThreadChoices): Promise<void> {
  return host
    .call("session.setChoices", { sessionId, model: choices.model, options: choices.options })
    .then(() => undefined);
}
