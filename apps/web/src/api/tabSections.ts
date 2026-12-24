/** Which part of a tab is on screen (its headers, its response's tests), kept while another tab is. */
import { perTab } from "./perTab";

const sections = perTab<Readonly<Record<string, string>>>();

export function showSection(tabId: string, place: string, section: string): void {
  sections.set(tabId, { ...sections.get(tabId), [place]: section });
}

export function useSection<Section extends string>(tabId: string, place: string, first: Section): [Section, (section: Section) => void] {
  const shown = sections.useTab(tabId)?.[place] as Section | undefined;
  return [shown ?? first, (section) => showSection(tabId, place, section)];
}
