/** Reading a thread: the transcript so far, and following it live. */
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
        messages: session.transcript.messages,
        todos: session.transcript.todos,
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
