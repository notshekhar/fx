/** Rows a reply holds that are neither its words nor its calls. */
import { handoffData } from "../handoff";
import { closeOpenBlock, editReply } from "./editing";
import { errorText } from "./failures";
import type { EventHandler, EventHandlers } from "./handler";

const hookMessage: EventHandler = (transcript, { data }, at) => {
    const text = typeof data === "string" ? data : "";
    if (!text.trim()) return transcript;
    return editReply(transcript, at, (parts) => {
        closeOpenBlock(parts, at);
        parts.push({ type: "data-hook", data: { text } });
    });
};

const handoffRow: EventHandler = (transcript, { data }, at) => {
    const handoff = handoffData(data);
    if (!handoff) return transcript;
    return editReply(transcript, at, (parts) => {
        closeOpenBlock(parts, at);
        parts.push({ type: "data-handoff", data: handoff });
    });
};

const streamRetry: EventHandler = (transcript, { record }, at) => {
    return editReply(transcript, at, (parts) => {
        closeOpenBlock(parts, at);
        parts.push({
            type: "data-retry",
            data: {
                attempt: Number(record.attempt ?? 0),
                max: Number(record.max ?? 0),
                reason: String(record.reason ?? ""),
            },
        });
    });
};

const recap: EventHandler = (transcript, { record }, at) => {
    const text = typeof record.text === "string" ? record.text.trim() : "";
    if (!text) return transcript;
    return editReply(transcript, at, (parts) => {
        closeOpenBlock(parts, at);
        parts.push({ type: "data-recap", data: { text } });
    });
};

const failed: EventHandler = (transcript, { data }, at) => {
    return editReply(transcript, at, (parts) => {
        closeOpenBlock(parts, at);
        parts.push({ type: "data-error", data: { message: errorText(data) } });
    });
};

export const NOTICE_EVENTS: EventHandlers = {
    "hook-message": hookMessage,
    handoff: handoffRow,
    "stream-retry": streamRetry,
    "data-recap": recap,
    error: failed,
};
