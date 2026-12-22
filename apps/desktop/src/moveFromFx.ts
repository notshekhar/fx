/**
 * oren was called fx until 0.9.0. The first start under the new name brings
 * what fx kept along: `~/.fx` becomes `~/.oren`, its databases name the new
 * paths and tools, and the window's own storage moves over.
 *
 * Every step looks at what is there rather than at a "done" flag, so a start
 * that was cut short picks up where it stopped.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const OLD_DATABASE = "fx.db";
const NEW_DATABASE = "oren.db";

/** How stored tool calls name fx's own MCP tools, and what they are called now. */
const TOOL_NAMES: readonly (readonly [from: string, to: string])[] = [
  ['"tool-fx__', '"tool-oren__'],
  ['"toolName":"fx__', '"toolName":"oren__'],
];

export class FxStillOpenError extends Error {
  constructor() {
    super("fx is still open. Quit fx, then open oren again: oren takes over its chats and settings.");
  }
}

export interface HomeMove {
  readonly from: string;
  readonly to: string;
  /** Whether a running program has this file open. */
  readonly isOpen?: (path: string) => boolean;
}

/** `~/.fx` becomes `~/.oren`, unless oren already has a home of its own. */
export function moveHome({ from, to, isOpen = openElsewhere }: HomeMove): void {
  if (!existsSync(to) && existsSync(join(from, OLD_DATABASE))) {
    // A running fx would keep writing beside us, and recreate the folder.
    if (isOpen(join(from, OLD_DATABASE))) throw new FxStillOpenError();
    renameSync(from, to);
  }
  const database = join(to, OLD_DATABASE);
  if (!existsSync(database) || existsSync(join(to, NEW_DATABASE))) return;
  for (const copies of databasesIn(join(to, "machines"))) renameInDatabase(copies, from, to);
  renameInDatabase(database, from, to);
  // Last: while the file has its old name, the steps above run again.
  renameSync(database, join(to, NEW_DATABASE));
}

function databasesIn(folder: string): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".db"))
    .map((name) => join(folder, name));
}

/** Rewrites paths into the old home, and the old tool names, wherever a table holds text. */
function renameInDatabase(path: string, from: string, to: string): void {
  const db = new DatabaseSync(path);
  try {
    db.exec("BEGIN");
    for (const { table, column } of textColumns(db)) {
      replaceIn(db, table, column, `${from}/`, `${to}/`);
    }
    for (const [old, current] of TOOL_NAMES) replaceIn(db, "messages", "body", old, current);
    db.exec("COMMIT");
    // The write-ahead log goes by the database's name, which is about to change.
    db.exec("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;");
  } finally {
    db.close();
  }
}

function textColumns(db: DatabaseSync): { table: string; column: string }[] {
  return db
    .prepare(
      `SELECT t.name AS "table", c.name AS "column"
       FROM sqlite_schema t JOIN pragma_table_info(t.name) c
       WHERE t.type = 'table' AND t.name NOT LIKE 'sqlite_%' AND c.type = 'TEXT'`,
    )
    .all() as { table: string; column: string }[];
}

function replaceIn(db: DatabaseSync, table: string, column: string, from: string, to: string): void {
  db.prepare(`UPDATE "${table}" SET "${column}" = replace("${column}", ?, ?) WHERE instr("${column}", ?) > 0`).run(from, to, from);
}

/** `lsof` lists who has a file open; without it, or with nobody, it fails. */
function openElsewhere(path: string): boolean {
  try {
    return execFileSync("lsof", ["-t", "--", path], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, PATH: `${process.env["PATH"] ?? ""}:/usr/sbin:/usr/bin` },
    }).trim() !== "";
  } catch {
    return false;
  }
}

/** Chromium's claim on a profile, which belongs to the process that made it. */
const PROFILE_LOCK = /^Singleton/;

/**
 * The window's profile: open panels, drafts, the preview browser's sites.
 * Entry by entry, since Electron may already have made the new folder.
 */
export function moveProfile(from: string, to: string): void {
  if (!existsSync(from) || existsSync(join(to, "Local Storage"))) return;
  mkdirSync(to, { recursive: true });
  // "Local Storage" goes last: it is what says the profile has moved.
  const entries = readdirSync(from).filter((name) => !PROFILE_LOCK.test(name));
  for (const name of entries.sort((a, b) => Number(a === "Local Storage") - Number(b === "Local Storage"))) {
    if (!existsSync(join(to, name))) renameSync(join(from, name), join(to, name));
  }
  rmSync(from, { recursive: true, force: true });
}
