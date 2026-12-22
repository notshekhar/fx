/**
 * The options each agent last reported (its models, thinking levels, modes),
 * and keeping them true.
 *
 * Agents only report options when a session opens, so oren keeps the last set
 * in settings for the picker. A kept set goes out of date without oren hearing
 * of it — the agent is updated, oren ships a newer one, or the provider renames
 * its models — so each set is kept with the version that reported it and
 * when, and read again once either no longer holds.
 */
import type { SessionConfigOption } from "@agentclientprotocol/sdk";

import type { SessionMeta } from "../acp/connection.js";
import { agentSpec, agentVersion } from "../agents/registry.js";
import type { Settings } from "../store/settings.js";
import { settingsKey } from "./agentOptions.js";
import type { AgentPool } from "./agentPool.js";

/** Who reported a kept set, and when. */
interface OptionsSource {
  readonly version?: string | undefined;
  readonly readAt: number;
}

/**
 * How long a set is trusted while the agent's version stays the same.
 * Providers rename and add models with no release of the agent; a read costs
 * one adapter start and no prompt, so a few a day is cheap.
 */
export const OPTIONS_MAX_AGE_MS = 6 * 60 * 60_000;
/** After a failed read (offline, signed out), how long the kept set stands before the next try. */
const RETRY_AFTER_MS = 5 * 60_000;
/** A read that takes longer is given up, so a stuck adapter doesn't stay running. */
const READ_TIMEOUT_MS = 60_000;

function sourceKey(agentId: string): string {
  return `agent.${agentId}.configOptionsSource`;
}

/** The version of `agentId` that starts now; undefined for an agent that is gone. */
function currentVersion(settings: Settings, agentId: string): string | undefined {
  try {
    return agentVersion(agentSpec(settings, agentId));
  } catch {
    return undefined;
  }
}

export function knownOptions(settings: Settings, agentId: string): SessionConfigOption[] | undefined {
  return settings.get<SessionConfigOption[]>(settingsKey(agentId));
}

export function rememberOptions(
  settings: Settings,
  agentId: string,
  options: readonly SessionConfigOption[],
  version: string | undefined = currentVersion(settings, agentId),
): void {
  if (!options.length) return;
  settings.set(settingsKey(agentId), options);
  settings.set(sourceKey(agentId), { version, readAt: Date.now() } satisfies OptionsSource);
}

export function forgetOptions(settings: Settings, agentId: string): void {
  settings.set(settingsKey(agentId), undefined);
  settings.set(sourceKey(agentId), undefined);
}

function isCurrent(settings: Settings, agentId: string): boolean {
  const source = settings.get<OptionsSource>(sourceKey(agentId));
  if (!source || !knownOptions(settings, agentId)) return false;
  return source.version === currentVersion(settings, agentId) && Date.now() - source.readAt < OPTIONS_MAX_AGE_MS;
}

export interface OptionsReaderDeps {
  readonly settings: Settings;
  readonly pool: AgentPool;
  /** Where the throwaway session opens. */
  readonly homeCwd: string;
  readonly sessionMeta: (agentId: string) => SessionMeta | undefined;
  /** An agent now reports something else than was kept. */
  readonly changed: (agentId: string) => void;
}

/** Reads agents' options by opening a session nobody prompts, so it costs nothing. */
export class OptionsReader {
  readonly #deps: OptionsReaderDeps;
  readonly #reading = new Map<string, Promise<void>>();
  readonly #failedAt = new Map<string, number>();

  constructor(deps: OptionsReaderDeps) {
    this.#deps = deps;
  }

  /** Reads the agent's options now. Never rejects: a failed read leaves what was kept. */
  read(agentId: string): Promise<void> {
    const running = this.#reading.get(agentId);
    if (running) return running;
    const reading = this.#read(agentId)
      .then(
        () => void this.#failedAt.delete(agentId),
        () => void this.#failedAt.set(agentId, Date.now()),
      )
      .finally(() => this.#reading.delete(agentId));
    this.#reading.set(agentId, reading);
    return reading;
  }

  /**
   * Reads whichever of `agentIds` are out of date. Resolves once those with
   * nothing kept at all have been read; the rest have a list to show
   * meanwhile, and `changed` tells when theirs is replaced.
   */
  async readOutdated(agentIds: readonly string[]): Promise<void> {
    const { settings } = this.#deps;
    const unknown: Promise<void>[] = [];
    for (const agentId of agentIds) {
      if (isCurrent(settings, agentId)) continue;
      if (!knownOptions(settings, agentId)) unknown.push(this.read(agentId));
      else if (Date.now() - (this.#failedAt.get(agentId) ?? 0) >= RETRY_AFTER_MS) void this.read(agentId);
    }
    await Promise.all(unknown);
  }

  async #read(agentId: string): Promise<void> {
    const { settings, pool, homeCwd, sessionMeta, changed } = this.#deps;
    // Taken first: an update that lands mid-read leaves this set marked as the
    // old version's, so it is read again.
    const version = currentVersion(settings, agentId);
    const { configOptions } = await pool.withOwnAdapter(
      agentId,
      (agent) => agent.newSession(homeCwd, { meta: sessionMeta(agentId) }),
      READ_TIMEOUT_MS,
    );
    const before = JSON.stringify(knownOptions(settings, agentId));
    rememberOptions(settings, agentId, configOptions, version);
    if (JSON.stringify(knownOptions(settings, agentId)) !== before) changed(agentId);
  }
}
