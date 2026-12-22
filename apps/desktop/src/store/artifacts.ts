/** What agents made through oren's MCP server: pages, documents, diagrams, code. */
import type { DatabaseSync } from "node:sqlite";

export const ARTIFACT_KINDS = ["html", "markdown", "code", "svg", "mermaid"] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export interface ArtifactRow {
  readonly id: string;
  /** The thread that made it. */
  readonly sessionId: string;
  /** The folder it belongs to: that thread's working directory. */
  readonly cwd: string;
  readonly title: string;
  readonly kind: ArtifactKind;
  readonly language: string | null;
  readonly content: string;
  readonly version: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface NewArtifact {
  readonly id: string;
  readonly sessionId: string;
  readonly cwd: string;
  readonly title: string;
  readonly kind: ArtifactKind;
  readonly language?: string;
  readonly content: string;
}

export interface ArtifactChange {
  readonly title?: string;
  readonly content: string;
}

interface RawArtifact {
  id: string;
  session_id: string;
  cwd: string | null;
  title: string;
  kind: string;
  language: string | null;
  content: string;
  version: number;
  created_at: number;
  updated_at: number;
}

function toRow(raw: RawArtifact): ArtifactRow {
  return {
    id: raw.id,
    sessionId: raw.session_id,
    cwd: raw.cwd ?? "",
    title: raw.title,
    kind: raw.kind as ArtifactKind,
    language: raw.language,
    content: raw.content,
    version: raw.version,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}

export class Artifacts {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  create(input: NewArtifact): ArtifactRow {
    const at = this.#now();
    this.#db
      .prepare(
        `INSERT INTO artifacts (id, session_id, cwd, title, kind, language, content, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(input.id, input.sessionId, input.cwd, input.title, input.kind, input.language ?? null, input.content, at, at);
    return this.get(input.id)!;
  }

  get(id: string): ArtifactRow | null {
    const row = this.#db.prepare("SELECT * FROM artifacts WHERE id = ?").get(id) as RawArtifact | undefined;
    return row ? toRow(row) : null;
  }

  /** A thread's artifacts, oldest first. */
  list(sessionId: string): ArtifactRow[] {
    const rows = this.#db
      .prepare("SELECT * FROM artifacts WHERE session_id = ? ORDER BY created_at")
      .all(sessionId) as unknown as RawArtifact[];
    return rows.map(toRow);
  }

  /** A folder's artifacts, whichever of its threads made them, oldest first. */
  inFolder(cwd: string): ArtifactRow[] {
    const rows = this.#db
      .prepare("SELECT * FROM artifacts WHERE cwd = ? ORDER BY created_at")
      .all(cwd) as unknown as RawArtifact[];
    return rows.map(toRow);
  }

  /** Replaces the content (and title, when given) and bumps the version. */
  update(id: string, change: ArtifactChange): ArtifactRow {
    const current = this.get(id);
    if (!current) throw new Error(`no artifact ${id}`);
    this.#db
      .prepare("UPDATE artifacts SET title = ?, content = ?, version = version + 1, updated_at = ? WHERE id = ?")
      .run(change.title ?? current.title, change.content, this.#now(), id);
    return this.get(id)!;
  }
}
