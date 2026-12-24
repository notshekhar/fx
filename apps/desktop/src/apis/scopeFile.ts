/** Collection and folder files, environments and `.env`. */
import { filledRows, type EnvironmentDraft, type ScopeDraft } from "@oren/api-client";

import { at, bare, isTrue, itemsOf, list, mapOr, put, putIn, string, textOf, YamlFile } from "./yaml.js";
import { readAuth, readRow, readRows, readScripts, writeAuth, writeRow, writeRows, writeScripts } from "./yamlRows.js";

/** A collection without auth has none; a folder without it takes its parent's. */
export type ScopeKind = "collection" | "folder";
const DEFAULT_AUTH = { collection: "none", folder: "inherit" } as const;

export function readScope({ root }: YamlFile, kind: ScopeKind, fallbackName: string): ScopeDraft {
  const shared = at(root, "request");
  return {
    name: textOf(at(root, "info", "name")) ?? fallbackName,
    headers: readRows(at(shared, "headers")),
    variables: readRows(at(shared, "variables")),
    auth: readAuth(at(shared, "auth"), DEFAULT_AUTH[kind]),
    scripts: readScripts(at(shared, "scripts")),
  };
}

export function scopeSeq({ root }: YamlFile): number {
  return Number.parseInt(textOf(at(root, "info", "seq")) ?? "", 10) || 0;
}

export function writeScope({ root }: YamlFile, kind: ScopeKind, scope: ScopeDraft): void {
  putIn(root, "info", "name", string(scope.name, at(root, "info", "name")));
  if (kind === "folder" && !at(root, "info", "type")) putIn(root, "info", "type", string("folder"));
  const shared = mapOr(at(root, "request"));
  put(shared, "headers", writeRows(at(shared, "headers"), scope.headers));
  put(shared, "variables", writeRows(at(shared, "variables"), scope.variables));
  put(shared, "auth", writeAuth(at(shared, "auth"), scope.auth, DEFAULT_AUTH[kind]));
  put(shared, "scripts", writeScripts(at(shared, "scripts"), scope.scripts));
  put(root, "request", shared.items.length === 0 ? undefined : shared);
}

export function readEnvironment({ root }: YamlFile, fallbackName: string): EnvironmentDraft {
  return {
    name: textOf(at(root, "name")) ?? fallbackName,
    variables: itemsOf(at(root, "variables")).map((node, origin) => ({ ...readRow(node, origin), secret: isTrue(at(node, "secret")) })),
  };
}

/** A secret's value never goes into the file, which is shared; oren keeps it (store/apiCollections.ts). */
export function writeEnvironment({ root }: YamlFile, { name, variables }: EnvironmentDraft): void {
  put(root, "name", string(name, at(root, "name")));
  const rows = list(at(root, "variables"), filledRows(variables), (entry, row) => {
    writeRow(entry, row);
    if (row.secret) put(entry, "value", undefined);
    put(entry, "secret", row.secret ? bare(true, at(entry, "secret")) : undefined);
  });
  put(root, "variables", rows);
}

export function parseDotenv(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([^#=\s][^=]*?)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values[match[1]!] = match[2]!.replace(/^(["'])(.*)\1$/, "$2");
  }
  return values;
}
