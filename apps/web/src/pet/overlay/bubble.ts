/** What the pet says about your threads: a small bubble over its head that goes where it goes. */
import type { PetNews, PetThreads } from "../../loop/transport/desktopBridge";
import { HEAD } from "../engine/skeleton";
import { UP, add, clamp } from "../engine/vectors";
import type { PetLife } from "./life";

/** What it says, and the thread it is about. */
interface Line {
  readonly look: "working" | "needsYou" | "done" | "failed";
  readonly label: string;
  readonly title: string;
  readonly sessionId: string;
}

/** It shows a change in full for this long, in ms, and then only that something is going on. */
const UNFOLDED_FOR = 6000;
/** News is gone after this long. */
const NEWS_FOR = 9000;
/** This many cm over the middle of the head: over its ears, and the small things it says itself. */
const OVER_HEAD = 21;
/** At the top of the screen there is no room for it there, and it goes this many cm below. */
const UNDER_HEAD = 34;
/** From the edges of the screen, in points. */
const MARGIN = 8;

const LABELS = { done: "Done", failed: "Stopped" } as const;

function lineOf({ mood, count, sessionId, title }: PetThreads): Line | null {
  if (mood === "idle" || !sessionId) return null;
  if (count > 1) return { look: mood, label: mood === "working" ? `${count} threads working` : `${count} threads need you`, title: "", sessionId };
  return { look: mood, label: mood === "working" ? "Working" : "Needs you", title, sessionId };
}

export class Bubble {
  readonly #box = document.createElement("div");
  readonly #label = document.createElement("b");
  readonly #title = document.createElement("span");
  #threads: Line | null = null;
  #news: { readonly line: Line; readonly until: number } | null = null;
  #shown: Line | null = null;
  #foldsAt = 0;
  /** Where it is on the page, in points. */
  #place = { x: 0, y: 0, width: 0, height: 0 };

  constructor() {
    this.#box.id = "bubble";
    this.#box.append(document.createElement("i"), this.#label, this.#title);
    document.body.append(this.#box);
  }

  /** The thread a click opens. */
  get sessionId(): string | null {
    return this.#shown?.sessionId ?? null;
  }

  tellThreads(threads: PetThreads): void {
    this.#threads = lineOf(threads);
  }

  tellNews({ news, sessionId, title }: PetNews): void {
    this.#news = { line: { look: news, label: LABELS[news], title, sessionId }, until: performance.now() + NEWS_FOR };
  }

  /** Read: there is no need to say it any longer. */
  hush(): void {
    this.#news = null;
  }

  /** A thread that waits for the person comes before everything; news before threads that only work. */
  #lineNow(now: number): Line | null {
    if (this.#news && now > this.#news.until) this.#news = null;
    return this.#threads?.look === "needsYou" ? this.#threads : (this.#news?.line ?? this.#threads);
  }

  /** `isAsked`: the pointer is on the pet. */
  update(life: PetLife, width: number, isAsked: boolean): void {
    const now = performance.now();
    const line = this.#lineNow(now);
    if (line !== this.#shown) {
      this.#shown = line;
      this.#foldsAt = now + UNFOLDED_FOR;
      if (line) this.#write(line);
    }
    this.#box.dataset["shown"] = String(line !== null);
    // What waits for the person stays in full.
    this.#box.dataset["folded"] = String(line?.look === "working" && now > this.#foldsAt && !isAsked);
    if (line) this.#follow(life, width);
  }

  #write({ look, label, title }: Line): void {
    this.#box.dataset["look"] = look;
    this.#label.textContent = label;
    this.#title.textContent = title;
  }

  #follow(life: PetLife, width: number): void {
    const head = life.pet.joints[HEAD]!;
    const [x, over] = life.onPage(add(head, UP, OVER_HEAD));
    const [, under] = life.onPage(add(head, UP, -UNDER_HEAD));
    const { offsetWidth: across, offsetHeight: tall } = this.#box;
    const left = clamp(x - across / 2, MARGIN, Math.max(MARGIN, width - across - MARGIN));
    const isUnder = over - tall < MARGIN;
    this.#place = { x: left, y: isUnder ? under : over - tall, width: across, height: tall };
    this.#box.dataset["under"] = String(isUnder);
    this.#box.style.transform = `translate(${left}px, ${this.#place.y}px)`;
    this.#box.style.setProperty("--tip", `${x - left}px`);
  }

  isAt([x, y]: readonly [number, number]): boolean {
    const { x: left, y: top, width, height } = this.#place;
    return this.#shown !== null && x >= left && x <= left + width && y >= top && y <= top + height;
  }
}
