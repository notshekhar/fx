/** What the mock says to an HTTP call: an example, the last real answer, or the real server's. */
import type { Example, HeaderPair, MockSettings, MockSource } from "@oren/api-client";

import { renderTemplate, type TemplateContext } from "./mockTemplate.js";
import { matchesFor, pickExample, type IncomingCall, type MockRoute } from "./mockRoutes.js";

export interface MockAnswer {
  readonly status: number;
  readonly headers: readonly HeaderPair[];
  readonly body: Buffer;
  readonly source: MockSource;
  readonly route?: MockRoute;
  readonly note?: string;
  readonly delayMs?: number;
  /** Server-sent events, each rendered as it goes out. */
  readonly events?: { readonly blocks: readonly string[]; readonly render: (block: string) => string; readonly intervalMs: number; readonly loop: boolean };
}

export interface RecordedAnswer {
  readonly status: number;
  readonly contentType: string;
  readonly body: string;
}

export interface AnswerDeps {
  readonly name: string;
  readonly settings: MockSettings;
  readonly lookup: (path: string) => (name: string) => string | undefined;
  readonly recorded: (path: string) => RecordedAnswer | null;
  /** Sends the call on to the real server; null when none is set. */
  readonly forward: ((call: IncomingCall) => Promise<MockAnswer>) | null;
}

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  json: "application/json", xml: "application/xml", html: "text/html; charset=utf-8", sse: "text/event-stream",
};

function json(status: number, value: unknown, source: MockSource, more: Partial<MockAnswer> = {}): MockAnswer {
  return { status, headers: [["Content-Type", "application/json"]], body: Buffer.from(JSON.stringify(value, null, 2)), source, ...more };
}

export async function answerCall(call: IncomingCall, routes: readonly MockRoute[], deps: AnswerDeps): Promise<MockAnswer> {
  const { settings, name, forward } = deps;
  const has = (header: string) => call.headers.some(([key]) => key.toLowerCase() === header);
  if (call.method === "OPTIONS" && settings.cors && has("access-control-request-method")) return { status: 204, headers: [], body: Buffer.alloc(0), source: "preflight" };
  const fitting = matchesFor(routes.filter(({ method }) => method !== "WS"), call.path);
  const match = fitting.find(({ route }) => route.method === call.method || (call.method === "HEAD" && route.method === "GET"));
  if (!match) {
    if (forward) return forward(call);
    if (fitting.length === 0) return json(404, { error: `No request in ${name} matches ${call.method} ${call.path}` }, "not-found");
    const allowed = [...new Set(fitting.map(({ route }) => route.method))].toSorted().join(", ");
    const refused = json(405, { error: "Method not allowed", allowed }, "not-found");
    return { ...refused, headers: [...refused.headers, ["Allow", allowed]] };
  }
  const { route, params } = match;
  const example = pickExample(route.draft.examples, call, params);
  if (example) return fromExample(example, route, { call, params, lookup: deps.lookup(route.path) });
  const recorded = deps.recorded(route.path);
  if (recorded) {
    return { status: recorded.status, headers: [["Content-Type", recorded.contentType || "application/json"]], body: Buffer.from(recorded.body), source: "recorded", route, note: "last real answer" };
  }
  if (forward) return { ...(await forward(call)), route };
  return json(501, { error: `${route.draft.name} has no examples yet`, hint: "Send it once, or add an example in its Mock tab." }, "no-example", { route });
}

function fromExample(example: Example, route: MockRoute, context: TemplateContext): MockAnswer {
  const render = (text: string) => renderTemplate(text, context);
  const stream = example.bodyType === "sse";
  const written = example.headers.filter(({ enabled, name }) => enabled && name !== "").map(({ name, value }) => [name, render(value)] as const);
  const typed = written.some(([name]) => name.toLowerCase() === "content-type");
  const headers: HeaderPair[] = stream
    ? [...written.filter(([name]) => name.toLowerCase() !== "content-type"), ["Content-Type", "text/event-stream"], ["Cache-Control", "no-cache"]]
    : [...written, ...(typed ? [] : [["Content-Type", CONTENT_TYPES[example.bodyType] ?? "text/plain; charset=utf-8"] as const])];
  const answer = { status: example.status, headers, source: "example", route, note: example.name, delayMs: example.delayMs } as const;
  if (!stream) return { ...answer, body: Buffer.from(render(example.body)) };
  const blocks = eventBlocks(example.body);
  return {
    ...answer,
    body: Buffer.from(`${blocks.length} events${example.loop ? ", over and over" : ""}`),
    events: { blocks, render, intervalMs: Math.max(0, example.intervalMs), loop: example.loop },
  };
}

/** Events are split by blank lines; a line without a field is data. */
export function eventBlocks(body: string): string[] {
  return body
    .replaceAll("\r\n", "\n")
    .split(/\n{2,}/)
    .map((block) => block.replace(/^\n+|\n+$/g, ""))
    .filter(Boolean)
    .map((block) => `${block.split("\n").map((line) => (/^(?:data|event|id|retry)?:/.test(line) ? line : `data: ${line}`)).join("\n")}\n\n`);
}
