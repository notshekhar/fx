import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { lstat, mkdir, mkdtemp, readlink, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openStore } from "../store/index.js";
import type { Settings } from "../store/settings.js";
import { accountHomeEnv, prepareAccountHome, removeAccountHome } from "./accountHome.js";
import { accountEnvironment, addAccount, prepareAccount, checkedEnv, listAccounts, removeAccountRecord, updateAccount } from "./accounts.js";
import { adapterLaunch } from "./launch.js";
import { agentSpec, kindOf, listAgents } from "./registry.js";

let dir: string;
let settings: Settings;
/** A fake home: an account's links point into it, never the real ~/.claude or ~/.codex. */
let home: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "oren-accounts-"));
  home = join(dir, "home");
  await mkdir(home);
  settings = openStore(join(dir, "oren.db")).settings;
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const add = (agentId: string, name: string, env?: Record<string, string>) =>
  addAccount(settings, { agentId, name, ...(env ? { env } : {}) }, new Set(listAgents(settings).map((spec) => spec.id)));

const isLink = async (path: string) => (await lstat(path)).isSymbolicLink();

describe("an account of an agent", () => {
  test("is that agent again under an id of its own, which threads and models use", () => {
    const work = add("claude-code", "Work");
    expect(work.id).toBe("claude-code--work");
    const spec = agentSpec(settings, work.id);
    expect(spec.name).toBe("Claude Code · Work");
    expect(spec.adapter).toBe("@agentclientprotocol/claude-agent-acp");
    expect(kindOf(settings, work.id)).toBe("claude-code");
    expect(kindOf(settings, "claude-code")).toBe("claude-code");
    // The same adapter starts for it.
    expect(adapterLaunch(spec, { PATH: "" }).args).toEqual(adapterLaunch(agentSpec(settings, "claude-code"), { PATH: "" }).args);
  });

  test("two names that slug alike get two ids; the same name twice is refused", () => {
    expect(add("codex-cli", "Work!").id).toBe("codex-cli--work");
    expect(add("codex-cli", "work?").id).toBe("codex-cli--work-2");
    expect(() => add("codex-cli", "WORK!")).toThrow("already an account called");
  });

  test("goes with the agent it belongs to", () => {
    add("gemini", "Personal");
    // Gemini isn't installed here, so neither is its account.
    expect(listAgents(settings).some((spec) => spec.id === "gemini--personal")).toBe(false);
  });

  test("can be renamed, given variables, and removed", () => {
    const work = add("codex-cli", "Work");
    updateAccount(settings, work.id, { name: "Job", env: { OPENAI_BASE_URL: "http://localhost:8317" } });
    expect(agentSpec(settings, work.id).name).toBe("Codex · Job");
    expect(listAccounts(settings)[0]?.env).toEqual({ OPENAI_BASE_URL: "http://localhost:8317" });
    removeAccountRecord(settings, work.id);
    expect(listAgents(settings).some((spec) => spec.id === work.id)).toBe(false);
  });

  test("takes only real variable names", () => {
    expect(checkedEnv({ KIRO_API_KEY: "k" })).toEqual({ KIRO_API_KEY: "k" });
    expect(() => checkedEnv({ "BAD NAME": "x" })).toThrow("not a variable name");
    expect(() => checkedEnv({ OK: 1 })).toThrow("must be text");
  });
});

describe("an account's own folder", () => {
  test("moves Claude's config folder, so its sign-in is its own; its own variables come last", () => {
    const work = add("claude-code", "Work", { ANTHROPIC_MODEL: "opus" });
    expect(accountEnvironment(work, join(dir, "accounts"), { HOME: home })).toEqual({
      HOME: home,
      CLAUDE_CONFIG_DIR: join(dir, "accounts", "claude-code--work"),
      ANTHROPIC_MODEL: "opus",
    });
  });

  test("a proxy inherited from the shell doesn't sign every account in as the same one", () => {
    const shell = { HOME: home, ANTHROPIC_BASE_URL: "http://127.0.0.1:8317", ANTHROPIC_AUTH_TOKEN: "t", PATH: "/bin" };
    const work = add("claude-code", "Work");
    expect(accountEnvironment(work, join(dir, "accounts"), shell)).toEqual({
      HOME: home,
      PATH: "/bin",
      CLAUDE_CONFIG_DIR: join(dir, "accounts", "claude-code--work"),
    });
    // One the account sets itself is kept: that is how an account goes through a proxy on purpose.
    const proxied = add("claude-code", "Proxied", { ANTHROPIC_BASE_URL: "http://127.0.0.1:9000" });
    expect(accountEnvironment(proxied, join(dir, "accounts"), shell)["ANTHROPIC_BASE_URL"]).toBe("http://127.0.0.1:9000");
  });

  test("can live in a folder of its own choosing, like ~/.claude-work", async () => {
    const work = add("claude-code", "Work", { CLAUDE_CONFIG_DIR: "~/.claude-work" });
    expect(accountEnvironment(work, join(dir, "accounts"), { HOME: home })["CLAUDE_CONFIG_DIR"]).toBe(join(home, ".claude-work"));
    await mkdir(join(home, ".claude"), { recursive: true });
    await writeFile(join(home, ".claude", "CLAUDE.md"), "be brief");
    await prepareAccount(work, join(dir, "accounts"), { HOME: home });
    expect(await readlink(join(home, ".claude-work", "CLAUDE.md"))).toBe(join(home, ".claude", "CLAUDE.md"));
  });

  test("an agent oren knows no folder for starts with just the account's variables", () => {
    expect(accountHomeEnv("kiro", join(dir, "a"), { HOME: home })).toEqual({});
  });

  test("Claude: the person's setup is linked in, their sign-in is not", async () => {
    const claude = join(home, ".claude");
    await mkdir(join(claude, "skills"), { recursive: true });
    await writeFile(join(claude, "CLAUDE.md"), "be brief");
    await writeFile(join(claude, ".credentials.json"), "{}");
    const account = join(dir, "accounts", "claude-code--work");
    await prepareAccountHome("claude-code", account, { HOME: home });
    expect(await readlink(join(account, "CLAUDE.md"))).toBe(join(claude, "CLAUDE.md"));
    expect(await isLink(join(account, "skills"))).toBe(true);
    expect(await lstat(join(account, ".credentials.json")).catch(() => null)).toBeNull();
  });

  test("Codex: a shadow home whose auth.json is its own and whose sessions are shared", async () => {
    const codex = join(home, ".codex");
    await mkdir(codex, { recursive: true });
    await writeFile(join(codex, "auth.json"), "{\"personal\":true}");
    await writeFile(join(codex, "config.toml"), "model = \"gpt-5\"");
    await writeFile(join(codex, "state.sqlite"), "");
    const account = join(dir, "accounts", "codex-cli--work");
    await prepareAccountHome("codex-cli", account, { HOME: home });
    expect(await isLink(join(account, "sessions"))).toBe(true);
    expect(await readlink(join(account, "config.toml"))).toBe(join(codex, "config.toml"));
    expect(await lstat(join(account, "auth.json")).catch(() => null)).toBeNull();
    expect(await lstat(join(account, "state.sqlite")).catch(() => null)).toBeNull();
    expect(accountHomeEnv("codex-cli", account, { HOME: home })).toEqual({ CODEX_HOME: account, CODEX_SQLITE_HOME: codex });

    // A login made in the account stays its own on the next start.
    await writeFile(join(account, "auth.json"), "{\"work\":true}");
    await prepareAccountHome("codex-cli", account, { HOME: home });
    expect(await isLink(join(account, "auth.json"))).toBe(false);
  });

  test("Gemini CLI: its .gemini goes inside the account folder", async () => {
    await mkdir(join(home, ".gemini"), { recursive: true });
    await writeFile(join(home, ".gemini", "settings.json"), "{}");
    const account = join(dir, "accounts", "gemini--work");
    await prepareAccountHome("gemini", account, { HOME: home });
    expect(await readlink(join(account, ".gemini", "settings.json"))).toBe(join(home, ".gemini", "settings.json"));
    expect(accountHomeEnv("gemini", account, { HOME: home })).toEqual({ GEMINI_CLI_HOME: account });
  });

  test("is only ever removed from inside the accounts folder", async () => {
    const root = join(dir, "accounts");
    await mkdir(join(root, "codex-cli--work"), { recursive: true });
    await removeAccountHome(root, "codex-cli--work");
    expect(await lstat(join(root, "codex-cli--work")).catch(() => null)).toBeNull();
    await expect(removeAccountHome(root, "../home")).rejects.toThrow("Refusing");
    await expect(removeAccountHome(root, "")).rejects.toThrow("Refusing");
  });
});
