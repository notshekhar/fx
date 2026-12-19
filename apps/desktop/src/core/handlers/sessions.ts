/** The sidebar: listing, creating, renaming, archiving and deleting threads. */
import { randomUUID } from "node:crypto";

import type { SessionQuery, SessionRow } from "../../store/index.js";
import type { Sessions } from "../../store/sessions.js";
import { DEFAULT_MODEL, splitModelId } from "../agentOptions.js";
import { parseChoices, saveThreadChoices, threadChoices, type ThreadChoices } from "../choices.js";
import { projectFolder } from "../projectFolder.js";
import { optionalString, requireString, type CoreDeps, type HandlerTable, type Params } from "./table.js";

/** A thread as a `session.list` row, the shape loop's sidebar reads. */
function listRow(row: SessionRow, running: boolean, choices: ThreadChoices | undefined) {
  return {
    id: row.id,
    cwd: row.cwd,
    createdAt: row.createdAt,
    mtime: row.updatedAt,
    provider: row.provider,
    model: `${row.provider}/${row.model}`,
    ...(row.lastProvider ? { lastProvider: row.lastProvider, lastModel: `${row.lastProvider}/${row.lastModel}` } : {}),
    ...(row.name ? { name: row.name } : {}),
    ...(choices ? { choices } : {}),
    ...(row.firstUserMessage ? { firstUserMessage: row.firstUserMessage } : {}),
    ...(row.archivedAt !== null ? { archivedAt: row.archivedAt } : {}),
    // A /btw side thread keeps loop's field; subthreads and branches say what they are.
    ...(row.parentId && !row.kind ? { btw: { parentId: row.parentId } } : {}),
    ...(row.parentId && row.kind ? { parentId: row.parentId, threadKind: row.kind } : {}),
    ...(row.pinnedAt !== null ? { pinnedAt: row.pinnedAt } : {}),
    running,
  };
}

function queryOf(params: Params): SessionQuery {
  const archived = params["archived"];
  return {
    ...(archived === true || archived === "all" ? { archived } : {}),
    ...(optionalString(params, "cwd") ? { cwd: optionalString(params, "cwd")! } : {}),
    ...(Array.isArray(params["ids"]) ? { ids: params["ids"].filter((id): id is string => typeof id === "string") } : {}),
    ...(typeof params["limit"] === "number" ? { limit: params["limit"] } : {}),
  };
}

/**
 * A page of active threads, plus what the sidebar needs around it: the
 * pinned threads (shown first however old they are) and the parent and
 * children of every thread on the page, so families nest even when one
 * member is older than the page.
 */
function withPinsAndFamilies(sessions: Sessions, query: SessionQuery, page: SessionRow[]): SessionRow[] {
  if (query.archived === true || query.archived === "all" || query.ids) return page;
  const byId = new Map(page.map((row) => [row.id, row]));
  const add = (row: SessionRow | null) => {
    if (row && row.archivedAt === null && !byId.has(row.id)) byId.set(row.id, row);
  };
  for (const row of sessions.pinned(query.cwd)) add(row);
  for (const row of [...byId.values()]) {
    if (row.parentId) add(sessions.get(row.parentId));
    for (const child of sessions.children(row.id)) add(child);
  }
  return [...byId.values()];
}

function refuseWhileRunning(deps: CoreDeps, sessionId: string): void {
  if (deps.turns.running(sessionId)) throw new Error(`session ${sessionId} has a turn running (cancel it first)`);
}

export function sessionHandlers(deps: CoreDeps): HandlerTable {
  const { store, live, turns } = deps;
  return {
    "session.list": (params) => {
      const query = queryOf(params);
      return withPinsAndFamilies(store.sessions, query, store.sessions.list(query)).map((row) =>
        listRow(row, turns.running(row.id), threadChoices(row)),
      );
    },
    /** The composer's picks for a thread, saved as they change rather than only when a message goes. */
    "session.setChoices": (params) => {
      const id = requireString(params, "sessionId");
      if (!store.sessions.get(id)) throw new Error(`Unknown sessionId: ${id}`);
      const choices = parseChoices(params);
      if (!choices) throw new Error("model must be `agent/model`");
      saveThreadChoices(store.sessions, id, choices);
      return { ok: true };
    },
    "session.projects": () => store.sessions.projects(),
    /** One thread's row, as `session.list` gives it: for the shell's notifications. */
    "session.get": (params) => {
      const row = store.sessions.get(requireString(params, "sessionId"));
      return row ? listRow(row, turns.running(row.id), threadChoices(row)) : null;
    },
    "session.create": (params) => {
      const model = optionalString(params, "model");
      const { agentId, model: agentModel } = model ? splitModelId(model) : { agentId: requireString(params, "provider"), model: DEFAULT_MODEL };
      const id = randomUUID();
      const cwd = projectFolder(store.sessions, optionalString(params, "cwd") ?? deps.homeCwd);
      store.sessions.create({ id, cwd, provider: agentId, model: agentModel });
      live.status(id, "created");
      return { sessionId: id };
    },
    "session.rename": (params) => {
      const id = requireString(params, "sessionId");
      store.sessions.rename(id, requireString(params, "name"));
      live.status(id, "renamed");
      return { ok: true };
    },
    "session.pin": (params) => {
      const id = requireString(params, "sessionId");
      store.sessions.setPinned(id, params["pinned"] !== false);
      live.status(id, "updated");
      return { ok: true };
    },
    "session.archive": (params) => {
      const id = requireString(params, "sessionId");
      store.sessions.setArchived(id, params["archived"] !== false);
      live.status(id, "archived");
      return { ok: true };
    },
    "session.delete": (params) => {
      const id = requireString(params, "sessionId");
      refuseWhileRunning(deps, id);
      turns.forget(id);
      live.forget(id);
      store.sessions.delete(id);
      live.status(id, "deleted");
      return { ok: true };
    },
  };
}
