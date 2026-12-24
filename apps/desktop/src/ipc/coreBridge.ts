/** oren core ↔ the renderer: its notifications out, `loop:call` in. */
import { ipcMain } from "electron";

/**
 * All the bridge needs of a core. The channel names stay loop's because the
 * renderer is loop's (`window.loop`, apps/web loop/transport.ts).
 */
export interface Core {
  /** `machineId`: another machine's oren answers (machines/). */
  call(method: string, params: unknown, machineId?: string): Promise<unknown>;
  on(event: "notification", listener: (message: { method: string; params: unknown }) => void): unknown;
}

export type Forward = (channel: string, payload: unknown) => void;

/** Sees every notification too, for what the shell itself acts on (system notifications). */
export type NotificationTap = (message: { method: string; params: unknown }) => void;

export function connectCore(core: Pick<Core, "on">, forward: Forward, tap?: NotificationTap): void {
  core.on("notification", (message) => {
    const event = rendererEvent(message);
    if (event) forward("loop:event", event);
    tap?.(message);
  });
}

/** What the renderer's `onEvent` listeners get. */
export interface RendererEvent {
  readonly sessionId: string;
  /** 0 for news that is no part of a transcript, so it never moves a resume point. */
  readonly seq: number;
  readonly part: unknown;
}

/**
 * A core notification as the renderer's one event stream carries it, or null
 * for one the renderer has no use for. Host-wide news (a session started, an
 * agent's row changed) rides along as a part of its own.
 */
export function rendererEvent({ method, params }: { method: string; params: unknown }): RendererEvent | null {
  const news = (type: string, data: unknown, sessionId = ""): RendererEvent => ({ sessionId, seq: 0, part: { type, data } });
  const { sessionId } = (params ?? {}) as { sessionId?: unknown };
  const thread = typeof sessionId === "string" ? sessionId : "";
  switch (method) {
    case "session.event":
      return params as RendererEvent;
    // Settings → Agents: a sign-in's prompts (under `agent:<id>`), and news that an agent's row changed.
    case "agents.event":
      return { ...(params as RendererEvent), seq: 0 };
    case "agents.changed":
      return news("agents", params);
    // A shortcut changed in one window: every window takes it up.
    case "keybindings.changed":
      return news("keybindings", params);
    // An agent made or changed an artifact: an open panel follows it.
    case "artifact.changed":
      return news("artifact", (params as { artifact: unknown }).artifact, thread);
    // A scheduled task or workflow changed: Settings and the Workflows page re-read.
    case "automation.changed":
      return news("automation", params);
    // An agent used a device: that thread's Device panel shows it.
    case "device.used":
      return news("device", { deviceId: (params as { deviceId: string }).deviceId }, thread);
    // oren's settings tool asks the window to change one of its settings.
    case "clientSettings.apply":
      return news("client-setting", params);
    // An API collection's files changed, or something in the API panel moved on.
    case "api.news":
      return news("api", params);
    // A machine came or went, or its pairing changed (machines/).
    case "machines.changed":
      return news("machines", params);
    // A session created, renamed, started or stopped: a sidebar refresh.
    case "session.status":
      return thread ? news("session-status", params, thread) : null;
    default:
      return null;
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
export function handleCalls(core: Pick<Core, "call">): void {
  ipcMain.handle("loop:call", async (_event, payload: { method: string; params: unknown; machineId?: string }) => {
    try {
      return { ok: true as const, value: await core.call(payload.method, payload.params, payload.machineId) };
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
    }
  });
}
