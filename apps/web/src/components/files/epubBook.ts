/**
 * An ePub's reading order, read from the archive: `META-INF/container.xml`
 * names the package (OPF), whose spine lists the chapters in order, and the
 * EPUB 3 nav document (or the EPUB 2 NCX) gives them titles.
 *
 * Parsed with patterns rather than DOMParser so it also runs in tests, which
 * have no DOM. These files are machine-written and regular; a book whose
 * package cannot be read this way is reported as unreadable, not guessed at.
 */
import { listZipEntries, readZipText, type ZipEntry } from "./zipArchive";

export interface EpubChapter {
  /** Archive path of the chapter's XHTML. */
  readonly path: string;
  readonly title: string;
}

export interface EpubBook {
  readonly title: string | null;
  readonly chapters: readonly EpubChapter[];
  readonly entries: readonly ZipEntry[];
}

export async function openEpub(bytes: Uint8Array): Promise<EpubBook> {
  const entries = listZipEntries(bytes);
  const container = await readZipText(bytes, entries, "META-INF/container.xml");
  const packagePath = container ? attribute(firstTag(container, "rootfile") ?? "", "full-path") : null;
  const opf = packagePath ? await readZipText(bytes, entries, packagePath) : null;
  if (!packagePath || !opf) throw new Error("This ePub has no readable package file");

  const manifest = new Map(
    tags(opf, "item").map((tag) => [attribute(tag, "id"), { href: attribute(tag, "href"), tag }] as const),
  );
  const spine = tags(opf, "itemref").flatMap((tag) => {
    const href = manifest.get(attribute(tag, "idref"))?.href;
    return href ? [resolveArchivePath(packagePath, href)] : [];
  });
  const titles = await chapterTitles(bytes, entries, packagePath, [...manifest.values()]);
  return {
    title: elementText(opf, "dc:title"),
    chapters: spine.map((path, index) => ({ path, title: titles.get(path) ?? `Chapter ${index + 1}` })),
    entries,
  };
}

/** Titles by chapter path, from the nav document, or the NCX for EPUB 2. */
async function chapterTitles(
  bytes: Uint8Array,
  entries: readonly ZipEntry[],
  packagePath: string,
  items: readonly { href: string | null; tag: string }[],
): Promise<Map<string, string>> {
  const nav = items.find((item) => /properties="[^"]*\bnav\b/.test(item.tag));
  const ncx = items.find((item) => /application\/x-dtbncx\+xml/.test(item.tag));
  const source = nav ?? ncx;
  if (!source?.href) return new Map();
  const tocPath = resolveArchivePath(packagePath, source.href);
  const toc = await readZipText(bytes, entries, tocPath);
  if (!toc) return new Map();
  const pairs = nav ? navLinks(toc) : ncxLinks(toc);
  return new Map(pairs.map(([href, title]) => [resolveArchivePath(tocPath, href.split("#")[0]!), title]));
}

function navLinks(xhtml: string): [string, string][] {
  return [...xhtml.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1]!, stripTags(m[2]!)]);
}

function ncxLinks(ncx: string): [string, string][] {
  return [...ncx.matchAll(/<navLabel>\s*<text>([\s\S]*?)<\/text>\s*<\/navLabel>\s*<content\b[^>]*src="([^"]+)"/g)].map(
    (m) => [m[2]!, stripTags(m[1]!)],
  );
}

/** A path inside the archive, relative to the file that mentions it. */
export function resolveArchivePath(fromFile: string, href: string): string {
  const parts = fromFile.split("/").slice(0, -1);
  for (const segment of decodeURIComponent(href).split("/")) {
    if (segment === "..") parts.pop();
    else if (segment !== "." && segment !== "") parts.push(segment);
  }
  return parts.join("/");
}

function tags(xml: string, name: string): string[] {
  return [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>`, "g"))].map((m) => m[0]);
}

const firstTag = (xml: string, name: string) => tags(xml, name)[0] ?? null;

function attribute(tag: string, name: string): string | null {
  return new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

function elementText(xml: string, name: string): string | null {
  const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(xml);
  return match ? stripTags(match[1]!) : null;
}

const stripTags = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
