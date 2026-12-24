/**
 * Commands the person runs themselves: `!bun test` in the input opens a
 * terminal of the thread's, types the command there, and leaves a row in the
 * thread that opens it. No agent is asked anything.
 */
import type { ScopedThreadRef } from "@loop/contracts";

import { randomHex } from "../lib/utils";
import { useRightPanelStore } from "../rightPanelStore";
import { sessionForDraft } from "./handlers/dispatch";
import { hostOfEnvironment } from "./machineHost";
import { commandTerminalId } from "./shared/terminalLabels";
import type { LoopHost } from "./transport";

/** Opening a terminal here can fail only one way worth words: there is no shell to open. */
const NO_TERMINAL = "Terminals need oren's desktop app";

/**
 * The command in a `!cmd` message, or null for an ordinary one: "!!! wow"
 * and a Markdown image ("![…") are things people write to agents.
 */
export function terminalCommandOf(text: string): string | null {
  return /^!(?![![])\s*(\S[\s\S]*)$/.exec(text.trim())?.[1] ?? null;
}

export interface TerminalRunInput {
  readonly threadRef: ScopedThreadRef;
  readonly command: string;
  /** The folder the thread works in; a new worktree's replaces it. */
  readonly cwd: string;
  /** Makes the thread first, when this is what starts it. */
  readonly bootstrap: Parameters<typeof sessionForDraft>[1];
}

/**
 * Runs `command` in a new terminal of the thread's. The panel stays as it is:
 * the thread's row opens the terminal when it is wanted.
 */
export async function runInThreadTerminal({ threadRef, command, cwd, bootstrap }: TerminalRunInput): Promise<void> {
  const host = hostOfEnvironment(threadRef.environmentId);
  if (!host.pty()) throw new Error(NO_TERMINAL);
  const sessionId = await sessionForDraft(threadRef.threadId, bootstrap, host);
  const folder = bootstrap?.prepareWorktree ? await threadFolder(host, sessionId, cwd) : cwd;
  // Not `term-N`: those are used again after a tab closes, and an old row must never open another command's terminal.
  const terminalId = commandTerminalId(randomHex(8));
  await host.call("session.noteTerminal", { sessionId, terminalId, command });
  useRightPanelStore.getState().addTerminal(threadRef, terminalId, command);
  await typeInTerminal(host, { threadId: threadRef.threadId, terminalId, cwd: folder }, `${command}\r`);
}

/**
 * Shows the terminal a command ran in. Its shell may be gone (the tab was
 * closed, oren was restarted): then a new one opens with the command typed but
 * not run, as running it again is the person's call.
 */
export async function showThreadTerminal(
  threadRef: ScopedThreadRef,
  run: { readonly terminalId: string; readonly command: string },
  cwd: string,
): Promise<void> {
  const host = hostOfEnvironment(threadRef.environmentId);
  const pty = host.pty();
  if (!pty) throw new Error(NO_TERMINAL);
  const target = { threadId: threadRef.threadId, terminalId: run.terminalId, cwd };
  const live = await pty.snapshot(target.threadId, target.terminalId);
  // A line break would run what comes before it.
  const gone = live === null || live.status === "exited" || live.status === "error";
  if (gone) await typeInTerminal(host, target, run.command.includes("\n") ? "" : run.command);
  const panel = useRightPanelStore.getState();
  panel.addTerminal(threadRef, run.terminalId, run.command);
  panel.activateSurface(threadRef, `terminal:${run.terminalId}`);
}

/** Opened before it is written to: input for a shell that is still starting is kept until it runs. */
export async function typeInTerminal(
  host: LoopHost,
  target: { readonly threadId: string; readonly terminalId: string; readonly cwd: string },
  input: string,
): Promise<void> {
  const pty = host.pty();
  if (!pty) throw new Error(NO_TERMINAL);
  await pty.open(target);
  if (input !== "") await pty.write(target.threadId, target.terminalId, input);
}

/** Where a thread just made works: its new worktree. */
async function threadFolder(host: LoopHost, sessionId: string, fallback: string): Promise<string> {
  const row = await host.call<{ readonly worktreePath?: string } | null>("session.get", { sessionId });
  return row?.worktreePath ?? fallback;
}
