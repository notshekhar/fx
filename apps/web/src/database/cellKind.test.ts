import { expect, it } from "vitest";

import { cellKind, isNumericType, jsonParts } from "./cellKind";

it("goes by the column's type, and by the value where there is none", () => {
  expect(cellKind("numeric(10,2)", "3.50")).toBe("number");
  expect(cellKind("timestamptz", "2026-01-01 00:00:00+00")).toBe("date");
  expect(cellKind("interval", "3 days")).toBe("date");
  expect(cellKind("integer[]", "{1,2}")).toBe("text");
  expect(cellKind("varchar", "2024")).toBe("text");
  expect(cellKind("", "2024")).toBe("number");
  // SQLite: text in a number column, and dates and JSON in text ones.
  expect(cellKind("INTEGER", "n/a")).toBe("text");
  expect(cellKind("TEXT", "2026-12-23")).toBe("date");
  expect(cellKind("TEXT", '{"a": 1}')).toBe("json");
  expect(cellKind("text", "[draft] hello")).toBe("text");
  expect([isNumericType("bigint"), isNumericType("interval"), isNumericType("integer[]")]).toEqual([true, false, false]);
});

it("splits JSON into its parts and loses nothing, cut off or not", () => {
  const whole = '{"a\\"b": [1, -2.5e3, null], "c": "x: y"}';
  expect(jsonParts(whole).filter(({ kind }) => kind !== "sign")).toEqual([
    { kind: "key", text: '"a\\"b"' },
    { kind: "number", text: "1" },
    { kind: "number", text: "-2.5e3" },
    { kind: "literal", text: "null" },
    { kind: "key", text: '"c"' },
    { kind: "string", text: '"x: y"' },
  ]);
  for (const text of [whole, whole.slice(0, 5), `${whole.slice(0, 38)}…`]) expect(jsonParts(text).map((part) => part.text).join("")).toBe(text);
});
