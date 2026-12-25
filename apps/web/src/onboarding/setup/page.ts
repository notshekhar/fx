/** Small things every setup page does. */

export function find<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`The page has no ${selector}.`);
  return found;
}

/** Marks `picked` as the one chosen in its group. */
export function pickOne(group: Iterable<Element>, picked: Element | null): void {
  for (const each of group) each.setAttribute("aria-pressed", String(each === picked));
}

/** Where on the screen something is, for its sound: -1 left, 1 right. */
export function sideOf(element: Element): number {
  const { left, width } = element.getBoundingClientRect();
  return ((left + width / 2) / innerWidth) * 2 - 1;
}
