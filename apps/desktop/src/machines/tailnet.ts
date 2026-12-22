/**
 * This machine on the user's Tailscale network, through oren's own Tailscale
 * process (native/tailnet): nothing to install, and no VPN to allow.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { createInterface } from "node:readline";

import { MACHINES_PORT, SECRET_HEADER } from "./protocol.js";

/** Between the process ending on its own and starting it again. */
const RESTART_MS = 3_000;

export interface TailnetState {
  readonly state: "off" | "starting" | "needs-login" | "running" | "failed";
  /** Where to sign in, while it needs that. */
  readonly authUrl?: string;
  readonly name?: string;
  readonly account?: string;
  readonly error?: string;
}

/** Another device of the same person. */
export interface TailnetPeer {
  readonly name: string;
  readonly host: string;
  readonly os: string;
  readonly online: boolean;
}

/** How to reach another machine's oren: a base URL, and headers every request needs. */
export interface TailnetRoute {
  readonly baseUrl: string;
  readonly headers: Readonly<Record<string, string>>;
}

export interface Tailnet extends EventEmitter<{ state: [TailnetState] }> {
  readonly state: TailnetState;
  /** What requests coming in from the tailnet carry (SECRET_HEADER). */
  readonly secret: string;
  start(): void;
  stop(): void;
  peers(): Promise<readonly TailnetPeer[]>;
  /** Hands the user's other machines to the server on this loopback port. */
  share(port: number): Promise<void>;
  unshare(): Promise<void>;
  logout(): Promise<void>;
  /** Throws while this machine isn't on the tailnet. */
  route(host: string): TailnetRoute;
}

export interface TailnetProcessOptions {
  readonly program: string;
  /** Where the node's keys are kept. */
  readonly dir: string;
  readonly hostname: string;
  readonly log?: (line: string) => void;
  readonly restartMs?: number;
}

/** The state as the process sends it, with the loopback address that reaches other machines. */
interface HelperState {
  readonly type: "state";
  readonly state: TailnetState & { readonly proxy?: string };
}

interface HelperAnswer {
  readonly id: number;
  readonly result?: unknown;
  readonly error?: string;
}

interface Waiting {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
}

export class TailnetProcess extends EventEmitter<{ state: [TailnetState] }> implements Tailnet {
  readonly secret = randomBytes(24).toString("hex");
  readonly #options: TailnetProcessOptions;
  readonly #waiting = new Map<number, Waiting>();
  #child: ChildProcessWithoutNullStreams | null = null;
  #state: TailnetState = { state: "off" };
  #proxy: string | undefined;
  #nextId = 1;
  #restart: ReturnType<typeof setTimeout> | undefined;

  constructor(options: TailnetProcessOptions) {
    super();
    this.#options = options;
  }

  get state(): TailnetState {
    return this.#state;
  }

  start(): void {
    clearTimeout(this.#restart);
    if (this.#child) return;
    const { program, dir, hostname, log } = this.#options;
    const child = spawn(program, ["-dir", dir, "-hostname", hostname, "-port", String(MACHINES_PORT)], {
      env: { ...process.env, OREN_TAILNET_SECRET: this.secret },
    });
    this.#child = child;
    this.#set({ state: "starting" });
    createInterface({ input: child.stdout }).on("line", (line) => this.#receive(line));
    createInterface({ input: child.stderr }).on("line", (line) => log?.(line));
    // A write racing the process's end; `exit` reports it.
    child.stdin.on("error", () => undefined);
    child.on("error", (error) => this.#ended(child, error.message));
    child.on("exit", (code) => this.#ended(child, `Tailscale stopped (${code ?? "killed"})`));
  }

  stop(): void {
    // Not "no process": after a failure there is none, and it still has to turn off.
    if (this.#state.state === "off") return;
    clearTimeout(this.#restart);
    const child = this.#child;
    this.#child = null;
    this.#failWaiting("Tailscale was turned off");
    // It ends itself when its stdin closes.
    child?.stdin.end();
    this.#set({ state: "off" });
  }

  async peers(): Promise<readonly TailnetPeer[]> {
    return (await this.#ask("peers")) as readonly TailnetPeer[];
  }

  async share(port: number): Promise<void> {
    await this.#ask("share", { target: `127.0.0.1:${port}` });
  }

  async unshare(): Promise<void> {
    if (this.#child) await this.#ask("unshare");
  }

  async logout(): Promise<void> {
    await this.#ask("logout");
  }

  route(host: string): TailnetRoute {
    if (this.#state.state !== "running" || !this.#proxy) throw new Error("This machine isn't connected to Tailscale");
    return { baseUrl: `http://${this.#proxy}/peer/${encodeURIComponent(host)}`, headers: { [SECRET_HEADER]: this.secret } };
  }

  #ask(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const child = this.#child;
    if (!child) return Promise.reject(new Error("Tailscale is off"));
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      child.stdin.write(`${JSON.stringify({ id, method, ...params })}\n`);
    });
  }

  #receive(line: string): void {
    const message = JSON.parse(line) as HelperState | HelperAnswer;
    if ("type" in message) {
      const { proxy, ...state } = message.state;
      this.#proxy = proxy;
      this.#set(state);
      return;
    }
    const waiting = this.#waiting.get(message.id);
    this.#waiting.delete(message.id);
    if (message.error !== undefined) waiting?.reject(new Error(message.error));
    else waiting?.resolve(message.result);
  }

  #ended(child: ChildProcessWithoutNullStreams, reason: string): void {
    if (this.#child !== child) return;
    this.#child = null;
    this.#failWaiting(reason);
    // One that never got as far as running would only fail the same way again.
    if (this.#state.state === "running") this.#restart = setTimeout(() => this.start(), this.#options.restartMs ?? RESTART_MS);
    // The helper's own reason, when it gave one, says more than its exit code.
    this.#set({ state: "failed", error: this.#state.error ?? reason });
  }

  #failWaiting(reason: string): void {
    for (const { reject } of this.#waiting.values()) reject(new Error(reason));
    this.#waiting.clear();
  }

  #set(state: TailnetState): void {
    this.#state = state;
    this.emit("state", state);
  }
}
