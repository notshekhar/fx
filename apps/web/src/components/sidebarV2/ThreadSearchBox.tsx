import { SearchIcon, XIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import type { ThreadSearch } from "./useThreadSearch";

export function ThreadSearchBox({ search }: { search: ThreadSearch }) {
  const hasResults = search.isSearching && search.results.length > 0;
  return (
    <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground">
      <SearchIcon className="size-4 shrink-0 text-sidebar-muted-foreground/80" />
      <Input
        ref={search.inputRef}
        nativeInput
        unstyled
        type="search"
        value={search.query}
        onChange={(event) => search.changeQuery(event.currentTarget.value)}
        onKeyDown={search.onKeyDown}
        placeholder="Search"
        aria-label="Search threads"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={hasResults}
        aria-controls={hasResults ? "sidebar-thread-search-results" : undefined}
        aria-activedescendant={
          search.isSearching && search.results[search.activeIndex]
            ? `sidebar-thread-search-result-${search.activeIndex}`
            : undefined
        }
        className="min-w-0 flex-1 [&_[data-slot=input]]:h-auto [&_[data-slot=input]]:p-0 [&_[data-slot=input]]:leading-normal [&_[data-slot=input]]:text-sm [&_[data-slot=input]]:font-medium [&_[data-slot=input]]:text-sidebar-foreground [&_[data-slot=input]]:placeholder:text-sidebar-muted-foreground"
      />
      {search.isSearching ? (
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          className="size-5 shrink-0 rounded-sm text-sidebar-muted-foreground hover:bg-sidebar-control-surface hover:text-sidebar-foreground"
          aria-label="Clear thread search"
          onClick={() => {
            search.clear();
            search.inputRef.current?.focus();
          }}
        >
          <XIcon className="size-3" />
        </Button>
      ) : null}
    </div>
  );
}
