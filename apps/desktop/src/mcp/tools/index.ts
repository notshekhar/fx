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

/** Read into the system prompt by agents that support MCP server instructions (Claude Code). */
export const FX_INSTRUCTIONS = [
  "You are running inside fx, a desktop app that shows your work to the person. fx's tools let you:",
  "- draw live UI in your replies (charts, tables, stat tiles, forms) — call ui_guide before your first ```spec block, write the block in your visible reply (never in your thinking), and prefer UI over ASCII art or wide markdown tables for anything visual;",
  "- make artifacts (pages, documents, diagrams, code) the person opens beside the thread;",
  "- start subthreads that work in parallel and report back to you when they finish (in a subthread, thread_message_parent reaches the thread that started you);",
  "- read and change fx's own settings when the person asks.",
].join("\n");
