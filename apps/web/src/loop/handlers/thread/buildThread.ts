import {
  type OrchestrationMessage,
  type OrchestrationProposedPlan,
  type OrchestrationThreadActivity,
  OrchestrationThread as OrchestrationThreadSchema,
} from "@loop/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { Transcript } from "@loop/transcript";

import { clientThreadIdFor, draftIntent, loopSessionIdFor, turnOptionsFor } from "../dispatch.ts";
import { toInstanceId } from "../ids.ts";
import { selectionFromChoices } from "../threadChoices.ts";
import { machineIdOf } from "../../machines.ts";
import { defaultLoopHost, type LoopHost } from "../../transport.ts";
import { snapshotOf, type TranscriptView } from "../../transcript/store.ts";
import { type DecodedRows, decodeRows, type FoldPosition, rowsOf } from "../threadRows.ts";
import { checkpointSummaries } from "../threadCheckpoints.ts";
import { foldByFormat, foldKeyOf, type FoldScope } from "./foldMessage.ts";
import { foldTrailer } from "./foldTrailer.ts";

const decodeThread = Schema.decodeUnknownEffect(OrchestrationThreadSchema);

const iso = (epochMs: number) => new Date(epochMs).toISOString();

/**
 * loop's transcript (packages/core/src/transcript) as the thread's rows, each
 * message's rows reused while the message is unchanged (see threadRows.ts).
 */
const foldTranscript = Effect.fnUntraced(function* (transcript: Transcript, sessionId: string, machineId: string | null) {
  const scope: FoldScope = { sessionId, running: transcript.running, machineId };
  const messages: OrchestrationMessage[] = [];
  const activities: OrchestrationThreadActivity[] = [];
  const plans: OrchestrationProposedPlan[] = [];
  const append = (rows: DecodedRows) => {
    messages.push(...rows.messages);
    activities.push(...rows.activities);
    plans.push(...rows.plans);
  };
  let position: FoldPosition = { turnId: null, orderMicros: 0 };
  for (const message of transcript.messages) {
    const at = position;
    const memo = yield* rowsOf(message, foldKeyOf(message, scope, at), () => foldByFormat(message, scope, at));
    append(memo.rows);
    position = memo.after;
  }
  append(yield* decodeRows(foldTrailer(transcript, sessionId, position, machineId)));
  return { messages, activities, plans, lastTurnId: position.turnId };
});

/**
 * A thread loop has never heard of.
 *
 * The composer opens a draft the moment you click New thread, with a
 * client-generated id, and loop is told nothing until the first turn — asking
 * it for that transcript gets "Unknown sessionId", which is correct of loop and
 * fatal here: the failure killed the thread stream and the composer rendered
 * as a broken thread instead of an empty one.
 *
 * A draft is simply a thread with no messages yet.
 */
const emptyThread = (threadId: string, intent: { cwd: string; provider: string; model: string }) => {
  const now = new Date().toISOString();
  return decodeThread({
    id: threadId,
    projectId: intent.cwd,
    title: "New thread",
    modelSelection: {
      instanceId: toInstanceId(intent.provider),
      model: intent.model || "unknown",
      // Echoed back because loop persists neither the thinking level nor the
      // agent — without them the composer resets its effort picker the moment
      // a draft becomes a thread. See turnOptionsFor in dispatch.ts.
      options: turnOptionsFor(loopSessionIdFor(threadId)),
    },
    runtimeMode: "full-access",
    branch: null,
    worktreePath: null,
    latestTurn: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    deletedAt: null,
    messages: [],
    proposedPlans: [],
    activities: [],
    checkpoints: [],
    session: null,
  });
};

export const buildThread = Effect.fnUntraced(function* (
  loopSessionId: string,
  host: LoopHost = defaultLoopHost,
  view?: TranscriptView,
) {
  const intent = draftIntent(loopSessionId);
  if (intent) return yield* emptyThread(loopSessionId, intent);

  // The host's transcript: saved history and the turn in flight, merged once,
  // there. A caller watching the session passes what it holds; otherwise this
  // asks for a snapshot.
  const { transcript, meta } =
    view?.ready === true ? view : yield* Effect.promise(() => snapshotOf(host, loopSessionId));
  const out = yield* foldTranscript(transcript, loopSessionId, machineIdOf(host.id));
  // Decoded without its rows, which arrive decoded and must stay the objects
  // they were: a re-decode would hand the timeline all-new rows again.
  const shell = yield* decodeThread(threadShell(loopSessionId, transcript, meta, out));
  return { ...shell, messages: out.messages, proposedPlans: out.plans, activities: out.activities };
});

/** The thread around its rows: title, model, status — everything but the conversation. */
function threadShell(
  loopSessionId: string,
  transcript: Transcript,
  meta: TranscriptView["meta"],
  rows: { readonly messages: readonly OrchestrationMessage[]; readonly lastTurnId: string | null },
) {
  const running = transcript.running;
  const info = meta.info ?? {};
  const provider = meta.provider || info.provider || "";
  const model = meta.model || info.model || "unknown";
  const firstUser = rows.messages.find((message) => message.role === "user");
  const title = meta.name?.trim() || firstUser?.text.replace(/\s+/g, " ").slice(0, 80) || "Untitled";
  const lastMessage = transcript.messages[transcript.messages.length - 1];
  const updatedAt = iso(lastMessage?.metadata.createdAt ?? info.createdAt ?? Date.now());
  // A turn running with no prompt in view (started where this client could not
  // see it) is still running: it goes by its reply's id.
  const turnId = running ? (rows.lastTurnId ?? lastMessage?.id ?? null) : null;

  /**
   * The id the CLIENT knows this thread by, which is not always loop's: a
   * thread the composer created lives under its client uuid while loop names
   * the session a ULID, and the shell reports it under the client id
   * (`clientThreadIdFor`). Reporting loop's id here made the detail disagree
   * with the shell — the shell's title and status were dropped, and the
   * terminal toggle wrote and read its state under different ids.
   */
  const clientThreadId = clientThreadIdFor(loopSessionId);

  return {
    id: clientThreadId,
    projectId: info.cwd ?? "/",
    title,
    modelSelection: meta.choices
      ? selectionFromChoices(meta.choices)
      : {
          instanceId: toInstanceId(provider),
          model,
          options: turnOptionsFor(loopSessionId),
        },
    runtimeMode: "full-access",
    branch: meta.branch ?? null,
    worktreePath: meta.worktreePath ?? null,
    latestTurn: turnId === null ? null : runningTurn(turnId, updatedAt),
    createdAt: iso(info.createdAt ?? Date.now()),
    updatedAt,
    archivedAt: null,
    deletedAt: null,
    messages: [],
    proposedPlans: [],
    activities: [],
    checkpoints: checkpointSummaries(meta.checkpoints, rows.messages),
    session: {
      threadId: clientThreadId,
      status: running ? "running" : "idle",
      providerName: provider || null,
      providerInstanceId: toInstanceId(provider),
      runtimeMode: "full-access",
      activeTurnId: turnId,
      lastError: null,
      updatedAt,
    },
  };
}

const runningTurn = (turnId: string, startedAt: string) => ({
  turnId,
  state: "running",
  requestedAt: startedAt,
  startedAt,
  completedAt: null,
  assistantMessageId: null,
});
