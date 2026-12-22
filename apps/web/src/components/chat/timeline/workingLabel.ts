import type { TimelineEntry } from "../../../session-logic";

/**
 * What the turn is doing, in the terminal's own words.
 *
 * The TUI's status line names the activity — `Running write…`, `Generating` —
 * rather than only asserting that something is happening, and that difference
 * is the whole value of the row: "Working for 14s" with nothing above it is
 * indistinguishable from a hang. Read from the last entry rather than from
 * turn state because that is what the reader's eye is already on.
 */
export function deriveWorkingLabel(entries: ReadonlyArray<TimelineEntry>): string | undefined {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (!entry || entry.kind !== "work") continue;
    const tool = (entry.entry as { loop?: { tool?: { name?: unknown; isPartial?: unknown } } }).loop
      ?.tool;
    if (!tool || typeof tool.name !== "string") return undefined;
    // Only a call still in flight names itself. A settled one means the model
    // has the result back and is composing whatever comes next.
    return tool.isPartial === true ? `Running ${tool.name}` : "Generating";
  }
  return undefined;
}
