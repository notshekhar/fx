/** A request's file, to the draft an editor works on and back. */
import {
  EMPTY_BODY,
  isSocket,
  isSupported,
  isUnary,
  pathParamsFor,
  withUnlistedParams,
  type Assertion,
  type Body,
  type RequestDraft,
  type Row,
  type SocketMessage,
  type SocketMock,
  type SocketReply,
} from "@oren/api-client";
import { isMap, type YAMLMap } from "yaml";

import { readExample, writeExample } from "./exampleFile.js";
import { at, bare, block, isTrue, itemsOf, list, mapOr, put, putIn, string, textOf, YamlFile, type YamlNode } from "./yaml.js";
import { readAuth, readRow, readRows, readScripts, writeAuth, writeParts, writeRow, writeRows, writeScripts } from "./yamlRows.js";

/** The keys that make a YAML file a request. */
const SECTIONS = ["http", "graphql", "websocket", "udp", "grpc"] as const;
/** Far enough to find the section, without reading a huge unrelated file to its end. */
const LINES_LOOKED_AT = 400;

/** Whether a YAML file is a request at all, without parsing it: folders hold CI configs too. */
export function looksLikeRequest(text: string): boolean {
  return text.split("\n", LINES_LOOKED_AT).some((line) => SECTIONS.some((section) => line.startsWith(`${section}:`)));
}

function typeOf(root: YAMLMap): string {
  return textOf(at(root, "info", "type")) ?? SECTIONS.find((section) => root.has(section)) ?? "http";
}

/** The key that holds the URL, headers and body. */
function sectionOf(type: string): string {
  return SECTIONS.find((section) => section === type) ?? "http";
}

export function readRequest({ root }: YamlFile, fallbackName: string): RequestDraft {
  const type = typeOf(root);
  const section = at(root, sectionOf(type));
  const url = textOf(at(section, "url")) ?? "";
  const params = itemsOf(at(section, "params")).map((node, origin) => ({ row: readRow(node, origin), path: textOf(at(node, "type")) === "path" }));
  return {
    name: textOf(at(root, "info", "name")) ?? fallbackName,
    type,
    seq: Number.parseInt(textOf(at(root, "info", "seq")) ?? "", 10) || 0,
    method: (textOf(at(section, "method")) ?? (type === "graphql" ? "POST" : "GET")).toUpperCase(),
    url,
    params: withUnlistedParams(url, params.filter(({ path }) => !path).map(({ row }) => row)),
    pathParams: pathParamsFor(url, params.filter(({ path }) => path).map(({ row }) => row)),
    headers: readRows(at(section, "headers")),
    body: readBody(at(section, "body"), type),
    auth: readAuth(at(section, "auth"), "none"),
    variables: readRows(at(root, "runtime", "variables")),
    scripts: readScripts(at(root, "runtime", "scripts")),
    assertions: itemsOf(at(root, "runtime", "assertions")).map(readAssertion),
    docs: textOf(at(root, "docs")) ?? "",
    examples: itemsOf(at(root, "examples")).map(readExample),
    messages: itemsOf(at(section, "messages")).map(readMessage),
    socketIO: isTrue(at(section, "socketio")),
    socketMock: readSocketMock(at(root, "mock")),
  };
}

function readBody(node: YamlNode, type: string): Body {
  if (type === "graphql") {
    return { ...EMPTY_BODY, mode: "graphql", query: textOf(at(node, "query")) ?? "", queryVariables: textOf(at(node, "variables")) ?? "" };
  }
  const mode = textOf(at(node, "type")) ?? "none";
  const data = at(node, "data");
  if (mode === "json" || mode === "text" || mode === "xml") return { ...EMPTY_BODY, mode, [mode]: textOf(data) ?? "" };
  if (mode === "form-urlencoded") return { ...EMPTY_BODY, mode, form: readRows(data) };
  if (mode === "multipart-form") return { ...EMPTY_BODY, mode, multipart: readRows(data) };
  const files = itemsOf(data);
  const chosen = files.find((file) => isTrue(at(file, "selected"))) ?? files[0];
  return { ...EMPTY_BODY, mode, filePath: textOf(at(chosen, "filePath")) ?? "", fileContentType: textOf(at(chosen, "contentType")) ?? "" };
}

function readAssertion(node: YamlNode, origin: number): Assertion {
  return {
    expression: textOf(at(node, "expression")) ?? "",
    operator: textOf(at(node, "operator")) ?? "eq",
    value: textOf(at(node, "value")) ?? "",
    enabled: !isTrue(at(node, "disabled")),
    origin,
  };
}

function readMessage(node: YamlNode, origin: number): SocketMessage {
  return {
    name: textOf(at(node, "name")) ?? "",
    type: textOf(at(node, "type")) ?? "text",
    data: textOf(at(node, "data")) ?? textOf(at(node, "content")) ?? "",
    event: textOf(at(node, "event")) ?? "",
    origin,
  };
}

function readReply(node: YamlNode, origin: number): SocketReply {
  return {
    match: textOf(at(node, "when")) ?? "",
    type: textOf(at(node, "type")) ?? "json",
    data: textOf(at(node, "data")) ?? "",
    event: textOf(at(node, "event")) ?? "",
    delayMs: Number.parseInt(textOf(at(node, "delay")) ?? "", 10) || 0,
    enabled: !isTrue(at(node, "disabled")),
    origin,
  };
}

function readSocketMock(node: YamlNode): SocketMock {
  const echo = at(node, "echo");
  return { echo: echo ? isTrue(echo) : true, onConnect: itemsOf(at(node, "onConnect")).map(readMessage), replies: itemsOf(at(node, "replies")).map(readReply) };
}

/** Puts the draft into the file it was read from. */
export function writeRequest({ root }: YamlFile, draft: RequestDraft): void {
  const info = mapOr(at(root, "info"));
  put(info, "name", string(draft.name, at(info, "name")));
  put(info, "type", string(draft.type, at(info, "type")));
  if (info.has("seq") || draft.seq !== 0) put(info, "seq", bare(draft.seq, at(info, "seq")));
  put(root, "info", info);
  if (!isSupported(draft.type)) return;
  const section = mapOr(at(root, sectionOf(draft.type)));
  if (isSocket(draft.type)) writeSocket(root, section, draft);
  else writeHttp(root, section, draft);
  put(root, sectionOf(draft.type), section);
  putIn(root, "runtime", "variables", writeRows(at(root, "runtime", "variables"), draft.variables));
  put(root, "docs", draft.docs === "" ? undefined : block(draft.docs, at(root, "docs")));
}

function writeHttp(root: YAMLMap, section: YAMLMap, draft: RequestDraft): void {
  put(section, "method", string(draft.method, at(section, "method")));
  put(section, "url", string(draft.url, at(section, "url")));
  put(section, "headers", writeRows(at(section, "headers"), draft.headers));
  put(section, "params", writeParams(at(section, "params"), draft));
  put(section, "body", draft.type === "graphql" ? writeGraphql(at(section, "body"), draft.body) : writeBody(at(section, "body"), draft.body));
  put(section, "auth", writeAuth(at(section, "auth"), draft.auth, "none"));
  const runtime = (key: string) => at(root, "runtime", key);
  putIn(root, "runtime", "scripts", writeScripts(runtime("scripts"), draft.scripts));
  putIn(root, "runtime", "assertions", list(runtime("assertions"), draft.assertions.filter(({ expression }) => expression !== ""), writeAssertion));
  put(root, "examples", list(at(root, "examples"), draft.examples, writeExample));
}

/** Query and path params share one list, in the order the file had them. */
function writeParams(old: YamlNode, { params, pathParams }: RequestDraft): YamlNode {
  const tagged = (rows: readonly Row[], type: string) => rows.map((row) => ({ ...row, type }));
  const paths = pathParams.filter(({ value, origin }) => value !== "" || origin !== undefined);
  const queries = params.filter(({ name, value }) => name !== "" || value !== "");
  const rows = [...tagged(queries, "query"), ...tagged(paths, "path")].toSorted((a, b) => (a.origin ?? Infinity) - (b.origin ?? Infinity) || 0);
  return list(old, rows, (entry, row) => {
    writeRow(entry, row);
    put(entry, "type", string(row.type, at(entry, "type")));
  });
}

function writeGraphql(old: YamlNode, { query, queryVariables }: Body): YamlNode {
  const body = mapOr(old);
  put(body, "query", query === "" ? undefined : block(query, at(body, "query")));
  put(body, "variables", queryVariables === "" ? undefined : block(queryVariables, at(body, "variables")));
  return body.items.length === 0 ? undefined : body;
}

function writeBody(old: YamlNode, body: Body): YamlNode {
  const { mode } = body;
  const same = textOf(at(old, "type")) === mode;
  if (mode === "none") return same ? old : undefined;
  const map = mapOr(same ? old : undefined);
  const data = bodyData(at(map, "data"), body);
  // Another tool's body type is left as it is.
  if (data === null) return old;
  put(map, "type", string(mode, at(map, "type")));
  put(map, "data", data);
  return map;
}

function bodyData(old: YamlNode, body: Body): YamlNode {
  switch (body.mode) {
    case "json":
    case "text":
    case "xml":
      return block(body[body.mode], old);
    case "form-urlencoded":
      return writeRows(old, body.form);
    case "multipart-form":
      return writeParts(old, body.multipart);
    case "file":
      return writeFiles(old, body);
    default:
      return null;
  }
}

/** Every listed file stays; the one in use is marked as selected. */
function writeFiles(old: YamlNode, { filePath, fileContentType }: Body): YamlNode {
  const files: { path: string; origin?: number }[] = itemsOf(old).map((node, origin) => ({ path: textOf(at(node, "filePath")) ?? "", origin }));
  if (filePath === "") return old ?? undefined;
  const all = files.some(({ path }) => path === filePath) ? files : [...files, { path: filePath }];
  return list(old, all, (entry, { path }) => {
    const chosen = path === filePath;
    put(entry, "filePath", string(path, at(entry, "filePath")));
    if (chosen) put(entry, "contentType", string(fileContentType, at(entry, "contentType")));
    put(entry, "selected", bare(chosen, at(entry, "selected")));
  });
}

function writeAssertion(entry: YAMLMap, { expression, operator, value, enabled }: Assertion): void {
  put(entry, "expression", string(expression, at(entry, "expression")));
  put(entry, "operator", string(operator, at(entry, "operator")));
  put(entry, "value", isUnary(operator) ? undefined : string(value, at(entry, "value")));
  put(entry, "disabled", enabled ? undefined : bare(true, at(entry, "disabled")));
}

function writeSocket(root: YAMLMap, section: YAMLMap, draft: RequestDraft): void {
  put(section, "url", string(draft.url, at(section, "url")));
  if (draft.type === "websocket") {
    put(section, "headers", writeRows(at(section, "headers"), draft.headers));
    put(section, "auth", writeAuth(at(section, "auth"), draft.auth, "none"));
    put(section, "socketio", draft.socketIO ? bare(true, at(section, "socketio")) : undefined);
  }
  put(section, "messages", list(at(section, "messages"), draft.messages, writeMessage));
  put(root, "mock", writeSocketMock(at(root, "mock"), draft.socketMock));
}

function writeMessage(entry: YAMLMap, { name, type, data, event }: SocketMessage): void {
  put(entry, "name", name === "" ? undefined : string(name, at(entry, "name")));
  put(entry, "type", string(type, at(entry, "type")));
  put(entry, "event", event === "" ? undefined : string(event, at(entry, "event")));
  const key = entry.has("content") ? "content" : "data";
  put(entry, key, block(data, at(entry, key)));
}

function writeSocketMock(old: YamlNode, { echo, onConnect, replies }: SocketMock): YamlNode {
  const map = isMap(old) ? mapOr(old) : mapOr(undefined);
  if (!echo || map.has("echo")) put(map, "echo", bare(echo, at(map, "echo")));
  put(map, "onConnect", list(at(map, "onConnect"), onConnect, writeMessage));
  put(map, "replies", list(at(map, "replies"), replies, writeReply));
  return map.items.length === 0 ? undefined : map;
}

function writeReply(entry: YAMLMap, reply: SocketReply): void {
  put(entry, "when", string(reply.match, at(entry, "when")));
  put(entry, "type", string(reply.type, at(entry, "type")));
  put(entry, "event", reply.event === "" ? undefined : string(reply.event, at(entry, "event")));
  put(entry, "data", block(reply.data, at(entry, "data")));
  put(entry, "delay", reply.delayMs > 0 ? bare(reply.delayMs, at(entry, "delay")) : undefined);
  put(entry, "disabled", reply.enabled ? undefined : bare(true, at(entry, "disabled")));
}
