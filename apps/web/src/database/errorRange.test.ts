import { expect, it } from "vitest";

import { errorRange } from "./errorRange";
import { splitStatements } from "./sqlStatements";

const sql = "SELECT 1;\nSELECT '😀',\n nope FROM t";
const statement = splitStatements(sql, "postgres")[1]!;
const error = { kind: "error", message: "", hint: null, position: null, line: null } as const;
const marked = (at: { position?: number; line?: number }, script = sql) => {
  const range = errorRange(script, statement, { ...error, ...at });
  return range && script.slice(range.from, range.to);
};

it("marks the word a position names, or the line", () => {
  expect(marked({ position: 13 })).toBe("nope");
  expect(marked({ line: 2 })).toBe(" nope FROM t");
  expect(marked({ position: 999 })).toBe("t");
  expect(marked({})).toBeNull();
  expect(marked({ position: 13 }, sql.replace("nope", "ok"))).toBeNull();
});
