/**
 * fx's MCP host as the app runs it: the socket under fx's folder, and the
 * bridge started with fx's own executable running as plain Node — so it works
 * the same from a checkout and from the packaged app, with no Node installed.
 */
import { join } from "node:path";

import { McpHost } from "./host.js";
import type { FxTool } from "./protocol.js";
import { FX_INSTRUCTIONS } from "./instructions.js";

export interface FxMcpOptions {
  readonly fxHome: string;
  /** The built app's `dist/`, where build.ts puts `mcp/bridge.cjs`. */
  readonly distDirectory: string;
  readonly version: string;
  readonly tools: () => readonly FxTool[];
  readonly log: (line: string) => void;
}

export function createFxMcpHost(options: FxMcpOptions): McpHost {
  return new McpHost({
    // Per process: a dev build and the installed app can share ~/.fx without
    // one taking the other's socket.
    socketPath: join(options.fxHome, "run", `mcp-${process.pid}.sock`),
    bridge: {
      command: process.execPath,
      args: [join(options.distDirectory, "mcp", "bridge.cjs")],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    },
    tools: options.tools,
    info: { name: "fx", version: options.version, instructions: FX_INSTRUCTIONS },
    log: options.log,
  });
}
