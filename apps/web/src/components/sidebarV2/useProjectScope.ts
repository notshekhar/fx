import { useEffect, useMemo, useState } from "react";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useThreadSelectionStore } from "../../threadSelectionStore";

// Project scope: one menu above the list. Scoping filters the list without
// making the header width depend on the number or length of project names.
export function useProjectScope(projectGroups: readonly SidebarProjectSnapshot[]) {
  const clearSelection = useThreadSelectionStore((s) => s.clearSelection);
  const [projectScopeKey, setProjectScopeKey] = useState<string | null>(null);
  const scopedProjectGroup = useMemo(
    () =>
      projectScopeKey === null
        ? null
        : (projectGroups.find((project) => project.projectKey === projectScopeKey) ?? null),
    [projectGroups, projectScopeKey],
  );
  const scopedProjectKeys = useMemo(
    () =>
      scopedProjectGroup === null
        ? null
        : new Set(
            scopedProjectGroup.memberProjectRefs.map(
              (projectRef) => `${projectRef.environmentId}:${projectRef.projectId}`,
            ),
          ),
    [scopedProjectGroup],
  );
  useEffect(() => {
    if (projectScopeKey !== null && scopedProjectGroup === null) {
      setProjectScopeKey(null);
    }
  }, [projectScopeKey, scopedProjectGroup]);
  // Scope flips drop the selection: rows selected under the old scope may be
  // hidden now, and bulk actions must never count or touch invisible rows.
  useEffect(() => {
    clearSelection();
  }, [clearSelection, projectScopeKey]);
  return { projectScopeKey, setProjectScopeKey, scopedProjectGroup, scopedProjectKeys };
}
