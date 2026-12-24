import type { KeybindingCommand } from "@loop/contracts";
import { DEFAULT_KEYBINDINGS } from "@loop/shared/keybindings";
import { expect, it, vi } from "vitest";

import type { RightPanelSurface } from "../../rightPanelStore";
import type { SurfaceOpeners } from "../RightPanelSurfaceChoices";
import { rightPanelCommands } from "./rightPanelCommands";

const TABS: readonly RightPanelSurface[] = [{ id: "files", kind: "files" }, { id: "api", kind: "api" }, { id: "diff", kind: "diff" }];

function panelWith({ tabs = TABS, active = 0, open = true, openers = {} }: { tabs?: readonly RightPanelSurface[]; active?: number; open?: boolean; openers?: Partial<SurfaceOpeners> } = {}) {
  const done: string[] = [];
  const input = {
    thread: { activeThreadRef: {} },
    panel: { rightPanelOpen: open, rightPanelState: { isOpen: open, surfaces: tabs, activeSurfaceId: null }, activeRightPanelSurface: tabs[active] ?? null },
    surfaces: {
      openers,
      toggleRightPanel: () => done.push("toggle"),
      toggleRightPanelMaximized: () => done.push("maximize"),
      activateRightPanelSurface: ({ id }: RightPanelSurface) => done.push(`show ${id}`),
    },
    closers: { closeRightPanelSurface: ({ id }: RightPanelSurface) => done.push(`close ${id}`) },
  };
  const commands = rightPanelCommands(input as never);
  return (...pressed: KeybindingCommand[]) => {
    for (const command of pressed) commands[command]!();
    return done;
  };
}

it("moves through the tabs and around the ends, and closes the one shown", () => {
  expect(panelWith({ active: 2 })("rightPanel.nextTab", "rightPanel.previousTab", "rightPanel.closeTab")).toEqual(["show files", "show api", "close diff"]);
  expect(panelWith({ active: 0 })("rightPanel.previousTab")).toEqual(["show diff"]);
});

it("leaves the tabs of a closed panel alone", () => {
  expect(panelWith({ open: false })("rightPanel.nextTab", "rightPanel.closeTab")).toEqual([]);
});

it("shows a tab that is there, opens one that isn't, and puts the panel away the second time", () => {
  const database = vi.fn();
  expect(panelWith()("rightPanel.api")).toEqual(["show api"]);
  expect(panelWith({ active: 1 })("rightPanel.api")).toEqual(["toggle"]);
  expect(panelWith({ active: 1, open: false })("rightPanel.api")).toEqual(["show api"]);
  panelWith({ openers: { database, device: null } })("rightPanel.database", "rightPanel.device");
  expect(database).toHaveBeenCalledOnce();
});

it("answers every right panel shortcut there is", () => {
  const press = panelWith();
  for (const { command } of DEFAULT_KEYBINDINGS) if (command.startsWith("rightPanel.")) expect(() => press(command)).not.toThrow();
});

it("gives no two shortcuts the same keys in the same place", () => {
  const seen = DEFAULT_KEYBINDINGS.map(({ key, when }) => `${key} ${when ?? ""}`);
  expect(seen.filter((rule, index) => seen.indexOf(rule) !== index)).toEqual([]);
});
