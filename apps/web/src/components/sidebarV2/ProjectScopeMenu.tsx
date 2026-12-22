import { ChevronDownIcon, EllipsisIcon, FolderPlusIcon } from "lucide-react";
import { ZedFolder } from "../icons/zed";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { ProjectFavicon } from "../ProjectFavicon";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { SidebarMenuButton } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { useProjectScope } from "./useProjectScope";
import { useProjectSettingsTarget } from "./useProjectSettings";

const SCOPE_ITEM_CLASS =
  "h-8 min-h-8 px-1 py-0 text-sm font-medium [&>span:last-child]:flex [&>span:last-child]:min-w-0 [&>span:last-child]:items-center [&>span:last-child]:gap-2";

function ProjectScopeItem(props: {
  project: SidebarProjectSnapshot;
  onProjectActions: ReturnType<typeof useProjectSettingsTarget>["handleProjectActions"];
}) {
  const { project } = props;
  return (
    <MenuRadioItem value={project.projectKey} closeOnClick className={SCOPE_ITEM_CLASS}>
      <ProjectFavicon
        environmentId={project.environmentId}
        cwd={project.workspaceRoot}
        className="size-4 shrink-0"
      />
      <span className="min-w-0 truncate text-sm">{project.displayName}</span>
      <button
        type="button"
        aria-label={`Project actions for ${project.displayName}`}
        title={`Project actions for ${project.displayName}`}
        className="ml-auto inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground/80 outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          props.onProjectActions(event, project);
        }}
      >
        <EllipsisIcon className="size-3.5" />
      </button>
    </MenuRadioItem>
  );
}

/** Which project the list is narrowed to, with each project's settings one click away. */
export function ProjectScopeMenu(props: {
  projectGroups: readonly SidebarProjectSnapshot[];
  scope: ReturnType<typeof useProjectScope>;
  settingsTarget: ReturnType<typeof useProjectSettingsTarget>;
}) {
  const { projectScopeKey, scopedProjectGroup, setProjectScopeKey } = props.scope;
  const { handleProjectActions, projectScopeMenuOpen, setProjectScopeMenuOpen } =
    props.settingsTarget;
  return (
    <Menu open={projectScopeMenuOpen} onOpenChange={setProjectScopeMenuOpen}>
      <MenuTrigger
        render={
          <SidebarMenuButton
            aria-label="Filter threads by project"
            className="min-w-0 flex-1 ps-[calc(var(--sidebar-row-content-inset)-1px)] focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
          />
        }
      >
        {scopedProjectGroup ? (
          <ProjectFavicon
            environmentId={scopedProjectGroup.environmentId}
            cwd={scopedProjectGroup.workspaceRoot}
            className="size-4 shrink-0"
          />
        ) : (
          <ZedFolder className="size-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate">
          {scopedProjectGroup?.displayName ?? "All projects"}
        </span>
        <ChevronDownIcon className="-mr-px size-4 shrink-0" />
      </MenuTrigger>
      <MenuPopup align="start" className="w-(--anchor-width)">
        <MenuRadioGroup
          value={projectScopeKey ?? "all"}
          onValueChange={(value) =>
            setProjectScopeKey(value === "all" ? null : (value as string))
          }
        >
          <MenuRadioItem value="all" closeOnClick className={SCOPE_ITEM_CLASS}>
            <ZedFolder className="size-4 shrink-0" />
            <span className="min-w-0 truncate text-sm">All projects</span>
          </MenuRadioItem>
          {props.projectGroups.map((project) => (
            <ProjectScopeItem
              key={project.projectKey}
              project={project}
              onProjectActions={handleProjectActions}
            />
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

export function NewProjectButton({ onAddProject }: { onAddProject: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <SidebarMenuButton
            size="icon"
            className="relative shrink-0 focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar"
            onClick={onAddProject}
            type="button"
            aria-label="New project"
          />
        }
      >
        <FolderPlusIcon />
        <span
          className="pointer-events-none absolute left-1/2 top-1/2 size-[max(100%,3rem)] -translate-1/2 pointer-fine:hidden"
          aria-hidden="true"
        />
      </TooltipTrigger>
      <TooltipPopup side="right">New project</TooltipPopup>
    </Tooltip>
  );
}
