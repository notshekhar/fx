/**
 * oren core's turn checkpoints as the thread's `checkpoints` — the shape the
 * timeline reads for each turn's changed-files card, the diff panel's turn
 * list and the "Edit from here" button on a prompt.
 *
 * A turn's id in the thread's rows is the id of the prompt that started it
 * (see foldMessage in thread.ts), which is what core files each checkpoint
 * under; the card goes under the turn's last reply.
 */
import type { TranscriptCheckpoint } from "../transcript/store.ts";

interface ReplyRow {
  readonly id: string;
  readonly role: string;
  readonly turnId?: string | null;
}

export function checkpointSummaries(checkpoints: readonly TranscriptCheckpoint[] | undefined, messages: readonly ReplyRow[]) {
  const lastReplyByTurn = new Map<string, string>();
  for (const message of messages) {
    if (message.role === "assistant" && message.turnId) lastReplyByTurn.set(message.turnId, message.id);
  }
  return (checkpoints ?? []).flatMap((checkpoint) =>
    checkpoint.userMessageId
      ? [
          {
            turnId: checkpoint.userMessageId,
            checkpointTurnCount: checkpoint.turnCount,
            checkpointRef: `turn/${checkpoint.turnCount}`,
            status: "ready" as const,
            files: checkpoint.files,
            assistantMessageId: lastReplyByTurn.get(checkpoint.userMessageId) ?? null,
            completedAt: new Date(checkpoint.createdAt).toISOString(),
          },
        ]
      : [],
  );
}
