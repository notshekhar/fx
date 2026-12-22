import { formatOf, type TranscriptMessage } from "@loop/transcript";

import { recentUserMessageId } from "../dispatch.ts";
import { toInstanceId } from "../ids.ts";
import { emptyRows, type FoldPosition, type Rows } from "../threadRows.ts";
import { groupAgentSubagents } from "../agentSubagents";
import { EmitOrder } from "./emitOrder.ts";
import { foldPart } from "./foldPart.ts";
import { pushTeamActivity, teamPartIn, teamPeersKey } from "./teamActivity.ts";
import { isOpenToolCall } from "./toolPart.ts";
import { userContentOf } from "./userContent.ts";

/** What folding a message reads besides the message and the fold's position. */
export interface FoldScope {
  readonly sessionId: string;
  readonly running: boolean;
  /** The other machine its files are on; null for this one. */
  readonly machineId: string | null;
}

/**
 * Everything besides the message object that its rows are built from, as a
 * string a reuse must match.
 */
export function foldKeyOf(message: TranscriptMessage, scope: FoldScope, position: FoldPosition): string {
  const team = teamPartIn(message);
  const outside = team
    ? teamPeersKey(team)
    : message.role === "user"
      ? (recentUserMessageId(scope.sessionId, userContentOf(message, scope.machineId).text) ?? "")
      : String(scope.running && message.parts.some(isOpenToolCall));
  return `${scope.sessionId}\u0000${position.turnId}\u0000${position.orderMicros}\u0000${outside}`;
}

/**
 * One transcript message as the thread's rows.
 *
 * The walk is in the order the parts were written — the host already merged
 * saved history with the live stream, with the terminal's rules, so nothing
 * here reconciles, deduplicates or reorders anything. Each row is stamped from
 * a strictly increasing counter carried from message to message, so any view
 * that sorts by `createdAt` gets exactly this order back.
 *
 * The rows are the same objects the screens already draw (tool rows, thinking
 * blocks, plan cards, compaction and recap rows); only where their order comes
 * from changed.
 */
function foldMessage(
  message: TranscriptMessage,
  scope: FoldScope,
  position: FoldPosition,
): { readonly rows: Rows; readonly after: FoldPosition } {
  const out = emptyRows();
  const order = new EmitOrder();
  order.micros = position.orderMicros;
  const at = message.metadata.createdAt;
  const done = (turnId: string | null) => ({ rows: out, after: { turnId, orderMicros: order.micros } });

  if (message.role === "user") {
    // A turn another thread opened (a subthread's brief, a report back): a
    // card, never a user bubble — the person did not type it.
    const team = teamPartIn(message);
    if (team) {
      // Outside the turn it opens, like the prompt it stands in for: a
      // finished turn folds its work away, and the brief is not work.
      pushTeamActivity(out, `${message.id}-team`, null, order.next(at), team.data);
      return done(message.id);
    }
    const { text, attachments } = userContentOf(message, scope.machineId);
    if (text.trim() === "" && attachments.length === 0) return done(position.turnId);
    const userAt = order.next(at);
    out.messages.push({
      // The id the client already drew this message under, or it shows twice.
      id: recentUserMessageId(scope.sessionId, text) ?? message.id,
      promptEntryId: message.id,
      role: "user",
      text,
      ...(attachments.length > 0 ? { attachments } : {}),
      turnId: null,
      streaming: false,
      createdAt: userAt,
      updatedAt: userAt,
    });
    return done(message.id);
  }

  const rowTurn = message.role === "assistant" ? (position.turnId ?? message.id) : null;
  for (const { index, part } of groupAgentSubagents(message.parts, scope.running)) {
    foldPart(out, part, { id: `${message.id}-${index}`, turnId: rowTurn, stamp: order.next(at) }, scope.running);
  }
  return done(position.turnId);
}

type FoldMessage = typeof foldMessage;

/**
 * One renderer per transcript format, so a turn always draws the way it was
 * written: every saved message carries the format its parts were written in
 * (`formatOf`), and a format change adds an entry here instead of changing
 * how older turns read. Format 1 is today's transcript.
 */
const FOLD_BY_FORMAT: Readonly<Record<number, FoldMessage>> = { 1: foldMessage };

/** A message written by a newer oren than this one: say so instead of misdrawing it. */
const foldNewerFormat: FoldMessage = (message, scope, position) => {
  const out = emptyRows();
  const order = new EmitOrder();
  order.micros = position.orderMicros;
  const stamp = order.next(message.metadata.createdAt);
  out.messages.push({
    id: message.id,
    role: "assistant",
    text: `_This turn was saved by a newer version of oren (transcript format ${formatOf(message)}). Update oren to see it._`,
    turnId: position.turnId ?? message.id,
    streaming: false,
    createdAt: stamp,
    updatedAt: stamp,
  });
  return { rows: out, after: { turnId: position.turnId, orderMicros: order.micros } };
};

export function foldByFormat(message: TranscriptMessage, scope: FoldScope, position: FoldPosition) {
  const folded = (FOLD_BY_FORMAT[formatOf(message)] ?? foldNewerFormat)(message, scope, position);
  // Each reply row names the agent that wrote it (see TranscriptMessage.metadata.agent).
  const agent = message.metadata.agent;
  if (agent && message.role === "assistant") {
    for (const row of folded.rows.messages as { role?: string; agent?: string }[]) {
      if (row.role === "assistant") row.agent = toInstanceId(agent);
    }
  }
  return folded;
}
