/**
 * The first of two read-only guards: refuses what is plainly not a read,
 * with a reason the agent can act on.
 *
 * The other is the database's own: every query runs READ ONLY (postgres.ts,
 * mysql.ts; SQLite's file is opened so, sqliteSession.ts), over a protocol that takes a single statement, so a write this
 * misses is refused there. What READ ONLY does let through is refused here:
 * writing files on the server, reading them, and COPY to a program.
 */
import type { DatabaseType } from "./types.js";

const READS = new Set(["select", "with", "explain", "show", "describe", "desc", "values", "table"]);
const SQLITE_READS = new Set(["select", "with", "explain", "values", "pragma"]);

const READ_ONLY = "Agents can only read this connection; the person can change that in Settings → Databases.";

/** Server-side file access, which a read-only transaction allows a privileged user. */
const FILE_FUNCTIONS = /\b(?:pg_read_file|pg_read_binary_file|pg_ls_dir|lo_import|lo_export|load_file)\s*\(/i;

const POSTGRES_OPAQUE = [
  String.raw`\/\*[\s\S]*?\*\/`,
  String.raw`--[^\n]*`,
  // Only an E'…' string has backslash escapes.
  String.raw`\b[eE]'(?:[^'\\]|\\.|'')*'`,
  String.raw`'(?:[^']|'')*'`,
  String.raw`\$(\w*)\$[\s\S]*?\$\1\$`,
  String.raw`"(?:[^"]|"")*"`,
];
const MYSQL_OPAQUE = [
  String.raw`\/\*[\s\S]*?\*\/`,
  // `--` starts a comment only before a space: `1--1` is arithmetic.
  String.raw`--(?=\s|$)[^\n]*`,
  String.raw`#[^\n]*`,
  String.raw`'(?:[^'\\]|\\[\s\S]|'')*'`,
  String.raw`"(?:[^"\\]|\\[\s\S]|"")*"`,
  "`(?:[^`]|``)*`",
];

const SQLITE_OPAQUE = [String.raw`\/\*[\s\S]*?(?:\*\/|$)`, String.raw`--[^\n]*`, String.raw`'(?:[^']|'')*'`, String.raw`"(?:[^"]|"")*"`, "`(?:[^`]|``)*`", String.raw`\[[^\]]*\]`];

const OPAQUE: Readonly<Record<DatabaseType, RegExp>> = {
  postgres: new RegExp(POSTGRES_OPAQUE.join("|"), "g"),
  redshift: new RegExp(POSTGRES_OPAQUE.join("|"), "g"),
  mysql: new RegExp(MYSQL_OPAQUE.join("|"), "g"),
  sqlite: new RegExp(SQLITE_OPAQUE.join("|"), "g"),
};

/** The query without comments and quoted text; a quoted name is replaced by what `named` makes of it. */
function codeOf(type: DatabaseType, query: string, named: (name: string) => string): string {
  return query.replace(OPAQUE[type], (token) => (type !== "mysql" && token.startsWith('"') ? named(token.slice(1, -1)) : " ")).trim();
}

/** Throws unless `query` reads as one read-only statement. */
export function assertReadOnly(type: DatabaseType, query: string): void {
  // MySQL and MariaDB run what is inside these "comments".
  if (type === "mysql" && /\/\*M?!/i.test(query)) throw new Error("Executable comments (/*! … */) are not allowed.");
  const code = codeOf(type, query, () => " ");
  if (code === "") throw new Error("The query is empty.");
  if (code.replace(/[;\s]+$/, "").includes(";")) throw new Error("Send one statement at a time.");
  const verb = /^[(\s]*([a-z]+)/i.exec(code)?.[1]?.toLowerCase();
  const reads = type === "sqlite" ? SQLITE_READS : READS;
  if (!verb || !reads.has(verb)) {
    throw new Error(`${READ_ONLY} A query starts with ${[...reads].map((read) => read.toUpperCase()).join(", ")}.`);
  }
  // SELECT … INTO makes a table, or in MySQL a file on the server.
  if (/\binto\b/i.test(code)) throw new Error(`${READ_ONLY} INTO is not allowed.`);
  // Postgres calls a function by its quoted name too: "pg_read_file"(…).
  if (FILE_FUNCTIONS.test(codeOf(type, query, (name) => name.replace(/\W/g, " ")))) throw new Error("Reading or writing the database server's files is not allowed.");
}
