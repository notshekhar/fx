/**
 * One turn's ACP updates, as loop's transcript events.
 *
 * ACP streams a turn as content chunks and tool-call snapshots; loop's
 * renderer and reducer read `text-delta`, `reasoning-*`, `tool-*` and
 * `todo-update` events (see packages/transcript). The translation is
 * stateful only where ACP leaves something implicit: a reasoning block has
 * no end marker (it ends when anything else starts), and a tool call arrives
 * first without its input, which comes in a later update.
 *
 * Only what draws in the thread is translated. Usage, titles, modes and
 * commands are session state, read by the runtime from the same updates.
 */
import type { ContentBlock, SessionUpdate, ToolCall, ToolCallContent, ToolCallUpdate } from "@agentclientprotocol/sdk";
import type { TranscriptEvent } from "@oren/transcript";

import { IMAGE_TOOL, type ImageFinder } from "./generatedImages.js";
import { imageOutput, type SaveImages } from "./imageOutput.js";
import { mapTool, type ToolCallFacts } from "./toolMap.js";

/** A call as the updates so far describe it. */
interface CallState {
  facts: ToolCallFacts;
  /** The input last reported to the renderer, to send a change only once. */
  reportedInput: string | undefined;
  /** Shell output streamed in `_meta` (Codex), for calls with no other output. */
  streamedOutput: string;
  settled: boolean;
  /** When the call was announced: a file it saved is no older. */
  readonly startedAt: number;
}

type Rec = Record<string, unknown>;

/** What Markdown needs between two paragraphs. */
const PARAGRAPH_BREAK = "\n\n";

export interface TranslatorOptions {
  /** The agent whose updates these are; its context readings carry it. */
  readonly agentId?: string;
  /** Compaction the person asked for draws as "manual"; the agent's own as "auto". */
  readonly compactionReason?: "manual" | "auto";
  /** Finds the file an image tool saved, for an agent that reports none (generatedImages.ts). */
  readonly findImage?: ImageFinder;
  /** Keeps the images a tool returns as files (imageOutput.ts); without it the output only names their type. */
  readonly saveImages?: SaveImages;
}

/**
 * The context window's fill (ACP `used`/`size`), whose it is, and the model
 * Claude names in `_meta`. The cost and plan limits are the channel's. Needs
 * no turn: a reading can arrive between turns (Claude's idle compaction).
 */
export function contextUsageEvents(
  update: Extract<SessionUpdate, { sessionUpdate: "usage_update" }>,
  agentId: string | undefined,
): TranscriptEvent[] {
  if (typeof update.used !== "number") return [];
  const model = update._meta?.["_claude/model"];
  return [
    {
      type: "context-usage",
      data: {
        used: update.used,
        ...(typeof update.size === "number" ? { size: update.size } : {}),
        ...(typeof model === "string" && model ? { model } : {}),
        ...(agentId ? { agent: agentId } : {}),
      },
    },
  ];
}

export class TurnTranslator {
  readonly #calls = new Map<string, CallState>();
  readonly #agentId: string | undefined;
  readonly #compactionReason: "manual" | "auto";
  readonly #findImage: ImageFinder | undefined;
  readonly #saveImages: SaveImages | undefined;
  #reasoning = false;
  /** The message whose text is being written; undefined once a tool or a thought came after it. */
  #writing: { readonly messageId: string | undefined } | undefined;

  constructor(options: TranslatorOptions = {}) {
    this.#agentId = options.agentId;
    this.#compactionReason = options.compactionReason ?? "auto";
    this.#findImage = options.findImage;
    this.#saveImages = options.saveImages;
  }

  /** The name a call of this turn is drawn under (`oren__settings_set`), once it has been announced. */
  toolNameOf(toolCallId: string): string | undefined {
    const state = this.#calls.get(toolCallId);
    return state ? mapTool(state.facts).name : undefined;
  }

  translate(update: SessionUpdate): TranscriptEvent[] {
    switch (update.sessionUpdate) {
      case "agent_message_chunk":
        return this.#text(update.content, update.messageId ?? undefined);
      case "agent_thought_chunk":
        return this.#thought(update.content);
      case "tool_call":
        return [...this.#endReasoning(), ...this.#toolCall(update)];
      case "tool_call_update":
        return this.#toolCallUpdate(update);
      case "plan":
        return [{ type: "todo-update", data: { items: update.entries.map(({ content, status }) => ({ content, status })) } }];
      case "compaction_update":
        return this.#compaction(update.status, update.summary ?? [], update.error ?? undefined);
      case "usage_update":
        return contextUsageEvents(update, this.#agentId);
      case "notice":
        return [{ type: "hook-message", data: update.description ? `${update.title}: ${update.description}` : update.title }];
      default:
        return [];
    }
  }

  /** Closes what the turn left open. Calls left unsettled are the reducer's to interrupt. */
  finish(): TranscriptEvent[] {
    return this.#endReasoning();
  }

  #text(content: ContentBlock, messageId: string | undefined): TranscriptEvent[] {
    if (content.type !== "text" || !content.text) return [];
    const gap = this.#startsNextMessage(messageId) ? PARAGRAPH_BREAK : "";
    this.#writing = { messageId };
    return [...this.#endReasoning(), { type: "text-delta", data: gap + content.text }];
  }

  /**
   * Whether this text is another message right under the last one. Both end up
   * in one text block, which would run "…until you ask.The next…" together.
   */
  #startsNextMessage(messageId: string | undefined): boolean {
    const above = this.#writing?.messageId;
    return above !== undefined && messageId !== undefined && above !== messageId;
  }

  #thought(content: ContentBlock): TranscriptEvent[] {
    if (content.type !== "text" || !content.text) return [];
    this.#writing = undefined;
    const start: TranscriptEvent[] = this.#reasoning ? [] : [{ type: "reasoning-start" }];
    this.#reasoning = true;
    return [...start, { type: "reasoning-delta", data: content.text }];
  }

  #endReasoning(): TranscriptEvent[] {
    if (!this.#reasoning) return [];
    this.#reasoning = false;
    return [{ type: "reasoning-end" }];
  }

  #toolCall(call: ToolCall): TranscriptEvent[] {
    this.#writing = undefined;
    const state: CallState = {
      facts: {
        name: agentToolName(call) ?? undefined,
        kind: call.kind,
        title: call.title,
        rawInput: call.rawInput,
        content: call.content ?? [],
        locations: call.locations ?? [],
      },
      reportedInput: undefined,
      streamedOutput: "",
      settled: false,
      startedAt: Date.now(),
    };
    this.#calls.set(call.toolCallId, state);
    const { name } = mapTool(state.facts);
    return [
      { type: "tool-input-start", data: { toolCallId: call.toolCallId, toolName: name } },
      ...this.#reportInput(call.toolCallId, state),
      ...this.#settle(call.toolCallId, state, call),
    ];
  }

  #toolCallUpdate(update: ToolCallUpdate): TranscriptEvent[] {
    const state = this.#calls.get(update.toolCallId);
    if (!state) {
      // A call from an earlier turn reporting on itself — a background
      // command's output or exit — is the shell tracker's news, not a row.
      if (!describesCall(update)) return [];
      // A call this turn never announced: treat the update as the announcement.
      return this.#toolCall({ ...update, title: update.title ?? "" } as ToolCall);
    }
    const { facts } = state;
    state.facts = {
      name: agentToolName(update) ?? facts.name,
      kind: update.kind ?? facts.kind,
      title: update.title ?? facts.title,
      rawInput: hasInput(update.rawInput) ? update.rawInput : facts.rawInput,
      content: update.content ?? facts.content,
      locations: update.locations ?? facts.locations,
    };
    state.streamedOutput += terminalDelta(update);
    return [...this.#reportInput(update.toolCallId, state), ...this.#settle(update.toolCallId, state, update)];
  }

  /**
   * `tool-call` once the input is known, `tool-input-updated` if it changes
   * after. A call that settles before any input is reported with what it has.
   */
  #reportInput(toolCallId: string, state: CallState, force = false): TranscriptEvent[] {
    if (!force && !hasInput(state.facts.rawInput) && !hasDiff(state.facts.content)) return [];
    const { name, input } = mapTool(state.facts);
    const serialized = JSON.stringify(input);
    if (serialized === state.reportedInput) return [];
    const type = state.reportedInput === undefined ? "tool-call" : "tool-input-updated";
    state.reportedInput = serialized;
    return [{ type, data: { toolCallId, toolName: name, input } }];
  }

  #settle(toolCallId: string, state: CallState, update: ToolCall | ToolCallUpdate): TranscriptEvent[] {
    if (state.settled || (update.status !== "completed" && update.status !== "failed")) return [];
    state.settled = true;
    const input = state.reportedInput === undefined ? this.#reportInput(toolCallId, state, true) : [];
    const output = this.#imageOutput(toolCallId, state, update) ?? (outputOf(update, state) || this.#savedImage(state));
    if (update.status === "failed") {
      return [...input, { type: "tool-error", data: { toolCallId, error: output || "The tool failed" } }];
    }
    return [...input, { type: "tool-result", data: { toolCallId, output } }];
  }

  #imageOutput(toolCallId: string, state: CallState, update: ToolCall | ToolCallUpdate): string | null {
    return (
      imageOutput(update.rawOutput, toolCallId, this.#saveImages) ??
      imageOutput(update.content ?? state.facts.content, toolCallId, this.#saveImages)
    );
  }

  /** The image an image tool saved without saying so: its path is the call's output. */
  #savedImage(state: CallState): string {
    if (!this.#findImage || state.facts.name !== IMAGE_TOOL) return "";
    const imageName = (state.facts.rawInput as { ImageName?: unknown } | undefined)?.ImageName;
    return typeof imageName === "string" ? (this.#findImage(imageName, state.startedAt) ?? "") : "";
  }

  #compaction(status: string, summary: readonly ContentBlock[], error: string | undefined): TranscriptEvent[] {
    if (status === "in_progress") return [{ type: "compact-start", data: { reason: this.#compactionReason } }];
    const text = summary.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
    if (status === "completed") return [{ type: "compact-end", data: text ? { summary: text } : {} }];
    if (status === "cancelled") return [{ type: "compact-end", data: { aborted: true } }];
    return [{ type: "compact-end", data: { error: error ?? "Compaction failed" } }];
  }
}

/** The agent's own tool name: Claude's adapter puts it in `_meta`, others in `name`. */
function agentToolName(call: ToolCall | ToolCallUpdate): string | null | undefined {
  const claude = (call._meta?.["claudeCode"] as Rec | undefined)?.["toolName"];
  return typeof claude === "string" ? claude : call.name;
}

/** Whether an update says what a call is, rather than only how its terminal is doing. */
function describesCall(update: ToolCallUpdate): boolean {
  return Boolean(update.title || update.kind || hasInput(update.rawInput) || update.content?.length);
}

/** Adapters announce a call with `rawInput: {}` and fill it in later. */
function hasInput(rawInput: unknown): boolean {
  return rawInput !== undefined && rawInput !== null && (typeof rawInput !== "object" || Object.keys(rawInput).length > 0);
}

function hasDiff(content: readonly ToolCallContent[]): boolean {
  return content.some((item) => item.type === "diff");
}

/** Codex streams a command's output in `_meta.terminal_output_delta`. */
function terminalDelta(update: ToolCallUpdate): string {
  const delta = (update._meta?.["terminal_output_delta"] as Rec | undefined)?.["data"];
  return typeof delta === "string" ? delta : "";
}

/**
 * What a call produced, as text. `rawOutput` is the tool's own output;
 * `content` is the adapter's rendering of it (Claude fences it in ``` for
 * display), so it is the fallback, and Codex's streamed shell output last.
 */
function outputOf(update: ToolCall | ToolCallUpdate, state: CallState): string {
  if (typeof update.rawOutput === "string") return update.rawOutput;
  const mcp = mcpResultText(update.rawOutput);
  if (mcp !== null) return mcp;
  const text = (update.content ?? state.facts.content)
    .flatMap((item) => (item.type === "content" && item.content.type === "text" ? [item.content.text] : []))
    .join("\n");
  if (text) return text;
  if (state.streamedOutput) return state.streamedOutput;
  return update.rawOutput === undefined || update.rawOutput === null ? "" : JSON.stringify(update.rawOutput);
}

/**
 * An MCP call's result as Codex reports it, `{ result: { content }, error }`
 * (codex-acp's McpToolReporter), as the text Claude's adapter hands over for
 * the same call; null when the output isn't one.
 */
function mcpResultText(rawOutput: unknown): string | null {
  if (!rawOutput || typeof rawOutput !== "object" || !("result" in rawOutput) || !("error" in rawOutput)) return null;
  const { result, error } = rawOutput as { result: unknown; error: unknown };
  if (error) {
    const message = typeof error === "string" ? error : (error as Rec)["message"];
    return typeof message === "string" ? message : JSON.stringify(error);
  }
  const content = (result as Rec | null)?.["content"];
  if (!Array.isArray(content)) return null;
  return content.flatMap((block) => (block?.type === "text" && typeof block.text === "string" ? [block.text] : [])).join("\n");
}
