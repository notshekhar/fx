/**
 * One terminal tab: its shells split side by side or stacked (t3code's
 * ThreadTerminalDrawer split panes), with a small toolbar to split, restart
 * and close the pane that has the caret.
 */
import { scopedThreadKey } from "@loop/runtime/environment";
import type { ResolvedKeybindingsConfig, ScopedThreadRef } from "@loop/contracts";
import { RotateCcw, SquareSplitHorizontal, SquareSplitVertical, Trash2 } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";

import { shortcutLabelForCommand } from "~/keybindings";
import { cn } from "~/lib/utils";
import { getTerminalLabel } from "~/loop/shared/terminalLabels";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { requestTerminalFocus, terminalFocusKey } from "./focusRequests";
import { subscribeTerminalAction } from "./terminalActionBus";
import { useTerminalContextStore } from "./terminalContext";
import {
  groupOf,
  MAX_TERMINALS_PER_GROUP,
  type SplitDirection,
  useTerminalGroup,
  useTerminalGroupsStore,
} from "./terminalGroups";
import { TerminalView } from "./TerminalView";
import type { TerminalSelectionExcerpt } from "./xterm/surface";

interface TerminalPanelProps {
  readonly threadRef: ScopedThreadRef;
  /** The tab's own terminal id: the right-panel surface's `resourceId`. */
  readonly tabId: string;
  readonly cwd: string;
  readonly worktreePath: string | null;
  readonly keybindings: ResolvedKeybindingsConfig;
  /** The last pane went: the tab should close. */
  readonly onEmpty: () => void;
  /** Ends one pane's shell. */
  readonly closeShell: (terminalId: string) => void;
}

export function TerminalPanel(props: TerminalPanelProps) {
  const { threadRef, tabId } = props;
  const group = useTerminalGroup(threadRef, tabId);
  const actions = usePaneActions(props, group.activeId, group.terminalIds.length);
  const addContext = useAddTerminalContext(threadRef);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <PanelToolbar
        canSplit={group.terminalIds.length < MAX_TERMINALS_PER_GROUP}
        label={getTerminalLabel(group.activeId)}
        keybindings={props.keybindings}
        {...actions}
      />
      <div
        className="grid min-h-0 flex-1 overflow-hidden"
        style={
          group.direction === "vertical"
            ? { gridTemplateRows: `repeat(${group.terminalIds.length}, minmax(0, 1fr))` }
            : { gridTemplateColumns: `repeat(${group.terminalIds.length}, minmax(0, 1fr))` }
        }
      >
        {group.terminalIds.map((terminalId) => (
          <div
            key={terminalId}
            className={cn(
              "flex min-h-0 min-w-0",
              group.direction === "vertical" ? "border-t first:border-t-0" : "border-l first:border-l-0",
              terminalId === group.activeId ? "border-border" : "border-border/60",
            )}
            onPointerDownCapture={() => useTerminalGroupsStore.getState().setActive(threadRef, tabId, terminalId)}
            onFocusCapture={() => useTerminalGroupsStore.getState().setActive(threadRef, tabId, terminalId)}
          >
            <TerminalView
              threadRef={threadRef}
              terminalId={terminalId}
              cwd={props.cwd}
              worktreePath={props.worktreePath}
              keybindings={props.keybindings}
              onExited={() => actions.onPaneGone(terminalId)}
              onAddContext={(excerpt) => addContext(terminalId, excerpt)}
              restartRequest={actions.restartRequests[terminalId] ?? 0}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Split, restart and close for the active pane, from the toolbar or the keyboard. */
function usePaneActions(props: TerminalPanelProps, activeId: string, paneCount: number) {
  const { threadRef, tabId, onEmpty, closeShell } = props;
  const [restartRequests, setRestartRequests] = useState<Readonly<Record<string, number>>>({});

  const focus = useCallback(
    (terminalId: string) => requestTerminalFocus(terminalFocusKey(scopedThreadKey(threadRef), terminalId)),
    [threadRef],
  );
  const onSplit = useCallback(
    (direction: SplitDirection) => {
      const id = useTerminalGroupsStore.getState().split(threadRef, tabId, direction);
      if (id) focus(id);
    },
    [focus, tabId, threadRef],
  );
  const onPaneGone = useCallback(
    (terminalId: string) => {
      if (paneCount <= 1) {
        onEmpty();
        return;
      }
      useTerminalGroupsStore.getState().remove(threadRef, tabId, terminalId);
      const next = groupOf(useTerminalGroupsStore.getState().groups, threadRef, tabId).activeId;
      focus(next);
    },
    [focus, onEmpty, paneCount, tabId, threadRef],
  );
  const onClose = useCallback(() => {
    closeShell(activeId);
    onPaneGone(activeId);
  }, [activeId, closeShell, onPaneGone]);
  const onRestart = useCallback(() => {
    setRestartRequests((current) => ({ ...current, [activeId]: (current[activeId] ?? 0) + 1 }));
    focus(activeId);
  }, [activeId, focus]);

  useEffect(
    () =>
      subscribeTerminalAction((action) => {
        if (action === "split") onSplit("horizontal");
        else if (action === "splitVertical") onSplit("vertical");
        else if (action === "close") onClose();
        else if (action === "restart") onRestart();
      }),
    [onClose, onRestart, onSplit],
  );

  return { restartRequests, onSplit, onClose, onRestart, onPaneGone };
}

/** A selection, as a chip in this thread's composer. */
function useAddTerminalContext(threadRef: ScopedThreadRef) {
  return useCallback(
    (terminalId: string, excerpt: TerminalSelectionExcerpt) =>
      useTerminalContextStore
        .getState()
        .add(scopedThreadKey(threadRef), { ...excerpt, terminalId, terminalLabel: getTerminalLabel(terminalId) }),
    [threadRef],
  );
}

function PanelToolbar(props: {
  readonly label: string;
  readonly canSplit: boolean;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly onSplit: (direction: SplitDirection) => void;
  readonly onRestart: () => void;
  readonly onClose: () => void;
}) {
  const splitLabel = (label: string, command: "terminal.split" | "terminal.splitVertical") => {
    if (!props.canSplit) return `At most ${MAX_TERMINALS_PER_GROUP} panes`;
    const shortcut = shortcutLabelForCommand(props.keybindings, command, { context: { terminalFocus: true } });
    return shortcut ? `${label} (${shortcut})` : label;
  };
  return (
    <div className="flex h-7 shrink-0 items-center gap-0.5 border-border/60 border-b px-2">
      <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{props.label}</span>
      <ToolbarButton
        label={splitLabel("Split right", "terminal.split")}
        disabled={!props.canSplit}
        onClick={() => props.onSplit("horizontal")}
      >
        <SquareSplitHorizontal className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton
        label={splitLabel("Split down", "terminal.splitVertical")}
        disabled={!props.canSplit}
        onClick={() => props.onSplit("vertical")}
      >
        <SquareSplitVertical className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton label="Restart terminal" onClick={props.onRestart}>
        <RotateCcw className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton label="Close terminal" onClick={props.onClose}>
        <Trash2 className="size-3.5" />
      </ToolbarButton>
    </div>
  );
}

function ToolbarButton(props: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={props.label}
            disabled={props.disabled}
            onClick={props.onClick}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
          >
            {props.children}
          </button>
        }
      />
      <TooltipPopup side="bottom">{props.label}</TooltipPopup>
    </Tooltip>
  );
}
