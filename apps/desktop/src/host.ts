/**
 * The workspace host: git, terminals and the filesystem, in their own process.
 *
 * Entry point for an Electron `utilityProcess` — a real Node process, which is
 * what makes it the right home for node-pty (a native addon a worker thread
 * cannot be trusted with). The reason it exists is measured rather than
 * aesthetic: `uv_spawn` blocks the thread that calls it, and every capability
 * here spawns — a diff fanning out across a workspace, `gh`, a login shell. In
 * the main process those blocked the thread talking to the agents; here they
 * block only this process, whose job is to be blocked.
 */
import * as pty from "node-pty";

import { userShellPath } from "./agents/environment.js";
import {
  createHostHandlers,
  electronNodeRuntime,
  HOST_CHANNELS,
  type PtyProcess,
  type PtySpawner,
} from "./workspace/index.js";
import type { FromHost, HostRequest, ToHost } from "./hostProtocol.js";

// Opened from the Dock, oren inherits launchd's bare PATH (/usr/bin:/bin:…), so
// every `gh` and homebrew `git` this host runs was "not installed": no pull
// requests, and every clone provider showed "Setup Required". Read it here
// rather than in main, where the login shell would stall the agent thread.
const shellPath = userShellPath();
if (shellPath) process.env["PATH"] = shellPath;

/** The renderer end of the direct terminal pipe, once main has handed it over. */
interface DirectPort {
  postMessage(message: unknown): void;
  start(): void;
  close(): void;
}

/**
 * `parentPort` is present only under `utilityProcess.fork`. Typed locally:
 * `electron`'s types describe the main process, and this file is bundled for
 * Node. A missing port means someone ran this directly, which is worth
 * failing loudly over.
 */
interface ParentPort {
  on(event: "message", listener: (message: { data: ToHost; ports: DirectPort[] }) => void): void;
  postMessage(message: FromHost): void;
}

const parentPort = (process as unknown as { parentPort?: ParentPort }).parentPort;
if (!parentPort) {
  throw new Error("the workspace host must be started with utilityProcess.fork");
}
const port = parentPort;

/**
 * The direct pipe to the renderer, when there is one.
 *
 * Terminal output goes down this and nothing else does, so main is out of the
 * hot path without any other channel changing. Strictly either/or per event —
 * never both — so the two roads cannot deliver the same bytes twice.
 *
 * Null until main hands one over, in which case output falls back to the
 * notification road. Main wires this up on every window load, before the
 * renderer can ask for a terminal, so in practice nothing waits on it.
 */
let directPort: DirectPort | null = null;

/** Whether another machine has terminals open here (hostProtocol.ts, HostRemoteTerminals). */
let remoteTerminals = false;

/** node-pty: this process runs under Electron's Node, where its callbacks fire. */
const spawnPty: PtySpawner = (input) =>
  pty.spawn(input.shell, [...input.args], {
    name: "xterm-256color",
    cols: input.cols,
    rows: input.rows,
    cwd: input.cwd,
    env: input.env,
  }) as unknown as PtyProcess;

const { handlers, terminals, gitWatchers, sandbox } = createHostHandlers({
  spawnPty,
  sandboxRuntime: electronNodeRuntime(process.execPath, process.env),
  notify: (channel, payload) => {
    if (channel === HOST_CHANNELS.terminal && remoteTerminals) {
      port.postMessage({ kind: "notify", channel: HOST_CHANNELS.remoteTerminal, payload });
    }
    if (channel === HOST_CHANNELS.terminal && directPort) {
      directPort.postMessage(payload);
      return;
    }
    port.postMessage({ kind: "notify", channel, payload });
  },
});

/**
 * A new pipe replaces the old one: the previous renderer is gone and its end
 * is dead, so holding it open would leak a port per reload.
 */
function adoptDirectPort(next: DirectPort | null): void {
  directPort?.close();
  next?.start();
  directPort = next;
}

function answer(data: HostRequest): void {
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
  // failed response rather than an unhandled rejection that takes the host down
  // and every terminal with it.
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
}

port.on("message", ({ data, ports }) => {
  if (data.kind === "port") adoptDirectPort(ports[0] ?? null);
  else if (data.kind === "remoteTerminals") remoteTerminals = data.on;
  else answer(data);
});

// A host that is going away should not leave orphaned shells behind holding
// the user's project directories open.
process.on("exit", () => {
  terminals.closeAll();
  gitWatchers.closeAll();
  sandbox.killAll();
});
