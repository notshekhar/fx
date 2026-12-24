import { useAtomValue } from "@effect/atom-react";
import { useDesktopLocalBootstraps } from "../../connection/useDesktopLocalBootstraps";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useClientSettings } from "../../hooks/useSettings";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { primaryServerKeybindingsAtom, primaryServerProvidersAtom } from "../../state/server";
import { useUiStateStore } from "../../uiStateStore";
import { useComputerScope, useScopedSidebarEntities } from "../sidebar/useComputerScope";

/** What the open palette reads from the app: settings, machines, and the projects and threads on the one oren is on. */
export function usePaletteData() {
  const clientSettings = useClientSettings();
  const { environments } = useEnvironments();
  const desktopLocalBootstraps = useDesktopLocalBootstraps();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { activeDraftThread, activeThread, defaultProjectRef, handleNewThread } =
    useHandleNewThread();
  const { scope } = useComputerScope();
  const { projects, threads } = useScopedSidebarEntities();
  const projectOrder = useUiStateStore((store) => store.projectOrder);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const providers = useAtomValue(primaryServerProvidersAtom);
  return {
    clientSettings,
    environments,
    desktopLocalBootstraps,
    primaryEnvironmentId,
    activeDraftThread,
    activeThread,
    defaultProjectRef,
    handleNewThread,
    scope,
    projects,
    projectOrder,
    threads,
    keybindings,
    providers,
  };
}

export type PaletteData = ReturnType<typeof usePaletteData>;
export type PaletteEnvironment = PaletteData["environments"][number];
export type PaletteProject = PaletteData["projects"][number];
