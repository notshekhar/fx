/** A tab's file: reading it, typing in it and saving it. */
import { useEffect, useMemo } from "react";

import { type Document, type DocumentKind, documents, editDocument, ensureDocument, isUnsaved, rereadDocument, revertDocument, saveDocument } from "~/api/documents";
import type { ApiTab } from "~/api/workspaceStore";

import { useApiPanel } from "./panelContext";

export type FileTab = Extract<ApiTab, { path: string }>;

export function useDocument<Kind extends DocumentKind>(tab: FileTab, kind: Kind) {
  const { workspace, reload } = useApiPanel();
  const { id, root, path } = tab;
  useEffect(() => {
    ensureDocument(id, kind, root, path);
    // It may have changed on disk while the tab wasn't on screen.
    rereadDocument(id);
  }, [id, kind, root, path]);
  const document = documents.useTab(id) as Document<Kind> | undefined;

  const actions = useMemo(() => {
    const save = async (force = false) => {
      const saved = await saveDocument(id, force);
      if (saved === null) return;
      // A request's file is named after it.
      workspace.movedTo(id, saved);
      await reload();
    };
    return {
      edit: (change: Partial<NonNullable<Document<Kind>["draft"]>>) => {
        editDocument<Kind>(id, (draft) => ({ ...draft, ...change }));
        workspace.keep(id);
      },
      save,
      revert: () => revertDocument(id),
    };
  }, [id, workspace, reload]);
  return { document, unsaved: isUnsaved(document), ...actions };
}
