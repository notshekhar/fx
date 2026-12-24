/** Which request a call to the mock is for, and which of its examples answers. */
import type { Example, HeaderPair, MockRule, RequestDraft } from "@oren/api-client";

import { headerOf } from "./httpSend.js";
import { parsedJson } from "./messages.js";

/** What reached the mock. For a socket, `body` is the message. */
export interface IncomingCall {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly headers: readonly HeaderPair[];
  readonly body: string;
}

export interface MockRoute {
  readonly path: string;
  readonly draft: RequestDraft;
  /** `WS` for a WebSocket. */
  readonly method: string;
  readonly segments: readonly string[];
  /** `GET /users/:id` */
  readonly label: string;
}

export interface RouteMatch {
  readonly route: MockRoute;
  readonly params: Readonly<Record<string, string>>;
}

/** A base path (`/api/v1`) often sits in the host's variable, so this much of a call may come before the route. */
const MAX_BASE_SEGMENTS = 3;
const ANY = ":*";

/** `{{host}}/users/:id?x=1` as `["users", ":id"]`: the scheme and host are the mock's own. */
export function segmentsOf(url: string): string[] {
  const path = url
    .trim()
    .replace(/[?#].*$/s, "")
    .replace(/^(?:[a-z][\w+.-]*:\/\/[^/]*|\{\{[^}]*\}\}|[^/{][^/]*(?=\/))/i, "");
  return path.split("/").filter(Boolean).map((segment) => {
    const whole = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(segment)?.[1];
    if (whole) return `:${whole}`;
    return segment.includes("{{") ? ANY : segment;
  });
}

export function routesOf(requests: readonly { readonly path: string; readonly draft: RequestDraft }[]): MockRoute[] {
  return requests
    .filter(({ draft }) => draft.type === "http" || draft.type === "graphql" || draft.type === "websocket")
    .map(({ path, draft }) => {
      const segments = segmentsOf(draft.url);
      const method = draft.type === "websocket" ? "WS" : draft.method.toUpperCase();
      return { path, draft, method, segments, label: `${method} /${segments.join("/")}` };
    });
}

function matchOne(route: MockRoute, parts: readonly string[]): (RouteMatch & { readonly score: number }) | null {
  const skipped = parts.length - route.segments.length;
  if (skipped < 0 || skipped > MAX_BASE_SEGMENTS) return null;
  const params: Record<string, string> = {};
  let exact = 0;
  for (const [index, segment] of route.segments.entries()) {
    const part = parts[index + skipped]!;
    if (segment.startsWith(":")) params[segment.slice(1)] = part;
    else if (segment.toLowerCase() === part.toLowerCase()) exact += 1;
    else return null;
  }
  // Named segments beat `:any`, and a route for the whole path beats one for its end.
  return { route, params, score: (exact * 10 + route.segments.length) * 4 - skipped };
}

/** The routes a path fits, the closest first. */
export function matchesFor(routes: readonly MockRoute[], path: string): RouteMatch[] {
  const parts = path.split("/").filter(Boolean).map(decoded);
  return routes
    .map((route) => matchOne(route, parts))
    .filter((match) => match !== null)
    .toSorted((a, b) => b.score - a.score);
}

function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** `user.tags.0` inside parsed JSON, as text. */
export function lookupJson(path: string, json: unknown): string | undefined {
  let current = json;
  for (const key of path.split(".").filter(Boolean)) {
    if (typeof current !== "object" || current === null || !Object.hasOwn(current, key)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  if (current === undefined) return undefined;
  return typeof current === "string" ? current : JSON.stringify(current);
}

function regexIn(expected: string): RegExp | null {
  if (expected.length < 3 || !expected.startsWith("/") || !expected.endsWith("/")) return null;
  try {
    return new RegExp(expected.slice(1, -1));
  } catch {
    return null;
  }
}

/** `*` present, `!` absent, `/regex/`, or the text itself in any case. */
export function ruleMatches(actual: string | undefined, rule: string): boolean {
  const expected = rule.trim();
  if (expected === "*") return actual !== undefined;
  if (expected === "!") return actual === undefined;
  if (actual === undefined) return false;
  return regexIn(expected)?.test(actual) ?? actual.toLowerCase() === expected.toLowerCase();
}

function valueFor({ source, name }: MockRule, call: IncomingCall, params: RouteMatch["params"]): string | undefined {
  switch (source) {
    case "query":
      return call.query.get(name) ?? undefined;
    case "header":
      return headerOf(call.headers, name.toLowerCase());
    case "param":
      return params[name];
    case "body":
      return name === "" ? call.body : lookupJson(name, parsedJson(call.body));
  }
}

/** The example the call names, else the one whose rules fit best, else the default. */
export function pickExample(examples: readonly Example[], call: IncomingCall, params: RouteMatch["params"]): Example | undefined {
  const wanted = headerOf(call.headers, "x-ping-example") ?? headerOf(call.headers, "x-mock-example") ?? call.query.get("__example");
  const named = wanted ? (examples.find(({ name }) => name.toLowerCase() === wanted.toLowerCase()) ?? examples[Number(wanted) - 1]) : undefined;
  if (named) return named;
  const ruled = examples.map((example) => ({ example, rules: example.rules.filter(({ enabled }) => enabled) }));
  const fitting = ruled
    .filter(({ rules }) => rules.length > 0 && rules.every((rule) => ruleMatches(valueFor(rule, call, params), rule.value)))
    .toSorted((a, b) => b.rules.length - a.rules.length);
  return fitting[0]?.example ?? examples.find(({ isDefault }) => isDefault) ?? ruled.find(({ rules }) => rules.length === 0)?.example;
}

/** Whether a socket's message fits a reply's `when`: text in it, `/regex/`, or `json.path=value`. */
export function messageMatches(message: string, when: string): boolean {
  const rule = when.trim();
  if (rule === "" || rule === "*") return true;
  const regex = regexIn(rule);
  if (regex) return regex.test(message);
  const [, path, expected] = /^([^={]+)=(.*)$/s.exec(rule) ?? [];
  const json = path === undefined ? undefined : parsedJson(message);
  if (path !== undefined && json !== undefined) return ruleMatches(lookupJson(path.trim(), json), expected!);
  return message.toLowerCase().includes(rule.toLowerCase());
}
