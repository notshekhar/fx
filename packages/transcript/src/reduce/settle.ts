/** The end of a turn: what is still open in its reply is finished. */
import type { CompactionPart, ReasoningPart, TextPart, ToolPart, Transcript, TranscriptPart } from "../types";
import { isToolPart } from "../types";
import { editPart } from "./editing";
import { errorText } from "./failures";

export function hasOpenParts(transcript: Transcript): boolean {
    const last = transcript.messages[transcript.messages.length - 1];
    if (!last || last.role !== "assistant") return false;
    return last.parts.some(
        (part) =>
            ((part.type === "text" || part.type === "reasoning") && part.state === "streaming") ||
            (isToolPart(part) && (part.state === "input-streaming" || part.state === "input-available")),
    );
}

/** Everything still open is finished: the turn is over, however it ended. */
export function settle(parts: TranscriptPart[], at: number, interrupted: boolean): void {
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i]!;
        if ((part.type === "text" || part.type === "reasoning") && part.state === "streaming") {
            editPart<TextPart | ReasoningPart>(parts, i, (copy) => {
                copy.state = "done";
                if (copy.type === "reasoning" && copy.durationMs === undefined && copy.startedAt !== undefined) {
                    copy.durationMs = Math.max(0, at - copy.startedAt);
                }
                if (copy.type === "reasoning" && copy.clock) copy.clock = { ...copy.clock, end: copy.clock.end ?? at };
            });
        } else if (isToolPart(part) && (part.state === "input-streaming" || part.state === "input-available")) {
            // A call with no result when its turn ends never got one: it was
            // cut off, the way the terminal marks it — not left spinning.
            editPart<ToolPart>(parts, i, (copy) => {
                copy.state = "output-error";
                copy.errorText = INTERRUPTED;
            });
        } else if (part.type === "data-compaction" && part.data.running) {
            editPart<CompactionPart>(parts, i, (copy) => {
                // Still running when its turn ended: it never finished.
                copy.data = { ...copy.data, running: false, aborted: true };
            });
        }
    }
}

/** What a call cut off by the end of its turn says instead of a result. */
export const INTERRUPTED = "Interrupted";
