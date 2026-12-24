import { canSnooze } from "@loop/runtime/state/thread-settled";
import type { EnvironmentThreadShell } from "@loop/runtime/state/models";
import type { ContextMenuItem } from "@loop/contracts";
import { buildBulkTitleRegenerationContextMenuItem } from "../Sidebar.logic";
import type { SnoozePreset } from "../Sidebar.snooze";
import type { MachineOption } from "../machines/machineOptions";
import { moveMenuItems } from "../machines/moveRequest";
import { threadIsWorking } from "../loop/sidebarThreads.logic";
import { type ServerConfigs, threadSupports } from "./threadCapabilities";

function snoozeItemChildren(presets: readonly SnoozePreset[]) {
  return presets.map((preset) => ({
    id: `snooze:${preset.id}`,
    label: `${preset.label} (${preset.whenLabel})`,
  }));
}

/** The preset behind a picked "snooze:…" item. */
export function pickedSnoozePreset(presets: readonly SnoozePreset[], pickedId: string) {
  return presets.find((candidate) => `snooze:${candidate.id}` === pickedId);
}

/** The menu of a single thread. */
export function threadMenuItems(input: {
  thread: EnvironmentThreadShell;
  serverConfigs: ServerConfigs;
  computers: readonly MachineOption[];
  isSettled: boolean;
  isSnoozed: boolean;
  snoozePresets: readonly SnoozePreset[];
}): ContextMenuItem<string>[] {
  const { isSettled, isSnoozed, serverConfigs, snoozePresets, thread } = input;
  // Un-settle works on every settled row: for explicit settles it
  // clears the override, for auto-settled rows it pins the thread
  // active until real activity clears the pin. Environments without
  // the settlement capability get no lifecycle items at all.
  const supportsSettlement = threadSupports(serverConfigs, thread, "threadSettlement");
  const supportsSnooze = threadSupports(serverConfigs, thread, "threadSnooze");
  const supportsTitleRegeneration = threadSupports(
    serverConfigs,
    thread,
    "threadTitleRegeneration",
  );
  const isRegeneratingTitle = thread.titleRegeneration != null;
  return [
    ...(thread.branch
      ? [
          {
            id: "new-thread-on-branch",
            label: `New thread on ${thread.branch}`,
          },
        ]
      : []),
    ...(supportsSettlement
      ? [
          isSettled
            ? { id: "unsettle", label: "Un-settle thread" }
            : { id: "settle", label: "Settle thread" },
        ]
      : []),
    ...(supportsSnooze
      ? [
          isSnoozed
            ? { id: "unsnooze", label: "Wake thread" }
            : {
                id: "snooze",
                label: "Snooze",
                disabled: !canSnooze(thread, { now: new Date().toISOString() }),
                children: snoozeItemChildren(snoozePresets),
              },
        ]
      : []),
    { id: "rename", label: "Rename thread" },
    ...(supportsTitleRegeneration
      ? [
          {
            id: "regenerate-title",
            label: isRegeneratingTitle ? "Regenerating…" : "Regenerate title",
            disabled: isRegeneratingTitle,
          },
        ]
      : []),
    { id: "mark-unread", label: "Mark unread" },
    // The gentler neighbour of Delete, and deliberately next to it:
    // most of what you want out of the sidebar you do not want gone.
    { id: "archive", label: "Archive", icon: "archive" },
    { id: "copy-path", label: "Copy path", icon: "copy" },
    ...(thread.branch ? [{ id: "copy-branch", label: "Copy branch", icon: "copy" }] : []),
    ...moveMenuItems(input.computers, { environmentId: thread.environmentId, working: threadIsWorking(thread) }),
    { id: "delete", label: "Delete", destructive: true, icon: "trash" },
  ];
}

/** The menu of several selected threads; its labels count what the actions will touch. */
export function selectionMenuItems(input: {
  count: number;
  canSnooze: boolean;
  snoozePresets: readonly SnoozePreset[];
  titleRegenerationMenuItem: ReturnType<typeof buildBulkTitleRegenerationContextMenuItem>;
}): ContextMenuItem<string>[] {
  const { count, snoozePresets, titleRegenerationMenuItem } = input;
  return [
    { id: "settle", label: `Settle (${count})` },
    ...(input.canSnooze
      ? [
          {
            id: "snooze",
            label: `Snooze (${count})`,
            children: snoozeItemChildren(snoozePresets),
          },
        ]
      : []),
    ...(titleRegenerationMenuItem ? [titleRegenerationMenuItem] : []),
    { id: "mark-unread", label: `Mark unread (${count})` },
    { id: "delete", label: `Delete (${count})`, destructive: true },
  ];
}
