/**
 * The workspace host: git and the filesystem, in their own process.
 *
 * Entry point for an Electron `utilityProcess`. The reason it exists is
 * measured rather than aesthetic: `uv_spawn` blocks the thread that calls it,
 * and every capability here spawns — a diff fanning out across a workspace,
 * `gh`, a login shell. In the main process those blocked the thread talking
 * to the agents; here they block only this process, whose job is to be
 * blocked.
 */
import { createHostHandlers } from "./workspace/index.js";
import type { FromHost, ToHost } from "./hostProtocol.js";

/**
 * `parentPort` is present only under `utilityProcess.fork`. Typed locally:
 * `electron`'s types describe the main process, and this file is bundled for
 * Node. A missing port means someone ran this directly, which is worth
 * failing loudly over.
 */
interface ParentPort {
  on(event: "message", listener: (message: { data: ToHost }) => void): void;
  postMessage(message: FromHost): void;
}

const parentPort = (process as unknown as { parentPort?: ParentPort }).parentPort;
if (!parentPort) {
  throw new Error("the workspace host must be started with utilityProcess.fork");
}
const port = parentPort;

const { handlers, gitWatchers } = createHostHandlers({
  notify: (channel, payload) => port.postMessage({ kind: "notify", channel, payload }),
});

port.on("message", ({ data }) => {
  const handler = handlers[data.method];
  if (!handler) {
    port.postMessage({
      kind: "response",
      id: data.id,
      ok: false,
      error: `the workspace host has no method ${data.method}`,
    });
    return;
  }
  // Awaited inside a promise so a handler that throws synchronously becomes a
  // failed response rather than an unhandled rejection that takes the host down.
  void (async () => {
    try {
      const value = await handler((data.params ?? {}) as Record<string, unknown>);
      port.postMessage({ kind: "response", id: data.id, ok: true, value });
    } catch (error) {
      port.postMessage({
        kind: "response",
        id: data.id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  })();
});

process.on("exit", () => gitWatchers.closeAll());
