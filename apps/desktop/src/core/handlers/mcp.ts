/**
 * Settings → MCP servers: listing, adding, editing, switching off and
 * removing the person's MCP servers. Changes reach an agent the next time it
 * opens a session; ACP can't change a running session's servers.
 */
import { randomUUID } from "node:crypto";

import { OREN_SERVER_NAME } from "../../mcp/host.js";
import { BUILTIN_MCP_SETTING, builtinMcpEnabled } from "../mcpServers.js";
import type { McpServerConfig, McpServerRow, NameValue } from "../../store/index.js";
import { requireString, type CoreDeps, type HandlerTable, type Params } from "./table.js";

/** Env values and headers can be secrets: the list shows their names only. */
function masked(pairs: readonly NameValue[]): NameValue[] {
  return pairs.map(({ name }) => ({ name, value: "" }));
}

function listRow(server: McpServerRow) {
  const base = { id: server.id, name: server.name, transport: server.transport, enabled: server.enabled, updatedAt: server.updatedAt };
  if (server.transport === "stdio") return { ...base, command: server.command, args: server.args, env: masked(server.env) };
  return { ...base, url: server.url, headers: masked(server.headers) };
}

function pairsOf(value: unknown, field: string): NameValue[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`${field} must be a list of { name, value }`);
  return value.map((pair) => {
    const { name, value: text } = (pair ?? {}) as Record<string, unknown>;
    if (typeof name !== "string" || name === "" || typeof text !== "string") throw new Error(`${field} must be a list of { name, value }`);
    return { name, value: text };
  });
}

function configOf(params: Params): McpServerConfig {
  const transport = requireString(params, "transport");
  if (transport === "stdio") {
    const args = params["args"] ?? [];
    if (!Array.isArray(args) || args.some((arg) => typeof arg !== "string")) throw new Error("args must be a list of strings");
    return { transport, command: requireString(params, "command"), args: args as string[], env: pairsOf(params["env"], "env") };
  }
  if (transport === "http" || transport === "sse") {
    const url = requireString(params, "url");
    if (!/^https?:\/\//.test(url)) throw new Error("url must start with http:// or https://");
    return { transport, url, headers: pairsOf(params["headers"], "headers") };
  }
  throw new Error("transport must be stdio, http or sse");
}

function nameOf(params: Params): string {
  const name = requireString(params, "name").trim();
  if (!/^[A-Za-z0-9_-]+$/.test(name)) throw new Error("name may use letters, digits, - and _ only");
  if (name === OREN_SERVER_NAME) throw new Error(`"${OREN_SERVER_NAME}" is oren's own server`);
  return name;
}

/**
 * An edit that leaves a secret's value blank keeps the saved one: the list
 * never sends values back, so the form can't resend them.
 */
function keepSecrets(next: readonly NameValue[], saved: readonly NameValue[]): NameValue[] {
  return next.map((pair) => (pair.value === "" ? (saved.find((old) => old.name === pair.name) ?? pair) : pair));
}

function withSavedSecrets(config: McpServerConfig, saved: McpServerRow): McpServerConfig {
  if (config.transport === "stdio" && saved.transport === "stdio") return { ...config, env: keepSecrets(config.env, saved.env) };
  if (config.transport !== "stdio" && saved.transport !== "stdio") return { ...config, headers: keepSecrets(config.headers, saved.headers) };
  return config;
}

/** oren's own server as Settings shows it: its tools listed. */
export interface BuiltinServer {
  readonly name: string;
  readonly tools: readonly { readonly name: string; readonly description: string }[];
}

export function mcpHandlers(deps: CoreDeps, builtin: () => BuiltinServer): HandlerTable {
  const { mcpServers } = deps.store;
  return {
    "mcp.list": () => mcpServers.list().map(listRow),
    "mcp.builtin": () => ({ ...builtin(), enabled: builtinMcpEnabled(deps.store) }),
    // Off leaves the setting false; on removes it, back to the default.
    "mcp.setBuiltinEnabled": (params) => {
      deps.store.settings.set(BUILTIN_MCP_SETTING, params["enabled"] === true ? undefined : false);
      return { ok: true };
    },
    "mcp.add": (params) => listRow(mcpServers.add(randomUUID(), { name: nameOf(params), config: configOf(params), enabled: params["enabled"] !== false })),
    "mcp.update": (params) => {
      const id = requireString(params, "id");
      const saved = mcpServers.get(id);
      if (!saved) throw new Error(`no MCP server ${id}`);
      const config = withSavedSecrets(configOf(params), saved);
      return listRow(mcpServers.update(id, { name: nameOf(params), config, enabled: params["enabled"] !== false }));
    },
    "mcp.setEnabled": (params) => {
      mcpServers.setEnabled(requireString(params, "id"), params["enabled"] === true);
      return { ok: true };
    },
    "mcp.remove": (params) => {
      mcpServers.remove(requireString(params, "id"));
      return { ok: true };
    },
  };
}
