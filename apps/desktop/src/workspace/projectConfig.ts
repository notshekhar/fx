/**
 * `oren.json`: a project's shared actions, checked into its root (t3code's
 * `t3.json`, under oren's name).
 *
 * ```json
 * { "scripts": [
 *   { "name": "Setup", "command": "bun install", "icon": "configure", "runOnWorktreeCreate": true, "async": false },
 *   { "name": "Dev", "command": "bun dev", "icon": "play", "keybinding": "mod+shift+r", "previewUrl": "http://localhost:3000" },
 *   { "name": "Clean", "command": "rm -rf dist", "icon": "build", "runOnSettle": true }
 * ] }
 * ```
 *
 * Read leniently: a script missing its name or command is dropped, an
 * unknown icon falls back to `play`, and a broken file reads as no scripts
 * with the reason — a typo in `oren.json` must not take the project down.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const PROJECT_CONFIG_FILE = "oren.json";

const ICONS = ["play", "test", "lint", "configure", "build", "debug"] as const;
export type ProjectScriptIcon = (typeof ICONS)[number];

/** t3code's cap; past it the actions menu stops being a menu. */
const MAX_SCRIPTS = 50;
/** The keybinding contract's limit on a script id (`script.<id>.run`). */
const MAX_ID_LENGTH = 24;

export interface ProjectScript {
    /** From the name: `script.<id>.run` is its keybinding command. */
    readonly id: string;
    readonly name: string;
    readonly command: string;
    readonly icon: ProjectScriptIcon;
    readonly runOnWorktreeCreate: boolean;
    /** For setup scripts: false makes worktree creation wait for it. */
    readonly async: boolean;
    readonly runOnSettle: boolean;
    readonly keybinding?: string;
    readonly previewUrl?: string;
    readonly autoOpenPreview?: boolean;
}

export interface ProjectConfig {
    readonly scripts: readonly ProjectScript[];
    /** Why the file could not be used, when it exists but is broken. */
    readonly error?: string;
}

export async function readProjectConfig(projectCwd: string): Promise<ProjectConfig> {
    let text: string;
    try {
        text = await readFile(join(projectCwd, PROJECT_CONFIG_FILE), "utf8");
    } catch {
        return { scripts: [] };
    }
    try {
        return { scripts: parseScripts(JSON.parse(text)) };
    } catch (error) {
        return { scripts: [], error: `${PROJECT_CONFIG_FILE}: ${error instanceof Error ? error.message : String(error)}` };
    }
}

export function parseScripts(config: unknown): ProjectScript[] {
    const raw = (config as { scripts?: unknown } | null)?.scripts;
    if (!Array.isArray(raw)) return [];
    const taken = new Set<string>();
    return raw.slice(0, MAX_SCRIPTS).flatMap((entry) => {
        const script = parseScript(entry, taken);
        return script ? [script] : [];
    });
}

function parseScript(entry: unknown, taken: Set<string>): ProjectScript | null {
    const record = (entry ?? {}) as Record<string, unknown>;
    const name = text(record["name"]);
    const command = text(record["command"]);
    if (!name || !command) return null;
    const id = uniqueId(slug(name), taken);
    const icon = ICONS.find((candidate) => candidate === record["icon"]) ?? "play";
    const keybinding = text(record["keybinding"]);
    const previewUrl = text(record["previewUrl"]);
    return {
        id,
        name,
        command,
        icon,
        runOnWorktreeCreate: record["runOnWorktreeCreate"] === true,
        // t3code's default: setup starts and the agent does not wait for it.
        async: record["async"] !== false,
        runOnSettle: record["runOnSettle"] === true,
        ...(keybinding ? { keybinding } : {}),
        ...(previewUrl ? { previewUrl } : {}),
        ...(record["autoOpenPreview"] === true ? { autoOpenPreview: true } : {}),
    };
}

const text = (value: unknown): string | undefined =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;

/** The keybinding contract's id shape: `[a-z0-9][a-z0-9-]*`, at most 24 long. */
function slug(name: string): string {
    const base = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, MAX_ID_LENGTH);
    return base === "" ? "script" : base;
}

function uniqueId(base: string, taken: Set<string>): string {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base.slice(0, MAX_ID_LENGTH - String(n).length - 1)}-${n}`;
    taken.add(id);
    return id;
}
