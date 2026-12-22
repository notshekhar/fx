/**
 * oren's inline UI vocabulary, shared by the desktop (which teaches it to
 * agents) and the renderer (which draws it). This entry carries the catalog
 * and the prompt; the renderer imports only the dependency-free subpaths
 * (`@oren/genui/components`, `/animate`, `/submission`).
 */
export { uiCatalog } from "./catalog";
export { UI_COMPONENT_TYPES } from "./components";
export { formatUiSubmission } from "./submission";
export { uiPrompt } from "./prompt";
