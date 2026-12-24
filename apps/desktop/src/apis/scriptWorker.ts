/**
 * The thread that runs collections' scripts (scripts.ts starts it).
 *
 * A collection may come from anyone's repository, so its scripts get a
 * JavaScript of their own (QuickJS, compiled to WebAssembly) with no files, no
 * network and nothing of oren's: a JSON text goes in and one comes out. Off
 * the main thread, a slow script freezes nothing.
 */
import { parentPort } from "node:worker_threads";

import variant from "@jitl/quickjs-singlefile-cjs-release-sync";
import { newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline, type QuickJSContext, type QuickJSRuntime } from "quickjs-emscripten-core";

import prelude from "./scriptPrelude.js.txt" with { type: "text" };
import type { LabelledScript } from "./scopes.js";

const MEMORY_LIMIT = 128 * 1024 * 1024;
const STACK_LIMIT = 1024 * 1024;

export interface ScriptRequest {
  readonly id: number;
  readonly scripts: readonly LabelledScript[];
  readonly assertions: readonly { readonly expression: string; readonly operator: string; readonly value: string | null }[];
  /** What the prelude reads: variables, the request, the response. */
  readonly input: unknown;
  readonly timeoutMs: number;
}

export interface ScriptReply {
  readonly id: number;
  /** What the prelude left, as JSON; null when it never finished. */
  readonly output: string | null;
  readonly errors: readonly string[];
}

const engine = newQuickJSWASMModuleFromVariant(variant);

function describe(error: unknown): string {
  const { name, message, stack } = (typeof error === "object" && error !== null ? error : { message: String(error) }) as { name?: string; message?: string; stack?: string };
  return [[name, message].filter(Boolean).join(": "), stack?.trim()].filter(Boolean).join("\n");
}

/** Runs code; returns what went wrong, or null. */
function run(context: QuickJSContext, code: string, file: string): string | null {
  const result = context.evalCode(code, file);
  if (!result.error) {
    result.value.dispose();
    return null;
  }
  const error: unknown = context.dump(result.error);
  result.error.dispose();
  return describe(error);
}

/** Each script is an async function, so `await` works; they run in order, then the assertions. */
function driver(steps: readonly { readonly fn: string; readonly label: string }[], assertions: ScriptRequest["assertions"]): string {
  return `(async () => {
    for (const step of ${JSON.stringify(steps)}) {
      try { await globalThis[step.fn](); }
      catch (e) { __state.errors.push(step.label + ": " + (e && e.stack ? String(e) + "\\n" + e.stack : String(e))); }
    }
    globalThis.__runAssertions(${JSON.stringify(assertions)});
  })().then(() => __finish(), (e) => { __state.errors.push(String(e)); __finish(); });`;
}

function runAll(runtime: QuickJSRuntime, context: QuickJSContext, request: ScriptRequest): Omit<ScriptReply, "id"> {
  const { scripts, assertions, input } = request;
  const errors: string[] = [];
  const attempt = (code: string, file: string, label: string) => {
    const problem = run(context, code, file);
    if (problem !== null) errors.push(label === "" ? problem : `${label}: ${problem}`);
    return problem === null;
  };
  using text = context.newString(JSON.stringify(input));
  context.setProp(context.global, "__input", text);
  if (!attempt(prelude, "prelude.js", "prelude")) return { output: null, errors };
  const steps = scripts
    .map(({ label, code }, index) => ({ label, code, fn: `__script${index}` }))
    .filter(({ label, code, fn }) => attempt(`globalThis.${fn} = async function () {\n${code}\n};`, label, label));
  attempt(driver(steps, assertions), "driver.js", "");
  const jobs = runtime.executePendingJobs();
  if (jobs.error) {
    errors.push(describe(context.dump(jobs.error)));
    jobs.error.dispose();
  }
  using output = context.getProp(context.global, "__output");
  const finished = context.typeof(output) === "string" ? context.getString(output) : null;
  if (finished === null && errors.length === 0) errors.push("The script didn't finish: it waits for something that never happens.");
  return { output: finished, errors };
}

async function answer(request: ScriptRequest): Promise<ScriptReply> {
  const { id, timeoutMs } = request;
  const runtime = (await engine).newRuntime();
  runtime.setMemoryLimit(MEMORY_LIMIT);
  runtime.setMaxStackSize(STACK_LIMIT);
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + timeoutMs));
  const context = runtime.newContext();
  try {
    return { id, ...runAll(runtime, context, request) };
  } catch (error) {
    return { id, output: null, errors: [error instanceof Error ? error.message : String(error)] };
  } finally {
    context.dispose();
    runtime.dispose();
  }
}

parentPort?.on("message", (request: ScriptRequest) => void answer(request).then((reply) => parentPort!.postMessage(reply)));
