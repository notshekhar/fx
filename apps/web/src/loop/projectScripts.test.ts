import { describe, expect, it } from "vitest";

import { resolveShortcutCommand } from "~/keybindings";

import { primaryProjectScript, type ProjectScriptInfo, projectScriptKeybindings, scriptForCommand } from "./projectScripts";

const script = (overrides: Partial<ProjectScriptInfo>): ProjectScriptInfo => ({
  id: "dev",
  name: "Dev",
  command: "bun dev",
  icon: "play",
  runOnWorktreeCreate: false,
  async: true,
  runOnSettle: false,
  ...overrides,
});

describe("project scripts", () => {
  it("picks the first action that is neither setup nor settle as primary", () => {
    const setup = script({ id: "setup", runOnWorktreeCreate: true });
    const dev = script({ id: "dev" });
    expect(primaryProjectScript([setup, dev])).toBe(dev);
    expect(primaryProjectScript([setup])).toBe(setup);
    expect(primaryProjectScript([script({ runOnSettle: true })])).toBeNull();
  });

  it("turns each script's oren.json keybinding into script.<id>.run", () => {
    const scripts = [script({ id: "dev", keybinding: "mod+shift+r" }), script({ id: "test" })];
    const keybindings = projectScriptKeybindings(scripts);
    const event = { key: "r", metaKey: true, ctrlKey: false, shiftKey: true, altKey: false } as KeyboardEvent;
    const command = resolveShortcutCommand(event, keybindings, { platform: "MacIntel" });
    expect(command).toBe("script.dev.run");
    expect(scriptForCommand(scripts, command)?.id).toBe("dev");
  });
});
