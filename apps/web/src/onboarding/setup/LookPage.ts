/** "Day or night?": the choice is oren's own theme setting, and the page wears it at once. */
import type { Score } from "../sound/Score";
import { pickOne } from "./page";

/** What hooks/useTheme.ts keeps the theme under. Not imported: it brings the app's palettes and themes this page at once. */
const THEME_KEY = "loop:theme";

type Look = "light" | "dark" | "system";

export class LookPage {
  readonly #tiles: readonly HTMLElement[];
  readonly #score: Score;
  readonly #systemIsDark = matchMedia("(prefers-color-scheme: dark)");
  #look: Look;

  constructor(root: HTMLElement, score: Score) {
    this.#tiles = [...root.querySelectorAll<HTMLElement>("[data-look]")];
    this.#score = score;
    this.#look = storedLook();
    for (const tile of this.#tiles) tile.addEventListener("click", () => this.#pick(tile.dataset["look"] as Look));
    this.#systemIsDark.addEventListener("change", () => this.#wear());
    this.#wear();
  }

  #pick(look: Look): void {
    this.#look = look;
    // A main window that is already open hears of it (`storage`).
    localStorage.setItem(THEME_KEY, look);
    this.#wear();
    this.#score.look(this.#isBright());
  }

  #wear(): void {
    pickOne(this.#tiles, this.#tiles.find((tile) => tile.dataset["look"] === this.#look) ?? null);
    document.body.dataset["theme"] = this.#isBright() ? "light" : "dark";
  }

  #isBright(): boolean {
    return this.#look === "light" || (this.#look === "system" && !this.#systemIsDark.matches);
  }
}

function storedLook(): Look {
  const stored = localStorage.getItem(THEME_KEY);
  if (stored === "light" || stored === "dark") return stored;
  // The one other theme is a dark one.
  return stored === "cursor-dark" ? "dark" : "system";
}
