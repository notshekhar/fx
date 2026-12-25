/**
 * oren's side of the last step. Shown beneath the onboarding page's sky, it is drawn once as it is, for the
 * page to take a picture of; then it waits in a blur, and comes out of it while the page's dots land on it.
 */

/** The dots are on their way first (apps/web, onboarding/main.ts), so that they land on oren as it comes clear. */
const DELAY_MS = 1250;
const ARRIVAL_MS = 1100;
const NAME = "oren-arrival";

/** Resolves once the page is painted. Out of sight, nothing is painted. */
export const PAINTED = `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))`;

export const VEIL = `(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // Not larger while it is blurred: every dot has to land on the word it was sent to.
  const arrival = document.body.animate(
    [{ filter: "blur(36px)" }, { filter: "blur(0)" }],
    { id: "${NAME}", delay: ${DELAY_MS}, duration: ${ARRIVAL_MS}, fill: "backwards", easing: "cubic-bezier(0.35, 0, 0.35, 1)" },
  );
  arrival.pause();
})()`;

export const UNVEIL = `(() => {
  for (const arrival of document.body.getAnimations()) {
    if (arrival.id === "${NAME}" && arrival.playState === "paused") arrival.play();
  }
})()`;
