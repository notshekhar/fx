/** oren's settings tools: read and change oren's own settings. */
import { requireString } from "../../core/handlers/table.js";
import type { SettingsCatalog } from "../../core/settingsCatalog.js";
import { textResult, type OrenTool } from "../protocol.js";

export function settingsTools(catalog: SettingsCatalog): OrenTool[] {
  return [
    {
      name: "settings_get",
      description:
        "oren's settings with their current values: each key, its type, allowed values and what it does. " +
        "`oren` settings are oren's own; `window` settings are the app window's (theme, sizes, …).",
      inputSchema: {
        type: "object",
        properties: { keys: { type: "array", items: { type: "string" }, description: "Only these keys; all when absent." } },
      },
      run: (args) => {
        const keys = Array.isArray(args["keys"]) ? args["keys"].filter((key): key is string => typeof key === "string") : [];
        const all = catalog.list();
        return textResult(JSON.stringify(keys.length > 0 ? all.filter((setting) => keys.includes(setting.key)) : all, null, 2));
      },
    },
    {
      name: "settings_set",
      description: "Change one of oren's settings. Call settings_get first for the keys and allowed values. Only change what the person asked for.",
      inputSchema: {
        type: "object",
        properties: {
          key: { type: "string" },
          value: { description: "The new value, of the setting's type." },
        },
        required: ["key", "value"],
      },
      run: async (args) => {
        const key = requireString(args, "key");
        // The value it had, so the transcript can show the change: theme system → dark.
        const previous = catalog.list().find((setting) => setting.key === key)?.value;
        const changed = await catalog.set(key, args["value"]);
        return textResult(JSON.stringify({ ...changed, previous }, null, 2));
      },
    },
  ];
}
