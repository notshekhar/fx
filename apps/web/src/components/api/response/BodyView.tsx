/** A response's body: laid out, as a tree, as it came, or as it would look. */
import type { ApiResponse } from "@oren/api-client";
import { CopyIcon, DownloadIcon } from "lucide-react";
import { useMemo } from "react";

import { sizeText } from "~/api/format";
import { parseJson } from "~/api/json";
import { useSection } from "~/api/tabSections";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { Button } from "../../ui/button";
import { Segmented } from "../../ui/segmented";
import { Centered } from "../../workbench/Centered";
import { IconButton } from "../../workbench/IconButton";
import { CodeEditor } from "../editor/CodeEditor";
import { attempt } from "../panelContext";
import { bodyKind, type BodyView as View, fileNameFor, prettyText } from "./bodyKind";
import { JsonTree } from "./JsonTree";

const VIEW_LABELS: Readonly<Record<View, string>> = { tree: "Tree", pretty: "Pretty", raw: "Raw", preview: "Preview" };

function bytesOf({ text, base64 }: ApiResponse): Blob {
  return new Blob([base64 === null ? (text ?? "") : Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))]);
}

function save(response: ApiResponse): void {
  const url = URL.createObjectURL(bytesOf(response));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileNameFor(response);
  link.click();
  URL.revokeObjectURL(url);
}

function Preview({ response }: { response: ApiResponse }) {
  const { base64, text, contentType } = response;
  if (contentType.toLowerCase().startsWith("image/")) {
    const source = base64 === null ? `data:image/svg+xml,${encodeURIComponent(text ?? "")}` : `data:${contentType};base64,${base64}`;
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4">
        <img alt="The response" className="max-h-full max-w-full object-contain" src={source} />
      </div>
    );
  }
  // An empty sandbox: the page runs no scripts and has no origin.
  return <iframe className="min-h-0 w-full flex-1 bg-white" sandbox="" srcDoc={text ?? ""} title="Preview of the response" />;
}

function Content({ response, view }: { response: ApiResponse; view: View }) {
  const text = response.text ?? "";
  const { language } = bodyKind(response);
  const parsed = useMemo(() => (view === "tree" ? parseJson(text) : undefined), [view, text]);
  const shown = useMemo(() => (view === "pretty" ? prettyText(text, language) : text), [view, text, language]);
  if (view === "preview") return <Preview response={response} />;
  if (view === "tree" && parsed !== undefined) return <JsonTree value={parsed} />;
  return <CodeEditor key={`${view}:${language}`} label="Response body" language={language} value={shown} />;
}

function NotText({ response }: { response: ApiResponse }) {
  return (
    <Centered>
      <p>
        {sizeText(response.size)} of {response.contentType || "data"}, which isn't text.
      </p>
      {response.cut ? <p>It is too big to save from here.</p> : (
        <Button size="sm" variant="outline" onClick={() => save(response)}>
          <DownloadIcon className="size-3.5" />
          Save it
        </Button>
      )}
    </Centered>
  );
}

export function BodyView({ tabId, response }: { tabId: string; response: ApiResponse }) {
  const { views } = useMemo(() => bodyKind(response), [response]);
  const [picked, pick] = useSection<View>(tabId, "body", views[0] ?? "raw");
  if (response.size === 0) return <Centered>The response has no body.</Centered>;
  if (views.length === 0) return <NotText response={response} />;
  // Another send may have brought another kind of body.
  const view = views.includes(picked) ? picked : views[0]!;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-8 shrink-0 items-center gap-1 px-2">
        {views.length > 1 ? <Segmented options={views.map((value) => ({ value, label: VIEW_LABELS[value] }))} value={view} onChange={pick} /> : null}
        <span className="min-w-0 flex-1 truncate px-1 text-[11px] text-muted-foreground">{response.cut ? `The first part of ${sizeText(response.size)}` : ""}</span>
        {response.text === null ? null : (
          <IconButton label="Copy the body" onClick={() => void attempt("copy it", () => writeTextToClipboard(response.text!))}>
            <CopyIcon />
          </IconButton>
        )}
        <IconButton disabled={response.cut} hint={response.cut ? "Too big to save from here" : ""} label="Save as a file" onClick={() => save(response)}>
          <DownloadIcon />
        </IconButton>
      </div>
      <Content response={response} view={view} />
    </div>
  );
}
