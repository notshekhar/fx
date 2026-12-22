/**
 * An artifact's body, by kind. What may run where is decided in
 * artifactDocument.ts: html only inside a sandboxed, offline iframe; svg as an
 * image; markdown, code and mermaid through the chat's own markdown renderer,
 * which sanitises embedded html.
 */
import type { ScopedThreadRef } from "@loop/contracts";

import ChatMarkdown from "../ChatMarkdown";
import type { Artifact } from "../../loop/artifacts";
import { fencedCode, sandboxedHtml, svgDataUrl } from "./artifactDocument";

/**
 * `allow-scripts` and nothing else. Without `allow-same-origin` the page gets
 * an opaque origin; without the rest it cannot navigate the app, open
 * windows or submit forms.
 */
const HTML_SANDBOX = "allow-scripts";

function HtmlArtifact({ artifact }: { readonly artifact: Artifact }) {
  return (
    <iframe
      className="min-h-0 w-full flex-1 border-0 bg-white"
      referrerPolicy="no-referrer"
      sandbox={HTML_SANDBOX}
      srcDoc={sandboxedHtml(artifact.content)}
      title={artifact.title}
    />
  );
}

function SvgArtifact({ artifact }: { readonly artifact: Artifact }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-6">
      <img
        alt={artifact.title}
        className="max-h-full max-w-full object-contain"
        draggable={false}
        src={svgDataUrl(artifact.content)}
      />
    </div>
  );
}

function MarkdownBody({
  text,
  threadRef,
  note,
}: {
  readonly text: string;
  readonly threadRef: ScopedThreadRef | null;
  readonly note?: string;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="mx-auto w-full max-w-3xl px-5 py-5">
        {note ? <p className="mb-3 text-[12px] text-muted-foreground/80">{note}</p> : null}
        <ChatMarkdown cwd={undefined} isStreaming={false} text={text} threadRef={threadRef ?? undefined} />
      </div>
    </div>
  );
}

/** oren draws no mermaid diagrams yet, so the source is shown, highlighted, with a word on why. */
const MERMAID_NOTE = "Mermaid diagrams are shown as source here.";

export function ArtifactContent({
  artifact,
  threadRef,
}: {
  readonly artifact: Artifact;
  readonly threadRef: ScopedThreadRef | null;
}) {
  switch (artifact.kind) {
    case "html":
      return <HtmlArtifact artifact={artifact} />;
    case "svg":
      return <SvgArtifact artifact={artifact} />;
    case "markdown":
      return <MarkdownBody text={artifact.content} threadRef={threadRef} />;
    case "code":
      return <MarkdownBody text={fencedCode(artifact.content, artifact.language)} threadRef={threadRef} />;
    case "mermaid":
      return (
        <MarkdownBody note={MERMAID_NOTE} text={fencedCode(artifact.content, "mermaid")} threadRef={threadRef} />
      );
  }
}
