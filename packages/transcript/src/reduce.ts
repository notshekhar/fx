/**
 * Building the transcript (types.ts) from a session's saved entries and from
 * its live events — one set of rules for both, so a reply reads the same
 * while it streams and after it is saved.
 *
 * The rules are the terminal's (chat-history.ts): text accumulates into the
 * open text block; a tool call, a thought or anything else closes it and
 * starts the next block below; the turn is everything from a prompt until the
 * next one. Nothing is ever ordered by timestamp.
 *
 * Every function returns a new transcript and leaves the input untouched. A
 * message that did not change is the same object afterwards, so a renderer
 * can memoize per message and redraw only the one that is streaming.
 */
import type { Transcript, TranscriptEvent } from "./types";
import { COMPACTION_EVENTS } from "./reduce/compaction";
import { created } from "./reduce/editing";
import { newsOf, type EventHandlers } from "./reduce/handler";
import { NOTICE_EVENTS } from "./reduce/notices";
import { SUBAGENT_EVENTS } from "./reduce/subagents";
import { TERMINAL_RUN_EVENTS } from "./reduce/terminalRuns";
import { THREAD_STATE_EVENTS } from "./reduce/threadState";
import { TOOL_EVENTS } from "./reduce/toolCalls";
import { USER_MESSAGE_EVENTS } from "./reduce/userMessages";
import { WRITING_EVENTS } from "./reduce/writing";

export { emptyTranscript } from "./reduce/editing";
export { resultFailure } from "./reduce/failures";
export { INTERRUPTED } from "./reduce/settle";
export { MAX_SUBAGENT_STEPS } from "./reduce/subagents";

/** An event not here — usage, terminal sequences, list news — is nothing a reply shows. */
const HANDLERS: ReadonlyMap<string, EventHandlers[string]> = new Map(
    Object.entries({
        ...USER_MESSAGE_EVENTS,
        ...WRITING_EVENTS,
        ...TOOL_EVENTS,
        ...SUBAGENT_EVENTS,
        ...COMPACTION_EVENTS,
        ...NOTICE_EVENTS,
        ...TERMINAL_RUN_EVENTS,
        ...THREAD_STATE_EVENTS,
    }),
);

/** Events that are a reply being written, as opposed to what trails one. */
const REPLY_CONTENT = new Set([
    "text-delta",
    "reasoning-start",
    "reasoning-delta",
    "tool-input-start",
    "tool-call",
    "hook-message",
    "compact-start",
]);

/**
 * A reply arriving with no turn running is a NEW turn whose prompt this
 * stream never carried (a host older than `user-message`). Running it into
 * the last reply would weld two answers into one paragraph.
 */
function openMissedTurn(transcript: Transcript, event: TranscriptEvent, at: number): Transcript {
    if (transcript.running || !REPLY_CONTENT.has(event.type) || isIdleCompaction(event)) return transcript;
    const messages = transcript.messages.slice();
    if (messages[messages.length - 1]?.role === "assistant") {
        messages.push({ id: `reply-${at}`, role: "assistant", parts: [], metadata: created(at) });
    }
    return { ...transcript, messages, running: true };
}

/** Compaction between turns: no reply opens for it. */
function isIdleCompaction(event: TranscriptEvent): boolean {
    return event.type === "compact-start" && newsOf(event).record.reason === "idle";
}

/**
 * Apply one live event. `at` is when it was observed (epoch ms) — used only
 * for durations, never for order.
 */
export function applyEvent(transcript: Transcript, event: TranscriptEvent, at: number = Date.now()): Transcript {
    const opened = openMissedTurn(transcript, event, at);
    const handle = HANDLERS.get(event.type);
    return handle ? handle(opened, newsOf(event), at) : opened;
}

/** Apply events in order. */
export function applyEvents(transcript: Transcript, events: readonly TranscriptEvent[], at?: number): Transcript {
    let next = transcript;
    for (const event of events) next = applyEvent(next, event, at);
    return next;
}
