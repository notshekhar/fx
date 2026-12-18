/**
 * Settings → Skills: which skills each agent gets.
 *
 * Two kinds of skill, switched off two ways (each checked against the real
 * adapters, 2026-12-18):
 *
 * - **fx's own** (`~/.fx/skills/<name>`), for every agent that takes skills.
 *   Each agent gets a folder of links to just the ones on for it
 *   (`~/.fx/run/skills/<agent>`): Claude loads it as a local plugin named
 *   `fx` (its skills are `fx:<name>`), Codex as an extra skill root. Neither
 *   agent's own off switch reaches a skill loaded that way — Claude's
 *   `skillOverrides` and Codex's `skills.config` both left it on — so an
 *   off skill is simply not linked.
 * - **The agent's own** (its user folder, the project's): switched off with
 *   the agent's own setting — Claude's `skillOverrides` when a session
 *   opens, Codex's `skills.config` in `CODEX_CONFIG` when its adapter starts.
 *
 * Every skill is on until it is switched off.
 */
import { lstatSync, mkdirSync, readdirSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import type { Settings } from "../store/settings.js";
import { discoverSkills, type FoundSkill, type SkillRoot, type SkillSource } from "./discover.js";

/** The agents that take skills, and where each keeps its own. */
interface SkillAgent {
  readonly id: string;
  readonly roots: (cwd: string | undefined) => SkillRoot[];
  /** Where, inside the agent's host folder, the links to its fx skills go. */
  readonly links: (host: string) => string;
  /** Anything else the agent needs in the host folder to load it. */
  readonly prepare: (host: string) => void;
  /** The name the agent knows an fx skill by: Claude's plugin prefixes it, Codex doesn't. */
  readonly fxName: (name: string) => string;
}

/** Claude's local plugin of fx skills; a plugin's skills are named `<plugin>:<skill>`. */
const FX_PLUGIN = "fx";

export interface SkillEnv {
  readonly home: string;
  readonly env: NodeJS.ProcessEnv;
}

function skillAgents({ home, env }: SkillEnv): readonly SkillAgent[] {
  const claudeHome = env["CLAUDE_CONFIG_DIR"] ?? join(home, ".claude");
  const codexHome = env["CODEX_HOME"] ?? join(home, ".codex");
  const project = (cwd: string | undefined, ...path: string[]): SkillRoot[] =>
    cwd ? [{ dir: join(cwd, ...path), source: "project" }] : [];
  return [
    {
      id: "claude-code",
      roots: (cwd) => [{ dir: join(claudeHome, "skills"), source: "user" }, ...project(cwd, ".claude", "skills")],
      links: (host) => join(host, "skills"),
      fxName: (name) => `${FX_PLUGIN}:${name}`,
      prepare: (host) => {
        mkdirSync(join(host, ".claude-plugin"), { recursive: true });
        writeFileSync(join(host, ".claude-plugin", "plugin.json"), JSON.stringify({ name: FX_PLUGIN }));
      },
    },
    {
      id: "codex-cli",
      roots: (cwd) => [
        { dir: join(codexHome, "skills"), source: "user" },
        { dir: join(codexHome, "skills", ".system"), source: "user" },
        ...project(cwd, ".agents", "skills"),
      ],
      links: (host) => join(host, ".agents", "skills"),
      fxName: (name) => name,
      prepare: () => {},
    },
  ];
}

export interface SkillRow {
  /** `fx:<name>` for fx's own skills, the bare name for an agent's own. */
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly source: SkillSource;
  readonly dir: string;
  /** `fx` for fx's own skills; otherwise the one agent the skill belongs to. */
  readonly owner: string;
  /** Each agent that can have it: whether it does, and the name it answers to (`$name`). */
  readonly agents: readonly { readonly agentId: string; readonly enabled: boolean; readonly invokeAs: string }[];
}

/** What one agent is given: fx's skills to load, and its own skills to switch off. */
export interface AgentSkillSetup {
  /** The folder of fx skills on for this agent; absent when none are. */
  readonly fxFolder?: string;
  /** Names of the agent's own skills that are off. */
  readonly off: readonly string[];
}

export class Skills {
  readonly #settings: Settings;
  readonly #fxDir: string;
  readonly #hostDir: string;
  readonly #agents: readonly SkillAgent[];

  constructor(options: { readonly fxHome: string; readonly settings: Settings } & Partial<SkillEnv>) {
    this.#settings = options.settings;
    this.#fxDir = join(options.fxHome, "skills");
    this.#hostDir = join(options.fxHome, "run", "skills");
    this.#agents = skillAgents({ home: options.home ?? homedir(), env: options.env ?? process.env });
  }

  /** fx's own skills folder, made if it isn't there so it can be opened. */
  folder(): string {
    mkdirSync(this.#fxDir, { recursive: true });
    return this.#fxDir;
  }

  /** Whether `agentId` takes skills from fx at all. */
  supports(agentId: string): boolean {
    return this.#agents.some((agent) => agent.id === agentId);
  }

  /** Every skill fx can find, with whether each agent gets it. */
  list(cwd?: string): SkillRow[] {
    const fx = this.#fxSkills().map((skill) =>
      this.#row(`${FX_PLUGIN}:${skill.name}`, skill, "fx", this.#agents.map((agent) => [agent.id, agent.fxName(skill.name)])),
    );
    const own = this.#agents.flatMap((agent) =>
      discoverSkills(agent.roots(cwd)).map((skill) => this.#row(skill.name, skill, agent.id, [[agent.id, skill.name]])),
    );
    return [...fx, ...own];
  }

  set(agentId: string, id: string, enabled: boolean): void {
    if (!this.supports(agentId)) throw new Error(`${agentId} doesn't take skills from fx`);
    const off = new Set(this.#off(agentId));
    if (enabled) off.delete(id);
    else off.add(id);
    this.#settings.set(offKey(agentId), off.size > 0 ? [...off].sort() : undefined);
  }

  /** What `agentId` is given; lays out its folder of fx skills first. */
  setup(agentId: string): AgentSkillSetup | undefined {
    const agent = this.#agents.find((candidate) => candidate.id === agentId);
    if (!agent) return undefined;
    const off = this.#off(agentId);
    const fxPrefix = `${FX_PLUGIN}:`;
    const own = off.filter((id) => !id.startsWith(fxPrefix));
    const fxOn = this.#fxSkills().filter((skill) => !off.includes(fxPrefix + skill.name));
    const host = join(this.#hostDir, agentId);
    syncLinks(agent.links(host), fxOn);
    if (fxOn.length === 0) return { off: own };
    agent.prepare(host);
    return { fxFolder: host, off: own };
  }

  /** The skill names `agentId` answers to that are on — what a `$name` in a prompt may mean. */
  names(agentId: string, cwd?: string): ReadonlySet<string> {
    return new Set(
      this.list(cwd).flatMap((row) =>
        row.agents.filter((agent) => agent.agentId === agentId && agent.enabled).map((agent) => agent.invokeAs),
      ),
    );
  }

  #fxSkills(): FoundSkill[] {
    return discoverSkills([{ dir: this.#fxDir, source: "fx" }]);
  }

  #off(agentId: string): string[] {
    return this.#settings.get<string[]>(offKey(agentId)) ?? [];
  }

  /** `agents` pairs each agent that can have the skill with the name it answers to. */
  #row(id: string, skill: FoundSkill, owner: string, agents: readonly (readonly [string, string])[]): SkillRow {
    return {
      id,
      name: skill.name,
      description: skill.description,
      source: skill.source,
      dir: skill.dir,
      owner,
      agents: agents.map(([agentId, invokeAs]) => ({ agentId, enabled: !this.#off(agentId).includes(id), invokeAs })),
    };
  }
}

function offKey(agentId: string): string {
  return `skills.off.${agentId}`;
}

/** Makes `dir` hold a link to exactly each of `skills`, and nothing else. */
function syncLinks(dir: string, skills: readonly FoundSkill[]): void {
  mkdirSync(dir, { recursive: true });
  const wanted = new Map(skills.map((skill) => [skill.name, skill.dir]));
  for (const name of readdirSync(dir)) {
    if (!wanted.has(name)) unlinkSync(join(dir, name));
  }
  for (const [name, target] of wanted) {
    if (!isLink(join(dir, name))) symlinkSync(target, join(dir, name), "dir");
  }
}

/** Whether `path` is there — as a link, even one whose skill was since removed. */
function isLink(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}
