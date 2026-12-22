import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import { scopeThreadRef } from "@loop/runtime/environment";
import type { ScopedThreadRef } from "@loop/contracts";
import {
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { searchSidebarThreadsByTitle } from "../Sidebar.logic";
import { threadKeyOf } from "./threadKeys";

/** Searching threads by title: the query, its results and moving through them by key. */
export function useThreadSearch(
  sections: {
    activeThreads: readonly EnvironmentThreadShell[];
    snoozedThreads: readonly EnvironmentThreadShell[];
    settledThreads: readonly EnvironmentThreadShell[];
  },
  navigateToThread: (threadRef: ScopedThreadRef) => void,
) {
  const { activeThreads, settledThreads, snoozedThreads } = sections;
  const threadSearchInputRef = useRef<HTMLInputElement>(null);
  const [threadSearchQuery, setThreadSearchQuery] = useState("");
  const [activeSearchResultIndex, setActiveSearchResultIndex] = useState(0);
  const isSearchingThreads = threadSearchQuery.trim().length > 0;
  const searchableThreads = useMemo(
    () => [...activeThreads, ...snoozedThreads, ...settledThreads],
    [activeThreads, settledThreads, snoozedThreads],
  );
  const threadSearchResults = useMemo(
    () => searchSidebarThreadsByTitle(searchableThreads, threadSearchQuery),
    [searchableThreads, threadSearchQuery],
  );
  const threadSearchResultOrderKey = threadSearchResults.map(threadKeyOf).join("\0");

  useEffect(() => {
    setActiveSearchResultIndex(0);
  }, [threadSearchResultOrderKey]);

  useEffect(() => {
    if (!isSearchingThreads) return;
    document
      .getElementById(`sidebar-thread-search-result-${activeSearchResultIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeSearchResultIndex, isSearchingThreads, threadSearchResultOrderKey]);

  const clearThreadSearch = useCallback(() => {
    setThreadSearchQuery("");
    setActiveSearchResultIndex(0);
  }, []);
  const selectThreadSearchResult = useCallback(
    (thread: EnvironmentThreadShell) => {
      clearThreadSearch();
      navigateToThread(scopeThreadRef(thread.environmentId, thread.id));
    },
    [clearThreadSearch, navigateToThread],
  );
  const handleThreadSearchKeyDown = useThreadSearchKeys({
    activeSearchResultIndex,
    clearThreadSearch,
    isSearchingThreads,
    selectThreadSearchResult,
    setActiveSearchResultIndex,
    threadSearchResults,
  });
  const changeQuery = useCallback((query: string) => {
    setThreadSearchQuery(query);
    setActiveSearchResultIndex(0);
  }, []);
  return {
    inputRef: threadSearchInputRef,
    query: threadSearchQuery,
    changeQuery,
    clear: clearThreadSearch,
    isSearching: isSearchingThreads,
    results: threadSearchResults,
    activeIndex: activeSearchResultIndex,
    setActiveIndex: setActiveSearchResultIndex,
    select: selectThreadSearchResult,
    onKeyDown: handleThreadSearchKeyDown,
  };
}

export type ThreadSearch = ReturnType<typeof useThreadSearch>;

function useThreadSearchKeys(input: {
  activeSearchResultIndex: number;
  clearThreadSearch: () => void;
  isSearchingThreads: boolean;
  selectThreadSearchResult: (thread: EnvironmentThreadShell) => void;
  setActiveSearchResultIndex: Dispatch<SetStateAction<number>>;
  threadSearchResults: readonly EnvironmentThreadShell[];
}) {
  const {
    activeSearchResultIndex,
    clearThreadSearch,
    isSearchingThreads,
    selectThreadSearchResult,
    setActiveSearchResultIndex,
    threadSearchResults,
  } = input;
  return useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      // IME composition (Japanese/Chinese input) uses the same keys; committing
      // a candidate must not move the highlight or navigate away mid-compose.
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape" && isSearchingThreads) {
        event.preventDefault();
        event.stopPropagation();
        clearThreadSearch();
        return;
      }
      if (threadSearchResults.length === 0) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveSearchResultIndex((index) => (index + 1) % threadSearchResults.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveSearchResultIndex(
          (index) => (index - 1 + threadSearchResults.length) % threadSearchResults.length,
        );
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const result = threadSearchResults[activeSearchResultIndex];
        if (result) selectThreadSearchResult(result);
      }
    },
    [
      activeSearchResultIndex,
      clearThreadSearch,
      isSearchingThreads,
      selectThreadSearchResult,
      setActiveSearchResultIndex,
      threadSearchResults,
    ],
  );
}
