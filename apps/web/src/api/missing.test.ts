import { EMPTY_DRAFT, type KnownVariables, missingIn, paramProblems, type RequestDraft, row, variableProblem } from "@oren/api-client";
import { expect, it } from "vitest";

const known: KnownVariables = new Map(
  Object.entries({ host: "https://a.dev", token: "", base: "{{host}}/v{{version}}" }).map(([name, value]) => [name, { name, value, source: "local", secret: false }]),
);
const draft = (fields: Partial<RequestDraft>): RequestDraft => ({ ...EMPTY_DRAFT, type: "http", ...fields });

it("tells an undefined variable from an empty one, and looks inside values", () => {
  expect(variableProblem("host", known)).toBeNull();
  expect(variableProblem("nope", known)).toBe("nope isn't defined");
  expect(variableProblem("token", known)).toBe("token is empty");
  expect(variableProblem("base", known)).toBe("base needs version, which isn't defined");
});

it("says nothing before the variables are read, or about the process's own", () => {
  expect(variableProblem("nope", null)).toBeNull();
  expect(variableProblem("process.env.HOME", known)).toBeNull();
});

it("wants a value for each path param", () => {
  const problems = paramProblems([row("id"), row("org", "7"), row("team", "{{nope}}"), row("site", "{{host}}")], known);
  expect([...problems]).toEqual([["id", "id has no value"], ["team", "nope isn't defined"]]);
});

it("lists each missing thing once, with every part that needs it", () => {
  const found = missingIn(
    draft({
      url: "{{nope}}/:id",
      pathParams: [row("id")],
      headers: [row("X-A", "{{nope}}"), { ...row("X-Off", "{{off}}"), enabled: false }],
      auth: { mode: "bearer", token: "{{token}}", username: "{{unused}}", password: "" },
    }),
    known,
  );
  expect(found.map(({ kind, name, places }) => [kind, name, places])).toEqual([
    ["param", "id", ["params"]],
    ["variable", "nope", ["url", "headers"]],
    ["variable", "token", ["auth"]],
  ]);
});

it("reads only the body that is sent", () => {
  const body = { ...EMPTY_DRAFT.body, json: "{{inJson}}", text: "{{inText}}" };
  expect(missingIn(draft({ body: { ...body, mode: "json" } }), known).map(({ name }) => name)).toEqual(["inJson"]);
  expect(missingIn(draft({ body: { ...body, mode: "none" } }), known)).toEqual([]);
});
