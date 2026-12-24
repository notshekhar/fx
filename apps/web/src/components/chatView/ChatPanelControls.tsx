import { PanelLayoutControls, RightPanelMaximizeControl } from "../chat/PanelLayoutControls";
import { shortcutLabelForCommand } from "../../keybindings";
import type { ChatPreferences } from "./useChatPreferences";
import type { ActiveThreadState } from "./useActiveThread";
import type { RightPanelState } from "./useRightPanelState";
import type { RightPanelSurfaces } from "./useRightPanelSurfaces";

/** The button that opens and closes the right panel. */
export function PanelToggle({
  prefs,
  thread,
  panel,
  surfaces,
}: {
  prefs: ChatPreferences;
  thread: ActiveThreadState;
  panel: RightPanelState;
  surfaces: RightPanelSurfaces;
}) {
  const { keybindings } = prefs;
  const { activeProject } = thread;
  const { rightPanelOpen } = panel;
  const { toggleRightPanel } = surfaces;
  return (
    <PanelLayoutControls
      rightPanelAvailable={activeProject !== null}
      rightPanelOpen={rightPanelOpen}
      rightPanelShortcutLabel={shortcutLabelForCommand(keybindings, "rightPanel.toggle")}
      onToggleRightPanel={toggleRightPanel}
    />
  );
}

/** The title bar's right end: maximize while the panel is docked, then the panel toggle. */
export function ChatPanelControls({
  prefs,
  thread,
  panel,
  surfaces,
}: {
  prefs: ChatPreferences;
  thread: ActiveThreadState;
  panel: RightPanelState;
  surfaces: RightPanelSurfaces;
}) {
  const { rightPanelOpen, shouldUsePlanSidebarSheet, rightPanelMaximized } = panel;
  const { toggleRightPanelMaximized } = surfaces;
  return (
    <div className="workspace-titlebar-controls z-50 mr-px gap-1 [-webkit-app-region:no-drag]">
      {rightPanelOpen && !shouldUsePlanSidebarSheet ? (
        <RightPanelMaximizeControl
          maximized={rightPanelMaximized}
          shortcutLabel={shortcutLabelForCommand(prefs.keybindings, "rightPanel.maximize")}
          onToggle={toggleRightPanelMaximized}
        />
      ) : null}
      <PanelToggle prefs={prefs} thread={thread} panel={panel} surfaces={surfaces} />
    </div>
  );
}
