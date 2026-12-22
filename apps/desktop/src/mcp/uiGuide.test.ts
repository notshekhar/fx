/**
 * The guide an agent reads before drawing UI: it must teach the ```spec
 * format, name every component the renderer draws, and ask for real data.
 */
import { describe, expect, test } from "bun:test";
import { formatUiSubmission, uiCatalog, UI_COMPONENT_TYPES } from "@oren/genui";

import { uiGuide } from "./uiGuide.js";

describe("ui_guide", () => {
  const guide = uiGuide();

  test("teaches the ```spec fence of JSONL patch lines", () => {
    expect(guide).toContain("```spec");
    expect(guide).toContain('{"op":"add","path":"/root","value":"main"}');
    expect(guide).toContain("RFC 6902");
  });

  test("names every component the renderer draws, with its props", () => {
    for (const name of UI_COMPONENT_TYPES) expect(guide).toContain(`- ${name}: {`);
  });

  test("offers exactly the components the renderer draws", () => {
    expect([...uiCatalog.componentNames].sort()).toEqual([...UI_COMPONENT_TYPES].sort());
  });

  test("describes submit as a message to the agent, not a terminal exit", () => {
    expect(guide).toContain(formatUiSubmission("Deploy", { result: "iad1", state: { region: "iad1" } }));
    expect(guide).not.toContain("TUI");
  });

  test("asks for real data, never json-render's invented samples", () => {
    expect(guide).not.toMatch(/realistic sample data/i);
    expect(guide).toContain("Never invent data");
  });
});
