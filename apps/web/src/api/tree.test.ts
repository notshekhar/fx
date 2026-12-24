import type { Collection, FolderNode, RequestNode } from "@oren/api-client";
import { describe, expect, it } from "vitest";

import { explorerRows, foldersAround, nodesUnder, requestsIn } from "./tree";

const request = (path: string, name: string, more: Partial<RequestNode> = {}): RequestNode => ({ kind: "request", path, name, type: "http", socketIO: false, method: "GET", url: "", seq: 1, about: "", ...more });
const list = request("/c/users/list.yml", "List users", { url: "{{host}}/users" });
const users: FolderNode = { kind: "folder", path: "/c/users", name: "Users", seq: 1, children: [list] };
const login = request("/c/login.yml", "Log in", { method: "POST", about: "Gives a token for all users" });
const collection = { root: "/c", name: "Shop", nodes: [users, login], environments: [], environment: null, error: null } as unknown as Collection;

const keys = (expanded: string[], search = "") => explorerRows([collection], new Set(expanded), search).map(({ key }) => key);

describe("the explorer", () => {
  it("shows what is open", () => {
    expect(keys([])).toEqual(["/c"]);
    expect(keys(["/c", "/c/users"])).toEqual(["/c", "/c/users", "/c/users/list.yml", "/c/login.yml"]);
  });

  it("finds every word in names, folders, URLs and docs, names first", () => {
    expect(keys([], "users")).toEqual(["/c", "/c/users/list.yml", "/c/login.yml"]);
    expect(keys([], "post token")).toEqual(["/c", "/c/login.yml"]);
    expect(keys([], "nothing")).toEqual([]);
  });
});

it("walks folders", () => {
  expect(requestsIn(nodesUnder(collection, "/c"))).toEqual([list, login]);
  expect(nodesUnder(collection, "/c/users")).toEqual([list]);
  expect(foldersAround(collection.nodes, list.path)).toEqual([users]);
});
