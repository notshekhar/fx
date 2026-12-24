/** Runs a collection's scripts in their sandbox (scriptWorker.ts) and reads what they did. */
import { Worker } from "node:worker_threads";

import type { Assertion, ScriptLog, TestResult } from "@oren/api-client";
import { isUnary } from "@oren/api-client";

import type { LabelledScript } from "./scopes.js";
import type { ScriptReply, ScriptRequest } from "./scriptWorker.js";

const TIMEOUT_MS = 5_000;
/** The sandbox stops itself; past this it is stuck, and is thrown away. */
const STUCK_MS = TIMEOUT_MS + 3_000;

/** A pre-request script's view of the request, and which parts it changed. */
export interface ScriptedRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | null;
  readonly timeout?: unknown;
  readonly changed?: Readonly<Partial<Record<"url" | "method" | "headers" | "body" | "timeout", boolean>>>;
}

export interface ScriptOutcome {
  readonly logs: readonly Omit<ScriptLog, "phase">[];
  readonly tests: readonly TestResult[];
  readonly errors: readonly string[];
  readonly envChanges: Readonly<Record<string, unknown>>;
  readonly runtimeChanges: Readonly<Record<string, unknown>>;
  readonly persist: Readonly<Record<string, boolean>>;
  readonly req: ScriptedRequest | null;
  readonly skip: boolean;
  readonly stop: boolean;
}

const NOTHING: ScriptOutcome = { logs: [], tests: [], errors: [], envChanges: {}, runtimeChanges: {}, persist: {}, req: null, skip: false, stop: false };

/** QuickJS says "interrupted" for a script that ran out of time. */
function readable(error: string): string {
  return error.replace(/InternalError: interrupted[\s\S]*/, `Timed out after ${TIMEOUT_MS / 1000}s`);
}

/** `path`: the bundled scriptWorker.ts. */
export class ScriptRunner {
  readonly #path: string | undefined;
  readonly #waiting = new Map<number, (reply: ScriptReply) => void>();
  #worker: Worker | null = null;
  #lastId = 0;

  constructor(path: string | undefined) {
    this.#path = path;
  }

  async run(scripts: readonly LabelledScript[], assertions: readonly Assertion[], input: unknown): Promise<ScriptOutcome> {
    const checks = assertions
      .filter(({ enabled, expression }) => enabled && expression !== "")
      .map(({ expression, operator, value }) => ({ expression, operator, value: isUnary(operator) ? null : value }));
    if (scripts.length === 0 && checks.length === 0) return NOTHING;
    const { output, errors } = await this.#ask({ scripts, assertions: checks, input, timeoutMs: TIMEOUT_MS });
    const left = output === null ? NOTHING : (JSON.parse(output) as ScriptOutcome);
    return { ...NOTHING, ...left, errors: [...errors, ...left.errors].map(readable) };
  }

  #ask(request: Omit<ScriptRequest, "id">): Promise<ScriptReply> {
    if (!this.#path) return Promise.reject(new Error("Scripts can't run here."));
    const worker = (this.#worker ??= this.#start(this.#path));
    const id = ++this.#lastId;
    return new Promise((resolve) => {
      const stuck = setTimeout(() => this.#drop("The script was stopped: it stopped answering."), STUCK_MS);
      this.#waiting.set(id, (reply) => {
        clearTimeout(stuck);
        resolve(reply);
      });
      worker.postMessage({ ...request, id } satisfies ScriptRequest);
    });
  }

  #start(path: string): Worker {
    const worker = new Worker(path);
    // An idle sandbox must not keep oren open.
    worker.unref();
    worker.on("message", (reply: ScriptReply) => {
      this.#waiting.get(reply.id)?.(reply);
      this.#waiting.delete(reply.id);
    });
    worker.on("error", (error: Error) => this.#worker === worker && this.#drop(`The script stopped: ${error.message}`));
    return worker;
  }

  /** Ends the thread and whatever it was running; the next script gets a new one. */
  #drop(reason: string): void {
    void this.#worker?.terminate();
    this.#worker = null;
    for (const [id, settle] of this.#waiting) settle({ id, output: null, errors: [reason] });
    this.#waiting.clear();
  }

  close(): void {
    this.#drop("oren is closing.");
  }
}
