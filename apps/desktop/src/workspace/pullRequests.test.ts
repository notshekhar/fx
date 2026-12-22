import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { listPullRequests } from "./pullRequests";

const hasGh = (() => {
    try {
        execFileSync("gh", ["--version"], { stdio: "ignore" });
        return true;
    } catch {
        return false;
    }
})();

/**
 * Real `gh` against real folders: both failures happen before any network call.
 * A logged-out `gh` (CI) refuses before it looks at the folder, so it gets a
 * placeholder token and an empty config dir — never the machine's own login.
 */
describe.skipIf(!hasGh)("listing pull requests in a folder that has none", () => {
    const root = mkdtempSync(join(tmpdir(), "oren-prs-"));
    const GH_ENV = { GH_TOKEN: "oren-test-token", GH_CONFIG_DIR: join(root, "gh-config") };
    const saved = Object.fromEntries(Object.keys(GH_ENV).map((key) => [key, process.env[key]]));
    beforeAll(() => Object.assign(process.env, GH_ENV));
    afterAll(() => {
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
        rmSync(root, { recursive: true, force: true });
    });

    test("a plain folder says it is not a git repository", async () => {
        const cwd = join(root, "notes");
        execFileSync("mkdir", [cwd]);
        await expect(listPullRequests({ cwd })).rejects.toThrow(
            "notes is not a git repository, so it has no pull requests. Pick another project.",
        );
    });

    test("a repository without a remote says it has no GitHub remote", async () => {
        const cwd = join(root, "local-only");
        execFileSync("git", ["init", "-q", cwd]);
        await expect(listPullRequests({ cwd })).rejects.toThrow(
            "local-only has no GitHub remote, so it has no pull requests. Pick another project.",
        );
    });
});
