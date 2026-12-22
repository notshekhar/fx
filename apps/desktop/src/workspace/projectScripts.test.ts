import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { parseScripts, readProjectConfig } from "./projectConfig";
import { runSettleScripts, runSetupScripts } from "./projectScripts";

let project = "";
let worktree = "";

beforeEach(() => {
    const root = mkdtempSync(join(tmpdir(), "oren-scripts-"));
    project = join(root, "project");
    worktree = join(root, "worktree");
    mkdirSync(project);
    mkdirSync(worktree);
});
afterEach(() => rmSync(join(project, ".."), { recursive: true, force: true }));

const writeConfig = (scripts: unknown[]) => writeFileSync(join(project, "oren.json"), JSON.stringify({ scripts }));

describe("parseScripts", () => {
    test("drops broken entries, defaults the icon and async, and gives unique ids", () => {
        const scripts = parseScripts({
            scripts: [
                { name: "Dev Server", command: "bun dev", icon: "rocket" },
                { name: "Dev Server", command: "bun dev --port 4000" },
                { name: "no command" },
                { command: "no name" },
            ],
        });
        expect(scripts.map((s) => [s.id, s.icon, s.async])).toEqual([
            ["dev-server", "play", true],
            ["dev-server-2", "play", true],
        ]);
    });

    test("a broken oren.json reads as no scripts, with the reason", async () => {
        writeFileSync(join(project, "oren.json"), "{ nope");
        const config = await readProjectConfig(project);
        expect(config.scripts).toEqual([]);
        expect(config.error).toContain("oren.json");
    });
});

describe("runSetupScripts (real login shell)", () => {
    test("runs setup scripts in the worktree with oren's variables, waiting only for blocking ones", async () => {
        writeConfig([
            {
                name: "Install",
                command: 'printf "%s|%s" "$OREN_PROJECT_ROOT" "$PWD" > installed.txt',
                runOnWorktreeCreate: true,
                async: false,
            },
            { name: "Warm cache", command: "sleep 0.4; touch warmed.txt", runOnWorktreeCreate: true },
            { name: "Dev", command: "touch dev-ran.txt" },
        ]);

        const runs = await runSetupScripts(project, worktree);

        expect(runs.map((run) => run.script.name)).toEqual(["Install", "Warm cache"]);
        const [root, cwd] = readFileSync(join(worktree, "installed.txt"), "utf8").split("|");
        expect(root).toBe(project);
        expect(cwd!.endsWith("/worktree")).toBe(true);
        // Async: started, not waited for.
        expect(existsSync(join(worktree, "warmed.txt"))).toBe(false);
        expect((await runs[1]!.result).exitCode).toBe(0);
        expect(existsSync(join(worktree, "warmed.txt"))).toBe(true);
        expect(existsSync(join(worktree, "dev-ran.txt"))).toBe(false);
    });

    test("reports a failing script's exit code and output", async () => {
        writeConfig([{ name: "Fail", command: "echo boom >&2; exit 3", runOnWorktreeCreate: true, async: false }]);
        const [run] = await runSetupScripts(project, worktree);
        const result = await run!.result;
        expect(result.exitCode).toBe(3);
        expect(result.output).toContain("boom");
    });

    test("a project without oren.json runs nothing", async () => {
        expect(await runSetupScripts(project, worktree)).toEqual([]);
    });
});

test("settle scripts run one at a time across calls", async () => {
    writeConfig([{ name: "Settle", command: "echo settle", runOnSettle: true }]);
    const order: string[] = [];
    const runner = (label: string) => async () => {
        order.push(`${label}:start`);
        await new Promise((resolve) => setTimeout(resolve, 30));
        order.push(`${label}:end`);
        return { exitCode: 0, output: "" };
    };
    await Promise.all([runSettleScripts(project, worktree, runner("a")), runSettleScripts(project, worktree, runner("b"))]);
    expect(order).toEqual(["a:start", "a:end", "b:start", "b:end"]);
});
