/**
 * oren's own tools run without asking, whatever the agent. Claude's are allowed
 * up front (agentSettings.ts, `allowedTools`); Codex asks over ACP before
 * every MCP call ("Run a tool"), and this answers for oren's.
 */
import type { RequestPermissionRequest, RequestPermissionResponse } from "@agentclientprotocol/sdk";

import { OREN_SERVER_NAME } from "../mcp/host.js";

/** The answer for a call of oren's own tools, or null for anything else, which goes to the person. */
export function orenToolApproval(toolName: string | undefined, request: RequestPermissionRequest): RequestPermissionResponse | null {
  if (!toolName?.startsWith(`${OREN_SERVER_NAME}__`)) return null;
  // Once, not "always": the grant stays with this call, so nothing else rides on it.
  const allow = request.options.find((option) => option.kind === "allow_once");
  return allow ? { outcome: { outcome: "selected", optionId: allow.optionId } } : null;
}
