import type { EventHandlers } from "./eventHandlers.ts";
import { touch, turns } from "./turnStore.ts";
import type { LiveApproval, LiveAsk } from "./types.ts";

/** What the agent is waiting on the person for. */
export const promptEvents: EventHandlers = {
  ask: (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as LiveAsk | undefined;
      if (!record?.askId || !Array.isArray(record.questions)) return;
      turn.ask = record;
    });
  },
  approval: (sessionId, data) => {
    touch(sessionId, (turn) => {
      const record = data as LiveApproval | undefined;
      if (!record?.approvalId || !Array.isArray(record.choices)) return;
      turn.approvals = [...(turn.approvals ?? []), record];
    });
  },
  "approval-settled": (sessionId, data) => {
    const approvalId = (data as { approvalId?: unknown } | undefined)?.approvalId;
    if (typeof approvalId === "string") clearLiveApproval(sessionId, approvalId);
  },
};

/** Clear the pending question once its answer has been sent to loop. */
export function clearLiveAsk(sessionId: string): void {
  const turn = turns.get(sessionId);
  if (!turn?.ask) return;
  touch(sessionId, (current) => {
    delete current.ask;
  });
}

/** Drop an approval prompt once its decision has been sent to loop. */
export function clearLiveApproval(sessionId: string, approvalId: string): void {
  if (!turns.get(sessionId)?.approvals?.some((a) => a.approvalId === approvalId)) return;
  touch(sessionId, (current) => {
    current.approvals = (current.approvals ?? []).filter((a) => a.approvalId !== approvalId);
  });
}
