/** Where in the editor a refused statement went wrong. */
import type { ErrorResult } from "./api";
import type { SqlStatement } from "./sqlStatements";

export interface ErrorRange {
  readonly from: number;
  readonly to: number;
}

/** The word at `at`, or the one sign there. */
const lengthOfWord = (text: string, at: number) => /^[\p{L}\p{N}_$]+/u.exec(text.slice(at))?.[0].length ?? 1;

function rangeInText(text: string, { position, line }: ErrorResult): ErrorRange | null {
  if (position !== null) {
    // Postgres counts characters, JavaScript half of an emoji too.
    const at = [...text].slice(0, position).join("").length;
    // A statement that ended too soon goes wrong right after its last character.
    const from = Math.min(at, text.length - 1);
    return { from, to: from + lengthOfWord(text, from) };
  }
  if (line === null) return null;
  const lines = text.split("\n");
  const from = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
  return { from, to: from + (lines[line - 1]?.length ?? 0) };
}

/** Null when the database didn't say, or the script isn't the one that ran any more. */
export function errorRange(sql: string, statement: SqlStatement, error: ErrorResult): ErrorRange | null {
  if (sql.slice(statement.from, statement.to) !== statement.text) return null;
  const range = rangeInText(statement.text, error);
  if (!range || range.to <= range.from) return null;
  return { from: statement.from + range.from, to: statement.from + range.to };
}
