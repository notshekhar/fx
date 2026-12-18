/** A group of RPC methods, and reading their params. */
import type { Store } from "../../store/index.js";
import type { AgentPool } from "../agentPool.js";
import type { Approvals } from "../approvals.js";
import type { LiveSessions } from "../live.js";
import type { Turns } from "../turns.js";

export type Params = Record<string, unknown>;
export type Handler = (params: Params) => unknown;
export type HandlerTable = Record<string, Handler>;

/** What every handler group works with. */
export interface CoreDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly turns: Turns;
  readonly approvals: Approvals;
  readonly pool: AgentPool;
  /** Where a new thread opens when the renderer names no folder. */
  readonly homeCwd: string;
}

export function requireString(params: Params, key: string): string {
  const value = params[key];
  if (typeof value !== "string" || value === "") throw new Error(`${key} is required`);
  return value;
}

export function optionalString(params: Params, key: string): string | undefined {
  const value = params[key];
  return typeof value === "string" && value !== "" ? value : undefined;
}
