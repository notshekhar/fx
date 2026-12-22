// The contract for an agent driving the browser panel.
// The schemas live in ./previewAutomation/; this file keeps their import path stable.
export * from "./previewAutomation/errors.ts";
export * from "./previewAutomation/operations.ts";
export * from "./previewAutomation/host.ts";
export * from "./previewAutomation/snapshot.ts";
export * from "./previewAutomation/pageInput.ts";
export { PreviewAutomationTabTargetInput } from "./previewAutomation/inputFields.ts";
export * from "./previewAutomation/tab.ts";
