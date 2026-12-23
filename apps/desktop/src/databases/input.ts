/** Reads a connection from what Settings or an agent sent. */
import { optionalString, requireString, type Params } from "../core/handlers/table.js";
import type { DatabaseInput, DatabaseRow } from "../store/index.js";
import { sqlitePath } from "./sqliteFile.js";
import { AGENT_ACCESS, type AgentAccess, DATABASE_TYPES, DEFAULT_PORT, isDatabaseType } from "./types.js";

const MAX_PORT = 65_535;

function portOf(params: Params, fallback: number): number {
  const port = params["port"] ?? fallback;
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > MAX_PORT) {
    throw new Error(`port must be a whole number from 1 to ${MAX_PORT}`);
  }
  return port;
}

function agentAccessOf({ agentAccess }: Params, fallback: AgentAccess): AgentAccess {
  return AGENT_ACCESS.find((access) => access === agentAccess) ?? fallback;
}

/** `saved` is the connection being edited: a blank password keeps its own, which the form never got. */
export function databaseInputOf(params: Params, saved: DatabaseRow | null = null): DatabaseInput {
  const type = params["type"];
  if (!isDatabaseType(type)) throw new Error(`type must be one of ${DATABASE_TYPES.join(", ")}`);
  const named = { title: requireString(params, "title").trim(), agentAccess: agentAccessOf(params, saved?.agentAccess ?? "read") };
  if (type === "sqlite") {
    return { ...named, type, host: "", port: 0, database: sqlitePath(requireString(params, "database")), user: "", password: "", ssl: false };
  }
  return {
    ...named,
    type,
    host: requireString(params, "host").trim(),
    port: portOf(params, DEFAULT_PORT[type]),
    database: requireString(params, "database").trim(),
    user: requireString(params, "user").trim(),
    password: optionalString(params, "password") ?? saved?.password ?? "",
    ssl: params["ssl"] === true,
  };
}
