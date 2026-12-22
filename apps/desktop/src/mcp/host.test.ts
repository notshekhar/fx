/**
 * oren's MCP server end to end: the real bridge as a subprocess, speaking MCP
 * on its stdio, reaching the host over a real Unix socket.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";

import { McpHost } from "./host.js";
import { textResult, type OrenTool } from "./protocol.js";

const BRIDGE = join(import.meta.dir, "bridge.ts");

/** Short on purpose: a Unix socket path is limited to ~104 bytes on macOS. */
const socketPath = `/tmp/oren-mcp-test-${process.pid}.sock`;

const whoami: OrenTool = {
  name: "whoami",
  description: "Says which thread called.",
  inputSchema: { type: "object", properties: {} },
  run: (_args, { sessionId }) => textResult(`thread ${sessionId}`),
};

const broken: OrenTool = {
  name: "broken",
  description: "Always fails.",
  inputSchema: { type: "object", properties: {} },
  run: () => {
    throw new Error("nope");
  },
};

let host: McpHost;
let children: ChildProcess[] = [];

async function startHost(): Promise<McpHost> {
  host = new McpHost({
    socketPath,
    bridge: { command: process.execPath, args: [BRIDGE], env: {} },
    tools: () => [whoami, broken],
    info: { name: "oren", version: "test", instructions: "be nice" },
  });
  await host.start();
  return host;
}

/** Starts the bridge the way an agent would, from the host's `mcpServers` entry. */
function agentFor(sessionId: string, tokenOverride?: string) {
  const entry = host.serverFor(sessionId);
  const env = Object.fromEntries(entry.env.map(({ name, value }) => [name, value]));
  if (tokenOverride) env["OREN_MCP_TOKEN"] = tokenOverride;
  const child = spawn(entry.command, entry.args, { env: { ...process.env, ...env }, stdio: ["pipe", "pipe", "pipe"] });
  children.push(child);
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  let id = 0;
  return {
    child,
    async request(method: string, params: Record<string, unknown> = {}) {
      child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params })}\n`);
      const { value } = await lines.next();
      return JSON.parse(String(value)) as { result?: Record<string, unknown>; error?: { message: string } };
    },
  };
}

afterEach(async () => {
  for (const child of children) child.kill();
  children = [];
  await host?.stop();
});

describe("oren MCP host", () => {
  test("an agent initializes, lists the tools and calls one as its own thread", async () => {
    await startHost();
    const agent = agentFor("thread-a");
    const init = await agent.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t" } });
    expect(init.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "oren" }, instructions: "be nice" });
    const list = await agent.request("tools/list");
    expect((list.result!["tools"] as { name: string }[]).map((tool) => tool.name)).toEqual(["whoami", "broken"]);
    const call = await agent.request("tools/call", { name: "whoami", arguments: {} });
    expect(call.result).toEqual({ content: [{ type: "text", text: "thread thread-a" }] });
  });

  test("two threads' agents each act as their own thread", async () => {
    await startHost();
    const a = agentFor("thread-a");
    const b = agentFor("thread-b");
    const [fromA, fromB] = await Promise.all([
      a.request("tools/call", { name: "whoami" }),
      b.request("tools/call", { name: "whoami" }),
    ]);
    expect(fromA.result).toEqual({ content: [{ type: "text", text: "thread thread-a" }] });
    expect(fromB.result).toEqual({ content: [{ type: "text", text: "thread thread-b" }] });
  });

  test("a tool's failure comes back as an error result the agent can read", async () => {
    await startHost();
    const call = await agentFor("thread-a").request("tools/call", { name: "broken" });
    expect(call.result).toEqual({ content: [{ type: "text", text: "nope" }], isError: true });
  });

  test("a bridge with a made-up token is refused", async () => {
    await startHost();
    const agent = agentFor("thread-a", "not-a-real-token");
    const exited = new Promise<number | null>((resolve) => agent.child.once("exit", resolve));
    agent.child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })}\n`);
    expect(await exited).toBe(0);
  });
});
