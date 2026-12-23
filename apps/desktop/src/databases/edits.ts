/** Changes made in a table's grid, as parameterised statements in one transaction. */
import type { DatabaseSession } from "./session.js";
import type { DatabaseType } from "./types.js";

type Values = Readonly<Record<string, string | null>>;

export type RowEdit =
  /** `key`: the row's primary key as it was read. */
  | { readonly kind: "update"; readonly key: Values; readonly values: Values }
  | { readonly kind: "insert"; readonly values: Values }
  | { readonly kind: "delete"; readonly key: Values };

export interface EditTarget {
  readonly schema: string;
  readonly table: string;
  /** Columns of bytes in MySQL and SQLite, whose cells are `0x…` rather than text. */
  readonly binary: readonly string[];
}

type WriteValue = (value: string | null, binary: boolean) => string;

interface EditStatement {
  readonly text: string;
  readonly params: readonly (string | null)[];
}

export function quoteName(type: DatabaseType, name: string): string {
  return type === "mysql" ? `\`${name.replaceAll("`", "``")}\`` : `"${name.replaceAll('"', '""')}"`;
}

class StatementBuilder {
  readonly #type: DatabaseType;
  /** How a value is written: a placeholder to run, the value itself to show. */
  readonly #write: WriteValue;
  readonly #target: EditTarget;

  constructor(type: DatabaseType, target: EditTarget, write: WriteValue) {
    this.#type = type;
    this.#target = target;
    this.#write = write;
  }

  build(edit: RowEdit): string {
    const target = `${this.#name(this.#target.schema)}.${this.#name(this.#target.table)}`;
    if (edit.kind === "delete") return `DELETE FROM ${target} WHERE ${this.#where(edit.key)}`;
    if (edit.kind === "update") return `UPDATE ${target} SET ${this.#pairs(edit.values, ", ")} WHERE ${this.#where(edit.key)}`;
    const columns = Object.keys(edit.values);
    if (columns.length === 0) return `INSERT INTO ${target} ${this.#type === "mysql" ? "() VALUES ()" : "DEFAULT VALUES"}`;
    const values = columns.map((name) => this.#value(name, edit.values[name]!));
    return `INSERT INTO ${target} (${columns.map((name) => this.#name(name)).join(", ")}) VALUES (${values.join(", ")})`;
  }

  #where(key: Values): string {
    if (Object.keys(key).length === 0) throw new Error("A row without a primary key can't be changed here.");
    return this.#pairs(key, " AND ");
  }

  #pairs(values: Values, separator: string): string {
    return Object.entries(values)
      .map(([name, value]) => `${this.#name(name)} = ${this.#value(name, value)}`)
      .join(separator);
  }

  #value(column: string, value: string | null): string {
    return this.#write(value, this.#target.binary.includes(column));
  }

  #name(name: string): string {
    return quoteName(this.#type, name);
  }
}

function editStatement(type: DatabaseType, target: EditTarget, edit: RowEdit): EditStatement {
  const params: (string | null)[] = [];
  const placeholder: WriteValue = (value, binary) => {
    params.push(binary && value ? value.replace(/^0x/i, "") : value);
    if (type !== "mysql" && type !== "sqlite") return `$${params.length}`;
    return binary ? "UNHEX(?)" : "?";
  };
  return { text: new StatementBuilder(type, target, placeholder).build(edit), params };
}

/** The statement with its values written in, for the person to read. */
export function describeEdit(type: DatabaseType, target: EditTarget, edit: RowEdit): string {
  const literal: WriteValue = (value, binary) => {
    if (value === null) return "NULL";
    if (binary) return type === "sqlite" ? `x'${value.replace(/^0x/i, "")}'` : value;
    const quoted = `'${value.replaceAll("'", "''")}'`;
    return type === "mysql" ? quoted.replaceAll("\\", "\\\\") : quoted;
  };
  return `${new StatementBuilder(type, target, literal).build(edit)};`;
}

/** Applies every edit or none. Each must reach exactly the row it was made on. */
export async function applyEdits(session: DatabaseSession, type: DatabaseType, target: EditTarget, edits: readonly RowEdit[]): Promise<void> {
  await session.run(type === "mysql" ? "START TRANSACTION" : "BEGIN", [], 1);
  try {
    for (const edit of edits) {
      const { text, params } = editStatement(type, target, edit);
      const [outcome] = await session.run(text, params, 1);
      if (outcome?.kind === "done" && outcome.affected !== 1) {
        throw new Error(outcome.affected === 0 ? "A changed row isn't there anymore. Refresh to see the table as it is." : "A change would have reached more than one row.");
      }
    }
    await session.run("COMMIT", [], 1);
  } catch (error) {
    await session.run("ROLLBACK", [], 1).catch(() => session.close());
    throw error;
  }
}
