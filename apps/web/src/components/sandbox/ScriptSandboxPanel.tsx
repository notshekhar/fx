/**
 * One Script Sandbox tab: pick JS or TS, edit the script, run it with ⌘↵ (or
 * the Run button) and read what it printed in the console underneath. Runs
 * happen on the desktop (workspace/sandbox.ts) in the thread's folder.
 */
import { Eraser, LoaderCircle, Play, Square } from "lucide-react";
import { useCallback, useEffect, useRef, type KeyboardEvent } from "react";

import { Button } from "~/components/ui/button";
import { Segmented } from "~/components/ui/segmented";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { isMacPlatform } from "~/lib/utils";
import type { SandboxLanguage } from "~/loop/transport";
import { runScriptSandbox, stopScriptSandbox } from "~/sandbox/scriptSandbox";
import {
  selectSandboxConsole,
  selectSandboxScript,
  useScriptSandboxStore,
} from "~/sandbox/scriptSandboxStore";

import { SandboxConsole } from "./SandboxConsole";
import { SandboxEditor } from "./SandboxEditor";

const LANGUAGES: ReadonlyArray<{ value: SandboxLanguage; label: string }> = [
  { value: "typescript", label: "TypeScript" },
  { value: "javascript", label: "JavaScript" },
];

/** ⌘↵ on macOS, Ctrl+↵ elsewhere — the same `mod` the rest of the app uses. */
function isRunShortcut(event: KeyboardEvent): boolean {
  if (event.key !== "Enter" || event.altKey || event.shiftKey) return false;
  return isMacPlatform(navigator.platform) ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}

const RUN_SHORTCUT_LABEL = isMacPlatform(typeof navigator === "undefined" ? "" : navigator.platform)
  ? "⌘↵"
  : "Ctrl+↵";

export function ScriptSandboxPanel(props: { sandboxId: string; cwd: string | null }) {
  const { sandboxId, cwd } = props;
  const script = useScriptSandboxStore((state) => selectSandboxScript(state, sandboxId));
  const output = useScriptSandboxStore((state) => selectSandboxConsole(state, sandboxId));
  const setCode = useScriptSandboxStore((state) => state.setCode);
  const setLanguage = useScriptSandboxStore((state) => state.setLanguage);
  const clearConsole = useScriptSandboxStore((state) => state.clearConsole);

  const run = useCallback(() => void runScriptSandbox(sandboxId, cwd), [cwd, sandboxId]);
  const stop = useCallback(() => stopScriptSandbox(sandboxId), [sandboxId]);
  const onCodeChange = useCallback((code: string) => setCode(sandboxId, code), [sandboxId, setCode]);

  // Captured before the editor sees it: inside the editor ↵ would otherwise add a line.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);
  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!isRunShortcut(event)) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  };

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDownCapture={onKeyDownCapture}
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background outline-none"
    >
      <div className="surface-subheader gap-2 px-3">
        <div className="w-52">
          <Segmented
            options={LANGUAGES}
            value={script.language}
            onChange={(language) => setLanguage(sandboxId, language)}
          />
        </div>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={cwd ?? undefined}>
          {cwd ? `Runs in ${cwd}` : "Runs in your home folder"}
        </span>
        {output.running ? (
          <Button size="xs" variant="outline" onClick={stop}>
            <Square className="fill-current" />
            Stop
          </Button>
        ) : (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button size="xs" onClick={run}>
                  <Play className="fill-current" />
                  Run
                </Button>
              }
            />
            <TooltipPopup side="bottom">Run ({RUN_SHORTCUT_LABEL})</TooltipPopup>
          </Tooltip>
        )}
      </div>
      <div className="flex min-h-0 flex-[3] flex-col">
        <SandboxEditor
          sandboxId={sandboxId}
          language={script.language}
          code={script.code}
          onChange={onCodeChange}
        />
      </div>
      <div className="flex min-h-0 flex-[2] flex-col border-t border-border/60">
        <div className="flex h-8 shrink-0 items-center gap-2 px-3 text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">Console</span>
          {output.running ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
          <span className="flex-1" />
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Clear console"
                  disabled={output.entries.length === 0}
                  onClick={() => clearConsole(sandboxId)}
                />
              }
            >
              <Eraser />
            </TooltipTrigger>
            <TooltipPopup side="top">Clear console</TooltipPopup>
          </Tooltip>
        </div>
        <SandboxConsole entries={output.entries} running={output.running} />
      </div>
    </div>
  );
}
