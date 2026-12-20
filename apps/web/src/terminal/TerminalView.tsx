import { scopedThreadKey } from "@loop/runtime/environment";
import type { ResolvedKeybindingsConfig, ScopedThreadRef } from "@loop/contracts";
import { isAtomCommandInterrupted, squashAtomCommandFailure } from "@loop/runtime/state/runtime";
import { MessageSquarePlus } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";

import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";
import { resolveShortcutCommand } from "~/keybindings";
import { terminalEnvironment, useAttachedTerminal } from "~/state/terminal";
import { useAtomCommand } from "~/state/use-atom-command";

import { terminalFocusKey, useTerminalFocusRequests } from "./focusRequests";
import { terminalChordData } from "./keys";
import { useTerminalLinkOpener } from "./useTerminalLinkOpener";
import { useTerminalReplay, writeSystemMessage } from "./useTerminalReplay";
import { useTerminalSurface } from "./useTerminalSurface";
import type { TerminalSelectionExcerpt, TerminalSurface } from "./xterm/surface";

interface TerminalViewProps {
  readonly threadRef: ScopedThreadRef;
  readonly terminalId: string;
  readonly cwd: string;
  readonly worktreePath: string | null;
  readonly keybindings: ResolvedKeybindingsConfig;
  /** The shell exited (or was closed elsewhere); the tab should go. */
  readonly onExited: () => void;
  /** "Add to chat" on a selection: a terminal chip in the composer. */
  readonly onAddContext?: (excerpt: TerminalSelectionExcerpt) => void;
  /** Bumped to restart this pane's shell at its current size. */
  readonly restartRequest?: number;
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
  onAddContext,
  restartRequest = 0,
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
  const [hasSelection, setHasSelection] = useState(false);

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
    onSelectionChange: setHasSelection,
  });
  useEffect(() => {
    surfaceRef.current = surface;
  }, [surface]);
  useTerminalReplay(surface, session, onExited);
  useTerminalRestart({ threadRef, terminalId, cwd, worktreePath, surface, restartRequest, report });
  useTerminalFocusRequests(surface, terminalKey);

  return (
    // `data-terminal-view` is what isTerminalFocused looks for.
    <div className="terminal-panel relative flex min-h-0 flex-1 bg-background" data-terminal-view>
      <div ref={mountRef} className="relative h-full w-full overflow-hidden" />
      {hasSelection && onAddContext ? (
        <AddSelectionButton
          onAdd={() => {
            const excerpt = surface?.selectionExcerpt();
            if (!excerpt) return;
            onAddContext(excerpt);
            surface?.clearSelection();
          }}
        />
      ) : null}
    </div>
  );
}

/** Floats over the pane's corner while text is selected, as t3code's does. */
function AddSelectionButton({ onAdd }: { readonly onAdd: () => void }) {
  return (
    <button
      type="button"
      // Pointer-down, not click: a click would land after xterm clears the
      // selection on mouse-down elsewhere.
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onAdd();
      }}
      className="absolute top-2 right-3 z-10 flex items-center gap-1.5 rounded-md border border-border/70 bg-popover/95 px-2 py-1 text-[11px] text-foreground shadow-sm backdrop-blur hover:bg-accent"
    >
      <MessageSquarePlus className="size-3.5" />
      Add to chat
    </button>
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

/**
 * A new shell in this pane whenever `restartRequest` moves. The old one is
 * killed host-side without an `exited`, and the new one's snapshot replaces
 * the scrollback, so the pane stays open and shows a fresh prompt.
 */
function useTerminalRestart(input: {
  readonly threadRef: ScopedThreadRef;
  readonly terminalId: string;
  readonly cwd: string;
  readonly worktreePath: string | null;
  readonly surface: TerminalSurface | null;
  readonly restartRequest: number;
  readonly report: (message: string) => void;
}) {
  const runRestart = useAtomCommand(terminalEnvironment.restart, { reportFailure: false });
  const handled = useRef(input.restartRequest);
  const restart = useEffectEvent(async () => {
    const { threadRef, terminalId, cwd, worktreePath, surface, report } = input;
    if (!surface) return;
    const result = await runRestart({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, terminalId, cwd, worktreePath, ...surface.size() },
    });
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    const error = squashAtomCommandFailure(result);
    report(error instanceof Error ? error.message : "Terminal restart failed");
  });
  useEffect(() => {
    if (input.restartRequest === handled.current) return;
    handled.current = input.restartRequest;
    void restart();
  }, [input.restartRequest]);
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
