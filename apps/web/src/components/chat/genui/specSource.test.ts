import { describe, expect, it } from "vite-plus/test";

import { readSpecSource } from "./specSource";

const LINES = [
  { op: "add", path: "/root", value: "main" },
  {
    op: "add",
    path: "/elements/main",
    value: { type: "Stack", props: { title: "Deploys", gap: 1 }, children: ["head", "cpu", "rows"] },
  },
  { op: "add", path: "/elements/head", value: { type: "Text", props: { content: "Today" }, children: [] } },
  { op: "add", path: "/elements/cpu", value: { type: "Meter", props: { label: "cpu", value: { $state: "/cpu" } }, children: [] } },
  { op: "add", path: "/state/cpu", value: 0.72 },
  { op: "add", path: "/elements/rows", value: { type: "Table", props: { columns: [], rows: [] }, children: [] } },
  { op: "add", path: "/animate", value: { tweens: [{ path: "/cpu", from: 0, to: 0.72, ms: 800 }] } },
].map((line) => JSON.stringify(line));

const SOURCE = `${LINES.join("\n")}\n`;

const elementIds = (source: string, streaming = true) =>
  Object.keys(readSpecSource(source, streaming).spec?.elements ?? {});

describe("reading a ```spec fence while it streams", () => {
  it("grows as the text arrives in chunks, never losing what it already drew", () => {
    let drawn: string[] = [];
    let lastState: Record<string, unknown> = {};
    for (let end = 0; end <= SOURCE.length; end += 7) {
      const reading = readSpecSource(SOURCE.slice(0, end), true);
      const ids = Object.keys(reading.spec?.elements ?? {});
      expect(ids).toEqual(expect.arrayContaining(drawn));
      drawn = ids;
      lastState = reading.spec?.state ?? lastState;
    }
    expect(elementIds(SOURCE)).toEqual(["main", "head", "cpu", "rows"]);
    expect(lastState).toEqual({ cpu: 0.72 });
  });

  it("waits for the half-written last line, then applies it the moment it is whole", () => {
    const upToMeter = LINES.slice(0, 4).join("\n");
    const halfOfMeter = upToMeter.slice(0, upToMeter.length - 10);
    expect(elementIds(halfOfMeter)).toEqual(["main", "head"]);
    expect(elementIds(upToMeter)).toEqual(["main", "head", "cpu"]);
  });

  it("draws nothing until the root element exists", () => {
    expect(readSpecSource(LINES[0]!, true).spec).toBeNull();
    expect(readSpecSource(LINES.slice(0, 2).join("\n"), true).spec?.root).toBe("main");
  });

  it("leaves out children that have not arrived yet", () => {
    const spec = readSpecSource(LINES.slice(0, 3).join("\n"), true).spec;
    expect(spec?.elements.main?.children).toEqual(["head"]);
  });

  it("skips garbage lines and components outside the catalog", () => {
    const noisy = [
      LINES[0],
      "not json at all",
      '{"op":"add","path":"/elements/x","value":{"type":"Card","props":{},"children":[]}}',
      LINES[1],
      LINES[2],
    ].join("\n");
    expect(elementIds(noisy, false)).toEqual(["main", "head"]);
  });

  it("holds the animation back until the fence is complete", () => {
    expect(readSpecSource(SOURCE, true).animation).toBeNull();
    expect(readSpecSource(SOURCE, false).animation?.tweens[0]?.path).toBe("/cpu");
  });

  it("labels a submission with the root's title", () => {
    expect(readSpecSource(SOURCE, false).title).toBe("Deploys");
    expect(readSpecSource(LINES.slice(0, 1).join("\n"), false).title).toBe("UI");
  });
});
