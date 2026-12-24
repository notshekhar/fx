/**
 * A sign-in another machine's agent finishes in a terminal. A window opened
 * over there would be out of reach, so the machine hands over the script and
 * oren runs it in a terminal of its own (components/settings/SignInTerminalDialog.tsx).
 */
import { type EnvironmentId, type ScopedThreadRef, ThreadId } from "@loop/contracts";
import { scopeThreadRef } from "@loop/runtime/environment";
import { create } from "zustand";

import { randomHex } from "../lib/utils";
import { type AgentRow, agentActions } from "./agents";
import { currentHost, currentMachineId } from "./currentMachine";
import { hostOfEnvironment } from "./machineHost";
import { typeInTerminal } from "./terminalRuns";

export interface SignInTerminal {
  readonly agentId: string;
  readonly agentName: string;
  readonly threadRef: ScopedThreadRef;
  readonly terminalId: string;
  readonly cwd: string;
}

export const useSignInTerminal = create<{ readonly open: SignInTerminal | null }>(() => ({ open: null }));

const shellQuoted = (path: string) => `'${path.replaceAll("'", `'\\''`)}'`;

export async function openSignInTerminal({ id, name }: AgentRow, { script, cwd }: { script: string; cwd: string }): Promise<void> {
  const machineId = currentMachineId();
  if (machineId === null) return;
  // Terminals belong to threads; this one's exists in name only.
  const threadId = ThreadId.make(`sign-in-${randomHex(8)}`);
  const terminalId = "term-1";
  await typeInTerminal(currentHost(), { threadId, terminalId, cwd }, `${shellQuoted(script)}\r`);
  const threadRef = scopeThreadRef(machineId as EnvironmentId, threadId);
  useSignInTerminal.setState({ open: { agentId: id, agentName: name, threadRef, terminalId, cwd } });
}

/** Ends its shell, and asks the agent whether it is signed in now. */
export async function closeSignInTerminal({ agentId, threadRef, terminalId }: SignInTerminal): Promise<void> {
  useSignInTerminal.setState({ open: null });
  await hostOfEnvironment(threadRef.environmentId).pty()?.close(threadRef.threadId, terminalId);
  await agentActions.refresh(agentId);
}
