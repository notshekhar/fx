/**
 * The wire between the main process and the workspace host.
 *
 * Requests and responses are the obvious pair; notifications exist because
 * some of what the host produces is not an answer to anything — a PTY's
 * output, a pre-commit hook's log, a repository changing — and arrives
 * whenever it arrives. A port assignment hands the host a direct pipe to the
 * renderer for terminal output.
 *
 * Deliberately structural rather than a class hierarchy: this crosses a
 * process boundary as plain JSON, so anything that cannot survive
 * `structuredClone` cannot be in it.
 */

/** main → host: run this and reply. */
export interface HostRequest {
  readonly kind: "request";
  readonly id: number;
  readonly method: string;
  readonly params: unknown;
}

/** host → main: the answer, with failure as a value rather than a throw. */
export interface HostResponse {
  readonly kind: "response";
  readonly id: number;
  readonly ok: boolean;
  readonly value?: unknown;
  readonly error?: string;
}

/**
 * host → main: something that happened, addressed to a renderer channel.
 *
 * The channel is carried rather than inferred so main stays a pipe — it
 * forwards whatever arrives without a case per event type.
 */
export interface HostNotification {
  readonly kind: "notify";
  readonly channel: string;
  readonly payload: unknown;
}

/**
 * main → host: here is a pipe straight to the renderer.
 *
 * Carries no data of its own — the payload is the transferred MessagePort
 * beside it. Terminal output is the highest-volume thing the host produces and
 * the only thing whose every byte was crossing main purely to be handed on; a
 * direct port takes main out of that path entirely. Everything else stays on
 * the notification road, where main's involvement costs nothing.
 *
 * Re-sent whenever either end is replaced — a renderer reload invalidates the
 * far side, a host restart invalidates the near one.
 */
export interface HostPortAssignment {
  readonly kind: "port";
}

/**
 * main → host: whether another machine is watching terminals. Their output
 * then also goes out as a notification, since the direct pipe skips main.
 */
export interface HostRemoteTerminals {
  readonly kind: "remoteTerminals";
  readonly on: boolean;
}

export type ToHost = HostRequest | HostPortAssignment | HostRemoteTerminals;
export type FromHost = HostResponse | HostNotification;

/**
 * Everything the workspace host answers for the renderer: the filesystem,
 * git, GitHub, editors and PTYs. The IPC channel is `loop:` plus the method,
 * and another machine's oren calls the same ones over its socket — so adding a
 * capability means adding it to `workspace/` and listing it here.
 */
export const HOST_METHODS = [
  "fs.list",
  "fs.read",
  "fs.write",
  "fs.readAsset",
  "fs.browse",
  "fs.createDirectory",
  "fs.searchContents",
  "fs.projectConfig",
  "git.discover",
  "git.stage",
  "git.unstage",
  "git.discard",
  "git.stageContent",
  "git.conflictStages",
  "git.fileAtRevision",
  "git.refs",
  "git.status",
  "git.watch",
  "git.unwatch",
  "git.init",
  "git.diffPreview",
  "git.runStackedAction",
  "sc.lookup",
  "pr.list",
  "pr.detail",
  "pr.diff",
  "pr.conversation",
  "pr.action",
  "gh.loginStart",
  "gh.loginStatus",
  "gh.loginCancel",
  "gh.loginToken",
  "sc.clone",
  "sc.publish",
  "shell.which",
  "shell.launch",
  "pty.open",
  "pty.restart",
  "pty.snapshot",
  "pty.list",
  "pty.write",
  "pty.resize",
  "pty.clear",
  "pty.close",
  "sandbox.run",
  "sandbox.kill",
] as const;

/** The channel main uses to hand the renderer its end of that pipe. */
export const TERMINAL_PORT_CHANNEL = "loop:terminalPort";

// From the channels module itself, not the workspace index: the preload
// imports this file, and the index would drag every git and shell module (and
// their `node:child_process` requires) into the renderer's preload bundle.
export { HOST_CHANNELS } from "./workspace/channels.js";
