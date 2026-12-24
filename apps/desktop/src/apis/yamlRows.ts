/** The parts requests, folders and collections share: tables, auth and scripts, to YAML and back. */
import { NO_AUTH, filledRows, type Auth, type Row, type Scripts } from "@oren/api-client";
import { isMap, isSeq, YAMLMap, YAMLSeq } from "yaml";

import { at, bare, block, isTrue, itemsOf, list, put, string, textOf, type YamlNode } from "./yaml.js";

/** A multipart value that stands for files: `@file(a.png|b.png)`. */
export const FILES = /^@file\((.*)\)$/s;

function valueText(value: YamlNode): string {
  if (isSeq(value)) return `@file(${itemsOf(value).map((entry) => textOf(entry) ?? "").join("|")})`;
  // `{ type: number, data: "1" }` is a typed value.
  return textOf(value) ?? textOf(at(value, "data")) ?? "";
}

export function readRow(node: YamlNode, origin: number): Row {
  const contentType = textOf(at(node, "contentType"));
  return {
    name: textOf(at(node, "name")) ?? "",
    value: valueText(at(node, "value")),
    enabled: !isTrue(at(node, "disabled")),
    ...(contentType ? { contentType } : {}),
    origin,
  };
}

export function readRows(node: YamlNode): Row[] {
  return itemsOf(node).map(readRow);
}

export function writeRow(entry: YAMLMap, { name, value, enabled }: Row): void {
  put(entry, "name", string(name, at(entry, "name")));
  const old = at(entry, "value");
  if (isMap(old)) put(old as unknown as YAMLMap, "data", string(value, at(old, "data")));
  else put(entry, "value", string(value, old));
  put(entry, "disabled", enabled ? undefined : bare(true, at(entry, "disabled")));
}

export function writeRows(old: YamlNode, rows: readonly Row[]): YamlNode {
  return list(old, filledRows(rows), writeRow);
}

function writePart(entry: YAMLMap, row: Row): void {
  const files = FILES.exec(row.value)?.[1];
  if (files === undefined) {
    if (isSeq(at(entry, "value"))) put(entry, "value", undefined);
    writeRow(entry, row);
    put(entry, "type", string("text", at(entry, "type")));
    return;
  }
  const old = at(entry, "value");
  const before = valueText(old);
  writeRow(entry, { ...row, value: "" });
  put(entry, "type", string("file", at(entry, "type")));
  const paths = new YAMLSeq();
  for (const path of files.split("|").filter(Boolean)) paths.items.push(string(path));
  put(entry, "value", isSeq(old) && before === row.value ? old : paths);
}

/** Multipart parts, whose value may be a list of files. */
export function writeParts(old: YamlNode, rows: readonly Row[]): YamlNode {
  return list(old, filledRows(rows), writePart);
}

export function readAuth(node: YamlNode, whenMissing: string): Auth {
  const mode = textOf(node) ?? textOf(at(node, "type"));
  return {
    ...NO_AUTH,
    mode: mode || whenMissing,
    token: textOf(at(node, "token")) ?? "",
    username: textOf(at(node, "username")) ?? "",
    password: textOf(at(node, "password")) ?? "",
  };
}

const AUTH_FIELDS = { bearer: ["token"], basic: ["username", "password"] } as const;

/** `whenMissing`: the mode an absent `auth` stands for, which is only written where the file had it. */
export function writeAuth(old: YamlNode, auth: Auth, whenMissing: string): YamlNode {
  const { mode } = auth;
  const before = textOf(old) ?? textOf(at(old, "type"));
  if (mode === "bearer" || mode === "basic") {
    const map = isMap(old) && before === mode ? (old as unknown as YAMLMap) : new YAMLMap();
    put(map, "type", string(mode, at(map, "type")));
    for (const field of AUTH_FIELDS[mode]) put(map, field, string(auth[field], at(map, field)));
    return map;
  }
  if (before === mode) return old;
  if (mode === whenMissing) return undefined;
  if (mode === "inherit" || mode === "none") return string(mode);
  return old;
}

const SCRIPT_TYPES = { pre: "before-request", post: "after-response", tests: "tests" } as const;

export function readScripts(node: YamlNode): Scripts {
  const code = (type: string) => textOf(at(itemsOf(node).findLast((entry) => textOf(at(entry, "type")) === type), "code")) ?? "";
  return { pre: code(SCRIPT_TYPES.pre), post: code(SCRIPT_TYPES.post), tests: code(SCRIPT_TYPES.tests) };
}

/** Scripts of a type oren doesn't have stay where they are. */
export function writeScripts(old: YamlNode, scripts: Scripts): YamlNode {
  type Entry = { readonly type: string; readonly origin?: number };
  const codes = new Map<string, string>(Object.entries(SCRIPT_TYPES).map(([key, type]) => [type, scripts[key as keyof Scripts]]));
  const kept: Entry[] = itemsOf(old).map((entry, origin) => ({ type: textOf(at(entry, "type")) ?? "", origin }));
  const added: Entry[] = [...codes.keys()].filter((type) => !kept.some((entry) => entry.type === type)).map((type) => ({ type }));
  const entries = [...kept, ...added].filter(({ type }) => (codes.get(type) ?? "other").trim() !== "");
  return list(old, entries, (entry, { type }) => {
    const code = codes.get(type);
    if (code === undefined) return;
    put(entry, "type", string(type, at(entry, "type")));
    put(entry, "code", block(code, at(entry, "code")));
  });
}
