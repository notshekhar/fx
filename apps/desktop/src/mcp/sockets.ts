/**
 * Where oren's MCP sockets live. Each is named for its process, so a dev build
 * and the installed app can share ~/.oren without one taking the other's — and
 * one a crash or kill left behind says by its name that nobody owns it.
 */
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const SOCKET_NAME = /^mcp-(\d+)\.sock$/;

function socketDir(orenHome: string): string {
  return join(orenHome, "run");
}

export function mcpSocketPath(orenHome: string, pid: number = process.pid): string {
  return join(socketDir(orenHome), `mcp-${pid}.sock`);
}

/** Deletes the sockets whose process is gone. */
export function removeDeadSockets(orenHome: string): void {
  const dir = socketDir(orenHome);
  for (const name of namesIn(dir)) {
    const pid = SOCKET_NAME.exec(name)?.[1];
    if (pid && !isAlive(Number(pid))) rmSync(join(dir, name), { force: true });
  }
}

/** Nothing before oren's first start, when there is no folder yet. */
function namesIn(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it runs, as somebody else.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
