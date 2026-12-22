/** A group of RPC methods, and reading their params. */
import type { SessionMeta } from "../../acp/connection.js";
import type { Skills } from "../../skills/index.js";
import type { Store } from "../../store/index.js";
import type { AgentPool } from "../agentPool.js";
import type { GoalRunner } from "../goals.js";
import type { OptionsReader } from "../knownOptions.js";
import type { Prompts } from "../prompts.js";
import type { LiveSessions } from "../live.js";
import type { MessageImages } from "../messageImages.js";
import type { SettingsCatalog } from "../settingsCatalog.js";
import type { TurnRecovery } from "../turnRecovery.js";
import type { Turns } from "../turns.js";

export type Params = Record<string, unknown>;
export type Handler = (params: Params) => unknown;
export type HandlerTable = Record<string, Handler>;

/** What every handler group works with. */
export interface CoreDeps {
  readonly store: Store;
  readonly live: LiveSessions;
  readonly turns: Turns;
  /** `/goal` loops (goals.ts). */
  readonly goals: GoalRunner;
  /** Turns cut off by a restart or stopped by a usage limit (turnRecovery.ts). */
  readonly recovery: TurnRecovery;
  readonly prompts: Prompts;
  readonly pool: AgentPool;
  /** Keeps the picker's models, levels and modes up to date (knownOptions.ts). */
  readonly optionsReader: OptionsReader;
  /** The images sent with messages; a deleted thread's go with it. */
  readonly messageImages: MessageImages;
  /** Where a new thread opens when the renderer names no folder. */
  readonly homeCwd: string;
  /** Every setting oren's settings tool and Settings can change. */
  readonly settingsCatalog: SettingsCatalog;
  /** What a session of the agent opens with: its settings and skills. */
  readonly sessionMeta: (agentId: string) => SessionMeta | undefined;
  /** Where worktrees go unless Settings → Worktrees says otherwise (`~/.oren/worktrees`). */
  readonly worktreesRoot: string;
  /** Where a downloaded thread is saved (`~/Downloads`). */
  readonly downloadsDir: string;
  /** Settings → Skills; absent when oren runs without a home (tests). */
  readonly skills?: Skills;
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
