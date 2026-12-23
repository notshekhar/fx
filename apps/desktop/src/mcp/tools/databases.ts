/** oren's database tools: the saved connections, a new one, and SQL on them. */
import { requireString } from "../../core/handlers/table.js";
import type { Databases, QueryAnswer } from "../../databases/index.js";
import { databaseInputOf } from "../../databases/input.js";
import { DATABASE_TYPES, type QueryRows } from "../../databases/types.js";
import type { DatabaseRow } from "../../store/index.js";
import { textResult, type OrenTool } from "../protocol.js";

const DEFAULT_ROWS = 100;
const MAX_ROWS = 1_000;
/** A longer cell is cut, so one document column can't fill the agent's context. */
const MAX_CELL_CHARS = 2_000;
/** Rows past this much text are left out, whatever limit was asked for. */
const MAX_ANSWER_CHARS = 60_000;

function rowLimit(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_ROWS;
  return Math.min(MAX_ROWS, Math.max(1, Math.floor(value)));
}

function shownCell(value: unknown): unknown {
  if (Buffer.isBuffer(value)) return `<${value.length} bytes>`;
  if (typeof value === "bigint") return value.toString();
  const text = typeof value === "string" ? value : typeof value === "object" && value !== null ? JSON.stringify(value) : "";
  return text.length > MAX_CELL_CHARS ? `${text.slice(0, MAX_CELL_CHARS)}… (${text.length} characters)` : value;
}

/** The rows that fit in one answer. */
function fittingRows(rows: QueryRows["rows"]): unknown[][] {
  const fitting: unknown[][] = [];
  let chars = 0;
  for (const row of rows) {
    const shown = row.map(shownCell);
    chars += JSON.stringify(shown).length;
    if (chars > MAX_ANSWER_CHARS && fitting.length > 0) break;
    fitting.push(shown);
  }
  return fitting;
}

function answerText({ connection, result }: QueryAnswer): string {
  const about = { connection: connection.title, type: connection.type };
  if (!("rows" in result)) return JSON.stringify({ ...about, done: result.command, rows_affected: result.affected });
  const { columns, rows, more } = result;
  const shown = fittingRows(rows);
  const cut = more || shown.length < rows.length;
  return JSON.stringify({
    ...about,
    columns,
    rows: shown,
    ...(cut ? { note: `Only the first ${shown.length} rows; there are more. Narrow the query, aggregate, or use LIMIT and OFFSET.` } : {}),
  });
}

/** What an agent learns about a connection: never how to log in. */
function listed({ id, title, type, database, agentAccess }: DatabaseRow) {
  return { connection_id: id, title, type, database, access: agentAccess === "full" ? "read and write" : "read only" };
}

function listTool(databases: Databases): OrenTool {
  return {
    name: "list_db_connections",
    description:
      "The database connections saved in oren: each one's connection_id, title, type (postgres, mysql, redshift or sqlite), database name (a file for sqlite) and whether you may write to it. " +
      "Call it before sql.",
    inputSchema: { type: "object", properties: {} },
    run: () => textResult(JSON.stringify(databases.list().map(listed), null, 2)),
  };
}

function createTool(databases: Databases): OrenTool {
  return {
    name: "create_connection",
    description:
      "Save a database connection in oren, for every thread to query with sql. It is tested first, and only saved if it connects. " +
      "sqlite needs only title and database, the path of its file. With create, a file that isn't there is started empty and you may write to it: " +
      "the way to keep something for the person across threads, like expenses or habits. Any other connection starts read only, until the person allows writes in Settings → Databases. " +
      "Use only details the person gave you or pointed you to. If they would rather not share the password here, they can add the connection in Settings → Databases.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "What the person calls it, e.g. Shop production." },
        type: { type: "string", enum: DATABASE_TYPES },
        host: { type: "string" },
        port: { type: "integer", description: "The type's usual port when absent." },
        database: { type: "string", description: "The database's name; for sqlite the file's whole path, e.g. ~/Documents/expenses.db." },
        create: { type: "boolean", description: "sqlite only: start the file if it isn't there." },
        user: { type: "string" },
        password: { type: "string" },
        ssl: { type: "boolean", description: "Encrypt the connection; most hosted databases need it. Redshift always does." },
      },
      required: ["title", "type", "database"],
    },
    run: async (args) => {
      const added = await databases.addForAgent(databaseInputOf(args), args["create"] === true);
      return textResult(JSON.stringify(listed(added), null, 2));
    },
  };
}

function sqlTool(databases: Databases): OrenTool {
  return {
    name: "sql",
    description:
      "Run one SQL statement on a connection from list_db_connections, in the SQL of its type. " +
      "Where its access is read only, writes are refused. Where it is read and write, a write is saved at once: each call commits by itself, so no BEGIN. " +
      "Answers with the columns and rows, or the number of rows changed. To learn the tables and columns, query information_schema first, or sqlite_schema in sqlite.",
    inputSchema: {
      type: "object",
      properties: {
        connection_id: { type: "string", description: "From list_db_connections." },
        query: { type: "string", description: "One statement." },
        max_rows: { type: "integer", minimum: 1, maximum: MAX_ROWS, description: `Rows to answer with; ${DEFAULT_ROWS} when absent.` },
      },
      required: ["connection_id", "query"],
    },
    run: async (args) =>
      textResult(answerText(await databases.query(requireString(args, "connection_id"), requireString(args, "query"), rowLimit(args["max_rows"])))),
  };
}

export function databaseTools(databases: Databases): OrenTool[] {
  return [listTool(databases), createTool(databases), sqlTool(databases)];
}
