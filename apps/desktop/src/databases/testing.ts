/** A throwaway Postgres for the tests: its own data folder and port, stopped and deleted after. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import type { DatabaseConfig } from "./types.js";

/** Where Debian and Ubuntu (CI) keep the server programs, off the PATH. */
const DEBIAN_ROOT = "/usr/lib/postgresql";

/** The folder with `initdb` and `pg_ctl`, or undefined on a computer without a Postgres server. */
export function postgresPrograms(): string | undefined {
  const debian = existsSync(DEBIAN_ROOT) ? readdirSync(DEBIAN_ROOT).map((version) => join(DEBIAN_ROOT, version, "bin")) : [];
  return [...(process.env["PATH"] ?? "").split(delimiter), ...debian].find(
    (dir) => existsSync(join(dir, "initdb")) && existsSync(join(dir, "pg_ctl")),
  );
}

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function run(program: string, args: readonly string[]): void {
  // `ignore`: the server keeps its parent's pipes open, which would hang the wait.
  const { status, error } = spawnSync(program, args, { stdio: "ignore", env: { ...process.env, LC_ALL: "C" } });
  if (status !== 0) throw error ?? new Error(`${program} ended with ${status}`);
}

export interface TestPostgres {
  readonly config: DatabaseConfig;
  stop(): void;
}

export async function startPostgres(programs: string): Promise<TestPostgres> {
  const dir = mkdtempSync(join(tmpdir(), "oren-pg-"));
  const data = join(dir, "data");
  const port = await freePort();
  run(join(programs, "initdb"), ["-D", data, "-U", "oren", "--auth=trust", "--no-sync"]);
  run(join(programs, "pg_ctl"), ["-D", data, "-w", "-l", join(dir, "log"), "-o", `-p ${port} -h 127.0.0.1 -k ''`, "start"]);
  return {
    config: { type: "postgres", host: "127.0.0.1", port, database: "postgres", user: "oren", password: "", ssl: false },
    stop: () => {
      run(join(programs, "pg_ctl"), ["-D", data, "-m", "immediate", "stop"]);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
