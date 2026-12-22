/**
 * A context handoff (oren caught an agent up on the thread) as the transcript
 * part a client draws — the live `handoff` event checked before it is kept.
 * Runtime-import-free like the rest of transcript/.
 */
import type { HandoffData } from "./types";

const count = (value: unknown): number => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0);

/** The event's data as a handoff part's, or null when it isn't one. */
export function handoffData(value: unknown): HandoffData | null {
    if (typeof value !== "object" || value === null) return null;
    const record = value as Record<string, unknown>;
    if ((record.kind !== "full" && record.kind !== "delta") || typeof record.to !== "string" || record.to === "") return null;
    const from = Array.isArray(record.from) ? record.from.filter((agent): agent is string => typeof agent === "string" && agent !== "") : [];
    return {
        kind: record.kind,
        from,
        to: record.to,
        messages: count(record.messages),
        omitted: count(record.omitted),
        summary: record.summary === true,
    };
}
