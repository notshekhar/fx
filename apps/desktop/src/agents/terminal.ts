/**
 * Runs an interactive command — an agent's terminal sign-in, such as
 * `claude auth login` — in a terminal window the person can type into.
 *
 * macOS: a `.command` script opened with Terminal. It exports only what
 * differs from a normal login shell (PATH, the agent's own variables), runs
 * the command, says how it went, and deletes itself.
 */
import { execFile } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

import type { Launch } from "./launch.js";

const run = promisify(execFile);

/** `value` as one single-quoted shell word. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** The variables a terminal needs set: PATH, and any the launch adds or changes. */
export function exportedEnv(launch: Launch, base: NodeJS.ProcessEnv = process.env): [string, string][] {
  return Object.entries(launch.env).filter(
    (entry): entry is [string, string] =>
      typeof entry[1] === "string" && /^[A-Za-z_][A-Za-z0-9_]*$/.test(entry[0]) && (entry[0] === "PATH" || base[entry[0]] !== entry[1]),
  );
}

export function terminalScript(launch: Launch, title: string, base: NodeJS.ProcessEnv = process.env): string {
  const exports = exportedEnv(launch, base).map(([key, value]) => `export ${key}=${shellQuote(value)}`);
  return [
    "#!/bin/sh",
    `printf '\\033]0;%s\\007' ${shellQuote(title)}`,
    "clear",
    ...exports,
    'cd "$HOME"',
    [launch.command, ...launch.args].map(shellQuote).join(" "),
    "code=$?",
    "echo",
    'if [ "$code" -eq 0 ]; then echo "Done. You can close this and go back to oren."; else echo "Sign-in exited with code $code."; fi',
    'rm -f "$0"',
    "",
  ].join("\n");
}

/** Writes the script a terminal runs, which removes itself after. Resolves with its path. */
export function writeTerminalScript(launch: Launch, title: string, scratchDir: string): string {
  mkdirSync(scratchDir, { recursive: true });
  const script = join(scratchDir, `sign-in-${Date.now()}.command`);
  writeFileSync(script, terminalScript(launch, title), { mode: 0o700 });
  return script;
}

export async function openInTerminal(launch: Launch, title: string, scratchDir: string): Promise<void> {
  if (process.platform !== "darwin") {
    throw new Error(`Run this in a terminal to sign in: ${[launch.command, ...launch.args].map(shellQuote).join(" ")}`);
  }
  await run("open", ["-a", "Terminal", writeTerminalScript(launch, title, scratchDir)]);
}
