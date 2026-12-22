import { loopHandoffOf, loopTerminalOf } from "../../loop/loopEntry";
import type { MessagesTimelineRow } from "./rowTypes";

const isUserRow = (row: MessagesTimelineRow) =>
  row.kind === "message" && row.message.role === "user";

/**
 * A row that is no part of the agent's reply — a context handoff's divider, a
 * command the person ran in a terminal — so the agent's mark goes on the
 * reply's first row after it.
 */
const isAsideRow = (row: MessagesTimelineRow) =>
  row.kind === "work" &&
  row.groupedEntries.length > 0 &&
  row.groupedEntries.every((entry) => loopHandoffOf(entry) !== null || loopTerminalOf(entry) !== null);

/**
 * Stamps each row's gutter mark. The rows are freshly built, so this writes
 * them in place; `isRowUnchanged` compares the mark, so a row whose mark
 * moves (a reply's first row arriving) is redrawn.
 */
export function markGutters(rows: MessagesTimelineRow[]): void {
  let replyStarted = false;
  rows.forEach((row, index) => {
    if (isUserRow(row)) {
      row.mark = "avatar";
      replyStarted = false;
    } else if (!replyStarted && row.kind !== "turn-fold" && !isAsideRow(row)) {
      row.mark = "agent";
      // The reply's agent, from its first message that names one: the mark
      // often sits on a tool group, which carries no agent of its own.
      const agent = replyAgentFrom(rows, index);
      if (agent) row.markAgent = agent;
      replyStarted = true;
    }
  });
}

function replyAgentFrom(rows: readonly MessagesTimelineRow[], start: number): string | undefined {
  for (let index = start; index < rows.length; index++) {
    const row = rows[index]!;
    if (isUserRow(row)) return undefined;
    if (row.kind === "message" && row.message.agent) return row.message.agent;
  }
  return undefined;
}
