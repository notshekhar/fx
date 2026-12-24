/** What a request still needs, under its URL. Each one leads to where it is set. */
import type { Collection, Missing } from "@oren/api-client";
import { CircleAlertIcon } from "lucide-react";

import { showSection } from "~/api/tabSections";

import { useApiPanel } from "./panelContext";

const labelOf = ({ kind, name }: Missing) => (kind === "param" ? `:${name}` : `{{${name}}}`);

export function MissingBar({ missing, tabId, collection }: { missing: readonly Missing[]; tabId: string; collection: Collection }) {
  const { workspace } = useApiPanel();
  if (missing.length === 0) return null;
  const { root, environments, environment } = collection;
  const chosen = environments.find(({ name }) => name === environment);
  const fix = ({ kind }: Missing) => {
    if (kind === "variable" && chosen) workspace.open({ kind: "environment", root, path: chosen.path }, true);
    else showSection(tabId, "request", kind === "param" ? "params" : "vars");
  };
  const unchosen = !chosen && environments.length > 0 && missing.some(({ kind }) => kind === "variable");
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-3 pt-0.5 pb-1.5 text-destructive text-xs" role="status">
      <CircleAlertIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="font-medium">Missing</span>
      {missing.map((entry) => (
        <button
          key={labelOf(entry)}
          className="max-w-56 cursor-pointer truncate rounded-md bg-destructive/15 px-1.5 py-0.5 font-mono text-[11px] outline-none hover:bg-destructive/25 focus-visible:ring-1 focus-visible:ring-destructive"
          title={entry.problem}
          type="button"
          onClick={() => fix(entry)}
        >
          {labelOf(entry)}
        </button>
      ))}
      {unchosen ? <span className="text-muted-foreground">No environment is chosen.</span> : null}
    </div>
  );
}
