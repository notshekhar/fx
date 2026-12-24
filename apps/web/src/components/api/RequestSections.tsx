/** The parts of a request, one at a time. */
import { filledRows, isSocket, type Missing, type MockState, type RequestDraft, type Row, withParams } from "@oren/api-client";
import type { ReactNode } from "react";

import { useSection } from "~/api/tabSections";

import { AuthEditor } from "./AuthEditor";
import { BodyEditor, GraphqlEditor } from "./BodyEditor";
import { CodeEditor } from "./editor/CodeEditor";
import { ExamplesEditor } from "./ExamplesEditor";
import { MessagesEditor } from "./MessagesEditor";
import { PartTitle, RowTable } from "./RowTable";
import { ScriptsEditor } from "./ScriptsEditor";
import { type Section, SectionTabs } from "./SectionTabs";
import { SocketMockEditor } from "./SocketMockEditor";
import { TestsEditor } from "./TestsEditor";

type RequestSection = "message" | "params" | "body" | "headers" | "auth" | "vars" | "scripts" | "tests" | "docs" | "mock";

interface SectionProps {
  readonly tabId: string;
  /** The mock server of its collection. */
  readonly mock: MockState;
  readonly draft: RequestDraft;
  readonly missing: readonly Missing[];
  readonly onChange: (change: Partial<RequestDraft>) => void;
}

const used = (rows: readonly Row[]) => filledRows(rows).filter(({ enabled }) => enabled).length;

function sectionsOf(draft: RequestDraft): readonly Section<RequestSection>[] {
  const { type, params, pathParams, headers, body, auth, variables, scripts, assertions, docs, examples } = draft;
  const shared: Section<RequestSection>[] = [
    { id: "params", label: "Params", count: used(params) + pathParams.length },
    { id: "headers", label: "Headers", count: used(headers) },
    { id: "auth", label: "Auth", count: auth.mode !== "none" && auth.mode !== "inherit" },
    { id: "vars", label: "Vars", count: used(variables) },
  ];
  const end: Section<RequestSection>[] = [
    { id: "docs", label: "Docs", count: docs !== "" },
    { id: "mock", label: "Mock", count: examples.length },
  ];
  if (isSocket(type)) return [{ id: "message", label: "Message" }, ...(type === "udp" ? shared.slice(-1) : shared), ...end];
  return [
    shared[0]!,
    { id: "body", label: type === "graphql" ? "Query" : "Body", count: type !== "graphql" && body.mode !== "none" },
    ...shared.slice(1),
    { id: "scripts", label: "Scripts", count: scripts.pre !== "" || scripts.post !== "" },
    { id: "tests", label: "Tests", count: assertions.length + (scripts.tests === "" ? 0 : 1) },
    ...end,
  ];
}

const FIRST: Readonly<Record<string, RequestSection>> = { graphql: "body", websocket: "message", udp: "message" };

const Scrolled = ({ children }: { children: ReactNode }) => <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>;

function ParamsEditor({ draft, onChange }: Pick<SectionProps, "draft" | "onChange">) {
  return (
    <Scrolled>
      {draft.pathParams.length > 0 ? (
        <>
          <PartTitle>In the path</PartTitle>
          <RowTable fixed required rows={draft.pathParams} onChange={(pathParams) => onChange({ pathParams })} />
          <PartTitle>Query</PartTitle>
        </>
      ) : null}
      <RowTable rows={draft.params} onChange={(params) => onChange(withParams(draft, params))} />
    </Scrolled>
  );
}

function SectionContent({ section, tabId, mock, draft, onChange }: Omit<SectionProps, "missing"> & { section: RequestSection }) {
  switch (section) {
    case "message":
      return <MessagesEditor draft={draft} tabId={tabId} onChange={onChange} />;
    case "params":
      return <ParamsEditor draft={draft} onChange={onChange} />;
    case "body": {
      const Editor = draft.type === "graphql" ? GraphqlEditor : BodyEditor;
      return <Editor body={draft.body} onChange={(body) => onChange({ body })} />;
    }
    case "headers":
      return (
        <Scrolled>
          <RowTable rows={draft.headers} onChange={(headers) => onChange({ headers })} />
        </Scrolled>
      );
    case "auth":
      return (
        <Scrolled>
          <AuthEditor auth={draft.auth} onChange={(auth) => onChange({ auth })} />
        </Scrolled>
      );
    case "vars":
      return (
        <Scrolled>
          <RowTable nameLabel="Variable" rows={draft.variables} onChange={(variables) => onChange({ variables })} />
        </Scrolled>
      );
    case "scripts":
      return <ScriptsEditor scripts={draft.scripts} onChange={(scripts) => onChange({ scripts })} />;
    case "tests":
      return <TestsEditor draft={draft} onChange={onChange} />;
    case "docs":
      return <CodeEditor label="Docs" language="markdown" placeholder="Notes about this request, in Markdown" value={draft.docs} onChange={(docs) => onChange({ docs })} />;
    case "mock":
      return isSocket(draft.type) ? (
        <SocketMockEditor draft={draft} mock={mock} onChange={onChange} />
      ) : (
        <ExamplesEditor examples={draft.examples} onChange={(examples) => onChange({ examples })} />
      );
  }
}

export function RequestSections(props: SectionProps) {
  const { tabId, draft, missing } = props;
  const [picked, pick] = useSection<RequestSection>(tabId, "request", FIRST[draft.type] ?? "params");
  const sections = sectionsOf(draft).map((entry) => ({ ...entry, problem: missing.some(({ places }) => places.some((place) => place === entry.id)) }));
  const section = sections.some(({ id }) => id === picked) ? picked : sections[0]!.id;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SectionTabs sections={sections} value={section} onChange={pick} />
      <SectionContent {...props} section={section} />
    </div>
  );
}
