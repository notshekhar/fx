/**
 * The environment an agent starts in.
 *
 * Two things differ from oren's own `process.env`:
 *
 * - PATH comes from the user's login shell. A Finder/Dock launch inherits
 *   launchd's environment, whose PATH is bare (`/usr/bin:/bin:…`), so an
 *   agent could not find `git`, `bun`, `rg` or anything homebrew installed.
 *   VS Code resolves the same way: run the login shell once and read it.
 *
 * - A parent Claude Code session's variables are dropped. Started from such a
 *   session (a dev run from a terminal agent), oren would pass them on and its
 *   agents would act as that session's children: its permission mode, effort
 *   and fast mode.
 */
import { execFileSync } from "node:child_process";
import { userInfo } from "node:os";

const PARENT_SESSION_VARS = new Set(["CLAUDECODE", "CLAUDE_PID", "AI_AGENT"]);
const PARENT_SESSION_PREFIXES = ["CLAUDE_CODE_", "CLAUDE_EFFORT"];

/** A login shell that hangs on a prompt or a slow rc file must not hang oren. */
const LOGIN_SHELL_TIMEOUT_MS = 5_000;

export function withoutParentAgentSession(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([key]) => !PARENT_SESSION_VARS.has(key) && !PARENT_SESSION_PREFIXES.some((prefix) => key.startsWith(prefix)),
    ),
  );
}

/** The user's login shell: env first (a dev override), then the passwd entry. */
export function loginShell(env: NodeJS.ProcessEnv): string {
  if (env["SHELL"]) return env["SHELL"];
  try {
    return userInfo().shell ?? "/bin/zsh";
  } catch {
    return "/bin/zsh";
  }
}

/** PATH as the login shell builds it, or undefined when it can't be read. */
export function loginShellPath(shell: string): string | undefined {
  try {
    const path = execFileSync(shell, ["-l", "-c", 'printf %s "$PATH"'], {
      encoding: "utf8",
      timeout: LOGIN_SHELL_TIMEOUT_MS,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return path.trim() || undefined;
  } catch {
    return undefined;
  }
}

let resolvedPath: string | undefined | null = null;

/** The login shell's PATH, read once per process; undefined when it can't be read. */
export function userShellPath(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (resolvedPath === null) resolvedPath = process.platform === "win32" ? undefined : loginShellPath(loginShell(env));
  return resolvedPath;
}

/** oren's environment as agents should see it. */
export function agentEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const path = userShellPath(env);
  const clean = withoutParentAgentSession(env);
  return path ? { ...clean, PATH: path } : clean;
}
