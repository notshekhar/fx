/**
 * oren tool calls made from "code mode".
 *
 * Some agents never call an MCP tool directly: they write a short script —
 * `const r = await tools.oren.thread_start({ … }); return r;` — and run it
 * through a code tool of their own, so oren only saw a generic script row where
 * its own card belonged. Each harness names that tool its own way (opencode
 * `execute`, Codex `exec`, loop `code`) and spells oren's tools its own way, so
 * neither is matched by name: any call whose input holds a script that calls
 * exactly one oren tool is shown as that tool. The script's result is the oren
 * tool's answer unchanged.
 */
import type { LoopToolEntry } from "./loopEntry";

/**
 * `tools.<path>(` where the path names oren's server: `oren.x` (opencode),
 * `mcp__oren__x` (Codex, Claude), `oren__x` (loop), `oren_x` (opencode's server_tool).
 * Scripts kept from before the rename say `fx`.
 */
const TOOL_CALL = /\btools\s*\.\s*([A-Za-z_][\w$]*(?:\s*\.\s*[A-Za-z_][\w$]*)?)\s*\(/g;
const OREN_PATH = /^(?:mcp__)?(?:oren|fx)(?:__|_|\s*\.\s*)(\w+)$/;

/**
 * Calls that are never scripts: a shell command can merely mention
 * `tools.oren.…`, and an MCP tool (oren's own included) can carry such text as
 * content — an artifact about code mode is not a call to it.
 */
function cannotBeScript(toolName: string): boolean {
  return toolName === "bash" || toolName.includes("__");
}

/** A script that failed: opencode reports it as a normal result starting with this. */
const SCRIPT_ERROR = /^\s*Error:/;

interface ScriptCall {
  readonly script: string;
  readonly tool: string;
  readonly argsAt: number;
}

/** The script in a call's input — whichever string field calls one oren tool — and that call. */
export function scriptCallOf(args: Record<string, unknown>): ScriptCall | null {
  for (const value of Object.values(args)) {
    const call = typeof value === "string" ? singleOrenToolIn(value) : null;
    if (call) return { script: value as string, ...call };
  }
  return null;
}

/** The one oren tool a script calls, or null when it calls none or several. */
export function singleOrenToolIn(script: string): { readonly tool: string; readonly argsAt: number } | null {
  const calls = [...script.matchAll(TOOL_CALL)].flatMap((call) => {
    const tool = OREN_PATH.exec(call[1] ?? "")?.[1];
    return tool ? [{ tool, argsAt: call.index + call[0].length }] : [];
  });
  const names = new Set(calls.map((call) => call.tool));
  return names.size === 1 ? (calls[0] ?? null) : null;
}

/** The `{ … }` written right after `at`, with strings and templates skipped over, or null. */
function objectLiteralAt(script: string, at: number): string | null {
  const start = script.indexOf("{", at);
  if (start === -1 || script.slice(at, start).trim() !== "") return null;
  let depth = 0;
  let quote: string | null = null;
  for (let index = start; index < script.length; index++) {
    const char = script[index];
    if (quote) {
      if (char === "\\") index++;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return script.slice(start, index + 1);
  }
  return null;
}

/**
 * The call's arguments when they are written as plain data. A script that
 * passes variables or template strings yields `{}`; the card then reads what
 * it needs from the result instead.
 */
export function literalArgs(script: string, argsAt: number): Record<string, unknown> {
  const literal = objectLiteralAt(script, argsAt);
  if (!literal || literal.includes("`")) return {};
  const json = literal
    .replace(/'((?:[^'\\]|\\.)*)'/g, (_match, body: string) => JSON.stringify(body.replace(/\\'/g, "'")))
    .replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":')
    .replace(/,\s*([}\]])/g, "$1");
  try {
    const value: unknown = JSON.parse(json);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The oren tool a code-mode call really made, drawn as that tool; null for any other call. */
export function unwrapCodeModeOrenCall(tool: LoopToolEntry): LoopToolEntry | null {
  const call = cannotBeScript(tool.name) ? null : scriptCallOf(tool.args);
  if (!call) return null;
  return {
    ...tool,
    name: `oren__${call.tool}`,
    args: literalArgs(call.script, call.argsAt),
    isError: tool.isError || (!tool.isPartial && SCRIPT_ERROR.test(tool.output ?? "")),
  };
}
