/** oren's first launch: the film over the desktop, then setting up, then the planet coming apart into dots that are the "o", and then oren itself. */
import { Backdrop } from "./backdrop/Backdrop";
import type { OrenPicture } from "../loop/transport/desktopBridge";
import { SETUP } from "./backdrop/looks";
import { glide, land, late, steady } from "./backdrop/Tween";
import { passClicksOutside } from "./clickThrough";
import { Headline } from "./headline";
import { playIntro } from "./intro";
import { desktopApp } from "./setup/app";
import { find, sideOf } from "./setup/page";
import { Setup } from "./setup/Setup";
import { Score } from "./sound/Score";

type Stage = "film" | "asking" | "setup" | "done";

/** The window has filled the screen (onboarding.css), so oren can come up beneath it unseen. */
const COVERED_MS = 1200;
/** The planet turns into dots, and they gather as the "o". */
const CRUMBLE_MS = 250;
const MAKING_MS = 1650;
/** The "o" stands for a moment before it bursts. */
const STAND_MS = 250;
/** oren comes out of its blur towards the end of it (apps/desktop, onboarding/arrival.ts). */
const FLIGHT_MS = 2150;
const MELT_AFTER_MS = 150;
const MELT_MS = 1700;
const DOTS_FADE_MS = 400;
const LAST_CHORD_MS = 3200;

const app = desktopApp({ isReplay: location.hash === "#replay" });
const score = new Score();
const frame = find(document, "#window");
const backdrop = new Backdrop(find<HTMLCanvasElement>(document, "#picture"), frame);
const headline = new Headline(find(document, "#headline"));
const film = new AbortController();
const setup = new Setup(find(document, "#setup"), app, score, {
  // Told again with every percent, so it must start fast: an ease that starts slowly would never get going.
  onArrived: (part) => backdrop.to({ paint: part }, 0.5, land),
  // Loaded out of sight while the last step is on, so the end has nothing to wait for.
  onAgentsSettled: () => void app.shell.openOren(),
  onDone: () => void finish(),
});

const stageIs = (stage: Stage): boolean => document.body.dataset["stage"] === stage;
const setStage = (stage: Stage): void => void (document.body.dataset["stage"] = stage);
const wait = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds));

export async function start(): Promise<void> {
  try {
    await playIntro({ backdrop, headline, play: (scene) => score.play(scene) }, film.signal);
    setStage("asking");
  } catch (error) {
    if (!film.signal.aborted) throw error;
  }
}

function goOn(): void {
  film.abort();
  headline.leave();
  score.play("setup");
  backdrop.to({ paint: 0 }, 0.7);
  backdrop.to(SETUP, 1.5);
  backdrop.to({ open: 1 }, 1.3, glide);
  // Close to the ground the ring is larger than the screen: it leaves the window only once it is small again.
  backdrop.to({ loose: 1 }, 1.6, late);
  setup.show();
  setStage("setup");
}

/** The window fills with space, the planet breaks into dots that gather as the "o", and they fly on to be oren. */
async function finish(): Promise<void> {
  if (stageIs("done")) return;
  setStage("done");
  const [oren] = await Promise.all([bringOren(), makeLetter()]);
  await becomeOren(oren);
  // Nothing is left to see, and clicks go through to oren: only the last chord rings out.
  await wait(LAST_CHORD_MS);
  close();
}

/** Resolves with oren's picture. Should it still be loading, the dots stand as the "o" and twinkle. */
async function bringOren(): Promise<OrenPicture | null> {
  await Promise.all([app.shell.openOren(), wait(COVERED_MS)]);
  return (await app.shell.showOren()) ?? null;
}

async function makeLetter(): Promise<void> {
  score.play("gather");
  backdrop.comeApart();
  backdrop.to({ dots: 1 }, CRUMBLE_MS / 1000, land);
  backdrop.to({ pace: 4 }, 2);
  await wait(CRUMBLE_MS);
  backdrop.to({ planet: 0, gone: 1 }, 0.5);
  backdrop.to({ made: 1 }, MAKING_MS / 1000, steady);
  await wait(MAKING_MS + STAND_MS);
}

async function becomeOren(oren: OrenPicture | null): Promise<void> {
  backdrop.settleOn(oren);
  score.play("arrive");
  void app.shell.unveilOren();
  backdrop.to({ day: document.body.dataset["theme"] === "light" ? 1 : 0 }, 0);
  backdrop.to({ flown: 1 }, FLIGHT_MS / 1000, steady);
  await wait(MELT_AFTER_MS);
  backdrop.to({ melt: 1 }, MELT_MS / 1000, steady);
  await wait(FLIGHT_MS - MELT_AFTER_MS);
  backdrop.to({ dots: 0 }, DOTS_FADE_MS / 1000);
  await wait(DOTS_FADE_MS);
}

function toggleMute(): void {
  const mute = find(document, "#mute");
  const muted = mute.getAttribute("aria-pressed") !== "true";
  score.setMuted(muted);
  mute.setAttribute("aria-pressed", String(muted));
  mute.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
}

function listenForTouches(): void {
  addEventListener("pointerdown", (event) => {
    if ((event.target as Element).closest("button:not(:disabled)")) score.press();
  });
  addEventListener("pointermove", ({ clientX, clientY }) => {
    backdrop.lookAt((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2);
  });
  for (const button of document.querySelectorAll("button")) {
    button.addEventListener("pointerenter", () => score.hover(sideOf(button)));
  }
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && (stageIs("film") || stageIs("asking"))) goOn();
    if (event.key === "Enter" && stageIs("asking")) {
      event.preventDefault();
      goOn();
    }
  });
}

find(document, "#begin").addEventListener("click", goOn);
find(document, "#skip").addEventListener("click", goOn);
find(document, "#mute").addEventListener("click", toggleMute);
find(document, "#close").addEventListener("click", () => close());
listenForTouches();
passClicksOutside(frame, () => stageIs("setup"), app.shell);
