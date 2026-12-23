/** Settings → Databases: listing, adding, editing, testing and removing connections. `create`: start a SQLite file that isn't there. */
import type { Databases } from "../../databases/index.js";
import { databaseInputOf } from "../../databases/input.js";
import type { DatabaseSessions } from "../../databases/sessions.js";
import type { DatabaseConnections, DatabaseRow } from "../../store/index.js";
import { optionalString, requireString, type HandlerTable } from "./table.js";

/** The password never goes back to the window, only whether there is one. */
function listRow({ password, ...row }: DatabaseRow) {
  return { ...row, hasPassword: password !== "" };
}

export function databaseHandlers(connections: DatabaseConnections, databases: Databases, sessions: DatabaseSessions): HandlerTable {
  const savedOf = (id: string): DatabaseRow => {
    const saved = connections.get(id);
    if (!saved) throw new Error(`no database connection ${id}`);
    return saved;
  };
  return {
    "database.list": () => connections.list().map(listRow),
    "database.add": (params) => listRow(databases.add(databaseInputOf(params), params["create"] === true)),
    "database.update": (params) => {
      const saved = savedOf(requireString(params, "id"));
      const row = connections.update(saved.id, databaseInputOf(params, saved));
      sessions.closeConnection(saved.id);
      return listRow(row);
    },
    "database.remove": (params) => {
      const id = requireString(params, "id");
      connections.remove(id);
      sessions.closeConnection(id);
      return { ok: true };
    },
    // Tests what the form holds, before it is saved.
    "database.test": async (params) => {
      const id = optionalString(params, "id");
      await databases.test(databaseInputOf(params, id ? savedOf(id) : null), params["create"] === true);
      return { ok: true };
    },
  };
}
