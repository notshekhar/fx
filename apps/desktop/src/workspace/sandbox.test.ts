import { describe, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { electronNodeRuntime, MAX_OUTPUT_BYTES, ScriptSandbox, type SandboxEvent, type SandboxLanguage } from "./sandbox";

/**
 * Runs scripts on the real Electron binary as Node — the same runtime the app
 * uses — so these prove TypeScript really runs without a transpiler.
 */
const electronBinary = (() => {
    try {
        return createRequire(import.meta.url)("electron") as string;
    } catch {
        return null;
    }
})();

interface Finished {
    readonly stdout: string;
    readonly stderr: string;
    readonly exit: Extract<SandboxEvent, { type: "exit" }>;
}

/** Runs `code` and resolves once it exits; `afterStart` can act on the live run. */
function runScript(
    language: SandboxLanguage,
    code: string,
    cwd: string,
    afterStart?: (sandbox: ScriptSandbox, runId: string) => void,
): Promise<Finished> {
    return new Promise((resolve, reject) => {
        let stdout = "";
        let stderr = "";
        const sandbox = new ScriptSandbox(electronNodeRuntime(electronBinary!, process.env), (event) => {
            if (event.type === "output") {
                if (event.stream === "stdout") stdout += event.text;
                else stderr += event.text;
            } else {
                resolve({ stdout, stderr, exit: event });
            }
        });
        sandbox
            .run({ runId: "r1", language, code, cwd })
            .then(() => afterStart?.(sandbox, "r1"))
            .catch(reject);
    });
}

describe.skipIf(!electronBinary)("ScriptSandbox on oren's own Node", () => {
    test("runs TypeScript, enums included, and streams stdout and stderr apart", async () => {
        const code = [
            "enum Mood { Calm = 'calm' }",
            "interface Row { n: number }",
            "const row: Row = { n: 41 };",
            "console.log(row.n + 1, Mood.Calm);",
            "console.error('to stderr');",
        ].join("\n");
        const done = await runScript("typescript", code, tmpdir());
        expect(done.stdout).toBe("42 calm\n");
        expect(done.stderr).toBe("to stderr\n");
        expect(done.exit.code).toBe(0);
    }, 20_000);

    test("runs ESM and CommonJS JavaScript as written", async () => {
        const esm = await runScript("javascript", "import { sep } from 'node:path';\nconsole.log(typeof sep);", tmpdir());
        expect(esm.stdout).toBe("string\n");
        const cjs = await runScript("javascript", "const os = require('node:os');\nconsole.log(typeof os.cpus);", tmpdir());
        expect(cjs.stdout).toBe("function\n");
    }, 20_000);

    test("runs in the folder it is given, so relative paths read the project", async () => {
        const project = await mkdtemp(join(tmpdir(), "oren-sandbox-project-"));
        try {
            await writeFile(join(project, "data.txt"), "from the project");
            const done = await runScript(
                "typescript",
                "import { readFileSync } from 'node:fs';\nconsole.log(readFileSync('data.txt', 'utf8'));",
                project,
            );
            expect(done.stdout).toBe("from the project\n");
        } finally {
            await rm(project, { recursive: true, force: true });
        }
    }, 20_000);

    test("reports a thrown error and a non-zero exit", async () => {
        const done = await runScript("typescript", "throw new Error('boom');", tmpdir());
        expect(done.stderr).toContain("Error: boom");
        expect(done.exit.code).toBe(1);
    }, 20_000);

    test("does not leak ELECTRON_RUN_AS_NODE past the script's own process", async () => {
        const done = await runScript(
            "javascript",
            "console.log(process.versions.node.split('.')[0], 'ELECTRON_RUN_AS_NODE' in process.env)",
            tmpdir(),
        );
        expect(done.stdout).toBe("24 false\n");
    }, 20_000);

    test("kill stops a script that would run forever", async () => {
        const started = Date.now();
        const done = await runScript("javascript", "setInterval(() => {}, 1000);", tmpdir(), (sandbox, runId) =>
            sandbox.kill(runId),
        );
        expect(done.exit.signal).toBe("SIGTERM");
        expect(Date.now() - started).toBeLessThan(10_000);
    }, 20_000);

    test("ends a run when the script exits, even if something it started still holds its output", async () => {
        const started = Date.now();
        const done = await runScript(
            "javascript",
            "require('node:child_process').spawn('sleep', ['30'], { stdio: 'inherit' });\nconsole.log('bye');\nprocess.exit(0);",
            tmpdir(),
        );
        expect(done.stdout).toBe("bye\n");
        expect(done.exit.code).toBe(0);
        expect(Date.now() - started).toBeLessThan(10_000);
    }, 20_000);

    test("stops a run that floods the console, and says it was cut off", async () => {
        const done = await runScript("javascript", "for (;;) console.log('x'.repeat(1000));", tmpdir());
        expect(done.exit.truncated).toBe(true);
        expect(done.stdout.length).toBeLessThanOrEqual(MAX_OUTPUT_BYTES);
    }, 20_000);
});
