import type { LoopFilesystemBridge } from "./filesystemBridge";
import type { LoopGitBridge } from "./gitBridge";
import type { LoopShellBridge } from "./shellBridge";
import type { LoopSourceControlBridge } from "./sourceControlBridge";
import type { LoopPtyBridge } from "./terminalBridge";

export interface LoopEvent {
  readonly sessionId: string;
  readonly seq: number;
  readonly part: unknown;
}

export class LoopTransportError extends Error {
  readonly method: string;
  constructor(method: string, message: string) {
    super(`${method}: ${message}`);
    this.name = "LoopTransportError";
    this.method = method;
  }
}

export type ConnectionState = "connecting" | "open" | "closed";

/**
 * One loop host: a machine running `loop serve` (or, in the desktop shell, the
 * app's own `loop rpc` children).
 *
 * The handlers act on a host rather than on "the" connection so one app can
 * hold several at once — the mobile app's host list, or a browser tab with a
 * second machine added. Everything below this interface is per host: its
 * socket, its event stream, its workspace (files, terminals, git live on the
 * host's disk, not the client's).
 */
export interface LoopHost {
  /** Stable for the host's life; keys per-host state held outside it. */
  readonly id: string;
  /**
   * One loop JSON-RPC call. `cwd` identifies the project: over a socket it is
   * a parameter the server applies; in Electron it selects which `loop rpc`
   * process answers.
   */
  call<T = unknown>(method: string, params?: Record<string, unknown>, cwd?: string): Promise<T>;
  /** loop's `session.event` notifications. Returns an unsubscribe. */
  onEvent(listener: (event: LoopEvent) => void): () => void;
  /** See `onLoopConnectionChange`. */
  onConnectionChange(listener: (state: ConnectionState) => void): () => void;
  filesystem(): LoopFilesystemBridge | null;
  pty(): LoopPtyBridge | null;
  git(): LoopGitBridge | null;
  shell(): LoopShellBridge | null;
  sourceControl(): LoopSourceControlBridge | null;
}
