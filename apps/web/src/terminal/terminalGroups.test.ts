import { describe, expect, it } from "vitest";

import { terminalActionOfCommand } from "./terminalActionBus";
import { appendTerminalContextsToPrompt, terminalContextLabel } from "./terminalContext";
import { cycleTerminal, MAX_TERMINALS_PER_GROUP, removeFromGroup, splitGroup, type TerminalGroup } from "./terminalGroups";

const single: TerminalGroup = { terminalIds: ["term-1"], direction: "horizontal", activeId: "term-1" };

describe("splitGroup", () => {
  it("adds a pane after the active one, with an id no tab or pane holds", () => {
    const split = splitGroup(single, "vertical", ["term-1", "term-2"])!;
    expect(split.terminalIds).toEqual(["term-1", "term-3"]);
    expect(split.activeId).toBe("term-3");
    expect(split.direction).toBe("vertical");
  });

  it("keeps a split group's direction, as t3code does", () => {
    const first = splitGroup(single, "vertical", [])!;
    const second = splitGroup({ ...first, activeId: "term-1" }, "horizontal", [])!;
    expect(second.direction).toBe("vertical");
    expect(second.terminalIds).toEqual(["term-1", "term-3", "term-2"]);
  });

  it("refuses past the cap", () => {
    let group: TerminalGroup | null = single;
    for (let index = 1; index < MAX_TERMINALS_PER_GROUP; index++) group = splitGroup(group!, "horizontal", []);
    expect(group!.terminalIds).toHaveLength(MAX_TERMINALS_PER_GROUP);
    expect(splitGroup(group!, "horizontal", [])).toBeNull();
  });
});

describe("removeFromGroup", () => {
  it("moves the caret to the neighbour when the active pane goes", () => {
    const group: TerminalGroup = { terminalIds: ["term-1", "term-2", "term-3"], direction: "horizontal", activeId: "term-2" };
    expect(removeFromGroup(group, "term-2")).toEqual({ ...group, terminalIds: ["term-1", "term-3"], activeId: "term-1" });
    expect(removeFromGroup(group, "term-3").activeId).toBe("term-2");
  });
});

describe("cycleTerminal", () => {
  it("steps and wraps both ways", () => {
    const order = ["term-1", "term-2", "term-3"];
    expect(cycleTerminal(order, "term-3", 1)).toBe("term-1");
    expect(cycleTerminal(order, "term-1", -1)).toBe("term-3");
    expect(cycleTerminal(order, null, 1)).toBe("term-1");
    expect(cycleTerminal([], null, 1)).toBeNull();
  });
});

describe("terminal context", () => {
  it("rides after the prompt as a <terminal_context> block", () => {
    const context = { id: "c1", terminalId: "term-1", terminalLabel: "Terminal", lineStart: 3, lineEnd: 4, text: "$ bun test\n1 fail" };
    expect(terminalContextLabel(context)).toBe("Terminal lines 3-4");
    expect(appendTerminalContextsToPrompt("why does this fail?", [context])).toBe(
      "why does this fail?\n\n<terminal_context>\n- Terminal lines 3-4:\n  $ bun test\n  1 fail\n</terminal_context>",
    );
    expect(appendTerminalContextsToPrompt("hi", [])).toBe("hi");
  });
});

describe("terminalActionOfCommand", () => {
  it("maps terminal keybinding commands onto the bus, and nothing else", () => {
    expect(terminalActionOfCommand("terminal.splitVertical")).toBe("splitVertical");
    expect(terminalActionOfCommand("terminal.toggle")).toBeNull();
    expect(terminalActionOfCommand("diff.toggle")).toBeNull();
  });
});
