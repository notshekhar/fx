/**
 * What to offer at the caret: the columns of the tables this statement names,
 * tables after FROM and JOIN, and after ON the condition the foreign keys
 * already spell out.
 */
import type { DatabaseType } from "~/loop/databases";

import type { DatabaseSchema, ForeignKey, SchemaTable } from "./api";
import { MYSQL_FUNCTIONS, POSTGRES_FUNCTIONS, SQLITE_FUNCTIONS, SQL_FUNCTIONS, SQL_KEYWORDS } from "./sqlKeywords";
import { sqlName, sqlTableName } from "./sqlNames";
import { splitStatements, statementAt } from "./sqlStatements";
import { sqlTokens, type SqlToken } from "./sqlTokens";

export type SuggestionKind = "column" | "key" | "table" | "view" | "schema" | "alias" | "join" | "keyword" | "function";

export interface Suggestion {
  readonly label: string;
  /** What is written, when it isn't the label. */
  readonly insert?: string;
  readonly kind: SuggestionKind;
  /** Beside the label: a column's type, a table's schema. */
  readonly detail?: string;
  /** Higher is offered first among equal matches. */
  readonly rank: number;
}

export interface SuggestionList {
  /** Where the word being written starts. */
  readonly from: number;
  readonly suggestions: readonly Suggestion[];
  /** Worth showing before anything is typed. */
  readonly eager: boolean;
}

interface CompletionContext {
  readonly sql: string;
  readonly caret: number;
  readonly type: DatabaseType;
  readonly schema: DatabaseSchema | null;
}

/** A table the statement reads or writes, by the name it goes by there. */
interface ScopedTable {
  readonly table: SchemaTable;
  readonly alias: string;
}

const RANK = { join: 60, column: 50, alias: 40, table: 30, schema: 20, function: 10, keyword: 0 } as const;

const TABLE_WORDS: ReadonlySet<string> = new Set(["FROM", "JOIN", "INTO", "UPDATE", "TABLE", "TRUNCATE", "DESCRIBE"]);
/** Words that can follow a table and are not its alias. */
const NOT_ALIASES: ReadonlySet<string> = new Set([...SQL_KEYWORDS, "STRAIGHT_JOIN", "FOR"]);

const isWord = (token: SqlToken | undefined, word: string) => token?.kind === "word" && token.text.toUpperCase() === word;
const isSign = (token: SqlToken | undefined, sign: string) => token?.kind === "sign" && token.text === sign;
const isName = (token: SqlToken | undefined): token is SqlToken => token?.kind === "word" || token?.kind === "name";
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function findTable(schema: DatabaseSchema, name: string, inSchema?: string): SchemaTable | undefined {
  const wanted = inSchema ?? schema.defaultSchema;
  const named = schema.tables.filter((table) => sameName(table.name, name));
  const there = named.find((table) => wanted !== null && sameName(table.schema, wanted));
  return there ?? (inSchema === undefined ? named[0] : undefined);
}

/** `[schema.]table [AS] [alias]` starting at `index`, and the token after it. */
function readTable(tokens: readonly SqlToken[], index: number, schema: DatabaseSchema): { found: ScopedTable | null; next: number } {
  let next = index;
  let name = tokens[next]!.text;
  let inSchema: string | undefined;
  if (isSign(tokens[next + 1], ".") && isName(tokens[next + 2])) {
    inSchema = name;
    name = tokens[next + 2]!.text;
    next += 2;
  }
  next += 1;
  if (isWord(tokens[next], "AS")) next += 1;
  const following = tokens[next];
  const hasAlias = isName(following) && !(following.kind === "word" && NOT_ALIASES.has(following.text.toUpperCase()));
  const table = findTable(schema, name, inSchema);
  return { found: table ? { table, alias: hasAlias ? following.text : name } : null, next: hasAlias ? next + 1 : next };
}

function tablesInScope(tokens: readonly SqlToken[], schema: DatabaseSchema): ScopedTable[] {
  const scope: ScopedTable[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    if (token.kind !== "word" || !TABLE_WORDS.has(token.text.toUpperCase())) continue;
    let at = index + 1;
    while (isName(tokens[at])) {
      const { found, next } = readTable(tokens, at, schema);
      if (found) scope.push(found);
      // `FROM a, b`
      if (!isSign(tokens[next], ",")) break;
      at = next + 1;
    }
  }
  return scope;
}

function columnSuggestions({ table, alias }: ScopedTable, type: DatabaseType, qualify: boolean): Suggestion[] {
  return table.columns.map((column) => {
    const name = sqlName(type, column.name);
    const insert = qualify ? `${sqlName(type, alias)}.${name}` : name;
    return {
      label: column.name,
      ...(insert === column.name ? {} : { insert }),
      kind: table.primaryKey.includes(column.name) ? "key" : "column",
      detail: qualify ? `${alias} · ${column.type}` : column.type,
      rank: RANK.column,
    };
  });
}

/** Every column in scope; one that two tables share is written with its table. */
function scopeColumns(scope: readonly ScopedTable[], type: DatabaseType): Suggestion[] {
  const uses = new Map<string, number>();
  for (const { table } of scope) for (const { name } of table.columns) uses.set(name, (uses.get(name) ?? 0) + 1);
  return scope.flatMap((entry) => {
    const plain = columnSuggestions(entry, type, false);
    const qualified = columnSuggestions(entry, type, true);
    return plain.map((suggestion, index) => ((uses.get(suggestion.label) ?? 0) > 1 ? qualified[index]! : suggestion));
  });
}

function tableSuggestions(schema: DatabaseSchema, type: DatabaseType, inSchema?: string): Suggestion[] {
  return schema.tables
    .filter((table) => inSchema === undefined || sameName(table.schema, inSchema))
    .map((table) => {
      const insert = inSchema === undefined ? sqlTableName(type, table, schema.defaultSchema) : sqlName(type, table.name);
      const isDefault = table.schema === schema.defaultSchema;
      return {
        label: table.name,
        ...(insert === table.name ? {} : { insert }),
        kind: table.kind.endsWith("view") ? "view" : "table",
        ...(isDefault || inSchema !== undefined ? {} : { detail: table.schema }),
        rank: RANK.table + (isDefault ? 1 : 0),
      };
    });
}

function schemaSuggestions(schema: DatabaseSchema, type: DatabaseType): Suggestion[] {
  if (schema.schemas.length < 2) return [];
  return schema.schemas.map((name) => ({ label: name, insert: `${sqlName(type, name)}.`, kind: "schema", rank: RANK.schema }));
}

/** `orders.user_id = users.id` for every key between the newest table and the ones before it. */
function joinSuggestions(scope: readonly ScopedTable[], type: DatabaseType): Suggestion[] {
  const newest = scope.at(-1);
  if (!newest) return [];
  const side = (alias: string, column: string) => `${sqlName(type, alias)}.${sqlName(type, column)}`;
  const condition = (from: ScopedTable, key: ForeignKey, to: ScopedTable): Suggestion => ({
    label: key.columns.map((column, index) => `${side(from.alias, column)} = ${side(to.alias, key.targetColumns[index]!)}`).join(" AND "),
    kind: "join",
    detail: "foreign key",
    rank: RANK.join,
  });
  const between = (from: ScopedTable, to: ScopedTable) =>
    from.table.foreignKeys
      .filter((key) => key.table === to.table.name && key.schema === to.table.schema)
      .map((key) => condition(from, key, to));
  return scope.slice(0, -1).flatMap((other) => [...between(newest, other), ...between(other, newest)]);
}

const FUNCTIONS: Readonly<Record<DatabaseType, readonly string[]>> = {
  postgres: [...SQL_FUNCTIONS, ...POSTGRES_FUNCTIONS],
  redshift: [...SQL_FUNCTIONS, ...POSTGRES_FUNCTIONS],
  mysql: [...SQL_FUNCTIONS, ...MYSQL_FUNCTIONS],
  sqlite: SQLITE_FUNCTIONS,
};

/** Keywords and functions in the case the word was started in. */
function wordSuggestions(word: string, type: DatabaseType): Suggestion[] {
  const upper = word !== "" && word === word.toUpperCase();
  const lower = word !== "" && !upper;
  return [
    ...SQL_KEYWORDS.map((keyword): Suggestion => ({ label: lower ? keyword.toLowerCase() : keyword, kind: "keyword", rank: RANK.keyword })),
    ...FUNCTIONS[type].map((name): Suggestion => {
      const label = upper ? name.toUpperCase() : name;
      return { label, insert: `${label}(`, kind: "function", rank: RANK.function };
    }),
  ];
}

/** After `x.`: a table's columns, or a schema's tables. */
function memberSuggestions(owner: string, scope: readonly ScopedTable[], { schema, type }: CompletionContext): Suggestion[] {
  if (!schema) return [];
  const scoped = scope.find(({ alias }) => sameName(alias, owner)) ?? scope.find(({ table }) => sameName(table.name, owner));
  if (scoped) return columnSuggestions(scoped, type, false);
  if (schema.schemas.some((name) => sameName(name, owner))) return tableSuggestions(schema, type, owner);
  const table = findTable(schema, owner);
  return table ? columnSuggestions({ table, alias: owner }, type, false) : [];
}

function lastClause(tokens: readonly SqlToken[]): string {
  const comma = isSign(tokens.at(-1), ",");
  const words = tokens.filter((token) => token.kind === "word").map((token) => token.text.toUpperCase());
  // `FROM a, |` still wants a table; any other word in between ends the list.
  if (comma) return words.findLast((word) => NOT_ALIASES.has(word)) ?? "";
  return tokens.at(-1)?.kind === "word" ? words.at(-1)! : "";
}

/** Whether the caret is in a string or a comment, where nothing should pop up. */
function isInText(sql: string, caret: number, type: DatabaseType): boolean {
  return sqlTokens(sql, type).some(({ kind, text, from, to }) => {
    if (kind !== "string" && kind !== "comment") return false;
    const reachesItsEnd = kind === "comment" && !text.endsWith("*/");
    return from < caret && (caret < to || (caret === to && reachesItsEnd));
  });
}

export function suggestSql(context: CompletionContext): SuggestionList | null {
  const { sql, caret, type, schema } = context;
  if (isInText(sql, caret, type)) return null;
  const statement = statementAt(splitStatements(sql, type), caret);
  // A caret past the statement's `;` starts a new one.
  const inside = statement && caret >= statement.from && !(caret === statement.end && statement.end > statement.to);
  const base = inside ? statement.from : caret;
  const tokens = inside ? sqlTokens(statement.text, type) : [];
  const word = /[\p{L}\p{N}_$]*$/u.exec(sql.slice(0, caret))![0];
  const from = caret - word.length;

  const before = tokens.filter((token) => token.to + base <= from && token.kind !== "comment");
  const scope = schema ? tablesInScope(tokens, schema) : [];
  if (isSign(before.at(-1), ".")) {
    const owner = before.at(-2);
    return isName(owner) ? { from, suggestions: memberSuggestions(owner.text, scope, context), eager: true } : null;
  }
  const clause = lastClause(before);
  if (schema && TABLE_WORDS.has(clause)) {
    return { from, suggestions: [...tableSuggestions(schema, type), ...schemaSuggestions(schema, type)], eager: true };
  }
  const joins = clause === "ON" ? joinSuggestions(tablesInScope(before, schema ?? EMPTY_SCHEMA), type) : [];
  const aliases = scope.map(({ alias, table }): Suggestion => ({ label: alias, insert: sqlName(type, alias), kind: "alias", detail: table.name, rank: RANK.alias }));
  return {
    from,
    suggestions: [...joins, ...scopeColumns(scope, type), ...aliases, ...(schema ? tableSuggestions(schema, type) : []), ...wordSuggestions(word, type)],
    eager: joins.length > 0,
  };
}

const EMPTY_SCHEMA: DatabaseSchema = { schemas: [], defaultSchema: null, tables: [] };
