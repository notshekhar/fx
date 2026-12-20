import { describe, expect, it } from "vitest";

import {
  searchModelMentions,
  searchProjectMentions,
  searchPullRequestMentions,
  searchThreadMentions,
} from "./composerContextMentions";

describe("the @ and # menus' references", () => {
  it("matches threads by title, leaving out the thread you are in", () => {
    const threads = [
      { sessionId: "a", title: "Fix the login bug", folder: "/work/app" },
      { sessionId: "b", title: "Login page design", folder: "/work/site" },
    ];
    expect(searchThreadMentions(threads, "login", "a").map((item) => [item.label, item.description])).toEqual([
      ["Login page design", "site"],
    ]);
    expect(searchThreadMentions(threads, "login bug", null)[0]?.ref).toEqual({ kind: "thread", value: "a", params: {} });
  });

  it("matches projects by title or folder name and references the folder path", () => {
    const [project] = searchProjectMentions([{ title: "api", path: "/Users/me/code/api" }], "api");
    expect(project?.ref).toEqual({ kind: "project", value: "/Users/me/code/api", params: {} });
  });

  it("matches models by name, and by agent after a colon (t3code's @opus:claude)", () => {
    const models = [
      { id: "claude-code/opus", name: "Opus", agentName: "Claude Code" },
      { id: "opencode/opus", name: "Opus", agentName: "OpenCode" },
    ];
    expect(searchModelMentions(models, "opus")).toHaveLength(2);
    expect(searchModelMentions(models, "opus:claude").map((item) => item.ref.value)).toEqual(["claude-code/opus"]);
  });

  it("matches pull requests by number prefix or by words, carrying url and branch", () => {
    const prs = [
      { number: 12, title: "Add goals", url: "https://github.com/o/r/pull/12", headRef: "goals", author: "me" },
      { number: 120, title: "Fix login", url: "https://github.com/o/r/pull/120", headRef: "fix-login", author: null },
    ];
    expect(searchPullRequestMentions(prs, "12").map((item) => item.label)).toEqual(["#12 Add goals", "#120 Fix login"]);
    expect(searchPullRequestMentions(prs, "login")).toMatchObject([
      { ref: { kind: "pr", value: "120", params: { url: "https://github.com/o/r/pull/120", branch: "fix-login" } } },
    ]);
  });
});
