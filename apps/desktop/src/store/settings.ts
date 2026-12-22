/** oren's settings: JSON values by key, so a new setting needs no migration. */
import type { DatabaseSync } from "node:sqlite";

export class Settings {
  readonly #db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  get<T>(key: string): T | undefined {
    const row = this.#db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
      | { value: string }
      | undefined;
    return row ? (JSON.parse(row.value) as T) : undefined;
  }

  all(): Record<string, unknown> {
    const rows = this.#db.prepare("SELECT key, value FROM settings").all() as unknown as {
      key: string;
      value: string;
    }[];
    return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value) as unknown]));
  }

  /** `undefined` removes the key, so it falls back to its default. */
  set(key: string, value: unknown): void {
    if (value === undefined) {
      this.#db.prepare("DELETE FROM settings WHERE key = ?").run(key);
      return;
    }
    this.#db
      .prepare(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      )
      .run(key, JSON.stringify(value));
  }
}
