/**
 * Putting one notification on screen, as fx, the way the OS will show it.
 *
 * On macOS Electron 40's `Notification` still posts through the deprecated
 * NSUserNotificationCenter, and macOS drops those: Electron reports "shown"
 * and nothing appears (MEASURED on macOS 27 — fx never even reaches the
 * notification settings). So on macOS fx posts through its own addon
 * (native/notify.mm, UNUserNotificationCenter): fx's name, fx's icon, and a
 * click that comes back to open the thread. Elsewhere Electron's works.
 */
import { Notification } from "electron";

export interface NotificationRequest {
  readonly title: string;
  readonly body: string;
  readonly onClick: () => void;
  /** It left the screen (clicked, dismissed, or closed by fx), where the OS says so. */
  readonly onClose?: () => void;
}

export interface ShownNotification {
  close(): void;
}

export type ShowNotification = (request: NotificationRequest) => ShownNotification | null;

/** native/notify.mm, as Node sees it. */
export interface NotifyAddon {
  start(onClick: (id: string) => void): void;
  show(id: string, title: string, body: string, tag: string): void;
  close(id: string): void;
}

/** Clicks remembered for notifications still on screen; older ones are long gone from it. */
const REMEMBERED_CLICKS = 200;

export function addonNotification(addon: NotifyAddon): ShowNotification {
  const clicks = new Map<string, () => void>();
  let next = 0;
  addon.start((id) => {
    const onClick = clicks.get(id);
    clicks.delete(id);
    onClick?.();
  });
  return ({ title, body, onClick }) => {
    const id = `fx-${++next}`;
    clicks.set(id, onClick);
    if (clicks.size > REMEMBERED_CLICKS) clicks.delete(clicks.keys().next().value as string);
    addon.show(id, title, body, id);
    return {
      close: () => {
        clicks.delete(id);
        addon.close(id);
      },
    };
  };
}

export const electronNotification: ShowNotification = ({ title, body, onClick, onClose }) => {
  if (!Notification.isSupported()) return null;
  const notification = new Notification({ title, body });
  notification.on("click", onClick);
  if (onClose) notification.on("close", onClose);
  notification.show();
  return notification;
};

/** Loads a Node-API addon by path, outside the bundler's reach. */
function loadAddon(path: string): NotifyAddon {
  const module = { exports: {} as NotifyAddon };
  process.dlopen(module, path);
  return module.exports;
}

/** How fx shows notifications on this OS; `addonPath` is where build.ts put native/notify.mm. */
export function systemNotifier(addonPath: string): ShowNotification {
  if (process.platform !== "darwin") return electronNotification;
  try {
    return addonNotification(loadAddon(addonPath));
  } catch (error) {
    console.error(`[fx notify] no macOS notifications: ${String(error)}`);
    return electronNotification;
  }
}
