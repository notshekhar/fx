/** Editing the reply being written: private copies in, a new transcript out. */
import type { PartState, ReasoningPart, TextPart, Transcript, TranscriptMessage, TranscriptPart } from "../types";
import { runEntryStart } from "../run-times";
import { TRANSCRIPT_FORMAT, isToolPart } from "../types";

/** A new message's metadata, stamped with the format this reducer writes. */
export function created(at: number, extra: Partial<TranscriptMessage["metadata"]> = {}): TranscriptMessage["metadata"] {
    return { createdAt: at, format: TRANSCRIPT_FORMAT, ...extra };
}

export function emptyTranscript(): Transcript {
    return { messages: [], running: false, todos: [] };
}

/**
 * A copy of `transcript` with its current assistant message replaced by what
 * `edit` makes of a private copy of it. The current message is the assistant
 * reply after the last prompt, created when there is none yet.
 */
export function editReply(
    transcript: Transcript,
    at: number,
    edit: (parts: TranscriptPart[], message: TranscriptMessage, promptAt: number | undefined) => void,
): Transcript {
    const messages = transcript.messages.slice();
    let index = messages.length - 1;
    const last = messages[index];
    if (last === undefined || last.role !== "assistant") {
        // A reply belongs to the prompt before it; without one (a turn begun
        // where this client could not see its prompt) it stands alone.
        const id = last?.role === "user" ? `${last.id}:reply` : `reply-${at}`;
        const agent = last?.role === "user" ? last.metadata.agent : undefined;
        messages.push({ id, role: "assistant", parts: [], metadata: created(at, agent ? { agent } : {}) });
        index = messages.length - 1;
    }
    const current = messages[index]!;
    const parts = current.parts.slice();
    const message: TranscriptMessage = { ...current, parts, metadata: { ...current.metadata } };
    // The prompt this reply answers: where its first run of work starts.
    const prompt = messages[index - 1];
    edit(parts, message, prompt?.role === "user" ? prompt.metadata.createdAt : undefined);
    messages[index] = message;
    return { ...transcript, messages };
}

/** Replace `parts[index]` with an edited copy. */
export function editPart<P extends TranscriptPart>(parts: TranscriptPart[], index: number, edit: (part: P) => void): void {
    const copy = { ...(parts[index] as P) };
    edit(copy);
    parts[index] = copy;
}

/** Close an open text or reasoning block: something else is starting below it. */
export function closeOpenBlock(parts: TranscriptPart[], at: number): void {
    const index = parts.length - 1;
    const last = parts[index];
    if (last?.type === "text" && last.state === "streaming") {
        editPart<TextPart>(parts, index, (part) => {
            part.state = "done";
        });
    } else if (last?.type === "reasoning" && last.state === "streaming") {
        editPart<ReasoningPart>(parts, index, (part) => {
            part.state = "done";
            if (part.durationMs === undefined && part.startedAt !== undefined) {
                part.durationMs = Math.max(0, at - part.startedAt);
            }
            if (part.clock) part.clock = { ...part.clock, end: part.clock.end ?? at };
        });
    }
}

export function appendText(parts: TranscriptPart[], text: string, state: PartState, at: number): void {
    if (text === "") return;
    const index = parts.length - 1;
    const last = parts[index];
    // Text runs on into the block above it; only another kind of block ends it.
    if (last?.type === "text") {
        editPart<TextPart>(parts, index, (part) => {
            part.text += text;
            part.state = state;
            part.writtenAt = at;
        });
        return;
    }
    parts.push({ type: "text", text, state, writtenAt: at });
}

export function toolIndex(parts: readonly TranscriptPart[], toolCallId: string): number {
    for (let i = parts.length - 1; i >= 0; i--) {
        const part = parts[i]!;
        if (isToolPart(part) && part.toolCallId === toolCallId) return i;
    }
    return -1;
}

/** The tool part for `toolCallId`, created (input still to come) if it is new. */
export function ensureTool(
    parts: TranscriptPart[],
    toolCallId: string,
    toolName: string,
    at: number,
    promptAt: number | undefined,
): number {
    const found = toolIndex(parts, toolCallId);
    if (found >= 0) return found;
    closeOpenBlock(parts, at);
    const clock = { start: runEntryStart(parts, promptAt, at) };
    parts.push({ type: `tool-${toolName}`, toolCallId, toolName, state: "input-streaming", clock });
    return parts.length - 1;
}

/** A new thought, its run clock started. */
export function pushReasoning(parts: TranscriptPart[], text: string, at: number, promptAt: number | undefined): void {
    closeOpenBlock(parts, at);
    const clock = { start: runEntryStart(parts, promptAt, at) };
    parts.push({ type: "reasoning", text, state: "streaming", startedAt: at, clock });
}

export function lastIsReply(transcript: Transcript): boolean {
    return transcript.messages[transcript.messages.length - 1]?.role === "assistant";
}
