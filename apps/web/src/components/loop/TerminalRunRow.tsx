/**
 * A command the person ran with `!cmd`, as a chip like a subthread's: what
 * was run, and a click to the terminal it is in.
 */
import type { ScopedThreadRef } from "@loop/contracts";
import { scopedThreadKey } from "@loop/runtime/environment";
import { ChevronRightIcon, SquareTerminalIcon } from "lucide-react";
import { memo } from "react";

import { showThreadTerminal } from "../../loop/terminalRuns";
import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import { requestTerminalFocus, terminalFocusKey } from "../../terminal/focusRequests";
import { toastManager } from "../ui/toast";
import { ChipDetail, OREN_CHIP_CLASS } from "./orenToolParts";
import type { LoopTerminalEntry } from "./loopEntry";

/** Whether the command's terminal still has its tab. */
function useTerminalTab(threadRef: ScopedThreadRef | null, terminalId: string): boolean {
  return useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef).surfaces.some((surface) => surface.id === `terminal:${terminalId}`),
  );
}

export const TerminalRunRow = memo(function TerminalRunRow(props: {
  readonly run: LoopTerminalEntry;
  readonly threadRef: ScopedThreadRef | null;
  readonly cwd: string | undefined;
}) {
  const { run, threadRef, cwd } = props;
  const hasTab = useTerminalTab(threadRef, run.terminalId);
  const open = async () => {
    if (!threadRef || !cwd) return;
    try {
      await showThreadTerminal(threadRef, run, cwd);
      requestTerminalFocus(terminalFocusKey(scopedThreadKey(threadRef), run.terminalId));
    } catch (error) {
      toastManager.add({
        type: "error",
        title: "Couldn't open the terminal",
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };
  return (
    <div className="py-0.5">
      <button aria-label={`Open terminal: ${run.command}`} className={OREN_CHIP_CLASS} onClick={() => void open()} title={run.command} type="button">
        <SquareTerminalIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate font-mono text-[12px] text-foreground/85">{run.command}</span>
        {hasTab ? null : <ChipDetail>closed</ChipDetail>}
        <ChevronRightIcon
          aria-hidden
          className="size-3.5 shrink-0 text-muted-foreground/80 transition-colors group-hover/fxchip:text-foreground"
        />
      </button>
    </div>
  );
});
