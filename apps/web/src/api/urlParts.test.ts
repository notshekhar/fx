import { expect, it } from "vitest";

import { urlParts } from "./urlParts";

const read = (url: string) => urlParts(url).map(({ from, to, kind }) => [kind, url.slice(from, to)]);

it("tells path params, query names and values apart", () => {
  expect(read("https://a.dev:8080/users/:id/:post-id?draft=1&q&x=a=b#top")).toEqual([
    ["mark", "https://"],
    ["path-param", ":id"],
    ["path-param", ":post-id"],
    ["mark", "?"],
    ["query-name", "draft"],
    ["mark", "="],
    ["query-value", "1"],
    ["mark", "&"],
    ["query-name", "q"],
    ["mark", "&"],
    ["query-name", "x"],
    ["mark", "="],
    ["query-value", "a=b"],
    ["mark", "#top"],
  ]);
});

it("leaves what is inside a variable alone", () => {
  expect(read("{{base?x}}/:id")).toEqual([["path-param", ":id"]]);
  expect(read("{{base}}/time/10:30?a={{b&c}}")).toEqual([["mark", "?"], ["query-name", "a"], ["mark", "="], ["query-value", "{{b&c}}"]]);
  expect(read("")).toEqual([]);
});
