import { ArchiveIcon, ArchiveX, LoaderIcon } from "lucide-react";
import { scopeThreadRef } from "@loop/runtime/environment";
import { formatRelativeTimeLabel } from "../../../timestampFormat";
import { Button } from "../../ui/button";
import { SettingsPageContainer, SettingsRow, SettingsSection } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";
import { ProjectFavicon } from "../../ProjectFavicon";
import { type ArchivedThreadGroup, useArchivedThreadGroups } from "./useArchivedThreadGroups";
import { type ArchivedThreadActions, useArchivedThreadActions } from "./useArchivedThreadActions";

function EmptyArchive({
  isLoading: isLoadingArchive,
  error: archiveError,
}: {
  readonly isLoading: boolean;
  readonly error: string | null;
}) {
  return (
    <SettingsSection
      id={isLoadingArchive ? undefined : searchableSetting("archive").id}
      title={searchableSetting("archive").title}
    >
      <SettingsRow
        title={
          <span className="inline-flex items-center gap-2">
            {isLoadingArchive ? (
              <LoaderIcon className="size-3.5 animate-spin text-muted-foreground" />
            ) : (
              <ArchiveIcon className="size-3.5 text-muted-foreground" />
            )}
            {isLoadingArchive
              ? "Loading archived threads"
              : archiveError
                ? "Could not load archived threads"
                : "No archived threads"}
          </span>
        }
        description={
          isLoadingArchive
            ? "Checking connected environments."
            : (archiveError ?? "Archived threads will appear here.")
        }
      />
    </SettingsSection>
  );
}

function ArchivedThreadRow({
  thread,
  actions,
}: {
  readonly thread: ArchivedThreadGroup["threads"][number];
  readonly actions: ArchivedThreadActions;
}) {
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  return (
    <SettingsRow
      onContextMenu={(event) => {
        event.preventDefault();
        void actions.openMenu(threadRef, { x: event.clientX, y: event.clientY });
      }}
      title={thread.title}
      description={
        <>
          Archived {formatRelativeTimeLabel(thread.archivedAt ?? thread.createdAt)}
          {" \u00b7 Created "}
          {formatRelativeTimeLabel(thread.createdAt)}
        </>
      }
      control={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 shrink-0 cursor-pointer gap-1.5 px-2.5"
          onClick={() => void actions.unarchive(threadRef)}
        >
          <ArchiveX className="size-3.5" />
          <span>Unarchive</span>
        </Button>
      }
    />
  );
}

export function ArchivedThreadsPanel() {
  const { archivedGroups, archiveError, isLoadingArchive, refreshArchivedThreads } =
    useArchivedThreadGroups();
  const actions = useArchivedThreadActions(refreshArchivedThreads);

  return (
    <SettingsPageContainer>
      {archivedGroups.length === 0 ? (
        <EmptyArchive isLoading={isLoadingArchive} error={archiveError} />
      ) : (
        archivedGroups.map(({ project, threads: projectThreads }, index) => (
          <SettingsSection
            key={project.id}
            id={index === 0 ? searchableSetting("archive").id : undefined}
            title={project.name}
            icon={<ProjectFavicon environmentId={project.environmentId} cwd={project.cwd} />}
          >
            {projectThreads.map((thread) => (
              <ArchivedThreadRow key={thread.id} thread={thread} actions={actions} />
            ))}
          </SettingsSection>
        ))
      )}
    </SettingsPageContainer>
  );
}
