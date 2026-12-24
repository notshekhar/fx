/** Text to read in the middle of a page, coloured as what it is, and as tall as it needs to be up to a point. */
import { useMemo } from "react";

import { bodyKind, prettyText } from "../response/bodyKind";
import { CodeEditor } from "./CodeEditor";

export function CodeText({ label, text, contentType = "", pretty = false, fill = false }: { label: string; text: string; contentType?: string; /** Laid out to read, instead of as it was. */ pretty?: boolean; /** Takes the height there is. */ fill?: boolean }) {
  const { language } = useMemo(() => bodyKind({ contentType, text }), [contentType, text]);
  const shown = useMemo(() => (pretty ? prettyText(text, language) : text), [pretty, text, language]);
  return <CodeEditor key={language} className={fill ? "" : "flex-none [&_.cm-editor]:max-h-96"} label={label} language={language} value={shown} />;
}
