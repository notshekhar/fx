/**
 * The MCP servers a thread's agent session opens with: the person's enabled
 * servers that this agent can reach, then fx's own.
 */
import type { McpServer, McpServerStdio } from "@agentclientprotocol/sdk";

import type { McpTransports } from "../acp/connection.js";
import type { McpServerRow, Store } from "../store/index.js";

/** fx's own server for a thread (mcp/host.ts); absent in tests and before main wires it. */
export type FxServerFor = (sessionId: string) => McpServerStdio;

/** Whether an agent with these transports can run the server; stdio always works. */
export function reachable(server: McpServerRow, transports: McpTransports): boolean {
  if (server.transport === "stdio") return true;
  return server.transport === "http" ? transports.http : transports.sse;
}

export function toAcpServer(server: McpServerRow): McpServer {
  if (server.transport === "stdio") {
    return { name: server.name, command: server.command, args: [...server.args], env: [...server.env] };
  }
  return { type: server.transport, name: server.name, url: server.url, headers: [...server.headers] };
}

/** The setting that switches fx's own server off; it is on until set to false. */
export const BUILTIN_MCP_SETTING = "mcp.fx.enabled";

export function builtinMcpEnabled(store: Store): boolean {
  return store.settings.get<boolean>(BUILTIN_MCP_SETTING) !== false;
}

export function threadMcpServers(store: Store, fxServerFor?: FxServerFor) {
  return (sessionId: string, transports: McpTransports): McpServer[] => {
    const own = store.mcpServers
      .list()
      .filter((server) => server.enabled && reachable(server, transports))
      .map(toAcpServer);
    return fxServerFor && builtinMcpEnabled(store) ? [...own, fxServerFor(sessionId)] : own;
  };
}
