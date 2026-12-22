import { ITEM_ICON_CLASS } from "../CommandPalette.logic";
import { type AddProjectCloneFlow, remoteProjectSourceIcon } from "./addProjectSources";

/** The repository about to be cloned, above the list of places to put it. */
export function RepositoryContext(props: { flow: AddProjectCloneFlow | null }) {
  const addProjectCloneFlow = props.flow;
  if (addProjectCloneFlow?.step !== "confirm") {
    return null;
  }
  const { repository, repositoryInput, remoteUrl, source } = addProjectCloneFlow;
  return (
    <div className="p-2 pb-0">
      <div className="px-2 py-1.5 font-medium text-muted-foreground text-xs">Repository</div>
      <div className="flex min-h-8 items-center gap-2 rounded-sm px-2 py-1.5">
        {remoteProjectSourceIcon(source, ITEM_ICON_CLASS)}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-foreground text-sm">
            {repository?.nameWithOwner ?? repositoryInput}
          </span>
          <span className="truncate text-muted-foreground/85 text-xs">
            {repository?.url ?? remoteUrl}
          </span>
        </span>
      </div>
    </div>
  );
}
