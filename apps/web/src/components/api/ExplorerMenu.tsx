/** The right-click menus of the collections tree. */
import { type Collection, isSupported } from "@oren/api-client";

import { collectionsApi } from "~/api/client";
import { openCollectionVariables } from "~/api/openVariables";
import type { ExplorerRow } from "~/api/tree";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { MenuItem, MenuSeparator, MenuSub, MenuSubPopup, MenuSubTrigger } from "../ui/menu";
import { attempt, useApiPanel } from "./panelContext";
import type { FileActions } from "./useFileActions";

const REQUEST_TYPES = [
  { type: "http", label: "HTTP" },
  { type: "graphql", label: "GraphQL" },
  { type: "websocket", label: "WebSocket or Socket.IO" },
  { type: "udp", label: "UDP" },
] as const;

export function NewRequestItems({ onPick }: { onPick: (type: string) => void }) {
  return REQUEST_TYPES.map(({ type, label }) => (
    <MenuItem key={type} onClick={() => onPick(type)}>
      {label}
    </MenuItem>
  ));
}

/** What can be added to a collection or a folder in it, and running it. */
function ContainerItems({ root, dir, files }: { root: string; dir: string; files: FileActions }) {
  const { openDialog, workspace } = useApiPanel();
  return (
    <>
      <MenuSub>
        <MenuSubTrigger>New request</MenuSubTrigger>
        <MenuSubPopup>
          <NewRequestItems onPick={(type) => void files.createRequest(root, dir, { type })} />
        </MenuSubPopup>
      </MenuSub>
      <MenuItem onClick={() => void files.createFolder(root, dir)}>New folder</MenuItem>
      <MenuItem onClick={() => openDialog({ kind: "curl", root, dir })}>Import cURL…</MenuItem>
      <MenuSeparator />
      <MenuItem onClick={() => workspace.open({ kind: "runner", root, path: dir }, true)}>Run…</MenuItem>
      <MenuItem onClick={() => workspace.open({ kind: "scope", root, path: dir }, true)}>Settings</MenuItem>
    </>
  );
}

function CollectionMenu({ collection, files }: { collection: Collection; files: FileActions }) {
  const { project, openDialog, workspace, reload } = useApiPanel();
  const { root, environments } = collection;
  const close = () =>
    attempt("close the collection", async () => {
      await collectionsApi.close(project, root);
      await reload();
    });
  return (
    <>
      <ContainerItems dir={root} files={files} root={root} />
      <MenuItem onClick={() => workspace.open({ kind: "mock", root }, true)}>Mock server</MenuItem>
      <MenuItem onClick={() => openCollectionVariables(workspace, root)}>Variables</MenuItem>
      <MenuSub>
        <MenuSubTrigger>Environments</MenuSubTrigger>
        <MenuSubPopup>
          {environments.map(({ name, path }) => (
            <MenuItem key={path} onClick={() => workspace.open({ kind: "environment", root, path }, true)}>
              {name}
            </MenuItem>
          ))}
          {environments.length > 0 ? <MenuSeparator /> : null}
          <MenuItem onClick={() => openDialog({ kind: "environment", root })}>New environment…</MenuItem>
        </MenuSubPopup>
      </MenuSub>
      <MenuSeparator />
      <MenuItem onClick={() => void writeTextToClipboard(root)}>Copy path</MenuItem>
      <MenuItem onClick={() => void close()}>Remove from project</MenuItem>
    </>
  );
}

export function ExplorerMenu({ row, files, onOpen }: { row: ExplorerRow; files: FileActions; onOpen: (row: ExplorerRow) => void }) {
  const { root } = row;
  switch (row.kind) {
    case "collection":
      return <CollectionMenu collection={row.collection} files={files} />;
    case "folder":
      return (
        <>
          <ContainerItems dir={row.folder.path} files={files} root={root} />
          <MenuSeparator />
          <MenuItem variant="destructive" onClick={() => files.remove(root, row.folder.path, row.folder.name, true)}>
            Delete…
          </MenuItem>
        </>
      );
    case "request": {
      const { path, name, type } = row.request;
      return (
        <>
          <MenuItem onClick={() => onOpen(row)}>Open</MenuItem>
          {isSupported(type) ? <MenuItem onClick={() => void files.duplicate(root, path)}>Duplicate</MenuItem> : null}
          <MenuItem onClick={() => void writeTextToClipboard(row.request.url)}>Copy URL</MenuItem>
          <MenuSeparator />
          <MenuItem variant="destructive" onClick={() => files.remove(root, path, name, false)}>
            Delete…
          </MenuItem>
        </>
      );
    }
    case "note":
      return null;
  }
}
