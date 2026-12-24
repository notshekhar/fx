/** Sends requests, one or a folder of them, and remembers what was sent. */
import { randomUUID } from "node:crypto";

import { isSocket, isSupported, type CopyFormat, type RequestDraft, type RunProgress, type SendResult, type SentRequest, type StreamEvent } from "@oren/api-client";

import type { ApiCollections } from "../store/index.js";
import type { OpenedCollection } from "./collections.js";
import { CookieJar } from "./cookies.js";
import { copyAs } from "./copyAs.js";
import { sendHttp } from "./httpSend.js";
import { changedText, send, sentRequest, type Sent } from "./pipeline.js";
import { prepareRequest } from "./prepare.js";
import type { ScriptOutcome, ScriptRunner } from "./scripts.js";

/** How much of an answer history keeps, and a run sends to the panel. */
const KEPT_TEXT = 256 * 1024;
const NO_ENVIRONMENT = "No environment is chosen, so oren.env values are kept as variables until oren quits.";

export interface SenderDeps {
  readonly store: ApiCollections;
  readonly open: (root: string) => OpenedCollection;
  readonly scripts: ScriptRunner;
  readonly reroute: (root: string, url: string) => string;
  readonly onEvents: (runId: string, events: readonly StreamEvent[]) => void;
  readonly onProgress: (progress: RunProgress) => void;
}

export interface RequestRef {
  readonly root: string;
  readonly path: string;
  readonly draft: RequestDraft;
}

export interface RunOptions {
  readonly runId: string;
  readonly root: string;
  readonly paths: readonly string[];
  readonly stopOnFailure: boolean;
  readonly delayMs: number;
}

export class Sender {
  readonly #deps: SenderDeps;
  readonly #going = new Map<string, AbortController>();

  constructor(deps: SenderDeps) {
    this.#deps = deps;
  }

  /** Runs `work` so that `cancel(runId)` stops it. */
  async #cancellable<T>(runId: string, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    this.#going.set(runId, controller);
    try {
      return await work(controller.signal);
    } finally {
      this.#going.delete(runId);
    }
  }

  cancel(runId: string): void {
    this.#going.get(runId)?.abort();
  }

  cancelAll(): void {
    for (const controller of this.#going.values()) controller.abort();
  }

  send(ref: RequestRef, runId: string): Promise<SendResult> {
    return this.#cancellable(runId, async (signal) => (await this.#sendOne(ref, runId, signal)).result);
  }

  async #sendOne(ref: RequestRef, runId: string, signal: AbortSignal): Promise<Sent> {
    const { root, path, draft } = ref;
    if (!isSupported(draft.type) || isSocket(draft.type)) throw new Error(`oren can't send ${draft.type} requests.`);
    const { collection } = this.#deps.open(root);
    let scan = await collection.get();
    const sent = await send({
      draft,
      scope: () => collection.scopeOf(scan, path),
      scripts: this.#deps.scripts,
      cookies: collection.cookies,
      signal,
      onEvents: (events) => this.#deps.onEvents(runId, events),
      applyChanges: async (outcome) => {
        const warning = await this.#keepChanges(root, outcome);
        scan = await collection.get();
        return warning;
      },
      reroute: (url) => this.#deps.reroute(root, url),
    });
    this.#remember(draft.name, sent.result, { root, path, environment: collection.environment(scan)?.draft.name ?? null });
    return sent;
  }

  /** Puts the variables a script set where the next request finds them. */
  async #keepChanges(root: string, { envChanges, runtimeChanges, persist }: ScriptOutcome): Promise<string | null> {
    const { collection, edits } = this.#deps.open(root);
    const environment = collection.environment(await collection.get());
    const changes = Object.fromEntries(Object.entries(envChanges).map(([name, value]) => [name, changedText(value)]));
    const intoRuntime = Object.entries({ ...(environment ? {} : envChanges), ...runtimeChanges });
    for (const [name, value] of intoRuntime) {
      const text = changedText(value);
      if (text === null) delete collection.runtime[name];
      else collection.runtime[name] = text;
    }
    if (Object.keys(changes).length === 0) return null;
    if (!environment) return NO_ENVIRONMENT;
    collection.scriptEnvironment(environment.path, changes);
    const saved = Object.fromEntries(Object.entries(changes).filter(([name]) => persist[name]));
    if (Object.keys(saved).length > 0) {
      await edits.persistVariables(environment.path, saved);
      collection.forgetScripted(environment.path, Object.keys(saved));
    }
    return null;
  }

  #remember(name: string, { sent, response, error }: SendResult, from: { root: string | null; path: string | null; environment: string | null }): void {
    if (!sent) return;
    this.#deps.store.addHistory({
      id: randomUUID(),
      name,
      method: sent.method,
      url: sent.url,
      status: response?.status ?? null,
      error,
      durationMs: response?.durationMs ?? 0,
      size: response?.size ?? 0,
      root: from.root,
      requestPath: from.path,
      environment: from.environment,
      sent,
      responseText: response?.text?.slice(0, KEPT_TEXT) ?? null,
      contentType: response?.contentType ?? "",
    });
  }

  /** Sends requests one after another, telling how each one went. */
  run({ runId, root, paths, stopOnFailure, delayMs }: RunOptions): Promise<void> {
    return this.#cancellable(runId, async (signal) => {
      const left = [...paths];
      while (left.length > 0 && !signal.aborted) {
        const path = left.shift()!;
        const { passed, stop } = await this.#runOne(runId, root, path, signal);
        if (stop || (stopOnFailure && !passed)) break;
        if (delayMs > 0 && left.length > 0) await pause(delayMs, signal);
      }
      for (const path of left) this.#deps.onProgress({ runId, path, status: "skipped", result: null });
    });
  }

  async #runOne(runId: string, root: string, path: string, signal: AbortSignal): Promise<{ readonly passed: boolean; readonly stop: boolean }> {
    const tell = (status: RunProgress["status"], result: SendResult | null) => this.#deps.onProgress({ runId, path, status, result });
    tell("running", null);
    const draft = (await this.#deps.open(root).collection.get()).requests.get(path);
    if (!draft) {
      tell("skipped", null);
      return { passed: true, stop: false };
    }
    const { result, stop } = await this.#sendOne({ root, path, draft }, runId, signal);
    const status = statusOf(result);
    tell(status, shortened(result));
    return { passed: status === "passed" || status === "skipped", stop };
  }

  /** Sends what history has again, exactly. */
  async resend(id: string, runId: string): Promise<SendResult> {
    const entry = this.#deps.store.historyEntry(id);
    if (!entry) throw new Error("That is no longer in history.");
    const { sent, name } = entry;
    const report = { logs: [], tests: [], errors: [], changed: [] };
    const outcome = await this.#cancellable(runId, async (signal): Promise<SendResult> => {
      try {
        const request = { ...sent, body: sent.body === null ? null : Buffer.from(sent.body) };
        const response = await sendHttp(request, { signal, cookies: new CookieJar(), onEvents: (events) => this.#deps.onEvents(runId, events) });
        return { response, error: null, skipped: false, report, sent };
      } catch (error) {
        return { response: null, error: error instanceof Error ? error.message : String(error), skipped: false, report, sent };
      }
    });
    this.#remember(name, outcome, { root: entry.root, path: entry.requestPath, environment: entry.environment });
    return outcome;
  }

  /** The request as it would go out, without its scripts. */
  async preview({ root, path, draft }: RequestRef): Promise<SentRequest> {
    const { collection } = this.#deps.open(root);
    return sentRequest(await prepareRequest(collection.scopeOf(await collection.get(), path), draft));
  }

  async copyAs(ref: RequestRef, format: CopyFormat): Promise<string> {
    return copyAs(await this.preview(ref), format);
  }
}

function statusOf({ skipped, error, response, report }: SendResult): RunProgress["status"] {
  if (skipped) return "skipped";
  if (error !== null || !response) return "error";
  return response.status >= 400 || report.errors.length > 0 || report.tests.some(({ passed }) => !passed) ? "failed" : "passed";
}

/** A folder of large answers would be a lot to hold and to send. */
function shortened(result: SendResult): SendResult {
  const { response } = result;
  if (!response) return result;
  const cut = response.cut || (response.text?.length ?? 0) > KEPT_TEXT || response.base64 !== null;
  return { ...result, response: { ...response, text: response.text?.slice(0, KEPT_TEXT) ?? null, base64: null, cut } };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });
}
