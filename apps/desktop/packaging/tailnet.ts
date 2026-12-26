/**
 * Builds native/tailnet — Tailscale inside oren, so nobody has to install it —
 * for the target. Go cross-compiles, so any host builds any target.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import type { Target } from "@oren/packaging/target";

import { desktopRoot } from "./root.js";

const GO_ARCH: Record<Target["arch"], string> = { arm64: "arm64", x64: "amd64" };

export async function compileTailnet(outdir: string, target: Target): Promise<void> {
  await mkdir(outdir, { recursive: true });
  const child = Bun.spawn(["go", "build", "-trimpath", "-ldflags=-s -w", "-o", join(outdir, "oren-tailnet"), "."], {
    cwd: join(desktopRoot, "native", "tailnet"),
    env: { ...process.env, CGO_ENABLED: "0", GOOS: target.platform, GOARCH: GO_ARCH[target.arch] },
    stdout: "inherit",
    stderr: "pipe",
  });
  const [errors, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
  if (code !== 0) throw new Error(`native/tailnet did not compile (it needs Go, https://go.dev/dl):\n${errors}`);
}
