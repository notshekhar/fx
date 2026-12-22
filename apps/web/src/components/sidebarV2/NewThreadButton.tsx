import { useAtomValue } from "@effect/atom-react";
import { SquarePenIcon } from "lucide-react";
import { useCallback } from "react";
import { shortcutLabelForCommand } from "../../keybindings";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { openCommandPalette } from "../../commandPaletteBus";
import { startNewThreadFromContext } from "../../lib/chatThreadActions";
import { primaryServerKeybindingsAtom } from "../../state/server";
import { SidebarMenuButton, useSidebar } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Starts a thread, or asks for the project first when there are several. */
export function NewThreadButton(props: {
  newThreadContext: ReturnType<typeof useHandleNewThread>;
  projectGroupCount: number;
  disabled: boolean;
}) {
  const { newThreadContext, projectGroupCount } = props;
  const { isMobile, setOpenMobile } = useSidebar();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  // New thread defaults to the project you're in (active thread's project,
  // falling back to the top project) — same resolution the command palette
  // uses. The command palette already offers a "New thread in..." submenu
  // for multi-project setups.
  const handleNewThreadClick = useCallback(() => {
    // One project: nothing to pick, create immediately.
    if (projectGroupCount <= 1) {
      if (isMobile) setOpenMobile(false);
      void startNewThreadFromContext({
        activeDraftThread: newThreadContext.activeDraftThread,
        activeThread: newThreadContext.activeThread ?? undefined,
        defaultProjectRef: newThreadContext.defaultProjectRef,
        handleNewThread: newThreadContext.handleNewThread,
      });
      return;
    }
    if (isMobile) setOpenMobile(false);
    openCommandPalette({ open: "new-thread-in" });
  }, [isMobile, newThreadContext, projectGroupCount, setOpenMobile]);

  // Same resolution as v1: prefer the local-thread binding, fall back to
  // chat.new, no platform gating — web users have working shortcuts too.
  const newThreadShortcutLabel =
    shortcutLabelForCommand(keybindings, "chat.newLocal") ??
    shortcutLabelForCommand(keybindings, "chat.new");
  return (
    <div className="shrink-0">
      <Tooltip>
        <TooltipTrigger
          render={
            <SidebarMenuButton
              size="icon"
              type="button"
              className="relative focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
              onClick={handleNewThreadClick}
              disabled={props.disabled}
              aria-label="New thread"
            />
          }
        >
          <SquarePenIcon />
          <span
            className="pointer-events-none absolute left-1/2 top-1/2 size-[max(100%,3rem)] -translate-1/2 pointer-fine:hidden"
            aria-hidden="true"
          />
        </TooltipTrigger>
        <TooltipPopup side="right">
          {newThreadShortcutLabel ? `New thread (${newThreadShortcutLabel})` : "New thread"}
        </TooltipPopup>
      </Tooltip>
    </div>
  );
}
