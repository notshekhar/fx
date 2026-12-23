/**
 * Runs of work — thoughts and tool calls between two things the model said —
 * as one muted sentence, Delta's way: `Ran 2 commands, read a file, thought`.
 *
 * What a run is (which calls join, which keep their own row) is loop's rule,
 * ported from its CLI (`verb-group.ts`, `transcript-folds.ts`). How a run
 * reads is Delta's, recorded from its window on 2026-12-18 and used by pi's
 * clone too: verb phrases in first-seen order, no duration, no colour for a
 * failure.
 */

import { generatedImageOf } from "../../lib/localImage";
import { loopHandoffOf, loopTerminalOf, loopThinkingOf, loopToolOf } from "./loopEntry";
import { SUBTHREAD_START_TOOL } from "./subthreadTools";

/** A kind's grammar: the phrase a run says it with, for a count of calls. */
export interface VerbGroupKind {
  readonly phrase: (count: number) => string;
  /** Whether a call of this kind joins a run at all. False keeps it as its own row. */
  readonly folds: boolean;
}

/** "a command" / "2 commands": an article for one, the number for more. */
const counted =
  (verb: string, one: string, many: string) =>
  (count: number): string =>
    count === 1 ? `${verb} ${one}` : `${verb} ${count} ${many}`;

/** "searched" / "searched 3 times": for verbs that need no object. */
const times =
  (verb: string) =>
  (count: number): string =>
    count === 1 ? verb : count === 2 ? `${verb} twice` : `${verb} ${count} times`;

/** MCP and extension calls read the same: one phrase, so their counts merge. */
const CALLED_TOOLS = counted("called", "a tool", "tools");

const KIND = {
  file: { phrase: counted("read", "a file", "files"), folds: true },
  skill: { phrase: counted("used", "a skill", "skills"), folds: true },
  dir: { phrase: counted("listed", "a folder", "folders"), folds: true },
  search: { phrase: times("searched"), folds: true },
  web: { phrase: counted("fetched", "a page", "pages"), folds: true },
  memory: { phrase: times("checked memory"), folds: true },
  // A subagent is a thread of its own (it opens from its row), so its row
  // stays where the agent started it rather than folding into a count.
  subagent: { phrase: counted("ran", "a subagent", "subagents"), folds: false },
  data: { phrase: counted("ran", "a query", "queries"), folds: true },
  todo: { phrase: times("updated the todos"), folds: true },
  command: { phrase: counted("ran", "a command", "commands"), folds: true },
  shell: { phrase: times("checked a shell"), folds: true },
  mcp: { phrase: CALLED_TOOLS, folds: true },
  extension: { phrase: CALLED_TOOLS, folds: true },
  edit: { phrase: counted("made", "an edit", "edits"), folds: true },
  // A question folds once answered; while it waits it is running, and so
  // stays on screen under its run's header.
  ask: { phrase: counted("asked", "a question", "questions"), folds: true },
  // Things the user reads rather than skims keep their own rows.
  plan: { phrase: times("planned"), folds: false },
  // A subthread's start carries the chip that opens it: never folded away.
  subthread: { phrase: counted("started", "a subthread", "subthreads"), folds: false },
  // oren's own tools draw something of their own (an artifact, a setting, a
  // thread), so each keeps its row where the agent called it.
  oren: { phrase: counted("used", "an oren tool", "oren tools"), folds: false },
  // oren's guides only brief the agent (how to draw UI, which models a
  // subthread can use): nothing to show, so they fold, named for what they are.
  orenGuide: { phrase: counted("read", "oren's guide", "oren's guides"), folds: true },
} as const satisfies Record<string, VerbGroupKind>;

export type VerbGroupKindId = keyof typeof KIND;

/** loop's builtin tools. Anything absent is somebody else's tool. */
const BUILTIN: Record<string, VerbGroupKindId> = {
  read: "file",
  skill: "skill",
  ls: "dir",
  tree: "dir",
  glob: "search",
  grep: "search",
  find: "search",
  websearch: "search",
  webfetch: "web",
  memory: "memory",
  task: "subagent",
  todo: "todo",
  bash: "command",
  shells: "shell",
  edit: "edit",
  write: "edit",
  sql: "data",
  ask: "ask",
  plan: "plan",
  enter_plan_mode: "plan",
  exit_plan_mode: "plan",
};

/**
 * The two tools whose INPUT is the deliverable — a plan document the user has
 * to read before deciding. Neither ever folds into a count.
 */
export function isPlanSurface(toolName: string): boolean {
  return toolName === "plan" || toolName === "exit_plan_mode";
}

/** oren's MCP server is `oren`, so its tools arrive as `oren__<tool>`. */
const OREN_TOOL_PREFIX = "oren__";

/** oren's tools that only brief the agent: nothing to show, so they fold like any call. */
const OREN_BRIEFING_TOOLS: ReadonlySet<string> = new Set(["oren__ui_guide", "oren__thread_agents"]);

function isOrenToolName(toolName: string): boolean {
  return toolName.startsWith(OREN_TOOL_PREFIX) && !OREN_BRIEFING_TOOLS.has(toolName);
}

/** MCP tools arrive namespaced as `server__tool`. */
function isMcpToolName(toolName: string): boolean {
  return toolName.includes("__");
}

/** The kind id for a tool name — see the layering note in the CLI module. */
export function kindIdOf(toolName: string): VerbGroupKindId {
  const builtin = BUILTIN[toolName];
  if (builtin) return builtin;
  if (toolName === SUBTHREAD_START_TOOL) return "subthread";
  if (OREN_BRIEFING_TOOLS.has(toolName)) return "orenGuide";
  if (isOrenToolName(toolName)) return "oren";
  // Not ours: say where it came from and nothing more.
  return isMcpToolName(toolName) ? "mcp" : "extension";
}

export function kindOf(toolName: string): VerbGroupKind {
  return KIND[kindIdOf(toolName)];
}

/** Whether a call of this tool joins a run at all. */
export function foldsEagerly(toolName: string): boolean {
  return kindOf(toolName).folds;
}

/** One entry a run counts: a thought, or a tool call. */
export type GroupMember =
  | { readonly kind: "thought" }
  | { readonly kind: "tool"; readonly toolName: string };

const THOUGHT_PHRASE = times("thought");

/**
 * What a run did, as one sentence: one phrase per kind in first-seen order —
 * `Ran 2 commands, read a file, thought`. MCP and extension calls are both
 * just tools here; where they came from is in the open run.
 */
export function runSentence(members: readonly GroupMember[]): string {
  const counts = new Map<VerbGroupKind["phrase"], number>();
  for (const member of members) {
    const phrase =
      member.kind === "thought" ? THOUGHT_PHRASE : KIND[kindIdOf(member.toolName)].phrase;
    counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
  }
  const sentence = [...counts].map(([phrase, count]) => phrase(count)).join(", ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

/** The shape of a tool call this module needs to place it in a run. */
export interface GroupableTool {
  readonly name: string;
  readonly isError: boolean;
  readonly isPartial: boolean;
  readonly interrupted?: boolean;
  readonly output?: string;
}

/** Whether a call joins a run: everything but the surfaces the user reads (plan rows). */
export function joinsRun(tool: GroupableTool): boolean {
  // A call that made an image shows it: the picture is the result, not a count.
  return !isPlanSurface(tool.name) && foldsEagerly(tool.name) && generatedImageOf(tool) === null;
}

/** How a work-log item takes part in a run. */
export type RunItem =
  | { readonly kind: "tool"; readonly tool: GroupableTool }
  | { readonly kind: "thought"; readonly streaming: boolean };

type LoopCarrier = Parameters<typeof loopToolOf>[0];

/** A work-log entry as a run sees it: a thought, a call, or null for anything else. */
export function workRunItemOf(entry: LoopCarrier): RunItem | null {
  const thinking = loopThinkingOf(entry);
  if (thinking) {
    // A blank settled thought draws nothing, so it must not count either.
    if (thinking.text.trim() === "" && !thinking.streaming) return null;
    return { kind: "thought", streaming: thinking.streaming };
  }
  const tool = loopToolOf(entry);
  return tool ? { kind: "tool", tool } : null;
}

/** Whether a work-log entry joins a run rather than breaking it. */
export function joinsWorkRun(entry: LoopCarrier): boolean {
  const item = workRunItemOf(entry);
  return item !== null && (item.kind === "thought" || joinsRun(item.tool));
}

/**
 * Whether a work-log entry is one of oren's own surfaces — an artifact, a
 * subthread, a subagent, a setting, a generated image, a context handoff, a
 * command the person ran in a terminal. Those
 * stay on screen where they happened, even in a turn folded behind "Worked
 * for 12s".
 */
export function staysVisibleInFold(entry: LoopCarrier): boolean {
  if (loopHandoffOf(entry) || loopTerminalOf(entry)) return true;
  const tool = loopToolOf(entry);
  if (!tool) return false;
  const kind = kindIdOf(tool.name);
  return kind === "oren" || kind === "subthread" || kind === "subagent" || generatedImageOf(tool) !== null;
}

export type WorkRun<T> =
  | { readonly kind: "single"; readonly item: T }
  | {
      readonly kind: "group";
      readonly items: readonly T[];
      /** The items still running (or cut off) — what a closed group shows under its header. */
      readonly shown: readonly T[];
      /** Whether a member is still running. */
      readonly running: boolean;
      /** What the run did, as its header reads. */
      readonly sentence: string;
    };

/**
 * Fold a list of work-log items into runs, in order — the terminal's rule:
 * thoughts and calls between two answers are one run; a run folds once it
 * holds a call (a lone thought keeps its own row); a call or thought still
 * running is counted AND stays on screen under the header.
 *
 * Use `workRunItemOf` as `runItemOf` for the work log.
 *
 * `runItemOf` returns null for anything that is not a thought or a joining
 * call (an approval, a hook line, a plan) — those break a run, because a
 * header that swallowed them would be describing work that is not there.
 */
export function groupWorkRuns<T>(
  items: readonly T[],
  runItemOf: (item: T) => RunItem | null,
): Array<WorkRun<T>> {
  const runs: Array<WorkRun<T>> = [];
  let open: { item: T; run: RunItem }[] = [];

  const close = (): void => {
    if (open.length === 0) return;
    if (open.some(({ run }) => run.kind === "tool")) {
      runs.push({
        kind: "group",
        items: open.map(({ item }) => item),
        shown: open.filter(({ run }) => showsUnderHeader(run)).map(({ item }) => item),
        running: open.some(({ run }) => isRunning(run)),
        sentence: runSentence(
          open.map(({ run }) =>
            run.kind === "thought"
              ? { kind: "thought" as const }
              : { kind: "tool" as const, toolName: run.tool.name },
          ),
        ),
      });
    } else {
      for (const { item } of open) runs.push({ kind: "single", item });
    }
    open = [];
  };

  for (const item of items) {
    const run = runItemOf(item);
    if (run && (run.kind === "thought" || joinsRun(run.tool))) {
      open.push({ item, run });
      continue;
    }
    close();
    runs.push({ kind: "single", item });
  }
  close();
  return runs;
}

function isRunning(run: RunItem): boolean {
  return run.kind === "thought" ? run.streaming : run.tool.isPartial;
}

/** A call cut off by the turn ending stays visible too — the terminal shows it the same way. */
function showsUnderHeader(run: RunItem): boolean {
  return isRunning(run) || (run.kind === "tool" && run.tool.interrupted === true);
}
