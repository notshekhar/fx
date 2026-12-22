import { desktopBridge, isDesktopShell, loopMachines, preloadBridge } from "./desktopBridge";
import type { LoopFilesystemBridge } from "./filesystemBridge";
import { type ConnectionState, type LoopEvent, type LoopHost, LoopTransportError } from "./host";
import { createSocketHost, resolveSocketUrl } from "./socketHost";
import type { LoopPtyBridge } from "./terminalBridge";

/** Where `loop serve` is, for a page served by it. */
let sameOriginHost: ReturnType<typeof createSocketHost> | null = null;
function servingHost(): LoopHost {
  // No page, no page host: a native shell (the mobile app) has no
  // `location` to dial, and every host it talks to is one it was given.
  if (globalThis.location === undefined) return noHost;
  return (sameOriginHost ??= createSocketHost("primary", resolveSocketUrl));
}

/**
 * The default host of a shell that has none. Calls fail; subscriptions are
 * inert rather than throwing, because module-level code subscribes on load.
 */
const noHost: LoopHost = {
  id: "none",
  call: (method) => Promise.reject(new LoopTransportError(method, "this app has no default oren host")),
  onEvent: () => () => {},
  onConnectionChange: () => () => {},
  filesystem: () => null,
  pty: () => null,
  git: () => null,
  shell: () => null,
  sourceControl: () => null,
};

/**
 * The host this page belongs to: the desktop's own loop in Electron, the
 * `loop serve` that served the page in a browser.
 *
 * Decided per call, not once, because the preload bridge is what decides and
 * it can appear after this module loads (and tests install their own).
 */
export const defaultLoopHost: LoopHost = {
  id: "primary",
  async call<T>(method: string, params: Record<string, unknown> = {}, cwd?: string) {
    const bridge = desktopBridge();
    if (bridge) return (await bridge.call(method, params, cwd)) as T;
    return servingHost().call<T>(method, params, cwd);
  },
  onEvent(listener) {
    const bridge = desktopBridge();
    if (bridge) return bridge.onEvent(listener);
    return servingHost().onEvent(listener);
  },
  onConnectionChange(listener) {
    const bridge = desktopBridge();
    if (bridge) {
      // A preload that predates the status channel leaves this undefined; there
      // is nothing to report and nothing to recover from, as before.
      if (!bridge.onStatus) return () => {};
      return bridge.onStatus((running) => listener(running ? "open" : "closed"));
    }
    return servingHost().onConnectionChange(listener);
  },
  filesystem: () => (isDesktopShell() ? preloadBridge("fs") : servingHost().filesystem()),
  pty: () => (isDesktopShell() ? preloadBridge("pty") : servingHost().pty()),
  git: () => (isDesktopShell() ? preloadBridge("git") : servingHost().git()),
  shell: () => (isDesktopShell() ? preloadBridge("shell") : servingHost().shell()),
  sourceControl: () =>
    isDesktopShell() ? preloadBridge("sourceControl") : servingHost().sourceControl(),
};

/** One JSON-RPC call to the default host. See `LoopHost.call`. */
export async function loopCall<T = unknown>(
  method: string,
  params: Record<string, unknown> = {},
  cwd?: string,
): Promise<T> {
  return defaultLoopHost.call<T>(method, params, cwd);
}

/**
 * Every thread's `session.event` notifications, wherever it runs: the desktop
 * app sends a call that names a thread to its machine, so what comes back must
 * reach the same callers. Returns an unsubscribe.
 */
export function onLoopEvent(listener: (event: LoopEvent) => void): () => void {
  const stopLocal = defaultLoopHost.onEvent(listener);
  const stopMachines = loopMachines()?.onEvent((_machineId, event) => listener(event));
  return () => {
    stopLocal();
    stopMachines?.();
  };
}

/**
 * Connection state, for the shells that show a disconnected banner — and for
 * the thread view, which re-attaches on every `open`.
 *
 * The desktop shell used to return a no-op here, which quietly disabled that
 * recovery: loop tracks event subscribers per TRANSPORT, so when main restarts
 * a crashed core the attach that belonged to the old one is gone and nothing
 * asks again. The thread went permanently silent — turns ran to completion with
 * the transcript frozen, and only a reload brought it back. main already
 * announced the restart; nothing was listening.
 *
 * Reported as `open`/`closed` rather than the socket's fuller lifecycle
 * because that is all the shell knows, and `open` is the only state the
 * re-attach path acts on.
 */
export function onLoopConnectionChange(listener: (state: ConnectionState) => void): () => void {
  return defaultLoopHost.onConnectionChange(listener);
}

/**
 * The filesystem bridge: Electron's preload in the desktop shell, serve's
 * workspace over the socket in a browser. Null only for a desktop shell whose
 * preload predates the capability.
 *
 * Null rather than a stub is deliberate: a caller has to decide what "no
 * filesystem here" means for its feature, and a stub that answers with an
 * empty directory would make an unavailable capability look like an empty
 * project.
 */
export function loopFilesystem(): LoopFilesystemBridge | null {
  return defaultLoopHost.filesystem();
}

/** The PTY bridge. See loopFilesystem for where it comes from. */
export function loopPty(): LoopPtyBridge | null {
  return defaultLoopHost.pty();
}
