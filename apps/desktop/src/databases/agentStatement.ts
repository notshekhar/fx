/** One statement from an agent that may write, on a connection of its own. */
import { withDeadline } from "./deadline.js";
import type { DatabaseSession, OpenSession, StatementOutcome } from "./session.js";
import type { DatabaseConfig, QueryLimits } from "./types.js";

async function runAlone(session: DatabaseSession, statement: string, maxRows: number): Promise<StatementOutcome> {
  const outcomes = await session.run(statement, [], maxRows);
  // The connection closes after this, which would undo it without a word.
  if ((await session.transaction()) !== "none") {
    throw new Error("Nothing was kept: a transaction can't go on in another call. Each statement commits by itself.");
  }
  return outcomes.find(({ kind }) => kind === "rows") ?? outcomes[0] ?? { kind: "done", command: "", affected: null };
}

export async function runAgentStatement(
  open: OpenSession,
  config: DatabaseConfig,
  statement: string,
  { maxRows, timeoutMs }: QueryLimits,
): Promise<StatementOutcome> {
  const session = await open(config, { forAgent: true });
  try {
    // Cancelled, not only cut off: a server goes on with a statement nobody waits for.
    return await withDeadline(runAlone(session, statement, maxRows), timeoutMs, () => void session.cancel().catch(() => undefined));
  } finally {
    session.close();
  }
}
