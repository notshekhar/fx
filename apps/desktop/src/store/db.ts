/**
 * fx's database: one SQLite file holding every thread, what was said in it,
 * the settings and what each turn cost.
 *
 * `node:sqlite`, not `bun:sqlite`: the app runs under Electron's Node. Bun
 * implements the same module, which is what lets the tests run under
 * `bun test` against the real thing rather than a fake.
 *
 * Migrations are numbered and append-only; `user_version` records the last
 * one applied, so an older database is brought forward on open and a newer
 * one is refused rather than misread.
 */
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE sessions (
    id                  TEXT PRIMARY KEY,
    cwd                 TEXT NOT NULL,
    -- The agent and model the session was created with, then the last ones
    -- a turn ran on: the picker can switch agents between turns.
    provider            TEXT NOT NULL,
    model               TEXT NOT NULL,
    last_provider       TEXT,
    last_model          TEXT,
    name                TEXT,
    first_user_message  TEXT,
    -- The agent's own id for this session, so a restart can resume it, and
    -- which agent it belongs to: switching agents starts a new one.
    acp_session         TEXT,
    acp_agent           TEXT,
    -- A /btw side thread points at the thread it was asked from.
    parent_id           TEXT,
    -- Last session.event seq sent; kept so seqs never repeat across restarts.
    seq                 INTEGER NOT NULL DEFAULT 0,
    todos               TEXT,
    archived_at         INTEGER,
    created_at          INTEGER NOT NULL,
    updated_at          INTEGER NOT NULL
  );
  CREATE INDEX sessions_by_cwd ON sessions (cwd, updated_at DESC);

  -- The thread as loop's transcript: one row per message (a user prompt, or
  -- a whole assistant turn), stored with the transcript format it was
  -- written in so the renderer draws each turn with the renderer that
  -- understands it.
  CREATE TABLE messages (
    session_id  TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    id          TEXT NOT NULL,
    ord         INTEGER NOT NULL,
    role        TEXT NOT NULL,
    format      INTEGER NOT NULL,
    body        TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL,
    PRIMARY KEY (session_id, id)
  );
  CREATE INDEX messages_in_order ON messages (session_id, ord);

  CREATE TABLE settings (
    key    TEXT PRIMARY KEY,
    value  TEXT NOT NULL
  );

  -- One row per finished turn, for cost tracking per agent and model.
  CREATE TABLE usage (
    session_id     TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    agent          TEXT NOT NULL,
    model          TEXT,
    input_tokens   INTEGER NOT NULL DEFAULT 0,
    output_tokens  INTEGER NOT NULL DEFAULT 0,
    cached_tokens  INTEGER NOT NULL DEFAULT 0,
    cost_usd       REAL,
    at             INTEGER NOT NULL
  );
  CREATE INDEX usage_by_agent ON usage (agent, at);
  `,
  `
  -- What the person picked for the thread — model plus effort, agent mode and
  -- fast mode, as JSON — saved as the picks change, not only when a turn runs.
  ALTER TABLE sessions ADD COLUMN choices TEXT;
  -- The context window's last reading ({ used, size }), so the composer's
  -- ring shows it again after a restart.
  ALTER TABLE sessions ADD COLUMN context TEXT;
  `,
];

export function openDatabase(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync): void {
  const row = db.prepare("PRAGMA user_version").get() as { user_version: number };
  const current = row.user_version;
  if (current > MIGRATIONS.length) {
    throw new Error(
      `fx's database is from a newer fx (schema ${current}, this build knows ${MIGRATIONS.length}); update fx`,
    );
  }
  for (let version = current; version < MIGRATIONS.length; version++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[version]!);
      db.exec(`PRAGMA user_version = ${version + 1}`);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
}
