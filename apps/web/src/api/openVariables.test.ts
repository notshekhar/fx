import { expect, it } from "vitest";

import { openCollectionVariables } from "./openVariables";
import { useApiWorkspaces, workspaceActions } from "./workspaceStore";

it("opens the collection's settings once, in the tab it already has", () => {
  const workspace = workspaceActions("/project");
  const settings = workspace.open({ kind: "scope", root: "/shop", path: "/shop" }, true);
  const request = workspace.open({ kind: "request", root: "/shop", path: "/shop/a.yml" }, true);
  expect(request).not.toBe(settings);
  openCollectionVariables(workspace, "/shop");
  const { tabs, activeTabId } = useApiWorkspaces.getState().projects["/project"]!;
  expect([tabs.length, activeTabId]).toEqual([2, settings]);
});
