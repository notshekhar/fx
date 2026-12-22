import { describe, expect, test } from "bun:test";

import { choicesFor } from "./ImportProjectDialog";

const project = (cwd: string, count: number, updatedAt: number) => ({ cwd, count, updatedAt });

describe("where an import can go", () => {
  test("its own folder's project first, picked, then the others newest first", () => {
    const choices = choicesFor(
      { sessionId: "s", cwd: "/Users/me/Documents/app", title: "t", updatedAt: null, project: "/Users/me/documents/app/" },
      [project("/Users/me/old", 2, 1), project("/Users/me/documents/app/", 1, 5), project("/Users/me/new", 3, 9)],
    );
    expect(choices.map((choice) => [choice.cwd, choice.note, choice.fresh])).toEqual([
      ["/Users/me/documents/app/", "Where it ran · 1 thread", false],
      ["/Users/me/new", "3 threads", false],
      ["/Users/me/old", "2 threads", false],
    ]);
  });

  test("a folder oren has no project for is offered as a new one", () => {
    const [first] = choicesFor({ sessionId: "s", cwd: "/tmp/x", title: null, updatedAt: null }, [project("/Users/me/new", 3, 9)]);
    expect(first).toEqual({ cwd: "/tmp/x", note: "Where it ran · new project", fresh: true });
  });
});
