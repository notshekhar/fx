import { describe, expect, it } from "vitest";

import {
  groupWorkRuns,
  joinsRun,
  joinsWorkRun,
  kindIdOf,
  runSentence,
  staysVisibleInFold,
  workRunItemOf,
  type RunItem,
} from "./loopVerbGroup";

interface Item {
  id: string;
  name: string;
  isError?: boolean;
  isPartial?: boolean;
  interrupted?: boolean;
  /** A thought rather than a call. */
  thought?: boolean;
  streaming?: boolean;
  /** A row that is neither (an approval, a hook line). */
  notATool?: boolean;
}

const item = (id: string, name: string, extra: Partial<Item> = {}): Item => ({
  id,
  name,
  ...extra,
});
const thought = (id: string, extra: Partial<Item> = {}): Item =>
  item(id, "thinking", { thought: true, ...extra });

const runItemOf = (entry: Item): RunItem | null => {
  if (entry.notATool) return null;
  if (entry.thought) return { kind: "thought", streaming: entry.streaming === true };
  return {
    kind: "tool",
    tool: {
      name: entry.name,
      isError: entry.isError === true,
      isPartial: entry.isPartial === true,
      ...(entry.interrupted ? { interrupted: true } : {}),
    },
  };
};

const runs = (items: readonly Item[]) => groupWorkRuns(items, runItemOf);

/** `["Thought twice, read a file", "plan", …]` — what the timeline would draw. */
const drawn = (items: readonly Item[]) =>
  runs(items).map((run) => (run.kind === "group" ? run.sentence : run.item.name));

const tool = (name: string) => ({ kind: "tool" as const, toolName: name });

describe("classifying a tool", () => {
  it("knows loop's builtins", () => {
    expect(kindIdOf("read")).toBe("file");
    expect(kindIdOf("ls")).toBe("dir");
    expect(kindIdOf("grep")).toBe("search");
    expect(kindIdOf("bash")).toBe("command");
    expect(kindIdOf("edit")).toBe("edit");
  });

  it("describes a tool it did not write by where it came from", () => {
    expect(kindIdOf("linear__create_issue")).toBe("mcp");
    expect(kindIdOf("sentry__list_errors")).toBe("mcp");
    expect(kindIdOf("search_issues")).toBe("extension");
  });
});

describe("what joins a run", () => {
  it("takes calls whose detail is noise, running or not", () => {
    for (const name of ["read", "ls", "bash", "edit", "write", "linear__x", "frobnicate", "ask"]) {
      expect(joinsRun({ name, isError: false, isPartial: false })).toBe(true);
    }
    expect(joinsRun({ name: "read", isError: false, isPartial: true })).toBe(true);
  });

  it("keeps the surfaces the user reads on their own rows", () => {
    for (const name of ["plan", "enter_plan_mode", "exit_plan_mode"]) {
      expect(joinsRun({ name, isError: false, isPartial: false })).toBe(false);
    }
  });

  it("reads a work-log entry's thought or call off its payload", () => {
    expect(workRunItemOf({ loop: { thinking: { text: "hmm", streaming: true } } })).toEqual({
      kind: "thought",
      streaming: true,
    });
    expect(workRunItemOf({ loop: { thinking: { text: "  ", streaming: false } } })).toBeNull();
    expect(workRunItemOf({ loop: { tool: { name: "read" } } })).toMatchObject({ kind: "tool" });
    expect(joinsWorkRun({ loop: { tool: { name: "plan" } } })).toBe(false);
    expect(joinsWorkRun({})).toBe(false);
  });
});

describe("the sentence a run reads as, Delta's way", () => {
  it("says what it did, kind by kind in first-seen order, thoughts included", () => {
    expect(
      runSentence([
        { kind: "thought" },
        tool("read"),
        tool("read"),
        { kind: "thought" },
        tool("bash"),
      ]),
    ).toBe("Thought twice, read 2 files, ran a command");
  });

  it("merges tools that share a kind", () => {
    expect(runSentence([tool("grep"), tool("glob"), tool("grep")])).toBe("Searched 3 times");
  });

  it("calls MCP and extension tools just tools", () => {
    expect(runSentence([tool("linear__x"), tool("frobnicate")])).toBe("Called 2 tools");
  });

  it("uses an article for one", () => {
    expect(runSentence([tool("bash"), tool("edit")])).toBe("Ran a command, made an edit");
  });
});

describe("folding a work log", () => {
  it("keeps thoughts and calls in one run, in order", () => {
    const [run] = runs([thought("t1"), item("a", "read"), thought("t2"), item("b", "bash")]);
    expect(run?.kind === "group" && run.items.map((entry) => entry.id)).toEqual([
      "t1",
      "a",
      "t2",
      "b",
    ]);
    expect(drawn([thought("t1"), item("a", "read")])).toEqual(["Thought, read a file"]);
  });

  it("leaves a lone thought on its own row — a run needs a call", () => {
    expect(drawn([thought("t1")])).toEqual(["thinking"]);
  });

  it("folds from one call", () => {
    expect(drawn([item("a", "read")])).toEqual(["Read a file"]);
  });

  it("keeps a running step counted AND visible under the header", () => {
    const [run] = runs([item("a", "read"), item("b", "bash", { isPartial: true })]);
    expect(run?.kind).toBe("group");
    if (run?.kind !== "group") return;
    expect(run.running).toBe(true);
    expect(run.sentence).toBe("Read a file, ran a command");
    expect(run.shown.map((entry) => entry.id)).toEqual(["b"]);
  });

  it("shows a streaming thought under the header too", () => {
    const [run] = runs([item("a", "read"), thought("t", { streaming: true })]);
    expect(run?.kind === "group" && run.shown.map((entry) => entry.id)).toEqual(["t"]);
  });

  it("shows a call the turn cut off, the way the terminal does", () => {
    const [run] = runs([item("a", "read"), item("b", "bash", { interrupted: true })]);
    expect(run?.kind === "group" && run.shown.map((entry) => entry.id)).toEqual(["b"]);
    expect(run?.kind === "group" && run.running).toBe(false);
  });

  it("breaks the run around a call that keeps its own row", () => {
    expect(drawn([item("a", "read"), item("b", "plan"), item("c", "read")])).toEqual([
      "Read a file",
      "plan",
      "Read a file",
    ]);
  });

  it("gives each of oren's own tools its own row, in place", () => {
    expect(kindIdOf("oren__artifact_create")).toBe("oren");
    expect(kindIdOf("oren__settings_set")).toBe("oren");
    expect(
      drawn([item("a", "read"), item("b", "oren__artifact_create"), item("c", "oren__artifact_update"), item("d", "read")]),
    ).toEqual(["Read a file", "oren__artifact_create", "oren__artifact_update", "Read a file"]);
  });

  it("folds oren's briefing tool like any call — it draws nothing", () => {
    expect(kindIdOf("oren__ui_guide")).toBe("orenGuide");
    expect(drawn([item("a", "oren__ui_guide"), item("b", "read")])).toEqual(["Read oren's guide, read a file"]);
  });

  it("keeps oren's surfaces on screen in a folded turn, and nothing else", () => {
    const entry = (name: string) => ({ loop: { tool: { name } } });
    expect(staysVisibleInFold(entry("oren__artifact_create"))).toBe(true);
    expect(staysVisibleInFold(entry("oren__thread_start"))).toBe(true);
    expect(staysVisibleInFold(entry("oren__ui_guide"))).toBe(false);
    expect(staysVisibleInFold(entry("read"))).toBe(false);
    expect(staysVisibleInFold({ loop: { thinking: { text: "hmm", streaming: false } } })).toBe(false);
  });

  it("breaks the run around a row that is not a thought or call", () => {
    expect(
      drawn([item("a", "read"), item("b", "approval", { notATool: true }), item("c", "read")]),
    ).toEqual(["Read a file", "approval", "Read a file"]);
  });

  it("keeps the head of a run stable as steps join it", () => {
    const before = runs([item("a", "read"), item("b", "read")]);
    const after = runs([item("a", "read"), item("b", "read"), thought("c")]);
    expect(before[0]?.kind === "group" && before[0].items[0]?.id).toBe("a");
    expect(after[0]?.kind === "group" && after[0].items[0]?.id).toBe("a");
  });

  it("keeps every entry — a fold hides rows, it does not drop them", () => {
    const entries = [item("a", "read"), thought("b"), item("c", "grep"), item("d", "plan")];
    const seen = runs(entries).flatMap((run) => (run.kind === "group" ? run.items : [run.item]));
    expect(seen.map((entry) => entry.id)).toEqual(["a", "b", "c", "d"]);
  });
});
