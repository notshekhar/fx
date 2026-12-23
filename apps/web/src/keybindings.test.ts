import { describe, expect, it } from "vitest";

import {
  type KeybindingCommand,
  type KeybindingShortcut,
  type KeybindingWhenNode,
  type ResolvedKeybindingsConfig,
} from "@loop/contracts";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@loop/shared/keybindings";
import {
  formatShortcutLabel,
  modelPickerJumpCommandForIndex,
  modelPickerJumpIndexFromCommand,
  isOpenFavoriteEditorShortcut,
  resolveShortcutCommand,
  shortcutLabelForCommand,
  threadJumpCommandForIndex,
  threadJumpIndexFromCommand,
  threadTraversalDirectionFromCommand,
  type ShortcutEventLike,
} from "./keybindings";

function event(overrides: Partial<ShortcutEventLike> = {}): ShortcutEventLike {
  return {
    key: "j",
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    ...overrides,
  };
}

function modShortcut(
  key: string,
  overrides: Partial<Omit<KeybindingShortcut, "key">> = {},
): KeybindingShortcut {
  return {
    key,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    modKey: true,
    ...overrides,
  };
}

function whenIdentifier(name: string): KeybindingWhenNode {
  return { type: "identifier", name };
}

function whenNot(node: KeybindingWhenNode): KeybindingWhenNode {
  return { type: "not", node };
}

function whenAnd(left: KeybindingWhenNode, right: KeybindingWhenNode): KeybindingWhenNode {
  return { type: "and", left, right };
}

interface TestBinding {
  shortcut: KeybindingShortcut;
  command: KeybindingCommand;
  whenAst?: KeybindingWhenNode;
}

function compile(bindings: TestBinding[]): ResolvedKeybindingsConfig {
  return bindings.map((binding) => ({
    command: binding.command,
    shortcut: binding.shortcut,
    ...(binding.whenAst ? { whenAst: binding.whenAst } : {}),
  }));
}

const DEFAULT_BINDINGS = compile([
  { shortcut: modShortcut("b"), command: "sidebar.toggle" },
  { shortcut: modShortcut("b", { altKey: true }), command: "rightPanel.toggle" },
  {
    shortcut: modShortcut("d"),
    command: "diff.toggle",
    whenAst: whenNot(whenIdentifier("previewFocus")),
  },
  {
    shortcut: modShortcut("k"),
    command: "commandPalette.toggle",
    whenAst: whenNot(whenIdentifier("previewFocus")),
  },
  {
    shortcut: modShortcut("p"),
    command: "filePicker.toggle",
    whenAst: whenNot(whenIdentifier("previewFocus")),
  },
  {
    shortcut: modShortcut("f", { shiftKey: true }),
    command: "projectSearch.toggle",
    whenAst: whenNot(whenIdentifier("previewFocus")),
  },
  {
    shortcut: modShortcut("m", { shiftKey: true }),
    command: "modelPicker.toggle",
    whenAst: whenNot(whenIdentifier("previewFocus")),
  },
  { shortcut: modShortcut("o", { shiftKey: true }), command: "chat.new" },
  { shortcut: modShortcut("n", { shiftKey: true }), command: "chat.newLocal" },
  { shortcut: modShortcut("o"), command: "editor.openFavorite" },
  { shortcut: modShortcut("[", { shiftKey: true }), command: "thread.previous" },
  { shortcut: modShortcut("]", { shiftKey: true }), command: "thread.next" },
  { shortcut: modShortcut("1"), command: "thread.jump.1" },
  { shortcut: modShortcut("2"), command: "thread.jump.2" },
  { shortcut: modShortcut("3"), command: "thread.jump.3" },
  {
    shortcut: modShortcut("1"),
    command: "modelPicker.jump.1",
    whenAst: whenIdentifier("modelPickerOpen"),
  },
  {
    shortcut: modShortcut("2"),
    command: "modelPicker.jump.2",
    whenAst: whenIdentifier("modelPickerOpen"),
  },
  {
    shortcut: modShortcut("3"),
    command: "modelPicker.jump.3",
    whenAst: whenIdentifier("modelPickerOpen"),
  },
]);

describe("when clauses", () => {
  it("supports when expressions", () => {
    const keybindings = compile([
      {
        shortcut: modShortcut("\\"),
        command: "preview.refresh",
        whenAst: whenAnd(whenIdentifier("previewOpen"), whenNot(whenIdentifier("previewFocus"))),
      },
    ]);
    expect(resolveShortcutCommand(event({ key: "\\", ctrlKey: true }), keybindings, {
        platform: "Win32",
        context: { previewOpen: true, previewFocus: false },
      })).toBe("preview.refresh");
    expect(resolveShortcutCommand(event({ key: "\\", ctrlKey: true }), keybindings, {
        platform: "Win32",
        context: { previewOpen: false, previewFocus: false },
      })).toBeNull();
  });

  it("supports when boolean literals", () => {
    const keybindings = compile([
      { shortcut: modShortcut("n"), command: "chat.new", whenAst: whenIdentifier("true") },
      { shortcut: modShortcut("m"), command: "chat.new", whenAst: whenIdentifier("false") },
    ]);

    expect(resolveShortcutCommand(event({ key: "n", ctrlKey: true }), keybindings, {
        platform: "Linux",
      })).toBe("chat.new");
    expect(resolveShortcutCommand(event({ key: "m", ctrlKey: true }), keybindings, {
        platform: "Linux",
      })).toBeNull();
  });
});

describe("shortcutLabelForCommand", () => {
  it("returns the effective binding label", () => {
    const bindings = compile([
      {
        shortcut: modShortcut("\\"),
        command: "preview.refresh",
        whenAst: whenIdentifier("previewFocus"),
      },
      {
        shortcut: modShortcut("\\", { shiftKey: true }),
        command: "preview.refresh",
        whenAst: whenNot(whenIdentifier("previewFocus")),
      },
    ]);
    expect(shortcutLabelForCommand(bindings, "preview.refresh", {
        platform: "Linux",
        context: { previewFocus: false },
      })).toBe("Ctrl+Shift+\\");
  });

  it("returns effective labels for global commands", () => {
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "sidebar.toggle", "MacIntel")).toBe("⌘B");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "chat.new", "MacIntel")).toBe("⇧⌘O");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "diff.toggle", "Linux")).toBe("Ctrl+D");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "rightPanel.toggle", "MacIntel")).toBe("⌥⌘B");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "commandPalette.toggle", "MacIntel")).toBe("⌘K");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "filePicker.toggle", "MacIntel")).toBe("⌘P");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "projectSearch.toggle", "MacIntel")).toBe("⇧⌘F");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "modelPicker.toggle", "Linux")).toBe("Ctrl+Shift+M");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "editor.openFavorite", "Linux")).toBe("Ctrl+O");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "thread.jump.3", "MacIntel")).toBe("⌘3");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "thread.previous", "Linux")).toBe("Ctrl+Shift+[");
    expect(shortcutLabelForCommand(DEFAULT_BINDINGS, "modelPicker.jump.3", {
        platform: "MacIntel",
        context: { modelPickerOpen: true },
      })).toBe("⌘3");
  });

  it("returns null for commands shadowed by a later conflicting shortcut", () => {
    const bindings = compile([
      { shortcut: modShortcut("1", { shiftKey: true }), command: "thread.jump.1" },
      { shortcut: modShortcut("1", { shiftKey: true }), command: "thread.jump.7" },
    ]);

    expect(shortcutLabelForCommand(bindings, "thread.jump.1", "MacIntel")).toBeNull();
    expect(shortcutLabelForCommand(bindings, "thread.jump.7", "MacIntel")).toBe("⇧⌘1");
  });

  it("respects when-context while resolving labels", () => {
    const bindings = compile([
      { shortcut: modShortcut("d"), command: "diff.toggle" },
      {
        shortcut: modShortcut("d"),
        command: "preview.refresh",
        whenAst: whenIdentifier("previewFocus"),
      },
    ]);

    expect(shortcutLabelForCommand(bindings, "diff.toggle", {
        platform: "Linux",
        context: { previewFocus: false },
      })).toBe("Ctrl+D");
    expect(shortcutLabelForCommand(bindings, "diff.toggle", {
        platform: "Linux",
        context: { previewFocus: true },
      })).toBeNull();
    expect(shortcutLabelForCommand(bindings, "preview.refresh", {
        platform: "Linux",
        context: { previewFocus: true },
      })).toBe("Ctrl+D");
  });
});

describe("thread navigation helpers", () => {
  it("maps jump commands to visible thread indices", () => {
    expect(threadJumpCommandForIndex(0)).toBe("thread.jump.1");
    expect(threadJumpCommandForIndex(2)).toBe("thread.jump.3");
    expect(threadJumpCommandForIndex(9)).toBeNull();
    expect(threadJumpIndexFromCommand("thread.jump.1")).toBe(0);
    expect(threadJumpIndexFromCommand("thread.jump.3")).toBe(2);
    expect(threadJumpIndexFromCommand("thread.next")).toBeNull();
  });

  it("maps traversal commands to directions", () => {
    expect(threadTraversalDirectionFromCommand("thread.previous")).toBe("previous");
    expect(threadTraversalDirectionFromCommand("thread.next")).toBe("next");
    expect(threadTraversalDirectionFromCommand("thread.jump.1")).toBeNull();
    expect(threadTraversalDirectionFromCommand(null)).toBeNull();
  });
});

describe("model picker navigation helpers", () => {
  it("maps jump commands to visible model indices", () => {
    expect(modelPickerJumpCommandForIndex(0)).toBe("modelPicker.jump.1");
    expect(modelPickerJumpCommandForIndex(2)).toBe("modelPicker.jump.3");
    expect(modelPickerJumpCommandForIndex(9)).toBeNull();
    expect(modelPickerJumpIndexFromCommand("modelPicker.jump.1")).toBe(0);
    expect(modelPickerJumpIndexFromCommand("modelPicker.jump.3")).toBe(2);
    expect(modelPickerJumpIndexFromCommand("thread.jump.1")).toBeNull();
  });
});

describe("chat/editor shortcuts", () => {
  it("matches editor.openFavorite shortcut", () => {
    expect(isOpenFavoriteEditorShortcut(event({ key: "o", metaKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
      })).toBe(true);
    expect(isOpenFavoriteEditorShortcut(event({ key: "o", ctrlKey: true }), DEFAULT_BINDINGS, {
        platform: "Linux",
      })).toBe(true);
  });

  it("matches commandPalette.toggle shortcut outside preview focus", () => {
    expect(resolveShortcutCommand(event({ key: "k", metaKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
        context: { previewFocus: false },
      })).toBe("commandPalette.toggle");
    expect(resolveShortcutCommand(event({ key: "k", metaKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
        context: { previewFocus: true },
      })).not.toBe("commandPalette.toggle");
  });

  it("matches filePicker.toggle shortcut outside preview focus", () => {
    expect(resolveShortcutCommand(event({ key: "p", metaKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
        context: { previewFocus: false },
      })).toBe("filePicker.toggle");
    expect(resolveShortcutCommand(event({ key: "p", metaKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
        context: { previewFocus: true },
      })).not.toBe("filePicker.toggle");
  });

  it("matches projectSearch.toggle shortcut outside preview focus", () => {
    expect(resolveShortcutCommand(event({ key: "f", metaKey: true, shiftKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
        context: { previewFocus: false },
      })).toBe("projectSearch.toggle");
    expect(resolveShortcutCommand(event({ key: "f", metaKey: true, shiftKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
        context: { previewFocus: true },
      })).not.toBe("projectSearch.toggle");
  });

  it("matches diff.toggle shortcut outside preview focus", () => {
    expect(resolveShortcutCommand(event({ key: "d", metaKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
        context: { previewFocus: false },
      })).toBe("diff.toggle");
    expect(resolveShortcutCommand(event({ key: "d", metaKey: true }), DEFAULT_BINDINGS, {
        platform: "MacIntel",
        context: { previewFocus: true },
      })).not.toBe("diff.toggle");
  });
});

describe("cross-command precedence", () => {
  it("uses when + order so a later focused rule overrides a global rule", () => {
    const keybindings = compile([
      { shortcut: modShortcut("n"), command: "chat.new" },
      {
        shortcut: modShortcut("n"),
        command: "preview.refresh",
        whenAst: whenIdentifier("previewFocus"),
      },
    ]);

    expect(resolveShortcutCommand(event({ key: "n", metaKey: true }), keybindings, {
        platform: "MacIntel",
        context: { previewFocus: true },
      })).toBe("preview.refresh");
    expect(resolveShortcutCommand(event({ key: "n", metaKey: true }), keybindings, {
        platform: "MacIntel",
        context: { previewFocus: false },
      })).toBe("chat.new");
  });

  it("still lets a later global rule win when both rules match", () => {
    const keybindings = compile([
      {
        shortcut: modShortcut("n"),
        command: "preview.refresh",
        whenAst: whenIdentifier("previewFocus"),
      },
      { shortcut: modShortcut("n"), command: "chat.new" },
    ]);

    expect(resolveShortcutCommand(event({ key: "n", ctrlKey: true }), keybindings, {
        platform: "Linux",
        context: { previewFocus: true },
      })).toBe("chat.new");
  });
});

describe("resolveShortcutCommand", () => {
  it("returns dynamic script commands", () => {
    const keybindings = compile([{ shortcut: modShortcut("r"), command: "script.setup.run" }]);

    expect(resolveShortcutCommand(event({ key: "r", ctrlKey: true }), keybindings, {
        platform: "Linux",
      })).toBe("script.setup.run");
  });

  it("matches bracket shortcuts using the physical key code", () => {
    expect(resolveShortcutCommand(
        event({ key: "{", code: "BracketLeft", metaKey: true, shiftKey: true }),
        DEFAULT_BINDINGS,
        {
          platform: "MacIntel",
        },
      )).toBe("thread.previous");
    expect(resolveShortcutCommand(
        event({ key: "}", code: "BracketRight", ctrlKey: true, shiftKey: true }),
        DEFAULT_BINDINGS,
        {
          platform: "Linux",
        },
      )).toBe("thread.next");
  });

  it("matches Option-modified letters using the physical key code on macOS", () => {
    expect(resolveShortcutCommand(
        event({ key: "∫", code: "KeyB", metaKey: true, altKey: true }),
        DEFAULT_BINDINGS,
        { platform: "MacIntel" },
      )).toBe("rightPanel.toggle");
  });
});

describe("formatShortcutLabel", () => {
  it("formats labels for macOS", () => {
    expect(formatShortcutLabel(modShortcut("d", { shiftKey: true }), "MacIntel")).toBe("⇧⌘D");
  });

  it("formats labels for non-macOS", () => {
    expect(formatShortcutLabel(modShortcut("d", { shiftKey: true }), "Linux")).toBe("Ctrl+Shift+D");
  });

  it("formats labels for plus key", () => {
    expect(formatShortcutLabel(modShortcut("+"), "MacIntel")).toBe("⌘+");
    expect(formatShortcutLabel(modShortcut("+"), "Linux")).toBe("Ctrl++");
  });
});

describe("plus key parsing", () => {
  it("matches the plus key shortcut", () => {
    const plusBindings = compile([{ shortcut: modShortcut("+"), command: "diff.toggle" }]);
    expect(resolveShortcutCommand(event({ key: "+", metaKey: true }), plusBindings, {
        platform: "MacIntel",
      })).toBe("diff.toggle");
    expect(resolveShortcutCommand(event({ key: "+", ctrlKey: true }), plusBindings, {
        platform: "Linux",
      })).toBe("diff.toggle");
  });
});

describe("while a prompt is being written", () => {
  const press = (key: string, promptEditing: boolean) =>
    resolveShortcutCommand(
      event({ key, metaKey: true }),
      DEFAULT_RESOLVED_KEYBINDINGS,
      { platform: "MacIntel", context: { promptEditing } },
    );

  it("leaves ⌘↓ and ⌘L to the input", () => {
    expect(press("ArrowDown", true)).toBeNull();
    expect(press("l", true)).toBeNull();
    expect(press("ArrowDown", false)).toBe("chat.follow");
    expect(press("l", false)).toBe("chat.reply");
  });
});
