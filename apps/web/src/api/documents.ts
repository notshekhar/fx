/**
 * The files open in tabs: what is typed, what is on disk, and saving one over
 * the other. A file changed elsewhere is taken over while nothing is typed;
 * otherwise saving asks which of the two to keep.
 */
import type { EnvironmentDraft, RequestDraft, ScopeDraft } from "@oren/api-client";

import { errorText } from "~/lib/errorText";

import { filesApi, type Loaded, type Saved, type SaveInput } from "./client";
import { perTab } from "./perTab";

interface DraftOf {
  readonly request: RequestDraft;
  readonly scope: ScopeDraft;
  readonly environment: EnvironmentDraft;
}

export type DocumentKind = keyof DraftOf;

export interface Document<Kind extends DocumentKind = DocumentKind> {
  readonly kind: Kind;
  readonly root: string;
  readonly path: string;
  /** Null until it is read, or when it can't be. */
  readonly draft: DraftOf[Kind] | null;
  readonly saved: DraftOf[Kind] | null;
  readonly revision: string;
  readonly saving: boolean;
  /** The file was changed elsewhere since it was read. */
  readonly conflict: boolean;
  readonly error: string | null;
}

interface FileCalls<Draft> {
  readonly read: (root: string, path: string) => Promise<Loaded<Draft>>;
  readonly save: (input: SaveInput<Draft>) => Promise<Saved<Draft>>;
}

const CALLS: { readonly [Kind in DocumentKind]: FileCalls<DraftOf[Kind]> } = {
  request: { read: filesApi.request, save: filesApi.saveRequest },
  scope: { read: filesApi.scope, save: filesApi.saveScope },
  environment: { read: filesApi.environment, save: filesApi.saveEnvironment },
};

const callsFor = <Kind extends DocumentKind>(kind: Kind) => CALLS[kind] as unknown as FileCalls<DraftOf[Kind]>;

const sameContent = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function isUnsaved(document: Document | undefined): boolean {
  return document?.draft != null && !sameContent(document.draft, document.saved);
}

/** Unsaved work outlives a restart; an environment's doesn't, as it may hold secrets. */
export const documents = perTab<Document>({
  name: "oren:api-panel-unsaved:v1",
  toStored: (document) => (document.kind !== "environment" && isUnsaved(document) ? { ...document, saving: false } : null),
});

const patch = (tabId: string, change: Partial<Document>) => documents.change(tabId, (document) => ({ ...document, ...change }));

async function read(tabId: string): Promise<void> {
  const document = documents.get(tabId);
  if (!document) return;
  try {
    const { draft, revision } = await callsFor(document.kind).read(document.root, document.path);
    // Something may have been typed meanwhile.
    if (isUnsaved(documents.get(tabId))) return;
    patch(tabId, { draft, saved: draft, revision, conflict: false, error: null });
  } catch (cause) {
    patch(tabId, { error: errorText(cause) });
  }
}

/** Reads the tab's file, unless it is there already. */
export function ensureDocument(tabId: string, kind: DocumentKind, root: string, path: string): void {
  const existing = documents.get(tabId);
  if (existing?.path === path) return;
  documents.set(tabId, { kind, root, path, draft: null, saved: null, revision: "", saving: false, conflict: false, error: null });
  void read(tabId);
}

/** After a change on disk. What is typed stays, and saving it finds the conflict. */
export function rereadDocument(tabId: string): void {
  const document = documents.get(tabId);
  if (document && !document.saving && !isUnsaved(document)) void read(tabId);
}

export function editDocument<Kind extends DocumentKind>(tabId: string, change: (draft: DraftOf[Kind]) => DraftOf[Kind]): void {
  documents.change(tabId, (document) => (document.draft ? { ...document, draft: change(document.draft as DraftOf[Kind]) } : document));
}

/** Drops what is typed and shows the file as it is. */
export async function revertDocument(tabId: string): Promise<void> {
  patch(tabId, { draft: documents.get(tabId)?.saved ?? null, conflict: false });
  await read(tabId);
}

/** Returns where the file is now, or null when it wasn't saved. `force` writes over a change made elsewhere. */
export async function saveDocument(tabId: string, force = false): Promise<string | null> {
  const document = documents.get(tabId);
  if (!document?.draft || document.saving) return null;
  const { kind, root, path, draft, revision } = document;
  patch(tabId, { saving: true, error: null });
  try {
    const answer = await callsFor(kind).save({ root, path, draft, revision, force });
    if ("conflict" in answer) {
      patch(tabId, { saving: false, conflict: true });
      return null;
    }
    documents.change(tabId, (current) => ({
      ...current,
      path: answer.path,
      // What was typed while it saved is still to be saved.
      draft: current.draft === draft ? answer.draft : current.draft,
      saved: answer.draft,
      revision: answer.revision,
      saving: false,
      conflict: false,
    }));
    return answer.path;
  } catch (cause) {
    patch(tabId, { saving: false, error: errorText(cause) });
    return null;
  }
}
