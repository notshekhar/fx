/**
 * What the composer's `@` and `#` menus offer besides files (t3code's context
 * mentions): `@` threads, projects and models, `#` pull requests. Each match
 * becomes a reference the agent is told about when the message is sent
 * (oren core's contextMentions.ts).
 */
import type { ContextRef } from "@loop/transcript";

export type ContextMentionGroup = "Threads" | "Projects" | "Models" | "Pull requests";

export interface ContextMention {
  readonly id: string;
  readonly ref: ContextRef;
  readonly group: ContextMentionGroup;
  readonly label: string;
  readonly description: string;
}

export interface MentionableThread {
  /** oren core's id for it (a loop session id). */
  readonly sessionId: string;
  readonly title: string;
  readonly folder: string;
}

export interface MentionableProject {
  readonly title: string;
  readonly path: string;
}

export interface MentionableModel {
  /** `<agent>/<model>`. */
  readonly id: string;
  readonly name: string;
  readonly agentName: string;
}

export interface MentionablePullRequest {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly headRef: string;
  readonly author: string | null;
}

/** How many of each kind the `@` menu shows, so files still fit below them. */
const PER_GROUP = 4;
/** `#` lists only pull requests, so it can show more. */
const PULL_REQUEST_LIMIT = 8;

/** Every word of the query appears in one of the texts (case-insensitive). */
function matches(query: string, ...texts: string[]): boolean {
  const haystack = texts.join(" ").toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

function basename(path: string): string {
  return path.replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) ?? path;
}

export function searchThreadMentions(
  threads: readonly MentionableThread[],
  query: string,
  currentSessionId: string | null,
): ContextMention[] {
  return threads
    .filter((thread) => thread.sessionId !== currentSessionId && matches(query, thread.title))
    .slice(0, PER_GROUP)
    .map((thread) => ({
      id: `context:thread:${thread.sessionId}`,
      ref: { kind: "thread", value: thread.sessionId, params: {} },
      group: "Threads",
      label: thread.title,
      description: basename(thread.folder),
    }));
}

export function searchProjectMentions(projects: readonly MentionableProject[], query: string): ContextMention[] {
  return projects
    .filter((project) => matches(query, project.title, basename(project.path)))
    .slice(0, PER_GROUP)
    .map((project) => ({
      id: `context:project:${project.path}`,
      ref: { kind: "project", value: project.path, params: {} },
      group: "Projects",
      label: project.title,
      description: project.path,
    }));
}

/** t3code: `@opus`, or `@opus:claude` to pick the agent too. */
export function searchModelMentions(models: readonly MentionableModel[], query: string): ContextMention[] {
  const [modelQuery = "", agentQuery = ""] = query.split(":", 2);
  return models
    .filter((model) => matches(modelQuery, model.name, model.id) && matches(agentQuery, model.agentName, model.id))
    .slice(0, PER_GROUP)
    .map((model) => ({
      id: `context:model:${model.id}`,
      ref: { kind: "model", value: model.id, params: {} },
      group: "Models",
      label: model.name,
      description: model.agentName,
    }));
}

/** t3code: digits match by number, a word searches the titles. */
export function searchPullRequestMentions(pullRequests: readonly MentionablePullRequest[], query: string): ContextMention[] {
  const byNumber = /^\d+$/.test(query);
  return pullRequests
    .filter((pr) => (byNumber ? String(pr.number).startsWith(query) : matches(query, pr.title, pr.headRef, pr.author ?? "")))
    .slice(0, PULL_REQUEST_LIMIT)
    .map((pr) => ({
      id: `context:pr:${pr.number}`,
      ref: { kind: "pr", value: String(pr.number), params: { url: pr.url, branch: pr.headRef } },
      group: "Pull requests",
      label: `#${pr.number} ${pr.title}`,
      description: pr.headRef,
    }));
}
