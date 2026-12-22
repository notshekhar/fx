import { FileJsonIcon, PlusIcon, SearchIcon } from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Button } from "../../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { useKeybindingsFile } from "./useKeybindingsFile";
import type { KeybindingSearch } from "./useKeybindingSearch";

function ExpandableHeaderSearch({
  query,
  onChange,
  isOpen,
  onOpenChange,
  inputRef,
  collapsedAccessory,
}: {
  query: string;
  onChange: (next: string) => void;
  isOpen: boolean;
  onOpenChange: (next: boolean) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  collapsedAccessory?: ReactNode;
}) {
  if (!isOpen) {
    return (
      <>
        {collapsedAccessory}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                className="size-5 rounded-sm p-0 text-muted-foreground hover:text-foreground"
                onClick={() => onOpenChange(true)}
                aria-label="Search keybindings"
              >
                <SearchIcon className="size-3" />
              </Button>
            }
          />
          <TooltipPopup side="top">Search keybindings</TooltipPopup>
        </Tooltip>
      </>
    );
  }

  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2 size-3 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={inputRef}
        autoFocus
        type="text"
        value={query}
        onChange={(event) => onChange(event.currentTarget.value)}
        onBlur={() => {
          if (query.length === 0) onOpenChange(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onChange("");
            onOpenChange(false);
          }
        }}
        placeholder="Search keybindings"
        aria-label="Search keybindings"
        className="h-6 w-44 rounded-md border border-input bg-background pl-7 pr-2 text-[11px] text-foreground outline-none placeholder:text-muted-foreground/80 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24"
      />
    </div>
  );
}

function HeaderIconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            className="size-5 rounded-sm p-0 text-muted-foreground hover:text-foreground"
            disabled={disabled}
            onClick={onClick}
            aria-label={label}
          >
            {children}
          </Button>
        }
      />
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}

export function KeybindingsHeaderActions({
  search,
  bindingCount,
  onAdd,
}: {
  search: KeybindingSearch;
  bindingCount: number;
  onAdd: () => void;
}) {
  const { openKeybindingsFile, canOpenKeybindingsFile } = useKeybindingsFile();
  return (
    <div className="flex items-center gap-1.5">
      <ExpandableHeaderSearch
        query={search.query}
        onChange={search.setQuery}
        isOpen={search.isSearchOpen}
        onOpenChange={search.setIsSearchOpen}
        inputRef={search.searchInputRef}
        collapsedAccessory={
          <span className="text-[11px] text-muted-foreground">
            {bindingCount} {bindingCount === 1 ? "binding" : "bindings"}
          </span>
        }
      />
      <HeaderIconButton label="Add keybinding" onClick={onAdd}>
        <PlusIcon className="size-3" />
      </HeaderIconButton>
      <HeaderIconButton
        label="Open keybindings.json"
        disabled={!canOpenKeybindingsFile}
        onClick={openKeybindingsFile}
      >
        <FileJsonIcon className="size-3" />
      </HeaderIconButton>
    </div>
  );
}
