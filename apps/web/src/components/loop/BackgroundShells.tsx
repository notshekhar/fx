/**
 * The footer's background shells, the way Delta shows them: a small count
 * under the input box ("1 shell running") that opens the list, and each
 * shell's command with the tail of its output.
 *
 * Stop does not go through the agent: Claude's adapter offers a stop only to
 * clients that claim JetBrains AIR, which strips raw tool input and output.
 * oren core finds the shell's process under the adapter instead and ends its
 * group (core/shellStop.ts); when it cannot, the row says to ask in chat.
 */
import { SquareIcon } from "lucide-react";
import { memo, useState } from "react";

import { cn } from "~/lib/utils";
import {
  type BackgroundShell,
  stopBackgroundShell,
  useBackgroundShells,
  useShellOutput,
} from "../../loop/backgroundShells";
import { formatDuration } from "../../session-logic";
import { ComposerControl } from "../chat/ComposerControl";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

/**
 * Delta's mark for a thread with a background shell: a rounded square whose
 * bottom-right corner is cut open for a dot, with a prompt chevron inside.
 * Blue while something runs, muted (and dotless) once all are done.
 */
export function ShellBadge({
  running,
  className,
  label,
}: {
  readonly running: boolean;
  readonly className?: string;
  readonly label?: string;
}) {
  return (
    <svg
      aria-label={label}
      role={label ? "img" : undefined}
      aria-hidden={label ? undefined : true}
      viewBox="0 0 16 16"
      fill="none"
      className={cn(
        "size-4 shrink-0",
        running ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground",
        className,
      )}
    >
      <path
        d={
          running
            ? "M14.25 9.25V4.75a3 3 0 0 0-3-3h-6.5a3 3 0 0 0-3 3v6.5a3 3 0 0 0 3 3h4.5"
            : "M14.25 11.25v-6.5a3 3 0 0 0-3-3h-6.5a3 3 0 0 0-3 3v6.5a3 3 0 0 0 3 3h6.5a3 3 0 0 0 3-3Z"
        }
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M4.9 5.1 6.9 6.85 4.9 8.6"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {running ? <circle cx="13" cy="13" r="2.1" fill="currentColor" opacity="0.7" /> : null}
    </svg>
  );
}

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
          shell.running ? "animate-pulse bg-(--oren-agent)" : "bg-muted-foreground/40",
        )}
      />
      <span className="min-w-0 flex-1 truncate font-mono text-xs">{shell.description ?? shell.command}</span>
      <span className="shrink-0 text-muted-foreground text-xs">{shellStatus(shell)}</span>
    </button>
  );
}

/** Stop, then what happened: nothing to say on success, the row turns finished. */
function StopShellButton({ sessionId, shell }: { readonly sessionId: string; readonly shell: BackgroundShell }) {
  const [state, setState] = useState<"idle" | "stopping" | "not-found">("idle");
  if (state === "not-found") {
    return <span className="shrink-0 text-muted-foreground text-[11px]">Couldn't find it — ask the agent</span>;
  }
  return (
    <button
      className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50"
      disabled={state === "stopping"}
      onClick={() => {
        setState("stopping");
        void stopBackgroundShell(sessionId, shell.id).then((outcome) =>
          setState(outcome === "stopped" ? "idle" : "not-found"),
        );
      }}
      type="button"
    >
      <SquareIcon className="size-2.5 fill-current" />
      {state === "stopping" ? "Stopping…" : "Stop"}
    </button>
  );
}

function ShellOutput({ sessionId, shell }: { readonly sessionId: string; readonly shell: BackgroundShell }) {
  const output = useShellOutput(sessionId, shell);
  return (
    <div className="mt-2 border-border/60 border-t pt-2">
      <div className="mb-1 flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground">$ {shell.command}</span>
        {shell.running ? <StopShellButton key={shell.id} sessionId={sessionId} shell={shell} /> : null}
      </div>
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
    <>
    <Popover>
      <PopoverTrigger
        render={
          <ComposerControl
            aria-label={`Background shells: ${countLabel(shells)}`}
            className="shrink-0"
            title={countLabel(shells)}
            type="button"
          />
        }
      >
        <ShellBadge running={anyRunning} />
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
    {/* Delta's rule between the shells and the context ring. */}
    <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
    </>
  );
});
