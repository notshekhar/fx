/** Open API collections, the secrets kept out of their files, and the requests sent. */
import type { DatabaseSync } from "node:sqlite";

import type { HistoryDetail, HistoryEntry, MockSettings, SentRequest } from "@oren/api-client";

/** Older sends are dropped past this many. */
const HISTORY_KEPT = 2_000;

export const DEFAULT_MOCK: MockSettings = {
  port: 4010, cors: true, lan: false, delayMs: 0, routeRequests: false, forwardUnmatched: false, forwardTo: "",
};

export interface HistoryQuery {
  /** Only what was sent from this project's collections. */
  readonly project: string;
  readonly search?: string;
  readonly limit: number;
}

interface RawHistory {
  id: string;
  at: number;
  name: string;
  method: string;
  url: string;
  status: number | null;
  error: string | null;
  duration_ms: number;
  size: number;
  root: string | null;
  request_path: string | null;
  environment: string | null;
}

interface RawDetail extends RawHistory {
  sent: string;
  response_text: string | null;
  content_type: string;
}

const LISTED = "id, at, name, method, url, status, error, duration_ms, size, root, request_path, environment";

function toEntry(raw: RawHistory): HistoryEntry {
  const { id, at, name, method, url, status, error, size, root, environment } = raw;
  return { id, at, name, method, url, status, error, size, root, environment, durationMs: raw.duration_ms, requestPath: raw.request_path };
}

function toDetail(raw: RawDetail): HistoryDetail {
  return { ...toEntry(raw), sent: JSON.parse(raw.sent) as SentRequest, responseText: raw.response_text, contentType: raw.content_type };
}

export class ApiCollections {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  /** The collections opened in a project, in the order they were. */
  roots(project: string): string[] {
    const rows = this.#db.prepare("SELECT root FROM api_project_collections WHERE project = ? ORDER BY opened_at, root").all(project) as { root: string }[];
    return rows.map(({ root }) => root);
  }

  add(project: string, root: string): void {
    this.#db.prepare("INSERT OR IGNORE INTO api_collections (root, mock) VALUES (?, '{}')").run(root);
    this.#db.prepare("INSERT OR IGNORE INTO api_project_collections (project, root, opened_at) VALUES (?, ?, ?)").run(project, root, this.#now());
  }

  /** Takes a collection off a project's list; answers whether another project still has it. */
  remove(project: string, root: string): boolean {
    this.#db.prepare("DELETE FROM api_project_collections WHERE project = ? AND root = ?").run(project, root);
    const kept = this.#db.prepare("SELECT 1 FROM api_project_collections WHERE root = ? LIMIT 1").get(root) !== undefined;
    if (!kept) this.#db.prepare("DELETE FROM api_collections WHERE root = ?").run(root);
    return kept;
  }

  /** Whether several projects have it open. */
  isShared(root: string): boolean {
    const { count } = this.#db.prepare("SELECT COUNT(*) AS count FROM api_project_collections WHERE root = ?").get(root) as { count: number };
    return count > 1;
  }

  environmentOf(root: string): string | null {
    const row = this.#db.prepare("SELECT environment FROM api_collections WHERE root = ?").get(root) as { environment: string | null } | undefined;
    return row?.environment ?? null;
  }

  chooseEnvironment(root: string, name: string | null): void {
    this.#db.prepare("UPDATE api_collections SET environment = ? WHERE root = ?").run(name, root);
  }

  mockOf(root: string): MockSettings {
    const row = this.#db.prepare("SELECT mock FROM api_collections WHERE root = ?").get(root) as { mock: string } | undefined;
    return { ...DEFAULT_MOCK, ...(JSON.parse(row?.mock ?? "{}") as Partial<MockSettings>) };
  }

  saveMock(root: string, settings: MockSettings): void {
    this.#db.prepare("UPDATE api_collections SET mock = ? WHERE root = ?").run(JSON.stringify(settings), root);
  }

  /** The secret values of the environment in that file. */
  secretsOf(path: string): Readonly<Record<string, string>> {
    const rows = this.#db.prepare("SELECT name, value FROM api_secrets WHERE path = ?").all(path) as { name: string; value: string }[];
    return Object.fromEntries(rows.map(({ name, value }) => [name, value]));
  }

  saveSecrets(path: string, secrets: Readonly<Record<string, string>>): void {
    this.forgetSecrets(path);
    const insert = this.#db.prepare("INSERT INTO api_secrets (path, name, value) VALUES (?, ?, ?)");
    for (const [name, value] of Object.entries(secrets)) insert.run(path, name, value);
  }

  forgetSecrets(path: string): void {
    this.#db.prepare("DELETE FROM api_secrets WHERE path = ?").run(path);
  }

  addHistory(entry: Omit<HistoryDetail, "at">): void {
    this.#db
      .prepare(
        `INSERT INTO api_history (${LISTED}, sent, response_text, content_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.id, this.#now(), entry.name, entry.method, entry.url, entry.status, entry.error, entry.durationMs, entry.size,
        entry.root, entry.requestPath, entry.environment, JSON.stringify(entry.sent), entry.responseText, entry.contentType,
      );
    this.#db.prepare("DELETE FROM api_history WHERE rowid <= (SELECT MAX(rowid) FROM api_history) - ?").run(HISTORY_KEPT);
  }

  history({ project, search = "", limit }: HistoryQuery): HistoryEntry[] {
    const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    const rows = this.#db
      .prepare(
        `SELECT ${LISTED} FROM api_history
         WHERE root IN (SELECT root FROM api_project_collections WHERE project = ?1)
           AND (name LIKE ?2 ESCAPE '\\' OR url LIKE ?2 ESCAPE '\\' OR method LIKE ?2 ESCAPE '\\' OR CAST(status AS TEXT) LIKE ?2 ESCAPE '\\')
         ORDER BY rowid DESC LIMIT ?3`,
      )
      .all(project, like, limit) as unknown as RawHistory[];
    return rows.map(toEntry);
  }

  historyEntry(id: string): HistoryDetail | null {
    const row = this.#db.prepare("SELECT * FROM api_history WHERE id = ?").get(id) as RawDetail | undefined;
    return row ? toDetail(row) : null;
  }

  /** The last time the request in that file got an answer. */
  lastAnswer(path: string): HistoryDetail | null {
    const row = this.#db.prepare("SELECT * FROM api_history WHERE request_path = ? AND status IS NOT NULL ORDER BY rowid DESC LIMIT 1").get(path);
    return row ? toDetail(row as unknown as RawDetail) : null;
  }

  removeHistory(id: string): void {
    this.#db.prepare("DELETE FROM api_history WHERE id = ?").run(id);
  }

  clearHistory(project: string): void {
    this.#db.prepare("DELETE FROM api_history WHERE root IN (SELECT root FROM api_project_collections WHERE project = ?)").run(project);
  }
}
