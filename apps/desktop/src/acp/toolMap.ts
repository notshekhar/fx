/**
 * Agents name their tools their own way (Claude's `Read`, Codex's
 * `exec_command`). The renderer's tool rows, verb groups and edit diffs are
 * keyed on loop's tool vocabulary, so each call is reported under the loop
 * tool that does the same job, with its input reshaped to that tool's schema.
 *
 * `mapClaudeTool` and `unwrapShell` are loop's (packages/core/src/providers/
 * native-agents/tool-map.ts) — loop is the source of truth for the names.
 * Agents other than Claude are mapped from ACP's own description of the call
 * (its kind, locations and diff content), which every adapter fills in.
 */
import type { ToolCallContent, ToolCallLocation, ToolKind } from "@agentclientprotocol/sdk";

export interface MappedTool {
  readonly name: string;
  readonly input: unknown;
}

/** What the translator knows of a call when it maps it. */
export interface ToolCallFacts {
  /** The agent's own tool name (Claude's arrives in `_meta.claudeCode.toolName`). */
  readonly name: string | undefined;
  readonly kind: ToolKind | undefined;
  readonly title: string | undefined;
  readonly rawInput: unknown;
  readonly content: readonly ToolCallContent[];
  readonly locations: readonly ToolCallLocation[];
}

type Rec = Record<string, unknown>;
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);
const rec = (v: unknown): Rec => (v && typeof v === "object" ? (v as Rec) : {});

function defined(obj: Rec): Rec {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

/** Claude Code's tool names — every one Claude reports through the ACP adapter. */
const CLAUDE_TOOLS = new Set([
  "Read",
  "Bash",
  "Edit",
  "MultiEdit",
  "Write",
  "Grep",
  "Glob",
  "LS",
  "WebFetch",
  "WebSearch",
  "TodoWrite",
  "Task",
  "Agent",
  "ExitPlanMode",
]);

export function mapTool(facts: ToolCallFacts): MappedTool {
  if (facts.name && (CLAUDE_TOOLS.has(facts.name) || facts.name.startsWith("mcp__"))) {
    return mapClaudeTool(facts.name, facts.rawInput);
  }
  return mcpCallOf(facts.rawInput) ?? mapAcpTool(facts);
}

/**
 * An MCP call Codex reports as `kind: "execute"` with `rawInput: { server,
 * tool, arguments }` (codex-acp's McpToolReporter): named `server__tool`, as
 * Claude's are, so oren's own tools draw the same for every agent.
 */
function mcpCallOf(rawInput: unknown): MappedTool | null {
  const { server, tool, arguments: args } = rec(rawInput);
  if (typeof server !== "string" || typeof tool !== "string") return null;
  return { name: `${server}__${tool}`, input: args ?? {} };
}

export function mapClaudeTool(name: string, rawInput: unknown): MappedTool {
  const i = rec(rawInput);
  switch (name) {
    case "Read":
      return { name: "read", input: defined({ path: str(i.file_path), offset: num(i.offset), limit: num(i.limit) }) };
    case "Bash":
      return { name: "bash", input: defined({ command: str(i.command), description: str(i.description) }) };
    case "Edit":
      return {
        name: "edit",
        input: { path: str(i.file_path), edits: [{ oldText: str(i.old_string) ?? "", newText: str(i.new_string) ?? "" }] },
      };
    case "MultiEdit":
      return {
        name: "edit",
        input: {
          path: str(i.file_path),
          edits: (Array.isArray(i.edits) ? (i.edits as Rec[]) : []).map((e) => ({
            oldText: str(e.old_string) ?? "",
            newText: str(e.new_string) ?? "",
          })),
        },
      };
    case "Write":
      return { name: "write", input: { path: str(i.file_path), content: str(i.content) ?? "" } };
    case "Grep":
      return {
        name: "grep",
        input: defined({ pattern: str(i.pattern), path: str(i.path), glob: str(i.glob), ignoreCase: i["-i"] === true || undefined }),
      };
    case "Glob":
      return { name: "find", input: defined({ pattern: str(i.pattern), path: str(i.path) }) };
    case "LS":
      return { name: "ls", input: defined({ path: str(i.path) }) };
    case "WebFetch":
      return { name: "webfetch", input: defined({ url: str(i.url), prompt: str(i.prompt) }) };
    case "WebSearch":
      return { name: "websearch", input: defined({ query: str(i.query) }) };
    case "TodoWrite":
      return { name: "todo", input: { todos: Array.isArray(i.todos) ? i.todos : [] } };
    case "Task":
    case "Agent":
      return {
        name: "task",
        input: defined({ description: str(i.description), prompt: str(i.prompt), agent: str(i.subagent_type) }),
      };
    case "ExitPlanMode":
      return { name: "plan", input: defined({ plan: str(i.plan) }) };
    default:
      // mcp__server__tool → server__tool, the shape loop's MCP tools use.
      if (name.startsWith("mcp__")) return { name: name.slice("mcp__".length), input: rawInput ?? {} };
      return { name, input: rawInput ?? {} };
  }
}

/** A call described only by ACP: its kind, where it acts, and its diffs. */
function mapAcpTool(facts: ToolCallFacts): MappedTool {
  const input = rec(facts.rawInput);
  const path = facts.locations[0]?.path ?? str(input.path) ?? str(input.file_path);
  switch (facts.kind) {
    case "execute":
      return { name: "bash", input: defined({ command: unwrapShell(str(input.command) ?? facts.title ?? "") }) };
    case "read":
      return { name: "read", input: defined({ path }) };
    case "edit":
    case "delete":
    case "move":
      return mapAcpEdit(facts.content, path);
    case "search":
      return { name: "grep", input: defined({ pattern: str(input.pattern) ?? str(input.query) ?? facts.title, path }) };
    case "fetch": {
      const url = str(input.url);
      return url ? { name: "webfetch", input: { url } } : { name: "websearch", input: defined({ query: str(input.query) ?? facts.title }) };
    }
    default:
      return { name: facts.name ?? NAMELESS_TOOLS[facts.title ?? ""] ?? facts.kind ?? "tool", input: facts.rawInput ?? {} };
  }
}

/** Codex tools the adapter gives only a title. The window shows what an image tool makes, so it has to know one. */
const NAMELESS_TOOLS: Readonly<Record<string, string>> = { "Image generation": "image_generation" };

/** A diff is an edit of its file; a diff with no old text is the file written whole. */
function mapAcpEdit(content: readonly ToolCallContent[], fallbackPath: string | undefined): MappedTool {
  const diffs = content.flatMap((item) => (item.type === "diff" ? [item] : []));
  const first = diffs[0];
  if (!first) return { name: "edit", input: defined({ path: fallbackPath }) };
  if (diffs.length === 1 && (first.oldText === null || first.oldText === undefined)) {
    return { name: "write", input: { path: first.path, content: first.newText } };
  }
  return {
    name: "edit",
    input: {
      path: first.path,
      edits: diffs.filter((d) => d.path === first.path).map((d) => ({ oldText: d.oldText ?? "", newText: d.newText })),
    },
  };
}

/** `/bin/zsh -lc "ls -la"` → `ls -la`: Codex reports the shell wrapper it ran. */
export function unwrapShell(command: string): string {
  const m = /^\S*\/(?:ba|z)?sh\s+-l?c\s+(["'])([^]*)\1$/.exec(command.trim());
  if (!m) return command;
  const body = m[2] ?? "";
  return m[1] === '"' ? body.replace(/\\(["\\$`])/g, "$1") : body;
}
