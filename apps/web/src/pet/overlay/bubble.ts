/** What the pet says about your threads: a small bubble over its head that goes where it goes. */
import { HEAD } from "../engine/skeleton";
import { UP, add, clamp } from "../engine/vectors";
import type { PetLife } from "./life";
import type { Line, Lines } from "./lines";

/** It shows a change in full for this long, in ms, and then only that something is going on. */
const UNFOLDED_FOR = 6000;
/** This many cm over the middle of the head: over its ears, and the small things it says itself. */
const OVER_HEAD = 21;
/** At the top of the screen there is no room for it there, and it goes this many cm below. */
const UNDER_HEAD = 34;
/** From the edges of the screen, in points. */
const MARGIN = 8;

export class Bubble {
  readonly #box = document.createElement("div");
  readonly #label = document.createElement("b");
  readonly #title = document.createElement("span");
  readonly #lines: Lines;
  #shown: Line | null = null;
  #foldsAt = 0;
  /** Where it is on the page, in points. */
  #place = { x: 0, y: 0, width: 0, height: 0 };

  constructor(lines: Lines) {
    this.#lines = lines;
    this.#box.id = "bubble";
    this.#box.append(document.createElement("i"), this.#label, this.#title);
    document.body.append(this.#box);
  }

  /** The thread a click opens. */
  get sessionId(): string | null {
    return this.#shown?.sessionId ?? null;
  }

  /** `isAsked`: the pointer is on the pet. */
  update(life: PetLife, width: number, isAsked: boolean): void {
    const now = performance.now();
    const line = this.#lines.at(now);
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
