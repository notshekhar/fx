/** A subagent's own steps, kept on the call that started it. */
import type { SubagentRun, ToolPart } from "../types";
import { editPart, editReply, ensureTool } from "./editing";
import type { EventHandler, EventHandlers, News } from "./handler";

/** A subagent's log keeps its newest steps; the row says how many it dropped. */
export const MAX_SUBAGENT_STEPS = 60;

function pushStep(run: SubagentRun, step: SubagentRun["steps"][number]): void {
    run.steps.push(step);
    while (run.steps.length > MAX_SUBAGENT_STEPS) {
        run.steps.shift();
        run.dropped = (run.dropped ?? 0) + 1;
    }
}

function withSubagent(part: ToolPart, agent: string, edit: (run: SubagentRun) => void): void {
    const run: SubagentRun = part.subagent
        ? { ...part.subagent, steps: part.subagent.steps.slice() }
        : { agent, steps: [], finished: false };
    edit(run);
    part.subagent = run;
}

function noteStep(run: SubagentRun, { event, record }: News): void {
    if (event.type === "subagent-delta") {
        const text = String(record.text ?? "");
        const last = run.steps[run.steps.length - 1];
        if (last?.type === "text") run.steps[run.steps.length - 1] = { ...last, text: last.text + text };
        else if (text) pushStep(run, { type: "text", text });
    } else if (event.type === "subagent-tool") {
        const name = String(record.toolName ?? "tool");
        pushStep(run, { type: "tool", name, input: record.input });
        run.current = name;
    } else if (event.type === "subagent-step-usage") {
        if (typeof record.steps === "number") run.stepCount = record.steps;
        if (typeof record.usd === "number") run.usd = record.usd;
    } else {
        // The run is done; its call's result follows.
        run.current = "finishing";
    }
}

const subagentEvent: EventHandler = (transcript, news, at) => {
    const { record } = news;
    const toolCallId = typeof record.toolCallId === "string" ? record.toolCallId : "";
    if (!toolCallId) return transcript;
    const agent = String(record.agent ?? "agent");
    return editReply(transcript, at, (parts, _message, promptAt) => {
        const index = ensureTool(parts, toolCallId, "task", at, promptAt);
        editPart<ToolPart>(parts, index, (part) =>
            withSubagent(part, agent, (run) => noteStep(run, news)),
        );
    });
};

export const SUBAGENT_EVENTS: EventHandlers = {
    "subagent-delta": subagentEvent,
    "subagent-tool": subagentEvent,
    "subagent-step-usage": subagentEvent,
    "subagent-finish": subagentEvent,
};
