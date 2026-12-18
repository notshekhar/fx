import { describe, expect, it } from "vite-plus/test";

import { ARTIFACT_CSP, fencedCode, sandboxedHtml, svgDataUrl } from "./artifactDocument";

describe("sandboxedHtml", () => {
  it("puts the CSP right after the doctype so the page keeps standards mode", () => {
    const page = sandboxedHtml("<!DOCTYPE html><html><head></head><body>hi</body></html>");
    expect(page.startsWith("<!DOCTYPE html><meta http-equiv=\"Content-Security-Policy\"")).toBe(true);
    expect(page).toContain(ARTIFACT_CSP);
    expect(page.endsWith("<body>hi</body></html>")).toBe(true);
  });

  it("puts the CSP first in a fragment with no doctype", () => {
    expect(sandboxedHtml("<p>hi</p>")).toMatch(/^<meta http-equiv="Content-Security-Policy"[^>]*><p>hi<\/p>$/);
  });

  it("blocks the network", () => {
    expect(ARTIFACT_CSP).toContain("default-src 'none'");
    expect(ARTIFACT_CSP).not.toMatch(/https?:|\*/);
  });
});

describe("fencedCode", () => {
  it("fences with the language", () => {
    expect(fencedCode("const a = 1;", "ts")).toBe("```ts\nconst a = 1;\n```");
    expect(fencedCode("x", null)).toBe("```\nx\n```");
  });

  it("outgrows any backtick run inside so the code cannot close the fence", () => {
    expect(fencedCode("a ```` b", "md")).toBe("`````md\na ```` b\n`````");
  });
});

describe("svgDataUrl", () => {
  it("encodes the svg into an image url", () => {
    const url = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>');
    expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(url.slice(url.indexOf(",") + 1))).toContain("<rect");
  });
});
