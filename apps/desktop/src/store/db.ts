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
  `
  -- A child thread is a 'subthread' (an agent started it) or a 'branch' (the
  -- person branched from a message, kept in branched_from). A branch's first
  -- prompt carries the conversation it was cut from, kept in seed until then.
  ALTER TABLE sessions ADD COLUMN kind TEXT;
  ALTER TABLE sessions ADD COLUMN branched_from TEXT;
  ALTER TABLE sessions ADD COLUMN seed TEXT;
  CREATE INDEX sessions_by_parent ON sessions (parent_id);
  -- Pinned threads stay at the top of the sidebar, newest pin first.
  ALTER TABLE sessions ADD COLUMN pinned_at INTEGER;

  -- MCP servers the person added in Settings; every agent gets the enabled
  -- ones. config is the transport's JSON (command/args/env or url/headers).
  CREATE TABLE mcp_servers (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    transport   TEXT NOT NULL,
    config      TEXT NOT NULL,
    enabled     INTEGER NOT NULL DEFAULT 1,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
  );

  -- What agents made through fx's MCP server, shown beside their thread.
  CREATE TABLE artifacts (
    id          TEXT PRIMARY KEY,
    session_id  TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    title       TEXT NOT NULL,
    kind        TEXT NOT NULL,
    language    TEXT,
    content     TEXT NOT NULL,
    version     INTEGER NOT NULL DEFAULT 1,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
  );
  CREATE INDEX artifacts_by_session ON artifacts (session_id, created_at);
  `,
  // 4: an artifact belongs to its folder, not only the thread that made it —
  // every thread working there lists, reads and updates it, and the panel
  // shows a folder's artifacts.
  `
  ALTER TABLE artifacts ADD COLUMN cwd TEXT;
  UPDATE artifacts SET cwd = (SELECT cwd FROM sessions WHERE sessions.id = artifacts.session_id);
  CREATE INDEX artifacts_by_cwd ON artifacts (cwd, created_at);
  `,
  // 5: Usage reads running totals instead of adding up every turn ever run
  // (the user's rule from loop: stats read kept rollups, never raw scans).
  // A trigger folds each turn into its local day, agent and model as it is
  // written — a few thousand rows a year however many turns there are
  // (measured: 1M turns → 525k rows when sliced by quarter hour, ~5k by
  // day). Only inserts fold in: deleting a thread removes its turns
  // (cascade) but not what they cost, which was spent. A thread's own total
  // stays a read of its turns, now indexed.
  `
  CREATE INDEX usage_by_session ON usage (session_id);

  CREATE TABLE usage_daily (
    day            TEXT NOT NULL,
    agent          TEXT NOT NULL,
    model          TEXT NOT NULL,
    turns          INTEGER NOT NULL,
    input_tokens   INTEGER NOT NULL,
    output_tokens  INTEGER NOT NULL,
    cached_tokens  INTEGER NOT NULL,
    cost_usd       REAL,
    PRIMARY KEY (day, agent, model)
  ) WITHOUT ROWID;

  CREATE TRIGGER usage_daily_insert AFTER INSERT ON usage BEGIN
    INSERT INTO usage_daily (day, agent, model, turns, input_tokens, output_tokens, cached_tokens, cost_usd)
    VALUES (date(NEW.at / 1000, 'unixepoch', 'localtime'), NEW.agent, COALESCE(NEW.model, ''), 1,
            NEW.input_tokens, NEW.output_tokens, NEW.cached_tokens, NEW.cost_usd)
    ON CONFLICT (day, agent, model) DO UPDATE SET
      turns = turns + 1,
      input_tokens = input_tokens + excluded.input_tokens,
      output_tokens = output_tokens + excluded.output_tokens,
      cached_tokens = cached_tokens + excluded.cached_tokens,
      cost_usd = CASE WHEN excluded.cost_usd IS NULL THEN cost_usd ELSE COALESCE(cost_usd, 0) + excluded.cost_usd END;
  END;

  INSERT INTO usage_daily (day, agent, model, turns, input_tokens, output_tokens, cached_tokens, cost_usd)
  SELECT date(at / 1000, 'unixepoch', 'localtime'), agent, COALESCE(model, ''), COUNT(*),
         SUM(input_tokens), SUM(output_tokens), SUM(cached_tokens), SUM(cost_usd)
  FROM usage GROUP BY 1, 2, 3;
  `,
  // 6: a thread keeps a session per agent it has run on, not one slot: a
  // switch back to an agent resumes the session it had (t3code's provider
  // threads). seen_id is the last message that session saw, so it is told
  // only what other agents said since (core/handoff.ts). The thread's
  // current agent saw everything up to now.
  `
  CREATE TABLE agent_sessions (
    session_id   TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    agent        TEXT NOT NULL,
    acp_session  TEXT NOT NULL,
    seen_id      TEXT,
    PRIMARY KEY (session_id, agent)
  ) WITHOUT ROWID;

  INSERT INTO agent_sessions (session_id, agent, acp_session, seen_id)
  SELECT id, acp_agent, acp_session,
         (SELECT messages.id FROM messages WHERE messages.session_id = sessions.id ORDER BY ord DESC LIMIT 1)
  FROM sessions WHERE acp_agent IS NOT NULL AND acp_session IS NOT NULL;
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
