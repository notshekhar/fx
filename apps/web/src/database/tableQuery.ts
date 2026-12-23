/** The queries behind a table tab. */
import type { DatabaseType } from "~/loop/databases";

import type { Cell, SchemaTable } from "./api";
import { quoteName, sqlLiteral, sqlName } from "./sqlNames";

export const PAGE_ROWS = 500;

export interface TableSort {
  readonly column: string;
  readonly descending: boolean;
}

export interface TableView {
  /** What the person wrote after WHERE; "" for every row. */
  readonly where: string;
  readonly sort: TableSort | null;
  /** From 0. */
  readonly page: number;
}

export const FIRST_PAGE: TableView = { where: "", sort: null, page: 0 };

const source = (type: DatabaseType, table: SchemaTable) => `${quoteName(type, table.schema)}.${quoteName(type, table.name)}`;

/** On its own line, so a comment at its end doesn't swallow the rest. */
const condition = (where: string) => (where.trim() ? ` WHERE ${where.trim()}\n` : "");

/**
 * Without a chosen sort the primary key orders the rows: pages would
 * otherwise repeat and skip some, and a saved edit would move its row.
 */
function orderBy(type: DatabaseType, table: SchemaTable, sort: TableSort | null): string {
  const chosen = sort ? [`${quoteName(type, sort.column)}${sort.descending ? " DESC" : ""}`] : [];
  const key = table.primaryKey.filter((name) => name !== sort?.column).map((name) => quoteName(type, name));
  const terms = [...chosen, ...key];
  return terms.length > 0 ? ` ORDER BY ${terms.join(", ")}` : "";
}

export function pageQuery(type: DatabaseType, table: SchemaTable, { where, sort, page }: TableView): string {
  // One row more than a page tells whether there is a next one.
  const range = ` LIMIT ${PAGE_ROWS + 1} OFFSET ${page * PAGE_ROWS}`;
  return `SELECT * FROM ${source(type, table)}${condition(where)}${orderBy(type, table, sort)}${range}`;
}

export function countQuery(type: DatabaseType, table: SchemaTable, where: string): string {
  return `SELECT count(*) FROM ${source(type, table)}${condition(where)}`;
}

export function columnIs(type: DatabaseType, column: string, value: Cell): string {
  return value === null ? `${sqlName(type, column)} IS NULL` : `${sqlName(type, column)} = ${sqlLiteral(type, value)}`;
}
