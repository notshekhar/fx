/** Splits SQL into words, names, strings and signs, the way Postgres or MySQL reads them. */
import type { DatabaseType } from "~/loop/databases";

export interface SqlToken {
  /** `name`: a quoted identifier; its `text` is without the quotes. */
  readonly kind: "word" | "name" | "string" | "comment" | "sign";
  readonly text: string;
  readonly from: number;
  readonly to: number;
}

const WORD = /[\p{L}\p{N}_$]+/uy;
const DOLLAR_TAG = /\$(?:[A-Za-z_][\w]*)?\$/y;

function matchAt(pattern: RegExp, sql: string, at: number): string | null {
  pattern.lastIndex = at;
  return pattern.exec(sql)?.[0] ?? null;
}

/** Past the closing quote, or the end of the text when it isn't closed. A doubled quote stands for one. */
function endOfQuoted(sql: string, at: number, backslash: boolean): number {
  const quote = sql[at];
  for (let i = at + 1; i < sql.length; i += 1) {
    if (backslash && sql[i] === "\\") i += 1;
    else if (sql[i] === quote) {
      if (sql[i + 1] !== quote) return i + 1;
      i += 1;
    }
  }
  return sql.length;
}

function endOfBlockComment(sql: string, at: number, nests: boolean): number {
  let depth = 0;
  for (let i = at; i < sql.length; i += 1) {
    const pair = sql.slice(i, i + 2);
    if (pair === "/*" && (depth === 0 || nests)) {
      depth += 1;
      i += 1;
    } else if (pair === "*/") {
      depth -= 1;
      i += 1;
      if (depth === 0) return i + 1;
    }
  }
  return sql.length;
}

function endOfLine(sql: string, at: number): number {
  const end = sql.indexOf("\n", at);
  return end < 0 ? sql.length : end;
}

/** The end of the comment starting at `at`, or null when none does. */
function endOfComment(sql: string, at: number, mysql: boolean): number | null {
  // MySQL reads `/*! … */` as code, not as a comment.
  if (sql.startsWith("/*", at)) return mysql && sql[at + 2] === "!" ? null : endOfBlockComment(sql, at, !mysql);
  // `5--3` is a sum in MySQL, whose `--` needs a space after it.
  if (sql.startsWith("--", at) && (!mysql || /^\s?$/.test(sql[at + 2] ?? ""))) return endOfLine(sql, at);
  return mysql && sql[at] === "#" ? endOfLine(sql, at) : null;
}

function quotedToken(sql: string, at: number, mysql: boolean, escaped: boolean): SqlToken {
  const quote = sql[at]!;
  const isName = quote === "`" || (quote === '"' && !mysql);
  const to = endOfQuoted(sql, at, !isName && (mysql || escaped));
  const closed = to - at > 1 && sql[to - 1] === quote;
  const text = sql.slice(at + 1, closed ? to - 1 : to).replaceAll(quote + quote, quote);
  return { kind: isName ? "name" : "string", text, from: at, to };
}

/** `$$ … $$` and `$tag$ … $tag$`: how Postgres quotes a function's body. */
function dollarString(sql: string, at: number): SqlToken | null {
  const tag = matchAt(DOLLAR_TAG, sql, at);
  if (!tag) return null;
  const end = sql.indexOf(tag, at + tag.length);
  const to = end < 0 ? sql.length : end + tag.length;
  return { kind: "string", text: sql.slice(at, to), from: at, to };
}

function tokenAt(sql: string, at: number, mysql: boolean, before: SqlToken | undefined): SqlToken {
  const comment = endOfComment(sql, at, mysql);
  if (comment !== null) return { kind: "comment", text: sql.slice(at, comment), from: at, to: comment };
  const char = sql[at]!;
  // `E'…'`: Postgres' string with backslash escapes.
  if (char === "'" || char === '"' || (mysql && char === "`")) {
    return quotedToken(sql, at, mysql, before?.to === at && /^e$/i.test(before.text));
  }
  const dollar = char === "$" && !mysql ? dollarString(sql, at) : null;
  if (dollar) return dollar;
  const word = matchAt(WORD, sql, at);
  const text = word ?? char;
  return { kind: word ? "word" : "sign", text, from: at, to: at + text.length };
}

export function sqlTokens(sql: string, type: DatabaseType): SqlToken[] {
  const tokens: SqlToken[] = [];
  for (let at = 0; at < sql.length; ) {
    if (/\s/.test(sql[at]!)) {
      at += 1;
      continue;
    }
    const token = tokenAt(sql, at, type === "mysql", tokens.at(-1));
    tokens.push(token);
    at = token.to;
  }
  return tokens;
}
