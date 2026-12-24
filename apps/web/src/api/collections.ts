/** A project's collections, read again whenever core says one changed. */
import type { Collection, Row, Variable } from "@oren/api-client";
import { useCallback, useEffect, useState } from "react";

import { errorText } from "~/lib/errorText";
import { useMachineRead } from "~/loop/machineReads";

import { collectionsApi, filesApi, onApiNews } from "./client";

export interface Collections {
  /** Null until they are read. */
  readonly collections: readonly Collection[] | null;
  readonly error: string | null;
  readonly reload: () => Promise<void>;
}

export function useCollections(project: string): Collections {
  const [collections, setCollections] = useState<readonly Collection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setCollections(await collectionsApi.list(project));
      setError(null);
    } catch (cause) {
      setError(errorText(cause));
    }
  }, [project]);
  useMachineRead(reload);
  useEffect(() => {
    const stops = [
      onApiNews("collections", (news) => void (news.project === project && reload())),
      onApiNews("changed", () => void reload()),
      onApiNews("mock", () => void reload()),
    ];
    return () => stops.forEach((stop) => stop());
  }, [project, reload]);
  return { collections, error, reload };
}

const TYPING_PAUSE_MS = 250;

/**
 * What `{{names}}` stand for in a file. `collection` is a dependency only:
 * another environment, or an edit to one, makes a new one. Null until known,
 * so nothing is marked as missing before that.
 */
export function useVariables(root: string, path: string, own: readonly Row[], collection: Collection | undefined): readonly Variable[] | null {
  const [variables, setVariables] = useState<readonly Variable[] | null>(null);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      () =>
        filesApi.variables(root, path, own).then(
          (found) => current && setVariables(found),
          // Without them the editors only lose their hints.
          () => current && setVariables(null),
        ),
      TYPING_PAUSE_MS,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [root, path, own, collection]);
  return variables;
}
