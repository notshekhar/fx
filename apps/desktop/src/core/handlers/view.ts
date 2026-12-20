/** Reading a thread: the transcript so far, and following it live. */
import { threadChoices } from "../choices.js";
import { requireString, type CoreDeps, type HandlerTable } from "./table.js";

export function viewHandlers(deps: CoreDeps): HandlerTable {
  const { store, live } = deps;
  return {
    "session.messages": (params) => {
      const id = requireString(params, "sessionId");
      const session = live.get(id);
      const row = store.sessions.get(id)!;
      const provider = row.lastProvider ?? row.provider;
      return {
        sessionId: id,
        info: { id, cwd: row.cwd, createdAt: row.createdAt, provider: row.provider, model: `${row.provider}/${row.model}` },
        provider,
        model: `${provider}/${row.lastModel ?? row.model}`,
        ...(row.name ? { name: row.name } : {}),
        ...(threadChoices(row) ? { choices: threadChoices(row) } : {}),
        ...(row.worktreePath ? { worktreePath: row.worktreePath, branch: row.branch } : {}),
        // Turn 0 is the folder before the first turn, not a turn of its own.
        checkpoints: store.checkpoints
          .list(id)
          .filter((checkpoint) => checkpoint.turnCount > 0)
          .map(({ turnCount, userMessageId, files, createdAt }) => ({ turnCount, userMessageId, files, createdAt })),
        messages: session.transcript.messages,
        todos: session.transcript.todos,
        ...(session.transcript.context ? { context: session.transcript.context } : {}),
        ...(session.transcript.queued ? { queued: session.transcript.queued } : {}),
        running: session.transcript.running,
        seq: session.seq,
      };
    },
    // Every window hears every session's events (there is one renderer, and
    // it filters by session), so attaching only reports where the stream is.
    "session.attach": (params) => {
      const session = live.get(requireString(params, "sessionId"));
      return { ok: true, seq: session.seq, running: session.transcript.running, resync: false };
    },
    "session.detach": () => ({ ok: true }),
  };
}
