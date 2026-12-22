import type { KeybindingRule } from "@loop/contracts";
import { describe, expect, it } from "vitest";

import { NO_KEYBINDING_CHANGES, readKeybindingChanges, resolveKeybindings, withKeybinding, withoutKeybinding } from "./keybindingChanges.ts";
import { compileResolvedKeybindingRule, DEFAULT_RESOLVED_KEYBINDINGS } from "./keybindings.ts";

const TERMINAL: KeybindingRule = { key: "mod+j", command: "terminal.toggle" };
const NEW_N: KeybindingRule = { key: "mod+n", command: "chat.new", when: "!terminalFocus" };
const NEW_O: KeybindingRule = { key: "mod+shift+o", command: "chat.new", when: "!terminalFocus" };
const compiled = (rule: KeybindingRule) => compileResolvedKeybindingRule(rule);

describe("the person's shortcuts", () => {
  it("are oren's own until one is changed", () => {
    expect(resolveKeybindings(NO_KEYBINDING_CHANGES)).toEqual(DEFAULT_RESOLVED_KEYBINDINGS);
    expect(resolveKeybindings(readKeybindingChanges(null))).toEqual(DEFAULT_RESOLVED_KEYBINDINGS);
  });

  it("a changed one takes the default's place, last so it wins", () => {
    const rule = { ...TERMINAL, key: "mod+y" };
    const bindings = resolveKeybindings(withKeybinding(NO_KEYBINDING_CHANGES, { ...rule, replace: TERMINAL }));
    expect(bindings).toHaveLength(DEFAULT_RESOLVED_KEYBINDINGS.length);
    expect(bindings.at(-1)).toEqual(compiled(rule));
    expect(bindings).not.toContainEqual(compiled(TERMINAL));
  });

  it("reset puts everything back, after several changes too", () => {
    const once = withKeybinding(NO_KEYBINDING_CHANGES, { ...TERMINAL, key: "mod+y", replace: TERMINAL });
    const twice = withKeybinding(once, { ...TERMINAL, key: "mod+u", replace: { ...TERMINAL, key: "mod+y" } });
    expect(withKeybinding(twice, { ...TERMINAL, replace: { ...TERMINAL, key: "mod+u" } })).toEqual(NO_KEYBINDING_CHANGES);
  });

  it("reset brings back the shortcut that was changed when the command has two", () => {
    const changed = withKeybinding(NO_KEYBINDING_CHANGES, { ...NEW_O, key: "mod+y", replace: NEW_O });
    // Settings offers the command's first default, which was never changed.
    const reset = withKeybinding(changed, { ...NEW_N, replace: { ...NEW_O, key: "mod+y" } });
    expect(resolveKeybindings(reset)).toEqual(DEFAULT_RESOLVED_KEYBINDINGS);
  });

  it("an added one is removed again, and leaves the defaults alone", () => {
    const extra = { ...TERMINAL, key: "mod+y" };
    const added = withKeybinding(NO_KEYBINDING_CHANGES, extra);
    expect(resolveKeybindings(added)).toHaveLength(DEFAULT_RESOLVED_KEYBINDINGS.length + 1);
    expect(withKeybinding(added, extra)).toEqual(added);
    expect(withoutKeybinding(added, extra)).toEqual(NO_KEYBINDING_CHANGES);
  });

  it("refuses keys that are no shortcut, and skips saved rules it can't read", () => {
    expect(() => withKeybinding(NO_KEYBINDING_CHANGES, { ...TERMINAL, key: "mod+a+b" })).toThrow("isn't a shortcut");
    expect(readKeybindingChanges({ removed: [TERMINAL, 4], added: [{ key: "mod+y", command: "from.the.future" }] })).toEqual({
      removed: [TERMINAL],
      added: [],
    });
  });
});
