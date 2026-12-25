/** Around the drawn window there is only desktop to see, so while setting up a click there goes to the desktop. */
import type { LoopOnboardingBridge } from "../loop/transport/desktopBridge";

export function passClicksOutside(
  frame: HTMLElement,
  isAllowed: () => boolean,
  shell: Pick<LoopOnboardingBridge, "passClicksThrough">,
): void {
  let passing = false;
  // The shell still reports moves while clicks pass through; that is how the pointer finds its way back in.
  addEventListener("mousemove", ({ clientX, clientY }) => {
    const { left, right, top, bottom } = frame.getBoundingClientRect();
    const isOutside = clientX < left || clientX > right || clientY < top || clientY > bottom;
    const next = isOutside && isAllowed();
    if (next === passing) return;
    passing = next;
    void shell.passClicksThrough(next);
  });
}
