/**
 * Where a thread hangs in the sidebar: under its parent, or pinned to the top.
 *
 * oren threads can have children — subthreads an agent started and branches you
 * made from a message (docs/oren/subthreads.md). A child sits under its parent
 * rather than beside it, so a parent and the work it handed off read as one
 * thing. A child whose parent is not in the list (archived, deleted, or older
 * than the page the sidebar holds) stands on its own instead of vanishing.
 *
 * A pinned thread leaves its project for the Pinned section; a pinned child
 * goes with it rather than staying folded under a parent you did not pin.
 */
import type { SidebarThreadRow, SidebarThreadState } from "./sidebarThreads.logic";

/** Most urgent first: the order the sections render in. */
const URGENCY: readonly SidebarThreadState[] = ["needs-you", "working", "recent", "settled"];

const rowKey = (row: { environmentId: string; id: string }) => `${row.environmentId}:${row.id}`;

const byRecency = (left: SidebarThreadRow, right: SidebarThreadRow): number =>
  Date.parse(right.updatedAt) - Date.parse(left.updatedAt);

/**
 * The key of the row `row` nests under, or null when it stands on its own.
 * A chain that loops back on itself is broken at the row that closes it, so a
 * bad parent link can never hide a thread.
 */
function parentKeyOf(row: SidebarThreadRow, byKey: ReadonlyMap<string, SidebarThreadRow>): string | null {
  if (row.parentId === null || row.pinnedAt !== null) return null;
  const parentKey = rowKey({ environmentId: row.environmentId, id: row.parentId });
  const seen = new Set([rowKey(row)]);
  for (let key: string | null = parentKey; key !== null; ) {
    if (seen.has(key)) return null;
    seen.add(key);
    const ancestor = byKey.get(key);
    if (!ancestor) return key === parentKey ? null : parentKey;
    key =
      ancestor.parentId === null || ancestor.pinnedAt !== null
        ? null
        : rowKey({ environmentId: ancestor.environmentId, id: ancestor.parentId });
  }
  return parentKey;
}

/** The top-level rows, each carrying its children (newest first), recursively. */
export function nestThreadRows(rows: readonly SidebarThreadRow[]): SidebarThreadRow[] {
  const byKey = new Map(rows.map((row) => [rowKey(row), row] as const));
  const childrenOf = new Map<string, SidebarThreadRow[]>();
  const roots: SidebarThreadRow[] = [];
  for (const row of rows) {
    const parentKey = parentKeyOf(row, byKey);
    if (parentKey === null) {
      roots.push(row);
      continue;
    }
    const siblings = childrenOf.get(parentKey);
    if (siblings) siblings.push(row);
    else childrenOf.set(parentKey, [row]);
  }
  const withChildren = (row: SidebarThreadRow): SidebarThreadRow => {
    const children = childrenOf.get(rowKey(row));
    return children ? { ...row, children: children.map(withChildren).toSorted(byRecency) } : row;
  };
  return roots.map(withChildren);
}

/** Every row under `row`, depth first, not counting `row` itself. */
export function descendantsOf(row: SidebarThreadRow): SidebarThreadRow[] {
  return row.children.flatMap((child) => [child, ...descendantsOf(child)]);
}

/** The most urgent state among `rows`, or null for none. */
function mostUrgent(rows: readonly SidebarThreadRow[]): SidebarThreadState | null {
  let best: number | null = null;
  for (const row of rows) {
    const rank = URGENCY.indexOf(row.state);
    if (best === null || rank < best) best = rank;
  }
  return best === null ? null : URGENCY[best]!;
}

/**
 * What a collapsed parent should still say about its children: an ask or live
 * work under it. Null when its children need nothing.
 */
export function childAttention(row: SidebarThreadRow): "needs-you" | "working" | null {
  const state = mostUrgent(descendantsOf(row));
  return state === "needs-you" || state === "working" ? state : null;
}

/**
 * Which section a top-level row goes in, and how long it has been asking.
 *
 * A parent is only as calm as its busiest child — the same rule the folder
 * rollup follows — so a settled parent whose subthread is waiting on you moves
 * up to "Needs you" rather than hiding it inside the settled shelf.
 */
export function placementOf(row: SidebarThreadRow): {
  readonly state: SidebarThreadState;
  readonly waitingSince: number;
} {
  const family = [row, ...descendantsOf(row)];
  const state = mostUrgent(family) ?? row.state;
  if (state !== "needs-you") return { state, waitingSince: row.waitingSince };
  const asking = family.filter((member) => member.state === "needs-you");
  return { state, waitingSince: Math.min(...asking.map((member) => member.waitingSince)) };
}

/** The pinned rows, the newest pin first. */
export function pinnedFirst(rows: readonly SidebarThreadRow[]): SidebarThreadRow[] {
  return rows
    .filter((row) => row.pinnedAt !== null)
    .toSorted((left, right) => Date.parse(right.pinnedAt!) - Date.parse(left.pinnedAt!));
}
