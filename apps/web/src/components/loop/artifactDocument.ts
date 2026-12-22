/**
 * Turning an artifact's content into something safe to put on screen.
 *
 * An artifact is a page a model wrote, and this window holds the bridge to
 * oren's core. So html runs only in an iframe sandboxed WITHOUT same-origin
 * (an opaque origin: no parent DOM, no storage, no `window.loop`), and with a
 * CSP that keeps it off the network — the tool promises the agent "no
 * network", and a page that phones home is not something to open beside a
 * conversation. svg is drawn as an image, which runs no script and loads
 * nothing.
 */

/**
 * Inline script and style may run (that is what a page artifact is), and
 * data:/blob: media may load; nothing else may be fetched.
 */
export const ARTIFACT_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
  "style-src 'unsafe-inline'",
  "img-src data: blob:",
  "font-src data:",
  "media-src data: blob:",
].join("; ");

const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${ARTIFACT_CSP}">`;

const DOCTYPE_RE = /^\s*<!doctype[^>]*>/i;

/**
 * The page with the CSP as its first element.
 *
 * Placed right after the doctype, never before it: a doctype that is not the
 * first token is ignored and the page drops into quirks mode. A `<meta>`
 * before `<html>`/`<head>` still lands in the head — the parser opens both
 * implicitly — and it must come first so it governs everything after it.
 */
export function sandboxedHtml(content: string): string {
  const doctype = DOCTYPE_RE.exec(content)?.[0];
  return doctype ? `${doctype}${CSP_META}${content.slice(doctype.length)}` : `${CSP_META}${content}`;
}

export function svgDataUrl(content: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(content)}`;
}

/**
 * `content` as one fenced markdown code block, so the chat's own code block
 * (header, copy, wrap, shiki) renders it. The fence is longer than any run of
 * backticks inside, so the code cannot close it early.
 */
export function fencedCode(content: string, language: string | null): string {
  const longestRun = Math.max(0, ...(content.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}${language ?? ""}\n${content}\n${fence}`;
}
