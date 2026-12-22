/**
 * Threads: one conversation with one agent in one folder.
 *
 * What was said lives in `messages.ts`; this is the row the sidebar lists and
 * the bookkeeping a session needs to resume (the agent's own id, the last
 * event seq, the todo list).
 */
import type { DatabaseSync } from "node:sqlite";

export interface SessionRow {
  readonly id: string;
  readonly cwd: string;
  readonly provider: string;
  readonly model: string;
  readonly lastProvider: string | null;
  readonly lastModel: string | null;
  readonly name: string | null;
  readonly firstUserMessage: string | null;
  readonly acpSession: string | null;
  readonly acpAgent: string | null;
  readonly parentId: string | null;
  /** How a child thread came to be; null for a top-level thread (and /btw). */
  readonly kind: ThreadKind | null;
  /** The message a branch was cut after. */
  readonly branchedFrom: string | null;
  readonly seq: number;
  readonly todos: unknown[];
  /** The thread's saved picks (core/choices.ts), as stored. */
  readonly choices: unknown;
  /** The context window's last reading, as stored. */
  readonly context: unknown;
  readonly archivedAt: number | null;
  /** When it was pinned to the top of the sidebar; null when it isn't. */
  readonly pinnedAt: number | null;
  /** The git worktree the thread works in instead of `cwd`; null for the project folder. */
  readonly worktreePath: string | null;
  /** The branch its worktree has checked out. */
  readonly branch: string | null;
  /** Hidden from the sidebar's active list until then; null when not snoozed. */
  readonly snoozedUntil: number | null;
  readonly snoozedAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/**
 * A child thread: started by an agent through oren's tools, branched by the
 * person, or one of the agent's own subagents (read-only; its agent runs it).
 */
export type ThreadKind = "subthread" | "branch" | "subagent";

const THREAD_KINDS: ReadonlySet<string> = new Set<ThreadKind>(["subthread", "branch", "subagent"]);

export interface NewSession {
  readonly id: string;
  readonly cwd: string;
  readonly provider: string;
  readonly model: string;
  readonly parentId?: string;
  readonly kind?: ThreadKind;
  readonly branchedFrom?: string;
  readonly name?: string;
  /** A thread that works in a worktree: a branch or subthread of one stays in it. */
  readonly worktreePath?: string | null;
  readonly branch?: string | null;
}

export interface SessionQuery {
  /** false (default): active only; true: archived only; "all": both. */
  readonly archived?: boolean | "all";
  readonly cwd?: string;
  readonly ids?: readonly string[];
  readonly limit?: number;
}

export interface ProjectRow {
  readonly cwd: string;
  readonly count: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

interface RawSession {
  id: string;
  cwd: string;
  provider: string;
  model: string;
  last_provider: string | null;
  last_model: string | null;
  name: string | null;
  first_user_message: string | null;
  acp_session: string | null;
  acp_agent: string | null;
  parent_id: string | null;
  kind: string | null;
  branched_from: string | null;
  seq: number;
  todos: string | null;
  choices: string | null;
  context: string | null;
  archived_at: number | null;
  pinned_at: number | null;
  worktree_path: string | null;
  branch: string | null;
  snoozed_until: number | null;
  snoozed_at: number | null;
  created_at: number;
  updated_at: number;
}

function toSession(row: RawSession): SessionRow {
  return {
    id: row.id,
    cwd: row.cwd,
    provider: row.provider,
    model: row.model,
    lastProvider: row.last_provider,
    lastModel: row.last_model,
    name: row.name,
    firstUserMessage: row.first_user_message,
    acpSession: row.acp_session,
    acpAgent: row.acp_agent,
    parentId: row.parent_id,
    kind: row.kind !== null && THREAD_KINDS.has(row.kind) ? (row.kind as ThreadKind) : null,
    branchedFrom: row.branched_from,
    seq: row.seq,
    todos: row.todos ? (JSON.parse(row.todos) as unknown[]) : [],
    choices: row.choices ? (JSON.parse(row.choices) as unknown) : null,
    context: row.context ? (JSON.parse(row.context) as unknown) : null,
    archivedAt: row.archived_at,
    pinnedAt: row.pinned_at,
    worktreePath: row.worktree_path,
    branch: row.branch,
    snoozedUntil: row.snoozed_until,
    snoozedAt: row.snoozed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** The WHERE clause and its values for a list query. */
function whereOf(query: SessionQuery): { sql: string; values: (string | number)[] } {
  const clauses: string[] = [];
  const values: (string | number)[] = [];
  const archived = query.archived ?? false;
  if (archived !== "all") clauses.push(archived ? "archived_at IS NOT NULL" : "archived_at IS NULL");
  if (query.cwd !== undefined) {
    clauses.push("cwd = ?");
    values.push(query.cwd);
  }
  if (query.ids !== undefined) {
    clauses.push(`id IN (${query.ids.map(() => "?").join(", ") || "NULL"})`);
    values.push(...query.ids);
  }
  return { sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", values };
}

export class Sessions {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  create(input: NewSession): SessionRow {
    const at = this.#now();
    this.#db
      .prepare(
        `INSERT INTO sessions (id, cwd, provider, model, parent_id, kind, branched_from, name, worktree_path, branch, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.id,
        input.cwd,
        input.provider,
        input.model,
        input.parentId ?? null,
        input.kind ?? null,
        input.branchedFrom ?? null,
        input.name ?? null,
        input.worktreePath ?? null,
        input.branch ?? null,
        at,
        at,
      );
    return this.get(input.id)!;
  }

  get(id: string): SessionRow | null {
    const row = this.#db.prepare("SELECT * FROM sessions WHERE id = ?").get(id) as RawSession | undefined;
    return row ? toSession(row) : null;
  }

  /** Newest first. */
  list(query: SessionQuery = {}): SessionRow[] {
    const { sql, values } = whereOf(query);
    const limit = query.limit ?? -1;
    const rows = this.#db
      .prepare(`SELECT * FROM sessions ${sql} ORDER BY updated_at DESC LIMIT ?`)
      .all(...values, limit) as unknown as RawSession[];
    return rows.map(toSession);
  }

  /** Active pinned threads, newest pin first; only `cwd`'s when given. */
  pinned(cwd?: string): SessionRow[] {
    const rows = (
      cwd === undefined
        ? this.#db.prepare("SELECT * FROM sessions WHERE pinned_at IS NOT NULL AND archived_at IS NULL ORDER BY pinned_at DESC").all()
        : this.#db
            .prepare("SELECT * FROM sessions WHERE pinned_at IS NOT NULL AND archived_at IS NULL AND cwd = ? ORDER BY pinned_at DESC")
            .all(cwd)
    ) as unknown as RawSession[];
    return rows.map(toSession);
  }

  /** A thread's children, oldest first. */
  children(parentId: string): SessionRow[] {
    const rows = this.#db
      .prepare("SELECT * FROM sessions WHERE parent_id = ? ORDER BY created_at")
      .all(parentId) as unknown as RawSession[];
    return rows.map(toSession);
  }

  /** Every folder with an active session, most recent first. */
  projects(): ProjectRow[] {
    return this.#db
      .prepare(
        `SELECT cwd, COUNT(*) AS count, MIN(created_at) AS createdAt, MAX(updated_at) AS updatedAt
         FROM sessions WHERE archived_at IS NULL GROUP BY cwd ORDER BY updatedAt DESC`,
      )
      .all() as unknown as ProjectRow[];
  }

  rename(id: string, name: string): void {
    this.#db.prepare("UPDATE sessions SET name = ? WHERE id = ?").run(name, id);
  }

  setArchived(id: string, archived: boolean): void {
    this.#db.prepare("UPDATE sessions SET archived_at = ? WHERE id = ?").run(archived ? this.#now() : null, id);
  }

  setPinned(id: string, pinned: boolean): void {
    this.#db.prepare("UPDATE sessions SET pinned_at = ? WHERE id = ?").run(pinned ? this.#now() : null, id);
  }

  /** The worktree the thread works in from now on; null puts it back in the project folder. */
  setWorktree(id: string, worktreePath: string | null, branch: string | null): void {
    this.#db.prepare("UPDATE sessions SET worktree_path = ?, branch = ? WHERE id = ?").run(worktreePath, branch, id);
  }

  /** Forgets the agent's session: the next turn opens a new one and is told the thread. */
  clearAcpSession(id: string): void {
    this.#db.prepare("UPDATE sessions SET acp_agent = NULL, acp_session = NULL WHERE id = ?").run(id);
  }

  /** Snoozes the thread until `until` (epoch ms), or wakes it with null. */
  setSnoozed(id: string, until: number | null): void {
    this.#db
      .prepare("UPDATE sessions SET snoozed_until = ?, snoozed_at = ? WHERE id = ?")
      .run(until, until === null ? null : this.#now(), id);
  }

  setAcpSession(id: string, agent: string, acpSession: string): void {
    this.#db.prepare("UPDATE sessions SET acp_agent = ?, acp_session = ? WHERE id = ?").run(agent, acpSession, id);
  }

  /** A turn ran on this agent and model: it is the one the thread shows now. */
  /** The threads that run these agent sessions, keyed by agent session id. */
  byAgentSessions(acpSessionIds: readonly string[]): Map<string, string> {
    const found = new Map<string, string>();
    if (acpSessionIds.length === 0) return found;
    const marks = acpSessionIds.map(() => "?").join(", ");
    const rows = this.#db
      .prepare(`SELECT id, acp_session FROM sessions WHERE acp_session IN (${marks})`)
      .all(...acpSessionIds) as { id: string; acp_session: string }[];
    for (const row of rows) found.set(row.acp_session, row.id);
    return found;
  }

  setLastModel(id: string, provider: string, model: string): void {
    this.#db
      .prepare("UPDATE sessions SET last_provider = ?, last_model = ?, updated_at = ? WHERE id = ?")
      .run(provider, model, this.#now(), id);
  }

  /** Kept only the first time: it titles the thread until it is named. */
  noteFirstUserMessage(id: string, text: string): void {
    this.#db
      .prepare("UPDATE sessions SET first_user_message = ? WHERE id = ? AND first_user_message IS NULL")
      .run(text, id);
  }

  setSeq(id: string, seq: number): void {
    this.#db.prepare("UPDATE sessions SET seq = ? WHERE id = ?").run(seq, id);
  }

  setTodos(id: string, todos: readonly unknown[]): void {
    this.#db.prepare("UPDATE sessions SET todos = ? WHERE id = ?").run(JSON.stringify(todos), id);
  }

  setChoices(id: string, choices: unknown): void {
    this.#db.prepare("UPDATE sessions SET choices = ? WHERE id = ?").run(JSON.stringify(choices), id);
  }

  setContext(id: string, context: unknown | null): void {
    this.#db.prepare("UPDATE sessions SET context = ? WHERE id = ?").run(context === null ? null : JSON.stringify(context), id);
  }

  touch(id: string): void {
    this.#db.prepare("UPDATE sessions SET updated_at = ? WHERE id = ?").run(this.#now(), id);
  }

  delete(id: string): void {
    this.#db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
  }
}
