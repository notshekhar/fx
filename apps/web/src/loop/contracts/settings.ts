/** The way in to the settings contract; each part has its own file in `settings/`. */
export {
  DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE,
  DEFAULT_GLASS_OPACITY,
  DEFAULT_SIDEBAR_AUTO_SETTLE_AFTER_DAYS,
  DEFAULT_SIDEBAR_PROJECT_GROUPING_MODE,
  DEFAULT_SIDEBAR_PROJECT_SORT_ORDER,
  DEFAULT_SIDEBAR_STYLE,
  DEFAULT_SIDEBAR_THREAD_PREVIEW_COUNT,
  DEFAULT_SIDEBAR_THREAD_SORT_ORDER,
  DEFAULT_SUBMIT_KEY,
  DEFAULT_TIMESTAMP_FORMAT,
  EnvironmentIdentificationMode,
  GlassOpacity,
  MAX_GLASS_OPACITY,
  MAX_SIDEBAR_AUTO_SETTLE_AFTER_DAYS,
  MAX_SIDEBAR_THREAD_PREVIEW_COUNT,
  MIN_GLASS_OPACITY,
  MIN_SIDEBAR_AUTO_SETTLE_AFTER_DAYS,
  MIN_SIDEBAR_THREAD_PREVIEW_COUNT,
  SidebarAutoSettleAfterDays,
  SidebarProjectGroupingMode,
  SidebarProjectSortOrder,
  SidebarStyle,
  SidebarThreadPreviewCount,
  SidebarThreadSortOrder,
  SubmitKey,
  TimestampFormat,
} from "./settings/clientPreferences.ts";
export {
  type ClientSettings,
  ClientSettingsSchema,
  DEFAULT_CLIENT_SETTINGS,
} from "./settings/clientSettings.ts";
export {
  ClaudeSettings,
  CodexSettings,
  CursorSettings,
  GrokSettings,
  OpenCodeSettings,
  type ProviderSettingsFormAnnotation,
  type ProviderSettingsFormControl,
  type ProviderSettingsFormSchemaAnnotation,
  type ProviderSettingsOrder,
  makeProviderSettingsSchema,
} from "./settings/providerSettings.ts";
export {
  BackgroundActivityOverrides,
  BackgroundActivityProfile,
  BackgroundActivityProfileSelection,
  BackgroundActivitySettings,
  DEFAULT_AUTOMATIC_GIT_FETCH_INTERVAL,
  DEFAULT_BACKGROUND_ACTIVITY_PROFILE,
  DEFAULT_PROVIDER_HEALTH_REFRESH_INTERVAL,
} from "./settings/backgroundActivity.ts";
export {
  DEFAULT_SERVER_SETTINGS,
  ObservabilitySettings,
  ServerSettings,
  ServerSettingsError,
  ServerSettingsOperation,
  SourceControlWritingStyleMode,
  SourceControlWritingStyleSettings,
  ThreadEnvMode,
} from "./settings/serverSettings.ts";
export {
  DEFAULT_UNIFIED_SETTINGS,
  type UnifiedSettings,
} from "./settings/unifiedSettings.ts";
export {
  ClientSettingsPatch,
  ServerSettingsPatch,
} from "./settings/settingsPatch.ts";
