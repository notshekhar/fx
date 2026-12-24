/** Making and removing requests and folders, from wherever the panel offers it. */
import type { RequestDraft } from "@oren/api-client";
import { useMemo } from "react";

import { filesApi } from "~/api/client";

import { attempt, useApiPanel } from "./panelContext";

export function useFileActions() {
  const { workspace, reload, ask } = useApiPanel();
  return useMemo(() => {
    const show = async (root: string, dir: string, path: string) => {
      workspace.setExpanded([root, dir], true);
      workspace.open({ kind: "request", root, path }, true);
      await reload();
    };
    return {
      createRequest: (root: string, dir: string, content: { type: string } | { draft: RequestDraft }) =>
        attempt("make the request", async () => show(root, dir, (await filesApi.createRequest(root, dir, content)).path)),
      createFolder: (root: string, dir: string) =>
        attempt("make the folder", async () => {
          const { path } = await filesApi.createFolder(root, dir);
          workspace.setExpanded([root, dir], true);
          // Its settings are where it gets its name.
          workspace.open({ kind: "scope", root, path }, true);
          await reload();
        }),
      duplicate: (root: string, path: string) =>
        attempt("duplicate it", async () => {
          workspace.open({ kind: "request", root, path: (await filesApi.duplicate(root, path)).path }, true);
          await reload();
        }),
      remove: (root: string, path: string, name: string, isFolder: boolean) =>
        ask({
          title: `Delete ${name}?`,
          body: isFolder ? "The folder and every request in it go to the trash." : "Its file goes to the trash.",
          action: "Delete",
          onConfirm: () =>
            void attempt("delete it", async () => {
              await filesApi.remove(root, path);
              workspace.closeWithin(path);
              await reload();
            }),
        }),
    };
  }, [workspace, reload, ask]);
}

export type FileActions = ReturnType<typeof useFileActions>;
