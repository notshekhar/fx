import { Editor } from "@pierre/diffs/editor";
import { useEffect, useMemo } from "react";
import type {
  FileCommentAnnotationGroup,
  FileCommentLineAnnotation,
} from "../fileCommentAnnotations";
import { FileSaveCoordinator } from "../fileSaveCoordinator";
import { setProjectFileQueryData } from "../projectFilesQueryState";
import type { EditableFileSurfaceProps } from "./types";
import type { FileComments } from "./useFileComments";

/** Pierre's editor for one file: what is typed goes to the saver, and comments follow it. */
export function useFileEditor({
  environmentId,
  cwd,
  relativePath,
  saveCoordinator,
  followEdit,
}: Pick<EditableFileSurfaceProps, "environmentId" | "cwd" | "relativePath"> & {
  saveCoordinator: FileSaveCoordinator;
  followEdit: FileComments["followEdit"];
}) {
  const editor = useMemo(
    () =>
      new Editor<FileCommentAnnotationGroup>({
        persistState: true,
        persistStateStorage: "inMemory",
        onChange: (file, nextLineAnnotations) => {
          setProjectFileQueryData(environmentId, cwd, relativePath, file.contents);
          saveCoordinator.change(file.contents);
          if (nextLineAnnotations) {
            followEdit(file.contents, nextLineAnnotations as FileCommentLineAnnotation[]);
          }
        },
      }),
    [cwd, environmentId, followEdit, relativePath, saveCoordinator],
  );

  useEffect(
    () => () => {
      editor.cleanUp();
    },
    [editor],
  );
  return editor;
}
