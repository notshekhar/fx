import { expect, test } from "bun:test";

import { tailnetName } from "./tailnetName.js";

test("the name is kept when macOS renames the computer", () => {
  const saved = new Map<string, unknown>();
  const settings = {
    get: <T>(key: string) => saved.get(key) as T | undefined,
    set: (key: string, value: unknown) => void saved.set(key, value),
  };
  expect(tailnetName(settings, "MacBook-Pro")).toBe("oren-MacBook-Pro");
  expect(tailnetName(settings, "MacBook-Pro-2")).toBe("oren-MacBook-Pro");
});
