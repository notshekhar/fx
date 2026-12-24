/** Requests to YAML and back: a save must change only what the person changed. */
import { describe, expect, test } from "bun:test";

import { row, withParams, withUrl, type RequestDraft } from "@oren/api-client";

import { readRequest, writeRequest } from "./requestFile.js";
import { readEnvironment, readScope, writeEnvironment, writeScope } from "./scopeFile.js";
import { YamlFile } from "./yaml.js";

const FILE = `# Kept by hand
info:
  name: Create user
  type: http
  seq: 3


http:
  method: POST
  url: "{{host}}/users/:team?draft=true"
  headers:
    - name: X-Version
      value: 1.10
      description: which API   # a note
    - name: X-Off
      value: 'yes'
      disabled: true
  params:
    - name: team
      value: '7'
      type: path
    - name: draft
      value: "true"
      type: query
  body:
    type: json
    data: |-
      {
        "name": "{{name}}"
      }
  auth: inherit

# Scripts below
runtime:
  scripts:
    - type: before-request
      code: |-
        ping.vars.set("name", "Ana");
    - type: hooks
      code: other()
  assertions:
    - expression: res.status
      operator: eq
      value: "201"

settings:
  timeout: 0
  followRedirects: true
`;

function edited(source: string, change: (draft: RequestDraft) => RequestDraft): string {
  const file = new YamlFile(source);
  writeRequest(file, change(readRequest(file, "file")));
  return file.toString();
}

/** The lines that differ, as a diff would show them. */
function changedLines(before: string, after: string): string[] {
  const [old, now] = [before.split("\n"), after.split("\n")];
  return [...old.filter((line) => !now.includes(line)).map((line) => `-${line}`), ...now.filter((line) => !old.includes(line)).map((line) => `+${line}`)];
}

describe("a request file", () => {
  test("reads every part", () => {
    const draft = readRequest(new YamlFile(FILE), "file");
    expect(draft).toMatchObject({ name: "Create user", type: "http", seq: 3, method: "POST", auth: { mode: "inherit" }, scripts: { pre: 'ping.vars.set("name", "Ana");' } });
    expect(draft.headers.map(({ name, value, enabled }) => [name, value, enabled])).toEqual([["X-Version", "1.10", true], ["X-Off", "yes", false]]);
    expect(draft.pathParams).toMatchObject([{ name: "team", value: "7" }]);
    expect(draft.params).toMatchObject([{ name: "draft", value: "true" }]);
    expect(draft.body).toMatchObject({ mode: "json", json: '{\n  "name": "{{name}}"\n}' });
  });

  test("saved unchanged is the same bytes", () => {
    expect(edited(FILE, (draft) => draft)).toBe(FILE);
    const odd = `info: {name: A, type: http}\nhttp:\n    url: x\n    headers:\n    - {name: a, value: b}\n`;
    expect(edited(odd, (draft) => draft).replace("method: GET", "")).toContain("info: {name: A, type: http}\n");
  });

  test("a changed value changes its own line", () => {
    expect(changedLines(FILE, edited(FILE, (draft) => ({ ...draft, method: "PUT" })))).toEqual(["-  method: POST", "+  method: PUT"]);
    const url = edited(FILE, (draft) => withUrl(draft, "{{host}}/people/:team?draft=true"));
    expect(changedLines(FILE, url)).toEqual(['-  url: "{{host}}/users/:team?draft=true"', '+  url: "{{host}}/people/:team?draft=true"']);
    const script = edited(FILE, (draft) => ({ ...draft, scripts: { ...draft.scripts, pre: "one();\ntwo();" } }));
    expect(changedLines(FILE, script)).toEqual(['-        ping.vars.set("name", "Ana");', "+        one();", "+        two();"]);
    expect(script).toContain("# Scripts below\nruntime:");
  });

  test("a renamed row keeps what oren doesn't show; text that looks like a number is quoted", () => {
    const saved = edited(FILE, (draft) => ({ ...draft, headers: [{ ...draft.headers[0]!, name: "X-Api" }, row("X-Count", "42")] }));
    expect(saved).toContain("    - name: X-Api\n      value: 1.10\n      description: which API # a note\n    - name: X-Count\n      value: \"42\"\n");
    expect(saved).not.toContain("X-Off");
  });

  test("new sections come after a blank line, and empty ones go", () => {
    const saved = edited(FILE, (draft) => ({ ...draft, docs: "Hello", headers: [], params: [], pathParams: [], url: "x" }));
    expect(saved).toEndWith("  followRedirects: true\n\ndocs: |-\n  Hello\n");
    expect(saved).not.toContain("headers:");
    expect(saved).not.toContain("params:");
  });

  test("switching the body type and back to files keeps the other listed files", () => {
    const source = `info:\n  name: Up\nhttp:\n  url: x\n  body:\n    type: file\n    data:\n      - filePath: a.bin\n        contentType: ''\n        selected: true\n      - filePath: b.bin\n        contentType: image/png\n        selected: false\n`;
    const saved = readRequest(new YamlFile(edited(source, (draft) => ({ ...draft, body: { ...draft.body, filePath: "b.bin", fileContentType: "image/png" } }))), "");
    expect(saved.body).toMatchObject({ mode: "file", filePath: "b.bin", fileContentType: "image/png" });
    expect(edited(source, (draft) => ({ ...draft, body: { ...draft.body, filePath: "c.bin" } }))).toContain("filePath: a.bin");
  });

  test("multipart files are a list in the file and @file(…) in the editor", () => {
    const source = `info:\n  name: Up\nhttp:\n  url: x\n  body:\n    type: multipart-form\n    data:\n      - name: photo\n        type: file\n        value:\n          - a.png\n          - b.png\n        contentType: image/png\n`;
    const draft = readRequest(new YamlFile(source), "");
    expect(draft.body.multipart[0]!.value).toBe("@file(a.png|b.png)");
    const saved = edited(source, (current) => ({ ...current, body: { ...current.body, multipart: [{ ...current.body.multipart[0]!, value: "@file(c.png)" }] } }));
    expect(saved).toContain("        value:\n          - c.png\n");
    expect(saved).toContain("contentType: image/png");
  });

  test("examples keep the mock's settings and unknown fields", () => {
    const source = `info:\n  name: E\nhttp:\n  url: x\nexamples:\n  - name: Found\n    description: kept\n    response:\n      status: 200\n      body:\n        type: json\n        data: "{}"\n    mock:\n      delay: 120\n      when:\n        - in: query\n          name: status\n          value: active\n`;
    const [example] = readRequest(new YamlFile(source), "").examples;
    expect(example).toMatchObject({ name: "Found", status: 200, delayMs: 120, rules: [{ source: "query", name: "status", value: "active" }] });
    const saved = edited(source, (draft) => ({ ...draft, examples: [{ ...draft.examples[0]!, delayMs: 0, isDefault: true }] }));
    expect(saved).toContain("description: kept");
    expect(saved).toContain("default: true");
    expect(saved).not.toContain("delay:");
  });

  test("a broken file is refused rather than overwritten", () => {
    expect(() => new YamlFile("info:\n  name: [a\nhttp:")).toThrow("isn't valid YAML");
  });
});

test("a query that is only in the URL is in the table, and outlives an edit of it", () => {
  const draft = readRequest(new YamlFile("http:\n  url: https://a.dev/x?q=1&page=2\n  params:\n    - name: page\n      value: '2'\n"), "X");
  expect(draft.params.map(({ name, value }) => [name, value])).toEqual([["page", "2"], ["q", "1"]]);
  expect(withParams(draft, [...draft.params, row("sort", "asc")]).url).toBe("https://a.dev/x?page=2&q=1&sort=asc");
});

test("a folder writes auth only when it says something", () => {
  const file = new YamlFile("");
  writeScope(file, "folder", { ...readScope(file, "folder", "Users"), headers: [row("X-Team", "a")] });
  expect(file.toString()).toBe("info:\n  name: Users\n  type: folder\n\nrequest:\n  headers:\n    - name: X-Team\n      value: a\n");
});

test("a secret's value never reaches the environment's file", () => {
  const file = new YamlFile("name: Local\nvariables:\n  - name: host\n    value: http://localhost\n");
  const { name, variables } = readEnvironment(file, "");
  writeEnvironment(file, { name, variables: [...variables, { ...row("token", "s3cret"), secret: true }] });
  expect(file.toString()).toBe("name: Local\nvariables:\n  - name: host\n    value: http://localhost\n  - name: token\n    secret: true\n");
});
