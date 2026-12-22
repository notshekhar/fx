import { useAtomValue } from "@effect/atom-react";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import {
  primaryServerSettingsAtom,
  primaryServerKeybindingsAtom,
  primaryServerAvailableEditorsAtom,
} from "../../state/server";
import { useTheme } from "../../hooks/useTheme";
import type { ThreadSource } from "./useThreadSource";

/** Settings, theme, key bindings and editors the chat page reads. */
export function useChatPreferences({ route }: { route: ThreadSource }) {
  const { environmentId } = route;
  const settings = useEnvironmentSettings(environmentId);
  // New-thread defaults live in the primary environment's settings.json (the
  // settings UI never writes to remote environments), so read them from the
  // primary server rather than the thread's environment.
  const primaryServerSettings = useAtomValue(primaryServerSettingsAtom);
  const timestampFormat = settings.timestampFormat;
  const autoOpenPlanSidebar = settings.autoOpenPlanSidebar;
  const { resolvedTheme } = useTheme();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const availableEditors = useAtomValue(primaryServerAvailableEditorsAtom);

  return {
    settings,
    primaryServerSettings,
    timestampFormat,
    autoOpenPlanSidebar,
    resolvedTheme,
    keybindings,
    availableEditors,
  };
}

export type ChatPreferences = ReturnType<typeof useChatPreferences>;
