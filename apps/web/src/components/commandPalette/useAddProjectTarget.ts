import { canCreateProjectInEnvironment } from "@loop/runtime/operations/projects";
import { connectionStatusText } from "@loop/runtime/connection";
import type { EnvironmentId } from "@loop/contracts";
import { useMemo } from "react";
import {
  desktopLocalBackendId,
  isDesktopLocalConnectionTarget,
} from "../../connection/desktopLocal";
import { useEnvironmentQuery } from "../../state/query";
import { sourceControlEnvironment } from "../../state/sourceControl";
import { resolveEnvironmentOptionLabel } from "../BranchToolbar.logic";
import type { PaletteData, PaletteEnvironment } from "./usePaletteData";
import type { PaletteView } from "./usePaletteView";

function getEnvironmentBrowsePlatform(os: string | null | undefined): string {
  if (os === "windows") {
    return "Win32";
  }
  if (os === "darwin") {
    return "MacIntel";
  }
  if (os === "linux") {
    return "Linux";
  }
  return typeof navigator === "undefined" ? "" : navigator.platform;
}

interface AddProjectEnvironmentOption {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly isPrimary: boolean;
  readonly isConnected: boolean;
  readonly status: string;
}

function listAddProjectEnvironments(
  environments: ReadonlyArray<PaletteEnvironment>,
): AddProjectEnvironmentOption[] {
  const options = environments.map((environment): AddProjectEnvironmentOption => {
    const isPrimary = environment.entry.target._tag === "PrimaryConnectionTarget";
    return {
      environmentId: environment.environmentId,
      label: resolveEnvironmentOptionLabel({
        isPrimary,
        environmentId: environment.environmentId,
        runtimeLabel: environment.label,
      }),
      isPrimary,
      isConnected: canCreateProjectInEnvironment(environment.connection.phase),
      status: connectionStatusText(environment.connection),
    };
  });

  options.sort((left, right) => {
    if (left.isPrimary !== right.isPrimary) {
      return left.isPrimary ? -1 : 1;
    }
    return left.label.localeCompare(right.label);
  });

  return options;
}

/** The machines a project can be added on, and the one being browsed right now. */
export function useAddProjectTarget({ data, view }: { data: PaletteData; view: PaletteView }) {
  const { desktopLocalBootstraps, environments } = data;
  const { addProjectEnvironmentId } = view;
  const addProjectEnvironmentOptions = useMemo(
    () => listAddProjectEnvironments(environments),
    [environments],
  );
  const defaultAddProjectEnvironmentId =
    addProjectEnvironmentOptions.find((option) => option.isConnected)?.environmentId ?? null;
  const wslAddProjectEnvironmentOption = useMemo(
    () =>
      addProjectEnvironmentOptions.find((option) => {
        if (!option.isConnected) {
          return false;
        }
        const environment = environments.find(
          (candidate) => candidate.environmentId === option.environmentId,
        );
        return environment
          ? desktopLocalBackendId(environment.entry.target)?.startsWith("wsl:") === true
          : false;
      }) ?? null,
    [addProjectEnvironmentOptions, environments],
  );
  const browseEnvironmentId = addProjectEnvironmentId ?? defaultAddProjectEnvironmentId;
  const browseEnvironment =
    environments.find((environment) => environment.environmentId === browseEnvironmentId) ?? null;
  // A desktop-local secondary backend (today: the WSL backend). The picker is
  // available against these too — the desktop dispatches pickFolder into the
  // backend's filesystem when routed by its instance id.
  const browseEnvironmentIsDesktopLocal =
    browseEnvironment !== null && isDesktopLocalConnectionTarget(browseEnvironment.entry.target);
  // Map the browsed desktop-local env to its desktop pool instance id (e.g.
  // "wsl:ubuntu"). The catalog environmentId is descriptor-derived and won't
  // route on the desktop side; pickFolder only recognizes the pool id, which
  // the bootstrap list exposes. Match on backend URL, exactly as Sidebar's
  // LocalSecondaryStatus does (environment.displayUrl === bootstrap.httpBaseUrl).
  const browseDesktopInstanceId = useMemo(() => {
    if (!browseEnvironmentIsDesktopLocal || browseEnvironment === null) {
      return null;
    }
    const displayUrl = browseEnvironment.displayUrl;
    if (displayUrl === null) {
      return null;
    }
    return (
      desktopLocalBootstraps.find((bootstrap) => bootstrap.httpBaseUrl === displayUrl)?.id ?? null
    );
  }, [browseEnvironment, browseEnvironmentIsDesktopLocal, desktopLocalBootstraps]);
  const sourceControlDiscovery = useEnvironmentQuery(
    browseEnvironmentId === null
      ? null
      : sourceControlEnvironment.discovery({
          environmentId: browseEnvironmentId,
          input: {},
        }),
  );
  const browseEnvironmentPlatform = getEnvironmentBrowsePlatform(
    browseEnvironment?.serverConfig?.environment.platform.os,
  );

  return {
    addProjectEnvironmentOptions,
    defaultAddProjectEnvironmentId,
    wslAddProjectEnvironmentOption,
    browseEnvironmentId,
    browseEnvironment,
    browseEnvironmentIsDesktopLocal,
    browseDesktopInstanceId,
    sourceControlDiscovery,
    browseEnvironmentPlatform,
  };
}

export type AddProjectTarget = ReturnType<typeof useAddProjectTarget>;
