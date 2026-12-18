/**
 * A system notification when an agent stops to ask something while fx is in
 * the background: a permission, a question, a sign-in. Clicking it brings
 * the window forward on that thread. And when a turn finishes, the same.
 *
 * In front, the thread itself shows the prompt and the sidebar marks it, so
 * nothing pops up over what the person is already looking at.
 */
import { Notification } from "electron";

import { AGENTS } from "../agents/registry.js";

interface PromptPart {
  readonly sessionId: string;
  readonly prompt: {
    readonly id: string;
    readonly kind: "permission" | "form" | "url";
    readonly agentId?: string;
    readonly title?: string;
    readonly message?: string;
  };
}

export interface PromptNotifierDeps {
  readonly isFocused: () => boolean;
  /** Bring the window forward and open the thread. */
  readonly open: (sessionId: string) => void;
}

/** Notifications still on screen, by prompt id, so a settled prompt takes its own away. */
const shown = new Map<string, Notification>();

export function notifyPrompt(part: PromptPart, deps: PromptNotifierDeps): void {
  if (deps.isFocused() || !Notification.isSupported()) return;
  const { prompt, sessionId } = part;
  const agent = AGENTS.find((spec) => spec.id === prompt.agentId)?.name ?? "The agent";
  const title =
    prompt.kind === "permission"
      ? `${agent} is asking for permission`
      : prompt.kind === "url"
        ? `${agent} needs you to sign in`
        : `${agent} has a question`;
  const body = (prompt.kind === "permission" ? prompt.title : prompt.message) ?? "";
  const notification = new Notification({ title, body: body.slice(0, 200) });
  notification.on("click", () => deps.open(sessionId));
  notification.on("close", () => shown.delete(prompt.id));
  shown.set(prompt.id, notification);
  notification.show();
}

export function dismissPromptNotification(promptId: string): void {
  shown.get(promptId)?.close();
  shown.delete(promptId);
}

/** The thread, as `session.get` answers. */
export interface DoneRow {
  readonly name?: string;
  readonly firstUserMessage?: string;
  readonly lastProvider?: string;
  readonly provider?: string;
}

export function notifyDone(sessionId: string, row: DoneRow | null, failed: boolean, deps: PromptNotifierDeps): void {
  if (deps.isFocused() || !Notification.isSupported()) return;
  const agentId = row?.lastProvider ?? row?.provider;
  const agent = AGENTS.find((spec) => spec.id === agentId)?.name ?? "The agent";
  const thread = (row?.name ?? row?.firstUserMessage ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const notification = new Notification({
    title: thread || (failed ? `${agent} stopped` : `${agent} finished`),
    body: failed ? `${agent} stopped with an error` : `${agent} finished`,
  });
  notification.on("click", () => deps.open(sessionId));
  notification.show();
}
