/** fx core ↔ the renderer: its notifications out, `loop:call` in. */
import { ipcMain } from "electron";

/**
 * All the bridge needs of a core. The channel names stay loop's because the
 * renderer is loop's (`window.loop`, apps/web loop/transport.ts).
 */
export interface Core {
  call(method: string, params: unknown): Promise<unknown>;
  on(event: "notification", listener: (message: { method: string; params: unknown }) => void): unknown;
}

export type Forward = (channel: string, payload: unknown) => void;

/** Sees every notification too, for what the shell itself acts on (system notifications). */
export type NotificationTap = (message: { method: string; params: unknown }) => void;

export function connectCore(core: Core, forward: Forward, tap?: NotificationTap): void {
  core.on("notification", (message) => {
    forwardNotification(message, forward);
    tap?.(message);
  });
  handleCalls(core);
}

function forwardNotification(message: { method: string; params: unknown }, forward: Forward): void {
  if (message.method === "session.event") forward("loop:event", message.params);
  // Settings → Agents: a sign-in's prompts (under `agent:<id>`), and news
  // that an agent's row changed. seq 0: neither is part of a transcript.
  if (message.method === "agents.event") forward("loop:event", { ...(message.params as object), seq: 0 });
  if (message.method === "agents.changed") {
    forward("loop:event", { sessionId: "", seq: 0, part: { type: "agents", data: message.params } });
  }
  // An agent made or changed an artifact: an open panel follows it.
  if (message.method === "artifact.changed") {
    const { sessionId, artifact } = message.params as { sessionId: string; artifact: unknown };
    forward("loop:event", { sessionId, seq: 0, part: { type: "artifact", data: artifact } });
  }
  // A scheduled task or workflow changed: Settings and the Workflows page re-read.
  if (message.method === "automation.changed") {
    forward("loop:event", { sessionId: "", seq: 0, part: { type: "automation", data: message.params } });
  }
  // An agent used a device: that thread's Device panel shows it.
  if (message.method === "device.used") {
    const { sessionId, deviceId } = message.params as { sessionId: string; deviceId: string };
    forward("loop:event", { sessionId, seq: 0, part: { type: "device", data: { deviceId } } });
  }
  // fx's settings tool asks the window to change one of its settings.
  if (message.method === "clientSettings.apply") {
    forward("loop:event", { sessionId: "", seq: 0, part: { type: "client-setting", data: message.params } });
  }
  // Host-wide news — a session created, renamed, started or stopped — in the
  // shape loop's WebSocket transport gives it: a `session-status` part with
  // no seq, which the renderer turns back into a sidebar refresh.
  if (message.method === "session.status") {
    const status = message.params as { sessionId?: unknown } | undefined;
    if (typeof status?.sessionId !== "string") return;
    forward("loop:event", {
      sessionId: status.sessionId,
      seq: 0,
      part: { type: "session-status", data: status },
    });
  }
}

/**
 * Answers in an envelope rather than by throwing, and the preload unwraps it.
 *
 * An RPC error is an ordinary outcome here — "Unknown sessionId", "Method
 * not found", "a turn is already running" — and the renderer handles all of
 * them. A handler that REJECTS makes Electron print a full stack to the main
 * log every time, so a working app reads as a crashing one.
 */
function handleCalls(core: Core): void {
  ipcMain.handle("loop:call", async (_event, payload: { method: string; params: unknown }) => {
    try {
      return { ok: true as const, value: await core.call(payload.method, payload.params) };
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
    }
  });
}
