/** Adding things that need an answer first: a collection, an environment, a request from cURL. */
import { FolderPlusIcon, LibraryIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { collectionsApi, filesApi, type Suggestion, type Suggestions } from "~/api/client";
import { errorText } from "~/lib/errorText";
import { readLocalApi } from "~/localApi";
import { useCurrentMachineId, useMachineName } from "~/loop/currentMachine";

import { Field, FormError } from "../automation/fields";
import { Button } from "../ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { CodeEditor } from "./editor/CodeEditor";
import { type ApiDialog, attempt, useApiPanel } from "./panelContext";
import { useFileActions } from "./useFileActions";

/** One question with one button. `onSubmit` rejects with what is wrong with the answer. */
function FormDialog({
  title,
  description,
  action,
  ready,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description: string;
  action: string;
  ready: boolean;
  onSubmit: () => Promise<unknown>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      await onSubmit();
      onClose();
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  };
  return (
    <DialogPopup className="max-w-lg">
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-4">
          {children}
          <FormError error={error} />
        </DialogPanel>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ready || busy} type="submit">
            {busy ? <Spinner className="size-3.5" /> : null}
            {action}
          </Button>
        </DialogFooter>
      </form>
    </DialogPopup>
  );
}

function FolderField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const machine = useMachineName();
  const isHere = useCurrentMachineId() === null;
  const choose = async () => {
    const path = await readLocalApi()?.dialogs.pickFolder({ initialPath: value });
    if (path) onChange(path);
  };
  return (
    <Field hint={isHere ? undefined : `The path on ${machine}.`} label={label}>
      <div className="flex gap-2">
        <Input aria-label={label} className="min-w-0 flex-1 font-mono" value={value} onChange={(event) => onChange(event.target.value)} />
        {/* The system's dialog only sees this computer. */}
        {isHere ? (
          <Button type="button" variant="outline" onClick={() => void choose()}>
            Choose…
          </Button>
        ) : null}
      </div>
    </Field>
  );
}

function useAddedCollection() {
  const { reload, workspace } = useApiPanel();
  return async ({ root }: { root: string }) => {
    workspace.setExpanded([root], true);
    await reload();
  };
}

function CreateCollection({ onClose }: { onClose: () => void }) {
  const { project } = useApiPanel();
  const added = useAddedCollection();
  const [name, setName] = useState("");
  const [parent, setParent] = useState(project);
  return (
    <FormDialog
      action="Create"
      description="A folder of plain YAML files, one per request, that you can commit with the project."
      ready={name.trim() !== "" && parent.trim() !== ""}
      title="New collection"
      onClose={onClose}
      onSubmit={async () => added(await collectionsApi.create(project, name.trim(), parent.trim()))}
    >
      <Field label="Name">
        <Input autoFocus aria-label="Name" placeholder="Orders API" value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
      <FolderField label="Make it in" value={parent} onChange={setParent} />
    </FormDialog>
  );
}

function OpenCollection({ onClose }: { onClose: () => void }) {
  const { project } = useApiPanel();
  const added = useAddedCollection();
  const [path, setPath] = useState("");
  const add = async (picked: string) => added(await collectionsApi.open(project, picked));
  return (
    <FormDialog
      action="Open"
      description="A Ping collection's folder. Its files stay where they are; this project only lists it."
      ready={path.trim() !== ""}
      title="Open collection"
      onClose={onClose}
      onSubmit={() => add(path.trim())}
    >
      <FolderField label="Folder" value={path} onChange={setPath} />
      <SuggestedCollections onPick={({ path: picked }) => setPath(picked)} picked={path} />
    </FormDialog>
  );
}

function SuggestionList({ title, items, picked, onPick }: { title: string; items: readonly Suggestion[]; picked: string; onPick: (item: Suggestion) => void }) {
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="px-0.5 text-left text-[11px] text-muted-foreground">{title}</p>
      {items.map((item) => (
        <button
          key={item.path}
          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors hover:bg-accent/50 ${item.path === picked ? "border-primary/60 bg-accent/40" : "border-border/60"}`}
          type="button"
          onClick={() => onPick(item)}
        >
          <LibraryIcon className="size-3.5 shrink-0 text-chip-violet-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-foreground text-xs">{item.name}</span>
            <span className="block truncate text-[11px] text-muted-foreground" dir="rtl">
              <bdi>{item.path}</bdi>
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Collections found in the project's folder, and the ones open in the Ping app. */
export function SuggestedCollections({ picked = "", onPick }: { picked?: string; onPick: (item: Suggestion) => void }) {
  const { project, collections } = useApiPanel();
  const [found, setFound] = useState<Suggestions | null>(null);
  useEffect(() => {
    let current = true;
    // Only an offer: without it there is still the folder to type.
    collectionsApi.suggestions(project).then((next) => current && setFound(next), () => undefined);
    return () => {
      current = false;
    };
  }, [project, collections]);
  if (!found) return null;
  return (
    <div className="max-h-60 w-full space-y-3 overflow-y-auto">
      <SuggestionList items={found.project} picked={picked} title="In this project" onPick={onPick} />
      <SuggestionList items={found.ping} picked={picked} title="From Ping" onPick={onPick} />
    </div>
  );
}

function CreateEnvironment({ root, onClose }: { root: string; onClose: () => void }) {
  const { workspace, reload } = useApiPanel();
  const [name, setName] = useState("");
  const create = async () => {
    const { path } = await collectionsApi.createEnvironment(root, name.trim());
    await collectionsApi.chooseEnvironment(root, name.trim());
    workspace.open({ kind: "environment", root, path }, true);
    await reload();
  };
  return (
    <FormDialog action="Create" description="A set of values to switch to, like local or production." ready={name.trim() !== ""} title="New environment" onClose={onClose} onSubmit={create}>
      <Field label="Name">
        <Input autoFocus aria-label="Name" placeholder="local" value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
    </FormDialog>
  );
}

function ImportCurl({ root, dir, onClose }: { root: string; dir: string; onClose: () => void }) {
  const { createRequest } = useFileActions();
  const [text, setText] = useState("");
  return (
    <FormDialog
      action="Import"
      description="Paste a command, such as one from your browser's network tab."
      ready={text.trim() !== ""}
      title="Import cURL"
      onClose={onClose}
      onSubmit={async () => createRequest(root, dir, { draft: await filesApi.importCurl(text) })}
    >
      <CodeEditor className="h-52 rounded-lg border border-input" label="cURL command" language="text" placeholder="curl https://api.example.com/users -H 'Accept: application/json'" value={text} onChange={setText} />
    </FormDialog>
  );
}

function DialogBody({ dialog, onClose }: { dialog: ApiDialog; onClose: () => void }) {
  switch (dialog.kind) {
    case "create":
      return <CreateCollection onClose={onClose} />;
    case "open":
      return <OpenCollection onClose={onClose} />;
    case "environment":
      return <CreateEnvironment root={dialog.root} onClose={onClose} />;
    case "curl":
      return <ImportCurl dir={dialog.dir} root={dialog.root} onClose={onClose} />;
  }
}

/** `dialog` outlives `open`, so it doesn't blank while it closes. */
export function CollectionDialogs({ open, dialog, onClose }: { open: boolean; dialog: ApiDialog | null; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {dialog ? <DialogBody dialog={dialog} onClose={onClose} /> : null}
    </Dialog>
  );
}

/** What the panel shows in a project without collections. */
export function NoCollections() {
  const { project, openDialog } = useApiPanel();
  const added = useAddedCollection();
  const open = ({ path }: Suggestion) => attempt("open the collection", async () => added(await collectionsApi.open(project, path)));
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto p-6 text-center text-muted-foreground text-xs">
      <span className="mt-auto flex size-11 items-center justify-center rounded-xl border border-border/60 bg-card text-foreground/80">
        <LibraryIcon className="size-5" />
      </span>
      <div className="space-y-1">
        <p className="font-medium text-foreground text-sm">Test this project's APIs</p>
        <p className="max-w-72 leading-relaxed">Send requests, keep them as files next to the code, run them as tests and mock the server.</p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => openDialog({ kind: "create" })}>
          <FolderPlusIcon className="size-3.5" />
          New collection
        </Button>
        <Button size="sm" variant="outline" onClick={() => openDialog({ kind: "open" })}>
          Open…
        </Button>
      </div>
      <div className="mb-auto w-full max-w-80">
        <SuggestedCollections onPick={(item) => void open(item)} />
      </div>
    </div>
  );
}
