/**
 * Settings → Import, as oren core reports it (`import.*`,
 * apps/desktop/src/core/imports.ts): an agent's own past conversations, page
 * by page, and bringing one into oren as a thread.
 */
import { useCallback, useEffect, useState } from "react";

import { loopCall } from "./transport";

export interface ImportableSession {
  readonly sessionId: string;
  readonly cwd: string;
  readonly title: string | null;
  readonly updatedAt: string | null;
  /** The oren thread it already is. */
  readonly threadId?: string;
  /** The oren project its folder already is, as that project spells the path. */
  readonly project?: string;
}

/** An oren project: a folder with threads in it (`session.projects`). */
export interface OrenProject {
  readonly cwd: string;
  readonly count: number;
  readonly updatedAt: number;
}

export function listProjects(): Promise<readonly OrenProject[]> {
  return loopCall<readonly OrenProject[]>("session.projects");
}

interface ImportablePage {
  readonly supported: boolean;
  readonly sessions: readonly ImportableSession[];
  readonly nextCursor?: string;
}

export interface ImportableList {
  readonly supported: boolean;
  readonly sessions: readonly ImportableSession[];
  readonly nextCursor: string | undefined;
}

/** One agent's past conversations; `loadMore` appends the next page, `importSession` puts one in a project and resolves with the thread. */
export function useImportable(agentId: string | null) {
  const [list, setList] = useState<ImportableList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!agentId) return;
    let current = true;
    setList(null);
    setError(null);
    loopCall<ImportablePage>("import.sessions", { agentId }).then(
      (page) => current && setList({ supported: page.supported, sessions: page.sessions, nextCursor: page.nextCursor }),
      (cause: unknown) => current && setError(cause instanceof Error ? cause.message : String(cause)),
    );
    return () => {
      current = false;
    };
  }, [agentId]);

  const loadMore = useCallback(async () => {
    if (!agentId || !list?.nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await loopCall<ImportablePage>("import.sessions", { agentId, cursor: list.nextCursor });
      setList({ supported: true, sessions: [...list.sessions, ...page.sessions], nextCursor: page.nextCursor });
    } finally {
      setLoadingMore(false);
    }
  }, [agentId, list]);

  const importSession = useCallback(
    async (session: ImportableSession, project: string): Promise<string> => {
      const { sessionId } = await loopCall<{ sessionId: string }>("import.session", {
        agentId,
        sessionId: session.sessionId,
        cwd: session.cwd,
        project,
        ...(session.title ? { title: session.title } : {}),
      });
      setList((current) =>
        current && {
          ...current,
          sessions: current.sessions.map((row) => (row.sessionId === session.sessionId ? { ...row, threadId: sessionId } : row)),
        },
      );
      return sessionId;
    },
    [agentId],
  );

  return { list, error, loadingMore, loadMore, importSession };
}
