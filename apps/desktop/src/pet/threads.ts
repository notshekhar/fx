/** What the person's threads are doing, boiled down to what a pet can show: one mood, and news when a turn ends. */
import type { NotificationTap } from "../ipc/coreBridge.js";
import type { DoneRow } from "../window/promptNotifier.js";

/** The page has these too (apps/web/src/pet/threads.ts). */
export interface PetThreads {
  readonly mood: "idle" | "working" | "needsYou";
  /** The threads that is about, the latest one last. */
  readonly sessionIds: readonly string[];
  /** The latest one's. */
  readonly title: string;
}

export interface PetNews {
  readonly news: "done" | "failed";
  readonly sessionId: string;
  readonly title: string;
}

export type ThreadMessage = { readonly kind: "threads"; readonly threads: PetThreads } | { readonly kind: "news"; readonly news: PetNews };

export interface ThreadWatchDeps {
  readonly sessionRow: (sessionId: string) => Promise<DoneRow | null>;
  readonly onChange: (threads: PetThreads) => void;
  readonly onNews: (news: PetNews) => void;
}

interface StatusParams {
  readonly sessionId: string;
  readonly change?: string;
  readonly running?: boolean;
  readonly outcome?: string;
}

interface EventParams {
  readonly sessionId: string;
  readonly part: { readonly type?: string; readonly data?: unknown };
}

const TITLE_LENGTH = 80;

export class ThreadWatch {
  readonly #deps: ThreadWatchDeps;
  readonly #running = new Set<string>();
  /** The thread that waits for an answer, by the id of what it asked. */
  readonly #asking = new Map<string, string>();
  #told = "";

  constructor(deps: ThreadWatchDeps) {
    this.#deps = deps;
  }

  readonly tap: NotificationTap = ({ method, params }) => {
    if (method === "session.event") this.#event(params as EventParams);
    if (method === "session.status") this.#status(params as StatusParams);
  };

  /** Once more, for a page that has just loaded. */
  tellAgain(): void {
    this.#told = "";
    void this.#tell();
  }

  #event({ sessionId, part }: EventParams): void {
    const { id } = (part.data ?? {}) as { id?: unknown };
    // A sign-in's prompts are shown in Settings → Agents, not in a thread.
    if (part.type === "prompt" && !sessionId.startsWith("agent:")) this.#asking.set(String(id), sessionId);
    else if (part.type === "prompt-settled") this.#asking.delete(String(id));
    else return;
    void this.#tell();
  }

  #status({ sessionId, change, running, outcome }: StatusParams): void {
    if (change !== "running" || running === undefined) return;
    if (running) this.#running.add(sessionId);
    else this.#finish(sessionId, outcome);
    void this.#tell();
  }

  /** A turn that ended on its own, not one the person stopped, is news. */
  #finish(sessionId: string, outcome: string | undefined): void {
    this.#running.delete(sessionId);
    for (const [id, asker] of this.#asking) if (asker === sessionId) this.#asking.delete(id);
    if (!outcome || outcome === "cancelled") return;
    void this.#tellNews(sessionId, outcome === "error" ? "failed" : "done");
  }

  /** By the time its title is known it may be at work again, with what was queued behind the turn. */
  async #tellNews(sessionId: string, news: PetNews["news"]): Promise<void> {
    const title = await this.#titleOf(sessionId);
    if (!this.#running.has(sessionId)) this.#deps.onNews({ news, sessionId, title });
  }

  #now(): Omit<PetThreads, "title"> {
    const asking = [...new Set(this.#asking.values())];
    const [mood, threads] = asking.length ? (["needsYou", asking] as const) : (["working", [...this.#running]] as const);
    return { mood: threads.length ? mood : "idle", sessionIds: threads };
  }

  /** Only what changed; and nothing that is already over by the time its title is known. */
  async #tell(): Promise<void> {
    const now = this.#now();
    const said = JSON.stringify(now);
    if (said === this.#told) return;
    this.#told = said;
    const latest = now.sessionIds.at(-1);
    const title = latest ? await this.#titleOf(latest) : "";
    if (this.#told === said) this.#deps.onChange({ ...now, title });
  }

  async #titleOf(sessionId: string): Promise<string> {
    const row = await this.#deps.sessionRow(sessionId).catch(() => null);
    return (row?.name ?? row?.firstUserMessage ?? "").replace(/\s+/g, " ").trim().slice(0, TITLE_LENGTH);
  }
}
