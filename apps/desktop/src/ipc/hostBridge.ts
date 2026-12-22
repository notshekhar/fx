/** The workspace host ↔ the renderer: its methods in, its notifications out. */
import { ipcMain } from "electron";

import type { HostClient } from "../hostClient.js";
import { HOST_CHANNELS, HOST_METHODS } from "../hostProtocol.js";
import type { Forward } from "./coreBridge.js";

/**
 * Forward the host's methods and events, then start it. The host returns
 * exactly what the renderer expects, envelopes included, so this stays a pipe:
 * the work that blocks a thread should not be on the thread running oren's core.
 *
 * `onReady` runs on every (re)start.
 */
export function connectHost(host: HostClient, forward: Forward, onReady: () => void): void {
  for (const method of HOST_METHODS) {
    ipcMain.handle(`loop:${method}`, (_event, params: unknown) => host.call(method, params));
  }

  // Terminal output, git-action progress and repository changes arrive on the
  // host's own schedule; main forwards them by the channel the host names.
  host.on("notify", ({ channel, payload }) => {
    if (channel !== HOST_CHANNELS.remoteTerminal) forward(channel, payload);
  });
  host.on("stderr", (line) => console.error(`[host] ${line}`));
  // The shells died with the host. Telling the renderer lets a pane show that
  // rather than sitting on a dead session waiting for bytes.
  host.on("lost", () => forward("loop:terminal.hostLost", {}));
  // A restarted host has no pipe — the old one went with the process that
  // held it — so it gets a fresh one as soon as it is up.
  host.on("ready", onReady);
  host.start();
}
