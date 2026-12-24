/** What a request carries. Each kind of body keeps its own text while another is tried. */
import type { Body, Row } from "@oren/api-client";
import { FileUpIcon, WandSparklesIcon } from "lucide-react";

import { formatJson } from "~/api/json";
import { pathForFile } from "~/lib/filePaths";
import { useCurrentMachineId } from "~/loop/currentMachine";

import { PickSelect } from "../automation/fields";
import { pickFiles } from "../chat/composerFiles";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Centered } from "../workbench/Centered";
import { IconButton } from "../workbench/IconButton";
import { CodeEditor } from "./editor/CodeEditor";
import { PartTitle, RowTable } from "./RowTable";

const MODES = [
  { value: "none", label: "No body" },
  { value: "json", label: "JSON" },
  { value: "form-urlencoded", label: "Form" },
  { value: "multipart-form", label: "Multipart form" },
  { value: "text", label: "Text" },
  { value: "xml", label: "XML" },
  { value: "file", label: "File" },
];

interface BodyProps {
  readonly body: Body;
  readonly onChange: (body: Body) => void;
}

const FILES = /^@file\((.*)\)$/s;

/** Absolute paths of files picked on this computer; none when nothing was picked. */
async function pickPaths(): Promise<string[]> {
  return (await pickFiles()).flatMap((file) => pathForFile(file) ?? []);
}

function MultipartRows({ rows, onChange }: { rows: readonly Row[]; onChange: (rows: readonly Row[]) => void }) {
  const isHere = useCurrentMachineId() === null;
  const attach = async (row: Row, change: (row: Row) => void) => {
    const paths = await pickPaths();
    if (paths.length > 0) change({ ...row, value: `@file(${paths.join("|")})` });
  };
  return (
    <RowTable
      renderExtra={(row, change) =>
        isHere ? (
          <IconButton active={FILES.test(row.value)} label="Send a file" onClick={() => void attach(row, change)}>
            <FileUpIcon />
          </IconButton>
        ) : null
      }
      rows={rows}
      valueLabel="Value or @file(path)"
      onChange={onChange}
    />
  );
}

function FileBody({ body, onChange }: BodyProps) {
  const isHere = useCurrentMachineId() === null;
  const choose = async () => {
    const [filePath] = await pickPaths();
    if (filePath) onChange({ ...body, filePath });
  };
  return (
    <div className="max-w-md space-y-3 p-3">
      <div className="flex gap-2">
        <Input aria-label="File" className="min-w-0 flex-1 font-mono" placeholder="Path of the file to send" size="sm" value={body.filePath} onChange={(event) => onChange({ ...body, filePath: event.target.value })} />
        {isHere ? (
          <Button size="sm" variant="outline" onClick={() => void choose()}>
            Choose…
          </Button>
        ) : null}
      </div>
      <Input
        aria-label="Content type"
        className="font-mono"
        placeholder="Content type (from the file's name)"
        size="sm"
        value={body.fileContentType}
        onChange={(event) => onChange({ ...body, fileContentType: event.target.value })}
      />
    </div>
  );
}

function BodyContent({ body, onChange }: BodyProps) {
  switch (body.mode) {
    case "none":
      return <Centered>This request has no body.</Centered>;
    case "json":
      return <CodeEditor key="json" label="JSON body" language="json" placeholder={'{ "name": "{{name}}" }'} value={body.json} onChange={(json) => onChange({ ...body, json })} />;
    case "text":
      return <CodeEditor key="text" label="Text body" language="text" value={body.text} onChange={(text) => onChange({ ...body, text })} />;
    case "xml":
      return <CodeEditor key="xml" label="XML body" language="xml" value={body.xml} onChange={(xml) => onChange({ ...body, xml })} />;
    case "form-urlencoded":
      return <RowTable rows={body.form} onChange={(form) => onChange({ ...body, form })} />;
    case "multipart-form":
      return <MultipartRows rows={body.multipart} onChange={(multipart) => onChange({ ...body, multipart })} />;
    case "file":
      return <FileBody body={body} onChange={onChange} />;
    default:
      return <Centered>oren can't edit a “{body.mode}” body. It stays in the file as it is.</Centered>;
  }
}

export function BodyEditor({ body, onChange }: BodyProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center justify-between px-2">
        <PickSelect className="h-6 min-h-0 w-36 min-w-0 text-xs sm:min-h-6" label="Kind of body" options={MODES} value={body.mode} onChange={(mode) => onChange({ ...body, mode })} />
        {body.mode === "json" ? (
          <IconButton disabled={body.json.trim() === ""} label="Format" onClick={() => onChange({ ...body, json: formatJson(body.json) })}>
            <WandSparklesIcon />
          </IconButton>
        ) : null}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <BodyContent body={body} onChange={onChange} />
      </div>
    </div>
  );
}

export function GraphqlEditor({ body, onChange }: BodyProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CodeEditor label="Query" language="graphql" placeholder={"query {\n  users { id name }\n}"} value={body.query} onChange={(query) => onChange({ ...body, query })} />
      <div className="flex h-[35%] shrink-0 flex-col border-border/60 border-t">
        <PartTitle>Variables</PartTitle>
        <CodeEditor label="Variables" language="json" placeholder='{ "id": 1 }' value={body.queryVariables} onChange={(queryVariables) => onChange({ ...body, queryVariables })} />
      </div>
    </div>
  );
}
