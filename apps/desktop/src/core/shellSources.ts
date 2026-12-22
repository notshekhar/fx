/**
 * How each agent says a command went to the background — and, when it does,
 * that it ended. Every agent says it its own way, so each gets a small
 * reader; the tracker (shells.ts) runs them all on every update, and each
 * only recognises its own agent's shapes.
 *
 * Measured 2026-12-21:
 * - Claude (claude-agent-acp 0.118.1): the PostToolUse hook's `toolResponse`
 *   carries `backgroundTaskId` and `backgroundOutputPath`; since oren asks for
 *   the terminal extension, a `terminal_exit` arrives on the call when the
 *   command really ends.
 * - opencode (2.6.5): the shell call's `rawInput` has `background: true`, and
 *   its result text names the PID and the output file. Nothing is sent when
 *   the command ends — the tracker watches the PID instead.
 * - Grok Build (1.0.117): the call's result `rawOutput` is
 *   `{type: "BackgroundTaskStarted", task_id, output_file, command}`; the end
 *   comes on Grok's own `_x.ai/session/update` as `task_completed` (with the
 *   exit code) and as a `background_tasks` list with each task's status.
 * - Antigravity (1.5.32) has none: its command stays a running tool call,
 *   and the turn waits for it.
 */
import type { SessionUpdate } from "@agentclientprotocol/sdk";

export type ShellNews =
  | {
      readonly kind: "started";
      /** The tool call that started it. */
      readonly id: string;
      readonly command: string;
      readonly description?: string;
      readonly outputPath?: string;
      /** For an agent that never says the command ended: the tracker watches this. */
      readonly pid?: number;
    }
  | { readonly kind: "ended"; readonly id: string; readonly exitCode: number | null };

export interface ShellSource {
  observe(update: ToolUpdate): ShellNews | undefined;
  /** An update on the agent's own extension method (AgentEvents.agentUpdate). */
  observeAgentUpdate?(update: Rec): readonly ShellNews[];
}

export type ToolUpdate = Extract<SessionUpdate, { sessionUpdate: "tool_call" | "tool_call_update" }>;

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => (value && typeof value === "object" ? (value as Rec) : {});
const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** What a command call said about itself before anyone knew it was a shell. */
interface Candidate {
  command?: string;
  description?: string;
  background?: boolean;
}

/** Remembers each call's command as its input streams in; updates repeat or omit fields. */
class Candidates {
  readonly #byId = new Map<string, Candidate>();

  note(id: string, input: Rec): Candidate {
    const candidate = this.#byId.get(id) ?? {};
    const command = str(input["command"]);
    const description = str(input["description"]);
    if (command !== undefined) candidate.command = command;
    if (description !== undefined) candidate.description = description;
    if (input["background"] === true) candidate.background = true;
    this.#byId.set(id, candidate);
    return candidate;
  }

  take(id: string): Candidate {
    const candidate = this.#byId.get(id) ?? {};
    this.#byId.delete(id);
    return candidate;
  }
}

export class ClaudeShells implements ShellSource {
  readonly #candidates = new Candidates();

  observe(update: ToolUpdate): ShellNews | undefined {
    const meta = rec(update._meta);
    const claude = rec(meta["claudeCode"]);
    if (claude["toolName"] === "Bash") this.#candidates.note(update.toolCallId, rec(update.rawInput));
    const exit = rec(meta["terminal_exit"]);
    if (Object.keys(exit).length > 0) {
      return { kind: "ended", id: update.toolCallId, exitCode: typeof exit["exit_code"] === "number" ? exit["exit_code"] : null };
    }
    const response = rec(claude["toolResponse"]);
    if (typeof response["backgroundTaskId"] !== "string") return undefined;
    const { command = "", description } = this.#candidates.take(update.toolCallId);
    const outputPath = str(response["backgroundOutputPath"]);
    return {
      kind: "started",
      id: update.toolCallId,
      command,
      ...(description ? { description } : {}),
      ...(outputPath ? { outputPath } : {}),
    };
  }
}

/** "PID: 36394" and "Output is streaming to: <path>" in opencode's result text. */
const OPENCODE_PID = /^PID: (\d+)$/m;
const OPENCODE_OUTPUT = /^Output is streaming to: (.+)$/m;

export class OpencodeShells implements ShellSource {
  readonly #candidates = new Candidates();

  observe(update: ToolUpdate): ShellNews | undefined {
    if (update.kind !== undefined && update.kind !== null && update.kind !== "execute") return undefined;
    const candidate = this.#candidates.note(update.toolCallId, rec(update.rawInput));
    if (update.status !== "completed" && update.status !== "failed") return undefined;
    // The call is over either way: nothing more will be said about its input.
    const { command = "", description } = this.#candidates.take(update.toolCallId);
    const text = candidate.background && update.status === "completed" ? resultText(update) : "";
    const pid = OPENCODE_PID.exec(text)?.[1];
    if (!pid) return undefined;
    const outputPath = OPENCODE_OUTPUT.exec(text)?.[1]?.trim();
    return {
      kind: "started",
      id: update.toolCallId,
      command,
      pid: Number(pid),
      ...(description ? { description } : {}),
      ...(outputPath ? { outputPath } : {}),
    };
  }
}

export class GrokShells implements ShellSource {
  /** Grok names a task by its own id when it ends; the shell is keyed by its tool call. */
  readonly #callByTask = new Map<string, string>();

  observe(update: ToolUpdate): ShellNews | undefined {
    const output = rec(update.rawOutput);
    const taskId = str(output["task_id"]);
    if (output["type"] !== "BackgroundTaskStarted" || !taskId) return undefined;
    this.#callByTask.set(taskId, update.toolCallId);
    const outputPath = str(output["output_file"]);
    return {
      kind: "started",
      id: update.toolCallId,
      command: str(output["command"]) ?? "",
      ...(outputPath ? { outputPath } : {}),
    };
  }

  observeAgentUpdate(update: Rec): readonly ShellNews[] {
    if (update["sessionUpdate"] === "task_completed") {
      const task = rec(update["task_snapshot"]);
      return this.#ended(str(task["task_id"]), task["exit_code"]);
    }
    if (update["sessionUpdate"] === "background_tasks" && Array.isArray(update["tasks"])) {
      return update["tasks"]
        .map(rec)
        .filter((task) => task["status"] !== "running")
        .flatMap((task) => this.#ended(str(task["task_id"]), task["exit_code"]));
    }
    return [];
  }

  #ended(taskId: string | undefined, exitCode: unknown): ShellNews[] {
    const id = taskId ? this.#callByTask.get(taskId) : undefined;
    if (!id) return [];
    this.#callByTask.delete(taskId!);
    return [{ kind: "ended", id, exitCode: typeof exitCode === "number" ? exitCode : null }];
  }
}

function resultText(update: ToolUpdate): string {
  return (update.content ?? [])
    .map((block) => (block.type === "content" && block.content.type === "text" ? block.content.text : ""))
    .join("\n");
}

/** Every agent's reader; each ignores the others' updates. */
export function allShellSources(): ShellSource[] {
  return [new ClaudeShells(), new OpencodeShells(), new GrokShells()];
}
