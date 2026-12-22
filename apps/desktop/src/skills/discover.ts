/**
 * Finding skills on disk: every `<root>/<name>/SKILL.md`, read for the
 * name and description in its frontmatter.
 *
 * The folder name is the skill's name, as both agents treat it (t3code's
 * ClaudeSkills.ts does the same). Where each agent looks:
 *
 * - oren: `~/.oren/skills` — oren's own, given to every agent that takes skills.
 * - Claude Code: `$CLAUDE_CONFIG_DIR/skills` (else `~/.claude/skills`) and
 *   `<project>/.claude/skills`.
 * - Codex: `$CODEX_HOME/skills` (else `~/.codex/skills`), its bundled
 *   `skills/.system`, and `<project>/.agents/skills`.
 *
 * Skills that agents load from their own plugins are not listed: they are
 * not in these folders, and neither adapter says where they came from.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Where a skill comes from: oren's folder, the person's own agent folder, or the project. */
export type SkillSource = "oren" | "user" | "project";

export interface FoundSkill {
  readonly name: string;
  readonly description: string;
  readonly source: SkillSource;
  /** The skill's folder. */
  readonly dir: string;
}

export interface SkillRoot {
  readonly dir: string;
  readonly source: SkillSource;
}

/** The skills under each root; the first root to have a name keeps it. */
export function discoverSkills(roots: readonly SkillRoot[]): FoundSkill[] {
  const found = new Map<string, FoundSkill>();
  for (const root of roots) {
    for (const skill of skillsIn(root)) if (!found.has(skill.name)) found.set(skill.name, skill);
  }
  return [...found.values()];
}

function skillsIn(root: SkillRoot): FoundSkill[] {
  let entries: string[];
  try {
    entries = readdirSync(root.dir);
  } catch {
    return [];
  }
  return entries.sort().flatMap((name) => {
    if (name.startsWith(".")) return [];
    const dir = join(root.dir, name);
    let text: string;
    try {
      text = readFileSync(join(dir, "SKILL.md"), "utf8");
    } catch {
      return [];
    }
    return [{ name, description: frontmatterField(text, "description") ?? "", source: root.source, dir }];
  });
}

/**
 * One field of a SKILL.md's YAML frontmatter: a plain `key: value`, a quoted
 * one, or a folded/literal block (`key: >` / `key: |`) joined into one line.
 * Enough YAML for what skills write, without a YAML parser.
 */
export function frontmatterField(text: string, key: string): string | undefined {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return undefined;
  const lines = match[1]!.split(/\r?\n/);
  const at = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (at < 0) return undefined;
  const inline = lines[at]!.slice(key.length + 1).trim();
  if (inline && !/^[>|][+-]?$/.test(inline)) return unquote(inline);
  const block: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (line.trim() && !/^\s/.test(line)) break;
    block.push(line.trim());
  }
  return block.join(" ").replace(/\s+/g, " ").trim();
}

function unquote(value: string): string {
  const quoted = /^(["'])([\s\S]*)\1$/.exec(value);
  return quoted ? quoted[2]! : value;
}
