/**
 * Keeps core's copy of the window's settings current, and applies the ones
 * an agent changes through oren's settings tool. Mounted once, at the root.
 * What is listed, and how each is read and written: ./windowSettings.ts.
 */
import { useEffect, useMemo, useState } from "react";

import { useClientSettings, useClientSettingsHydrated, useUpdateClientSettings } from "../hooks/useSettings";
import { useTheme } from "../hooks/useTheme";
import { setCanvasZoom, setInterfaceScale, useCanvasZoom, useInterfaceScale } from "../lib/zoom";
import { loopCall, onLoopConnectionChange, onLoopEvent } from "./transport";
import {
  applyWindowSetting,
  clientSettingRequest,
  describeWindowSettings,
  type WindowSettingsState,
  type WindowSettingsWriters,
} from "./windowSettings";

/** A dragged slider (glass opacity) changes a setting many times a second; report once it settles. */
const REPORT_DEBOUNCE_MS = 150;

function useWindowSettingsState(): WindowSettingsState {
  const client = useClientSettings();
  const { theme } = useTheme();
  const interfaceScale = useInterfaceScale();
  const canvasZoom = useCanvasZoom();
  return useMemo(
    () => ({ client, theme, interfaceScale, canvasZoom }),
    [client, theme, interfaceScale, canvasZoom],
  );
}

function useWindowSettingsWriters(): WindowSettingsWriters {
  const updateClient = useUpdateClientSettings();
  const { setTheme } = useTheme();
  return useMemo(() => ({ updateClient, setTheme, setInterfaceScale, setCanvasZoom }), [updateClient, setTheme]);
}

/** Counts reconnects: a restarted core has forgotten what the window reported. */
function useConnectionGeneration(): number {
  const [generation, setGeneration] = useState(0);
  useEffect(
    () =>
      onLoopConnectionChange((state) => {
        if (state === "open") setGeneration((current) => current + 1);
      }),
    [],
  );
  return generation;
}

function useReportWindowSettings(state: WindowSettingsState): void {
  // Before hydration the snapshot is only the defaults; reporting those would
  // show an agent settings the person never chose.
  const hydrated = useClientSettingsHydrated();
  const generation = useConnectionGeneration();
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      void loopCall("clientSettings.sync", { settings: describeWindowSettings(state) }).catch(
        (cause: unknown) => console.warn("[window settings] sync failed", cause),
      );
    }, REPORT_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [state, hydrated, generation]);
}

/** Core's `client-setting` events, applied through the same setters Settings uses. */
function useApplyRequestedSettings(writers: WindowSettingsWriters): void {
  useEffect(
    () =>
      onLoopEvent((event) => {
        const request = clientSettingRequest(event.part);
        if (request && !applyWindowSetting(request.key, request.value, writers)) {
          console.warn("[window settings] refused", request);
        }
      }),
    [writers],
  );
}

export function WindowSettingsSync(): null {
  useReportWindowSettings(useWindowSettingsState());
  useApplyRequestedSettings(useWindowSettingsWriters());
  return null;
}
