/**
 * Artifacts: pages, documents, diagrams and code an agent made through oren's
 * MCP server (`artifact_create` / `artifact_update`), kept in oren's database.
 *
 * Loaded over `artifact.list` / `artifact.get` and kept live by the
 * `artifact` part core sends on the event stream whenever one is made or
 * changed (seq 0: it is news, not part of any transcript).
 */
import { useEffect, useMemo, useState } from "react";

import { hostOfEnvironment } from "./machineHost";
import { loopCall, onLoopEvent, type LoopEvent } from "./transport";

/** Mirrors `ARTIFACT_KINDS` in apps/desktop/src/store/artifacts.ts. */
const ARTIFACT_KINDS = ["html", "markdown", "code", "svg", "mermaid"] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export interface Artifact {
  readonly id: string;
  /** The thread that made it: oren's session id — what `loopSessionIdFor(threadId)` returns, not the route's thread id. */
  readonly sessionId: string;
  /** The folder it belongs to; every thread working there shares it. */
  readonly cwd: string;
  readonly title: string;
  readonly kind: ArtifactKind;
  readonly language: string | null;
  readonly content: string;
  readonly version: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export function isArtifactKind(value: unknown): value is ArtifactKind {
  return typeof value === "string" && (ARTIFACT_KINDS as readonly string[]).includes(value);
}

function isArtifact(value: unknown): value is Artifact {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    typeof row.sessionId === "string" &&
    typeof row.cwd === "string" &&
    typeof row.title === "string" &&
    isArtifactKind(row.kind) &&
    typeof row.content === "string" &&
    typeof row.version === "number"
  );
}

/** The artifact a live `artifact` part carries, or null for every other event. */
export function artifactFromEvent(event: LoopEvent): Artifact | null {
  const part = event.part as { type?: unknown; data?: unknown } | null | undefined;
  if (part?.type !== "artifact") return null;
  return isArtifact(part.data) ? part.data : null;
}

/**
 * The later of two copies of one artifact.
 *
 * A load and an event can cross: `artifact.get` read v2 from the database
 * while the v3 event was already on its way. Versions only go up, so the
 * higher one is the truth whichever arrived last.
 */
export function newerArtifact(current: Artifact | null, incoming: Artifact): Artifact {
  return current && current.version > incoming.version ? current : incoming;
}

/** A thread's list with one artifact added or replaced in place (oldest first, as core lists them). */
export function upsertArtifact(list: readonly Artifact[], artifact: Artifact): readonly Artifact[] {
  const index = list.findIndex((entry) => entry.id === artifact.id);
  if (index < 0) return [...list, artifact];
  const next = newerArtifact(list[index]!, artifact);
  if (next === list[index]) return list;
  return list.map((entry, at) => (at === index ? next : entry));
}

interface Live<T> {
  readonly value: T | null;
  readonly loading: boolean;
  readonly error: string | null;
}

/** Folds one live artifact into what a hook holds; returns `current` when it does not apply. */
type ApplyArtifact<T> = (current: T | null, artifact: Artifact, key: string) => T | null;

interface ArtifactSource<T> {
  readonly load: (key: string) => Promise<T>;
  readonly listen: typeof onLoopEvent;
}

/**
 * Load once per key, then follow `artifact` events.
 *
 * Subscribed before the load starts, and events that land while it is in
 * flight are held and replayed onto its answer — otherwise an update that
 * raced the first read would be lost until the next one.
 */
function useLiveArtifacts<T>(
  key: string | null,
  { load, listen }: ArtifactSource<T>,
  apply: ApplyArtifact<T>,
): Live<T> {
  const [live, setLive] = useState<Live<T>>({ value: null, loading: key !== null, error: null });

  useEffect(() => {
    setLive({ value: null, loading: key !== null, error: null });
    if (key === null) return;
    let cancelled = false;
    let pending: Artifact[] | null = [];
    const off = listen((event) => {
      const artifact = artifactFromEvent(event);
      if (!artifact) return;
      if (pending) {
        pending.push(artifact);
        return;
      }
      setLive((current) => {
        const value = apply(current.value, artifact, key);
        return value === current.value ? current : { ...current, value };
      });
    });
    load(key).then(
      (loaded) => {
        if (cancelled) return;
        const value = (pending ?? []).reduce<T | null>((acc, artifact) => apply(acc, artifact, key), loaded);
        pending = null;
        setLive({ value, loading: false, error: null });
      },
      (cause: unknown) => {
        if (cancelled) return;
        pending = null;
        setLive({ value: null, loading: false, error: cause instanceof Error ? cause.message : String(cause) });
      },
    );
    return () => {
      cancelled = true;
      off();
    };
  }, [key, load, listen, apply]);

  return live;
}

const applyToFolder: ApplyArtifact<readonly Artifact[]> = (list, artifact, cwd) =>
  artifact.cwd === cwd ? upsertArtifact(list ?? [], artifact) : list;

const artifactSource: ArtifactSource<Artifact> = {
  load: (id) => loopCall<Artifact>("artifact.get", { id }),
  listen: onLoopEvent,
};

const applyToArtifact: ApplyArtifact<Artifact> = (current, artifact, id) =>
  artifact.id === id ? newerArtifact(current, artifact) : current;

const NO_ARTIFACTS: readonly Artifact[] = [];

/** A folder's artifacts, whichever of its threads made them, oldest first, live. */
export function useFolderArtifacts(
  cwd: string | null,
  environmentId: string | null,
): {
  readonly artifacts: readonly Artifact[];
  readonly loading: boolean;
  readonly error: string | null;
} {
  // The folder's own machine only: two machines can have a folder at the same path.
  const source = useMemo<ArtifactSource<readonly Artifact[]>>(() => {
    const host = hostOfEnvironment(environmentId);
    return { load: (folder) => host.call("artifact.list", { cwd: folder }), listen: host.onEvent };
  }, [environmentId]);
  const { value, loading, error } = useLiveArtifacts(cwd, source, applyToFolder);
  return { artifacts: value ?? NO_ARTIFACTS, loading, error };
}

/** One artifact, following every update the agent makes to it. */
export function useArtifact(id: string | null): {
  readonly artifact: Artifact | null;
  readonly loading: boolean;
  readonly error: string | null;
} {
  const { value, loading, error } = useLiveArtifacts(id, artifactSource, applyToArtifact);
  return { artifact: value, loading, error };
}
