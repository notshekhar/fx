/**
 * Getting the person's attention while oren is in the background, without
 * system notifications.
 *
 * macOS drops the notifications of an app that isn't Developer-ID signed
 * (Electron reports "shown", nothing appears), so oren also uses what every
 * app may do: bounce the Dock icon and badge it with how many threads are
 * waiting. A question bounces until oren is opened; a finished turn bounces
 * once. Linux has no Dock, so the window flashes in the taskbar instead.
 * Opening oren clears it all.
 */
import { app, type BrowserWindow } from "electron";

export interface AttentionDeps {
  readonly isFocused: () => boolean;
  readonly window: () => BrowserWindow | null;
}

export type AttentionReason = "question" | "finished";

export class Attention {
  /** Threads that wanted the person since oren was last in front. */
  readonly #waiting = new Set<string>();

  constructor(private readonly deps: AttentionDeps) {
    app.on("browser-window-focus", () => this.clear());
  }

  /** A thread wants the person; nothing happens while oren is in front. */
  ask(sessionId: string, reason: AttentionReason): void {
    if (this.deps.isFocused()) return;
    this.#waiting.add(sessionId);
    app.setBadgeCount(this.#waiting.size);
    if (process.platform === "darwin") app.dock?.bounce(reason === "question" ? "critical" : "informational");
    else this.deps.window()?.flashFrame(true);
  }

  clear(): void {
    if (this.#waiting.size === 0) return;
    this.#waiting.clear();
    app.setBadgeCount(0);
    this.deps.window()?.flashFrame(false);
  }
}
