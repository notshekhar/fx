/** The two setup steps beside the preview: agents, then the look. */
import type { Score } from "../sound/Score";
import { AgentsPage } from "./AgentsPage";
import type { OnboardingApp } from "./app";
import { LookPage } from "./LookPage";
import { find } from "./page";

export interface SetupListener {
  /** How much of what was picked has arrived, 0 to 1. */
  onArrived(part: number): void;
  /** Who works here is decided: oren can load without fetching the ones left out. */
  onAgentsSettled(): void;
  onDone(): void;
}

export class Setup {
  readonly #root: HTMLElement;
  readonly #score: Score;
  readonly #listener: SetupListener;
  readonly #pages: readonly HTMLElement[];
  readonly #agents: AgentsPage;
  #step = 0;

  constructor(root: HTMLElement, app: OnboardingApp, score: Score, listener: SetupListener) {
    this.#root = root;
    this.#score = score;
    this.#listener = listener;
    this.#pages = [...root.querySelectorAll<HTMLElement>("[data-page]")];
    this.#agents = new AgentsPage(this.#page("agents"), app, score, {
      onArrived: (part) => listener.onArrived(part),
      onPicked: (ids) => this.#agentsPicked(ids),
    });
    new LookPage(this.#page("look"), score);
    this.#listen();
  }

  show(step = 0): void {
    this.#step = step;
    this.#pages.forEach((page, index) => {
      page.inert = index !== step;
      page.dataset["side"] = index < step ? "before" : index > step ? "after" : "here";
    });
  }

  #listen(): void {
    for (const button of this.#root.querySelectorAll("[data-next]")) button.addEventListener("click", () => this.#next());
    for (const button of this.#root.querySelectorAll("[data-back]")) {
      button.addEventListener("click", () => this.#turnTo(this.#step - 1, -1));
    }
    for (const button of this.#root.querySelectorAll("[data-later]")) button.addEventListener("click", () => this.#later());
  }

  /** The preview talks to whoever was picked first. */
  #agentsPicked([first]: readonly string[]): void {
    this.#page("agents").querySelector("[data-next]")?.toggleAttribute("disabled", first === undefined);
    const card = first === undefined ? null : find(this.#root, `[data-agent="${first}"]`);
    if (!card) return;
    for (const name of document.querySelectorAll("[data-worker]")) name.textContent = find(card, "b").textContent;
    const mark = card.querySelector("use")?.getAttribute("href") ?? "";
    for (const use of document.querySelectorAll("[data-worker-mark] use")) use.setAttribute("href", mark);
  }

  #next(): void {
    if (this.#step === this.#pages.length - 1) this.#listener.onDone();
    else {
      this.#turnTo(this.#step + 1, 1);
      void this.#settleAgents();
    }
  }

  #later(): void {
    void this.#settleAgents();
    this.#listener.onDone();
  }

  async #settleAgents(): Promise<void> {
    await this.#agents.leaveOutTheRest().catch(() => undefined);
    this.#listener.onAgentsSettled();
  }

  #turnTo(step: number, towards: 1 | -1): void {
    this.#score.turnPage(towards);
    this.show(step);
  }

  #page(name: string): HTMLElement {
    return find(this.#root, `[data-page=${name}]`);
  }
}
