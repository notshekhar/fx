/** JSON for reading: laid out without changing a character of its values, and as a tree. */

const INDENT = "  ";

/** The next string, `{{variable}}`, or run of other characters. */
const TOKEN = /"(?:[^"\\]|\\.)*"?|\{\{[^{}]*\}\}|[{}[\],:]|[^\s"{}[\],:]+/g;

/**
 * Puts every value on a line of its own. Works on the text, so long numbers,
 * repeated keys and `{{variables}}` come out as they went in.
 */
export function formatJson(text: string): string {
  const tokens = text.match(TOKEN) ?? [];
  const out: string[] = [];
  let depth = 0;
  const line = () => out.push("\n", INDENT.repeat(depth));
  for (const [at, token] of tokens.entries()) {
    if (token === "{" || token === "[") {
      const closes = tokens[at + 1] === (token === "{" ? "}" : "]");
      out.push(token);
      depth += 1;
      if (!closes) line();
    } else if (token === "}" || token === "]") {
      depth = Math.max(0, depth - 1);
      const opened = tokens[at - 1] === (token === "}" ? "{" : "[");
      if (!opened) line();
      out.push(token);
    } else if (token === ",") {
      out.push(token);
      line();
    } else {
      out.push(token === ":" ? ": " : token);
    }
  }
  return out.join("");
}

/** A number too long for JavaScript, as it was written. */
export class LongNumber {
  constructor(readonly text: string) {}
}

export type Json = null | boolean | number | string | LongNumber | readonly Json[] | { readonly [key: string]: Json };

const HAS_LONG_NUMBER = /\d{16}/;

/** Undefined for text that isn't JSON. */
export function parseJson(text: string): Json | undefined {
  try {
    if (!HAS_LONG_NUMBER.test(text)) return JSON.parse(text) as Json;
    const keepLong = (_key: string, value: unknown, context?: { source?: string }) =>
      typeof value === "number" && context?.source !== undefined && String(value) !== context.source && context.source.length > 15 ? new LongNumber(context.source) : value;
    return JSON.parse(text, keepLong as (key: string, value: unknown) => unknown) as Json;
  } catch {
    return undefined;
  }
}

export interface JsonRow {
  /** Its path below the root, as a script would write it after `response.json`. */
  readonly key: string;
  readonly depth: number;
  readonly open?: boolean;
  readonly name: string;
  readonly value: Json;
}

const entriesOf = (value: Json): readonly (readonly [string, Json])[] | null => {
  if (value === null || typeof value !== "object" || value instanceof LongNumber) return null;
  return Array.isArray(value) ? value.map((item: Json, index) => [String(index), item] as const) : Object.entries(value);
};

export function isBranch(value: Json): boolean {
  return (entriesOf(value)?.length ?? 0) > 0;
}

export function childPath(parent: string, name: string, inArray: boolean): string {
  if (inArray) return `${parent}[${name}]`;
  return /^[A-Za-z_$][\w$]*$/.test(name) ? `${parent}.${name}` : `${parent}[${JSON.stringify(name)}]`;
}

/** Below this deep a branch starts closed. */
const OPEN_DEPTH = 2;

/** `toggled`: the paths that are the other way round from how they start. */
export function jsonRows(value: Json, toggled: ReadonlySet<string>): JsonRow[] {
  const rows: JsonRow[] = [];
  const add = (parent: string, container: Json, depth: number) => {
    for (const [name, child] of entriesOf(container) ?? []) {
      const key = childPath(parent, name, Array.isArray(container));
      const open = isBranch(child) ? depth < OPEN_DEPTH !== toggled.has(key) : undefined;
      rows.push({ key, depth, name, value: child, ...(open === undefined ? {} : { open }) });
      if (open) add(key, child, depth + 1);
    }
  };
  add("", value, 0);
  return rows;
}
