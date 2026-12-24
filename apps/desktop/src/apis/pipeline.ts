/** One send from start to end: scripts before it, the request, then scripts, tests and assertions on the answer. */
import type { ApiResponse, RequestDraft, ScriptReport, SendResult, SentRequest, StreamEvent } from "@oren/api-client";

import type { CookieJar } from "./cookies.js";
import { headerOf, sendHttp, type PreparedRequest } from "./httpSend.js";
import { prepareRequest } from "./prepare.js";
import { fillerFor, mergedHeaders, scriptsFor, valuesOf, type RequestScope } from "./scopes.js";
import type { ScriptedRequest, ScriptOutcome, ScriptRunner } from "./scripts.js";
import { strictText } from "./textEncoding.js";

export interface Send {
  readonly draft: RequestDraft;
  /** Read again after the scripts before the request, which may have set variables. */
  readonly scope: () => RequestScope;
  readonly scripts: ScriptRunner;
  readonly cookies: CookieJar;
  readonly signal: AbortSignal;
  readonly onEvents?: (events: readonly StreamEvent[]) => void;
  /** Keeps what a script set; answers with a warning for the console, if any. */
  readonly applyChanges: (outcome: ScriptOutcome) => Promise<string | null>;
  /** Points the request elsewhere, when the mock server is to answer it. */
  readonly reroute: (url: string) => string;
}

export interface Sent {
  readonly result: SendResult;
  /** A script asked the run to end here. */
  readonly stop: boolean;
}

const EMPTY_REPORT: ScriptReport = { logs: [], tests: [], errors: [], changed: [] };
/** A variable's value in the list of what changed. */
const CHANGED_LENGTH = 60;

export async function send(options: Send): Promise<Sent> {
  const report = new Report();
  const { draft, scripts } = options;
  const before = await scripts.run(scriptsFor(options.scope(), draft, "pre"), [], scriptInput(options.scope(), draft));
  report.add("before", before, await options.applyChanges(before));
  const failed = (error: string, more: Partial<SendResult> = {}): Sent => ({
    result: { response: null, error, skipped: false, sent: null, report: report.done(), ...more },
    stop: before.stop,
  });
  if (before.skip) return failed("A script skipped this request.", { skipped: true });
  if (before.errors.length > 0) return failed("The script before the request failed. The Console has the details.");
  let sent: SentRequest | null = null;
  try {
    const request = await prepared(options, before.req);
    sent = sentRequest(request);
    const response = await sendHttp(request, options);
    const after = await runAfter(options, response, report);
    return { result: { response, error: null, skipped: false, sent, report: report.done() }, stop: before.stop || after.stop };
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error), { sent });
  }
}

async function prepared(options: Send, scripted: ScriptedRequest | null): Promise<PreparedRequest> {
  const scope = options.scope();
  const request = withScripted(await prepareRequest(scope, options.draft), scripted, fillerFor(scope, options.draft.variables));
  return { ...request, url: options.reroute(request.url) };
}

async function runAfter(options: Send, response: ApiResponse, report: Report): Promise<ScriptOutcome> {
  const { draft, scripts } = options;
  const scope = options.scope();
  const steps = [...scriptsFor(scope, draft, "post"), ...scriptsFor(scope, draft, "tests")];
  const outcome = await scripts.run(steps, draft.assertions, { ...scriptInput(scope, draft), res: scriptResponse(response) });
  report.add("after", outcome, await options.applyChanges(outcome));
  return outcome;
}

/** What scripts see before anything is filled in (scriptPrelude.js.txt reads it). */
function scriptInput(scope: RequestScope, draft: RequestDraft): Record<string, unknown> {
  const { body } = draft;
  const text: Readonly<Record<string, string>> = { json: body.json, text: body.text, xml: body.xml, graphql: body.query };
  return {
    env: valuesOf(scope.environment?.variables ?? []),
    envName: scope.environment?.name ?? null,
    runtime: scope.runtime,
    collectionVars: valuesOf(scope.collection.variables),
    folderVars: Object.assign({}, ...scope.folders.toReversed().map(({ variables }) => valuesOf(variables))) as Record<string, string>,
    requestVars: valuesOf(draft.variables),
    // Not oren's own environment: it can hold keys, and scripts may be a stranger's.
    processEnv: scope.dotenv,
    collectionName: scope.collection.name,
    cwd: scope.root,
    req: {
      url: draft.url,
      method: draft.method.toUpperCase(),
      headers: Object.fromEntries(mergedHeaders(scope, draft, (value) => value)),
      body: text[body.mode] ?? "",
      name: draft.name,
      authMode: draft.auth.mode,
    },
  };
}

function scriptResponse({ status, statusText, headers, text, base64, durationMs, url, size }: ApiResponse): Record<string, unknown> {
  const body = text ?? base64 ?? "";
  return { status, statusText, headers: Object.fromEntries(headers.map(([name, value]) => [name.toLowerCase(), value])), body, responseTime: durationMs, url, size };
}

/** oren adds these itself, after the script saw the headers, so their absence there means nothing. */
const ADDED_HEADERS = new Set(["authorization", "content-type"]);

/** The request with what a script changed on it. */
function withScripted(request: PreparedRequest, scripted: ScriptedRequest | null, fill: (text: string) => string): PreparedRequest {
  const changed = scripted?.changed;
  if (!scripted || !changed) return request;
  const url = fill(scripted.url);
  const timeout = Number(scripted.timeout);
  const headers = Object.entries(scripted.headers).map(([name, value]) => [name, fill(value)] as const);
  const added = request.headers.filter(([name]) => ADDED_HEADERS.has(name.toLowerCase()) && headerOf(headers, name.toLowerCase()) === undefined);
  return {
    ...request,
    ...(changed.url ? { url: new URL(url.includes("://") ? url : `http://${url}`).href } : {}),
    ...(changed.method ? { method: scripted.method } : {}),
    ...(changed.headers ? { headers: [...headers, ...added] } : {}),
    ...(changed.body ? { body: scripted.body === null ? null : Buffer.from(fill(scripted.body)) } : {}),
    ...(changed.timeout && timeout > 0 ? { timeoutMs: timeout } : {}),
  };
}

export function sentRequest({ method, url, headers, body }: PreparedRequest): SentRequest {
  const text = body && body.length > 0 ? strictText(body, "utf-8") : null;
  return { method, url, headers, body: text };
}

/** Gathers what each round of scripts did. */
class Report {
  #report = EMPTY_REPORT;

  add(phase: string, outcome: ScriptOutcome, warning: string | null): void {
    const { logs, tests, errors, changed } = this.#report;
    this.#report = {
      logs: [...logs, ...outcome.logs.map((log) => ({ ...log, phase })), ...(warning === null ? [] : [{ phase, level: "warn", text: warning }])],
      tests: [...tests, ...outcome.tests.map(({ name, passed, error }) => ({ name, passed, error }))],
      errors: [...errors, ...outcome.errors],
      changed: [...changed, ...lines("env", outcome.envChanges), ...lines("var", outcome.runtimeChanges)],
    };
  }

  done(): ScriptReport {
    return this.#report;
  }
}

function lines(kind: string, changes: Readonly<Record<string, unknown>>): string[] {
  return Object.entries(changes).map(([name, value]) => {
    const text = changedText(value) ?? "(removed)";
    return `${kind} ${name} = ${text.length > CHANGED_LENGTH ? `${text.slice(0, CHANGED_LENGTH)}…` : text}`;
  });
}

/** A value a script set, as the text a variable holds; null for one it removed. */
export function changedText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : JSON.stringify(value);
}
