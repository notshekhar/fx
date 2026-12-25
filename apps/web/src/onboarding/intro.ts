/** The film: a spark paints the "o" on the bare desktop, space spreads out of it, and the story is told in four lines. */
import type { Backdrop } from "./backdrop/Backdrop";
import { DAWN, NIGHT, THIN_AIR, WORLD, type Look } from "./backdrop/looks";
import { stroke } from "./backdrop/Tween";
import type { Headline } from "./headline";
import type { Scene } from "./sound/Score";

export interface IntroParts {
  readonly backdrop: Backdrop;
  readonly headline: Headline;
  readonly play: (scene: Scene) => void;
}

interface Line {
  readonly scene: Scene;
  readonly look: Partial<Look>;
  /** Seconds the picture takes to get there. */
  readonly travel: number;
  readonly words: string;
  readonly place: "low" | "sky";
  /** Seconds from the start of the move until the words. */
  readonly wordsAt: number;
  /** Seconds the words stay. The last line stays until the person goes on. */
  readonly stay: number;
}

const LINES: readonly Line[] = [
  { scene: "world", look: WORLD, travel: 2.8, words: "This is Oren.", place: "low", wordsAt: 1.9, stay: 2.8 },
  {
    scene: "thinAir", look: THIN_AIR, travel: 2.6, place: "sky", wordsAt: 1.1, stay: 3.6,
    words: "Its minds are as bright as ours, but its air is too thin for fire.",
  },
  {
    scene: "night", look: NIGHT, travel: 2.2, place: "sky", wordsAt: 0.8, stay: 3.6,
    words: "So they named every star, and never built a way to reach one.",
  },
  { scene: "dawn", look: DAWN, travel: 2.6, words: "You have the tools.", place: "sky", wordsAt: 1, stay: 0 },
];

const WORDS_LEAVE_SECONDS = 0.45;

/** Resolves when the last line has been said; rejects if `signal` is aborted before that. */
export async function playIntro({ backdrop, headline, play }: IntroParts, signal: AbortSignal): Promise<void> {
  await backdrop.ready;
  backdrop.to({ spark: 1 }, 0.85);
  await pause(0.7, signal);
  play("paint");
  backdrop.to({ paint: 1 }, 1.7, stroke);
  await pause(1.55, signal);
  for (const line of LINES) await tell(line, { backdrop, headline, play }, signal);
}

async function tell(line: Line, { backdrop, headline, play }: IntroParts, signal: AbortSignal): Promise<void> {
  play(line.scene);
  backdrop.to(line.look, line.travel);
  // The ring may leave space only while the whole planet is in it: close up, it must be out of the way first.
  backdrop.to({ loose: line.scene === "world" ? 1 : 0 }, 0.45);
  await pause(line.wordsAt, signal);
  headline.say(line.words, line.place);
  if (line.stay === 0) return;
  await pause(line.stay, signal);
  headline.leave();
  await pause(WORDS_LEAVE_SECONDS, signal);
}

function pause(seconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const stop = (): void => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, seconds * 1000);
    signal.addEventListener("abort", stop, { once: true });
  });
}
