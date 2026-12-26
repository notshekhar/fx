/** What the desktop app (apps/desktop/src/pet/threads.ts) tells the pet's page about the person's threads. */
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

/** Goes to the page as the engine's `{ kind: "app", message }`. */
export type ThreadMessage = { readonly kind: "threads"; readonly threads: PetThreads } | { readonly kind: "news"; readonly news: PetNews };
