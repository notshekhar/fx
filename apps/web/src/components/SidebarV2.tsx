import { useAtomValue } from "@effect/atom-react";
import { useCallback } from "react";
import { isDesktopShell } from "../env";
import { useThreadActions } from "../hooks/useThreadActions";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { openCommandPalette } from "../commandPaletteBus";
import { useEnvironments, usePrimaryEnvironmentId } from "../state/environments";
import { environmentServerConfigsAtom } from "../state/server";
import { SearchResults } from "./sidebarV2/SearchResults";
import { useSidebarRoute } from "./sidebarV2/useSidebarRoute";
import { useSidebarProjects, useThreadLookups } from "./sidebarV2/useSidebarProjects";
import { useProjectScope } from "./sidebarV2/useProjectScope";
import { useProjectRemoval } from "./sidebarV2/useProjectRemoval";
import { useProjectSettings, useProjectSettingsTarget } from "./sidebarV2/useProjectSettings";
import { useThreadPartition } from "./sidebarV2/useThreadPartition";
import { useThreadSearch } from "./sidebarV2/useThreadSearch";
import { useSettledTail } from "./sidebarV2/useSettledTail";
import { useSnoozedShelf } from "./sidebarV2/useSnoozedShelf";
import { useLiveSidebar, useOrderedThreads } from "./sidebarV2/useLiveSidebar";
import { useThreadClick, useThreadNavigation } from "./sidebarV2/useThreadNavigation";
import { useJumpHints, useThreadJumpKeys } from "./sidebarV2/useJumpHints";
import { useThreadRename } from "./sidebarV2/useThreadRename";
import { useParkThreads } from "./sidebarV2/useParkThreads";
import { useThreadCopy } from "./sidebarV2/useThreadCopy";
import { useThreadMenu } from "./sidebarV2/useThreadMenu";
import { ThreadList } from "./sidebarV2/ThreadList";
import { EmptyThreadList } from "./sidebarV2/EmptyThreadList";
import { ThreadSearchBox } from "./sidebarV2/ThreadSearchBox";
import { NewThreadButton } from "./sidebarV2/NewThreadButton";
import { NewProjectButton, ProjectScopeMenu } from "./sidebarV2/ProjectScopeMenu";
import { ProjectSettingsDialog } from "./sidebarV2/ProjectSettingsDialog";
import { SidebarContent, SidebarGroup } from "./ui/sidebar";
import { SidebarChromeFooter, SidebarChromeHeader } from "./sidebar/SidebarChrome";
import { ComputerPicker } from "./sidebar/ComputerPicker";
import { useScopedSidebarEntities } from "./sidebar/useComputerScope";

/** Wires the thread list's data, handlers and dialogs; each part lives in sidebarV2/. */
export default function SidebarV2() {
  "use no memo"; // Row labels read the clock, so the list must render whenever the sidebar does.
  // The chosen computer's projects and threads (ComputerPicker).
  const { projects, threads } = useScopedSidebarEntities();
  const newThreadContext = useHandleNewThread();
  const openAddProjectCommandPalette = useCallback(
    () => openCommandPalette({ open: "add-project" }),
    [],
  );
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const serverConfigs = useAtomValue(environmentServerConfigsAtom);
  const { routeTarget, routeThreadKey } = useSidebarRoute();
  const { environmentLabelById, projectGroups, projectGroupingSettings } = useSidebarProjects({
    projects,
    threads,
    environments,
    primaryEnvironmentId,
  });
  const lookups = useThreadLookups(projects, projectGroups, environmentLabelById);
  const scope = useProjectScope(projectGroups);
  const { projectScopeKey, scopedProjectGroup, scopedProjectKeys } = scope;

  const { activeThreads, handleChangeRequestState, settledThreads, snoozedThreads, snoozeNow } =
    useThreadPartition({ threads, scopedProjectKeys, serverConfigs });
  const settledTail = useSettledTail({
    settledThreads,
    projectScopeKey,
    scopedProjectGroup,
    environments,
    routeThreadKey,
  });
  const snoozedShelf = useSnoozedShelf(snoozedThreads, routeThreadKey);
  const { orderedThreadKeys, threadByKey } = useOrderedThreads(
    activeThreads,
    snoozedShelf.visibleSnoozedThreads,
    settledTail.renderedSettledThreads,
  );
  const liveRef = useLiveSidebar({
    routeThreadKey,
    orderedThreadKeys,
    threadByKey,
    settledThreads,
    snoozedThreads,
    handleNewThread: newThreadContext.handleNewThread,
  });

  const navigateToThread = useThreadNavigation();
  const handleThreadClick = useThreadClick(liveRef, navigateToThread);
  const search = useThreadSearch(
    { activeThreads, snoozedThreads, settledThreads },
    navigateToThread,
  );
  const rename = useThreadRename();
  const threadActions = useThreadActions();
  const park = useParkThreads(liveRef, navigateToThread, threadActions);
  const copy = useThreadCopy();
  const handleThreadContextMenu = useThreadMenu({
    liveRef,
    serverConfigs,
    projectCwdByKey: lookups.projectCwdByKey,
    park,
    copy,
    threadActions,
    startThreadRename: rename.startThreadRename,
  });
  useThreadJumpKeys({ orderedThreadKeys, threadByKey, routeThreadKey, navigateToThread });
  const jumpHints = useJumpHints(orderedThreadKeys);

  const settingsTarget = useProjectSettingsTarget();
  const { renameProjectMember, updateProjectGroupingPreference } =
    useProjectSettings(projectGroupingSettings);
  const handleRemoveProjectMembers = useProjectRemoval(threads, routeTarget);

  const threadCount = activeThreads.length + snoozedThreads.length + settledThreads.length;
  return (
    <>
      <SidebarChromeHeader isDesktopShell={isDesktopShell} />
      <SidebarContent
        className="gap-0"
        fixedHeader={
          <SidebarGroup className="gap-1 p-[var(--sidebar-content-inset)]">
            <ComputerPicker />
            <div className="flex items-center gap-1">
              <ThreadSearchBox search={search} />
              <NewThreadButton
                newThreadContext={newThreadContext}
                projectGroupCount={projectGroups.length}
                disabled={projects.length === 0}
              />
            </div>
            {projectGroups.length > 0 ? (
              <div className="flex items-center gap-1">
                <ProjectScopeMenu
                  projectGroups={projectGroups}
                  scope={scope}
                  settingsTarget={settingsTarget}
                />
                <NewProjectButton onAddProject={openAddProjectCommandPalette} />
              </div>
            ) : null}
          </SidebarGroup>
        }
      >
        <SidebarGroup className="ps-[calc(var(--sidebar-content-inset)+1px)] pe-[var(--sidebar-content-inset)] pb-1 pt-0">
          {search.isSearching ? (
            <SearchResults search={search} lookups={lookups} routeThreadKey={routeThreadKey} />
          ) : (
            <ThreadList
              rowContext={{
                serverConfigs,
                lookups,
                snoozeNow,
                routeThreadKey,
                primaryEnvironmentId,
                jumpHints,
                rename,
                park,
                onThreadClick: handleThreadClick,
                onThreadActivate: navigateToThread,
                onContextMenu: handleThreadContextMenu,
                onChangeRequestState: handleChangeRequestState,
              }}
              activeThreads={activeThreads}
              snoozedThreads={snoozedThreads}
              settledThreads={settledThreads}
              snoozedShelf={snoozedShelf}
              settledTail={settledTail}
            />
          )}
          {!search.isSearching && threadCount === 0 ? (
            <EmptyThreadList
              hasProjects={projects.length > 0}
              scopedProjectGroup={scopedProjectGroup}
              onAddProject={openAddProjectCommandPalette}
            />
          ) : null}
        </SidebarGroup>
      </SidebarContent>
      <ProjectSettingsDialog
        target={settingsTarget.projectActionsTarget}
        onClose={() => settingsTarget.setProjectActionsTarget(null)}
        projectGroupingSettings={projectGroupingSettings}
        onCopyPath={(path) => copy.copyPathToClipboard(path, { path })}
        onRename={renameProjectMember}
        onGroupingChange={updateProjectGroupingPreference}
        onRemove={handleRemoveProjectMembers}
      />
      <SidebarChromeFooter />
    </>
  );
}
