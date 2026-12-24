/** The values of one environment. Secret ones are kept by oren, not in the file. */
import type { Collection, EnvironmentRow } from "@oren/api-client";
import { LockIcon, LockOpenIcon, Trash2Icon } from "lucide-react";

import { collectionsApi } from "~/api/client";

import { IconButton } from "../workbench/IconButton";
import { DocumentFrame, SaveButton } from "./DocumentFrame";
import { attempt, useApiPanel } from "./panelContext";
import { RowTable } from "./RowTable";
import { type FileTab, useDocument } from "./useDocument";

function SecretValue({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <input
      aria-label="Secret value"
      autoComplete="off"
      className="w-full bg-transparent font-mono text-xs outline-none placeholder:text-muted-foreground/50"
      placeholder="Secret value"
      type="password"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function EnvironmentTab({ tab, collection }: { tab: FileTab; collection: Collection }) {
  const { ask, reload, workspace } = useApiPanel();
  const { document, unsaved, edit, save, revert } = useDocument(tab, "environment");
  const inUse = collection.environment !== null && collection.environment === document?.saved?.name;
  const remove = (name: string) =>
    ask({
      title: `Delete ${name}?`,
      body: "Its file goes to the trash, and its secret values are forgotten.",
      action: "Delete",
      onConfirm: () =>
        void attempt("delete it", async () => {
          await collectionsApi.removeEnvironment(tab.root, tab.path);
          workspace.closeWithin(tab.path);
          await reload();
        }),
    });
  return (
    <DocumentFrame document={document} revert={revert} save={save}>
      {({ name, variables }) => (
        <>
          <div className="flex shrink-0 items-center gap-2 border-border/60 border-b py-2 pr-2 pl-3">
            <span className="min-w-0 truncate font-medium text-xs">{name}</span>
            <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">{inUse ? "In use now" : ""}</span>
            <SaveButton saving={document?.saving ?? false} unsaved={unsaved} onSave={() => void save()} />
            <IconButton label="Delete this environment" onClick={() => remove(name)}>
              <Trash2Icon />
            </IconButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <RowTable<EnvironmentRow>
              nameLabel="Variable"
              renderExtra={(row, change) => (
                <IconButton active={row.secret} hint={row.secret ? "It isn't written to the file" : ""} label={row.secret ? "Secret" : "Make it secret"} onClick={() => change({ ...row, secret: !row.secret })}>
                  {row.secret ? <LockIcon /> : <LockOpenIcon />}
                </IconButton>
              )}
              renderValue={(row, change) => (row.secret ? <SecretValue value={row.value} onChange={change} /> : null)}
              rows={variables}
              onChange={(next) => edit({ variables: next })}
            />
          </div>
        </>
      )}
    </DocumentFrame>
  );
}
