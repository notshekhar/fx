/**
 * The `@` and `#` menus' threads, projects, models and pull requests, for the
 * composer's current trigger (composerContextMentions.ts does the matching).
 */
import type { ServerProvider } from "@loop/contracts";
import { useEffect, useMemo, useState } from "react";

import { loopSessionIdFor } from "../../loop/handlers/dispatch";
import { hostOfEnvironment } from "../../loop/machineHost";
import { useProjects, useThreadShells } from "../../state/entities";
import type { ComposerTrigger } from "../../composer-logic";
import {
  searchModelMentions,
  searchProjectMentions,
  searchPullRequestMentions,
  searchThreadMentions,
  type ContextMention,
  type MentionablePullRequest,
} from "./composerContextMentions";

/** How many open PRs `#` reads; `gh` lists newest first. */
const PULL_REQUEST_FETCH_LIMIT = 50;
/** How long a folder's PR list is reused before `#` reads it again. */
const PULL_REQUEST_TTL_MS = 60_000;

const pullRequestCache = new Map<string, { readonly at: number; readonly items: readonly MentionablePullRequest[] }>();

export function useComposerContextMentions(input: {
  readonly trigger: ComposerTrigger | null;
  readonly cwd: string | null;
  /** The machine `cwd` is on. */
  readonly environmentId: string;
  readonly providers: readonly ServerProvider[];
  readonly currentSessionId: string | null;
}): { readonly items: ContextMention[]; readonly isLoading: boolean } {
  const { trigger, cwd, providers, currentSessionId } = input;
  const threads = useThreadShells();
  const projects = useProjects();
  const pullRequests = usePullRequests(trigger?.kind === "pull-request" ? cwd : null, input.environmentId);

  const items = useMemo(() => {
    if (trigger?.kind === "pull-request") return searchPullRequestMentions(pullRequests.items, trigger.query);
    if (trigger?.kind !== "path") return [];
    const query = trigger.query;
    const newestFirst = [...threads].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    return [
      ...searchThreadMentions(
        newestFirst.map((thread) => ({ sessionId: loopSessionIdFor(thread.id), title: thread.title, folder: thread.projectId })),
        query,
        currentSessionId,
      ),
      ...searchProjectMentions(
        projects.map((project) => ({ title: project.title, path: project.workspaceRoot })),
        query,
      ),
      ...searchModelMentions(
        providers
          .filter((provider) => provider.enabled)
          .flatMap((provider) =>
            provider.models.map((model) => ({
              id: model.slug,
              name: model.name,
              agentName: provider.displayName ?? provider.driver,
            })),
          ),
        query,
      ),
    ];
  }, [currentSessionId, projects, providers, pullRequests.items, threads, trigger]);

  return { items, isLoading: trigger?.kind === "pull-request" && pullRequests.isLoading };
}

/** The folder's open pull requests through `gh`, read when `#` opens; none without a repository. */
function usePullRequests(cwd: string | null, environmentId: string): { readonly items: readonly MentionablePullRequest[]; readonly isLoading: boolean } {
  const key = cwd ? `${environmentId}:${cwd}` : null;
  const cached = key ? pullRequestCache.get(key) : undefined;
  const listPullRequests = hostOfEnvironment(environmentId).sourceControl()?.listPullRequests;
  const [state, setState] = useState<{ readonly key: string | null; readonly items: readonly MentionablePullRequest[] }>({
    key: null,
    items: [],
  });
  const fresh = cached !== undefined && Date.now() - cached.at < PULL_REQUEST_TTL_MS;

  useEffect(() => {
    if (!cwd || !key || fresh || !listPullRequests) return;
    let live = true;
    void listPullRequests({ cwd, state: "open", limit: PULL_REQUEST_FETCH_LIMIT }).then((result) => {
      const items = result.ok
        ? result.value.map((pr) => ({
            number: pr.number,
            title: pr.title,
            url: pr.url,
            headRef: pr.headRef,
            author: pr.author?.login ?? null,
          }))
        : [];
      pullRequestCache.set(key, { at: Date.now(), items });
      if (live) setState({ key, items });
    });
    return () => {
      live = false;
    };
  }, [cwd, key, fresh, listPullRequests]);

  if (!key || !listPullRequests) return { items: [], isLoading: false };
  if (cached) return { items: cached.items, isLoading: false };
  return { items: state.key === key ? state.items : [], isLoading: state.key !== key };
}
