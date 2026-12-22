import { useCallback, useEffect, useState, type RefObject } from "react";
import type { LegendListRef } from "@legendapp/list/react";
import { scrollToLiveEnd } from "../liveEnd";

/** Longest a thread waits hidden for the list's first layout (it takes ~300ms on a long chat). */
const LIST_REVEAL_FALLBACK_MS = 800;

// Hidden until the list has done its first layout and scroll to the end.
// MEASURED: opening a long chat painted one frame at scrollTop 0 — every
// rendered row 2-4k px below the viewport, so a blank frame — and then
// jumped to the end. The list is keyed per thread, so this runs per open.
export function useListReveal(listRef: RefObject<LegendListRef | null>) {
  const [listLoaded, setListLoaded] = useState(false);
  const handleListLoad = useCallback(() => {
    // Opened at the list's end, which is the blank room: back up to the live end.
    scrollToLiveEnd(listRef.current);
    requestAnimationFrame(() => {
      scrollToLiveEnd(listRef.current);
      setListLoaded(true);
    });
  }, [listRef]);
  // Never stay invisible because a load notice did not come.
  useEffect(() => {
    if (listLoaded) return;
    const timer = window.setTimeout(() => setListLoaded(true), LIST_REVEAL_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [listLoaded]);
  return { listLoaded, handleListLoad };
}
