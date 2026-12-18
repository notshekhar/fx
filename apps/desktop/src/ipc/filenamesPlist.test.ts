import { describe, expect, test } from "bun:test";

import { pathsFromFilenamesPlist } from "./filenamesPlist.js";

describe("pathsFromFilenamesPlist", () => {
  test("reads every copied file, unescaping XML", () => {
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><array>
  <string>/Users/me/My Notes.txt</string>
  <string>/tmp/a&amp;b.png</string>
</array></plist>`;
    expect(pathsFromFilenamesPlist(plist)).toEqual(["/Users/me/My Notes.txt", "/tmp/a&b.png"]);
  });

  test("nothing copied: no paths", () => {
    expect(pathsFromFilenamesPlist("")).toEqual([]);
  });
});
