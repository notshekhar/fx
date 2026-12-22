import type { EnvironmentId } from "@loop/contracts";
import { FolderPlusIcon } from "lucide-react";
import {
  type CommandPaletteActionItem,
  type CommandPaletteView,
  ITEM_ICON_CLASS,
} from "../CommandPalette.logic";
import type { SourceControlReadiness } from "../sourceControlReadiness";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  type AddProjectRemoteSource,
  type AddProjectRemoteSourceReadiness,
  remoteProjectSourceIcon,
  remoteProjectSourceLabel,
  remoteProjectSourcePathHint,
  sortAddProjectProviderSources,
} from "./addProjectSources";

function SetupRequiredBadge({ hint, onClick }: { hint: string | null; onClick: () => void }) {
  return (
    <span className="ml-auto">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              size="xs"
              className="h-5 rounded-[.25rem] px-1.5 text-[10px] text-warning-foreground"
              onClick={onClick}
            >
              Setup Required
            </Button>
          }
        />
        <TooltipPopup align="end" side="left">
          {hint ?? "Open Settings -> Source Control to configure this provider."}
        </TooltipPopup>
      </Tooltip>
    </span>
  );
}

/** What adding a project from each source does. */
export interface AddProjectSourceActions {
  readonly browse: (environmentId: EnvironmentId) => Promise<void>;
  readonly clone: (environmentId: EnvironmentId, source: AddProjectRemoteSource) => void;
  readonly openSettings: () => void;
}

function remoteSourceItem(
  environmentId: EnvironmentId,
  source: AddProjectRemoteSource,
  readiness: SourceControlReadiness,
  actions: AddProjectSourceActions,
): CommandPaletteActionItem {
  const label = remoteProjectSourceLabel(source);
  const title = source === "url" ? "Git URL" : `${label} repository`;
  const description =
    source === "url"
      ? "Clone from a remote URL"
      : `Clone ${label} ${remoteProjectSourcePathHint(source)}`;
  const icon = remoteProjectSourceIcon(source, ITEM_ICON_CLASS);
  const searchTerms = ["clone", "remote", "repository", "repo", "git", label];

  if (!readiness.ready) {
    return {
      kind: "action",
      value: `action:add-project:${environmentId}:${source}:not-ready`,
      searchTerms: [...searchTerms, "setup required"],
      title,
      description,
      disabled: true,
      icon,
      titleTrailingContent: (
        <SetupRequiredBadge hint={readiness.hint} onClick={actions.openSettings} />
      ),
      run: async () => {},
    };
  }

  return {
    kind: "action",
    value: `action:add-project:${environmentId}:${source}`,
    searchTerms,
    title,
    description,
    icon,
    keepOpen: true,
    run: async () => {
      actions.clone(environmentId, source);
    },
  };
}

/** The ways to add a project on one machine. */
export function buildAddProjectSourceGroups(
  environmentId: EnvironmentId,
  readinessBySource: AddProjectRemoteSourceReadiness,
  actions: AddProjectSourceActions,
): CommandPaletteView["groups"] {
  const localFolder: CommandPaletteActionItem = {
    kind: "action",
    value: `action:add-project:${environmentId}:local`,
    searchTerms: ["local", "folder", "directory", "browse"],
    title: "Local folder",
    description: "Browse a folder on disk",
    icon: <FolderPlusIcon className={ITEM_ICON_CLASS} />,
    keepOpen: true,
    run: async () => {
      await actions.browse(environmentId);
    },
  };
  const orderedSources: ReadonlyArray<AddProjectRemoteSource> = [
    "url",
    ...sortAddProjectProviderSources(readinessBySource),
  ];

  return [
    {
      value: `sources:${environmentId}`,
      label: "Sources",
      items: [
        localFolder,
        ...orderedSources.map((source) =>
          remoteSourceItem(environmentId, source, readinessBySource[source], actions),
        ),
      ],
    },
  ];
}
