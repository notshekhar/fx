/**
 * oren's settings tools in the transcript: no tool line, just the settings as
 * chips — `theme · dark` for what an agent read, `theme system → dark` for
 * what it changed. A changed window setting is already on screen.
 */
import { SlidersHorizontalIcon } from "lucide-react";

import { isRecord, parsedToolOutput } from "./orenToolOutput";
import { ChipDetail, ChipList, OREN_CHIP_CLASS, LISTED_CHIPS, PendingOrFailed, stringArg } from "./orenToolParts";
import type { LoopToolEntry } from "./loopEntry";

export const SETTINGS_GET_TOOL = "oren__settings_get";
export const SETTINGS_SET_TOOL = "oren__settings_set";

export function isSettingsTool(toolName: string): boolean {
  return toolName === SETTINGS_GET_TOOL || toolName === SETTINGS_SET_TOOL;
}

export interface SettingValue {
  readonly key: string;
  readonly value: unknown;
  /** What a changed setting was before; absent for a read. */
  readonly previous?: unknown;
}

function settingOf(value: unknown): SettingValue | null {
  if (!isRecord(value) || typeof value.key !== "string") return null;
  return { key: value.key, value: value.value, ...("previous" in value ? { previous: value.previous } : {}) };
}

/** The settings a finished get/set call answered with: a list for a read, one for a change. */
export function settingsOf(output: string | undefined): SettingValue[] {
  const value = parsedToolOutput(output);
  const rows = Array.isArray(value) ? value : [value];
  return rows.map(settingOf).filter((setting): setting is SettingValue => setting !== null);
}

/** A setting's value as a chip shows it: on/off for a switch, the value itself otherwise. */
export function shownValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "on" : "off";
  if (value === null || value === undefined || value === "") return "—";
  return typeof value === "string" ? value : JSON.stringify(value);
}

function SettingChip({ setting }: { readonly setting: SettingValue }) {
  const changed = "previous" in setting;
  return (
    <span className={OREN_CHIP_CLASS} title={setting.key}>
      <SlidersHorizontalIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate font-medium text-foreground/85">{setting.key}</span>
      {changed ? (
        <span className="flex shrink-0 items-center gap-1 font-mono text-[11px]">
          <span className="text-muted-foreground/80 line-through decoration-muted-foreground/40">{shownValue(setting.previous)}</span>
          <span className="text-muted-foreground/80">→</span>
          <span className="text-foreground/90">{shownValue(setting.value)}</span>
        </span>
      ) : (
        <ChipDetail>{shownValue(setting.value)}</ChipDetail>
      )}
    </span>
  );
}

const GET_VERBS = { running: "Reading oren settings", failed: "Couldn't read oren settings" };
const SET_VERBS = { running: "Changing an oren setting", failed: "Couldn't change the setting" };

export function SettingsToolRow({ tool }: { readonly tool: LoopToolEntry }) {
  const isSet = tool.name === SETTINGS_SET_TOOL;
  if (tool.isPartial || tool.isError) {
    return (
      <PendingOrFailed
        error={tool.output}
        failed={tool.isError && !tool.isPartial}
        subject={stringArg(tool.args, "key")}
        verbs={isSet ? SET_VERBS : GET_VERBS}
      />
    );
  }
  const settings = settingsOf(tool.output);
  if (isSet) {
    const [setting] = settings;
    return setting ? (
      <div className="py-0.5">
        <SettingChip setting={setting} />
      </div>
    ) : null;
  }
  return (
    <ChipList empty="No settings matched" total={settings.length}>
      {settings.slice(0, LISTED_CHIPS).map((setting) => (
        <SettingChip key={setting.key} setting={setting} />
      ))}
    </ChipList>
  );
}
