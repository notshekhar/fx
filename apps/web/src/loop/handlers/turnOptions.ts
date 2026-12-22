import { MAX_BINDINGS } from "./threadBindings.ts";

/**
 * The per-turn options a thread last ran with (thinking level, agent).
 *
 * loop does not persist these — `session.send` takes `thinking` and `agent`
 * per turn and stores neither, so `session.list`/`session.history` cannot
 * report them back. Without this memory the thread's `modelSelection` comes
 * back with NO options once the first turn creates it, and the composer, which
 * reads the thread's selection in preference to the draft's, drops the effort
 * the user had chosen. Symptom: the first message of a session silently resets
 * thinking, and only a second, explicit pick sticks.
 *
 * Same storage discipline as `bindings` — persisted so a restart does not
 * reset every open thread's effort back to the default.
 */
const TURN_OPTIONS_STORAGE_KEY = "loop:thread-turn-options";
export type TurnOption = { readonly id: string; readonly value: string };

function loadTurnOptions(): Map<string, TurnOption[]> {
  try {
    const raw = globalThis.localStorage?.getItem(TURN_OPTIONS_STORAGE_KEY);
    if (!raw) return new Map();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Map();
    return new Map(
      parsed.filter(
        (entry): entry is [string, TurnOption[]] =>
          Array.isArray(entry) &&
          entry.length === 2 &&
          typeof entry[0] === "string" &&
          Array.isArray(entry[1]),
      ),
    );
  } catch {
    return new Map();
  }
}

const turnOptions = loadTurnOptions();

export function rememberTurnOptions(threadId: string, options: readonly TurnOption[] | undefined): void {
  // An empty selection means "use loop's own defaults" — recording it would
  // pin the thread to whatever the defaults were at that moment.
  if (!options || options.length === 0) return;
  turnOptions.set(threadId, [...options]);
  try {
    while (turnOptions.size > MAX_BINDINGS) {
      const oldest = turnOptions.keys().next();
      if (oldest.done) break;
      turnOptions.delete(oldest.value);
    }
    globalThis.localStorage?.setItem(TURN_OPTIONS_STORAGE_KEY, JSON.stringify([...turnOptions]));
  } catch {
    // Storage full or unavailable: the memory still works this run.
  }
}

/** What a thread's `modelSelection.options` should report. */
export function turnOptionsFor(threadId: string): readonly TurnOption[] {
  return turnOptions.get(threadId) ?? [];
}
