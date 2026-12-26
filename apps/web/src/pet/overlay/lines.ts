/** What there is to say about your threads right now. How it looks is bubble.ts. */
import type { PetNews, PetThreads } from "../../loop/transport/desktopBridge";

/** What it says, and the thread it is about. */
export interface Line {
  readonly look: "working" | "needsYou" | "done" | "failed";
  readonly label: string;
  readonly title: string;
  readonly sessionId: string;
}

/** News is gone after this long, in ms. */
const NEWS_FOR = 9000;

const LABELS = { done: "Done", failed: "Stopped" } as const;

function lineOf({ mood, sessionIds, title }: PetThreads): Line | null {
  const sessionId = sessionIds.at(-1);
  if (mood === "idle" || !sessionId) return null;
  const count = sessionIds.length;
  if (count > 1) return { look: mood, label: mood === "working" ? `${count} threads working` : `${count} threads need you`, title: "", sessionId };
  return { look: mood, label: mood === "working" ? "Working" : "Needs you", title, sessionId };
}

export class Lines {
  #threads: Line | null = null;
  #news: { readonly line: Line; readonly until: number } | null = null;

  /** A thread that is at work again is not done any more, however short ago that was. */
  tellThreads(threads: PetThreads): void {
    this.#threads = lineOf(threads);
    if (this.#news && threads.sessionIds.includes(this.#news.line.sessionId)) this.#news = null;
  }

  tellNews({ news, sessionId, title }: PetNews, now: number): void {
    this.#news = { line: { look: news, label: LABELS[news], title, sessionId }, until: now + NEWS_FOR };
  }

  /** Read: there is no need to say it any longer. */
  hush(): void {
    this.#news = null;
  }

  /** A thread that waits for the person comes before everything; news before threads that only work. */
  at(now: number): Line | null {
    if (this.#news && now > this.#news.until) this.#news = null;
    return this.#threads?.look === "needsYou" ? this.#threads : (this.#news?.line ?? this.#threads);
  }
}
