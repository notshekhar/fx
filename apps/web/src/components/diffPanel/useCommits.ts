/**
 * The diff panel's Commits source: the newest local commits of the folder on
 * screen, and the patch of the one picked — read from oren core (`git.commits`,
 * `git.commitPatch`) on the folder's machine. The contract has no RPC for these.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { hostOfEnvironment } from "../../loop/machineHost";

export interface CommitSummary {
  readonly sha: string;
  readonly subject: string;
  readonly author: string;
  readonly date: string;
}

interface Loaded<T> {
  readonly data: T | undefined;
  readonly error: string | null;
  readonly isPending: boolean;
  readonly refresh: () => void;
}

/** One core call, re-run when its key changes or `refresh` is called. */
function useCoreRead<T>(key: string | null, read: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string | null; data?: T; error: string | null }>({ key: null, error: null });
  const [revision, setRevision] = useState(0);
  // Rebuilt every render; the key says when it means something new.
  const readRef = useRef(read);
  readRef.current = read;
  useEffect(() => {
    if (key === null) return;
    let current = true;
    readRef.current().then(
      (data) => current && setState({ key, data, error: null }),
      (error: unknown) => current && setState({ key, error: error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      current = false;
    };
  }, [key, revision]);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const fresh = state.key === key;
  return { data: fresh ? state.data : undefined, error: fresh ? state.error : null, isPending: key !== null && !fresh, refresh };
}

/** The repository commits are read from: a folder, and the machine it is on. */
export interface CommitRepository {
  readonly environmentId: string | null;
  readonly cwd: string | undefined;
}

export function useCommitList({ environmentId, cwd }: CommitRepository, enabled: boolean): Loaded<readonly CommitSummary[]> {
  return useCoreRead(enabled && cwd ? `commits:${environmentId}:${cwd}` : null, () =>
    hostOfEnvironment(environmentId).call<CommitSummary[]>("git.commits", { cwd }),
  );
}

export function useCommitPatch({ environmentId, cwd }: CommitRepository, sha: string | null, ignoreWhitespace: boolean): Loaded<string> {
  return useCoreRead(cwd && sha ? `patch:${environmentId}:${cwd}:${sha}:${ignoreWhitespace}` : null, async () => {
    const { diff } = await hostOfEnvironment(environmentId).call<{ diff: string }>("git.commitPatch", { cwd, sha, ignoreWhitespace });
    return diff;
  });
}
