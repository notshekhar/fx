import { expect, it } from "vitest";

import { fileChoices, splitTypedPath } from "./fileChoices";

const entry = (name: string) => ({ name, fullPath: `/home/${name}` });

it("reads the folder from what is typed so far", () => {
  expect(splitTypedPath("~/code/sho")).toEqual({ folder: "~/code/", name: "sho" });
  expect(splitTypedPath("/data/")).toEqual({ folder: "/data/", name: "" });
  expect(splitTypedPath("sho")).toEqual({ folder: "~/", name: "sho" });
});

it("lists folders before files, and only folders from an older oren", () => {
  const entries = [entry("work"), entry("code")];
  expect(fileChoices({ entries, files: [entry("a.db")] }).map(({ name }) => name)).toEqual(["code", "work", "a.db"]);
  expect(fileChoices({ entries }).every(({ isFolder }) => isFolder)).toBe(true);
});
