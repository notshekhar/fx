/** Commands the person runs in the thread's own terminals (`!cmd`). */
import type { TerminalPart } from "../types";
import { closeOpenBlock, created, editReply } from "./editing";
import type { EventHandler, EventHandlers } from "./handler";

/**
 * Drawn where it was run: inside the reply being written, or as a marker of
 * its own between turns. It opens no turn, since no agent answers it.
 */
const terminalRun: EventHandler = (transcript, { record }, at) => {
    const { terminalId, command } = record;
    if (typeof terminalId !== "string" || typeof command !== "string") return transcript;
    const part: TerminalPart = { type: "data-terminal", data: { terminalId, command } };
    if (transcript.running) {
        return editReply(transcript, at, (parts) => {
            closeOpenBlock(parts, at);
            parts.push(part);
        });
    }
    const marker = { id: `terminal-${terminalId}`, role: "system" as const, parts: [part], metadata: created(at) };
    return { ...transcript, messages: [...transcript.messages, marker] };
};

export const TERMINAL_RUN_EVENTS: EventHandlers = { "terminal-run": terminalRun };
