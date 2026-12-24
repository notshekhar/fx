/**
 * The picker follows the agent: when an agent is updated, or its provider
 * renames a model, oren reads the new list without anyone opening a thread.
 */
import { describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { PromptResponse, SessionConfigOption } from "@agentclientprotocol/sdk";

import type { AcpRegistry, RegistryAgent } from "../agents/acpRegistry.js";
import { platformTarget } from "../agents/acpRegistry.js";
import { addAccount } from "../agents/accounts.js";
import { recordInstall, type InstalledAgent } from "../agents/registry.js";
import { openStore } from "../store/index.js";
import { settingsKey } from "./agentOptions.js";
import { OPTIONS_MAX_AGE_MS } from "./knownOptions.js";
import { harness, MODEL_OPTION, newThread, replyScript, waitFor, type FakeAgent, type HarnessOptions, type Script } from "./testing.js";

const CLAUDE = "claude-code";
const WORK = "claude-code--work";

function modelNamed(name: string): SessionConfigOption {
  return { ...MODEL_OPTION, currentValue: "opus", options: [{ value: "opus", name }] } as SessionConfigOption;
}

function installed(version: string): InstalledAgent {
  return { registryId: "claude-acp", version, distribution: "binary", command: "/bin/true", args: [], env: {}, node: false, installedAt: 0, name: "Claude" };
}

/** A machine whose Claude names its model `current.name`; adapters keep the name they started with, like real ones. */
function setup(script: Script = replyScript, extra: HarnessOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), "oren-options-"));
  const path = join(dir, "oren.db");
  const current = { name: "Opus 5.5", offline: false };
  const closed: FakeAgent[] = [];
  const configure = (agent: FakeAgent) => {
    if (current.offline) throw new Error("offline");
    const { name } = current;
    const open = agent.newSession.bind(agent);
    agent.newSession = async (...args) => ({ ...(await open(...args)), configOptions: [modelNamed(name)] });
    agent.close = () => void closed.push(agent);
  };
  const { settings } = openStore(path);
  settings.set("agents.disabled", ["codex-cli"]);
  recordInstall(settings, CLAUDE, installed("1.0.0"));
  const h = harness(script, path, { configure, ...extra });
  const names = async () => ((await h.core.call("catalog.list", {})) as { name: string }[]).map((model) => model.name);
  const shows = async (name: string) => {
    let latest: string[] = [];
    await waitFor(() => {
      void names().then((list) => (latest = list));
      return latest.length > 0 && latest.every((entry) => entry.endsWith(name));
    });
  };
  const finish = async () => {
    await h.core.stop();
    rmSync(dir, { recursive: true, force: true });
  };
  return { ...h, dir, settings, current, closed, names, shows, finish };
}

/** A registry whose Claude is one plain executable, downloaded from `root`. */
function registryWith(version: string, root: string): AcpRegistry {
  const archive = join(root, "agent");
  writeFileSync(archive, "#!/bin/sh\n");
  const agent: RegistryAgent = {
    id: "claude-acp",
    name: "Claude",
    version,
    distribution: { binary: { [platformTarget()]: { archive: pathToFileURL(archive).href, cmd: "agent" } } },
  };
  return { agents: async () => [agent], find: async () => agent } as unknown as AcpRegistry;
}

describe("the picker's models follow the agent", () => {
  test("a new version's renamed model replaces the kept one, and the window is told", async () => {
    const { settings, current, notes, names, shows, agents, closed, finish } = setup();
    expect(await names()).toEqual(["Claude Code · Opus 5.5"]);

    current.name = "Opus 5.6";
    recordInstall(settings, CLAUDE, installed("1.1.0"));
    await shows("Opus 5.6");
    expect(notes.filter((note) => note.method === "agents.changed").length).toBeGreaterThanOrEqual(1);
    // One read each, and neither adapter left running.
    expect(agents).toHaveLength(2);
    expect(closed).toHaveLength(2);
    await finish();
  });

  test("a list kept by an oren that noted no version is read again", async () => {
    const { settings, current, shows, finish } = setup();
    settings.set(settingsKey(CLAUDE), [modelNamed("Opus 5.5")]);
    current.name = "Opus 5.6";
    await shows("Opus 5.6");
    await finish();
  });

  test("a rename with no new version shows once the kept list is old", async () => {
    const { current, names, shows, finish } = setup();
    await names();
    current.name = "Opus 5.6";
    expect(await names()).toEqual(["Claude Code · Opus 5.5"]);
    const realNow = Date.now;
    const later = realNow() + OPTIONS_MAX_AGE_MS;
    Date.now = () => later;
    try {
      expect(await names()).toEqual(["Claude Code · Opus 5.5"]);
    } finally {
      Date.now = realNow;
    }
    await shows("Opus 5.6");
    await finish();
  });

  test("a failed read keeps the list and is not repeated at every poll", async () => {
    const { settings, current, names, finish } = setup();
    await names();
    current.offline = true;
    recordInstall(settings, CLAUDE, installed("1.1.0"));
    await names();
    await Bun.sleep(10);
    current.offline = false;
    current.name = "Opus 5.6";
    expect(await names()).toEqual(["Claude Code · Opus 5.5"]);
    await Bun.sleep(10);
    expect(await names()).toEqual(["Claude Code · Opus 5.5"]);
    await finish();
  });

  test("Update in Settings, mid-turn: the agent and its account show the new names, and the old adapter goes when the turn ends", async () => {
    const running: ((response: PromptResponse) => void)[] = [];
    const slow: Script = () => new Promise((resolve) => void running.push(resolve));
    const root = mkdtempSync(join(tmpdir(), "oren-agents-"));
    const { core, settings, current, agents, closed, ended, shows, finish } = setup(slow, {
      agents: { registry: registryWith("1.1.0", root), root, accountsRoot: root, env: () => ({}), openTerminal: async () => {}, writeTerminalScript: () => "" },
    });
    addAccount(settings, { agentId: CLAUDE, name: "work", env: {} }, new Set([CLAUDE]));
    await shows("Opus 5.5");

    const first = await newThread(core);
    const second = await newThread(core);
    const bothEnded = Promise.all([ended(first), ended(second)]);
    await core.call("session.send", { sessionId: first, input: "think" });
    await waitFor(() => running.length === 1);
    const old = agents.find((agent) => agent.calls.includes("prompt acp-1"))!;

    current.name = "Opus 5.6";
    await core.call("agents.update", { agentId: CLAUDE });
    await shows("Opus 5.6");
    expect(settings.get<SessionConfigOption[]>(settingsKey(WORK))).toEqual([modelNamed("Opus 5.6")]);

    // A thread opened on the adapter still running must not bring the old name back.
    await core.call("session.send", { sessionId: second, input: "hi" });
    await waitFor(() => running.length === 2);
    expect(old.calls).toContain("prompt acp-2");
    await shows("Opus 5.6");

    expect(closed).not.toContain(old);
    for (const end of running) end({ stopReason: "end_turn" });
    await bothEnded;
    await waitFor(() => closed.includes(old));
    rmSync(root, { recursive: true, force: true });
    await finish();
  });
});
