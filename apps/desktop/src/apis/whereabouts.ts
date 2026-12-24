/** Finds collections, folders and requests by the names people and agents know them by. */
import { basename } from "node:path";

import type { RequestNode, TreeNode } from "@oren/api-client";

import type { Collections, OpenedCollection } from "./collections.js";

const FIRST_COLLECTION = "API";

const isCalled = (name: string, wanted: string) => name.toLowerCase() === wanted.toLowerCase();

const listed = (names: readonly string[]) => (names.length === 0 ? "none" : names.join(", "));

/** An open collection by its name or folder; without either, the only one. */
export async function findCollection(collections: Collections, project: string, wanted: string | undefined): Promise<string> {
  const open = await collections.list(project);
  const found = wanted === undefined ? open : open.filter(({ name, root }) => isCalled(name, wanted) || root === wanted);
  if (found.length === 1) return found[0]!.root;
  const names = listed(open.map(({ name, root }) => `${name} (${root})`));
  throw new Error(wanted !== undefined && found.length === 0 ? `There is no collection called ${wanted}. The project has: ${names}.` : `Say which collection, by its name or folder. The project has: ${names}.`);
}

/** The collection to add to: one that is open, else one in the project's folder, else a new one. */
export async function ensureNamedCollection(collections: Collections, project: string, wanted: string | undefined): Promise<string> {
  const usable = (await collections.list(project)).filter(({ error }) => error === null);
  const open = wanted === undefined ? usable[0] : usable.find(({ name, root }) => isCalled(name, wanted) || root === wanted);
  if (open) return open.root;
  const { project: unopened } = await collections.suggestions(project);
  const found = wanted === undefined ? unopened[0] : unopened.find((root) => isCalled(basename(root), wanted) || root === wanted);
  return found ? collections.open(project, found) : collections.create(project, wanted ?? FIRST_COLLECTION, project);
}

const parts = (path: string) => path.split("/").map((part) => part.trim()).filter(Boolean);

/** The folder at `Users/Admin`; the collection itself for "". */
export async function findFolder({ collection }: OpenedCollection, folder: string): Promise<string> {
  let [dir, nodes]: [string, readonly TreeNode[]] = [collection.root, (await collection.get()).nodes];
  for (const name of parts(folder)) {
    const found = nodes.find((node) => node.kind === "folder" && isCalled(node.name, name));
    if (found?.kind !== "folder") throw new Error(`There is no folder ${folder} in this collection.`);
    [dir, nodes] = [found.path, found.children];
  }
  return dir;
}

/** The same, making what is missing on the way. */
export async function ensureFolder({ collection, edits }: OpenedCollection, folder: string): Promise<string> {
  let [dir, nodes]: [string, readonly TreeNode[]] = [collection.root, (await collection.get()).nodes];
  for (const name of parts(folder)) {
    const found = nodes.find((node) => node.kind === "folder" && isCalled(node.name, name));
    dir = found?.path ?? (await edits.createFolder(dir, name));
    nodes = found?.kind === "folder" ? found.children : [];
  }
  return dir;
}

export interface PlacedRequest {
  readonly request: RequestNode;
  /** Its folders, like `Users/Admin`; "" at the top. */
  readonly folder: string;
}

export function placedRequests(nodes: readonly TreeNode[], folder = ""): PlacedRequest[] {
  return nodes.flatMap((node) => (node.kind === "request" ? [{ request: node, folder }] : placedRequests(node.children, folder ? `${folder}/${node.name}` : node.name)));
}

/** A request by its file, its name, or its folders and name. */
export async function findRequest({ collection }: OpenedCollection, wanted: string): Promise<string> {
  const all = placedRequests((await collection.get()).nodes);
  const fits = ({ request: { path, name }, folder }: PlacedRequest) => path === wanted || isCalled(name, wanted) || isCalled(`${folder}/${name}`, wanted);
  const found = all.filter(fits);
  if (found.length === 1) return found[0]!.request.path;
  if (found.length === 0) throw new Error(`There is no request called ${wanted} in this collection.`);
  throw new Error(`Several requests are called ${wanted}. Name one by its file: ${listed(found.map(({ request }) => request.path))}.`);
}
