/**
 * Which shell a terminal pane opens, with which flags, in which environment.
 *
 * The shell is the user's login shell, read the way VS Code reads it:
 * `$SHELL` when set (a dev run from a terminal), otherwise the passwd entry.
 * A GUI launch — Finder, Dock, Spotlight — inherits launchd's environment,
 * which has no SHELL at all, so trusting the env alone opened zsh for
 * everyone whatever their real login shell was.
 */
import { platform } from "node:os";

import { loginShell, withoutParentAgentSession } from "../agents/environment";

/**
 * Shells that are known to take `-l` to mean "login shell".
 *
 * An allowlist rather than passing `-l` blindly: an unrecognised shell that
 * does not understand the flag would fail to start at all, and a terminal that
 * opens with the wrong PATH beats one that does not open.
 */
const LOGIN_FLAG_SHELLS = new Set(["zsh", "bash", "sh", "fish", "dash", "ksh", "mksh", "tcsh", "csh", "nu"]);

/**
 * Electron's own variables, which a shell must not inherit.
 *
 * `ELECTRON_RUN_AS_NODE=1` makes any Electron binary behave as plain node, so
 * leaking it into the pane silently breaks every Electron-based tool the user
 * runs there — including oren itself. VS Code strips the same set for the same
 * reason.
 */
const STRIPPED_ENV = ["ELECTRON_RUN_AS_NODE", "ELECTRON_NO_ATTACH_CONSOLE", "ELECTRON_NO_ASAR"];

export interface PaneShell {
    readonly shell: string;
    readonly args: readonly string[];
}

/** The login shell, and the flag that makes it run its login files. */
export function paneShell(): PaneShell {
    const shell = loginShell(process.env);
    return { shell, args: loginArgs(shell) };
}

/**
 * `-l` on macOS, as VS Code and Terminal.app do.
 *
 * The same empty GUI environment that hides SHELL also hides PATH, and zsh
 * reads `.zprofile` — where homebrew's `shellenv` and most PATH setup lives —
 * ONLY for login shells. Without it the prompt was there and `brew`, `bun` and
 * `~/.local/bin` were not.
 *
 * Linux gets no flag, matching VS Code: a Linux desktop session already hands
 * the app the user's environment, so the login files have run.
 */
function loginArgs(shell: string): string[] {
    if (platform() !== "darwin") return [];
    const name = shell.slice(shell.lastIndexOf("/") + 1);
    return LOGIN_FLAG_SHELLS.has(name) ? ["-l"] : [];
}

/**
 * The environment a pane's shell is born into.
 *
 * A parent Claude Code session's variables are dropped as they are for agents:
 * oren started from such a session would otherwise hand them to the pane, and a
 * `claude` run there would believe it was nested inside that session.
 */
export function paneEnv(overrides: Record<string, string> | undefined): Record<string, string> {
    const inherited = withoutParentAgentSession(process.env) as Record<string, string>;
    const env: Record<string, string> = { ...inherited, ...overrides, TERM: "xterm-256color" };
    for (const name of STRIPPED_ENV) delete env[name];
    return env;
}
