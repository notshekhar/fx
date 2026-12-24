import { beforeEach, describe, expect, it } from "vitest";

import { useApiWorkspaces, workspaceActions } from "./workspaceStore";

const shop = workspaceActions("/shop");
const request = (path: string) => ({ kind: "request", root: "/shop/api", path }) as const;
const workspaceOf = (project: string) => useApiWorkspaces.getState().projects[project];
const paths = () => workspaceOf("/shop")!.tabs.map((tab) => ("path" in tab ? tab.path : tab.kind));

beforeEach(() => useApiWorkspaces.setState({ projects: {} }));

describe("a project's workspace", () => {
  it("is its own", () => {
    shop.open(request("/shop/api/a.yml"), true);
    workspaceActions("/blog").open({ kind: "history" }, true);
    expect(paths()).toEqual(["/shop/api/a.yml"]);
    expect(workspaceOf("/blog")!.tabs).toHaveLength(1);
  });

  it("reuses the tab that was only looked at, unless it was kept", () => {
    shop.open(request("a"), false);
    shop.open(request("b"), false);
    expect(paths()).toEqual(["b"]);
    shop.keep(workspaceOf("/shop")!.activeTabId!);
    shop.open(request("c"), false);
    shop.open(request("b"), false);
    expect(paths()).toEqual(["b", "c"]);
    expect(workspaceOf("/shop")!.activeTabId).toBe(workspaceOf("/shop")!.tabs[0]!.id);
  });

  it("closes the tabs of what is gone", () => {
    shop.open(request("/shop/api/users/a.yml"), true);
    shop.open(request("/shop/api/users2.yml"), true);
    shop.open({ kind: "history" }, true);
    shop.closeWithin("/shop/api/users");
    expect(paths()).toEqual(["/shop/api/users2.yml", "history"]);
    shop.keepCollections([]);
    expect(paths()).toEqual(["history"]);
  });
});
