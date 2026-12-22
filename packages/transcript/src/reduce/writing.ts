/** The reply as the agent writes it: its text and its thinking. */
import type { ReasoningPart } from "../types";
import { appendText, closeOpenBlock, editPart, editReply, pushReasoning } from "./editing";
import type { EventHandler, EventHandlers } from "./handler";

const textDelta: EventHandler = (transcript, { data }, at) => {
    const text = typeof data === "string" ? data : "";
    if (text === "") return transcript;
    return editReply(transcript, at, (parts) => {
        const last = parts[parts.length - 1];
        if (last?.type === "reasoning" && last.state === "streaming") closeOpenBlock(parts, at);
        appendText(parts, text, "streaming", at);
    });
};

const reasoningStart: EventHandler = (transcript, _news, at) => {
    return editReply(transcript, at, (parts, _message, promptAt) => pushReasoning(parts, "", at, promptAt));
};

const reasoningDelta: EventHandler = (transcript, { data }, at) => {
    const text = typeof data === "string" ? data : "";
    if (text === "") return transcript;
    return editReply(transcript, at, (parts, _message, promptAt) => {
        const index = parts.length - 1;
        const last = parts[index];
        if (last?.type === "reasoning" && last.state === "streaming") {
            editPart<ReasoningPart>(parts, index, (part) => {
                part.text += text;
            });
        } else {
            pushReasoning(parts, text, at, promptAt);
        }
    });
};

const reasoningEnd: EventHandler = (transcript, _news, at) => {
    return editReply(transcript, at, (parts) => {
        const last = parts[parts.length - 1];
        if (last?.type === "reasoning") closeOpenBlock(parts, at);
    });
};

export const WRITING_EVENTS: EventHandlers = {
    "text-delta": textDelta,
    "reasoning-start": reasoningStart,
    "reasoning-delta": reasoningDelta,
    "reasoning-end": reasoningEnd,
};
