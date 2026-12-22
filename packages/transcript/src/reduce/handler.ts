/** What handles one type of event: the transcript as it is after it. */
import type { Transcript, TranscriptEvent } from "../types";

/** An event, with its data as it came and as a record (empty when it is not one). */
export interface News {
    readonly event: TranscriptEvent;
    readonly data: unknown;
    readonly record: Record<string, unknown>;
}

export type EventHandler = (transcript: Transcript, news: News, at: number) => Transcript;

export type EventHandlers = Readonly<Record<string, EventHandler>>;

export function newsOf(event: TranscriptEvent): News {
    const data = event.data as unknown;
    const record = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    return { event, data, record };
}
