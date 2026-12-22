/**
 * Settings → Skills over real folders in a temp HOME: what oren finds, the
 * folder of links each agent is given, what reaches each agent, and `$skill`
 * written the way Claude runs it.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { ContentBlock } from "@agentclientprotocol/sdk";

import { launchEnvFor, sessionMetaFor } from "../core/agentSettings.js";
import { openStore } from "../store/index.js";
import { dispatchClaudeSkills } from "./claudeDispatch.js";
import { frontmatterField } from "./discover.js";
import { Skills } from "./index.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function skill(root: string, name: string, frontmatter = `description: The ${name} skill.`) {
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, "SKILL.md"), `---\nname: ${name}\n${frontmatter}\n---\nBody.\n`);
}

function world() {
  const home = mkdtempSync(join(tmpdir(), "oren-skills-"));
  dirs.push(home);
  const orenHome = join(home, ".oren");
  const project = join(home, "project");
  skill(join(orenHome, "skills"), "deploy");
  skill(join(orenHome, "skills"), "review");
  skill(join(home, ".claude", "skills"), "anatomy");
  skill(join(project, ".claude", "skills"), "release");
  skill(join(home, ".codex", "skills"), "html-reports");
  skill(join(home, ".codex", "skills", ".system"), "imagegen");
  const store = openStore(join(home, "oren.db"));
  const skills = new Skills({ orenHome, settings: store.settings, home, env: {} });
  return { home, orenHome, project, store, skills };
}

describe("skills", () => {
  test("lists oren's skills for every agent and each agent's own, user and project", () => {
    const { skills, project } = world();
    const rows = skills.list(project).map((row) => `${row.owner} ${row.id} ${row.source} ${row.agents.map((a) => a.agentId).join("+")}`);
    expect(rows).toEqual([
      "oren oren:deploy oren claude-code+codex-cli",
      "oren oren:review oren claude-code+codex-cli",
      "claude-code anatomy user claude-code",
      "claude-code release project claude-code",
      "codex-cli html-reports user codex-cli",
      "codex-cli imagegen user codex-cli",
    ]);
    expect(skills.list(project)[0]!.description).toBe("The deploy skill.");
  });

  test("each agent's folder links exactly the oren skills on for it", () => {
    const { skills, orenHome } = world();
    skills.set("codex-cli", "oren:review", false);

    const claude = skills.setup("claude-code")!;
    expect(readdirSync(join(claude.orenFolder!, "skills")).sort()).toEqual(["deploy", "review"]);
    expect(JSON.parse(readFileSync(join(claude.orenFolder!, ".claude-plugin", "plugin.json"), "utf8"))).toEqual({ name: "oren" });

    const codex = skills.setup("codex-cli")!;
    const links = join(codex.orenFolder!, ".agents", "skills");
    expect(readdirSync(links)).toEqual(["deploy"]);
    expect(readlinkSync(join(links, "deploy"))).toBe(join(orenHome, "skills", "deploy"));

    // Switched back on, the link comes back; every oren skill off, no folder at all.
    skills.set("codex-cli", "oren:review", true);
    expect(readdirSync(join(skills.setup("codex-cli")!.orenFolder!, ".agents", "skills")).sort()).toEqual(["deploy", "review"]);
    skills.set("codex-cli", "oren:review", false);
    skills.set("codex-cli", "oren:deploy", false);
    expect(skills.setup("codex-cli")).toEqual({ off: [] });
  });

  test("Claude gets oren's folder as a plugin and its own skills switched off in skillOverrides", () => {
    const { skills, store } = world();
    skills.set("claude-code", "anatomy", false);
    const options = (sessionMetaFor("claude-code", store.settings, skills.setup("claude-code")) as any).claudeCode.options;
    expect(options.plugins).toEqual([{ type: "local", path: skills.setup("claude-code")!.orenFolder, skipMcpDiscovery: true }]);
    expect(options.settings.skillOverrides).toEqual({ anatomy: "off" });
  });

  test("Codex gets oren's folder as a skill root and its own skills switched off in CODEX_CONFIG", () => {
    const { skills, store } = world();
    skills.set("codex-cli", "html-reports", false);
    const setup = skills.setup("codex-cli");
    expect(sessionMetaFor("codex-cli", store.settings, setup)).toEqual({ additionalRoots: [setup!.orenFolder!] });
    const config = JSON.parse(launchEnvFor("codex-cli", store.settings, setup)["CODEX_CONFIG"]!);
    expect(config).toEqual({ skills: { config: [{ name: "html-reports", enabled: false }] } });
  });

  test("Codex with nothing switched off starts with no CODEX_CONFIG", () => {
    const { skills, store } = world();
    expect(launchEnvFor("codex-cli", store.settings, skills.setup("codex-cli"))).toEqual({});
  });

  test("an agent answers to the names of the skills on for it", () => {
    const { skills, project } = world();
    skills.set("claude-code", "oren:review", false);
    expect([...skills.names("claude-code", project)].sort()).toEqual(["anatomy", "oren:deploy", "release"]);
    // Codex loads oren's folder as a plain skill root: no plugin prefix.
    expect([...skills.names("codex-cli", project)].sort()).toEqual(["deploy", "html-reports", "imagegen", "review"]);
  });

  test("frontmatter descriptions may be quoted or folded", () => {
    expect(frontmatterField('---\ndescription: "Quoted: yes"\n---\n', "description")).toBe("Quoted: yes");
    expect(frontmatterField("---\ndescription: >\n  Folded over\n  two lines.\nname: x\n---\n", "description")).toBe(
      "Folded over two lines.",
    );
    expect(frontmatterField("no frontmatter", "description")).toBeUndefined();
  });
});

describe("Claude skill dispatch", () => {
  const known = new Set(["deploy", "oren:review"]);
  const text = (value: string): ContentBlock => ({ type: "text", text: value });
  const texts = (blocks: ContentBlock[]) => blocks.map((block) => (block.type === "text" ? block.text : `[${block.type}]`));

  test("the last mention becomes the final /command block, with what follows as its arguments", () => {
    expect(texts(dispatchClaudeSkills([text("please $deploy to staging")], known))).toEqual(["please", "/deploy to staging"]);
  });

  test("earlier mentions are written /name inline and unknown ones stay as written", () => {
    expect(texts(dispatchClaudeSkills([text("$oren:review then $deploy now, keep $HOME")], known))).toEqual([
      "/oren:review then",
      "/deploy now, keep $HOME",
    ]);
  });

  test("a mention before an image is inlined; the last text block still dispatches", () => {
    const image: ContentBlock = { type: "image", data: "x", mimeType: "image/png" };
    expect(texts(dispatchClaudeSkills([text("see $deploy"), image, text("and $oren:review it")], known))).toEqual([
      "see /deploy",
      "[image]",
      "and",
      "/oren:review it",
    ]);
  });

  test("a prompt naming no skill goes out unchanged", () => {
    const blocks = [text("cost is $5 and $HOME")];
    expect(dispatchClaudeSkills(blocks, known)).toEqual(blocks);
  });
});
