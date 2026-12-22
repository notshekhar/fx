import { type DesktopWslState, type LocalApi, PRIMARY_LOCAL_ENVIRONMENT_ID } from "@loop/contracts";
import { desktopLocalBackendId } from "../../connection/desktopLocal";
import {
  applyWslEnvironmentConfiguration,
  resolveProjectPickerTarget,
  resolveWslProjectSelection,
} from "../../wslPaths";
import type { PaletteData } from "./usePaletteData";
import type { AddProjectTarget } from "./useAddProjectTarget";

/** Asking the desktop for a folder, on Windows with WSL as much as anywhere else. */
async function readWslState(): Promise<DesktopWslState | null> {
  return (await window.desktopBridge?.getWslState().catch(() => null)) ?? null;
}

interface PickedFolder {
  readonly path: string;
  readonly wslState: DesktopWslState | null;
}

/** The chosen folder, or null when the user cancelled or the picker failed. */
export async function pickProjectFolder({
  api,
  data,
  target,
  initialPath,
}: {
  readonly api: LocalApi;
  readonly data: PaletteData;
  readonly target: AddProjectTarget;
  readonly initialPath: string | undefined;
}): Promise<PickedFolder | null> {
  const { primaryEnvironmentId } = data;
  const { browseDesktopInstanceId, browseEnvironmentId, browseEnvironmentPlatform } = target;
  try {
    const wslState =
      browseEnvironmentId === primaryEnvironmentId && browseEnvironmentPlatform === "Linux"
        ? await readWslState()
        : null;
    // Route the picker to the browsed env's backend filesystem. The desktop
    // only resolves a "wsl:*" pool instance id, so for a desktop-local env we
    // pass the bootstrap-mapped instance id (not the catalog environmentId).
    // A WSL-only primary has no secondary bootstrap, so resolve its instance
    // id from desktop settings. Windows and combo-mode primaries still omit
    // the target to preserve the native primary picker. The desktop converts
    // a WSL UNC selection back to a Linux path before returning.
    const pickerTargetEnvironmentId = resolveProjectPickerTarget({
      browseEnvironmentId,
      primaryEnvironmentId,
      desktopInstanceId: browseDesktopInstanceId,
      wslConfiguration: wslState,
    });
    const pickerOptions = {
      ...(initialPath ? { initialPath } : {}),
      ...(pickerTargetEnvironmentId ? { targetEnvironmentId: pickerTargetEnvironmentId } : {}),
    };
    const path = await api.dialogs.pickFolder(
      Object.keys(pickerOptions).length > 0 ? pickerOptions : undefined,
    );
    return path ? { path, wslState } : null;
  } catch {
    // Ignore picker failures and leave the palette open.
    return null;
  }
}

function readPrimaryRunningDistro(): string | null {
  try {
    return (
      window.desktopBridge
        ?.getLocalEnvironmentBootstraps()
        .find((bootstrap) => bootstrap.id === PRIMARY_LOCAL_ENVIRONMENT_ID)?.runningDistro ?? null
    );
  } catch {
    // Keep UNC routing strict when the live primary identity cannot be read.
    return null;
  }
}

/** Which running WSL backend a picked `\\wsl$` folder belongs to. */
export async function resolvePickedWslProject(picked: PickedFolder, data: PaletteData) {
  const { desktopLocalBootstraps, environments, primaryEnvironmentId } = data;
  const wslState = picked.wslState ?? (await readWslState());
  return resolveWslProjectSelection(
    picked.path,
    applyWslEnvironmentConfiguration(
      environments.flatMap((environment) => {
        const backendId = desktopLocalBackendId(environment.entry.target);
        if (!backendId) {
          return [];
        }

        const bootstrap = desktopLocalBootstraps.find(
          (candidate) => candidate.httpBaseUrl === environment.displayUrl,
        );
        const runningDistro = bootstrap?.runningDistro ?? null;
        return [{ environmentId: environment.environmentId, backendId, runningDistro }];
      }),
      primaryEnvironmentId,
      wslState,
      readPrimaryRunningDistro(),
    ),
  );
}
