import { afterAll, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { userShellPath } from "./environment";

const root = mkdtempSync(join(tmpdir(), "oren-shell-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/**
 * A Dock launch hands oren launchd's bare PATH; the workspace host replaces it
 * with this one, which is what lets it find a homebrew `gh`. A fake login
 * shell stands in for the user's, so the test does not depend on their rc files.
 */
test("the PATH comes from the login shell, not the process", () => {
    const shell = join(root, "fake-login-shell");
    writeFileSync(shell, '#!/bin/sh\nprintf %s "/opt/homebrew/bin:/usr/bin:/bin"\n');
    chmodSync(shell, 0o755);
    expect(userShellPath({ SHELL: shell, PATH: "/usr/bin:/bin" })).toBe("/opt/homebrew/bin:/usr/bin:/bin");
});
