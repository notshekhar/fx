/**
 * Settings → MCP servers, as oren core keeps them (`mcp.*`,
 * apps/desktop/src/core/handlers/mcp.ts).
 *
 * Core never sends a secret back: env values and headers arrive with their
 * names and a blank value, and an edit that leaves a value blank keeps the
 * saved one. Changes reach an agent the next time it opens a session.
 */
import { useCallback, useEffect, useState } from "react";

import { loopCall } from "./transport";

export type McpTransport = "stdio" | "http" | "sse";

export interface NameValue {
  readonly name: string;
  readonly value: string;
}

interface McpServerBase {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly updatedAt: number;
}

export type McpServer =
  | (McpServerBase & {
      readonly transport: "stdio";
      readonly command: string;
      readonly args: readonly string[];
      readonly env: readonly NameValue[];
    })
  | (McpServerBase & {
      readonly transport: "http" | "sse";
      readonly url: string;
      readonly headers: readonly NameValue[];
    });

/** What `mcp.add` and `mcp.update` take. */
export type McpServerInput =
  | {
      readonly name: string;
      readonly transport: "stdio";
      readonly command: string;
      readonly args: readonly string[];
      readonly env: readonly NameValue[];
    }
  | {
      readonly name: string;
      readonly transport: "http" | "sse";
      readonly url: string;
      readonly headers: readonly NameValue[];
    };

/** oren's own server's name, which core keeps for itself. */
export const RESERVED_MCP_SERVER_NAME = "oren";

export function useMcpServers() {
  const [servers, setServers] = useState<readonly McpServer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setServers(await loopCall<readonly McpServer[]>("mcp.list"));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setServers((current) => current ?? []);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { servers, error, reload };
}

/** oren's own server, which every agent gets unless switched off: its tools listed. */
export interface BuiltinMcpServer {
  readonly name: string;
  readonly enabled: boolean;
  readonly tools: readonly { readonly name: string; readonly description: string }[];
}

/**
 * oren's own server, null while loading and when this core has no built-in
 * server to report. Switching it applies optimistically and reverts if the
 * core refuses.
 */
export function useBuiltinMcpServer(): {
  readonly server: BuiltinMcpServer | null;
  readonly setEnabled: (enabled: boolean) => Promise<void>;
} {
  const [server, setServer] = useState<BuiltinMcpServer | null>(null);
  useEffect(() => {
    let cancelled = false;
    loopCall<BuiltinMcpServer>("mcp.builtin")
      .then((answer) => {
        if (!cancelled) setServer(answer);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const setEnabled = useCallback(async (enabled: boolean) => {
    setServer((current) => (current ? { ...current, enabled } : current));
    try {
      await loopCall("mcp.setBuiltinEnabled", { enabled });
    } catch (cause) {
      setServer((current) => (current ? { ...current, enabled: !enabled } : current));
      throw cause;
    }
  }, []);
  return { server, setEnabled };
}

export const mcpActions = {
  add: (input: McpServerInput) => loopCall<McpServer>("mcp.add", { ...input }),
  update: (id: string, input: McpServerInput & { readonly enabled: boolean }) =>
    loopCall<McpServer>("mcp.update", { id, ...input }),
  setEnabled: (id: string, enabled: boolean) => loopCall("mcp.setEnabled", { id, enabled }),
  remove: (id: string) => loopCall("mcp.remove", { id }),
};
