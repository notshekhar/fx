/** Reading a request, and what it shares with folders, from an agent's arguments. */
import { METHODS, NO_AUTH, pathParamsFor, row, withUrl, type Auth, type Body, type RequestDraft, type Row, type Scripts, type SocketMessage } from "@oren/api-client";

import { newDraft } from "../../apis/collectionEdits.js";
import { importCurl } from "../../apis/curlImport.js";
import { optionalString } from "../../core/handlers/table.js";

export type Args = Record<string, unknown>;

/** What an agent calls a kind of request, and the draft it starts as. */
const KINDS: Readonly<Record<string, () => RequestDraft>> = {
  http: () => newDraft("http"),
  graphql: () => newDraft("graphql"),
  websocket: () => newDraft("websocket"),
  socketio: () => ({ ...newDraft("websocket"), socketIO: true }),
  udp: () => newDraft("udp"),
};
const BODY_TYPES = ["none", "json", "text", "xml", "form-urlencoded", "multipart-form", "file", "graphql"];
const AUTH_TYPES = ["inherit", "none", "bearer", "basic"];

export const kindOf = ({ type, socketIO }: Pick<RequestDraft, "type" | "socketIO">) => (socketIO ? "socketio" : type);

const asText = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 2));

export function requireOneOf<T extends string>(args: Args, key: string, values: readonly T[]): T | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  const found = values.find((entry) => entry === value);
  if (found === undefined) throw new Error(`${key} must be one of ${values.join(", ")}`);
  return found;
}

export function objectOf(args: Args, key: string): Args | undefined {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`${key} must be an object`);
  return value as Args;
}

/** An object of names and values as the rows of a table. */
export function rowsOf(args: Args, key: string): Row[] | undefined {
  const given = objectOf(args, key);
  return given && Object.entries(given).map(([name, value]) => row(name, asText(value)));
}

/** Rows with some values set by name, new names at the end, and those set to null gone. */
export function withValues<R extends Row>(rows: readonly R[], values: Args, made: (name: string, value: string) => R): R[] {
  const kept = rows.filter(({ name }) => values[name] !== null).map((entry) => (entry.name in values ? { ...entry, value: asText(values[entry.name]), enabled: true } : entry));
  const added = Object.entries(values).filter(([name, value]) => value !== null && !rows.some((entry) => entry.name === name));
  return [...kept, ...added.map(([name, value]) => made(name, asText(value)))];
}

function guessedBodyType(body: unknown, isGraphql: boolean): string {
  if (isGraphql) return "graphql";
  return typeof body !== "string" || /^\s*[{[]/.test(body) ? "json" : "text";
}

function bodyOf(args: Args, before: RequestDraft): Body {
  const { body } = args;
  const mode = requireOneOf(args, "body_type", BODY_TYPES) ?? (body === undefined ? before.body.mode : guessedBodyType(body, before.type === "graphql"));
  const variables = args["graphql_variables"];
  const next = { ...before.body, mode, ...(variables === undefined ? {} : { queryVariables: asText(variables) }) };
  if (body === undefined || mode === "none") return next;
  switch (mode) {
    case "form-urlencoded":
      return { ...next, form: rowsOf(args, "body")! };
    case "multipart-form":
      return { ...next, multipart: rowsOf(args, "body")! };
    case "file":
      return { ...next, filePath: asText(body) };
    case "graphql":
      return { ...next, query: asText(body) };
    default:
      return { ...next, [mode]: asText(body) };
  }
}

export function authOf(args: Args, before: Auth): Auth {
  const given = objectOf(args, "auth");
  if (!given) return before;
  const field = (key: string) => optionalString(given, key) ?? "";
  return { ...NO_AUTH, mode: requireOneOf(given, "type", AUTH_TYPES) ?? "bearer", token: field("token"), username: field("username"), password: field("password") };
}

/** A text argument as given, also when it is empty: that clears what was there. */
const textOr = (args: Args, key: string, before: string) => (typeof args[key] === "string" ? args[key] : before);

export function scriptsOf(args: Args, before: Scripts): Scripts {
  return { pre: textOr(args, "script_before", before.pre), post: textOr(args, "script_after", before.post), tests: textOr(args, "tests", before.tests) };
}

function messagesOf(value: unknown, before: readonly SocketMessage[]): readonly SocketMessage[] {
  if (value === undefined) return before;
  if (!Array.isArray(value)) throw new Error("messages must be a list");
  return value.map((entry: unknown, index) => {
    const { name, data, event } = (typeof entry === "object" && entry !== null && "data" in entry ? entry : { data: entry }) as Args;
    const text = asText(data);
    return { name: typeof name === "string" ? name : `Message ${index + 1}`, type: /^\s*[{[]/.test(text) ? "json" : "text", data: text, event: typeof event === "string" ? event : "message" };
  });
}

/** What a curl command says about the call, on a draft that keeps the rest. */
function withCurl(before: RequestDraft, command: string): RequestDraft {
  const { name, method, url, params, pathParams, headers, body, auth } = importCurl(command);
  return { ...before, name: before.name || name, method, url, params, pathParams, headers, body, auth };
}

/** The request to change, as another kind if one is asked for. */
function ofKind(args: Args, before: RequestDraft): RequestDraft {
  const kind = requireOneOf(args, "type", Object.keys(KINDS));
  if (kind === undefined || kind === kindOf(before)) return before;
  const { type, socketIO } = KINDS[kind]!();
  return { ...before, type, socketIO };
}

/** A draft with everything the arguments say, and the rest as it was. */
export function draftWith(args: Args, given: RequestDraft): RequestDraft {
  const [curl, url] = [optionalString(args, "curl"), optionalString(args, "url")];
  const kind = ofKind(args, given);
  const called = curl === undefined ? kind : withCurl(kind, curl);
  const base = url === undefined ? called : withUrl(called, url);
  const body = bodyOf(args, base);
  const headers = rowsOf(args, "headers");
  return {
    ...base,
    name: optionalString(args, "name") ?? base.name,
    method: optionalString(args, "method")?.toUpperCase() ?? (args["body"] !== undefined && base.method === "GET" ? "POST" : base.method),
    pathParams: withValues(pathParamsFor(base.url, base.pathParams), objectOf(args, "path_params") ?? {}, row),
    headers: headers ? [...(curl === undefined ? [] : base.headers), ...headers] : base.headers,
    body,
    auth: authOf(args, base.auth),
    docs: textOr(args, "docs", base.docs),
    messages: messagesOf(args["messages"], base.messages),
    scripts: scriptsOf(args, base.scripts),
  };
}

export function newDraftFrom(args: Args): RequestDraft {
  const kind = requireOneOf(args, "type", Object.keys(KINDS)) ?? "http";
  if (!optionalString(args, "url") && !optionalString(args, "curl")) throw new Error("url or curl is required");
  // A name of its own, so a curl command can bring one.
  const draft = draftWith(args, { ...KINDS[kind]!(), name: "" });
  return { ...draft, name: draft.name || KINDS[kind]!().name };
}

export const DRAFT_PROPERTIES = {
  type: { type: "string", enum: Object.keys(KINDS), description: "Kind of request; http when absent." },
  method: { type: "string", description: `${METHODS.join(", ")} or another. GET when absent, POST with a body.` },
  url: { type: "string", description: "May have :path parameters, a query, and {{variables}}, e.g. {{baseUrl}}/users/:id. ws:// or wss:// for sockets, udp://host:port for udp." },
  curl: { type: "string", description: "A curl command, instead of url, method, headers and body." },
  path_params: { type: "object", description: "Values for the URL's :path parameters, by name." },
  headers: { type: "object", description: "Replaces all of its headers.", additionalProperties: { type: "string" } },
  body: { description: "Text or a JSON value; for the form types an object of fields, where @file(path) sends a file; for graphql the query." },
  body_type: { type: "string", enum: BODY_TYPES, description: "Told from the body when absent." },
  graphql_variables: { type: "object" },
  auth: {
    type: "object",
    description: "A new request has its folder's or collection's when absent.",
    properties: { type: { type: "string", enum: AUTH_TYPES }, token: { type: "string" }, username: { type: "string" }, password: { type: "string" } },
  },
  messages: {
    type: "array",
    description: "For websocket, socketio and udp: messages ready to send.",
    items: { type: "object", properties: { name: { type: "string" }, data: { description: "Text or a JSON value." }, event: { type: "string", description: "socketio: the event's name." } }, required: ["data"] },
  },
  script_before: { type: "string", description: 'JavaScript run before it is sent, e.g. request.headers.set("X-Id", oren.vars.get("id")).' },
  script_after: { type: "string", description: 'JavaScript run on the answer, e.g. oren.env.set("token", response.json.token).' },
  tests: { type: "string", description: 'JavaScript checks, e.g. test("is created", () => expect(response.status).toBe(201)).' },
  docs: { type: "string", description: "A request's notes, in Markdown." },
} as const;

/** A request as an agent reads it: what it would write to make it. */
export function readable(draft: RequestDraft) {
  const { name, method, url, pathParams, headers, body, auth, variables, scripts, assertions, docs, messages, examples } = draft;
  const pairs = (rows: readonly Row[]) => Object.fromEntries(rows.filter(({ enabled }) => enabled).map((entry) => [entry.name, entry.value]));
  const texts: Readonly<Record<string, unknown>> = { json: body.json, text: body.text, xml: body.xml, "form-urlencoded": pairs(body.form), "multipart-form": pairs(body.multipart), file: body.filePath, graphql: body.query };
  return {
    name, type: kindOf(draft), method, url, path_params: pairs(pathParams), headers: pairs(headers), body_type: body.mode, body: texts[body.mode] ?? null,
    ...(body.queryVariables ? { graphql_variables: body.queryVariables } : {}),
    auth: { type: auth.mode, ...(auth.token ? { token: auth.token } : {}), ...(auth.username ? { username: auth.username } : {}) },
    variables: pairs(variables), script_before: scripts.pre, script_after: scripts.post, tests: scripts.tests,
    checks: assertions.map(({ expression, operator, value }) => `${expression} ${operator} ${value}`.trim()), docs,
    messages: messages.map(({ name: title, data, event }) => ({ name: title, data, event })), mock_examples: examples.map(({ name: title, status }) => `${status} ${title}`),
  };
}
