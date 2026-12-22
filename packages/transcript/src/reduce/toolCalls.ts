/** A tool call: its input as it streams, the call itself, and how it came out. */
import type { ToolPart } from "../types";
import { editPart, editReply, ensureTool, toolIndex } from "./editing";
import { errorText, resultFailure } from "./failures";
import type { EventHandler, EventHandlers } from "./handler";

const inputStart: EventHandler = (transcript, { record }, at) => {
    const toolCallId = typeof record.toolCallId === "string" ? record.toolCallId : "";
    if (!toolCallId) return transcript;
    return editReply(transcript, at, (parts, _message, promptAt) => {
        ensureTool(parts, toolCallId, String(record.toolName ?? "tool"), at, promptAt);
    });
};

const inputDelta: EventHandler = (transcript, { record }, at) => {
    const toolCallId = typeof record.toolCallId === "string" ? record.toolCallId : "";
    const delta = typeof record.delta === "string" ? record.delta : "";
    if (!toolCallId || !delta) return transcript;
    return editReply(transcript, at, (parts) => {
        const index = toolIndex(parts, toolCallId);
        if (index < 0) return;
        editPart<ToolPart>(parts, index, (part) => {
            part.inputText = (part.inputText ?? "") + delta;
        });
    });
};

const toolCall: EventHandler = (transcript, { event, record }, at) => {
    const toolCallId = typeof record.toolCallId === "string" ? record.toolCallId : "";
    if (!toolCallId) return transcript;
    const rewrite = event.type === "tool-input-updated";
    return editReply(transcript, at, (parts, _message, promptAt) => {
        const index = ensureTool(parts, toolCallId, String(record.toolName ?? "tool"), at, promptAt);
        editPart<ToolPart>(parts, index, (part) => {
            if (rewrite || !part.inputRewritten) part.input = record.input ?? part.input ?? {};
            if (rewrite) part.inputRewritten = true;
            // The streamed input stays on screen until the result
            // replaces it — a long `write` keeps showing its content.
            if (part.state === "input-streaming") part.state = "input-available";
        });
    });
};

const toolResult: EventHandler = (transcript, { event, record }, at) => {
    const toolCallId = typeof record.toolCallId === "string" ? record.toolCallId : "";
    if (!toolCallId) return transcript;
    const failure = event.type === "tool-result" ? resultFailure(record.output) : undefined;
    return editReply(transcript, at, (parts, _message, promptAt) => {
        const index = ensureTool(parts, toolCallId, String(record.toolName ?? "tool"), at, promptAt);
        editPart<ToolPart>(parts, index, (part) => {
            delete part.inputText;
            part.clock = { ...part.clock, end: at };
            if (event.type === "tool-error") {
                part.state = "output-error";
                part.errorText = errorText(record.error);
            } else if (failure !== undefined) {
                part.state = "output-error";
                part.errorText = failure;
            } else {
                part.state = "output-available";
                part.output = record.output;
            }
            if (part.subagent && !part.subagent.finished) {
                const { current: _current, ...rest } = part.subagent;
                part.subagent = { ...rest, finished: true };
            }
        });
    });
};

export const TOOL_EVENTS: EventHandlers = {
    "tool-input-start": inputStart,
    "tool-input-delta": inputDelta,
    "tool-call": toolCall,
    "tool-input-updated": toolCall,
    "tool-result": toolResult,
    "tool-error": toolResult,
};
