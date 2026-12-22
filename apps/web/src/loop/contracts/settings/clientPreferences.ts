/** The choices a client can be set to, their limits and their defaults. */
import * as Schema from "effect/Schema";

export const TimestampFormat = Schema.Literals(["locale", "12-hour", "24-hour"]);
export type TimestampFormat = typeof TimestampFormat.Type;

export const DEFAULT_TIMESTAMP_FORMAT: TimestampFormat = "locale";

/**
 * Which sidebar the app draws.
 *
 * Three genuinely different answers to "what is this panel a list of", not
 * three skins:
 *
 * - `threads` — every thread, grouped under its project, with the full row
 *   vocabulary (search, multi-select, PR badges, worktree state). What the app
 *   showed before there was a choice.
 * - `projects` — folders first, one line each, opened to reveal their threads.
 *   The shortest possible list when you keep a lot of repos.
 * - `focused` — one project fills the panel, its threads sectioned by what
 *   they need from you. The shape people know from Codex.
 */
export const SidebarStyle = Schema.Literals(["threads", "projects", "focused"]);
export type SidebarStyle = typeof SidebarStyle.Type;

/**
 * `focused` is the default: most of the time you are working in one repo, and
 * a panel that spends its height on the threads of that repo — sectioned by
 * what they need from you — beats one that spends it listing repos you are not
 * in. The other two are one setting away, and "Needs you" stays cross-project
 * here so nothing can sit blocked in a project you are not looking at.
 */
export const DEFAULT_SIDEBAR_STYLE: SidebarStyle = "focused";

/**
 * Which key sends a message from the composer. `mod-enter` (⌘↵, Ctrl+Enter off
 * macOS) lets a long prompt be written over many lines without sending it
 * half-done; `enter` sends on Enter like a chat app, with Shift+Enter for a new
 * line. ⌘↵ sends under both.
 */
export const SubmitKey = Schema.Literals(["mod-enter", "enter"]);
export type SubmitKey = typeof SubmitKey.Type;

export const DEFAULT_SUBMIT_KEY: SubmitKey = "mod-enter";

export const SidebarProjectSortOrder = Schema.Literals(["updated_at", "created_at", "manual"]);
export type SidebarProjectSortOrder = typeof SidebarProjectSortOrder.Type;

export const DEFAULT_SIDEBAR_PROJECT_SORT_ORDER: SidebarProjectSortOrder = "updated_at";

export const SidebarThreadSortOrder = Schema.Literals(["updated_at", "created_at"]);
export type SidebarThreadSortOrder = typeof SidebarThreadSortOrder.Type;

export const DEFAULT_SIDEBAR_THREAD_SORT_ORDER: SidebarThreadSortOrder = "updated_at";

export const SidebarProjectGroupingMode = Schema.Literals([
  "repository",
  "repository_path",
  "separate",
]);
export type SidebarProjectGroupingMode = typeof SidebarProjectGroupingMode.Type;

export const DEFAULT_SIDEBAR_PROJECT_GROUPING_MODE: SidebarProjectGroupingMode = "repository";

export const MIN_SIDEBAR_THREAD_PREVIEW_COUNT = 1;

export const MAX_SIDEBAR_THREAD_PREVIEW_COUNT = 15;

export const SidebarThreadPreviewCount = Schema.Int.check(
  Schema.isBetween({
    minimum: MIN_SIDEBAR_THREAD_PREVIEW_COUNT,
    maximum: MAX_SIDEBAR_THREAD_PREVIEW_COUNT,
  }),
);
export type SidebarThreadPreviewCount = typeof SidebarThreadPreviewCount.Type;

export const DEFAULT_SIDEBAR_THREAD_PREVIEW_COUNT: SidebarThreadPreviewCount = 6;

export const MIN_SIDEBAR_AUTO_SETTLE_AFTER_DAYS = 1;

export const MAX_SIDEBAR_AUTO_SETTLE_AFTER_DAYS = 90;

export const SidebarAutoSettleAfterDays = Schema.Number.check(
  Schema.isBetween({
    minimum: MIN_SIDEBAR_AUTO_SETTLE_AFTER_DAYS,
    maximum: MAX_SIDEBAR_AUTO_SETTLE_AFTER_DAYS,
  }),
);
export type SidebarAutoSettleAfterDays = typeof SidebarAutoSettleAfterDays.Type;

export const DEFAULT_SIDEBAR_AUTO_SETTLE_AFTER_DAYS: SidebarAutoSettleAfterDays = 3;

export const MIN_GLASS_OPACITY = 40;

export const MAX_GLASS_OPACITY = 100;

export const GlassOpacity = Schema.Int.check(
  Schema.isBetween({
    minimum: MIN_GLASS_OPACITY,
    maximum: MAX_GLASS_OPACITY,
  }),
);
export type GlassOpacity = typeof GlassOpacity.Type;

export const DEFAULT_GLASS_OPACITY: GlassOpacity = 80;

export const EnvironmentIdentificationMode = Schema.Literals(["artwork", "pill", "none"]);
export type EnvironmentIdentificationMode = typeof EnvironmentIdentificationMode.Type;

export const DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE: EnvironmentIdentificationMode = "artwork";
