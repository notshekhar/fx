/** The right panel's shortcuts: its size, its tabs, and what can be opened in it. */
import type { KeybindingCommand } from "@loop/contracts";

import { type AddableSurface, SURFACE_CHOICES } from "../RightPanelSurfaceChoices";
import type { CloseRightPanelSurfaces } from "./useCloseRightPanelSurfaces";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { RightPanelSurfaces } from "./useRightPanelSurfaces";

export type RightPanelCommands = Partial<Record<KeybindingCommand, () => void>>;

/** The ones with a command of their own elsewhere: the terminal, diff and browser toggles. */
const isPanelCommand = (command: KeybindingCommand) => command.startsWith("rightPanel.");

export function rightPanelCommands({
  thread,
  panel,
  surfaces,
  closers,
}: {
  thread: Pick<ActiveThreadState, "activeThreadRef">;
  panel: Pick<RightPanelState, "rightPanelOpen" | "rightPanelState" | "activeRightPanelSurface">;
  surfaces: Pick<RightPanelSurfaces, "openers" | "toggleRightPanel" | "toggleRightPanelMaximized" | "activateRightPanelSurface">;
  closers: Pick<CloseRightPanelSurfaces, "closeRightPanelSurface">;
}): RightPanelCommands {
  if (!thread.activeThreadRef) return {};
  const { rightPanelOpen, activeRightPanelSurface: active, rightPanelState } = panel;
  const { openers, toggleRightPanel, toggleRightPanelMaximized, activateRightPanelSurface } = surfaces;
  const tabs = rightPanelState.surfaces;

  const step = (by: 1 | -1) => {
    const at = tabs.findIndex(({ id }) => id === active?.id);
    const next = tabs[(at + by + tabs.length) % tabs.length];
    if (rightPanelOpen && next) activateRightPanelSurface(next);
  };
  /** Shows the tab, the one already open if there is one; again puts the panel away. */
  const toggle = (kind: AddableSurface) => {
    if (rightPanelOpen && active?.kind === kind) return toggleRightPanel();
    const open = tabs.find((tab) => tab.kind === kind);
    if (open) activateRightPanelSurface(open);
    else openers[kind]?.();
  };
  return {
    "rightPanel.toggle": toggleRightPanel,
    "rightPanel.maximize": toggleRightPanelMaximized,
    "rightPanel.nextTab": () => step(1),
    "rightPanel.previousTab": () => step(-1),
    "rightPanel.closeTab": () => {
      if (rightPanelOpen && active) closers.closeRightPanelSurface(active);
    },
    ...Object.fromEntries(SURFACE_CHOICES.filter(({ command }) => isPanelCommand(command)).map(({ kind, command }) => [command, () => toggle(kind)])),
  };
}
