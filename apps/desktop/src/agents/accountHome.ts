/**
 * The folder that keeps an account's sign-in apart from the agent's own.
 *
 * Every agent keeps its login in a home folder some variable can move, and
 * an account is that variable pointed at a folder oren makes for it
 * (`~/.oren/accounts/<account id>`). Which variable, and what of the person's
 * own setup the account still shares, is per agent — following t3code where
 * it supports the agent, and read in each agent's source otherwise:
 *
 * - Claude Code: `CLAUDE_CONFIG_DIR`. Its login is keyed by that folder (the
 *   macOS keychain entry too), so a new folder is a new login. The person's
 *   CLAUDE.md, settings, skills, agents, commands and plugins are linked in,
 *   so the account works like their own Claude, only signed in elsewhere.
 * - Codex: `CODEX_HOME` as t3code's shadow home — auth.json is the account's
 *   own, everything else (sessions, skills, config.toml, plugins) is linked
 *   to `~/.codex`, and `CODEX_SQLITE_HOME` shares its databases.
 * - Gemini CLI: `GEMINI_CLI_HOME`, which replaces the home folder it puts
 *   `.gemini` in (read in @google/gemini-cli 0.74.1); settings, GEMINI.md,
 *   commands and extensions are linked.
 * - Antigravity: `GEMINI_HOME`, linking global rules and MCP servers as
 *   t3code does.
 * - Grok Build `GROK_HOME`, Pi `PI_CODING_AGENT_DIR` and Muse `MUSE_HOME`:
 *   a folder of their own (t3code); OpenCode `XDG_DATA_HOME`, where its
 *   auth.json lives, leaving its config shared.
 *
 * Any other agent has no folder oren knows to move; its account starts with
 * the variables the person gives it (e.g. an API key), as in t3code.
 */
import { lstat, mkdir, readdir, readlink, rm, symlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

interface HomeLayout {
  /** The variable that moves the agent's home. */
  readonly variable: string;
  /** The person's own folder for the agent, which links point into. */
  readonly shared: (env: NodeJS.ProcessEnv) => string;
  /** Inside the account folder, where the agent's files go: `.gemini` under `GEMINI_CLI_HOME`. */
  readonly inner?: string;
  /** Paths under the shared folder the account uses as they are. */
  readonly links?: readonly string[];
  /** Codex's shadow home: everything but its sign-in is shared. */
  readonly overlay?: boolean;
  /**
   * Variables that sign the agent in by themselves, over any login in its
   * folder. Inherited from the shell (a proxy's ANTHROPIC_BASE_URL and token,
   * measured on 2026-12-19), they made every account the same one; an
   * account only keeps those it sets itself.
   */
  readonly credentials?: readonly string[];
}

const home = (env: NodeJS.ProcessEnv) => env["HOME"] || homedir();
const nonEmpty = (value: string | undefined) => (value?.trim() ? value.trim() : undefined);

const LAYOUTS: Readonly<Record<string, HomeLayout>> = {
  "claude-code": {
    variable: "CLAUDE_CONFIG_DIR",
    shared: (env) => nonEmpty(env["CLAUDE_CONFIG_DIR"]) ?? join(home(env), ".claude"),
    links: ["CLAUDE.md", "settings.json", "skills", "agents", "commands", "plugins", "output-styles"],
    credentials: ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_OAUTH_TOKEN"],
  },
  "codex-cli": {
    variable: "CODEX_HOME",
    shared: (env) => nonEmpty(env["CODEX_HOME"]) ?? join(home(env), ".codex"),
    overlay: true,
    credentials: ["OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL"],
  },
  gemini: {
    variable: "GEMINI_CLI_HOME",
    shared: (env) => join(nonEmpty(env["GEMINI_CLI_HOME"]) ?? home(env), ".gemini"),
    inner: ".gemini",
    links: ["settings.json", "GEMINI.md", "commands", "extensions"],
    credentials: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
  },
  "antigravity-acp": {
    variable: "GEMINI_HOME",
    shared: (env) => nonEmpty(env["GEMINI_HOME"]) ?? join(home(env), ".gemini"),
    links: ["AGENTS.md", "GEMINI.md", "config/mcp_config.json", "config/rules"],
    credentials: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
  },
  "grok-build": {
    variable: "GROK_HOME",
    shared: (env) => nonEmpty(env["GROK_HOME"]) ?? join(home(env), ".grok"),
  },
  "pi-acp": {
    variable: "PI_CODING_AGENT_DIR",
    shared: (env) => nonEmpty(env["PI_CODING_AGENT_DIR"]) ?? join(home(env), ".pi", "agent"),
    links: ["settings.json", "models.json", "AGENTS.md", "prompts", "skills", "extensions", "themes"],
  },
  "muse-code": {
    variable: "MUSE_HOME",
    shared: (env) => nonEmpty(env["MUSE_HOME"]) ?? join(home(env), ".muse"),
  },
  opencode: {
    variable: "XDG_DATA_HOME",
    shared: (env) => nonEmpty(env["XDG_DATA_HOME"]) ?? join(home(env), ".local", "share"),
  },
};

/** The variable that keeps `agentId`'s accounts apart, or undefined when oren knows none. */
export function accountHomeVariable(agentId: string): string | undefined {
  return LAYOUTS[agentId]?.variable;
}

/** The inherited variables that would sign an account of `agentId` in as someone else. */
export function inheritedCredentials(agentId: string): readonly string[] {
  return LAYOUTS[agentId]?.credentials ?? [];
}

/** Where `accountId`'s folder is. */
export function accountHomePath(accountsRoot: string, accountId: string): string {
  return join(accountsRoot, accountId);
}

/** The link at `link` points at `target`, replacing a link that pointed elsewhere; a real file stays. */
async function ensureLink(target: string, link: string): Promise<void> {
  const existing = await lstat(link).catch(() => undefined);
  if (existing && !existing.isSymbolicLink()) return;
  if (existing) {
    if (resolve(dirname(link), await readlink(link)) === target) return;
    await rm(link, { force: true });
  }
  await mkdir(dirname(link), { recursive: true });
  await symlink(target, link);
}

async function linkShared(shared: string, root: string, paths: readonly string[]): Promise<void> {
  for (const path of paths) {
    const target = join(shared, path);
    if (!(await lstat(target).catch(() => undefined))) continue;
    await ensureLink(target, join(root, path));
  }
}

// Codex's shadow home, after t3code's CodexHomeLayout.
/** Made in the shared home first, so every account links the same folders. */
const CODEX_SHARED_DIRECTORIES = [
  "sessions",
  "archived_sessions",
  "sqlite",
  "shell_snapshots",
  "worktrees",
  "skills",
  "plugins",
  "cache",
  "logs",
  "mcp-oauth-locks",
  "thread-writer-locks",
];
/** The account's own: its sign-in and what Codex caches per sign-in. */
const CODEX_PRIVATE = new Set(["auth.json", "auth.lock", "models_cache.json"]);
const CODEX_PARTITIONED_MODELS_CACHE = /^models_cache\.[^.]+\.json$/;
/** Local to each home; Finder keeps .DS_Store per folder. */
const CODEX_LOCAL = new Set(["log", "memories", "tmp", ".DS_Store"]);
/** Opened in place through CODEX_SQLITE_HOME: a linked database would get a second WAL. */
const CODEX_SQLITE = /\.sqlite(?:-wal|-shm|-journal)?$/i;
/** Runtime locks the account may have made before the link; they guard shared state, so they become links. */
const CODEX_REPLACEABLE = new Set(["mcp-oauth-locks", "thread-writer-locks", ".sqlite-maintenance.lock"]);

const isCodexPrivate = (name: string) => CODEX_PRIVATE.has(name) || CODEX_PARTITIONED_MODELS_CACHE.test(name);

async function codexShadowHome(shared: string, account: string): Promise<void> {
  if (resolve(shared) === resolve(account)) throw new Error("A Codex account can't use Codex's own folder");
  await mkdir(account, { recursive: true, mode: 0o700 });
  await Promise.all(CODEX_SHARED_DIRECTORIES.map((name) => mkdir(join(shared, name), { recursive: true })));
  const entries = new Set(CODEX_SHARED_DIRECTORIES);
  for (const name of await readdir(shared)) {
    if (!isCodexPrivate(name) && !CODEX_LOCAL.has(name) && !CODEX_SQLITE.test(name)) entries.add(name);
  }
  // A private entry or a database that ended up a link is unlinked; a linked auth.json would share the sign-in.
  for (const name of await readdir(account)) {
    if (!isCodexPrivate(name) && !CODEX_SQLITE.test(name)) continue;
    const path = join(account, name);
    if ((await lstat(path)).isSymbolicLink()) await rm(path, { force: true });
  }
  for (const name of entries) {
    const link = join(account, name);
    const existing = await lstat(link).catch(() => undefined);
    if (existing && !existing.isSymbolicLink()) {
      if (!CODEX_REPLACEABLE.has(name) || (await holdsThreadLock(link, name))) continue;
      await rm(link, { recursive: true, force: true });
    }
    await ensureLink(join(shared, name), link);
  }
}

/** A thread lock Codex has not released may still guard a live writer; leave it for a later setup. */
async function holdsThreadLock(path: string, name: string): Promise<boolean> {
  if (name !== "thread-writer-locks") return false;
  const locks = await readdir(path).catch(() => [] as string[]);
  return locks.some((lock) => lock.endsWith(".lock") && lock !== ".coordination.lock");
}

/** The variables an account of `agentId` starts with; nothing for an agent oren knows no home for. */
export function accountHomeEnv(agentId: string, accountHome: string, env: NodeJS.ProcessEnv): Record<string, string> {
  const layout = LAYOUTS[agentId];
  if (!layout) return {};
  if (!layout.overlay) return { [layout.variable]: accountHome };
  return { [layout.variable]: accountHome, CODEX_SQLITE_HOME: nonEmpty(env["CODEX_SQLITE_HOME"]) ?? layout.shared(env) };
}

/**
 * Lays out `accountHome` for an account of `agentId`. Run before every
 * start, so the links follow the person's own setup as it changes.
 */
export async function prepareAccountHome(agentId: string, accountHome: string, env: NodeJS.ProcessEnv): Promise<void> {
  const layout = LAYOUTS[agentId];
  if (!layout) return;
  const shared = layout.shared(env);
  await mkdir(accountHome, { recursive: true, mode: 0o700 });
  if (layout.overlay) await codexShadowHome(shared, accountHome);
  else if (layout.links) await linkShared(shared, join(accountHome, layout.inner ?? ""), layout.links);
}

/** Deletes an account's folder — only ever one inside `accountsRoot`. */
export async function removeAccountHome(accountsRoot: string, accountId: string): Promise<void> {
  const path = resolve(accountHomePath(accountsRoot, accountId));
  const root = resolve(accountsRoot);
  if (!accountId || dirname(path) !== root) throw new Error(`Refusing to remove ${path}`);
  await rm(path, { recursive: true, force: true });
}
