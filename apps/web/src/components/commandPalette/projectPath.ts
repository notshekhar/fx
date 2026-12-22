import {
  isExplicitRelativeProjectPath,
  isUnsupportedWindowsProjectPath,
  resolveProjectPathForDispatch,
} from "../../lib/projectPaths";
import { showPaletteError } from "./paletteErrors";

/** The folder a typed path means, or null after telling the user why it cannot be used. */
export function resolveNewProjectPath({
  path,
  platform,
  currentProjectCwd,
  failureTitle,
}: {
  readonly path: string;
  readonly platform: string;
  readonly currentProjectCwd: string | null;
  readonly failureTitle: string;
}): string | null {
  if (isUnsupportedWindowsProjectPath(path.trim(), platform)) {
    showPaletteError(failureTitle, "Windows-style paths are only supported on Windows.");
    return null;
  }
  if (isExplicitRelativeProjectPath(path.trim()) && !currentProjectCwd) {
    showPaletteError(failureTitle, "Relative paths require an active project.");
    return null;
  }
  return resolveProjectPathForDispatch(path, currentProjectCwd) || null;
}
