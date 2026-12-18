/** Every tool fx's MCP server offers, and what it tells agents up front. */
import type { SettingsCatalog } from "../../core/settingsCatalog.js";
import type { Subthreads } from "../../core/subthreads.js";
import type { Store } from "../../store/index.js";
import type { FxTool } from "../protocol.js";
import { artifactTools, type ArtifactChanged } from "./artifacts.js";
import { settingsTools } from "./settings.js";
import { threadTools } from "./threads.js";
import { uiTools } from "./ui.js";

export interface FxToolDeps {
  readonly store: Store;
  readonly subthreads: Subthreads;
  /** Whether a thread's turn is running, for lists that show it. */
  readonly running: (sessionId: string) => boolean;
  readonly settings: SettingsCatalog;
  readonly artifactChanged: ArtifactChanged;
}

export function fxTools(deps: FxToolDeps): FxTool[] {
  return [
    ...uiTools(),
    ...artifactTools(deps.store, deps.artifactChanged),
    ...threadTools({ subthreads: deps.subthreads, store: deps.store, running: deps.running }),
    ...settingsTools(deps.settings),
  ];
}

