/**
 * oren's MCP server, main-process side: a Unix socket the stdio bridge
 * (bridge.ts) connects to, one MCP session per connection.
 *
 * Each thread gets a random token, passed to its agent in the bridge's env.
 * The bridge's first line is that token, so a connection runs its tools for
 * the thread it belongs to — and an agent can't speak for another thread.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { dirname } from "node:path";
import { createInterface } from "node:readline";

import type { McpServerStdio } from "@agentclientprotocol/sdk";

import { McpSession, type OrenTool, type ServerInfo } from "./protocol.js";

/** How the agent starts the bridge: oren's own executable, running bridge.cjs as Node. */
export interface BridgeCommand {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

export interface McpHostOptions {
  readonly socketPath: string;
  readonly bridge: BridgeCommand;
  readonly tools: () => readonly OrenTool[];
  readonly info: ServerInfo;
  readonly log?: (line: string) => void;
}

/** The name agents see; Claude Code calls the tools `mcp__oren__<tool>`. */
export const OREN_SERVER_NAME = "oren";

export class McpHost {
  readonly #options: McpHostOptions;
  readonly #threads = new Map<string, string>();
  readonly #tokens = new Map<string, string>();
  readonly #sockets = new Set<Socket>();
  #server: Server | undefined;

  constructor(options: McpHostOptions) {
    this.#options = options;
  }

  async start(): Promise<void> {
    const { socketPath } = this.#options;
    mkdirSync(dirname(socketPath), { recursive: true });
    // A socket file left by a crash would make listen fail with EADDRINUSE.
    rmSync(socketPath, { force: true });
    const server = createServer((socket) => this.#accept(socket));
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, () => resolve());
    });
    this.#server = server;
  }

  async stop(): Promise<void> {
    for (const socket of this.#sockets) socket.destroy();
    await new Promise<void>((resolve) => (this.#server ? this.#server.close(() => resolve()) : resolve()));
    rmSync(this.#options.socketPath, { force: true });
  }

  /** The `oren` entry for a thread's `mcpServers`. */
  serverFor(sessionId: string): McpServerStdio {
    const { bridge, socketPath } = this.#options;
    const env = { ...bridge.env, OREN_MCP_SOCKET: socketPath, OREN_MCP_TOKEN: this.#tokenFor(sessionId) };
    return {
      name: OREN_SERVER_NAME,
      command: bridge.command,
      args: [...bridge.args],
      env: Object.entries(env).map(([name, value]) => ({ name, value })),
    };
  }

  #tokenFor(sessionId: string): string {
    const known = this.#tokens.get(sessionId);
    if (known) return known;
    const token = randomBytes(24).toString("hex");
    this.#tokens.set(sessionId, token);
    this.#threads.set(token, sessionId);
    return token;
  }

  #accept(socket: Socket): void {
    this.#sockets.add(socket);
    socket.on("close", () => this.#sockets.delete(socket));
    socket.on("error", (error) => this.#options.log?.(`mcp socket: ${error.message}`));
    let session: McpSession | undefined;
    createInterface({ input: socket }).on("line", (line) => {
      if (!session) {
        session = this.#authenticate(line);
        if (!session) socket.destroy();
        return;
      }
      void session.handleLine(line).then((answer) => {
        if (answer !== undefined && !socket.destroyed) socket.write(`${answer}\n`);
      });
    });
  }

  /** The bridge's first line names its thread by token; anything else is refused. */
  #authenticate(line: string): McpSession | undefined {
    let token: unknown;
    try {
      token = (JSON.parse(line) as { token?: unknown }).token;
    } catch {
      return undefined;
    }
    const sessionId = typeof token === "string" ? this.#threads.get(token) : undefined;
    if (!sessionId) return undefined;
    return new McpSession(this.#options.tools, { sessionId }, this.#options.info);
  }
}
