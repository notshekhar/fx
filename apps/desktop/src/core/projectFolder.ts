/**
 * One project per folder, however its path is spelled.
 *
 * Threads group into projects by their folder's path as text, but macOS
 * paths are case-insensitive and may end in `/`: on 2026-12-19 oren held
 * `~/documents/notshekhar/`, `~/Documents/notshekhar/` and
 * `~/Documents/notshekhar` as three projects of one folder, and opening an
 * imported thread in one of them hid every thread of the others. A new
 * thread in a folder oren already has a project for takes that project's
 * spelling.
 */
import { statSync } from "node:fs";

import type { Sessions } from "../store/sessions.js";

/** The folder's identity on disk; undefined for one that isn't there. */
function identityOf(path: string): string | undefined {
  try {
    const stat = statSync(path);
    return `${stat.dev}:${stat.ino}`;
  } catch {
    return undefined;
  }
}

/** The project oren already has for `cwd`'s folder, as it spells the path; undefined when there is none. */
export function existingProject(sessions: Sessions, cwd: string): string | undefined {
  const projects = sessions.projects();
  const exact = projects.find((project) => project.cwd === cwd);
  if (exact) return exact.cwd;
  const identity = identityOf(cwd);
  return identity ? projects.find((project) => identityOf(project.cwd) === identity)?.cwd : undefined;
}

/** `cwd` as the project for that folder already spells it, or as given when there is none. */
export function projectFolder(sessions: Sessions, cwd: string): string {
  return existingProject(sessions, cwd) ?? cwd;
}
