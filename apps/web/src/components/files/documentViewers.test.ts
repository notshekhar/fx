import { describe, expect, it } from "vitest";

import { parseDelimited } from "./delimitedText";
import { openEpub, resolveArchivePath } from "./epubBook";
import { renderEpubChapter } from "./epubChapter";
import { binaryPreviewKind, renderedPreviewKind } from "./filePreviewMode";
import { listZipEntries, readZipEntry } from "./zipArchive";

/**
 * A real ZIP, written byte for byte: local headers, data (stored, or deflated
 * by the platform's CompressionStream), central directory and end record.
 */
async function buildZip(files: Record<string, string>, deflate = true): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path);
    const raw = encoder.encode(text);
    const method = deflate && raw.length > 0 ? 8 : 0;
    const data = method === 8 ? await deflateRaw(raw) : raw;
    const local = new Uint8Array(30 + name.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return concat([...locals, ...centrals, end]);
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

describe("zip archive", () => {
  it("lists entries and reads stored and deflated ones back", async () => {
    for (const deflate of [false, true]) {
      const zip = await buildZip({ "src/": "", "src/a.ts": "export const a = 1;\n".repeat(20) }, deflate);
      const entries = listZipEntries(zip);
      expect(entries.map((entry) => [entry.path, entry.directory])).toEqual([
        ["src/", true],
        ["src/a.ts", false],
      ]);
      const text = new TextDecoder().decode(await readZipEntry(zip, entries[1]!));
      expect(text).toBe("export const a = 1;\n".repeat(20));
    }
  });

  it("says plainly when the bytes are not a zip", () => {
    expect(() => listZipEntries(new TextEncoder().encode("not a zip at all"))).toThrow("Not a zip archive");
  });
});

describe("epub", () => {
  const book = {
    "mimetype": "application/epub+zip",
    "META-INF/container.xml": `<container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    "OEBPS/content.opf": `<package><metadata><dc:title>Tiny Book</dc:title></metadata><manifest>
      <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      <item id="c1" href="text/one.xhtml" media-type="application/xhtml+xml"/>
      <item id="c2" href="text/two.xhtml" media-type="application/xhtml+xml"/>
      <item id="img" href="images/dot.svg" media-type="image/svg+xml"/>
    </manifest><spine><itemref idref="c2"/><itemref idref="c1"/></spine></package>`,
    "OEBPS/nav.xhtml": `<nav><ol><li><a href="text/one.xhtml">The <b>First</b></a></li><li><a href="text/two.xhtml#top">Second</a></li></ol></nav>`,
    "OEBPS/text/one.xhtml": `<html><head><script>alert(1)</script></head><body><img src="../images/dot.svg"/>one</body></html>`,
    "OEBPS/text/two.xhtml": `<html><head></head><body>two</body></html>`,
    "OEBPS/images/dot.svg": `<svg xmlns="http://www.w3.org/2000/svg"/>`,
  };

  it("reads the spine in order, titled from the nav document", async () => {
    const opened = await openEpub(await buildZip(book));
    expect(opened.title).toBe("Tiny Book");
    expect(opened.chapters).toEqual([
      { path: "OEBPS/text/two.xhtml", title: "Second" },
      { path: "OEBPS/text/one.xhtml", title: "The First" },
    ]);
  });

  it("renders a chapter self-contained: images inlined, scripts dropped", async () => {
    const zip = await buildZip(book);
    const opened = await openEpub(zip);
    const html = await renderEpubChapter(zip, opened.entries, "OEBPS/text/one.xhtml", {
      foreground: "black",
      background: "white",
    });
    expect(html).not.toContain("<script");
    expect(html).toContain('src="data:image/svg+xml;base64,');
  });

  it("resolves paths relative to the file that names them", () => {
    expect(resolveArchivePath("OEBPS/text/one.xhtml", "../images/a%20b.png")).toBe("OEBPS/images/a b.png");
  });
});

describe("delimited text", () => {
  it("handles quoted delimiters, newlines and doubled quotes", () => {
    const table = parseDelimited('name,note\r\n"Doe, Jane","said ""hi""\nthen left"\nbob,\n', ",");
    expect(table.rows).toEqual([
      ["name", "note"],
      ["Doe, Jane", 'said "hi"\nthen left'],
      ["bob", ""],
    ]);
    expect(table.truncated).toBe(false);
  });

  it("reads TSV and stops at the row cap", () => {
    expect(parseDelimited("a\tb\n1\t2", "\t").rows).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    const capped = parseDelimited("x\n".repeat(10), ",", 3);
    expect(capped.rows).toHaveLength(3);
    expect(capped.truncated).toBe(true);
  });
});

describe("file preview kinds", () => {
  it("routes documents to their viewers", () => {
    expect(renderedPreviewKind("README.md")).toBe("markdown");
    expect(renderedPreviewKind("site/index.HTML")).toBe("html");
    expect(renderedPreviewKind("data.tsv")).toBe("table");
    expect(renderedPreviewKind("main.ts")).toBeNull();
    expect(binaryPreviewKind("paper.pdf")).toBe("pdf");
    expect(binaryPreviewKind("book.epub")).toBe("epub");
    expect(binaryPreviewKind("dist/app.whl")).toBe("zip");
    expect(binaryPreviewKind("photo.png")).toBeNull();
  });
});
