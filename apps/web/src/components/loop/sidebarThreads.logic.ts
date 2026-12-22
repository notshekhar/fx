/**
 * What a thread is DOING, for the sidebars that sort by it.
 *
 * The `projects` and `focused` sidebars both answer the same question before
 * they draw anything — is this thread waiting on me, working, merely recent, or
 * settled — so the answer lives here once. The `threads` sidebar (upstream's)
 * has its own richer machinery and does not come through this file.
 *
 * Nothing here is new information. Every field was already on the thread shell
 * and already used by the command palette's status dot; the sidebars simply
 * never read it, which is why a thread blocked on an approval used to look
 * exactly like an idle one.
 *
 * Kept out of the components so the ordering rules can be tested without a
 * router, an atom registry or a clock.
 */
import type { EnvironmentId, ProjectId, ThreadId, ThreadKind } from "@loop/contracts";
import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { effectiveSettled } from "@loop/runtime/state/thread-settled";

import { folderName } from "../settings/folderLabel";
import { resolveThreadStatusPill, type ThreadStatusPill } from "../Sidebar.logic";
import { descendantsOf, nestThreadRows, pinnedFirst, placementOf } from "./sidebarThreadFamily.logic";

/**
 * Which section a thread belongs in.
 *
 * Ordered by how much of your attention the thread is asking for, which is
 * also the order the sections render in.
 */
export type SidebarThreadState = "needs-you" | "working" | "recent" | "settled";

export interface SidebarThreadRow {
  // Branded, like the project row's ids: a row hands these straight back to
  // `scopeThreadRef` to act on the thread, so widening them to `string` would
  // only move the cast into every menu handler.
  readonly id: ThreadId;
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly title: string;
  readonly branch: string | null;
  readonly worktreePath: string | null;
  readonly updatedAt: string;
  readonly state: SidebarThreadState;
  /** The dot and label, or null for a thread with nothing to report. */
  readonly status: ThreadStatusPill | null;
  /** How long it has been asking, for the "needs you" ordering. */
  readonly waitingSince: number;
  /** What kind of child thread it is; null for a thread you started yourself. */
  readonly kind: ThreadKind | null;
  readonly parentId: ThreadId | null;
  /** ISO time it was pinned; null while it is not. */
  readonly pinnedAt: string | null;
  /** Its child threads, newest first — see sidebarThreadFamily.logic.ts. */
  readonly children: readonly SidebarThreadRow[];
}

export interface SidebarThreadSections {
  /** Cross-project, newest pin first; a pinned thread shows here and nowhere else. */
  readonly pinned: readonly SidebarThreadRow[];
  readonly needsYou: readonly SidebarThreadRow[];
  readonly working: readonly SidebarThreadRow[];
  readonly recent: readonly SidebarThreadRow[];
  readonly settled: readonly SidebarThreadRow[];
}

export interface SidebarThreadOptions {
  /** ISO now, passed in rather than read, so tests are not clock-dependent. */
  readonly now: string;
  readonly autoSettleAfterDays: number | null;
  /** Last-visited stamps by scoped thread key — drives "completed, unseen". */
  readonly lastVisitedAtByKey?: Readonly<Record<string, string>>;
}

/** The key `uiStateStore` files last-visited stamps under. */
export function threadVisitKey(environmentId: string, threadId: string): string {
  return `${environmentId}:${threadId}`;
}

/**
 * Is this thread asking the user a question?
 *
 * Approvals and user input are explicit asks. A finished plan is the third:
 * loop stops and waits for you to accept it, and a plan nobody looks at is the
 * cheapest way to lose an hour.
 */
export function threadNeedsYou(thread: EnvironmentThreadShell, status: ThreadStatusPill | null): boolean {
  if (thread.hasPendingApprovals || thread.hasPendingUserInput) return true;
  return status?.label === "Plan Ready";
}

export function threadIsWorking(thread: EnvironmentThreadShell): boolean {
  return thread.session?.status === "running" || thread.session?.status === "starting";
}

/**
 * One thread, classified.
 *
 * The order of the checks is the whole rule: an ask outranks a live session,
 * because a running thread needs nothing from you and a blocked one needs you
 * now. Settled is asked last, and `effectiveSettled` already refuses to settle
 * anything blocked or running — so a settled row is genuinely finished with.
 */
export function classifySidebarThread(
  thread: EnvironmentThreadShell,
  options: SidebarThreadOptions,
): SidebarThreadRow {
  const lastVisitedAt = options.lastVisitedAtByKey?.[threadVisitKey(thread.environmentId, thread.id)];
  const status = resolveThreadStatusPill({
    thread: { ...thread, ...(lastVisitedAt === undefined ? {} : { lastVisitedAt }) },
  });
  const state: SidebarThreadState = threadNeedsYou(thread, status)
    ? "needs-you"
    : threadIsWorking(thread)
      ? "working"
      : effectiveSettled(thread, {
            now: options.now,
            autoSettleAfterDays: options.autoSettleAfterDays,
          })
        ? "settled"
        : "recent";

  // A thread has been waiting since its last turn ended — that is the moment it
  // stopped and asked. Falling back to updatedAt keeps the ordering total.
  const waitingSinceRaw = thread.latestTurn?.completedAt ?? thread.updatedAt;
  const waitingSince = Date.parse(waitingSinceRaw);

  return {
    id: thread.id,
    environmentId: thread.environmentId,
    projectId: thread.projectId,
    title: thread.title.trim() || "Untitled",
    branch: thread.branch,
    worktreePath: thread.worktreePath,
    updatedAt: thread.updatedAt,
    state,
    status,
    waitingSince: Number.isFinite(waitingSince) ? waitingSince : 0,
    kind: thread.parentThreadId && thread.threadKind ? thread.threadKind : null,
    parentId: thread.parentThreadId && thread.threadKind ? thread.parentThreadId : null,
    pinnedAt: thread.pinnedAt ?? null,
    children: [],
  };
}

const byRecency = (left: SidebarThreadRow, right: SidebarThreadRow): number =>
  Date.parse(right.updatedAt) - Date.parse(left.updatedAt);

/**
 * Every non-archived thread, split into its sections.
 *
 * Archived threads are dropped outright rather than sorted into a shelf: they
 * are archived, and the Archive settings page is where they live.
 *
 * "Needs you" is ordered oldest-ask FIRST, which is the one list here that does
 * not run newest-first. A question that has been waiting an hour is more urgent
 * than one asked a minute ago, and burying it under the newest ask is how a
 * thread gets forgotten in the first place.
 *
 * Only top-level rows are sorted into sections; child threads ride under their
 * parent, which is placed by the busiest thread in its family.
 */
export function buildSidebarThreadSections(
  threads: readonly EnvironmentThreadShell[],
  options: SidebarThreadOptions,
): SidebarThreadSections {
  const needsYou: { row: SidebarThreadRow; waitingSince: number }[] = [];
  const working: SidebarThreadRow[] = [];
  const recent: SidebarThreadRow[] = [];
  const settled: SidebarThreadRow[] = [];

  const rows = threads
    .filter((thread) => thread.archivedAt === null)
    .map((thread) => classifySidebarThread(thread, options));
  const roots = nestThreadRows(rows);
  for (const row of roots) {
    if (row.pinnedAt !== null) continue;
    const placement = placementOf(row);
    if (placement.state === "needs-you") needsYou.push({ row, waitingSince: placement.waitingSince });
    else if (placement.state === "working") working.push(row);
    else if (placement.state === "settled") settled.push(row);
    else recent.push(row);
  }

  return {
    pinned: pinnedFirst(roots),
    needsYou: needsYou
      .toSorted((left, right) => left.waitingSince - right.waitingSince)
      .map((entry) => entry.row),
    working: working.toSorted(byRecency),
    recent: recent.toSorted(byRecency),
    settled: settled.toSorted(byRecency),
  };
}

/**
 * The open threads in one list, newest activity first, working or not.
 *
 * Working is a status, not a place: a thread starting a turn moving to a
 * "Working" group, and back when it ends, made rows jump out from under the
 * pointer. The row's own status label says it is working.
 */
export function openThreadsByRecency(
  ...groups: readonly (readonly SidebarThreadRow[])[]
): SidebarThreadRow[] {
  return groups.flat().toSorted(byRecency);
}

/**
 * What a collapsed project row says about the threads inside it.
 *
 * A folder is only as calm as its loudest thread, so the rollup carries the
 * most urgent state rather than a total — a count of eleven tells you nothing
 * about whether one of them is stuck waiting for you.
 */
export interface ProjectRollup {
  readonly needsYou: number;
  readonly working: number;
  /** Threads that are neither archived nor settled — the "live" count. */
  readonly openCount: number;
  readonly lastActivity: number;
}

export function rollupForProject(
  sections: SidebarThreadSections,
  projectId: string,
): ProjectRollup {
  let needsYou = 0;
  let working = 0;
  let openCount = 0;
  let lastActivity = 0;
  // Each thread counts by its OWN state: a parent placed in "Needs you" for
  // its child's sake is one ask, not two.
  const everyRow = [
    ...sections.needsYou,
    ...sections.working,
    ...sections.recent,
    ...sections.settled,
  ].flatMap((row) => [row, ...descendantsOf(row)]);
  for (const row of everyRow) {
    if (row.projectId !== projectId) continue;
    if (row.state === "needs-you") needsYou++;
    if (row.state === "working") working++;
    if (row.state !== "settled") openCount++;
    const updated = Date.parse(row.updatedAt);
    if (Number.isFinite(updated) && updated > lastActivity) lastActivity = updated;
  }
  return { needsYou, working, openCount, lastActivity };
}

/** The rows of one project, in section order, for the sidebars that nest. */
export function sectionsForProject(
  sections: SidebarThreadSections,
  projectId: string,
  /** The project's machine. A project id is a folder, the same on every
   * machine paired, so without this one project shows every machine's threads. */
  environmentId?: string,
): SidebarThreadSections {
  return sectionsWhere(
    sections,
    (row) =>
      row.projectId === projectId &&
      (environmentId === undefined || row.environmentId === environmentId),
  );
}

export interface SidebarProjectRef {
  readonly id: string;
  readonly environmentId: string;
}

/**
 * The project and its checkouts on the other machines: the folders of the same
 * name there. To the person it is one project, wherever a thread of it runs.
 */
export function projectOnEveryMachine<P extends SidebarProjectRef & { readonly workspaceRoot: string }>(
  project: P,
  projects: readonly P[],
): P[] {
  const name = folderName(project.workspaceRoot).toLowerCase();
  const elsewhere = projects.filter(
    (other) =>
      other.environmentId !== project.environmentId &&
      folderName(other.workspaceRoot).toLowerCase() === name,
  );
  return [project, ...elsewhere];
}

/** The rows of several projects as one list. */
export function sectionsForProjects(
  sections: SidebarThreadSections,
  projects: readonly SidebarProjectRef[],
): SidebarThreadSections {
  return sectionsWhere(sections, (row) =>
    projects.some(({ id, environmentId }) => row.projectId === id && row.environmentId === environmentId),
  );
}

/** Pinned threads stay whole: they are kept in reach from every project. */
function sectionsWhere(
  sections: SidebarThreadSections,
  belongs: (row: SidebarThreadRow) => boolean,
): SidebarThreadSections {
  const mine = (rows: readonly SidebarThreadRow[]) => rows.filter(belongs);
  return {
    pinned: sections.pinned,
    needsYou: mine(sections.needsYou),
    working: mine(sections.working),
    recent: mine(sections.recent),
    settled: mine(sections.settled),
  };
}
