/** Finding the statements in a script, and the ones worth asking about before they run. */
import type { DatabaseType } from "~/loop/databases";

import { sqlTokens, type SqlToken } from "./sqlTokens";

export interface SqlStatement {
  /** Without the comments before it and the `;` after it. */
  readonly text: string;
  readonly from: number;
  readonly to: number;
  /** Past the `;`: a caret up to here is in this statement. */
  readonly end: number;
}

/** mysql's own client command for a routine whose body has `;` in it. */
const DELIMITER_LINE = /^[ \t]*delimiter[ \t]+(\S+)[ \t]*$/gim;

interface Stretch {
  readonly from: number;
  readonly to: number;
  readonly delimiter: string;
}

/** The script cut at its `DELIMITER` lines, each stretch with the delimiter it uses. */
function stretches(sql: string, type: DatabaseType): Stretch[] {
  const found: Stretch[] = [];
  let from = 0;
  let delimiter = ";";
  if (type === "mysql") {
    for (const line of sql.matchAll(DELIMITER_LINE)) {
      found.push({ from, to: line.index, delimiter });
      from = line.index + line[0].length;
      delimiter = line[1]!;
    }
  }
  return [...found, { from, to: sql.length, delimiter }];
}

/** Where a statement ends in `tokens`: each token that starts the delimiter. */
function isDelimiter(sql: string, token: SqlToken, delimiter: string): boolean {
  return token.kind !== "string" && token.kind !== "name" && token.kind !== "comment" && sql.startsWith(delimiter, token.from);
}

/**
 * Whether a SQLite trigger goes on past this `;`: its body is statements of
 * their own, up to an `END` that comes right after a `;`.
 */
function isInsideTrigger(words: readonly string[]): boolean {
  return /^CREATE (TEMP |TEMPORARY )?TRIGGER /.test(words.slice(0, 4).join(" ")) && words.slice(-2).join(" ") !== "; END";
}

function statementsIn(sql: string, type: DatabaseType, { from, to, delimiter }: Stretch): SqlStatement[] {
  const statements: SqlStatement[] = [];
  const part = sql.slice(from, to);
  let first: number | null = null;
  let last = 0;
  let resumeAt = 0;
  let words: string[] = [];
  const finish = (end: number) => {
    if (first !== null) statements.push({ text: part.slice(first, last), from: from + first, to: from + last, end: from + end });
    first = null;
    words = [];
  };
  for (const token of sqlTokens(part, type)) {
    if (token.from < resumeAt) continue;
    if (type === "sqlite" && token.kind !== "comment") {
      if (token.text === ";" && isInsideTrigger(words)) {
        words.push(";");
        continue;
      }
      words.push(token.text.toUpperCase());
    }
    if (isDelimiter(part, token, delimiter)) {
      resumeAt = token.from + delimiter.length;
      finish(resumeAt);
    } else if (token.kind !== "comment") {
      first ??= token.from;
      last = token.to;
    }
  }
  finish(last);
  return statements;
}

export function splitStatements(sql: string, type: DatabaseType): SqlStatement[] {
  return stretches(sql, type).flatMap((stretch) => statementsIn(sql, type, stretch));
}

/** The statement the caret is in or just after, else the next one, else the last. */
export function statementAt(statements: readonly SqlStatement[], caret: number): SqlStatement | null {
  return statements.find((statement) => caret <= statement.end) ?? statements.at(-1) ?? null;
}

const wordsOf = (text: string, type: DatabaseType) =>
  sqlTokens(text, type).flatMap((token) => (token.kind === "word" ? [token.text.toUpperCase()] : []));

/** Why a statement deserves a question first, or null. */
export function riskOf(text: string, type: DatabaseType): string | null {
  const words = wordsOf(text, type);
  const [verb, object] = words;
  if ((verb === "UPDATE" || verb === "DELETE") && !words.includes("WHERE")) {
    return verb === "UPDATE" ? "This changes every row in the table: it has no WHERE." : "This deletes every row in the table: it has no WHERE.";
  }
  if (verb === "TRUNCATE") return "This empties the table.";
  if (verb === "DROP" && object) return `This drops the ${object.toLowerCase()} for good.`;
  return null;
}

/** Whether the statement changes what the explorer shows. */
export function changesSchema(text: string, type: DatabaseType): boolean {
  return /^(CREATE|ALTER|DROP|RENAME|COMMENT)$/.test(wordsOf(text, type)[0] ?? "");
}
