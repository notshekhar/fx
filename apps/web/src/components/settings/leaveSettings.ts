/** Leaving settings: back to where they were opened from, unless oren has gone to another machine since. */
import { useCanGoBack, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";

import { currentMachineId } from "../../loop/currentMachine";

let openedOn: string | null = null;

/** For the settings' layout, which is there from opening them to leaving them. */
export function useNoteSettingsOpened(): void {
  useEffect(() => {
    openedOn = currentMachineId();
  }, []);
}

export function useLeaveSettings(): () => void {
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  return useCallback(() => {
    // The chat behind may be the last machine's: showing it would switch back.
    if (canGoBack && currentMachineId() === openedOn) window.history.back();
    else void navigate({ to: "/" });
  }, [canGoBack, navigate]);
}
