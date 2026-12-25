/**
 * Working on another machine's oren, and letting other machines work on this
 * one, over the user's own Tailscale network.
 *
 * The window calls everything through `call`. A call that names a thread
 * running elsewhere goes to that machine; one given a machine goes there; the
 * rest is this machine's core. So nothing above this file has to know where a
 * thread runs.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { type OrenCore, type Notification } from "../core/index.js";
import { optionalString, requireString, type HandlerTable, type Params } from "../core/handlers/table.js";
import { HOST_METHODS } from "../hostProtocol.js";
import type { MachineRow, Store } from "../store/index.js";
import { findMachine, probeMachine, probePeers, requestPairing } from "./discovery.js";
import { ReceivedFiles } from "./fileTransfer.js";
import { MachineLink } from "./link.js";
import { moveThread, type ThreadHome } from "./moveThread.js";
import { PairingCodes } from "./pairing.js";
import { MACHINES_PROTOCOL, WORKSPACE_PREFIX, type MachineIdentity } from "./protocol.js";
import { RemoteMachine, type WorkspaceEvent } from "./remoteMachine.js";
import { MachineServer } from "./server.js";
import { newsFrom, promptFrom } from "./signInPrompts.js";
import type { Tailnet } from "./tailnet.js";
import { ThreadCopies } from "./threadCopies.js";

/** This oren's id to the others, made once. */
const ID_KEY = "machines.id";
const TAILSCALE_KEY = "machines.tailscale";
const SHARING_KEY = "machines.sharing";
const STAY_AWAKE_KEY = "machines.stayAwake";

const REMOTE_HOST_METHODS: ReadonlySet<string> = new Set(HOST_METHODS);

/** The workspace host, as machines need it (hostClient.ts). */
export interface WorkspaceHost {
  call(method: string, params: unknown): Promise<unknown>;
  on(event: "notify", listener: (message: { channel: string; payload: unknown }) => void): unknown;
  setRemoteTerminals(on: boolean): void;
}

export interface MachinesOptions {
  readonly store: Store;
  readonly core: Pick<OrenCore, "call"> & { on(event: "notification", listener: (note: Notification) => void): unknown };
  readonly host: WorkspaceHost;
  readonly tailnet: Tailnet;
  /** Where the copies of threads run elsewhere are kept. */
  readonly copiesRoot: string;
  /** Where files the other machines drop into threads here are kept. */
  readonly receivedRoot: string;
  readonly name: string;
  readonly version: string;
  readonly log: (line: string) => void;
  /** Quicker reconnects, for tests. */
  readonly retryMinMs?: number;
}

interface MachinesEvents {
  /** `machineId` is absent for news about this machine's own list of machines. */
  readonly notification: [Notification & { readonly machineId?: string }];
  readonly workspace: [WorkspaceEvent & { readonly machineId: string }];
  /** Whether this machine has to stay awake for another one working on it. */
  readonly stayAwake: [boolean];
}

export class Machines extends EventEmitter<MachinesEvents> {
  readonly #options: MachinesOptions;
  readonly #machines = new Map<string, RemoteMachine>();
  readonly #codes = new PairingCodes();
  readonly #server: MachineServer;
  readonly #handlers: HandlerTable;
  /** Which machine asked each open question, as answers name only the question. */
  readonly #prompts = new Map<string, string>();
  #serving = false;
  #stopping = false;
  /** Sharing goes on and off one change at a time, however fast the switch is flipped. */
  #sharingStep: Promise<void> = Promise.resolve();

  constructor(options: MachinesOptions) {
    super();
    this.#options = options;
    const { store, core, host, tailnet } = options;
    this.#server = new MachineServer({
      machine: {
        call: (method, params) => core.call(method, params),
        workspace: (method, params) => {
          if (!REMOTE_HOST_METHODS.has(method)) throw new Error(`Method not found: ${WORKSPACE_PREFIX}${method}`);
          return host.call(method, params);
        },
        running: async (sessionId) => ((await core.call("session.get", { sessionId })) as { running?: boolean } | null)?.running === true,
      },
      store,
      identity: () => this.#identity(),
      secret: tailnet.secret,
      codes: this.#codes,
      files: new ReceivedFiles(options.receivedRoot),
      changed: () => {
        // A quit closes the store without waiting for the connections it ends.
        if (this.#stopping) return;
        host.setRemoteTerminals(this.#inUse());
        this.#tellStayAwake();
        this.#changed();
      },
    });
    core.on("notification", ({ method, params }) => this.#server.notify(method, params));
    host.on("notify", ({ channel, payload }) => this.#server.workspaceEvent(channel, payload));
    tailnet.on("state", () => void this.#tailnetChanged());
    mkdirSync(options.copiesRoot, { recursive: true });
    for (const row of store.machines.list()) this.#open(row);
    this.#handlers = this.#machineHandlers();
  }

  /** Goes back on Tailscale if it was on when oren last ran. */
  start(): void {
    if (this.#options.store.settings.get<boolean>(TAILSCALE_KEY)) this.#options.tailnet.start();
  }

  async stop(): Promise<void> {
    this.#stopping = true;
    this.#options.tailnet.removeAllListeners("state");
    this.#options.tailnet.stop();
    await this.#sharingStep;
    await this.#server.stop();
    await Promise.all([...this.#machines.values()].map((machine) => machine.close()));
  }

  /** The window's calls: to `machineId` when given, else to wherever the thread it names runs. */
  async call(method: string, params: unknown, machineId?: string): Promise<unknown> {
    if (machineId !== undefined) return this.#machine(machineId).call(method, params);
    const handler = this.#handlers[method];
    if (handler) return handler((params ?? {}) as Params);
    return (this.#machineFor(params) ?? this.#options.core).call(method, params);
  }

  /** Whether the person has opened or started the thread on this machine; true for this machine's own. */
  follows(sessionId: string): boolean {
    return this.#machineFor({ sessionId })?.follows(sessionId) ?? true;
  }

  /** This machine woke from sleep, or the person came back to the window. */
  wake(): void {
    for (const machine of this.#machines.values()) machine.wake();
  }

  /** Bytes of an image on another machine (window/imageProtocol.ts). */
  async readImage(machineId: string, path: string): Promise<Uint8Array | null> {
    const answer = (await this.#machine(machineId).call(`${WORKSPACE_PREFIX}fs.readAsset`, { absolutePath: path })) as {
      data?: { $bytes?: string };
    } | null;
    return answer?.data?.$bytes ? Buffer.from(answer.data.$bytes, "base64") : null;
  }

  /** The first answer from the machines online, for things that don't say where they are. */
  async #firstElsewhere(method: string, params: unknown): Promise<unknown> {
    for (const machine of this.#machines.values()) {
      if (machine.state !== "online") continue;
      const answer = await machine.call(method, params).catch(() => null);
      if (answer !== null) return answer;
    }
    return null;
  }

  #identity(): MachineIdentity {
    const { store, name, version } = this.#options;
    let id = store.settings.get<string>(ID_KEY);
    if (!id) {
      id = randomUUID();
      store.settings.set(ID_KEY, id);
    }
    return { id, name, version, protocol: MACHINES_PROTOCOL };
  }

  #machine(id: string): RemoteMachine {
    const machine = this.#machines.get(id);
    if (!machine) throw new Error("That machine was removed");
    return machine;
  }

  #threadHome(machineId: string | undefined): ThreadHome {
    if (machineId !== undefined) return this.#machine(machineId);
    const { core, name } = this.#options;
    return { name, call: (method, params) => core.call(method, params) };
  }

  #machineFor(params: unknown): RemoteMachine | undefined {
    const { sessionId } = (params ?? {}) as { sessionId?: unknown };
    if (typeof sessionId !== "string") return undefined;
    return [...this.#machines.values()].find((machine) => machine.has(sessionId));
  }

  #open(row: MachineRow): RemoteMachine {
    const { tailnet, copiesRoot, log, retryMinMs } = this.#options;
    const route = () => tailnet.route(machine.host);
    const link = new MachineLink({
      route,
      isRightMachine: async () => (await probeMachine(route()))?.id === row.id,
      token: row.token,
      ...(retryMinMs ? { retryMinMs } : {}),
    });
    const copies = new ThreadCopies({ path: join(copiesRoot, `${row.id}.db`), log });
    const machine = new RemoteMachine(row, link, copies, log);
    link.on("unreached", () => void this.#findAgain(machine));
    machine.on("state", () => this.#changed());
    machine.on("workspace", (event) => this.emit("workspace", { ...event, machineId: row.id }));
    machine.on("notification", (note) => {
      this.#notePrompt(row.id, note);
      this.emit("notification", { ...newsFrom(row.id, note), machineId: row.id });
    });
    this.#machines.set(row.id, machine);
    return machine;
  }

  /** A machine that can't be reached may only have another name on the tailnet now. */
  async #findAgain(machine: RemoteMachine): Promise<void> {
    const { store, tailnet } = this.#options;
    const host = await findMachine(tailnet, machine.id).catch(() => null);
    const removed = this.#machines.get(machine.id) !== machine;
    if (host === null || host === machine.host || removed || this.#stopping) return;
    store.machines.move(machine.id, host);
    machine.moveTo(host);
  }

  #reconnect(machine: RemoteMachine): void {
    const { tailnet } = this.#options;
    // The machines are dialed once it runs.
    if (tailnet.state.state === "failed") return tailnet.start();
    if (tailnet.state.state !== "running") throw new Error("This machine isn't on Tailscale. Turn it on in Settings → Machines.");
    machine.reconnect();
  }

  /** Whether another machine is connected to this one. */
  #inUse(): boolean {
    return this.#options.store.machines.devices().some(({ id }) => this.#server.connected(id));
  }

  get #staysAwake(): boolean {
    return this.#options.store.settings.get<boolean>(STAY_AWAKE_KEY) !== false;
  }

  #tellStayAwake(): void {
    this.emit("stayAwake", this.#staysAwake && this.#inUse());
  }

  #notePrompt(machineId: string, { method, params }: Notification): void {
    if (method !== "session.event" && method !== "agents.event") return;
    const { part } = params as { part?: { type?: string; data?: { id?: unknown } } };
    const id = String(part?.data?.id);
    if (part?.type === "prompt") this.#prompts.set(id, machineId);
    if (part?.type === "prompt-settled") this.#prompts.delete(id);
  }

  #changed(): void {
    this.emit("notification", { method: "machines.changed", params: {} });
  }

  async #tailnetChanged(): Promise<void> {
    const { state } = this.#options.tailnet.state;
    for (const machine of this.#machines.values()) {
      if (state === "running") machine.start();
      else machine.stop();
    }
    await this.#applySharing().catch((error: unknown) => this.#options.log(`sharing: ${String(error)}`));
    this.#changed();
  }

  /** Serves other machines while sharing is on and this one is on the tailnet. */
  #applySharing(): Promise<void> {
    const step = this.#sharingStep.then(() => this.#startOrStopSharing());
    this.#sharingStep = step.catch(() => undefined);
    return step;
  }

  async #startOrStopSharing(): Promise<void> {
    const { store, tailnet } = this.#options;
    const wanted = store.settings.get<boolean>(SHARING_KEY) === true && tailnet.state.state === "running";
    if (wanted === this.#serving) return;
    if (wanted) {
      try {
        await tailnet.share(await this.#server.start());
        this.#serving = true;
      } catch (error) {
        await this.#server.stop();
        throw error;
      }
      return;
    }
    this.#serving = false;
    this.#codes.cancel();
    await this.#server.stop();
    // Once it is off the tailnet there is nothing left to take back.
    if (tailnet.state.state === "running") await tailnet.unshare();
  }

  #machineHandlers(): HandlerTable {
    const { store, tailnet } = this.#options;
    return {
      "machines.status": () => this.#status(),
      "machines.setTailscale": ({ on }) => {
        store.settings.set(TAILSCALE_KEY, on === true);
        if (on === true) tailnet.start();
        else tailnet.stop();
        return this.#status();
      },
      "machines.signOut": async () => {
        await tailnet.logout();
        store.settings.set(TAILSCALE_KEY, false);
        tailnet.stop();
        return this.#status();
      },
      "machines.setSharing": async ({ on }) => {
        store.settings.set(SHARING_KEY, on === true);
        await this.#applySharing();
        this.#changed();
        return this.#status();
      },
      "machines.setStayAwake": ({ on }) => {
        store.settings.set(STAY_AWAKE_KEY, on === true);
        this.#tellStayAwake();
        this.#changed();
        return this.#status();
      },
      "machines.reconnect": (params) => {
        this.#reconnect(this.#machine(requireString(params, "id")));
        return this.#status();
      },
      "machines.pairingCode": () => {
        if (!this.#serving) throw new Error("Turn on sharing first");
        const code = this.#codes.issue();
        this.#changed();
        return code;
      },
      "machines.removeDevice": (params) => {
        const id = requireString(params, "id");
        store.machines.unpair(id);
        this.#server.drop(id);
        this.#changed();
        return this.#status();
      },
      "machines.discover": () => this.#discover(),
      "machines.add": (params) => this.#add(requireString(params, "host"), requireString(params, "code")),
      "machines.remove": async (params) => {
        const id = requireString(params, "id");
        const machine = this.#machine(id);
        this.#machines.delete(id);
        store.machines.remove(id);
        await machine.forget();
        this.#changed();
        return this.#status();
      },
      "machines.sendFiles": async (params) => {
        const paths = params["paths"];
        if (!Array.isArray(paths) || !paths.every((path) => typeof path === "string")) throw new Error("paths must be a list of paths");
        return { paths: await this.#machine(requireString(params, "id")).sendFiles(paths) };
      },
      // `from`, `to`: a machine's id; absent for this one.
      "machines.moveThread": (params) =>
        moveThread(this.#threadHome(optionalString(params, "from")), this.#threadHome(optionalString(params, "to")), {
          sessionId: requireString(params, "sessionId"),
          cwd: requireString(params, "cwd"),
        }),
      // Asked once by the window for every thread it might show, wherever they run.
      "session.prompts": (params) => this.#allPrompts(params),
      "session.shellsRunning": async (params) => {
        const everywhere = await this.#everywhere<Record<string, number>>("session.shellsRunning", params);
        return Object.assign({}, ...everywhere.map(({ answer }) => answer)) as Record<string, number>;
      },
      // An artifact's card names only the artifact, which is on whichever machine made it.
      "artifact.get": (params) =>
        (this.#options.core.call("artifact.get", params) as Promise<unknown>).catch(async (error: unknown) => {
          const elsewhere = await this.#firstElsewhere("artifact.get", params);
          if (elsewhere === null) throw error;
          return elsewhere;
        }),
      "session.respond": (params) => {
        const machineId = this.#prompts.get(String(params["promptId"]));
        return (machineId ? this.#machine(machineId) : this.#options.core).call("session.respond", params);
      },
    };
  }

  #status() {
    const { store, tailnet } = this.#options;
    return {
      tailscale: tailnet.state,
      sharing: store.settings.get<boolean>(SHARING_KEY) === true,
      stayAwake: this.#staysAwake,
      code: this.#codes.current,
      name: this.#identity().name,
      devices: store.machines.devices().map((device) => ({ ...device, connected: this.#server.connected(device.id) })),
      machines: [...this.#machines.values()].map(({ id, name, host, state }) => ({ id, name, host, state })),
    };
  }

  /** The user's other devices on Tailscale, and which of them share an oren. */
  async #discover() {
    const { tailnet, store } = this.#options;
    const rows = store.machines.list();
    // By id too: one whose name changed is still the machine already here.
    const added = ({ host, machine }: { host: string; machine: MachineIdentity | null }) =>
      rows.some((row) => row.host === host || row.id === machine?.id);
    return (await probePeers(tailnet, await tailnet.peers())).map((peer) => ({ ...peer, added: added(peer) }));
  }

  async #add(host: string, code: string) {
    const { store, tailnet } = this.#options;
    const { id, name } = this.#identity();
    const { machine, token } = await requestPairing(tailnet.route(host), { code, device: { id, name } });
    if (machine.id === id) throw new Error("That is this machine");
    // Pairing again keeps the copies already here.
    const known = this.#machines.get(machine.id);
    this.#machines.delete(machine.id);
    await known?.close();
    const row = { id: machine.id, name: machine.name, host, token };
    store.machines.save(row);
    this.#open(row).start();
    this.#changed();
    return this.#status();
  }

  async #allPrompts(params: Params): Promise<unknown[]> {
    const everywhere = await this.#everywhere<readonly { id: string; sessionId: string }[]>("session.prompts", params);
    return everywhere.flatMap(({ machine, answer }) => {
      if (!machine) return [...answer];
      for (const { id } of answer) this.#prompts.set(id, machine.id);
      return answer.map((prompt) => promptFrom(machine.id, prompt));
    });
  }

  /** The same question to this machine and to every one online. */
  async #everywhere<T>(method: string, params: unknown): Promise<{ machine?: RemoteMachine; answer: T }[]> {
    const online = [...this.#machines.values()].filter(({ state }) => state === "online");
    const local = { answer: (await this.#options.core.call(method, params)) as T };
    const remote = await Promise.all(
      online.map(async (machine) => ({ machine, answer: (await machine.call(method, params).catch(() => null)) as T | null })),
    );
    return [local, ...remote.filter((entry): entry is { machine: RemoteMachine; answer: T } => entry.answer !== null)];
  }
}
