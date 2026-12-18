import { describe, expect, test } from "bun:test";

import { compareVersions } from "../core/handlers/agents.js";
import { distributionFor, parseRegistry, platformTarget, type RegistryAgent } from "./acpRegistry.js";
import { packageName } from "./install.js";
import { exportedEnv, shellQuote, terminalScript } from "./terminal.js";

const agent = (distribution: RegistryAgent["distribution"]): RegistryAgent => ({ id: "a", name: "A", version: "1.0.0", distribution });

describe("ACP registry", () => {
  test("names this machine the registry's way", () => {
    expect(platformTarget("darwin", "arm64")).toBe("darwin-aarch64");
    expect(platformTarget("win32", "x64")).toBe("windows-x86_64");
    expect(platformTarget("linux", "x64")).toBe("linux-x86_64");
  });

  test("prefers a native build, then npm, then uv", () => {
    const binary = { archive: "https://x/a.tar.gz", cmd: "./a" };
    expect(distributionFor(agent({ binary: { "darwin-aarch64": binary }, npx: { package: "a@1" } }), "darwin-aarch64")?.kind).toBe("binary");
    expect(distributionFor(agent({ binary: { "linux-x86_64": binary }, npx: { package: "a@1" } }), "darwin-aarch64")?.kind).toBe("npx");
    expect(distributionFor(agent({ uvx: { package: "a==1" } }), "darwin-aarch64")?.kind).toBe("uvx");
    expect(distributionFor(agent({ binary: { "linux-x86_64": binary } }), "darwin-aarch64")).toBeUndefined();
  });

  test("keeps only well-formed agents", () => {
    const text = JSON.stringify({ agents: [{ id: "ok", name: "Ok", version: "1", distribution: {} }, { id: "bad" }] });
    expect(parseRegistry(text).map((entry) => entry.id)).toEqual(["ok"]);
  });

  test("strips the version from a package spec", () => {
    expect(packageName("@agentclientprotocol/codex-acp@2.16.1")).toBe("@agentclientprotocol/codex-acp");
    expect(packageName("cline@3.0.77")).toBe("cline");
    expect(packageName("plain")).toBe("plain");
  });

  test("compares versions by number", () => {
    expect(compareVersions("0.118.1", "0.120.0")).toBe(-1);
    expect(compareVersions("2.16.1", "2.16.1")).toBe(0);
    expect(compareVersions("v1.10.0", "1.9.9")).toBe(1);
  });
});

describe("terminal sign-in", () => {
  test("quotes for the shell", () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
  });

  test("exports PATH and what the launch changes, nothing else", () => {
    const launch = { command: "/n", args: [], env: { PATH: "/bin", HOME: "/h", ELECTRON_RUN_AS_NODE: "1" } };
    expect(exportedEnv(launch, { PATH: "/bin", HOME: "/h" })).toEqual([
      ["PATH", "/bin"],
      ["ELECTRON_RUN_AS_NODE", "1"],
    ]);
  });

  test("runs the command with its arguments", () => {
    const script = terminalScript({ command: "/usr/bin/node", args: ["entry.js", "--cli", "auth", "login"], env: {} }, "Sign in", {});
    expect(script).toContain(`'/usr/bin/node' 'entry.js' '--cli' 'auth' 'login'`);
    expect(script.startsWith("#!/bin/sh")).toBe(true);
  });
});
