/** What a collection or folder shares with everything in it. */
import type { Collection, ScopeDraft } from "@oren/api-client";

import { useVariables } from "~/api/collections";
import { useSection } from "~/api/tabSections";

import { Input } from "../ui/input";
import { AuthEditor } from "./AuthEditor";
import { DocumentFrame, SaveButton } from "./DocumentFrame";
import { useKnownVariables, VariablesContext } from "./editor/VariablesContext";
import { RowTable } from "./RowTable";
import { ScriptsEditor } from "./ScriptsEditor";
import { type Section, SectionTabs } from "./SectionTabs";
import { type FileTab, useDocument } from "./useDocument";

const NO_ROWS: ScopeDraft["variables"] = [];

type ScopeSection = "headers" | "vars" | "auth" | "scripts";

function sectionsOf({ headers, variables, auth, scripts }: ScopeDraft): readonly Section<ScopeSection>[] {
  return [
    { id: "headers", label: "Headers", count: headers.length },
    { id: "vars", label: "Vars", count: variables.length },
    { id: "auth", label: "Auth", count: auth.mode !== "none" && auth.mode !== "inherit" },
    { id: "scripts", label: "Scripts", count: scripts.pre !== "" || scripts.post !== "" },
  ];
}

function ScopeContent({ section, draft, isCollection, onChange }: { section: ScopeSection; draft: ScopeDraft; isCollection: boolean; onChange: (change: Partial<ScopeDraft>) => void }) {
  switch (section) {
    case "headers":
      return <RowTable rows={draft.headers} onChange={(headers) => onChange({ headers })} />;
    case "vars":
      return <RowTable nameLabel="Variable" rows={draft.variables} onChange={(variables) => onChange({ variables })} />;
    case "auth":
      return <AuthEditor auth={draft.auth} canInherit={!isCollection} onChange={(auth) => onChange({ auth })} />;
    case "scripts":
      return <ScriptsEditor scripts={draft.scripts} onChange={(scripts) => onChange({ scripts })} />;
  }
}

export function ScopeTab({ tab, collection }: { tab: FileTab; collection: Collection }) {
  const { document, unsaved, edit, save, revert } = useDocument(tab, "scope");
  const [section, pick] = useSection<ScopeSection>(tab.id, "scope", "headers");
  const known = useKnownVariables(useVariables(tab.root, tab.path, document?.draft?.variables ?? NO_ROWS, collection));
  const isCollection = tab.path === collection.root;
  return (
    <VariablesContext value={known}>
      <DocumentFrame document={document} revert={revert} save={save}>
        {(draft) => (
          <>
            <div className="flex shrink-0 items-center gap-2 px-3 py-2">
              <Input aria-label="Name" className="max-w-64" size="sm" value={draft.name} onChange={(event) => edit({ name: event.target.value })} />
              <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">Every request in this {isCollection ? "collection" : "folder"} gets these.</span>
              <SaveButton saving={document?.saving ?? false} unsaved={unsaved} onSave={() => void save()} />
            </div>
            <SectionTabs sections={sectionsOf(draft)} value={section} onChange={pick} />
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <ScopeContent draft={draft} isCollection={isCollection} section={section} onChange={edit} />
            </div>
          </>
        )}
      </DocumentFrame>
    </VariablesContext>
  );
}
