/**
 * What the person picked for a thread — its model and the composer's options
 * (effort, agent mode, fast mode) — kept by oren core so every window and every
 * restart opens the thread the way it was left, before or after a message.
 */
import type { SessionRow, Sessions } from "../store/sessions.js";

export interface ThreadChoiceOption {
  readonly id: string;
  readonly value: string | boolean;
}

export interface ThreadChoices {
  /** `agent/model`, as the picker names it (`claude-code/opus`). */
  readonly model: string;
  readonly options: readonly ThreadChoiceOption[];
}

/** The thread's saved picks, from its `sessions.choices` column. */
export function threadChoices(row: SessionRow | undefined): ThreadChoices | undefined {
  const stored = row?.choices;
  return stored && typeof stored === "object" && typeof (stored as ThreadChoices).model === "string"
    ? (stored as ThreadChoices)
    : undefined;
}

/** The choices from an RPC's params, or undefined when they don't make sense. */
export function parseChoices(params: Record<string, unknown>): ThreadChoices | undefined {
  const model = params["model"];
  if (typeof model !== "string" || !model.includes("/")) return undefined;
  const raw = Array.isArray(params["options"]) ? params["options"] : [];
  const options = raw.flatMap((entry): ThreadChoiceOption[] => {
    if (typeof entry !== "object" || entry === null) return [];
    const { id, value } = entry as { id?: unknown; value?: unknown };
    return typeof id === "string" && (typeof value === "string" || typeof value === "boolean") ? [{ id, value }] : [];
  });
  return { model, options };
}

export function saveThreadChoices(sessions: Sessions, sessionId: string, choices: ThreadChoices): void {
  sessions.setChoices(sessionId, choices);
}
