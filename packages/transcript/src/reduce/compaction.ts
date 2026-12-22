/** Compaction: the one an agent runs inside its reply, and the idle one between turns. */
import type { CompactionPart, Transcript, TranscriptPart } from "../types";
import { closeOpenBlock, created, editPart, editReply } from "./editing";
import type { EventHandler, EventHandlers } from "./handler";

/**
 * Idle compaction (agent/idle-compact.ts) runs between turns, while nobody is
 * using the conversation: a marker of its own, never a reply, and it leaves
 * the transcript not running.
 */
function idleCompactionStarted(transcript: Transcript, at: number): Transcript {
    return {
        ...transcript,
        messages: [
            ...transcript.messages,
            {
                id: `compact-idle-${at}`,
                role: "system",
                parts: [{ type: "data-compaction", data: { running: true, reason: "idle" } }],
                metadata: created(at),
            },
        ],
    };
}

/**
 * Where the running idle marker is. Searched for rather than taken as the last
 * message: a turn the user started cancels it, and that turn is already below
 * the marker by the time the cancellation lands.
 */
function idleMarkerIndex(transcript: Transcript): number {
    return transcript.messages.findLastIndex((message) => {
        const first = message.role === "system" ? message.parts[0] : undefined;
        return first?.type === "data-compaction" && first.data.running && first.data.reason === "idle";
    });
}

/** Cancelled because the user came back, it leaves nothing behind. */
function idleCompactionEnded(transcript: Transcript, index: number, end: Record<string, unknown>): Transcript {
    const last = transcript.messages[index]!;
    const before = transcript.messages.slice(0, index);
    const after = transcript.messages.slice(index + 1);
    if (end.aborted === true) return { ...transcript, messages: [...before, ...after] };
    return {
        ...transcript,
        messages: [
            ...before,
            {
                ...last,
                parts: [
                    {
                        type: "data-compaction",
                        data: {
                            running: false,
                            reason: "idle",
                            ...(typeof end.summary === "string" && end.summary ? { summary: end.summary } : {}),
                            ...(typeof end.tokensBefore === "number" ? { tokensBefore: end.tokensBefore } : {}),
                            ...(typeof end.tokensAfter === "number" ? { tokensAfter: end.tokensAfter } : {}),
                            ...(typeof end.error === "string" ? { error: end.error } : {}),
                        },
                    },
                ],
            },
            ...after,
        ],
    };
}

/**
 * The row a compaction's end belongs to. A second "completed" for one that
 * already finished (Claude reports the end twice on /compact) folds into its
 * row rather than drawing another; a genuine second compaction opens with its
 * own start. None at all gets a row now.
 */
function endedCompactionIndex(parts: TranscriptPart[]): number {
    const running = parts.findLastIndex((part) => part.type === "data-compaction" && part.data.running);
    const index = running >= 0 ? running : parts.findLastIndex((part) => part.type === "data-compaction");
    if (index >= 0) return index;
    parts.push({ type: "data-compaction", data: { running: true } });
    return parts.length - 1;
}

const compactStart: EventHandler = (transcript, { record }, at) => {
    if (record.reason === "idle") return idleCompactionStarted(transcript, at);
    return editReply(transcript, at, (parts) => {
        closeOpenBlock(parts, at);
        parts.push({
            type: "data-compaction",
            data: { running: true, ...(typeof record.reason === "string" ? { reason: record.reason } : {}) },
        });
    });
};

const compactEnd: EventHandler = (transcript, { record }, at) => {
    const idleIndex = idleMarkerIndex(transcript);
    if (idleIndex >= 0) return idleCompactionEnded(transcript, idleIndex, record);
    return editReply(transcript, at, (parts) => {
        editPart<CompactionPart>(parts, endedCompactionIndex(parts), (part) => {
            part.data = {
                ...part.data,
                running: false,
                ...(typeof record.summary === "string" && record.summary ? { summary: record.summary } : {}),
                ...(typeof record.tokensBefore === "number" ? { tokensBefore: record.tokensBefore } : {}),
                ...(typeof record.tokensAfter === "number" ? { tokensAfter: record.tokensAfter } : {}),
                ...(typeof record.handoff === "string" ? { handoff: record.handoff } : {}),
                ...(typeof record.error === "string" ? { error: record.error } : {}),
                ...(record.aborted === true ? { aborted: true } : {}),
            };
        });
    });
};

export const COMPACTION_EVENTS: EventHandlers = {
    "compact-start": compactStart,
    "compact-end": compactEnd,
};
