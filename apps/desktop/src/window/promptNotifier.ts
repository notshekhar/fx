/**
 * A system notification when an agent stops to ask something — a permission,
 * a question, a sign-in — and when a turn finishes. Clicking it brings the
 * window forward on that thread.
 *
 * Shown whether oren is in front, behind or minimised: the person may be on
 * another thread, or looking away from the screen.
 */
import { agentName } from "../agents/registry.js";
import type { ShowNotification, ShownNotification } from "./systemNotification.js";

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
  /** Puts a notification on screen (systemNotification.ts). */
  readonly notify: ShowNotification;
  /** Bring the window forward and open the thread. */
  readonly open: (sessionId: string) => void;
}

/** Notifications still on screen, by prompt id, so a settled prompt takes its own away. */
const shown = new Map<string, ShownNotification>();

export function notifyPrompt(part: PromptPart, deps: PromptNotifierDeps): void {
  const { prompt, sessionId } = part;
  const agent = agentName(prompt.agentId) ?? "The agent";
  const title =
    prompt.kind === "permission"
      ? `${agent} is asking for permission`
      : prompt.kind === "url"
        ? `${agent} needs you to sign in`
        : `${agent} has a question`;
  const body = (prompt.kind === "permission" ? prompt.title : prompt.message) ?? "";
  const notification = deps.notify({
    title,
    body: body.slice(0, 200),
    onClick: () => deps.open(sessionId),
    onClose: () => shown.delete(prompt.id),
  });
  if (notification) shown.set(prompt.id, notification);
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
  const agentId = row?.lastProvider ?? row?.provider;
  const agent = agentName(agentId) ?? "The agent";
  const thread = (row?.name ?? row?.firstUserMessage ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  deps.notify({
    title: thread || (failed ? `${agent} stopped` : `${agent} finished`),
    body: failed ? `${agent} stopped with an error` : `${agent} finished`,
    onClick: () => deps.open(sessionId),
  });
}
