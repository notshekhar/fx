/**
 * The MCP protocol, server side, for oren's own tools: initialize, ping,
 * tools/list and tools/call over JSON-RPC 2.0. That's all an agent asks of a
 * tools-only server, so it is written out here instead of pulling in an SDK.
 *
 * One `McpSession` per connection; it knows which thread is calling, so every
 * tool runs for that thread.
 */

/** A JSON Schema object for a tool's arguments. */
export type JsonSchema = Record<string, unknown>;

export interface ToolContext {
  /** The oren thread whose agent called the tool. */
  readonly sessionId: string;
}

/** An image a tool hands back (a device screenshot), base64-encoded. */
export interface ToolImage {
  readonly data: string;
  readonly mimeType: string;
}

export interface ToolResult {
  readonly text: string;
  readonly images?: readonly ToolImage[];
  readonly isError?: boolean;
}

export interface OrenTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  run(args: Record<string, unknown>, context: ToolContext): ToolResult | Promise<ToolResult>;
}

export interface ServerInfo {
  readonly name: string;
  readonly version: string;
  /** Read into the agent's system prompt by clients that support it (Claude Code). */
  readonly instructions: string;
}

interface JsonRpcRequest {
  readonly jsonrpc: "2.0";
  readonly id?: string | number | null;
  readonly method: string;
  readonly params?: Record<string, unknown>;
}

export type JsonRpcResponse =
  | { readonly jsonrpc: "2.0"; readonly id: string | number | null; readonly result: unknown }
  | { readonly jsonrpc: "2.0"; readonly id: string | number | null; readonly error: { code: number; message: string } };

/** Newest first; a client asking for one of these gets it back. */
const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const PARSE_ERROR = -32700;

export function textResult(text: string): ToolResult {
  return { text };
}

export function errorResult(text: string): ToolResult {
  return { text, isError: true };
}

export class McpSession {
  readonly #tools: () => readonly OrenTool[];
  readonly #context: ToolContext;
  readonly #info: ServerInfo;

  constructor(tools: () => readonly OrenTool[], context: ToolContext, info: ServerInfo) {
    this.#tools = tools;
    this.#context = context;
    this.#info = info;
  }

  /** One line from the client; the line to answer with, or undefined for a notification. */
  async handleLine(line: string): Promise<string | undefined> {
    let request: JsonRpcRequest;
    try {
      request = JSON.parse(line) as JsonRpcRequest;
    } catch {
      return JSON.stringify(failure(null, PARSE_ERROR, "invalid JSON"));
    }
    const response = await this.handle(request);
    return response ? JSON.stringify(response) : undefined;
  }

  async handle(request: JsonRpcRequest): Promise<JsonRpcResponse | undefined> {
    // Notifications (initialized, cancelled) carry no id and want no answer.
    if (request.id === undefined) return undefined;
    const id = request.id;
    switch (request.method) {
      case "initialize":
        return success(id, this.#initialize(request.params));
      case "ping":
        return success(id, {});
      case "tools/list":
        return success(id, { tools: this.#tools().map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
      case "tools/call":
        return this.#call(id, request.params);
      default:
        return failure(id, METHOD_NOT_FOUND, `Method not found: ${request.method}`);
    }
  }

  #initialize(params: Record<string, unknown> | undefined) {
    const asked = params?.["protocolVersion"];
    const protocolVersion = typeof asked === "string" && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0];
    return {
      protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: this.#info.name, version: this.#info.version },
      instructions: this.#info.instructions,
    };
  }

  async #call(id: string | number | null, params: Record<string, unknown> | undefined): Promise<JsonRpcResponse> {
    const name = params?.["name"];
    const tool = this.#tools().find((candidate) => candidate.name === name);
    if (!tool) return failure(id, INVALID_PARAMS, `Unknown tool: ${String(name)}`);
    const args = (params?.["arguments"] ?? {}) as Record<string, unknown>;
    // A tool's own failure is a result the agent reads, not a protocol error.
    const result = await Promise.resolve()
      .then(() => tool.run(args, this.#context))
      .catch((error: unknown) => errorResult(error instanceof Error ? error.message : String(error)));
    const images = (result.images ?? []).map((image) => ({ type: "image", data: image.data, mimeType: image.mimeType }));
    return success(id, {
      content: [{ type: "text", text: result.text }, ...images],
      ...(result.isError ? { isError: true } : {}),
    });
  }
}

function success(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function failure(id: string | number | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}
