import { PlusIcon } from "lucide-react";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";

/** Says why the list is empty, and offers a first project when there is none. */
export function EmptyThreadList(props: {
  hasProjects: boolean;
  scopedProjectGroup: SidebarProjectSnapshot | null;
  onAddProject: () => void;
}) {
  const { scopedProjectGroup } = props;
  return (
    <div className="flex flex-col items-center gap-2 px-2 py-6 text-center text-xs text-muted-foreground/80">
      {!props.hasProjects ? (
        <>
          <span>No projects yet</span>
          <button
            type="button"
            onClick={props.onAddProject}
            className="inline-flex items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-[11px] font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
          >
            <PlusIcon className="-mx-0.5 size-3" />
            Add project
          </button>
        </>
      ) : scopedProjectGroup ? (
        `No threads in ${scopedProjectGroup.displayName} yet`
      ) : (
        "No threads yet"
      )}
    </div>
  );
}
