import { createWorkspaceBridges, type WorkspaceBridges } from "../workspaceBridges";
import type { LoopHost } from "./host";
import { LoopSocket } from "./socket";

/**
 * Where `loop serve` is. Same origin is the shipped case — the page is served
 * by loop itself. `?rpc=` / `VITE_LOOP_RPC_URL` exist so `vp dev` on :5733 can
 * drive a `loop serve` on :5667.
 */
export function resolveSocketUrl(): string {
  const params = new URLSearchParams(globalThis.location?.search ?? "");
  // Read defensively: this module also runs outside Vite (the mobile app).
  const env = (import.meta as { env?: { VITE_LOOP_RPC_URL?: string } }).env;
  const override = params.get("rpc") ?? env?.VITE_LOOP_RPC_URL;
  const token = params.get("token") ?? "";
  const base =
    override ??
    `${globalThis.location.protocol === "https:" ? "wss:" : "ws:"}//${globalThis.location.host}/ws`;
  if (!token) return base;
  return `${base}${base.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}`;
}

/**
 * A host reached over a WebSocket — `loop serve`'s `/ws?token=…`. The URL
 * carries the token; nothing is dialed until the first call or subscription.
 */
export function createSocketHost(
  id: string,
  url: string | (() => string),
  options: {
    /**
     * Redial on its own after a drop. Off for a URL that works once — a paired
     * host's `?wsTicket=` — whose owner must mint a new one instead (see
     * LoopHostResolver in runtime/rpc/session.ts).
     */
    reconnect?: boolean;
  } = {},
): LoopHost & {
  close(): void;
} {
  const socket = new LoopSocket(typeof url === "string" ? () => url : url, options);
  let workspace: WorkspaceBridges | null = null;
  // serve hosts the same workspace handler table as the desktop's utility
  // process, so every bridge exists. Built on first use.
  const bridges = (): WorkspaceBridges =>
    (workspace ??= createWorkspaceBridges(
      (name, params) => socket.call(`workspace.${name}`, params ?? {}),
      (channel, listener) => socket.onChannel(channel, listener),
    ));
  return {
    id,
    async call<T>(method: string, params: Record<string, unknown> = {}, cwd?: string) {
      // The server holds every cwd, so the folder rides along as a parameter
      // instead of picking a process.
      const withCwd = cwd === undefined ? params : { cwd, ...params };
      return (await socket.call(method, withCwd)) as T;
    },
    onEvent(listener) {
      socket.connect();
      return socket.onEvent(listener);
    },
    onConnectionChange: (listener) => socket.onStateChange(listener),
    filesystem: () => bridges().fs,
    pty: () => bridges().pty,
    git: () => bridges().git,
    shell: () => bridges().shell,
    sourceControl: () => bridges().sourceControl,
    close: () => socket.close(),
  };
}
