/** Sending a tab's request, and what came back. */
import type { RequestDraft, SendResult } from "@oren/api-client";

import { errorText } from "~/lib/errorText";

import { onApiNews, sendApi } from "./client";
import { frameOfEvent, type LiveFrame } from "./live";
import { perTab } from "./perTab";

export interface Send {
  readonly runId: string;
  readonly sending: boolean;
  readonly startedAt: number;
  readonly result: SendResult | null;
  /** Server-sent events, as they arrive. */
  readonly events: readonly LiveFrame[];
  /** The answer is an event stream, which may have sent nothing yet. */
  readonly streaming: boolean;
  /** It never went out. */
  readonly error: string | null;
}

/** Older events of a stream that never ends are dropped past this many. */
const MAX_EVENTS = 5000;

export const sends = perTab<Send>();

onApiNews("stream", ({ runId, events }) => {
  const tabId = Object.entries(sends.all()).find(([, send]) => send.runId === runId)?.[0];
  if (tabId) sends.change(tabId, (send) => ({ ...send, streaming: true, events: [...send.events, ...events.map(frameOfEvent)].slice(-MAX_EVENTS) }));
});

/** Sends what `call` sends as the tab's; one still on its way is cancelled first. */
export async function sendInTab(tabId: string, call: (runId: string) => Promise<SendResult>): Promise<void> {
  cancelSend(tabId);
  const runId = crypto.randomUUID();
  sends.set(tabId, { runId, sending: true, startedAt: Date.now(), result: null, events: [], streaming: false, error: null });
  const finish = (end: Partial<Send>) => sends.change(tabId, (send) => (send.runId === runId ? { ...send, sending: false, ...end } : send));
  try {
    finish({ result: await call(runId) });
  } catch (cause) {
    finish({ error: errorText(cause) });
  }
}

export function sendRequest(tabId: string, root: string, path: string, draft: RequestDraft): Promise<void> {
  return sendInTab(tabId, (runId) => sendApi.send({ root, path, draft }, runId));
}

export function clearEvents(tabId: string): void {
  sends.change(tabId, (send) => ({ ...send, events: [] }));
}

export function cancelSend(tabId: string): void {
  const send = sends.get(tabId);
  if (send?.sending) void sendApi.cancel(send.runId);
}
