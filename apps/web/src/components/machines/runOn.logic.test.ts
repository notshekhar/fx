import { EnvironmentId } from "@loop/contracts";
import { describe, expect, test } from "bun:test";

import type { Machine } from "../../loop/machines";
import { isTypedPath, runOnOptions, sameProjectFolder } from "./runOn.logic";

const here = EnvironmentId.make("primary");
const studio: Machine = { id: "studio-id", name: "studio", host: "studio", state: "online" };
const mini: Machine = { id: "mini-id", name: "mini", host: "mini", state: "offline" };
const environment = (id: string, label: string) => ({ environmentId: EnvironmentId.make(id), label });

describe("where a new thread can run", () => {
  test("this machine first, then the others by name, each online or not", () => {
    const options = runOnOptions(
      [environment("studio-id", "studio"), environment("primary", "This machine"), environment("mini-id", "mini")],
      [studio, mini],
      here,
    );
    expect(options.map(({ label, online }) => [label, online])).toEqual([
      ["This machine", true],
      ["mini", false],
      ["studio", true],
    ]);
  });

  test("a machine being removed is no longer offered", () => {
    expect(runOnOptions([environment("primary", "This machine"), environment("studio-id", "studio")], [], here)).toHaveLength(1);
  });
});

describe("the same project on another machine", () => {
  test("is the same path, else the only folder of that name", () => {
    expect(sameProjectFolder("/Users/me/fx", ["/work/fx", "/Users/me/fx"])).toBe("/Users/me/fx");
    expect(sameProjectFolder("/Users/me/fx", ["/home/me/code/FX", "/home/me/other"])).toBe("/home/me/code/FX");
  });

  test("is asked for when two could be it, or none", () => {
    expect(sameProjectFolder("/Users/me/fx", ["/a/fx", "/b/fx"])).toBeNull();
    expect(sameProjectFolder("/Users/me/fx", ["/a/loop"])).toBeNull();
  });
});

test("a typed path is browsed, a name is searched", () => {
  expect(["~/code", "/work", "C:\\work"].map(isTypedPath)).toEqual([true, true, true]);
  expect(isTypedPath("fx")).toBe(false);
});
