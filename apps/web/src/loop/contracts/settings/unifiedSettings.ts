/** Client and server settings as the app reads them: one object. */
import { type ClientSettings, DEFAULT_CLIENT_SETTINGS } from "./clientSettings.ts";
import { DEFAULT_SERVER_SETTINGS, type ServerSettings } from "./serverSettings.ts";

export type UnifiedSettings = ServerSettings & ClientSettings;

export const DEFAULT_UNIFIED_SETTINGS: UnifiedSettings = {
  ...DEFAULT_SERVER_SETTINGS,
  ...DEFAULT_CLIENT_SETTINGS,
};
