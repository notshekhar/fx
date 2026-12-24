/** Keeps deleting a folder or collection from taking files along that aren't requests. */
import { readdir, realpath } from "node:fs/promises";
import { basename, join } from "node:path";

import { isUnder, type OpenCollection } from "./openCollection.js";
import { FOLDER_FILE } from "./scan.js";

const FINDER_FILE = ".DS_Store";
const MAX_NAMED = 3;

async function filesIn(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => (entry.isDirectory() ? filesIn(join(dir, entry.name)) : [join(dir, entry.name)])))).flat();
}

/** What is in a folder of a collection besides the collection's own files. */
async function otherFiles(collection: OpenCollection, dir: string): Promise<string | null> {
  const { requests, folders, environments, markerPath } = await collection.refresh();
  const own = new Set([markerPath, ...requests.keys(), ...[...folders.keys()].map((folder) => join(folder, FOLDER_FILE)), ...environments.map(({ path }) => path)]);
  const others = (await filesIn(dir)).filter((path) => !own.has(path) && basename(path) !== FINDER_FILE).map((path) => path.slice(dir.length + 1));
  if (others.length === 0) return null;
  const more = others.length - MAX_NAMED;
  return others.slice(0, MAX_NAMED).join(", ") + (more > 0 ? ` and ${more} more` : "");
}

/** Refuses a folder with files of someone else's in it. */
export async function requireOnlyRequests(collection: OpenCollection, dir: string): Promise<void> {
  const others = await otherFiles(collection, dir);
  if (others !== null) throw new Error(`This folder also holds files that aren't requests (${others}), so it isn't deleted. Delete its requests one by one, or ask the person to delete the folder.`);
}

/** Why a collection's files shouldn't be deleted with it, or null. */
export async function whyKept(collection: OpenCollection, project: string): Promise<string | null> {
  const { root } = collection;
  const gone = await realpath(root).then(() => false, () => true);
  if (gone) return "its folder is already gone";
  if (!isUnder(root, await realpath(project))) return "its folder isn't inside the project's";
  const others = await otherFiles(collection, root);
  return others === null ? null : `its folder also holds other files (${others})`;
}
