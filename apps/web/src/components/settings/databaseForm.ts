/** The add/edit form behind Settings → Databases: its state, and how it turns into what core takes. */
import type { AgentAccess, DatabaseConnection, DatabaseInput, DatabaseType } from "../../loop/databases";
import { baseName } from "../../lib/filePaths";

export const DEFAULT_PORT: Readonly<Record<DatabaseType, string>> = { postgres: "5432", mysql: "3306", redshift: "5439", sqlite: "" };

/** A SQLite file is mostly the person's own to keep things in; a server is mostly somebody's real data. */
const USUAL_ACCESS: Readonly<Record<DatabaseType, AgentAccess>> = { postgres: "read", mysql: "read", redshift: "read", sqlite: "full" };

export interface DatabaseForm {
  readonly title: string;
  readonly type: DatabaseType;
  readonly host: string;
  readonly port: string;
  readonly database: string;
  readonly user: string;
  readonly password: string;
  readonly ssl: boolean;
  readonly agentAccess: AgentAccess;
  readonly create: boolean;
}

export const EMPTY_DATABASE_FORM: DatabaseForm = {
  title: "",
  type: "postgres",
  host: "",
  port: DEFAULT_PORT.postgres,
  database: "",
  user: "",
  password: "",
  ssl: false,
  agentAccess: USUAL_ACCESS.postgres,
  create: false,
};

/** A saved connection, ready to edit. Its password stays blank: core never sends it. */
export function formFromConnection({ title, type, host, port, database, user, ssl, agentAccess }: DatabaseConnection): DatabaseForm {
  return { title, type, host, port: port ? String(port) : "", database, user, password: "", ssl, agentAccess, create: false };
}

/** Switching the type moves the port along, unless the person typed one of their own, and starts from what agents usually may do on it. */
export function withType(form: DatabaseForm, type: DatabaseType): DatabaseForm {
  const usualPort = form.port.trim() === "" || form.port === DEFAULT_PORT[form.type];
  // A file's path is no server's database name, nor the other way round.
  const database = (type === "sqlite") === (form.type === "sqlite") ? form.database : "";
  return { ...form, type, database, agentAccess: USUAL_ACCESS[type], port: usualPort ? DEFAULT_PORT[type] : form.port };
}

export function inputFromForm(form: DatabaseForm): DatabaseInput {
  const named = { title: form.title.trim(), type: form.type, agentAccess: form.agentAccess };
  if (form.type === "sqlite") {
    return { ...named, host: "", port: 0, database: form.database.trim(), user: "", password: "", ssl: false, create: form.create };
  }
  return {
    ...named,
    host: form.host.trim(),
    port: Number(form.port),
    database: form.database.trim(),
    user: form.user.trim(),
    password: form.password,
    ssl: form.ssl || form.type === "redshift",
  };
}

/** The form with a file picked; the file's name is the title until there is one. */
export function withFile(form: DatabaseForm, path: string): DatabaseForm {
  const name = baseName(path).replace(/\.(db3?|sqlite3?)$/i, "");
  return { ...form, database: path, create: false, title: form.title.trim() === "" ? name : form.title };
}

/** What is wrong with the form, in words for the dialog; null when it can be saved. */
export function validateDatabaseForm(form: DatabaseForm): string | null {
  if (form.title.trim() === "") return "Give the connection a title.";
  if (form.type === "sqlite") return form.database.trim() === "" ? "Choose the file, or type its path." : null;
  if (form.host.trim() === "") return "Say which host the database is on.";
  const port = Number(form.port);
  if (!/^\d+$/.test(form.port.trim()) || port < 1 || port > 65_535) return "The port is a number from 1 to 65535.";
  if (form.database.trim() === "") return "Say which database to open.";
  if (form.user.trim() === "") return "Say which user to connect as.";
  return null;
}
