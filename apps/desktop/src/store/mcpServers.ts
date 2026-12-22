/** The MCP servers the person added in Settings → MCP servers. */
import type { DatabaseSync } from "node:sqlite";

export interface NameValue {
  readonly name: string;
  readonly value: string;
}

/** A server oren starts itself (stdio) or reaches over the network (http/sse). */
export type McpServerConfig =
  | { readonly transport: "stdio"; readonly command: string; readonly args: readonly string[]; readonly env: readonly NameValue[] }
  | { readonly transport: "http" | "sse"; readonly url: string; readonly headers: readonly NameValue[] };

export type McpServerRow = McpServerConfig & {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
};

export interface McpServerInput {
  readonly name: string;
  readonly config: McpServerConfig;
  readonly enabled?: boolean;
}

interface RawServer {
  id: string;
  name: string;
  transport: string;
  config: string;
  enabled: number;
  created_at: number;
  updated_at: number;
}

function toRow(raw: RawServer): McpServerRow {
  const config = { ...(JSON.parse(raw.config) as object), transport: raw.transport } as McpServerConfig;
  return { ...config, id: raw.id, name: raw.name, enabled: raw.enabled === 1, createdAt: raw.created_at, updatedAt: raw.updated_at };
}

/** The transport's own fields, without the transport name (a column of its own). */
function configJson(config: McpServerConfig): string {
  const { transport: _transport, ...rest } = config;
  return JSON.stringify(rest);
}

export class McpServers {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  list(): McpServerRow[] {
    const rows = this.#db.prepare("SELECT * FROM mcp_servers ORDER BY created_at").all() as unknown as RawServer[];
    return rows.map(toRow);
  }

  get(id: string): McpServerRow | null {
    const row = this.#db.prepare("SELECT * FROM mcp_servers WHERE id = ?").get(id) as RawServer | undefined;
    return row ? toRow(row) : null;
  }

  add(id: string, input: McpServerInput): McpServerRow {
    const at = this.#now();
    this.#db
      .prepare(
        `INSERT INTO mcp_servers (id, name, transport, config, enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, input.name, input.config.transport, configJson(input.config), input.enabled === false ? 0 : 1, at, at);
    return this.get(id)!;
  }

  update(id: string, input: McpServerInput): McpServerRow {
    this.#db
      .prepare("UPDATE mcp_servers SET name = ?, transport = ?, config = ?, enabled = ?, updated_at = ? WHERE id = ?")
      .run(input.name, input.config.transport, configJson(input.config), input.enabled === false ? 0 : 1, this.#now(), id);
    const row = this.get(id);
    if (!row) throw new Error(`no MCP server ${id}`);
    return row;
  }

  setEnabled(id: string, enabled: boolean): void {
    this.#db.prepare("UPDATE mcp_servers SET enabled = ?, updated_at = ? WHERE id = ?").run(enabled ? 1 : 0, this.#now(), id);
  }

  remove(id: string): void {
    this.#db.prepare("DELETE FROM mcp_servers WHERE id = ?").run(id);
  }
}
