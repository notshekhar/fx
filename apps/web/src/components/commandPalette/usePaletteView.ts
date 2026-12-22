import { createBrowseNavigationCoordinator } from "@loop/runtime/state/filesystem";
import type { EnvironmentId } from "@loop/contracts";
import { useCallback, useDeferredValue, useEffect, useRef, useState } from "react";
import type { CommandPaletteSubmenuItem, CommandPaletteView } from "../CommandPalette.logic";
import type { AddProjectCloneFlow } from "./addProjectSources";

function useBrowseNavigation() {
  const browseNavigationRef = useRef<ReturnType<typeof createBrowseNavigationCoordinator> | null>(
    null,
  );
  if (browseNavigationRef.current === null) {
    browseNavigationRef.current = createBrowseNavigationCoordinator();
  }
  const browseNavigation = browseNavigationRef.current;

  useEffect(
    () => () => {
      browseNavigation.invalidate();
    },
    [browseNavigation],
  );

  return browseNavigation;
}

/**
 * Where the palette is: the typed query, the stack of opened views, and the
 * add-project step it is in. Everything that moves it goes through here.
 */
export function usePaletteView() {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const isActionsOnly = deferredQuery.startsWith(">");
  const [highlightedItemValue, setHighlightedItemValue] = useState<string | null>(null);
  const [viewStack, setViewStack] = useState<CommandPaletteView[]>([]);
  const currentView = viewStack.at(-1) ?? null;
  const [browseGeneration, setBrowseGeneration] = useState(0);
  const [addProjectEnvironmentId, setAddProjectEnvironmentId] = useState<EnvironmentId | null>(
    null,
  );
  const [addProjectCloneFlow, setAddProjectCloneFlow] = useState<AddProjectCloneFlow | null>(null);
  const browseNavigation = useBrowseNavigation();

  const pushPaletteView = useCallback(
    (view: CommandPaletteView): void => {
      browseNavigation.invalidate();
      setViewStack((previousViews) => [
        ...previousViews,
        {
          addonIcon: view.addonIcon,
          groups: view.groups,
          ...(view.initialQuery ? { initialQuery: view.initialQuery } : {}),
        },
      ]);
      setHighlightedItemValue(null);
      setQuery(view.initialQuery ?? "");
    },
    [browseNavigation],
  );

  function pushView(item: CommandPaletteSubmenuItem): void {
    pushPaletteView({
      addonIcon: item.addonIcon,
      groups: item.groups,
      ...(item.initialQuery ? { initialQuery: item.initialQuery } : {}),
    });
  }

  function popView(): void {
    browseNavigation.invalidate();
    setAddProjectCloneFlow(null);
    if (viewStack.length <= 1) {
      setAddProjectEnvironmentId(null);
    }
    setViewStack((previousViews) => previousViews.slice(0, -1));
    setHighlightedItemValue(null);
    setQuery("");
  }

  function handleQueryChange(nextQuery: string): void {
    browseNavigation.invalidate();
    setHighlightedItemValue(null);
    setQuery(nextQuery);
    if (nextQuery === "" && currentView?.initialQuery) {
      popView();
    }
  }

  /** Back to the root with nothing typed, whatever was open. */
  const startOver = useCallback(() => {
    browseNavigation.invalidate();
    setAddProjectCloneFlow(null);
    setViewStack([]);
    setQuery("");
  }, [browseNavigation]);

  /** A path the palette moved to by itself. The new generation remounts the input and its list. */
  const jumpToPath = useCallback((path: string) => {
    setHighlightedItemValue(null);
    setQuery(path);
    setBrowseGeneration((generation) => generation + 1);
  }, []);

  return {
    query,
    deferredQuery,
    isActionsOnly,
    highlightedItemValue,
    setHighlightedItemValue,
    viewStack,
    currentView,
    browseGeneration,
    browseNavigation,
    addProjectEnvironmentId,
    setAddProjectEnvironmentId,
    addProjectCloneFlow,
    setAddProjectCloneFlow,
    pushPaletteView,
    pushView,
    popView,
    handleQueryChange,
    startOver,
    jumpToPath,
  };
}

export type PaletteView = ReturnType<typeof usePaletteView>;
