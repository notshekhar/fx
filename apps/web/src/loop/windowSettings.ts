/**
 * The window's settings that oren's settings tool (`settings_get` /
 * `settings_set` on oren's MCP server) lets an agent read and change.
 *
 * Core keeps no copy of its own: the window reports these — key, type,
 * allowed values, a description and the current value — on start and on every
 * change (`clientSettings.sync`), and core asks it to change one with a
 * `client-setting` event (apps/desktop/src/core/settingsCatalog.ts).
 *
 * Only what an agent could sensibly be asked to change is listed: look and
 * size, the sidebar's shape, and a few toggles. Ids, favourites, per-model
 * lists and beta switches stay out.
 */
import {
  type ClientSettings,
  type ClientSettingsPatch,
  GlassOpacity,
  MAX_GLASS_OPACITY,
  MAX_SIDEBAR_THREAD_PREVIEW_COUNT,
  MIN_GLASS_OPACITY,
  MIN_SIDEBAR_THREAD_PREVIEW_COUNT,
  SidebarProjectGroupingMode,
  SidebarProjectSortOrder,
  SidebarStyle,
  SidebarThreadPreviewCount,
  SidebarThreadSortOrder,
  SubmitKey,
  TimestampFormat,
} from "@loop/contracts/settings";
import * as Schema from "effect/Schema";

import { CUSTOM_AVATAR, FACE_IDS } from "../components/avatars/faces";
import { ThemePreference, type Theme } from "../hooks/useTheme";
import { CANVAS_ZOOM_STEPS, INTERFACE_SCALES } from "../lib/zoom";

/** One setting as core takes it (its `ClientSetting`). */
export interface ClientSetting {
  readonly key: string;
  readonly type: "boolean" | "string" | "number" | "enum";
  readonly options?: readonly string[];
  /** Bounds of a number setting, inclusive, so core refuses a value out of range. */
  readonly min?: number;
  readonly max?: number;
  readonly description: string;
  readonly value: unknown;
}

/** Everything the listed settings are read from. */
export interface WindowSettingsState {
  readonly client: ClientSettings;
  readonly theme: Theme;
  readonly interfaceScale: number;
  readonly canvasZoom: number;
}

/** The window's own setters — the ones its Settings screen uses. */
export interface WindowSettingsWriters {
  readonly updateClient: (patch: ClientSettingsPatch) => void;
  readonly setTheme: (theme: Theme) => void;
  readonly setInterfaceScale: (scale: number) => void;
  readonly setCanvasZoom: (zoom: number) => void;
}

interface WindowSetting {
  readonly key: string;
  readonly description: string;
  /** The values it takes; its type and options are read from this. */
  readonly schema: Schema.Top;
  readonly bounds?: { readonly min: number; readonly max: number };
  read(state: WindowSettingsState): unknown;
  /** Only called with a value `schema` accepts. */
  write(value: unknown, writers: WindowSettingsWriters): void;
}

type ClientKey = keyof ClientSettings & keyof ClientSettingsPatch;

/** A setting kept in the window's client settings under the same key. */
function clientSetting(
  key: ClientKey,
  schema: Schema.Top,
  description: string,
  bounds?: { readonly min: number; readonly max: number },
): WindowSetting {
  return {
    key,
    description,
    schema,
    ...(bounds ? { bounds } : {}),
    read: (state) => state.client[key],
    write: (value, writers) => writers.updateClient({ [key]: value } as ClientSettingsPatch),
  };
}

/**
 * A numeric zoom offered as a choice: core checks an enum against its
 * options, so an agent can't ask for a size the window doesn't have.
 */
function zoomSetting(
  key: string,
  steps: readonly number[],
  description: string,
  read: (state: WindowSettingsState) => number,
  write: (writers: WindowSettingsWriters, value: number) => void,
): WindowSetting {
  return {
    key,
    description,
    schema: Schema.Literals(steps.map(String)),
    read: (state) => String(read(state)),
    write: (value, writers) => write(writers, Number(value)),
  };
}

const BOOLEAN = Schema.Boolean;

export const WINDOW_SETTINGS: readonly WindowSetting[] = [
  {
    key: "theme",
    description: "Colour theme of the oren window. system follows macOS; cursor-dark is a dark palette.",
    schema: ThemePreference,
    read: (state) => state.theme,
    write: (value, writers) => writers.setTheme(value as Theme),
  },
  zoomSetting(
    "interfaceSize",
    INTERFACE_SCALES,
    "Size of the sidebar, title bar and footer relative to the default (1). It only goes smaller.",
    (state) => state.interfaceScale,
    (writers, value) => writers.setInterfaceScale(value),
  ),
  zoomSetting(
    "conversationZoom",
    CANVAS_ZOOM_STEPS,
    "Zoom of the conversation and its input, the one ⌘+ / ⌘− change. 1 is the default.",
    (state) => state.canvasZoom,
    (writers, value) => writers.setCanvasZoom(value),
  ),
  clientSetting(
    "glassOpacity",
    GlassOpacity,
    `How solid glass surfaces (menus, dialogs, the composer) are, as a whole percentage from ${MIN_GLASS_OPACITY} to ${MAX_GLASS_OPACITY}.`,
    { min: MIN_GLASS_OPACITY, max: MAX_GLASS_OPACITY },
  ),
  clientSetting("wordWrap", BOOLEAN, "Wrap long lines in code blocks, tables, diffs and file previews."),
  clientSetting(
    "profileAvatar",
    Schema.Literals([...FACE_IDS, CUSTOM_AVATAR]),
    "The face beside the person's messages in the chat; custom is a picture they added in Settings → Appearance.",
  ),
  clientSetting(
    "showProfileAvatar",
    BOOLEAN,
    "Show the profile picture beside the person's messages and the input; off, the space stays empty.",
  ),
  clientSetting(
    "submitKey",
    SubmitKey,
    "Which key sends from the input: mod-enter (Cmd+Enter; Enter is a new line) or enter (Enter sends, Shift+Enter is a new line).",
  ),
  clientSetting(
    "sidebarStyle",
    SidebarStyle,
    "What the sidebar lists: threads (every thread under its project), projects (folders first) or focused (one project, its threads by what they need).",
  ),
  clientSetting(
    "sidebarProjectSortOrder",
    SidebarProjectSortOrder,
    "How the sidebar orders projects.",
  ),
  clientSetting("sidebarThreadSortOrder", SidebarThreadSortOrder, "How the sidebar orders threads."),
  clientSetting(
    "sidebarProjectGroupingMode",
    SidebarProjectGroupingMode,
    "How the sidebar groups folders into projects: by repository, by repository and path, or each folder separate.",
  ),
  clientSetting(
    "sidebarThreadPreviewCount",
    SidebarThreadPreviewCount,
    `How many threads a project shows in the sidebar before "show more", a whole number from ${MIN_SIDEBAR_THREAD_PREVIEW_COUNT} to ${MAX_SIDEBAR_THREAD_PREVIEW_COUNT}.`,
    { min: MIN_SIDEBAR_THREAD_PREVIEW_COUNT, max: MAX_SIDEBAR_THREAD_PREVIEW_COUNT },
  ),
  clientSetting("timestampFormat", TimestampFormat, "How times are shown: the system's locale, 12-hour or 24-hour."),
  clientSetting("diffIgnoreWhitespace", BOOLEAN, "Hide whitespace-only changes in diffs."),
  clientSetting("autoOpenPlanSidebar", BOOLEAN, "Open the task panel by itself when an agent makes a plan."),
  clientSetting("confirmThreadArchive", BOOLEAN, "Ask before archiving a thread."),
  clientSetting("confirmThreadDelete", BOOLEAN, "Ask before deleting a thread."),
];

/** The settings tool's type for a schema: literals become an enum of their strings. */
export function settingTypeOf(schema: Schema.Top): Pick<ClientSetting, "type" | "options"> {
  if ("literals" in schema && Array.isArray(schema.literals)) {
    return { type: "enum", options: schema.literals.map(String) };
  }
  switch (schema.ast._tag) {
    case "Boolean":
      return { type: "boolean" };
    case "Number":
      return { type: "number" };
    case "String":
      return { type: "string" };
    default:
      throw new Error(`no settings-tool type for a ${schema.ast._tag} schema`);
  }
}

/** What the window reports with `clientSettings.sync`. */
export function describeWindowSettings(state: WindowSettingsState): ClientSetting[] {
  return WINDOW_SETTINGS.map((setting) => ({
    key: setting.key,
    ...settingTypeOf(setting.schema),
    ...setting.bounds,
    description: setting.description,
    value: setting.read(state),
  }));
}

/**
 * Applies one change core asked for. False — and nothing changed — for a key
 * the window doesn't list or a value its schema refuses (core checks type,
 * options and bounds; the schema also wants whole numbers).
 */
export function applyWindowSetting(key: string, value: unknown, writers: WindowSettingsWriters): boolean {
  const setting = WINDOW_SETTINGS.find((candidate) => candidate.key === key);
  if (!setting || !Schema.is(setting.schema)(value)) return false;
  setting.write(value, writers);
  return true;
}

/** The `{ key, value }` of a `client-setting` event part; null for any other part. */
export function clientSettingRequest(part: unknown): { key: string; value: unknown } | null {
  const { type, data } = (part ?? {}) as { type?: unknown; data?: unknown };
  if (type !== "client-setting" || typeof data !== "object" || data === null) return null;
  const { key, value } = data as { key?: unknown; value?: unknown };
  return typeof key === "string" ? { key, value } : null;
}
