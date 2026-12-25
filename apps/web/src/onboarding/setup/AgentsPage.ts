/** "Who works with you?": each agent picked gets ready there and then, while the person goes on. */
import type { AgentRow } from "../../loop/agents";
import type { Score } from "../sound/Score";
import { actionsFor, arrivedPart, statusText, type AgentAction } from "./agentStatus";
import type { OnboardingApp } from "./app";
import { find, sideOf } from "./page";

export interface AgentsListener {
  /** How much of what was picked has arrived, 0 to 1. */
  onArrived(part: number): void;
  onPicked(agentIds: readonly string[]): void;
}

export class AgentsPage {
  readonly #cards: ReadonlyMap<string, HTMLElement>;
  readonly #app: OnboardingApp;
  readonly #score: Score;
  readonly #listener: AgentsListener;
  readonly #rows = new Map<string, AgentRow>();
  readonly #picked = new Set<string>();
  readonly #checking = new Set<string>();
  /** The furthest each agent has come: between two steps of getting ready the ring must not run backwards. */
  readonly #arrived = new Map<string, number>();
  #reading: "no" | "once" | "again" = "no";

  constructor(root: HTMLElement, app: OnboardingApp, score: Score, listener: AgentsListener) {
    this.#cards = new Map(
      [...root.querySelectorAll<HTMLElement>("[data-agent]")].map((card) => [card.dataset["agent"] ?? "", card]),
    );
    this.#app = app;
    this.#score = score;
    this.#listener = listener;
    for (const [id, card] of this.#cards) find(card, ".pick").addEventListener("click", () => this.#toggle(id));
    app.onAgentsChanged(() => void this.#read());
    // Back from a sign-in in Terminal or the browser: ask again.
    addEventListener("focus", () => {
      for (const id of this.#picked) if (this.#rows.get(id)?.state === "signed-out") void this.#prepare(id);
    });
  }

  /** The agents left out are switched off, so oren neither downloads nor offers them. */
  async leaveOutTheRest(): Promise<void> {
    if (this.#picked.size === 0) return;
    const left = [...this.#cards.keys()].filter((id) => !this.#picked.has(id));
    await Promise.all(left.map((id) => this.#app.disable(id)));
  }

  #toggle(id: string): void {
    const card = this.#card(id);
    if (this.#picked.delete(id)) {
      this.#score.release(sideOf(card));
    } else {
      this.#picked.add(id);
      this.#score.choose(sideOf(card));
      void this.#prepare(id);
    }
    this.#listener.onPicked([...this.#picked]);
    this.#show(id);
  }

  async #prepare(id: string): Promise<void> {
    if (this.#checking.has(id)) return;
    this.#checking.add(id);
    this.#say(id, "");
    this.#show(id);
    try {
      this.#rows.set(id, await this.#app.prepare(id));
    } catch (error) {
      this.#say(id, messageOf(error));
    } finally {
      this.#checking.delete(id);
      this.#show(id);
    }
  }

  /** Reads the rows; news that comes in meanwhile is read once more after, not once each. */
  async #read(): Promise<void> {
    if (this.#reading !== "no") {
      this.#reading = "again";
      return;
    }
    do {
      this.#reading = "once";
      const rows = await this.#app.agents().catch(() => []);
      for (const row of rows) {
        if (!this.#cards.has(row.id)) continue;
        this.#rows.set(row.id, row);
        this.#show(row.id);
      }
    } while (this.#isStale());
    this.#reading = "no";
  }

  #isStale(): boolean {
    return this.#reading === "again";
  }

  #show(id: string): void {
    const card = this.#card(id);
    const row = this.#rows.get(id);
    const picked = this.#picked.has(id);
    const checking = this.#checking.has(id);
    find(card, ".pick").setAttribute("aria-pressed", String(picked));
    find(card, "[data-state]").textContent = !picked ? "" : row ? statusText(row, checking) : "Checking…";
    if (picked && row?.error) this.#say(id, row.error);
    this.#showActions(card, id, picked && row ? actionsFor(row, checking) : []);
    if (row) this.#noteArrived(id, arrivedPart(row, checking));
    this.#reportArrived();
  }

  #showActions(card: HTMLElement, id: string, actions: readonly AgentAction[]): void {
    const place = find(card, ".actions");
    const key = JSON.stringify(actions);
    if (place.dataset["shows"] === key) return;
    place.dataset["shows"] = key;
    place.replaceChildren(
      ...actions.map((action) => {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = action.label;
        button.addEventListener("click", () => ("retry" in action ? this.#prepare(id) : this.#signIn(id, action.methodId)));
        return button;
      }),
    );
  }

  async #signIn(id: string, methodId: string): Promise<void> {
    try {
      const { terminal, row } = await this.#app.signIn(id, methodId);
      this.#rows.set(id, row);
      this.#say(id, terminal ? "Finish in Terminal, then come back here." : "");
    } catch (error) {
      this.#say(id, messageOf(error));
    }
    this.#show(id);
  }

  #say(id: string, text: string): void {
    find(this.#card(id), ".note").textContent = text;
  }

  #noteArrived(id: string, part: number): void {
    const before = this.#arrived.get(id) ?? 0;
    if (part <= before || !this.#picked.has(id)) return;
    this.#arrived.set(id, part);
    if (part === 1) this.#score.ready();
  }

  #reportArrived(): void {
    const parts = [...this.#picked].map((id) => this.#arrived.get(id) ?? 0);
    this.#listener.onArrived(parts.reduce((sum, part) => sum + part, 0) / Math.max(1, parts.length));
  }

  #card(id: string): HTMLElement {
    const card = this.#cards.get(id);
    if (!card) throw new Error(`The page has no agent ${id}.`);
    return card;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
