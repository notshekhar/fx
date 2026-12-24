/** Walking collections, and the explorer's tree as the flat list it draws. */
import type { Collection, FolderNode, RequestNode, TreeNode } from "@oren/api-client";

import type { TreeRow } from "~/components/workbench/RowTree";

export type ExplorerRow = TreeRow & { readonly key: string; readonly root: string } & (
    | { readonly kind: "collection"; readonly collection: Collection }
    | { readonly kind: "folder"; readonly folder: FolderNode }
    | { readonly kind: "request"; readonly request: RequestNode; /** Where it is, while searching. */ readonly place: string }
    | { readonly kind: "note"; readonly text: string; readonly tone: "muted" | "error" }
  );

/** Every request below the nodes, in order. */
export function requestsIn(nodes: readonly TreeNode[]): RequestNode[] {
  return nodes.flatMap((node) => (node.kind === "request" ? [node] : requestsIn(node.children)));
}

export function findNode(nodes: readonly TreeNode[], path: string): TreeNode | null {
  for (const node of nodes) {
    if (node.path === path) return node;
    const inside = node.kind === "folder" ? findNode(node.children, path) : null;
    if (inside) return inside;
  }
  return null;
}

/** The names of the folders around `path`, outermost first. */
export function foldersAround(nodes: readonly TreeNode[], path: string): FolderNode[] {
  for (const node of nodes) {
    if (node.kind !== "folder") continue;
    if (node.children.some((child) => child.path === path)) return [node];
    const inside = foldersAround(node.children, path);
    if (inside.length > 0) return [node, ...inside];
  }
  return [];
}

/** The nodes a run of `path` (a folder, or the collection) covers. */
export function nodesUnder(collection: Collection, path: string): readonly TreeNode[] {
  if (path === collection.root) return collection.nodes;
  const node = findNode(collection.nodes, path);
  return node?.kind === "folder" ? node.children : [];
}

function noteRow(collection: Collection, text: string, tone: "muted" | "error"): ExplorerRow {
  return { key: `${collection.root}:note`, root: collection.root, depth: 1, inert: true, kind: "note", text, tone };
}

function nodeRows(root: string, nodes: readonly TreeNode[], depth: number, expanded: ReadonlySet<string>): ExplorerRow[] {
  return nodes.flatMap((node): ExplorerRow[] => {
    if (node.kind === "request") return [{ key: node.path, root, depth, kind: "request", request: node, place: "" }];
    const open = expanded.has(node.path);
    return [{ key: node.path, root, depth, open, kind: "folder", folder: node }, ...(open ? nodeRows(root, node.children, depth + 1, expanded) : [])];
  });
}

const wordsOf = (search: string) => search.toLowerCase().split(/\s+/).filter(Boolean);

/** Requests that have every word somewhere in their folder, name, URL or docs; those with it in the name first. */
function matches(collection: Collection, words: readonly string[]): ExplorerRow[] {
  const found: { readonly row: ExplorerRow; readonly inName: boolean }[] = [];
  const walk = (nodes: readonly TreeNode[], place: string) => {
    for (const node of nodes) {
      if (node.kind === "folder") {
        walk(node.children, place ? `${place} / ${node.name}` : node.name);
        continue;
      }
      const name = node.name.toLowerCase();
      const text = `${place} ${name} ${node.method} ${node.url} ${node.about}`.toLowerCase();
      if (!words.every((word) => text.includes(word))) continue;
      const row: ExplorerRow = { key: node.path, root: collection.root, depth: 1, kind: "request", request: node, place: place || node.url };
      found.push({ row, inName: words.every((word) => name.includes(word)) });
    }
  };
  walk(collection.nodes, "");
  return [...found.filter(({ inName }) => inName), ...found.filter(({ inName }) => !inName)].map(({ row }) => row);
}

export function explorerRows(collections: readonly Collection[], expanded: ReadonlySet<string>, search: string): ExplorerRow[] {
  const words = wordsOf(search);
  return collections.flatMap((collection): ExplorerRow[] => {
    const { root, nodes, error } = collection;
    const found = words.length > 0 ? matches(collection, words) : null;
    if (found?.length === 0) return [];
    const open = found !== null || expanded.has(root);
    const head: ExplorerRow = { key: root, root, depth: 0, open, kind: "collection", collection };
    if (!open) return [head];
    if (error) return [head, noteRow(collection, error, "error")];
    if (nodes.length === 0) return [head, noteRow(collection, "No requests yet", "muted")];
    return [head, ...(found ?? nodeRows(root, nodes, 1, expanded))];
  });
}
