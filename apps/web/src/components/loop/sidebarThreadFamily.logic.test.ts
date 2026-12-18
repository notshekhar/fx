import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { describe, expect, it } from "vite-plus/test";

import { childAttention } from "./sidebarThreadFamily.logic";
import {
  buildSidebarThreadSections,
  rollupForProject,
  sectionsForProject,
  type SidebarThreadRow,
} from "./sidebarThreads.logic";

const NOW = "2026-12-18T12:00:00.000Z";
const OPTIONS = { now: NOW, autoSettleAfterDays: null } as const;

/** An idle thread; each case sets only the fields it is about. Cast for the same
 * reason as sidebarThreads.logic.test.ts: the shell's ids are branded. */
function thread(overrides: Record<string, unknown> & { id: string }): EnvironmentThreadShell {
  return {
    environmentId: "env-1",
    projectId: "proj-fx",
    title: overrides.id,
    modelSelection: null,
    runtimeMode: "local",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    latestTurn: null,
    createdAt: "2026-12-18T10:00:00.000Z",
    updatedAt: "2026-12-18T11:00:00.000Z",
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    session: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    ...overrides,
  } as unknown as EnvironmentThreadShell;
}

const child = (id: string, parent: string, overrides: Record<string, unknown> = {}) =>
  thread({ id, parentThreadId: parent, threadKind: "subthread", ...overrides });

const ids = (rows: readonly SidebarThreadRow[]) => rows.map((row) => row.id);
const build = (threads: EnvironmentThreadShell[]) => buildSidebarThreadSections(threads, OPTIONS);

describe("child threads in the sidebar", () => {
  it("hangs subthreads and branches under their parent, not beside it", () => {
    const sections = build([
      thread({ id: "parent" }),
      child("sub", "parent"),
      thread({ id: "branch", parentThreadId: "parent", threadKind: "branch" }),
    ]);
    expect(ids(sections.recent)).toEqual(["parent"]);
    const parent = sections.recent[0]!;
    expect(ids(parent.children).toSorted()).toEqual(["branch", "sub"]);
    expect(parent.children.find((row) => row.id === "sub")?.kind).toBe("subthread");
    expect(parent.children.find((row) => row.id === "branch")?.kind).toBe("branch");
  });

  it("nests a subthread's own subthread a level deeper", () => {
    const sections = build([thread({ id: "a" }), child("b", "a"), child("c", "b")]);
    expect(ids(sections.recent)).toEqual(["a"]);
    expect(ids(sections.recent[0]!.children)).toEqual(["b"]);
    expect(ids(sections.recent[0]!.children[0]!.children)).toEqual(["c"]);
  });

  it("orders siblings newest first", () => {
    const sections = build([
      thread({ id: "parent" }),
      child("old", "parent", { updatedAt: "2026-12-18T09:00:00.000Z" }),
      child("new", "parent", { updatedAt: "2026-12-18T11:30:00.000Z" }),
    ]);
    expect(ids(sections.recent[0]!.children)).toEqual(["new", "old"]);
  });

  it("shows a child at the top level when its parent is archived", () => {
    const sections = build([
      thread({ id: "parent", archivedAt: "2026-12-18T11:00:00.000Z" }),
      child("orphan", "parent"),
    ]);
    expect(ids(sections.recent)).toEqual(["orphan"]);
  });

  it("shows a child at the top level when its parent is not in the list at all", () => {
    expect(ids(build([child("orphan", "gone")]).recent)).toEqual(["orphan"]);
  });

  it("matches a parent on the same machine only", () => {
    const sections = build([
      thread({ id: "parent", environmentId: "devbox" }),
      child("sub", "parent", { environmentId: "mac" }),
    ]);
    expect(ids(sections.recent).toSorted()).toEqual(["parent", "sub"]);
  });

  it("breaks a parent loop instead of hiding the threads in it", () => {
    const sections = build([child("a", "b"), child("b", "a")]);
    expect(ids(sections.recent).toSorted()).toEqual(["a", "b"]);
  });

  it("lifts a settled parent into 'Needs you' while its subthread is asking", () => {
    const sections = build([
      thread({ id: "parent", settledOverride: "settled", settledAt: NOW }),
      child("asking", "parent", { hasPendingApprovals: true }),
    ]);
    expect(ids(sections.needsYou)).toEqual(["parent"]);
    expect(sections.settled).toHaveLength(0);
    expect(childAttention(sections.needsYou[0]!)).toBe("needs-you");
  });

  it("says a folded parent has a child at work", () => {
    const sections = build([thread({ id: "parent" }), child("busy", "parent", { session: { status: "running" } })]);
    expect(ids(sections.working)).toEqual(["parent"]);
    expect(childAttention(sections.working[0]!)).toBe("working");
  });

  it("counts every thread in a folder's rollup once, children included", () => {
    const sections = build([
      thread({ id: "parent" }),
      child("asking", "parent", { hasPendingApprovals: true }),
      child("busy", "parent", { session: { status: "running" } }),
    ]);
    const rollup = rollupForProject(sections, "proj-fx");
    expect(rollup.needsYou).toBe(1);
    expect(rollup.working).toBe(1);
    expect(rollup.openCount).toBe(3);
  });
});

describe("pinned threads", () => {
  it("lists pinned threads in their own section, newest pin first", () => {
    const sections = build([
      thread({ id: "first", pinnedAt: "2026-12-18T08:00:00.000Z" }),
      thread({ id: "second", pinnedAt: "2026-12-18T09:00:00.000Z" }),
      thread({ id: "plain" }),
    ]);
    expect(ids(sections.pinned)).toEqual(["second", "first"]);
    expect(ids(sections.recent)).toEqual(["plain"]);
  });

  it("shows a pinned thread only under Pinned, even when it needs you", () => {
    const sections = build([thread({ id: "pinned", pinnedAt: NOW, hasPendingApprovals: true })]);
    expect(ids(sections.pinned)).toEqual(["pinned"]);
    expect(sections.needsYou).toHaveLength(0);
    expect(sectionsForProject(sections, "proj-fx").recent).toHaveLength(0);
  });

  it("keeps a pinned parent's children under it", () => {
    const sections = build([thread({ id: "parent", pinnedAt: NOW }), child("sub", "parent")]);
    expect(ids(sections.pinned)).toEqual(["parent"]);
    expect(ids(sections.pinned[0]!.children)).toEqual(["sub"]);
  });

  it("takes a pinned child out from under its parent", () => {
    const sections = build([thread({ id: "parent" }), child("sub", "parent", { pinnedAt: NOW })]);
    expect(ids(sections.pinned)).toEqual(["sub"]);
    expect(sections.recent[0]!.children).toHaveLength(0);
  });

  it("drops an archived pinned thread", () => {
    const sections = build([thread({ id: "gone", pinnedAt: NOW, archivedAt: NOW })]);
    expect(sections.pinned).toHaveLength(0);
  });
});
