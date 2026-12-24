/** What the `api_collections` tool does, one function per action. */
import { missingIn, type EnvironmentRow, type RequestDraft, row, type Row, type ScopeDraft } from "@oren/api-client";

import type { Opened, Saved, SaveOptions } from "../../apis/collectionEdits.js";
import type { OpenedCollection } from "../../apis/collections.js";
import type { Apis } from "../../apis/index.js";
import { requireOnlyRequests } from "../../apis/removals.js";
import { variablesFor } from "../../apis/scopes.js";
import { ensureFolder, ensureNamedCollection, findCollection, findFolder, findRequest, placedRequests } from "../../apis/whereabouts.js";
import { optionalString, requireString } from "../../core/handlers/table.js";
import { type Args, authOf, draftWith, kindOf, newDraftFrom, objectOf, readable, rowsOf, scriptsOf, withValues } from "./apiDraft.js";

export interface Job {
  readonly apis: Apis;
  /** The folder of the thread's project. */
  readonly project: string;
  readonly args: Args;
}

type Result = Readonly<Record<string, unknown>>;
type Action = (job: Job) => Promise<Result>;

const pairs = (rows: readonly Row[]) => Object.fromEntries(rows.filter(({ enabled }) => enabled).map(({ name, value }) => [name, value]));

/** The collection the arguments name, which has to be there. */
async function opened({ apis, project, args }: Job): Promise<OpenedCollection> {
  return apis.collections.get(await findCollection(apis.collections, project, optionalString(args, "collection")));
}

async function placeOf({ collection }: OpenedCollection): Promise<Result> {
  return { collection: (await collection.get()).settings.name, root: collection.root };
}

/** Reads, changes and saves one file. Nobody else's change is lost: one in between is an error. */
async function edited<Draft>(path: string, read: (path: string) => Promise<Opened<Draft>>, save: (path: string, draft: Draft, options: SaveOptions) => Promise<Saved<Draft>>, change: (draft: Draft) => Draft) {
  const { draft, revision } = await read(path);
  const saved = await save(path, change(draft), { revision, force: false });
  if ("conflict" in saved) throw new Error("The file changed in the meantime. Try again.");
  return saved;
}

const variablesWith = (args: Args, rows: readonly Row[]) => withValues(rows, objectOf(args, "variables") ?? {}, row);

/** A request as it is now, and what it still needs before it can be sent. */
async function requestResult(place: OpenedCollection, path: string): Promise<Result> {
  const scan = await place.collection.get();
  const draft = scan.requests.get(path)!;
  const known = new Map(variablesFor(place.collection.scopeOf(scan, path), draft.variables).map((variable) => [variable.name, variable]));
  const missing = missingIn(draft, known).map(({ problem }) => problem);
  const { name, method, url } = draft;
  return { ...(await placeOf(place)), name, type: kindOf(draft), method, url, path, ...(missing.length > 0 ? { missing } : {}) };
}

async function describeCollection(place: OpenedCollection, chosen: string | null): Promise<Result> {
  const { settings, nodes, environments, folders } = await place.collection.get();
  return {
    collection: settings.name,
    root: place.collection.root,
    variables: pairs(settings.variables),
    environment_in_use: chosen,
    environments: environments.map(({ draft }) => ({
      name: draft.name,
      // Agents never see secret values, only that there are such variables.
      variables: Object.fromEntries(draft.variables.map(({ name, value, secret }) => [name, secret ? { secret: true } : value])),
    })),
    folders: [...folders].map(([path, { name, variables }]) => ({ name, path, variables: pairs(variables) })),
    requests: placedRequests(nodes).map(({ request: { name, type, method, url, path, socketIO }, folder }) => ({ name, type: kindOf({ type, socketIO }), method, url, folder, path })),
  };
}

const list: Action = async ({ apis: { collections, store }, project }) => {
  const [open, { project: notOpen }] = await Promise.all([collections.list(project), collections.suggestions(project)]);
  const described = open.map(({ root, name, environment, error }) => (error === null ? describeCollection(collections.get(root), environment ?? store.environmentOf(root)) : { collection: name, root, error }));
  return { collections: await Promise.all(described), ...(notOpen.length > 0 ? { not_in_the_panel_yet: notOpen } : {}) };
};

const getRequest: Action = async (job) => {
  const place = await opened(job);
  const path = await findRequest(place, requireString(job.args, "request"));
  return { ...(await requestResult(place, path)), ...readable((await place.edits.readRequest(path)).draft) };
};

const addRequest: Action = async ({ apis: { collections }, project, args }) => {
  // Before anything is made on disk: a mistake in the arguments leaves nothing behind.
  const draft = newDraftFrom(args);
  const place = collections.get(await ensureNamedCollection(collections, project, optionalString(args, "collection")));
  const dir = await ensureFolder(place, optionalString(args, "folder") ?? "");
  const path = await place.edits.createRequest(dir, { ...draft, variables: variablesWith(args, draft.variables) });
  return requestResult(place, path);
};

const updateRequest: Action = async (job) => {
  const { args } = job;
  const place = await opened(job);
  const { edits } = place;
  const change = (draft: RequestDraft) => ({ ...draftWith(args, draft), variables: variablesWith(args, draft.variables) });
  const { path } = await edited(await findRequest(place, requireString(args, "request")), (at) => edits.readRequest(at), (at, draft, options) => edits.saveRequest(at, draft, options), change);
  return requestResult(place, path);
};

const deleteRequest: Action = async (job) => {
  const place = await opened(job);
  const path = await findRequest(place, requireString(job.args, "request"));
  const deleted = await requestResult(place, path);
  await place.edits.remove(path);
  return deleted;
};

/** Changes what a folder or collection shares with its requests. */
function editedScope({ edits }: OpenedCollection, dir: string, args: Args): Promise<Saved<ScopeDraft>> {
  return edited(dir, (at) => edits.readScope(at), (at, draft, options) => edits.saveScope(at, draft, options), (draft) => ({
    ...draft,
    name: optionalString(args, "name") ?? draft.name,
    headers: rowsOf(args, "headers") ?? draft.headers,
    variables: variablesWith(args, draft.variables),
    auth: authOf(args, draft.auth),
    scripts: scriptsOf(args, draft.scripts),
  }));
}

async function scopeResult(place: OpenedCollection, dir: string): Promise<Result> {
  const { settings, folders } = await place.collection.get();
  return { ...(await placeOf(place)), name: (folders.get(dir) ?? settings).name, path: dir };
}

const addFolder: Action = async ({ apis: { collections }, project, args }) => {
  const folder = requireString(args, "folder");
  const place = collections.get(await ensureNamedCollection(collections, project, optionalString(args, "collection")));
  const dir = await ensureFolder(place, folder);
  await editedScope(place, dir, args);
  return scopeResult(place, dir);
};

const updateFolder: Action = async (job) => {
  const place = await opened(job);
  const dir = await findFolder(place, requireString(job.args, "folder"));
  await editedScope(place, dir, job.args);
  return scopeResult(place, dir);
};

const deleteFolder: Action = async (job) => {
  const place = await opened(job);
  const dir = await findFolder(place, requireString(job.args, "folder"));
  if (dir === place.collection.root) throw new Error("folder has to name a folder. delete_collection deletes a whole collection.");
  await requireOnlyRequests(place.collection, dir);
  const deleted = await scopeResult(place, dir);
  await place.edits.remove(dir);
  return deleted;
};

const addCollection: Action = async ({ apis: { collections }, project, args }) => {
  const name = requireString(args, "collection");
  const place = collections.get(await ensureNamedCollection(collections, project, name));
  await editedScope(place, place.collection.root, args);
  return scopeResult(place, place.collection.root);
};

const updateCollection: Action = async (job) => {
  const place = await opened(job);
  await editedScope(place, place.collection.root, job.args);
  return scopeResult(place, place.collection.root);
};

const deleteCollection: Action = async ({ apis, project, args }) => {
  // Named, also when it is the only one: too much to delete on a guess.
  const wanted = requireString(args, "collection");
  const root = await findCollection(apis.collections, project, wanted);
  const kept = await apis.deleteCollection(project, root);
  return { name: wanted, collection: wanted, root, ...(kept === null ? {} : { note: `It is off the project's list, but its files were left at ${root}, as ${kept}.` }) };
};

async function findEnvironment({ collection }: OpenedCollection, wanted: string): Promise<string | undefined> {
  return (await collection.get()).environments.find(({ draft }) => draft.name.toLowerCase() === wanted.toLowerCase())?.path;
}

async function requireEnvironment(place: OpenedCollection, wanted: string): Promise<string> {
  const path = await findEnvironment(place, wanted);
  if (path) return path;
  const names = (await place.collection.get()).environments.map(({ draft }) => draft.name);
  throw new Error(`There is no environment called ${wanted}. The collection has: ${names.join(", ") || "none"}.`);
}

async function setInEnvironment({ apis: { store }, args }: Job, place: OpenedCollection, name: string): Promise<Result> {
  const { edits, collection } = place;
  const values = objectOf(args, "variables")!;
  const { secret } = args;
  // The person's choice of environment stays theirs; without one, the new one is what they want.
  const path = (await findEnvironment(place, name)) ?? (await edits.createEnvironment(name, store.environmentOf(collection.root) === null));
  const marked = (entry: EnvironmentRow) => (typeof secret === "boolean" && entry.name in values ? { ...entry, secret } : entry);
  await edited(path, (at) => edits.readEnvironment(at), (at, draft, options) => edits.saveEnvironment(at, draft, options), (draft) => ({
    ...draft,
    name: optionalString(args, "name") ?? draft.name,
    variables: withValues(draft.variables, values, (key, value) => ({ ...row(key, value), secret: false })).map(marked),
  }));
  const saved = (await collection.refresh()).environments.find((environment) => environment.path === path)!;
  return { ...(await placeOf(place)), name: saved.draft.name, environment: saved.draft.name, in_use: store.environmentOf(collection.root) === saved.draft.name };
}

/** Sets variables where the arguments say: a request, a folder, an environment, else the collection itself. */
const setVariables: Action = async (job) => {
  const { apis, project, args } = job;
  if (!objectOf(args, "variables")) throw new Error("variables is required");
  const environment = optionalString(args, "environment");
  if (environment === undefined && args["secret"] === true) throw new Error("Only an environment keeps secrets. Say which with environment.");
  if (args["request"] !== undefined) return updateRequest({ ...job, args: only(args, "collection", "request", "variables") });
  if (args["folder"] !== undefined) return updateFolder({ ...job, args: only(args, "collection", "folder", "variables") });
  const place = apis.collections.get(await ensureNamedCollection(apis.collections, project, optionalString(args, "collection")));
  if (environment !== undefined) return setInEnvironment(job, place, environment);
  await editedScope(place, place.collection.root, only(args, "variables"));
  return scopeResult(place, place.collection.root);
};

const only = (args: Args, ...keys: readonly string[]): Args => Object.fromEntries(Object.entries(args).filter(([key]) => keys.includes(key)));

const deleteEnvironment: Action = async (job) => {
  const place = await opened(job);
  const name = requireString(job.args, "environment");
  await place.edits.removeEnvironment(await requireEnvironment(place, name));
  return { ...(await placeOf(place)), name };
};

const chooseEnvironment: Action = async (job) => {
  const place = await opened(job);
  const path = await requireEnvironment(place, requireString(job.args, "environment"));
  const { name } = (await place.edits.readEnvironment(path)).draft;
  job.apis.store.chooseEnvironment(place.collection.root, name);
  // The panel shows which is in use.
  await place.collection.refresh();
  return { ...(await placeOf(place)), name };
};

export const API_ACTIONS: Readonly<Record<string, Action>> = {
  list,
  get_request: getRequest,
  add_request: addRequest,
  update_request: updateRequest,
  delete_request: deleteRequest,
  add_folder: addFolder,
  update_folder: updateFolder,
  delete_folder: deleteFolder,
  add_collection: addCollection,
  update_collection: updateCollection,
  delete_collection: deleteCollection,
  set_variables: setVariables,
  delete_environment: deleteEnvironment,
  use_environment: chooseEnvironment,
};
