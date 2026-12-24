import { describe, expect, it } from "vitest";

import { formatJson, jsonRows, LongNumber, parseJson } from "./json";

describe("formatJson", () => {
  it("lays JSON out without touching a value", () => {
    const text = '{"id":12345678901234567890,"s":"a,\\"b\\": {","empty":{},"none":[],"list":[1,{"a":null}]}';
    const laidOut = formatJson(text);
    expect(laidOut).toBe('{\n  "id": 12345678901234567890,\n  "s": "a,\\"b\\": {",\n  "empty": {},\n  "none": [],\n  "list": [\n    1,\n    {\n      "a": null\n    }\n  ]\n}');
    expect(formatJson(laidOut)).toBe(laidOut);
  });

  it("keeps variables that aren't quoted", () => {
    expect(formatJson('{"n":{{count}},"q":"{{name}}"}')).toBe('{\n  "n": {{count}},\n  "q": "{{name}}"\n}');
  });
});

describe("the tree", () => {
  it("shows long numbers digit for digit, and opens what was toggled", () => {
    const value = parseJson('{"id":12345678901234567890,"a":{"b":{"c d":[1]}}}')!;
    expect(jsonRows(value, new Set()).map(({ key }) => key)).toEqual([".id", ".a", ".a.b", '.a.b["c d"]']);
    expect(jsonRows(value, new Set(['.a.b["c d"]'])).map(({ key }) => key)).toEqual([".id", ".a", ".a.b", '.a.b["c d"]', '.a.b["c d"][0]']);
    expect(jsonRows(value, new Set([".a"])).map(({ key }) => key)).toEqual([".id", ".a"]);
    expect(jsonRows(value, new Set())[0]!.value).toEqual(new LongNumber("12345678901234567890"));
    expect(parseJson("{")).toBeUndefined();
  });
});
