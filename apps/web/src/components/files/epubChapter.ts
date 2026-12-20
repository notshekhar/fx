/**
 * One ePub chapter as a self-contained HTML document for a sandboxed iframe.
 *
 * The iframe has no origin to resolve the book's relative paths against, so
 * stylesheets are inlined and images become data URLs; scripts are dropped
 * (the frame runs none anyway). A base style keeps the text readable in the
 * app's own colours whatever the book's CSS says about the page.
 */
import { resolveArchivePath } from "./epubBook";
import { readZipEntry, type ZipEntry } from "./zipArchive";

export interface ChapterColors {
  readonly foreground: string;
  readonly background: string;
}

export async function renderEpubChapter(
  bytes: Uint8Array,
  entries: readonly ZipEntry[],
  chapterPath: string,
  colors: ChapterColors,
): Promise<string> {
  const read = (path: string) => {
    const entry = entries.find((candidate) => candidate.path === path);
    return entry ? readZipEntry(bytes, entry) : Promise.resolve(null);
  };
  const raw = await read(chapterPath);
  if (!raw) throw new Error(`Missing chapter ${chapterPath}`);
  let html = new TextDecoder().decode(raw).replace(/<script\b[\s\S]*?<\/script>/gi, "");
  html = await replaceAsync(html, /<link\b[^>]*href="([^"]+\.css)"[^>]*\/?>/gi, async (_tag, href) => {
    const css = await read(resolveArchivePath(chapterPath, href));
    return css ? `<style>${new TextDecoder().decode(css)}</style>` : "";
  });
  html = await replaceAsync(html, /(<(?:img|image)\b[^>]*?\s(?:src|xlink:href|href)=")([^"]+)"/gi, async (_m, head, src) => {
    if (/^(?:data|https?):/i.test(src)) return `${head}${src}"`;
    const image = await read(resolveArchivePath(chapterPath, src));
    return image ? `${head}data:${imageType(src)};base64,${toBase64(image)}"` : `${head}"`;
  });
  return withBaseStyle(html, colors);
}

function withBaseStyle(html: string, colors: ChapterColors): string {
  const style = `<style>
    html { color-scheme: light dark; }
    body { margin: 0 auto; max-width: 42rem; padding: 1.5rem 1.25rem 3rem; font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: ${colors.foreground} !important; background: ${colors.background} !important; }
    img, svg { max-width: 100%; height: auto; }
    a { color: inherit; }
  </style>`;
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${style}</head>`) : `${style}${html}`;
}

async function replaceAsync(
  text: string,
  pattern: RegExp,
  replace: (...groups: string[]) => Promise<string>,
): Promise<string> {
  const matches = [...text.matchAll(pattern)];
  const replacements = await Promise.all(matches.map((match) => replace(...(match as unknown as string[]))));
  let result = "";
  let last = 0;
  matches.forEach((match, index) => {
    result += text.slice(last, match.index) + replacements[index];
    last = match.index + match[0].length;
  });
  return result + text.slice(last);
}

function imageType(path: string): string {
  const extension = path.split(".").pop()?.toLowerCase();
  if (extension === "svg") return "image/svg+xml";
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  return `image/${extension ?? "png"}`;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}
