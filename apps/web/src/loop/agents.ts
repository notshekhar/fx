/**
 * Settings → Agents, as oren core reports it: every agent oren can run, whether
 * it is installed, current and signed in, and the ACP registry's agents that
 * can be added. Re-read whenever core says an agent changed (`agents` part).
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { useMachineRead } from "./machineReads";
import { loopCall, onLoopEvent } from "./transport";
import { currentMachineId } from "./currentMachine";

export interface AgentAccount {
  readonly label: string;
  readonly description?: string | null;
  readonly active?: boolean | null;
  readonly name?: string | null;
  readonly email?: string | null;
  readonly organization?: string | null;
}

export type AgentState = "ready" | "signed-out" | "not-required" | "unknown" | "error" | "off";

export interface AgentSignInMethod {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  /** Runs in Terminal (interactive), rather than by the agent itself. */
  readonly terminal: boolean;
}

export interface AgentRow {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly icon?: string;
  readonly builtin: boolean;
  readonly registryId?: string;
  readonly enabled: boolean;
  readonly source: "bundled" | "binary" | "npx" | "uvx";
  readonly version?: string;
  readonly latestVersion?: string;
  readonly updateAvailable: boolean;
  readonly state: AgentState;
  readonly accounts: readonly AgentAccount[];
  readonly authMethods: readonly AgentSignInMethod[];
  readonly canLogout: boolean;
  readonly error?: string;
  readonly busy?: string;
  /** The variable oren points at an account's own folder; absent when oren can't keep an account's sign-in apart by itself. */
  /** How much of its program has been downloaded, 0 to 1, while `busy` is that download. */
  readonly downloaded?: number;
  readonly homeVariable?: string;
  /** Set when this row is an account of another agent. */
  readonly account?: {
    readonly agentId: string;
    readonly name: string;
    readonly env: Readonly<Record<string, string>>;
  };
}

export interface RegistryAgentRow {
  readonly id: string;
  readonly registryId: string;
  readonly name: string;
  readonly version: string;
  readonly description?: string;
  readonly icon?: string;
  readonly repository?: string;
  readonly website?: string;
  readonly distribution?: "binary" | "npx" | "uvx";
  readonly installed: boolean;
}

/** Calls `listener` (debounced) whenever core says an agent's row changed. */
function useAgentChanges(listener: () => void): void {
  const latest = useRef(listener);
  latest.current = listener;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onLoopEvent((event) => {
      if ((event.part as { type?: unknown } | null)?.type !== "agents") return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => latest.current(), 150);
    });
    return () => {
      off();
      if (timer) clearTimeout(timer);
    };
  }, []);
}

export function useAgents() {
  const [agents, setAgents] = useState<readonly AgentRow[] | null>(null);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async (check: boolean) => {
    if (check) setChecking(true);
    try {
      setAgents(await loopCall<readonly AgentRow[]>("agents.list", { check }));
    } catch {
      setAgents((current) => current ?? []);
    } finally {
      if (check) setChecking(false);
    }
  }, []);

  // The quick list first, then again once every agent has said whether it is signed in.
  const read = useCallback(() => load(false).then(() => load(true)), [load]);
  useMachineRead(read);
  useAgentChanges(() => void load(false));

  // Back from Terminal (a sign-in there): ask again.
  useEffect(() => {
    const onFocus = () => void load(true);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  return { agents, checking, reload: load };
}

export function useAgentRegistry(enabled: boolean) {
  const [agents, setAgents] = useState<readonly RegistryAgentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async (refresh = false) => {
    try {
      setAgents(await loopCall<readonly RegistryAgentRow[]>("agents.registry", { refresh }));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);
  const read = useCallback(() => {
    if (enabled) void load();
  }, [enabled, load]);
  useMachineRead(read);
  useAgentChanges(read);
  return { agents, error, reload: load };
}

/** An account runs its agent's program, so only the agent itself is updated. */
export function canUpdate(agent: AgentRow): boolean {
  return agent.updateAvailable && agent.account === undefined;
}

/** The agents "Update all" updates: not one already being installed. */
export function outdatedAgents(agents: readonly AgentRow[]): readonly AgentRow[] {
  return agents.filter((agent) => canUpdate(agent) && agent.busy === undefined);
}

export interface SignInStarted {
  /** It goes on in a terminal, where the person finishes it. */
  readonly terminal: boolean;
  /** On another machine: what to run in a terminal of oren's, and where. An older oren opens one over there instead. */
  readonly script?: string;
  readonly cwd?: string;
  readonly row: AgentRow;
}

export const agentActions = {
  install: (registryId: string) => loopCall<AgentRow>("agents.install", { registryId }),
  update: (agentId: string) => loopCall<AgentRow>("agents.update", { agentId }),
  uninstall: (agentId: string) => loopCall("agents.uninstall", { agentId }),
  setEnabled: (agentId: string, enabled: boolean) => loopCall<AgentRow>("agents.setEnabled", { agentId, enabled }),
  refresh: (agentId: string) => loopCall<AgentRow>("agents.refresh", { agentId }),
  signIn: (agentId: string, methodId: string) =>
    loopCall<SignInStarted>("agents.signIn", { agentId, methodId, inOren: currentMachineId() !== null }),
  signOut: (agentId: string) => loopCall<AgentRow>("agents.signOut", { agentId }),
  addAccount: (agentId: string, name: string, env: Record<string, string>) =>
    loopCall<AgentRow>("agents.addAccount", { agentId, name, env }),
  updateAccount: (accountId: string, name: string, env: Record<string, string>) =>
    loopCall<AgentRow>("agents.updateAccount", { agentId: accountId, name, env }),
  removeAccount: (accountId: string) => loopCall("agents.removeAccount", { agentId: accountId }),
};

/** Where an agent's sign-in prompts (a link to open, a code) are filed; another machine's under its id too (desktop machines/signInPrompts.ts). */
export function agentPromptSession(agentId: string): string {
  const machineId = currentMachineId();
  return machineId ? `agent:${agentId}@${machineId}` : `agent:${agentId}`;
}
