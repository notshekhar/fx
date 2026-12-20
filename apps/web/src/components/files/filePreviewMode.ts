export const isMarkdownPreviewFile = (path: string): boolean => /\.(?:md|mdx)$/i.test(path);

/**
 * How the Files panel shows a file beyond plain source: a document with a
 * rendered/source toggle (markdown, HTML, CSV/TSV as a table), or a binary
 * format with its own viewer (PDF, ZIP, ePub). Images are decided upstream.
 */
export type RenderedPreviewKind = "markdown" | "html" | "table";
export type BinaryPreviewKind = "pdf" | "zip" | "epub";

export function renderedPreviewKind(path: string): RenderedPreviewKind | null {
  if (isMarkdownPreviewFile(path)) return "markdown";
  if (/\.html?$/i.test(path)) return "html";
  if (/\.(?:csv|tsv)$/i.test(path)) return "table";
  return null;
}

export function binaryPreviewKind(path: string): BinaryPreviewKind | null {
  if (/\.pdf$/i.test(path)) return "pdf";
  if (/\.epub$/i.test(path)) return "epub";
  if (/\.(?:zip|jar|whl|apk|vsix|nupkg)$/i.test(path)) return "zip";
  return null;
}

/** The toggle's two labels: what pressing it will show. */
export function renderToggleLabels(kind: RenderedPreviewKind): { rendered: string; source: string } {
  if (kind === "table") return { rendered: "Show as table", source: "Show source" };
  const noun = kind === "html" ? "HTML" : "markdown";
  return { rendered: `Show rendered ${noun}`, source: `Show ${noun} source` };
}

export function setMarkdownTaskChecked(
  markdown: string,
  markerOffset: number,
  checked: boolean,
): string {
  if (
    markerOffset < 0 ||
    markdown[markerOffset] !== "[" ||
    !/[ xX]/.test(markdown[markerOffset + 1] ?? "") ||
    markdown[markerOffset + 2] !== "]"
  ) {
    return markdown;
  }

  return `${markdown.slice(0, markerOffset + 1)}${checked ? "x" : " "}${markdown.slice(markerOffset + 2)}`;
}
