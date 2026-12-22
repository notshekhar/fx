import { useAtomValue } from "@effect/atom-react";
import { useDesktopLocalBootstraps } from "../../connection/useDesktopLocalBootstraps";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useClientSettings } from "../../hooks/useSettings";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useProjects, useThreadShells } from "../../state/entities";
import { primaryServerKeybindingsAtom, primaryServerProvidersAtom } from "../../state/server";
import { useUiStateStore } from "../../uiStateStore";

/** What the open palette reads from the app: projects, threads, machines and settings. */
export function usePaletteData() {
  const clientSettings = useClientSettings();
  const { environments } = useEnvironments();
  const desktopLocalBootstraps = useDesktopLocalBootstraps();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { activeDraftThread, activeThread, defaultProjectRef, handleNewThread } =
    useHandleNewThread();
  const projects = useProjects();
  const projectOrder = useUiStateStore((store) => store.projectOrder);
  const threads = useThreadShells();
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
