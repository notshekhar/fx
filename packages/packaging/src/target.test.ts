import { describe, expect, test } from "bun:test";
import { parseTarget, runsOn } from "./target.js";

const linuxX64 = parseTarget("linux-x64");
const macArm = parseTarget("darwin-arm64");

describe("runsOn", () => {
  test("a package with no platform fields runs everywhere", () => {
    expect(runsOn({}, linuxX64)).toBe(true);
  });

  test("another platform's binary package is left out", () => {
    const macBinary = { os: ["darwin"], cpu: ["arm64"] };
    expect(runsOn(macBinary, macArm)).toBe(true);
    expect(runsOn(macBinary, linuxX64)).toBe(false);
    expect(runsOn({ os: ["linux"], cpu: ["arm64"] }, linuxX64)).toBe(false);
  });

  test("Linux keeps glibc and drops musl-only builds", () => {
    expect(runsOn({ os: ["linux"], cpu: ["x64"], libc: ["glibc"] }, linuxX64)).toBe(true);
    expect(runsOn({ os: ["linux"], cpu: ["x64"], libc: ["musl"] }, linuxX64)).toBe(false);
    expect(runsOn({ os: ["linux"], cpu: ["x64"], libc: null }, linuxX64)).toBe(true);
  });

  test("negated entries exclude just that value", () => {
    expect(runsOn({ os: ["!win32"] }, linuxX64)).toBe(true);
    expect(runsOn({ os: ["!linux"] }, linuxX64)).toBe(false);
  });
});

test("what an app is not built for is refused", () => {
  expect(() => parseTarget("win32-x64")).toThrow(/unsupported target/);
  expect(parseTarget("win32-x64", ["win32-x64"])).toEqual({ platform: "win32", arch: "x64" });
  expect(() => parseTarget("linux-x64", ["win32-x64"])).toThrow(/unsupported target/);
  expect(() => parseTarget("linux")).toThrow(/unsupported target/);
});
