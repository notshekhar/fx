/**
 * oren's database: one SQLite file holding every thread, what was said in it,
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

  -- What agents made through oren's MCP server, shown beside their thread.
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
  // 7: a thread can work in a git worktree of its own (worktree_path, on
  // branch) instead of the project folder, and each turn leaves a checkpoint:
  // a hidden git ref with the folder as it was after that turn (turn 0 is
  // before the first). user_message_id is the prompt that started the turn —
  // what "Edit from here" cuts the conversation at.
  `
  ALTER TABLE sessions ADD COLUMN worktree_path TEXT;
  ALTER TABLE sessions ADD COLUMN branch TEXT;

  CREATE TABLE checkpoints (
    session_id            TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
    turn_count            INTEGER NOT NULL,
    ref                   TEXT NOT NULL,
    cwd                   TEXT NOT NULL,
    user_message_id       TEXT,
    files                 TEXT NOT NULL DEFAULT '[]',
    created_at            INTEGER NOT NULL,
    PRIMARY KEY (session_id, turn_count)
  ) WITHOUT ROWID;
  `,
  // 8: what keeps a thread going without the person (core/goals.ts,
  // core/turnRecovery.ts) and snoozing it out of the sidebar until a time.
  // A goal is oren's own loop: continuation turns until the agent says it is
  // met. An interrupted turn is one that never ended — cut off by a quit,
  // crash or update ('running'), or stopped by a usage limit ('limit') — and
  // is continued later; a turn that ends removes its row.
  `
  ALTER TABLE sessions ADD COLUMN snoozed_until INTEGER;
  ALTER TABLE sessions ADD COLUMN snoozed_at INTEGER;

  CREATE TABLE goals (
    session_id  TEXT PRIMARY KEY REFERENCES sessions (id) ON DELETE CASCADE,
    objective   TEXT NOT NULL,
    status      TEXT NOT NULL,
    turns       INTEGER NOT NULL DEFAULT 0,
    note        TEXT,
    updated_at  INTEGER NOT NULL
  ) WITHOUT ROWID;

  CREATE TABLE interrupted_turns (
    session_id   TEXT PRIMARY KEY REFERENCES sessions (id) ON DELETE CASCADE,
    reason       TEXT NOT NULL,
    model        TEXT NOT NULL,
    started_at   INTEGER NOT NULL,
    recoveries   INTEGER NOT NULL DEFAULT 0,
    reset_at     INTEGER,
    auto_resume  INTEGER NOT NULL DEFAULT 0,
    message      TEXT
  ) WITHOUT ROWID;
  `,
  // 9: automation (docs/oren/automation.md). A scheduled task runs a prompt on
  // a schedule or a webhook; each run and each webhook request is kept for
  // its history. A workflow is a JSON definition of stages; a run keeps a
  // copy of the definition it started with and every stage's state, so it
  // picks up where it was after a restart.
  `
  CREATE TABLE scheduled_tasks (
    id               TEXT PRIMARY KEY,
    title            TEXT NOT NULL,
    prompt           TEXT NOT NULL,
    enabled          INTEGER NOT NULL DEFAULT 1,
    -- JSON: { type: interval | fixed_time | once | webhook, … }.
    schedule         TEXT NOT NULL,
    cwd              TEXT NOT NULL,
    model            TEXT NOT NULL,
    -- new_thread | continue | fresh_session; thread_id is bound on the first run.
    thread_mode      TEXT NOT NULL,
    thread_id        TEXT,
    send_mode        TEXT NOT NULL DEFAULT 'queue',
    webhook_token    TEXT,
    webhook_secret   TEXT,
    next_run_at      INTEGER,
    last_run_at      INTEGER,
    last_run_status  TEXT NOT NULL DEFAULT 'never',
    last_run_error   TEXT,
    run_count        INTEGER NOT NULL DEFAULT 0,
    created_at       INTEGER NOT NULL,
    updated_at       INTEGER NOT NULL
  );

  CREATE TABLE scheduled_task_runs (
    id          TEXT PRIMARY KEY,
    task_id     TEXT NOT NULL REFERENCES scheduled_tasks (id) ON DELETE CASCADE,
    trigger     TEXT NOT NULL,
    thread_id   TEXT,
    status      TEXT NOT NULL,
    error       TEXT,
    started_at  INTEGER NOT NULL,
    ended_at    INTEGER
  );
  CREATE INDEX scheduled_task_runs_by_task ON scheduled_task_runs (task_id, started_at DESC);

  CREATE TABLE webhook_deliveries (
    id                  TEXT PRIMARY KEY,
    task_id             TEXT NOT NULL REFERENCES scheduled_tasks (id) ON DELETE CASCADE,
    received_at         INTEGER NOT NULL,
    method              TEXT NOT NULL,
    outcome             TEXT NOT NULL,
    signature_verified  INTEGER NOT NULL,
    headers             TEXT NOT NULL,
    body                TEXT NOT NULL,
    rendered_prompt     TEXT,
    missing             TEXT NOT NULL,
    error               TEXT
  );
  CREATE INDEX webhook_deliveries_by_task ON webhook_deliveries (task_id, received_at DESC);

  CREATE TABLE workflows (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL UNIQUE,
    definition     TEXT NOT NULL,
    webhook_token  TEXT NOT NULL,
    created_at     INTEGER NOT NULL,
    updated_at     INTEGER NOT NULL
  );

  CREATE TABLE workflow_runs (
    id           TEXT PRIMARY KEY,
    workflow_id  TEXT NOT NULL REFERENCES workflows (id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    definition   TEXT NOT NULL,
    payload      TEXT NOT NULL,
    trigger      TEXT NOT NULL,
    status       TEXT NOT NULL,
    stage_index  INTEGER NOT NULL DEFAULT 0,
    stages       TEXT NOT NULL,
    result       TEXT,
    error        TEXT,
    created_at   INTEGER NOT NULL,
    updated_at   INTEGER NOT NULL
  );
  CREATE INDEX workflow_runs_by_status ON workflow_runs (status, updated_at DESC);
  `,
  // 10: the running cost each agent session had after its last turn. A resumed
  // session carries on from it; without it the first turn after a restart was
  // charged for the whole thread again. Until now the turns' sum was that total.
  `
  ALTER TABLE agent_sessions ADD COLUMN cost_total REAL;
  UPDATE agent_sessions SET cost_total = (
    SELECT SUM(cost_usd) FROM usage
    WHERE usage.session_id = agent_sessions.session_id AND usage.agent = agent_sessions.agent
  );

  -- Context readings now name their agent, and leave plan limits to the account.
  UPDATE sessions SET context = json_remove(json_set(context, '$.agent', acp_agent), '$.limits')
  WHERE context IS NOT NULL AND acp_agent IS NOT NULL;
  -- opencode reports reasoning beside its output; it is counted in now (acp/turnReport.ts).
  UPDATE sessions SET context = json_set(context, '$.lastTurn.output',
    json_extract(context, '$.lastTurn.output') + json_extract(context, '$.lastTurn.reasoning'))
  WHERE (acp_agent = 'opencode' OR acp_agent LIKE 'opencode--%') AND json_extract(context, '$.lastTurn.reasoning') > 0;
  `,
  // 11: other machines over Tailscale (machines/). `machines` are the ones this
  // oren can work on; `paired_devices` are the ones allowed to work on this one,
  // each with a token of its own (kept only as a hash) so one can be removed.
  `
  CREATE TABLE machines (
    id        TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    host      TEXT NOT NULL,
    token     TEXT NOT NULL,
    added_at  INTEGER NOT NULL
  );
  CREATE TABLE paired_devices (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    token_hash    TEXT NOT NULL UNIQUE,
    paired_at     INTEGER NOT NULL,
    last_seen_at  INTEGER NOT NULL
  );
  `,
  // 12: the databases agents can query (databases/).
  `
  CREATE TABLE database_connections (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    type        TEXT NOT NULL,
    host        TEXT NOT NULL,
    port        INTEGER NOT NULL,
    database    TEXT NOT NULL,
    user        TEXT NOT NULL,
    password    TEXT NOT NULL,
    ssl         INTEGER NOT NULL,
    created_at  INTEGER NOT NULL
  );
  `,
  // 13: what agents may do on each database: 'read' or 'full'.
  `ALTER TABLE database_connections ADD COLUMN agent_access TEXT NOT NULL DEFAULT 'read';`,
  // 14: the API panel (apis/). A collection is a folder; only what must not be
  // in its files is here. `path`: the environment file a secret belongs to.
  `
  CREATE TABLE api_collections (
    root         TEXT PRIMARY KEY,
    environment  TEXT,
    mock         TEXT NOT NULL,
    opened_at    INTEGER NOT NULL
  );
  CREATE TABLE api_secrets (
    path   TEXT NOT NULL,
    name   TEXT NOT NULL,
    value  TEXT NOT NULL,
    PRIMARY KEY (path, name)
  );
  CREATE TABLE api_history (
    id             TEXT PRIMARY KEY,
    at             INTEGER NOT NULL,
    name           TEXT NOT NULL,
    method         TEXT NOT NULL,
    url            TEXT NOT NULL,
    status         INTEGER,
    error          TEXT,
    duration_ms    INTEGER NOT NULL,
    size           INTEGER NOT NULL,
    root           TEXT,
    request_path   TEXT,
    environment    TEXT,
    sent           TEXT NOT NULL,
    response_text  TEXT,
    content_type   TEXT NOT NULL
  );
  CREATE INDEX api_history_by_request ON api_history (request_path);
  `,
  // 15: collections belong to the projects they were opened in.
  `
  ALTER TABLE api_collections DROP COLUMN opened_at;
  CREATE TABLE api_project_collections (
    project    TEXT NOT NULL,
    root       TEXT NOT NULL REFERENCES api_collections (root) ON DELETE CASCADE,
    opened_at  INTEGER NOT NULL,
    PRIMARY KEY (project, root)
  );
  CREATE INDEX api_history_by_root ON api_history (root);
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
      `oren's database is from a newer oren (schema ${current}, this build knows ${MIGRATIONS.length}); update oren`,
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
