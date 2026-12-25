/** Two or more oren machines in one test: real cores, databases and sockets; only Tailscale is stood in for. */
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { FakeAgent, type Script } from "../core/testing.js";
import { OrenCore, type Notification } from "../core/index.js";
import { openStore } from "../store/index.js";
import { Machines, type WorkspaceHost } from "./index.js";
import { SECRET_HEADER } from "./protocol.js";
import type { Tailnet, TailnetPeer, TailnetRoute, TailnetState } from "./tailnet.js";

/** Every machine's shared port, by tailnet name. */
export class FakeNetwork {
  readonly shared = new Map<string, { port: number; secret: string }>();
  readonly names = new Set<string>();
}

export class FakeTailnet extends EventEmitter<{ state: [TailnetState] }> implements Tailnet {
  state: TailnetState = { state: "off" };
  readonly secret: string;
  constructor(
    private readonly network: FakeNetwork,
    private host: string,
  ) {
    super();
    this.secret = `secret-of-${host}`;
    network.names.add(host);
  }
  start(): void {
    this.state = { state: "running", name: this.host };
    this.emit("state", this.state);
  }
  stop(): void {
    this.state = { state: "off" };
    this.emit("state", this.state);
  }
  /** As when macOS renames the computer: nothing answers under the old name. */
  rename(host: string): void {
    const shared = this.network.shared.get(this.host);
    this.network.shared.delete(this.host);
    this.network.names.delete(this.host);
    this.host = host;
    this.network.names.add(host);
    if (shared) this.network.shared.set(host, shared);
  }
  async peers(): Promise<readonly TailnetPeer[]> {
    return [...this.network.names].filter((name) => name !== this.host).map((host) => ({ name: `oren-${host}`, host, os: "macOS", online: true }));
  }
  async share(port: number): Promise<void> {
    this.network.shared.set(this.host, { port, secret: this.secret });
  }
  async unshare(): Promise<void> {
    this.network.shared.delete(this.host);
  }
  async logout(): Promise<void> {}
  route(host: string): TailnetRoute {
    if (this.state.state !== "running") throw new Error("off");
    const target = this.network.shared.get(host);
    // Port 9 answers nobody: a machine that isn't sharing.
    return { baseUrl: `http://127.0.0.1:${target?.port ?? 9}`, headers: { [SECRET_HEADER]: target?.secret ?? "" } };
  }
}

/** A workspace host that says what it was asked, and can be made to speak. */
export class FakeHost extends EventEmitter implements WorkspaceHost {
  readonly calls: { method: string; params: unknown }[] = [];
  remoteTerminals = false;
  answer: unknown = null;
  async call(method: string, params: unknown): Promise<unknown> {
    this.calls.push({ method, params });
    return this.answer;
  }
  setRemoteTerminals(on: boolean): void {
    this.remoteTerminals = on;
  }
}

export interface TestMachine {
  readonly core: OrenCore;
  readonly machines: Machines;
  readonly tailnet: FakeTailnet;
  readonly host: FakeHost;
  readonly agents: FakeAgent[];
  /** What its window heard, from this machine's core and from the others. */
  readonly heard: (Notification & { machineId?: string })[];
  readonly dir: string;
  stop(): Promise<void>;
}

export function testMachine(network: FakeNetwork, name: string, script: Script, dir = mkdtempSync(join(tmpdir(), `oren-${name}-`))): TestMachine {
  const store = openStore(join(dir, "oren.db"));
  const agents: FakeAgent[] = [];
  const core = new OrenCore({
    store,
    homeCwd: dir,
    worktreesRoot: join(dir, "worktrees"),
    attachmentsRoot: join(dir, "attachments"),
    downloadsDir: join(dir, "downloads"),
    log: () => {},
    connect: async (_agentId, events) => {
      const agent = new FakeAgent(events, script);
      agents.push(agent);
      return agent;
    },
  });
  const tailnet = new FakeTailnet(network, name);
  const host = new FakeHost();
  const failures: string[] = [];
  const machines = new Machines({
    store,
    core,
    host,
    tailnet,
    copiesRoot: join(dir, "machines"),
    receivedRoot: join(dir, "received"),
    name,
    version: "0.0.0",
    log: (line) => failures.push(line),
    retryMinMs: 20,
  });
  const heard: TestMachine["heard"] = [];
  core.on("notification", (note) => heard.push(note));
  machines.on("notification", (note) => heard.push(note));
  return {
    core,
    machines,
    tailnet,
    host,
    agents,
    heard,
    dir,
    stop: async () => {
      await machines.stop();
      await core.stop();
      if (failures.length > 0) throw new Error(`machines logged: ${failures.join("; ")}`);
    },
  };
}

export async function until(check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 3_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error("until: timed out");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** The state of the first machine `machine` has paired with. */
export async function stateOfOther(machine: TestMachine): Promise<string | undefined> {
  const { machines } = (await machine.machines.call("machines.status", {})) as { machines: { state: string }[] };
  return machines[0]?.state;
}

/** Pairs `machine` with one that shares itself as `host`; resolves with that one's id, once it is online. */
export async function pairMachines(machine: TestMachine, other: TestMachine, host: string): Promise<string> {
  const { code } = (await other.machines.call("machines.pairingCode", {})) as { code: string };
  const { machines } = (await machine.machines.call("machines.add", { host, code })) as { machines: { id: string }[] };
  await until(async () => (await stateOfOther(machine)) === "online");
  return machines[0]!.id;
}

export function removeMachine(machine: TestMachine): void {
  rmSync(machine.dir, { recursive: true, force: true });
}
