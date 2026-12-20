/** Running the platform tools (`xcrun`, `adb`, `emulator`) and reading what they print. */
import { execFile } from "node:child_process";

/** Long enough for `simctl boot` or `adb install` of a big app; short enough that a hung tool surfaces. */
const COMMAND_TIMEOUT_MS = 120_000;
/** A full-resolution PNG screenshot of a tablet is several MB. */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

export interface CommandOptions {
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs?: number;
}

/** Runs a command to completion; stdout as bytes. A non-zero exit throws with what it printed. */
export function runCommand(command: string, args: readonly string[], options: CommandOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { env: options.env, encoding: "buffer", maxBuffer: MAX_OUTPUT_BYTES, timeout: options.timeoutMs ?? COMMAND_TIMEOUT_MS },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const said = stderr.toString("utf8").trim() || stdout.toString("utf8").trim();
        reject(new Error(`${[command, ...args.slice(0, 3)].join(" ")} failed: ${said || error.message}`));
      },
    );
  });
}

/** Runs a command and returns its stdout as text. */
export async function runText(command: string, args: readonly string[], options: CommandOptions): Promise<string> {
  return (await runCommand(command, args, options)).toString("utf8");
}

/** The last `count` lines of `text`. */
export function lastLines(text: string, count: number): string {
  const lines = text.replace(/\n+$/, "").split("\n");
  return lines.slice(Math.max(0, lines.length - count)).join("\n");
}
