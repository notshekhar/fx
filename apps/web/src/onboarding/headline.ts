/** One line at a time, each word coming into focus on its own. */
const WORD_GAP_SECONDS = 0.085;

export class Headline {
  readonly #element: HTMLElement;

  constructor(element: HTMLElement) {
    this.#element = element;
  }

  /** `place`: beside the planet it sits low; over a horizon it has the sky. */
  say(text: string, place: "low" | "sky"): void {
    const words = text.split(" ").map((word, index) => {
      const span = document.createElement("span");
      span.textContent = word;
      span.style.animationDelay = `${index * WORD_GAP_SECONDS}s`;
      return span;
    });
    // Real spaces between the words, so they wrap and are read out as a sentence.
    this.#element.replaceChildren(...words.flatMap((word) => [word, " "]));
    this.#element.dataset["place"] = place;
    this.#element.classList.remove("leaving");
  }

  leave(): void {
    this.#element.classList.add("leaving");
  }
}
