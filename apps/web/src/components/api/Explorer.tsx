/** The project's collections, their folders and requests, as one tree with a search over it. */
import { HistoryIcon, PanelLeftCloseIcon, PlusIcon } from "lucide-react";
import { type RefObject, useMemo, useRef, useState } from "react";

import { type ExplorerRow, explorerRows } from "~/api/tree";
import type { ApiWorkspace } from "~/api/workspaceStore";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Centered } from "../workbench/Centered";
import { IconButton } from "../workbench/IconButton";
import { type PointerAt, PointerMenu } from "../workbench/PointerMenu";
import { RowTree, type RowTreeHandle } from "../workbench/RowTree";
import { SearchBox } from "../workbench/SearchBox";
import { modLabel } from "../workbench/shortcutLabel";
import { ExplorerMenu } from "./ExplorerMenu";
import { ExplorerRowContent } from "./ExplorerRowContent";
import { useApiPanel } from "./panelContext";
import { useFileActions } from "./useFileActions";

function ExplorerHeader({ onHide }: { onHide: () => void }) {
  const { openDialog, workspace } = useApiPanel();
  return (
    <div className="flex h-10 shrink-0 items-center gap-0.5 pr-1.5 pl-3">
      <span className="min-w-0 flex-1 truncate font-medium text-foreground/90 text-xs">Collections</span>
      <Menu>
        <MenuTrigger render={<Button aria-label="Add a collection" className="text-muted-foreground hover:text-foreground" size="icon-xs" variant="ghost" />}>
          <PlusIcon />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuItem onClick={() => openDialog({ kind: "create" })}>New collection…</MenuItem>
          <MenuItem onClick={() => openDialog({ kind: "open" })}>Open collection…</MenuItem>
        </MenuPopup>
      </Menu>
      <IconButton label="History" onClick={() => workspace.open({ kind: "history" }, true)}>
        <HistoryIcon />
      </IconButton>
      <IconButton label="Hide the explorer" onClick={onHide}>
        <PanelLeftCloseIcon />
      </IconButton>
    </div>
  );
}

/** The key of the row the open tab came from, so the tree shows where you are. */
function shownKeyOf({ tabs, activeTabId }: ApiWorkspace): string | null {
  const tab = tabs.find(({ id }) => id === activeTabId);
  return tab && "path" in tab ? tab.path : null;
}

export function Explorer({
  current,
  searchBox,
  onHide,
  onShown,
}: {
  current: ApiWorkspace;
  searchBox: RefObject<HTMLInputElement | null>;
  onHide: () => void;
  onShown: () => void;
}) {
  const { collections, workspace } = useApiPanel();
  const files = useFileActions();
  const [search, setSearch] = useState("");
  const [menuAt, setMenuAt] = useState<(PointerAt & { readonly row: ExplorerRow }) | null>(null);
  const tree = useRef<RowTreeHandle<ExplorerRow>>(null);
  const rows = useMemo(() => explorerRows(collections, new Set(current.expanded), search), [collections, current.expanded, search]);

  const toggle = (row: ExplorerRow) => workspace.setExpanded([row.key], !row.open);
  const open = (row: ExplorerRow, keep: boolean) => {
    if (row.kind !== "request") return toggle(row);
    workspace.open({ kind: "request", root: row.root, path: row.request.path }, keep);
    onShown();
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card/50">
      <ExplorerHeader onHide={onHide} />
      <SearchBox
        ref={searchBox}
        className="mx-2 mb-1.5"
        label={`Search requests  ${modLabel("P")}`}
        value={search}
        onChange={setSearch}
        onEnterList={() => tree.current?.focusFirst(({ kind }) => kind === "request")}
      />
      {rows.length === 0 && search !== "" ? (
        <Centered>Nothing matches “{search}”.</Centered>
      ) : (
        <RowTree
          ref={tree}
          keepsOpen={({ kind }) => kind === "request"}
          label="Collections"
          renderRow={(row) => (
            <ExplorerRowContent row={row} onCreate={() => (onShown(), void files.createRequest(row.root, row.key, { type: "http" }))} />
          )}
          rows={rows}
          shownKey={shownKeyOf(current)}
          onMenu={(row, x, y) => setMenuAt({ x, y, row })}
          onOpen={open}
          onToggle={toggle}
        />
      )}
      <PointerMenu at={menuAt} onClose={() => setMenuAt(null)}>
        {menuAt ? <ExplorerMenu files={files} row={menuAt.row} onOpen={(row) => open(row, true)} /> : null}
      </PointerMenu>
    </div>
  );
}
