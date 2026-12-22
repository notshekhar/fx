import { scopeThreadRef } from "@loop/runtime/environment";
import { threadSearchMatchKey } from "@loop/runtime/state/thread-search";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { ZedThread } from "../icons/zed";
import { useThreadSearch } from "../../state/queries";
import { buildThreadRouteParams } from "../../threadRoutes";
import {
  buildThreadActionItems,
  ITEM_ICON_CLASS,
  RECENT_THREAD_LIMIT,
} from "../CommandPalette.logic";
import { ThreadRowLeadingStatus, ThreadRowTrailingStatus } from "../ThreadStatusIndicators";
import type { PaletteData } from "./usePaletteData";
import type { PaletteView } from "./usePaletteView";
import type { PaletteProjects } from "./usePaletteProjects";

/** Messages that match the query, on every connected machine. */
function useThreadContentSearch({ data, view }: { data: PaletteData; view: PaletteView }) {
  const { environments } = data;
  const { currentView, deferredQuery, isActionsOnly } = view;
  const environmentIds = useMemo(
    () =>
      environments
        .filter((environment) => environment.connection.phase === "connected")
        .map((environment) => environment.environmentId),
    [environments],
  );
  const threadSearchQuery = currentView === null && !isActionsOnly ? deferredQuery : "";
  const threadSearch = useThreadSearch(environmentIds, threadSearchQuery);
  const threadContentMatchByKey = useMemo(
    () =>
      new Map(
        threadSearch.matches.flatMap((match) =>
          match.source === "user" || match.source === "assistant"
            ? [[threadSearchMatchKey(match), match] as const]
            : [],
        ),
      ),
    [threadSearch.matches],
  );
  return { threadSearchQuery, threadContentMatchByKey, isPending: threadSearch.isPending };
}

/** The threads, found by title or by what was said in them. */
export function useThreadItems({
  data,
  view,
  projects,
}: {
  data: PaletteData;
  view: PaletteView;
  projects: PaletteProjects;
}) {
  const navigate = useNavigate();
  const { activeThread, clientSettings, threads } = data;
  const { projectTitleById } = projects;
  const { threadSearchQuery, threadContentMatchByKey, isPending } = useThreadContentSearch({
    data,
    view,
  });
  const activeThreadId = activeThread?.id;
  const allThreadItems = useMemo(
    () =>
      buildThreadActionItems({
        threads,
        ...(activeThreadId ? { activeThreadId } : {}),
        projectTitleById,
        sortOrder: clientSettings.sidebarThreadSortOrder,
        icon: <ZedThread className={ITEM_ICON_CLASS} />,
        renderLeadingContent: (thread) => <ThreadRowLeadingStatus thread={thread} />,
        renderTrailingContent: (thread) => <ThreadRowTrailingStatus thread={thread} />,
        getContentMatch: (thread) => {
          const match = threadContentMatchByKey.get(
            threadSearchMatchKey({
              environmentId: thread.environmentId,
              threadId: thread.id,
            }),
          );
          return match && (match.source === "user" || match.source === "assistant")
            ? {
                source: match.source,
                snippet: match.snippet,
                query: threadSearchQuery,
              }
            : undefined;
        },
        runThread: async (thread) => {
          await navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
          });
        },
      }),
    [
      activeThreadId,
      clientSettings.sidebarThreadSortOrder,
      navigate,
      projectTitleById,
      threadContentMatchByKey,
      threadSearchQuery,
      threads,
    ],
  );
  const recentThreadItems = allThreadItems.slice(0, RECENT_THREAD_LIMIT);

  return { allThreadItems, recentThreadItems, isSearchingThreads: isPending };
}

export type ThreadItems = ReturnType<typeof useThreadItems>;
