/**
 * oren's MCP host as the app runs it: the socket under oren's folder, and the
 * bridge started with oren's own executable running as plain Node — so it works
 * the same from a checkout and from the packaged app, with no Node installed.
 */
import { join } from "node:path";

import { McpHost } from "./host.js";
import type { OrenTool } from "./protocol.js";
import { OREN_INSTRUCTIONS } from "./instructions.js";

export interface OrenMcpOptions {
  readonly orenHome: string;
  /** The built app's `dist/`, where build.ts puts `mcp/bridge.cjs`. */
  readonly distDirectory: string;
  readonly version: string;
  readonly tools: () => readonly OrenTool[];
  readonly log: (line: string) => void;
}

export function createOrenMcpHost(options: OrenMcpOptions): McpHost {
  return new McpHost({
    // Per process: a dev build and the installed app can share ~/.oren without
    // one taking the other's socket.
    socketPath: join(options.orenHome, "run", `mcp-${process.pid}.sock`),
    bridge: {
      command: process.execPath,
      args: [join(options.distDirectory, "mcp", "bridge.cjs")],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    },
    tools: options.tools,
    info: { name: "oren", version: options.version, instructions: OREN_INSTRUCTIONS },
    log: options.log,
  });
}
