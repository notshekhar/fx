/** The API panel (`api.*`): collections, sending, live connections, mocks and history. */
import { COPY_FORMATS, type CopyFormat, type EnvironmentDraft, type MockSettings, type RequestDraft, type ScopeDraft } from "@oren/api-client";

import { newDraft, type SaveOptions } from "../../apis/collectionEdits.js";
import { importCurl } from "../../apis/curlImport.js";
import type { Apis } from "../../apis/index.js";
import { variablesFor } from "../../apis/scopes.js";
import type { RequestRef } from "../../apis/sender.js";
import { optionalString, requireString, type HandlerTable, type Params } from "./table.js";

const HISTORY_SHOWN = 200;
const MAX_DELAY_MS = 60_000;
const DONE = { ok: true } as const;

function requireObject<T>(params: Params, key: string): T {
  const value = params[key];
  if (typeof value !== "object" || value === null) throw new Error(`${key} is required`);
  return value as T;
}

const rootOf = (params: Params) => requireString(params, "root");
const projectOf = (params: Params) => requireString(params, "project");
const pathOf = (params: Params) => requireString(params, "path");
const draftOf = <T>(params: Params) => requireObject<T>(params, "draft");

function refOf(params: Params): RequestRef {
  return { root: rootOf(params), path: pathOf(params), draft: draftOf<RequestDraft>(params) };
}

function saveOptions(params: Params): SaveOptions {
  return { revision: requireString(params, "revision"), force: params["force"] === true };
}

function numberOf(params: Params, key: string, max: number): number {
  const value = params[key];
  return typeof value === "number" && value > 0 ? Math.min(Math.floor(value), max) : 0;
}

function formatOf(params: Params): CopyFormat {
  const format = COPY_FORMATS.find((entry) => entry === params["format"]);
  if (!format) throw new Error("format is required");
  return format;
}

function mockSettingsOf(params: Params): MockSettings {
  const settings = requireObject<MockSettings>(params, "settings");
  if (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65_535) throw new Error("Pick a port between 1 and 65535.");
  return settings;
}

export function apiHandlers(apis: Apis): HandlerTable {
  return { ...collectionHandlers(apis), ...fileHandlers(apis), ...sendHandlers(apis), ...mockHandlers(apis), ...historyHandlers(apis) };
}

function collectionHandlers(apis: Apis): HandlerTable {
  const { collections, store } = apis;
  return {
    "api.collections": (params) => collections.list(projectOf(params)),
    "api.suggestions": (params) => collections.suggestions(projectOf(params)),
    "api.open": async (params) => ({ root: await collections.open(projectOf(params), pathOf(params)) }),
    "api.create": async (params) => ({
      root: await collections.create(projectOf(params), requireString(params, "name"), optionalString(params, "parent") ?? projectOf(params)),
    }),
    "api.close": (params) => {
      apis.closeCollection(projectOf(params), rootOf(params));
      return DONE;
    },
    "api.chooseEnvironment": (params) => {
      store.chooseEnvironment(rootOf(params), optionalString(params, "name") ?? null);
      return DONE;
    },
  };
}

function fileHandlers({ collections }: Apis): HandlerTable {
  const edits = (params: Params) => collections.get(rootOf(params)).edits;
  return {
    "api.request": (params) => edits(params).readRequest(pathOf(params)),
    "api.saveRequest": (params) => edits(params).saveRequest(pathOf(params), draftOf<RequestDraft>(params), saveOptions(params)),
    "api.createRequest": async (params) => {
      const draft = params["draft"] ? draftOf<RequestDraft>(params) : newDraft(requireString(params, "type"));
      return { path: await edits(params).createRequest(requireString(params, "dir"), draft) };
    },
    "api.duplicate": async (params) => ({ path: await edits(params).duplicate(pathOf(params)) }),
    "api.createFolder": async (params) => ({ path: await edits(params).createFolder(requireString(params, "dir")) }),
    "api.remove": async (params) => {
      await edits(params).remove(pathOf(params));
      return DONE;
    },
    "api.scope": (params) => edits(params).readScope(pathOf(params)),
    "api.saveScope": (params) => edits(params).saveScope(pathOf(params), draftOf<ScopeDraft>(params), saveOptions(params)),
    "api.environment": (params) => edits(params).readEnvironment(pathOf(params)),
    "api.saveEnvironment": (params) => edits(params).saveEnvironment(pathOf(params), draftOf<EnvironmentDraft>(params), saveOptions(params)),
    "api.createEnvironment": async (params) => ({ path: await edits(params).createEnvironment(requireString(params, "name")) }),
    "api.removeEnvironment": async (params) => {
      await edits(params).removeEnvironment(pathOf(params));
      return DONE;
    },
    "api.importCurl": (params) => importCurl(requireString(params, "text")),
    "api.variables": async (params) => {
      const { collection } = collections.get(rootOf(params));
      const [scan, path] = [await collection.get(), pathOf(params)];
      const scope = collection.scopeOf(scan, path);
      const shared = path === collection.root ? scan.settings : scan.folders.get(path);
      const own = params["variables"];
      return variablesFor(scope, Array.isArray(own) ? (own as RequestDraft["variables"]) : [], shared?.name);
    },
  };
}

function sendHandlers({ sender, sockets }: Apis): HandlerTable {
  return {
    "api.send": (params) => sender.send(refOf(params), requireString(params, "runId")),
    "api.cancel": (params) => {
      sender.cancel(requireString(params, "runId"));
      return DONE;
    },
    "api.copyAs": async (params) => ({ text: await sender.copyAs(refOf(params), formatOf(params)) }),
    "api.run": async (params) => {
      const { paths } = params;
      if (!Array.isArray(paths) || !paths.every((path) => typeof path === "string")) throw new Error("paths is required");
      await sender.run({
        runId: requireString(params, "runId"),
        root: rootOf(params),
        paths,
        stopOnFailure: params["stopOnFailure"] === true,
        delayMs: numberOf(params, "delayMs", MAX_DELAY_MS),
      });
      return DONE;
    },
    "api.socketOpen": async (params) => {
      await sockets.open(requireString(params, "socketId"), refOf(params));
      return DONE;
    },
    "api.socketSend": (params) => {
      const { type = "text", data = "", event = "" } = requireObject<{ type?: string; data?: string; event?: string }>(params, "message");
      sockets.send(requireString(params, "socketId"), { type, data, event });
      return DONE;
    },
    "api.socketClose": (params) => {
      sockets.close(requireString(params, "socketId"));
      return DONE;
    },
  };
}

function mockHandlers({ mocks }: Apis): HandlerTable {
  return {
    "api.mockStart": (params) => mocks.start(rootOf(params)),
    "api.mockStop": (params) => mocks.stop(rootOf(params)),
    "api.mockConfigure": (params) => mocks.configure(rootOf(params), mockSettingsOf(params)),
    "api.mockActivity": (params) => mocks.activity(rootOf(params)),
    "api.mockClear": (params) => {
      mocks.clearLog(rootOf(params));
      return DONE;
    },
    "api.mockBroadcast": (params) => ({ clients: mocks.broadcast(rootOf(params), requireString(params, "type"), requireString(params, "data")) }),
  };
}

function historyHandlers({ store, sender }: Apis): HandlerTable {
  return {
    "api.history": (params) => {
      const search = optionalString(params, "search");
      return store.history({ project: projectOf(params), limit: HISTORY_SHOWN, ...(search ? { search } : {}) });
    },
    "api.historyEntry": (params) => store.historyEntry(requireString(params, "id")),
    "api.historyResend": (params) => sender.resend(requireString(params, "id"), requireString(params, "runId")),
    "api.historyRemove": (params) => {
      store.removeHistory(requireString(params, "id"));
      return DONE;
    },
    "api.historyClear": (params) => {
      store.clearHistory(projectOf(params));
      return DONE;
    },
  };
}
