/**
 * Settings → Skills through the core: a switch restarts the idle agent so
 * the next session opens with it, and a `$skill` reaches Claude as `/skill`.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Skills } from "../skills/index.js";
import { openStore } from "../store/index.js";
import { harness, newThread, replyScript, type FakeAgent } from "./testing.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function withSkills() {
  const home = mkdtempSync(join(tmpdir(), "oren-core-skills-"));
  dirs.push(home);
  const orenHome = join(home, ".oren");
  mkdirSync(join(orenHome, "skills", "deploy"), { recursive: true });
  writeFileSync(join(orenHome, "skills", "deploy", "SKILL.md"), "---\ndescription: Ship it.\n---\n");
  const store = openStore(join(home, "oren.db"));
  return { store, skills: new Skills({ orenHome, settings: store.settings, home, env: {} }) };
}

describe("skills in the core", () => {
  test("switching a skill off restarts the agent, and its next session opens without it", async () => {
    const { store, skills } = withSkills();
    const closed: FakeAgent[] = [];
    const { core, agents, ended } = harness(replyScript, undefined, {
      store,
      skills,
      configure: (agent) => void (agent.close = () => void closed.push(agent)),
    });
    const sessionId = await newThread(core);
    let done = ended(sessionId);
    await core.call("session.send", { sessionId, input: "hi" });
    await done;
    const plugins = (meta: unknown) => (meta as { claudeCode: { options: { plugins?: unknown } } }).claudeCode.options.plugins;
    expect(plugins(agents[0]!.metas[0])).toHaveLength(1);

    const view = (await core.call("skills.set", { agentId: "claude-code", id: "oren:deploy", enabled: false })) as {
      skills: { id: string; agents: { enabled: boolean }[] }[];
    };
    expect(view.skills.find((row) => row.id === "oren:deploy")!.agents[0]!.enabled).toBe(false);
    expect(closed).toEqual([agents[0]!]);

    done = ended(sessionId);
    await core.call("session.send", { sessionId, input: "again" });
    await done;
    expect(plugins(agents[1]!.metas[0])).toBeUndefined();
  });

  test("a $skill in the prompt reaches Claude as its /skill command", async () => {
    const { store, skills } = withSkills();
    const { core, agents, ended } = harness(replyScript, undefined, { store, skills });
    const sessionId = await newThread(core);
    const done = ended(sessionId);
    await core.call("session.send", { sessionId, input: "please $oren:deploy to prod" });
    await done;
    expect(agents[0]!.lastPrompt.flatMap((block) => (block.type === "text" ? [block.text] : []))).toEqual([
      "please",
      "/oren:deploy to prod",
    ]);
  });
});
