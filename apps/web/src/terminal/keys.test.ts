import { describe, expect, it } from "vite-plus/test";

import type { ShortcutEventLike } from "../keybindings";
import {
  isTerminalClearShortcut,
  terminalChordData,
  terminalDeleteShortcutData,
  terminalNavigationShortcutData,
} from "./keys";

function event(overrides: Partial<ShortcutEventLike> = {}): ShortcutEventLike {
  return { key: "j", metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...overrides };
}

describe("isTerminalClearShortcut", () => {
  it("matches Ctrl+L on all platforms", () => {
    expect(isTerminalClearShortcut(event({ key: "l", ctrlKey: true }), "Linux")).toBe(true);
    expect(isTerminalClearShortcut(event({ key: "l", ctrlKey: true }), "MacIntel")).toBe(true);
  });

  it("matches Cmd+K on macOS only", () => {
    expect(isTerminalClearShortcut(event({ key: "k", metaKey: true }), "MacIntel")).toBe(true);
    expect(isTerminalClearShortcut(event({ key: "k", metaKey: true }), "Linux")).toBe(false);
  });

  it("ignores non-keydown events", () => {
    expect(
      isTerminalClearShortcut(event({ type: "keyup", key: "l", ctrlKey: true }), "Linux"),
    ).toBe(false);
  });
});

describe("terminalDeleteShortcutData", () => {
  it("maps Cmd+Backspace on macOS to delete-to-line-start", () => {
    expect(terminalDeleteShortcutData(event({ key: "Backspace", metaKey: true }), "MacIntel")).toBe(
      "\u0015",
    );
  });

  it("ignores non-macOS platforms and modified variants", () => {
    expect(terminalDeleteShortcutData(event({ key: "Backspace", metaKey: true }), "Linux")).toBe(
      null,
    );
    expect(
      terminalDeleteShortcutData(
        event({ key: "Backspace", metaKey: true, altKey: true }),
        "MacIntel",
      ),
    ).toBe(null);
  });
});

describe("terminalNavigationShortcutData", () => {
  it("maps Option+Arrow on macOS to word movement", () => {
    expect(
      terminalNavigationShortcutData(event({ key: "ArrowLeft", altKey: true }), "MacIntel"),
    ).toBe("\u001bb");
    expect(
      terminalNavigationShortcutData(event({ key: "ArrowRight", altKey: true }), "MacIntel"),
    ).toBe("\u001bf");
  });

  it("maps Cmd+Arrow on macOS to line movement", () => {
    expect(
      terminalNavigationShortcutData(event({ key: "ArrowLeft", metaKey: true }), "MacIntel"),
    ).toBe("\u0001");
    expect(
      terminalNavigationShortcutData(event({ key: "ArrowRight", metaKey: true }), "MacIntel"),
    ).toBe("\u0005");
  });

  it("maps Ctrl+Arrow on non-macOS to word movement", () => {
    expect(
      terminalNavigationShortcutData(event({ key: "ArrowLeft", ctrlKey: true }), "Win32"),
    ).toBe("\u001bb");
    expect(
      terminalNavigationShortcutData(event({ key: "ArrowRight", ctrlKey: true }), "Linux"),
    ).toBe("\u001bf");
  });

  it("rejects unsupported combinations", () => {
    expect(
      terminalNavigationShortcutData(
        event({ key: "ArrowLeft", shiftKey: true, altKey: true }),
        "MacIntel",
      ),
    ).toBe(null);
    expect(
      terminalNavigationShortcutData(event({ key: "ArrowLeft", metaKey: true }), "Linux"),
    ).toBe(null);
    expect(terminalNavigationShortcutData(event({ key: "a", altKey: true }), "MacIntel")).toBe(
      null,
    );
  });
});

describe("terminalChordData", () => {
  it("turns each editor chord into the bytes readline expects", () => {
    expect(terminalChordData(event({ key: "ArrowLeft", altKey: true }), "MacIntel")).toBe(
      "\u001bb",
    );
    expect(terminalChordData(event({ key: "Backspace", metaKey: true }), "MacIntel")).toBe(
      "\u0015",
    );
    expect(terminalChordData(event({ key: "k", metaKey: true }), "MacIntel")).toBe("\u000c");
  });

  it("leaves ordinary keys to the shell", () => {
    expect(terminalChordData(event({ key: "a" }), "MacIntel")).toBe(null);
    expect(terminalChordData(event({ key: "c", ctrlKey: true }), "MacIntel")).toBe(null);
  });
});
