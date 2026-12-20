/**
 * When the thread's agent uses a device, the Device panel follows: it shows
 * that device, and opens the first time so the person can watch. After that
 * the person's own choice of tab is left alone.
 */
import { scopedThreadKey } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import { useEffect } from "react";

import { onDeviceUsed, useDeviceSelection } from "~/loop/devices";
import { useRightPanelStore } from "~/rightPanelStore";

export function useAgentDeviceFollow(threadRef: ScopedThreadRef | null): void {
  useEffect(() => {
    if (!threadRef) return;
    return onDeviceUsed((sessionId, deviceId) => {
      if (sessionId !== threadRef.threadId) return;
      useDeviceSelection.getState().select(deviceId);
      const panel = useRightPanelStore.getState();
      const surfaces = panel.byThreadKey[scopedThreadKey(threadRef)]?.surfaces ?? [];
      if (!surfaces.some((surface) => surface.kind === "device")) panel.open(threadRef, "device");
    });
  }, [threadRef]);
}
