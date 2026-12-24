/** A list that grows at the end: it follows along while it is scrolled there, and stays put when it isn't. */
import { ArrowDownIcon } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

/** On each row: those out of sight cost nothing, so thousands are fine. */
export const LIVE_ROW = "[contain-intrinsic-size:auto_30px] [content-visibility:auto]";

/** Close enough to the end to count as being there. */
const NEAR_END = 40;

export function LiveList({ length, children }: { length: number; children: ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  useLayoutEffect(() => {
    const element = list.current;
    if (element && following) element.scrollTop = element.scrollHeight;
  }, [length, following]);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={list}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
        onScroll={({ currentTarget: { scrollHeight, scrollTop, clientHeight } }) => setFollowing(scrollHeight - scrollTop - clientHeight < NEAR_END)}
      >
        {children}
      </div>
      {following ? null : (
        <button
          className="absolute right-3 bottom-2 flex h-6 cursor-pointer items-center gap-1 rounded-full border border-border bg-popover px-2 text-[11px] text-muted-foreground shadow-md hover:text-foreground"
          type="button"
          onClick={() => setFollowing(true)}
        >
          <ArrowDownIcon className="size-3" />
          Latest
        </button>
      )}
    </div>
  );
}
