/**
 * The person's own shortcuts (Settings → Keybindings), as changes to oren's
 * defaults. The window knows the defaults and what a rule means; core keeps
 * the changes for every window and restart.
 */
import type { CoreDeps, HandlerTable } from "./table.js";

const KEYBINDINGS_SETTING = "keybindings";

export function keybindingHandlers({ store }: CoreDeps, changed: () => void): HandlerTable {
  return {
    /** What was last saved, or null before the first change. */
    "keybindings.get": () => store.settings.get<unknown>(KEYBINDINGS_SETTING) ?? null,
    "keybindings.set": (params) => {
      const changes = params["changes"];
      if (!changes || typeof changes !== "object") throw new Error("changes is required");
      store.settings.set(KEYBINDINGS_SETTING, changes);
      changed();
      return { ok: true };
    },
  };
}
