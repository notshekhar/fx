/**
 * The filters and paging oren's list tools share (`artifact_list`, `thread_list`):
 * every filter optional, results newest first — or best match first when
 * searching — and a page at a time, with a cursor for the next one.
 */
import { optionalString } from "../../core/handlers/table.js";

/** A page an agent can read in one go without flooding its context. */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
/** Lines of a grep hit shown per item, and how much of each line. */
const MAX_GREP_LINES = 5;
const MAX_LINE_CHARS = 200;

export interface ListQuery {
  /** Every thread in this folder, instead of only the calling thread's. */
  readonly cwd?: string;
  readonly search?: string;
  readonly grep?: RegExp;
  readonly updatedAfter?: number;
  readonly updatedBefore?: number;
  readonly limit: number;
  readonly offset: number;
}

/** How a list tool describes itself: what `cwd` does for it, and what its search reads besides the title. */
export interface ListSchemaText {
  readonly cwd: string;
  readonly body: string;
}

/** The input schema properties every list tool takes. */
export function listQuerySchema({ cwd, body }: ListSchemaText) {
  return {
    cwd: { type: "string", description: cwd },
    search: {
      type: "string",
      description: `Fuzzy search over the title and ${body}: every word must appear (a title word may be abbreviated, letters in order). Best match first.`,
    },
    grep: {
      type: "string",
      description: `A regular expression matched line by line against ${body}; each hit comes back with its matching lines.`,
    },
    updated_after: { type: "string", description: "Only those updated at or after this ISO 8601 date or time." },
    updated_before: { type: "string", description: "Only those updated before this ISO 8601 date or time." },
    limit: { type: "number", description: `Page size, ${DEFAULT_LIMIT} by default, at most ${MAX_LIMIT}.` },
    cursor: { type: "string", description: "The next_cursor a previous call returned, for the page after it." },
  } as const;
}

function dateOf(args: Record<string, unknown>, key: string): number | undefined {
  const text = optionalString(args, key);
  if (text === undefined) return undefined;
  const at = Date.parse(text);
  if (Number.isNaN(at)) throw new Error(`${key} must be an ISO 8601 date or time, e.g. 2026-12-18 or 2026-12-18T09:30`);
  return at;
}

/** A pattern the agent wrote; one that isn't valid regex is searched for literally. */
function patternOf(text: string): RegExp {
  try {
    return new RegExp(text);
  } catch {
    return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  }
}

function limitOf(value: unknown): number {
  if (value === undefined) return DEFAULT_LIMIT;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) throw new Error("limit must be a positive number");
  return Math.min(Math.floor(value), MAX_LIMIT);
}

/** The cursor is the next page's offset; anything else is a cursor this tool never gave. */
function offsetOf(cursor: string | undefined): number {
  if (cursor === undefined) return 0;
  const offset = Number(cursor);
  if (!Number.isInteger(offset) || offset < 0) throw new Error("cursor must be a next_cursor from an earlier call");
  return offset;
}

export function listQueryOf(args: Record<string, unknown>): ListQuery {
  const cwd = optionalString(args, "cwd");
  const search = optionalString(args, "search")?.trim();
  const grep = optionalString(args, "grep");
  const updatedAfter = dateOf(args, "updated_after");
  const updatedBefore = dateOf(args, "updated_before");
  return {
    ...(cwd ? { cwd } : {}),
    ...(search ? { search } : {}),
    ...(grep ? { grep: patternOf(grep) } : {}),
    ...(updatedAfter === undefined ? {} : { updatedAfter }),
    ...(updatedBefore === undefined ? {} : { updatedBefore }),
    limit: limitOf(args["limit"]),
    offset: offsetOf(optionalString(args, "cursor")),
  };
}

/** What a list matches against. `body` is read only when a search or grep needs it. */
export interface Searchable {
  readonly title: string;
  readonly updatedAt: number;
  readonly body: () => string;
}

/** Whether `word`'s letters appear in `text` in order: "hlpg" in "hello page". */
function isSubsequence(word: string, text: string): boolean {
  let at = 0;
  for (const letter of text) if (letter === word[at]) at += 1;
  return at === word.length;
}

/**
 * How well `query` matches, or null when a word matches nowhere. A word in the
 * title outweighs one only in the body; an abbreviated title word counts least
 * of the title matches.
 */
export function fuzzyScore(query: string, title: string, body: () => string): number | null {
  const titleText = title.toLowerCase();
  let bodyText: string | undefined;
  let score = 0;
  for (const word of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    if (titleText.includes(word)) score += 3;
    else if (word.length > 1 && isSubsequence(word, titleText)) score += 2;
    else if ((bodyText ??= body().toLowerCase()).includes(word)) score += 1;
    else return null;
  }
  return score;
}

export interface GrepLine {
  readonly line: number;
  readonly text: string;
}

export function grepLines(text: string, pattern: RegExp): GrepLine[] {
  const hits: GrepLine[] = [];
  for (const [index, line] of text.split("\n").entries()) {
    if (!pattern.test(line)) continue;
    hits.push({ line: index + 1, text: line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line });
    if (hits.length === MAX_GREP_LINES) break;
  }
  return hits;
}

export interface ListMatch<T> {
  readonly item: T;
  readonly grep?: readonly GrepLine[];
}

interface Scored<T> extends ListMatch<T> {
  readonly score: number;
  readonly updatedAt: number;
}

function matchOne<T>(item: T, of: Searchable, query: ListQuery): Scored<T> | null {
  if (query.updatedAfter !== undefined && of.updatedAt < query.updatedAfter) return null;
  if (query.updatedBefore !== undefined && of.updatedAt >= query.updatedBefore) return null;
  let body: string | undefined;
  const readBody = () => (body ??= of.body());
  const score = query.search ? fuzzyScore(query.search, of.title, readBody) : 0;
  if (score === null) return null;
  if (!query.grep) return { item, score, updatedAt: of.updatedAt };
  const grep = grepLines(readBody(), query.grep);
  return grep.length === 0 ? null : { item, score, updatedAt: of.updatedAt, grep };
}

export interface ListPage<T> {
  readonly items: readonly ListMatch<T>[];
  readonly total: number;
  /** Pass back as `cursor` for the next page; null on the last one. */
  readonly next_cursor: string | null;
}

/** Filters, orders (best match, then newest) and cuts out one page. */
export function listPage<T>(items: readonly T[], query: ListQuery, searchable: (item: T) => Searchable): ListPage<T> {
  const matches = items
    .map((item) => matchOne(item, searchable(item), query))
    .filter((match): match is Scored<T> => match !== null)
    .sort((left, right) => right.score - left.score || right.updatedAt - left.updatedAt);
  const end = query.offset + query.limit;
  return {
    items: matches.slice(query.offset, end).map(({ item, grep }) => (grep ? { item, grep } : { item })),
    total: matches.length,
    next_cursor: end < matches.length ? String(end) : null,
  };
}
