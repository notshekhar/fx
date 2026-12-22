/**
 * Telling the person that a thread needs them (an agent asked something) or
 * is done: a system notification every time, where the OS shows one, and the
 * Dock bounce + badge (attention.ts) while oren is in the background.
 *
 * Reads core's notifications as they go to the window, so it needs nothing
 * from core but the thread's name for a finished turn.
 */
import type { NotificationTap } from "../ipc/coreBridge.js";
import { Attention } from "./attention.js";
import {
  type DoneRow,
  type PromptNotifierDeps,
  dismissPromptNotification,
  notifyDone,
  notifyPrompt,
} from "./promptNotifier.js";

type PromptData = Parameters<typeof notifyPrompt>[0]["prompt"];

interface SessionEvent {
  readonly sessionId: string;
  readonly part: { readonly type?: string; readonly data?: unknown };
}

interface SessionStatus {
  readonly sessionId: string;
  readonly change?: string;
  readonly running?: boolean;
  readonly outcome?: string;
}

export interface BackgroundAlertsDeps extends PromptNotifierDeps {
  /** In front, the Dock has nothing to add: no bounce, no badge. */
  readonly isFocused: () => boolean;
  readonly window: ConstructorParameters<typeof Attention>[0]["window"];
  /** The thread's row, for a finished turn's title. */
  readonly sessionRow: (sessionId: string) => Promise<DoneRow | null>;
}

export function backgroundAlerts(deps: BackgroundAlertsDeps): NotificationTap {
  const attention = new Attention(deps);
  return ({ method, params }) => {
    if (method === "session.event") onEvent(params as SessionEvent, deps, attention);
    if (method === "session.status") onStatus(params as SessionStatus, deps, attention);
  };
}

function onEvent({ sessionId, part }: SessionEvent, deps: BackgroundAlertsDeps, attention: Attention): void {
  // A sign-in's prompts show in Settings → Agents, not in a thread.
  if (part.type === "prompt" && !sessionId.startsWith("agent:")) {
    notifyPrompt({ sessionId, prompt: part.data as PromptData }, deps);
    attention.ask(sessionId, "question");
  }
  if (part.type === "prompt-settled") dismissPromptNotification(String((part.data as { id?: unknown })?.id ?? ""));
}

/** A turn that ended on its own — not one the person stopped — is worth telling them about. */
function onStatus(status: SessionStatus, deps: BackgroundAlertsDeps, attention: Attention): void {
  const finished = status.change === "running" && status.running === false;
  if (!finished || !status.outcome || status.outcome === "cancelled") return;
  attention.ask(status.sessionId, "finished");
  void deps
    .sessionRow(status.sessionId)
    .then((row) => notifyDone(status.sessionId, row, status.outcome === "error", deps))
    .catch(() => undefined);
}
