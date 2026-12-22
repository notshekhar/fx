import { memo } from "react";
import { cn } from "~/lib/utils";
import { ZedThread } from "../icons/zed";
import type { SidebarThreadSummary } from "../../types";
import { ProjectFavicon } from "../ProjectFavicon";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { Tooltip, TooltipProvider, TooltipTrigger } from "../ui/tooltip";
import { threadKeyOf, threadProjectKey } from "./threadKeys";
import { threadTimeLabel } from "./threadTimeLabels";
import { SidebarV2ThreadTooltip } from "./ThreadTooltip";
import { useThreadDetails } from "./useThreadDetails";
import type { ThreadLookups } from "./useSidebarProjects";
import type { ThreadSearch } from "./useThreadSearch";

const SidebarV2SearchResultRow = memo(function SidebarV2SearchResultRow(props: {
  thread: SidebarThreadSummary;
  projectCwd: string | null;
  projectTitle: string | null;
  environmentLabel: string | null;
  providerEntryByInstanceId: ReadonlyMap<string, ProviderInstanceEntry>;
  isHighlighted: boolean;
  isRouteActive: boolean;
  resultId: string;
  onHighlight: () => void;
  onSelect: () => void;
}) {
  const { thread } = props;
  const details = useThreadDetails(props);
  return (
    <li role="presentation" className="list-none">
      <Tooltip>
        <TooltipTrigger
          // Same details tooltip as the regular rows: a search hit is still a thread,
          // and the hover card is how you disambiguate identically-titled results.
          render={
            <button
              id={props.resultId}
              type="button"
              role="option"
              // aria-activedescendant options: focus stays on the search input,
              // which owns all keyboard interaction for the listbox.
              tabIndex={-1}
              aria-selected={props.isHighlighted}
              aria-current={props.isRouteActive ? "page" : undefined}
              aria-label={
                props.projectTitle ? `${thread.title}, ${props.projectTitle}` : thread.title
              }
              onMouseMove={props.onHighlight}
              onClick={props.onSelect}
              className={cn(
                "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left text-sm outline-none",
                props.isHighlighted || props.isRouteActive
                  ? "bg-sidebar-row-active text-sidebar-foreground"
                  : "text-sidebar-muted-foreground/80 hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
              )}
            />
          }
        >
          <ProjectFavicon
            environmentId={thread.environmentId}
            cwd={props.projectCwd ?? ""}
            className="size-4 shrink-0"
            fallbackIcon={ZedThread}
          />
          <span className="min-w-0 flex-1 truncate">{thread.title}</span>
          <span className="shrink-0 text-xs text-muted-foreground/80 tabular-nums">
            {threadTimeLabel(thread)}
          </span>
        </TooltipTrigger>
        <SidebarV2ThreadTooltip
          thread={thread}
          projectTitle={props.projectTitle}
          projectCwd={props.projectCwd}
          environmentLabel={props.environmentLabel}
          driverKind={details.driverKind}
          modelInstanceId={details.modelInstanceId}
          modelLabel={details.modelLabel}
          branchMismatch={details.branchMismatch}
        />
      </Tooltip>
    </li>
  );
});

/** The threads whose title matches the search, in place of the regular list. */
export function SearchResults(props: {
  search: ThreadSearch;
  lookups: ThreadLookups;
  routeThreadKey: string | null;
}) {
  const { lookups, routeThreadKey, search } = props;
  if (search.results.length === 0) {
    return (
      <p role="status" className="px-2 py-6 text-center text-xs text-sidebar-muted-foreground">
        No threads found
      </p>
    );
  }
  return (
    <TooltipProvider
      key="sidebar-thread-search-tooltips-150"
      delay={150}
      closeDelay={0}
      timeout={400}
    >
      <ul
        id="sidebar-thread-search-results"
        role="listbox"
        aria-label="Thread search results"
        className="flex flex-col gap-px"
      >
        {search.results.map((thread, index) => {
          const threadKey = threadKeyOf(thread);
          return (
            <SidebarV2SearchResultRow
              key={threadKey}
              thread={thread}
              projectCwd={lookups.projectCwdByKey.get(threadProjectKey(thread)) ?? null}
              projectTitle={lookups.projectDisplayNameByKey.get(threadProjectKey(thread)) ?? null}
              environmentLabel={lookups.environmentLabelById.get(thread.environmentId) ?? null}
              providerEntryByInstanceId={lookups.providerEntryByInstanceId}
              isHighlighted={search.activeIndex === index}
              isRouteActive={routeThreadKey === threadKey}
              resultId={`sidebar-thread-search-result-${index}`}
              onHighlight={() => search.setActiveIndex(index)}
              onSelect={() => search.select(thread)}
            />
          );
        })}
      </ul>
    </TooltipProvider>
  );
}
