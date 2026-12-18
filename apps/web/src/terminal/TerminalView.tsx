import { scopedThreadKey } from "@loop/runtime/environment";
import type { ResolvedKeybindingsConfig, ScopedThreadRef } from "@loop/contracts";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { useCallback, useEffect, useRef } from "react";

import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { resolveShortcutCommand } from "~/keybindings";
import { terminalEnvironment, useAttachedTerminal } from "~/state/terminal";
import { useAtomCommand } from "~/state/use-atom-command";

import { terminalFocusKey, useTerminalFocusRequests } from "./focusRequests";
import { terminalChordData } from "./keys";
import { useTerminalLinkOpener } from "./useTerminalLinkOpener";
import { useTerminalReplay, writeSystemMessage } from "./useTerminalReplay";
import { useTerminalSurface } from "./useTerminalSurface";
import type { TerminalSurface } from "./xterm/surface";

interface TerminalViewProps {
  readonly threadRef: ScopedThreadRef;
  readonly terminalId: string;
  readonly cwd: string;
  readonly worktreePath: string | null;
  readonly keybindings: ResolvedKeybindingsConfig;
  /** The shell exited (or was closed elsewhere); the tab should go. */
  readonly onExited: () => void;
}

/**
 * One terminal tab: the thread's shell `terminalId`, attached for as long as
 * the tab is showing and replayed from its scrollback whenever it comes back.
 */
export function TerminalView({
  threadRef,
  terminalId,
  cwd,
  worktreePath,
  keybindings,
  onExited,
}: TerminalViewProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const terminalKey = terminalFocusKey(scopedThreadKey(threadRef), terminalId);
  const session = useAttachedTerminal({
    environmentId: threadRef.environmentId,
    terminal: { threadId: threadRef.threadId, terminalId, cwd, worktreePath },
  });
  const surfaceRef = useRef<TerminalSurface | null>(null);
  const report = useCallback((message: string) => {
    if (surfaceRef.current) writeSystemMessage(surfaceRef.current, message);
  }, []);
  const { write, resize } = useTerminalInput(threadRef, terminalId, report);
  const openLink = useTerminalLinkOpener({ threadRef, cwd, report });

  const surface = useTerminalSurface(mountRef, terminalKey, {
    onData: (data) => void write(data),
    onResize: resize,
    onCopy: (text) => {
      void writeTextToClipboard(text, "terminal selection").catch(() =>
        report("Unable to copy terminal selection"),
      );
    },
    beforeKey: (event) => handleTerminalKey(event, keybindings, write),
    onLinkActivate: openLink,
  });
  useEffect(() => {
    surfaceRef.current = surface;
  }, [surface]);
  useTerminalReplay(surface, session, onExited);
  useTerminalFocusRequests(surface, terminalKey);

  return (
    // `data-terminal-view` is what isTerminalFocused looks for.
    <div className="terminal-panel flex min-h-0 flex-1 bg-background" data-terminal-view>
      <div ref={mountRef} className="relative h-full w-full overflow-hidden" />
    </div>
  );
}

/**
 * Decides who gets a key pressed in the terminal.
 *
 * A chord the app still claims while a terminal has focus (⌘J, the sidebar,
 * thread jumps — anything not bound `!terminalFocus`) is the app's, so the
 * shell never sees it; an editor chord becomes readline's bytes; everything
 * else goes to the shell as typed.
 */
function handleTerminalKey(
  event: KeyboardEvent,
  keybindings: ResolvedKeybindingsConfig,
  write: (data: string) => Promise<void>,
): boolean {
  if (resolveShortcutCommand(event, keybindings, { context: { terminalFocus: true } }) !== null) {
    return false;
  }
  const data = terminalChordData(event);
  if (data === null) return true;
  event.preventDefault();
  event.stopPropagation();
  void write(data);
  return false;
}

/** Keystrokes and size changes, sent to the thread's shell. */
function useTerminalInput(
  threadRef: ScopedThreadRef,
  terminalId: string,
  report: (message: string) => void,
) {
  const runWrite = useAtomCommand(terminalEnvironment.write, { reportFailure: false });
  const runResize = useAtomCommand(terminalEnvironment.resize, { reportFailure: false });
  const { environmentId, threadId } = threadRef;

  const write = useCallback(
    async (data: string) => {
      const result = await runWrite({ environmentId, input: { threadId, terminalId, data } });
      if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
      const error = squashAtomCommandFailure(result);
      report(error instanceof Error ? error.message : "Terminal write failed");
    },
    [environmentId, report, runWrite, terminalId, threadId],
  );
  const resize = useCallback(
    (cols: number, rows: number) => {
      void runResize({ environmentId, input: { threadId, terminalId, cols, rows } });
    },
    [environmentId, runResize, terminalId, threadId],
  );
  return { write, resize };
}
