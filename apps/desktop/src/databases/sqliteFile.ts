/** The file behind a SQLite connection: where it is, and starting a new one. */
import { mkdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, normalize, relative } from "node:path";

/** The path as it is saved: whole, with `~` written out. */
export function sqlitePath(typed: string): string {
  const path = typed.trim().replace(/^~(?=[/\\]|$)/, homedir());
  if (!isAbsolute(path)) throw new Error("The path of a SQLite file starts at / or ~.");
  return normalize(path);
}

export function isMissing(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false }) === undefined;
}

export function existingSqliteFile(path: string): void {
  const found = statSync(path, { throwIfNoEntry: false });
  if (!found) throw new Error(`There is no file at ${path}.`);
  if (!found.isFile()) throw new Error(`${path} is not a file.`);
}

/** An empty file is an empty SQLite database. One that is there already is left as it is. */
export function createSqliteFile(path: string): void {
  if (!isMissing(path)) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "", { flag: "wx" });
}

/** The path with its links followed, as far as it exists. */
function realPath(path: string): string {
  if (!isMissing(path)) return realpathSync.native(path);
  const parent = dirname(path);
  return parent === path ? path : join(realPath(parent), basename(path));
}

export function isInside(path: string, folder: string): boolean {
  const from = relative(realPath(folder), realPath(path));
  return from === "" || (!from.startsWith("..") && !isAbsolute(from));
}
