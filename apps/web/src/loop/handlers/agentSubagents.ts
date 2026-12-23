/**
 * Antigravity's subagents, drawn as subagent rows.
 *
 * Antigravity doesn't use ACP's child sessions (Claude and Codex do, see the
 * desktop's core/nativeSubagents.ts). It starts a subagent with an
 * `invoke_subagent` call that returns at once, then streams the subagent's
 * own calls into the parent's reply, each id prefixed with the subagent's
 * conversation id (`<uuid>:call_…`); the subagent reports back with a
 * `send_message` call (measured with antigravity 1.5.32, 2026-12-20). Left
 * as they are, those calls read as the parent's own work.
 *
 * Here each `invoke_subagent` becomes a `task` row, and the calls of the
 * subagent it started become that row's steps, its report the row's result.
 * Done when drawing, so threads saved before this read the same way.
 */
import { isToolPart, type SubagentRun, type ToolPart, type TranscriptPart } from "@loop/transcript";

import { generatedImageOf } from "../../lib/localImage";

const INVOKE_TOOL = "invoke_subagent";
const REPORT_TOOL = "send_message";
const SUBAGENT_CALL = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):/;

/** A part to draw, with its index in the message (row ids stay stable when parts are dropped). */
export interface PlacedPart {
  readonly index: number;
  readonly part: TranscriptPart;
}

type Input = Record<string, unknown>;

const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value : undefined);

interface Task {
  readonly task: ToolPart;
  readonly run: SubagentRun;
  /** Words of its role and prompt, to tell which subagent it started. */
  readonly words: ReadonlySet<string>;
  reported: boolean;
}

/** The reply's parts with Antigravity's subagents folded into their rows; unchanged for any other agent. */
export function groupAgentSubagents(parts: readonly TranscriptPart[], running: boolean): PlacedPart[] {
  const placed: PlacedPart[] = parts.map((part, index) => ({ index, part }));
  if (!parts.some((part) => isToolPart(part) && part.toolName === INVOKE_TOOL)) return placed;
  const tasks: Task[] = [];
  const out: (PlacedPart | null)[] = placed.map(({ index, part }) => {
    if (!isToolPart(part) || part.toolName !== INVOKE_TOOL) return { index, part };
    const task = taskOf(part);
    tasks.push(task);
    return { index, part: task.task };
  });
  const calls = subagentCalls(placed);
  const owners = matchSubagents(tasks, calls);
  for (const [subagent, members] of calls) {
    const owner = owners.get(subagent);
    if (!owner) continue;
    for (const { index, part } of members) {
      attach(owner, part);
      // A picture it made stays where it was made; the rest lives in its row.
      if (generatedImageOf({ name: part.toolName, output: typeof part.output === "string" ? part.output : undefined }) === null) out[index] = null;
    }
  }
  for (const task of tasks) settle(task, running);
  return out.filter((entry): entry is PlacedPart => entry !== null);
}

/** An `invoke_subagent` call as the `task` row it draws as. */
function taskOf(part: ToolPart): Task {
  const input = (part.input ?? {}) as Input;
  const agent = text(input.TypeName) ?? "subagent";
  const run: SubagentRun = { agent, steps: [], finished: false };
  const role = text(input.Role);
  const prompt = text(input.Prompt) ?? "";
  const task: ToolPart = {
    ...part,
    type: "tool-task",
    toolName: "task",
    input: { ...(role ? { description: role } : {}), agent, prompt },
    subagent: run,
  };
  return { task, run, words: wordsOf(`${role ?? ""} ${prompt}`), reported: false };
}

/** Each subagent's calls, by its conversation id, in the order the subagents first appear. */
function subagentCalls(placed: readonly PlacedPart[]): Map<string, { index: number; part: ToolPart }[]> {
  const calls = new Map<string, { index: number; part: ToolPart }[]>();
  for (const { index, part } of placed) {
    const subagent = isToolPart(part) ? SUBAGENT_CALL.exec(part.toolCallId)?.[1] : undefined;
    if (!subagent || !isToolPart(part)) continue;
    calls.set(subagent, [...(calls.get(subagent) ?? []), { index, part }]);
  }
  return calls;
}

/**
 * Which call started each subagent. Nothing links them and they can start
 * out of order (measured: three image subagents began 2-1-3), so each goes
 * to the call whose role and prompt share the most words with what it did —
 * words every candidate shares don't count — and the first free call on a tie.
 */
function matchSubagents(tasks: readonly Task[], calls: ReadonlyMap<string, readonly { part: ToolPart }[]>): Map<string, Task> {
  const free = [...tasks];
  const owners = new Map<string, Task>();
  for (const [subagent, members] of calls) {
    if (free.length === 0) break;
    const did = wordsOf(members.map(({ part }) => JSON.stringify(part.input ?? "")).join(" "));
    const shared = (word: string) => free.every((task) => task.words.has(word));
    const score = (task: Task) => [...did].filter((word) => task.words.has(word) && !shared(word)).length;
    const best = free.reduce((top, task) => (score(task) > score(top) ? task : top), free[0]!);
    free.splice(free.indexOf(best), 1);
    owners.set(subagent, best);
  }
  return owners;
}

function attach(owner: Task, part: ToolPart): void {
  if (part.toolName === REPORT_TOOL) {
    const report = text((part.input as Input | undefined)?.Message);
    if (report) owner.task.output = report;
    owner.reported = true;
  } else {
    owner.run.steps.push({ type: "tool", name: part.toolName, input: part.input });
  }
}

/** `invoke_subagent` returns at once: the subagent runs until it reports, or the turn ends. */
function settle({ task, run, reported }: Task, running: boolean): void {
  run.finished = reported || !running;
  if (run.finished) return;
  task.state = "input-available";
  const last = run.steps.at(-1);
  run.current = last?.type === "tool" ? last.name : "working";
}

function wordsOf(value: string): Set<string> {
  return new Set(value.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2));
}
