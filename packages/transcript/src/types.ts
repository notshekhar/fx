/**
 * loop's transcript: the conversation as every client draws it.
 *
 * The shape is the AI SDK's `UIMessage` — a turn is a user message and one
 * assistant message whose `parts` are in the order they happened (text,
 * reasoning, a tool call with its result, more text…), the same sequence the
 * terminal prints. A client renders it by walking the parts; it never sorts,
 * merges or regroups anything, which is what kept going wrong when the apps
 * rebuilt a turn from separate message/activity lists by timestamp.
 *
 * Kept free of runtime imports so the desktop and phone bundles can use it
 * as-is (packages/core/src/transcript/index.ts).
 */

/** What a part is doing right now; `done` once its turn closes it. */
export type PartState = "streaming" | "done";

/** When one entry of a run of work started and stopped (run-times.ts). Either may be unknown. */
export interface EntryClock {
    start?: number;
    end?: number;
}

export interface TextPart {
    readonly type: "text";
    text: string;
    state: PartState;
    /** Epoch ms the text was last written — where the run of work after it starts its clock. */
    writtenAt?: number;
}

export interface ReasoningPart {
    readonly type: "reasoning";
    text: string;
    state: PartState;
    /** How long the model thought, when known ("Thought for 3s"). */
    durationMs?: number;
    /** Epoch ms the block began — live only, for a running timer. */
    startedAt?: number;
    /** Its place in its run's "Worked for 18s" (run-times.ts). */
    clock?: EntryClock;
}

/** A tool call's life, in the AI SDK's own words. */
export type ToolState = "input-streaming" | "input-available" | "output-available" | "output-error";

/** One step of a subagent's run, in stream order. */
export type SubagentStep =
    | { readonly type: "text"; text: string }
    | { readonly type: "reasoning"; text: string }
    | { readonly type: "tool"; name: string; input?: unknown };

/** The run a `task` call started, drawn inside its tool part. */
export interface SubagentRun {
    agent: string;
    steps: SubagentStep[];
    /** Completed model steps and their billed USD, when reported. */
    stepCount?: number;
    usd?: number;
    durationMs?: number;
    /** What it is doing right now — the tool it is in, or "finishing". Live only. */
    current?: string;
    /** Steps dropped from the front once the log reached its cap. */
    dropped?: number;
    finished: boolean;
}

export interface ToolPart {
    /** `tool-<name>`, as the AI SDK names typed tool parts. */
    readonly type: `tool-${string}`;
    readonly toolCallId: string;
    readonly toolName: string;
    state: ToolState;
    input?: unknown;
    /** The raw JSON of an input still streaming (a long `write`), live only. */
    inputText?: string;
    /** A hook rewrote the input (`tool-input-updated`): that is what runs, and
     * the model's original `tool-call`, which arrives after it, does not win. */
    inputRewritten?: boolean;
    output?: unknown;
    errorText?: string;
    subagent?: SubagentRun;
    /** Its place in its run's "Worked for 18s" (run-times.ts). */
    clock?: EntryClock;
}

export interface FilePart {
    readonly type: "file";
    readonly url: string;
    readonly mediaType: string;
}

/** loop's own blocks, as AI SDK `data-*` parts. */
export interface CompactionPart {
    readonly type: "data-compaction";
    data: {
        running: boolean;
        reason?: string;
        summary?: string;
        tokensBefore?: number;
        tokensAfter?: number;
        handoff?: string;
        error?: string;
        aborted?: boolean;
    };
}
export interface RecapPart {
    readonly type: "data-recap";
    data: { text: string };
}
export interface HookPart {
    readonly type: "data-hook";
    data: { text: string };
}
/**
 * oren caught an agent up on the thread ahead of the person's message — a
 * context handoff, after a switch of agents or a session that couldn't be
 * resumed. The text the agent got isn't kept; this says what it covered.
 */
export interface HandoffPart {
    readonly type: "data-handoff";
    data: HandoffData;
}
export interface HandoffData {
    /** "full": it had seen none of the thread; "delta": only what came since its last turn. */
    kind: "full" | "delta";
    /** The agents that answered what it missed, oldest first. */
    from: string[];
    /** The agent that was caught up. */
    to: string;
    /** Messages it was given, and older ones left out to fit. */
    messages: number;
    omitted: number;
    /** A compaction's summary stood in for the start. */
    summary: boolean;
}
/**
 * A command the person ran themselves with `!cmd`, in a terminal of the
 * thread's. Only the command: its output lives in that terminal, and the
 * agent is told about neither.
 */
export interface TerminalPart {
    readonly type: "data-terminal";
    data: TerminalRunData;
}
export interface TerminalRunData {
    /** The terminal the client opened for it, which the row opens again. */
    terminalId: string;
    command: string;
}
export interface RetryPart {
    readonly type: "data-retry";
    data: { attempt: number; max: number; reason: string };
}
export interface ErrorPart {
    readonly type: "data-error";
    data: { message: string };
}
export interface BranchSummaryPart {
    readonly type: "data-branch-summary";
    data: { summary: string };
}

/** One teammate, as a team card names them. */
export interface TeamPeerRef {
    readonly id: string;
    readonly title: string;
}

/** One piece of team mail on a card. */
export interface TeamMailItem {
    readonly id: number;
    readonly from: TeamPeerRef;
    readonly kind: "message" | "report" | "update";
    readonly text: string;
    readonly ts: number;
}

/**
 * Something the thread team wrote into this conversation (packages/core/src/
 * teams): a member's brief from its lead ("spawn"), or mail between threads
 * ("mail"). Opens a turn as the user message's only part, or — `midTurn` —
 * sits inside a reply where it reached the model between two steps.
 */
export interface TeamPart {
    readonly type: "data-team";
    data: {
        kind: "spawn" | "mail";
        /** Absent for mail between threads outside any team. */
        teamId?: string;
        /** spawn: the lead that started this thread. */
        from?: TeamPeerRef;
        /** spawn: this thread's title. */
        title?: string;
        /** spawn: the brief, as the thread received it. */
        text?: string;
        /** mail: what arrived. */
        mail?: TeamMailItem[];
        midTurn?: boolean;
    };
}

export type TranscriptPart =
    | TeamPart
    | TextPart
    | ReasoningPart
    | ToolPart
    | FilePart
    | CompactionPart
    | RecapPart
    | HookPart
    | HandoffPart
    | TerminalPart
    | RetryPart
    | ErrorPart
    | BranchSummaryPart;

export interface TranscriptMessage {
    readonly id: string;
    /** `system` carries markers that stand between turns: where a compaction
     * cut the model's memory, a branch summary. */
    readonly role: "user" | "assistant" | "system";
    parts: TranscriptPart[];
    metadata: {
        /** Epoch ms the message began. */
        createdAt: number;
        /** The user stopped the turn before it finished. */
        interrupted?: boolean;
        /** A user message that opened a `/btw` side thread: asked from this conversation. */
        btw?: TranscriptBtw;
        /**
         * The agent that answered (oren's agent id, `claude-code`): set on the
         * prompt that opens a turn and copied to its reply, so each reply keeps
         * the agent that wrote it after the picker moves to another.
         */
        agent?: string;
        /**
         * The transcript format the message was written in — see
         * TRANSCRIPT_FORMAT. Absent on messages from before formats existed,
         * which are format 1.
         */
        format?: number;
    };
}

/**
 * The shape of a message's parts as this build writes them. Bump it when a
 * change would make a stored turn draw wrong under the new renderer; the
 * renderer keeps one renderer per format, so old turns keep drawing the way
 * they were written.
 */
export const TRANSCRIPT_FORMAT = 1;

/** A message's format, counting messages from before formats as format 1. */
export function formatOf(message: TranscriptMessage): number {
    return message.metadata.format ?? 1;
}

/** Where a side question was asked from (core types.ts BtwMeta). */
export interface TranscriptBtw {
    readonly parentId: string;
    readonly parentTitle: string;
}

/** A checklist item, as the todo tool keeps it. */
export interface TranscriptTodo {
    readonly content: string;
    readonly status: string;
    readonly activeForm?: string;
}

/** A session's transcript at one point in its event stream. */
export interface Transcript {
    messages: TranscriptMessage[];
    /** A turn is running on the host. */
    running: boolean;
    /** The checklist as it stands — current state, not history. */
    todos: TranscriptTodo[];
    /** How full the agent's context window is, as it last reported. */
    context?: TranscriptContext | undefined;
    /**
     * Messages sent while a turn was running that the agent has not taken in
     * yet, oldest first. Each becomes an ordinary user message where the
     * agent picks it up. Live state only: never saved.
     */
    queued?: TranscriptQueued[];
}

/** A message waiting for the agent to take it in (see Transcript.queued). */
export interface TranscriptQueued {
    readonly id: string;
    readonly text: string;
    readonly createdAt: number;
    readonly agent?: string;
    /** Files of the images sent with it. */
    readonly images?: readonly string[];
}

/** The agent's context window: tokens in it now, and its size when known. */
export interface TranscriptContext {
    readonly used: number;
    readonly size?: number;
    /** The model the agent last reported running (Claude's `_meta._claude/model`). */
    readonly model?: string;
    /** What the last turn sent and got back, in tokens. */
    readonly lastTurn?: TranscriptTurnTokens;
    /** The agent whose window this is (`claude-code`): a thread can switch agents, and each has its own. */
    readonly agent?: string;
}

export interface TranscriptTurnTokens {
    readonly input: number;
    readonly output: number;
    readonly cacheRead: number;
    readonly cacheWrite: number;
    /** The part of `output` that was reasoning. */
    readonly reasoning: number;
}

/** One live event as the host sends it (`session.event`'s `part`). */
export interface TranscriptEvent {
    readonly type: string;
    readonly data?: unknown;
}

export function isToolPart(part: TranscriptPart): part is ToolPart {
    return part.type.startsWith("tool-");
}
