/**
 * Input for iOS Simulators through `oren-siminput` (native/siminput.m): one
 * helper process per simulator, kept open so a tap doesn't pay for loading
 * SimulatorKit and connecting to the device each time (~1 s, MEASURED).
 *
 * The helper answers each command line with "ok" or "error: …", in order.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";

/** Sends one command line to a simulator's helper and waits for its answer. */
export interface IosInput {
  send(udid: string, command: string): Promise<void>;
  /** Ends one simulator's helper, or every helper. */
  close(udid?: string): void;
}

export interface IosInputOptions {
  /** The built `oren-siminput`. */
  readonly helperPath: string;
  readonly env: () => NodeJS.ProcessEnv;
  /** Xcode's developer folder, which the helper loads SimulatorKit from. */
  readonly developerDir: () => Promise<string>;
}

interface Waiter {
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
}

/** One running helper: lines out, answers back in the same order. */
class InputHelper {
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #waiters: Waiter[] = [];
  readonly ready: Promise<void>;
  #exited = false;

  constructor(launch: { helperPath: string; env: NodeJS.ProcessEnv; developerDir: string }, udid: string, onExit: () => void) {
    this.#child = spawn(launch.helperPath, [launch.developerDir, udid], { env: launch.env, stdio: ["pipe", "pipe", "pipe"] });
    this.ready = new Promise((resolve, reject) => this.#waiters.push({ resolve, reject }));
    createInterface({ input: this.#child.stdout }).on("line", (line) => this.#answer(line));
    this.#child.on("error", (error) => this.#fail(error));
    this.#child.on("exit", () => {
      this.#exited = true;
      this.#fail(new Error("the iOS input helper stopped"));
      onExit();
    });
  }

  send(command: string): Promise<void> {
    if (this.#exited) return Promise.reject(new Error("the iOS input helper stopped"));
    const answered = new Promise<void>((resolve, reject) => this.#waiters.push({ resolve, reject }));
    this.#child.stdin.write(`${command}\n`);
    return answered;
  }

  kill(): void {
    this.#child.kill();
  }

  #answer(line: string): void {
    const waiter = this.#waiters.shift();
    if (!waiter) return;
    if (line === "ok" || line === "ready") waiter.resolve();
    else waiter.reject(new Error(line.replace(/^error: /, "")));
  }

  #fail(error: Error): void {
    for (const waiter of this.#waiters.splice(0)) waiter.reject(error);
  }
}

export function iosInput(options: IosInputOptions): IosInput {
  const helpers = new Map<string, InputHelper>();

  const helperFor = async (udid: string): Promise<InputHelper> => {
    const running = helpers.get(udid);
    if (running) return running;
    const launch = { helperPath: options.helperPath, env: options.env(), developerDir: await options.developerDir() };
    const helper = new InputHelper(launch, udid, () => {
      if (helpers.get(udid) === helper) helpers.delete(udid);
    });
    helpers.set(udid, helper);
    await helper.ready;
    return helper;
  };

  return {
    send: async (udid, command) => (await helperFor(udid)).send(command),
    close: (udid) => {
      for (const [id, helper] of helpers) {
        if (udid !== undefined && id !== udid) continue;
        helper.kill();
        helpers.delete(id);
      }
    },
  };
}
