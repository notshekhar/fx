/**
 * The footer's background shells, the way Delta shows them: a small count
 * under the input box ("1 shell running") that opens the list, and each
 * shell's command with the tail of its output.
 *
 * There is no stop button on purpose: Claude's adapter offers a way to stop
 * a background task only to clients that claim JetBrains AIR, and claiming
 * that strips every tool call's raw input and output (see fx core's
 * connection.ts). The agent stops its own shells when asked to in chat.
 */
import { TerminalIcon } from "lucide-react";
import { memo, useState } from "react";

import { cn } from "~/lib/utils";
import { type BackgroundShell, useBackgroundShells, useShellOutput } from "../../loop/backgroundShells";
import { formatDuration } from "../../session-logic";
import { ComposerControl, ComposerControlIcon } from "../chat/ComposerControl";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

function countLabel(shells: readonly BackgroundShell[]): string {
  const running = shells.filter((shell) => shell.running).length;
  if (running > 0) return `${running} shell${running === 1 ? "" : "s"} running`;
  return `${shells.length} shell${shells.length === 1 ? "" : "s"}`;
}

function shellStatus(shell: BackgroundShell): string {
  if (shell.running) return `running · ${formatDuration(Date.now() - shell.startedAt)}`;
  return shell.exitCode === null ? "finished" : `exited ${shell.exitCode}`;
}

function ShellRow({
  shell,
  selected,
  onSelect,
}: {
  readonly shell: BackgroundShell;
  readonly selected: boolean;
  readonly onSelect: () => void;
}) {
  return (
    <button
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent/60",
        selected && "bg-accent/60",
      )}
      onClick={onSelect}
      type="button"
    >
      <span
        aria-hidden
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          shell.running ? "animate-pulse bg-(--fx-agent)" : "bg-muted-foreground/40",
        )}
      />
      <span className="min-w-0 flex-1 truncate font-mono text-xs">{shell.description ?? shell.command}</span>
      <span className="shrink-0 text-muted-foreground text-xs">{shellStatus(shell)}</span>
    </button>
  );
}

function ShellOutput({ sessionId, shell }: { readonly sessionId: string; readonly shell: BackgroundShell }) {
  const output = useShellOutput(sessionId, shell);
  return (
    <div className="mt-2 border-border/60 border-t pt-2">
      <div className="mb-1 truncate font-mono text-[11px] text-muted-foreground">$ {shell.command}</div>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-muted/40 p-2 font-mono text-[11px] leading-relaxed">
        {output || (shell.running ? "No output yet." : "No output.")}
      </pre>
    </div>
  );
}

export const BackgroundShells = memo(function BackgroundShells({ sessionId }: { readonly sessionId: string }) {
  const shells = useBackgroundShells(sessionId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (shells.length === 0) return null;
  const selected = shells.find((shell) => shell.id === selectedId) ?? null;
  const anyRunning = shells.some((shell) => shell.running);

  return (
    <Popover>
      <PopoverTrigger
        render={<ComposerControl aria-label="Background shells" className="shrink-0 whitespace-nowrap" type="button" />}
      >
        <ComposerControlIcon className={cn(anyRunning && "text-(--fx-agent)")} icon={TerminalIcon} />
        <span>{countLabel(shells)}</span>
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-[min(32rem,calc(100vw-2rem))]" side="top" viewportClassName="py-2">
        <div className="px-2 pb-1 font-medium text-muted-foreground text-xs">Background shells</div>
        {[...shells].reverse().map((shell) => (
          <ShellRow
            key={shell.id}
            onSelect={() => setSelectedId(shell.id === selectedId ? null : shell.id)}
            selected={shell.id === selectedId}
            shell={shell}
          />
        ))}
        {selected ? <ShellOutput sessionId={sessionId} shell={selected} /> : null}
      </PopoverPopup>
    </Popover>
  );
});
