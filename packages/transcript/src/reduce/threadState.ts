/** The thread around its messages: whether it runs, its context window, its todos. */
import type { TranscriptTodo } from "../types";
import { editReply, lastIsReply } from "./editing";
import { hasOpenParts, settle } from "./settle";
import type { EventHandler, EventHandlers } from "./handler";

const sessionRunning: EventHandler = (transcript, { record }, at) => {
    const running = record.running === true;
    if (running) return transcript.running ? transcript : { ...transcript, running: true };
    if (!transcript.running && !hasOpenParts(transcript)) return transcript;
    const next = { ...transcript, running: false };
    return lastIsReply(next) ? editReply(next, at, (parts) => settle(parts, at, true)) : next;
};

const contextUsage: EventHandler = (transcript, { record }) => {
    const used = typeof record.used === "number" ? record.used : undefined;
    if (used === undefined) return transcript;
    const size = typeof record.size === "number" && record.size > 0 ? record.size : undefined;
    const agent = typeof record.agent === "string" && record.agent ? record.agent : undefined;
    // Model and last turn come in their own updates: keep what this one
    // lacks, unless the thread has switched to another agent.
    const previous = transcript.context?.agent === agent ? transcript.context : undefined;
    const model = typeof record.model === "string" && record.model ? record.model : previous?.model;
    return {
        ...transcript,
        context: {
            used,
            ...(size === undefined ? {} : { size }),
            ...(model ? { model } : {}),
            ...(previous?.lastTurn ? { lastTurn: previous.lastTurn } : {}),
            ...(agent ? { agent } : {}),
        },
    };
};

const turnTokens: EventHandler = (transcript, { data, record }) => {
    // The finished turn's token counts, from its prompt response; null
    // when it gave none, so an older turn's never pass for this one's.
    if (data === null) {
        if (!transcript.context?.lastTurn) return transcript;
        const { used, size, model, agent } = transcript.context;
        return {
            ...transcript,
            context: {
                used,
                ...(size === undefined ? {} : { size }),
                ...(model ? { model } : {}),
                ...(agent ? { agent } : {}),
            },
        };
    }
    const count = (key: string) => (typeof record[key] === "number" ? (record[key] as number) : 0);
    const lastTurn = {
        input: count("input"),
        output: count("output"),
        cacheRead: count("cacheRead"),
        cacheWrite: count("cacheWrite"),
        reasoning: count("reasoning"),
    };
    // Without a reading there is no window to show the turn beside.
    if (!transcript.context) return transcript;
    return { ...transcript, context: { ...transcript.context, lastTurn } };
};

const todoUpdate: EventHandler = (transcript, { record }) => {
    const items = Array.isArray(record.items) ? (record.items as TranscriptTodo[]) : [];
    return { ...transcript, todos: items };
};

export const THREAD_STATE_EVENTS: EventHandlers = {
    "session-running": sessionRunning,
    "context-usage": contextUsage,
    "turn-tokens": turnTokens,
    "todo-update": todoUpdate,
    finish: (transcript, _news, at) => editReply(transcript, at, (parts) => settle(parts, at, false)),
};
