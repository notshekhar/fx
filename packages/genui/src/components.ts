/**
 * The components an inline UI can use — json-render's standard set, the same
 * sixteen loop's `ui` tool draws. The catalog (catalog.ts) describes them to
 * the agent and the renderer maps each one to React; both are checked against
 * this list, so neither can offer a component the other lacks.
 *
 * Runtime-import-free: the renderer imports it.
 */

export const UI_COMPONENT_TYPES = [
    "Stack",
    "Text",
    "Markdown",
    "Listbox",
    "Table",
    "Dialog",
    "Input",
    "Textarea",
    "CheckboxGroup",
    "Tabs",
    "ScrollArea",
    "Button",
    "Meter",
    "Sparkline",
    "Chart",
    "Canvas",
] as const;

export type UiComponentType = (typeof UI_COMPONENT_TYPES)[number];

/** The fence language that marks a block of reply text as a UI. */
export const UI_FENCE_LANGUAGE = "spec";
